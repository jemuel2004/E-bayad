from datetime import date

from pydantic import BaseModel, ConfigDict, Field

from app.models.billing import BillingStatus
from app.models.reservation import ReservationStatus
from app.models.user import UserStatus
from app.schemas.room import RoomPublic


class PaymentPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    amount: float
    amount_paid: float = 0
    remaining: float = 0
    method: str | None
    status: BillingStatus
    due_date: date | None
    paid_at: date | None
    billing_month: int | None = None
    billing_year: int | None = None
    # Sum of the client's own online payments still waiting for the admin.
    pending_amount: float = 0


class ClientPaymentRecord(BaseModel):
    """One recorded payment, as the client sees it (read-only)."""

    id: int
    amount: float
    payment_date: date
    method: str | None
    reference_number: str | None
    source: str
    billing_month: int
    billing_year: int
    is_reversed: bool
    reversal_reason: str | None
    was_edited: bool


class ClientDashboardSummary(BaseModel):
    assigned_room: RoomPublic | None
    reservation_status: ReservationStatus | None
    monthly_rent: float | None
    total_due: float
    total_paid: float
    remaining_balance: float
    next_payment_due_date: date | None
    unread_notifications: int = 0
    # paid | partially_paid | unpaid | none (no bills yet)
    payment_status: str = "none"
    # A bill with money still owed is past its due date.
    has_overdue: bool = False
    # Set by the Admin; None = not scheduled yet.
    next_payment_date: date | None = None
    recent_payments: list[ClientPaymentRecord] = []


class ClientSelfProfile(BaseModel):
    id: int
    email: str
    name: str
    avatar_url: str | None
    status: UserStatus
    phone_number: str | None = None
    rental_start_date: date | None = None
    monthly_rent: float | None = None
    assigned_room: RoomPublic | None = None
    move_out_date: date | None = None


class ClientSelfProfileUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=255)
    phone_number: str | None = Field(default=None, max_length=30)
