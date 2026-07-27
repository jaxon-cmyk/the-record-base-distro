"""Create the independent CRM foundation schema.

Revision ID: 0001_crm_foundation
Revises:
Create Date: 2026-07-27
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime, timezone

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "0001_crm_foundation"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_NOW = datetime(2026, 7, 27, tzinfo=timezone.utc)
_JSON = sa.JSON().with_variant(postgresql.JSONB(), "postgresql")


PLAN_ROWS = [
    {
        "id": "10000000-0000-4000-8000-000000000001",
        "code": "starter",
        "version": 1,
        "display_name": "Starter",
        "monthly_cents": 7_900,
        "annual_cents": 79_000,
        "trial_days": 14,
        "active": True,
        "created_at": _NOW,
        "updated_at": _NOW,
        "effective_from": _NOW,
        "entitlements": {
            "workspaces": 1,
            "staff": 3,
            "active_contacts": 10_000,
            "published_workflows": 10,
            "ai_mode": "assist",
            "api_access": False,
            "white_label": False,
        },
    },
    {
        "id": "10000000-0000-4000-8000-000000000002",
        "code": "pro",
        "version": 1,
        "display_name": "Pro",
        "monthly_cents": 24_900,
        "annual_cents": 249_000,
        "trial_days": 14,
        "active": True,
        "created_at": _NOW,
        "updated_at": _NOW,
        "effective_from": _NOW,
        "entitlements": {
            "workspaces": 5,
            "staff": 15,
            "active_contacts": 100_000,
            "published_workflows": -1,
            "ai_mode": "autopilot",
            "api_access": True,
            "white_label": False,
        },
    },
    {
        "id": "10000000-0000-4000-8000-000000000003",
        "code": "agency",
        "version": 1,
        "display_name": "Agency",
        "monthly_cents": 44_900,
        "annual_cents": 449_000,
        "trial_days": 14,
        "active": True,
        "created_at": _NOW,
        "updated_at": _NOW,
        "effective_from": _NOW,
        "entitlements": {
            "workspaces": -1,
            "staff": 25,
            "active_contacts": 250_000,
            "published_workflows": -1,
            "ai_mode": "autopilot",
            "api_access": True,
            "white_label": True,
            "usage_rebilling": True,
            "blueprints": True,
        },
    },
]


WORKSPACE_TABLES = [
    "contacts",
    "pipelines",
    "pipeline_stages",
    "opportunities",
    "tasks",
    "usage_budgets",
    "usage_entries",
]


def _identity() -> sa.Column:
    return sa.Column("id", sa.String(length=36), primary_key=True)


def _timestamps() -> tuple[sa.Column, sa.Column]:
    return (
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )


def _mutable() -> tuple[sa.Column, sa.Column, sa.Column, sa.Column]:
    created_at, updated_at = _timestamps()
    return (
        created_at,
        updated_at,
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
    )


def upgrade() -> None:
    op.create_table(
        "plan_versions",
        _identity(),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("display_name", sa.String(length=80), nullable=False),
        sa.Column("monthly_cents", sa.Integer(), nullable=False),
        sa.Column("annual_cents", sa.Integer(), nullable=False),
        sa.Column("trial_days", sa.Integer(), nullable=False),
        sa.Column("entitlements", _JSON, nullable=False),
        sa.Column("active", sa.Boolean(), nullable=False),
        sa.Column("effective_from", sa.DateTime(timezone=True), nullable=False),
        *_timestamps(),
        sa.UniqueConstraint("code", "version", name="uq_plan_code_version"),
    )
    op.create_index("ix_plan_active", "plan_versions", ["code", "active"])

    op.create_table(
        "users",
        _identity(),
        sa.Column("email", sa.String(length=320), nullable=False),
        sa.Column("full_name", sa.String(length=160), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("email_verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        *_mutable(),
    )
    op.create_index("ix_users_email", "users", ["email"], unique=True)

    op.create_table(
        "organizations",
        _identity(),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("slug", sa.String(length=100), nullable=False),
        sa.Column("plan_code", sa.String(length=32), nullable=False),
        sa.Column("plan_version", sa.Integer(), nullable=False),
        sa.Column("trial_ends_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("active_contact_count", sa.Integer(), nullable=False),
        *_mutable(),
    )
    op.create_index("ix_organizations_slug", "organizations", ["slug"], unique=True)

    op.create_table(
        "workspaces",
        _identity(),
        sa.Column(
            "organization_id",
            sa.String(length=36),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("slug", sa.String(length=100), nullable=False),
        sa.Column("timezone", sa.String(length=64), nullable=False),
        sa.Column("currency", sa.String(length=3), nullable=False),
        *_mutable(),
        sa.UniqueConstraint("organization_id", "slug", name="uq_workspace_org_slug"),
        sa.UniqueConstraint("organization_id", "id", name="uq_workspace_org_id"),
    )
    op.create_index("ix_workspace_org", "workspaces", ["organization_id", "deleted_at"])

    op.create_table(
        "memberships",
        _identity(),
        sa.Column(
            "user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "organization_id",
            sa.String(length=36),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "workspace_id",
            sa.String(length=36),
            nullable=True,
        ),
        sa.Column("role", sa.String(length=40), nullable=False),
        sa.Column("permissions", _JSON, nullable=False),
        *_mutable(),
        sa.ForeignKeyConstraint(
            ["organization_id", "workspace_id"],
            ["workspaces.organization_id", "workspaces.id"],
            name="fk_membership_workspace_org",
            ondelete="CASCADE",
        ),
    )
    op.create_index(
        "uq_membership_org_scope",
        "memberships",
        ["user_id", "organization_id"],
        unique=True,
        postgresql_where=sa.text("workspace_id IS NULL AND deleted_at IS NULL"),
        sqlite_where=sa.text("workspace_id IS NULL AND deleted_at IS NULL"),
    )
    op.create_index(
        "uq_membership_workspace_scope",
        "memberships",
        ["user_id", "workspace_id"],
        unique=True,
        postgresql_where=sa.text("workspace_id IS NOT NULL AND deleted_at IS NULL"),
        sqlite_where=sa.text("workspace_id IS NOT NULL AND deleted_at IS NULL"),
    )
    op.create_index(
        "ix_membership_workspace_user",
        "memberships",
        ["workspace_id", "user_id", "deleted_at"],
    )
    op.create_index(
        "ix_membership_org_user",
        "memberships",
        ["organization_id", "user_id", "deleted_at"],
    )

    op.create_table(
        "refresh_sessions",
        _identity(),
        sa.Column(
            "user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("family_id", sa.String(length=36), nullable=False),
        sa.Column("token_hash", sa.String(length=64), nullable=False, unique=True),
        sa.Column("csrf_hash", sa.String(length=64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("replaced_by_id", sa.String(length=36), nullable=True),
        sa.Column("user_agent", sa.String(length=500), nullable=True),
        sa.Column("ip_address", sa.String(length=64), nullable=True),
        *_timestamps(),
    )
    op.create_index("ix_refresh_user", "refresh_sessions", ["user_id", "revoked_at"])
    op.create_index("ix_refresh_sessions_family_id", "refresh_sessions", ["family_id"])

    op.create_table(
        "contacts",
        _identity(),
        sa.Column(
            "workspace_id",
            sa.String(length=36),
            sa.ForeignKey("workspaces.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("first_name", sa.String(length=100), nullable=False),
        sa.Column("last_name", sa.String(length=100), nullable=False),
        sa.Column("email", sa.String(length=320), nullable=True),
        sa.Column("phone", sa.String(length=40), nullable=True),
        sa.Column("company_name", sa.String(length=160), nullable=True),
        sa.Column("status", sa.String(length=40), nullable=False),
        sa.Column(
            "owner_user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("tags", _JSON, nullable=False),
        sa.Column("custom_fields", _JSON, nullable=False),
        *_mutable(),
        sa.UniqueConstraint("workspace_id", "id", name="uq_contact_workspace_id"),
    )
    op.create_index(
        "ix_contact_workspace_created", "contacts", ["workspace_id", "created_at", "id"]
    )
    op.create_index(
        "ix_contact_workspace_email", "contacts", ["workspace_id", "email"]
    )

    op.create_table(
        "pipelines",
        _identity(),
        sa.Column(
            "workspace_id",
            sa.String(length=36),
            sa.ForeignKey("workspaces.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("is_default", sa.Boolean(), nullable=False),
        *_mutable(),
        sa.UniqueConstraint("workspace_id", "id", name="uq_pipeline_workspace_id"),
    )
    op.create_index("ix_pipeline_workspace", "pipelines", ["workspace_id", "deleted_at"])
    op.create_index(
        "uq_pipeline_workspace_default",
        "pipelines",
        ["workspace_id"],
        unique=True,
        postgresql_where=sa.text("is_default AND deleted_at IS NULL"),
        sqlite_where=sa.text("is_default = 1 AND deleted_at IS NULL"),
    )

    op.create_table(
        "pipeline_stages",
        _identity(),
        sa.Column(
            "workspace_id",
            sa.String(length=36),
            nullable=False,
        ),
        sa.Column(
            "pipeline_id",
            sa.String(length=36),
            nullable=False,
        ),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("probability", sa.Integer(), nullable=False),
        sa.Column("color", sa.String(length=16), nullable=False),
        *_mutable(),
        sa.ForeignKeyConstraint(
            ["workspace_id", "pipeline_id"],
            ["pipelines.workspace_id", "pipelines.id"],
            name="fk_stage_pipeline_workspace",
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint(
            "workspace_id", "pipeline_id", "id", name="uq_stage_workspace_pipeline_id"
        ),
    )
    op.create_index(
        "ix_stage_workspace_pipeline",
        "pipeline_stages",
        ["workspace_id", "pipeline_id", "deleted_at"],
    )
    op.create_index(
        "uq_stage_pipeline_position",
        "pipeline_stages",
        ["pipeline_id", "position"],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
        sqlite_where=sa.text("deleted_at IS NULL"),
    )

    op.create_table(
        "opportunities",
        _identity(),
        sa.Column(
            "workspace_id",
            sa.String(length=36),
            nullable=False,
        ),
        sa.Column(
            "pipeline_id",
            sa.String(length=36),
            nullable=False,
        ),
        sa.Column(
            "stage_id",
            sa.String(length=36),
            nullable=False,
        ),
        sa.Column(
            "contact_id",
            sa.String(length=36),
            nullable=True,
        ),
        sa.Column(
            "owner_user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("name", sa.String(length=180), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("value_cents", sa.Integer(), nullable=False),
        sa.Column("currency", sa.String(length=3), nullable=False),
        sa.Column("expected_close_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True),
        *_mutable(),
        sa.ForeignKeyConstraint(
            ["workspace_id", "pipeline_id"],
            ["pipelines.workspace_id", "pipelines.id"],
            name="fk_opportunity_pipeline_workspace",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id", "pipeline_id", "stage_id"],
            [
                "pipeline_stages.workspace_id",
                "pipeline_stages.pipeline_id",
                "pipeline_stages.id",
            ],
            name="fk_opportunity_stage_pipeline_workspace",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id", "contact_id"],
            ["contacts.workspace_id", "contacts.id"],
            name="fk_opportunity_contact_workspace",
            ondelete="RESTRICT",
        ),
        sa.UniqueConstraint("workspace_id", "id", name="uq_opportunity_workspace_id"),
    )
    op.create_index(
        "ix_opportunity_workspace_created",
        "opportunities",
        ["workspace_id", "created_at", "id"],
    )
    op.create_index(
        "ix_opportunity_pipeline_stage",
        "opportunities",
        ["pipeline_id", "stage_id", "deleted_at"],
    )

    op.create_table(
        "tasks",
        _identity(),
        sa.Column(
            "workspace_id",
            sa.String(length=36),
            sa.ForeignKey("workspaces.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("title", sa.String(length=240), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("priority", sa.String(length=20), nullable=False),
        sa.Column("due_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "assignee_user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "contact_id",
            sa.String(length=36),
            nullable=True,
        ),
        sa.Column(
            "opportunity_id",
            sa.String(length=36),
            nullable=True,
        ),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        *_mutable(),
        sa.ForeignKeyConstraint(
            ["workspace_id", "contact_id"],
            ["contacts.workspace_id", "contacts.id"],
            name="fk_task_contact_workspace",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id", "opportunity_id"],
            ["opportunities.workspace_id", "opportunities.id"],
            name="fk_task_opportunity_workspace",
            ondelete="RESTRICT",
        ),
    )
    op.create_index(
        "ix_task_workspace_created", "tasks", ["workspace_id", "created_at", "id"]
    )
    op.create_index(
        "ix_task_workspace_due", "tasks", ["workspace_id", "due_at", "status"]
    )

    op.create_table(
        "audit_events",
        _identity(),
        sa.Column(
            "organization_id",
            sa.String(length=36),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "workspace_id",
            sa.String(length=36),
            nullable=True,
        ),
        sa.Column(
            "actor_user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("action", sa.String(length=100), nullable=False),
        sa.Column("target_type", sa.String(length=80), nullable=False),
        sa.Column("target_id", sa.String(length=36), nullable=True),
        sa.Column("before", _JSON, nullable=True),
        sa.Column("after", _JSON, nullable=True),
        sa.Column("request_id", sa.String(length=100), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["organization_id", "workspace_id"],
            ["workspaces.organization_id", "workspaces.id"],
            name="fk_audit_workspace_org",
            ondelete="RESTRICT",
        ),
    )
    op.create_index(
        "ix_audit_workspace_created",
        "audit_events",
        ["workspace_id", "created_at", "id"],
    )
    op.create_index(
        "ix_audit_org_created",
        "audit_events",
        ["organization_id", "created_at", "id"],
    )

    op.create_table(
        "usage_budgets",
        _identity(),
        sa.Column(
            "workspace_id",
            sa.String(length=36),
            sa.ForeignKey("workspaces.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("period_start", sa.DateTime(timezone=True), nullable=False),
        sa.Column("budget_cents", sa.Integer(), nullable=False),
        sa.Column("hard_limit", sa.Boolean(), nullable=False),
        sa.Column("auto_replenish_cents", sa.Integer(), nullable=False),
        *_mutable(),
        sa.UniqueConstraint("workspace_id", "period_start", name="uq_usage_budget_period"),
    )

    op.create_table(
        "usage_entries",
        _identity(),
        sa.Column(
            "workspace_id",
            sa.String(length=36),
            sa.ForeignKey("workspaces.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("category", sa.String(length=50), nullable=False),
        sa.Column("provider", sa.String(length=50), nullable=False),
        sa.Column("provider_event_id", sa.String(length=160), nullable=False),
        sa.Column("quantity", sa.Numeric(18, 6), nullable=False),
        sa.Column("provider_cost_cents", sa.Integer(), nullable=False),
        sa.Column("platform_fee_cents", sa.Integer(), nullable=False),
        sa.Column("customer_cost_cents", sa.Integer(), nullable=False),
        sa.Column("details", _JSON, nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("provider", "provider_event_id", name="uq_usage_provider_event"),
    )
    op.create_index(
        "ix_usage_workspace_occurred", "usage_entries", ["workspace_id", "occurred_at"]
    )

    op.create_table(
        "idempotency_records",
        _identity(),
        sa.Column(
            "user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "workspace_id",
            sa.String(length=36),
            sa.ForeignKey("workspaces.id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column("method", sa.String(length=10), nullable=False),
        sa.Column("path", sa.String(length=500), nullable=False),
        sa.Column("idempotency_key", sa.String(length=200), nullable=False),
        sa.Column("request_hash", sa.String(length=64), nullable=False),
        sa.Column("response_status", sa.Integer(), nullable=False),
        sa.Column("response_body", _JSON, nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint(
            "user_id",
            "method",
            "path",
            "idempotency_key",
            name="uq_idempotency_request",
        ),
    )
    op.create_index(
        "ix_idempotency_expiry", "idempotency_records", ["expires_at"]
    )

    plan_versions = sa.table(
        "plan_versions",
        sa.column("id", sa.String(length=36)),
        sa.column("code", sa.String(length=32)),
        sa.column("version", sa.Integer()),
        sa.column("display_name", sa.String(length=80)),
        sa.column("monthly_cents", sa.Integer()),
        sa.column("annual_cents", sa.Integer()),
        sa.column("trial_days", sa.Integer()),
        sa.column("entitlements", _JSON),
        sa.column("active", sa.Boolean()),
        sa.column("effective_from", sa.DateTime(timezone=True)),
        sa.column("created_at", sa.DateTime(timezone=True)),
        sa.column("updated_at", sa.DateTime(timezone=True)),
    )
    op.bulk_insert(plan_versions, PLAN_ROWS)

    bind = op.get_bind()
    if bind.dialect.name != "postgresql":
        return

    # These SECURITY DEFINER helpers are owned by the schema-migration role.
    # Production verifies that the API role is a distinct non-owner without
    # SUPERUSER/BYPASSRLS before activating a release.
    op.execute(
        """
        CREATE OR REPLACE FUNCTION crm_can_access_workspace(target_workspace_id text)
        RETURNS boolean
        LANGUAGE sql
        STABLE
        SECURITY DEFINER
        SET search_path = public
        AS $$
          SELECT EXISTS (
            SELECT 1
            FROM memberships m
            JOIN workspaces w ON w.organization_id = m.organization_id
            WHERE m.user_id = current_setting('crm.user_id', true)
              AND m.deleted_at IS NULL
              AND w.id = target_workspace_id
              AND w.deleted_at IS NULL
              AND (
                m.workspace_id = target_workspace_id
                OR (
                  m.workspace_id IS NULL
                  AND m.role IN ('organization_owner', 'organization_admin', 'billing_admin')
                )
              )
          )
        $$
        """
    )
    op.execute(
        """
        CREATE OR REPLACE FUNCTION crm_can_access_organization(target_organization_id text)
        RETURNS boolean
        LANGUAGE sql
        STABLE
        SECURITY DEFINER
        SET search_path = public
        AS $$
          SELECT EXISTS (
            SELECT 1
            FROM memberships m
            WHERE m.user_id = current_setting('crm.user_id', true)
              AND m.organization_id = target_organization_id
              AND m.workspace_id IS NULL
              AND m.deleted_at IS NULL
          )
        $$
        """
    )
    op.execute("ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY")
    op.execute(
        """
        CREATE POLICY crm_workspace_isolation ON workspaces
        USING (
          crm_can_access_workspace(id)
          OR crm_can_access_organization(organization_id)
        )
        WITH CHECK (crm_can_access_organization(organization_id))
        """
    )
    for table_name in WORKSPACE_TABLES:
        op.execute(f"ALTER TABLE {table_name} ENABLE ROW LEVEL SECURITY")
        op.execute(
            f"CREATE POLICY crm_workspace_isolation ON {table_name} "
            "USING (crm_can_access_workspace(workspace_id)) "
            "WITH CHECK (crm_can_access_workspace(workspace_id))"
        )
    op.execute("ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY")
    op.execute(
        """
        CREATE POLICY crm_audit_isolation ON audit_events
        USING (
          (workspace_id IS NOT NULL AND crm_can_access_workspace(workspace_id))
          OR crm_can_access_organization(organization_id)
        )
        WITH CHECK (
          (workspace_id IS NOT NULL AND crm_can_access_workspace(workspace_id))
          OR crm_can_access_organization(organization_id)
        )
        """
    )
    op.execute(
        """
        CREATE OR REPLACE FUNCTION crm_reject_immutable_mutation()
        RETURNS trigger
        LANGUAGE plpgsql
        AS $$
        BEGIN
          RAISE EXCEPTION '% is append-only', TG_TABLE_NAME
            USING ERRCODE = '55000';
        END
        $$
        """
    )
    op.execute(
        """
        CREATE TRIGGER crm_audit_events_append_only
        BEFORE UPDATE OR DELETE ON audit_events
        FOR EACH ROW EXECUTE FUNCTION crm_reject_immutable_mutation()
        """
    )
    op.execute(
        """
        CREATE TRIGGER crm_usage_entries_append_only
        BEFORE UPDATE OR DELETE ON usage_entries
        FOR EACH ROW EXECUTE FUNCTION crm_reject_immutable_mutation()
        """
    )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("DROP TRIGGER IF EXISTS crm_audit_events_append_only ON audit_events")
        op.execute("DROP TRIGGER IF EXISTS crm_usage_entries_append_only ON usage_entries")
        op.execute("DROP FUNCTION IF EXISTS crm_reject_immutable_mutation()")
        op.execute("DROP POLICY IF EXISTS crm_audit_isolation ON audit_events")
        op.execute("DROP POLICY IF EXISTS crm_workspace_isolation ON workspaces")
        for table_name in WORKSPACE_TABLES:
            op.execute(
                f"DROP POLICY IF EXISTS crm_workspace_isolation ON {table_name}"
            )
        op.execute("DROP FUNCTION IF EXISTS crm_can_access_workspace(text)")
        op.execute("DROP FUNCTION IF EXISTS crm_can_access_organization(text)")

    for table_name in (
        "idempotency_records",
        "usage_entries",
        "usage_budgets",
        "audit_events",
        "tasks",
        "opportunities",
        "pipeline_stages",
        "pipelines",
        "contacts",
        "refresh_sessions",
        "memberships",
        "workspaces",
        "organizations",
        "users",
        "plan_versions",
    ):
        op.drop_table(table_name)
