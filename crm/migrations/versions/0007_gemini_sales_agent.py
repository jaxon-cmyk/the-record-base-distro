"""Add workspace Gemini sales-agent policy and auditable runs.

Revision ID: 0007_gemini_sales_agent
Revises: 0006_initial_password_setup
Create Date: 2026-07-27
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime, timezone
import uuid

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "0007_gemini_sales_agent"
down_revision: str | None = "0006_initial_password_setup"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _json_type() -> sa.JSON:
    return sa.JSON().with_variant(postgresql.JSONB(), "postgresql")


def upgrade() -> None:
    op.create_table(
        "ai_workspace_policies",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("workspace_id", sa.String(36), nullable=False),
        sa.Column("mode", sa.String(24), nullable=False),
        sa.Column("kill_switch", sa.Boolean(), nullable=False),
        sa.Column("business_name", sa.String(160), nullable=False),
        sa.Column("business_summary", sa.Text(), nullable=False),
        sa.Column("offering_summary", sa.Text(), nullable=False),
        sa.Column("ideal_customer_profile", sa.Text(), nullable=False),
        sa.Column("tone", sa.String(200), nullable=False),
        sa.Column("qualification_questions", _json_type(), nullable=False),
        sa.Column("prohibited_claims", _json_type(), nullable=False),
        sa.Column("max_daily_runs", sa.Integer(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["workspace_id"], ["workspaces.id"], ondelete="CASCADE"),
        sa.UniqueConstraint("workspace_id", name="uq_ai_policy_workspace"),
    )
    op.create_table(
        "ai_agent_runs",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("workspace_id", sa.String(36), nullable=False),
        sa.Column("policy_id", sa.String(36), nullable=False),
        sa.Column("contact_id", sa.String(36), nullable=False),
        sa.Column("requested_by_user_id", sa.String(36), nullable=True),
        sa.Column("provider", sa.String(40), nullable=False),
        sa.Column("model", sa.String(100), nullable=False),
        sa.Column("mode", sa.String(24), nullable=False),
        sa.Column("task", sa.String(24), nullable=False),
        sa.Column("channel", sa.String(24), nullable=False),
        sa.Column("goal", sa.String(500), nullable=False),
        sa.Column("status", sa.String(24), nullable=False),
        sa.Column("prompt_sha256", sa.String(64), nullable=False),
        sa.Column("evidence", _json_type(), nullable=False),
        sa.Column("output", _json_type(), nullable=True),
        sa.Column("input_tokens", sa.Integer(), nullable=False),
        sa.Column("output_tokens", sa.Integer(), nullable=False),
        sa.Column("total_tokens", sa.Integer(), nullable=False),
        sa.Column("error_code", sa.String(80), nullable=True),
        sa.Column("idempotency_key", sa.String(200), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["policy_id"], ["ai_workspace_policies.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["requested_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(
            ["workspace_id", "contact_id"],
            ["contacts.workspace_id", "contacts.id"],
            name="fk_ai_run_contact_workspace",
            ondelete="RESTRICT",
        ),
        sa.UniqueConstraint("workspace_id", "idempotency_key", name="uq_ai_run_workspace_key"),
    )
    op.create_index(
        "ix_ai_run_workspace_created", "ai_agent_runs", ["workspace_id", "created_at", "id"]
    )

    connection = op.get_bind()
    now = datetime.now(timezone.utc)
    workspaces = list(
        connection.execute(sa.text("SELECT id, name FROM workspaces")).mappings()
    )
    if workspaces:
        policy_table = sa.table(
            "ai_workspace_policies",
            sa.column("id", sa.String(36)),
            sa.column("workspace_id", sa.String(36)),
            sa.column("mode", sa.String(24)),
            sa.column("kill_switch", sa.Boolean()),
            sa.column("business_name", sa.String(160)),
            sa.column("business_summary", sa.Text()),
            sa.column("offering_summary", sa.Text()),
            sa.column("ideal_customer_profile", sa.Text()),
            sa.column("tone", sa.String(200)),
            sa.column("qualification_questions", _json_type()),
            sa.column("prohibited_claims", _json_type()),
            sa.column("max_daily_runs", sa.Integer()),
            sa.column("version", sa.Integer()),
            sa.column("deleted_at", sa.DateTime(timezone=True)),
            sa.column("created_at", sa.DateTime(timezone=True)),
            sa.column("updated_at", sa.DateTime(timezone=True)),
        )
        op.bulk_insert(
            policy_table,
            [
                {
                    "id": str(uuid.uuid4()),
                    "workspace_id": workspace["id"],
                    "mode": "observe",
                    "kill_switch": False,
                    "business_name": workspace["name"],
                    "business_summary": "",
                    "offering_summary": "",
                    "ideal_customer_profile": "",
                    "tone": "clear, helpful, and concise",
                    "qualification_questions": [],
                    "prohibited_claims": [],
                    "max_daily_runs": 50,
                    "version": 1,
                    "deleted_at": None,
                    "created_at": now,
                    "updated_at": now,
                }
                for workspace in workspaces
            ],
        )

    if op.get_bind().dialect.name == "postgresql":
        op.execute("ALTER TABLE ai_workspace_policies ENABLE ROW LEVEL SECURITY")
        op.execute(
            "CREATE POLICY crm_workspace_isolation ON ai_workspace_policies "
            "USING (crm_can_access_workspace(workspace_id)) "
            "WITH CHECK (crm_can_access_workspace(workspace_id))"
        )
        op.execute("ALTER TABLE ai_agent_runs ENABLE ROW LEVEL SECURITY")
        op.execute(
            "CREATE POLICY crm_workspace_isolation ON ai_agent_runs "
            "USING (crm_can_access_workspace(workspace_id)) "
            "WITH CHECK (crm_can_access_workspace(workspace_id))"
        )


def downgrade() -> None:
    op.drop_table("ai_agent_runs")
    op.drop_table("ai_workspace_policies")
