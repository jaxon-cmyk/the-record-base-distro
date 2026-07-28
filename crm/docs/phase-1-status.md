# CRM implementation status

This repository contains a deployable standalone CRM foundation and a working
external-alpha vertical slice. It is not a claim that the complete 18–24 month
public-launch program is finished.

## Working vertical slice

- independent `/crm` marketing, pricing, auth, onboarding, portal-preview, and app routes;
- CRM-only FastAPI process, secrets, cookies, PostgreSQL schema, migrations, and OpenAPI;
- organizations, workspaces, memberships, roles, trials, versioned plans, and
  transactionally enforced workspace, staff, and active-contact allowances;
- contacts, pipelines/stages, opportunities, tasks, audit history, usage budget
  summaries, cursor pagination, optimistic concurrency, and soft deletion;
- rotating refresh sessions with CSRF, replay-family revocation, Redis login and
  signup throttles, bounded Argon2 work, and cross-tab refresh coordination;
- compound tenant foreign keys, workspace RLS, runtime-role verification, and
  append-only audit/usage database triggers;
- a Temporal worker process, local dependency stack, canonical-host Nginx
  boundary, versioned deploy, health checks, and rollback;
- Stripe Billing contracts for hosted Checkout and Customer Portal Sessions,
  the pinned `2026-06-24.dahlia` API version, signed/deduplicated subscription
  and invoice webhooks, a tenant-aware billing ledger, sales-assisted
  Enterprise linking, and owner-only platform billing reports.

## Working external-alpha flows

- single-use email-verification and password-reset contracts, generic
  anti-enumeration responses, account-action throttling, and reset-time session
  revocation;
- expiring organization invitations with plan limits, explicit roles and
  workspace scope, plus authenticated matching-account acceptance for existing
  CRM users;
- append-only consent evidence with immediate per-channel suppression;
- hosted lead forms that deduplicate contacts, preserve provenance and consent,
  optionally create an opportunity, and enroll published `lead.created`
  workflows;
- fail-closed production rate limits on anonymous form and booking writes,
  keyed by client and destination identity without storing raw PII;
- persisted sandbox conversations and messages that never contact an external
  destination;
- CRM calendars, public availability, conflict-safe booking, and appointment
  lists without external Google or Microsoft delivery;
- basic versioned workflows with validation, zero-cost simulation, immutable
  published versions, manual runs, and safe task/tag/sandbox-message actions;
- transactional outbox records, provider-neutral message contracts, a
  deterministic no-network adapter, initial Resend/Twilio adapters, and signed
  webhook-verification helpers;
- PostgreSQL RLS policies for every new tenant table, exact-slug public form and
  calendar contexts, insert-only API outbox access, compound tenant foreign
  keys, and runtime-role smoke checks;
- responsive public and authenticated UI flows, equivalent local demo paths,
  focused frontend contract tests, and an explicit alpha-versus-preview banner;
- professional Starter, Pro, Agency, and Enterprise plan surfaces,
  organization billing controls, and a guarded platform-owner revenue
  dashboard with safe Stripe-hosted redirects;
- a CRM-only Gemini sales copilot with Observe and Draft modes, tenant-scoped
  evidence, consent checks, daily caps, a workspace kill switch, structured
  output validation, and auditable run history.
- Google OAuth connect/test/disconnect with one-time state plus PKCE, encrypted
  offline credentials, revocation, and a CalendarList health check; this is an
  account-connection foundation and does not synchronize or mutate events.

## Preview-only modules, not live product claims

Real email/SMS/voice/WhatsApp delivery, inbound messaging provider webhooks,
Google Calendar push/sync/free-busy/event writes, connected Microsoft
calendars, Gmail/Graph mailbox sync, Stripe Connect workspace commerce, AI
autopilot side effects and broader AI operators, broader builders, projects,
tickets, reports, agency resale,
white-label custom domains, commerce, migration, marketplace, MFA, passkeys,
and Google/Microsoft SSO remain preview-only or unconnected. Recovery,
verification, and invitation outbox records work, but no email is sent until
the isolated CRM email worker and sending domain are provisioned. Stripe
subscription code is present, but no live checkout works until the dedicated
CRM account, catalog, restricted key, Portal, and webhook are configured.

## Next release gate

Before inviting external customers, provision the dedicated production
services and non-owner database/worker roles; run the PostgreSQL RLS smoke in
CI/staging; connect the outbox to the Temporal worker; configure CRM-only email
delivery; complete the Stripe test-to-live checklist and revenue-recovery
policy; persist provider dispatch outcomes and webhook events; and complete an
independent security review. Real outbound channels additionally require
workspace credentials, business verification, consent configuration, budgets,
and applicable provider approval. Public forms and booking pages also need the
production edge/WAF policy and an adaptive challenge before broad exposure. The
parity matrix remains the authoritative checklist for the later product suites
and public launch.
