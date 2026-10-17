# Company API statistics and reliability verification — 2026-10-16

Deployed standalone TRB Links API and docs only. Main website frontend and backend/server.py were not deployed or edited for this task.

## Changes

- `/api/ffm/v1/analytics` has a declared response model, workspace ID, generation timestamp, unique visitor count, period-cohort campaign signup/Spotify connection/save counts, and campaigns with no traffic.
- Signup lookup starts from workspace-owned campaigns; aggregated response never includes fan emails or credentials. Multiple selected services count once per campaign signup. These are TRB page/pre-save statistics, not DSP streams.
- Removed silent 10,000-row aggregation truncation; event aggregations and signup lookup have 15-second database execution limits.
- Concurrent creation of quota buckets retries the atomic increment after DuplicateKeyError.
- Storage/timeouts produce 503, Retry-After and request ID; handled authentication/validation failures and successful responses have request IDs.
- Uncertain idempotent mutations retain pending markers. Retries return 409 rather than repeat a potentially committed mutation. This deliberately requires resource inspection/support for unresolved outcomes, not an automatic replay guarantee after a crash. Retention remains 24 hours.

## Evidence

- 147 focused tests passed: ffm_api, ffm_business, ffm_site, ffm_workspace, presave_campaigns. Includes injected storage outage, quota race and uncertain mutation tests.
- Standalone CRACO build compiled successfully with DISABLE_ESLINT_PLUGIN=true; this is compilation, not a lint pass. Served bundle `main.5a74858f.js` contains current stats/retry documentation.
- Real MongoDB + ASGI disposable database probe passed actual create/update/publication/bio/idempotency/scope/admin/revocation/quota operations and nonzero analytics. Verified repeated/orphan clicks, 50% CTR, bio totals, date filtering, all-time history, signup-only campaigns, multi-service signup deduplication, no private fields and foreign-company isolation. Disposable database dropped.
- Public authenticated HTTPS probe passed nonzero traffic/CTR, 12 simultaneous link reads, scope rejection, invalid range (422), request/rate headers and immediate key revocation. Short-lived read-only fixture key/account/campaign/events/usage records deleted in finally. No customer keys or accounts changed. Public write operations were tested through ASGI and real Mongo, not a customer account over public HTTPS.
- Live OpenAPI contains AnalyticsOutput, SignupStats and 503 response declarations. Docs rendered nine operations and the updated stats definitions; browser error logs empty. Screenshot: stats-docs-live.jpg.
- Production Python compilation passed. `therecordbase-backend` active after restart. Rollback source and FFM frontend saved at `/home/ubuntu/trb-rollbacks/ffm-api-stats-20261016`. Prior static assets retained for open tabs.

This verifies tested behavior, not unlimited capacity, a long-duration load test or an uptime guarantee. Provider availability/rate limits and actual Spotify saving were not changed or retested here.
