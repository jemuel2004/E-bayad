"""reservation down payment, new reservation statuses, rejection reason

Revision ID: 0006
Revises: 0005
Create Date: 2026-08-06

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0006"
down_revision: Union[str, None] = "0005"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # MySQL ENUM columns need the full new value set specified explicitly -
    # existing 'pending'/'approved'/'rejected' rows are preserved as-is.
    op.alter_column(
        "reservations",
        "status",
        existing_type=sa.Enum("pending", "approved", "rejected", name="reservationstatus"),
        type_=sa.Enum(
            "awaiting_payment", "pending", "approved", "rejected", "cancelled",
            name="reservationstatus",
        ),
        existing_nullable=False,
        existing_server_default="pending",
    )

    op.add_column("reservations", sa.Column("rejection_reason", sa.Text(), nullable=True))

    op.create_table(
        "reservation_payments",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "reservation_id",
            sa.Integer(),
            sa.ForeignKey("reservations.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column("amount", sa.Numeric(10, 2), nullable=False),
        sa.Column("method", sa.Text(), nullable=True),
        sa.Column("reference_number", sa.Text(), nullable=True),
        sa.Column("proof_image_url", sa.Text(), nullable=True),
        sa.Column(
            "status",
            sa.Enum("submitted", "verified", "failed", "reversed", name="reservationpaymentstatus"),
            nullable=False,
            server_default="submitted",
        ),
        sa.Column(
            "verified_by", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True
        ),
        sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index(
        "ix_reservation_payments_reservation_id", "reservation_payments", ["reservation_id"]
    )
    op.create_index(
        "ix_reservation_payments_reference_number", "reservation_payments", ["reference_number"]
    )
    op.create_index("ix_reservation_payments_status", "reservation_payments", ["status"])


def downgrade() -> None:
    op.drop_table("reservation_payments")
    op.drop_column("reservations", "rejection_reason")
    op.alter_column(
        "reservations",
        "status",
        existing_type=sa.Enum(
            "awaiting_payment", "pending", "approved", "rejected", "cancelled",
            name="reservationstatus",
        ),
        type_=sa.Enum("pending", "approved", "rejected", name="reservationstatus"),
        existing_nullable=False,
        existing_server_default="pending",
    )
