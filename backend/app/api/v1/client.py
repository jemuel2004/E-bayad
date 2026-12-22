from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, selectinload

from app.api.deps import require_role
from app.core.database import get_db
from app.models.billing import BillingRecord, BillingStatus, PaymentTransaction
from app.models.client_profile import ClientProfile
from app.models.notification import Notification
from app.models.reservation import Reservation, ReservationStatus
from app.models.room import Room
from app.models.user import User
from app.schemas.client_dashboard import (
    ClientDashboardSummary,
    ClientPaymentRecord,
    ClientSelfProfile,
    ClientSelfProfileUpdate,
    PaymentPublic,
)
from app.schemas.notification import NotificationListResponse, NotificationOut
from app.services import billing_service, rent_payment_service

router = APIRouter(prefix="/client", tags=["client"])


@router.get("/ping")
def client_ping(user: User = Depends(require_role("client"))) -> dict[str, str]:
    return {"detail": f"Hello {user.name}, RBAC is working."}


def _get_own_profile(db: Session, user: User) -> ClientProfile | None:
    return (
        db.query(ClientProfile)
        .options(selectinload(ClientProfile.assigned_room).selectinload(Room.images))
        .filter(ClientProfile.user_id == user.id)
        .one_or_none()
    )


def _get_own_billing_records(db: Session, user: User) -> list[BillingRecord]:
    profile = db.query(ClientProfile).filter(ClientProfile.user_id == user.id).one_or_none()
    if profile is None:
        return []

    # Lazily ensures the current month's bill exists for this client too, so
    # the dashboard/payment views are accurate even if the Admin hasn't
    # opened Payment Management yet this month. Idempotent - see
    # billing_service.get_or_create_billing_record.
    today = date.today()
    billing_service.get_or_create_billing_record(db, profile, today.month, today.year)
    db.commit()

    records = (
        db.query(BillingRecord)
        .options(selectinload(BillingRecord.transactions))
        .filter(BillingRecord.client_profile_id == profile.id)
        .order_by(BillingRecord.billing_year.desc(), BillingRecord.billing_month.desc())
        .all()
    )
    for record in records:
        billing_service.recompute_status(record)
    return records


def _payment_public(record: BillingRecord, pending: float = 0.0) -> PaymentPublic:
    paid = float(billing_service.paid_total(record))
    due = float(record.amount_due)
    paid_dates = [t.payment_date for t in record.transactions if not t.is_reversed]
    last_method = None
    active = [t for t in record.transactions if not t.is_reversed]
    if active:
        last_method = max(active, key=lambda t: t.payment_date).method

    return PaymentPublic(
        id=record.id,
        amount=due,
        amount_paid=paid,
        remaining=max(due - paid, 0.0),
        method=last_method,
        status=record.status,
        due_date=record.due_date,
        paid_at=max(paid_dates) if paid_dates else None,
        billing_month=record.billing_month,
        billing_year=record.billing_year,
        pending_amount=pending,
    )


def _payment_records(db: Session, profile_id: int, limit: int) -> list[ClientPaymentRecord]:
    rows = (
        db.query(PaymentTransaction, BillingRecord)
        .join(BillingRecord, BillingRecord.id == PaymentTransaction.billing_record_id)
        .options(selectinload(PaymentTransaction.edits))
        .filter(BillingRecord.client_profile_id == profile_id)
        .order_by(PaymentTransaction.payment_date.desc(), PaymentTransaction.id.desc())
        .limit(limit)
        .all()
    )
    return [
        ClientPaymentRecord(
            id=t.id,
            amount=float(t.amount),
            payment_date=t.payment_date,
            method=t.method,
            reference_number=t.reference_number,
            source=t.source or "manual",
            billing_month=b.billing_month,
            billing_year=b.billing_year,
            is_reversed=t.is_reversed,
            reversal_reason=t.reversal_reason,
            was_edited=bool(t.edits),
        )
        for t, b in rows
    ]


def _overall_status(total_due: float, total_paid: float) -> str:
    if total_due <= 0:
        return "none"
    if total_due - total_paid <= 0:
        return "paid"
    return "partially_paid" if total_paid > 0 else "unpaid"


@router.get("/payment-transactions", response_model=list[ClientPaymentRecord])
def list_my_payment_transactions(
    db: Session = Depends(get_db), user: User = Depends(require_role("client"))
) -> list[ClientPaymentRecord]:
    """Every payment recorded on the signed-in client's bills (their own
    only - scoped by their profile, never by an id from the request)."""
    profile = db.query(ClientProfile).filter(ClientProfile.user_id == user.id).one_or_none()
    if profile is None:
        return []
    return _payment_records(db, profile.id, 200)


@router.get("/dashboard", response_model=ClientDashboardSummary)
def get_dashboard_summary(
    db: Session = Depends(get_db), user: User = Depends(require_role("client"))
) -> ClientDashboardSummary:
    latest_reservation = (
        db.query(Reservation)
        .filter(Reservation.user_id == user.id)
        .order_by(Reservation.created_at.desc())
        .first()
    )

    profile = _get_own_profile(db, user)

    assigned_room = profile.assigned_room if profile and profile.assigned_room else None
    monthly_rent = float(profile.monthly_rent) if profile and profile.monthly_rent else None

    if assigned_room is None or monthly_rent is None:
        # Fall back to inferring from the latest approved reservation, for
        # clients created before an Admin explicitly assigned a room/rent.
        approved_reservation = (
            db.query(Reservation)
            .options(selectinload(Reservation.room).selectinload(Room.images))
            .filter(
                Reservation.user_id == user.id, Reservation.status == ReservationStatus.approved
            )
            .order_by(Reservation.created_at.desc())
            .first()
        )
        if assigned_room is None and approved_reservation:
            assigned_room = approved_reservation.room
        if monthly_rent is None and approved_reservation:
            monthly_rent = float(approved_reservation.room.price)

    records = _get_own_billing_records(db, user)
    total_due = sum(float(r.amount_due) for r in records)
    total_paid = sum(float(billing_service.paid_total(r)) for r in records)
    unpaid_due_dates = [
        r.due_date
        for r in records
        if r.status in (BillingStatus.unpaid, BillingStatus.overdue, BillingStatus.partially_paid)
    ]

    unread_notifications = (
        db.query(Notification)
        .filter(Notification.user_id == user.id, Notification.is_read.is_(False))
        .count()
    )
    today = date.today()
    has_overdue = any(
        r.due_date < today and billing_service.remaining_balance(r) > 0 for r in records
    )

    return ClientDashboardSummary(
        assigned_room=assigned_room,
        reservation_status=latest_reservation.status if latest_reservation else None,
        monthly_rent=monthly_rent,
        total_due=total_due,
        total_paid=total_paid,
        remaining_balance=total_due - total_paid,
        next_payment_due_date=min(unpaid_due_dates) if unpaid_due_dates else None,
        unread_notifications=unread_notifications,
        payment_status=_overall_status(total_due, total_paid),
        has_overdue=has_overdue,
        next_payment_date=profile.next_payment_date if profile else None,
        recent_payments=_payment_records(db, profile.id, 5) if profile else [],
    )


@router.get("/payments", response_model=list[PaymentPublic])
def list_my_payments(
    db: Session = Depends(get_db), user: User = Depends(require_role("client"))
) -> list[PaymentPublic]:
    records = _get_own_billing_records(db, user)
    pending = rent_payment_service.pending_totals_by_bill(db, [r.id for r in records])
    return [_payment_public(r, float(pending.get(r.id, 0))) for r in records]


@router.get("/profile", response_model=ClientSelfProfile)
def get_my_profile(
    db: Session = Depends(get_db), user: User = Depends(require_role("client"))
) -> ClientSelfProfile:
    profile = _get_own_profile(db, user)
    return ClientSelfProfile(
        id=user.id,
        email=user.email,
        name=user.name,
        avatar_url=user.avatar_url,
        status=user.status,
        phone_number=profile.phone_number if profile else None,
        rental_start_date=profile.rental_start_date if profile else None,
        monthly_rent=float(profile.monthly_rent) if profile and profile.monthly_rent else None,
        assigned_room=profile.assigned_room if profile else None,
        move_out_date=profile.move_out_date if profile else None,
    )


@router.patch("/profile", response_model=ClientSelfProfile)
def update_my_profile(
    body: ClientSelfProfileUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_role("client")),
) -> ClientSelfProfile:
    profile = _get_own_profile(db, user)
    if profile is None:
        profile = ClientProfile(user_id=user.id)
        db.add(profile)

    if body.name is not None:
        user.name = body.name.strip()
    if body.phone_number is not None:
        cleaned = body.phone_number.strip()
        profile.phone_number = cleaned or None

    db.commit()
    db.refresh(user)
    profile = _get_own_profile(db, user)
    return ClientSelfProfile(
        id=user.id,
        email=user.email,
        name=user.name,
        avatar_url=user.avatar_url,
        status=user.status,
        phone_number=profile.phone_number if profile else None,
        rental_start_date=profile.rental_start_date if profile else None,
        monthly_rent=float(profile.monthly_rent) if profile and profile.monthly_rent else None,
        assigned_room=profile.assigned_room if profile else None,
        move_out_date=profile.move_out_date if profile else None,
    )


@router.get("/notifications", response_model=NotificationListResponse)
def list_my_notifications(
    unread_only: bool = Query(False),
    limit: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
    user: User = Depends(require_role("client")),
) -> NotificationListResponse:
    query = db.query(Notification).filter(Notification.user_id == user.id)
    unread_count = query.filter(Notification.is_read.is_(False)).count()
    if unread_only:
        query = query.filter(Notification.is_read.is_(False))
    total = query.count()
    items = query.order_by(Notification.created_at.desc()).limit(limit).all()
    return NotificationListResponse(
        items=[NotificationOut.model_validate(n) for n in items],
        total=total,
        unread_count=unread_count,
    )


@router.post("/notifications/{notification_id}/read", response_model=NotificationOut)
def mark_notification_read(
    notification_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_role("client")),
) -> NotificationOut:
    notif = (
        db.query(Notification)
        .filter(Notification.id == notification_id, Notification.user_id == user.id)
        .one_or_none()
    )
    if notif is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Notification not found.")
    notif.is_read = True
    db.commit()
    db.refresh(notif)
    return NotificationOut.model_validate(notif)


@router.post("/notifications/read-all")
def mark_all_notifications_read(
    db: Session = Depends(get_db),
    user: User = Depends(require_role("client")),
) -> dict[str, int]:
    updated = (
        db.query(Notification)
        .filter(Notification.user_id == user.id, Notification.is_read.is_(False))
        .update({"is_read": True}, synchronize_session=False)
    )
    db.commit()
    return {"updated": updated}
