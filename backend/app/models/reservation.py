import enum
from datetime import date, datetime

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Numeric, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.mixins import TimestampMixin


class ReservationStatus(str, enum.Enum):
    pending = "pending"
    approved = "approved"
    rejected = "rejected"
    cancelled = "cancelled"


class Reservation(Base, TimestampMixin):
    __tablename__ = "reservations"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    # Nullable so a cancelled/rejected reservation can be explicitly unlinked
    # from a room an Admin needs to delete, without ever deleting the
    # reservation row itself. This does NOT weaken protection: ondelete
    # RESTRICT still blocks deleting a room while ANY reservation (of any
    # status) still references it - nullability only allows the controlled,
    # audited unlink action in reservation_service.unlink_room.
    room_id: Mapped[int | None] = mapped_column(
        ForeignKey("rooms.id", ondelete="RESTRICT"), nullable=True, index=True
    )
    status: Mapped[ReservationStatus] = mapped_column(
        default=ReservationStatus.pending, index=True
    )
    move_in_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    rejection_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewed_by: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Orthogonal to `status` on purpose: archiving must never overwrite
    # whether a reservation was approved/rejected/cancelled, since that
    # approval/rejection history has to survive archiving.
    is_archived: Mapped[bool] = mapped_column(Boolean, default=False, index=True)

    user: Mapped["User"] = relationship(back_populates="reservations", foreign_keys=[user_id])
    room: Mapped["Room | None"] = relationship(back_populates="reservations")
    down_payment: Mapped["ReservationPayment | None"] = relationship(
        back_populates="reservation", uselist=False, cascade="all, delete-orphan"
    )


class ReservationPaymentStatus(str, enum.Enum):
    submitted = "submitted"
    verified = "verified"
    rejected = "rejected"
    failed = "failed"
    reversed = "reversed"


class ReservationPayment(Base, TimestampMixin):
    """The ₱400 reservation down payment - deliberately separate from the
    monthly-rent billing tables (billing_records/payment_transactions),
    since it belongs to a Reservation, not a ClientProfile, and exists
    before the visitor is ever promoted to a Client."""

    __tablename__ = "reservation_payments"

    id: Mapped[int] = mapped_column(primary_key=True)
    reservation_id: Mapped[int] = mapped_column(
        ForeignKey("reservations.id", ondelete="CASCADE"), unique=True, index=True
    )
    amount: Mapped[float] = mapped_column(Numeric(10, 2))
    method: Mapped[str | None] = mapped_column(Text, nullable=True)
    reference_number: Mapped[str | None] = mapped_column(Text, nullable=True, index=True)
    # Required - a reservation cannot reach Pending without one. created_at
    # (from TimestampMixin) already serves as proof_submitted_at; no
    # separate column needed for that.
    proof_image_url: Mapped[str] = mapped_column(Text)
    status: Mapped[ReservationPaymentStatus] = mapped_column(
        default=ReservationPaymentStatus.submitted, index=True
    )
    # Doubles as "proof reviewed by/at" - one reviewer/timestamp pair covers
    # both verification and rejection, since a proof is only ever reviewed
    # once at a time.
    verified_by: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    proof_rejection_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    # The real payment recorded against the client's first room bill when
    # the Admin approved this down payment (with the amount the Admin
    # actually received, which may differ from what the visitor typed).
    payment_transaction_id: Mapped[int | None] = mapped_column(
        ForeignKey("payment_transactions.id", ondelete="SET NULL"), nullable=True
    )

    reservation: Mapped["Reservation"] = relationship(back_populates="down_payment")
    transaction: Mapped["PaymentTransaction | None"] = relationship(
        foreign_keys=[payment_transaction_id]
    )

    @property
    def recorded_amount(self):
        """What the Admin actually recorded as received (None until the
        payment is approved, or if that payment was later reversed)."""
        transaction = self.transaction
        if transaction is None or transaction.is_reversed:
            return None
        return transaction.amount

    @property
    def proof_submitted_at(self) -> datetime:
        """Reuses created_at (the row is created exactly when proof is
        submitted) instead of a redundant duplicate timestamp column."""
        return self.created_at
