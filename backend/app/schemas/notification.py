from datetime import datetime

from pydantic import BaseModel, ConfigDict


class NotificationActor(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    avatar_url: str | None


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    message: str
    type: str
    is_read: bool
    created_at: datetime
    link: str | None = None
    actor: NotificationActor | None = None


class NotificationListResponse(BaseModel):
    items: list[NotificationOut]
    total: int
    unread_count: int


class NotificationPage(BaseModel):
    items: list[NotificationOut]
    unread_count: int
    has_more: bool


class UnreadCount(BaseModel):
    unread_count: int
