"""payment edits + sources, down payment link, next payment date,
notification link/actor, email log

Revision ID: 0014
Revises: 0013
Create Date: 2026-11-22

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0014"
down_revision: Union[str, None] = "0013"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_TABLE_OPTS = {"mysql_charset": "utf8mb4", "mysql_collate": "utf8mb4_unicode_ci"}


def upgrade() -> None:
    op.add_column("client_profiles", sa.Column("next_payment_date", sa.Date(), nullable=True))

    op.add_column("notifications", sa.Column("link", sa.String(255), nullable=True))
    op.add_column("notifications", sa.Column("actor_user_id", sa.Integer(), nullable=True))
    op.create_foreign_key(
        "fk_notifications_actor_user_id",
        "notifications",
        "users",
        ["actor_user_id"],
        ["id"],
        ondelete="SET NULL",
    )

    op.add_column(
        "payment_transactions",
        sa.Column("source", sa.String(30), nullable=False, server_default="manual"),
    )

    op.add_column(
        "reservation_payments", sa.Column("payment_transaction_id", sa.Integer(), nullable=True)
    )
    op.create_foreign_key(
        "fk_reservation_payments_payment_transaction_id",
        "reservation_payments",
        "payment_transactions",
        ["payment_transaction_id"],
        ["id"],
        ondelete="SET NULL",
    )

    op.create_table(
        "payment_transaction_edits",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "transaction_id",
            sa.Integer(),
            sa.ForeignKey("payment_transactions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "edited_by_user_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("old_amount", sa.Numeric(10, 2), nullable=False),
        sa.Column("new_amount", sa.Numeric(10, 2), nullable=False),
        sa.Column("old_payment_date", sa.Date(), nullable=False),
        sa.Column("new_payment_date", sa.Date(), nullable=False),
        sa.Column("old_method", sa.String(50), nullable=True),
        sa.Column("new_method", sa.String(50), nullable=True),
        sa.Column("old_reference", sa.String(100), nullable=True),
        sa.Column("new_reference", sa.String(100), nullable=True),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        **_TABLE_OPTS,
    )
    op.create_index(
        "ix_payment_transaction_edits_transaction_id",
        "payment_transaction_edits",
        ["transaction_id"],
    )

    op.create_table(
        "email_logs",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("to_email", sa.String(255), nullable=False),
        sa.Column("kind", sa.String(50), nullable=False),
        sa.Column("subject", sa.String(255), nullable=False),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("error", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        **_TABLE_OPTS,
    )
    op.create_index("ix_email_logs_user_id", "email_logs", ["user_id"])
    op.create_index("ix_email_logs_status", "email_logs", ["status"])


def downgrade() -> None:
    op.drop_table("email_logs")
    op.drop_table("payment_transaction_edits")
    op.drop_constraint(
        "fk_reservation_payments_payment_transaction_id", "reservation_payments", type_="foreignkey"
    )
    op.drop_column("reservation_payments", "payment_transaction_id")
    op.drop_column("payment_transactions", "source")
    op.drop_constraint("fk_notifications_actor_user_id", "notifications", type_="foreignkey")
    op.drop_column("notifications", "actor_user_id")
    op.drop_column("notifications", "link")
    op.drop_column("client_profiles", "next_payment_date")
