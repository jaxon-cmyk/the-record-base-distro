"""Run real HTTP checks using a disposable QA account; remove only that account's fixtures."""
import json
import secrets
import sqlite3
import sys
import time
from pathlib import Path

import httpx

base = "https://therecordbase.com/selah/api"
root = Path("/opt/selah/current")
state = Path("/var/lib/selah")
report_path = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/selah-live-smoke.json")
email = f"selah-qa-{secrets.token_hex(6)}@example.invalid"
password = secrets.token_urlsafe(32)
user_id = None
report = {"checks": {}, "qa_cleanup": False}
client = httpx.Client(timeout=60, headers={"Origin": "https://therecordbase.com"})


def call(path, method="GET", **kwargs):
    return client.request(method, base + path, **kwargs)


def check(name, condition):
    report["checks"][name] = bool(condition)
    if not condition:
        raise AssertionError(name)


try:
    health = call("/health")
    check("public_json_health", health.status_code == 200 and health.json().get("service") == "selah")
    catalog = call("/catalog").json()
    check("catalog", len(catalog["releases"]) >= 8 and not catalog["commerce_enabled"])
    registered = call("/auth/register", "POST", json={"name": "QA launch validation", "email": email, "password": password})
    check("registration", registered.status_code == 200)
    user_id = registered.json()["id"]
    check("http_only_secure_cookie", "HttpOnly" in registered.headers.get("set-cookie", "") and "Secure" in registered.headers.get("set-cookie", ""))
    check("listener_admin_denied", call("/admin").status_code == 403)
    check("like", call("/library/likes/demo-track-0", "PUT", json={}).status_code == 200)
    playlist = call("/playlists", "POST", json={"name": "QA private playlist"}).json()["id"]
    check("playlist_add", call(f"/playlists/{playlist}/tracks/demo-track-0", "PUT", json={}).status_code == 200)
    check("follow", call("/artists/demo-artist-0/follow", "PUT", json={}).status_code == 200)
    private_id = call("/prayers", "POST", json={"body": "QA private prayer fixture", "visibility": "private"}).json()["id"]
    public_id = call("/prayers", "POST", json={"body": "QA public prayer awaiting review", "visibility": "public"}).json()["id"]
    visible = httpx.get(base + "/prayers", timeout=30).json()
    check("prayer_visibility", not any(p["id"] in {private_id, public_id} for p in visible))
    artist = call("/studio/artist", "POST", json={"name": "QA launch artist (temporary)", "bio": "Disposable launch validation", "genre": "Worship"}).json()
    check("artist_starts_unverified", artist["badge"] == "none" and artist["status"] == "pending")
    check("self_verification_denied", call("/studio/artist", "PATCH", json={"name": "QA artist", "genre": "Worship", "bio": "", "badge": "verified"}).status_code == 422)
    release = call("/studio/releases", "POST", json={"title": "QA launch validation (unpublished)", "type": "Single", "genre": "Worship", "rights_confirmed": True}).json()["id"]
    with (root / "web/assets/still.jpg").open("rb") as file:
        result = call(f"/studio/releases/{release}/artwork", "POST", files={"file": ("QA Cover.jpg", file, "image/jpeg")})
    check("artwork_upload", result.status_code == 200)
    with (root / "web/assets/preview-0.wav").open("rb") as file:
        result = call(f"/studio/releases/{release}/tracks", "POST", files={"file": ("QA Instrumental.wav", file, "audio/wav")})
    check("audio_upload", result.status_code == 200)
    tid = result.json()["id"]
    check("artist_audio_preview_range", call(f"/tracks/{tid}/stream", headers={"range": "bytes=0-3"}).content == b"RIFF")
    check("submission", call(f"/studio/releases/{release}/submit", "POST", json={}).status_code == 200)
    check("unapproved_release_private", release not in [r["id"] for r in call("/catalog").json()["releases"]])
    check("anonymous_draft_audio_denied", httpx.get(base + f"/tracks/{tid}/stream", timeout=30).status_code == 404)
    check("logout", call("/auth/logout", "POST", json={}).status_code == 200)
    check("logged_out_library_denied", call("/library").status_code == 401)
    check("login", call("/auth/login", "POST", json={"email": email, "password": password}).status_code == 200)
    library = call("/library").json()
    check("library_persistence", library["likes"] == ["demo-track-0"] and library["playlists"][0]["tracks"] == ["demo-track-0"] and library["follows"] == ["demo-artist-0"])
    public_stream = httpx.get(base + "/tracks/demo-track-0/stream", headers={"range": "bytes=0-43"}, timeout=30)
    check("public_stream_seek", public_stream.status_code == 206 and len(public_stream.content) == 44 and public_stream.content.startswith(b"RIFF"))
    bible = httpx.get("https://therecordbase.com/selah/assets/bible-kjv.json", timeout=60).json()
    check("bible", len(bible) == 66 and sum(len(b["chapters"]) for b in bible) == 1189)
    check("cross_origin_mutation_denied", call("/playlists", "POST", json={"name": "No"}, headers={"Origin": "https://evil.example"}).status_code == 403)
    check("anonymous_admin_denied", httpx.get(base + "/admin", timeout=30).status_code == 401)
finally:
    client.close()
    if user_id:
        media = []
        with sqlite3.connect(state / "selah.sqlite3", timeout=20) as c:
            c.execute("PRAGMA foreign_keys=ON")
            assert c.execute("SELECT email FROM users WHERE id=?", (user_id,)).fetchone()[0] == email
            aids = [r[0] for r in c.execute("SELECT id FROM artists WHERE user_id=?", (user_id,))]
            for aid in aids:
                for rid, artwork in c.execute("SELECT id,artwork FROM releases WHERE artist_id=?", (aid,)).fetchall():
                    if artwork.startswith("media/"):
                        media.append(artwork[6:])
                    media.extend(r[0] for r in c.execute("SELECT audio FROM tracks WHERE release_id=?", (rid,)))
                    c.execute("DELETE FROM tracks WHERE release_id=?", (rid,))
                c.execute("DELETE FROM releases WHERE artist_id=?", (aid,))
            c.execute("DELETE FROM playlist_tracks WHERE playlist_id IN (SELECT id FROM playlists WHERE user_id=?)", (user_id,))
            c.execute("DELETE FROM playlists WHERE user_id=?", (user_id,))
            c.execute("DELETE FROM likes WHERE user_id=?", (user_id,))
            c.execute("DELETE FROM follows WHERE user_id=?", (user_id,))
            c.execute("DELETE FROM prayer_support WHERE user_id=?", (user_id,))
            c.execute("DELETE FROM prayers WHERE user_id=?", (user_id,))
            c.execute("DELETE FROM sessions WHERE user_id=?", (user_id,))
            c.execute("DELETE FROM artists WHERE user_id=?", (user_id,))
            c.execute("DELETE FROM audit WHERE actor=?", (user_id,))
            c.execute("DELETE FROM users WHERE id=? AND email=?", (user_id, email))
        for name in media:
            file = state / "media" / name
            if file.parent == state / "media" and file.name == name:
                file.unlink(missing_ok=True)
        report["qa_cleanup"] = True
    report_path.write_text(json.dumps(report, indent=2))
    print(json.dumps(report))
