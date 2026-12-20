# The Record Base (TRB): platform map
Snapshot: 2026-12-06. Paste this file at the start of a new Claude session for context.

## Ops and deploy (read first)
- Server: Oracle VM ubuntu@161.153.8.124, repo /home/ubuntu/the-record-base-distro
- Backend: FastAPI + Mongo (Motor), service `therecordbase-backend` (systemd, ops/pm2/start-backend.sh), venv .venv
- Backend env: /etc/therecordbase/backend.env (root only, KEY=VALUE, not shell-sourceable)
- Frontend: React (CRA/craco). Build on the server:
  - `cd frontend && DISABLE_ESLINT_PLUGIN=true BUILD_PATH=/tmp/distrogrid-theme-build TRB_SEO_AFFILIATE_API=... npm run build:trb`
  - then `rsync -a --delete /tmp/distrogrid-theme-build/ build/`
- Restart the backend only when Python changes: `sudo -n systemctl restart therecordbase-backend`
- Upload files with tar over ssh using bash, not zsh (zsh doesn't split file lists)
- Back up first, to /home/ubuntu/deploy-backups/<name>-<timestamp>
- NEVER run ops/deploy/redeploy-production.sh: it resets to origin/main, which lacks DistroGrid and all recent work
- Nothing since Sep 18 snapshot is committed; branch fix/safety-cleanup has uncommitted work
- Server-only patches (local copies hold the user's other uncommitted work):
  - backend/server.py: royalty patch, Spotify pause patch
  - frontend/src/lib/api.js and frontend/src/App.js
- Don't ship the user's unrelated uncommitted work: FFM, ToolOst, Selah, LinksConnect in App.js, legal draft in lib/api.js
- Tests: `MONGO_URL=mongodb://127.0.0.1:27017 DB_NAME=trb_ci JWT_SECRET=<32+ chars> python -m pytest backend/tests --ignore=backend/tests/test_selah_integration.py -k "distrogrid or queue or royalt or earning or bank or presave or spotify"` (260 pass)
- Local preview: .claude/launch.json "frontend" on :3600; DistroGrid at http://distrogrid.localhost:3600 (no local backend, 404s expected)

## Domains
- therecordbase.com: main site, artist and label app
- admin.therecordbase.com: staff admin panel
- distrogrid.therecordbase.com: DistroGrid white-label platform
  - /{portal-slug} or a custom domain: a label's portal
- TLS certificates valid to Feb 24 2027; HSTS on; no Content-Security-Policy header

## Public website
- Marketing:
  - home, /pricing, /features (+ release-command-center, smart-links, bulk-upload, fan-crm, label-branding, team-workflow, support-status), /product-suite
  - /solutions/artist|label|manager, /labels, /music-distribution-for-labels, /how-distribution-works
  - /stores, /compare, /why-switch, /switch-from-distrokid, /distrokid-alternative, /tunecore-alternative, /case-studies
- Company:
  - /careers, /news, /podcasts, /roadmap, /status (public health board), /trust, /security, /book-demo, /contact
- Legal:
  - /terms, /privacy, /privacy-center, /copyright-policy, /dmca, /takedown, /community-guidelines, /verification-policy, /sponsored-content-policy
- Plans: TRB Select (apply), TRB Core, TRB Grow, TRB Music Group (prices come from the backend)
- Developers: /developers, /api-docs, /api-portal, /docs

## Artist and label app (signed in)
- Onboarding: /signup, /onboarding/plan|profile|enterprise, /login, invites
- Releases:
  - /upload (multi-step uploader), /upload/bulk and /bulk-upload, /music, /music/:id/command-center (Release Command Center)
  - /catalog, /catalog-migration, /delivery, /dsp-delivery, /metadata-health-check
- Money: /bank (balance, payouts), /finance, /billing (Stripe), /payment/success
- Rights: /content-id, /contentid, /takedown, /verification/:releaseId, /tools/acrcloud-scanner
- Promotion:
  - Pre-saves: /pre-save/:releaseId, /pre-save/c/:slug, /pre-saves
  - Smart links: /s/:releaseId
  - Also /bio-links, /fans, /artist-site, /website, /artist-profile, /giveaway, /awards and /award-wall, /music-note-badge
- Team and label: /team, /managers, /artists, /enterprise/* (dashboard, catalog, finance, QC, team, Vevo, bulk upload)
- Video: /videos, /vevo, /vevo/create, /video-network
- Other: /mastering (Apple Digital Masters via a provider), /tools, /support (TRB Desk tickets and articles), /social (TRB social feed), /store and /dummy-store, /account, account standing and ban status
- Side programs: /trb-music-group (submit and dashboard), /trb-select, /instant-claim, /cmg, /mafa, /mfeb, /freelance, /ourdesigns, /alarm, /links-connect

## Admin panel (admin.therecordbase.com)
- Releases: queue, releases, moderation, risk-queue, needs-attention, receiving, export (ToolOst/DDEX), ddex and ddex-test-creator, sandbox-upload/export/test-queue, takedowns, lyrics, content-id, acrcloud-scanner, presaves (store sync)
- People: users, staff, site-staff, account-managers, special-access, enterprise-access and enterprise-access-portals, demo-accounts, affiliates, partners
- Money: bank (payout approvals), billing
- Content: news, podcasts, careers, help-articles, marketing, social, artist-awards, award-wall, roadmap, added-updates, store, ourdesignsadmin
- Company: boardroom and documents, owner-vault, legal, compliance, company-policies, calendar, staff-chat (Rocket.Chat), staff-help and staff-helper, staff-menu, tickets, status components
- Platforms: distrogrid (tenants, queue, billing and Stripe, royalties, streaming analytics), ffm, mafa, mfeb, developer

## DistroGrid (white-label distribution for labels)
- Public: landing, /pricing, /developers, /docs (API reference), /apply, /demo (label owner and artist views), /status
- Plans (portal):
  - Starter $100/mo or $1,000/yr, 2,000 releases/yr
  - Pro $199/mo, 5,000 releases/yr
  - Scale $399/mo, 10,000 releases/yr
  - Enterprise custom
- Plans (API, separate): Launch, Growth, Scale
- Label portal:
  - overview, release queue (label approval, then TRB queue), artists, catalog (CSV export), delivery
  - API keys and webhooks (staff only)
  - analytics (streams from TRB uploads)
  - pre-save pages
  - bulk upload: CSV, then files matched by name, then send to TRB
  - royalties (artist balances, payout requests, 7.5% TRB fee), branding and custom domain, branded email, billing (Stripe Checkout and portal), settings and activity log
- Artist portal: releases (shared TRB uploader), Content ID, link an existing TRB catalog, earnings and payouts, analytics, pre-save pages, settings. No API docs.
- Public pre-save page: /p/:slug on the label's portal (email list, store links; Spotify pre-save paused)
- Admin side: tenants, applications, capacity, KYB, billing and Stripe (12 live prices, webhook registered), royalty imports and payout approvals, streaming analytics import with undo
- Code: backend/distrogrid_api.py, frontend/src/distrogrid/*, frontend/src/pages/admin/DistroGrid.js

## Pre-saves and store links
- Module: backend/presave_campaigns.py (worker runs every 60s)
- Spotify pre-save is paused everywhere: switch `SPOTIFY_PRESAVE_ENABLED=true` in backend.env, then restart
  - Spotify's API refuses every call until the developer app owner has Premium; errors began Nov 25
- Store links come from ACRCloud (ACRCLOUD_METADATA_TOKEN):
  - lookup by ISRC, accepted only when the album's UPC matches the release (ACRCloud has no UPC search)
- Fans get release-day emails with store links

## Integrations
- Stripe: live; TRB billing and DistroGrid subscriptions
- Email: Resend (transactional); per-label branded email in DistroGrid
- ACRCloud: metadata API (store links) and audio recognition (scanner)
- Spotify: paused for pre-saves; still used by upload duplicate checks
- Gemini: AI-assisted moderation
- ToolOst: delivery provider (OAuth, live edits, exports); also DDEX and SourceAudio
- YouTube Content ID, Vevo, Rocket.Chat (staff chat)
- Selah: draft-first announcements
- Mobile API: /mobile/* (auth, releases, bank, support)

## Backend layout
- server.py: ~77k lines, 770+ routes; main app
- Feature modules:
  - distrogrid_api.py, presave_campaigns.py, release_auto_review.py, account_moderation.py, moderation_eval.py
  - payout_verification.py, ticket_visibility.py, spotify_request_control.py
  - toolost_oauth.py, toolost_live_edits.py, b2b_api.py (old, not mounted), selah_integration.py
- FFM / TRB Links (standalone links product): ffm_site.py, ffm_bio.py, ffm_business.py, ffm_presaves.py, ffm_tools.py, ffm_domains.py, ffm_connections.py, ffm_subscriptions.py, ffm_api.py

## Open items (2026-12-06)
- Commit DistroGrid and recent work to a branch; until then a main redeploy wipes it
- Spotify developer app owner needs Premium, then re-enable pre-save
- Public /status shows WARNING because Apple Digital Masters is marked "degraded"
- Support center has only 4 help articles
- Signed-in flows not yet clicked through by Claude: admin panel, a real label portal
- No Content-Security-Policy header
