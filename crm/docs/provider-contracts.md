# Provider contracts

Provider implementations are replaceable adapters. Product services depend on
the interfaces below and never import a vendor SDK directly. Every operation
accepts organization/workspace context, a correlation ID, and an idempotency
key, and returns normalized status plus raw provider references.

## Messaging and voice

The initial managed implementation uses a dedicated Twilio subaccount per
workspace and a Messaging Service per registered use case. A BYO connection
implements the same interface but records provider cost as customer-paid.

Required operations include number search/purchase/release, A2P profile/brand/
campaign status, SMS/MMS send, voice dial, recording controls, voicemail,
delivery status, inbound normalization, opt-out synchronization, and usage.

Normalized message states are queued, accepted, delivered, failed, suppressed,
and canceled. A provider callback can advance state but cannot silently reverse
a terminal state. Raw events are deduplicated and retained for inspection.

Sandbox mode creates deterministic provider IDs, simulates configurable
delivery outcomes, charges no external cost, and never contacts a destination.

## Email and mailboxes

Managed email initially uses Resend for verified domains, transactional and
campaign sends, inbound routing, and engagement/delivery events. Connected
Gmail and Microsoft mailboxes use their official APIs and webhook/push models.

Required operations include domain creation/verification, sender validation,
send/schedule/cancel, inbound retrieval, attachments, reply/thread mapping,
suppression, delivery events, and usage. The mailbox scheduler renews watches
before provider expiration and performs periodic reconciliation to recover
dropped notifications.

## Meta channels

WhatsApp, Facebook, and Instagram connections are workspace-owned. The adapter
normalizes account/page/phone selection, template approval, conversation window
state, inbound messages, outbound messages, delivery/read receipts, attachments,
and provider errors. The UI must distinguish platform readiness from customer
business/app approval.

## Calendars

The following is the public-launch target contract. The current implementation
status is tracked separately in `phase-1-status.md` and the parity matrix.

Google and Microsoft adapters expose account/calendar discovery, incremental
sync, busy windows, event create/update/delete, conference links, attendees,
recurrence, watch renewal, and disconnect. CRM appointment state is
authoritative; provider mappings and reconciliation prevent duplicate events.

## Payments

The subscription provider bills CRM organizations. The commerce provider uses
Stripe Connect direct charges for workspace merchants. Required operations
include connected-account onboarding, requirements, products/prices, checkout,
payment intents, subscriptions, invoices, refunds, disputes, payouts, tax, and
webhook normalization.

Money-moving writes require an idempotency key. The ledger stores amount,
currency, merchant, customer, platform fee, provider fee, refund/dispute state,
and immutable provider references. CRM never stores raw card details.

## AI

The AI adapter exposes text generation, structured output, embeddings, speech
recognition, speech generation, moderation, token/cost reporting, and health.
Models are environment aliases, not hardcoded identifiers. Tool execution is a
separate authorized service; models can request a tool but cannot call provider
or database APIs directly.

## Common operational requirements

These are public-launch requirements. A provider must not be presented as live
until the implemented slice meets the applicable items below.

- Credentials use envelope encryption and are decrypted only inside the
  activity that needs them.
- Adapters publish health and last-success data without exposing secrets.
- Retries honor provider guidance and `Retry-After`; permanent errors do not
  retry automatically.
- Circuit breakers isolate a provider, organization, workspace, channel, or
  destination without taking down unrelated tenants.
- Usage events record provider cost, platform fee, customer charge, agency
  markup, quantity, unit, and originating entity.
- Webhook handlers verify signatures before parsing business data and return
  quickly after durable persistence.
