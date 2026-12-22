from datetime import datetime

from pydantic import BaseModel, Field


class ChatUser(BaseModel):
    id: int
    name: str
    avatar_url: str | None
    role: str  # "admin" | "client"
    subtitle: str | None = None  # e.g. "Room 3" or "Administrator"


class AttachmentOut(BaseModel):
    url: str
    download_url: str
    name: str
    mime: str
    size: int
    width: int | None = None
    height: int | None = None


class ReplyPreview(BaseModel):
    id: int
    kind: str
    preview: str
    sender_name: str | None
    is_deleted: bool


class ReactionSummary(BaseModel):
    emoji: str
    count: int
    user_ids: list[int]


class MessageOut(BaseModel):
    id: int
    conversation_id: int
    kind: str
    body: str | None
    sender: ChatUser | None
    created_at: datetime
    attachment: AttachmentOut | None
    meta: dict | None
    reply_to: ReplyPreview | None
    reactions: list[ReactionSummary]
    is_deleted: bool


class MessagePreview(BaseModel):
    id: int
    kind: str
    preview: str
    sender_id: int | None
    sender_name: str | None
    created_at: datetime


class MemberOut(BaseModel):
    user: ChatUser
    chat_role: str  # "admin" | "member"
    is_muted: bool
    is_online: bool
    last_read_message_id: int | None


class ConversationOut(BaseModel):
    id: int
    kind: str  # "group" | "direct"
    name: str
    description: str | None
    is_default: bool
    avatar_url: str | None
    other_user: ChatUser | None
    member_count: int
    last_message: MessagePreview | None
    last_message_at: datetime | None
    unread_count: int
    is_muted: bool
    can_post: bool
    can_manage: bool
    can_call: bool


class ConversationDetail(ConversationOut):
    members: list[MemberOut]


class MessagePage(BaseModel):
    items: list[MessageOut]
    has_more: bool


class ChatLimits(BaseModel):
    image_mb: int
    video_mb: int
    audio_mb: int
    file_mb: int


class ChatPermissions(BaseModel):
    can_create_groups: bool
    allow_video_uploads: bool
    allow_calls: bool
    client_direct_messages: bool


class ChatBootstrap(BaseModel):
    me: ChatUser
    permissions: ChatPermissions
    limits: ChatLimits
    ice_servers: list[dict]
    unread_total: int


class UnreadTotal(BaseModel):
    total: int


class CreateDirectRequest(BaseModel):
    user_id: int


class CreateGroupRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=500)
    member_ids: list[int] = Field(default_factory=list, max_length=500)


class UpdateConversationRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=500)


class AddMembersRequest(BaseModel):
    user_ids: list[int] = Field(min_length=1, max_length=500)


class UpdateMemberRequest(BaseModel):
    is_muted: bool | None = None
    chat_role: str | None = Field(default=None, pattern="^(admin|member)$")


class SendMessageRequest(BaseModel):
    body: str = Field(min_length=1, max_length=4000)
    reply_to_id: int | None = None


class ReactionRequest(BaseModel):
    emoji: str = Field(min_length=1, max_length=16)


class MarkReadRequest(BaseModel):
    message_id: int
