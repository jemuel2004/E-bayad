"""chat: conversations, members, messages, reactions

Revision ID: 0013
Revises: 0012
Create Date: 2026-11-22

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0013"
down_revision: Union[str, None] = "0012"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_TABLE_OPTS = {"mysql_charset": "utf8mb4", "mysql_collate": "utf8mb4_unicode_ci"}


def _timestamps() -> list[sa.Column]:
    return [
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    ]


def upgrade() -> None:
    op.create_table(
        "chat_conversations",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("kind", sa.Enum("group", "direct", name="conversationkind"), nullable=False),
        sa.Column("name", sa.String(120), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("is_default", sa.Boolean(), nullable=False, server_default=sa.text("0")),
        sa.Column("direct_key", sa.String(64), nullable=True, unique=True),
        sa.Column(
            "created_by_user_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("last_message_at", sa.DateTime(timezone=True), nullable=True),
        *_timestamps(),
        **_TABLE_OPTS,
    )
    op.create_index("ix_chat_conversations_kind", "chat_conversations", ["kind"])
    op.create_index("ix_chat_conversations_is_default", "chat_conversations", ["is_default"])
    op.create_index(
        "ix_chat_conversations_last_message_at", "chat_conversations", ["last_message_at"]
    )

    op.create_table(
        "chat_members",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "conversation_id",
            sa.Integer(),
            sa.ForeignKey("chat_conversations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "role",
            sa.Enum("admin", "member", name="chatmemberrole"),
            nullable=False,
            server_default="member",
        ),
        sa.Column("is_muted", sa.Boolean(), nullable=False, server_default=sa.text("0")),
        sa.Column("last_read_message_id", sa.Integer(), nullable=True),
        *_timestamps(),
        sa.UniqueConstraint("conversation_id", "user_id", name="uq_chat_member"),
        **_TABLE_OPTS,
    )
    op.create_index("ix_chat_members_conversation_id", "chat_members", ["conversation_id"])
    op.create_index("ix_chat_members_user_id", "chat_members", ["user_id"])

    op.create_table(
        "chat_messages",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "conversation_id",
            sa.Integer(),
            sa.ForeignKey("chat_conversations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "sender_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "kind",
            sa.Enum(
                "text", "image", "video", "audio", "file", "system", "call", name="messagekind"
            ),
            nullable=False,
            server_default="text",
        ),
        sa.Column("body", sa.Text(), nullable=True),
        sa.Column("attachment_path", sa.String(512), nullable=True),
        sa.Column("attachment_name", sa.String(255), nullable=True),
        sa.Column("attachment_mime", sa.String(100), nullable=True),
        sa.Column("attachment_size", sa.Integer(), nullable=True),
        sa.Column("meta", sa.JSON(), nullable=True),
        sa.Column(
            "reply_to_id",
            sa.Integer(),
            sa.ForeignKey("chat_messages.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("is_deleted", sa.Boolean(), nullable=False, server_default=sa.text("0")),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "deleted_by_user_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        *_timestamps(),
        **_TABLE_OPTS,
    )
    op.create_index(
        "ix_chat_messages_conversation_id_id", "chat_messages", ["conversation_id", "id"]
    )
    op.create_index("ix_chat_messages_sender_id", "chat_messages", ["sender_id"])

    op.create_table(
        "chat_reactions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "message_id",
            sa.Integer(),
            sa.ForeignKey("chat_messages.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("emoji", sa.String(32), nullable=False),
        *_timestamps(),
        sa.UniqueConstraint("message_id", "user_id", name="uq_chat_reaction_user"),
        **_TABLE_OPTS,
    )
    op.create_index("ix_chat_reactions_message_id", "chat_reactions", ["message_id"])


def downgrade() -> None:
    # Dropping a table drops its indexes too. MySQL refuses to drop an index
    # on its own while a foreign key still depends on it, so tables are
    # dropped directly, children first.
    op.drop_table("chat_reactions")
    op.drop_table("chat_messages")
    op.drop_table("chat_members")
    op.drop_table("chat_conversations")
