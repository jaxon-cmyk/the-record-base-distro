# Bio Links and pre-save campaign rollout — October 14, 2026

Deployed the Bio Links public-page/editor upgrade and a new artist-owned pre-save campaign system at `/pre-saves`. Campaigns support either an owned TRB catalog release or music distributed elsewhere. Artists enter a title, artist, date, artwork, optional ISRC, and store links; an ACRCloud Metadata lookup accepts a store URL, ISRC, or title/artist query and presents candidates for review before applying them. The artist-selected source album/track URL is retained when matching other stores.

Published campaigns use `/pre-save/c/{slug}`. Before release day, fans can join the release list or expressly connect Spotify. Email signup alone does not save to Spotify. A known store URL does not falsely mark an upcoming release as already live. After release day, store links become listening buttons.

Spotify fan callbacks use the existing registered public callback URI, 15-minute one-use sessions, and library-write permission. New campaign refresh tokens are encrypted; artist/public responses omit them. The leader-owned background worker processes pending campaigns after release day, supports confirmed Spotify album or track URLs, resolves exact ISRC matches when links are missing, writes through `PUT /v1/me/library`, rotates refresh tokens, records completion, claims jobs, delays retries, and stops retrying expired connections until reconnection. The worker also handles legacy TRB pre-save signups. Identity/address changes are locked after campaign fans connect.

## Deployment

Production uses `therecordbase-backend` under systemd. Built from the current production frontend baseline with only the authorized feature files and additive navigation/routes. The backend patch replaces Bio Links/pre-save feature symbols and adds the campaign module, router, and lifecycle hooks; unrelated production changes were preserved. Source hashes were verified before each deployment, and source/build snapshots were retained.

- Main rollback: `/home/ubuntu/trb-rollbacks/bio-presave-20261014T181920Z`
- Worker reliability rollback: `/home/ubuntu/trb-rollbacks/presave-worker-20261014T182850Z`
- Served main bundle: `/static/js/main.d26a4880.js`; SHA-256 matched the deployed build.
- Backend was compiled with production `.venv/bin/python`, restarted, and reported `active`; local and public API health checks passed before and after the frontend switch.

## Provider setup and verification

Created the user-approved ACRCloud token `TRB pre-save metadata` with the displayed `metadata`/`read-metadata` scopes and installed it directly over SSH into protected `/etc/therecordbase/backend.env` as `ACRCLOUD_METADATA_TOKEN`. No secret was committed or printed. The initial proposal to copy the secret into a remote temporary file was rejected by automatic approval review; direct protected installation succeeded instead. The local temporary credential capture was removed.

A live ACRCloud request from production returned HTTP 200 and Spotify, YouTube, and Deezer metadata for sample ISRC `USIR10211036`. A signed-in live TRB editor lookup returned the corresponding match and reviewed platform links. The verification draft was discarded without creating/publishing a customer campaign.

Fresh Spotify app authentication returned HTTP 200 using both the protected configuration and the credentials loaded by the running API process. The public callback destination is `https://therecordbase.com/api/public/spotify/callback`. Two historical fan refresh connections failed with `invalid_client`; the worker now marks failed expired connections for reconnection instead of retrying indefinitely.

## Tests and browser evidence

- Focused Python tests: **44 passed** across `test_bio_links.py`, `test_smart_link_lookup.py`, and `test_presave_campaigns.py`. Covers ownership, draft visibility, consent, expiry/replay, encrypted token storage, date gating, idempotent saves, token rotation, retry delays, expired connections, exact ISRC matching, source-album preservation, and provider payload validation.
- Local and production-baseline frontend builds: **Compiled successfully** with fresh artifacts. Used `DISABLE_ESLINT_PLUGIN=true` for the existing CRACO/ESLint incompatibility; this is not a lint-success claim.
- Focused diff whitespace check: passed.
- Local browser checks used isolated in-memory campaigns and real campaign handlers for save/signup. Verified match review/apply, save status, upcoming campaigns with pre-existing store URLs, email-only signup, and explicit consent enabling the Spotify action.
- Live signed-in `/pre-saves` and `/bio-links` rendered successfully. Live ACRCloud matching was verified through the artist UI.
- Screenshots are under `artifacts/bio-links-editor-2026-10-14/`: `live-bio-editor.jpg`, `live-acr-lookup.jpg`, and the secret-free `acr-token-created.jpg`.

## Practical limits

A complete live fan OAuth-to-library-save action was not performed on a real Spotify account. Worker/library behavior was validated with mocked provider responses, while real app authentication and real ACRCloud metadata retrieval were validated separately. Automatic library saving currently supports Spotify; the other platforms are metadata/listening destinations. Unreleased recordings may not yet be indexed by ACRCloud. Text-search matches require artist review; automatic matching uses exact identifiers. Campaign email-list signups are stored/countable but do not introduce an email-broadcast workflow. The release picker retains the existing 100-release limit. Public page metadata remains client-rendered.

Official contracts consulted: https://docs.acrcloud.com/reference/metadata-api and https://developer.spotify.com/documentation/web-api/reference/save-library-items.
