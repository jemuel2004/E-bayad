"""Chat REST API + realtime WebSocket.

REST handles anything that changes stored data (send, upload, react,
manage groups); every change is then pushed to the affected members over
the WebSocket. The socket itself carries only ephemeral events: typing,
presence and call signaling.
"""

from __future__ import annotations

import asyncio
import json
import logging
import mimetypes
import time
from typing import Any

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    Request,
    Response,
    UploadFile,
    WebSocket,
    WebSocketDisconnect,
    status,
)
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.api.deps import require_role
from app.core.config import settings
from app.core.database import SessionLocal, get_db
from app.models.chat import ChatMessage
from app.models.user import User
from app.schemas.chat import (
    AddMembersRequest,
    ChatBootstrap,
    ChatLimits,
    ChatPermissions,
    ChatUser,
    ConversationDetail,
    ConversationOut,
    CreateDirectRequest,
    CreateGroupRequest,
    MarkReadRequest,
    MessageOut,
    MessagePage,
    ReactionRequest,
    SendMessageRequest,
    UnreadTotal,
    UpdateConversationRequest,
    UpdateMemberRequest,
)
from app.services import chat_media, chat_service, site_settings_service
from app.services.audit_service import log_action
from app.services.chat_realtime import Connection, calls, hub

logger = logging.getLogger("ebayad")

router = APIRouter(prefix="/chat", tags=["chat"])
chat_member = require_role("admin", "client")


def _message_payload(db: Session, message_id: int) -> dict[str, Any] | None:
    message = chat_service.load_message(db, message_id)
    if message is None:
        return None
    return chat_service.serialize_message(message).model_dump(mode="json")


def _push_message(db: Session, conversation_id: int, message_id: int) -> MessageOut:
    payload = _message_payload(db, message_id)
    assert payload is not None
    hub.publish(
        chat_service.member_user_ids(db, conversation_id),
        {"type": "message.new", "conversation_id": conversation_id, "message": payload},
    )
    return MessageOut.model_validate(payload)


def _push_conversation_changed(user_ids: list[int], conversation_id: int) -> None:
    hub.publish(user_ids, {"type": "conversation.updated", "conversation_id": conversation_id})


def _ice_servers() -> list[dict[str, Any]]:
    servers: list[dict[str, Any]] = [
        {"urls": ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"]}
    ]
    if settings.webrtc_turn_url:
        servers.append(
            {
                "urls": [settings.webrtc_turn_url],
                "username": settings.webrtc_turn_username or "",
                "credential": settings.webrtc_turn_credential or "",
            }
        )
    return servers


# ---------------------------------------------------------------------------
# Bootstrap / lists
# ---------------------------------------------------------------------------


@router.get("/bootstrap", response_model=ChatBootstrap)
def bootstrap(db: Session = Depends(get_db), user: User = Depends(chat_member)) -> ChatBootstrap:
    chat_service.ensure_default_group(db)
    db.commit()
    messaging = site_settings_service.get_messaging(db)
    return ChatBootstrap(
        me=chat_service.get_chat_user(db, user),
        permissions=ChatPermissions(
            can_create_groups=user.role.value == "admin",
            allow_video_uploads=messaging.allow_video_uploads,
            allow_calls=messaging.allow_calls,
            client_direct_messages=messaging.client_direct_messages,
        ),
        limits=ChatLimits(
            image_mb=settings.chat_max_image_mb,
            video_mb=settings.chat_max_video_mb,
            audio_mb=settings.chat_max_audio_mb,
            file_mb=settings.chat_max_file_mb,
        ),
        ice_servers=_ice_servers(),
        unread_total=chat_service.unread_total(db, user),
    )


@router.get("/conversations", response_model=list[ConversationOut])
def list_conversations(
    db: Session = Depends(get_db), user: User = Depends(chat_member)
) -> list[ConversationOut]:
    chat_service.ensure_default_group(db)
    db.commit()
    return chat_service.list_conversations(db, user)


@router.get("/unread", response_model=UnreadTotal)
def unread(db: Session = Depends(get_db), user: User = Depends(chat_member)) -> UnreadTotal:
    return UnreadTotal(total=chat_service.unread_total(db, user))


@router.get("/contacts", response_model=list[ChatUser])
def contacts(db: Session = Depends(get_db), user: User = Depends(chat_member)) -> list[ChatUser]:
    return chat_service.list_contacts(db, user)


# ---------------------------------------------------------------------------
# Conversations
# ---------------------------------------------------------------------------


@router.post("/conversations/direct", response_model=ConversationOut)
def open_direct(
    payload: CreateDirectRequest,
    db: Session = Depends(get_db),
    user: User = Depends(chat_member),
) -> ConversationOut:
    conv = chat_service.get_or_create_direct(db, user, payload.user_id)
    db.commit()
    return chat_service.conversation_summary(db, user, conv)


@router.post("/conversations", response_model=ConversationDetail, status_code=status.HTTP_201_CREATED)
def create_group(
    payload: CreateGroupRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> ConversationDetail:
    conv, message = chat_service.create_group(
        db, admin, payload.name, payload.description, payload.member_ids
    )
    log_action(db, admin, "create_chat_group", "chat_conversation", conv.id, request)
    db.commit()
    member_ids = chat_service.member_user_ids(db, conv.id)
    _push_conversation_changed(member_ids, conv.id)
    _push_message(db, conv.id, message.id)
    return chat_service.conversation_detail(db, admin, conv)


@router.get("/conversations/{conversation_id}", response_model=ConversationDetail)
def get_conversation(
    conversation_id: int, db: Session = Depends(get_db), user: User = Depends(chat_member)
) -> ConversationDetail:
    conv, _member = chat_service.require_member(db, conversation_id, user)
    return chat_service.conversation_detail(db, user, conv)


@router.patch("/conversations/{conversation_id}", response_model=ConversationDetail)
def update_conversation(
    conversation_id: int,
    payload: UpdateConversationRequest,
    db: Session = Depends(get_db),
    user: User = Depends(chat_member),
) -> ConversationDetail:
    conv, member = chat_service.require_member(db, conversation_id, user)
    chat_service.require_manager(user, conv, member)
    messages = chat_service.update_group(db, user, conv, payload.name, payload.description)
    db.commit()
    member_ids = chat_service.member_user_ids(db, conv.id)
    _push_conversation_changed(member_ids, conv.id)
    for message in messages:
        _push_message(db, conv.id, message.id)
    return chat_service.conversation_detail(db, user, conv)


@router.delete("/conversations/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_conversation(
    conversation_id: int,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> Response:
    conv, _member = chat_service.require_member(db, conversation_id, admin)
    member_ids = chat_service.delete_group(db, admin, conv)
    log_action(db, admin, "delete_chat_group", "chat_conversation", conversation_id, request)
    db.commit()
    hub.publish(member_ids, {"type": "conversation.removed", "conversation_id": conversation_id})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/conversations/{conversation_id}/members", response_model=ConversationDetail)
def add_members(
    conversation_id: int,
    payload: AddMembersRequest,
    db: Session = Depends(get_db),
    user: User = Depends(chat_member),
) -> ConversationDetail:
    conv, member = chat_service.require_member(db, conversation_id, user)
    chat_service.require_manager(user, conv, member)
    _added, message = chat_service.add_members(db, user, conv, payload.user_ids)
    db.commit()
    _push_conversation_changed(chat_service.member_user_ids(db, conv.id), conv.id)
    if message is not None:
        _push_message(db, conv.id, message.id)
    return chat_service.conversation_detail(db, user, conv)


@router.delete(
    "/conversations/{conversation_id}/members/{user_id}", status_code=status.HTTP_204_NO_CONTENT
)
def remove_member(
    conversation_id: int,
    user_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(chat_member),
) -> Response:
    conv, member = chat_service.require_member(db, conversation_id, user)
    if user_id != user.id:
        chat_service.require_manager(user, conv, member)
    message = chat_service.remove_member(db, user, conv, user_id)
    db.commit()
    remaining = chat_service.member_user_ids(db, conv.id)
    _push_conversation_changed(remaining, conv.id)
    _push_message(db, conv.id, message.id)
    hub.publish([user_id], {"type": "conversation.removed", "conversation_id": conv.id})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.patch(
    "/conversations/{conversation_id}/members/{user_id}", response_model=ConversationDetail
)
def update_member(
    conversation_id: int,
    user_id: int,
    payload: UpdateMemberRequest,
    db: Session = Depends(get_db),
    user: User = Depends(chat_member),
) -> ConversationDetail:
    conv, member = chat_service.require_member(db, conversation_id, user)
    chat_service.require_manager(user, conv, member)
    message = chat_service.update_member(
        db, user, conv, user_id, payload.is_muted, payload.chat_role
    )
    db.commit()
    _push_conversation_changed(chat_service.member_user_ids(db, conv.id), conv.id)
    if message is not None:
        _push_message(db, conv.id, message.id)
    return chat_service.conversation_detail(db, user, conv)


# ---------------------------------------------------------------------------
# Messages
# ---------------------------------------------------------------------------


@router.get("/conversations/{conversation_id}/messages", response_model=MessagePage)
def list_messages(
    conversation_id: int,
    before_id: int | None = Query(None),
    limit: int = Query(40, ge=1, le=60),
    db: Session = Depends(get_db),
    user: User = Depends(chat_member),
) -> MessagePage:
    conv, _member = chat_service.require_member(db, conversation_id, user)
    return chat_service.list_messages(db, conv, before_id, limit)


@router.post("/conversations/{conversation_id}/messages", response_model=MessageOut)
def send_message(
    conversation_id: int,
    payload: SendMessageRequest,
    db: Session = Depends(get_db),
    user: User = Depends(chat_member),
) -> MessageOut:
    conv, member = chat_service.require_member(db, conversation_id, user)
    message = chat_service.create_text_message(
        db, user, conv, member, payload.body, payload.reply_to_id
    )
    db.commit()
    return _push_message(db, conv.id, message.id)


@router.post("/conversations/{conversation_id}/attachments", response_model=MessageOut)
def send_attachment(
    conversation_id: int,
    request: Request,
    file: UploadFile = File(...),
    body: str | None = Form(default=None),
    reply_to_id: int | None = Form(default=None),
    db: Session = Depends(get_db),
    user: User = Depends(chat_member),
) -> MessageOut:
    declared_length = request.headers.get("content-length")
    if declared_length and declared_length.isdigit():
        if int(declared_length) > chat_media.max_upload_bytes() + 1024 * 1024:
            raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "That file is too large.")

    conv, member = chat_service.require_member(db, conversation_id, user)
    chat_service.require_can_post(db, user, conv, member)
    messaging = site_settings_service.get_messaging(db)
    stored = chat_media.store_upload(
        file.file, file.filename or "", file.content_type, messaging.allow_video_uploads
    )
    try:
        message = chat_service.create_attachment_message(
            db, user, conv, member, stored, body, reply_to_id
        )
        db.commit()
    except Exception:
        chat_media.delete_attachment(stored.relative_path)
        raise
    return _push_message(db, conv.id, message.id)


@router.delete("/messages/{message_id}", response_model=MessageOut)
def delete_message(
    message_id: int, db: Session = Depends(get_db), user: User = Depends(chat_member)
) -> MessageOut:
    message, conv, member = chat_service.get_message_for_member(db, user, message_id)
    chat_service.delete_message(db, user, message, conv, member)
    db.commit()
    payload = _message_payload(db, message_id)
    assert payload is not None
    hub.publish(
        chat_service.member_user_ids(db, conv.id),
        {"type": "message.updated", "conversation_id": conv.id, "message": payload},
    )
    return MessageOut.model_validate(payload)


def _react(db: Session, user: User, message_id: int, emoji: str | None) -> MessageOut:
    message, conv, _member = chat_service.get_message_for_member(db, user, message_id)
    chat_service.set_reaction(db, user, message, emoji)
    db.commit()
    payload = _message_payload(db, message_id)
    assert payload is not None
    hub.publish(
        chat_service.member_user_ids(db, conv.id),
        {"type": "message.updated", "conversation_id": conv.id, "message": payload},
    )
    return MessageOut.model_validate(payload)


@router.put("/messages/{message_id}/reaction", response_model=MessageOut)
def react(
    message_id: int,
    payload: ReactionRequest,
    db: Session = Depends(get_db),
    user: User = Depends(chat_member),
) -> MessageOut:
    return _react(db, user, message_id, payload.emoji)


@router.delete("/messages/{message_id}/reaction", response_model=MessageOut)
def unreact(
    message_id: int, db: Session = Depends(get_db), user: User = Depends(chat_member)
) -> MessageOut:
    return _react(db, user, message_id, None)


@router.post("/conversations/{conversation_id}/read", response_model=UnreadTotal)
def mark_read(
    conversation_id: int,
    payload: MarkReadRequest,
    db: Session = Depends(get_db),
    user: User = Depends(chat_member),
) -> UnreadTotal:
    conv, member = chat_service.require_member(db, conversation_id, user)
    changed = chat_service.mark_read(db, conv, member, payload.message_id)
    db.commit()
    if changed:
        hub.publish(
            chat_service.member_user_ids(db, conv.id),
            {
                "type": "read",
                "conversation_id": conv.id,
                "user_id": user.id,
                "message_id": member.last_read_message_id,
            },
        )
    return UnreadTotal(total=chat_service.unread_total(db, user))


@router.get("/files/{message_id}")
def get_file(
    message_id: int,
    t: str = Query(...),
    download: bool = Query(False),
    db: Session = Depends(get_db),
) -> FileResponse:
    """Signed-link download so <img>/<video>/<audio> tags can load (and
    stream with HTTP Range) without an Authorization header. Links are only
    handed to conversation members and expire after a few hours."""
    if not chat_service.verify_file_token(t, message_id):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This link has expired. Reopen the chat.")
    message = db.get(ChatMessage, message_id)
    if message is None or message.is_deleted or not message.attachment_path:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "File not found.")
    path = chat_media.absolute_path(message.attachment_path)
    if path is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "File not found.")
    mime = message.attachment_mime or mimetypes.guess_type(path)[0] or "application/octet-stream"
    is_inline = not download and mime.split("/")[0] in ("image", "video", "audio")
    return FileResponse(
        path,
        media_type=mime,
        filename=message.attachment_name or "file",
        content_disposition_type="inline" if is_inline else "attachment",
        headers={"Cache-Control": "private, max-age=3600"},
    )


# ---------------------------------------------------------------------------
# WebSocket
# ---------------------------------------------------------------------------


def _with_db(fn, *args):
    db = SessionLocal()
    try:
        return fn(db, *args)
    finally:
        db.close()


async def _db(fn, *args):
    return await run_in_threadpool(_with_db, fn, *args)


async def _write_call_log(
    conversation_id: int, caller_id: int, media: str, status_: str, duration: int
) -> dict[str, Any] | None:
    message = await _db(
        chat_service.create_call_log, conversation_id, caller_id, media, status_, duration
    )
    return message.model_dump(mode="json") if message else None


calls.write_log = _write_call_log


def _authenticate(db: Session, token: str | None) -> tuple[dict[str, Any], set[int]] | None:
    user = chat_service.authenticate_socket_user(db, token)
    if user is None:
        return None
    info = chat_service.get_chat_user(db, user).model_dump(mode="json")
    return info, chat_service.contact_ids_for(db, user.id)


def _typing_targets(db: Session, conversation_id: int, user_id: int) -> list[int] | None:
    if chat_service.get_member(db, conversation_id, user_id) is None:
        return None
    return chat_service.member_user_ids(db, conversation_id)


def _int(value: Any) -> int | None:
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


async def _handle_event(conn: Connection, event: dict[str, Any]) -> None:
    kind = event.get("type")
    if kind == "ping":
        await conn.send({"type": "pong"})
        return

    if kind == "typing":
        conversation_id = _int(event.get("conversation_id"))
        if conversation_id is None:
            return
        now = time.monotonic()
        if now - conn.last_typing.get(conversation_id, 0) < 2:
            return
        conn.last_typing[conversation_id] = now
        targets = await _db(_typing_targets, conversation_id, conn.user_id)
        if targets:
            await hub.send_to_users(
                [uid for uid in targets if uid != conn.user_id],
                {
                    "type": "typing",
                    "conversation_id": conversation_id,
                    "user_id": conn.user_id,
                    "name": conn.user_info.get("name"),
                },
            )
        return

    if kind == "call.start":
        conversation_id = _int(event.get("conversation_id"))
        if conversation_id is None:
            return
        context = await _db(chat_service.call_context, conversation_id, conn.user_id)
        if context is None:
            await conn.send({"type": "call.error", "message": "Conversation not found."})
        elif not context.get("allowed"):
            await conn.send({"type": "call.error", "message": context.get("reason")})
        else:
            await calls.start(conn, context, conversation_id, str(event.get("media") or "video"))
        return

    call_id = str(event.get("call_id") or "")
    if kind == "call.join":
        await calls.join(conn, call_id)
    elif kind == "call.decline":
        await calls.decline(conn, call_id)
    elif kind == "call.leave":
        await calls.leave(conn, call_id)
    elif kind == "call.media":
        await calls.media_state(
            conn, call_id, bool(event.get("audio", True)), bool(event.get("video", True))
        )
    elif kind == "rtc.signal":
        to_user = _int(event.get("to"))
        if to_user is not None:
            await calls.relay(conn, call_id, to_user, event.get("data"))


async def _safe_close(websocket: WebSocket, code: int) -> None:
    try:
        await websocket.close(code=code)
    except RuntimeError:
        # The client already went away; the socket is closed either way.
        pass


@router.websocket("/ws")
async def chat_socket(websocket: WebSocket) -> None:
    origin = websocket.headers.get("origin")
    if origin and origin not in settings.cors_origin_list:
        await websocket.close(code=4403)
        return
    await websocket.accept()
    hub.bind_loop(asyncio.get_running_loop())

    # The browser can't set an Authorization header on a WebSocket, so the
    # access token is sent as the first message (never in the URL, where it
    # would end up in logs).
    try:
        raw = await asyncio.wait_for(websocket.receive_text(), timeout=10)
        first = json.loads(raw)
    except WebSocketDisconnect:
        # The page was closed/reloaded mid-handshake: nothing to clean up.
        return
    except Exception:
        await _safe_close(websocket, 4401)
        return
    token = first.get("token") if isinstance(first, dict) and first.get("type") == "auth" else None
    auth = await _db(_authenticate, token)
    if auth is None:
        await _safe_close(websocket, 4401)
        return
    user_info, contacts = auth

    conn = Connection(websocket, user_info["id"], user_info)
    conn.contacts = contacts
    first_connection = hub.add(conn)
    await conn.send(
        {
            "type": "ready",
            "user": user_info,
            "online_user_ids": hub.online_among(contacts),
            "ringing": [c.summary() for c in calls.ringing_for(conn.user_id) if c.answered_at is None],
            "active_calls": [
                c.summary() for c in calls.calls.values() if conn.user_id in c.member_ids
            ],
        }
    )
    if first_connection:
        await hub.send_to_users(
            contacts, {"type": "presence", "user_id": conn.user_id, "online": True}
        )

    try:
        while True:
            raw = await websocket.receive_text()
            if len(raw) > 256_000:
                continue
            try:
                event = json.loads(raw)
            except json.JSONDecodeError:
                continue
            if isinstance(event, dict):
                try:
                    await _handle_event(conn, event)
                except Exception:
                    logger.exception("Chat socket event failed: %s", event.get("type"))
    except WebSocketDisconnect:
        pass
    except Exception:
        logger.exception("Chat socket closed unexpectedly.")
    finally:
        last_connection = hub.remove(conn)
        await calls.handle_disconnect(conn)
        if last_connection:
            await hub.send_to_users(
                conn.contacts, {"type": "presence", "user_id": conn.user_id, "online": False}
            )
