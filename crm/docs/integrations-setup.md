# CRM integration connection map

For the AI sales agent, follow [gemini-sales-agent.md](gemini-sales-agent.md).

This map distinguishes endpoints that exist from provider surfaces that are
only planned. Do not register a callback URL until its row says **implemented**
and the deployed route passes its signature and tenant-isolation tests.
Provider requirements and links in this guide were reviewed against official
documentation on 2026-07-28; recheck them before each provider launch because
approval rules, scopes, API versions, and subscription lifetimes can change.

## Service map

| Service | Launch need | Current repository status | Credential owner |
|---|---|---|---|
| PostgreSQL, Redis, Temporal | Required | Local topology and production configuration implemented | CRM platform |
| S3-compatible storage | Required before customer files/exports | Local private storage topology implemented | CRM platform |
| OpenSearch, ClickHouse | Required for full search/analytics launch | Local topology present; complete projections are future | CRM platform |
| Stripe Billing | Required for paid plans | Subscription/Checkout/Portal/admin slice implemented; requires catalog and secrets | CRM platform |
| Stripe Connect | Required for workspace commerce and agency payment routing | Accounts v2 design selected; onboarding and money movement are not yet active | CRM platform plus each workspace |
| Resend | Required before real verification/recovery email | Workspace credential entry, one-message verification, outbound adapter, and signed/deduplicated public event receipt implemented; campaigns, customer-send worker wiring, and inbound routing remain gated | CRM platform or workspace sending domain |
| Twilio | Optional paid SMS/voice channel | Workspace credential entry, read-only Messaging Service verification, SMS adapter, and signed/subaccount-mapped/deduplicated public callback receipt implemented; customer-send worker wiring, provisioning, inbound normalization, and voice remain gated | Dedicated workspace subaccount |
| Google | Optional calendar/mail connection | OAuth, encrypted offline tokens, writable-calendar selection, free/busy blocking, and idempotent outbound booking events/invites are implemented; inbound event sync and Gmail are not | User/workspace connection |
| Microsoft | Optional calendar/mail connection | Product contract only; OAuth, sync, token persistence, and UI are not implemented | User/workspace connection |
| Meta | Optional WhatsApp/Facebook/Instagram channels | Product contract only; app review, OAuth, webhooks, and messaging adapter are not implemented | CRM Meta app plus workspace assets |
| Google Gemini | Optional AI sales agent | Encrypted workspace credential entry, read-only model verification, server-side structured generation, workspace policy, consent checks, audit history, and UI implemented; a CRM-only platform key is used only when no workspace BYO connection is selected | CRM platform or workspace |

## Public URLs

The canonical base is `https://therecordbase.com`. Custom CRM domains must not
be added to provider allowlists until strict host-to-tenant routing is complete.

| Provider | Public callback or webhook | Status |
|---|---|---|
| Stripe Billing | `https://therecordbase.com/api/crm/v1/billing/webhooks/stripe` | Implemented; configure separate test/staging/live signing secrets |
| Twilio messaging | `https://therecordbase.com/api/crm/v1/webhooks/twilio` | Implemented; register only after the subaccount SID/token registry and deployed HTTPS signature test pass |
| Resend | `https://therecordbase.com/api/crm/v1/webhooks/resend` | Implemented; register only after the endpoint secret is installed and a signed test event is stored |
| Google OAuth | `https://therecordbase.com/api/crm/v1/integrations/google/callback` | Implemented OAuth callback; this is not a Calendar or Gmail notification receiver |
| Google Calendar/Gmail notifications | Not assigned | Outbound booking does not need a callback. Calendar push/watch, inbound event sync, and Gmail watch/receiver remain unimplemented |
| Microsoft OAuth/Graph | Not assigned | OAuth callback and change-notification receiver are not implemented |
| Meta OAuth/messaging | Not assigned | OAuth callback, verification challenge, and event receiver are not implemented |

When a future route is implemented, add its exact deployed HTTPS URL to this
table, provider dashboards, automated contract tests, and the host-isolation
suite in the same change. Google Gmail notifications may also require a
Google-managed Pub/Sub topic; a guessed HTTP callback is not a substitute.

## Secret locations

- Local platform secrets live only in ignored `crm/infra/.env` with mode
  `0600`. `ops/crm/init-local-env.sh` creates the non-provider secrets.
- Production API secrets live in `/etc/therecordbase/crm-api.env`; scheduling
  worker secrets live in `/etc/therecordbase/crm-worker.env`. Both are owned by
  `root:root` with mode `0600`, and neither process receives the other's
  database URL. Stripe/Gemini and API signing keys never enter the worker file.
- The Alembic schema-owner URL stays separately in
  `/etc/therecordbase/crm-migrate.env`; application services never receive it.
- Raw PostgreSQL role-provisioning values stay in root-only
  `/etc/therecordbase/crm-roles.env`. Deployment loads that file only for the
  pre/post-migration role script and unsets it before service startup.
- Stripe's platform key and webhook secret are global CRM platform secrets.
  Test, staging, and live use different values.
- `CRM_INTEGRATION_ENCRYPTION_KEY` is the CRM-only Fernet key for Google OAuth
  access and refresh tokens. Generate a different key for each environment,
  store its recovery copy separately from database backups, and never reuse a
  TRB key. A database restore also requires the matching key. Do not rotate it
  without a Google-token re-encryption migration or controlled reconnect;
  otherwise existing Google connections become unreadable.
- `CRM_WORKSPACE_CREDENTIAL_ENCRYPTION_KEY` is a second, independent CRM-only
  Fernet master key for workspace-entered Twilio, Resend, and Gemini bundles.
  It must never equal the Google OAuth key or any signing key. Give it an active
  identifier in `CRM_WORKSPACE_CREDENTIAL_ENCRYPTION_KEY_ID`; retain old,
  decrypt-only keys temporarily in
  `CRM_WORKSPACE_CREDENTIAL_PREVIOUS_KEYS_JSON` during rotation. Install these
  values only in the CRM API secret environment, never the scheduling worker,
  browser build, or any TRB process.
- `CRM_STRIPE_ENTERPRISE_SALES_URL` is a non-secret HTTPS destination. The
  production deploy passes only that one CRM environment value to Vite as
  `VITE_CRM_ENTERPRISE_SALES_URL`; no Stripe credential or catalog ID is made
  available to the web build.
- Workspace/provider credentials use authenticated, tenant-bound ciphertext in
  the `integration_credentials` table. The authenticated encrypted payload binds the
  provider, workspace, and connection so ciphertext cannot be moved to another
  tenant or provider. `integration_connections` retains only non-secret status,
  configured-field names, masked account hints, and an opaque `dbenc://`
  reference. API responses and audit events never return credential values,
  ciphertext, or the reference.
- `CRM_TWILIO_WEBHOOK_ACCOUNTS_JSON` is a temporary secret-manager-rendered
  registry for signature verification. It maps each isolated subaccount SID to
  its auth token and workspace ID. Never place it in the browser or commit it.
- Browser bundles may contain provider-published public identifiers only when a
  client-side SDK requires them. API keys, app secrets, refresh tokens, Twilio
  auth/API-key secrets, Resend keys, Meta app secrets, and webhook secrets never
  enter Vite variables or browser responses.

## Workspace-entered credentials

Twilio, Resend, and Gemini are the only providers that accept workspace-entered
credentials in this release. A member must have the dedicated
`integrations.credentials.write` permission; the built-in organization owner,
organization admin, and workspace admin roles have it. Do not collect raw
Google OAuth tokens, Stripe keys, Microsoft secrets, Meta secrets, or storage
credentials in this form.

1. Sign in to the CRM, select the correct workspace, and open **Integrations**.
2. Select **Twilio**, **Resend**, or **Google Gemini** and expand **Workspace
   credential vault**.
3. Complete every required field. A replacement is a complete new bundle; the
   CRM never pre-fills or reuses an existing value.
4. Select **Verify & encrypt**. The CRM verifies the submitted bundle with the
   provider before replacing the previous encrypted bundle. A failed check does
   not replace a working stored credential.
5. Use **Test connection** later to verify the stored bundle without entering it
   again. Resend instead requires a fresh test-recipient address and clearly
   labels the action **Send one test email**.
6. Use **Remove encrypted credentials** to delete the stored bundle and disable
   the workspace connection.

The form uses authenticated CRM API calls over HTTPS. Secret inputs use password
controls, are cleared when submitted or when the provider/workspace view is
left, and are never redisplayed. The response exposes only configuration state,
a masked account hint, configured field names, sanitized provider error codes,
and last-check time. Save, test, and delete requests are idempotency-protected.
The master key is not stored in PostgreSQL, so a database-only compromise does
not reveal provider keys; keep the matching master-key recovery copy because a
database restore cannot decrypt credentials without it.

### Workspace credential master key

Generate a fresh key for each environment on a trusted administrative machine:

```bash
python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

For an initial deployment, put the output only in the root-owned CRM API secret
file or secret manager:

```dotenv
CRM_WORKSPACE_CREDENTIAL_ENCRYPTION_KEY=PASTE_GENERATED_FERNET_KEY
CRM_WORKSPACE_CREDENTIAL_ENCRYPTION_KEY_ID=v1
CRM_WORKSPACE_CREDENTIAL_PREVIOUS_KEYS_JSON={}
```

Use a neutral key identifier, not a secret. To rotate without losing stored
connections:

1. Back up the old master key in the approved recovery store.
2. Generate a new Fernet key, change the active ID (for example, `v1` to `v2`),
   and set the new value as `CRM_WORKSPACE_CREDENTIAL_ENCRYPTION_KEY`.
3. Add the old ID and key to the decrypt-only JSON registry, for example
   `CRM_WORKSPACE_CREDENTIAL_PREVIOUS_KEYS_JSON='{"v1":"OLD_FERNET_KEY"}'`.
4. Deploy the CRM API. Existing bundles remain readable through the old key;
   successfully testing an existing connection re-encrypts it with the active
   key, and replacing a bundle writes it with the active key immediately.
5. In a protected operations shell, load `crm-api.env` and `crm-migrate.env`
   without enabling shell tracing. Run the read-only inventory, then the
   explicitly confirmed batch rotation with the schema-owner database URL:

   ```bash
   python -m crm.api.credential_rotation
   python -m crm.api.credential_rotation --apply --confirm ROTATE_WORKSPACE_CREDENTIALS
   python -m crm.api.credential_rotation
   ```

   Before scanning, the command verifies that the connection is PostgreSQL and
   that its current role owns `integration_credentials` without forced RLS, or
   has an explicitly approved RLS-bypass capability. It refuses API/worker
   roles so tenant RLS cannot hide rows and create a false safe-to-retire
   result.

6. Remove the old key from the JSON registry only when the final command says
   `"safe_to_retire_previous_keys": true`, `"remaining_old_rows": 0`, and
   has no failures. The command reports only counts, provider names, key IDs,
   and sanitized failure codes; it never prints ciphertext or credential values.

Never remove an old key merely because the deployment succeeded. Rows that
still carry its version would become unreadable. Never put either workspace
master key into `crm-worker.env`: Google scheduling uses the separate
`CRM_INTEGRATION_ENCRYPTION_KEY` and does not need access to workspace Twilio,
Resend, or Gemini bundles.

Credential save/test calls also pass through a Redis-backed provider guard with
provider-global, workspace, user, and hashed Resend-recipient buckets. Configure
`CRM_PROVIDER_CREDENTIAL_GLOBAL_LIMIT_PER_MINUTE`,
`CRM_PROVIDER_CREDENTIAL_WORKSPACE_LIMIT_PER_HOUR`,
`CRM_PROVIDER_CREDENTIAL_USER_LIMIT_PER_HOUR`, and
`CRM_PROVIDER_CREDENTIAL_RECIPIENT_LIMIT_PER_DAY` conservatively. Normal calls
use only the percentage left after
`CRM_PROVIDER_CREDENTIAL_RECOVERY_RESERVE_PERCENT`; a provider rate-limit
response opens a short shared cooldown. Production fails closed if Redis is
unavailable. No raw email address, workspace ID, or user ID is stored in a
quota key.

## Provider-specific setup order

### Stripe

Follow [`stripe-setup.md`](stripe-setup.md). Create the isolated catalog,
restricted key, Customer Portal configuration, and webhook in test mode first.
The restricted key, webhook signing secret, and Product/Price IDs are
platform-owned deployment secrets; workspace users do not paste Stripe secrets
into the Integrations page. Customers start subscription Checkout and open the
Customer Portal from CRM billing, and Stripe hosts the payment-method and
billing-detail collection screens.

CRM subscription requests use the platform account; future workspace commerce
uses the separate Accounts v2 direct-charge model in
[`stripe-connect-recommendation.md`](stripe-connect-recommendation.md). Accounts
v2 development uses a Stripe Sandbox. It creates platform-controlled Accounts
and uses Stripe-hosted Account Links or embedded onboarding; it does not use a
Connect OAuth `client_id`. Keep `CRM_STRIPE_CONNECT_CLIENT_ID` empty unless a
separate, reviewed legacy OAuth flow is intentionally introduced. Stripe
Connect onboarding and workspace money movement are not active in this alpha;
do not present the design or setup card as a working connected-account flow.

### Resend

For a workspace-owned connection, create a **Sending access** API key restricted
to that workspace's verified domain. In **Integrations -> Resend**, enter:

- **Sending API key**: the domain-restricted `re_...` key;
- **Verified From address**: an address on the verified domain, optionally with
  a display name such as `Sales <sales@example.com>`;
- **Test recipient**: an address controlled by the person performing the test.

**Verify & encrypt** performs one real, clearly labeled test send before storing
the credential bundle. The test address is used only for that request and is
not included in the encrypted bundle or retained by the CRM. Retesting an
existing connection also requires a new test recipient and sends exactly one
message. This proves controlled sending with the supplied key and From address;
it does not enable customer campaigns, account mail, inbound routing, or a
general workspace send worker.

For CRM platform account email, use a separate CRM-only **Sending access** API
key restricted to the verified platform sending domain in
`CRM_RESEND_API_KEY`. Verify SPF and DKIM, add DMARC, and prefer a dedicated
subdomain so CRM mail has an isolated sending reputation. Quote a display-name
address in shell-compatible environment files, for example
`CRM_RESEND_FROM_ADDRESS='CRM <crm@example.com>'`.

Configure `CRM_RESEND_WEBHOOK_SECRET`, then register
`/api/crm/v1/webhooks/resend`. The handler verifies the untouched body with the
`svix-id`, `svix-timestamp`, and `svix-signature` headers, deduplicates by
`svix-id`, and stores only event metadata plus a SHA-256 payload digest. Resend
delivery is at least once and not ordered, so downstream state must use event
timestamps and idempotent transitions.

The current public callback uses the platform
`CRM_RESEND_WEBHOOK_SECRET`. The workspace form intentionally does not collect a
webhook secret until tenant-aware event routing exists. Registering the platform
callback does not automatically activate workspace event routing.

Inbound email is a separate future capability. It requires a receiving domain
or subdomain with Resend's MX record. An `email.received` webhook contains
metadata, not the body or attachment bytes; a worker must retrieve those with
the Receiving API. That retrieval requires a separate Full access server key,
not the Sending access key above. Do not add that broader key until the inbound
worker, malware scanning, retention, and tenant-routing tests exist.

### Twilio

In **Integrations -> Twilio**, enter a workspace-specific **Account SID**, **API
Key SID**, **API Key secret**, and one purpose-specific **Messaging Service
SID**. The credential check authenticates with the API key,
reads that exact Messaging Service, and rejects the bundle unless Twilio returns
the submitted service SID under the submitted account SID. It does not send an
SMS, change the Messaging Service, provision a number, or configure callbacks.

Managed production workspaces should use separate Twilio subaccounts and
purpose-specific Messaging Services. Keep each subaccount's Auth Token only for
Twilio request-signature verification in the platform operator's secret
registry; the workspace form does not collect it. A successful read-only credential check
does not activate customer messaging: the outbound worker, sender approval,
consent enforcement, and end-to-end delivery acceptance gates remain pending.

For US application-to-person traffic, complete the ISV's Primary Customer
Profile and each customer's Secondary Customer Profile, Brand, and Campaign.
Map each customer to its own subaccount and each messaging purpose to its own
Messaging Service. Do not send until the sender type and campaign are approved,
the disclosed opt-in flow is captured, and opt-out/help behavior is tested.

Add every callback-auth Account SID, auth token, and exact workspace ID to the
secret registry, set `CRM_TWILIO_PUBLIC_BASE_URL` to the exact externally
visible HTTPS origin used by Twilio, then register
`/api/crm/v1/webhooks/twilio`. Twilio signs the full external URL and all form
parameters with `X-Twilio-Signature`; proxy host/scheme rewriting must not
change the URL used for validation. The handler rejects unknown accounts or
invalid signatures and stores no message body.

The workspace credential form does not currently rewrite
`CRM_TWILIO_WEBHOOK_ACCOUNTS_JSON`. Until the registry is replaced by a
reviewed tenant-aware secret lookup, an operator must add and deploy the exact
callback mapping separately before Twilio webhooks can be accepted.

Programmable Voice is not implemented by the current SMS adapter. Before it is
enabled, add and test separate inbound TwiML, call-status, and recording-status
callbacks; document legally required call-recording consent; protect or
customer-key-encrypt recording media; and define retention/deletion. Do not
claim emergency calling support until addresses, eligible numbers, caller ID,
return-call webhooks, and the provider's non-emergency test flow are configured.

### Google Calendar and Gmail

The scheduling connector implements Google's web-server authorization-code
flow, one-time `state` plus PKCE, encrypted offline tokens, writable-calendar
selection, provider free/busy checks, deterministic booking-event creation,
guest invitations, health testing, revocation, and disconnect. Provider calls
run in durable CRM Temporal activities under the separate `crm_worker` database
role; the anonymous booking request never reads or decrypts OAuth credentials.
The OAuth client ID and secret are platform deployment configuration. Workspace
admins select **Connect Google** and complete Google's hosted consent flow; they
never paste a Google client secret, access token, or refresh token into the CRM.
Create separate CRM-only OAuth web applications for local/staging/production
and register these exact redirect URIs as applicable:

- local: `http://localhost:8010/api/crm/v1/integrations/google/callback`;
- production: `https://therecordbase.com/api/crm/v1/integrations/google/callback`.

Generate the Google OAuth encryption key once per environment:

```bash
python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

Store its output as `CRM_INTEGRATION_ENCRYPTION_KEY`, then set
`CRM_GOOGLE_CLIENT_ID`, `CRM_GOOGLE_CLIENT_SECRET`, and the matching exact
`CRM_GOOGLE_REDIRECT_URL`. This key is separate from
`CRM_WORKSPACE_CREDENTIAL_ENCRYPTION_KEY`; never use one Fernet key for both
purposes. Put the Google OAuth values in `crm-api.env` and the OAuth encryption
key in the API and scheduling-worker secret files only where the implemented
Google activities require it. The workspace-credential master key stays out of
the worker file. Put Temporal and `CRM_WORKER_DATABASE_URL` in `crm-worker.env`
using the distinct non-owner PostgreSQL role named exactly `crm_worker`. The API
must independently use the exact non-owner `crm_runtime` login; only the
migration environment may contain the schema-owner DSN. Install the PostgreSQL connection and protected
`CRM_API_POSTGRES_PASSWORD`/`CRM_WORKER_POSTGRES_PASSWORD` values in root-only
`crm-roles.env`. Deployment runs `provision-runtime-roles.sh` before and after
Alembic and unsets those values before verification or service startup. The
migration grants only lookup reads, column-scoped calendar health updates, and
the appointment/credential/connection/outbox updates required by activities;
it fails instead of silently advancing if the role is missing. Never reuse TRB database or
Google credentials. Restart the API and worker, then confirm Google reports
`platform_configured: true` and the connection capabilities report
`freebusy_read`, `event_write`, and `scheduling_worker` as true. The worker
publishes a short-lived Redis heartbeat only after it connects to Temporal, and
the API/deploy health check fails while that heartbeat is missing. Keep the
current plaintext Temporal client on a private, access-controlled network; add
Temporal TLS/client authentication before using any public or untrusted path.

The OAuth consent screen must approve these scopes:

- `openid` and `email` for connection identity;
- `calendar.calendarlist.readonly` for the destination picker;
- `calendar.events` for events on selected writable calendars;
- `calendar.freebusy` for conflict checks.

Older read-only grants must use Connect Google again to approve the new
scheduling scopes. A reconnect may repair the same Google account, but changing
to a different Google account requires **Disconnect Google** first. Google token
revocation is grant-wide for the associated user/project, so attempting to
revoke an old same-account token after reconnecting would also invalidate the
fresh token; the callback instead rejects silent account replacement. An
authenticated member with `integrations.credentials.write` can manage the
Google grant. Calendar creation separately requires `calendars.write`:

| Action | API route | Requirement |
|---|---|---|
| Begin connection | `POST /api/crm/v1/workspaces/{workspace_id}/integrations/google/authorize` | Requires `integrations.credentials.write`; open the returned Google authorization URL in the same user's browser |
| OAuth return | `GET /api/crm/v1/integrations/google/callback` | Google invokes this exact registered URI; the one-time state binds it to the initiating workspace/member |
| Health test | `POST /api/crm/v1/workspaces/{workspace_id}/integrations/google/test` | Requires `integrations.credentials.write`; refreshes the token and lists destination calendars with their access roles |
| Create mapped calendar | `POST /api/crm/v1/workspaces/{workspace_id}/calendars` | Requires `Idempotency-Key`; send `provider: "google"` and a Google calendar ID returned by the health test; the API revalidates owner/writer access and replays an identical retry without creating a suffixed duplicate |
| Read public slots | `GET /api/crm/v1/public/booking/{workspace_slug}/{calendar_slug}/slots?date=YYYY-MM-DD` | Both route identifiers must resolve to the same tenant; the call is rate-limited, limited to the next 90 days, and fails closed if Google free/busy cannot be merged with CRM appointments |
| Book | `POST /api/crm/v1/public/booking/{workspace_slug}/{calendar_slug}/bookings` | Requires `Idempotency-Key`; returns `provider_sync_status` and never claims an invite was sent until Google confirms it |
| Poll booking confirmation | `GET /api/crm/v1/public/booking/{workspace_slug}/{calendar_slug}/bookings/{appointment_id}` | Requires the same original `Idempotency-Key`; returns only that tenant-bound booking's minimal status so a slow durable write can become synced, conflict, or action-needed without a false “booked” screen |
| Disconnect | `DELETE /api/crm/v1/workspaces/{workspace_id}/integrations/google` | Requires `integrations.credentials.write` and a unique `Idempotency-Key`; local scheduling access is disabled immediately, then the server revokes Google credentials and removes the stored connection |

If Google's remote revocation is temporarily unavailable, the CRM keeps local
access disabled and reports cleanup pending instead of silently reconnecting.
Use **Retry Google revocation** until cleanup succeeds; the retained token is
for revocation recovery only and cannot be used for scheduling.

Each CRM appointment uses a deterministic Google event ID and a private
`crmAppointmentId` property. If insertion times out, the retry retrieves that
same ID and validates the private property before accepting it, preventing a
duplicate invite. The booking also captures immutable attendee email and
display-name snapshots on the appointment. Provider retries use only those
snapshots, so editing or soft-deleting the mutable contact cannot change the
recipient or orphan an event that Google already created. Scheduling and
failure-finalizer activities lock the appointment and outbox state transition,
so an exhausted retry cannot overwrite a concurrent successful sync. The
worker has no direct read grant on the contacts table. The activity rechecks
free/busy immediately before insertion;
an external conflict changes the appointment to `conflict` instead of silently
overbooking. Provider errors remain sanitized; retryable failures use bounded
backoff and move to `dead_letter`/`action_needed` after the hard attempt cap, so
a provider outage cannot retry or spend forever. A public app using these scopes needs the
applicable Google brand/scope verification, verified domains, and privacy
disclosures before production. OAuth projects left in Google's Testing state
can issue refresh tokens that expire after seven days.

Every physical Google HTTP request, including refreshes and provider retries,
passes through a Redis-backed project bucket shared by the API and workers.
Each workspace also has a smaller logical-operation bucket. Configure
`CRM_GOOGLE_PROJECT_REQUEST_LIMIT_PER_MINUTE` and
`CRM_GOOGLE_WORKSPACE_REQUEST_LIMIT_PER_MINUTE` at or below the current quotas
shown for the dedicated CRM Google Cloud project; the defaults are deliberately
conservative, not a claim about Google's account-specific allowance.
`CRM_GOOGLE_QUOTA_RECOVERY_RESERVE_PERCENT` keeps capacity for token refresh,
disconnect cleanup, and deterministic event reconciliation. A real Google 429
opens a short shared circuit breaker for normal traffic while recovery calls
remain bounded by the hard ceiling. If Redis is unavailable in production,
provider work fails closed rather than bypassing the guard.

Repository tests use provider fakes to cover adapter contracts, idempotent event
writes, and UI states. PostgreSQL CI applies migration `0009` with the exact
worker login and runs the runtime-role verifier. Automated Temporal retry,
dead-letter, heartbeat, and live-provider acceptance coverage is still a release
gate; no repository test proves a live Google tenant, production Temporal
cluster, DNS/consent verification, or provider approval.
Before enabling customers, complete one staging booking with a dedicated test
Google account and verify free/busy blocking, exactly one event, exactly one
guest invitation, heartbeat failure behavior, retry recovery, and disconnect.

Calendar push channels require a public HTTPS receiver with a valid
certificate. Persist the unique channel ID, opaque resource ID, non-sensitive
random channel token, owning workspace, and expiration. Validate those headers,
handle the initial `sync` notification, and treat every notification as a wakeup
hint: Calendar sends no message body, so fetch changes through the Calendar API
with the stored sync token. Handle an invalid sync token (`410 Gone`) with a
new full sync. Replace channels before expiration; Calendar channels do not
renew automatically and message numbers are not contiguous.

Inbound Calendar synchronization is still a separate launch gate. There is no
implemented reschedule, cancellation, `events.watch`, sync-token, `410`
recovery, or watch-renewal path yet, so externally moved/cancelled Google events
do not update CRM. Gmail push is not a direct Calendar-style callback. It requires a Google Cloud
Pub/Sub topic and subscription, with publisher access granted to
`gmail-api-push@system.gserviceaccount.com`. Renew each mailbox `watch` at least
every seven days (Google recommends daily), consume `historyId` with
`history.list`, and run reconciliation because notifications can be delayed or
dropped. For a push subscription, enable authenticated push and validate the
Google-signed OIDC token's signature, issuer, audience, expected service-account
email, and `email_verified` claim. A successful outbound scheduling test must
not be represented as inbound Calendar or Gmail synchronization.

### Microsoft 365

Create a separate Microsoft Entra app registration only when the callback and
notification routes exist. Use authorization code flow through MSAL, exact
redirect URIs, `state` and PKCE, and delegated least privilege. Request
`offline_access` only because background renewal needs a refresh token. Use
`Calendars.ReadWrite` only for calendars the signed-in user can access;
separately request `Mail.Read` or `Mail.ReadWrite` according to actual mailbox
mutations and `Mail.Send` only when sending is enabled.

Graph notification receivers must be public HTTPS. Return the URL-decoded
`validationToken` as `text/plain` within 10 seconds, validate the stored random
`clientState` on every event, durably queue valid notifications, and normally
return `200` or `202` within three seconds. Outlook message/event subscriptions
expire in under seven days, or under one day when resource data is included;
renew them early and implement lifecycle notifications. Use event/message delta
queries for initial sync, missed-event repair, replay handling, and the `410`
full-resync case. There is no working Microsoft OAuth or notification UI in
this alpha.

### Meta

Create the CRM Meta business app and request only the products and permissions
actually implemented. WhatsApp Cloud API needs a Meta business portfolio,
WhatsApp Business Account, business phone number, and normally
`whatsapp_business_management` plus `whatsapp_business_messaging`; subscribe
the WABA once rather than every phone number. Facebook Page messaging needs a
Page access token and `pages_messaging` plus `pages_manage_metadata` (and
`pages_read_engagement` when conversation reads require it). Instagram
messaging is only for professional accounts and its permission set depends on
the selected Instagram Login or Facebook Login flow; pin that choice in the
implementation instead of mixing scope families.

The future HTTPS webhook must answer the `hub.verify_token` challenge with
`hub.challenge`, verify the raw event payload's `X-Hub-Signature-256` HMAC with
`CRM_META_APP_SECRET`, return success within five seconds after durable queueing,
deduplicate retries, and order work using provider timestamps. Business
verification, Advanced Access/app review for non-role customers, asset
selection, WhatsApp template approval, and workspace consent controls must all
pass before enabling a channel. There is no working Meta connection UI in this
alpha.

### Google Gemini

Follow [`gemini-sales-agent.md`](gemini-sales-agent.md). Use a dedicated Google
AI Studio authorization key or an explicitly Gemini-restricted standard key,
keep it server-side, and restrict its source IPs where supported. A workspace
admin can enter a workspace-only key and approved model in **Integrations ->
Google Gemini**. The read-only check retrieves that exact model and accepts it
only when it advertises `generateContent`; it does not generate content or
consume a lead during verification. Once connected, that workspace credential
is pinned for sales-agent runs. An unhealthy BYO connection fails closed until
it is replaced or removed; it never silently shifts cost to the platform key.
Only when no BYO connection is selected may the CRM use its own
`CRM_GEMINI_API_KEY`. There is no TRB key, broker, environment variable,
database, or backend fallback.

The pinned `gemini-3.6-flash` model is stable as of this review. Do not add the
deprecated `temperature`, `top_p`, or `top_k` parameters to this model. Keep
structured output schema validation, semantic human review, the implemented
per-workspace daily run limit, and the workspace kill switch in place. A
current hard workspace budget is now required and enforced through a
pre-provider reservation plus an immutable reconciliation ledger entry. Its
configurable rates are conservative estimates, not provider invoice data, and
it is not a Google-side spend cap; provider quotas, billing alerts, an operator
budget-management surface, and statement reconciliation remain launch
requirements.

## Local to production sequence

1. Start the isolated local stack and confirm the API/database boundary.
2. Connect only Stripe test/Sandbox resources; run Checkout, Portal, webhook,
   idempotency, replay, and owner-access tests.
3. Connect a test Google OAuth application through the implemented callback,
   run the CalendarList health test, and canary the implemented outbound
   free/busy plus booking-event path. Do not enable inbound Calendar sync,
   external reschedule/cancel, or Gmail claims until those routes land.
4. Use the workspace vault to verify Twilio read-only against an isolated test
   subaccount and to send Resend's one disclosed verification email to an
   approved test address. Register signed callbacks separately. Do not enable
   customer sends until their durable workers, consent gates, sender approvals,
   budgets, and end-to-end acceptance tests land.
5. Deploy to a non-production CRM host/account with separate secrets. Confirm
   provider redirects return only to the exact registered host and no callback
   can cross workspaces.
6. Complete provider/business approvals, security review, production runbooks,
   reconciliation, spend caps, and alerting.
7. Create fresh production credentials and callback registrations. Never copy
   local/test keys, signing secrets, customer IDs, Price IDs, connected account
   IDs, or OAuth tokens into production.
8. Enable each integration behind its own feature flag and small canary, verify
   its ledger/health, then expand availability.

## Health and verification

```bash
curl -fsS http://127.0.0.1:8010/api/crm/v1/health
curl -fsS https://therecordbase.com/api/crm/v1/health
```

The process readiness endpoint proves the API/database/Redis path and, whenever
Google scheduling is configured, requires the short-lived worker heartbeat. The authenticated
workspace endpoint below reports platform configuration separately from actual
workspace connection state; it never treats configured credentials as proof
that onboarding or provider approval succeeded.

```bash
curl -fsS --cookie CRM_SESSION_COOKIES \
  https://therecordbase.com/api/crm/v1/workspaces/WORKSPACE_UUID/integrations
```

For Stripe, also run `ops/crm/check-stripe-config.sh`, a test Checkout, a signed
test webhook, and an authenticated platform-owner overview read. For Resend,
complete the one-message workspace verification, then send a separately signed
test webhook and confirm a deduplicated receipt. For Twilio, complete the
read-only Messaging Service check, then send a separately signed test event and
confirm a deduplicated receipt. Those checks do not prove that customer message
delivery is active. Google has OAuth, CalendarList, outbound free/busy, and
deterministic booking-event support; inbound Calendar synchronization and Gmail
remain gated. Gemini has encrypted workspace keys, a read-only model check, and
the guardrailed sales-agent run path. Microsoft, Meta, and Stripe Connect remain
setup-only/foundation states until their onboarding callbacks, token lifecycle,
provider health polling, and end-to-end tests land.

Provider health must eventually report environment, connection owner, last
success, last verified event, capability/approval state, and a sanitized error;
it must never return credentials or raw tokens.

## Official provider references

- Google: [web-server OAuth](https://developers.google.com/identity/protocols/oauth2/web-server),
  [Calendar scopes](https://developers.google.com/workspace/calendar/api/auth),
  [Calendar push notifications](https://developers.google.com/workspace/calendar/api/guides/push),
  [Calendar incremental sync](https://developers.google.com/workspace/calendar/api/guides/sync),
  [Gmail push notifications](https://developers.google.com/workspace/gmail/api/guides/push),
  [authenticated Pub/Sub push](https://cloud.google.com/pubsub/docs/authenticate-push-subscriptions),
  and [OAuth verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/policy-compliance).
- Microsoft: [delegated OAuth](https://learn.microsoft.com/en-us/graph/auth-v2-user),
  [webhook delivery](https://learn.microsoft.com/en-us/graph/change-notifications-delivery-webhooks),
  [subscription lifetimes](https://learn.microsoft.com/en-us/graph/change-notifications-overview),
  and [delta query](https://learn.microsoft.com/en-us/graph/delta-query-overview).
- Twilio: [production API credentials](https://www.twilio.com/docs/usage/requests-to-twilio),
  [request validation](https://www.twilio.com/docs/usage/security),
  [ISV A2P 10DLC onboarding](https://www.twilio.com/docs/messaging/compliance/a2p-10dlc/onboarding-isv),
  [recording consent guidance](https://help.twilio.com/articles/360011522553),
  [voice recording encryption](https://www.twilio.com/docs/voice/tutorials/voice-recording-encryption),
  and [emergency calling](https://www.twilio.com/docs/voice/tutorials/emergency-calling-for-programmable-voice).
- Resend: [API-key permissions](https://resend.com/docs/dashboard/api-keys/introduction),
  [domain verification](https://resend.com/docs/dashboard/domains/introduction),
  [webhook verification](https://resend.com/docs/webhooks/verify-webhooks-requests),
  [delivery behavior](https://resend.com/docs/webhooks/introduction), and
  [receiving email](https://resend.com/docs/dashboard/receiving/introduction),
  including [retrieving the received body](https://resend.com/docs/api-reference/emails/retrieve-received-email).
- Meta: [official WhatsApp Cloud API collection](https://www.postman.com/meta/whatsapp-business-platform/collection/wlk6lh4/whatsapp-cloud-api),
  [WABA webhook subscriptions](https://www.postman.com/meta/whatsapp-business-platform/folder/ypn8q0n/webhook-subscriptions),
  [Messenger webhooks](https://www.postman.com/meta/messenger-platform-api/folder/22794852-b5d97624-14d8-4e67-a2e4-529add49ca58), and
  [Instagram messaging](https://www.postman.com/meta/instagram/folder/23987686-f05b6c9f-a4be-4511-9f88-1cd94828fdf3).
- Stripe: [API versioning](https://docs.stripe.com/api/versioning),
  [subscription webhooks](https://docs.stripe.com/billing/subscriptions/webhooks),
  [API-key safety](https://docs.stripe.com/keys-best-practices),
  [Accounts v2](https://docs.stripe.com/connect/accounts-v2), and
  [Connect onboarding](https://docs.stripe.com/connect/onboarding).
- Gemini: [API keys](https://ai.google.dev/gemini-api/docs/api-key),
  [model lifecycle](https://ai.google.dev/gemini-api/docs/deprecations),
  [latest-model requirements](https://ai.google.dev/gemini-api/docs/latest-model),
  and [structured outputs](https://ai.google.dev/gemini-api/docs/structured-output).
