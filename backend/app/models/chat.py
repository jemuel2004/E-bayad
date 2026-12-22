import enum
from datetime import datetime

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.mixins import TimestampMixin


class ConversationKind(str, enum.Enum):
    group = "group"
    direct = "direct"


class ChatMemberRole(str, enum.Enum):
    admin = "admin"
    member = "member"


class MessageKind(str, enum.Enum):
    text = "text"
    image = "image"
    video = "video"
    audio = "audio"
    file = "file"
    system = "system"
    call = "call"


class ChatConversation(Base, TimestampMixin):
    """A group chat (created and managed by an Admin) or a 1:1 direct chat.

    The single `is_default` group is the boarding-house community chat:
    every verified Client and every Admin is kept in it automatically.
    `direct_key` ("<smaller user id>:<larger user id>") makes a direct chat
    between the same two people unique, so "Message" always reopens the same
    thread instead of creating duplicates.
    """

    __tablename__ = "chat_conversations"

    id: Mapped[int] = mapped_column(primary_key=True)
    kind: Mapped[ConversationKind] = mapped_column(Enum(ConversationKind), index=True)
    name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_default: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    direct_key: Mapped[str | None] = mapped_column(String(64), unique=True, nullable=True)
    created_by_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    last_message_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, index=True
    )

    members: Mapped[list["ChatMember"]] = relationship(
        back_populates="conversation", cascade="all, delete-orphan"
    )


class ChatMember(Base, TimestampMixin):
    __tablename__ = "chat_members"
    __table_args__ = (UniqueConstraint("conversation_id", "user_id", name="uq_chat_member"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    conversation_id: Mapped[int] = mapped_column(
        ForeignKey("chat_conversations.id", ondelete="CASCADE"), index=True
    )
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    role: Mapped[ChatMemberRole] = mapped_column(
        Enum(ChatMemberRole), default=ChatMemberRole.member
    )
    # A muted member can still read the group but cannot post in it.
    is_muted: Mapped[bool] = mapped_column(Boolean, default=False)
    last_read_message_id: Mapped[int | None] = mapped_column(Integer, nullable=True)

    conversation: Mapped["ChatConversation"] = relationship(back_populates="members")
    user: Mapped["User"] = relationship()


class ChatMessage(Base, TimestampMixin):
    __tablename__ = "chat_messages"
    __table_args__ = (Index("ix_chat_messages_conversation_id_id", "conversation_id", "id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    conversation_id: Mapped[int] = mapped_column(
        ForeignKey("chat_conversations.id", ondelete="CASCADE")
    )
    # NULL for system messages (e.g. "Admin added Maria").
    sender_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    kind: Mapped[MessageKind] = mapped_column(Enum(MessageKind), default=MessageKind.text)
    body: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Attachments live under uploads/chat and are never statically mounted;
    # they are only served through the signed /chat/files endpoint.
    attachment_path: Mapped[str | None] = mapped_column(String(512), nullable=True)
    attachment_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    attachment_mime: Mapped[str | None] = mapped_column(String(100), nullable=True)
    attachment_size: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # Extra structured data: image width/height, call status/duration, ...
    meta: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    reply_to_id: Mapped[int | None] = mapped_column(
        ForeignKey("chat_messages.id", ondelete="SET NULL"), nullable=True
    )
    # "Unsend" is a soft delete: the bubble stays as "Message removed" so
    # replies and the conversation flow still make sense.
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    deleted_by_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

    sender: Mapped["User | None"] = relationship(foreign_keys=[sender_id])
    reply_to: Mapped["ChatMessage | None"] = relationship(remote_side=[id])
    reactions: Mapped[list["ChatReaction"]] = relationship(
        back_populates="message", cascade="all, delete-orphan"
    )


class ChatReaction(Base, TimestampMixin):
    """One reaction per person per message (changing it replaces it)."""

    __tablename__ = "chat_reactions"
    __table_args__ = (UniqueConstraint("message_id", "user_id", name="uq_chat_reaction_user"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    message_id: Mapped[int] = mapped_column(
        ForeignKey("chat_messages.id", ondelete="CASCADE"), index=True
    )
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    emoji: Mapped[str] = mapped_column(String(32))

    message: Mapped["ChatMessage"] = relationship(back_populates="reactions")
