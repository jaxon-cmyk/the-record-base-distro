# Phase 1 implementation status

This repository contains a deployable standalone CRM foundation, not a claim
that the complete 18–24 month public-launch program is finished.

## Working vertical slice

- independent `/crm` marketing, pricing, auth, onboarding, portal, and app routes;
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
  boundary, versioned deploy, health checks, and rollback.

## Readiness previews, not live product claims

Inbox channels, calendars, automation simulation, AI operators, builders,
projects, tickets, reports, agency resale, white-label custom domains, billing,
provider connections, commerce, migration, and marketplace screens communicate
the intended product and safety model but do not yet have their complete backend
or provider contracts. Password reset, email verification, MFA, passkeys, and
Google/Microsoft SSO are also not enabled in this phase.

## Next release gate

Before an external alpha, provision the dedicated production services and
database roles, run the migration/RLS suite against PostgreSQL, complete email
verification and account recovery, add provider approvals and sandbox adapters,
and implement the transactional outbox plus the first real Temporal workflows.
The parity matrix remains the authoritative checklist for later suites.
