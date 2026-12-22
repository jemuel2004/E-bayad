"""rent_payment_submissions + billing reminder tracking columns

Revision ID: 0012
Revises: 0011
Create Date: 2026-11-22

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0012"
down_revision: Union[str, None] = "0011"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "billing_records",
        sa.Column("due_reminder_sent_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "billing_records",
        sa.Column("overdue_notice_sent_at", sa.DateTime(timezone=True), nullable=True),
    )

    op.create_table(
        "rent_payment_submissions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "billing_record_id",
            sa.Integer(),
            sa.ForeignKey("billing_records.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("amount", sa.Numeric(10, 2), nullable=False),
        sa.Column("method", sa.String(50), nullable=False),
        sa.Column("reference_number", sa.String(100), nullable=True),
        sa.Column("proof_image_url", sa.String(512), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column(
            "status",
            sa.Enum("submitted", "verified", "rejected", name="rentpaymentstatus"),
            nullable=False,
            server_default="submitted",
        ),
        sa.Column(
            "reviewed_by_user_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("rejection_reason", sa.Text(), nullable=True),
        sa.Column(
            "payment_transaction_id",
            sa.Integer(),
            sa.ForeignKey("payment_transactions.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        mysql_charset="utf8mb4",
        mysql_collate="utf8mb4_unicode_ci",
    )
    op.create_index(
        "ix_rent_payment_submissions_billing_record_id",
        "rent_payment_submissions",
        ["billing_record_id"],
    )
    op.create_index(
        "ix_rent_payment_submissions_user_id", "rent_payment_submissions", ["user_id"]
    )
    op.create_index(
        "ix_rent_payment_submissions_reference_number",
        "rent_payment_submissions",
        ["reference_number"],
    )
    op.create_index(
        "ix_rent_payment_submissions_status", "rent_payment_submissions", ["status"]
    )


def downgrade() -> None:
    # Dropping the table drops its indexes (MySQL won't drop an FK-backing
    # index on its own).
    op.drop_table("rent_payment_submissions")
    op.drop_column("billing_records", "overdue_notice_sent_at")
    op.drop_column("billing_records", "due_reminder_sent_at")
