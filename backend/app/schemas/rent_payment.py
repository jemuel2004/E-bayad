from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, Field

from app.models.rent_payment import RentPaymentStatus


class RentPaymentClientInfo(BaseModel):
    id: int
    name: str
    avatar_url: str | None
    room_number: str | None


class RentPaymentSubmissionOut(BaseModel):
    id: int
    billing_record_id: int
    billing_month: int
    billing_year: int
    amount_due: Decimal
    amount: Decimal
    method: str
    reference_number: str | None
    note: str | None
    status: RentPaymentStatus
    rejection_reason: str | None
    created_at: datetime
    reviewed_at: datetime | None
    reviewed_by_name: str | None
    proof_url: str
    client: RentPaymentClientInfo | None = None


class RentPaymentSubmissionList(BaseModel):
    items: list[RentPaymentSubmissionOut]
    total: int


class PendingCount(BaseModel):
    pending: int


class VerifyRentPaymentRequest(BaseModel):
    # Optional: verify only part of what was claimed (e.g. the screenshot
    # shows less than the client typed). Defaults to the full amount sent.
    amount: Decimal | None = Field(default=None, gt=0)


class RejectRentPaymentRequest(BaseModel):
    reason: str = Field(min_length=1, max_length=500)
