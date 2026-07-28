# Standalone CRM

The CRM is an independent SaaS product mounted at `https://therecordbase.com/crm`. It shares only the repository and canonical domain with The Record Base. Its web bundle, API process, worker, database, credentials, sessions, billing configuration, storage, logs, and backups must remain separate from TRB.

The current codebase is a working external alpha, not complete GoHighLevel
parity. See [`docs/phase-1-status.md`](docs/phase-1-status.md) for the exact
working flows, preview-only modules, and next release gate.

Gemini sales-agent connection and acceptance instructions are in
[`docs/gemini-sales-agent.md`](docs/gemini-sales-agent.md).

## Local development

Requirements: Docker with Compose, Python 3.11+, and Node/npm.

The shortest path to the complete local stack is:

```bash
ops/crm/start-local.sh
```

The command creates `crm/infra/.env` with generated local-only secrets when it
does not exist, builds the isolated application containers, waits for the API
and web health gates, and prints the CRM URL. Stop the stack with
`ops/crm/stop-local.sh`. Database and object-storage volumes are preserved. The
schema-owner password is used only by the PostgreSQL initialization and
migration containers; the API connects as the exact non-owner `crm_runtime`
role and the scheduling worker connects separately as `crm_worker`. Temporal
uses its own PostgreSQL container, database, login, password, and volume.

1. Copy `crm/infra/environment.template` to `crm/infra/.env` and replace every `CHANGE_ME` value with local-only random values. The resulting `.env` file is ignored by Git.
2. Start the complete local CRM stack:

   ```bash
   docker compose --env-file crm/infra/.env -f crm/infra/docker-compose.yml up -d --build
   ```

   This starts the web app, API, migrations, Temporal worker, PostgreSQL,
   Redis, Temporal, OpenSearch, ClickHouse, and private object storage. Open
   `http://localhost:5174/crm/` when every health check is ready.

   To run only the dependency services for host-based development, use:

   ```bash
   docker compose --env-file crm/infra/.env -f crm/infra/docker-compose.yml up -d \
     postgres postgres-role-init redis temporal temporal-ui opensearch clickhouse minio minio-init
   ```

3. For host-based development instead of the complete container stack, create
   the independent Python environment and run migrations:

   ```bash
   python3 -m venv .venv-crm
   .venv-crm/bin/pip install -r crm/api/requirements.txt
   set -a
   source crm/infra/.env
   set +a
   .venv-crm/bin/alembic -c crm/migrations/alembic.ini upgrade head
   docker compose --env-file crm/infra/.env -f crm/infra/docker-compose.yml \
     run --rm --no-deps postgres-runtime-grants
   ```

   Use `crm/api/requirements-dev.txt` instead when running the SQLite-backed
   API test suite locally; production installs runtime dependencies only.
   The post-migration command applies the exact `crm_runtime` grants before a
   host-based API is started.

4. Start the API and Temporal worker in separate terminals with the local
   environment loaded. Remove the worker DSN from the API process even in
   development; the worker launcher replaces its inherited API URL with a
   non-routable sentinel:

   ```bash
   env -u CRM_WORKER_DATABASE_URL CRM_REPO_ROOT="$PWD" CRM_PYTHON_BIN="$PWD/.venv-crm/bin/python" ops/crm/start-api.sh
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

## Stripe and provider connections

The CRM subscription service supports hosted Stripe Checkout, the Stripe
Customer Portal, signed/deduplicated billing webhooks, and owner-only billing
operations when its test or production catalog is configured. It does not
contain a live Stripe key or live Product/Price IDs.

Follow these guides in order:

1. [`docs/integrations-setup.md`](docs/integrations-setup.md) — required versus
   optional services, secret ownership, callback status, environment promotion,
   and health checks.
2. [`docs/stripe-setup.md`](docs/stripe-setup.md) — restricted keys, the
   Starter/Pro/Agency catalog, sales-led Enterprise, Checkout, Customer Portal,
   webhook, Stripe CLI tests, owner access, and test-to-live checklist.
3. [`docs/stripe-connect-recommendation.md`](docs/stripe-connect-recommendation.md)
   — the later Accounts v2 direct-charge design for workspace commerce.

Catalog provisioning is dry-run by default and refuses a live key without two
explicit flags:

```bash
export CRM_STRIPE_RESTRICTED_KEY='rk_test_...'
ops/crm/provision-stripe-catalog.sh
ops/crm/provision-stripe-catalog.sh --apply
```

After copying the returned test Product/Price IDs and webhook signing secret
into the ignored local environment, validate the shape without making a network
request:

```bash
set -a
source crm/infra/.env
set +a
ops/crm/check-stripe-config.sh
```

The platform-owner administration dashboard is available at
`/crm/admin` only to a database-audited
`is_platform_owner` user. Organization owners and billing admins use their own
organization billing page and cannot grant platform-owner access. It uses the
normal `/crm/login` form and includes a protected customer directory plus the
cross-tenant billing ledger. See the owner access procedure in
[`docs/stripe-setup.md`](docs/stripe-setup.md#8-owner-billing-dashboard).

After the production release and migrations complete, the recommended
first-owner procedure is the guarded one-time command:

```bash
sudo /home/ubuntu/the-record-base-distro/ops/crm/bootstrap-platform-owner.sh
```

It provisions only `jaxon@jaxonwestmusic.com`, hidden-prompts twice, never
prints or passes the temporary password as an argument, and stores only a keyed
credential digest. The credential expires after 24 hours and the normal
`/crm/login` screen forces replacement with a different password before any
`/crm/admin` session is issued. Rerunning the command safely re-arms that same
active platform owner and revokes earlier sessions; it is intentionally not
part of routine deployment.

## Production operations

1. Provision dedicated production PostgreSQL, Redis, Temporal, OpenSearch, ClickHouse, S3-compatible storage, and a dedicated CRM Stripe account with private networking where applicable, encryption, monitoring, backups, and independently scoped CRM credentials.
2. Copy `crm/infra/production-environment.template` to `/etc/therecordbase/crm-api.env` and `crm/infra/production-worker-environment.template` to `/etc/therecordbase/crm-worker.env`. Replace every placeholder and set both to `root:root` mode `0600`. The API file must not contain `CRM_WORKER_DATABASE_URL`; the worker file must not contain the API DSN, API signing keys, Stripe/Gemini keys, or any TRB credential.
3. Copy `crm/infra/production-migration-environment.template` to `/etc/therecordbase/crm-migrate.env` and `crm/infra/production-role-environment.template` to `/etc/therecordbase/crm-roles.env` with the same ownership and mode. The migration file contains the schema-owner URL. The role file contains only PostgreSQL connection fields and the raw `crm_runtime`/`crm_worker` passwords needed for one-shot provisioning. Neither systemd unit loads either file.
4. Deployment automatically loads `crm-roles.env` only around `provision-runtime-roles.sh`, runs it before and after Alembic, and immediately unsets every raw role value. Passwords enter psql through `\getenv`, never argv. The post-migration pass applies API DML and sequence grants, removes update/delete rights from immutable ledgers, and retains only the worker permissions installed by migration `0009`. Neither runtime role receives cluster privileges, role memberships, schema ownership, or schema `CREATE`; verification runs before either service starts.
5. Run `ops/deploy/redeploy-production.sh` through the existing production deployment procedure.
6. From an interactive root terminal, run `ops/crm/bootstrap-platform-owner.sh` once and immediately complete the forced password change at `/crm/login`. Do not add the temporary password to either production environment file.

Until all four protected process files exist, the shared redeploy script skips the
CRM release and continues deploying TRB. This keeps the existing product
deployable while the isolated CRM infrastructure is being provisioned; the
canonical CRM routes remain unavailable rather than falling through to TRB.
Once enabled, deployment refuses to activate the API if the runtime database
role owns application tables, can bypass RLS, or any expected tenant table is
missing RLS. The deploy creates separate `therecordbase-crm-api` and
`therecordbase-crm-worker` Unix accounts; each systemd unit reads only its own
root-owned environment and executes launchers packaged inside the CRM release.

Set `CRM_WORKER_ENABLED=false` only for a staged API-only rollout when Temporal
is not provisioned yet. Authentication and core CRUD remain available, but
workflow execution stays disabled. Full production deployments should keep the
default `true` value and must pass the Redis-backed worker heartbeat health gate.

Set `CRM_BILLING_ENABLED=false` only when the production API must launch before
the dedicated Stripe account and catalog are ready. Billing remains visibly
unconfigured and provider-backed billing actions stay unavailable; production
security, tenancy, authentication, and rate-limit checks still apply.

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
