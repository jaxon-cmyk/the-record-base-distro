# Personal Assistant - first working implementation

Standalone invitation-only assistant with a React/TypeScript portal, FastAPI API, PostgreSQL production storage, durable worker, selective iMessage sandbox routing, SMS, explicit memory, and exact-action approvals. This directory has no imports from TRB or CRM and never reads their configuration or credentials.

## What works locally

- Cookie-authenticated accounts, password hashing, owner-created email-bound invitations, a 25-member limit, and a ten-person iMessage allowlist.
- Phone linking through a short-lived code sent from the target phone, consent records, STOP/START/HELP, provider authentication, destination checks, incoming-event deduplication, and delivery updates.
- Durable task history, background reminders with explicit-offset times, editing/cancellation, saved preferences, and per-user authorization.
- AI tool loop using the approved `gpt-6-luna` model, bounded context, one search-enabled round, three total rounds, budget reservations, and usage reconciliation when trustworthy usage is returned.
- Gmail send-only and owned-calendar OAuth adapters; drafts require an authenticated approval of the immutable payload, expire in 15 minutes, and execute only once.
- Separate non-live preview mode. It never calls an AI or messaging provider or executes a Google action. Form-based reminders, memory, drafts, and preview approvals are persistent and functional.

## Current verification and launch limits

This is local implementation, not a live service. No provider account, phone number, OAuth client, cloud VM, domain, subscription, registration, or production deployment was created. Keys have not been loaded, and no real texts, Google actions, or AI calls were sent during testing. SQLite is for local checks only; PostgreSQL row locking and Docker deployment require staging verification. A provider model-access check does not establish tool-call compatibility: run a real low-cost contract smoke test before enabling members.

The Sendblue free route is a shared-number prototype for up to ten verified contacts. Verify every selected contact in the provider as well as in this app; the application's allowlist is not provider-side verification. Its dedicated production line is a later budget decision. SMS uses a different Twilio number. There is no automatic cross-provider resend. Confirm the configured Sendblue shared-secret header against a real callback; never disable webhook authentication to make setup work.

Worker interruptions and ambiguous remote results stop in `needs_review`. No retry button is provided: an operator must reconcile the provider record first. Calendar writes use a deterministic event ID; Gmail sends use a deterministic Message-ID but Gmail does not guarantee deduplication by that header. The app therefore never automatically repeats a Gmail send after an uncertain result. A provider receipt means accepted, not inbox arrival.

## Local setup

Use Python 3.12+, Node 22, and pnpm 11.25.0. Run commands from this directory unless noted.

```sh
python3 -m venv .venv
.venv/bin/pip install -r api/requirements.txt
corepack enable
corepack prepare pnpm@11.25.0 --activate
pnpm --dir web install --frozen-lockfile
pnpm --dir web build
```

Run the non-live preview (one terminal per process):

```sh
cd api
ASSISTANT_DEMO=true ASSISTANT_PUBLIC_URL=http://127.0.0.1:8097 ../.venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8097
```

```sh
cd api
ASSISTANT_DEMO=true ASSISTANT_PUBLIC_URL=http://127.0.0.1:8097 ../.venv/bin/python -m app.worker
```

Open `http://127.0.0.1:8097` and select **Open local preview**. Preview data stays in `api/.runtime/assistant.db`. The preview session has owner controls solely for testing this local workspace. Demo mode is forbidden in production and refuses to start with live provider credentials.

For frontend development, run the API on port 8098 and `pnpm --dir web dev` on port 8097; keep `ASSISTANT_PUBLIC_URL=http://127.0.0.1:8097` for both processes. In this checkout verification reused existing ignored Python/Node dependency installations; those are conveniences, not runtime coupling. A clean installation uses this app's requirements and lockfile.

## Production preparation (not yet executed)

1. Create dedicated service accounts/keys, a dedicated domain, and a separate VM. Copy `.env.example` to `.env`. Generate a database password and a Fernet key, and configure the same secrets on API and worker. The app does not auto-load `.env` outside Compose; export only this app's variables when running locally. Never point it at TRB's database.
2. Set `ASSISTANT_ENVIRONMENT=production`, a real HTTPS public URL, and `postgresql+asyncpg://...`. Keep the database private to the Compose network. Review provider limits and pricing before funding accounts.
3. Start the application with `docker compose up -d --build`. Create its first owner with `docker compose exec api python -m app.cli create-owner --email OWNER_EMAIL --name OWNER_NAME`. Password entry is interactive; it never appears in shell arguments or logs. Initial tables are created idempotently at startup for this first schema. Future schema changes need versioned migrations before deployment.
4. Configure Twilio inbound and status callbacks at `/api/webhooks/twilio/inbound` and `/api/webhooks/twilio/status`. Signature validation uses the exact configured public URL, not untrusted proxy headers. Set `ASSISTANT_SMS_REGISTERED=true` only after the actual registration has been approved.
5. Configure authenticated Sendblue receive and outbound webhooks at `/api/webhooks/sendblue/inbound` and `/api/webhooks/sendblue/status`; use a strong independent shared secret. Verify the actual number, header, callback shape, and sandbox contacts before enabling testers.
6. Verify the model using `docker compose exec api python -m app.cli verify-model`. It performs a read-only model-access check; set `ASSISTANT_OPENAI_VERIFIED=true` only after it passes. Separately exercise function calls, usage reporting, and sources with a small test request. No alternative model is selected automatically.
7. Create a separate Google Web OAuth client. Enable Gmail and Calendar APIs. Register exactly `PUBLIC_URL/api/google/callback`; use `gmail.send` and `calendar.events.owned`, requested incrementally per connection. Add invited test users to the OAuth test audience. Plan for Google verification and testing-mode refresh-token expiry. This does not request inbox-reading scopes. Reconnecting is the recovery path after revocation.
8. Configure encrypted off-server backups and test restore into a separate database. Keep the encryption key and database credentials in a secret manager, separate from backups. Retain daily backups for seven days. Document provider retention independently; local disconnection removes stored tokens but is not a claim that provider records are deleted. Set the backup readiness flag only after restore succeeds.
9. Review the acceptance checklist below with the owner, then five testers, then up to 25. The owner may allow ten contacts for iMessage; all others use SMS. Leave voice, purchases, inbox reading, browser automation, group chats, and payments disabled.

## Budgets and operational checks

Monthly allowances from the PDF: hosting $12, backups $5, number/campaign $12, SMS usage $30, AI/search $15, reserve $15; total target $89 before taxes and one-time registration/domain expenses.

The implementation reserves conservatively at $0.015 per SMS segment including carrier allowance, 100 segments per user, and 2,000 globally. Inbound messages count even after the cap because they already incurred a provider charge. Outgoing SMS is limited to two segments with GSM extension and UTF-16 counting. Real carrier fees may differ; treat the SMS cost display as an estimate and reconcile provider bills. The $100 target is not a guaranteed provider-side ceiling. Reservations are retained after uncertain sends.

AI reservations are $0.05 per round against a $15 shared monthly cap. Returned usage is reconciled against the documented short-context Luna token rates and web-search cost; missing or unexpected usage keeps the conservative reservation. Pricing assumptions are in `worker.py`; review before enabling paid traffic. Dollar/segment counters update in one database transaction to prevent concurrent spending of the same allowance. Web requests are capped per user as well. A new month creates new allowance rows.

Before broadening the beta, add provider billing alerts and request/queue/worker monitoring to the actual deployment, review measured usage, and configure operational reconciliation. The current portal exposes usage and readiness; automatic 70%/90% cost notifications and provider-price reconciliation are follow-up work. It does not promise hands-free production operations.

## Verification

```sh
cd api
../.venv/bin/python -m pip install -r requirements-dev.txt
../.venv/bin/python -m pytest -q
```

Build the portal with `pnpm --dir web build` from `assistant/`.

Required staging scenarios: concurrent PostgreSQL budget reservations and invite/allowlist limits; signed real-device inbound callbacks; duplicate and out-of-order delivery events; cross-user access; paused consent; expired/changed/replayed approvals; revoked OAuth grants; worker restart during a send; time-zone/daylight-saving boundaries; quota exhaustion; encrypted backup restore; and a known low-cost AI tool call. Never treat a configuration flag as proof those checks passed.

Official references: [Sendblue messaging](https://docs.sendblue.com/getting-started/sending-messages/), [Sendblue webhooks](https://docs.sendblue.com/getting-started/webhooks/), [Twilio webhook security](https://www.twilio.com/docs/usage/webhooks/webhooks-security), [OpenAI function calling](https://developers.openai.com/api/docs/guides/function-calling), [Google web OAuth](https://developers.google.com/identity/protocols/oauth2/web-server), [Gmail scopes](https://developers.google.com/workspace/gmail/api/auth/scopes), [Calendar scopes](https://developers.google.com/workspace/calendar/api/auth).
