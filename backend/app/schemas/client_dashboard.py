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


class ClientDashboardSummary(BaseModel):
    assigned_room: RoomPublic | None
    reservation_status: ReservationStatus | None
    monthly_rent: float | None
    total_due: float
    total_paid: float
    remaining_balance: float
    next_payment_due_date: date | None
    unread_notifications: int = 0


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
