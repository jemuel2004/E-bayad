"""admin credentials and visitor role

Revision ID: 0002
Revises: 0001
Create Date: 2026-08-06

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0002"
down_revision: Union[str, None] = "0001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.alter_column(
        "users",
        "role",
        existing_type=sa.Enum("admin", "client", name="userrole"),
        type_=sa.Enum("admin", "visitor", "client", name="userrole"),
        existing_nullable=False,
        server_default="visitor",
    )

    op.create_table(
        "admin_credentials",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column("username", sa.String(100), nullable=False, unique=True),
        sa.Column("password_hash", sa.String(255), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("ix_admin_credentials_user_id", "admin_credentials", ["user_id"])
    op.create_index("ix_admin_credentials_username", "admin_credentials", ["username"])


def downgrade() -> None:
    op.drop_table("admin_credentials")
    op.alter_column(
        "users",
        "role",
        existing_type=sa.Enum("admin", "visitor", "client", name="userrole"),
        type_=sa.Enum("admin", "client", name="userrole"),
        existing_nullable=False,
        server_default="client",
    )
