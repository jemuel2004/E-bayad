"""remove awaiting_payment reservation status, add is_archived

Revision ID: 0009
Revises: 0008
Create Date: 2026-08-06

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0009"
down_revision: Union[str, None] = "0008"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Data migration first, before narrowing the enum, so no row is left
    # holding a value the new column type will reject. A reservation that
    # already has a down payment row completed the proof-submission step
    # and is a genuine active request -> pending. One with no down payment
    # at all was an abandoned draft that never became a real request -> the
    # same bucket a visitor-cancelled draft would already be in: cancelled.
    op.execute(
        """
        UPDATE reservations r
        SET r.status = 'pending'
        WHERE r.status = 'awaiting_payment'
          AND EXISTS (SELECT 1 FROM reservation_payments p WHERE p.reservation_id = r.id)
        """
    )
    op.execute(
        """
        UPDATE reservations r
        SET r.status = 'cancelled'
        WHERE r.status = 'awaiting_payment'
          AND NOT EXISTS (SELECT 1 FROM reservation_payments p WHERE p.reservation_id = r.id)
        """
    )

    op.alter_column(
        "reservations",
        "status",
        existing_type=sa.Enum(
            "awaiting_payment", "pending", "approved", "rejected", "cancelled",
            name="reservationstatus",
        ),
        type_=sa.Enum("pending", "approved", "rejected", "cancelled", name="reservationstatus"),
        existing_nullable=False,
        existing_server_default="pending",
    )

    op.add_column(
        "reservations",
        sa.Column("is_archived", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.create_index("ix_reservations_is_archived", "reservations", ["is_archived"])


def downgrade() -> None:
    op.drop_index("ix_reservations_is_archived", table_name="reservations")
    op.drop_column("reservations", "is_archived")

    op.alter_column(
        "reservations",
        "status",
        existing_type=sa.Enum("pending", "approved", "rejected", "cancelled", name="reservationstatus"),
        type_=sa.Enum(
            "awaiting_payment", "pending", "approved", "rejected", "cancelled",
            name="reservationstatus",
        ),
        existing_nullable=False,
        existing_server_default="pending",
    )
