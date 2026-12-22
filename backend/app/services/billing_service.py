import calendar
from datetime import date
from decimal import Decimal

from fastapi import HTTPException, Request, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.models.billing import (
    BillingRecord,
    BillingStatus,
    PaymentTransaction,
    PaymentTransactionEdit,
)
from app.models.client_profile import ClientProfile
from app.models.user import User, UserRole, UserStatus
from app.services.audit_service import log_action
from app.services.notification_service import create_notification

MAX_DUE_DAY = 28  # caps the billing day so every month (including Feb) has it


def period_label(billing_record: BillingRecord) -> str:
    return f"{calendar.month_name[billing_record.billing_month]} {billing_record.billing_year}"


def peso(amount) -> str:
    return f"₱{Decimal(str(amount)):,.2f}"


def _client_user_id(billing_record: BillingRecord) -> int | None:
    profile = billing_record.client_profile
    return profile.user_id if profile is not None else None


def _billing_due_day(client_profile: ClientProfile) -> int:
    if client_profile.rental_start_date is None:
        return 1
    return min(client_profile.rental_start_date.day, MAX_DUE_DAY)


def paid_total(billing_record: BillingRecord) -> Decimal:
    return sum(
        (Decimal(str(t.amount)) for t in billing_record.transactions if not t.is_reversed),
        Decimal("0"),
    )


def lock_billing_record(db: Session, billing_record: BillingRecord) -> BillingRecord:
    """Serialises payment changes on one bill and reloads its payments.

    Without this, two admins recording or editing at the same moment (or an
    online payment being approved while cash is recorded) could both pass the
    "not more than the amount due" check. The bill row and its payments are
    read with one locking read: under MySQL's REPEATABLE READ a plain re-read
    would still return the transaction's old snapshot, while a locking read
    returns the latest committed rows. Always lock the bill before its
    payments so concurrent requests take the locks in the same order."""
    db.flush()  # populate_existing would otherwise discard unflushed changes
    return (
        db.query(BillingRecord)
        .options(joinedload(BillingRecord.transactions))
        .filter(BillingRecord.id == billing_record.id)
        .populate_existing()
        .with_for_update()
        .one()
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
    if Decimal(str(record.amount_due)) > 0:
        create_notification(
            db,
            client_profile.user_id,
            f"Your {period_label(record)} rent bill of {peso(record.amount_due)} is ready. "
            f"Due {record.due_date:%B %d, %Y}.",
            "bill_issued",
            link="/client/payments",
        )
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
    last_day = date(year, month, calendar.monthrange(year, month)[1])
    created = 0
    for profile in active_profiles:
        if profile.rental_start_date is not None and profile.rental_start_date > last_day:
            continue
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
    notify: bool = True,
    source: str = "manual",
) -> PaymentTransaction:
    if amount <= 0:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Payment amount must be greater than zero.")
    if payment_date > date.today():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Payment date cannot be in the future.")

    billing_record = lock_billing_record(db, billing_record)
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
        source=source,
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

    if notify:
        user_id = _client_user_id(billing_record)
        if user_id is not None:
            left = remaining_balance(billing_record)
            message = (
                f"Payment of {peso(amount)} received for your {period_label(billing_record)} rent. "
                + (
                    "This bill is now fully paid - thank you!"
                    if left <= 0
                    else f"Remaining balance: {peso(left)}."
                )
            )
            create_notification(
                db, user_id, message, "payment_recorded", link="/client/payments?tab=history"
            )
    return transaction


def mark_as_paid(
    db: Session, admin: User, billing_record: BillingRecord, method: str | None, request: Request
) -> PaymentTransaction:
    """Always recomputes the remaining balance server-side at execution
    time rather than trusting any frontend-supplied amount - a second click
    on an already-settled bill finds nothing owed and is rejected instead
    of creating a duplicate/negative transaction."""
    billing_record = lock_billing_record(db, billing_record)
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
        source="mark_paid",
    )


def reverse_payment(
    db: Session, admin: User, transaction: PaymentTransaction, reason: str, request: Request
) -> None:
    if not reason or not reason.strip():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "A reason is required to reverse a payment.")
    lock_billing_record(db, transaction.billing_record)  # also refreshes is_reversed
    if transaction.is_reversed:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This payment has already been reversed.")

    transaction.is_reversed = True
    transaction.reversed_at = func.now()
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

    user_id = _client_user_id(transaction.billing_record)
    if user_id is not None:
        create_notification(
            db,
            user_id,
            f"A payment of {peso(transaction.amount)} on your "
            f"{period_label(transaction.billing_record)} rent was reversed by the admin. "
            f"Reason: {reason.strip()}",
            "payment_reversed",
            link="/client/payments?tab=history",
        )


MAX_EDIT_REASON = 500


def edit_payment(
    db: Session,
    admin: User,
    transaction: PaymentTransaction,
    *,
    amount: Decimal,
    payment_date: date,
    method: str | None,
    reference_number: str | None,
    reason: str,
    request: Request,
) -> PaymentTransaction:
    """Corrects a recorded payment (e.g. the down payment actually received
    was ₱500, not ₱400). The previous values are kept in
    payment_transaction_edits, the balance and status are recomputed from
    all recorded payments, and the client is told what changed."""
    reason = (reason or "").strip()
    if not reason:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Say why this payment is being changed.")
    if len(reason) > MAX_EDIT_REASON:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "The reason is too long.")
    record = lock_billing_record(db, transaction.billing_record)  # also refreshes this payment
    if transaction.is_reversed:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, "A reversed payment can't be edited. Record a new one instead."
        )
    if amount <= 0:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "The amount must be more than zero. To cancel a payment, reverse it instead.",
        )
    if payment_date > date.today():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Payment date cannot be in the future.")

    other_paid = paid_total(record) - Decimal(str(transaction.amount))
    due = Decimal(str(record.amount_due))
    if other_paid + amount > due:
        most = max(due - other_paid, Decimal("0"))
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"That would make the total paid more than the amount due ({peso(due)}). "
            f"The most this payment can be is {peso(most)}.",
        )

    new_method = (method or "").strip() or None
    new_reference = (reference_number or "").strip() or None
    old = (
        Decimal(str(transaction.amount)),
        transaction.payment_date,
        transaction.method,
        transaction.reference_number,
    )
    if old == (amount, payment_date, new_method, new_reference):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Nothing was changed.")

    db.add(
        PaymentTransactionEdit(
            transaction_id=transaction.id,
            edited_by_user_id=admin.id,
            old_amount=old[0],
            new_amount=amount,
            old_payment_date=old[1],
            new_payment_date=payment_date,
            old_method=old[2],
            new_method=new_method,
            old_reference=old[3],
            new_reference=new_reference,
            reason=reason,
        )
    )
    transaction.amount = amount
    transaction.payment_date = payment_date
    transaction.method = new_method
    transaction.reference_number = new_reference
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status.HTTP_409_CONFLICT, "This reference number has already been used for a payment."
        )

    db.expire(record, ["transactions"])
    recompute_status(record)
    log_action(
        db,
        admin,
        "edit_payment",
        "payment_transaction",
        transaction.id,
        request,
        extra={
            "old_amount": str(old[0]),
            "new_amount": str(amount),
            "reason": reason,
        },
    )

    user_id = _client_user_id(record)
    if user_id is not None and old[0] != amount:
        left = remaining_balance(record)
        create_notification(
            db,
            user_id,
            f"Your payment for {period_label(record)} was updated from {peso(old[0])} to "
            f"{peso(amount)}. Remaining balance: {peso(max(left, Decimal('0')))}.",
            "payment_updated",
            link="/client/payments?tab=history",
        )
    return transaction
