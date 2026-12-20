# Standalone FFM automatic store-discovery cutoff — 2026-10-17

Automatic scans (including the bulk store-sync queue) require a published campaign on or after its release date. Four valid supported store destinations stop scans immediately. Once the release is more than seven calendar days old, three valid supported destinations stop scans. Exactly seven days retains the four-destination threshold. Older releases with fewer than three destinations remain eligible under existing hourly cadence/provider budgets. Explicit artist scans retain their existing force override; fan notifications and consented Spotify saves were not disabled.

Changed backend/ffm_presaves.py only for the service behavior; standalone library tip, home FAQ and Company API docs now describe it. Main TRB distribution scanning code was not changed.

Validation:
- 165 focused tests passed across FFM cutoff, API, business, site, workspace and existing campaign engine tests. The new FFM tests cover future dates, release day, day 6/7/8/30, 0/2/3/4 links, bulk queue selection and explicit override. Provider mocks were not called for skipped old-three campaigns.
- Production Python compilation passed; therecordbase-backend active after restart.
- Deployed-module runtime probe against a disposable real Mongo database confirmed future/old-three exclusions and release-day/day-seven/old-two inclusion in the durable bulk queue. Provider calls mocked: none for skipped campaigns, one on explicit override. Database dropped afterward. No paid provider requests or customer data changes used for verification.
- Standalone CRACO compiled successfully with ESLint plugin disabled (not lint success). Live HTML references main.d7ba0d0f.js and served bundle includes the updated seven-day policy. Public API schema HTTP 200. Direct browser rendering was not repeated for these text-only UI changes.
- Production source hashes checked before narrow installation. Source and standalone build rollback retained at /home/ubuntu/trb-rollbacks/ffm-scan-cutoff-20261017. Prior assets retained for open tabs. Main frontend not deployed.
