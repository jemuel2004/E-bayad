from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.user import UserPublic


class ClientCreate(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    name: str | None = None
    username: str = Field(min_length=3, max_length=100)
    password: str = Field(min_length=8, max_length=255)
    phone_number: str | None = Field(default=None, max_length=30)
    assigned_room_id: int | None = None
    rental_start_date: date | None = None
    monthly_rent: float | None = Field(default=None, gt=0)
    initial_balance: float | None = Field(default=None, gt=0)
    approved_reservation_id: int | None = None


class ClientUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=255)
    phone_number: str | None = Field(default=None, max_length=30)
    assigned_room_id: int | None = None
    rental_start_date: date | None = None
    monthly_rent: float | None = Field(default=None, gt=0)


class ClientProfilePublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    phone_number: str | None
    assigned_room_id: int | None
    rental_start_date: date | None
    monthly_rent: float | None
    move_out_date: date | None = None
    removal_reason: str | None = None
    next_payment_date: date | None = None


class LoginEmailStatus(BaseModel):
    status: str  # sent | failed | not_configured
    at: datetime
    error: str | None = None


class ClientDetail(UserPublic):
    username: str | None = None
    profile: ClientProfilePublic | None = None
    can_delete: bool = True
    must_change_password: bool = False
    # The latest attempt to email this client their login details.
    login_email: LoginEmailStatus | None = None


class PaginatedClients(BaseModel):
    items: list[ClientDetail]
    total: int
    page: int
    page_size: int
    total_pages: int


class AdminChangePasswordRequest(BaseModel):
    new_password: str = Field(min_length=8, max_length=255)


class ResetPasswordRequest(BaseModel):
    # If omitted, the backend generates a secure temporary password instead
    # of requiring the Admin to invent one.
    new_password: str | None = Field(default=None, min_length=8, max_length=255)


class ResetPasswordResponse(BaseModel):
    client: UserPublic
    temporary_password: str


class TransferRoomRequest(BaseModel):
    new_room_id: int


REMOVAL_REASONS = (
    "Moved Out",
    "Transferred to Another Room",
    "Rental Ended",
    "Reservation Cancelled",
    "Other",
)


class CheckoutClientRequest(BaseModel):
    # The room the Admin saw the client in when they clicked Remove Occupant
    # - the backend verifies the client's active assignment still matches
    # this before doing anything, so a stale modal or a repeated click
    # can't silently act on a since-changed assignment.
    room_id: int
    reason: str = Field(min_length=1, max_length=100)
    notes: str | None = Field(default=None, max_length=500)
    move_out_date: date | None = None


class SendLoginDetailsResponse(BaseModel):
    username: str
    email: str
    email_status: str
    email_error: str | None = None
    # Only when the details could not be emailed - shown to the Admin once.
    temporary_password: str | None = None


class NextPaymentDateRequest(BaseModel):
    next_payment_date: date | None = None


class NextPaymentDateResponse(BaseModel):
    next_payment_date: date | None
