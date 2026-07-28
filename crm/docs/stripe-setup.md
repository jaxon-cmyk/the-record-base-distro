# Stripe setup for the standalone CRM

This guide connects the CRM's SaaS subscriptions to Stripe without sharing TRB
catalog IDs, webhook secrets, or runtime keys. It also explains the separate
Stripe Connect design for workspace commerce.

The integration targets Stripe API version `2026-06-24.dahlia`. Pin that value
in the SDK and on webhook endpoints, review Stripe's changelog before changing
it, and test the new version before upgrading the account default.

## What Stripe handles

There are two intentionally separate money flows:

1. **CRM subscription billing:** the CRM platform charges an organization for
   Starter, Pro, Agency, or a negotiated Enterprise contract. The backend uses
   Stripe Billing, hosted Checkout, and the Customer Portal.
2. **Workspace commerce:** an independently connected workspace charges its own
   customers with Stripe Connect direct charges. The workspace is merchant of
   record. See [`stripe-connect-recommendation.md`](stripe-connect-recommendation.md).

Never put a connected-account header on a CRM plan subscription request, and
never use a CRM organization's subscription customer as a workspace commerce
customer.

## 1. Prepare the Stripe account

Use a dedicated CRM Stripe account. It may sit in the same Stripe organization
as other business accounts, but select the CRM account before creating any
object. Use only its CRM catalog, restricted keys, webhook endpoint, metadata
namespace, and Workbench logs. Do not reuse TRB Product, Price, Customer, or
Subscription IDs.

In the Stripe Dashboard:

1. Require passkeys or authenticator-app MFA for every owner and developer.
2. Give the operator only the Stripe team role needed for billing operations;
   do not share one Dashboard login.
3. Create a test-mode restricted API key specifically for the CRM runtime.
   Prefer the `rk_` key over a broad `sk_` secret key.
4. Give it only the permissions exercised by the service: Customers and
   Checkout Sessions write; Customer Portal Sessions write; Products and
   Prices read; Subscriptions, Invoices, PaymentIntents, Charges, and Balance
   Transactions read. Add a write permission only when a tested request returns
   a justified `403`.
5. Apply an IP access policy for the production API/worker egress addresses.
   Use different keys and policies for local, staging, and production.
6. Store the production key in the CRM secret manager or root-readable
   `/etc/therecordbase/crm-api.env`. Never place it in the worker environment,
   Vite variables, browser code,
   screenshots, tickets, logs, or the repository.

The catalog provisioning helper needs temporary Products/Prices write access.
Use a separate catalog-provisioning restricted key, run the helper, then revoke
that key. The runtime key should keep Products/Prices read-only.

## 2. Create the catalog

Create four plan Products and six public recurring Prices. Enterprise has no
public fixed Price. Amounts are in USD:

| Plan | Product metadata key | Monthly Price | Annual Price |
|---|---|---:|---:|
| Starter | `crm_starter` | $79/month | $790/year |
| Pro | `crm_pro` | $249/month | $2,490/year |
| Agency | `crm_agency` | $449/month | $4,490/year |
| Enterprise | `crm_enterprise` | Sales-led | Sales-led |

Use these immutable lookup keys:

| Environment variable | Lookup key |
|---|---|
| `CRM_STRIPE_PRICE_STARTER_MONTHLY` | `crm_starter_monthly_v1` |
| `CRM_STRIPE_PRICE_STARTER_ANNUAL` | `crm_starter_annual_v1` |
| `CRM_STRIPE_PRICE_PRO_MONTHLY` | `crm_pro_monthly_v1` |
| `CRM_STRIPE_PRICE_PRO_ANNUAL` | `crm_pro_annual_v1` |
| `CRM_STRIPE_PRICE_AGENCY_MONTHLY` | `crm_agency_monthly_v1` |
| `CRM_STRIPE_PRICE_AGENCY_ANNUAL` | `crm_agency_annual_v1` |

The helper also provisions $10/month additional-staff and $10/month additional
10,000-active-contact-pack Prices for the future overage service. The current
subscription endpoint does not attach those add-ons automatically; do not bill
them until quantity calculation, proration, usage reconciliation, and invoice
acceptance tests are complete.

Run the helper in dry-run mode first. It never writes by default:

```bash
export CRM_STRIPE_RESTRICTED_KEY='rk_test_...'
ops/crm/provision-stripe-catalog.sh
ops/crm/provision-stripe-catalog.sh --apply
```

It finds existing CRM Products by stable metadata and Prices by lookup key,
refuses ambiguous or mismatched objects, and prints the IDs to copy into the
environment. It never edits an environment file or prints the key. A live key
is rejected unless both `--apply` and `--live` are supplied.

Prices are immutable catalog versions. To change an amount, create a `v2`
lookup key and a new database plan version, leave existing subscriptions on the
old Price until intentionally migrated, and archive the old Price only after no
new Checkout Session can select it.

## 3. Configure Enterprise

Enterprise is sales-led and has no public fixed Price ID. The public plan sends
the prospect to `CRM_STRIPE_ENTERPRISE_SALES_URL`; it must not create a
self-service Checkout Session. Production must set this to a real HTTPS
consultation/contact destination supplied by the business. The internal
`/crm/enterprise` page explains the plan but deliberately does not pretend to
accept an inquiry when no destination is configured.

After commercial and security terms are approved:

1. Create or select the Enterprise customer in Stripe.
2. Create a private recurring Price matching the signed order form, currency,
   term, invoicing method, and collection schedule.
3. Create and send a Stripe Quote. Include the contract/version identifiers in
   metadata, but do not place sensitive contract text in metadata.
4. After acceptance, let the Quote create the Subscription or create it through
   the owner-only billing workflow.
5. Store the Stripe Customer, Quote, Price, Subscription, and contract version
   references in the CRM. Entitlements come from the signed versioned contract,
   not from the words “Enterprise” alone.

Enterprise can negotiate workspaces, staff, contacts, support/SLA, onboarding,
data retention, security review, and usage commitments. A capability that is
still preview-only must remain contractually gated and cannot be sold as live.

For complex commits, prepaid credits, ramp schedules, or high-volume usage
pricing, evaluate Stripe Metronome rather than building a manual renewal or
meter loop.

## 4. Set the environment

Copy test IDs into `crm/infra/.env` for local development and live IDs into the
production secret manager or `/etc/therecordbase/crm-api.env`. Test and live objects
are different and cannot be mixed.

```dotenv
CRM_STRIPE_RESTRICTED_KEY=rk_test_REPLACE_IN_LOCAL_SECRET_FILE
CRM_STRIPE_WEBHOOK_SECRET=whsec_REPLACE_FROM_STRIPE_CLI_OR_DASHBOARD
CRM_STRIPE_API_VERSION=2026-06-24.dahlia

CRM_STRIPE_PRODUCT_STARTER=prod_REPLACE
CRM_STRIPE_PRODUCT_PRO=prod_REPLACE
CRM_STRIPE_PRODUCT_AGENCY=prod_REPLACE
CRM_STRIPE_PRODUCT_ENTERPRISE=prod_REPLACE
CRM_STRIPE_PRICE_STARTER_MONTHLY=price_REPLACE
CRM_STRIPE_PRICE_STARTER_ANNUAL=price_REPLACE
CRM_STRIPE_PRICE_PRO_MONTHLY=price_REPLACE
CRM_STRIPE_PRICE_PRO_ANNUAL=price_REPLACE
CRM_STRIPE_PRICE_AGENCY_MONTHLY=price_REPLACE
CRM_STRIPE_PRICE_AGENCY_ANNUAL=price_REPLACE

CRM_STRIPE_CHECKOUT_SUCCESS_URL=http://localhost:5174/crm/app?checkout=success
CRM_STRIPE_CHECKOUT_CANCEL_URL='http://localhost:5174/crm/?checkout=cancelled#pricing'
CRM_STRIPE_PORTAL_RETURN_URL=http://localhost:5174/crm/app
CRM_STRIPE_ENTERPRISE_SALES_URL=http://localhost:5174/crm/enterprise
```

Hosted Checkout means no Stripe publishable key is required for this billing
slice. The backend, not the browser, creates Checkout and Customer Portal
Sessions. The three redirect URL settings are server-controlled, static,
allowlisted destinations; never accept arbitrary return URLs from a request
body. Stripe's literal `{CHECKOUT_SESSION_ID}` is the only supported placeholder
if a future success page needs it.

`CRM_STRIPE_ENTERPRISE_SALES_URL` is non-secret. Production deployment passes
only that value to the Vite build as `VITE_CRM_ENTERPRISE_SALES_URL`, so the
public Enterprise CTA and the authenticated billing response use one
destination. No Stripe key, webhook secret, Product ID, or Price ID is exposed
to the frontend build. Redeploy the CRM web bundle whenever this destination
changes.

Run the read-only check after filling the environment:

```bash
set -a
source crm/infra/.env
set +a
ops/crm/check-stripe-config.sh
```

## 5. Configure Checkout and the Customer Portal

The organization owner or billing admin starts Checkout through the CRM API.
The server selects a Price from the versioned plan catalog; the browser cannot
submit a raw Price ID. Checkout uses subscription mode, applies the plan's
remaining first-account 14-day trial when the organization is still eligible,
does not grant a repeat trial, cancels a trial that ends without a payment
method, and omits
`payment_method_types` so Stripe can use Dashboard-configured dynamic payment
methods. The integration keeps Stripe Tax disabled until the business has
confirmed the required tax registrations.

Configure the Customer Portal in test mode first:

- allow payment-method updates and invoice-history access;
- allow cancellation according to the CRM cancellation policy, normally at
  period end;
- enable plan changes only between the exact active Starter, Pro, and Agency
  Prices the CRM supports;
- do not expose an Enterprise private Price in self-service switching;
- configure proration behavior and test every monthly/annual transition;
- set business identity, support, privacy, and terms links for the standalone
  CRM brand.

The API creates short-lived Portal Sessions. Do not save or reuse a Portal
Session URL.

### Revenue recovery

In Stripe Billing settings, configure revenue recovery in test/staging before
enabling the live policy:

- enable Smart Retries for failed recurring payments;
- enable Stripe's failed-payment and expiring/updated-card customer emails with
  the standalone CRM support and branding details;
- allow secure payment-method updates through the Customer Portal;
- test retry and state transitions with test subscriptions/Test Clocks; and
- define the exact retry-window end behavior (`past_due`, `unpaid`, or cancel)
  and make CRM entitlements follow the verified webhook state.

The recommended launch policy is a documented grace period rather than access
revocation on the first failed attempt. During grace, block new provider/AI
spend that could increase exposure, keep billing/export access available, and
show a clear recovery action. Enterprise payment escalation and termination
follow the signed contract and remain sales-assisted.

## 6. Configure the webhook

Create one test endpoint and later a separate live endpoint:

```text
https://therecordbase.com/api/crm/v1/billing/webhooks/stripe
```

Subscribe it to:

- `checkout.session.completed`;
- `customer.subscription.created`;
- `customer.subscription.updated`;
- `customer.subscription.deleted`;
- `invoice.created`;
- `invoice.finalized`;
- `invoice.paid`;
- `invoice.payment_failed`;
- `invoice.payment_action_required`;
- `invoice.voided`;
- `invoice.marked_uncollectible`.

Stripe's subscription guidance also calls out
`customer.subscription.trial_will_end` and `invoice.finalization_failed` for
customer notice and billing-recovery workflows. The current CRM handler does
not act on those two events, so do not add them to the production endpoint or
claim those notices are automated yet. Implement and contract-test their state
transitions first, then add them to this list and the Stripe CLI fixture set.

Pin the endpoint to `2026-06-24.dahlia`. Put its `whsec_` value in
`CRM_STRIPE_WEBHOOK_SECRET`; it is not the API key and differs between Stripe
CLI, staging, and production endpoints.

The handler verifies the signature against the untouched request bytes before
parsing, deduplicates immutable event IDs, and treats webhook state as the
source of truth. Other valid event types are safely recorded as ignored. Never
mark a plan active from only the Checkout redirect.

## 7. Test locally with Stripe CLI

Install and authenticate the Stripe CLI against a test account or Sandbox, then
forward events to the local API:

```bash
stripe login
stripe listen \
  --events checkout.session.completed,customer.subscription.created,customer.subscription.updated,customer.subscription.deleted,invoice.created,invoice.finalized,invoice.paid,invoice.payment_failed,invoice.payment_action_required,invoice.voided,invoice.marked_uncollectible \
  --forward-to http://127.0.0.1:8010/api/crm/v1/billing/webhooks/stripe
```

Confirm `stripe login` selected the dedicated CRM test account; it stores a
short-lived restricted CLI key in the user's protected Stripe CLI
configuration, so no API key appears in the process arguments. Copy the
temporary signing secret printed by `stripe listen` into the local
`CRM_STRIPE_WEBHOOK_SECRET`, restart the API, then complete a Checkout Session
from the CRM UI. Do not put a Stripe API key on a shared shell command line or
in shell history.

Test at least: successful trial creation, duplicate Checkout click,
monthly/annual selection, Portal return, cancellation, upgrade/downgrade,
invoice payment failure, action-required payment, out-of-order webhook replay,
duplicate event delivery, deleted subscription, and an unauthorized user
attempting owner routes.

## 8. Owner billing dashboard

The dedicated platform-owner screen is:

```text
/crm/admin
```

It reads the owner-only overview, subscription, and transaction APIs. The
`users.is_platform_owner` flag is database-backed, defaults to false, and is
granted only through an audited out-of-band operator procedure during this
alpha. There is no public or tenant-admin endpoint that can grant it.

Provision the dedicated owner only after the production release and migrations
complete. Run the guarded one-time bootstrap from an interactive root terminal:

```bash
sudo /home/ubuntu/the-record-base-distro/ops/crm/bootstrap-platform-owner.sh
```

The script fixes the identity to `jaxon@jaxonwestmusic.com`, hidden-prompts for
the temporary password twice, disables shell tracing, loads the protected CRM
runtime and schema-owner environments without `eval`, and invokes the deployed
CRM release. It never prints the temporary value or places it in process
arguments. The value is stored only as a keyed action-credential digest, expires
after 24 hours, and is valid for one initial-password setup.

The provision action is deliberately idempotent for this exact identity. When
the owner does not exist, it creates the verified platform owner inside the
hidden internal operations organization. When the same active platform owner
already exists, it revokes active sessions and unused setup/reset credentials,
sets `password_setup_required`, and replaces the previous one-time credential.
It refuses to convert an unrelated CRM user into a platform owner. Do not run
the bootstrap automatically during normal deploys because rerunning it re-arms
first-login setup and signs the owner out.

At `/crm/login`, enter `jaxon@jaxonwestmusic.com` and the temporary password.
The API returns only the forced-setup state—never an authenticated owner
session—until a new permanent password is submitted. Completing setup consumes
the one-time credential, rejects reusing it as the permanent password, keeps all
earlier sessions revoked, and then permits a fresh login to `/crm/admin`.

For non-interactive use, a secrets manager may inject
`CRM_PLATFORM_OWNER_TEMP_PASSWORD` into only the bootstrap process and the same
script can be run with `sudo --preserve-env=CRM_PLATFORM_OWNER_TEMP_PASSWORD`.
The environment form is secondary to the hidden prompt: environment variables
can be inspected by the process owner, so never persist this value in
`crm-api.env`, `crm-worker.env`, `crm-migrate.env`, `crm-roles.env`, systemd, a deployment manifest, CI variables with
command echoing, shell history, source control, logs, or chat. Remove the
one-shot secret immediately after the command exits.

If the owner later needs operator-assisted recovery, rerun the same bootstrap
with a new temporary password. The idempotent provision action revokes sessions
and re-arms the safer forced first-login flow instead of installing a permanent
password out of band.

Never pass either a temporary or permanent password as a command-line argument
or store it in a deployment environment file. These commands affect only the
standalone CRM identity store.

To promote an additional existing CRM account:

1. Create and verify the intended CRM login normally; never reuse a TRB user
   record.
2. Have an authorized database operator use the CRM schema-owner connection and
   the audited command below. It refuses unknown or unverified users and writes
   an immutable audit event; do not grant ownership from an email domain.

   ```bash
   set -a
   source /etc/therecordbase/crm-api.env
   set +a
   export CRM_DATABASE_URL='postgresql+asyncpg://CRM_SCHEMA_OWNER@HOST/CRM_DATABASE'
   python -m crm.api.platform_owner grant \
     --email 'exact-verified-crm-login@example.com' \
     --confirm GRANT_PLATFORM_OWNER
   ```
3. Revoke the elevated database session, sign out of the CRM, sign back in, and
   confirm `/auth/me` reports platform ownership before opening the dashboard.
4. Remove the flag through the same audited procedure when access is no longer
   needed, then revoke active CRM sessions:

   ```bash
   python -m crm.api.platform_owner revoke \
     --email 'exact-verified-crm-login@example.com' \
     --confirm REVOKE_PLATFORM_OWNER
   ```

The owner uses the same `/crm/login` form as every customer but receives the
separate **Admin panel**. Its Customers and Users tabs manage organizations,
unbilled/trial plan assignments, login suspension/reactivation, owner emails,
roles, and account scale. Paid subscription changes remain Stripe-authoritative:
change them in Stripe and let the signed webhook update CRM entitlements. Other
tabs cover trials, past-due accounts, churn, invoices, recurring revenue, and
Enterprise linking. Tenant admins cannot discover these routes: the API
intentionally responds with `404` when the platform-owner check fails.

Organization owners and billing admins can manage only their own subscription
through their organization billing screen and Customer Portal. Platform-owner
access is separate and must never be inferred from an organization role,
email-domain match, or request parameter.

Use the Stripe Dashboard for raw provider operations, Workbench request/event
logs, dispute operations, and key management. Use the CRM owner dashboard for
tenant-aware subscription state, plan/entitlement status, reconciliation, and
safe links into Stripe. Do not reproduce secret keys or full payment details in
the CRM admin UI.

## Test-to-live checklist

- [ ] Test CRM Products, Prices, Portal configuration, webhook, and restricted
      key belong to the dedicated CRM account/catalog.
- [ ] Catalog IDs and intervals match the environment; no live/test ID mixing.
- [ ] Checkout, trial, Portal, cancellation, plan transitions, payment failure,
      replay, idempotency, and owner authorization pass in staging.
- [ ] Webhook signature failures return an error without changing state.
- [ ] Stripe state reconciles to CRM subscriptions, invoices, and ledger rows.
- [ ] A tax professional has confirmed registrations before enabling Stripe
      Tax; `automatic_tax` otherwise stays disabled.
- [ ] Production uses a new live restricted key with least privilege and IP
      policy, stored outside Git with mode `0600` or in the secret manager.
- [ ] Production has fresh live Products/Prices and a fresh live webhook
      signing secret; test objects are not copied.
- [ ] Dashboard team access uses individual accounts, strong MFA, and least
      privilege; departing operators are removed and keys rotated.
- [ ] Alerts cover webhook failures, past-due subscriptions, reconciliation
      drift, refunds/disputes, and unexpected Stripe request volume.
- [ ] Accounts v2 capability, direct-charge, refund, dispute, payout, and
      tenant-isolation tests pass before workspace commerce is enabled.
- [ ] An authorized adult/legal business representative who meets Stripe's
      account requirements has completed the dedicated CRM account's identity
      and business verification; age or identity information is never bypassed
      or misstated.

References: [restricted API keys](https://docs.stripe.com/keys/restricted-api-keys), [Checkout subscriptions](https://docs.stripe.com/payments/checkout/build-subscriptions), [Customer Portal](https://docs.stripe.com/customer-management/integrate-customer-portal), [webhook signatures](https://docs.stripe.com/webhooks/signature), [API versioning](https://docs.stripe.com/sdks/set-version), and [go-live checklist](https://docs.stripe.com/get-started/checklist/go-live).
