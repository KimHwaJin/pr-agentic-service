"""api_clients: the user a key belongs to

A key is one person's (2026-12-03): who a keyed request is made by comes
from the key's own row, never from an ``X-User-Id`` the caller sends.
Keys issued before have no owner and are refused until a new one is
issued.

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-03
"""

import sqlalchemy as sa
from alembic import op

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "api_clients",
        sa.Column("owner_user_id", sa.String(64), nullable=True),
    )
    op.create_index(
        "ix_api_clients_owner_user_id", "api_clients", ["owner_user_id"]
    )


def downgrade() -> None:
    op.drop_index("ix_api_clients_owner_user_id", "api_clients")
    op.drop_column("api_clients", "owner_user_id")
