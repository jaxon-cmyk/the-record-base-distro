# TRB-wide automatic store-scanning policy — 2026-10-17

Applied the already-deployed standalone FFM policy to the distribution platform:
- Future releases are excluded from automatic discovery and bulk store sync.
- Four valid store destinations stop automatic discovery at any age.
- After more than seven calendar days, three valid destinations stop automatic discovery. Exactly seven days retains the four-link threshold.
- Older releases below three destinations remain eligible under existing budgets/cadence.
- Individual artist force scans remain available. Known Spotify targets can still complete consented library saves; store-scan completion does not disable fan notifications.

Changes: backend/presave_campaigns.py shared cutoff and artist response completion flag; two narrow backend/server.py changes for the legacy Spotify fallback and admin queue filtering; distribution campaign/admin UI filters/status copy. Standalone FFM was already compliant and is unchanged this turn.

Validation:
- 184 focused tests passed across both engines and retired-share-link behavior, including cutoff boundaries, manual overrides, legacy Spotify lookup skipping and admin queue filtering with invalid legacy URLs.
- Production-module runtime probe using a disposable real Mongo database validated bulk selection: release-day/day-seven/old-two included; future/old-three excluded. Lookup mocks recorded no calls for skipped rows or the legacy Spotify fallback, and one explicit manual lookup. Verified standalone FFM helper agrees. Disposable database dropped; no paid provider requests or customer data changes used for testing.
- Main production Python compile passed. therecordbase-backend active after restart.
- Before frontend changes, all 299 first-party source files in deployed source maps matched the production checkout. Only the two intended frontend files changed. Main CRACO compiled successfully with ESLint disabled (not a lint pass); main.e47c8c47.js verified on the distribution /account route and admin /admin/presaves. The public homepage SEO snapshot remains HTTP 200 with its retained older bundle/assets, intentionally preserved. SEO/robots/sitemap and prior static chunks preserved.
- Authenticated browser admin/presaves rendered after rollout; captured browser error log empty. Standalone Company API schema HTTP 200.
- Source/build rollback: /home/ubuntu/trb-rollbacks/trb-wide-scan-20261017. Server deployment was generated from the fresh production baseline and altered only the two intended snippets, preserving unrelated local/live changes.
