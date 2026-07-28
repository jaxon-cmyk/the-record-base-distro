"""Add internal organization isolation for the platform-owner console.

Revision ID: 0004_platform_owner_console
Revises: 0003_stripe_billing
Create Date: 2026-07-27
"""

from __future__ import annotations

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa


revision: str = "0004_platform_owner_console"
down_revision: str | None = "0003_stripe_billing"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "organizations",
        sa.Column("is_internal", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.create_index("ix_organization_internal", "organizations", ["is_internal", "deleted_at"])


def downgrade() -> None:
    op.drop_index("ix_organization_internal", table_name="organizations")
    op.drop_column("organizations", "is_internal")
