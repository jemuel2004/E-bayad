from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field

from app.models.billing import BillingStatus
from app.models.reservation import ReservationPaymentStatus, ReservationStatus
from app.schemas.room import RoomPublic
from app.schemas.user import UserPublic


class ReservationCreate(BaseModel):
    room_id: int
    move_in_date: date | None = None
    notes: str | None = Field(default=None, max_length=1000)


class ReservationPaymentPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    amount: Decimal
    method: str | None
    reference_number: str | None
    proof_image_url: str
    proof_submitted_at: datetime
    status: ReservationPaymentStatus
    proof_rejection_reason: str | None
    verified_by: int | None
    verified_at: datetime | None
    # The amount the Admin actually received (may differ from `amount`,
    # which is what the visitor said they paid).
    recorded_amount: Decimal | None = None


class ReservationPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    room_id: int | None
    status: ReservationStatus
    is_archived: bool
    move_in_date: date | None
    notes: str | None
    rejection_reason: str | None
    created_at: datetime
    room: RoomPublic | None
    down_payment: ReservationPaymentPublic | None = None


class ReservationAdminPublic(ReservationPublic):
    user: UserPublic
    reviewed_by: int | None = None
    reviewed_at: datetime | None = None


class RejectReservationRequest(BaseModel):
    reason: str = Field(min_length=1, max_length=500)


class RejectProofRequest(BaseModel):
    reason: str = Field(min_length=1, max_length=500)


class ReservationDeletionCheck(BaseModel):
    """Single source of truth for whether a reservation can be safely,
    permanently deleted - returned both from the standalone check endpoint
    and embedded in the 409 response if deletion is attempted anyway."""

    can_delete: bool
    reason: str | None = None
    is_approved: bool = False
    has_verified_payment: bool = False
    has_client_link: bool = False


class PaginatedReservations(BaseModel):
    items: list[ReservationAdminPublic]
    total: int
    page: int
    page_size: int
    total_pages: int


class ApprovePaymentRequest(BaseModel):
    amount_received: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    method: str | None = Field(default=None, max_length=50)
    reference_number: str | None = Field(default=None, max_length=100)


class AccountResult(BaseModel):
    user_id: int
    username: str
    email: str
    # True = a new account was made just now; False = they already had one.
    created: bool
    # sent | failed | not_configured | skipped (existing account, no email)
    email_status: str
    email_error: str | None = None
    # Only returned when the login details could NOT be emailed, so the
    # Admin can hand them over in person. Never stored or logged.
    temporary_password: str | None = None


class ApprovePaymentResponse(BaseModel):
    reservation: ReservationAdminPublic
    account: AccountResult
    amount_received: Decimal
    total_room_payment: Decimal
    remaining_balance: Decimal
    payment_status: BillingStatus
