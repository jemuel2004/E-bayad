import math
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import or_
from sqlalchemy.orm import Session, selectinload

from app.api.deps import require_role
from app.core.database import get_db
from app.models.credential import UserCredential
from app.models.reservation import Reservation, ReservationPayment, ReservationStatus
from app.models.room import Room
from app.models.user import User
from app.schemas.reservation import (
    PaginatedReservations,
    RejectProofRequest,
    RejectReservationRequest,
    ReservationAdminPublic,
    ReservationDeletionCheck,
)
from app.services import reservation_service

router = APIRouter(prefix="/admin/reservations", tags=["admin-reservations"])

_LOAD_OPTIONS = (
    selectinload(Reservation.room).selectinload(Room.images),
    selectinload(Reservation.user).selectinload(User.credential),
    selectinload(Reservation.down_payment),
)


def _get_reservation_or_404(db: Session, reservation_id: int) -> Reservation:
    reservation = db.get(Reservation, reservation_id, options=list(_LOAD_OPTIONS))
    if reservation is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Reservation not found.")
    return reservation


@router.get("", response_model=PaginatedReservations)
def list_reservations(
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=50),
    status_filter: ReservationStatus | None = Query(None, alias="status"),
    archived: bool = Query(False),
    search: str | None = Query(None, max_length=100),
    date_from: date | None = Query(None),
    date_to: date | None = Query(None),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_role("admin")),
) -> PaginatedReservations:
    # Archived reservations are excluded from every default/status view and
    # only ever shown when the Admin explicitly asks for them.
    query = db.query(Reservation).options(*_LOAD_OPTIONS).filter(Reservation.is_archived == archived)

    if status_filter is not None:
        query = query.filter(Reservation.status == status_filter)
    if date_from is not None:
        query = query.filter(Reservation.created_at >= date_from)
    if date_to is not None:
        query = query.filter(Reservation.created_at <= date_to)
    if search:
        like = f"%{search}%"
        query = (
            query.join(User, Reservation.user_id == User.id)
            .join(Room, Reservation.room_id == Room.id)
            .outerjoin(UserCredential, UserCredential.user_id == User.id)
            .outerjoin(ReservationPayment, ReservationPayment.reservation_id == Reservation.id)
            .filter(
                or_(
                    User.name.ilike(like),
                    User.email.ilike(like),
                    Room.room_number.ilike(like),
                    ReservationPayment.reference_number.ilike(like),
                )
            )
        )

    total = query.distinct().count()
    reservations = (
        query.distinct()
        .order_by(Reservation.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    return PaginatedReservations(
        items=[ReservationAdminPublic.model_validate(r) for r in reservations],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=math.ceil(total / page_size) if total else 0,
    )


@router.get("/{reservation_id}", response_model=ReservationAdminPublic)
def get_reservation(
    reservation_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_role("admin")),
) -> Reservation:
    return _get_reservation_or_404(db, reservation_id)


@router.post("/{reservation_id}/approve", response_model=ReservationAdminPublic)
def approve_reservation(
    reservation_id: int,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> Reservation:
    reservation = _get_reservation_or_404(db, reservation_id)
    reservation_service.approve_reservation(db, admin, reservation, request)
    db.commit()
    db.refresh(reservation)
    return reservation


@router.post("/{reservation_id}/reject", response_model=ReservationAdminPublic)
def reject_reservation(
    reservation_id: int,
    payload: RejectReservationRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> Reservation:
    reservation = _get_reservation_or_404(db, reservation_id)
    reservation_service.reject_reservation(db, admin, reservation, payload.reason, request)
    db.commit()
    db.refresh(reservation)
    return reservation


@router.post("/{reservation_id}/verify-proof", response_model=ReservationAdminPublic)
def verify_proof(
    reservation_id: int,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> Reservation:
    reservation = _get_reservation_or_404(db, reservation_id)
    reservation_service.verify_payment_proof(db, admin, reservation, request)
    db.commit()
    db.refresh(reservation)
    return reservation


@router.post("/{reservation_id}/reject-proof", response_model=ReservationAdminPublic)
def reject_proof(
    reservation_id: int,
    payload: RejectProofRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> Reservation:
    reservation = _get_reservation_or_404(db, reservation_id)
    reservation_service.reject_payment_proof(db, admin, reservation, payload.reason, request)
    db.commit()
    db.refresh(reservation)
    return reservation


@router.post("/{reservation_id}/unlink-room", response_model=ReservationAdminPublic)
def unlink_room(
    reservation_id: int,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> Reservation:
    """Detaches a cancelled/rejected reservation from its room so the room
    can be deleted - part of the safe cleanup flow for test/rejected
    reservations. Never deletes the reservation itself."""
    reservation = _get_reservation_or_404(db, reservation_id)
    reservation_service.unlink_room_from_reservation(db, admin, reservation, request)
    db.commit()
    db.refresh(reservation)
    return reservation


@router.get("/{reservation_id}/deletion-check", response_model=ReservationDeletionCheck)
def check_reservation_deletion(
    reservation_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_role("admin")),
) -> ReservationDeletionCheck:
    _get_reservation_or_404(db, reservation_id)
    return reservation_service.can_delete_reservation(db, reservation_id)


@router.delete("/{reservation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_reservation(
    reservation_id: int,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> None:
    reservation = _get_reservation_or_404(db, reservation_id)
    reservation_service.delete_reservation(db, admin, reservation, request)
    db.commit()


@router.post("/{reservation_id}/archive", response_model=ReservationAdminPublic)
def archive_reservation(
    reservation_id: int,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> Reservation:
    reservation = _get_reservation_or_404(db, reservation_id)
    reservation_service.archive_reservation(db, admin, reservation, request)
    db.commit()
    db.refresh(reservation)
    return reservation


@router.post("/{reservation_id}/reactivate", response_model=ReservationAdminPublic)
def reactivate_reservation(
    reservation_id: int,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> Reservation:
    reservation = _get_reservation_or_404(db, reservation_id)
    reservation_service.reactivate_reservation(db, admin, reservation, request)
    db.commit()
    db.refresh(reservation)
    return reservation
