import os
from decimal import Decimal, InvalidOperation

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_current_user
from app.core.config import settings
from app.core.database import get_db
from app.models.reservation import Reservation
from app.models.room import Room
from app.models.user import User, UserRole
from app.schemas.reservation import ReservationCreate, ReservationPublic
from app.services import reservation_service, site_settings_service
from app.services.audit_service import log_action

router = APIRouter(prefix="/reservations", tags=["reservations"])


@router.get("/down-payment-amount")
def get_down_payment_amount(db: Session = Depends(get_db)) -> dict[str, float]:
    """Single source of truth for the required amount (editable by the Admin
    in Settings > Payment methods), so the frontend never hardcodes it."""
    return {"amount": float(site_settings_service.get_reservation_fee(db))}


@router.post("", response_model=ReservationPublic, status_code=status.HTTP_201_CREATED)
def create_reservation(
    payload: ReservationCreate,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Reservation:
    reservation = reservation_service.create_reservation(
        db, user, payload.room_id, payload.move_in_date, payload.notes, request
    )
    db.commit()
    db.refresh(reservation)
    return reservation


@router.post("/{reservation_id}/down-payment", response_model=ReservationPublic)
async def submit_down_payment(
    reservation_id: int,
    request: Request,
    method: str | None = Form(default=None),
    reference_number: str | None = Form(default=None),
    amount: str | None = Form(default=None),
    file: UploadFile | None = File(default=None),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Reservation:
    reservation = reservation_service.get_own_reservation_or_404(db, user, reservation_id)

    parsed_amount: Decimal | None = None
    if amount not in (None, ""):
        try:
            parsed_amount = Decimal(amount).quantize(Decimal("0.01"))
        except (InvalidOperation, ValueError):
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Enter a valid amount.")

    file_bytes = await file.read() if file is not None else None
    content_type = file.content_type if file is not None else None

    reservation_service.submit_down_payment(
        db,
        user,
        reservation,
        file_bytes,
        content_type,
        method,
        reference_number,
        request,
        amount=parsed_amount,
    )
    db.commit()
    db.refresh(reservation)
    return reservation


@router.post("/{reservation_id}/cancel", response_model=ReservationPublic)
def cancel_reservation(
    reservation_id: int,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Reservation:
    reservation = reservation_service.get_own_reservation_or_404(db, user, reservation_id)
    reservation_service.cancel_reservation(db, user, reservation, request)
    db.commit()
    db.refresh(reservation)
    return reservation


@router.get("/{reservation_id}/proof-image")
def get_proof_image(
    reservation_id: int,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> FileResponse:
    """Serves a reservation's payment-proof screenshot only to the
    reservation's own visitor/client or an admin - never publicly. This is
    why /uploads/reservations is deliberately NOT mounted as static files."""
    reservation = db.get(Reservation, reservation_id)
    if reservation is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Reservation not found.")
    if user.role != UserRole.admin and reservation.user_id != user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You do not have access to this proof image.")
    if reservation.down_payment is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No payment proof has been submitted.")

    filename = os.path.basename(reservation.down_payment.proof_image_url)
    file_path = os.path.join(settings.upload_dir, "reservations", filename)
    if not os.path.isfile(file_path):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Proof image file is missing.")

    log_action(db, user, "view_payment_proof", "reservation", reservation.id, request)
    db.commit()
    return FileResponse(file_path)


@router.get("/me", response_model=list[ReservationPublic])
def list_my_reservations(
    db: Session = Depends(get_db), user: User = Depends(get_current_user)
) -> list[Reservation]:
    return (
        db.query(Reservation)
        .options(
            selectinload(Reservation.room).selectinload(Room.images),
            selectinload(Reservation.down_payment),
        )
        .filter(Reservation.user_id == user.id)
        .order_by(Reservation.created_at.desc())
        .all()
    )
