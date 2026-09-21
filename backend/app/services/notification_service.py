from sqlalchemy.orm import Session

from app.models.notification import Notification
from app.models.user import User, UserRole, UserStatus


def create_notification(db: Session, user_id: int, message: str, notif_type: str = "info") -> None:
    """Single place a Notification row is created from. Does not commit -
    callers include this in their own transaction alongside the state
    change it's about (e.g. reservation approval)."""
    db.add(Notification(user_id=user_id, message=message, type=notif_type))


def notify_admins(db: Session, message: str, notif_type: str = "info") -> None:
    """Fan out a notification to every approved admin account."""
    admins = (
        db.query(User)
        .filter(User.role == UserRole.admin, User.status == UserStatus.approved)
        .all()
    )
    for admin in admins:
        create_notification(db, admin.id, message, notif_type)
