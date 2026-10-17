# TRB Links paid branding and privacy controls — 2026-10-17

## Behavior

Every paid standalone TRB Links plan (including active trials/admin-granted paid entitlements) can hide the campaign/bio promotional footer. Campaign editor: Appearance → Hide TRB branding. Bio editor: Design → Hide TRB branding. Default remains visible. Free/expired subscriptions cannot enable hiding through authenticated writes, including Company API models. Public reads always apply current entitlements, so stored paid settings do not bypass downgrades. Editors normalize stale hidden settings for Free so subsequent unrelated edits remain saveable. Main TRB branding and pages were not modified.

All public campaign/bio pages retain a bottom-left shield opening an accessible modal left drawer. It identifies artist/page publisher and TRB Links service provider, links the privacy policy, explains essential storage and optional analytics, and allows performance analytics withdrawal. Advertising trackers are not installed and the panel states this instead of exposing a nonfunctional advertising switch. Privacy settings are independent of promotional branding removal.

Performance tracking defaults off; page visit/click reports are gated by the choice. Stored choices last up to 180 days. Rejection stops future optional reports, not previously stored data. Signup/Spotify flows remain independent. Blocked/corrupt storage defaults off, and the current tab can still change its choice when persistence is blocked. No existing data-retention/deletion guarantees were added.

Fixed the existing public bio route: React Router does not match partial dynamic segments in `/@:slug`. The route now matches a full dynamic segment, and the page accepts only handles beginning with `@`. Verified `/@artist` via live browser.

## Validation

- 153 focused Python tests passed across ffm_api/business/site/workspace and presave_campaigns. Added paid/free/expired public branding tests and Free mutation rejection checks.
- Pure consent-storage assertions passed: default deny, explicit opt-in, withdrawal, expiry, corrupt/blocked storage and advertising disabled.
- Real Mongo + HTTP ASGI disposable-database checks passed paid campaign/bio write/read, immediate Free downgrade behavior, Free write bypass rejection, existing API payload/scope/revocation/idempotency/analytics checks. Database dropped afterward. No provider email or save requests sent.
- Final standalone frontend compiled successfully with ESLint plugin disabled (compilation, not lint success). Served JS `main.f9560a0e.js`, CSS `main.1020ce5a.css`. Live bundle includes branding/privacy/pricing copy.
- Live browser: paid campaign and bio footers absent; Free campaign and bio footers visible. Bottom-left drawer opens, defaults tracking off, closes, remembers opt-in across campaign→bio, and preserves rejection across reloads. Pre-save form opens with tracking disabled; bio destination still opens after rejection. No form submission/emails were performed.
- Actual Mongo event counts: initial paid/free pages 0 events; opting in on paid campaign produced 1 campaign event; paid bio visit+click produced 2 bio events. After rejecting, reloading and clicking again, counts remained 1 campaign + 2 bio; Free pages remained 0. All temporary preview accounts, pages and events removed after verification.
- Artist bio Design tab showed an enabled Hide TRB branding control on the real Enterprise session without editing/saving the account. Browser error logs empty.
- Drawer CSS bounds width to min(460px,100vw), scrolls vertically; desktop browser had no horizontal overflow. Attempted 390px viewport override did not apply to this Chrome session (reported innerWidth 1470), so an actual mobile viewport is not claimed as browser-verified.
- Production Python compile passed; systemd therecordbase-backend active. Guarded source hash comparisons preceded installation; rollback source/build stored at `/home/ubuntu/trb-rollbacks/ffm-privacy-branding-20261017`. Existing static assets retained. Main backend server.py hash unchanged; main frontend not rebuilt/deployed.

Screenshots: privacy-drawer-live.jpg, branding-editor-live.jpg. Internal test scripts are fixtures, not public credentials.
