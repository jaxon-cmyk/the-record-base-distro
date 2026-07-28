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
| Resend | Required before real verification/recovery email | Outbound adapter plus signed, deduplicated public event receipt implemented; account-email worker wiring is still gated | CRM platform/sending domain |
| Twilio | Optional paid SMS/voice channel | SMS adapter plus signed, subaccount-mapped, deduplicated public callback receipt implemented; provisioning and inbound normalization remain gated | Dedicated workspace subaccount |
| Google | Optional calendar/mail connection | OAuth, encrypted offline tokens, writable-calendar selection, free/busy blocking, and idempotent outbound booking events/invites are implemented; inbound event sync and Gmail are not | User/workspace connection |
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
- `CRM_INTEGRATION_ENCRYPTION_KEY` is a CRM-only Fernet key used to encrypt
  provider access and refresh tokens at rest. Generate a different key for each
  environment, store its recovery copy separately from database backups, and
  never reuse a TRB key. A database restore also requires the matching key. Do
  not rotate it without a token re-encryption migration or a controlled
  reconnect; otherwise existing provider connections become unreadable.
- `CRM_STRIPE_ENTERPRISE_SALES_URL` is a non-secret HTTPS destination. The
  production deploy passes only that one CRM environment value to Vite as
  `VITE_CRM_ENTERPRISE_SALES_URL`; no Stripe credential or catalog ID is made
  available to the web build.
- Workspace/provider credentials must use a provider-specific encrypted store
  or a CRM secret-manager reference. The Google foundation stores Fernet
  ciphertext in the tenant-keyed `integration_credentials` table;
  `integration_connections` retains non-secret status and account hints plus an
  opaque `dbenc://` credential reference. `secret_reference` may also point to
  an external CRM secret-manager entry. Status responses never return either a
  reference or credential material.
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
[`stripe-connect-recommendation.md`](stripe-connect-recommendation.md). Accounts
v2 development uses a Stripe Sandbox. It creates platform-controlled Accounts
and uses Stripe-hosted Account Links or embedded onboarding; it does not use a
Connect OAuth `client_id`. Keep `CRM_STRIPE_CONNECT_CLIENT_ID` empty unless a
separate, reviewed legacy OAuth flow is intentionally introduced.

### Resend

Use a CRM-only **Sending access** API key restricted to the verified sending
domain for `CRM_RESEND_API_KEY`. Verify SPF and DKIM, add DMARC, and prefer a
dedicated subdomain so CRM mail has an isolated sending reputation. Quote a
display-name address in shell-compatible environment files, for example
`CRM_RESEND_FROM_ADDRESS='CRM <crm@example.com>'`.

Configure `CRM_RESEND_WEBHOOK_SECRET`, then register
`/api/crm/v1/webhooks/resend`. The handler verifies the untouched body with the
`svix-id`, `svix-timestamp`, and `svix-signature` headers, deduplicates by
`svix-id`, and stores only event metadata plus a SHA-256 payload digest. Resend
delivery is at least once and not ordered, so downstream state must use event
timestamps and idempotent transitions.

Inbound email is a separate future capability. It requires a receiving domain
or subdomain with Resend's MX record. An `email.received` webhook contains
metadata, not the body or attachment bytes; a worker must retrieve those with
the Receiving API. That retrieval requires a separate Full access server key,
not the Sending access key above. Do not add that broader key until the inbound
worker, malware scanning, retention, and tenant-routing tests exist.

### Twilio

The SMS adapter expects a workspace-specific Account SID, API Key SID and
secret, and exactly one Messaging Service SID or sending number. Managed
production workspaces use separate Twilio subaccounts and purpose-specific
Messaging Services. Use API keys for outbound REST calls. Keep each
subaccount's Auth Token only for Twilio request-signature verification.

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
Create separate CRM-only OAuth web applications for local/staging/production
and register these exact redirect URIs as applicable:

- local: `http://localhost:8010/api/crm/v1/integrations/google/callback`;
- production: `https://therecordbase.com/api/crm/v1/integrations/google/callback`.

Generate the CRM-only encryption key once per environment:

```bash
python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

Store its output as `CRM_INTEGRATION_ENCRYPTION_KEY`, then set
`CRM_GOOGLE_CLIENT_ID`, `CRM_GOOGLE_CLIENT_SECRET`, and the matching exact
`CRM_GOOGLE_REDIRECT_URL`. Put API/OAuth values in `crm-api.env`; put Temporal
and `CRM_WORKER_DATABASE_URL` in `crm-worker.env` using the distinct non-owner
PostgreSQL role named exactly `crm_worker`. The API must independently use the
exact non-owner `crm_runtime` login; only the migration environment may contain
the schema-owner DSN. Install the PostgreSQL connection and protected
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
authenticated member with `calendars.write` can then use:

| Action | API route | Requirement |
|---|---|---|
| Begin connection | `POST /api/crm/v1/workspaces/{workspace_id}/integrations/google/authorize` | Open the returned Google authorization URL in the same user's browser |
| OAuth return | `GET /api/crm/v1/integrations/google/callback` | Google invokes this exact registered URI; the one-time state binds it to the initiating workspace/member |
| Health test | `POST /api/crm/v1/workspaces/{workspace_id}/integrations/google/test` | Refreshes the token and lists destination calendars with their access roles |
| Create mapped calendar | `POST /api/crm/v1/workspaces/{workspace_id}/calendars` | Requires `Idempotency-Key`; send `provider: "google"` and a Google calendar ID returned by the health test; the API revalidates owner/writer access and replays an identical retry without creating a suffixed duplicate |
| Read public slots | `GET /api/crm/v1/public/booking/{slug}/slots?date=YYYY-MM-DD` | Rate-limited, limited to the next 90 days, briefly caches display availability, and fails closed if the worker cannot merge Google free/busy with CRM appointments |
| Book | `POST /api/crm/v1/public/booking/{slug}/bookings` | Requires `Idempotency-Key`; returns `provider_sync_status` and never claims an invite was sent until Google confirms it |
| Poll booking confirmation | `GET /api/crm/v1/public/booking/{slug}/bookings/{appointment_id}` | Requires the same original `Idempotency-Key`; returns only that booking's minimal status so a slow durable write can become synced, conflict, or action-needed without a false “booked” screen |
| Disconnect | `DELETE /api/crm/v1/workspaces/{workspace_id}/integrations/google` | Send a unique `Idempotency-Key`; the server revokes Google credentials and removes the stored connection |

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
keep it server-side, and restrict its source IPs where supported. The pinned
`gemini-3.6-flash` model is stable as of this review. Do not add the deprecated
`temperature`, `top_p`, or `top_k` parameters to this model. Keep structured
output schema validation, semantic human review, per-workspace run limits, a
platform spend cap, and the organization kill switch in place.

## Local to production sequence

1. Start the isolated local stack and confirm the API/database boundary.
2. Connect only Stripe test/Sandbox resources; run Checkout, Portal, webhook,
   idempotency, replay, and owner-access tests.
3. Connect a test Google OAuth application through the implemented callback,
   run the CalendarList health test, and canary the implemented outbound
   free/busy plus booking-event path. Do not enable inbound Calendar sync,
   external reschedule/cancel, or Gmail claims until those routes land.
4. Wire Resend and Twilio to sandbox/test resources after their public webhook
   routers and durable workers land. Never test real outbound messages against
   an unapproved destination.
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
test webhook, and an authenticated platform-owner overview read. For Resend and
Twilio, send a signed test event and confirm a deduplicated receipt. Google has
OAuth, CalendarList, outbound free/busy, and deterministic booking-event support;
inbound Calendar synchronization and Gmail remain gated. Microsoft, Meta, and
Stripe Connect remain setup-only/foundation states until their onboarding
callbacks, token lifecycle, provider health polling, and end-to-end tests land.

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
