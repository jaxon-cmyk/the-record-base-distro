# TRB Today memberships and verification

TRB Today memberships use a Stripe subscription catalog that is separate from The Record Base distribution plans.

## Prices

| Plan | Monthly | Annual | Badge |
| --- | ---: | ---: | --- |
| Basic | $1.49 | $14.99 | None |
| Verified | $2.99 | $29.99 | Blue after owner approval |
| Verified+ | $5.99 | $59.99 | Blue, or gold for an eligible organization, after owner approval |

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
6. Rejection before activation does not charge the applicant. Revocation removes the badge and stops renewal of the linked subscription.
7. Normal customer cancellation turns renewal off at period end; membership benefits and an active paid badge remain through the paid period.

The Official Record Base gray badge is not sold. The owner may directly assign, change, or remove blue, gold, or gray badges for any account, regardless of email domain or account role, with a required audit reason. This administrative override is separate from the paid application queue.

Government ID verification is not part of this flow. Review can use an official website, a controlled social profile, TRB catalog or roster ownership, TRB account history, supporting articles or profiles, and a written explanation.
