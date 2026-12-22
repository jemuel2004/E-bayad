import math
from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session, selectinload

from app.api.deps import require_role
from app.core.database import get_db
from app.models.billing import (
    BillingRecord,
    BillingStatus,
    PaymentTransaction,
    PaymentTransactionEdit,
)
from app.models.client_profile import ClientProfile
from app.models.room import Room
from app.models.user import User, UserRole
from app.schemas.payment import (
    BillingRecordDetail,
    ClientBillingHistory,
    EditPaymentRequest,
    GenerateBillingResponse,
    MarkAsPaidRequest,
    PaginatedPaymentAccounts,
    PaymentAccountPublic,
    PaymentSummary,
    PaymentTransactionPublic,
    RecordPaymentRequest,
    ReversePaymentRequest,
)
from app.services import billing_service
from app.services.audit_service import log_action

router = APIRouter(prefix="/admin/payments", tags=["admin-payments"])


def _current_month_year() -> tuple[int, int]:
    today = date.today()
    return today.month, today.year


def _to_billing_detail(record: BillingRecord) -> BillingRecordDetail:
    return BillingRecordDetail(
        id=record.id,
        billing_month=record.billing_month,
        billing_year=record.billing_year,
        amount_due=record.amount_due,
        due_date=record.due_date,
        status=record.status,
        amount_paid=billing_service.paid_total(record),
        remaining_balance=billing_service.remaining_balance(record),
        transactions=[PaymentTransactionPublic.model_validate(t) for t in record.transactions],
    )


_TRANSACTION_OPTIONS = (
    selectinload(BillingRecord.transactions).selectinload(PaymentTransaction.recorded_by),
    selectinload(BillingRecord.transactions)
    .selectinload(PaymentTransaction.edits)
    .selectinload(PaymentTransactionEdit.edited_by),
)


def _get_billing_record_or_404(db: Session, billing_id: int) -> BillingRecord:
    record = (
        db.query(BillingRecord)
        .options(*_TRANSACTION_OPTIONS)
        .filter(BillingRecord.id == billing_id)
        .one_or_none()
    )
    if record is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Billing record not found.")
    return record


@router.get("", response_model=PaginatedPaymentAccounts)
def list_payment_accounts(
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=50),
    month: int | None = Query(None, ge=1, le=12),
    year: int | None = Query(None, ge=2000, le=2100),
    billing_status: BillingStatus | None = Query(None, alias="status"),
    search: str | None = Query(None, max_length=100),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_role("admin")),
) -> PaginatedPaymentAccounts:
    current_month, current_year = _current_month_year()
    target_month = month or current_month
    target_year = year or current_year

    # Only auto-generate when viewing the real current month - browsing to a
    # past month should never retroactively invent a bill that was never
    # issued, and future months shouldn't be pre-billed by just viewing them.
    if target_month == current_month and target_year == current_year:
        billing_service.generate_current_month_billing(db, target_month, target_year)
        db.commit()

    clients = (
        db.query(User, ClientProfile)
        .join(ClientProfile, ClientProfile.user_id == User.id)
        .options(selectinload(ClientProfile.assigned_room), selectinload(User.credential))
        .filter(User.role == UserRole.client)
        .order_by(User.name)
        .all()
    )

    accounts: list[PaymentAccountPublic] = []
    for user, profile in clients:
        record = (
            db.query(BillingRecord)
            .options(selectinload(BillingRecord.transactions))
            .filter(
                BillingRecord.client_profile_id == profile.id,
                BillingRecord.billing_month == target_month,
                BillingRecord.billing_year == target_year,
            )
            .one_or_none()
        )
        if record is not None:
            billing_service.recompute_status(record)

        amount_due = record.amount_due if record else (profile.monthly_rent or Decimal("0"))
        amount_paid = billing_service.paid_total(record) if record else Decimal("0")
        remaining = billing_service.remaining_balance(record) if record else Decimal(str(amount_due))
        last_payment = None
        if record:
            paid_dates = [t.payment_date for t in record.transactions if not t.is_reversed]
            last_payment = max(paid_dates) if paid_dates else None

        accounts.append(
            PaymentAccountPublic(
                client_id=user.id,
                client_name=user.name,
                username=user.credential.username if user.credential else "",
                room_id=profile.assigned_room_id,
                room_number=profile.assigned_room.room_number if profile.assigned_room else None,
                monthly_rent=profile.monthly_rent,
                billing_record_id=record.id if record else None,
                due_date=record.due_date if record else None,
                amount_due=amount_due,
                amount_paid=amount_paid,
                remaining_balance=remaining,
                status=record.status if record else None,
                last_payment_date=last_payment,
            )
        )

    if billing_status is not None:
        accounts = [a for a in accounts if a.status == billing_status]

    if search:
        needle = search.strip().lower()
        accounts = [
            a
            for a in accounts
            if needle in a.client_name.lower()
            or needle in a.username.lower()
            or (a.room_number and needle in a.room_number.lower())
        ]

    total = len(accounts)
    start = (page - 1) * page_size
    page_items = accounts[start : start + page_size]

    return PaginatedPaymentAccounts(
        items=page_items,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=math.ceil(total / page_size) if total else 0,
    )


@router.get("/summary", response_model=PaymentSummary)
def get_payment_summary(
    month: int | None = Query(None, ge=1, le=12),
    year: int | None = Query(None, ge=2000, le=2100),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_role("admin")),
) -> PaymentSummary:
    current_month, current_year = _current_month_year()
    target_month = month or current_month
    target_year = year or current_year

    if target_month == current_month and target_year == current_year:
        billing_service.generate_current_month_billing(db, target_month, target_year)
        db.commit()

    records = (
        db.query(BillingRecord)
        .options(selectinload(BillingRecord.transactions))
        .filter(BillingRecord.billing_month == target_month, BillingRecord.billing_year == target_year)
        .all()
    )

    for record in records:
        billing_service.recompute_status(record)

    total_expected = sum((Decimal(str(r.amount_due)) for r in records), Decimal("0"))
    total_collected = sum((billing_service.paid_total(r) for r in records), Decimal("0"))
    outstanding = total_expected - total_collected
    overdue_count = sum(1 for r in records if r.status == BillingStatus.overdue)
    paid_count = sum(1 for r in records if r.status == BillingStatus.paid)
    unpaid_count = sum(1 for r in records if r.status in (BillingStatus.unpaid, BillingStatus.overdue))

    return PaymentSummary(
        total_expected_collection=total_expected,
        total_collected_this_month=total_collected,
        outstanding_balance=outstanding,
        overdue_accounts=overdue_count,
        paid_clients=paid_count,
        unpaid_clients=unpaid_count,
    )


@router.get("/clients/{client_id}", response_model=ClientBillingHistory)
def get_client_billing_history(
    client_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_role("admin")),
) -> ClientBillingHistory:
    user = (
        db.query(User)
        .filter(User.id == client_id, User.role == UserRole.client)
        .one_or_none()
    )
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Client not found.")

    profile = db.query(ClientProfile).filter(ClientProfile.user_id == client_id).one_or_none()
    if profile is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This client has no billing profile yet.")

    records = (
        db.query(BillingRecord)
        .options(*_TRANSACTION_OPTIONS)
        .filter(BillingRecord.client_profile_id == profile.id)
        .order_by(BillingRecord.billing_year.desc(), BillingRecord.billing_month.desc())
        .all()
    )
    for record in records:
        billing_service.recompute_status(record)

    room = db.get(Room, profile.assigned_room_id) if profile.assigned_room_id else None
    total_due = sum((Decimal(str(r.amount_due)) for r in records), Decimal("0"))
    total_paid = sum((billing_service.paid_total(r) for r in records), Decimal("0"))

    return ClientBillingHistory(
        client_id=user.id,
        client_name=user.name,
        email=user.email,
        username=user.credential.username if user.credential else "",
        room_number=room.room_number if room else None,
        monthly_rent=profile.monthly_rent,
        next_payment_date=profile.next_payment_date,
        total_due=total_due,
        total_paid=total_paid,
        remaining_balance=max(total_due - total_paid, Decimal("0")),
        billing_records=[_to_billing_detail(r) for r in records],
    )


@router.post("/billing/{billing_id}/payments", response_model=PaymentTransactionPublic)
def create_payment(
    billing_id: int,
    payload: RecordPaymentRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> PaymentTransaction:
    record = _get_billing_record_or_404(db, billing_id)
    transaction = billing_service.record_payment(
        db,
        admin,
        record,
        amount=payload.amount,
        payment_date=payload.payment_date,
        method=payload.method,
        reference_number=payload.reference_number,
        note=payload.note,
        request=request,
    )
    db.commit()
    db.refresh(transaction)
    return transaction


@router.post("/billing/{billing_id}/mark-paid", response_model=PaymentTransactionPublic)
def mark_billing_as_paid(
    billing_id: int,
    payload: MarkAsPaidRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> PaymentTransaction:
    record = _get_billing_record_or_404(db, billing_id)
    transaction = billing_service.mark_as_paid(db, admin, record, payload.method, request)
    db.commit()
    db.refresh(transaction)
    return transaction


@router.patch("/transactions/{transaction_id}", response_model=PaymentTransactionPublic)
def edit_payment(
    transaction_id: int,
    payload: EditPaymentRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> PaymentTransactionPublic:
    """Correct a recorded payment (e.g. the down payment actually received).
    The old values are kept in its edit history; balance and status are
    recalculated from every recorded payment on that bill."""
    transaction = db.get(PaymentTransaction, transaction_id)
    if transaction is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Payment not found.")
    billing_service.edit_payment(
        db,
        admin,
        transaction,
        amount=payload.amount,
        payment_date=payload.payment_date,
        method=payload.method,
        reference_number=payload.reference_number,
        reason=payload.reason,
        request=request,
    )
    db.commit()
    fresh = (
        db.query(PaymentTransaction)
        .options(
            selectinload(PaymentTransaction.recorded_by),
            selectinload(PaymentTransaction.edits).selectinload(PaymentTransactionEdit.edited_by),
        )
        .filter(PaymentTransaction.id == transaction_id)
        .one()
    )
    return PaymentTransactionPublic.model_validate(fresh)


@router.post("/transactions/{transaction_id}/reverse", status_code=status.HTTP_204_NO_CONTENT)
def reverse_payment(
    transaction_id: int,
    payload: ReversePaymentRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> None:
    transaction = (
        db.query(PaymentTransaction)
        .options(selectinload(PaymentTransaction.billing_record).selectinload(BillingRecord.transactions))
        .filter(PaymentTransaction.id == transaction_id)
        .one_or_none()
    )
    if transaction is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Payment transaction not found.")

    billing_service.reverse_payment(db, admin, transaction, payload.reason, request)
    db.commit()


@router.post("/generate-billing", response_model=GenerateBillingResponse)
def generate_billing(
    request: Request,
    month: int | None = Query(None, ge=1, le=12),
    year: int | None = Query(None, ge=2000, le=2100),
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> GenerateBillingResponse:
    current_month, current_year = _current_month_year()
    target_month = month or current_month
    target_year = year or current_year

    created = billing_service.generate_current_month_billing(db, target_month, target_year)
    log_action(
        db,
        admin,
        "generate_billing",
        "billing_record",
        None,
        request,
        extra={"month": target_month, "year": target_year, "created": created},
    )
    db.commit()
    return GenerateBillingResponse(created=created)
