# CRM integration connection map

For the AI sales agent, follow [gemini-sales-agent.md](gemini-sales-agent.md).

This map distinguishes endpoints that exist from provider surfaces that are
only planned. Do not register a callback URL until its row says **implemented**
and the deployed route passes its signature and tenant-isolation tests.

## Service map

| Service | Launch need | Current repository status | Credential owner |
|---|---|---|---|
| PostgreSQL, Redis, Temporal | Required | Local topology and production configuration implemented | CRM platform |
| S3-compatible storage | Required before customer files/exports | Local private storage topology implemented | CRM platform |
| OpenSearch, ClickHouse | Required for full search/analytics launch | Local topology present; complete projections are future | CRM platform |
| Stripe Billing | Required for paid plans | Subscription/Checkout/Portal/admin slice implemented; requires catalog and secrets | CRM platform |
| Stripe Connect | Required for workspace commerce and agency payment routing | Accounts v2 design selected; onboarding and money movement are not yet active | CRM platform plus each workspace |
| Resend | Required before real verification/recovery email | Outbound adapter plus signed, deduplicated public event receipt implemented; account-email worker wiring is still gated | CRM platform/sending domain |
| Twilio | Optional paid SMS/voice channel | SMS adapter plus signed, subaccount-mapped, deduplicated public callback receipt implemented; provisioning and inbound normalization remain gated | Dedicated workspace subaccount |
| Google | Optional calendar/mail connection | Product contract only; OAuth, sync, token persistence, and UI are not implemented | User/workspace connection |
| Microsoft | Optional calendar/mail connection | Product contract only; OAuth, sync, token persistence, and UI are not implemented | User/workspace connection |
| Meta | Optional WhatsApp/Facebook/Instagram channels | Product contract only; app review, OAuth, webhooks, and messaging adapter are not implemented | CRM Meta app plus workspace assets |
| Google Gemini | Optional AI sales agent | Server-side structured generation, workspace policy, consent checks, audit history, and UI implemented; requires a restricted CRM Gemini key | CRM platform |

## Public URLs

The canonical base is `https://therecordbase.com`. Custom CRM domains must not
be added to provider allowlists until strict host-to-tenant routing is complete.

| Provider | Public callback or webhook | Status |
|---|---|---|
| Stripe Billing | `https://therecordbase.com/api/crm/v1/billing/webhooks/stripe` | Implemented; configure separate test/staging/live signing secrets |
| Twilio messaging | `https://therecordbase.com/api/crm/v1/webhooks/twilio` | Implemented; register only after the subaccount SID/token registry and deployed HTTPS signature test pass |
| Resend | `https://therecordbase.com/api/crm/v1/webhooks/resend` | Implemented; register only after the endpoint secret is installed and a signed test event is stored |
| Google OAuth/calendar/Gmail | Not assigned | OAuth callback and notification receiver are not implemented |
| Microsoft OAuth/Graph | Not assigned | OAuth callback and change-notification receiver are not implemented |
| Meta OAuth/messaging | Not assigned | OAuth callback, verification challenge, and event receiver are not implemented |

When a future route is implemented, add its exact deployed HTTPS URL to this
table, provider dashboards, automated contract tests, and the host-isolation
suite in the same change. Google Gmail notifications may also require a
Google-managed Pub/Sub topic; a guessed HTTP callback is not a substitute.

## Secret locations

- Local platform secrets live only in ignored `crm/infra/.env` with mode
  `0600`. `ops/crm/init-local-env.sh` creates the non-provider secrets.
- Production platform secrets live in the CRM secret manager or
  `/etc/therecordbase/crm.env` owned by `root:root` with mode `0600`.
- The Alembic schema-owner URL stays separately in
  `/etc/therecordbase/crm-migrate.env`; application services never receive it.
- Stripe's platform key and webhook secret are global CRM platform secrets.
  Test, staging, and live use different values.
- `CRM_STRIPE_ENTERPRISE_SALES_URL` is a non-secret HTTPS destination. The
  production deploy passes only that one CRM environment value to Vite as
  `VITE_CRM_ENTERPRISE_SALES_URL`; no Stripe credential or catalog ID is made
  available to the web build.
- Workspace/provider credentials and OAuth refresh tokens belong in the CRM
  secret manager. `integration_connections.secret_reference` stores only an
  opaque pointer; status responses never return that pointer or a credential.
- `CRM_TWILIO_WEBHOOK_ACCOUNTS_JSON` is a temporary secret-manager-rendered
  registry for signature verification. It maps each isolated subaccount SID to
  its auth token and workspace ID. Never place it in the browser or commit it.
- Browser bundles may contain provider-published public identifiers only when a
  client-side SDK requires them. API keys, app secrets, refresh tokens, Twilio
  auth/API-key secrets, Resend keys, Meta app secrets, and webhook secrets never
  enter Vite variables or browser responses.

## Provider-specific setup order

### Stripe

Follow [`stripe-setup.md`](stripe-setup.md). Create the isolated catalog,
restricted key, Customer Portal configuration, and webhook in test mode first.
CRM subscription requests use the platform account; future workspace commerce
uses the separate Accounts v2 direct-charge model in
[`stripe-connect-recommendation.md`](stripe-connect-recommendation.md).

### Resend

The adapter needs a CRM-only restricted API key and verified from
address/domain. Configure `CRM_RESEND_WEBHOOK_SECRET`, then register
`/api/crm/v1/webhooks/resend`. The handler verifies the raw request with Svix,
deduplicates by `svix-id`, and stores only event metadata plus a SHA-256 payload
digest. Do not enable real account emails until the worker records dispatch
outcomes and suppression/delivery tests pass.

### Twilio

The SMS adapter expects a workspace-specific Account SID, API Key SID and
secret, and exactly one Messaging Service SID or sending number. Managed
production workspaces use separate Twilio subaccounts and purpose-specific
Messaging Services. Add every callback-auth Account SID, auth token, and exact
workspace ID to the secret registry, set `CRM_TWILIO_PUBLIC_BASE_URL` to the
externally visible origin, then register `/api/crm/v1/webhooks/twilio`. The
handler rejects unknown accounts or invalid signatures and stores no message
body.

### Google and Microsoft

Create separate OAuth applications for local/staging/production only when the
callback routes exist. The later integration must use OAuth state/PKCE where
supported, encrypted refresh tokens, least scopes, incremental calendar/mail
sync, watch renewal, disconnect/revocation, and reconciliation. There is no
working OAuth connection UI in this alpha.

### Meta

Create the CRM Meta business app and request only the products/scopes actually
implemented. Business verification, app review, phone/page/account selection,
template approval, webhook verification, and workspace consent controls must
all pass before enabling a channel. There is no working Meta connection UI in
this alpha.

## Local to production sequence

1. Start the isolated local stack and confirm the API/database boundary.
2. Connect only Stripe test/Sandbox resources; run Checkout, Portal, webhook,
   idempotency, replay, and owner-access tests.
3. Wire Resend and Twilio to sandbox/test resources after their public webhook
   routers and durable workers land. Never test real outbound messages against
   an unapproved destination.
4. Deploy to a non-production CRM host/account with separate secrets. Confirm
   provider redirects return only to the exact registered host and no callback
   can cross workspaces.
5. Complete provider/business approvals, security review, production runbooks,
   reconciliation, spend caps, and alerting.
6. Create fresh production credentials and callback registrations. Never copy
   local/test keys, signing secrets, customer IDs, Price IDs, connected account
   IDs, or OAuth tokens into production.
7. Enable each integration behind its own feature flag and small canary, verify
   its ledger/health, then expand availability.

## Health and verification

```bash
curl -fsS http://127.0.0.1:8010/api/crm/v1/health
curl -fsS https://therecordbase.com/api/crm/v1/health
```

The process readiness endpoint proves the API/database path. The authenticated
workspace endpoint below reports platform configuration separately from actual
workspace connection state; it never treats configured credentials as proof
that onboarding or provider approval succeeded.

```bash
curl -fsS --cookie CRM_SESSION_COOKIES \
  https://therecordbase.com/api/crm/v1/workspaces/WORKSPACE_UUID/integrations
```

For Stripe, also run `ops/crm/check-stripe-config.sh`, a test Checkout, a signed
test webhook, and an authenticated platform-owner overview read. For Resend and
Twilio, send a signed test event and confirm a deduplicated receipt. Google,
Microsoft, Meta, and Stripe Connect remain setup-only/foundation states until
their onboarding callbacks, token lifecycle, provider health polling, and
end-to-end tests land.

Provider health must eventually report environment, connection owner, last
success, last verified event, capability/approval state, and a sanitized error;
it must never return credentials or raw tokens.
