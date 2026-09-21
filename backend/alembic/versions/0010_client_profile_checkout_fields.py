"""add move_out_date and removal_reason to client_profiles

Revision ID: 0010
Revises: 0009
Create Date: 2026-08-06

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0010"
down_revision: Union[str, None] = "0009"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("client_profiles", sa.Column("move_out_date", sa.Date(), nullable=True))
    op.add_column("client_profiles", sa.Column("removal_reason", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("client_profiles", "removal_reason")
    op.drop_column("client_profiles", "move_out_date")
