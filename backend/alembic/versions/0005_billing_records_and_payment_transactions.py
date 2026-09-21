"""replace payments with billing_records + payment_transactions

Revision ID: 0005
Revises: 0004
Create Date: 2026-08-06

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0005"
down_revision: Union[str, None] = "0004"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # The old `payments` table conflated a monthly obligation with a single
    # payment (no partial payments, no month/year, no reference number, no
    # audit trail) and has zero rows in every real deployment of this
    # feature so far - safe to drop and replace outright.
    op.drop_table("payments")

    op.create_table(
        "billing_records",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "client_profile_id",
            sa.Integer(),
            sa.ForeignKey("client_profiles.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "room_id", sa.Integer(), sa.ForeignKey("rooms.id", ondelete="SET NULL"), nullable=True
        ),
        sa.Column("billing_month", sa.Integer(), nullable=False),
        sa.Column("billing_year", sa.Integer(), nullable=False),
        sa.Column("amount_due", sa.Numeric(10, 2), nullable=False),
        sa.Column("due_date", sa.Date(), nullable=False),
        sa.Column(
            "status",
            sa.Enum("unpaid", "partially_paid", "paid", "overdue", name="billingstatus"),
            nullable=False,
            server_default="unpaid",
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.UniqueConstraint(
            "client_profile_id", "billing_month", "billing_year", name="uq_billing_client_month_year"
        ),
    )
    op.create_index("ix_billing_records_client_profile_id", "billing_records", ["client_profile_id"])
    op.create_index("ix_billing_records_due_date", "billing_records", ["due_date"])
    op.create_index("ix_billing_records_status", "billing_records", ["status"])
    op.create_index("ix_billing_month_year", "billing_records", ["billing_month", "billing_year"])

    op.create_table(
        "payment_transactions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "billing_record_id",
            sa.Integer(),
            sa.ForeignKey("billing_records.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("amount", sa.Numeric(10, 2), nullable=False),
        sa.Column("payment_date", sa.Date(), nullable=False),
        sa.Column("method", sa.String(50), nullable=True),
        sa.Column("reference_number", sa.String(100), nullable=True, unique=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column(
            "recorded_by_user_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("is_reversed", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("reversed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "reversed_by_user_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("reversal_reason", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index(
        "ix_payment_transactions_billing_record_id", "payment_transactions", ["billing_record_id"]
    )
    op.create_index(
        "ix_payment_transactions_reference_number", "payment_transactions", ["reference_number"]
    )
    op.create_index("ix_payment_transactions_is_reversed", "payment_transactions", ["is_reversed"])


def downgrade() -> None:
    op.drop_table("payment_transactions")
    op.drop_table("billing_records")

    # MySQL ENUM columns are inline (no separate type object like Postgres),
    # so nothing extra needs dropping here.
    op.create_table(
        "payments",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "client_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
        ),
        sa.Column(
            "reservation_id",
            sa.Integer(),
            sa.ForeignKey("reservations.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("amount", sa.Numeric(10, 2), nullable=False),
        sa.Column("method", sa.String(50), nullable=True),
        sa.Column(
            "status",
            sa.Enum("pending", "paid", "overdue", name="paymentstatus"),
            nullable=False,
            server_default="pending",
        ),
        sa.Column("due_date", sa.Date(), nullable=True),
        sa.Column("paid_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("ix_payments_client_id", "payments", ["client_id"])
    op.create_index("ix_payments_reservation_id", "payments", ["reservation_id"])
