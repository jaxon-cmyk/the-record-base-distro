# Developer API release-read visibility — 2026-10-16

The pilot release `b9ea0786-c73f-4cd8-9c8d-8c639a334522` was owned by its API account but returned 404 because Developer API GET/list routes delegated to mobile routes. Mobile reads intentionally narrow artist-role accounts by their account/artist name. The partner's account artist name differed from the artist on the owned release.

The regular `/api/v1/releases`, `/api/v1/releases/{id}` and release analytics now use canonical account/team ownership and hidden-catalog protections. Existing response envelopes, scope checks, sandbox isolation and mobile routes remain intact. A shared owned-release loader protects detail and analytics reads. No review-stage masking rule was added or removed.

## Verification

- 40 targeted tests passed across API reads, existing API features and key permission controls.
- Production Python compilation passed; systemd backend is active; public site health and unauthenticated API 401 checked.
- In an isolated process using deployed code and live database records, stored owner identity and granted scopes were injected for read-only ASGI checks. Details, listing and analytics returned 200; another account's release returned 404. The customer's raw key is unavailable on the server, so actual external Bearer-key authentication requires their retry. No replacement key was created.
- Existing live key already includes releases:read, analytics:read and uploads:write.
- Artwork exists and decodes as JPEG/RGB/3000×3000, 1,163,109 bytes.
- Track audio exists and parses as stereo PCM WAV, 44,100 Hz, 16-bit, 32,333,868 bytes.
- Release was pending at the start. Staff approved it during this audit at 2026-10-16T14:28:36Z. The repair did not approve, resubmit or recreate it. Its original submitted_at remains 2026-10-16T05:33:18.519603+00:00; UPC and track ISRC remain blank.
- Existing webhook outbox shows successful HTTP delivery for draft, pending and approved events. Approved delivery was recorded at 2026-10-16T14:29:06.773913+00:00. Receiver application processing is not established by an HTTP acknowledgement.
- All-caps moderation finding remains recorded, alongside staff-approved release status. No title/artwork changes or moderation bypass were made.

Deployment applied only a reviewed 61-line patch to a freshly downloaded baseline, protected by SHA-256 4817a3d4653052b98195d75b2e1f28657a2618b303e03ef3c7dc458a1cb1c14b. Rollback: `/home/ubuntu/trb-rollbacks/developer-read-visibility-20261016/server.py`. No frontend build or customer data mutation was needed.

The existing approval notification log also confirms Resend accepted the message to the release owner's address at 2026-10-16T14:28:36Z. This confirms provider handoff, not inbox receipt. No email was resent during verification.
