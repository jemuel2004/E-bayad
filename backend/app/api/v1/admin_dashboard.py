from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session, joinedload

from app.api.deps import require_role
from app.core.database import get_db
from app.models.billing import BillingRecord, BillingStatus
from app.models.client_profile import ClientProfile
from app.models.notification import Notification
from app.models.rent_payment import RentPaymentStatus, RentPaymentSubmission
from app.models.reservation import Reservation, ReservationPayment, ReservationPaymentStatus, ReservationStatus
from app.models.user import User, UserRole, UserStatus
from app.schemas.admin_dashboard import AdminDashboardSummary, DashboardAttentionItem
from app.services import billing_service, occupancy_service

router = APIRouter(prefix="/admin", tags=["admin-dashboard"])


def _current_month_year() -> tuple[int, int]:
    today = date.today()
    return today.month, today.year


@router.get("/dashboard", response_model=AdminDashboardSummary)
def get_admin_dashboard(
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> AdminDashboardSummary:
    month, year = _current_month_year()

    pending_reservations = (
        db.query(Reservation)
        .filter(
            Reservation.status == ReservationStatus.pending,
            Reservation.is_archived.is_(False),
        )
        .count()
    )

    awaiting_proof = (
        db.query(ReservationPayment)
        .join(Reservation, ReservationPayment.reservation_id == Reservation.id)
        .filter(
            ReservationPayment.status == ReservationPaymentStatus.submitted,
            Reservation.is_archived.is_(False),
        )
        .count()
    )

    rent_to_verify = (
        db.query(RentPaymentSubmission)
        .filter(RentPaymentSubmission.status == RentPaymentStatus.submitted)
        .count()
    )

    active_clients = (
        db.query(ClientProfile)
        .join(User, ClientProfile.user_id == User.id)
        .filter(
            User.role == UserRole.client,
            User.status == UserStatus.approved,
            ClientProfile.assigned_room_id.isnot(None),
            ClientProfile.move_out_date.is_(None),
        )
        .count()
    )

    occupancy = occupancy_service.get_occupancy_summary_cards(db)
    occupancy_rate = (
        round((occupancy.current_occupants / occupancy.total_capacity) * 100, 1)
        if occupancy.total_capacity
        else 0.0
    )

    billing_service.generate_current_month_billing(db, month, year)
    db.commit()

    records = (
        db.query(BillingRecord)
        .options(joinedload(BillingRecord.transactions))
        .filter(BillingRecord.billing_month == month, BillingRecord.billing_year == year)
        .all()
    )
    for record in records:
        billing_service.recompute_status(record)

    total_expected = sum((Decimal(str(r.amount_due)) for r in records), Decimal("0"))
    total_collected = sum((billing_service.paid_total(r) for r in records), Decimal("0"))
    outstanding = total_expected - total_collected
    overdue_count = sum(1 for r in records if r.status == BillingStatus.overdue)

    unread_notifications = (
        db.query(Notification)
        .filter(Notification.user_id == admin.id, Notification.is_read.is_(False))
        .count()
    )

    attention: list[DashboardAttentionItem] = []

    recent_pending = (
        db.query(Reservation)
        .options(joinedload(Reservation.user), joinedload(Reservation.room))
        .filter(
            Reservation.status == ReservationStatus.pending,
            Reservation.is_archived.is_(False),
        )
        .order_by(Reservation.created_at.desc())
        .limit(5)
        .all()
    )
    for res in recent_pending:
        room_label = f"Room {res.room.room_number}" if res.room else "Unassigned room"
        attention.append(
            DashboardAttentionItem(
                id=res.id,
                kind="reservation",
                title=f"Pending reservation — {res.user.name}",
                subtitle=room_label,
                href="/admin/reservations",
                created_at=res.created_at,
            )
        )

    if awaiting_proof:
        attention.append(
            DashboardAttentionItem(
                id=0,
                kind="proof",
                title=f"{awaiting_proof} payment proof{'s' if awaiting_proof != 1 else ''} awaiting review",
                subtitle="Open Reservation Management to verify",
                href="/admin/reservations",
            )
        )

    if rent_to_verify:
        attention.append(
            DashboardAttentionItem(
                id=0,
                kind="rent_payment",
                title=f"{rent_to_verify} online rent payment{'s' if rent_to_verify != 1 else ''} to verify",
                subtitle="Check the screenshot and reference number, then verify",
                href="/admin/payments?tab=verify",
            )
        )

    if overdue_count:
        attention.append(
            DashboardAttentionItem(
                id=0,
                kind="payment",
                title=f"{overdue_count} overdue account{'s' if overdue_count != 1 else ''}",
                subtitle=f"₱{outstanding:,.2f} outstanding this month",
                href="/admin/payments",
            )
        )

    return AdminDashboardSummary(
        pending_reservations=pending_reservations,
        awaiting_proof_review=awaiting_proof,
        rent_payments_to_verify=rent_to_verify,
        active_clients=active_clients,
        available_rooms=occupancy.available_rooms,
        occupancy_rate=occupancy_rate,
        outstanding_balance=outstanding,
        overdue_accounts=overdue_count,
        collected_this_month=total_collected,
        expected_this_month=total_expected,
        unread_notifications=unread_notifications,
        attention_items=attention[:8],
    )
