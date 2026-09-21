import enum
from datetime import date, datetime

from sqlalchemy import (
    Date,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.mixins import TimestampMixin


class BillingStatus(str, enum.Enum):
    unpaid = "unpaid"
    partially_paid = "partially_paid"
    paid = "paid"
    overdue = "overdue"


class BillingRecord(Base, TimestampMixin):
    """One row per Client per billing month/year - the monthly obligation.

    amount_due is a deliberate historical snapshot of the Client's rent at
    generation time (ClientProfile.monthly_rent can change later if the
    Admin edits it, but a bill already issued must keep the amount that was
    actually owed for that month).
    """

    __tablename__ = "billing_records"
    __table_args__ = (
        UniqueConstraint(
            "client_profile_id", "billing_month", "billing_year", name="uq_billing_client_month_year"
        ),
        Index("ix_billing_month_year", "billing_month", "billing_year"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    client_profile_id: Mapped[int] = mapped_column(
        ForeignKey("client_profiles.id", ondelete="CASCADE"), index=True
    )
    room_id: Mapped[int | None] = mapped_column(
        ForeignKey("rooms.id", ondelete="SET NULL"), nullable=True
    )
    billing_month: Mapped[int] = mapped_column()
    billing_year: Mapped[int] = mapped_column()
    amount_due: Mapped[float] = mapped_column(Numeric(10, 2))
    due_date: Mapped[date] = mapped_column(Date, index=True)
    status: Mapped[BillingStatus] = mapped_column(
        Enum(BillingStatus), default=BillingStatus.unpaid, index=True
    )

    client_profile: Mapped["ClientProfile"] = relationship()
    room: Mapped["Room | None"] = relationship()
    transactions: Mapped[list["PaymentTransaction"]] = relationship(
        back_populates="billing_record", order_by="PaymentTransaction.payment_date"
    )


class PaymentTransaction(Base, TimestampMixin):
    """One row per actual payment made against a BillingRecord. Never
    deleted - a mistaken payment is reversed (is_reversed=True + reason),
    keeping a full, trustworthy audit trail."""

    __tablename__ = "payment_transactions"
    __table_args__ = (
        Index("ix_payment_transactions_billing_record_id", "billing_record_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    billing_record_id: Mapped[int] = mapped_column(
        ForeignKey("billing_records.id", ondelete="RESTRICT"), index=True
    )
    amount: Mapped[float] = mapped_column(Numeric(10, 2))
    payment_date: Mapped[date] = mapped_column(Date)
    method: Mapped[str | None] = mapped_column(String(50), nullable=True)
    reference_number: Mapped[str | None] = mapped_column(
        String(100), nullable=True, unique=True, index=True
    )
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    recorded_by_user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    is_reversed: Mapped[bool] = mapped_column(default=False, index=True)
    reversed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    reversed_by_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reversal_reason: Mapped[str | None] = mapped_column(Text, nullable=True)

    billing_record: Mapped["BillingRecord"] = relationship(back_populates="transactions")
    recorded_by: Mapped["User"] = relationship(foreign_keys=[recorded_by_user_id])
    reversed_by: Mapped["User | None"] = relationship(foreign_keys=[reversed_by_user_id])
