from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field

from app.models.billing import BillingStatus


class RecordedByPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str


class PaymentEditPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    old_amount: Decimal
    new_amount: Decimal
    old_payment_date: date
    new_payment_date: date
    old_method: str | None
    new_method: str | None
    old_reference: str | None
    new_reference: str | None
    reason: str
    edited_by: RecordedByPublic | None
    created_at: datetime


class PaymentTransactionPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    amount: Decimal
    payment_date: date
    method: str | None
    reference_number: str | None
    note: str | None
    recorded_by: RecordedByPublic
    is_reversed: bool
    reversed_at: datetime | None
    reversed_by_user_id: int | None
    reversal_reason: str | None
    created_at: datetime
    source: str = "manual"
    edits: list[PaymentEditPublic] = []


class BillingRecordDetail(BaseModel):
    id: int
    billing_month: int
    billing_year: int
    amount_due: Decimal
    due_date: date
    status: BillingStatus
    amount_paid: Decimal
    remaining_balance: Decimal
    transactions: list[PaymentTransactionPublic]


class ClientBillingHistory(BaseModel):
    client_id: int
    client_name: str
    email: str = ""
    username: str
    room_number: str | None
    monthly_rent: Decimal | None
    next_payment_date: date | None = None
    # Across every bill: total room payment billed, total paid (recorded,
    # not reversed) and what is left.
    total_due: Decimal = Decimal("0")
    total_paid: Decimal = Decimal("0")
    remaining_balance: Decimal = Decimal("0")
    billing_records: list[BillingRecordDetail]


class PaymentAccountPublic(BaseModel):
    client_id: int
    client_name: str
    username: str
    room_id: int | None
    room_number: str | None
    monthly_rent: Decimal | None
    billing_record_id: int | None
    due_date: date | None
    amount_due: Decimal
    amount_paid: Decimal
    remaining_balance: Decimal
    status: BillingStatus | None
    last_payment_date: date | None


class PaginatedPaymentAccounts(BaseModel):
    items: list[PaymentAccountPublic]
    total: int
    page: int
    page_size: int
    total_pages: int


class PaymentSummary(BaseModel):
    total_expected_collection: Decimal
    total_collected_this_month: Decimal
    outstanding_balance: Decimal
    overdue_accounts: int
    paid_clients: int
    unpaid_clients: int


class RecordPaymentRequest(BaseModel):
    amount: Decimal = Field(gt=0, decimal_places=2)
    payment_date: date
    method: str | None = Field(default=None, max_length=50)
    reference_number: str | None = Field(default=None, max_length=100)
    note: str | None = Field(default=None, max_length=1000)


class MarkAsPaidRequest(BaseModel):
    method: str | None = Field(default=None, max_length=50)


class ReversePaymentRequest(BaseModel):
    reason: str = Field(min_length=1, max_length=500)


class GenerateBillingResponse(BaseModel):
    created: int


class EditPaymentRequest(BaseModel):
    amount: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    payment_date: date
    method: str | None = Field(default=None, max_length=50)
    reference_number: str | None = Field(default=None, max_length=100)
    reason: str = Field(min_length=1, max_length=500)
