# Stripe Connect recommendation

This is the selected payment-routing model for workspace commerce. It is
separate from the CRM organization's own Starter, Pro, Agency, or Enterprise
subscription.

## Selected configuration

The CRM is a SaaS platform: each connected workspace sells to its own customers
under its own business name and owns that customer relationship.

| Decision | Selected value |
|---|---|
| Account API | Accounts v2 (`POST /v2/core/accounts`) |
| Dashboard | Full Stripe Dashboard (`dashboard: "full"`) |
| Fee collection | Stripe bills connected accounts (`fees_collector: "stripe"`) |
| Negative balance liability | Stripe owns connected-account negative balance liability (`losses_collector: "stripe"`) |
| Charge pattern | Direct charges |
| Merchant of record | The connected workspace |
| Account configuration | Merchant configuration with card payments requested |
| Onboarding | Stripe-hosted or embedded onboarding; never collect identity documents in CRM |
| Initial region | United States, English, and USD |

Do not create new integrations with legacy `type: "standard"`,
`type: "express"`, or `type: "custom"` account creation. Accounts v2 expresses
dashboard access, fee collection, negative-balance liability, and merchant
capabilities independently.

This selected Accounts v2 flow is platform-controlled onboarding, not Connect
OAuth. Stripe does not recommend OAuth for new Connect platforms, and Accounts
v2 says OAuth-authenticated connected accounts must continue using v1 APIs.
Therefore `CRM_STRIPE_CONNECT_CLIENT_ID` is a legacy-reserved setting and must
remain empty. Use an Accounts v2 Account plus either a v2 Account Link or the
embedded `account_onboarding` component.

## Funds flow

1. A workspace customer pays a direct charge created on the connected
   workspace's Stripe account.
2. The connected workspace appears on the receipt and statement and handles
   payment support, refunds, and disputes as merchant of record.
3. Stripe deducts payment-processing fees from the connected account.
4. The CRM may set `application_fee_amount` on that direct charge for an
   optional, disclosed platform fee. The application fee moves to the CRM
   platform account; the connected account still pays Stripe processing fees.
5. Stripe pays the remaining connected-account balance to the workspace under
   its payout schedule.

The fee policy for this direct-charge configuration is
`applicationFeeIncludes: platform_fee_only`: because Stripe bills the connected
account for payment processing, the full `application_fee_amount` is platform
revenue rather than a bundled estimate of Stripe processing cost.

Do not use destination charges for this flow. Destination charges make the
platform own checkout and pay Stripe processing fees, which does not match the
selected workspace-owned customer relationship. Do not use separate charges
and transfers unless a later product requirement needs one customer payment
split across multiple recipients or a delivery-gated release.

## Onboarding and workspace dashboard

Use Accounts v2 merchant configuration and request card payments. Before any
live charge, gate the workspace on:

```text
configuration.merchant.capabilities.card_payments.status == "active"
```

Capability state must be refreshed from signed account events and checked
again before payment creation. A successful onboarding redirect is not proof
that the capability is active.

The workspace payment area should provide Full Stripe Dashboard access and
these Connect embedded components:

- `account_onboarding`;
- `notification_banner` (required so changing requirements remain visible);
- `account_management`;
- `payments`;
- `payouts`.

The CRM must not proxy or display Stripe API keys belonging to connected
workspaces.

If Stripe-hosted onboarding is selected, Account Link URLs are single-use. The
configured refresh URL must authenticate the CRM member and create a new link;
it must never redirect blindly from a leaked URL. The return URL only means the
user left Stripe's flow. It is not evidence that onboarding, charges, or payouts
are enabled; re-read the Account and capability state after return. If embedded
onboarding is selected, create short-lived Account Sessions server-side and
expose only their client secret to the authenticated workspace UI.

## Separation from CRM subscription billing

Starter, Pro, Agency, and Enterprise billing happens on the CRM platform
account through Stripe Billing, hosted Checkout, and the Customer Portal. Those
charges pay for CRM access and never use a connected-account header.

Workspace commerce uses direct charges on the selected connected account.
Store the connected account identifier on the workspace, authorize it through
the workspace membership, and include the workspace, organization, and internal
payment IDs in metadata. Never accept a client-supplied connected account ID as
proof of workspace ownership.

The current external-alpha billing slice implements CRM subscription billing.
Accounts v2 onboarding, embedded components, and direct workspace commerce
remain a separately gated delivery milestone; do not market them as live until
their capability, webhook, dispute, refund, and tenant-isolation tests pass.

## Operational requirements

- Develop Accounts v2 in a Stripe Sandbox, then repeat onboarding with a new
  live connected account; do not copy sandbox IDs into production.
- Configure the return and refresh URLs only after the exact routes exist and
  pass authenticated workspace/host-isolation tests. Until then leave
  `CRM_STRIPE_CONNECT_RETURN_URL` and `CRM_STRIPE_CONNECT_REFRESH_URL` empty.
- Verify every Stripe signature before parsing an event and deduplicate by
  Stripe account plus immutable event ID.
- Create an API v2 Event Destination for
  `v2.core.account[requirements].updated` and other enabled v2 account events;
  do not assume the v1 `account.updated` event covers Accounts v2 requirements.
  Separately listen for payment lifecycle events, refunds, disputes,
  application-fee refunds, and payouts relevant to the enabled product surface.
- Require idempotency keys on payment, refund, and provider-affecting writes.
- Record charge amount, currency, connected account, application fee, Stripe
  fee, refund/dispute state, and immutable provider references in the CRM
  ledger.
- Reconcile the internal ledger against Stripe reports before enabling agency
  rebilling or automated payouts.

Reference: [Stripe's SaaS platform guidance](https://docs.stripe.com/connect/saas-platforms-and-marketplaces),
[Accounts v2](https://docs.stripe.com/connect/accounts-v2),
[Accounts v2 configuration](https://docs.stripe.com/connect/accounts-v2/connected-account-configuration),
[legacy Connect OAuth](https://docs.stripe.com/connect/oauth-standard-accounts),
[v2 Account Links](https://docs.stripe.com/api/v2/core/account-links/create),
[Connect onboarding](https://docs.stripe.com/connect/onboarding), and
[direct charges](https://docs.stripe.com/connect/direct-charges).
