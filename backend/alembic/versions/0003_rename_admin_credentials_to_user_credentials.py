"""rename admin_credentials to user_credentials

Revision ID: 0003
Revises: 0002
Create Date: 2026-08-06

"""
from typing import Sequence, Union

from alembic import op

revision: str = "0003"
down_revision: Union[str, None] = "0002"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.rename_table("admin_credentials", "user_credentials")


def downgrade() -> None:
    op.rename_table("user_credentials", "admin_credentials")
