from fastapi import HTTPException, Request, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.billing import BillingRecord
from app.models.client_profile import ClientProfile
from app.models.reservation import Reservation, ReservationStatus
from app.models.room import Room, RoomStatus
from app.models.user import User
from app.schemas.room import RoomDeletionCheck
from app.services.audit_service import log_action
from app.services.image_service import delete_uploaded_file

# Statuses that still represent a live, unresolved reservation - a room
# with any of these must never be deleted or silently orphaned.
_ACTIVE_STATUSES = (
    ReservationStatus.pending,
    ReservationStatus.approved,
)


def can_delete_room(db: Session, room_id: int) -> RoomDeletionCheck:
    """The one centralized check for room deletion safety - checks pending
    reservations, approved reservations, active rentals, assigned clients,
    and billing history. Used by both the standalone check endpoint and the
    delete endpoint itself, so there is exactly one place this logic lives."""
    counts = dict(
        db.query(Reservation.status, func.count(Reservation.id))
        .filter(Reservation.room_id == room_id)
        .group_by(Reservation.status)
        .all()
    )

    pending = counts.get(ReservationStatus.pending, 0)
    approved = counts.get(ReservationStatus.approved, 0)
    inactive = sum(
        n for st, n in counts.items() if st not in _ACTIVE_STATUSES
    )

    has_assigned_client = (
        db.query(ClientProfile.id).filter(ClientProfile.assigned_room_id == room_id).first()
        is not None
    )
    has_billing_history = (
        db.query(BillingRecord.id).filter(BillingRecord.room_id == room_id).first() is not None
    )

    blockers: list[str] = []
    if pending or approved:
        blockers.append("active reservation requests")
    if has_assigned_client:
        blockers.append("an assigned client")
    if has_billing_history:
        blockers.append("billing history")

    if blockers:
        reason = f"This room cannot be deleted because it has {', '.join(blockers)}."
    elif inactive:
        reason = (
            "This room has cancelled or rejected reservation records. Unlink them from "
            "Reservation Management first, or archive the room instead to preserve history."
        )
    else:
        reason = None

    return RoomDeletionCheck(
        can_delete=reason is None,
        reason=reason,
        pending_reservations=pending,
        approved_reservations=approved,
        inactive_reservations=inactive,
        has_assigned_client=has_assigned_client,
        has_billing_history=has_billing_history,
    )


def delete_room(db: Session, admin: User, room: Room, request: Request) -> None:
    check = can_delete_room(db, room.id)
    if not check.can_delete:
        raise HTTPException(status.HTTP_409_CONFLICT, detail=check.model_dump())

    image_urls = [img.file_path for img in room.images]

    log_action(db, admin, "delete", "room", room.id, request)
    db.delete(room)
    db.flush()

    for url in image_urls:
        delete_uploaded_file(url, "rooms")


def archive_room(db: Session, admin: User, room: Room, request: Request) -> None:
    if room.status == RoomStatus.archived:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This room is already archived.")
    room.status = RoomStatus.archived
    log_action(db, admin, "archive_room", "room", room.id, request)


def reactivate_room(db: Session, admin: User, room: Room, request: Request) -> None:
    if room.status != RoomStatus.archived:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This room is not archived.")
    room.status = RoomStatus.available
    log_action(db, admin, "reactivate_room", "room", room.id, request)
