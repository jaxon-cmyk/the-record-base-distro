# Versioned plans and entitlements

Plans and rates are database records with effective dates. Subscription rows
reference the exact plan version so pricing changes do not silently alter an
existing contract. Frontend feature visibility is advisory; the API enforces
every entitlement and usage limit.

## Launch catalog

| Key | Monthly | Annual | Workspaces | Staff | Active contacts | Published workflows |
|---|---:|---:|---:|---:|---:|---:|
| starter | $79 | $790 | 1 | 3 | 10,000 | 10 |
| pro | $249 | $2,490 | 5 | 15 | 100,000 | Unlimited |
| agency | $449 | $4,490 | Unlimited | 25 | 250,000 | Unlimited |
| enterprise | Custom quote | Custom quote | Contracted | Contracted | Contracted | Contracted |

Starter includes CRM, pipelines, tasks, omnichannel inbox, calendars, forms,
one site/domain, and AI assistance. Pro adds all builders, AI Autopilot,
commerce, reputation, client operations, advanced reporting, and API access.
Agency adds client workspaces, full white-label resale, custom client plans,
usage rebilling, versioned blueprints, cross-account analytics, and marketplace
administration.

Enterprise is a sales-led contract rather than a public self-service Price. It
includes Agency capabilities plus negotiated scale, onboarding, support/SLA,
security/procurement review, retention, and usage commitments. A signed contract
references a versioned Enterprise entitlement record; features that remain
preview-only cannot be represented as enabled merely because the plan key is
`enterprise`.

Annual billing gives two months free. The trial lasts 14 days and has no
permanent free conversion. Trial accounts can use sandbox providers; external
outbound communication requires a payment method, business verification,
consent configuration, and applicable carrier/platform approval.

Enterprise trials, invoice terms, and renewal dates are contract-specific and
do not use the self-service 14-day Checkout flow.

## Overage and usage rules

- Additional staff: $10 per staff user per month.
- Additional active contacts: $10 per 10,000 per month.
- Managed phone, messaging, email, storage, and AI: provider cost plus a visible
  20 percent platform operations fee.
- BYO provider activity records quantity and health but applies no provider
  markup.
- Agency client plan prices and usage markups belong to the agency and are
  collected through its connected payment account.

Every workspace has soft alerts, a hard spend cap, optional per-channel caps,
and a prepaid balance. Auto-replenishment is opt-in with a maximum charge and
monthly ceiling. Sending pauses before spend can exceed the hard cap. Approved
postpaid accounts receive an explicit credit limit rather than unlimited spend.

## Metering contract

Usage entries are immutable and include organization, workspace, category,
provider, source entity, quantity, unit, provider cost, platform fee, agency
markup, customer charge, currency, occurred time, and idempotency key. Pricing
uses the rate version active when the usage occurred.

Reconciliation compares internal usage with provider and Stripe statements.
Discrepancies become review items and never mutate prior usage silently; a
credit or debit adjustment references the original entry.
