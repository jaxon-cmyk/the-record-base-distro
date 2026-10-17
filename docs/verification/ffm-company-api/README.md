# TRB Links Enterprise Company API — 2026-10-16

## Delivered

- Admin → TRB Links → Edit account exposes Enterprise maximum users (1–250, including owner) and Enable company API access. Both settings are validated, revision-protected and included in existing admin audit history. Maximum users applies only on Enterprise. API access requires an active, verified Enterprise owner AND explicit enabled switch; existing accounts default off. No real company was enabled or issued a key during this rollout.
- Company owners manage scoped, expiring keys at https://ffm.therecordbase.com/developers. Keys are shown once, stored as HMAC hashes, limited to 25 active keys and revocable. Scope list: links.read/write, folders.read/write, bios.read/write, analytics.read. Optional owned-folder restrictions. Keys cannot administer users, billing, teams or fan-contact exports.
- API base https://ffm.therecordbase.com/api/ffm/v1. Nine operations: paginated list/create/read/update links, paginated list/create folders, read/update selected bio, read analytics. Same campaign validation, slug uniqueness, publishing gates and Spotify music-consent locks as the artist editor.
- Authorization: Bearer trb_ffm_live_…; session cookies do not authenticate company endpoints. Selected folder is checked against the company AND key restrictions before service delegation. No cross-company or root fallback for restricted keys. Flag, plan, status, verification, key expiry and revocation checked each request.
- POST idempotency caches successful results for 24h per key/workspace/method/path; equivalent JSON formatting is canonicalized. Changed payload or pending request gives409. Rate limits60/minute and10,000/UTC day/key, returning Retry-After for429. Metadata/provider budgets unchanged.
- Public docs https://ffm.therecordbase.com/developers/docs load endpoint table/scopes from live generated OpenAPI https://ffm.therecordbase.com/api/ffm/v1/openapi.json. Link/folder response models and strict request schemas are included. Copyable curl examples use the same JSON fixtures as integration tests.

## Validation

- 143 focused tests passed across test_ffm_api.py, test_ffm_business.py, test_ffm_site.py, test_ffm_workspace.py and test_presave_campaigns.py. Final docs/schema assertions also passed in the17-test API file.
- Deployed code was tested via HTTPX ASGI against actual Mongo in a disposable database, using real hashed fixture sessions and bearer authentication. Passed admin enable/disable and maximum-user update, key hashing/list redaction, cookie rejection, idempotent folder/link creation, publication, bio, analytics, schema, pagination validation, foreign-company isolation, restricted/scoped keys, key revocation, minute/day limits. QA database removed; no mail/provider library actions or live company-account changes.
- curl examples extracted from rendered live docs passed sh -n. All example payloads validated and corresponding operations ran through the actual API routes in the database-backed probe. Not an authenticated external-company call through the public proxy.
- Separate FFM build compiled successfully. Admin build compiled on the production frontend source/dependencies, changing only src/pages/admin/FFM.js. Source maps of the previously served main build were compared against299 implemented source files: only that admin file differed. ESLint disabled for both builds; these are compilation results, not lint success.
- Existing main public/SEO artifacts preserved byte-for-byte; old hashed assets retained for already-open tabs. backend/server.py unchanged SHA256951aececa90721d25837880769b1593469a686bcac9274614011240e535bdf36.
- Public deployed schema returned200: version1.0.0,9operations,11 request/response schemas. Public links endpoint without bearer returned401. systemd therecordbase-backend active.
- Browser: live admin form showed API switch off and max25; closed without saving. Current account was already Enterprise when inspected. Key manager correctly showed access-disabled state and no keys. Docs displayed all nine live endpoint/scope rows and code examples. Main authenticated account page loaded after the admin build. No console errors in docs/main test tabs; Chrome emitted extension listener-channel noise in admin tab.

## Rollback and boundaries

/home/ubuntu/trb-rollbacks/ffm-company-api-20261016 retains backend ffm_site.py/ffm_business.py, old FFM source, admin FFM.js, main-admin-build and ffm-build. New ffm_api.py is mounted only through ffm_site. Restoring old ffm_site unmounts the API. Added ffm_api_keys/usage/idempotency collections do not touch TRB distribution keys or billing.

No arbitrary company provisioning, subscription changes, customer notifications, live fan saves or metadata scans were performed. Scoped API workflows and settings persistence were verified in the isolated database; user controls actual access decisions in the live admin.
