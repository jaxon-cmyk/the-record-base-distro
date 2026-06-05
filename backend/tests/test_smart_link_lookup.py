import asyncio
import importlib
import os
from types import SimpleNamespace


os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "test_db")
os.environ.setdefault("JWT_SECRET", "test-secret")

server = importlib.import_module("backend.server")


class FakeCollection:
    def __init__(self, docs=None):
        self.docs = list(docs or [])
        self.updated = []
        self.inserted = []

    async def find_one(self, query, *_args, **_kwargs):
        for doc in self.docs:
            if query.get("id") and doc.get("id") == query["id"]:
                return dict(doc)
            if "$or" in query:
                for clause in query["$or"]:
                    if all(doc.get(key) == value for key, value in clause.items()):
                        return dict(doc)
        return None

    async def update_one(self, query, update):
        self.updated.append((query, update))
        for doc in self.docs:
            if query.get("id") and doc.get("id") == query["id"]:
                doc.update((update.get("$set") or {}))
                return SimpleNamespace(modified_count=1)
        return SimpleNamespace(modified_count=0)

    async def insert_one(self, doc):
        self.inserted.append(doc)
        self.docs.append(doc)
        return SimpleNamespace(inserted_id=doc.get("id"))


class FakeRequest:
    method = "POST"

    async def json(self):
        return {"email": "Fan@Example.com"}


def test_public_pre_save_accepts_unapproved_tba_release(monkeypatch):
    release = {
        "id": "rel-1",
        "promo_slug": "blue-room",
        "title": "Blue Room",
        "status": "draft",
        "primary_artists": ["Test Artist"],
        "release_date": None,
    }
    releases = FakeCollection([release])
    signups = FakeCollection()

    async def fake_log_activity_event(**_kwargs):
        return None

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=releases, pre_save_signups=signups))
    monkeypatch.setattr(server, "log_activity_event", fake_log_activity_event)

    result = asyncio.run(server.public_release_pre_save("blue-room", FakeRequest()))

    assert result["message"] == "Pre-save request captured"
    assert signups.inserted[-1]["release_id"] == "rel-1"
    assert signups.inserted[-1]["email"] == "fan@example.com"


def test_public_release_tba_is_pre_save_eligible():
    release = {
        "id": "rel-1",
        "promo_slug": "blue-room",
        "title": "Blue Room",
        "status": "draft",
        "primary_artists": ["Test Artist"],
        "release_date": None,
    }

    serialized = server.serialize_public_release(release)

    assert serialized["pre_save_eligible"] is True


def test_extract_odesli_platform_links_normalizes_platform_names():
    payload = {
        "linksByPlatform": {
            "spotify": {"url": "https://open.spotify.com/track/abc"},
            "appleMusic": {"url": "https://music.apple.com/us/album/example/123"},
            "youtubeMusic": {"url": "https://music.youtube.com/watch?v=xyz"},
            "bad": {"url": "javascript:alert(1)"},
        }
    }

    assert server.extract_odesli_platform_links(payload) == {
        "spotify": "https://open.spotify.com/track/abc",
        "apple_music": "https://music.apple.com/us/album/example/123",
        "youtube_music": "https://music.youtube.com/watch?v=xyz",
    }


def test_acrcloud_spotify_presave_extractor_requires_album_link():
    album_payload = {
        "title": "Blue Room",
        "external_metadata": {
            "spotify": {
                "album": {"id": "spotify-album-1"},
                "track": {"id": "spotify-track-1"},
            }
        },
    }
    track_only_payload = {
        "title": "Blue Room",
        "external_metadata": {
            "spotify": {
                "track": {"id": "spotify-track-1"},
            }
        },
    }

    assert server.extract_spotify_url_from_acrcloud_payload(album_payload)["url"] == "https://open.spotify.com/album/spotify-album-1"
    assert server.extract_spotify_url_from_acrcloud_payload(track_only_payload) is None


def test_spotify_presave_album_url_validator_rejects_tracks():
    assert server.is_spotify_album_url("https://open.spotify.com/album/spotify-album-1") is True
    assert server.is_spotify_album_url("https://open.spotify.com/track/spotify-track-1") is False
    assert server.is_spotify_album_url("https://example.com/album/spotify-album-1") is False


def test_refresh_release_smart_links_merges_odesli_results(monkeypatch):
    release = {
        "id": "rel-1",
        "title": "Blue Room",
        "status": "distributed",
        "release_date": "2024-01-01",
        "spotify_release_url": "https://open.spotify.com/track/source",
        "isrc": "USABC2400001",
        "tracks": [{"isrc": "USABC2400001"}],
    }
    releases = FakeCollection([release])

    async def fake_lookup(_source_url):
        return {
            "linksByPlatform": {
                "spotify": {"url": "https://open.spotify.com/track/source"},
                "appleMusic": {"url": "https://music.apple.com/us/album/blue-room/1"},
                "deezer": {"url": "https://www.deezer.com/track/1"},
            },
            "entitiesByUniqueId": {
                "SPOTIFY_SONG::source": {"isrc": "USABC2400001"},
            },
        }

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=releases))
    monkeypatch.setattr(server, "odesli_lookup_platform_links", fake_lookup)

    result = asyncio.run(server.refresh_release_smart_links_from_odesli(release))

    assert result["status"] == "matched"
    assert result["platform_links"]["apple_music"] == "https://music.apple.com/us/album/blue-room/1"
    assert result["platform_links"]["deezer"] == "https://www.deezer.com/track/1"
    update = releases.updated[-1][1]["$set"]
    assert update["smart_link_lookup"]["confidence"] >= 85
    assert update["apple_music_release_url"] == "https://music.apple.com/us/album/blue-room/1"


def test_public_platform_redirect_logs_click(monkeypatch):
    release = {
        "id": "rel-1",
        "promo_slug": "blue-room",
        "title": "Blue Room",
        "status": "distributed",
        "release_date": "2024-01-01",
        "platform_links": {"spotify": "https://open.spotify.com/track/source"},
    }
    releases = FakeCollection([release])
    clicks = FakeCollection()

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=releases, smart_link_clicks=clicks))

    request = SimpleNamespace(headers={
        "referer": "https://therecordbase.com/s/blue-room",
        "user-agent": "pytest",
    })
    response = asyncio.run(server.redirect_public_release_platform("blue-room", "spotify", request))

    assert response.status_code == 302
    assert response.headers["Location"] == "https://open.spotify.com/track/source"
    assert clicks.inserted[-1]["platform"] == "spotify"
    assert clicks.inserted[-1]["release_id"] == "rel-1"
