"""Client-submitted rent payments (GCash/Maya/bank screenshot + reference
number) and the Admin's verify/reject review of them.

A submission is only a claim. Verifying it goes through
billing_service.record_payment - the same function the Admin uses to record
a cash payment - so the balance math, the duplicate-reference guard, the
audit log and the "payment received" logic all stay in one place.
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal

from fastapi import HTTPException, Request, status
from sqlalchemy import func
from sqlalchemy.orm import Session, selectinload

from app.models.billing import BillingRecord, PaymentTransaction
from app.models.client_profile import ClientProfile
from app.models.rent_payment import RentPaymentStatus, RentPaymentSubmission
from app.models.user import User
from app.services import billing_service
from app.services.audit_service import log_action
from app.services.image_service import validate_and_persist_image, validate_content_type
from app.services.notification_service import create_notification, notify_admins

PROOF_SUBFOLDER = "rent-payments"  # never statically mounted - see app.main
MAX_METHOD_LENGTH = 50
MAX_REFERENCE_LENGTH = 100
MAX_NOTE_LENGTH = 500


def pending_total(db: Session, billing_record_id: int) -> Decimal:
    total = (
        db.query(func.coalesce(func.sum(RentPaymentSubmission.amount), 0))
        .filter(
            RentPaymentSubmission.billing_record_id == billing_record_id,
            RentPaymentSubmission.status == RentPaymentStatus.submitted,
        )
        .scalar()
    )
    return Decimal(str(total or 0))


def pending_totals_by_bill(db: Session, billing_record_ids: list[int]) -> dict[int, Decimal]:
    if not billing_record_ids:
        return {}
    rows = (
        db.query(RentPaymentSubmission.billing_record_id, func.sum(RentPaymentSubmission.amount))
        .filter(
            RentPaymentSubmission.billing_record_id.in_(billing_record_ids),
            RentPaymentSubmission.status == RentPaymentStatus.submitted,
        )
        .group_by(RentPaymentSubmission.billing_record_id)
        .all()
    )
    return {bill_id: Decimal(str(total or 0)) for bill_id, total in rows}


def _reference_in_use(db: Session, reference: str) -> bool:
    if (
        db.query(PaymentTransaction.id)
        .filter(func.lower(PaymentTransaction.reference_number) == reference.lower())
        .first()
        is not None
    ):
        return True
    return (
        db.query(RentPaymentSubmission.id)
        .filter(
            func.lower(RentPaymentSubmission.reference_number) == reference.lower(),
            RentPaymentSubmission.status != RentPaymentStatus.rejected,
        )
        .first()
        is not None
    )


def get_own_billing_record_or_404(db: Session, user: User, billing_id: int) -> BillingRecord:
    record = (
        db.query(BillingRecord)
        .options(selectinload(BillingRecord.transactions))
        .join(ClientProfile, ClientProfile.id == BillingRecord.client_profile_id)
        .filter(BillingRecord.id == billing_id, ClientProfile.user_id == user.id)
        .one_or_none()
    )
    if record is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Bill not found.")
    return record


def submit_rent_payment(
    db: Session,
    user: User,
    record: BillingRecord,
    amount: Decimal,
    method: str,
    reference_number: str | None,
    note: str | None,
    file_bytes: bytes | None,
    content_type: str | None,
    request: Request,
) -> RentPaymentSubmission:
    method = (method or "").strip()
    reference = (reference_number or "").strip()
    note = (note or "").strip() or None

    if not method or len(method) > MAX_METHOD_LENGTH:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Choose how you paid.")
    if len(reference) < 4 or len(reference) > MAX_REFERENCE_LENGTH:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Enter the reference number shown on your payment receipt.",
        )
    if note and len(note) > MAX_NOTE_LENGTH:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "The note is too long.")
    if amount <= 0:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Enter the amount you paid.")

    billing_service.recompute_status(record)
    remaining = billing_service.remaining_balance(record)
    if remaining <= 0:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This bill is already fully paid.")
    waiting = pending_total(db, record.id)
    allowed = remaining - waiting
    if allowed <= 0:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"You already sent {billing_service.peso(waiting)} for this bill and it is waiting "
            "for the admin to verify it.",
        )
    if amount > allowed:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"The most you can send for this bill right now is {billing_service.peso(allowed)}.",
        )
    if _reference_in_use(db, reference):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "This reference number has already been used for another payment.",
        )
    if not file_bytes:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, "Attach a screenshot of your payment receipt."
        )
    validate_content_type(content_type)
    proof_url = validate_and_persist_image(file_bytes, PROOF_SUBFOLDER)

    submission = RentPaymentSubmission(
        billing_record_id=record.id,
        user_id=user.id,
        amount=amount,
        method=method,
        reference_number=reference,
        proof_image_url=proof_url,
        note=note,
        status=RentPaymentStatus.submitted,
    )
    db.add(submission)
    db.flush()

    log_action(
        db,
        user,
        "submit_rent_payment",
        "billing_record",
        record.id,
        request,
        extra={"amount": str(amount), "method": method, "reference_number": reference},
    )
    notify_admins(
        db,
        f"{user.name} sent a {billing_service.peso(amount)} {method} payment for "
        f"{billing_service.period_label(record)} rent. Verify it in Payment Management.",
        "rent_payment_submitted",
        link="/admin/payments?tab=verify",
        actor_id=user.id,
    )
    return submission


def get_submission_or_404(db: Session, submission_id: int) -> RentPaymentSubmission:
    submission = (
        db.query(RentPaymentSubmission)
        .options(
            selectinload(RentPaymentSubmission.billing_record).selectinload(
                BillingRecord.transactions
            ),
            selectinload(RentPaymentSubmission.user),
        )
        .filter(RentPaymentSubmission.id == submission_id)
        .one_or_none()
    )
    if submission is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Payment submission not found.")
    return submission


def _ensure_reviewable(submission: RentPaymentSubmission) -> None:
    if submission.status != RentPaymentStatus.submitted:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "This payment has already been reviewed."
        )


def verify_submission(
    db: Session,
    admin: User,
    submission: RentPaymentSubmission,
    request: Request,
    amount_override: Decimal | None = None,
) -> PaymentTransaction:
    _ensure_reviewable(submission)
    claimed = Decimal(str(submission.amount))
    amount = amount_override if amount_override is not None else claimed
    if amount <= 0 or amount > claimed:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "The verified amount must be more than zero and not more than the amount sent.",
        )

    record = submission.billing_record
    paid_on = submission.created_at.date() if submission.created_at else date.today()
    transaction = billing_service.record_payment(
        db,
        admin,
        record,
        amount=amount,
        payment_date=min(paid_on, date.today()),
        method=submission.method,
        reference_number=submission.reference_number,
        note=f"Online payment sent by the client (submission #{submission.id}).",
        request=request,
        notify=False,
        source="online",
    )

    submission.status = RentPaymentStatus.verified
    submission.reviewed_by_user_id = admin.id
    submission.reviewed_at = func.now()
    submission.payment_transaction_id = transaction.id

    left = billing_service.remaining_balance(record)
    create_notification(
        db,
        submission.user_id,
        f"Your {submission.method} payment of {billing_service.peso(amount)} for "
        f"{billing_service.period_label(record)} rent was verified. "
        + ("This bill is now fully paid - thank you!" if left <= 0 else f"Remaining balance: {billing_service.peso(left)}."),
        "rent_payment_verified",
        link="/client/payments?tab=history",
    )
    log_action(
        db,
        admin,
        "verify_rent_payment",
        "rent_payment_submission",
        submission.id,
        request,
        extra={"amount": str(amount)},
    )
    return transaction


def reject_submission(
    db: Session,
    admin: User,
    submission: RentPaymentSubmission,
    reason: str,
    request: Request,
) -> None:
    _ensure_reviewable(submission)
    reason = (reason or "").strip()
    if not reason:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Give a reason so the client can fix it.")

    submission.status = RentPaymentStatus.rejected
    submission.reviewed_by_user_id = admin.id
    submission.reviewed_at = func.now()
    submission.rejection_reason = reason

    create_notification(
        db,
        submission.user_id,
        f"Your {submission.method} payment of {billing_service.peso(submission.amount)} for "
        f"{billing_service.period_label(submission.billing_record)} rent could not be verified. "
        f"Reason: {reason}. You can send a new proof from My Payments.",
        "rent_payment_rejected",
        link="/client/payments",
    )
    log_action(
        db,
        admin,
        "reject_rent_payment",
        "rent_payment_submission",
        submission.id,
        request,
        extra={"reason": reason},
    )
