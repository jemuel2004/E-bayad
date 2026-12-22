"""Chat between verified Clients and Admins: the community group, direct
messages, Admin-managed groups, messages, reactions and read receipts.

Who can do what
---------------
* Only approved Admins and approved Clients can use chat at all.
* The community group (is_default) always contains every Admin and every
  current Client (moved-out Clients are removed automatically). Membership
  is synced whenever chat is opened, so nobody has to add new tenants.
* Only Admins create groups. Admins (and anyone an Admin makes a group
  admin) manage a group: rename it, add/remove members, mute members and
  remove any message.
* Clients can always message Admins directly. Client-to-client direct
  messages are only allowed when the Admin enables them in Settings.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Iterable

from fastapi import HTTPException, status
from jose import JWTError, jwt
from sqlalchemy import and_, func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.core.config import settings
from app.core.security import decode_token
from app.models.chat import (
    ChatConversation,
    ChatMember,
    ChatMemberRole,
    ChatMessage,
    ChatReaction,
    ConversationKind,
    MessageKind,
)
from app.models.client_profile import ClientProfile
from app.models.room import Room
from app.models.user import User, UserRole, UserStatus
from app.schemas.chat import (
    AttachmentOut,
    ChatUser,
    ConversationDetail,
    ConversationOut,
    MemberOut,
    MessageOut,
    MessagePage,
    MessagePreview,
    ReactionSummary,
    ReplyPreview,
)
from app.services import chat_media, site_settings_service

COMMUNITY_KEY = "__community__"
CHAT_ROLES = (UserRole.admin, UserRole.client)
FILE_TOKEN_TTL = timedelta(hours=12)
MAX_PAGE = 60


# ---------------------------------------------------------------------------
# Users
# ---------------------------------------------------------------------------


def is_chat_user(user: User | None) -> bool:
    return (
        user is not None
        and user.role in CHAT_ROLES
        and user.status == UserStatus.approved
    )


def require_chat_user(user: User) -> None:
    if not is_chat_user(user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Messaging is for tenants and admins.")


def _room_numbers(db: Session, user_ids: Iterable[int]) -> dict[int, str]:
    ids = list(set(user_ids))
    if not ids:
        return {}
    rows = (
        db.query(ClientProfile.user_id, Room.room_number)
        .join(Room, Room.id == ClientProfile.assigned_room_id)
        .filter(ClientProfile.user_id.in_(ids))
        .all()
    )
    return {uid: number for uid, number in rows}


def to_chat_user(user: User, room_number: str | None = None) -> ChatUser:
    if user.role == UserRole.admin:
        subtitle = "Administrator"
    elif room_number:
        subtitle = f"Room {room_number}"
    else:
        subtitle = "Tenant"
    return ChatUser(
        id=user.id,
        name=user.name,
        avatar_url=user.avatar_url,
        role=user.role.value,
        subtitle=subtitle,
    )


def chat_users(db: Session, users: Iterable[User]) -> dict[int, ChatUser]:
    users = list(users)
    rooms = _room_numbers(db, [u.id for u in users if u.role == UserRole.client])
    return {u.id: to_chat_user(u, rooms.get(u.id)) for u in users}


def get_chat_user(db: Session, user: User) -> ChatUser:
    return chat_users(db, [user])[user.id]


# ---------------------------------------------------------------------------
# Community group
# ---------------------------------------------------------------------------


def _eligible_community_ids(db: Session) -> dict[int, UserRole]:
    admins = (
        db.query(User.id)
        .filter(User.role == UserRole.admin, User.status == UserStatus.approved)
        .all()
    )
    clients = (
        db.query(User.id)
        .outerjoin(ClientProfile, ClientProfile.user_id == User.id)
        .filter(User.role == UserRole.client, User.status == UserStatus.approved)
        # Moved-out tenants leave the community chat (they keep their DMs).
        .filter(
            or_(
                ClientProfile.id.is_(None),
                ClientProfile.assigned_room_id.isnot(None),
                ClientProfile.move_out_date.is_(None),
            )
        )
        .all()
    )
    eligible = {uid: UserRole.client for (uid,) in clients}
    eligible.update({uid: UserRole.admin for (uid,) in admins})
    return eligible


def ensure_default_group(db: Session) -> ChatConversation:
    conv = (
        db.query(ChatConversation)
        .options(selectinload(ChatConversation.members))
        .filter(ChatConversation.direct_key == COMMUNITY_KEY)
        .one_or_none()
    )
    if conv is None:
        name = site_settings_service.get_messaging(db).community_group_name
        conv = ChatConversation(
            kind=ConversationKind.group,
            name=name,
            description="Everyone living here and the admins. Announcements and house updates.",
            is_default=True,
            direct_key=COMMUNITY_KEY,
        )
        db.add(conv)
        try:
            db.flush()
        except IntegrityError:
            # Another request created it at the same moment.
            db.rollback()
            return ensure_default_group(db)

    eligible = _eligible_community_ids(db)
    current = {m.user_id: m for m in conv.members}
    changed = False
    for uid, role in eligible.items():
        if uid not in current:
            db.add(
                ChatMember(
                    conversation_id=conv.id,
                    user_id=uid,
                    role=ChatMemberRole.admin if role == UserRole.admin else ChatMemberRole.member,
                )
            )
            changed = True
    for uid, member in current.items():
        if uid not in eligible:
            db.delete(member)
            changed = True
    if changed:
        try:
            db.flush()
        except IntegrityError:
            db.rollback()
    return conv


def rename_default_group(db: Session, name: str) -> None:
    conv = (
        db.query(ChatConversation).filter(ChatConversation.direct_key == COMMUNITY_KEY).one_or_none()
    )
    if conv is not None and conv.name != name:
        conv.name = name
        db.flush()


# ---------------------------------------------------------------------------
# Access
# ---------------------------------------------------------------------------


def get_member(db: Session, conversation_id: int, user_id: int) -> ChatMember | None:
    return (
        db.query(ChatMember)
        .filter(ChatMember.conversation_id == conversation_id, ChatMember.user_id == user_id)
        .one_or_none()
    )


def require_member(
    db: Session, conversation_id: int, user: User
) -> tuple[ChatConversation, ChatMember]:
    member = get_member(db, conversation_id, user.id)
    conv = db.get(ChatConversation, conversation_id) if member else None
    if member is None or conv is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Conversation not found.")
    return conv, member


def can_manage(user: User, conv: ChatConversation, member: ChatMember | None) -> bool:
    if conv.kind != ConversationKind.group:
        return False
    return user.role == UserRole.admin or (
        member is not None and member.role == ChatMemberRole.admin
    )


def _direct_other(db: Session, conv: ChatConversation, user_id: int) -> User | None:
    other = (
        db.query(User)
        .join(ChatMember, ChatMember.user_id == User.id)
        .filter(ChatMember.conversation_id == conv.id, User.id != user_id)
        .first()
    )
    return other


def can_post(db: Session, user: User, conv: ChatConversation, member: ChatMember) -> bool:
    if conv.kind == ConversationKind.group:
        return not member.is_muted or can_manage(user, conv, member)
    other = _direct_other(db, conv, user.id)
    if not is_chat_user(other):
        return False
    assert other is not None
    if user.role == UserRole.client and other.role == UserRole.client:
        return site_settings_service.get_messaging(db).client_direct_messages
    return True


def require_can_post(db: Session, user: User, conv: ChatConversation, member: ChatMember) -> None:
    if not can_post(db, user, conv, member):
        if conv.kind == ConversationKind.group and member.is_muted:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN, "An admin has muted you in this group."
            )
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You can't send messages here.")


def require_manager(user: User, conv: ChatConversation, member: ChatMember | None) -> None:
    if not can_manage(user, conv, member):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only group admins can do that.")


# ---------------------------------------------------------------------------
# Serialization
# ---------------------------------------------------------------------------


def file_token(message_id: int) -> str:
    payload = {
        "type": "chat_file",
        "mid": message_id,
        "exp": datetime.now(timezone.utc) + FILE_TOKEN_TTL,
    }
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def verify_file_token(token: str, message_id: int) -> bool:
    try:
        payload = jwt.decode(token, settings.jwt_secret_key, algorithms=[settings.jwt_algorithm])
    except JWTError:
        return False
    return payload.get("type") == "chat_file" and payload.get("mid") == message_id


def _preview(message: ChatMessage) -> str:
    if message.is_deleted:
        return "Message removed"
    if message.kind == MessageKind.text:
        return (message.body or "")[:140]
    if message.kind == MessageKind.image:
        return "📷 Photo" + (f": {message.body[:80]}" if message.body else "")
    if message.kind == MessageKind.video:
        return "🎬 Video" + (f": {message.body[:80]}" if message.body else "")
    if message.kind == MessageKind.audio:
        return "🎤 Voice message"
    if message.kind == MessageKind.file:
        return f"📎 {message.attachment_name or 'File'}"
    if message.kind == MessageKind.call:
        meta = message.meta or {}
        media = "Video call" if meta.get("media") == "video" else "Voice call"
        if meta.get("status") == "completed":
            seconds = int(meta.get("duration") or 0)
            return f"📞 {media} · {seconds // 60}:{seconds % 60:02d}"
        return f"📞 Missed {media.lower()}" if meta.get("status") == "missed" else f"📞 {media}"
    return message.body or ""


def serialize_message(message: ChatMessage, include_sender_role: bool = True) -> MessageOut:
    attachment = None
    if message.attachment_path and not message.is_deleted:
        token = file_token(message.id)
        base = f"/chat/files/{message.id}?t={token}"
        meta = message.meta or {}
        attachment = AttachmentOut(
            url=base,
            download_url=f"{base}&download=1",
            name=message.attachment_name or "file",
            mime=message.attachment_mime or "application/octet-stream",
            size=message.attachment_size or 0,
            width=meta.get("width"),
            height=meta.get("height"),
        )

    reply = None
    if message.reply_to is not None:
        original = message.reply_to
        reply = ReplyPreview(
            id=original.id,
            kind=original.kind.value,
            preview=_preview(original),
            sender_name=original.sender.name if original.sender else None,
            is_deleted=original.is_deleted,
        )

    grouped: dict[str, list[int]] = {}
    for reaction in message.reactions:
        grouped.setdefault(reaction.emoji, []).append(reaction.user_id)
    reactions = [
        ReactionSummary(emoji=emoji, count=len(ids), user_ids=ids)
        for emoji, ids in sorted(grouped.items(), key=lambda item: -len(item[1]))
    ]

    sender = to_chat_user(message.sender) if message.sender is not None else None
    meta = None
    if message.kind == MessageKind.call:
        meta = message.meta

    return MessageOut(
        id=message.id,
        conversation_id=message.conversation_id,
        kind=message.kind.value,
        body=None if message.is_deleted else message.body,
        sender=sender,
        created_at=message.created_at,
        attachment=attachment,
        meta=meta,
        reply_to=reply,
        reactions=[] if message.is_deleted else reactions,
        is_deleted=message.is_deleted,
    )


def _message_query(db: Session):
    return db.query(ChatMessage).options(
        selectinload(ChatMessage.sender),
        selectinload(ChatMessage.reactions),
        selectinload(ChatMessage.reply_to).selectinload(ChatMessage.sender),
    )


def load_message(db: Session, message_id: int) -> ChatMessage | None:
    return _message_query(db).filter(ChatMessage.id == message_id).one_or_none()


# ---------------------------------------------------------------------------
# Conversations
# ---------------------------------------------------------------------------


def _summaries(
    db: Session, user: User, convs: list[ChatConversation]
) -> list[ConversationOut]:
    if not convs:
        return []
    conv_ids = [c.id for c in convs]
    messaging = site_settings_service.get_messaging(db)

    memberships = {
        m.conversation_id: m
        for m in db.query(ChatMember)
        .filter(ChatMember.conversation_id.in_(conv_ids), ChatMember.user_id == user.id)
        .all()
    }
    counts = dict(
        db.query(ChatMember.conversation_id, func.count(ChatMember.id))
        .filter(ChatMember.conversation_id.in_(conv_ids))
        .group_by(ChatMember.conversation_id)
        .all()
    )
    unread = dict(
        db.query(ChatMessage.conversation_id, func.count(ChatMessage.id))
        .join(
            ChatMember,
            and_(
                ChatMember.conversation_id == ChatMessage.conversation_id,
                ChatMember.user_id == user.id,
            ),
        )
        .filter(ChatMessage.conversation_id.in_(conv_ids))
        .filter(ChatMessage.id > func.coalesce(ChatMember.last_read_message_id, 0))
        .filter(or_(ChatMessage.sender_id.is_(None), ChatMessage.sender_id != user.id))
        .group_by(ChatMessage.conversation_id)
        .all()
    )
    latest_ids = (
        db.query(func.max(ChatMessage.id))
        .filter(ChatMessage.conversation_id.in_(conv_ids))
        .group_by(ChatMessage.conversation_id)
        .all()
    )
    latest = {
        m.conversation_id: m
        for m in db.query(ChatMessage)
        .options(selectinload(ChatMessage.sender))
        .filter(ChatMessage.id.in_([mid for (mid,) in latest_ids]))
        .all()
    }

    direct_ids = [c.id for c in convs if c.kind == ConversationKind.direct]
    others: dict[int, User] = {}
    if direct_ids:
        for conv_id, other in (
            db.query(ChatMember.conversation_id, User)
            .join(User, User.id == ChatMember.user_id)
            .filter(ChatMember.conversation_id.in_(direct_ids), ChatMember.user_id != user.id)
            .all()
        ):
            others[conv_id] = other
    other_users = chat_users(db, others.values())

    out: list[ConversationOut] = []
    for conv in convs:
        member = memberships.get(conv.id)
        if member is None:
            continue
        other = others.get(conv.id)
        last = latest.get(conv.id)
        if conv.kind == ConversationKind.direct:
            name = other.name if other else "Former member"
            avatar = other.avatar_url if other else None
        else:
            name = conv.name or "Group"
            avatar = None
        out.append(
            ConversationOut(
                id=conv.id,
                kind=conv.kind.value,
                name=name,
                description=conv.description,
                is_default=conv.is_default,
                avatar_url=avatar,
                other_user=other_users.get(other.id) if other else None,
                member_count=counts.get(conv.id, 0),
                last_message=MessagePreview(
                    id=last.id,
                    kind=last.kind.value,
                    preview=_preview(last),
                    sender_id=last.sender_id,
                    sender_name=last.sender.name if last.sender else None,
                    created_at=last.created_at,
                )
                if last
                else None,
                last_message_at=conv.last_message_at,
                unread_count=int(unread.get(conv.id, 0)),
                is_muted=member.is_muted,
                can_post=can_post(db, user, conv, member),
                can_manage=can_manage(user, conv, member),
                can_call=messaging.allow_calls and (other is None or is_chat_user(other)),
            )
        )
    return out


def list_conversations(db: Session, user: User) -> list[ConversationOut]:
    convs = (
        db.query(ChatConversation)
        .join(ChatMember, ChatMember.conversation_id == ChatConversation.id)
        .filter(ChatMember.user_id == user.id)
        .all()
    )
    summaries = _summaries(db, user, convs)
    epoch = datetime(1970, 1, 1)

    def sort_key(c: ConversationOut):
        moment = c.last_message_at or epoch
        return (moment.replace(tzinfo=None) if moment.tzinfo else moment, c.id)

    return sorted(summaries, key=sort_key, reverse=True)


def conversation_summary(db: Session, user: User, conv: ChatConversation) -> ConversationOut:
    return _summaries(db, user, [conv])[0]


def conversation_detail(db: Session, user: User, conv: ChatConversation) -> ConversationDetail:
    from app.services.chat_realtime import hub  # local import: realtime is optional here

    summary = conversation_summary(db, user, conv)
    members = (
        db.query(ChatMember)
        .options(selectinload(ChatMember.user))
        .filter(ChatMember.conversation_id == conv.id)
        .all()
    )
    users = chat_users(db, [m.user for m in members])
    member_out = [
        MemberOut(
            user=users[m.user_id],
            chat_role=m.role.value,
            is_muted=m.is_muted,
            is_online=hub.is_online(m.user_id),
            last_read_message_id=m.last_read_message_id,
        )
        for m in members
    ]
    member_out.sort(key=lambda m: (m.user.role != "admin", m.user.name.lower()))
    return ConversationDetail(**summary.model_dump(), members=member_out)


def unread_total(db: Session, user: User) -> int:
    total = (
        db.query(func.count(ChatMessage.id))
        .join(
            ChatMember,
            and_(
                ChatMember.conversation_id == ChatMessage.conversation_id,
                ChatMember.user_id == user.id,
            ),
        )
        .filter(ChatMessage.id > func.coalesce(ChatMember.last_read_message_id, 0))
        .filter(or_(ChatMessage.sender_id.is_(None), ChatMessage.sender_id != user.id))
        .scalar()
    )
    return int(total or 0)


def member_user_ids(db: Session, conversation_id: int) -> list[int]:
    return [
        uid
        for (uid,) in db.query(ChatMember.user_id)
        .filter(ChatMember.conversation_id == conversation_id)
        .all()
    ]


def contact_ids_for(db: Session, user_id: int) -> set[int]:
    conv_ids = db.query(ChatMember.conversation_id).filter(ChatMember.user_id == user_id)
    return {
        uid
        for (uid,) in db.query(ChatMember.user_id)
        .filter(ChatMember.conversation_id.in_(conv_ids), ChatMember.user_id != user_id)
        .distinct()
        .all()
    }


# ---------------------------------------------------------------------------
# Direct messages
# ---------------------------------------------------------------------------


def _direct_key(a: int, b: int) -> str:
    low, high = sorted((a, b))
    return f"{low}:{high}"


def can_direct_message(db: Session, user: User, target: User) -> bool:
    if target.id == user.id or not is_chat_user(target):
        return False
    if user.role == UserRole.admin or target.role == UserRole.admin:
        return True
    return site_settings_service.get_messaging(db).client_direct_messages


def list_contacts(db: Session, user: User) -> list[ChatUser]:
    query = db.query(User).filter(User.status == UserStatus.approved, User.id != user.id)
    if user.role == UserRole.admin or site_settings_service.get_messaging(db).client_direct_messages:
        query = query.filter(User.role.in_(CHAT_ROLES))
    else:
        query = query.filter(User.role == UserRole.admin)
    users = query.order_by(User.role.asc(), User.name.asc()).all()
    mapped = chat_users(db, users)
    return [mapped[u.id] for u in users]


def get_or_create_direct(db: Session, user: User, target_id: int) -> ChatConversation:
    target = db.get(User, target_id)
    if target is None or not can_direct_message(db, user, target):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You can't message this person.")
    key = _direct_key(user.id, target.id)
    conv = db.query(ChatConversation).filter(ChatConversation.direct_key == key).one_or_none()
    if conv is not None:
        return conv
    conv = ChatConversation(
        kind=ConversationKind.direct, direct_key=key, created_by_user_id=user.id
    )
    db.add(conv)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        return db.query(ChatConversation).filter(ChatConversation.direct_key == key).one()
    db.add_all(
        [
            ChatMember(conversation_id=conv.id, user_id=user.id),
            ChatMember(conversation_id=conv.id, user_id=target.id),
        ]
    )
    db.flush()
    return conv


# ---------------------------------------------------------------------------
# Groups (Admin-managed)
# ---------------------------------------------------------------------------


def _valid_member_users(db: Session, user_ids: Iterable[int]) -> list[User]:
    ids = list(set(user_ids))
    if not ids:
        return []
    users = db.query(User).filter(User.id.in_(ids)).all()
    return [u for u in users if is_chat_user(u)]


def create_system_message(db: Session, conv: ChatConversation, body: str) -> ChatMessage:
    message = ChatMessage(conversation_id=conv.id, kind=MessageKind.system, body=body)
    db.add(message)
    db.flush()
    conv.last_message_at = func.now()
    return message


def create_group(
    db: Session, admin: User, name: str, description: str | None, member_ids: list[int]
) -> tuple[ChatConversation, ChatMessage]:
    if admin.role != UserRole.admin:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only admins can create groups.")
    conv = ChatConversation(
        kind=ConversationKind.group,
        name=name.strip(),
        description=(description or "").strip() or None,
        created_by_user_id=admin.id,
    )
    db.add(conv)
    db.flush()
    members = {admin.id: admin}
    for u in _valid_member_users(db, member_ids):
        members[u.id] = u
    for u in members.values():
        db.add(
            ChatMember(
                conversation_id=conv.id,
                user_id=u.id,
                role=ChatMemberRole.admin if u.role == UserRole.admin else ChatMemberRole.member,
            )
        )
    db.flush()
    message = create_system_message(db, conv, f"{admin.name} created the group “{conv.name}”.")
    return conv, message


def update_group(
    db: Session, user: User, conv: ChatConversation, name: str | None, description: str | None
) -> list[ChatMessage]:
    messages: list[ChatMessage] = []
    if name is not None and name.strip() and name.strip() != conv.name:
        if conv.is_default:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "Rename the community group in Settings > Messaging.",
            )
        conv.name = name.strip()
        messages.append(create_system_message(db, conv, f"{user.name} renamed the group to “{conv.name}”."))
    if description is not None:
        conv.description = description.strip() or None
    db.flush()
    return messages


def add_members(
    db: Session, actor: User, conv: ChatConversation, user_ids: list[int]
) -> tuple[list[User], ChatMessage | None]:
    if conv.is_default:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Everyone is added to the community group automatically.",
        )
    existing = set(member_user_ids(db, conv.id))
    added = [u for u in _valid_member_users(db, user_ids) if u.id not in existing]
    for u in added:
        db.add(
            ChatMember(
                conversation_id=conv.id,
                user_id=u.id,
                role=ChatMemberRole.admin if u.role == UserRole.admin else ChatMemberRole.member,
            )
        )
    db.flush()
    message = None
    if added:
        names = ", ".join(u.name for u in added)
        message = create_system_message(db, conv, f"{actor.name} added {names}.")
    return added, message


def remove_member(
    db: Session, actor: User, conv: ChatConversation, user_id: int
) -> ChatMessage:
    if conv.kind != ConversationKind.group:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "You can't leave a direct chat.")
    if conv.is_default:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Members of the community group are managed automatically. Mute someone instead.",
        )
    member = get_member(db, conv.id, user_id)
    if member is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That person isn't in this group.")
    removed = db.get(User, user_id)
    db.delete(member)
    db.flush()
    who = removed.name if removed else "A member"
    body = f"{who} left the group." if user_id == actor.id else f"{actor.name} removed {who}."
    return create_system_message(db, conv, body)


def update_member(
    db: Session,
    actor: User,
    conv: ChatConversation,
    user_id: int,
    is_muted: bool | None,
    chat_role: str | None,
) -> ChatMessage | None:
    member = get_member(db, conv.id, user_id)
    if member is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That person isn't in this group.")
    target = db.get(User, user_id)
    message = None
    if is_muted is not None and is_muted != member.is_muted:
        if target is not None and target.role == UserRole.admin and is_muted:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Admins can't be muted.")
        member.is_muted = is_muted
        verb = "muted" if is_muted else "unmuted"
        message = create_system_message(
            db, conv, f"{actor.name} {verb} {target.name if target else 'a member'}."
        )
    if chat_role is not None:
        if actor.role != UserRole.admin:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Only admins can change group roles.")
        member.role = ChatMemberRole(chat_role)
    db.flush()
    return message


def delete_group(db: Session, actor: User, conv: ChatConversation) -> list[int]:
    if actor.role != UserRole.admin:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only admins can delete groups.")
    if conv.is_default:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "The community group can't be deleted.")
    if conv.kind != ConversationKind.group:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Only groups can be deleted.")
    member_ids = member_user_ids(db, conv.id)
    paths = [
        p
        for (p,) in db.query(ChatMessage.attachment_path)
        .filter(ChatMessage.conversation_id == conv.id, ChatMessage.attachment_path.isnot(None))
        .all()
    ]
    db.delete(conv)
    db.flush()
    for path in paths:
        chat_media.delete_attachment(path)
    return member_ids


# ---------------------------------------------------------------------------
# Messages
# ---------------------------------------------------------------------------


def _validate_reply(db: Session, conv: ChatConversation, reply_to_id: int | None) -> int | None:
    if reply_to_id is None:
        return None
    original = db.get(ChatMessage, reply_to_id)
    if original is None or original.conversation_id != conv.id:
        return None
    return original.id


def _touch(conv: ChatConversation, member: ChatMember, message: ChatMessage) -> None:
    # Database clock (like created_at), so ordering and display never mix
    # the server's local time with Python's UTC time.
    conv.last_message_at = func.now()
    member.last_read_message_id = message.id


def create_text_message(
    db: Session,
    user: User,
    conv: ChatConversation,
    member: ChatMember,
    body: str,
    reply_to_id: int | None,
) -> ChatMessage:
    require_can_post(db, user, conv, member)
    text = (body or "").strip()
    if not text:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Type a message first.")
    message = ChatMessage(
        conversation_id=conv.id,
        sender_id=user.id,
        kind=MessageKind.text,
        body=text[:4000],
        reply_to_id=_validate_reply(db, conv, reply_to_id),
    )
    db.add(message)
    db.flush()
    _touch(conv, member, message)
    return message


def create_attachment_message(
    db: Session,
    user: User,
    conv: ChatConversation,
    member: ChatMember,
    stored: chat_media.StoredAttachment,
    caption: str | None,
    reply_to_id: int | None,
) -> ChatMessage:
    message = ChatMessage(
        conversation_id=conv.id,
        sender_id=user.id,
        kind=stored.kind,
        body=(caption or "").strip()[:4000] or None,
        attachment_path=stored.relative_path,
        attachment_name=stored.original_name,
        attachment_mime=stored.mime,
        attachment_size=stored.size,
        meta=stored.meta or None,
        reply_to_id=_validate_reply(db, conv, reply_to_id),
    )
    db.add(message)
    db.flush()
    _touch(conv, member, message)
    return message


def list_messages(
    db: Session, conv: ChatConversation, before_id: int | None, limit: int
) -> MessagePage:
    limit = max(1, min(limit, MAX_PAGE))
    query = _message_query(db).filter(ChatMessage.conversation_id == conv.id)
    if before_id is not None:
        query = query.filter(ChatMessage.id < before_id)
    rows = query.order_by(ChatMessage.id.desc()).limit(limit + 1).all()
    has_more = len(rows) > limit
    rows = list(reversed(rows[:limit]))
    return MessagePage(items=[serialize_message(m) for m in rows], has_more=has_more)


def get_message_for_member(db: Session, user: User, message_id: int) -> tuple[ChatMessage, ChatConversation, ChatMember]:
    message = load_message(db, message_id)
    if message is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Message not found.")
    conv, member = require_member(db, message.conversation_id, user)
    return message, conv, member


def delete_message(
    db: Session, user: User, message: ChatMessage, conv: ChatConversation, member: ChatMember
) -> None:
    if message.is_deleted:
        return
    is_sender = message.sender_id == user.id
    if not is_sender and not can_manage(user, conv, member):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You can only remove your own messages.")
    if message.kind in (MessageKind.system, MessageKind.call) and not can_manage(user, conv, member):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This message can't be removed.")
    chat_media.delete_attachment(message.attachment_path)
    message.is_deleted = True
    message.deleted_at = func.now()
    message.deleted_by_user_id = user.id
    message.body = None
    message.attachment_path = None
    message.attachment_name = None
    message.attachment_mime = None
    message.attachment_size = None
    for reaction in list(message.reactions):
        db.delete(reaction)
    db.flush()


def _valid_emoji(emoji: str) -> bool:
    emoji = emoji.strip()
    if not emoji or len(emoji) > 16:
        return False
    # Emoji only: no letters, digits, markup or whitespace.
    return all(ord(ch) > 0x2000 for ch in emoji)


def set_reaction(db: Session, user: User, message: ChatMessage, emoji: str | None) -> None:
    if message.is_deleted or message.kind in (MessageKind.system, MessageKind.call):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "You can't react to this message.")
    existing = (
        db.query(ChatReaction)
        .filter(ChatReaction.message_id == message.id, ChatReaction.user_id == user.id)
        .one_or_none()
    )
    if emoji is None:
        if existing is not None:
            db.delete(existing)
    else:
        if not _valid_emoji(emoji):
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Pick an emoji to react with.")
        if existing is None:
            db.add(ChatReaction(message_id=message.id, user_id=user.id, emoji=emoji.strip()))
        else:
            existing.emoji = emoji.strip()
    db.flush()
    db.expire(message, ["reactions"])


def mark_read(db: Session, conv: ChatConversation, member: ChatMember, message_id: int) -> bool:
    latest = (
        db.query(func.max(ChatMessage.id)).filter(ChatMessage.conversation_id == conv.id).scalar()
    )
    if latest is None:
        return False
    target = min(message_id, latest)
    if member.last_read_message_id is not None and member.last_read_message_id >= target:
        return False
    member.last_read_message_id = target
    db.flush()
    return True


# ---------------------------------------------------------------------------
# Realtime / calls
# ---------------------------------------------------------------------------


def authenticate_socket_user(db: Session, token: str | None) -> User | None:
    if not token:
        return None
    payload = decode_token(token)
    if payload is None or payload.get("type") != "access":
        return None
    try:
        user = db.get(User, int(payload["sub"]))
    except (KeyError, TypeError, ValueError):
        return None
    return user if is_chat_user(user) else None


def call_context(db: Session, conversation_id: int, user_id: int) -> dict[str, Any] | None:
    """Everything the realtime layer needs to start a call, or None if the
    caller isn't allowed to call in this conversation."""
    user = db.get(User, user_id)
    if not is_chat_user(user):
        return None
    assert user is not None
    member = get_member(db, conversation_id, user_id)
    conv = db.get(ChatConversation, conversation_id) if member else None
    if conv is None or member is None:
        return None
    if not site_settings_service.get_messaging(db).allow_calls:
        return {"allowed": False, "reason": "Calls are turned off by the admin."}
    if not can_post(db, user, conv, member):
        return {"allowed": False, "reason": "You can't start a call here."}
    return {
        "allowed": True,
        "kind": conv.kind.value,
        "name": conv.name if conv.kind == ConversationKind.group else None,
        "member_ids": member_user_ids(db, conversation_id),
    }


def create_call_log(
    db: Session, conversation_id: int, caller_id: int, media: str, status_: str, duration: int
) -> MessageOut | None:
    conv = db.get(ChatConversation, conversation_id)
    if conv is None:
        return None
    message = ChatMessage(
        conversation_id=conversation_id,
        sender_id=caller_id,
        kind=MessageKind.call,
        meta={"media": media, "status": status_, "duration": max(int(duration), 0)},
    )
    db.add(message)
    db.flush()
    conv.last_message_at = func.now()
    caller_member = get_member(db, conversation_id, caller_id)
    if caller_member is not None:
        caller_member.last_read_message_id = message.id
    db.commit()
    loaded = load_message(db, message.id)
    return serialize_message(loaded) if loaded else None
