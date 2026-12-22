from datetime import date

from sqlalchemy import Date, ForeignKey, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.mixins import TimestampMixin


class ClientProfile(Base, TimestampMixin):
    """Rental-specific data for a client, kept separate from the shared
    identity fields already on `users` (name/email) to avoid duplication."""

    __tablename__ = "client_profiles"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), unique=True, index=True
    )
    approved_reservation_id: Mapped[int | None] = mapped_column(
        ForeignKey("reservations.id", ondelete="SET NULL"), nullable=True
    )
    phone_number: Mapped[str | None] = mapped_column(String(30), nullable=True)
    assigned_room_id: Mapped[int | None] = mapped_column(
        ForeignKey("rooms.id", ondelete="SET NULL"), nullable=True
    )
    rental_start_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    monthly_rent: Mapped[float | None] = mapped_column(Numeric(10, 2), nullable=True)
    created_by_admin_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    # Record of the most recent checkout - cleared back to None whenever the
    # client is (re)assigned to a room, since they're active again. Older
    # checkouts remain discoverable via audit_logs; this only tracks the
    # latest one, matching this table's existing "current state" shape
    # (no per-stay history table exists here, same as elsewhere in this app).
    move_out_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    removal_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Set by the Admin and shown on the client's dashboard. NULL = not
    # scheduled yet (the dashboard says so instead of guessing a date).
    next_payment_date: Mapped[date | None] = mapped_column(Date, nullable=True)

    user: Mapped["User"] = relationship(back_populates="client_profile", foreign_keys=[user_id])
    assigned_room: Mapped["Room | None"] = relationship(foreign_keys=[assigned_room_id])
