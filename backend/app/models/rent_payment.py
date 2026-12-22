import enum
from datetime import datetime

from sqlalchemy import DateTime, Enum, ForeignKey, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.mixins import TimestampMixin


class RentPaymentStatus(str, enum.Enum):
    submitted = "submitted"
    verified = "verified"
    rejected = "rejected"


class RentPaymentSubmission(Base, TimestampMixin):
    """A Client's own report of a rent payment (GCash/Maya/bank screenshot +
    reference number) against one monthly bill.

    It is only a claim until an Admin verifies it - verifying creates the
    real PaymentTransaction through billing_service.record_payment, so the
    billing math, duplicate-reference protection and audit trail stay in
    exactly one place. Rejected submissions are kept (never deleted) so the
    Client can see why and resubmit.
    """

    __tablename__ = "rent_payment_submissions"

    id: Mapped[int] = mapped_column(primary_key=True)
    billing_record_id: Mapped[int] = mapped_column(
        ForeignKey("billing_records.id", ondelete="CASCADE"), index=True
    )
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    amount: Mapped[float] = mapped_column(Numeric(10, 2))
    method: Mapped[str] = mapped_column(String(50))
    reference_number: Mapped[str | None] = mapped_column(String(100), nullable=True, index=True)
    proof_image_url: Mapped[str] = mapped_column(String(512))
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[RentPaymentStatus] = mapped_column(
        Enum(RentPaymentStatus), default=RentPaymentStatus.submitted, index=True
    )
    reviewed_by_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    rejection_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    payment_transaction_id: Mapped[int | None] = mapped_column(
        ForeignKey("payment_transactions.id", ondelete="SET NULL"), nullable=True
    )

    billing_record: Mapped["BillingRecord"] = relationship()
    user: Mapped["User"] = relationship(foreign_keys=[user_id])
    reviewed_by: Mapped["User | None"] = relationship(foreign_keys=[reviewed_by_user_id])
