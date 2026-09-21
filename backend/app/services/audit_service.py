from fastapi import Request
from sqlalchemy.orm import Session

from app.models.audit_log import AuditLog
from app.models.user import User


def log_action(
    db: Session,
    user: User,
    action: str,
    entity: str,
    entity_id: int | None,
    request: Request,
    extra: dict | None = None,
) -> None:
    db.add(
        AuditLog(
            user_id=user.id,
            action=action,
            entity=entity,
            entity_id=entity_id,
            ip_address=request.client.host if request.client else None,
            extra_data=extra,
        )
    )
