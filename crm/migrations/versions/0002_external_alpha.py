"""Add the external-alpha lead, inbox, booking, and workflow slice.

Revision ID: 0002_external_alpha
Revises: 0001_crm_foundation
Create Date: 2026-07-27
"""

from __future__ import annotations

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "0002_external_alpha"
down_revision: str | None = "0001_crm_foundation"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_JSON = sa.JSON().with_variant(postgresql.JSONB(), "postgresql")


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


WORKSPACE_TABLES = (
    "consent_records",
    "lead_forms",
    "lead_submissions",
    "conversations",
    "conversation_messages",
    "calendars",
    "appointments",
    "workflow_definitions",
    "workflow_versions",
    "workflow_runs",
)


APPEND_ONLY_TABLES = (
    ("consent_records", "crm_consent_records_append_only"),
    ("lead_submissions", "crm_lead_submissions_append_only"),
    ("workflow_versions", "crm_workflow_versions_append_only"),
)


def upgrade() -> None:
    op.create_table(
        "auth_action_tokens",
        _identity(),
        sa.Column(
            "user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("purpose", sa.String(length=40), nullable=False),
        sa.Column("token_hash", sa.String(length=64), nullable=False, unique=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index(
        "ix_auth_action_user_purpose",
        "auth_action_tokens",
        ["user_id", "purpose", "used_at"],
    )
    op.create_index("ix_auth_action_expiry", "auth_action_tokens", ["expires_at"])

    op.create_table(
        "organization_invitations",
        _identity(),
        sa.Column(
            "organization_id",
            sa.String(length=36),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("email", sa.String(length=320), nullable=False),
        sa.Column("role", sa.String(length=40), nullable=False),
        sa.Column("workspace_ids", _JSON, nullable=False),
        sa.Column("permissions", _JSON, nullable=False),
        sa.Column("token_hash", sa.String(length=64), nullable=False, unique=True),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("accepted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "invited_by_user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("idempotency_key", sa.String(length=200), nullable=False),
        *_timestamps(),
        sa.UniqueConstraint(
            "organization_id", "idempotency_key", name="uq_invitation_org_key"
        ),
    )
    op.create_index(
        "ix_invitation_org_status",
        "organization_invitations",
        ["organization_id", "status", "created_at"],
    )
    op.create_index(
        "ix_invitation_email_status",
        "organization_invitations",
        ["email", "status"],
    )

    op.create_table(
        "consent_records",
        _identity(),
        sa.Column("workspace_id", sa.String(length=36), nullable=False),
        sa.Column("contact_id", sa.String(length=36), nullable=False),
        sa.Column("channel", sa.String(length=24), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("source", sa.String(length=80), nullable=False),
        sa.Column("evidence", _JSON, nullable=False),
        sa.Column("legal_basis", sa.String(length=80), nullable=True),
        sa.Column(
            "recorded_by_user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["workspace_id", "contact_id"],
            ["contacts.workspace_id", "contacts.id"],
            name="fk_consent_contact_workspace",
            ondelete="RESTRICT",
        ),
    )
    op.create_index(
        "ix_consent_contact_channel",
        "consent_records",
        ["workspace_id", "contact_id", "channel", "created_at"],
    )

    op.create_table(
        "lead_forms",
        _identity(),
        sa.Column(
            "workspace_id",
            sa.String(length=36),
            sa.ForeignKey("workspaces.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("slug", sa.String(length=120), nullable=False, unique=True),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("fields", _JSON, nullable=False),
        sa.Column("pipeline_id", sa.String(length=36), nullable=True),
        sa.Column("stage_id", sa.String(length=36), nullable=True),
        sa.Column("create_opportunity", sa.Boolean(), nullable=False),
        sa.Column("opportunity_name", sa.String(length=180), nullable=False),
        *_mutable(),
        sa.UniqueConstraint("workspace_id", "slug", name="uq_lead_form_workspace_slug"),
        sa.UniqueConstraint("workspace_id", "id", name="uq_lead_form_workspace_id"),
        sa.ForeignKeyConstraint(
            ["workspace_id", "pipeline_id"],
            ["pipelines.workspace_id", "pipelines.id"],
            name="fk_lead_form_pipeline_workspace",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id", "pipeline_id", "stage_id"],
            [
                "pipeline_stages.workspace_id",
                "pipeline_stages.pipeline_id",
                "pipeline_stages.id",
            ],
            name="fk_lead_form_stage_workspace",
            ondelete="RESTRICT",
        ),
    )
    op.create_index(
        "ix_lead_form_workspace",
        "lead_forms",
        ["workspace_id", "status", "created_at"],
    )

    op.create_table(
        "lead_submissions",
        _identity(),
        sa.Column("workspace_id", sa.String(length=36), nullable=False),
        sa.Column("form_id", sa.String(length=36), nullable=False),
        sa.Column("contact_id", sa.String(length=36), nullable=False),
        sa.Column("opportunity_id", sa.String(length=36), nullable=True),
        sa.Column("idempotency_key", sa.String(length=200), nullable=False),
        sa.Column("payload", _JSON, nullable=False),
        sa.Column("provenance", _JSON, nullable=False),
        sa.Column("contact_created", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("form_id", "idempotency_key", name="uq_submission_form_key"),
        sa.ForeignKeyConstraint(
            ["workspace_id", "form_id"],
            ["lead_forms.workspace_id", "lead_forms.id"],
            name="fk_submission_form_workspace",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id", "contact_id"],
            ["contacts.workspace_id", "contacts.id"],
            name="fk_submission_contact_workspace",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id", "opportunity_id"],
            ["opportunities.workspace_id", "opportunities.id"],
            name="fk_submission_opportunity_workspace",
            ondelete="RESTRICT",
        ),
    )
    op.create_index(
        "ix_submission_workspace_created",
        "lead_submissions",
        ["workspace_id", "created_at", "id"],
    )

    op.create_table(
        "conversations",
        _identity(),
        sa.Column("workspace_id", sa.String(length=36), nullable=False),
        sa.Column("contact_id", sa.String(length=36), nullable=False),
        sa.Column("channel", sa.String(length=24), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("idempotency_key", sa.String(length=200), nullable=False),
        sa.Column("last_message_at", sa.DateTime(timezone=True), nullable=True),
        *_mutable(),
        sa.UniqueConstraint("workspace_id", "id", name="uq_conversation_workspace_id"),
        sa.UniqueConstraint(
            "workspace_id", "idempotency_key", name="uq_conversation_workspace_key"
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id", "contact_id"],
            ["contacts.workspace_id", "contacts.id"],
            name="fk_conversation_contact_workspace",
            ondelete="RESTRICT",
        ),
    )
    op.create_index(
        "ix_conversation_workspace_updated",
        "conversations",
        ["workspace_id", "updated_at", "id"],
    )

    op.create_table(
        "conversation_messages",
        _identity(),
        sa.Column("workspace_id", sa.String(length=36), nullable=False),
        sa.Column("conversation_id", sa.String(length=36), nullable=False),
        sa.Column("contact_id", sa.String(length=36), nullable=False),
        sa.Column("channel", sa.String(length=24), nullable=False),
        sa.Column("direction", sa.String(length=16), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("idempotency_key", sa.String(length=200), nullable=False),
        sa.Column(
            "sent_by_user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint(
            "workspace_id", "idempotency_key", name="uq_message_workspace_key"
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id", "conversation_id"],
            ["conversations.workspace_id", "conversations.id"],
            name="fk_message_conversation_workspace",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id", "contact_id"],
            ["contacts.workspace_id", "contacts.id"],
            name="fk_message_contact_workspace",
            ondelete="RESTRICT",
        ),
    )
    op.create_index(
        "ix_message_conversation_created",
        "conversation_messages",
        ["conversation_id", "created_at", "id"],
    )

    op.create_table(
        "calendars",
        _identity(),
        sa.Column(
            "workspace_id",
            sa.String(length=36),
            sa.ForeignKey("workspaces.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("slug", sa.String(length=120), nullable=False, unique=True),
        sa.Column("timezone", sa.String(length=64), nullable=False),
        sa.Column("duration_minutes", sa.Integer(), nullable=False),
        sa.Column("availability", _JSON, nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        *_mutable(),
        sa.UniqueConstraint("workspace_id", "slug", name="uq_calendar_workspace_slug"),
        sa.UniqueConstraint("workspace_id", "id", name="uq_calendar_workspace_id"),
    )
    op.create_index(
        "ix_calendar_workspace", "calendars", ["workspace_id", "created_at"]
    )

    op.create_table(
        "appointments",
        _identity(),
        sa.Column("workspace_id", sa.String(length=36), nullable=False),
        sa.Column("calendar_id", sa.String(length=36), nullable=False),
        sa.Column("contact_id", sa.String(length=36), nullable=False),
        sa.Column("start_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("end_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("timezone", sa.String(length=64), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("idempotency_key", sa.String(length=200), nullable=False),
        *_mutable(),
        sa.UniqueConstraint(
            "calendar_id", "idempotency_key", name="uq_appointment_calendar_key"
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id", "calendar_id"],
            ["calendars.workspace_id", "calendars.id"],
            name="fk_appointment_calendar_workspace",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id", "contact_id"],
            ["contacts.workspace_id", "contacts.id"],
            name="fk_appointment_contact_workspace",
            ondelete="RESTRICT",
        ),
    )
    op.create_index(
        "ix_appointment_calendar_start",
        "appointments",
        ["calendar_id", "start_at", "status"],
    )
    op.create_index(
        "ix_appointment_workspace_created",
        "appointments",
        ["workspace_id", "created_at", "id"],
    )

    op.create_table(
        "workflow_definitions",
        _identity(),
        sa.Column(
            "workspace_id",
            sa.String(length=36),
            sa.ForeignKey("workspaces.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("trigger", sa.String(length=80), nullable=False),
        sa.Column("actions", _JSON, nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("published_version", sa.Integer(), nullable=True),
        sa.Column("last_publish_key", sa.String(length=200), nullable=True),
        *_mutable(),
        sa.UniqueConstraint("workspace_id", "id", name="uq_workflow_workspace_id"),
    )
    op.create_index(
        "ix_workflow_workspace_status",
        "workflow_definitions",
        ["workspace_id", "status", "created_at"],
    )

    op.create_table(
        "workflow_versions",
        _identity(),
        sa.Column("workspace_id", sa.String(length=36), nullable=False),
        sa.Column("workflow_id", sa.String(length=36), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("trigger", sa.String(length=80), nullable=False),
        sa.Column("actions", _JSON, nullable=False),
        sa.Column(
            "published_by_user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("workflow_id", "version", name="uq_workflow_version"),
        sa.ForeignKeyConstraint(
            ["workspace_id", "workflow_id"],
            ["workflow_definitions.workspace_id", "workflow_definitions.id"],
            name="fk_workflow_version_workspace",
            ondelete="CASCADE",
        ),
    )

    op.create_table(
        "workflow_runs",
        _identity(),
        sa.Column("workspace_id", sa.String(length=36), nullable=False),
        sa.Column("workflow_id", sa.String(length=36), nullable=False),
        sa.Column("workflow_version", sa.Integer(), nullable=False),
        sa.Column("contact_id", sa.String(length=36), nullable=False),
        sa.Column("event", sa.String(length=80), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("actions_executed", sa.Integer(), nullable=False),
        sa.Column("idempotency_key", sa.String(length=200), nullable=False),
        sa.Column("error", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("workflow_id", "idempotency_key", name="uq_workflow_run_key"),
        sa.ForeignKeyConstraint(
            ["workspace_id", "workflow_id"],
            ["workflow_definitions.workspace_id", "workflow_definitions.id"],
            name="fk_workflow_run_workspace",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id", "contact_id"],
            ["contacts.workspace_id", "contacts.id"],
            name="fk_workflow_run_contact_workspace",
            ondelete="RESTRICT",
        ),
    )
    op.create_index(
        "ix_workflow_run_workspace_created",
        "workflow_runs",
        ["workspace_id", "created_at", "id"],
    )

    op.create_table(
        "outbox_events",
        _identity(),
        sa.Column(
            "organization_id",
            sa.String(length=36),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column("workspace_id", sa.String(length=36), nullable=True),
        sa.Column("event_type", sa.String(length=100), nullable=False),
        sa.Column("aggregate_type", sa.String(length=80), nullable=False),
        sa.Column("aggregate_id", sa.String(length=36), nullable=False),
        sa.Column("payload", _JSON, nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("available_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("processed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["organization_id", "workspace_id"],
            ["workspaces.organization_id", "workspaces.id"],
            name="fk_outbox_workspace_org",
            ondelete="CASCADE",
        ),
    )
    op.create_index(
        "ix_outbox_pending", "outbox_events", ["status", "available_at", "created_at"]
    )
    op.create_index(
        "ix_outbox_workspace", "outbox_events", ["workspace_id", "created_at"]
    )

    bind = op.get_bind()
    if bind.dialect.name != "postgresql":
        return

    _install_postgresql_security()


def _install_postgresql_security() -> None:
    op.execute(
        """
        CREATE OR REPLACE FUNCTION crm_public_form_workspace()
        RETURNS text
        LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
        AS $$
          SELECT workspace_id FROM lead_forms
          WHERE slug = current_setting('crm.public_form', true)
            AND status = 'published' AND deleted_at IS NULL
          LIMIT 1
        $$
        """
    )
    op.execute(
        """
        CREATE OR REPLACE FUNCTION crm_public_calendar_workspace()
        RETURNS text
        LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
        AS $$
          SELECT workspace_id FROM calendars
          WHERE slug = current_setting('crm.public_calendar', true)
            AND is_active AND deleted_at IS NULL
          LIMIT 1
        $$
        """
    )
    op.execute(
        """
        CREATE OR REPLACE FUNCTION crm_public_can_access_workspace(target_workspace_id text)
        RETURNS boolean
        LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
        AS $$
          SELECT target_workspace_id = crm_public_form_workspace()
              OR target_workspace_id = crm_public_calendar_workspace()
        $$
        """
    )

    # Public lead and booking requests can touch only the workspace resolved by
    # their exact published slug. Authenticated access continues to use membership.
    op.execute("DROP POLICY IF EXISTS crm_workspace_isolation ON workspaces")
    op.execute(
        """
        CREATE POLICY crm_workspace_isolation ON workspaces
        USING (
          crm_can_access_workspace(id)
          OR crm_can_access_organization(organization_id)
          OR crm_public_can_access_workspace(id)
        )
        WITH CHECK (
          crm_can_access_organization(organization_id)
          OR crm_public_can_access_workspace(id)
        )
        """
    )
    for table_name in (
        "contacts",
        "pipelines",
        "pipeline_stages",
        "opportunities",
        "tasks",
    ):
        op.execute(f"DROP POLICY IF EXISTS crm_workspace_isolation ON {table_name}")
        op.execute(
            f"CREATE POLICY crm_workspace_isolation ON {table_name} "
            "USING (crm_can_access_workspace(workspace_id) OR crm_public_can_access_workspace(workspace_id)) "
            "WITH CHECK (crm_can_access_workspace(workspace_id) OR crm_public_can_access_workspace(workspace_id))"
        )
    for table_name in WORKSPACE_TABLES:
        op.execute(f"ALTER TABLE {table_name} ENABLE ROW LEVEL SECURITY")
        op.execute(
            f"CREATE POLICY crm_workspace_isolation ON {table_name} "
            "USING (crm_can_access_workspace(workspace_id) OR crm_public_can_access_workspace(workspace_id)) "
            "WITH CHECK (crm_can_access_workspace(workspace_id) OR crm_public_can_access_workspace(workspace_id))"
        )

    op.execute("DROP POLICY IF EXISTS crm_audit_isolation ON audit_events")
    op.execute(
        """
        CREATE POLICY crm_audit_isolation ON audit_events
        USING (
          (workspace_id IS NOT NULL AND (
            crm_can_access_workspace(workspace_id)
            OR crm_public_can_access_workspace(workspace_id)
          ))
          OR crm_can_access_organization(organization_id)
        )
        WITH CHECK (
          (workspace_id IS NOT NULL AND (
            crm_can_access_workspace(workspace_id)
            OR crm_public_can_access_workspace(workspace_id)
          ))
          OR crm_can_access_organization(organization_id)
        )
        """
    )

    op.execute("ALTER TABLE auth_action_tokens ENABLE ROW LEVEL SECURITY")
    op.execute(
        """
        CREATE POLICY crm_auth_action_token_isolation ON auth_action_tokens
        USING (
          user_id = current_setting('crm.user_id', true)
          OR token_hash = current_setting('crm.action_token_hash', true)
        )
        WITH CHECK (user_id = current_setting('crm.user_id', true))
        """
    )
    op.execute("ALTER TABLE organization_invitations ENABLE ROW LEVEL SECURITY")
    op.execute(
        """
        CREATE POLICY crm_invitation_isolation ON organization_invitations
        USING (
          crm_can_access_organization(organization_id)
          OR token_hash = current_setting('crm.invitation_token_hash', true)
        )
        WITH CHECK (
          crm_can_access_organization(organization_id)
          OR token_hash = current_setting('crm.invitation_token_hash', true)
        )
        """
    )

    # The API role can atomically enqueue tenant-scoped events but cannot read
    # them back. A future dispatcher uses a distinct least-privilege worker role.
    op.execute("ALTER TABLE outbox_events ENABLE ROW LEVEL SECURITY")
    op.execute(
        """
        CREATE POLICY crm_outbox_insert_only ON outbox_events
        FOR INSERT WITH CHECK (
          (workspace_id IS NOT NULL AND (
            crm_can_access_workspace(workspace_id)
            OR crm_public_can_access_workspace(workspace_id)
          ))
          OR (workspace_id IS NULL AND organization_id IS NOT NULL
              AND crm_can_access_organization(organization_id))
        )
        """
    )

    for table_name, trigger_name in APPEND_ONLY_TABLES:
        op.execute(
            f"CREATE TRIGGER {trigger_name} BEFORE UPDATE OR DELETE ON {table_name} "
            "FOR EACH ROW EXECUTE FUNCTION crm_reject_immutable_mutation()"
        )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        for table_name, trigger_name in APPEND_ONLY_TABLES:
            op.execute(f"DROP TRIGGER IF EXISTS {trigger_name} ON {table_name}")
        op.execute("DROP POLICY IF EXISTS crm_outbox_insert_only ON outbox_events")
        op.execute(
            "DROP POLICY IF EXISTS crm_invitation_isolation ON organization_invitations"
        )
        op.execute(
            "DROP POLICY IF EXISTS crm_auth_action_token_isolation ON auth_action_tokens"
        )
        for table_name in WORKSPACE_TABLES:
            op.execute(
                f"DROP POLICY IF EXISTS crm_workspace_isolation ON {table_name}"
            )
        op.execute("DROP POLICY IF EXISTS crm_audit_isolation ON audit_events")
        op.execute("DROP POLICY IF EXISTS crm_workspace_isolation ON workspaces")
        for table_name in (
            "contacts",
            "pipelines",
            "pipeline_stages",
            "opportunities",
            "tasks",
        ):
            op.execute(f"DROP POLICY IF EXISTS crm_workspace_isolation ON {table_name}")

        # Restore the original membership-only policies before removing helpers.
        op.execute(
            "CREATE POLICY crm_workspace_isolation ON workspaces "
            "USING (crm_can_access_workspace(id) OR crm_can_access_organization(organization_id)) "
            "WITH CHECK (crm_can_access_organization(organization_id))"
        )
        for table_name in (
            "contacts",
            "pipelines",
            "pipeline_stages",
            "opportunities",
            "tasks",
        ):
            op.execute(
                f"CREATE POLICY crm_workspace_isolation ON {table_name} "
                "USING (crm_can_access_workspace(workspace_id)) "
                "WITH CHECK (crm_can_access_workspace(workspace_id))"
            )
        op.execute(
            "CREATE POLICY crm_audit_isolation ON audit_events "
            "USING ((workspace_id IS NOT NULL AND crm_can_access_workspace(workspace_id)) "
            "OR crm_can_access_organization(organization_id)) "
            "WITH CHECK ((workspace_id IS NOT NULL AND crm_can_access_workspace(workspace_id)) "
            "OR crm_can_access_organization(organization_id))"
        )
        op.execute("DROP FUNCTION IF EXISTS crm_public_can_access_workspace(text)")
        op.execute("DROP FUNCTION IF EXISTS crm_public_calendar_workspace()")
        op.execute("DROP FUNCTION IF EXISTS crm_public_form_workspace()")

    for table_name in (
        "outbox_events",
        "workflow_runs",
        "workflow_versions",
        "workflow_definitions",
        "appointments",
        "calendars",
        "conversation_messages",
        "conversations",
        "lead_submissions",
        "lead_forms",
        "consent_records",
        "organization_invitations",
        "auth_action_tokens",
    ):
        op.drop_table(table_name)
