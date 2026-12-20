import asyncio
import csv
import importlib
import io
import os
import zipfile
from pathlib import Path
from types import SimpleNamespace

import pytest
from starlette.datastructures import Headers, UploadFile


os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "test_db")
os.environ.setdefault("JWT_SECRET", "test-secret")

server = importlib.import_module("backend.server")


class FakeCursor:
    def __init__(self, items):
        self.items = items
        self._index = 0

    def sort(self, field, direction=None):
        if isinstance(field, list):
            for sort_field, sort_direction in reversed(field):
                self.items = sorted(
                    self.items,
                    key=lambda item: item.get(sort_field) or "",
                    reverse=sort_direction == -1,
                )
            return self
        reverse = direction == -1
        self.items = sorted(self.items, key=lambda item: item.get(field) or "", reverse=reverse)
        return self

    def limit(self, value):
        self.items = self.items[:value]
        return self

    def __aiter__(self):
        self._index = 0
        return self

    async def __anext__(self):
        if self._index >= len(self.items):
            raise StopAsyncIteration
        item = self.items[self._index]
        self._index += 1
        return item

    async def to_list(self, _limit):
        return list(self.items)


class FakeReleasesCollection:
    def __init__(self, docs):
        self.docs = {doc["id"]: dict(doc) for doc in docs}

    @staticmethod
    def _get_path(doc, key):
        target = doc
        for part in key.split("."):
            if isinstance(target, list):
                try:
                    target = target[int(part)]
                except (IndexError, TypeError, ValueError):
                    return None, False
            elif isinstance(target, dict) and part in target:
                target = target[part]
            else:
                return None, False
        return target, True

    def _matches(self, doc, query):
        for key, value in query.items():
            if key == "$and":
                if not all(self._matches(doc, clause) for clause in value):
                    return False
                continue
            if key == "$or":
                if not any(self._matches(doc, clause) for clause in value):
                    return False
                continue

            doc_value, exists = self._get_path(doc, key)
            if isinstance(value, dict):
                for operator, operand in value.items():
                    if operator == "$exists" and exists != bool(operand):
                        return False
                    if operator == "$in":
                        if isinstance(doc_value, list):
                            if not any(item in operand for item in doc_value):
                                return False
                        elif doc_value not in operand:
                            return False
                    if operator == "$nin":
                        if isinstance(doc_value, list):
                            if any(item in operand for item in doc_value):
                                return False
                        elif doc_value in operand:
                            return False
                    if operator == "$ne" and doc_value == operand:
                        return False
                    if operator == "$lt" and (doc_value is None or doc_value >= operand):
                        return False
                    if operator == "$lte" and (doc_value is None or doc_value > operand):
                        return False
                    if operator == "$gt" and (doc_value is None or doc_value <= operand):
                        return False
                    if operator == "$gte" and (doc_value is None or doc_value < operand):
                        return False
                    if operator == "$eq" and doc_value != operand:
                        return False
                continue

            if doc_value != value:
                return False
        return True

    @staticmethod
    def _set_path(doc, key, value):
        target = doc
        parts = key.split(".")
        for part in parts[:-1]:
            if isinstance(target, list):
                target = target[int(part)]
                continue
            next_target = target.get(part)
            if next_target is None:
                next_target = {}
                target[part] = next_target
            target = next_target
        last = parts[-1]
        if isinstance(target, list):
            target[int(last)] = value
        else:
            target[last] = value

    @staticmethod
    def _unset_path(doc, key):
        target = doc
        parts = key.split(".")
        for part in parts[:-1]:
            if isinstance(target, list):
                try:
                    target = target[int(part)]
                except (IndexError, TypeError, ValueError):
                    return
            elif isinstance(target, dict):
                target = target.get(part)
                if target is None:
                    return
            else:
                return
        last = parts[-1]
        if isinstance(target, list):
            try:
                target[int(last)] = None
            except (IndexError, TypeError, ValueError):
                return
        elif isinstance(target, dict):
            target.pop(last, None)

    def _apply_update(self, doc, update):
        for key, value in update.get("$set", {}).items():
            self._set_path(doc, key, value)
        for key in update.get("$unset", {}):
            self._unset_path(doc, key)
        for key, value in update.get("$inc", {}).items():
            current, _ = self._get_path(doc, key)
            self._set_path(doc, key, (current or 0) + value)
        for key, value in update.get("$push", {}).items():
            current, _ = self._get_path(doc, key)
            items = list(current or [])
            items.append(value)
            self._set_path(doc, key, items)
        return doc

    async def find_one(self, query, projection=None):
        for doc in self.docs.values():
            if self._matches(doc, query):
                return dict(doc)
        return None

    async def insert_one(self, doc):
        self.docs[doc["id"]] = dict(doc)
        return SimpleNamespace(inserted_id=doc["id"])

    async def update_one(self, query, update):
        for release_id, doc in self.docs.items():
            if self._matches(doc, query):
                self.docs[release_id] = self._apply_update(doc, update)
                return SimpleNamespace(matched_count=1, modified_count=1)
        return SimpleNamespace(matched_count=0, modified_count=0)

    async def update_many(self, query, update):
        modified = 0
        for release_id, doc in self.docs.items():
            if self._matches(doc, query):
                self.docs[release_id] = self._apply_update(doc, update)
                modified += 1
        return SimpleNamespace(modified_count=modified)

    async def find_one_and_update(self, query, update, sort=None, projection=None, return_document=None):
        candidates = [doc for doc in self.docs.values() if self._matches(doc, query)]
        if not candidates:
            return None
        if sort:
            for field, direction in reversed(sort):
                candidates.sort(key=lambda item: item.get(field) or "", reverse=direction == -1)
        doc = candidates[0]
        self._apply_update(doc, update)
        self.docs[doc["id"]] = doc
        return dict(doc)

    async def delete_one(self, query):
        for release_id, doc in list(self.docs.items()):
            if self._matches(doc, query):
                self.docs.pop(release_id, None)
                return SimpleNamespace(deleted_count=1)
        return SimpleNamespace(deleted_count=0)

    def find(self, query, projection=None):
        return FakeCursor([dict(doc) for doc in self.docs.values() if self._matches(doc, query or {})])


class FakeReleaseUploadsCollection(FakeReleasesCollection):
    pass


class FakeContentIdCasesCollection:
    def __init__(self, docs):
        self.docs = {doc["id"]: dict(doc) for doc in docs}

    async def find_one(self, query, projection=None):
        for doc in self.docs.values():
            if all(doc.get(key) == value for key, value in query.items()):
                return dict(doc)
        return None

    async def update_one(self, query, update):
        doc = self.docs.get(query.get("id"))
        if not doc:
            return SimpleNamespace(matched_count=0, modified_count=0)
        doc.update(update.get("$set", {}))
        self.docs[doc["id"]] = doc
        return SimpleNamespace(matched_count=1, modified_count=1)

    async def find_one_and_update(self, query, update, sort=None, projection=None, return_document=None):
        candidates = []
        for doc in self.docs.values():
            if all(doc.get(key) == value for key, value in query.items()):
                candidates.append(doc)
        if not candidates:
            return None
        if sort:
            for field, direction in reversed(sort):
                candidates.sort(key=lambda item: item.get(field) or "", reverse=direction == -1)
        doc = candidates[0]
        doc.update(update.get("$set", {}))
        self.docs[doc["id"]] = doc
        return dict(doc)


class FakeDB:
    def __init__(self, docs):
        self.releases = FakeReleasesCollection(docs)


class FakeUsersCollection:
    def __init__(self, doc):
        self.doc = dict(doc)

    async def find_one(self, query, projection=None):
        return dict(self.doc)


def make_upload(filename: str, content: bytes, content_type: str | None = None) -> UploadFile:
    headers = Headers({"content-type": content_type}) if content_type else None
    return UploadFile(filename=filename, file=io.BytesIO(content), headers=headers)


def make_zip_upload(filename: str, files: dict[str, bytes]) -> UploadFile:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        for member_name, content in files.items():
            archive.writestr(member_name, content)
    buffer.seek(0)
    return UploadFile(filename=filename, file=buffer, headers=Headers({"content-type": "application/zip"}))


def make_request():
    return SimpleNamespace(
        base_url="https://api.therecordbase.com/",
        client=SimpleNamespace(host="127.0.0.1"),
    )


def run(coro):
    return asyncio.run(coro)


def test_create_release_uses_record_base_branding_for_free_plan(monkeypatch):
    fake_db = FakeDB([])
    monkeypatch.setattr(server, "db", fake_db)
    sent_email = {}

    async def fake_user(_request):
        return {
            "_id": "user-free",
            "team_id": None,
            "plan": "artist",
            "label_name": "Should Not Leak",
            "email": "free@example.com",
        }

    monkeypatch.setattr(server, "get_current_user", fake_user)

    async def fake_share_email(to_email, release):
        sent_email["to_email"] = to_email
        sent_email["release_id"] = release["id"]
        sent_email["promo_slug"] = release["promo_slug"]

    monkeypatch.setattr(server, "send_release_share_link_email", fake_share_email)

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
        rights_certified=True,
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
    assert sent_email["to_email"] == "free@example.com"
    assert sent_email["release_id"] == result["id"]
    assert sent_email["promo_slug"]


def test_create_release_draft_does_not_invent_rights_certification(monkeypatch):
    fake_db = FakeDB([])
    monkeypatch.setattr(server, "db", fake_db)

    async def fake_user(_request):
        return {
            "_id": "user-draft-rights",
            "team_id": None,
            "plan": "artist",
            "label_name": None,
        }

    monkeypatch.setattr(server, "get_current_user", fake_user)

    payload = server.ReleaseCreate(
        title="Uncertified Draft",
        genre="Pop",
        language="English",
        release_date="2026-04-07",
        primary_artists=["Draft Artist"],
        save_as_draft=True,
    )

    result = run(server.create_release(payload, make_request()))
    stored = fake_db.releases.docs[result["id"]]

    assert payload.rights_certified is False
    assert stored["rights_certified"] is False
    assert stored["rights_certified_at"] is None
    assert stored["rights_certified_ip"] is None


def test_create_release_normalizes_pasted_store_profile_links(monkeypatch):
    fake_db = FakeDB([])
    monkeypatch.setattr(server, "db", fake_db)

    async def fake_user(_request):
        return {
            "_id": "user-links",
            "team_id": None,
            "plan": "artist",
            "label_name": None,
        }

    monkeypatch.setattr(server, "get_current_user", fake_user)

    payload = server.ReleaseCreate(
        title="Linked Release",
        genre="Pop",
        language="English",
        release_date="2026-04-07",
        primary_artists=[{
            "name": "Linked Artist",
            "isNewArtist": False,
            "spotifyUri": "https://open.spotify.com/artist/2CIMQHirSU0MQqyYHq0eOx?si=abc123",
            "appleId": "https://music.apple.com/us/artist/test-artist/id1452946818",
        }],
        spotify_uri="https://open.spotify.com/artist/2CIMQHirSU0MQqyYHq0eOx?si=xyz789",
        apple_uri="https://music.apple.com/us/artist/test-artist/1452946818",
        rights_certified=True,
    )

    result = run(server.create_release(payload, make_request()))
    stored = fake_db.releases.docs[result["id"]]

    assert stored["spotify_uri"] == "spotify:artist:2CIMQHirSU0MQqyYHq0eOx"
    assert stored["apple_uri"] == "1452946818"
    assert stored["primary_artists_full"][0]["spotifyUri"] == "spotify:artist:2CIMQHirSU0MQqyYHq0eOx"
    assert stored["primary_artists_full"][0]["appleId"] == "1452946818"


def test_create_release_blocks_video_distribution_while_feature_is_coming_soon(monkeypatch):
    fake_db = FakeDB([])
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "sync_release_split_records", lambda *_args, **_kwargs: asyncio.sleep(0))
    monkeypatch.setattr(server, "log_activity_event", lambda *_args, **_kwargs: asyncio.sleep(0))

    async def fake_user(_request):
        return {
            "_id": "user-video",
            "team_id": None,
            "plan": "enterprise",
            "label_name": "Video Label",
        }

    monkeypatch.setattr(server, "get_current_user", fake_user)

    payload = server.ReleaseCreate(
        title="Video Release",
        distribution_mode="video",
        genre="Pop",
        language="English",
        release_date="2026-04-07",
        primary_artists=["Video Artist"],
        rights_certified=True,
        vevo_channel_action="create",
        video_beta_acknowledged=True,
    )

    with pytest.raises(server.HTTPException) as exc_info:
        run(server.create_release(payload, make_request()))

    assert exc_info.value.status_code == 403
    assert exc_info.value.detail == "TRB Video is coming soon"
    assert fake_db.releases.docs == {}


def test_create_release_coming_soon_gate_precedes_video_plan_check(monkeypatch):
    fake_db = FakeDB([])
    monkeypatch.setattr(server, "db", fake_db)

    async def fake_user(_request):
        return {
            "_id": "user-video-blocked",
            "team_id": None,
            "plan": "artist",
            "label_name": None,
        }

    monkeypatch.setattr(server, "get_current_user", fake_user)

    payload = server.ReleaseCreate(
        title="Blocked Video Release",
        distribution_mode="video",
        genre="Pop",
        language="English",
        release_date="2026-04-07",
        primary_artists=["Blocked Artist"],
        rights_certified=True,
        vevo_channel_action="create",
        video_beta_acknowledged=True,
    )

    with pytest.raises(server.HTTPException) as exc_info:
        run(server.create_release(payload, make_request()))

    assert exc_info.value.status_code == 403
    assert exc_info.value.detail == "TRB Video is coming soon"


def test_update_release_normalizes_pasted_store_profile_links(monkeypatch):
    release = {
        "id": "release-links",
        "user_id": "user-links",
        "team_id": None,
        "title": "Old Title",
        "genre": "Pop",
        "language": "English",
        "release_date": "2026-04-07",
        "release_time": "00:00",
        "primary_artists": ["Old Artist"],
        "primary_artists_full": [{"name": "Old Artist", "isNewArtist": False}],
        "featured_artists": [],
        "featured_artists_full": [],
        "spotify_uri": None,
        "apple_uri": None,
        "status": "draft",
    }
    fake_db = FakeDB([release])
    monkeypatch.setattr(server, "db", fake_db)

    async def fake_user(_request):
        return {"_id": "user-links", "role": "artist", "team_id": None, "plan": "artist"}

    monkeypatch.setattr(server, "get_current_user", fake_user)

    payload = server.ReleaseUpdate(
        primary_artists=[{
            "name": "Updated Artist",
            "isNewArtist": False,
            "spotifyUri": "https://open.spotify.com/artist/0TnOYISbd1XYRBk9myaseg",
            "appleId": "https://music.apple.com/us/artist/updated-artist/id159260351",
        }],
        spotify_uri="https://open.spotify.com/artist/0TnOYISbd1XYRBk9myaseg",
        apple_uri="https://music.apple.com/us/artist/updated-artist/id159260351",
    )

    run(server.update_release("release-links", payload, make_request()))
    stored = fake_db.releases.docs["release-links"]

    assert stored["spotify_uri"] == "spotify:artist:0TnOYISbd1XYRBk9myaseg"
    assert stored["apple_uri"] == "159260351"
    assert stored["primary_artists_full"][0]["spotifyUri"] == "spotify:artist:0TnOYISbd1XYRBk9myaseg"
    assert stored["primary_artists_full"][0]["appleId"] == "159260351"


def test_toolost_test_export_returns_multitrack_csv_without_stamping(monkeypatch):
    fake_db = FakeDB([
        {
            "id": "release-toolost-1",
            "status": "approved",
            "is_exported": False,
            "title": "Cartoons",
            "release_date": "2026-05-01",
            "original_release_date": "2026-05-01",
            "label_name": "The Record Base",
            "catalog_number": "TRB-2001",
            "upc": "123456789012",
            "genre": "Hip-Hop/Rap",
            "language": "English",
            "primary_artists_full": [{"name": "Ben Beal"}],
            "featured_artists_full": [{"name": "Elijah Who"}],
            "producers": ["Elijah Who"],
            "songwriter_names": ["Ben Beal", "Elijah Who"],
            "is_explicit": True,
            "artwork_url": "https://cdn.example.test/artwork.jpg",
            "tracks": [
                {
                    "title": "Cartoons",
                    "isrc": "QZPEW2130775",
                    "audio_url": "https://cdn.example.test/audio-1.flac",
                    "genre": "Hip-Hop/Rap",
                    "language": "English",
                    "is_explicit": True,
                    "songwriter_names": ["Ben Beal", "Elijah Who"],
                },
                {
                    "title": "Wow!",
                    "isrc": "QZPEW2130776",
                    "audio_url": "https://cdn.example.test/audio-2.flac",
                    "genre": "Hip-Hop/Rap",
                    "language": "English",
                    "is_explicit": True,
                },
            ],
        }
    ])
    monkeypatch.setattr(server, "db", fake_db)

    async def fake_user(_request):
        return {"_id": "admin-1", "role": "owner", "plan": "enterprise", "has_paid_subscription": True}

    monkeypatch.setattr(server, "get_current_user", fake_user)

    response = run(server.export_toolost_test_csv(make_request()))
    body = response.body.decode("utf-8")
    lines = body.strip().splitlines()

    assert response.headers["Content-Disposition"] == "attachment; filename=delivery_api_bulk_import.csv"
    assert lines[0].startswith("#metadata")
    assert any("total_releases,1" in line for line in lines)
    assert any("total_tracks,2" in line for line in lines)
    assert any("Cartoons" in line and "QZPEW2130775" in line for line in lines)
    assert any("Wow!" in line and "QZPEW2130776" in line for line in lines)
    assert fake_db.releases.docs["release-toolost-1"]["is_exported"] is False


def test_live_catalog_scan_includes_link_candidates_for_same_artist(monkeypatch):
    class FakeCursor:
        def __init__(self, items):
            self.items = list(items)

        async def to_list(self, _limit):
            return list(self.items)

    class FakeCollection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]

        def find(self, query=None, projection=None):
            query = query or {}
            if query.get("email", {}).get("$in"):
                emails = {str(item).lower() for item in query["email"]["$in"]}
                return FakeCursor([doc for doc in self.docs if str(doc.get("email") or "").lower() in emails])
            return FakeCursor(self.docs)

    csv_content = "\n".join([
        "User Email,Release ID,Catalog Number,UPC,Primary Artist,Release Title,Release Date,Release Format,Track Listing,Track ID,Track Title,ISRC",
        "artist@example.com,live-100,CAT-100,111111111111,Artist One,Here I Am,2026-05-29,Single,1,track-100,Here I Am,QZAAA1111111",
    ])

    fake_db = SimpleNamespace(
        releases=FakeCollection([
            {
                "id": "release-existing",
                "title": "Here I Am (Draft)",
                "release_date": "2026-05-20",
                "status": "draft",
                "label_name": "Label One",
                "upc": None,
                "primary_artists": ["Artist One"],
                "primary_artists_full": [{"name": "Artist One"}],
                "tracks": [{"track_number": 1, "title": "Here I Am", "isrc": None}],
                "imported_from_catalog": False,
            }
        ]),
        users=FakeCollection([
            {
                "_id": "user-1",
                "email": "artist@example.com",
                "name": "Artist One User",
                "artist_name": "Artist One",
                "label_name": None,
                "role": "artist",
                "team_id": None,
            }
        ]),
    )
    monkeypatch.setattr(server, "db", fake_db)

    result = run(server.build_live_catalog_scan_result(csv_content))

    assert result["missing_count"] == 1
    assert result["missing"][0]["link_candidates"][0]["id"] == "release-existing"


def test_link_live_catalog_release_to_existing_updates_catalog_codes(monkeypatch):
    fake_db = FakeDB([
        {
            "id": "release-link-me",
            "title": "Here I Am",
            "release_date": "2026-05-20",
            "status": "approved",
            "label_name": "Label One",
            "upc": None,
            "isrc": None,
            "catalog_number": None,
            "catalog_source_release_id": None,
            "tracks": [{"track_number": 1, "title": "Here I Am", "isrc": None}],
        }
    ])
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "log_activity_event", lambda *_args, **_kwargs: asyncio.sleep(0))

    async def fake_user(_request):
        return {"_id": "admin-1", "role": "owner", "plan": "enterprise", "has_paid_subscription": True}

    monkeypatch.setattr(server, "get_current_user", fake_user)

    payload = server.AdminLiveCatalogLinkRequest(
        existing_release_id="release-link-me",
        source_release_id="live-100",
        catalog_number="CAT-100",
        upc="111111111111",
        primary_artist="Artist One",
        release_title="Here I Am",
        release_date="2026-05-29",
        release_format="Single",
        release_link="https://too.fm/here-i-am",
        tracks=[server.AdminCatalogImportTrack(track_number=1, title="Here I Am", isrc="QZAAA1111111")],
    )

    result = run(server.link_live_catalog_release_to_existing(payload, make_request()))
    stored = fake_db.releases.docs["release-link-me"]

    assert result["message"] == "Live catalog metadata linked to the existing release"
    assert stored["catalog_source_release_id"] == "live-100"
    assert stored["catalog_number"] == "CAT-100"
    assert stored["upc"] == "111111111111"
    assert stored["tracks"][0]["isrc"] == "QZAAA1111111"
    assert stored["isrc"] == "QZAAA1111111"


def test_update_admin_release_codes_updates_release_and_tracks(monkeypatch):
    fake_db = FakeDB([
        {
            "id": "release-code-update",
            "title": "Code Update",
            "status": "distributed",
            "upc": None,
            "isrc": None,
            "tracks": [
                {"track_number": 1, "title": "Song One", "isrc": None},
                {"track_number": 2, "title": "Song Two", "isrc": None},
            ],
        }
    ])
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "log_activity_event", lambda *_args, **_kwargs: asyncio.sleep(0))

    async def fake_user(_request):
        return {"_id": "admin-1", "role": "owner", "plan": "enterprise", "has_paid_subscription": True}

    monkeypatch.setattr(server, "get_current_user", fake_user)

    payload = server.AdminReleaseCodesUpdateRequest(
        upc="123456789012",
        isrc="QZAAA1111111",
        tracks=[
            server.AdminReleaseCodesTrackUpdate(track_number=1, isrc="QZAAA1111111"),
            server.AdminReleaseCodesTrackUpdate(track_number=2, isrc="QZAAA1111112"),
        ],
    )

    result = run(server.update_admin_release_codes("release-code-update", payload, make_request()))
    stored = fake_db.releases.docs["release-code-update"]

    assert result["message"] == "Release codes updated"
    assert stored["status"] == "distributed"
    assert stored["upc"] == "123456789012"
    assert stored["isrc"] == "QZAAA1111111"
    assert stored["tracks"][0]["isrc"] == "QZAAA1111111"
    assert stored["tracks"][1]["isrc"] == "QZAAA1111112"


def test_update_admin_release_codes_cannot_replace_live_release_codes(monkeypatch):
    fake_db = FakeDB([
        {
            "id": "release-code-locked",
            "title": "Code Locked",
            "status": "distributed",
            "upc": "111111111111",
            "isrc": "QZAAA0000001",
            "tracks": [{"track_number": 1, "title": "Song One", "isrc": "QZAAA0000001"}],
        }
    ])
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "log_activity_event", lambda *_args, **_kwargs: asyncio.sleep(0))

    async def fake_user(_request):
        return {"_id": "admin-1", "role": "owner", "plan": "enterprise", "has_paid_subscription": True}

    monkeypatch.setattr(server, "get_current_user", fake_user)

    payload = server.AdminReleaseCodesUpdateRequest(upc="123456789012")

    with pytest.raises(server.HTTPException) as exc_info:
        run(server.update_admin_release_codes("release-code-locked", payload, make_request()))

    assert exc_info.value.status_code == 409
    assert fake_db.releases.docs["release-code-locked"]["upc"] == "111111111111"


def test_upload_routes_replace_existing_files(monkeypatch, tmp_path):
    audio_dir = tmp_path / "audio"
    artwork_dir = tmp_path / "artwork"
    video_dir = tmp_path / "video"
    audio_dir.mkdir()
    artwork_dir.mkdir()
    video_dir.mkdir()

    release = {
        "id": "release-1",
        "user_id": "user-1",
        "audio_path": None,
        "artwork_path": None,
        "tracks": [{}],
    }
    fake_db = FakeDB([release])

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "AUDIO_UPLOAD_DIR", audio_dir)
    monkeypatch.setattr(server, "ARTWORK_UPLOAD_DIR", artwork_dir)
    monkeypatch.setattr(server, "VIDEO_UPLOAD_DIR", video_dir)
    monkeypatch.setattr(server, "PUBLIC_API_BASE_URL", "https://api.therecordbase.com")

    async def fake_create_audio_processing_task(*_args, **_kwargs):
        return "task-upload-replacement"

    monkeypatch.setattr(server, "create_audio_processing_task", fake_create_audio_processing_task)

    async def fake_user(_request):
        return {"_id": "user-1", "role": "label_owner"}

    monkeypatch.setattr(server, "get_current_user", fake_user)

    old_audio = audio_dir / "release-1_audio.wav"
    old_audio.write_bytes(b"old-audio")
    old_artwork = artwork_dir / "release-1_artwork.png"
    old_artwork.write_bytes(b"old-artwork")

    audio_bytes = b"ID3\x04\x00\x00new-audio"
    artwork_bytes = b"\xff\xd8\xffnew-artwork"
    audio_response = run(server.upload_audio("release-1", make_request(), make_upload("song.mp3", audio_bytes)))
    artwork_response = run(server.upload_artwork("release-1", make_request(), make_upload("cover.jpg", artwork_bytes)))

    stored = fake_db.releases.docs["release-1"]
    new_audio = Path(stored["tracks"][0]["audio_path"])
    new_artwork = Path(stored["artwork_path"])

    assert new_audio.read_bytes() == audio_bytes
    assert not old_audio.exists()
    assert not old_artwork.exists()
    assert new_artwork.read_bytes() == artwork_bytes
    assert audio_response["url"] == server.build_track_audio_url("release-1", 1)
    assert artwork_response["url"] == server.build_public_upload_url(str(new_artwork))


def test_upload_video_replaces_existing_file(monkeypatch, tmp_path):
    video_dir = tmp_path / "video"
    video_dir.mkdir()

    release = {
        "id": "release-video",
        "user_id": "user-video",
        "distribution_mode": "video",
        "video_path": None,
    }
    fake_db = FakeDB([release])

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "VIDEO_UPLOAD_DIR", video_dir)
    monkeypatch.setattr(server, "PUBLIC_API_BASE_URL", "https://api.therecordbase.com")

    async def fake_user(_request):
        return {"_id": "user-video", "role": "artist", "plan": "enterprise"}

    monkeypatch.setattr(server, "get_current_user", fake_user)

    old_video = video_dir / "release-video_video.mov"
    old_video.write_bytes(b"old-video")

    video_bytes = b"\x00\x00\x00\x18ftypisomnew-video"
    response = run(server.upload_video("release-video", make_request(), make_upload("master.mp4", video_bytes)))

    new_video = video_dir / "release-video_video.mp4"
    assert not old_video.exists()
    assert new_video.read_bytes() == video_bytes
    assert response["url"] == server.build_release_video_url("release-video")
    assert fake_db.releases.docs["release-video"]["video_path"] == str(new_video)
    assert fake_db.releases.docs["release-video"]["video_original_filename"] == "master.mp4"


def test_upload_video_blocks_non_enterprise_access(monkeypatch, tmp_path):
    video_dir = tmp_path / "video"
    video_dir.mkdir()

    release = {
        "id": "release-video-blocked",
        "user_id": "user-video-blocked",
        "distribution_mode": "video",
        "video_path": None,
    }
    fake_db = FakeDB([release])

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "VIDEO_UPLOAD_DIR", video_dir)

    async def fake_user(_request):
        return {"_id": "user-video-blocked", "role": "artist", "plan": "artist"}

    monkeypatch.setattr(server, "get_current_user", fake_user)

    with pytest.raises(server.HTTPException) as exc_info:
        run(server.upload_video("release-video-blocked", make_request(), make_upload("master.mp4", b"new-video")))

    assert exc_info.value.status_code == 403
    assert "Enterprise plan" in exc_info.value.detail


def test_delete_release_requests_takedown(monkeypatch, tmp_path):
    audio_path = tmp_path / "audio" / "release-2_audio.wav"
    artwork_path = tmp_path / "artwork" / "release-2_artwork.png"
    video_path = tmp_path / "video" / "release-2_video.mp4"
    audio_path.parent.mkdir()
    artwork_path.parent.mkdir()
    video_path.parent.mkdir()
    audio_path.write_bytes(b"audio")
    artwork_path.write_bytes(b"artwork")
    video_path.write_bytes(b"video")

    release = {
        "id": "release-2",
        "user_id": "user-2",
        "status": "distributed",
        "audio_path": str(audio_path),
        "artwork_path": str(artwork_path),
        "video_path": str(video_path),
    }
    fake_db = FakeDB([release])

    monkeypatch.setattr(server, "db", fake_db)

    async def fake_user(_request):
        return {"_id": "admin-2", "role": "owner"}

    monkeypatch.setattr(server, "get_current_user", fake_user)

    response = run(server.request_takedown("release-2", make_request()))

    assert response["message"] == "Takedown requested"
    assert audio_path.exists()
    assert artwork_path.exists()
    assert fake_db.releases.docs["release-2"]["status"] == "takedown_requested"
    assert fake_db.releases.docs["release-2"]["takedown_date"] is not None


def test_delete_undelivered_approved_release_does_not_purge_catalog_entries(monkeypatch, tmp_path):
    audio_path = tmp_path / "audio" / "release-2a_audio.wav"
    artwork_path = tmp_path / "artwork" / "release-2a_artwork.png"
    audio_path.parent.mkdir()
    artwork_path.parent.mkdir()
    audio_path.write_bytes(b"audio")
    artwork_path.write_bytes(b"artwork")

    release = {
        "id": "release-2a",
        "user_id": "user-2",
        "status": "approved",
        "audio_path": str(audio_path),
        "artwork_path": str(artwork_path),
    }
    fake_db = FakeDB([release])

    monkeypatch.setattr(server, "db", fake_db)

    async def fake_user(_request):
        return {"_id": "admin-2", "role": "owner"}

    catalog_deletes = {"internal": 0, "chromaprint": 0}

    async def fake_delete_internal_catalog(_release_id):
        catalog_deletes["internal"] += 1
        return {"deleted": 1}

    async def fake_delete_chromaprint_catalog(_release_id):
        catalog_deletes["chromaprint"] += 1
        return {"deleted": 1}

    monkeypatch.setattr(server, "get_current_user", fake_user)
    monkeypatch.setattr(server, "_delete_internal_approved_catalog_entries", fake_delete_internal_catalog)
    monkeypatch.setattr(server, "_delete_chromaprint_catalog_entries", fake_delete_chromaprint_catalog)

    response = run(server.delete_release("release-2a", make_request()))

    assert response["message"] == "Release deleted"
    assert "release-2a" not in fake_db.releases.docs
    assert catalog_deletes["internal"] == 0
    assert catalog_deletes["chromaprint"] == 0
    assert not audio_path.exists()
    assert not artwork_path.exists()


def test_admin_purge_release_marks_takedown_and_deletes_catalog_entries(monkeypatch, tmp_path):
    audio_path = tmp_path / "audio" / "release-2b_audio.wav"
    artwork_path = tmp_path / "artwork" / "release-2b_artwork.png"
    audio_path.parent.mkdir()
    artwork_path.parent.mkdir()
    audio_path.write_bytes(b"audio")
    artwork_path.write_bytes(b"artwork")

    release = {
        "id": "release-2b",
        "user_id": "user-2",
        "status": "distributed",
        "audio_path": str(audio_path),
        "artwork_path": str(artwork_path),
    }
    fake_db = FakeDB([release])

    monkeypatch.setattr(server, "db", fake_db)

    async def fake_user(_request):
        return {"_id": "admin-2", "role": "owner"}

    catalog_deletes = {"internal": 0, "chromaprint": 0}

    async def fake_delete_internal_catalog(_release_id):
        catalog_deletes["internal"] += 1
        return {"deleted": 1}

    async def fake_delete_chromaprint_catalog(_release_id):
        catalog_deletes["chromaprint"] += 1
        return {"deleted": 1}

    monkeypatch.setattr(server, "get_current_user", fake_user)
    monkeypatch.setattr(server, "_delete_internal_approved_catalog_entries", fake_delete_internal_catalog)
    monkeypatch.setattr(server, "_delete_chromaprint_catalog_entries", fake_delete_chromaprint_catalog)

    response = run(server.purge_release("release-2b", make_request()))

    assert response["message"] == "Release marked as taken down"
    assert response["status"] == "takedown_completed"
    assert fake_db.releases.docs["release-2b"]["status"] == "takedown_completed"
    assert fake_db.releases.docs["release-2b"]["catalog_takedown_locked"] is True
    assert catalog_deletes["internal"] == 1
    assert catalog_deletes["chromaprint"] == 1
    assert audio_path.exists()
    assert artwork_path.exists()


def test_backfill_chromaprint_catalog_skips_existing_entries(monkeypatch):
    releases = [
        {"id": "release-1", "status": "approved"},
        {"id": "release-2", "status": "distributed"},
        {"id": "release-3", "status": "rejected"},
        {"id": "release-4", "status": "store_rejected"},
        {"id": "release-5", "status": "submitted"},
    ]

    class FakeReleasesCollection:
        def find(self, query, projection=None):
            status = query.get("status")
            allowed = set(status.get("$in", [])) if isinstance(status, dict) else {status}
            return FakeCursor([release for release in releases if release.get("status") in allowed])

    class FakeCatalog:
        async def find_one(self, query, projection=None):
            if query.get("release_id") == "release-1":
                return {"release_id": "release-1"}
            return None

        async def delete_many(self, query):
            deleted_release_ids.append(query.get("release_id"))
            return SimpleNamespace(deleted_count=1 if query.get("release_id") in {"release-3", "release-4"} else 0)

    fake_db = SimpleNamespace(releases=FakeReleasesCollection(), chromaprint_catalog=FakeCatalog())
    monkeypatch.setattr(server, "db", fake_db)

    stored_release_ids = []
    deleted_release_ids = []

    async def fake_store(release):
        stored_release_ids.append(release["id"])
        return {"stored": 1, "available": True}

    monkeypatch.setattr(server, "_store_chromaprint_catalog_entries", fake_store)

    result = run(server._backfill_chromaprint_catalog_entries(skip_existing=True))

    assert result["processed"] == 4
    assert result["stored"] == 1
    assert result["skipped"] == 3
    assert stored_release_ids == ["release-2"]
    assert deleted_release_ids == ["release-3", "release-4"]


def test_backfill_all_chromaprint_catalog_entries_runs_until_complete(monkeypatch):
    calls = []

    async def fake_backfill(skip_existing=False, batch_size=server.CHROMAPRINT_RECONCILIATION_BATCH_SIZE):
        calls.append((skip_existing, batch_size))
        if len(calls) == 1:
            return {
                "processed": 25,
                "stored": 25,
                "skipped": 0,
                "failures": [],
                "has_more": True,
                "batch_size": batch_size,
            }
        return {
            "processed": 4,
            "stored": 4,
            "skipped": 0,
            "failures": [],
            "has_more": False,
            "batch_size": batch_size,
        }

    monkeypatch.setattr(server, "_backfill_chromaprint_catalog_entries", fake_backfill)

    result = run(server._backfill_all_chromaprint_catalog_entries(skip_existing=True, batch_size=25))

    assert calls == [(True, 25), (True, 25)]
    assert result["processed"] == 29
    assert result["stored"] == 29
    assert result["skipped"] == 0
    assert result["batches"] == 2


def test_get_boardroom_chromaprint_catalog_returns_items(monkeypatch):
    class FakeCatalog:
        def __init__(self, docs):
            self.docs = docs

        def find(self, query, projection=None):
            status = query.get("status")
            if isinstance(status, dict) and "$in" in status:
                allowed = set(status["$in"])
                items = [doc for doc in self.docs if doc.get("status") in allowed]
            else:
                items = [doc for doc in self.docs if status is None or doc.get("status") == status]
            return FakeCursor(items)

    fake_db = SimpleNamespace(
        users=SimpleNamespace(aggregate=lambda *_args, **_kwargs: FakeCursor([]), count_documents=lambda *_args, **_kwargs: asyncio.sleep(0, result=0)),
        releases=SimpleNamespace(count_documents=lambda *_args, **_kwargs: asyncio.sleep(0, result=0)),
        withdrawals=SimpleNamespace(count_documents=lambda *_args, **_kwargs: asyncio.sleep(0, result=0)),
        audit_logs=SimpleNamespace(find=lambda *_args, **_kwargs: FakeCursor([])),
        chromaprint_catalog=FakeCatalog([
            {"id": "fp-2", "track_title": "Second Song", "artist_text": "Artist B", "release_title": "Release B", "track_number": 2, "status": "distributed", "created_at": "2026-04-18T10:00:00+00:00"},
            {"id": "fp-1", "track_title": "First Song", "artist_text": "Artist A", "release_title": "Release A", "track_number": 1, "status": "approved", "created_at": "2026-04-19T10:00:00+00:00"},
        ]),
    )
    monkeypatch.setattr(server, "db", fake_db)

    async def fake_user(_request):
        return {"_id": "owner-1", "role": "owner", "power_level": 10, "seat_status": "active"}

    monkeypatch.setattr(server, "get_current_user", fake_user)

    result = run(server.get_boardroom_chromaprint_catalog(make_request(), limit=50))

    assert result["count"] == 2
    assert [item["id"] for item in result["items"]] == ["fp-1", "fp-2"]


def test_find_chromaprint_catalog_match_requires_approved_or_distributed_entries(monkeypatch):
    captured_query = {}

    class FakeCatalog:
        async def find_one(self, query, projection=None):
            captured_query.update(query)
            status = query.get("status", {})
            status_values = status.get("$in", []) if isinstance(status, dict) else []
            if query.get("fingerprint") == "abc123" and "approved" in status_values:
                return {
                    "track_title": "Draft Song",
                    "artist_text": "Artist A",
                    "release_title": "Draft Release",
                }
            return None

    monkeypatch.setattr(server.db, "chromaprint_catalog", FakeCatalog(), raising=False)
    monkeypatch.setattr(server, "resolve_media_binary", lambda *args, **kwargs: "/usr/bin/fpcalc")
    monkeypatch.setattr(server, "_run_fpcalc_json", lambda *args, **kwargs: {
        "fingerprint": "abc123",
        "duration": 12.0,
        "raw": {"fingerprint": "abc123", "duration": 12.0},
    })

    result = run(server._find_chromaprint_catalog_match("/tmp/audio.wav"))

    assert captured_query == {"fingerprint": "abc123", "status": {"$in": ["approved", "distributed"]}}
    assert result["passed"] is False
    assert "Draft Song" in result["reason"]


def test_preview_and_import_chromaprint_library(monkeypatch, tmp_path):
    csv_upload = make_upload(
        "import.csv",
        (
            "title,artist,audio_filename,release_title\n"
            "Popular Song,Artist One,song-one.mp3,Popular Pack\n"
            "Missing Song,Artist Two,missing.mp3,Popular Pack\n"
        ).encode("utf-8"),
        "text/csv",
    )
    zip_upload = make_zip_upload(
        "audio.zip",
        {"song-one.mp3": b"song-one-audio"},
    )

    class FakeCatalog:
        def __init__(self):
            self.docs = []

        async def find_one(self, query, projection=None):
            return None

        async def insert_many(self, docs):
            self.docs.extend(docs)
            return SimpleNamespace(inserted_ids=[doc["id"] for doc in docs])

    fake_db = SimpleNamespace(chromaprint_catalog=FakeCatalog())
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "resolve_media_binary", lambda *args, **kwargs: "/usr/bin/fpcalc")
    monkeypatch.setattr(server, "CHROMAPRINT_IMPORT_DIR", tmp_path / "chromaprint-imports")
    monkeypatch.setattr(server, "_run_fpcalc_json", lambda audio_path, *_args, **_kwargs: {
        "fingerprint": f"fp-{Path(audio_path).stem}",
        "duration": 12.0,
        "raw": {"fingerprint": f"fp-{Path(audio_path).stem}", "duration": 12.0},
    })

    preview = run(server._process_chromaprint_import_package(csv_upload, zip_upload, persist_files=False))
    assert preview["rows"] == 2
    assert preview["stored"] == 1
    assert preview["skipped"] == 1
    assert preview["skipped_missing_audio"] == 1
    assert preview["items"][0]["status"] in {"ready", "imported"}

    csv_upload_commit = make_upload(
        "import.csv",
        (
            "title,artist,audio_filename,release_title\n"
            "Popular Song,Artist One,song-one.mp3,Popular Pack\n"
            "Missing Song,Artist Two,missing.mp3,Popular Pack\n"
        ).encode("utf-8"),
        "text/csv",
    )
    zip_upload_commit = make_zip_upload(
        "audio.zip",
        {"song-one.mp3": b"song-one-audio"},
    )

    result = run(server._process_chromaprint_import_package(csv_upload_commit, zip_upload_commit, persist_files=True))

    assert result["rows"] == 2
    assert result["stored"] == 1
    assert result["skipped"] == 1
    assert len(fake_db.chromaprint_catalog.docs) == 1
    stored = fake_db.chromaprint_catalog.docs[0]
    assert stored["track_title"] == "Popular Song"
    assert stored["artist_text"] == "Artist One"
    assert stored["status"] == "approved"
    assert stored["source_type"] == "import"
    assert stored["fingerprint"] == "fp-song-one"
    assert stored["raw_fingerprint"] == []


def test_enterprise_song_metadata_import_matches_release_id_and_updates_title(monkeypatch):
    release = {
        "_id": "mongo-release-10",
        "id": "release-10",
        "user_id": "user-10",
        "team_id": "team-10",
        "title": "Old Title",
        "release_date": "2026-01-01",
        "primary_artists": ["Artist One"],
        "primary_artists_full": [{"name": "Artist One"}],
        "genre": "Hip-Hop",
        "language": "English",
        "tracks": [
            {
                "id": "track-10",
                "track_number": 1,
                "title": "Old Title",
                "isrc": "OLDISRC",
                "genre": "Hip-Hop",
                "language": "English",
                "primary_artists": ["Artist One"],
                "featured_artists_full": [],
                "featured_artists": [],
                "songwriter_names": [],
                "credits": [],
            }
        ],
    }
    fake_db = FakeDB([release])
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_release_scope_query", lambda _user: {})

    upload = make_upload(
        "catalog.csv",
        (
            "release id,release title,primary artist,genre,track title,track isrc\n"
            "release-10,New Title,Artist One,Pop,New Title,NEWISRC\n"
        ).encode("utf-8"),
        "text/csv",
    )

    result = run(
        server._process_song_metadata_import(
            upload,
            {"_id": "user-10", "role": "label_owner", "team_id": "team-10", "plan": "enterprise"},
            apply_updates=True,
        )
    )

    assert result["rows_processed"] == 1
    assert result["rows_matched"] == 1
    assert result["rows_unmatched"] == 0
    assert result["releases_updated"] == 1

    stored = fake_db.releases.docs["release-10"]
    assert stored["title"] == "New Title"
    assert stored["genre"] == "Pop"
    assert stored["tracks"][0]["title"] == "New Title"
    assert stored["tracks"][0]["isrc"] == "NEWISRC"


def test_request_takedown_updates_release_status(monkeypatch):
    release = {
        "_id": "mongo-release-3",
        "id": "release-3",
        "user_id": "user-3",
        "team_id": None,
        "status": "approved",
        "takedown_date": None,
    }
    fake_db = FakeDB([release])
    monkeypatch.setattr(server, "db", fake_db)

    async def fake_user(_request):
        return {"_id": "user-3", "role": "label_owner", "team_id": None}

    monkeypatch.setattr(server, "get_current_user", fake_user)

    response = run(server.request_takedown("release-3", make_request()))

    assert response["status"] == "takedown_requested"
    stored = fake_db.releases.docs["release-3"]
    assert stored["status"] == "takedown_requested"
    assert stored["takedown_date"] is not None


def test_invite_member_sends_email(monkeypatch):
    fake_db = SimpleNamespace(team_invites=SimpleNamespace(insert_one=None))
    captured_doc = {}

    async def fake_insert_one(doc):
        captured_doc.update(doc)
        return SimpleNamespace(inserted_id=doc["id"])

    fake_db.team_invites.insert_one = fake_insert_one
    monkeypatch.setattr(server, "db", fake_db)

    async def fake_user(_request):
        return {
            "_id": "owner-1",
            "team_id": None,
            "role": "label_owner",
            "label_name": "Test Label",
            "artist_name": "Fallback Artist"
        }

    sent = {}

    async def fake_send_invite_email(email, label_name, invite_link):
        sent.update({"email": email, "label_name": label_name, "invite_link": invite_link})
        return {"sent": True}

    async def fake_team_enterprise_access(_team_id):
        return False

    async def fake_cao_email(**_kwargs):
        return {"sent": False}

    monkeypatch.setattr(server, "get_current_user", fake_user)
    monkeypatch.setattr(server, "send_invite_email", fake_send_invite_email)
    monkeypatch.setattr(server, "team_grants_enterprise_portal_access", fake_team_enterprise_access)
    monkeypatch.setattr(server, "send_team_invite_cao_email", fake_cao_email)
    monkeypatch.setattr(server, "log_activity_event", lambda *_args, **_kwargs: asyncio.sleep(0))
    monkeypatch.setattr(server, "create_user_notification", lambda *_args, **_kwargs: asyncio.sleep(0))

    payload = server.TeamMemberInvite(email="invitee@example.com", role="artist", name="Invitee")
    response = run(server.invite_member(payload, make_request()))

    assert response["email_sent"] is True
    assert sent["email"] == "invitee@example.com"
    assert sent["label_name"] == "Test Label"
    assert sent["invite_link"].endswith(f"/invite/{captured_doc['id']}")


def test_accept_team_invite_assigns_team_access(monkeypatch):
    user_updates = {}
    invite_updates = {}

    class FakeUsersCollection:
        async def update_one(self, query, update):
            user_updates.update(update.get("$set", {}))
            return SimpleNamespace(modified_count=1)

    class FakeInvitesCollection:
        async def find_one(self, query):
            if query.get("id") == "invite-123":
                return {
                    "id": "invite-123",
                    "status": "pending",
                    "email": "member@example.com",
                    "team_id": "team-123",
                    "role": "artist",
                    "label_name": "Joined Label"
                }
            return None

        async def update_one(self, query, update):
            invite_updates.update(update.get("$set", {}))
            return SimpleNamespace(modified_count=1)

    fake_db = SimpleNamespace(team_invites=FakeInvitesCollection(), users=FakeUsersCollection())
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "ObjectId", lambda value: value)

    async def fake_team_enterprise_access(_team_id):
        return False

    async def fake_user(_request):
        return {
            "_id": "user-123",
            "email": "member@example.com",
            "team_id": None,
            "role": "viewer",
            "label_name": None
        }

    monkeypatch.setattr(server, "get_current_user", fake_user)
    monkeypatch.setattr(server, "team_grants_enterprise_portal_access", fake_team_enterprise_access)
    monkeypatch.setattr(server, "log_activity_event", lambda *_args, **_kwargs: asyncio.sleep(0))

    response = run(server.accept_team_invite("invite-123", make_request()))

    assert response["message"] == "Invite accepted"
    assert user_updates["team_id"] == "team-123"
    assert user_updates["role"] == "artist"
    assert user_updates["label_name"] == "Joined Label"
    assert user_updates["onboarding_complete"] is True
    assert invite_updates["status"] == "accepted"


def test_admin_takedowns_returns_requested_releases(monkeypatch):
    fake_db = FakeDB([
        {
            "_id": "mongo-release-4",
            "id": "release-4",
            "user_id": "user-4",
            "status": "takedown_requested",
            "takedown_date": "2026-04-07T10:00:00+00:00",
            "title": "Needs Removal",
        },
        {
            "_id": "mongo-release-5",
            "id": "release-5",
            "user_id": "user-5",
            "status": "approved",
            "title": "Should Not Show",
        },
    ])
    monkeypatch.setattr(server, "db", fake_db)

    async def fake_user(_request):
        return {"_id": "admin-1", "role": "owner"}

    monkeypatch.setattr(server, "get_current_user", fake_user)

    response = run(server.get_admin_takedowns(make_request()))

    assert len(response) == 1
    assert response[0]["id"] == "release-4"
    assert response[0]["_id"] == "mongo-release-4"


def test_mark_release_sent_to_distribution_updates_codes_and_export_flags(monkeypatch):
    fake_db = FakeDB([
        {
            "_id": "mongo-release-6",
            "id": "release-6",
            "status": "approved",
            "is_exported": False,
            "moderation_status": "CLEARED",
            "upc": None,
            "isrc": None,
        }
    ])
    monkeypatch.setattr(server, "db", fake_db)

    async def fake_user(_request):
        return {"_id": "admin-1", "role": "owner"}

    monkeypatch.setattr(server, "get_current_user", fake_user)
    monkeypatch.setattr(server, "ensure_release_in_store", lambda *_args, **_kwargs: asyncio.sleep(0, result={"stored": True}))
    monkeypatch.setattr(server, "log_activity_event", lambda *_args, **_kwargs: asyncio.sleep(0))
    monkeypatch.setattr(server, "log_audit_event", lambda *_args, **_kwargs: asyncio.sleep(0))

    payload = server.MarkDistributedRequest(upc="123456789012", isrc="CUSTOMISRC")
    response = run(server.mark_release_distributed("release-6", payload, make_request()))

    assert response["message"] == "Release marked Sent without API"
    stored = fake_db.releases.docs["release-6"]
    assert stored["status"] == "pending_distribution"
    assert stored["is_exported"] is True
    assert stored["sent_without_api"] is True
    assert stored["upc"] == "123456789012"
    assert stored["isrc"] == "CUSTOMISRC"
    assert stored["exported_at"] is not None


def test_approve_release_indexes_chromaprint_catalog(monkeypatch):
    fake_db = FakeDB([
        {
            "_id": "mongo-release-6a",
            "id": "release-6a",
            "status": "submitted",
            "moderation_status": "CLEARED",
            "title": "Approved Release",
            "user_id": "user-6a",
            "approved_by": None,
            "approved_at": None,
        }
    ])
    monkeypatch.setattr(server, "db", fake_db)

    async def fake_user(_request):
        return {"_id": "admin-1", "role": "owner"}

    captured = {}

    async def fake_store_internal_catalog(release):
        captured["internal_release_id"] = release["id"]
        captured["internal_approved_at"] = release["approved_at"]
        return {"stored": 1, "available": True}

    async def fake_store_catalog(release):
        captured["release_id"] = release["id"]
        captured["approved_at"] = release["approved_at"]
        return None

    def fake_create_task(coro):
        try:
            coro.send(None)
        except StopIteration:
            pass
        return SimpleNamespace(done=lambda: True, cancel=lambda: None)

    monkeypatch.setattr(server, "get_current_user", fake_user)
    monkeypatch.setattr(server, "_store_internal_approved_catalog_entries", fake_store_internal_catalog)
    monkeypatch.setattr(server, "_store_chromaprint_catalog_entries_background", fake_store_catalog)
    monkeypatch.setattr(server, "ensure_release_in_store", lambda *_args, **_kwargs: asyncio.sleep(0, result={"stored": True}))
    monkeypatch.setattr(server, "get_release_owner", lambda *_args, **_kwargs: asyncio.sleep(0, result=None))
    monkeypatch.setattr(server.asyncio, "create_task", fake_create_task)

    response = run(server.approve_release("release-6a", make_request()))

    assert response["message"] == "Release approved"
    stored = fake_db.releases.docs["release-6a"]
    assert stored["status"] == "approved"
    assert captured["internal_release_id"] == "release-6a"
    assert captured["internal_approved_at"] == stored["approved_at"]
    assert captured["release_id"] == "release-6a"
    assert captured["approved_at"] == stored["approved_at"]


def test_reject_release_from_export_updates_status_and_emails_owner(monkeypatch):
    fake_db = FakeDB([
        {
            "_id": "mongo-release-7",
            "id": "release-7",
            "status": "approved",
            "title": "Rejected Release",
            "user_id": "user-7",
        }
    ])
    monkeypatch.setattr(server, "db", fake_db)

    async def fake_user(_request):
        return {"_id": "admin-1", "role": "owner"}

    async def fake_owner(_release):
        return {"email": "artist@example.com"}

    emailed = {}

    async def fake_rejected_email(*, to_email, release, reason):
        emailed["to_email"] = to_email
        emailed["release_id"] = release["id"]
        emailed["reason"] = reason

    async def fake_delete_catalog(release_id):
        emailed["deleted_release_id"] = release_id
        return {"deleted": 1}

    async def fake_delete_internal_catalog(release_id):
        emailed["deleted_internal_release_id"] = release_id
        return {"deleted": 1}

    monkeypatch.setattr(server, "get_current_user", fake_user)
    monkeypatch.setattr(server, "get_release_owner", fake_owner)
    monkeypatch.setattr(server, "send_release_rejected_email", fake_rejected_email)
    monkeypatch.setattr(server, "create_user_notification", lambda *_args, **_kwargs: asyncio.sleep(0))
    monkeypatch.setattr(server, "log_activity_event", lambda *_args, **_kwargs: asyncio.sleep(0))
    monkeypatch.setattr(server, "log_audit_event", lambda *_args, **_kwargs: asyncio.sleep(0))
    monkeypatch.setattr(server, "_delete_internal_approved_catalog_entries", fake_delete_internal_catalog)
    monkeypatch.setattr(server, "_delete_chromaprint_catalog_entries", fake_delete_catalog)

    payload = server.RejectReleaseRequest(reason="Artwork needs another pass.")
    response = run(server.reject_release_from_export("release-7", payload, make_request()))

    assert response["message"] == "Release rejected"
    stored = fake_db.releases.docs["release-7"]
    assert stored["status"] == "rejected"
    assert stored["rejection_reason"] == "Artwork needs another pass."
    assert stored["rejected_at"] is not None
    assert emailed["to_email"] == "artist@example.com"
    assert emailed["release_id"] == "release-7"
    assert emailed["reason"] == "Artwork needs another pass."
    assert emailed["deleted_internal_release_id"] == "release-7"
    assert emailed["deleted_release_id"] == "release-7"


def test_export_csv_includes_public_urls_branding_and_artist_rules(monkeypatch):
    fake_db = FakeDB([
        {
            "_id": "mongo-free-release",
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
            "upc": "TRB123456789",
            "isrc": "TRBREC2026ABC123",
            "label_name": "The Record Base",
            "p_line": "℗ 2026 The Record Base",
            "c_line": "© 2026 The Record Base",
            "spotify_uri": "spotify:artist:should_blank",
            "apple_uri": "apple:should_blank",
            "is_new_artist": True,
            "is_explicit": True,
            "instagram_handle": "@legacyfree",
        },
        {
            "_id": "mongo-label-release",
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
    upc_idx = header.index("upc")
    isrc_idx = header.index("isrc")

    assert free_row[spotify_idx] == ""
    assert free_row[apple_idx] == ""
    assert free_row[explicit_idx] == "YES"
    assert free_row[upc_idx] == ""
    assert free_row[isrc_idx] == ""
    assert free_row[audio_idx] == "https://api.therecordbase.com/api/releases/free-release/audio"
    assert free_row[artwork_idx] == ""
    assert free_row[instagram_idx] == "@freeartist, @featureartist"
    assert free_row[label_idx] == "The Record Base"

    assert label_row[spotify_idx] == "spotify:artist:keep_me"
    assert label_row[apple_idx] == "apple:keep_me"
    assert label_row[explicit_idx] == "NO"
    assert label_row[upc_idx] == "UPC2"
    assert label_row[isrc_idx] == "ISRC2"
    assert label_row[audio_idx] == "https://api.therecordbase.com/api/releases/label-release/audio"
    assert label_row[artwork_idx] == ""
    assert label_row[label_idx] == "Custom Label"


def test_pre_save_page_fetch_works_for_upcoming_release_before_public_release(monkeypatch):
    release = {
        "id": "release-pre-save",
        "promo_slug": "jeremiah-branham-glad-you-re-here",
        "status": "approved",
        "title": "Glad You're Here",
        "primary_artists": ["Jeremiah Branham"],
        "release_date": "2026-12-31",
        "artwork_path": None,
        "audio_path": None,
        "marketing_settings": {"headline": "Glad You're Here", "accent_color": "#0070f3"},
    }
    fake_db = FakeDB([release])
    monkeypatch.setattr(server, "db", fake_db)

    pre_save_payload = run(server.public_release_pre_save("jeremiah-branham-glad-you-re-here", SimpleNamespace(method="GET")))
    assert pre_save_payload["id"] == "release-pre-save"
    assert pre_save_payload["title"] == "Glad You're Here"
    assert pre_save_payload["pre_save_eligible"] is True
    assert pre_save_payload["pre_save_url"].endswith("/pre-save/jeremiah-branham-glad-you-re-here")

    async def post_json():
        return {"email": "fan@example.com"}

    post_request = SimpleNamespace(method="POST", json=post_json)
    signup_result = run(server.public_release_pre_save("jeremiah-branham-glad-you-re-here", post_request))
    assert signup_result["message"] == "Pre-save request captured"


def test_compliance_document_download_requires_owner_vault_access(monkeypatch, tmp_path):
    doc_path = tmp_path / "w9.pdf"
    doc_path.write_bytes(b"pdf-data")

    user_id = "0123456789abcdef01234567"
    target = {
        "_id": user_id,
        "compliance_document_path": str(doc_path),
        "w9_document_path": str(doc_path),
    }

    fake_db = SimpleNamespace(users=FakeUsersCollection(target))
    monkeypatch.setattr(server, "db", fake_db)

    async def fake_user(_request):
        return {"_id": "admin-1", "role": "admin"}

    monkeypatch.setattr(server, "get_current_user", fake_user)

    with pytest.raises(server.HTTPException) as exc:
        run(server.download_compliance_document(user_id, make_request()))

    assert exc.value.status_code == 403


def test_owner_vault_document_download_requires_unlocked_owner_access(monkeypatch, tmp_path):
    doc_path = tmp_path / "w9.png"
    doc_path.write_bytes(b"image-data")

    user_id = "fedcba987654321001234567"
    target = {
        "_id": user_id,
        "compliance_document_path": str(doc_path),
        "w9_document_path": str(doc_path),
    }

    fake_db = SimpleNamespace(users=FakeUsersCollection(target))
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "COMPLIANCE_UPLOAD_DIR", tmp_path)
    monkeypatch.setattr(server, "SECURE_DOCS_ROOT", tmp_path)

    async def fake_user(_request):
        return {"_id": "owner-1", "role": "owner"}

    monkeypatch.setattr(server, "get_current_user", fake_user)

    unlocked_request = make_request()
    unlocked_request.cookies = {
        server.OWNER_VAULT_ACCESS_COOKIE: server.create_owner_vault_token("owner-1"),
        server.OWNER_VAULT_FILE_ACCESS_COOKIE: server.create_owner_vault_file_token("owner-1"),
    }

    response = run(server.download_owner_vault_document(user_id, unlocked_request))

    assert response.headers["content-disposition"] == f'inline; filename="{doc_path.name}"'
    assert response.body == b"image-data"


def test_owner_vault_document_download_requires_file_password(monkeypatch, tmp_path):
    doc_path = tmp_path / "w9.png"
    doc_path.write_bytes(b"image-data")

    user_id = "fedcba987654321001234567"
    target = {
        "_id": user_id,
        "compliance_document_path": str(doc_path),
        "w9_document_path": str(doc_path),
    }

    fake_db = SimpleNamespace(users=FakeUsersCollection(target))
    monkeypatch.setattr(server, "db", fake_db)

    async def fake_user(_request):
        return {"_id": "owner-1", "role": "owner"}

    monkeypatch.setattr(server, "get_current_user", fake_user)

    vault_only_request = make_request()
    vault_only_request.cookies = {
        server.OWNER_VAULT_ACCESS_COOKIE: server.create_owner_vault_token("owner-1")
    }

    with pytest.raises(server.HTTPException) as exc:
        run(server.download_owner_vault_document(user_id, vault_only_request))

    assert exc.value.status_code == 403
    assert "file password" in exc.value.detail.lower()


def test_compliance_upload_encrypts_file_and_download_decrypts_it(monkeypatch, tmp_path):
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("COMPLIANCE_FILE_ENCRYPTION_SECRET", "test-compliance-secret")

    plaintext = b"%PDF-1.7\nThis is a test W-8BEN-E file."
    upload = make_upload("w8bene.pdf", plaintext, "application/pdf")

    class FakeUsersCollection:
        def __init__(self, doc):
            self.doc = dict(doc)

        async def find_one(self, query, projection=None):
            return dict(self.doc)

        async def update_one(self, query, update):
            self.doc.update(update.get("$set", {}))
            return SimpleNamespace(matched_count=1, modified_count=1)

    target_user = {
        "_id": "0123456789abcdef01234567",
        "name": "Compliance Artist",
        "email": "artist@example.com",
        "role": "artist",
        "legal_name": "Compliance Artist",
    }
    fake_db = SimpleNamespace(users=FakeUsersCollection(target_user))
    monkeypatch.setattr(server, "db", fake_db)

    async def fake_user(_request):
        return dict(target_user)

    monkeypatch.setattr(server, "get_current_user", fake_user)

    upload_result = run(server.upload_compliance_document(make_request(), upload, form_type="w8bene"))
    assert upload_result["compliance_form_type"] == "w8bene"

    stored_path = Path(upload_result["file_path"])
    assert stored_path.suffix == ".enc"
    assert stored_path.exists()
    assert stored_path.read_bytes() != plaintext
    assert not stored_path.read_bytes().startswith(b"%PDF")

    encrypted_record = dict(fake_db.users.doc)
    assert encrypted_record["compliance_document_path"].endswith(".enc")
    assert encrypted_record["compliance_form_type"] == "w8bene"

    owner_request = make_request()
    owner_request.cookies = {
        server.OWNER_VAULT_ACCESS_COOKIE: server.create_owner_vault_token("owner-1"),
        server.OWNER_VAULT_FILE_ACCESS_COOKIE: server.create_owner_vault_file_token("owner-1"),
    }

    async def fake_owner(_request):
        return {"_id": "owner-1", "role": "owner"}

    monkeypatch.setattr(server, "get_current_user", fake_owner)

    response = run(server.download_owner_vault_document("0123456789abcdef01234567", owner_request))

    assert response.media_type == "application/pdf"
    assert response.headers["content-disposition"].startswith('inline; filename="0123456789abcdef01234567_Compliance_Artist_TaxForm_')
    assert response.headers["content-disposition"].endswith('.pdf"')
    assert response.body == plaintext


def test_upload_track_audio_rejects_invalid_track_list(monkeypatch, tmp_path):
    release = {
        "id": "release-invalid-tracks",
        "user_id": "user-1",
        "team_id": None,
        "tracks": "not-a-list",
    }
    fake_db = SimpleNamespace(releases=FakeReleaseUploadsCollection([release]))
    monkeypatch.setattr(server, "db", fake_db)

    async def fake_user(_request):
        return {"_id": "user-1", "role": "artist"}

    monkeypatch.setattr(server, "get_current_user", fake_user)

    upload = make_upload("track1.mp3", b"audio-data")
    request = make_request()

    with pytest.raises(server.HTTPException) as exc:
        run(server.upload_track_audio("release-invalid-tracks", 1, request, SimpleNamespace(add_task=lambda *args, **kwargs: None), upload))

    assert exc.value.status_code == 400
    assert "track list is invalid" in exc.value.detail.lower()


def test_upload_track_audio_streams_to_disk_and_queues_scan(monkeypatch, tmp_path):
    release = {
        "id": "release-streamed-audio",
        "user_id": "user-1",
        "team_id": None,
        "owner_approval_required": False,
        "tracks": [{"title": "Track 1"}],
    }
    fake_db = SimpleNamespace(releases=FakeReleaseUploadsCollection([release]))
    monkeypatch.setattr(server, "db", fake_db)

    async def fake_user(_request):
        return {"_id": "user-1", "role": "artist"}

    monkeypatch.setattr(server, "get_current_user", fake_user)
    monkeypatch.setattr(server, "can_access_release", lambda *_args, **_kwargs: True)
    monkeypatch.setattr(server, "build_public_upload_url", lambda value: f"https://cdn.example.test/{Path(value).name}")

    target_path = tmp_path / "release-streamed-audio_track_1.mp3"
    monkeypatch.setattr(server, "get_track_audio_file_path", lambda *_args, **_kwargs: target_path)
    monkeypatch.setattr(server, "get_track_audio_file_candidates", lambda *_args, **_kwargs: [target_path])

    stream_call = {}

    async def fake_stream_upload(file, path, *, max_bytes, chunk_size, size_error_detail, extension=None, label=None):
        stream_call["filename"] = file.filename
        stream_call["path"] = path
        stream_call["max_bytes"] = max_bytes
        stream_call["chunk_size"] = chunk_size
        stream_call["size_error_detail"] = size_error_detail
        path.write_bytes(b"chunked-audio")
        return len(b"chunked-audio")

    monkeypatch.setattr(server, "stream_upload_file_to_path", fake_stream_upload)

    async def fake_create_audio_processing_task(*_args, **_kwargs):
        return "task-123"

    monkeypatch.setattr(server, "create_audio_processing_task", fake_create_audio_processing_task)

    queued_tasks = []

    def add_task(func, *args, **kwargs):
        queued_tasks.append((func, args, kwargs))

    upload = make_upload("track1.mp3", b"audio-data", content_type="audio/mpeg")
    response = run(
        server.upload_track_audio(
            "release-streamed-audio",
            1,
            make_request(),
            SimpleNamespace(add_task=add_task),
            upload,
        )
    )

    saved_release = fake_db.releases.docs["release-streamed-audio"]

    assert response["scan_status"] == "queued"
    assert response["message"] == "Track audio uploaded and queued for scanning"
    assert stream_call["chunk_size"] == server.UPLOAD_STREAM_CHUNK_SIZE_BYTES
    assert stream_call["max_bytes"] == server.AUDIO_UPLOAD_MAX_BYTES
    assert stream_call["size_error_detail"] == "Audio file exceeds the 1GB upload limit"
    assert saved_release["tracks"][0]["audio_size_bytes"] == len(b"chunked-audio")
    saved_path = Path(saved_release["tracks"][0]["audio_path"])
    assert saved_path.parent == target_path.parent
    assert saved_path.name.startswith(f"{target_path.stem}.")
    assert saved_path.suffix == target_path.suffix
    assert saved_path.read_bytes() == b"chunked-audio"
    assert saved_release["admin_queue_rescan_status"] == "queued"
    assert saved_release["admin_queue_rescan_reason"] == "audio_reupload"
    assert saved_release["admin_queue_rescan_requested_by"] == "user-1"
    assert saved_release["admin_queue_rescan_started_at"] is None
    assert saved_release["admin_queue_rescan_completed_at"] is None
    assert len(queued_tasks) == 1
    queued_func, queued_args, queued_kwargs = queued_tasks[0]
    assert queued_func is server.process_track_audio_task
    assert queued_args[1:] == ("release-streamed-audio", str(saved_path))
    assert queued_kwargs == {"track_number": 1}


def test_process_release_audio_scan_background_flags_invalid_audio(monkeypatch):
    recorded = {"logs": [], "states": []}

    async def fake_preflight(_audio_path):
        return {"passed": False, "available": True, "reason": "Uploaded file is not a valid audio stream."}

    async def fake_log(release_id, message, *, audio_path=None, track_number=None):
        recorded["logs"].append((release_id, message, audio_path, track_number))

    async def fake_set_state(release_id, status, reason, details=None):
        recorded["states"].append((release_id, status, reason, details))

    monkeypatch.setattr(server, "run_audio_preflight_check", fake_preflight)
    monkeypatch.setattr(server, "log_scan_health_issue", fake_log)
    monkeypatch.setattr(server, "set_release_moderation_state", fake_set_state)

    run(server.process_release_audio_scan_background("release-bad-audio", "/tmp/bad.wav", track_number=3))

    assert recorded["logs"] == [
        ("release-bad-audio", "Uploaded file is not a valid audio stream.", "/tmp/bad.wav", 3)
    ]
    assert recorded["states"][0][0] == "release-bad-audio"
    assert recorded["states"][0][1] == "FLAGGED"
    assert "valid audio stream" in recorded["states"][0][2].lower()


def test_track_processing_task_reports_invalid_audio_preflight_as_failed(monkeypatch):
    class FakeReleases:
        async def find_one(self, _query, _projection=None):
            return {
                "moderation_status": "FLAGGED",
                "moderation_reason": "Uploaded file is not a valid audio stream.",
                "moderation_details": {"preflight": {"passed": False}},
            }

    async def fake_process(*_args, **_kwargs):
        return None

    task_updates = []

    async def fake_update_task(task_id, status, *, error=None):
        task_updates.append((task_id, status, error))

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=FakeReleases()))
    monkeypatch.setattr(server, "process_release_audio_scan_background", fake_process)
    monkeypatch.setattr(server, "update_audio_processing_task", fake_update_task)

    run(server.process_track_audio_task(
        "task-invalid-audio",
        "release-invalid-audio",
        "/tmp/invalid.wav",
        track_number=1,
    ))

    assert task_updates == [(
        "task-invalid-audio",
        "failed",
        "Uploaded file is not a valid audio stream.",
    )]


def test_drain_content_id_acrcloud_queue_claims_oldest_case(monkeypatch):
    queued_cases = [
        {
            "id": "case-older",
            "type": "application",
            "content_id_acrcloud_status": "queued",
            "created_at": "2026-06-20T10:00:00+00:00",
        },
        {
            "id": "case-newer",
            "type": "application",
            "content_id_acrcloud_status": "queued",
            "created_at": "2026-06-21T10:00:00+00:00",
        },
    ]
    fake_cases = FakeContentIdCasesCollection(queued_cases)
    monkeypatch.setattr(server, "db", SimpleNamespace(youtube_content_id_cases=fake_cases))

    processed = []

    async def fake_run(case_id):
        processed.append(case_id)

    monkeypatch.setattr(server, "run_content_id_application_acrcloud_scan", fake_run)

    result = run(server.drain_content_id_acrcloud_queue(limit=1))

    assert result == 1
    assert processed == ["case-older"]
    assert fake_cases.docs["case-older"]["content_id_acrcloud_status"] == "scanning"
    assert fake_cases.docs["case-newer"]["content_id_acrcloud_status"] == "queued"


def test_run_content_id_application_acrcloud_scan_preserves_claimed_scanning_state(monkeypatch):
    case_id = "case-scanning"
    fake_cases = FakeContentIdCasesCollection([
        {
            "id": case_id,
            "type": "application",
            "release_id": "release-1",
            "content_id_acrcloud_status": "scanning",
            "content_id_audio_path": "/tmp/audio.mp3",
        }
    ])
    monkeypatch.setattr(server, "db", SimpleNamespace(youtube_content_id_cases=fake_cases))

    async def fake_resolve(_release_id):
        return None, None

    async def fake_identify(_audio_path):
        return {
            "status": "matched",
            "reason": "Matched.",
            "confidence": 0.91,
            "warnings": [],
            "raw": {"matches": [{"title": "Example"}]},
        }

    monkeypatch.setattr(server, "_resolve_release_details_for_content_id", fake_resolve)
    monkeypatch.setattr(server, "_content_id_acrcloud_audio_path", lambda *_args, **_kwargs: "/tmp/audio.mp3")
    monkeypatch.setattr(server, "acrcloud_identify_audio", fake_identify)

    result = run(server.run_content_id_application_acrcloud_scan(case_id))

    assert result is None
    stored = fake_cases.docs[case_id]
    assert stored["content_id_acrcloud_status"] == "matched"
    assert stored["content_id_acrcloud_reason"] == "Matched."
    assert stored["content_id_acrcloud_confidence"] == 0.91
    assert stored["content_id_acrcloud_matches"] == [{"title": "Example"}]


def test_schedule_pending_admin_queue_acrcloud_backfill_queues_current_music_releases(monkeypatch):
    fake_releases = FakeReleasesCollection([
        {
            "id": "release-needs-acr",
            "status": "pending",
            "distribution_mode": "music",
            "audio_path": "/tmp/needs-acr.mp3",
            "moderation_details": {"scan_decision": {"sources_checked": ["spotify"]}},
        },
        {
            "id": "release-has-acr",
            "status": "pending",
            "distribution_mode": "music",
            "audio_path": "/tmp/has-acr.mp3",
            "moderation_details": {"scan_decision": {"sources_checked": ["spotify", "acrcloud"]}},
        },
        {
            "id": "release-video",
            "status": "pending",
            "distribution_mode": "video",
            "video_path": "/tmp/video.mp4",
            "moderation_details": {"scan_decision": {"sources_checked": []}},
        },
    ])
    monkeypatch.setattr(server, "db", SimpleNamespace(releases=fake_releases))

    queued = run(server.schedule_pending_admin_queue_acrcloud_backfill())

    assert queued == 2
    assert fake_releases.docs["release-needs-acr"]["admin_queue_rescan_status"] == "queued"
    assert fake_releases.docs["release-needs-acr"]["admin_queue_rescan_reason"] == "acrcloud_backfill"
    assert fake_releases.docs["release-has-acr"]["admin_queue_rescan_status"] == "queued"
    assert fake_releases.docs["release-has-acr"]["admin_queue_rescan_reason"] == "acrcloud_backfill"
    assert fake_releases.docs["release-video"].get("admin_queue_rescan_status") is None


def test_drain_admin_queue_rescan_queue_processes_oldest_release(monkeypatch):
    fake_releases = FakeReleasesCollection([
        {
            "id": "release-first",
            "status": "pending",
            "distribution_mode": "music",
            "audio_path": "/tmp/first.mp3",
            "admin_queue_rescan_status": "queued",
            "admin_queue_rescan_requested_at": "2026-06-24T10:00:00+00:00",
            "admin_queue_rescan_reason": "acrcloud_backfill",
        },
        {
            "id": "release-second",
            "status": "pending",
            "distribution_mode": "music",
            "audio_path": "/tmp/second.mp3",
            "admin_queue_rescan_status": "queued",
            "admin_queue_rescan_requested_at": "2026-06-24T11:00:00+00:00",
            "admin_queue_rescan_reason": "admin_queue_bulk_rescan",
        },
    ])
    monkeypatch.setattr(server, "db", SimpleNamespace(releases=fake_releases))

    processed_ids = []

    async def fake_run(release_id):
        processed_ids.append(release_id)

    monkeypatch.setattr(server, "run_release_moderation_pipeline", fake_run)

    processed = run(server.drain_admin_queue_rescan_queue(limit=1))

    assert processed == 1
    assert processed_ids == ["release-first"]
    assert fake_releases.docs["release-first"]["admin_queue_rescan_status"] == "completed"
    assert fake_releases.docs["release-first"].get("admin_queue_acrcloud_backfill_completed_at")
    assert fake_releases.docs["release-second"]["admin_queue_rescan_status"] == "queued"


def test_process_release_audio_scan_background_marks_scan_failure(monkeypatch):
    recorded = {"logs": [], "states": []}

    async def fake_preflight(_audio_path):
        return {"passed": True, "available": True, "reason": "Audio preflight passed."}

    async def fake_pipeline(_release_id):
        raise RuntimeError("fpcalc crashed")

    async def fake_log(release_id, message, *, audio_path=None, track_number=None):
        recorded["logs"].append((release_id, message, audio_path, track_number))

    async def fake_set_state(release_id, status, reason, details=None):
        recorded["states"].append((release_id, status, reason, details))

    monkeypatch.setattr(server, "run_audio_preflight_check", fake_preflight)
    monkeypatch.setattr(server, "run_release_moderation_pipeline", fake_pipeline)
    monkeypatch.setattr(server, "log_scan_health_issue", fake_log)
    monkeypatch.setattr(server, "set_release_moderation_state", fake_set_state)

    run(server.process_release_audio_scan_background("release-scan-failure", "/tmp/audio.wav", track_number=1))

    assert recorded["logs"] == [
        ("release-scan-failure", "Audio scan failed: fpcalc crashed", "/tmp/audio.wav", 1)
    ]
    assert recorded["states"] == [
        (
            "release-scan-failure",
            "FAILED",
            "Audio scan failed.",
            {"audio_path": "/tmp/audio.wav", "track_number": 1, "error": "fpcalc crashed"},
        )
    ]


class FakeArtistProfilesCollection:
    def __init__(self, docs):
        self.docs = [dict(doc) for doc in docs]

    async def find_one(self, query, projection=None):
        for doc in self.docs:
            if query.get("$or"):
                for clause in query["$or"]:
                    if clause.get("id") == doc.get("id"):
                        return dict(doc)
                    if clause.get("public_slug") == doc.get("public_slug"):
                        return dict(doc)
            if query.get("id") == doc.get("id"):
                return dict(doc)
            if query.get("public_slug") == doc.get("public_slug"):
                return dict(doc)
        return None

    def find(self, *_args, **_kwargs):
        return FakeCursor(self.docs)


class FakePublicReleasesCollection:
    def __init__(self, docs):
        self.docs = [dict(doc) for doc in docs]

    def find(self, *_args, **_kwargs):
        return FakeCursor(self.docs)


class FakeArtistProfileSignupsCollection:
    async def count_documents(self, *_args, **_kwargs):
        return 0


class FakeEmptyPublicCollection:
    def find(self, *_args, **_kwargs):
        return FakeCursor([])


def test_public_artist_profile_includes_featured_artist_releases(monkeypatch):
    artist = {
        "id": "artist-1",
        "name": "Artist One",
        "key": "artist one",
        "public_slug": "artist-one",
        "status": "active",
        "tags": [],
    }
    releases = [
        {
            "id": "release-1",
            "title": "Featured Release",
            "release_date": "2026-04-01",
            "status": "distributed",
            "featured_artists_full": [{"name": "Artist One"}],
            "primary_artists_full": [{"name": "Some Other Artist"}],
        },
        {
            "id": "release-2",
            "title": "Unrelated Release",
            "release_date": "2026-04-02",
            "status": "distributed",
            "primary_artists_full": [{"name": "Different Artist"}],
        },
    ]

    fake_db = SimpleNamespace(
        artist_profiles=FakeArtistProfilesCollection([artist]),
        releases=FakePublicReleasesCollection(releases),
        artist_profile_signups=FakeArtistProfileSignupsCollection(),
        store_releases=FakeEmptyPublicCollection(),
        store_tracks=FakeEmptyPublicCollection(),
        social_posts=FakeEmptyPublicCollection(),
    )
    monkeypatch.setattr(server, "db", fake_db)

    result = run(server.get_public_artist_profile("artist-one"))

    assert result["id"] == "artist-1"
    assert result["releases"] == []
    assert [release["id"] for release in result["featured_on"]] == ["release-1"]
    assert result["featured_release"] is None
