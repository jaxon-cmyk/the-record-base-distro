"""Focused tests for authorization, catalog publication, media, and account isolation."""
import io
import sys
from pathlib import Path

import pytest
import httpx
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from selah import server as s

PREFIX = "/selah/api"


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(s, "STATE", tmp_path)
    monkeypatch.setattr(s, "SEED_DEMOS", True)
    s.initialize()
    s.app.dependency_overrides.clear()
    with TestClient(s.application) as c:
        yield c
    s.app.dependency_overrides.clear()


def signup(c, name="Test listener", email="listener@example.invalid"):
    r = c.post(PREFIX + "/auth/register", json={"name": name, "email": email, "password": "Selah-test-password-2026"})
    assert r.status_code == 200, r.text
    return r.json()


def make_admin():
    admin = {"id": "test-trb-admin", "name": "QA Admin", "email": "qa@example.invalid", "admin": True}
    s.app.dependency_overrides[s.require_admin] = lambda: admin
    return admin


def artist(c):
    r = c.post(PREFIX + "/studio/artist", json={"name": "QA Artist", "bio": "Test-only artist profile", "genre": "Worship"})
    assert r.status_code == 200, r.text
    return r.json()


def draft(c):
    r = c.post(PREFIX + "/studio/releases", json={"title": "QA Release", "type": "Single", "genre": "Worship", "rights_confirmed": True})
    assert r.status_code == 200, r.text
    return r.json()["id"]


def test_health_and_seed_catalog(client):
    h = client.get(PREFIX + "/health").json()
    assert h["status"] == "ok" and h["commerce_enabled"] is False
    c = client.get(PREFIX + "/catalog").json()
    assert len(c["releases"]) == 8 and len(c["artists"]) == 4
    assert all(a["badge"] == "none" and a["demo"] for a in c["artists"])
    assert all("user_id" not in a for a in c["artists"])
    assert all(r["tracks"] for r in c["releases"])
    assert all("review_note" not in r and "rights_confirmed" not in r for r in c["releases"])


def test_cookie_and_password_storage(client):
    u = signup(client)
    stored = s.one("SELECT password FROM users WHERE id=?", (u["id"],))["password"]
    assert stored != "Selah-test-password-2026" and ":" in stored
    assert "HttpOnly" in client.cookies.jar._cookies["testserver.local"]["/selah/"]["selah_session"]._rest
    assert not s.one("SELECT token FROM sessions")["token"] == client.cookies.get("selah_session")
    assert client.get(PREFIX + "/me").json()["user"]["admin"] is False


def test_login_logout_and_cross_device(client):
    signup(client)
    client.post(PREFIX + "/auth/logout", json={})
    assert client.get(PREFIX + "/library").status_code == 401
    assert client.post(PREFIX + "/auth/login", json={"email": "listener@example.invalid", "password": "wrong"}).status_code == 401
    r = client.post(PREFIX + "/auth/login", json={"email": "LISTENER@example.invalid", "password": "Selah-test-password-2026"})
    assert r.status_code == 200
    assert client.put(PREFIX + "/library/likes/demo-track-0", json={}).status_code == 200
    with TestClient(s.application) as other:
        other.post(PREFIX + "/auth/login", json={"email": "listener@example.invalid", "password": "Selah-test-password-2026"})
        assert other.get(PREFIX + "/library").json()["likes"] == ["demo-track-0"]


def test_admin_requires_real_staff(client):
    assert client.get(PREFIX + "/admin").status_code == 401
    assert client.patch(PREFIX + "/admin/artists/demo-artist-0", json={"badge": "official", "status": "active", "note": "Spoofed permission"}).status_code == 401
    signup(client)
    assert client.get(PREFIX + "/admin").status_code == 403
    assert client.patch(PREFIX + "/admin/artists/demo-artist-0", json={"badge": "verified", "status": "active", "note": "Attempted escalation"}).status_code == 403
    assert client.get(PREFIX + "/me").json()["user"]["admin"] is False


def test_badge_moderation_visible_and_audited(client):
    make_admin()
    for badge in ["verified", "official", "none"]:
        r = client.patch(PREFIX + "/admin/artists/demo-artist-0", json={"badge": badge, "status": "active", "note": "QA badge validation"})
        assert r.status_code == 200
        c = client.get(PREFIX + "/catalog").json()
        assert next(a for a in c["artists"] if a["id"] == "demo-artist-0")["badge"] == badge
        assert all(r["badge"] == badge for r in c["releases"] if r["artist_id"] == "demo-artist-0")
    assert len(s.rows("SELECT * FROM audit WHERE action='artist.moderated'")) == 3
    assert client.patch(PREFIX + "/admin/artists/demo-artist-0", json={"badge": "admin", "status": "active", "note": "Invalid badge"}).status_code == 422


def test_artist_cannot_self_verify_or_publish(client):
    signup(client)
    a = artist(client)
    assert a["status"] == "pending" and a["badge"] == "none"
    r = client.patch(PREFIX + "/studio/artist", json={"name": "QA Artist", "bio": "", "genre": "Gospel", "badge": "verified"})
    assert r.status_code == 422
    assert client.post(PREFIX + "/studio/releases", json={"title": "Bad release", "rights_confirmed": False}).status_code == 422
    assert client.post(PREFIX + "/studio/releases", json={"title": "Bad release", "rights_confirmed": True, "status": "published"}).status_code == 422
    rid = draft(client)
    assert client.post(PREFIX + f"/studio/releases/{rid}/submit", json={}).status_code == 422
    assert rid not in [r["id"] for r in client.get(PREFIX + "/catalog").json()["releases"]]


def test_full_artist_upload_review_and_publication(client):
    signup(client)
    a = artist(client)
    rid = draft(client)
    image = (s.ROOT / "web/assets/still.jpg").read_bytes()
    audio = (s.ROOT / "web/assets/preview-0.wav").read_bytes()
    r = client.post(PREFIX + f"/studio/releases/{rid}/artwork", files={"file": ("art.jpg", image, "image/jpeg")})
    assert r.status_code == 200, r.text
    uploaded = client.post(PREFIX + f"/studio/releases/{rid}/tracks", files={"file": ("QA Song.wav", audio, "audio/wav")})
    assert uploaded.status_code == 200, uploaded.text
    tid = uploaded.json()["id"]
    assert uploaded.json()["duration"] == 36
    assert client.get(PREFIX + f"/tracks/{tid}/stream", headers={"range": "bytes=0-3"}).content == b"RIFF"
    with TestClient(s.application) as stranger:
        assert stranger.get(PREFIX + f"/tracks/{tid}/stream").status_code == 404
    assert client.post(PREFIX + f"/studio/releases/{rid}/submit", json={}).status_code == 200
    assert client.post(PREFIX + f"/studio/releases/{rid}/tracks", files={"file": ("x.wav", audio, "audio/wav")}).status_code == 409
    make_admin()
    payload = {"status": "published", "featured": True, "note": "QA approved"}
    assert client.patch(PREFIX + f"/admin/releases/{rid}", json=payload).status_code == 422
    assert client.patch(PREFIX + f"/admin/artists/{a['id']}", json={"badge": "verified", "status": "active", "note": "Artist reviewed"}).status_code == 200
    assert client.patch(PREFIX + f"/admin/releases/{rid}", json=payload).status_code == 200
    public = client.get(PREFIX + "/catalog").json()
    released = next(r for r in public["releases"] if r["id"] == rid)
    assert released["badge"] == "verified" and released["featured"] == 1
    assert released["tracks"][0]["id"] == tid


def test_bad_upload_and_cross_user_upload_rejected(client):
    signup(client)
    artist(client)
    rid = draft(client)
    for endpoint, name in [("tracks", "bad.mp3"), ("artwork", "bad.jpg")]:
        r = client.post(PREFIX + f"/studio/releases/{rid}/{endpoint}", files={"file": (name, b"<script>bad()</script>", "application/octet-stream")})
        assert r.status_code == 422
    with TestClient(s.application) as other:
        signup(other, "Another listener", "another@example.invalid")
        assert other.post(PREFIX + f"/studio/releases/{rid}/artwork", files={"file": ("bad.jpg", b"bad", "image/jpeg")}).status_code == 404


@pytest.mark.parametrize("range_header,expected_length", [("bytes=0-9", 10), ("bytes=-20", 20), ("bytes=100-199", 100)])
def test_audio_range_and_seek(client, range_header, expected_length):
    r = client.get(PREFIX + "/tracks/demo-track-0/stream", headers={"range": range_header})
    assert r.status_code == 206 and len(r.content) == expected_length
    assert r.headers["accept-ranges"] == "bytes"
    assert r.headers["content-range"].startswith("bytes ")


def test_bad_ranges_head_and_withdrawal(client):
    assert client.get(PREFIX + "/tracks/demo-track-0/stream", headers={"range": "bytes=999999999-"}).status_code == 416
    assert client.get(PREFIX + "/tracks/demo-track-0/stream", headers={"range": "bytes=0-3,5-8"}).status_code == 416
    r = client.head(PREFIX + "/tracks/demo-track-0/stream")
    assert r.status_code == 200 and not r.content and int(r.headers["content-length"]) > 0
    make_admin()
    client.patch(PREFIX + "/admin/releases/demo-release-0", json={"status": "hidden", "note": "Withdrawn from catalog"})
    assert client.get(PREFIX + "/tracks/demo-track-0/stream").status_code == 404
    assert "demo-release-0" not in [r["id"] for r in client.get(PREFIX + "/catalog").json()["releases"]]


def test_playlist_ownership_and_unique_add(client):
    signup(client)
    pid = client.post(PREFIX + "/playlists", json={"name": "Evening worship"}).json()["id"]
    for _ in range(2):
        assert client.put(PREFIX + f"/playlists/{pid}/tracks/demo-track-0", json={}).status_code == 200
    assert client.get(PREFIX + "/library").json()["playlists"][0]["tracks"] == ["demo-track-0"]
    with TestClient(s.application) as other:
        signup(other, "Other listener", "other@example.invalid")
        assert other.get(PREFIX + "/library").json()["playlists"] == []
        assert other.put(PREFIX + f"/playlists/{pid}/tracks/demo-track-1", json={}).status_code == 404
        assert other.delete(PREFIX + f"/playlists/{pid}").status_code == 404
    assert client.delete(PREFIX + f"/playlists/{pid}/tracks/demo-track-0").status_code == 200
    assert client.delete(PREFIX + f"/playlists/{pid}").status_code == 200


def test_prayer_privacy_review_and_support(client):
    signup(client)
    private = client.post(PREFIX + "/prayers", json={"body": "My private reflection", "visibility": "private"}).json()["id"]
    public = client.post(PREFIX + "/prayers", json={"body": "A prayer for the community", "visibility": "public"}).json()["id"]
    assert len(client.get(PREFIX + "/prayers").json()) == 2
    with TestClient(s.application) as visitor:
        assert visitor.get(PREFIX + "/prayers").json() == []
    make_admin()
    admin = client.get(PREFIX + "/admin").json()
    assert [p["id"] for p in admin["prayers"]] == [public]
    assert client.patch(PREFIX + f"/admin/prayers/{private}", json={"status": "approved"}).status_code == 404
    assert client.patch(PREFIX + f"/admin/prayers/{public}", json={"status": "approved"}).status_code == 200
    with TestClient(s.application) as visitor:
        visible = visitor.get(PREFIX + "/prayers").json()
        assert [p["id"] for p in visible] == [public] and "user_id" not in visible[0]
    for _ in range(2):
        assert client.put(PREFIX + f"/prayers/{public}/support", json={}).status_code == 200
    assert next(p for p in client.get(PREFIX + "/prayers").json() if p["id"] == public)["support"] == 1
    client.delete(PREFIX + f"/prayers/{private}")
    assert private not in [p["id"] for p in client.get(PREFIX + "/prayers").json()]


def test_suspension_revokes_session(client):
    u = signup(client)
    make_admin()
    assert client.patch(PREFIX + f"/admin/users/{u['id']}", json={"status": "suspended"}).status_code == 200
    assert client.get(PREFIX + "/library").status_code == 401
    assert client.post(PREFIX + "/auth/login", json={"email": u["email"], "password": "Selah-test-password-2026"}).status_code == 401


def test_cross_site_and_form_posts_blocked(client):
    r = client.post(PREFIX + "/auth/login", json={"email": "x@x.com", "password": "x"}, headers={"origin": "https://evil.example"})
    assert r.status_code == 403
    assert client.post(PREFIX + "/auth/login", data={"email": "x@x.com", "password": "x"}).status_code == 415


def test_play_counts_deduplicate(client):
    for _ in range(3):
        assert client.post(PREFIX + "/tracks/demo-track-0/play", json={}).status_code == 200
    chart = client.get(PREFIX + "/charts").json()
    assert next(t for t in chart if t["id"] == "demo-track-0")["plays"] == 1


def test_all_bible_books_present(client):
    r = client.get("/selah/assets/bible-kjv.json")
    assert r.status_code == 200
    books = r.json()
    assert len(books) == 66
    assert sum(len(b["chapters"]) for b in books) == 1189
    assert all(v for b in books for chapter in b["chapters"] for v in chapter)


def test_path_traversal_and_media_guard(client):
    assert client.get("/selah/media/selah.sqlite3").status_code == 404
    assert client.get("/selah/media/preview-0.wav").status_code == 404
    assert client.get("/selah/.env").status_code == 404


@pytest.mark.parametrize("role,upstream_status,extra,expected", [
    ("owner", 200, {}, 200),
    ("admin", 200, {}, 200),
    ("artist", 200, {}, 403),
    ("qc_officer", 200, {}, 403),
    ("owner", 401, {}, 401),
    ("owner", 200, {"must_change_password": True}, 401),
    ("admin", 200, {"seat_status": "suspended"}, 401),
])
def test_trb_staff_identity_is_introspected(client, monkeypatch, role, upstream_status, extra, expected):
    real_client = httpx.AsyncClient
    def handler(request):
        assert request.url.path.endswith("/api/auth/me")
        assert request.headers["authorization"] == "Bearer test-only-token"
        return httpx.Response(upstream_status, json={"id": "test-owner", "name": "TRB test staff", "email": "trb-staff@example.invalid", "role": role, **extra})
    def factory(**kwargs):
        return real_client(transport=httpx.MockTransport(handler), **kwargs)
    monkeypatch.setattr(s.httpx, "AsyncClient", factory)
    client.cookies.set("access_token", "test-only-token")
    response = client.get(PREFIX + "/admin")
    assert response.status_code == expected
