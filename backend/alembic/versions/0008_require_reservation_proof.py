"""require reservation down payment proof, add rejected status + reason

Revision ID: 0008
Revises: 0007
Create Date: 2026-08-06

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0008"
down_revision: Union[str, None] = "0007"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.alter_column(
        "reservation_payments",
        "status",
        existing_type=sa.Enum(
            "submitted", "verified", "failed", "reversed", name="reservationpaymentstatus"
        ),
        type_=sa.Enum(
            "submitted", "verified", "rejected", "failed", "reversed",
            name="reservationpaymentstatus",
        ),
        existing_nullable=False,
        existing_server_default="submitted",
    )
    op.add_column(
        "reservation_payments", sa.Column("proof_rejection_reason", sa.Text(), nullable=True)
    )
    # Safe to enforce NOT NULL directly - proof was already effectively
    # required in practice and the table is expected to be empty/clean at
    # this point in the project's lifecycle.
    op.alter_column(
        "reservation_payments", "proof_image_url", existing_type=sa.Text(), nullable=False
    )


def downgrade() -> None:
    op.alter_column(
        "reservation_payments", "proof_image_url", existing_type=sa.Text(), nullable=True
    )
    op.drop_column("reservation_payments", "proof_rejection_reason")
    op.alter_column(
        "reservation_payments",
        "status",
        existing_type=sa.Enum(
            "submitted", "verified", "rejected", "failed", "reversed",
            name="reservationpaymentstatus",
        ),
        type_=sa.Enum(
            "submitted", "verified", "failed", "reversed", name="reservationpaymentstatus"
        ),
        existing_nullable=False,
        existing_server_default="submitted",
    )
