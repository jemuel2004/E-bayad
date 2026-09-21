from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session, joinedload

from app.api.deps import require_role
from app.core.database import get_db
from app.models.billing import BillingRecord, BillingStatus
from app.models.client_profile import ClientProfile
from app.models.reservation import Reservation, ReservationStatus
from app.models.user import User, UserRole, UserStatus
from app.schemas.admin_reports import (
    AdminReportSummary,
    OccupancyReportSummary,
    PaymentReportSummary,
    ReservationReportCounts,
)
from app.services import billing_service, occupancy_service

router = APIRouter(prefix="/admin/reports", tags=["admin-reports"])


def _current_month_year() -> tuple[int, int]:
    today = date.today()
    return today.month, today.year


@router.get("/summary", response_model=AdminReportSummary)
def get_report_summary(
    month: int | None = Query(None, ge=1, le=12),
    year: int | None = Query(None, ge=2000, le=2100),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_role("admin")),
) -> AdminReportSummary:
    current_month, current_year = _current_month_year()
    target_month = month or current_month
    target_year = year or current_year

    occupancy_cards = occupancy_service.get_occupancy_summary_cards(db)
    occupancy_rate = (
        round((occupancy_cards.current_occupants / occupancy_cards.total_capacity) * 100, 1)
        if occupancy_cards.total_capacity
        else 0.0
    )
    occupancy = OccupancyReportSummary(
        total_rooms=occupancy_cards.total_rooms,
        available_rooms=occupancy_cards.available_rooms,
        partially_occupied_rooms=occupancy_cards.partially_occupied_rooms,
        full_rooms=occupancy_cards.full_rooms,
        reserved_rooms=occupancy_cards.reserved_rooms,
        total_capacity=occupancy_cards.total_capacity,
        current_occupants=occupancy_cards.current_occupants,
        remaining_slots=occupancy_cards.remaining_slots,
        occupancy_rate=occupancy_rate,
    )

    if target_month == current_month and target_year == current_year:
        billing_service.generate_current_month_billing(db, target_month, target_year)
        db.commit()

    records = (
        db.query(BillingRecord)
        .options(joinedload(BillingRecord.transactions))
        .filter(
            BillingRecord.billing_month == target_month,
            BillingRecord.billing_year == target_year,
        )
        .all()
    )
    for record in records:
        billing_service.recompute_status(record)

    total_expected = sum((Decimal(str(r.amount_due)) for r in records), Decimal("0"))
    total_collected = sum((billing_service.paid_total(r) for r in records), Decimal("0"))
    outstanding = total_expected - total_collected
    overdue_count = sum(1 for r in records if r.status == BillingStatus.overdue)
    paid_count = sum(1 for r in records if r.status == BillingStatus.paid)
    unpaid_count = sum(
        1 for r in records if r.status in (BillingStatus.unpaid, BillingStatus.overdue)
    )
    collection_rate = (
        round(float(total_collected / total_expected) * 100, 1) if total_expected else 0.0
    )

    payments = PaymentReportSummary(
        month=target_month,
        year=target_year,
        total_expected=total_expected,
        total_collected=total_collected,
        outstanding_balance=outstanding,
        overdue_accounts=overdue_count,
        paid_clients=paid_count,
        unpaid_clients=unpaid_count,
        collection_rate=collection_rate,
    )

    def _reservation_count(status: ReservationStatus | None = None) -> int:
        q = db.query(Reservation).filter(Reservation.is_archived.is_(False))
        if status is not None:
            q = q.filter(Reservation.status == status)
        return q.count()

    reservations = ReservationReportCounts(
        pending=_reservation_count(ReservationStatus.pending),
        approved=_reservation_count(ReservationStatus.approved),
        rejected=_reservation_count(ReservationStatus.rejected),
        cancelled=_reservation_count(ReservationStatus.cancelled),
        total=_reservation_count(),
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

    return AdminReportSummary(
        occupancy=occupancy,
        payments=payments,
        reservations=reservations,
        active_clients=active_clients,
    )
