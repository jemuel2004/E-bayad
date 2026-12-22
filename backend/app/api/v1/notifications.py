"""Notifications for whoever is signed in (admin, client or visitor).

Backs the Facebook-style bell panel and the Notifications page: All /
Unread filter, "see older" paging, mark read/unread, mark all read and
remove. New notifications also arrive instantly over the realtime socket
(see services/live_updates.py); these endpoints are the source of truth.
"""

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.notification import Notification
from app.models.user import User
from app.schemas.notification import NotificationOut, NotificationPage, UnreadCount
from app.services.live_updates import notify_notifications_changed

router = APIRouter(prefix="/notifications", tags=["notifications"])


def _unread_count(db: Session, user: User) -> int:
    return (
        db.query(Notification)
        .filter(Notification.user_id == user.id, Notification.is_read.is_(False))
        .count()
    )


def _own_or_404(db: Session, user: User, notification_id: int) -> Notification:
    notification = (
        db.query(Notification)
        .options(selectinload(Notification.actor))
        .filter(Notification.id == notification_id, Notification.user_id == user.id)
        .one_or_none()
    )
    if notification is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Notification not found.")
    return notification


@router.get("", response_model=NotificationPage)
def list_notifications(
    filter: Literal["all", "unread"] = Query("all"),
    before_id: int | None = Query(None),
    limit: int = Query(20, ge=1, le=50),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> NotificationPage:
    query = (
        db.query(Notification)
        .options(selectinload(Notification.actor))
        .filter(Notification.user_id == user.id)
    )
    if filter == "unread":
        query = query.filter(Notification.is_read.is_(False))
    if before_id is not None:
        query = query.filter(Notification.id < before_id)
    rows = query.order_by(Notification.id.desc()).limit(limit + 1).all()
    return NotificationPage(
        items=[NotificationOut.model_validate(n) for n in rows[:limit]],
        unread_count=_unread_count(db, user),
        has_more=len(rows) > limit,
    )


@router.get("/unread-count", response_model=UnreadCount)
def unread_count(
    db: Session = Depends(get_db), user: User = Depends(get_current_user)
) -> UnreadCount:
    return UnreadCount(unread_count=_unread_count(db, user))


def _set_read(db: Session, user: User, notification_id: int, value: bool) -> NotificationOut:
    notification = _own_or_404(db, user, notification_id)
    if notification.is_read != value:
        notification.is_read = value
        db.commit()
        db.refresh(notification)
    return NotificationOut.model_validate(notification)


@router.post("/{notification_id}/read", response_model=NotificationOut)
def mark_read(
    notification_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)
) -> NotificationOut:
    return _set_read(db, user, notification_id, True)


@router.post("/{notification_id}/unread", response_model=NotificationOut)
def mark_unread(
    notification_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)
) -> NotificationOut:
    return _set_read(db, user, notification_id, False)


@router.post("/read-all", response_model=UnreadCount)
def mark_all_read(
    db: Session = Depends(get_db), user: User = Depends(get_current_user)
) -> UnreadCount:
    db.query(Notification).filter(
        Notification.user_id == user.id, Notification.is_read.is_(False)
    ).update({"is_read": True}, synchronize_session=False)
    db.commit()
    # A bulk update isn't visible to the session events - tell other tabs.
    notify_notifications_changed(user.id)
    return UnreadCount(unread_count=0)


@router.delete("/{notification_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove(
    notification_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)
) -> Response:
    notification = _own_or_404(db, user, notification_id)
    db.delete(notification)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
