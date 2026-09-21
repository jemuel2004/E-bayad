"""room archived status, nullable reservation.room_id

Revision ID: 0007
Revises: 0006
Create Date: 2026-08-06

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0007"
down_revision: Union[str, None] = "0006"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.alter_column(
        "rooms",
        "status",
        existing_type=sa.Enum("available", "occupied", "maintenance", name="roomstatus"),
        type_=sa.Enum("available", "occupied", "maintenance", "archived", name="roomstatus"),
        existing_nullable=False,
        existing_server_default="available",
    )

    # Nullable so a cancelled/rejected reservation can be explicitly unlinked
    # from a room being deleted, without deleting the reservation row - the
    # FK's ON DELETE RESTRICT is unaffected and still blocks deleting a room
    # referenced by any reservation of any status.
    op.alter_column(
        "reservations",
        "room_id",
        existing_type=sa.Integer(),
        nullable=True,
    )


def downgrade() -> None:
    op.alter_column(
        "reservations",
        "room_id",
        existing_type=sa.Integer(),
        nullable=False,
    )
    op.alter_column(
        "rooms",
        "status",
        existing_type=sa.Enum("available", "occupied", "maintenance", "archived", name="roomstatus"),
        type_=sa.Enum("available", "occupied", "maintenance", name="roomstatus"),
        existing_nullable=False,
        existing_server_default="available",
    )
