from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from fastapi import HTTPException, Request, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.billing import BillingRecord, PaymentTransaction
from app.models.client_profile import ClientProfile
from app.models.reservation import (
    Reservation,
    ReservationPayment,
    ReservationPaymentStatus,
    ReservationStatus,
)
from app.models.room import Room, RoomStatus
from app.models.user import User, UserStatus
from app.schemas.reservation import ReservationDeletionCheck
from app.services import (
    billing_service,
    client_account_service,
    occupancy_service,
    site_settings_service,
)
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

    # One open request per room per person. If they started one earlier but
    # never sent the receipt (closed the tab mid-way), continue that one
    # instead of piling up duplicates for the admin to sort out.
    existing = (
        db.query(Reservation)
        .filter(
            Reservation.user_id == user.id,
            Reservation.room_id == room.id,
            Reservation.status == ReservationStatus.pending,
            Reservation.is_archived.is_(False),
        )
        .order_by(Reservation.id.desc())
        .first()
    )
    if existing is not None:
        if existing.down_payment is not None:
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                "You already sent a reservation for this room. Check My Reservations for its status.",
            )
        existing.move_in_date = move_in_date
        existing.notes = notes
        db.flush()
        return existing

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
        link="/admin/reservations?status=pending",
        actor_id=user.id,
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
    amount: Decimal | None = None,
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
    # The amount the visitor says they sent. Nothing forces it to a fixed
    # fee or 50% - the Admin confirms the amount actually received when
    # approving. It only has to be positive and not more than the room's
    # price (the total room payment).
    room = db.get(Room, reservation.room_id) if reservation.room_id else None
    if amount is None:
        amount = site_settings_service.get_reservation_fee(db)
    if amount <= 0:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Enter the amount you paid.")
    if room is not None and amount > Decimal(str(room.price)):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"The amount can't be more than the room payment (₱{Decimal(str(room.price)):,.2f}).",
        )

    validate_content_type(content_type)
    proof_url = validate_and_persist_image(file_bytes, "reservations")

    if is_resubmission:
        assert existing is not None
        old_url = existing.proof_image_url
        existing.amount = amount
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
            amount=amount,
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
        f"{user.name} sent a down payment proof for {room_label}. Review it to approve the reservation.",
        "payment_proof_submitted",
        link="/admin/reservations?status=pending",
        actor_id=user.id,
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
    # payment.amount is the fee snapshotted when the visitor submitted (the
    # visitor never chooses it), so it is not re-compared against today's
    # fee: an Admin raising the fee in Settings must not block approval of
    # reservations that were paid under the previous amount.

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
    payment.verified_at = func.now()
    reservation.status = ReservationStatus.approved
    reservation.reviewed_by = admin.id
    reservation.reviewed_at = func.now()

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
        link="/my-reservations",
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
    payment.verified_at = func.now()
    payment.proof_rejection_reason = None

    log_action(db, admin, "verify_payment_proof", "reservation", reservation.id, request)
    create_notification(
        db,
        reservation.user_id,
        "Your payment proof has been verified. Your reservation is now awaiting final approval.",
        "payment_verified",
        link="/my-reservations",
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
    payment.verified_at = func.now()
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
        link="/my-reservations",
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
    reservation.reviewed_at = func.now()

    log_action(
        db, admin, "reject_reservation", "reservation", reservation.id, request, extra={"reason": reason.strip()}
    )
    create_notification(
        db,
        reservation.user_id,
        f"Your reservation request was not approved. Reason: {reason.strip()}",
        "reservation_rejected",
        link="/my-reservations",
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


@dataclass
class PaymentApproval:
    reservation: Reservation
    user: User
    account: client_account_service.ProvisionedAccount
    transaction: PaymentTransaction
    bill: BillingRecord


def approve_with_payment(
    db: Session,
    admin: User,
    reservation: Reservation,
    *,
    amount_received: Decimal,
    method: str | None,
    reference_number: str | None,
    request: Request,
) -> PaymentApproval:
    """Approves a reservation's down payment in ONE transaction:

    1. confirms the proof and approves the reservation (room capacity is
       re-checked under a row lock),
    2. turns the visitor into an active Client with a generated username
       and temporary password (or keeps their existing login),
    3. records the amount the Admin actually received as a real payment on
       the client's first room bill (the bill = the room's actual price), so
       the remaining balance and payment status come straight from it.

    The caller commits, then emails the login details. If anything here
    fails, nothing is saved; approving twice is refused (status check under
    the lock), so an account is never created twice.
    """
    locked = (
        db.query(Reservation).filter(Reservation.id == reservation.id).with_for_update().one()
    )
    if locked.status != ReservationStatus.pending:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "This reservation has already been reviewed."
        )
    payment = (
        db.query(ReservationPayment)
        .filter(ReservationPayment.reservation_id == locked.id)
        .with_for_update()
        .one_or_none()
    )
    if payment is None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, "The visitor hasn't sent a payment proof yet."
        )
    if payment.status == ReservationPaymentStatus.rejected:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "This payment proof was rejected. Wait for the visitor to send a new one.",
        )
    if (
        payment.status not in (ReservationPaymentStatus.submitted, ReservationPaymentStatus.verified)
        or payment.payment_transaction_id is not None
    ):
        raise HTTPException(status.HTTP_409_CONFLICT, "This payment has already been recorded.")

    room = (
        db.query(Room).filter(Room.id == locked.room_id).with_for_update().one_or_none()
        if locked.room_id
        else None
    )
    if room is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This reservation has no room anymore.")
    if room.status in (RoomStatus.maintenance, RoomStatus.archived):
        raise HTTPException(status.HTTP_409_CONFLICT, "This room is no longer available.")
    occupant_count = occupancy_service.get_occupant_count(db, room.id)
    reserved_count = occupancy_service.get_reserved_count(db, room.id)
    if occupant_count + reserved_count >= room.capacity:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "This room is already full - it may have just been assigned elsewhere.",
        )

    total = Decimal(str(room.price))
    if amount_received <= 0:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Enter the amount you actually received.")
    if amount_received > total:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"The amount received can't be more than the room payment (₱{total:,.2f}).",
        )

    user = db.get(User, locked.user_id)
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "The visitor's account no longer exists.")
    if user.status == UserStatus.deactivated:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "This person's account is deactivated. Reactivate it in Clients first.",
        )

    now = func.now()
    payment.status = ReservationPaymentStatus.verified
    payment.verified_by = admin.id
    payment.verified_at = now
    payment.proof_rejection_reason = None
    locked.status = ReservationStatus.approved
    locked.reviewed_by = admin.id
    locked.reviewed_at = now

    profile = db.query(ClientProfile).filter(ClientProfile.user_id == user.id).one_or_none()
    if profile is None:
        profile = ClientProfile(user_id=user.id, created_by_admin_id=admin.id)
        db.add(profile)
    profile.assigned_room_id = room.id
    profile.rental_start_date = locked.move_in_date or date.today()
    profile.monthly_rent = room.price
    profile.approved_reservation_id = locked.id
    profile.move_out_date = None
    profile.removal_reason = None

    account = client_account_service.provision_client_account(db, admin, user, request)
    db.flush()

    start = profile.rental_start_date
    bill = billing_service.get_or_create_billing_record(db, profile, start.month, start.year)
    proof_sent_on = payment.created_at.date() if payment.created_at else date.today()
    transaction = billing_service.record_payment(
        db,
        admin,
        bill,
        amount=amount_received,
        payment_date=min(proof_sent_on, date.today()),
        method=(method or "").strip() or payment.method,
        reference_number=(reference_number or "").strip() or payment.reference_number,
        note="Reservation down payment",
        request=request,
        notify=False,
        source="down_payment",
    )
    payment.payment_transaction_id = transaction.id

    log_action(
        db,
        admin,
        "approve_reservation_payment",
        "reservation",
        locked.id,
        request,
        extra={
            "amount_received": str(amount_received),
            "amount_claimed": str(payment.amount),
            "username": account.username,
            "account_created": account.created,
        },
    )

    left = billing_service.remaining_balance(bill)
    message = (
        f"Your reservation for Room {room.room_number} is approved! We received your "
        f"{billing_service.peso(amount_received)} down payment. "
        + (
            "Check your email for your username and temporary password."
            if account.created
            else f"Sign in with your username: {account.username}."
        )
        + (
            f" Remaining balance: {billing_service.peso(left)}."
            if left > 0
            else " Your first room payment is fully paid."
        )
    )
    create_notification(db, user.id, message, "reservation_approved", link="/client")
    return PaymentApproval(locked, user, account, transaction, bill)
