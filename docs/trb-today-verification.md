# TRB Today memberships and verification

TRB Today memberships use a Stripe subscription catalog that is separate from The Record Base distribution plans.

## Account access

Every existing Record Base member automatically has access to TRB Today with the same login. New community members can register through the dedicated `/social/signup` page; this creates a normal Record Base account, skips distribution-plan checkout, and sends the member directly to TRB Today. A separate TRB Today password or duplicate account is never required.

## Prices

| Plan | Monthly | Annual | Badge |
| --- | ---: | ---: | --- |
| Basic | $1.49 | $14.99 | None |
| Verified | $2.99 | $29.99 | Blue after owner approval |
| Verified+ | $5.99 | $59.99 | Blue after owner approval |
| Organization Verified | $5.99 | $59.99 | Gold for an eligible organization after owner approval |

Organization Verified is presented in a separate organization payment area. It uses the Verified+ Stripe prices internally while keeping the gold organization application distinct from individual creator plans.

Every active, trialing, or canceling TRB Today membership raises the main-post limit from 280 to 1,000 characters. Replies remain limited to 280 characters.

## Stripe Price configuration

Create recurring USD Prices in Stripe and provide their IDs through these environment variables:

```text
STRIPE_TRB_SOCIAL_BASIC_MONTHLY_PRICE_ID
STRIPE_TRB_SOCIAL_BASIC_YEARLY_PRICE_ID
STRIPE_TRB_SOCIAL_VERIFIED_MONTHLY_PRICE_ID
STRIPE_TRB_SOCIAL_VERIFIED_YEARLY_PRICE_ID
STRIPE_TRB_SOCIAL_VERIFIED_PLUS_MONTHLY_PRICE_ID
STRIPE_TRB_SOCIAL_VERIFIED_PLUS_YEARLY_PRICE_ID
```

Basic can fall back to inline Stripe `price_data` at the configured amount, but stable Price IDs are recommended for reporting. Verified and Verified+ intentionally remain in `approved_pending_activation` when their matching Price ID is absent; this prevents a badge from being granted without an active paid subscription.

## Badge application lifecycle

1. A Verified or Verified+ applicant submits public evidence and saves a payment method through a no-charge Stripe Setup checkout.
2. The application enters the owner review queue. Saving a payment method does not charge the applicant.
3. Only the Record Base owner can approve, reject, revoke, or retry paid badge activation.
4. Approval creates the selected recurring subscription. The badge is granted only after Stripe reports the subscription as active or trialing.
5. If Stripe requires an additional payment step, the applicant receives the hosted invoice link and the badge stays inactive until payment succeeds.
6. Rejection before activation does not charge the applicant. Revocation removes the badge and immediately cancels the linked badge subscription so the account can start a new paid application.
7. Normal customer cancellation turns renewal off at period end; membership benefits and an active paid badge remain through the paid period.

A revoked or administratively removed badge may submit a completely new paid application after the old badge subscription is canceled. The new application receives a new owner review and is not charged before approval. If an unfinished Basic checkout is still attached, choosing a new paid badge closes that abandoned checkout before the replacement application begins.

The Official Record Base gray badge is not sold. The owner may directly assign, change, or remove blue, gold, or gray badges for any account, regardless of email domain or account role, with a required audit reason. This administrative override is separate from the paid application queue.

Government ID verification is not part of this flow. Review can use an official website, a controlled social profile, TRB catalog or roster ownership, TRB account history, supporting articles or profiles, and a written explanation.

## Email notifications

TRB Today emails the account address when a badge application starts, a payment method is saved, an application is reopened, approved, rejected, or revoked, a badge is directly assigned or removed, included application eligibility changes, or Stripe reports activation, payment trouble, or subscription cancellation. Appeal receipt, review, approval, rejection, and closure also send status emails. Customer emails include the outcome and next action but do not expose private moderator notes.

## Social-only account enforcement

The social admin People area supports warnings, 1/3/7/14/30-day suspensions, permanent TRB Today bans, and access restoration. Every action requires an audit reason and emails the affected user. A warning shows its reason on every TRB Today route and blocks social actions until the user selects **I understand the Terms of Service**. Suspensions and bans replace every TRB Today route with a notice showing the moderator's reason. A temporary suspension unlocks automatically after its end time; a permanent social ban unlocks only after an admin restores access.

These controls never set the Record Base platform-level ban fields. Catalog, distribution, billing, and the user's main Record Base account remain unchanged, and the enforcement email says so explicitly.
