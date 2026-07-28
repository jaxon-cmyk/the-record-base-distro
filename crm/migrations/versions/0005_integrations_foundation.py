"""Add workspace integration metadata and durable provider webhook receipts.

Revision ID: 0005_integrations_foundation
Revises: 0004_platform_owner_console
Create Date: 2026-07-27
"""

from __future__ import annotations

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "0005_integrations_foundation"
down_revision: str | None = "0004_platform_owner_console"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _json_type() -> sa.JSON:
    return sa.JSON().with_variant(postgresql.JSONB(), "postgresql")


def upgrade() -> None:
    op.create_table(
        "integration_connections",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("workspace_id", sa.String(36), nullable=False),
        sa.Column("provider", sa.String(40), nullable=False),
        sa.Column("status", sa.String(24), nullable=False),
        sa.Column("external_account_id", sa.String(160), nullable=True),
        sa.Column("secret_reference", sa.String(500), nullable=True),
        sa.Column("scopes", _json_type(), nullable=False),
        sa.Column("capabilities", _json_type(), nullable=False),
        sa.Column("last_health_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_event_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_error_code", sa.String(80), nullable=True),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["workspace_id"], ["workspaces.id"], ondelete="CASCADE"),
        sa.UniqueConstraint("workspace_id", "provider", name="uq_integration_workspace_provider"),
        sa.UniqueConstraint("provider", "external_account_id", name="uq_integration_provider_account"),
    )
    op.create_index(
        "ix_integration_workspace_status",
        "integration_connections",
        ["workspace_id", "status", "provider"],
    )
    op.create_table(
        "provider_webhook_events",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("workspace_id", sa.String(36), nullable=True),
        sa.Column("provider", sa.String(40), nullable=False),
        sa.Column("provider_event_id", sa.String(200), nullable=False),
        sa.Column("external_account_id", sa.String(160), nullable=True),
        sa.Column("event_type", sa.String(120), nullable=False),
        sa.Column("payload_sha256", sa.String(64), nullable=False),
        sa.Column("status", sa.String(24), nullable=False),
        sa.Column("error_code", sa.String(80), nullable=True),
        sa.Column("received_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("processed_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["workspace_id"], ["workspaces.id"], ondelete="SET NULL"),
        sa.UniqueConstraint("provider", "provider_event_id", name="uq_provider_webhook_event"),
    )
    op.create_index(
        "ix_provider_webhook_received", "provider_webhook_events", ["provider", "received_at"]
    )
    op.create_index(
        "ix_provider_webhook_workspace", "provider_webhook_events", ["workspace_id", "received_at"]
    )
    if op.get_bind().dialect.name == "postgresql":
        op.execute("ALTER TABLE integration_connections ENABLE ROW LEVEL SECURITY")
        op.execute(
            "CREATE POLICY crm_workspace_isolation ON integration_connections "
            "USING (crm_can_access_workspace(workspace_id)) "
            "WITH CHECK (crm_can_access_workspace(workspace_id))"
        )
        op.execute("ALTER TABLE provider_webhook_events ENABLE ROW LEVEL SECURITY")
        op.execute(
            """
            CREATE POLICY crm_provider_event_isolation ON provider_webhook_events
            USING (
              (workspace_id IS NOT NULL AND crm_can_access_workspace(workspace_id))
              OR provider_event_id = current_setting('crm.provider_event_id', true)
            )
            WITH CHECK (
              (workspace_id IS NOT NULL AND crm_can_access_workspace(workspace_id))
              OR provider_event_id = current_setting('crm.provider_event_id', true)
            )
            """
        )


def downgrade() -> None:
    op.drop_table("provider_webhook_events")
    op.drop_table("integration_connections")
