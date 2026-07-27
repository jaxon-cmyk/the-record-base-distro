# Standalone CRM

The CRM is an independent SaaS product mounted at `https://therecordbase.com/crm`. It shares only the repository and canonical domain with The Record Base. Its web bundle, API process, worker, database, credentials, sessions, billing configuration, storage, logs, and backups must remain separate from TRB.

## Local development

Requirements: Docker with Compose, Python 3.11+, and Node/npm.

1. Copy `crm/infra/environment.template` to `crm/infra/.env` and replace every `CHANGE_ME` value with local-only random values. The resulting `.env` file is ignored by Git.
2. Start the supporting services:

   ```bash
   docker compose --env-file crm/infra/.env -f crm/infra/docker-compose.yml up -d
   ```

3. Create the independent Python environment and run migrations:

   ```bash
   python3 -m venv .venv-crm
   .venv-crm/bin/pip install -r crm/api/requirements.txt
   set -a
   source crm/infra/.env
   set +a
   .venv-crm/bin/alembic -c crm/migrations/alembic.ini upgrade head
   ```

   Use `crm/api/requirements-dev.txt` instead when running the SQLite-backed
   API test suite locally; production installs runtime dependencies only.

4. Start the API and Temporal worker in separate terminals with the same local environment loaded:

   ```bash
   CRM_REPO_ROOT="$PWD" CRM_PYTHON_BIN="$PWD/.venv-crm/bin/python" ops/crm/start-api.sh
   CRM_REPO_ROOT="$PWD" CRM_PYTHON_BIN="$PWD/.venv-crm/bin/python" ops/crm/start-worker.sh
   ```

5. Start the Vite application:

   ```bash
   npm --prefix crm/web install
   npm --prefix crm/web run dev
   ```

The local defaults bind every infrastructure port to loopback only:

| Service | Local endpoint |
|---|---|
| CRM API | `http://127.0.0.1:8010/api/crm/v1/health` |
| PostgreSQL | `127.0.0.1:5433` |
| Redis | `127.0.0.1:6380` |
| Temporal | `127.0.0.1:7233` |
| Temporal UI | `http://127.0.0.1:8233` |
| OpenSearch | `http://127.0.0.1:9201` |
| ClickHouse HTTP | `http://127.0.0.1:8124` |
| MinIO API / console | `http://127.0.0.1:9002` / `http://127.0.0.1:9003` |

OpenSearch security is disabled only in this loopback-bound development stack. Do not use this Compose configuration as a production deployment.

## Production operations

1. Provision dedicated production PostgreSQL, Redis, Temporal, OpenSearch, ClickHouse, and S3-compatible storage with private networking, encryption, monitoring, backups, and independently scoped CRM credentials.
2. Copy `crm/infra/production-environment.template` to `/etc/therecordbase/crm.env`, replace every placeholder, and set ownership to `root:root` with mode `0600`. `CRM_DATABASE_URL` must use a non-owner runtime role without `SUPERUSER` or `BYPASSRLS`. Never copy values from `/etc/therecordbase/backend.env`.
3. Copy `crm/infra/production-migration-environment.template` to `/etc/therecordbase/crm-migrate.env` with the same ownership and mode. This second file contains the schema-owner URL used only by Alembic; systemd never loads it.
4. Grant the runtime role `CONNECT` on the CRM database, `USAGE` on its application schema, DML on mutable application tables, and usage on sequences. Grant only `SELECT, INSERT` on `audit_events` and `usage_entries`; migration-installed triggers also reject updates and deletes on both append-only ledgers. Set matching default privileges from the schema-owner role for future tables and sequences. Revoke `CREATE` on the application schema from the runtime role and from `PUBLIC`.
5. Run `ops/deploy/redeploy-production.sh` through the existing production deployment procedure.

Until `/etc/therecordbase/crm.env` exists, the shared redeploy script skips the
CRM release and continues deploying TRB. This keeps the existing product
deployable while the isolated CRM infrastructure is being provisioned; the
canonical CRM routes remain unavailable rather than falling through to TRB.
Once enabled, deployment refuses to activate the API if the runtime database
role owns application tables, can bypass RLS, or any expected tenant table is
missing RLS.

The deploy builds a versioned CRM release under `/opt/therecordbase-crm/releases`, installs its own virtual environment and web bundle, runs Alembic, atomically moves `/opt/therecordbase-crm/current`, installs the API and worker systemd units, and verifies local and public health. If a later service, Nginx, route, or host-isolation check fails, the previous release symlink, unit files, and deployment environment are restored and the prior services are restarted.

Database downgrades are deliberately not automatic. Production migrations must be backward compatible with the immediately previous application release; destructive schema cleanup belongs in a later release after the rollback window closes.

Useful production checks:

```bash
sudo systemctl status therecordbase-crm-api therecordbase-crm-worker
sudo journalctl -u therecordbase-crm-api -u therecordbase-crm-worker -n 100 --no-pager
curl -fsS http://127.0.0.1:8010/api/crm/v1/health
curl -fsS https://therecordbase.com/api/crm/v1/health
```

Nginx serves the independent PWA only on canonical `therecordbase.com` paths under `/crm` and proxies `/api/crm/*` to `127.0.0.1:8010` before the generic TRB API location. The IP/default, admin, portal, support, B2B, and store hosts return `404` for CRM web and API paths.
