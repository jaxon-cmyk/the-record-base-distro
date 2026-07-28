"""Google Calendar scheduling mappings and worker access.

Revision ID: 0009_google_calendar_scheduling
Revises: 0008_google_calendar_oauth
"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa


revision = "0009_google_calendar_scheduling"
down_revision = "0008_google_calendar_oauth"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("calendars") as batch_op:
        batch_op.add_column(
            sa.Column("provider", sa.String(24), nullable=False, server_default="crm")
        )
        batch_op.add_column(
            sa.Column("integration_connection_id", sa.String(36), nullable=True)
        )
        batch_op.add_column(
            sa.Column("provider_calendar_id", sa.String(1024), nullable=True)
        )
        batch_op.add_column(
            sa.Column("provider_calendar_name", sa.String(500), nullable=True)
        )
        batch_op.add_column(
            sa.Column(
                "provider_status",
                sa.String(32),
                nullable=False,
                server_default="not_connected",
            )
        )
        batch_op.create_foreign_key(
            "fk_calendar_integration_workspace",
            "integration_connections",
            ["workspace_id", "integration_connection_id"],
            ["workspace_id", "id"],
            ondelete="RESTRICT",
        )

    with op.batch_alter_table("appointments") as batch_op:
        batch_op.add_column(
            sa.Column(
                "attendee_email_snapshot",
                sa.String(320),
                nullable=False,
                server_default="",
            )
        )
        batch_op.add_column(
            sa.Column(
                "attendee_display_name_snapshot",
                sa.String(240),
                nullable=False,
                server_default="",
            )
        )
        # Historical appointments cannot be assigned a trustworthy request
        # hash because their original public payload was not retained. New
        # bookings always populate this immutable replay identity.
        batch_op.add_column(
            sa.Column("booking_request_hash", sa.String(64), nullable=True)
        )
        batch_op.add_column(
            sa.Column("provider", sa.String(24), nullable=False, server_default="crm")
        )
        batch_op.add_column(
            sa.Column("provider_event_id", sa.String(1024), nullable=True)
        )
        batch_op.add_column(
            sa.Column("provider_event_etag", sa.String(512), nullable=True)
        )
        batch_op.add_column(
            sa.Column("provider_event_url", sa.String(2048), nullable=True)
        )
        batch_op.add_column(
            sa.Column(
                "provider_sync_status",
                sa.String(32),
                nullable=False,
                server_default="not_applicable",
            )
        )
        batch_op.add_column(
            sa.Column("provider_last_error_code", sa.String(80), nullable=True)
        )
        batch_op.add_column(
            sa.Column("provider_synced_at", sa.DateTime(timezone=True), nullable=True)
        )
        batch_op.create_unique_constraint(
            "uq_appointment_provider_event",
            ["workspace_id", "provider", "provider_event_id"],
        )
    # Appointments created before provider scheduling captured their guest on
    # the mutable contact record. Snapshot that identity once so a later
    # contact edit or soft delete cannot change or orphan a provider retry.
    op.execute(
        """
        UPDATE appointments
        SET attendee_email_snapshot = COALESCE(
          (
            SELECT contacts.email
            FROM contacts
            WHERE contacts.workspace_id = appointments.workspace_id
              AND contacts.id = appointments.contact_id
          ),
          ''
        )
        """
    )
    op.execute(
        """
        UPDATE appointments
        SET attendee_display_name_snapshot = COALESCE(
          NULLIF(
            (
              SELECT TRIM(
                COALESCE(contacts.first_name, '') || ' ' ||
                COALESCE(contacts.last_name, '')
              )
              FROM contacts
              WHERE contacts.workspace_id = appointments.workspace_id
                AND contacts.id = appointments.contact_id
            ),
            ''
          ),
          attendee_email_snapshot
        )
        """
    )
    with op.batch_alter_table("appointments") as batch_op:
        batch_op.alter_column(
            "attendee_email_snapshot",
            existing_type=sa.String(320),
            nullable=False,
            server_default=None,
        )
        batch_op.alter_column(
            "attendee_display_name_snapshot",
            existing_type=sa.String(240),
            nullable=False,
            server_default=None,
        )
    op.create_index(
        "ix_appointment_provider_sync",
        "appointments",
        ["workspace_id", "provider_sync_status", "created_at"],
    )

    if op.get_bind().dialect.name != "postgresql":
        return

    # Provider credentials remain unreadable to public/API tenant contexts.
    # Only the separately provisioned crm_worker database role receives the
    # cross-tenant rows needed by durable activities. current_user cannot be
    # forged with a session setting.
    op.execute(
        """
        DO $$
        BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'crm_worker') THEN
            RAISE EXCEPTION 'crm_worker role must exist before migration 0009';
          END IF;
        END
        $$
        """
    )
    op.execute("ALTER TABLE idempotency_records ENABLE ROW LEVEL SECURITY")
    op.execute(
        """
        CREATE POLICY crm_idempotency_isolation ON idempotency_records
        USING (
          user_id = NULLIF(current_setting('crm.user_id', true), '')
          AND (
            workspace_id IS NULL
            OR crm_can_access_workspace(workspace_id)
          )
        )
        WITH CHECK (
          user_id = NULLIF(current_setting('crm.user_id', true), '')
          AND (
            workspace_id IS NULL
            OR crm_can_access_workspace(workspace_id)
          )
        )
        """
    )
    for table_name in (
        "workspaces",
        "calendars",
        "appointments",
        "integration_connections",
        "integration_credentials",
        "outbox_events",
    ):
        op.execute(
            f"CREATE POLICY crm_worker_access ON {table_name} "
            "USING (current_user = 'crm_worker') "
            "WITH CHECK (current_user = 'crm_worker')"
        )

    # Converge an existing deployment instead of trusting historical/default
    # grants. PostgreSQL's table REVOKE also clears grants on each column.
    op.execute("REVOKE ALL PRIVILEGES ON SCHEMA public FROM crm_worker")
    op.execute(
        "REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM crm_worker"
    )
    op.execute(
        "REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM crm_worker"
    )
    op.execute("GRANT USAGE ON SCHEMA public TO crm_worker")
    op.execute(
        "GRANT SELECT ON workspaces, calendars, appointments, "
        "integration_connections, integration_credentials, outbox_events "
        "TO crm_worker"
    )
    # Cross-tenant provider activities receive only the exact mutation columns
    # used by their state machines. Ownership, mappings, appointment identity,
    # contact data, OAuth linkage, and outbox payloads remain non-writable.
    op.execute(
        "GRANT UPDATE (provider_status, version, updated_at) "
        "ON calendars TO crm_worker"
    )
    op.execute(
        "GRANT UPDATE (status, provider_event_id, provider_event_etag, "
        "provider_event_url, provider_sync_status, provider_last_error_code, "
        "provider_synced_at, version, updated_at) ON appointments TO crm_worker"
    )
    op.execute(
        "GRANT UPDATE (status, last_health_at, last_event_at, last_error_code, "
        "version, updated_at) ON integration_connections TO crm_worker"
    )
    op.execute(
        "GRANT UPDATE (ciphertext, updated_at) "
        "ON integration_credentials TO crm_worker"
    )
    op.execute(
        "GRANT UPDATE (status, attempts, available_at, processed_at) "
        "ON outbox_events TO crm_worker"
    )


def downgrade() -> None:
    if op.get_bind().dialect.name == "postgresql":
        op.execute(
            "DROP POLICY IF EXISTS crm_idempotency_isolation "
            "ON idempotency_records"
        )
        op.execute("ALTER TABLE idempotency_records DISABLE ROW LEVEL SECURITY")
        for table_name in (
            "workspaces",
            "calendars",
            "appointments",
            "integration_connections",
            "integration_credentials",
            "outbox_events",
        ):
            op.execute(f"DROP POLICY IF EXISTS crm_worker_access ON {table_name}")

    op.drop_index("ix_appointment_provider_sync", table_name="appointments")
    with op.batch_alter_table("appointments") as batch_op:
        batch_op.drop_constraint("uq_appointment_provider_event", type_="unique")
        batch_op.drop_column("provider_synced_at")
        batch_op.drop_column("provider_last_error_code")
        batch_op.drop_column("provider_sync_status")
        batch_op.drop_column("provider_event_url")
        batch_op.drop_column("provider_event_etag")
        batch_op.drop_column("provider_event_id")
        batch_op.drop_column("provider")
        batch_op.drop_column("booking_request_hash")
        batch_op.drop_column("attendee_display_name_snapshot")
        batch_op.drop_column("attendee_email_snapshot")

    with op.batch_alter_table("calendars") as batch_op:
        batch_op.drop_constraint("fk_calendar_integration_workspace", type_="foreignkey")
        batch_op.drop_column("provider_status")
        batch_op.drop_column("provider_calendar_name")
        batch_op.drop_column("provider_calendar_id")
        batch_op.drop_column("integration_connection_id")
        batch_op.drop_column("provider")
