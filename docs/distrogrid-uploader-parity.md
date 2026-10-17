# DistroGrid uploader and API parity

Updated October 7, 2026.

## Shared implementation

DistroGrid renders `frontend/src/pages/Upload.js`, the first-party TRB uploader, for new and editable artist releases. Both Simple and Normal modes, metadata, artist mapping, artwork, codes and rights, splits, track credits, lyrics, file selection, draft saving, and review come from that component. `frontend/src/distrogrid/trbUploader.js` adapts transport and response fields to the tenant API. The branded workspace shell and tenant approval stage remain DistroGrid specific.

Backend tenant routes delegate to the existing TRB handlers for artwork, audio, motion artwork, Dolby Atmos, instrumental alternates, Apple Digital Masters, agreement documents, and submission attachments. Release metadata uses TRB's model, normalization, and code validators. Supplemental asset paths and QC results are retained from trusted stored assets; client input cannot forge them.

Artist submission enters label review. Label approval moves a live release into TRB's staff queue. API submission also requires artwork, track audio, writers and rights, and enters staff review. Sandbox releases are marked and excluded from the ordinary live queue/export checks.

## Developer API

Public base: `https://distrogrid.therecordbase.com/api/v1`.

- Machine-readable schema: `GET /openapi.json`.
- Scopes, fields and webhook contract: `GET /reference`.
- Test and live API keys remain separate and tenant scoped.
- Release creation and submission require `Idempotency-Key`.
- Create retries recover the same release even if the response record was interrupted.
- Per-minute and monthly counters increment atomically and preserve prior usage.
- Analytics: `GET /analytics/streams`, scope `analytics:read`.
- Bank summary and statements: scope `royalties:read`; sandbox cannot read live financial entries.

## Webhooks

Events: `release.moderation.completed` and `delivery.status.changed`.

Verify `X-DistroGrid-Signature` against HMAC-SHA256 of `X-DistroGrid-Timestamp + '.' + raw_body`. The signature is prefixed `sha256=`. Use `X-DistroGrid-Event-Id` for deduplication and reject stale timestamps.

- Signed test event: `POST /webhooks/{id}/test`.
- Delivery history: `GET /webhooks/{id}/deliveries`.
- Retry failed delivery: `POST /webhooks/{id}/deliveries/{event_id}/retry`.
- The staff portal exposes equivalent test/history/retry controls.
- Maximum 10 automatic attempts. Retry delays: 60, 120, 240, 480, 960, 1920, 3600, 3600, 3600 seconds, subject to worker scheduling.
- DistroGrid dispatch runs in the existing 30-second webhook worker.
- Paused tenant deliveries stay pending; disabled endpoints do not receive queued deliveries.
- Delivery snapshots include release identifier, current provider/export status, UPC, track ISRCs, store statuses and DSP links when available.

## Verification

45 focused tests passed against the exact production-based backend candidate. They cover authenticated HTTP routes, real TRB file validation/storage, artwork/audio, supplemental upload/download/delete, label changes and approval, sandbox isolation, scope enforcement, quota limits, idempotent recovery, and a real localhost HTTP webhook receiver that validates HMAC and retries a 503 response with the same event ID.

The frontend compiled successfully from the current production sources with the focused patch. ESLint was disabled for the deployment-compatible CRACO build; this is compilation evidence, not lint evidence.

An isolated browser session rendered both TRB upload modes, saved a draft, reopened it in the editor, and loaded the staff API/webhook settings. No customer release, live royalty balance, paid checkout, or provider submission was used for testing.

Provider delivery and paid add-ons continue to use the existing TRB integrations. This verification does not claim a new paid transaction, customer endpoint delivery, or release arrival at a DSP. Existing manual provider completion requirements for specialized assets still apply.

## Production rollout

Deployed the eight focused source files and the compiled frontend. The systemd service `therecordbase-backend` is active and running with no automatic restarts after the rollout. The previous source and build are backed up at `/home/ubuntu/trb-backups/dg-parity-20261007-021112`.

Live checks confirmed:

- `/api/v1/reference` and `/api/v1/openapi.json`: HTTP 200; schema advertises 26 paths including supplemental audio, webhook test/history/retry, analytics and bank.
- Unauthenticated release API and tenant session reads: HTTP 401.
- Served `main.4b3a7712.js` and `9633.bc09ed02.chunk.js` hashes match the built artifacts.
- All eight production source hashes match the verified deployment manifest.
- Holy House Records tenant context and branded sign-in render successfully; enabled public artist signup is visible.

Exact source diff: `ops/patches/distrogrid-trb-uploader-parity-20261007.patch`.

## Public API documentation rollout — October 7, 2026

Public readable documentation is available at https://distrogrid.therecordbase.com/docs without an account. It is linked from public navigation, the Developers page, the workspace sidebar, and staff API settings. Mobile workspaces expose documentation and eligible API/webhook tools above the page content. `/docs` is reserved as a platform route and tenant slug; `/developers/docs` redirects to it.

The page covers authentication and scopes, draft/upload/submission examples, UPC/ISRC fields, supplemental assets, signed webhook payloads, raw-body signature verification, test/history/retry routes, retry intervals, limits, and errors. Its searchable endpoint reference loads the deployed OpenAPI schema. The schema now identifies public operations, exact operation scopes, required Authorization headers, required create/submit idempotency headers, and supported metadata fields. Public Platform navigation returns to the homepage section.

Verification:

- 47 focused tests passed against the exact production-based backend candidate, including the documented release example and schema/auth contract.
- Production-based frontend compiled successfully with ESLint disabled; this is compilation evidence, not lint evidence.
- Isolated browser checks confirmed endpoint search and expansion, staff docs links, mobile workspace API/docs access, and public mobile navigation.
- Live `/docs`, `/api/v1/reference`, and `/api/v1/openapi.json` returned HTTP 200. The reference advertises 26 paths.
- Protected unauthenticated release and tenant-session routes returned HTTP 401.
- Live browser rendered public docs, expanded webhook registration with required Authorization and `webhooks:manage`, and reported no console errors.
- All five deployed source hashes matched the verified candidate. Served `main.c2cbbea7.js` and `4300.8f7cf197.chunk.js` matched the compiled artifacts.
- `therecordbase-backend` was active/running with `NRestarts=0`.
- Backups: `/home/ubuntu/trb-backups/dg-docs-20261007-022711` (documentation rollout) and `/home/ubuntu/trb-backups/dg-docs-20261007-022844` (final frontend navigation correction).
- Live screenshot: `docs/verification/distrogrid-api-docs-20261007.jpg`.

Paid checkout, customer receiver delivery, and a new live DSP delivery were not exercised in this documentation rollout.

## Differentiated DistroGrid plans — October 7, 2026

Portal and API products retain their existing prices and capacity limits. Every higher tier inherits all lower-tier features and adds capabilities. Pricing cards display tier highlights; the comparison table reads features and capacities from the same catalog used for tenant entitlements. The offline fallback catalog was synchronized. The overview displays both purchased product feature sets.

| Tier | Additional capabilities |
| --- | --- |
| Starter portal | Branded portal, signup/approval, shared TRB uploader, delivery and statements, standard support |
| Pro portal | Catalog CSV export and existing TRB catalog linking; priority support |
| Scale portal | Owner/admin tenant activity audit dashboard; unlimited staff |
| Enterprise portal | All Scale features, custom capacity, dedicated onboarding and a separately scoped SLA |
| Launch API | Core release/upload/submission/read APIs, aggregate analytics, signed webhooks and test/live environments |
| Growth API | Per-release stream/revenue reporting and catalog CSV exports; priority support |
| Scale API | Monthly request usage and key/webhook capacity diagnostics; named technical contact |
| Enterprise API | All Scale features, custom throughput, dedicated onboarding and a separately scoped SLA |

Content ID requests remain part of the shared uploader on all portal tiers, subject to rights and staff approval. Pro catalog linking refers specifically to `/catalog-transfer/preview` and `/catalog-transfer/import`, rather than manual transfer metadata in the uploader.

New feature gates and controls:

- Pro+ portal catalog export: `GET /api/distrogrid/tenant/catalog.csv`. Artists receive their own live records; staff with release-view permission receive tenant records. CSV formula cells are escaped.
- Scale+ portal activity: `GET /api/distrogrid/tenant/activity`. Owner/admin role plus team-management permission required. Only action/actor/target/time summaries are exposed; internal before/after payloads are omitted.
- Growth+ API reporting: `GET /api/v1/analytics/releases`, scope `analytics:read`. Use `limit` and `after=next_cursor` to read subsequent pages.
- Growth+ API export: `GET /api/v1/catalog/export`, scope `releases:read`, `text/csv` response.
- Scale+ API diagnostics: `GET /api/v1/usage`, scope `webhooks:manage`. Counts describe tenant monthly usage/capacity across both key environments, as explicitly stated in the response.
- Public OpenAPI lists `x-required-features` as well as required scopes. The readable docs display and search feature requirements.
- A tier upgrade does not bypass role/scope/ownership checks. Features are checked on the backend even when a client manually calls a hidden endpoint.

63 focused tests passed against the production-based candidate: all-tier feature inheritance, lower-tier 403 responses, eligible-tier access, scope checks, reporting pagination, tenant/environment isolation, artist CSV ownership, audit role/privacy checks, and existing uploader/webhook regressions. Frontend compilation succeeded with ESLint disabled. Isolated browser verified both pricing products and the Scale activity panel. Live browser verified distinct Portal/API card highlights and the new plan requirements in docs with no console errors.

Deployed five focused sources, followed by the backend pagination completion. All final source hashes matched the verified candidate. Public plan/reference/schema returned 200; new protected APIs returned 401 without credentials; OpenAPI advertises 29 paths and the reporting cursor. Served `main.6816b754.js` and `4300.ded862c8.chunk.js` matched the build. Backend is active/running with `NRestarts=0`.

Backups: `/home/ubuntu/trb-backups/dg-plans-20261007-023900` and `/home/ubuntu/trb-backups/dg-plans-20261007-024207`. Source diffs: `ops/patches/distrogrid-plan-features-20261007.patch` and `ops/patches/distrogrid-plan-reporting-pagination-20261007.patch`. Live pricing screenshot: `docs/verification/distrogrid-plan-features-20261007.jpg`.

## Final connectivity check — October 8, 2026

Fetched the exact current production backend, app routing, shared TRB uploader, and DistroGrid frontend. All 63 existing focused tests passed against that production snapshot. Live public pages, plans, API reference/schema, protected routes, custom-domain HTTPS, and webhook worker startup logs also passed their checks.

The final browser audit found that Forgot password was informational only. Added working artist and staff recovery with `POST /api/distrogrid/auth/forgot-password` and `POST /api/distrogrid/auth/reset-password`. Recovery emails use the tenant's verified sender when configured, otherwise the platform sender. Links use trusted tenant URLs, carry the token in the URL fragment, expire after 30 minutes, and store only a token digest. Consumption atomically changes the password, removes the token, and increments a session version to invalidate previous access and refresh sessions. Requests have a 60-second cooldown and a three-per-hour account limit; unknown, disabled, wrong-portal and limited accounts receive the same response. Recovery fields are excluded from public user representations.

Reserved the recovery routes in platform routing and portal-slug validation. Added the email-request and new-password forms with artist/staff sign-in paths and support contact. Existing sessions remain compatible until a password reset occurs. Suspended tenants cannot log in or refresh.

### Verification and deployment

- **71 focused tests passed** against the exact production-based candidate, including artist/staff recovery, single-use and expired tokens, session revocation, UTF-8 password limits, rate limits, email-provider failure, sender selection, tenant isolation, and the existing uploader/API/webhook/plan checks. Email delivery was mocked; webhook tests used a local HTTP receiver. Warnings concern the short isolated JWT fixture secret and pytest plugin import order.
- Backend Python syntax passed locally and on the production virtualenv. Frontend compiled successfully with the production backend/staff-chat settings and ESLint disabled; this is compilation evidence, not lint evidence.
- Isolated browser confirmed the reset request confirmation and new-password form, retaining its token after clearing the URL fragment. No real customer password or inbox was changed.
- Deployed four narrow production-based source files with hash guards, backup, backend restart, readiness checks, and rollback protection. Backup: `/home/ubuntu/trb-backups/dg-recovery-20261008-132745`. Reviewable diff: `ops/patches/distrogrid-password-recovery-20261008.patch`.
- Post-deploy source hashes match. Served `main.a8be3944.js` and DistroGrid `4300.839fa6bf.chunk.js` match the compiled build. Public docs/reference/schema and plans return 200. The 29 documented API paths include upload assets, webhook tests, analytics and bank. Protected routes reject unauthenticated requests; plan features strictly increase across tiers.
- Recovery endpoints return validation errors for empty requests on both `distrogrid.therecordbase.com` and `label.jaxonwestmusic.com`, confirming the actual routes are mounted without requesting any customer's reset.
- Live browser followed Forgot password from the Holy House sign-in page to its branded recovery form with no console errors. Screenshot: `docs/verification/distrogrid-final-check-20261008.jpg`.
- `therecordbase-backend` is active/running with `NRestarts=0`, started at `2026-10-08 13:27:47 UTC`. Since that start, no DistroGrid webhook-loop errors, TRB delivery-webhook-loop errors, or Python tracebacks were observed. Platform email credentials are configured and the JWT secret meets the 32-byte check; no secret values were printed.

Actual DSP delivery, paid checkout, payout execution, customer webhook receiver delivery and real inbox receipt were not exercised by this final check. These remain external integration checks, distinct from the passing isolated flow tests and live route/process/browser evidence.
