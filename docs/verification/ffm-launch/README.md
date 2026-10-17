# TRB Links launch verification — 2026-10-15

Live site: https://ffm.therecordbase.com
Admin: https://admin.therecordbase.com/admin/ffm

The independent frontend entry is `src/ffm/index.js`. Build with `DISABLE_ESLINT_PLUGIN=true npm run build:ffm` from frontend using the bundled Node runtime. Output is `frontend/build-ffm`, deployed independently at `/home/ubuntu/trb-ffm/frontend/build`. The preparation script refuses to clean any directory whose name does not contain `ffm`. Main public pages were not redesigned. Main frontend changes add the admin route and navigation only.

Backend modules are `ffm_site`, `ffm_presaves`, `ffm_bio`. All application data uses `ffm_*` collections. Authentication uses an opaque, hashed, host-only HttpOnly session cookie at `/api/ffm`. Publishing requires a verified, active account, including on Free. Artist data, billing and customer identities are separate from TRB distribution users. Main backend mounting/lifecycle, an OAuth callback state-prefix dispatch, an isolated-origin middleware condition and an explicit Stripe event ownership guard are additive.

## Live evidence

- Squarespace A `ffm` -> `161.153.8.124`, DNS resolved, separate Let's Encrypt certificate issued.
- Nginx syntax validated; systemd backend active after deployment.
- Independent homepage, pricing, login, workspace and new admin panel inspected in browser.
- Internal verified fixture signed in, created and published a future campaign, added that campaign to a bio and published its bio. Both saves persisted after reload.
- Free public campaign exposed one service choice. Fan modal distinguished email reminders from optional authorized Spotify library saves.
- Admin unpublish and account suspension worked. Test campaign is now draft; test account is suspended and its sessions revoked. The test bio is hidden through account status. No test fan signup was submitted.
- Separate Stripe products/prices created: $8, $19, $39, $99, $199 USD monthly. Artist/Pro Artist have seven-day trials. Dedicated billing portal and signed webhook configured. Secrets encrypted in protected server-side settings.
- Live signed webhook returned 200; invalid signature returned 400. Internal trial Checkout returned 200, subscription/USD/amount due 0, and was expired without payment. No subscription purchase or real card charge was made. Stripe-origin subscription lifecycle/invoice delivery and an actual automatic library save remain unverified.
- Public campaign HTML included server-rendered title, canonical URL and Open Graph metadata.
- Local focused suite: 105 passed, covering existing TRB campaign/retired URL/provider controls plus new account isolation, publishing gates, plan limits, email access, price/customer ownership, invalid signatures, password byte limits, encryption and reminder persistence with outbound mail mocked.
- Both CRACO builds compiled successfully with ESLint plugin disabled; this is build evidence, not lint success.
- Browser viewport override did not take effect in this runtime. Mobile CSS exists but a true mobile viewport was not verified.

## Feature boundaries

This launch provides campaign links, released listening destinations, the artist bio editor, fan service reminders, optional authorized Spotify automatic save, audience access/export, campaign analytics, plan limits and admin moderation.

Future Save, additional Spotify follows, custom domains/subdomains, custom stores, team/artist-folder permissions, contests/action pages, retargeting, localization/territory redirects, Mailchimp/ActiveCampaign syncing and the other advanced features in the supplied comparison are not implemented. Pricing labels these as in development rather than active benefits. Business tiers currently expose the listed core tools and email/history limits; roster/team tooling is not active.

Automatic UPC discovery is paid-only, starts on/after release day, checks hourly, stops at four confirmed destinations, and retains artist manual sync. A separate daily allowance defaults to 25 lookup operations across TRB Links (an operation can call multiple providers), adjustable in admin. Existing main TRB provider cooldowns remain active.

Live signup verification/reset/fan-email inbox receipt was not tested. Automatic approval review blocked the live fan-signup test because it could create a production reminder or send to an unverified address; local persistence tests used mocked email instead.

## Rollback

Initial main backend/source/build backup: `/home/ubuntu/trb-rollbacks/ffm-site-20261015`. The fresh, single-condition middleware update has its own server backup there. Previous standalone build: `/home/ubuntu/trb-ffm/frontend/build-before-final`. Nginx FFM is a separate vhost; disabling it does not require changing the main domain vhost. Preserve new FFM account data if rolling back code.

## Admin account editor — 2026-10-15

`Edit account` now supports account name, email, manual email verification, active/suspended status, staff notes and a separate plan-access override. Overrides may expire; expiry or removal returns access to the current subscription. Setting an override never changes Stripe subscription data or charges. The dialog states this explicitly.

Changing email resets verification unless the admin explicitly verifies the new address. Email/verification changes and suspension revoke sessions and outstanding account tokens. Duplicate emails return a conflict. A revision guard rejects stale admin edits. Profile changes and the last 100 audit entries are written atomically to the FFM account, including actor identity and before/after fields. Main TRB users and payment records are untouched.

Focused account/FFM suite: 33 tests passed. Frontend production compilation uses the latest production source snapshot plus the account editor file; unrelated frontend sources are preserved. Backend deployment checks the baseline module hash before replacement and retains a rollback.

Live account-editor check: opened the new dialog from the admin account list, saved a staff note on the suspended internal QA account, then reopened the dialog and verified persistence. No real customer details, plan grants or Stripe subscriptions were changed during this check. Both sites passed health checks and the backend remained active. Screenshot: `trb-ffm-account-editor.jpg`.
