#!/usr/bin/env sh

set -eu

: "${PGHOST:?PGHOST is required}"
: "${PGDATABASE:?PGDATABASE is required}"
: "${PGUSER:?PGUSER is required}"
: "${PGPASSWORD:?PGPASSWORD is required}"
: "${CRM_API_POSTGRES_PASSWORD:?CRM_API_POSTGRES_PASSWORD is required}"
: "${CRM_WORKER_POSTGRES_PASSWORD:?CRM_WORKER_POSTGRES_PASSWORD is required}"

# \getenv moves passwords from psql's inherited environment into psql variables
# without placing them in the process argument list. The :'name' form then
# quotes them as SQL literals. \gexec executes only server-generated statements,
# so shell metacharacters and SQL quotes never become executable input.
psql --set=ON_ERROR_STOP=1 <<'SQL'
\getenv crm_api_password CRM_API_POSTGRES_PASSWORD
\getenv crm_worker_password CRM_WORKER_POSTGRES_PASSWORD

SELECT format(
  'CREATE ROLE crm_runtime LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS',
  :'crm_api_password'
)
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'crm_runtime')
\gexec

ALTER ROLE crm_runtime WITH
  LOGIN
  PASSWORD :'crm_api_password'
  NOSUPERUSER
  NOCREATEDB
  NOCREATEROLE
  NOINHERIT
  NOREPLICATION
  NOBYPASSRLS;

SELECT format(
  'CREATE ROLE crm_worker LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS',
  :'crm_worker_password'
)
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'crm_worker')
\gexec

ALTER ROLE crm_worker WITH
  LOGIN
  PASSWORD :'crm_worker_password'
  NOSUPERUSER
  NOCREATEDB
  NOCREATEROLE
  NOINHERIT
  NOREPLICATION
  NOBYPASSRLS;

# NOINHERIT stops automatic use but does not prevent SET ROLE, so revoke every
# role membership explicitly from both runtime identities.
SELECT format('REVOKE %I FROM crm_runtime CASCADE', granted_role.rolname)
FROM pg_auth_members membership
JOIN pg_roles runtime_role ON runtime_role.oid = membership.member
JOIN pg_roles granted_role ON granted_role.oid = membership.roleid
WHERE runtime_role.rolname = 'crm_runtime'
\gexec

SELECT format('REVOKE %I FROM crm_worker CASCADE', granted_role.rolname)
FROM pg_auth_members membership
JOIN pg_roles runtime_role ON runtime_role.oid = membership.member
JOIN pg_roles granted_role ON granted_role.oid = membership.roleid
WHERE runtime_role.rolname = 'crm_worker'
\gexec

SELECT format(
  'REVOKE ALL PRIVILEGES ON DATABASE %I FROM crm_runtime, crm_worker',
  current_database()
)
\gexec

REVOKE ALL PRIVILEGES ON SCHEMA public FROM crm_runtime;
REVOKE CREATE ON SCHEMA public FROM crm_worker;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM crm_runtime;
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM crm_runtime;

# The API receives normal application DML but never object ownership or schema
# creation. Running this script before migrations installs defaults for objects
# created by the migration owner; running it again after migrations applies the
# same grants to existing objects and tightens the immutable ledgers.
SELECT format(
  'GRANT CONNECT ON DATABASE %I TO crm_runtime, crm_worker',
  current_database()
)
\gexec

GRANT USAGE ON SCHEMA public TO crm_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO crm_runtime;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO crm_runtime;

SELECT format(
  'ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO crm_runtime',
  current_user
)
\gexec

SELECT format(
  'ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO crm_runtime',
  current_user
)
\gexec

SELECT format(
  'REVOKE UPDATE, DELETE ON TABLE %I.%I FROM crm_runtime',
  namespace.nspname,
  relation.relname
)
FROM pg_class relation
JOIN pg_namespace namespace ON namespace.oid = relation.relnamespace
WHERE namespace.nspname = 'public'
  AND relation.relkind IN ('r', 'p')
  AND relation.relname IN (
    'audit_events',
    'usage_entries',
    'consent_records',
    'lead_submissions',
    'workflow_versions'
  )
\gexec

SELECT format(
  'REVOKE DELETE ON TABLE %I.%I FROM crm_runtime',
  namespace.nspname,
  relation.relname
)
FROM pg_class relation
JOIN pg_namespace namespace ON namespace.oid = relation.relnamespace
WHERE namespace.nspname = 'public'
  AND relation.relkind IN ('r', 'p')
  AND relation.relname = 'stripe_webhook_events'
\gexec

\unset crm_api_password
\unset crm_worker_password
SQL
