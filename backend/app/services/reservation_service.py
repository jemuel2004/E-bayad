from datetime import datetime, timezone

from fastapi import HTTPException, Request, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.client_profile import ClientProfile
from app.models.reservation import (
    Reservation,
    ReservationPayment,
    ReservationPaymentStatus,
    ReservationStatus,
)
from app.models.room import Room, RoomStatus
from app.models.user import User
from app.schemas.reservation import ReservationDeletionCheck
from app.services import occupancy_service
from app.services.audit_service import log_action
from app.services.image_service import (
    delete_uploaded_file,
    validate_and_persist_image,
    validate_content_type,
)
from app.services.notification_service import create_notification, notify_admins

ACTIVE_STATUSES = (ReservationStatus.pending,)


def create_reservation(
    db: Session, user: User, room_id: int, move_in_date, notes: str | None, request: Request
) -> Reservation:
    room = db.get(Room, room_id)
    if room is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Room not found.")
    if room.status in (RoomStatus.maintenance, RoomStatus.archived):
        raise HTTPException(status.HTTP_409_CONFLICT, "This room is not currently available.")

    occupant_count = occupancy_service.get_occupant_count(db, room.id)
    reserved_count = occupancy_service.get_reserved_count(db, room.id)
    if occupant_count + reserved_count >= room.capacity:
        raise HTTPException(status.HTTP_409_CONFLICT, "This room is fully booked.")

    reservation = Reservation(
        user_id=user.id,
        room_id=room.id,
        status=ReservationStatus.pending,
        move_in_date=move_in_date,
        notes=notes,
    )
    db.add(reservation)
    db.flush()
    log_action(db, user, "create", "reservation", reservation.id, request)
    notify_admins(
        db,
        f"New reservation from {user.name} for Room {room.room_number}.",
        "reservation_pending",
    )
    return reservation


def get_own_reservation_or_404(db: Session, user: User, reservation_id: int) -> Reservation:
    reservation = (
        db.query(Reservation)
        .filter(Reservation.id == reservation_id, Reservation.user_id == user.id)
        .one_or_none()
    )
    if reservation is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Reservation not found.")
    return reservation


def submit_down_payment(
    db: Session,
    user: User,
    reservation: Reservation,
    file_bytes: bytes | None,
    content_type: str | None,
    method: str | None,
    reference_number: str | None,
    request: Request,
) -> ReservationPayment:
    existing = (
        db.query(ReservationPayment)
        .filter(ReservationPayment.reservation_id == reservation.id)
        .one_or_none()
    )
    is_resubmission = existing is not None and existing.status == ReservationPaymentStatus.rejected

    if reservation.status != ReservationStatus.pending or (
        existing is not None and not is_resubmission
    ):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "This reservation is not awaiting a down payment.",
        )

    # Proof is mandatory - the backend never trusts the frontend's disabled
    # button alone. A missing or invalid file must never produce a Pending
    # reservation.
    if not file_bytes:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Please upload your payment proof before submitting your reservation.",
        )
    validate_content_type(content_type)
    proof_url = validate_and_persist_image(file_bytes, "reservations")

    if is_resubmission:
        assert existing is not None
        old_url = existing.proof_image_url
        existing.amount = settings.reservation_down_payment_amount
        existing.method = method
        existing.reference_number = reference_number.strip() if reference_number else None
        existing.proof_image_url = proof_url
        existing.status = ReservationPaymentStatus.submitted
        existing.proof_rejection_reason = None
        existing.verified_by = None
        existing.verified_at = None
        payment = existing
        delete_uploaded_file(old_url, "reservations")
    else:
        payment = ReservationPayment(
            reservation_id=reservation.id,
            amount=settings.reservation_down_payment_amount,
            method=method,
            reference_number=reference_number.strip() if reference_number else None,
            proof_image_url=proof_url,
            status=ReservationPaymentStatus.submitted,
        )
        db.add(payment)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "A down payment has already been submitted for this reservation.",
        )

    log_action(
        db,
        user,
        "resubmit_payment_proof" if is_resubmission else "submit_down_payment",
        "reservation",
        reservation.id,
        request,
    )
    room_label = (
        f"Room {reservation.room.room_number}" if reservation.room else "a room"
    )
    notify_admins(
        db,
        f"Payment proof submitted by {user.name} for {room_label}.",
        "payment_proof_submitted",
    )
    return payment


def cancel_reservation(db: Session, user: User, reservation: Reservation, request: Request) -> None:
    if reservation.status not in ACTIVE_STATUSES:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Only a reservation still pending review can be cancelled.",
        )
    reservation.status = ReservationStatus.cancelled
    log_action(db, user, "cancel_reservation", "reservation", reservation.id, request)


def approve_reservation(db: Session, admin: User, reservation: Reservation, request: Request) -> None:
    if reservation.status != ReservationStatus.pending:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "This reservation has already been reviewed or is not ready for approval.",
        )

    payment = (
        db.query(ReservationPayment)
        .filter(ReservationPayment.reservation_id == reservation.id)
        .one_or_none()
    )
    if payment is None or payment.status != ReservationPaymentStatus.verified:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Verify the payment proof before approving this reservation.",
        )
    if float(payment.amount) < float(settings.reservation_down_payment_amount):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "The recorded down payment is less than the required amount.",
        )

    # Row lock: two concurrent approvals for the same room can't both pass
    # the capacity check and both claim the last slot.
    room = db.query(Room).filter(Room.id == reservation.room_id).with_for_update().one()
    if room.status in (RoomStatus.maintenance, RoomStatus.archived):
        raise HTTPException(status.HTTP_409_CONFLICT, "This room is no longer available.")

    occupant_count = occupancy_service.get_occupant_count(db, room.id)
    reserved_count = occupancy_service.get_reserved_count(db, room.id)
    if occupant_count + reserved_count >= room.capacity:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "This room is already full - it may have just been assigned elsewhere.",
        )

    payment.status = ReservationPaymentStatus.verified
    payment.verified_by = admin.id
    payment.verified_at = datetime.now(timezone.utc)
    reservation.status = ReservationStatus.approved
    reservation.reviewed_by = admin.id
    reservation.reviewed_at = datetime.now(timezone.utc)

    # Approval is what actually claims the room slot - create or update the
    # visitor's rental profile now (still role=visitor; the Admin's separate
    # "create login credentials" step in Client Management is what formally
    # promotes them, matching this app's established two-phase pattern).
    profile = db.query(ClientProfile).filter(ClientProfile.user_id == reservation.user_id).one_or_none()
    if profile is None:
        profile = ClientProfile(user_id=reservation.user_id)
        db.add(profile)
    profile.assigned_room_id = room.id
    profile.rental_start_date = reservation.move_in_date
    profile.monthly_rent = room.price
    profile.approved_reservation_id = reservation.id

    log_action(db, admin, "approve_reservation", "reservation", reservation.id, request)
    create_notification(
        db,
        reservation.user_id,
        f"Your reservation for Room {room.room_number} has been approved.",
        "reservation_approved",
    )


def _get_payment_or_404(db: Session, reservation: Reservation) -> ReservationPayment:
    payment = (
        db.query(ReservationPayment)
        .filter(ReservationPayment.reservation_id == reservation.id)
        .one_or_none()
    )
    if payment is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No payment proof has been submitted.")
    return payment


def verify_payment_proof(
    db: Session, admin: User, reservation: Reservation, request: Request
) -> ReservationPayment:
    payment = _get_payment_or_404(db, reservation)
    if payment.status != ReservationPaymentStatus.submitted:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Only a submitted proof awaiting review can be verified.",
        )

    payment.status = ReservationPaymentStatus.verified
    payment.verified_by = admin.id
    payment.verified_at = datetime.now(timezone.utc)
    payment.proof_rejection_reason = None

    log_action(db, admin, "verify_payment_proof", "reservation", reservation.id, request)
    create_notification(
        db,
        reservation.user_id,
        "Your payment proof has been verified. Your reservation is now awaiting final approval.",
        "payment_verified",
    )
    return payment


def reject_payment_proof(
    db: Session, admin: User, reservation: Reservation, reason: str, request: Request
) -> ReservationPayment:
    payment = _get_payment_or_404(db, reservation)
    if payment.status != ReservationPaymentStatus.submitted:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Only a submitted proof awaiting review can be rejected.",
        )

    payment.status = ReservationPaymentStatus.rejected
    payment.proof_rejection_reason = reason.strip()
    payment.verified_by = admin.id
    payment.verified_at = datetime.now(timezone.utc)
    # The reservation itself stays Pending - approve_reservation already
    # requires payment.status == verified, so a rejected proof blocks
    # approval on its own without needing a separate reservation status.

    log_action(
        db,
        admin,
        "reject_payment_proof",
        "reservation",
        reservation.id,
        request,
        extra={"reason": reason.strip()},
    )
    create_notification(
        db,
        reservation.user_id,
        f"Your payment proof was rejected. Reason: {reason.strip()}. Please upload a replacement.",
        "payment_proof_rejected",
    )
    return payment


def unlink_room_from_reservation(
    db: Session, admin: User, reservation: Reservation, request: Request
) -> None:
    """Detaches a cancelled/rejected reservation from its room so the room
    can be deleted, without ever deleting the reservation row itself - the
    full history (visitor, dates, down payment, decision) stays intact."""
    if reservation.status not in (ReservationStatus.cancelled, ReservationStatus.rejected):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Only a cancelled or rejected reservation can be unlinked from its room.",
        )
    if reservation.room_id is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This reservation is already unlinked.")

    room_id = reservation.room_id
    reservation.room_id = None
    log_action(
        db, admin, "unlink_room", "reservation", reservation.id, request, extra={"room_id": room_id}
    )


def reject_reservation(
    db: Session, admin: User, reservation: Reservation, reason: str, request: Request
) -> None:
    if reservation.status != ReservationStatus.pending:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "This reservation has already been reviewed or is not ready for a decision.",
        )

    reservation.status = ReservationStatus.rejected
    reservation.rejection_reason = reason.strip()
    reservation.reviewed_by = admin.id
    reservation.reviewed_at = datetime.now(timezone.utc)

    log_action(
        db, admin, "reject_reservation", "reservation", reservation.id, request, extra={"reason": reason.strip()}
    )
    create_notification(
        db,
        reservation.user_id,
        f"Your reservation request was not approved. Reason: {reason.strip()}",
        "reservation_rejected",
    )


def can_delete_reservation(db: Session, reservation_id: int) -> ReservationDeletionCheck:
    """The one centralized check for reservation deletion safety - checks
    approval status, verified payment proof, and Client account linkage.
    Used by both the standalone check endpoint and the delete endpoint
    itself, so this logic exists in exactly one place."""
    reservation = db.get(Reservation, reservation_id)
    if reservation is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Reservation not found.")

    payment = (
        db.query(ReservationPayment)
        .filter(ReservationPayment.reservation_id == reservation_id)
        .one_or_none()
    )
    is_approved = reservation.status == ReservationStatus.approved
    has_verified_payment = payment is not None and payment.status == ReservationPaymentStatus.verified
    has_client_link = (
        db.query(ClientProfile.id)
        .filter(ClientProfile.approved_reservation_id == reservation_id)
        .first()
        is not None
    )

    blockers: list[str] = []
    if is_approved:
        blockers.append("an approved room assignment")
    if has_verified_payment:
        blockers.append("a verified payment proof")
    if has_client_link:
        blockers.append("an active Client account linkage")

    reason = (
        "This reservation has related payment or rental records and cannot be permanently deleted."
        if blockers
        else None
    )

    return ReservationDeletionCheck(
        can_delete=reason is None,
        reason=reason,
        is_approved=is_approved,
        has_verified_payment=has_verified_payment,
        has_client_link=has_client_link,
    )


def delete_reservation(db: Session, admin: User, reservation: Reservation, request: Request) -> None:
    check = can_delete_reservation(db, reservation.id)
    if not check.can_delete:
        raise HTTPException(status.HTTP_409_CONFLICT, detail=check.model_dump())

    proof_url = reservation.down_payment.proof_image_url if reservation.down_payment else None

    log_action(db, admin, "delete", "reservation", reservation.id, request)
    db.delete(reservation)
    db.flush()

    if proof_url:
        delete_uploaded_file(proof_url, "reservations")


def archive_reservation(db: Session, admin: User, reservation: Reservation, request: Request) -> None:
    if reservation.is_archived:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This reservation is already archived.")
    if reservation.status == ReservationStatus.pending:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "A pending reservation must be approved, rejected, or cancelled before archiving.",
        )
    reservation.is_archived = True
    log_action(db, admin, "archive_reservation", "reservation", reservation.id, request)


def reactivate_reservation(db: Session, admin: User, reservation: Reservation, request: Request) -> None:
    if not reservation.is_archived:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This reservation is not archived.")
    reservation.is_archived = False
    log_action(db, admin, "reactivate_reservation", "reservation", reservation.id, request)
