from __future__ import annotations

import asyncio
import os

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
)


def _asyncpg_dsn(sqlalchemy_url: str) -> str:
    prefix = "postgresql+asyncpg://"
    if not sqlalchemy_url.startswith(prefix):
        raise RuntimeError("CRM_DATABASE_URL must use postgresql+asyncpg")
    return "postgresql://" + sqlalchemy_url[len(prefix) :]


async def verify() -> None:
    database_url = os.environ.get("CRM_DATABASE_URL", "")
    connection = await asyncpg.connect(_asyncpg_dsn(database_url))
    try:
        role = await connection.fetchrow(
            """
            SELECT rolname, rolsuper, rolbypassrls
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

        immutable_triggers = await connection.fetchval(
            """
            SELECT count(*)
            FROM pg_trigger
            WHERE NOT tgisinternal
              AND tgname IN (
                'crm_audit_events_append_only',
                'crm_usage_entries_append_only'
              )
              AND tgenabled <> 'D'
            """
        )
        if immutable_triggers != 2:
            raise RuntimeError("CRM append-only ledger triggers are not active")
    finally:
        await connection.close()


if __name__ == "__main__":
    asyncio.run(verify())
