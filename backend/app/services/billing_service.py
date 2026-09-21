from datetime import date, datetime, timezone
from decimal import Decimal

from fastapi import HTTPException, Request, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.billing import BillingRecord, BillingStatus, PaymentTransaction
from app.models.client_profile import ClientProfile
from app.models.user import User, UserRole, UserStatus
from app.services.audit_service import log_action

MAX_DUE_DAY = 28  # caps the billing day so every month (including Feb) has it


def _billing_due_day(client_profile: ClientProfile) -> int:
    if client_profile.rental_start_date is None:
        return 1
    return min(client_profile.rental_start_date.day, MAX_DUE_DAY)


def paid_total(billing_record: BillingRecord) -> Decimal:
    return sum(
        (Decimal(str(t.amount)) for t in billing_record.transactions if not t.is_reversed),
        Decimal("0"),
    )


def remaining_balance(billing_record: BillingRecord) -> Decimal:
    return Decimal(str(billing_record.amount_due)) - paid_total(billing_record)


def recompute_status(billing_record: BillingRecord, today: date | None = None) -> None:
    """The single place billing status is derived - never set directly
    elsewhere, so the Admin table, client dashboard, and detail view can
    never disagree with each other."""
    today = today or date.today()
    paid = paid_total(billing_record)
    due = Decimal(str(billing_record.amount_due))

    if paid >= due:
        billing_record.status = BillingStatus.paid
    elif paid > 0:
        billing_record.status = BillingStatus.partially_paid
    elif billing_record.due_date < today:
        billing_record.status = BillingStatus.overdue
    else:
        billing_record.status = BillingStatus.unpaid


def get_or_create_billing_record(
    db: Session, client_profile: ClientProfile, month: int, year: int
) -> BillingRecord:
    """Idempotent by design: the (client_profile_id, month, year) unique
    constraint means calling this repeatedly (e.g. every time the Payment
    Management page loads) never creates duplicate charges - a race that
    slips past the initial query is caught by the constraint and resolved
    by re-fetching the row the other request just created."""
    existing = (
        db.query(BillingRecord)
        .filter(
            BillingRecord.client_profile_id == client_profile.id,
            BillingRecord.billing_month == month,
            BillingRecord.billing_year == year,
        )
        .one_or_none()
    )
    if existing is not None:
        return existing

    due_day = _billing_due_day(client_profile)
    # Clamp to the actual last day of the target month (e.g. day 28 is
    # always valid) - MAX_DUE_DAY already guarantees this without extra
    # calendar math.
    due_date = date(year, month, due_day)

    record = BillingRecord(
        client_profile_id=client_profile.id,
        room_id=client_profile.assigned_room_id,
        billing_month=month,
        billing_year=year,
        amount_due=client_profile.monthly_rent or 0,
        due_date=due_date,
        status=BillingStatus.unpaid,
    )
    db.add(record)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        existing = (
            db.query(BillingRecord)
            .filter(
                BillingRecord.client_profile_id == client_profile.id,
                BillingRecord.billing_month == month,
                BillingRecord.billing_year == year,
            )
            .one()
        )
        return existing

    recompute_status(record)
    return record


def generate_current_month_billing(db: Session, month: int, year: int) -> int:
    """Ensures every active, fully-assigned Client has a billing record for
    the given month/year. Returns how many were newly created."""
    active_profiles = (
        db.query(ClientProfile)
        .join(User, User.id == ClientProfile.user_id)
        .filter(
            User.role == UserRole.client,
            User.status == UserStatus.approved,
            ClientProfile.assigned_room_id.isnot(None),
            ClientProfile.monthly_rent.isnot(None),
        )
        .all()
    )
    created = 0
    for profile in active_profiles:
        existing = (
            db.query(BillingRecord)
            .filter(
                BillingRecord.client_profile_id == profile.id,
                BillingRecord.billing_month == month,
                BillingRecord.billing_year == year,
            )
            .one_or_none()
        )
        if existing is None:
            get_or_create_billing_record(db, profile, month, year)
            created += 1
    return created


def record_payment(
    db: Session,
    admin: User,
    billing_record: BillingRecord,
    amount: Decimal,
    payment_date: date,
    method: str | None,
    reference_number: str | None,
    note: str | None,
    request: Request,
) -> PaymentTransaction:
    if amount <= 0:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Payment amount must be greater than zero.")
    if payment_date > date.today():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Payment date cannot be in the future.")

    remaining = remaining_balance(billing_record)
    if remaining <= 0:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This billing record is already fully paid.")
    if amount > remaining:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"Payment exceeds the remaining balance of {remaining}.",
        )

    normalized_reference = reference_number.strip() if reference_number else None

    transaction = PaymentTransaction(
        billing_record_id=billing_record.id,
        amount=amount,
        payment_date=payment_date,
        method=method,
        reference_number=normalized_reference or None,
        note=note,
        recorded_by_user_id=admin.id,
    )
    db.add(transaction)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status.HTTP_409_CONFLICT, "This reference number has already been used for a payment."
        )

    billing_record.transactions.append(transaction)
    recompute_status(billing_record)

    log_action(
        db,
        admin,
        "record_payment",
        "billing_record",
        billing_record.id,
        request,
        extra={"amount": str(amount), "method": method, "reference_number": normalized_reference},
    )
    return transaction


def mark_as_paid(
    db: Session, admin: User, billing_record: BillingRecord, method: str | None, request: Request
) -> PaymentTransaction:
    """Always recomputes the remaining balance server-side at execution
    time rather than trusting any frontend-supplied amount - a second click
    on an already-settled bill finds nothing owed and is rejected instead
    of creating a duplicate/negative transaction."""
    remaining = remaining_balance(billing_record)
    if remaining <= 0:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This billing record is already fully paid.")

    return record_payment(
        db,
        admin,
        billing_record,
        amount=remaining,
        payment_date=date.today(),
        method=method or "mark_as_paid",
        reference_number=None,
        note="Marked as paid by Admin.",
        request=request,
    )


def reverse_payment(
    db: Session, admin: User, transaction: PaymentTransaction, reason: str, request: Request
) -> None:
    if transaction.is_reversed:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This payment has already been reversed.")
    if not reason or not reason.strip():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "A reason is required to reverse a payment.")

    transaction.is_reversed = True
    transaction.reversed_at = datetime.now(timezone.utc)
    transaction.reversed_by_user_id = admin.id
    transaction.reversal_reason = reason.strip()

    recompute_status(transaction.billing_record)

    log_action(
        db,
        admin,
        "reverse_payment",
        "payment_transaction",
        transaction.id,
        request,
        extra={"amount": str(transaction.amount), "reason": reason.strip()},
    )
