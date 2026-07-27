# CRM architecture decision record

Status: accepted for the first production implementation.

## Product boundary

The CRM is a separate SaaS product served at `/crm`. It does not import or query
The Record Base users, subscriptions, releases, fan records, entitlements, or
branding. It owns its authentication, cookies, signing keys, database, provider
credentials, Stripe catalog, storage namespace, logs, and deployment lifecycle.

The canonical public surfaces are:

- `/crm` for marketing and pricing;
- `/crm/login`, `/crm/signup`, and `/crm/reset-password` for CRM identity;
- `/crm/onboarding` for organization and workspace setup;
- `/crm/app/:workspaceSlug/*` for authenticated product routes;
- `/crm/portal/:workspaceSlug/*` for the default customer portal;
- `/api/crm/v1/*` for the versioned API.

Nginx must route these paths before the existing TRB SPA and `/api/` fallbacks.
The routes are available only on the canonical public host unless a verified CRM
custom domain is active.

## Service topology

- `crm/web`: TypeScript React PWA. It owns its router, auth context, API client,
  design tokens, error boundary, and route guards.
- `crm/api`: FastAPI HTTP and WebSocket service. It owns authentication,
  authorization, transactional writes, public API contracts, and provider
  webhooks.
- `crm/worker`: durable activities for outbound communications, imports,
  exports, automation runs, AI work, indexing, analytics, and scheduled jobs.
- PostgreSQL: authoritative relational state. Row-level security and compound
  tenant keys provide defense in depth.
- Redis: rate limits, ephemeral coordination, presence, caching, and realtime
  fan-out. Redis is not authoritative storage.
- Temporal: long-running and retryable business processes. Database records
  remain the product source of truth; Temporal owns execution state.
- S3-compatible storage: files and immutable import/export artifacts.
- OpenSearch: tenant-filtered lexical and semantic search projections.
- ClickHouse: append-only analytical events and materialized reporting views.

All state changes that need asynchronous consumers write an outbox event in the
same PostgreSQL transaction. Workers acknowledge consumers independently so a
search, analytics, webhook, or provider outage cannot lose the source event.

## Tenant boundary

The hierarchy is `organization -> workspace`. A normal business receives one
workspace; an agency can create client workspaces. A user receives access only
through a membership and role assignment.

Every workspace-owned row includes `workspace_id`. Every query for a workspace
resource must include both the resource identifier and `workspace_id`. Route
parameters identify the requested workspace, while the server resolves the
authenticated membership; body data never grants workspace access.

PostgreSQL request transactions set the authenticated CRM user as a local
session value. Row-level policies resolve that identity through active
organization and workspace memberships and default-deny when it is absent.
Background jobs carry a signed, immutable tenant context and must establish the
same database identity and verify their workspace before accessing records.

## API conventions

- UUID-compatible opaque IDs; all new records use RFC 9562 UUIDv7, including on
  Python runtimes that do not yet expose `uuid.uuid7`.
- UTC timestamps serialized as ISO-8601.
- Cursor pagination for user-controlled collections.
- Optimistic concurrency through a numeric `version`; stale writes return 409.
- Soft deletion for recoverable business objects; immutable audit events record
  destructive transitions.
- `Idempotency-Key` for payment, messaging, import, booking, workflow, and other
  provider-affecting creates.
- Signed and deduplicated inbound provider events.
- Signed outbound webhooks with inspection, retry, disable, and replay history.
- OpenAPI is the contract source for a generated TypeScript client.

## Universal record model

Contacts, companies, opportunities, and other high-volume native entities use
normalized tables. User-defined object definitions, fields, records, and links
use metadata plus JSONB values. Both expose an `EntityRef` consisting of
`workspace_id`, `object_type`, and `record_id`.

Templates, automation, search, reporting, conversations, scheduling, payments,
and permissions resolve fields through the same entity interface. A feature is
not considered compatible with custom objects until its contract accepts an
`EntityRef` and has tenant-isolation coverage.

## Reliability and observability

Provider calls are idempotent activities with bounded retries, exponential
backoff, circuit breakers, per-workspace quotas, and dead-letter recovery.
OpenTelemetry-compatible traces correlate request, audit, outbox, workflow,
provider, and usage records. Health endpoints distinguish API liveness from
database, Redis, Temporal, and provider readiness.

Public-launch targets are 99.9% monthly availability, p95 internal API reads
under 400 ms, writes under 700 ms, inbox updates within 5 seconds, workflow
enrollment within 10 seconds, RPO within 15 minutes, and RTO within 4 hours.
