from __future__ import annotations

import asyncio
import os
import re
import uuid
from datetime import datetime, timedelta, timezone

import asyncpg


TENANT_TABLES = (
    "workspaces",
    "contacts",
    "pipelines",
    "pipeline_stages",
    "opportunities",
    "tasks",
    "audit_events",
    "usage_budgets",
    "usage_entries",
    "idempotency_records",
    "auth_action_tokens",
    "organization_invitations",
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
    "outbox_events",
    "organization_subscriptions",
    "billing_invoices",
    "stripe_webhook_events",
    "integration_connections",
    "integration_credentials",
    "integration_oauth_states",
    "provider_webhook_events",
    "ai_workspace_policies",
    "ai_agent_runs",
)

WORKER_TABLE_PRIVILEGES = frozenset(
    {
        ("workspaces", "SELECT"),
        ("calendars", "SELECT"),
        ("appointments", "SELECT"),
        ("integration_connections", "SELECT"),
        ("integration_credentials", "SELECT"),
        ("outbox_events", "SELECT"),
    }
)
WORKER_COLUMN_PRIVILEGES = frozenset(
    (table_name, column_name, "UPDATE")
    for table_name, column_names in {
        "calendars": {"provider_status", "version", "updated_at"},
        "appointments": {
            "status",
            "provider_event_id",
            "provider_event_etag",
            "provider_event_url",
            "provider_sync_status",
            "provider_last_error_code",
            "provider_synced_at",
            "version",
            "updated_at",
        },
        "integration_connections": {
            "status",
            "last_health_at",
            "last_event_at",
            "last_error_code",
            "version",
            "updated_at",
        },
        "integration_credentials": {"ciphertext", "updated_at"},
        "outbox_events": {
            "status",
            "attempts",
            "available_at",
            "processed_at",
        },
    }.items()
    for column_name in column_names
)
TABLE_PRIVILEGE_NAMES = (
    "SELECT",
    "INSERT",
    "UPDATE",
    "DELETE",
    "TRUNCATE",
    "REFERENCES",
    "TRIGGER",
)


def _asyncpg_dsn(sqlalchemy_url: str) -> str:
    prefix = "postgresql+asyncpg://"
    if not sqlalchemy_url.startswith(prefix):
        raise RuntimeError("CRM_DATABASE_URL must use postgresql+asyncpg")
    return "postgresql://" + sqlalchemy_url[len(prefix) :]


def _normalized_policy_expression(expression: str | None) -> str:
    """Make PostgreSQL's cast-heavy policy rendering stable for assertions."""

    if not expression:
        return ""
    normalized = expression.lower().replace('"', "")
    normalized = re.sub(
        r"::(?:text|name|jsonb|boolean|character varying|bpchar)(?:\[\])?",
        "",
        normalized,
    )
    return " ".join(normalized.split())


def _has_google_provider_predicate(expression: str | None) -> bool:
    normalized = _normalized_policy_expression(expression)
    return bool(re.search(r"\bprovider\b[^=]{0,24}=\s*'google'", normalized))


async def verify() -> None:
    database_url = os.environ.get("CRM_DATABASE_URL", "")
    connection = await asyncpg.connect(_asyncpg_dsn(database_url))
    try:
        role = await connection.fetchrow(
            """
            SELECT rolname, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole,
                   rolreplication
            FROM pg_roles
            WHERE rolname = current_user
            """
        )
        if not role:
            raise RuntimeError("Unable to inspect the CRM runtime database role")
        if role["rolsuper"] or role["rolbypassrls"]:
            raise RuntimeError(
                "CRM runtime database role must not be superuser or have BYPASSRLS"
            )
        if role["rolname"] == "crm_worker" or await connection.fetchval(
            """
            SELECT COALESCE(
              (SELECT pg_has_role(current_user, rolname, 'MEMBER')
               FROM pg_roles WHERE rolname = 'crm_worker'),
              false
            )
            """
        ):
            raise RuntimeError(
                "CRM API role must not be or be able to assume crm_worker"
            )
        api_schema_privileges = await connection.fetchrow(
            """
            SELECT
              has_schema_privilege(current_user, 'public', 'CREATE') AS can_create,
              n.nspowner = (SELECT oid FROM pg_roles WHERE rolname = current_user)
                AS owns_schema
            FROM pg_namespace n
            WHERE n.nspname = 'public'
            """
        )
        if (
            not api_schema_privileges
            or api_schema_privileges["can_create"]
            or api_schema_privileges["owns_schema"]
        ):
            raise RuntimeError(
                "CRM API role must not own or create objects in the application schema"
            )

        owned_tables = await connection.fetchval(
            """
            SELECT count(*)
            FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            JOIN pg_roles r ON r.oid = c.relowner
            WHERE n.nspname = 'public'
              AND c.relkind IN ('r', 'p')
              AND r.rolname = current_user
            """
        )
        if owned_tables:
            raise RuntimeError(
                "CRM runtime database role owns application tables and would bypass RLS"
            )

        owner_role_memberships = await connection.fetchval(
            """
            SELECT count(DISTINCT c.relowner)
            FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public'
              AND c.relkind IN ('r', 'p')
              AND c.relowner <> (SELECT oid FROM pg_roles WHERE rolname = current_user)
              AND pg_has_role(current_user, c.relowner, 'MEMBER')
            """
        )
        if owner_role_memberships:
            raise RuntimeError(
                "CRM runtime role can assume an application table-owner role"
            )

        missing_rls = await connection.fetch(
            """
            SELECT c.relname
            FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public'
              AND c.relname = ANY($1::text[])
              AND (NOT c.relrowsecurity OR NOT row_security_active(c.oid))
            ORDER BY c.relname
            """,
            list(TENANT_TABLES),
        )
        if missing_rls:
            names = ", ".join(row["relname"] for row in missing_rls)
            raise RuntimeError(f"CRM tenant tables are missing RLS: {names}")

        visible_tables = await connection.fetchval(
            """
            SELECT count(*)
            FROM information_schema.tables
            WHERE table_schema = 'public'
              AND table_name = ANY($1::text[])
            """,
            list(TENANT_TABLES),
        )
        if visible_tables != len(TENANT_TABLES):
            raise RuntimeError(
                "CRM runtime role cannot see every expected tenant table after migration"
            )
        idempotency_policy = await connection.fetchval(
            """
            SELECT count(*)
            FROM pg_policies
            WHERE schemaname = 'public'
              AND tablename = 'idempotency_records'
              AND policyname = 'crm_idempotency_isolation'
            """
        )
        if idempotency_policy != 1:
            raise RuntimeError("CRM idempotency-record isolation policy is missing")

        credential_read_policy = await connection.fetchrow(
            """
            SELECT cmd, qual
            FROM pg_policies
            WHERE schemaname = 'public'
              AND tablename = 'integration_credentials'
              AND policyname = 'crm_workspace_credential_read'
            """
        )
        credential_read_qual = _normalized_policy_expression(
            credential_read_policy["qual"] if credential_read_policy else None
        )
        if (
            not credential_read_policy
            or credential_read_policy["cmd"] != "SELECT"
            or "crm_can_manage_integration_credentials" not in credential_read_qual
            or "crm_can_use_integration_credentials" not in credential_read_qual
            or "crm_can_access_workspace" in credential_read_qual
        ):
            raise RuntimeError(
                "CRM integration credential read policy is not manager/runtime scoped"
            )

        credential_helpers = await connection.fetch(
            """
            SELECT p.proname, p.prosecdef, p.proconfig
            FROM pg_proc p
            JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public'
              AND p.proname = ANY($1::text[])
            """,
            [
                "crm_can_manage_integration_credentials",
                "crm_can_use_integration_credentials",
            ],
        )
        if len(credential_helpers) != 2 or any(
            not row["prosecdef"]
            or not row["proconfig"]
            or "search_path=public" not in row["proconfig"]
            for row in credential_helpers
        ):
            raise RuntimeError(
                "CRM credential policy helpers are missing safe SECURITY DEFINER settings"
            )

        credential_binding = await connection.fetchval(
            """
            SELECT pg_get_constraintdef(c.oid)
            FROM pg_constraint c
            JOIN pg_class t ON t.oid = c.conrelid
            JOIN pg_namespace n ON n.oid = t.relnamespace
            WHERE n.nspname = 'public'
              AND t.relname = 'integration_credentials'
              AND c.conname = 'fk_integration_credential_connection_binding'
              AND c.contype = 'f'
            """
        )
        normalized_binding = _normalized_policy_expression(credential_binding)
        if (
            "foreign key (workspace_id, integration_connection_id, provider)"
            not in normalized_binding
            or "references integration_connections(workspace_id, id, provider)"
            not in normalized_binding
        ):
            raise RuntimeError(
                "CRM integration credential provider-binding constraint is missing"
            )

        google_account_index = await connection.fetchrow(
            """
            SELECT i.indisunique,
                   pg_get_indexdef(i.indexrelid, 1, true) AS key_expression,
                   pg_get_expr(i.indpred, i.indrelid) AS predicate
            FROM pg_index i
            JOIN pg_class index_relation ON index_relation.oid = i.indexrelid
            JOIN pg_class table_relation ON table_relation.oid = i.indrelid
            JOIN pg_namespace n ON n.oid = table_relation.relnamespace
            WHERE n.nspname = 'public'
              AND table_relation.relname = 'integration_connections'
              AND index_relation.relname =
                  'uq_google_integration_external_account_active'
            """
        )
        google_account_predicate = _normalized_policy_expression(
            google_account_index["predicate"] if google_account_index else None
        )
        if (
            not google_account_index
            or not google_account_index["indisunique"]
            or _normalized_policy_expression(
                google_account_index["key_expression"]
            ) != "external_account_id"
            or not _has_google_provider_predicate(google_account_predicate)
            or not re.search(
                r"\bexternal_account_id\b[^a-z]+is not null",
                google_account_predicate,
            )
            or not re.search(
                r"\bdeleted_at\b[^a-z]+is null",
                google_account_predicate,
            )
            or "status" in google_account_predicate
        ):
            raise RuntimeError(
                "CRM active Google account reservation index is missing or too narrow"
            )

        stripe_event_privileges = await connection.fetchrow(
            """
            SELECT
              has_table_privilege(current_user, 'stripe_webhook_events', 'UPDATE')
                AS can_update,
              has_table_privilege(current_user, 'stripe_webhook_events', 'DELETE')
                AS can_delete
            """
        )
        if not stripe_event_privileges or not stripe_event_privileges["can_update"]:
            raise RuntimeError(
                "CRM runtime role cannot finish processing Stripe webhook events"
            )
        if stripe_event_privileges["can_delete"]:
            raise RuntimeError(
                "CRM runtime role must not be able to delete Stripe webhook evidence"
            )

        immutable_triggers = await connection.fetchval(
            """
            SELECT count(*)
            FROM pg_trigger
            WHERE NOT tgisinternal
              AND tgname IN (
                'crm_audit_events_append_only',
                'crm_usage_entries_append_only',
                'crm_consent_records_append_only',
                'crm_lead_submissions_append_only',
                'crm_workflow_versions_append_only',
                'crm_stripe_webhook_events_immutable'
              )
              AND tgenabled <> 'D'
            """
        )
        if immutable_triggers != 6:
            raise RuntimeError("CRM append-only ledger triggers are not active")

        await _exercise_external_alpha_policies(connection)
    finally:
        await connection.close()
    await _verify_worker_role(database_url)


async def _verify_worker_role(api_database_url: str) -> None:
    worker_database_url = os.environ.get("CRM_WORKER_DATABASE_URL", "")
    if not worker_database_url:
        raise RuntimeError("CRM_WORKER_DATABASE_URL is required")
    if worker_database_url == api_database_url:
        raise RuntimeError("CRM API and worker must use different database roles")
    connection = await asyncpg.connect(_asyncpg_dsn(worker_database_url))
    try:
        role = await connection.fetchrow(
            """
            SELECT rolname, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole,
                   rolreplication
            FROM pg_roles
            WHERE rolname = current_user
            """
        )
        if not role or role["rolname"] != "crm_worker":
            raise RuntimeError("CRM worker database role must be named crm_worker")
        if any(
            role[name]
            for name in (
                "rolsuper",
                "rolbypassrls",
                "rolcreatedb",
                "rolcreaterole",
                "rolreplication",
            )
        ):
            raise RuntimeError(
                "CRM worker role has unsafe cluster-level privileges"
            )
        role_memberships = await connection.fetchval(
            """
            SELECT count(*)
            FROM pg_auth_members membership
            JOIN pg_roles member_role ON member_role.oid = membership.member
            WHERE member_role.rolname = current_user
            """
        )
        if role_memberships:
            raise RuntimeError("CRM worker role must not inherit or assume any role")
        owned_tables = await connection.fetchval(
            """
            SELECT count(*)
            FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public'
              AND c.relkind IN ('r', 'p')
              AND c.relowner = (SELECT oid FROM pg_roles WHERE rolname = current_user)
            """
        )
        if owned_tables:
            raise RuntimeError("CRM worker role must not own application tables")
        worker_owner_memberships = await connection.fetchval(
            """
            SELECT count(DISTINCT c.relowner)
            FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public'
              AND c.relkind IN ('r', 'p')
              AND c.relowner <> (SELECT oid FROM pg_roles WHERE rolname = current_user)
              AND pg_has_role(current_user, c.relowner, 'MEMBER')
            """
        )
        if worker_owner_memberships:
            raise RuntimeError(
                "CRM worker role can assume an application table-owner role"
            )
        worker_schema_privileges = await connection.fetchrow(
            """
            SELECT
              has_schema_privilege(current_user, 'public', 'CREATE') AS can_create,
              n.nspowner = (SELECT oid FROM pg_roles WHERE rolname = current_user)
                AS owns_schema
            FROM pg_namespace n
            WHERE n.nspname = 'public'
            """
        )
        if (
            not worker_schema_privileges
            or worker_schema_privileges["can_create"]
            or worker_schema_privileges["owns_schema"]
        ):
            raise RuntimeError(
                "CRM worker role must not own or create objects in the application schema"
            )
        worker_policies = await connection.fetch(
            """
            SELECT tablename, qual, with_check
            FROM pg_policies
            WHERE schemaname = 'public'
              AND policyname = 'crm_worker_access'
              AND tablename = ANY($1::text[])
            """,
            [
                "workspaces",
                "calendars",
                "appointments",
                "integration_connections",
                "integration_credentials",
                "outbox_events",
            ],
        )
        if len(worker_policies) != 6:
            raise RuntimeError("CRM worker RLS policies are incomplete")
        policies_by_table = {row["tablename"]: row for row in worker_policies}
        for table_name in (
            "integration_connections",
            "integration_credentials",
        ):
            policy = policies_by_table.get(table_name)
            if (
                not policy
                or not _has_google_provider_predicate(policy["qual"])
                or not _has_google_provider_predicate(policy["with_check"])
            ):
                raise RuntimeError(
                    "CRM worker integration RLS must be restricted to Google rows"
                )
        effective_table_privileges = await connection.fetch(
            """
            SELECT c.relname AS table_name, checked.privilege
            FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            CROSS JOIN unnest($1::text[]) AS checked(privilege)
            WHERE n.nspname = 'public'
              AND c.relkind IN ('r', 'p')
              AND has_table_privilege(current_user, c.oid, checked.privilege)
            ORDER BY c.relname, checked.privilege
            """,
            list(TABLE_PRIVILEGE_NAMES),
        )
        actual_table_privileges = frozenset(
            (row["table_name"], row["privilege"])
            for row in effective_table_privileges
        )
        if actual_table_privileges != WORKER_TABLE_PRIVILEGES:
            missing = sorted(WORKER_TABLE_PRIVILEGES - actual_table_privileges)
            excess = sorted(actual_table_privileges - WORKER_TABLE_PRIVILEGES)
            raise RuntimeError(
                "CRM worker table grants differ from the exact allowlist "
                f"(missing={missing}, excess={excess})"
            )

        effective_column_privileges = await connection.fetch(
            """
            SELECT c.relname AS table_name, a.attname AS column_name,
                   checked.privilege
            FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            JOIN pg_attribute a ON a.attrelid = c.oid
            CROSS JOIN unnest(ARRAY['INSERT', 'UPDATE', 'REFERENCES'])
              AS checked(privilege)
            WHERE n.nspname = 'public'
              AND c.relkind IN ('r', 'p')
              AND a.attnum > 0
              AND NOT a.attisdropped
              AND has_column_privilege(
                    current_user, c.oid, a.attnum, checked.privilege
                  )
            ORDER BY c.relname, a.attname, checked.privilege
            """
        )
        actual_column_privileges = frozenset(
            (row["table_name"], row["column_name"], row["privilege"])
            for row in effective_column_privileges
        )
        if actual_column_privileges != WORKER_COLUMN_PRIVILEGES:
            missing_columns = sorted(
                WORKER_COLUMN_PRIVILEGES - actual_column_privileges
            )
            excess_columns = sorted(
                actual_column_privileges - WORKER_COLUMN_PRIVILEGES
            )
            raise RuntimeError(
                "CRM worker column grants differ from the exact allowlist "
                f"(missing={missing_columns}, excess={excess_columns})"
            )

        sequence_privileges = await connection.fetch(
            """
            SELECT c.relname AS sequence_name, checked.privilege
            FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            CROSS JOIN unnest(ARRAY['SELECT', 'UPDATE', 'USAGE'])
              AS checked(privilege)
            WHERE n.nspname = 'public'
              AND c.relkind = 'S'
              AND has_sequence_privilege(current_user, c.oid, checked.privilege)
            """
        )
        if sequence_privileges:
            raise RuntimeError("CRM worker must not have application sequence privileges")
    finally:
        await connection.close()


async def _expect_immutable_failure(
    connection: asyncpg.Connection, statement: str
) -> None:
    try:
        async with connection.transaction():
            await connection.execute(statement)
    except asyncpg.PostgresError as exc:
        # Production should revoke UPDATE/DELETE from append-only tables. The
        # migration trigger remains a second line of defense for roles that do
        # have those privileges during administration or migration checks.
        if exc.sqlstate not in {"42501", "55000"}:
            raise
    else:
        raise RuntimeError("CRM append-only trigger accepted a mutation")


async def _expect_foreign_key_failure(
    connection: asyncpg.Connection,
    statement: str,
    *args: object,
) -> None:
    try:
        async with connection.transaction():
            await connection.execute(statement, *args)
    except asyncpg.PostgresError as exc:
        if exc.sqlstate != "23503":
            raise
    else:
        raise RuntimeError(
            "CRM integration credential accepted a mismatched provider binding"
        )


async def _expect_unique_failure(
    connection: asyncpg.Connection,
    statement: str,
    *args: object,
) -> None:
    try:
        async with connection.transaction():
            await connection.execute(statement, *args)
    except asyncpg.PostgresError as exc:
        if exc.sqlstate != "23505":
            raise
    else:
        raise RuntimeError("CRM active Google account binding accepted a duplicate")


async def _exercise_external_alpha_policies(connection: asyncpg.Connection) -> None:
    """Run rollback-only public/invitation flows as the real runtime role."""

    suffix = uuid.uuid4().hex
    now = datetime.now(timezone.utc)
    ids = {name: str(uuid.uuid4()) for name in (
        "owner", "invitee", "org", "workspace", "owner_org_membership",
        "owner_workspace_membership", "invitee_workspace_membership", "invitation",
        "form", "contact", "consent", "submission", "calendar", "booking_contact",
        "appointment", "workflow", "workflow_version", "outbox", "integration",
        "integration_credential", "gemini_integration", "gemini_credential",
        "binding_probe_integration", "mismatched_credential",
        "google_conflict_workspace", "google_conflict_integration",
        "integration_oauth_state",
    )}
    transaction = connection.transaction()
    await transaction.start()
    try:
        await connection.execute(
            """
            INSERT INTO users
              (id,email,full_name,password_hash,email_verified_at,is_active,
               created_at,updated_at,version,deleted_at)
            VALUES ($1,$2,'RLS Owner','not-a-login-hash',$3,true,$3,$3,1,NULL)
            """,
            ids["owner"],
            f"rls-owner-{suffix}@example.invalid",
            now,
        )
        await connection.execute(
            """
            INSERT INTO organizations
              (id,name,slug,plan_code,plan_version,trial_ends_at,status,
               active_contact_count,created_at,updated_at,version,deleted_at)
            VALUES ($1,'RLS Smoke',$2,'starter',1,$3,'trialing',0,$4,$4,1,NULL)
            """,
            ids["org"],
            f"rls-smoke-{suffix}",
            now + timedelta(days=1),
            now,
        )
        await connection.execute(
            """
            INSERT INTO memberships
              (id,user_id,organization_id,workspace_id,role,permissions,
               created_at,updated_at,version,deleted_at)
            VALUES ($1,$2,$3,NULL,'organization_owner','[]'::jsonb,$4,$4,1,NULL)
            """,
            ids["owner_org_membership"], ids["owner"], ids["org"], now,
        )
        await connection.execute(
            "SELECT set_config('crm.user_id', $1, true)", ids["owner"]
        )
        await connection.execute(
            """
            INSERT INTO workspaces
              (id,organization_id,name,slug,timezone,currency,
               created_at,updated_at,version,deleted_at)
            VALUES ($1,$2,'RLS Workspace',$3,'UTC','USD',$4,$4,1,NULL)
            """,
            ids["workspace"], ids["org"], f"rls-workspace-{suffix}", now,
        )
        await connection.execute(
            """
            INSERT INTO workspaces
              (id,organization_id,name,slug,timezone,currency,
               created_at,updated_at,version,deleted_at)
            VALUES ($1,$2,'RLS Google Conflict',$3,'UTC','USD',$4,$4,1,NULL)
            """,
            ids["google_conflict_workspace"], ids["org"],
            f"rls-google-conflict-{suffix}", now,
        )
        await connection.execute(
            """
            INSERT INTO memberships
              (id,user_id,organization_id,workspace_id,role,permissions,
               created_at,updated_at,version,deleted_at)
            VALUES ($1,$2,$3,$4,'workspace_admin','[]'::jsonb,$5,$5,1,NULL)
            """,
            ids["owner_workspace_membership"], ids["owner"], ids["org"],
            ids["workspace"], now,
        )
        invitation_hash = uuid.uuid4().hex + uuid.uuid4().hex
        await connection.execute(
            """
            INSERT INTO organization_invitations
              (id,organization_id,email,role,workspace_ids,permissions,token_hash,
               status,expires_at,accepted_at,invited_by_user_id,idempotency_key,
               created_at,updated_at)
            VALUES ($1,$2,$3,'sales',$4::jsonb,'[]'::jsonb,$5,'pending',$6,NULL,
                    $7,$8,$9,$9)
            """,
            ids["invitation"], ids["org"], f"rls-invitee-{suffix}@example.invalid",
            f'["{ids["workspace"]}"]', invitation_hash,
            now + timedelta(days=1), ids["owner"], f"invite-{suffix}", now,
        )
        await connection.execute(
            "SELECT set_config('crm.user_id', '', true), "
            "set_config('crm.invitation_token_hash', $1, true)",
            invitation_hash,
        )
        accepted = await connection.fetchval(
            "SELECT id FROM organization_invitations WHERE token_hash=$1",
            invitation_hash,
        )
        if accepted != ids["invitation"]:
            raise RuntimeError("CRM invitation token policy denied its exact invitation")
        await connection.execute(
            "UPDATE organization_invitations SET status='accepted', accepted_at=$1 "
            "WHERE id=$2",
            now, ids["invitation"],
        )
        await connection.execute(
            """
            INSERT INTO users
              (id,email,full_name,password_hash,email_verified_at,is_active,
               created_at,updated_at,version,deleted_at)
            VALUES ($1,$2,'RLS Invitee','not-a-login-hash',$3,true,$3,$3,1,NULL)
            """,
            ids["invitee"], f"rls-invitee-{suffix}@example.invalid", now,
        )
        await connection.execute(
            """
            INSERT INTO memberships
              (id,user_id,organization_id,workspace_id,role,permissions,
               created_at,updated_at,version,deleted_at)
            VALUES ($1,$2,$3,$4,'sales','[]'::jsonb,$5,$5,1,NULL)
            """,
            ids["invitee_workspace_membership"], ids["invitee"], ids["org"],
            ids["workspace"], now,
        )

        await connection.execute(
            "SELECT set_config('crm.user_id', $1, true), "
            "set_config('crm.invitation_token_hash', '', true)", ids["owner"]
        )
        form_slug = f"rls-form-{suffix}"
        await connection.execute(
            """
            INSERT INTO lead_forms
              (id,workspace_id,name,slug,status,fields,pipeline_id,stage_id,
               create_opportunity,opportunity_name,created_at,updated_at,version,deleted_at)
            VALUES ($1,$2,'RLS Form',$3,'published','[]'::jsonb,NULL,NULL,false,
                    'New lead',$4,$4,1,NULL)
            """,
            ids["form"], ids["workspace"], form_slug, now,
        )
        calendar_slug = f"rls-calendar-{suffix}"
        await connection.execute(
            """
            INSERT INTO calendars
              (id,workspace_id,name,slug,timezone,duration_minutes,availability,is_active,
               created_at,updated_at,version,deleted_at)
            VALUES ($1,$2,'RLS Calendar',$3,'UTC',30,'{}'::jsonb,true,$4,$4,1,NULL)
            """,
            ids["calendar"], ids["workspace"], calendar_slug, now,
        )
        await connection.execute(
            """
            INSERT INTO workflow_definitions
              (id,workspace_id,name,trigger,actions,status,published_version,last_publish_key,
               created_at,updated_at,version,deleted_at)
            VALUES ($1,$2,'RLS Workflow','lead.created','[]'::jsonb,'published',1,NULL,
                    $3,$3,1,NULL)
            """,
            ids["workflow"], ids["workspace"], now,
        )
        await connection.execute(
            """
            INSERT INTO workflow_versions
              (id,workspace_id,workflow_id,version,trigger,actions,published_by_user_id,created_at)
            VALUES ($1,$2,$3,1,'lead.created','[]'::jsonb,$4,$5)
            """,
            ids["workflow_version"], ids["workspace"], ids["workflow"], ids["owner"], now,
        )
        await connection.execute(
            """
            INSERT INTO integration_connections
              (id,workspace_id,provider,status,external_account_id,secret_reference,
               scopes,capabilities,last_health_at,last_event_at,last_error_code,
               created_at,updated_at,version,deleted_at)
            VALUES ($1,$2,'google','pending',$3,NULL,'[]'::jsonb,'{}'::jsonb,
                    NULL,NULL,NULL,$4,$4,1,NULL)
            """,
            ids["integration"], ids["workspace"], f"google-subject-{suffix}", now,
        )
        await _expect_unique_failure(
            connection,
            """
            INSERT INTO integration_connections
              (id,workspace_id,provider,status,external_account_id,secret_reference,
               scopes,capabilities,last_health_at,last_event_at,last_error_code,
               created_at,updated_at,version,deleted_at)
            VALUES ($1,$2,'google','disconnected',$3,NULL,'[]'::jsonb,'{}'::jsonb,
                    NULL,NULL,'revoke_pending',$4,$4,1,NULL)
            """,
            ids["google_conflict_integration"],
            ids["google_conflict_workspace"],
            f"google-subject-{suffix}",
            now,
        )
        await connection.execute(
            """
            INSERT INTO integration_connections
              (id,workspace_id,provider,status,external_account_id,secret_reference,
               scopes,capabilities,last_health_at,last_event_at,last_error_code,
               created_at,updated_at,version,deleted_at)
            VALUES ($1,$2,'google','disconnected',$3,NULL,'[]'::jsonb,'{}'::jsonb,
                    NULL,NULL,NULL,$4,$4,1,$4)
            """,
            ids["google_conflict_integration"],
            ids["google_conflict_workspace"],
            f"google-subject-{suffix}",
            now,
        )
        await connection.execute(
            """
            INSERT INTO integration_credentials
              (id,workspace_id,integration_connection_id,provider,ciphertext,key_version,
               created_at,updated_at)
            VALUES ($1,$2,$3,'google','rls-smoke-ciphertext','v1',$4,$4)
            """,
            ids["integration_credential"], ids["workspace"], ids["integration"], now,
        )
        await connection.execute(
            """
            INSERT INTO integration_connections
              (id,workspace_id,provider,status,external_account_id,secret_reference,
               scopes,capabilities,last_health_at,last_event_at,last_error_code,
               created_at,updated_at,version,deleted_at)
            VALUES ($1,$2,'gemini','connected',NULL,'dbenc://runtime-smoke',
                    '[]'::jsonb,'{}'::jsonb,NULL,NULL,NULL,$3,$3,1,NULL)
            """,
            ids["gemini_integration"], ids["workspace"], now,
        )
        await connection.execute(
            """
            INSERT INTO integration_credentials
              (id,workspace_id,integration_connection_id,provider,ciphertext,key_version,
               created_at,updated_at)
            VALUES ($1,$2,$3,'gemini','rls-smoke-gemini-ciphertext','v1',$4,$4)
            """,
            ids["gemini_credential"], ids["workspace"],
            ids["gemini_integration"], now,
        )
        await connection.execute(
            """
            INSERT INTO integration_connections
              (id,workspace_id,provider,status,external_account_id,secret_reference,
               scopes,capabilities,last_health_at,last_event_at,last_error_code,
               created_at,updated_at,version,deleted_at)
            VALUES ($1,$2,'twilio','pending',NULL,NULL,'[]'::jsonb,'{}'::jsonb,
                    NULL,NULL,NULL,$3,$3,1,NULL)
            """,
            ids["binding_probe_integration"], ids["workspace"], now,
        )
        await _expect_foreign_key_failure(
            connection,
            """
            INSERT INTO integration_credentials
              (id,workspace_id,integration_connection_id,provider,ciphertext,key_version,
               created_at,updated_at)
            VALUES ($1,$2,$3,'resend','mismatched-ciphertext','v1',$4,$4)
            """,
            ids["mismatched_credential"], ids["workspace"],
            ids["binding_probe_integration"], now,
        )
        await connection.execute(
            """
            INSERT INTO integration_oauth_states
              (id,user_id,workspace_id,provider,token_hash,code_verifier_ciphertext,
               expires_at,used_at,created_at)
            VALUES ($1,$2,$3,'google',$4,'rls-smoke-verifier',$5,NULL,$6)
            """,
            ids["integration_oauth_state"], ids["owner"], ids["workspace"],
            uuid.uuid4().hex + uuid.uuid4().hex, now + timedelta(minutes=10), now,
        )
        if await connection.fetchval(
            "SELECT count(*) FROM integration_credentials WHERE id=$1",
            ids["integration_credential"],
        ) != 1:
            raise RuntimeError("CRM integration credential RLS denied its workspace owner")
        if await connection.fetchval(
            "SELECT count(*) FROM integration_credentials WHERE workspace_id=$1",
            ids["workspace"],
        ) != 2:
            raise RuntimeError(
                "CRM integration credential manager did not receive its expected rows"
            )
        if await connection.fetchval(
            "SELECT count(*) FROM integration_oauth_states WHERE id=$1",
            ids["integration_oauth_state"],
        ) != 1:
            raise RuntimeError("CRM OAuth state RLS denied its initiating user")

        await connection.execute(
            "SELECT set_config('crm.user_id', $1, true), "
            "set_config('crm.integration_credential_provider', '', true)",
            ids["invitee"],
        )
        if await connection.fetchval(
            "SELECT count(*) FROM integration_credentials WHERE workspace_id=$1",
            ids["workspace"],
        ) != 0:
            raise RuntimeError(
                "CRM credential RLS exposed ciphertext to an ordinary sales context"
            )
        await connection.execute(
            "SELECT set_config('crm.integration_credential_provider', 'gemini', true)"
        )
        if await connection.fetchval(
            "SELECT count(*) FROM integration_credentials "
            "WHERE workspace_id=$1 AND provider='gemini'",
            ids["workspace"],
        ) != 1:
            raise RuntimeError(
                "CRM Gemini runtime scope did not expose its one bound credential"
            )
        if await connection.fetchval(
            "SELECT count(*) FROM integration_credentials "
            "WHERE workspace_id=$1 AND provider='google'",
            ids["workspace"],
        ) != 0:
            raise RuntimeError(
                "CRM Gemini runtime scope exposed a different provider credential"
            )

        await connection.execute(
            "SELECT set_config('crm.user_id', $1, true), "
            "set_config('crm.integration_credential_provider', '', true)",
            ids["owner"],
        )
        await connection.execute(
            "UPDATE memberships SET role='viewer' WHERE id=$1",
            ids["invitee_workspace_membership"],
        )
        await connection.execute(
            "SELECT set_config('crm.user_id', $1, true), "
            "set_config('crm.integration_credential_provider', 'gemini', true)",
            ids["invitee"],
        )
        if await connection.fetchval(
            "SELECT count(*) FROM integration_credentials WHERE workspace_id=$1",
            ids["workspace"],
        ) != 0:
            raise RuntimeError(
                "CRM credential RLS exposed ciphertext to a viewer context"
            )

        await connection.execute(
            "SELECT set_config('crm.user_id', $1, true), "
            "set_config('crm.integration_credential_provider', '', true)",
            ids["owner"],
        )

        await connection.execute(
            "SELECT set_config('crm.user_id', '', true), "
            "set_config('crm.public_form', $1, true)", form_slug,
        )
        if await connection.fetchval(
            "SELECT id FROM lead_forms WHERE slug=$1", form_slug
        ) != ids["form"]:
            raise RuntimeError("CRM public form policy denied its exact published form")
        await connection.execute(
            """
            INSERT INTO contacts
              (id,workspace_id,first_name,last_name,email,phone,company_name,status,
               owner_user_id,tags,custom_fields,created_at,updated_at,version,deleted_at)
            VALUES ($1,$2,'RLS','Lead',$3,NULL,NULL,'lead',NULL,'[]'::jsonb,'{}'::jsonb,
                    $4,$4,1,NULL)
            """,
            ids["contact"], ids["workspace"], f"lead-{suffix}@example.invalid", now,
        )
        await connection.execute(
            """
            INSERT INTO consent_records
              (id,workspace_id,contact_id,channel,status,source,evidence,legal_basis,
               recorded_by_user_id,created_at)
            VALUES ($1,$2,$3,'email','opted_in','hosted_lead_form','{}'::jsonb,NULL,NULL,$4)
            """,
            ids["consent"], ids["workspace"], ids["contact"], now,
        )
        await connection.execute(
            """
            INSERT INTO lead_submissions
              (id,workspace_id,form_id,contact_id,opportunity_id,idempotency_key,payload,
               provenance,contact_created,created_at)
            VALUES ($1,$2,$3,$4,NULL,$5,'{}'::jsonb,'{}'::jsonb,true,$6)
            """,
            ids["submission"], ids["workspace"], ids["form"], ids["contact"],
            f"submission-{suffix}", now,
        )

        await connection.execute(
            "SELECT set_config('crm.public_form', '', true), "
            "set_config('crm.public_calendar', $1, true)", calendar_slug,
        )
        if await connection.fetchval(
            "SELECT id FROM calendars WHERE slug=$1", calendar_slug
        ) != ids["calendar"]:
            raise RuntimeError("CRM public calendar policy denied its exact calendar")
        await connection.execute(
            """
            INSERT INTO contacts
              (id,workspace_id,first_name,last_name,email,phone,company_name,status,
               owner_user_id,tags,custom_fields,created_at,updated_at,version,deleted_at)
            VALUES ($1,$2,'RLS','Booker',$3,NULL,NULL,'lead',NULL,'[]'::jsonb,'{}'::jsonb,
                    $4,$4,1,NULL)
            """,
            ids["booking_contact"], ids["workspace"], f"booker-{suffix}@example.invalid", now,
        )
        await connection.execute(
            """
            INSERT INTO appointments
              (id,workspace_id,calendar_id,contact_id,attendee_email_snapshot,
               attendee_display_name_snapshot,start_at,end_at,timezone,status,
               idempotency_key,created_at,updated_at,version,deleted_at)
            VALUES ($1,$2,$3,$4,$5,'RLS Booker',$6,$7,'UTC','confirmed',$8,$9,$9,1,NULL)
            """,
            ids["appointment"], ids["workspace"], ids["calendar"],
            ids["booking_contact"], f"booker-{suffix}@example.invalid",
            now + timedelta(hours=1), now + timedelta(hours=2),
            f"booking-{suffix}", now,
        )
        await connection.execute(
            """
            INSERT INTO outbox_events
              (id,organization_id,workspace_id,event_type,aggregate_type,aggregate_id,
               payload,status,attempts,available_at,processed_at,created_at)
            VALUES ($1,$2,$3,'appointment.booked','appointment',$4,'{}'::jsonb,
                    'pending',0,$5,NULL,$5)
            """,
            ids["outbox"], ids["org"], ids["workspace"], ids["appointment"], now,
        )
        if await connection.fetchval(
            "SELECT count(*) FROM outbox_events WHERE id=$1", ids["outbox"]
        ) != 0:
            raise RuntimeError("CRM API runtime role can read insert-only outbox rows")

        await connection.execute(
            "SELECT set_config('crm.public_calendar', '', true), "
            "set_config('crm.user_id', $1, true)", ids["owner"],
        )
        await _expect_immutable_failure(
            connection,
            f"UPDATE consent_records SET source='changed' WHERE id='{ids['consent']}'",
        )
        await _expect_immutable_failure(
            connection,
            f"DELETE FROM lead_submissions WHERE id='{ids['submission']}'",
        )
        await _expect_immutable_failure(
            connection,
            f"UPDATE workflow_versions SET trigger='changed' WHERE id='{ids['workflow_version']}'",
        )
    finally:
        await transaction.rollback()


if __name__ == "__main__":
    asyncio.run(verify())
