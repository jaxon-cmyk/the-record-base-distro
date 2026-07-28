"""Add encrypted provider credentials and one-time Google OAuth state.

Revision ID: 0008_google_calendar_oauth
Revises: 0007_gemini_sales_agent
Create Date: 2026-07-28
"""

from __future__ import annotations

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa


revision: str = "0008_google_calendar_oauth"
down_revision: str | None = "0007_gemini_sales_agent"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    if op.get_bind().dialect.name == "postgresql":
        op.drop_constraint(
            "uq_integration_provider_account",
            "integration_connections",
            type_="unique",
        )
    else:
        with op.batch_alter_table("integration_connections") as batch_op:
            batch_op.drop_constraint(
                "uq_integration_provider_account", type_="unique"
            )
    op.create_index(
        "uq_integration_workspace_id",
        "integration_connections",
        ["workspace_id", "id"],
        unique=True,
    )
    op.create_table(
        "integration_credentials",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("workspace_id", sa.String(36), nullable=False),
        sa.Column("integration_connection_id", sa.String(36), nullable=False),
        sa.Column("provider", sa.String(40), nullable=False),
        sa.Column("ciphertext", sa.Text(), nullable=False),
        sa.Column("key_version", sa.String(40), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["workspace_id", "integration_connection_id"],
            ["integration_connections.workspace_id", "integration_connections.id"],
            name="fk_integration_credential_connection_workspace",
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint(
            "integration_connection_id", name="uq_integration_credential_connection"
        ),
    )
    op.create_index(
        "ix_integration_credential_workspace",
        "integration_credentials",
        ["workspace_id", "provider"],
    )
    op.create_table(
        "integration_oauth_states",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("user_id", sa.String(36), nullable=False),
        sa.Column("workspace_id", sa.String(36), nullable=False),
        sa.Column("provider", sa.String(40), nullable=False),
        sa.Column("token_hash", sa.String(64), nullable=False),
        sa.Column("code_verifier_ciphertext", sa.Text(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["workspace_id"], ["workspaces.id"], ondelete="CASCADE"),
        sa.UniqueConstraint("token_hash", name="uq_integration_oauth_state_hash"),
    )
    op.create_index(
        "ix_integration_oauth_state_lookup",
        "integration_oauth_states",
        ["user_id", "workspace_id", "provider", "used_at"],
    )
    op.create_index(
        "ix_integration_oauth_state_expiry",
        "integration_oauth_states",
        ["expires_at"],
    )

    if op.get_bind().dialect.name == "postgresql":
        op.execute("ALTER TABLE integration_credentials ENABLE ROW LEVEL SECURITY")
        op.execute(
            "CREATE POLICY crm_workspace_isolation ON integration_credentials "
            "USING (crm_can_access_workspace(workspace_id)) "
            "WITH CHECK (crm_can_access_workspace(workspace_id))"
        )
        op.execute("ALTER TABLE integration_oauth_states ENABLE ROW LEVEL SECURITY")
        op.execute(
            "CREATE POLICY crm_oauth_state_isolation ON integration_oauth_states "
            "USING ("
            "user_id = current_setting('crm.user_id', true) "
            "AND crm_can_access_workspace(workspace_id)"
            ") WITH CHECK ("
            "user_id = current_setting('crm.user_id', true) "
            "AND crm_can_access_workspace(workspace_id)"
            ")"
        )


def downgrade() -> None:
    op.drop_table("integration_oauth_states")
    op.drop_table("integration_credentials")
    op.drop_index("uq_integration_workspace_id", table_name="integration_connections")
    if op.get_bind().dialect.name == "postgresql":
        op.create_unique_constraint(
            "uq_integration_provider_account",
            "integration_connections",
            ["provider", "external_account_id"],
        )
    else:
        with op.batch_alter_table("integration_connections") as batch_op:
            batch_op.create_unique_constraint(
                "uq_integration_provider_account",
                ["provider", "external_account_id"],
            )
