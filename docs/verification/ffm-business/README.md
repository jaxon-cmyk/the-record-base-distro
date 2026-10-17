# TRB Links business plans and pricing — 2026-10-16

User approved folders, team permissions and launch pricing of $5/$12/$25 artists, $49/$99 businesses, Enterprise by quote. Existing subscribers retain their agreed price.

## Reference and rationale

Reviewed https://www.feature.fm/pricing and https://www.feature.fm/pricing/business in the browser. Monthly artist prices displayed $8/$19/$39, business $99/$199, Enterprise custom. Their business offerings include artist folders, team roles and advanced marketing features. TRB launch pricing is approximately 36–38% lower for artist plans and 50% lower for business plans. This is competitive launch positioning based on current feature scope, not a verified cost-margin calculation. Actual provider/email/support costs have not been modeled. Annual plans were not introduced.

## Delivered

- Business artist folders with independent campaign ownership, one bio per folder, insights, audiences and workspace switching. Existing personal campaigns stay in their original workspace with unchanged URLs.
- Marketer: five total account seats including owner; two collaborators per folder. Pro Marketer: ten total account seats including owner; folder grant ceiling ten (account seat cap still applies). Pending invitations reserve seats.
- Verified-email invitation acceptance, seven-day expiry, single-use tokens stored hashed, viewer/editor roles, account or selected-folder grants. Fan-contact read/export is a separate opt-in permission. Owner can edit/revoke permissions and revoke pending invites. Invitations generate shareable links; no automatic email delivery is claimed.
- Every selected workspace request rechecks membership, owner business-plan entitlement and operation permission. Revocation and downgrade block access. Billing, account administration and team administration stay on the signed-in person's own account. Audit events record changes.
- Enterprise is a real admin-assignable entitlement, not a self-service $0 subscription. Defaults to 25 total seats; custom allowance 2–250 supported by existing admin PATCH API via enterprise_team_limit. Current admin account editor exposes Enterprise plan assignment, expiry and notes; custom seat count has no new form field in this rollout.
- Admin account editor's Enterprise option verified live without saving any account changes.
- New Stripe Prices on existing isolated FFM products. Catalog retains legacy_price_ids for renewal/webhook entitlement resolution. Existing subscriptions/customers were not updated. Dedicated FFM portal offers the current price for each product; Stripe permits one price per billing interval per product in that selector.
- Price-aware pending checkout reuse and idempotency avoid returning an obsolete-priced checkout.

## Verification

- 126 focused tests passed across test_ffm_business.py, test_ffm_site.py, test_ffm_workspace.py and test_presave_campaigns.py.
- Database-backed integration: deployed code through ASGI against a disposable Mongo database, with process-local fixture authentication. Passed folder creation/rename, workspace separation, invite email matching/acceptance/replay, folder-scoped viewing/editing, contact gating, bio, insights, CSV export and immediate revocation. Database removed afterward. No real account membership changes, emails or provider library actions.
- FFM CRACO build compiled successfully with ESLint disabled; not a lint claim.
- Live Stripe Checkout verified $49 USD monthly, unpaid, no subscription, then expired without payment. Every new price's amount/currency/interval was checked while provisioning.
- Live authenticated Artists & team page shows account seat usage, folder form, role/scope controls and separate contact permission. Public artist and business pricing verified. Existing main admin dialog dynamically exposes Enterprise. No real invitations created during browser checks.
- Final bundle: main.12165f81.js / main.607ce651.css. FFM config returns all new prices and custom Enterprise. systemd service active; main homepage successful.
- Main server.py SHA256 unchanged: 951aececa90721d25837880769b1593469a686bcac9274614011240e535bdf36. Main frontend bundle and source were not deployed.
- Tax handling remains unchanged. Tax registration/collection configuration needs its own review before any change.

## Rollback

/home/ubuntu/trb-rollbacks/ffm-business-20261016 retains ffm_site.py, ffm_bio.py, original ffm source, prior FFM build and billing-catalog.json. Reverting the price catalog alone can retain legacy IDs and should not remove webhook recognition for subscriptions created under v2. The new ffm_business module is mounted only through ffm_site. Existing campaign module and main runtime were not overwritten.
