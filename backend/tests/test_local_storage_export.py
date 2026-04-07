import asyncio
import csv
import importlib
import io
import os
from pathlib import Path
from types import SimpleNamespace

from starlette.datastructures import UploadFile


os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "test_db")
os.environ.setdefault("JWT_SECRET", "test-secret")

server = importlib.import_module("backend.server")


class FakeCursor:
    def __init__(self, items):
        self.items = items

    async def to_list(self, _limit):
        return list(self.items)


class FakeReleasesCollection:
    def __init__(self, docs):
        self.docs = {doc["id"]: dict(doc) for doc in docs}

    async def find_one(self, query, projection=None):
        doc = self.docs.get(query.get("id"))
        if not doc:
            return None
        return dict(doc)

    async def insert_one(self, doc):
        self.docs[doc["id"]] = dict(doc)
        return SimpleNamespace(inserted_id=doc["id"])

    async def update_one(self, query, update):
        doc = self.docs.get(query.get("id"))
        if not doc:
            return SimpleNamespace(matched_count=0, modified_count=0)
        doc.update(update.get("$set", {}))
        self.docs[doc["id"]] = doc
        return SimpleNamespace(matched_count=1, modified_count=1)

    async def update_many(self, query, update):
        ids = set(query.get("id", {}).get("$in", []))
        modified = 0
        for release_id in ids:
            if release_id in self.docs:
                self.docs[release_id].update(update.get("$set", {}))
                modified += 1
        return SimpleNamespace(modified_count=modified)

    async def delete_one(self, query):
        existed = self.docs.pop(query.get("id"), None)
        return SimpleNamespace(deleted_count=1 if existed else 0)

    def find(self, query, projection=None):
        items = []
        for doc in self.docs.values():
            matches_status = query.get("status") is None or doc.get("status") == query.get("status")
            export_filter = query.get("is_exported", {}).get("$ne")
            matches_export = export_filter is None or doc.get("is_exported") != export_filter
            if matches_status and matches_export:
                items.append(dict(doc))
        return FakeCursor(items)


class FakeDB:
    def __init__(self, docs):
        self.releases = FakeReleasesCollection(docs)


def make_upload(filename: str, content: bytes) -> UploadFile:
    return UploadFile(filename=filename, file=io.BytesIO(content))


def make_request():
    return SimpleNamespace(base_url="https://api.therecordbase.com/")


def run(coro):
    return asyncio.run(coro)


def test_create_release_uses_record_base_branding_for_free_plan(monkeypatch):
    fake_db = FakeDB([])
    monkeypatch.setattr(server, "db", fake_db)

    async def fake_user(_request):
        return {
            "_id": "user-free",
            "team_id": None,
            "plan": "artist",
            "label_name": "Should Not Leak"
        }

    monkeypatch.setattr(server, "get_current_user", fake_user)

    payload = server.ReleaseCreate(
        title="Free Plan Release",
        genre="Pop",
        language="English",
        release_date="2026-04-07",
        primary_artists=["Free Artist"],
        spotify_uri="spotify:artist:should_be_blank",
        apple_uri="apple:should_be_blank",
        is_new_artist=True,
        is_explicit=True,
    )

    result = run(server.create_release(payload, make_request()))
    stored = fake_db.releases.docs[result["id"]]

    assert stored["label_name"] == "The Record Base"
    assert stored["p_line"].endswith("The Record Base")
    assert stored["c_line"].endswith("The Record Base")
    assert stored["spotify_uri"] is None
    assert stored["apple_uri"] is None
    assert stored["explicit"] is True
    assert stored["is_explicit"] is True


def test_upload_routes_replace_existing_files(monkeypatch, tmp_path):
    audio_dir = tmp_path / "audio"
    artwork_dir = tmp_path / "artwork"
    audio_dir.mkdir()
    artwork_dir.mkdir()

    release = {
        "id": "release-1",
        "user_id": "user-1",
        "audio_path": None,
        "artwork_path": None,
    }
    fake_db = FakeDB([release])

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "AUDIO_UPLOAD_DIR", audio_dir)
    monkeypatch.setattr(server, "ARTWORK_UPLOAD_DIR", artwork_dir)
    monkeypatch.setattr(server, "PUBLIC_API_BASE_URL", "https://api.therecordbase.com")

    async def fake_user(_request):
        return {"_id": "user-1", "role": "label_owner"}

    monkeypatch.setattr(server, "get_current_user", fake_user)

    old_audio = audio_dir / "release-1_audio.wav"
    old_audio.write_bytes(b"old-audio")
    old_artwork = artwork_dir / "release-1_artwork.png"
    old_artwork.write_bytes(b"old-artwork")

    audio_response = run(server.upload_audio("release-1", make_request(), make_upload("song.mp3", b"new-audio")))
    artwork_response = run(server.upload_artwork("release-1", make_request(), make_upload("cover.jpg", b"new-artwork")))

    new_audio = audio_dir / "release-1_audio.wav"
    new_artwork = artwork_dir / "release-1_artwork.jpg"

    assert new_audio.read_bytes() == b"new-audio"
    assert not old_artwork.exists()
    assert new_artwork.read_bytes() == b"new-artwork"
    assert audio_response["url"] == "https://api.therecordbase.com/uploads/audio/release-1_audio.wav"
    assert artwork_response["url"] == "https://api.therecordbase.com/uploads/artwork/release-1_artwork.jpg"


def test_delete_release_removes_local_files(monkeypatch, tmp_path):
    audio_path = tmp_path / "audio" / "release-2_audio.wav"
    artwork_path = tmp_path / "artwork" / "release-2_artwork.png"
    audio_path.parent.mkdir()
    artwork_path.parent.mkdir()
    audio_path.write_bytes(b"audio")
    artwork_path.write_bytes(b"artwork")

    release = {
        "id": "release-2",
        "user_id": "user-2",
        "audio_path": str(audio_path),
        "artwork_path": str(artwork_path),
    }
    fake_db = FakeDB([release])

    monkeypatch.setattr(server, "db", fake_db)

    async def fake_user(_request):
        return {"_id": "user-2", "role": "label_owner"}

    monkeypatch.setattr(server, "get_current_user", fake_user)

    response = run(server.delete_release("release-2", make_request()))

    assert response["message"] == "Release deleted"
    assert not audio_path.exists()
    assert not artwork_path.exists()
    assert "release-2" not in fake_db.releases.docs


def test_export_csv_includes_public_urls_branding_and_artist_rules(monkeypatch):
    fake_db = FakeDB([
        {
            "id": "free-release",
            "status": "approved",
            "is_exported": False,
            "title": "Free Release",
            "primary_artists": ["Free Artist"],
            "primary_artists_full": [{"name": "Free Artist", "instagram": "@freeartist"}],
            "featured_artists": ["Feature Artist"],
            "featured_artists_full": [{"name": "Feature Artist", "instagram": "@featureartist", "tiktok": "@featurett"}],
            "genre": "Pop",
            "language": "English",
            "release_date": "2026-04-07",
            "upc": "UPC1",
            "isrc": "ISRC1",
            "label_name": "The Record Base",
            "p_line": "℗ 2026 The Record Base",
            "c_line": "© 2026 The Record Base",
            "spotify_uri": "spotify:artist:should_blank",
            "apple_uri": "apple:should_blank",
            "is_new_artist": True,
            "is_explicit": True,
            "audio_path": "uploads/audio/free-release_audio.wav",
            "artwork_path": "uploads/artwork/free-release_artwork.jpg",
            "instagram_handle": "@legacyfree",
        },
        {
            "id": "label-release",
            "status": "approved",
            "is_exported": False,
            "title": "Label Release",
            "primary_artists": ["Label Artist"],
            "primary_artists_full": [{"name": "Label Artist", "instagram": "@labelartist"}],
            "featured_artists": [],
            "featured_artists_full": [],
            "genre": "Rock",
            "language": "English",
            "release_date": "2026-04-08",
            "upc": "UPC2",
            "isrc": "ISRC2",
            "label_name": "Custom Label",
            "p_line": "℗ 2026 Custom Label",
            "c_line": "© 2026 Custom Label",
            "spotify_uri": "spotify:artist:keep_me",
            "apple_uri": "apple:keep_me",
            "is_new_artist": False,
            "explicit": False,
            "audio_path": "uploads/audio/label-release_audio.wav",
            "artwork_path": "uploads/artwork/label-release_artwork.png",
            "instagram_handle": "@legacylabel",
        },
    ])

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "PUBLIC_API_BASE_URL", "https://api.therecordbase.com")

    async def fake_user(_request):
        return {"_id": "admin-1", "role": "owner"}

    monkeypatch.setattr(server, "get_current_user", fake_user)

    response = run(server.export_csv(make_request()))
    rows = list(csv.reader(io.StringIO(response.body.decode())))
    header = rows[0]
    free_row = rows[1]
    label_row = rows[2]

    assert "audio_url" in header
    assert "artwork_url" in header
    assert "is_explicit" in header

    spotify_idx = header.index("spotify_uri")
    apple_idx = header.index("apple_uri")
    explicit_idx = header.index("is_explicit")
    audio_idx = header.index("audio_url")
    artwork_idx = header.index("artwork_url")
    instagram_idx = header.index("instagram_handle")
    label_idx = header.index("label_name")

    assert free_row[spotify_idx] == ""
    assert free_row[apple_idx] == ""
    assert free_row[explicit_idx] == "YES"
    assert free_row[audio_idx] == "https://api.therecordbase.com/uploads/audio/free-release_audio.wav"
    assert free_row[artwork_idx] == "https://api.therecordbase.com/uploads/artwork/free-release_artwork.jpg"
    assert free_row[instagram_idx] == "@freeartist, @featureartist"
    assert free_row[label_idx] == "The Record Base"

    assert label_row[spotify_idx] == "spotify:artist:keep_me"
    assert label_row[apple_idx] == "apple:keep_me"
    assert label_row[explicit_idx] == "NO"
    assert label_row[label_idx] == "Custom Label"
