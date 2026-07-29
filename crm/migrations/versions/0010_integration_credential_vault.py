"""Harden workspace integration credential access.

Revision ID: 0010_integration_vault
Revises: 0009_google_calendar_scheduling
"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa


revision = "0010_integration_vault"
down_revision = "0009_google_calendar_scheduling"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute(
            """
            DO $$
            BEGIN
              IF EXISTS (
                SELECT 1
                FROM integration_credentials credential
                JOIN integration_connections connection
                  ON connection.workspace_id = credential.workspace_id
                 AND connection.id = credential.integration_connection_id
                WHERE connection.provider <> credential.provider
              ) THEN
                RAISE EXCEPTION
                  'Integration credential provider bindings must be repaired before migration 0010';
              END IF;
            END
            $$
            """
        )
    else:
        mismatched_bindings = bind.execute(
            sa.text(
                """
                SELECT count(*)
                FROM integration_credentials credential
                JOIN integration_connections connection
                  ON connection.workspace_id = credential.workspace_id
                 AND connection.id = credential.integration_connection_id
                WHERE connection.provider <> credential.provider
                """
            )
        ).scalar_one()
        if mismatched_bindings:
            raise RuntimeError(
                "Cannot bind integration credentials to providers: "
                f"{mismatched_bindings} existing row(s) disagree with their connection"
            )

    if bind.dialect.name == "postgresql":
        op.execute(
            """
            DO $$
            BEGIN
              IF EXISTS (
                SELECT external_account_id
                FROM integration_connections
                WHERE provider = 'google'
                  AND external_account_id IS NOT NULL
                  AND deleted_at IS NULL
                GROUP BY external_account_id
                HAVING count(*) > 1
              ) THEN
                RAISE EXCEPTION
                  'Duplicate active Google account bindings must be repaired before migration 0010';
              END IF;
            END
            $$
            """
        )
    else:
        duplicate_google_bindings = bind.execute(
            sa.text(
                """
                SELECT count(*)
                FROM (
                  SELECT external_account_id
                  FROM integration_connections
                  WHERE provider = 'google'
                    AND external_account_id IS NOT NULL
                    AND deleted_at IS NULL
                  GROUP BY external_account_id
                  HAVING count(*) > 1
                ) duplicate_bindings
                """
            )
        ).scalar_one()
        if duplicate_google_bindings:
            raise RuntimeError(
                "Cannot reserve active Google account bindings: "
                f"{duplicate_google_bindings} duplicate identity group(s) exist"
            )

    op.create_index(
        "uq_integration_workspace_id_provider",
        "integration_connections",
        ["workspace_id", "id", "provider"],
        unique=True,
    )
    op.create_index(
        "uq_google_integration_external_account_active",
        "integration_connections",
        ["external_account_id"],
        unique=True,
        postgresql_where=sa.text(
            "provider = 'google' "
            "AND external_account_id IS NOT NULL "
            "AND deleted_at IS NULL"
        ),
        sqlite_where=sa.text(
            "provider = 'google' "
            "AND external_account_id IS NOT NULL "
            "AND deleted_at IS NULL"
        ),
    )
    if bind.dialect.name == "postgresql":
        op.drop_constraint(
            "fk_integration_credential_connection_workspace",
            "integration_credentials",
            type_="foreignkey",
        )
        op.create_foreign_key(
            "fk_integration_credential_connection_binding",
            "integration_credentials",
            "integration_connections",
            ["workspace_id", "integration_connection_id", "provider"],
            ["workspace_id", "id", "provider"],
            ondelete="CASCADE",
        )
    else:
        with op.batch_alter_table("integration_credentials") as batch_op:
            batch_op.drop_constraint(
                "fk_integration_credential_connection_workspace",
                type_="foreignkey",
            )
            batch_op.create_foreign_key(
                "fk_integration_credential_connection_binding",
                "integration_connections",
                ["workspace_id", "integration_connection_id", "provider"],
                ["workspace_id", "id", "provider"],
                ondelete="CASCADE",
            )

    if bind.dialect.name != "postgresql":
        return

    op.execute(
        """
        CREATE OR REPLACE FUNCTION crm_can_manage_integration_credentials(
          target_workspace_id text
        )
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
                (
                  m.workspace_id = target_workspace_id
                  AND (
                    m.role = 'workspace_admin'
                    OR m.permissions @> '["integrations.credentials.write"]'::jsonb
                  )
                )
                OR (
                  m.workspace_id IS NULL
                  AND (
                    m.role IN ('organization_owner', 'organization_admin')
                    OR m.permissions @> '["integrations.credentials.write"]'::jsonb
                  )
                )
              )
          )
        $$
        """
    )
    op.execute(
        """
        CREATE OR REPLACE FUNCTION crm_can_use_integration_credentials(
          target_workspace_id text,
          target_provider text
        )
        RETURNS boolean
        LANGUAGE sql
        STABLE
        SECURITY DEFINER
        SET search_path = public
        AS $$
          SELECT
            target_provider = 'gemini'
            AND NULLIF(
              current_setting('crm.integration_credential_provider', true),
              ''
            ) = target_provider
            AND EXISTS (
              SELECT 1
              FROM memberships m
              JOIN workspaces w ON w.organization_id = m.organization_id
              WHERE m.user_id = NULLIF(current_setting('crm.user_id', true), '')
                AND m.deleted_at IS NULL
                AND w.id = target_workspace_id
                AND w.deleted_at IS NULL
                AND (
                  (
                    m.workspace_id = target_workspace_id
                    AND (
                      m.role IN ('sales', 'marketing', 'operations')
                      OR m.permissions @> '["ai.run"]'::jsonb
                    )
                  )
                  OR (
                    m.workspace_id IS NULL
                    AND m.permissions @> '["ai.run"]'::jsonb
                  )
                )
            )
        $$
        """
    )
    op.execute(
        "DROP POLICY IF EXISTS crm_workspace_isolation ON integration_credentials"
    )
    op.execute(
        "CREATE POLICY crm_workspace_credential_read ON integration_credentials "
        "FOR SELECT USING ("
        "crm_can_manage_integration_credentials(workspace_id) "
        "OR crm_can_use_integration_credentials(workspace_id, provider)"
        ")"
    )
    op.execute(
        "CREATE POLICY crm_workspace_credential_insert ON integration_credentials "
        "FOR INSERT WITH CHECK (crm_can_manage_integration_credentials(workspace_id))"
    )
    op.execute(
        "CREATE POLICY crm_workspace_credential_update ON integration_credentials "
        "FOR UPDATE USING (crm_can_manage_integration_credentials(workspace_id)) "
        "WITH CHECK (crm_can_manage_integration_credentials(workspace_id))"
    )
    op.execute(
        "CREATE POLICY crm_workspace_credential_delete ON integration_credentials "
        "FOR DELETE USING (crm_can_manage_integration_credentials(workspace_id))"
    )

    # The current durable worker only executes Google Calendar jobs. Restrict
    # its cross-tenant policy before other providers begin sharing this table.
    op.execute(
        "DROP POLICY IF EXISTS crm_worker_access ON integration_credentials"
    )
    op.execute(
        "CREATE POLICY crm_worker_access ON integration_credentials "
        "USING (current_user = 'crm_worker' AND provider = 'google') "
        "WITH CHECK (current_user = 'crm_worker' AND provider = 'google')"
    )
    op.execute(
        "DROP POLICY IF EXISTS crm_worker_access ON integration_connections"
    )
    op.execute(
        "CREATE POLICY crm_worker_access ON integration_connections "
        "USING (current_user = 'crm_worker' AND provider = 'google') "
        "WITH CHECK (current_user = 'crm_worker' AND provider = 'google')"
    )


def downgrade() -> None:
    bind = op.get_bind()

    if bind.dialect.name == "postgresql":
        op.drop_constraint(
            "fk_integration_credential_connection_binding",
            "integration_credentials",
            type_="foreignkey",
        )
        op.create_foreign_key(
            "fk_integration_credential_connection_workspace",
            "integration_credentials",
            "integration_connections",
            ["workspace_id", "integration_connection_id"],
            ["workspace_id", "id"],
            ondelete="CASCADE",
        )
    else:
        with op.batch_alter_table("integration_credentials") as batch_op:
            batch_op.drop_constraint(
                "fk_integration_credential_connection_binding",
                type_="foreignkey",
            )
            batch_op.create_foreign_key(
                "fk_integration_credential_connection_workspace",
                "integration_connections",
                ["workspace_id", "integration_connection_id"],
                ["workspace_id", "id"],
                ondelete="CASCADE",
            )
    op.drop_index(
        "uq_integration_workspace_id_provider",
        table_name="integration_connections",
    )
    op.drop_index(
        "uq_google_integration_external_account_active",
        table_name="integration_connections",
    )

    if bind.dialect.name != "postgresql":
        return

    for table_name in ("integration_credentials", "integration_connections"):
        op.execute(f"DROP POLICY IF EXISTS crm_worker_access ON {table_name}")
        op.execute(
            f"CREATE POLICY crm_worker_access ON {table_name} "
            "USING (current_user = 'crm_worker') "
            "WITH CHECK (current_user = 'crm_worker')"
        )
    for policy_name in (
        "crm_workspace_credential_read",
        "crm_workspace_credential_insert",
        "crm_workspace_credential_update",
        "crm_workspace_credential_delete",
    ):
        op.execute(
            f"DROP POLICY IF EXISTS {policy_name} ON integration_credentials"
        )
    op.execute(
        "CREATE POLICY crm_workspace_isolation ON integration_credentials "
        "USING (crm_can_access_workspace(workspace_id)) "
        "WITH CHECK (crm_can_access_workspace(workspace_id))"
    )
    op.execute(
        "DROP FUNCTION IF EXISTS crm_can_manage_integration_credentials(text)"
    )
    op.execute(
        "DROP FUNCTION IF EXISTS crm_can_use_integration_credentials(text, text)"
    )
