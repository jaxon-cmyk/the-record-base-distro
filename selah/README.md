# Selah

Standalone, free Christian music listening platform hosted at `https://therecordbase.com/selah/` on TRB infrastructure. It has its own Linux account, systemd service, loopback port, session store, SQLite database, uploads, and deployment directory. The TRB backend supplies explicit catalog permission and saved email campaigns through `backend/selah_integration.py`.

## Features

- Zemer-inspired dark catalog interface, release pages, artist profiles, genres, search, radio, charts, queue, seeking, shuffle, repeat, and volume.
- Separate listener registration and login; server-saved likes, playlists, follows, and prayers.
- Artist profiles, photos, release drafts, artwork/audio upload, multiple tracks for singles/EPs/albums, rights confirmation, submission, and review notes.
- Admin overview, artist approvals/suspensions, **blue verified / gold official / no badge** controls, release publishing/withdrawal/featuring, public-prayer moderation, listener suspension, and an audit log.
- Reference-matched listening shell, home gradient and content order, responsive five-tab mobile navigation, genre radio artwork, weekly/monthly song/release/artist charts, and expanded now-playing controls.
- Bible book/chapter directory, local text and verse-reference search, account-backed saved verses, and downloadable portrait verse stories. Artist profiles support separate photos and banners.
- All 66 KJV books (1,189 chapters) served locally. Public prayers require review; private prayers are not returned to the public wall or admin moderation API.
- Free listening only. No purchases or payments are enabled.

## Admin access

Open `/selah/#admin`. An existing TRB owner/admin session is recognized by live introspection of `http://127.0.0.1:8001/api/auth/me`. Staff can also choose **Sign in with TRB** and use the normal TRB password/MFA flow. There is no default admin password or client-controlled admin role. Forced password changes and suspended staff seats are rejected. Other TRB users can sign in as listeners/artists, but cannot assign badges or publish their own releases.

## Runtime

- Unit: `selah.service`, independent of `therecordbase-backend`.
- Listen: `127.0.0.1:8020`; Nginx exposes `/selah/` only on `therecordbase.com`.
- Source: `/opt/selah/releases/<release>/`, with `/opt/selah/current` symlink.
- Virtual environment: `/opt/selah/venv`.
- State and media: `/var/lib/selah/`, owned by the dedicated `selah` account.
- Nightly consistent SQLite backups: `/var/lib/selah/backups/`, 14-day rotation via `selah-backup.timer`. Uploaded media remains in the persistent state directory; off-host media backup is not included.
- Health: `/selah/api/health`.

## Local development

Use an environment with `requirements.txt` installed:

```sh
SELAH_STATE_DIR=/private/tmp/selah-local SELAH_ORIGIN=http://127.0.0.1:5180 python -m uvicorn selah.server:application --host 127.0.0.1 --port 5180
python -m pytest -q selah/tests/test_selah.py
```

Open `http://127.0.0.1:5180/selah/`. MP3/FLAC/M4A/Ogg validation requires `ffprobe` (installed on the TRB host); PCM WAV is validated directly. Artwork is re-encoded as JPEG with Pillow. Client and server validate input; server authorization is authoritative.

## Deployment

Package the **contents** of `selah/` only, excluding caches. Upload the archive and run `bash selah/ops/deploy.sh ARCHIVE UNIQUE_RELEASE_NAME` on the TRB host (or the equivalent uploaded helper). The script creates an isolated release, installs its requirements, retains previous Nginx/service state, checks for configuration drift, validates Nginx, switches its source symlink, restarts Selah, and checks private/public health before success. Failure restores Selah’s previous routing/service. The existing distribution process is never restarted by this helper.

The canonical HTTPS block in `ops/nginx/therecordbase.conf` includes `/etc/nginx/snippets/selah.conf`; the helper provisions this snippet. Keep this include in future TRB deployments.

## Starter catalog and attribution

The initial fictional artists and eight original demo tracks are removed from the public catalog and admin review lists. Demo seeding is disabled by default; `SELAH_SEED_DEMOS=1` is reserved for isolated tests. Direct demo audio routes are disabled in production. Artist releases become public only after staff approval, and no artist starts with a verified badge. Landscape photos: Unsplash. KJV text: [thiagobodruk/bible](https://github.com/thiagobodruk/bible), with the MIT license retained in `BIBLE-LICENSE`.

## TRB permission and announcements

`/selah/#opt-in` lets a signed-in TRB artist select only their own approved/live releases, confirm music/artwork rights and the Christian music focus, and withdraw permission. Nothing is enrolled by opening a link or signing in. Future releases require a new selection. Selected original media is copied into private Selah drafts and submitted for staff review. An authenticated internal bridge checks current permission before catalog visibility and streaming, including after withdrawal. Imported content is hidden if permission cannot be verified.

Both services require the same runtime-only `SELAH_BRIDGE_KEY`: the main backend environment and `/etc/therecordbase/selah-bridge.env`. Do not commit the key. Interrupted imports resume at startup; resubmitting a selection retries incomplete imports without duplicating complete releases. Consent events remain separate from distribution release status.

`https://admin.therecordbase.com/admin/marketing` contains saved email campaigns, HTML previews, audience counts, explicit send review, provider acceptance history, and Selah opt-in status. The launch invitation is inserted once as a held draft. Opening, saving, or previewing a draft never calls an email provider. Sending requires an authenticated marketing administrator, the saved revision and current audience fingerprint, and an exact `SEND <count>` confirmation. Recipients are deduplicated and exclude account opt-outs, suppressions, bans, and demo accounts. Signed preference links require an explicit POST action to unsubscribe; opening a link does not alter preferences.

The initial invitation must remain unsent until the owner explicitly authorizes it. Automated tests use mocked delivery only. Do not use the live send route or send a real test email for verification.

Listener email verification and automated password-recovery email are not connected in this free-listening launch. Account assistance goes through TRB support. Payment processing and artist payouts are intentionally absent for the requested free launch.
