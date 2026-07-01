import asyncio
import csv
import importlib
import pytest
import os
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock

from fastapi import BackgroundTasks, Response


os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "test_db")
os.environ.setdefault("JWT_SECRET", "test-secret")

server = importlib.import_module("backend.server")


def test_set_auth_cookies_uses_none_for_secure_deployments(monkeypatch):
    monkeypatch.setattr(server, "COOKIE_SECURE", True)
    monkeypatch.setattr(server, "COOKIE_SAMESITE", "none")

    response = Response()
    server.set_auth_cookies(response, "access-token", "refresh-token")

    set_cookie_headers = response.headers.getlist("set-cookie")
    assert len(set_cookie_headers) == 2
    assert all("SameSite=none" in header for header in set_cookie_headers)
    assert all("Secure" in header for header in set_cookie_headers)


def test_set_auth_cookies_uses_lax_for_insecure_local_deployments(monkeypatch):
    monkeypatch.setattr(server, "COOKIE_SECURE", False)
    monkeypatch.setattr(server, "COOKIE_SAMESITE", "lax")

    response = Response()
    server.set_auth_cookies(response, "access-token", "refresh-token")

    set_cookie_headers = response.headers.getlist("set-cookie")
    assert len(set_cookie_headers) == 2
    assert all("SameSite=lax" in header for header in set_cookie_headers)
    assert all("Secure" not in header for header in set_cookie_headers)


def test_registered_routes_are_exposed_in_openapi():
    spec = server.app.openapi()
    paths = spec.get("paths", {})

    missing_paths = []
    missing_methods = []

    for route in server.app.routes:
        route_methods = getattr(route, "methods", None)
        if not route_methods:
            continue
        path = getattr(route, "path", None)
        if not path or path.startswith("/openapi.json") or path.startswith("/docs") or path.startswith("/redoc"):
            continue

        expected_methods = {method.upper() for method in route_methods if method not in {"HEAD", "OPTIONS"}}
        if not expected_methods:
            continue

        openapi_entry = paths.get(path)
        if not openapi_entry:
            missing_paths.append(path)
            continue

        available_methods = {method.upper() for method in openapi_entry.keys()}
        route_missing_methods = sorted(expected_methods - available_methods)
        if route_missing_methods:
            missing_methods.append((path, route_missing_methods))

    assert not missing_paths, f"Routes missing from OpenAPI: {missing_paths}"
    assert not missing_methods, f"Route methods missing from OpenAPI: {missing_methods}"


def test_pre_save_route_exposes_get_and_post():
    spec = server.app.openapi()
    pre_save = spec.get("paths", {}).get("/api/public/releases/{release_ref}/pre-save")
    assert pre_save is not None, "Pre-save route should exist in OpenAPI"
    assert {"GET", "POST"}.issubset({method.upper() for method in pre_save.keys()})


def test_developer_v1_routes_are_exposed_in_openapi():
    spec = server.app.openapi()
    paths = spec.get("paths", {})
    expected = {
        "/api/v1/account": {"GET"},
        "/api/v1/releases": {"GET", "POST"},
        "/api/v1/releases/{release_id}": {"GET", "PATCH"},
        "/api/v1/releases/{release_id}/artwork": {"POST"},
        "/api/v1/releases/{release_id}/tracks/{track_number}/audio": {"POST"},
        "/api/v1/releases/{release_id}/submit": {"POST"},
        "/api/v1/analytics/streams": {"GET"},
        "/api/v1/analytics/releases/{release_id}": {"GET"},
        "/api/v1/bank/summary": {"GET"},
        "/api/v1/bank/transactions": {"GET"},
        "/api/v1/bank/payouts": {"GET"},
        "/api/v1/support/tickets": {"GET", "POST"},
        "/api/v1/support/tickets/{ticket_id}": {"GET"},
        "/api/v1/support/tickets/{ticket_id}/reply": {"POST"},
        "/api/v1/awards": {"GET"},
        "/api/v1/awards/{award_id}/display": {"PATCH"},
        "/api/v1/content-id": {"GET"},
        "/api/v1/content-id/applications": {"POST"},
        "/api/v1/content-id/disputes": {"POST"},
        "/api/v1/team": {"GET"},
        "/api/v1/artist-site": {"GET", "PUT"},
        "/api/v1/label-site": {"GET", "PUT"},
        "/api/v1/vevo/channel-signups/me": {"GET"},
        "/api/v1/vevo/artist-options": {"GET"},
        "/api/v1/vevo/channel-signups": {"POST"},
        "/api/v1/billing/summary": {"GET"},
        "/api/v1/tools/youtube-oac-request": {"POST"},
    }

    missing = []
    for path, methods in expected.items():
        available = {method.upper() for method in paths.get(path, {}).keys()}
        if not methods.issubset(available):
            missing.append((path, sorted(methods - available)))

    assert not missing, f"Developer v1 routes missing from OpenAPI: {missing}"


def test_social_and_verification_routes_are_exposed_in_openapi():
    spec = server.app.openapi()
    paths = spec.get("paths", {})
    expected = {
        "/api/social/feed": {"GET"},
        "/api/social/search": {"GET"},
        "/api/social/report-reasons": {"GET"},
        "/api/social/me/profile": {"GET", "PATCH"},
        "/api/social/me/status": {"GET"},
        "/api/social/me/export": {"GET"},
        "/api/social/posts": {"POST"},
        "/api/social/posts/{post_id}": {"GET"},
        "/api/social/posts/{post_id}/comments": {"POST"},
        "/api/social/posts/{post_id}/like": {"POST", "DELETE"},
        "/api/social/posts/{post_id}/report": {"POST"},
        "/api/social/appeals": {"POST"},
        "/api/social/dmca-notices": {"POST"},
        "/api/social/artists/{artist_id}/follow": {"POST", "DELETE"},
        "/api/verification/me": {"GET"},
        "/api/verification/apply": {"POST"},
        "/api/admin/social/moderation-queue": {"GET"},
        "/api/admin/social/posts": {"GET"},
        "/api/admin/social/posts/{post_id}/review": {"PATCH"},
        "/api/admin/social/comments/{comment_id}/review": {"PATCH"},
        "/api/admin/social/reports": {"GET"},
        "/api/admin/social/reports/{report_id}": {"PATCH"},
        "/api/admin/social/appeals": {"GET"},
        "/api/admin/social/appeals/{appeal_id}": {"PATCH"},
        "/api/admin/social/dmca-notices": {"GET"},
        "/api/admin/social/dmca-notices/{notice_id}": {"PATCH"},
        "/api/admin/social/users": {"GET"},
        "/api/admin/social/users/{user_id}/restriction": {"PATCH"},
        "/api/admin/verification/applications": {"GET"},
        "/api/admin/verification/applications/{application_id}": {"PATCH"},
        "/api/admin/users/{user_id}/verification-eligibility": {"PATCH"},
        "/api/admin/users/{user_id}/verification-status": {"PATCH"},
    }

    missing = []
    for path, methods in expected.items():
      available = {method.upper() for method in paths.get(path, {}).keys()}
      if not methods.issubset(available):
          missing.append((path, sorted(methods - available)))

    assert not missing, f"Social routes missing from OpenAPI: {missing}"


def test_developer_api_scopes_cover_documented_v1_surface():
    expected_scopes = {
        "account:read",
        "releases:read",
        "releases:write",
        "uploads:write",
        "releases:submit",
        "analytics:read",
        "bank:read",
        "support:read",
        "support:write",
        "awards:read",
        "awards:write",
        "content_id:read",
        "content_id:write",
        "sites:read",
        "sites:write",
        "team:read",
        "vevo:read",
        "vevo:write",
        "billing:read",
    }

    assert expected_scopes.issubset(server.DEVELOPER_API_ALLOWED_SCOPES)


def test_content_id_applications_scope_active_references_to_current_account(monkeypatch):
    def matches_query(doc, query):
        if not query:
            return True
        for key, expected in query.items():
            if key == "$and":
                if not all(matches_query(doc, clause) for clause in expected):
                    return False
                continue
            if key == "$or":
                if not any(matches_query(doc, clause) for clause in expected):
                    return False
                continue
            value = doc.get(key)
            if isinstance(expected, dict):
                if "$ne" in expected and value == expected["$ne"]:
                    return False
                if "$in" in expected and value not in expected["$in"]:
                    return False
                if "$nin" in expected and value in expected["$nin"]:
                    return False
                continue
            if value != expected:
                return False
        return True

    class FakeCursor:
        def __init__(self, docs):
            self.docs = list(docs)

        def sort(self, *_args, **_kwargs):
            return self

        async def to_list(self, _limit):
            return list(self.docs)

    class FakeCollection:
        def __init__(self, docs):
            self.docs = list(docs)
            self.queries = []

        def find(self, query, *_args, **_kwargs):
            self.queries.append(query)
            return FakeCursor([doc for doc in self.docs if matches_query(doc, query)])

    releases = FakeCollection([
        {"id": "owned-release", "user_id": "user-1"},
        {"id": "other-release", "user_id": "user-2"},
    ])
    content_cases = FakeCollection([
        {
            "id": "owned-case",
            "type": "application",
            "status": "CONTENT_ID_ACCEPTED",
            "created_by_user_id": "user-1",
            "release_id": "owned-release",
            "content_id_track_title": "Owned Song",
            "content_id_track_title_normalized": "owned song",
            "content_id_track_isrc": "OWNED123",
            "sourceaudio_claim_ids": ["owned-claim"],
        },
        {
            "id": "other-case",
            "type": "application",
            "status": "CONTENT_ID_ACCEPTED",
            "created_by_user_id": "user-2",
            "release_id": "other-release",
            "content_id_track_title": "Other Song",
            "content_id_track_title_normalized": "other song",
            "content_id_track_isrc": "OTHER999",
            "sourceaudio_claim_ids": ["other-claim"],
        },
    ])

    async def fake_current_user(_request):
        return {"_id": "user-1", "email": "artist@example.com", "role": "artist"}

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=releases, youtube_content_id_cases=content_cases))
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "require_non_viewer", lambda *_args, **_kwargs: None)

    result = asyncio.run(server.get_my_content_id_applications(SimpleNamespace()))

    assert [item["id"] for item in result["items"]] == ["owned-case"]
    assert result["active_isrcs"] == ["OWNED123"]
    assert result["active_track_titles"] == ["owned song"]
    assert "OTHER999" not in result["active_isrcs"]
    assert "other song" not in result["active_track_titles"]


def test_admin_takedown_panel_includes_unexported_requested_releases(monkeypatch):
    class FakeCursor:
        def __init__(self, docs):
            self.docs = list(docs)

        def sort(self, *_args, **_kwargs):
            return self

        async def to_list(self, _limit):
            return list(self.docs)

    class FakeReleaseCollection:
        def __init__(self):
            self.query = None

        def find(self, query):
            self.query = query
            return FakeCursor([{"id": "api-release", "status": "takedown_requested", "exported_at": None}])

    fake_releases = FakeReleaseCollection()

    async def fake_current_user(_request):
        return {"_id": "admin-1", "role": "admin"}

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=fake_releases))
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "require_admin_panel_access", lambda *_args, **_kwargs: None)

    result = asyncio.run(server.get_admin_takedowns(SimpleNamespace()))

    assert result[0]["id"] == "api-release"
    assert fake_releases.query == {"status": "takedown_requested"}


def test_chat_members_list_excludes_base_platform_users_and_uses_b2b_accounts(monkeypatch):
    class FakeCursor:
        def __init__(self, docs):
            self.docs = list(docs)

        def sort(self, *_args, **_kwargs):
            return self

        async def to_list(self, _limit):
            return list(self.docs)

    class FakeCollection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]
            self.updated = []

        def find(self, query, *_args, **_kwargs):
            if not query:
                return FakeCursor(self.docs)
            matches = []
            for doc in self.docs:
                ok = True
                for key, value in query.items():
                    if isinstance(value, dict) and "$in" in value:
                        if doc.get(key) not in value["$in"]:
                            ok = False
                            break
                    elif doc.get(key) != value:
                        ok = False
                        break
                if ok:
                    matches.append(doc)
            return FakeCursor(matches)

        async def update_one(self, query, update):
            for doc in self.docs:
                if all(doc.get(key) == value for key, value in query.items()):
                    self.updated.append((query, update))
                    if "$set" in update:
                        doc.update(update["$set"])
                    if "$unset" in update:
                        for field in update["$unset"]:
                            doc.pop(field, None)
                    return SimpleNamespace(matched_count=1)
            self.updated.append((query, update))
            return SimpleNamespace(matched_count=0)

    fake_b2b_users = FakeCollection([
        {"_id": "b2b-1", "email": "owner@label.com", "name": "B2B Owner", "role": "tenant_super_admin", "tenant_id": "tenant-1"},
    ])
    fake_base_users = FakeCollection([
        {"_id": "base-1", "email": "owner@example.com", "name": "Base Owner", "role": "admin"},
    ])
    fake_tenants = FakeCollection([
        {"id": "tenant-1", "name": "Label One", "slug": "label-one"},
    ])
    fake_db = SimpleNamespace(users=fake_b2b_users, tenants=fake_tenants, chat_roles=FakeCollection([]))
    fake_base_db = SimpleNamespace(users=fake_base_users)

    monkeypatch.setattr(server.b2b_api, "db", fake_db)
    monkeypatch.setattr(server.b2b_api, "base_db", fake_base_db)

    result = asyncio.run(server.b2b_api.list_chat_users())

    assert [user["id"] for user in result["users"]] == ["b2b-1"]
    assert result["users"][0]["tenant_name"] == "Label One"
    assert result["users"][0]["source"] == "b2b"
    assert "_id" not in result["users"][0]

    asyncio.run(server.b2b_api.assign_chat_role("b2b-1", server.b2b_api.AssignRoleReq(chat_role_id=None)))
    assert fake_b2b_users.docs[0].get("chat_role_id") is None
    assert fake_b2b_users.updated[0][0] == {"id": "b2b-1"}
    assert fake_base_users.updated == []


def test_announcement_channel_allows_only_selected_posting_roles(monkeypatch):
    class FakeCursor:
        def __init__(self, docs):
            self.docs = list(docs)

        def sort(self, *_args, **_kwargs):
            return self

        async def to_list(self, _limit):
            return list(self.docs)

    class FakeCollection:
        def __init__(self, docs=None):
            self.docs = [dict(doc) for doc in (docs or [])]
            self.inserted = []

        def find(self, query, *_args, **_kwargs):
            return FakeCursor(self.docs)

        async def find_one(self, query, *_args, **_kwargs):
            for doc in self.docs:
                if all(doc.get(key) == value for key, value in query.items()):
                    return dict(doc)
            return None

        async def insert_one(self, doc):
            self.inserted.append(dict(doc))

    fake_channel = {
        "id": "announcement-1",
        "slug": "announcements",
        "name": "# announcements",
        "description": "Platform updates",
        "type": "announcement",
        "color": "#F59E0B",
        "allowed_roles": ["tenant_admin"],
        "allowed_chat_role_ids": [],
    }
    async def fake_find_one(*_args, **_kwargs):
        return fake_channel

    fake_db = SimpleNamespace(
        chat_channels=SimpleNamespace(find_one=fake_find_one, find=lambda *_args, **_kwargs: FakeCursor([fake_channel])),
        chat_messages=FakeCollection(),
        chat_notifications=FakeCollection(),
        chat_roles=FakeCollection(),
        users=SimpleNamespace(find_one=lambda *_args, **_kwargs: None),
    )

    class FakeWsManager:
        async def broadcast(self, *_args, **_kwargs):
            return None

    monkeypatch.setattr(server.b2b_api, "db", fake_db)
    monkeypatch.setattr(server.b2b_api, "ws_manager", FakeWsManager())

    with pytest.raises(server.HTTPException) as exc:
        asyncio.run(server.b2b_api.post_message("announcement-1", server.b2b_api.ChatMessageCreateReq(body="Nope"), user={"id": "user-1", "name": "Artist", "role": "artist"}))
    assert exc.value.status_code == 403

    result = asyncio.run(server.b2b_api.post_message("announcement-1", server.b2b_api.ChatMessageCreateReq(body="Allowed"), user={"id": "user-2", "name": "Label Admin", "role": "tenant_admin"}))
    assert result["message"]["body"] == "Allowed"



def test_b2b_file_urls_and_fetch_use_b2b_namespace(monkeypatch):
    captured = {}

    class FakeCollection:
        def find_one(self, query):
            captured["query"] = query
            return {
                "id": "file-1",
                "storage_path": "uploads/b2b/tenant-1/audio/file-1.mp3",
                "original_filename": "song.mp3",
                "content_type": "audio/mpeg",
                "is_deleted": False,
            }

    class FakeDb:
        b2b_files = FakeCollection()

    class FakeClient:
        def __init__(self, url):
            captured["mongo_url"] = url

        def __getitem__(self, name):
            captured["db_name"] = name
            return FakeDb()

        def close(self):
            captured["closed"] = True

    monkeypatch.setenv("MONGO_URL", "mongodb://test")
    monkeypatch.setenv("DB_NAME", "test_db")
    monkeypatch.setattr(server.b2b_api, "get_object", lambda path: (b"audio", "audio/mpeg"))
    monkeypatch.setattr("pymongo.MongoClient", FakeClient)

    assert server.b2b_api._public_file_url("file-1").startswith("/api/b2b/files/file-1?sig=")
    data, filename, content_type = server.b2b_api._fetch_local_file("file-1")

    assert captured["db_name"] == "test_db"
    assert captured["query"] == {"id": "file-1", "is_deleted": False}
    assert captured["closed"] is True
    assert data == b"audio"
    assert filename == "song.mp3"
    assert content_type == "audio/mpeg"


def test_b2b_artist_invite_uses_b2b_frontend_url(monkeypatch):
    captured_doc = {}
    captured_email = {}

    class FakeArtistInvites:
        async def insert_one(self, doc):
            captured_doc.update(doc)
            return SimpleNamespace(inserted_id=doc["id"])

    async def fake_send_b2b_resend_email(**kwargs):
        captured_email.update(kwargs)
        return {"id": "email-1"}

    monkeypatch.setattr(server.b2b_api, "B2B_FRONTEND_URL", "https://b2b.therecordbase.com")
    monkeypatch.setattr(server.b2b_api, "db", SimpleNamespace(artist_invites=FakeArtistInvites()))
    monkeypatch.setattr(server.b2b_api, "send_b2b_resend_email", fake_send_b2b_resend_email)

    result = asyncio.run(server.b2b_api.create_artist_invite(
        server.b2b_api.ArtistInviteReq(
            artist_email="artist@example.com",
            artist_name="Example Artist",
            stage_name="Example",
        ),
        user={"id": "owner-1", "tenant_id": "tenant-1", "role": "tenant_super_admin"},
    ))

    assert captured_doc["token"]
    assert result["invite_link"] == f"https://b2b.therecordbase.com/invite/{captured_doc['token']}"
    assert result["invite_link"] in captured_email["html"]


def test_delete_takedown_release_hides_it_from_catalog(monkeypatch):
    class FakeReleaseCollection:
        def __init__(self):
            self.update = None

        async def find_one(self, query, *_args, **_kwargs):
            if query == {"id": "release-1"}:
                return {
                    "id": "release-1",
                    "user_id": "user-1",
                    "status": "takedown_requested",
                    "takedown_date": "2026-05-21T00:00:00+00:00",
                }
            return None

        async def update_one(self, query, update):
            self.update = (query, update)

    fake_releases = FakeReleaseCollection()

    async def fake_current_user(_request):
        return {"_id": "user-1", "role": "artist"}

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=fake_releases))
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "require_non_viewer", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "can_access_release", lambda *_args, **_kwargs: True)

    result = asyncio.run(server.delete_release("release-1", SimpleNamespace()))

    assert result["message"] == "Release deleted from website"
    assert fake_releases.update[0] == {"id": "release-1"}
    assert fake_releases.update[1]["$set"]["catalog_hidden"] is True
    assert fake_releases.update[1]["$set"]["hidden_from_catalog"] is True


def test_admin_resubmit_release_preserves_existing_artwork_and_audio(monkeypatch):
    original_release = {
        "id": "release-1",
        "user_id": "user-1",
        "title": "Rejected Song",
        "status": "rejected",
        "artwork_path": "uploads/artwork/release-1.jpg",
        "tracks": [{"track_number": 1, "title": "Rejected Song", "audio_path": "uploads/audio/release-1.wav"}],
        "rejection_reason": "Needs fixes",
        "rejected_at": "2026-05-21T00:00:00+00:00",
    }

    class FakeReleaseCollection:
        def __init__(self):
            self.update = None

        async def find_one(self, query, *_args, **_kwargs):
            if query == {"id": "release-1"}:
                return dict(original_release)
            return None

        async def update_one(self, query, update):
            self.update = (query, update)

    fake_releases = FakeReleaseCollection()

    async def fake_current_user(_request):
        return {"_id": "admin-1", "email": "admin@example.com", "role": "admin"}

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=fake_releases))
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "require_admin_panel_access", lambda *_args, **_kwargs: None)

    result = asyncio.run(server.admin_resubmit_release("release-1", SimpleNamespace(), BackgroundTasks()))

    assert result["status"] == "pending"
    assert fake_releases.update[0] == {"id": "release-1"}
    update_fields = fake_releases.update[1]["$set"]
    assert update_fields["status"] == "pending"
    assert update_fields["rejection_reason"] is None
    assert "artwork_path" not in update_fields
    assert "audio_path" not in update_fields
    assert "tracks" not in update_fields
    assert original_release["artwork_path"] == "uploads/artwork/release-1.jpg"
    assert original_release["tracks"][0]["audio_path"] == "uploads/audio/release-1.wav"


def test_user_submit_rejected_release_clears_needs_fixes_state(monkeypatch):
    original_release = {
        "id": "release-1",
        "user_id": "user-1",
        "title": "Rejected Song",
        "status": "rejected",
        "artwork_path": "uploads/artwork/release-1.jpg",
        "tracks": [{"track_number": 1, "title": "Rejected Song", "audio_path": "uploads/audio/release-1.wav"}],
        "rejection_reason": "ACRCloud audio match found.",
        "rejected_at": "2026-05-21T00:00:00+00:00",
        "rejected_by": "trb_audio_rights_scan",
        "moderation_status": "FLAGGED",
        "moderation_reason": "ACRCloud audio match found.",
        "moderation_checked_at": "2026-05-21T00:00:00+00:00",
        "moderation_details": {"scan_decision": {"scan_status": "source_mismatch"}},
    }

    class FakeReleaseCollection:
        def __init__(self):
            self.update = None

        async def find_one(self, query, *_args, **_kwargs):
            if query == {"id": "release-1"}:
                return dict(original_release)
            return None

        async def update_one(self, query, update):
            self.update = (query, update)

    fake_releases = FakeReleaseCollection()

    async def fake_current_user(_request):
        return {"_id": "user-1", "email": "artist@example.com", "role": "artist"}

    async def fake_log_activity_event(**_kwargs):
        return None

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=fake_releases))
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "require_non_viewer", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "can_access_release", lambda *_args, **_kwargs: True)
    monkeypatch.setattr(server, "log_activity_event", fake_log_activity_event)

    result = asyncio.run(server.submit_release("release-1", SimpleNamespace(), BackgroundTasks()))

    assert result["message"] == "Release submitted for review"
    assert fake_releases.update[0] == {"id": "release-1"}
    update_fields = fake_releases.update[1]["$set"]
    assert update_fields["status"] == "pending"
    assert update_fields["edit_pending_review"] is False
    assert update_fields["rejection_reason"] is None
    assert update_fields["rejected_at"] is None
    assert update_fields["rejected_by"] is None
    assert update_fields["moderation_status"] == "PROCESSING"
    assert update_fields["moderation_reason"] is None
    assert update_fields["moderation_checked_at"] is None
    assert update_fields["moderation_details"] is None


def test_label_team_non_owner_uploads_require_owner_qc():
    assert server.requires_label_owner_qc({"_id": "manager-1", "role": "label_manager", "team_id": "team-1"}) is True
    assert server.requires_label_owner_qc({"_id": "artist-1", "role": "artist", "team_id": "team-1"}) is True
    assert server.requires_label_owner_qc({"_id": "owner-1", "role": "label_owner", "team_id": "team-1"}) is False
    assert server.requires_label_owner_qc({"_id": "viewer-1", "role": "viewer", "team_id": "team-1"}) is False
    assert server.requires_label_owner_qc({"_id": "admin-1", "role": "admin", "team_id": "team-1"}) is False


def test_release_catalog_visibility_filter_excludes_hidden_releases():
    query = server.add_release_catalog_visibility_filter({"user_id": "user-1"})

    assert query == {
        "$and": [
            {"user_id": "user-1"},
            {
                "catalog_hidden": {"$ne": True},
                "hidden_from_catalog": {"$ne": True},
            },
        ]
    }


def test_cmg_related_release_query_uses_anchor_label_owner_and_visibility():
    query = server.build_cmg_related_release_query(
        {
            "id": "release-1",
            "user_id": "user-1",
            "team_id": "team-1",
            "label_name": "Holy House Records",
            "primary_artists": ["CMG Artist"],
        },
        label={"id": "label-1", "name": "Holy House Records"},
        artist={"id": "artist-1", "name": "CMG Artist"},
    )

    assert query["$and"][0]["$or"][0]["$or"] == [{"user_id": "user-1"}, {"team_id": "team-1"}]
    assert query["$and"][1] == {
        "catalog_hidden": {"$ne": True},
        "hidden_from_catalog": {"$ne": True},
    }
    match_clause = query["$and"][0]["$or"][1]["$or"]
    assert {"id": "release-1"} in match_clause
    assert any(item.get("label_name", {}).get("$regex") == "holy\\ house\\ records" for item in match_clause)
    assert any(item.get("primary_artists", {}).get("$regex") == "cmg\\ artist" for item in match_clause)


def test_cmg_access_allows_internal_owner_roles(monkeypatch):
    class FakeTeamMembers:
        async def find_one(self, *_args, **_kwargs):
            return None

    monkeypatch.setattr(server, "db", SimpleNamespace(cmg_team_members=FakeTeamMembers()))

    access = asyncio.run(server.get_cmg_access_for_user({
        "_id": "admin-1",
        "email": "owner@example.com",
        "name": "TRB Owner",
        "role": "owner",
    }))

    assert access["role"] == "cmg_owner"
    assert access["email"] == "owner@example.com"


def test_enterprise_access_portals_alias_and_team_access_payload_are_exposed():
    spec = server.app.openapi()
    paths = spec.get("paths", {})

    assert "PATCH" in {method.upper() for method in paths.get("/api/admin/enterprise-access/{user_id}", {}).keys()}
    assert "PATCH" in {method.upper() for method in paths.get("/api/admin/enterprise-access-portals/{user_id}", {}).keys()}
    assert "GET" in {method.upper() for method in paths.get("/api/public/label-sites/by-host/{hostname}", {}).keys()}

    payload = server.EnterpriseAccessProfileUpdate(
        team_access_enabled=True,
        custom_portal_domain="portal.mennengarecords.com",
        website_url="https://mennengarecords.com",
        white_label_signups_enabled=False,
        staff=[server.LabelSiteStaffEntry(name="QC Lead", title="A&R")],
        artists=[server.LabelSiteArtistEntry(name="Mennenga Artist", public_slug="mennenga-artist")],
    )
    assert payload.model_dump()["team_access_enabled"] is True
    assert payload.model_dump()["custom_portal_domain"] == "portal.mennengarecords.com"
    assert payload.model_dump()["website_url"] == "https://mennengarecords.com"
    assert payload.model_dump()["white_label_signups_enabled"] is False
    assert payload.model_dump()["staff"][0]["name"] == "QC Lead"
    assert payload.model_dump()["artists"][0]["public_slug"] == "mennenga-artist"


def test_white_label_target_host_cannot_be_saved_as_client_portal():
    with pytest.raises(server.HTTPException) as exc:
        server.normalize_custom_portal_domain("wl.therecordbase.com")

    assert exc.value.status_code == 400


def test_jaxon_email_has_global_enterprise_portal_access():
    user = {
        "_id": "jaxon-1",
        "email": "Jaxon@TheRecordBase.com",
        "role": "artist",
        "plan": "artist",
        "enterprise_portal_enabled": False,
        "enterprise_access_enabled": False,
        "enterprise_partner": False,
    }

    assert server.is_portal_super_admin(user) is True
    assert server.has_enterprise_portal_access(user) is True
    assert server.user_has_explicit_enterprise_access(user) is True


def test_white_label_artist_portal_user_stays_artist_scoped():
    user = {
        "_id": "artist-user-1",
        "email": "artist@mennengarecords.com",
        "role": "artist",
        "team_id": "label-owner-1",
        "team_access_enabled": True,
        "enterprise_portal_enabled": True,
        "enterprise_access_enabled": True,
        "white_label_signup": True,
        "white_label_owner_key": "label-owner-1",
        "white_label_portal_domain": "portal.mennengarecords.com",
    }

    assert server.is_white_label_artist_portal_user(user) is True
    assert server.has_enterprise_portal_access(user) is True
    assert server.has_team_access(user) is False
    assert server.has_artist_roster_access(user) is False
    assert server.has_branding_access(user) is False
    assert server.get_artist_profile_scope_query(user) == {"owner_user_id": "artist-user-1"}
    assert server.get_release_scope_query(user) == {"user_id": "artist-user-1"}


def test_label_team_artist_can_access_team_release_scope():
    user = {
        "_id": "artist-user-1",
        "email": "artist@label.com",
        "role": "artist",
        "team_id": "team-1",
    }
    release = {
        "id": "release-1",
        "user_id": "other-user",
        "team_id": "team-1",
    }

    assert server.get_release_scope_query(user) == {
        "$or": [{"user_id": "artist-user-1"}, {"team_id": "team-1"}]
    }
    assert server.get_mobile_release_scope_query(user) == {
        "$or": [{"user_id": "artist-user-1"}, {"team_id": "team-1"}]
    }
    assert server.can_access_release(user, release) is True


def test_team_enterprise_grant_detects_enterprise_owner(monkeypatch):
    class FakeCursor:
        async def to_list(self, _limit):
            return []

    class FakeUsers:
        async def find_one(self, query, *_args, **_kwargs):
            if query == {"_id": "team-1"}:
                return {"_id": "team-1", "enterprise_access_enabled": True}
            return None

        def find(self, *_args, **_kwargs):
            return FakeCursor()

    monkeypatch.setattr(server, "db", SimpleNamespace(users=FakeUsers()))

    assert asyncio.run(server.team_grants_enterprise_portal_access("team-1")) is True


def test_public_upload_route_serves_sourceaudio_audio_files(tmp_path, monkeypatch):
    audio_dir = tmp_path / "audio"
    audio_dir.mkdir()
    audio_file = audio_dir / "sourceaudio-track.mp3"
    audio_file.write_bytes(b"ID3")
    monkeypatch.setitem(server.PUBLIC_UPLOAD_DIRECTORIES, "audio", audio_dir)

    response = asyncio.run(server.serve_public_upload("audio", audio_file.name))

    assert response.path == str(audio_file)
    assert response.media_type == "audio/mpeg"


def test_sanitize_export_code_treats_placeholders_as_missing():
    assert server.sanitize_export_code("Not Assigned") == ""
    assert server.sanitize_export_code("  QZTB-3266-8768  ") == "QZTB32668768"
    assert server.sanitize_display_code("Not Assigned") == "Not Assigned"


def test_ddex_readiness_returns_ready_for_complete_release():
    release = {
        "id": "release-ready",
        "title": "Ready Song",
        "primary_artists": ["TRB Artist"],
        "genre": "Christian",
        "language": "EN",
        "release_date": "2026-05-18",
        "label_name": "The Record Base",
        "p_line": "2026 The Record Base",
        "c_line": "2026 The Record Base",
        "explicit": False,
        "upc": "123456789012",
        "moderation_status": "CLEARED",
        "artwork_url": "https://cdn.example.com/artwork.jpg",
        "tracks": [
            {
                "track_number": 1,
                "title": "Ready Song",
                "isrc": "QZTB32668768",
                "audio_url": "https://cdn.example.com/audio.wav",
            }
        ],
    }

    readiness = server.build_ddex_readiness(release)

    assert readiness["status"] == "ready"
    assert readiness["package_eligible"] is True
    assert readiness["missing_metadata"] == []
    assert readiness["missing_assets"] == []
    assert readiness["missing_codes"] == []


def test_ddex_readiness_prioritizes_missing_assets_and_codes():
    release = {
        "id": "release-missing",
        "title": "Missing Song",
        "primary_artists": ["TRB Artist"],
        "genre": "Christian",
        "language": "EN",
        "release_date": "2026-05-18",
        "label_name": "The Record Base",
        "p_line": "2026 The Record Base",
        "c_line": "2026 The Record Base",
        "explicit": False,
        "moderation_status": "CLEARED",
        "tracks": [{"track_number": 1, "title": "Missing Song"}],
    }

    readiness = server.build_ddex_readiness(release)

    assert readiness["status"] == "missing_assets"
    assert "Artwork" in readiness["missing_assets"]
    assert "Track 1 audio" in readiness["missing_assets"]
    assert "UPC" in readiness["missing_codes"]
    assert "Track 1 ISRC" in readiness["missing_codes"]


def test_tonegrid_readiness_allows_provider_assigned_codes():
    release = {
        "id": "release-no-upc",
        "title": "Ready Without Codes",
        "primary_artists": ["TRB Artist"],
        "genre": "Christian",
        "language": "EN",
        "release_date": "2026-05-18",
        "label_name": "The Record Base",
        "p_line": "2026 The Record Base",
        "c_line": "2026 The Record Base",
        "explicit": False,
        "moderation_status": "CLEARED",
        "artwork_url": "https://cdn.example.com/artwork.jpg",
        "tracks": [
            {
                "track_number": 1,
                "title": "Ready Song",
                "audio_url": "https://cdn.example.com/audio.wav",
            }
        ],
    }

    readiness = server.build_ddex_readiness(release, require_upc=False, require_isrc=False)

    assert readiness["status"] == "ready"
    assert readiness["package_eligible"] is True
    assert "UPC" not in readiness["missing_codes"]
    assert "Track 1 ISRC" not in readiness["missing_codes"]
    upc_check = next(item for item in readiness["checklist"] if item["key"] == "upc")
    isrc_check = next(item for item in readiness["checklist"] if item["key"] == "track_1_isrc")
    assert upc_check["status"] == "pass"
    assert isrc_check["status"] == "pass"
    assert readiness["summary"]["upc_required"] is False
    assert readiness["summary"]["isrc_required"] is False


def test_ddex_xml_generation_does_not_mutate_release_status():
    release = {
        "id": "release-xml",
        "title": "XML Song",
        "status": "approved",
        "primary_artists": ["TRB Artist"],
        "genre": "Christian",
        "language": "EN",
        "release_date": "2026-05-18",
        "label_name": "The Record Base",
        "p_line": "2026 The Record Base",
        "c_line": "2026 The Record Base",
        "explicit": False,
        "upc": "123456789012",
        "moderation_status": "CLEARED",
        "artwork_url": "https://cdn.example.com/artwork.jpg",
        "tracks": [
            {
                "track_number": 1,
                "title": "XML Song",
                "isrc": "QZTB32668768",
                "audio_url": "https://cdn.example.com/audio.wav",
            }
        ],
    }

    xml = server.build_ddex_xml(release)

    assert release["status"] == "approved"
    assert "NewReleaseMessage" in xml
    assert "XML Song" in xml


def test_dummy_store_delivery_doc_keeps_release_export_state_untouched():
    release = {
        "id": "release-dummy",
        "title": "Dummy Store Song",
        "status": "approved",
        "is_exported": False,
        "primary_artists": ["TRB Artist"],
        "genre": "Christian",
        "language": "EN",
        "release_date": "2026-05-18",
        "label_name": "The Record Base",
        "p_line": "2026 The Record Base",
        "c_line": "2026 The Record Base",
        "explicit": False,
        "upc": "123456789012",
        "moderation_status": "CLEARED",
        "artwork_url": "https://cdn.example.com/artwork.jpg",
        "tracks": [
            {
                "track_number": 1,
                "title": "Dummy Store Song",
                "isrc": "QZTB32668768",
                "audio_url": "https://cdn.example.com/audio.wav",
            }
        ],
    }
    readiness = server.build_ddex_readiness(release)
    preview = server.build_ddex_preview_payload(release, readiness)
    preview["xml"] = server.build_ddex_xml(release, preview)
    preview["manifest"] = server.build_ddex_manifest(release, preview)

    delivery = server.build_dummy_store_delivery_doc(release, {"_id": "admin-1", "name": "Admin"}, preview)

    assert delivery["status"] == "received"
    assert delivery["release_id"] == "release-dummy"
    assert delivery["xml_snapshot"]
    assert delivery["manifest_snapshot"]["files"][0]["path"] == "release.xml"
    assert release["status"] == "approved"
    assert release["is_exported"] is False


def test_song_metadata_import_keeps_not_assigned_rows_from_overwriting_isrc(monkeypatch):
    class FakeCursor:
        def __init__(self, items):
            self.items = list(items)

        def sort(self, *_args, **_kwargs):
            return self

        async def to_list(self, _limit):
            return list(self.items)

    class FakeReleasesCollection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]

        def find(self, query, projection=None):
            return FakeCursor(self.docs)

        async def update_one(self, query, update):
            for doc in self.docs:
                if all(str(doc.get(key)) == str(value) for key, value in query.items()):
                    doc.update(update.get("$set", {}))
                    return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    csv_content = "\n".join([
        "Release ID,Catalog Number,UPC,Primary Artist,Release Title,Release Date,Track Listing,Track ID,Track Title,ISRC",
        "release-1,CAT-1,,Daniel Mennenga,Hard Times (Faith),2026-04-10,1,1977403778,Hard Times (Faith),QZTB32668768",
        "release-1,CAT-1,,Daniel Mennenga,Hard Times (Faith),2026-04-10,2,1977403779,No Good In The Head,Not Assigned",
    ])

    fake_db = SimpleNamespace(
        releases=FakeReleasesCollection([
            {
                "id": "release-1",
                "catalog_number": "CAT-1",
                "title": "Hard Times (Faith)",
                "release_date": "2026-04-10",
                "primary_artists": ["Daniel Mennenga"],
                "tracks": [
                    {"id": "1977403778", "title": "Hard Times (Faith)", "isrc": None},
                    {"id": "1977403779", "title": "No Good In The Head", "isrc": None},
                ],
            }
        ]),
    )

    class FakeUploadFile:
        filename = "catalog-overview.csv"

        async def read(self):
            return csv_content.encode("utf-8")

    user = {"_id": "admin-1", "role": "admin", "plan": "label", "has_paid_subscription": True, "active_paid_plan": "label"}

    monkeypatch.setattr(server, "db", fake_db)

    result = asyncio.run(server._process_song_metadata_import(FakeUploadFile(), user, apply_updates=True))

    updated_release = fake_db.releases.docs[0]
    assert result["releases_updated"] == 1
    assert updated_release["isrc"] == "QZTB32668768"
    assert updated_release["tracks"][0]["isrc"] == "QZTB32668768"
    assert updated_release["tracks"][1]["isrc"] is None


def test_catalog_isrc_import_matches_by_release_id_and_track_id(monkeypatch):
    class FakeCursor:
        def __init__(self, items):
            self.items = list(items)

        def sort(self, *_args, **_kwargs):
            return self

        async def to_list(self, _limit):
            return list(self.items)

    class FakeReleasesCollection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]

        def find(self, query, projection=None):
            return FakeCursor(self.docs)

        async def update_one(self, query, update):
            for doc in self.docs:
                if all(str(doc.get(key)) == str(value) for key, value in query.items()):
                    doc.update(update.get("$set", {}))
                    return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    csv_content = "\n".join([
        "User Email,Release ID,Catalog Number,UPC,Primary Artist,Release Title,Release Date,Track Listing,Track ID,Track Title,Track Version,ISRC,Release Link",
        "jaxon@therecordbase.com,release-1,CAT-1,672896051864,Daniel Mennenga,Hard Times (Faith),2026-04-10,1,1977403778,Hard Times (Faith),,QZTB32668768,https://too.fm/96pamze",
        "jaxon@therecordbase.com,release-1,CAT-1,672896051864,Daniel Mennenga,Hard Times (Faith),2026-04-10,2,1977403779,No Good In The Head,,Not Assigned,https://too.fm/96pamze",
    ])

    fake_db = SimpleNamespace(
        releases=FakeReleasesCollection([
            {
                "id": "release-1",
                "catalog_number": "CAT-1",
                "title": "Hard Times (Faith)",
                "release_date": "2026-04-10",
                "upc": None,
                "isrc": None,
                "primary_artists": ["Daniel Mennenga"],
                "tracks": [
                    {"id": "1977403778", "title": "Hard Times (Faith)", "isrc": None},
                    {"id": "1977403779", "title": "No Good In The Head", "isrc": None},
                ],
            }
        ]),
    )

    class FakeUploadFile:
        filename = "catalog-overview.csv"

        async def read(self):
            return csv_content.encode("utf-8")

    user = {"_id": "admin-1", "role": "owner", "plan": "enterprise", "has_paid_subscription": True, "active_paid_plan": "enterprise"}

    monkeypatch.setattr(server, "db", fake_db)

    result = asyncio.run(server._process_catalog_isrc_import(FakeUploadFile(), user, apply_updates=True, release_scope_query={}))

    updated_release = fake_db.releases.docs[0]
    assert result["releases_updated"] == 1
    assert result["rows_matched"] == 2
    assert updated_release["upc"] == "672896051864"
    assert updated_release["isrc"] == "QZTB32668768"
    assert updated_release["tracks"][0]["isrc"] == "QZTB32668768"
    assert updated_release["tracks"][1]["isrc"] is None


def test_catalog_isrc_import_matches_album_rows_by_track_title_when_listing_is_absolute(monkeypatch):
    class FakeCursor:
        def __init__(self, items):
            self.items = list(items)

        def sort(self, *_args, **_kwargs):
            return self

        async def to_list(self, _limit):
            return list(self.items)

    class FakeReleasesCollection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]

        def find(self, query, projection=None):
            return FakeCursor(self.docs)

        async def update_one(self, query, update):
            for doc in self.docs:
                if all(str(doc.get(key)) == str(value) for key, value in query.items()):
                    doc.update(update.get("$set", {}))
                    return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    csv_content = "\n".join([
        "User Email,Release ID,Catalog Number,UPC,Primary Artist,Release Title,Release Date,Track Listing,Track ID,Track Title,Track Version,ISRC,Release Link",
        "jaxon@therecordbase.com,release-come-alive,TOOLOST3001074436,0672896188768,Daniel Mennenga,Come Alive,2026-07-03,61,1977483725,Hard Times (Faith),,QZTB32668768,https://too.fm/comealive",
        "jaxon@therecordbase.com,release-come-alive,TOOLOST3001074436,0672896188768,Daniel Mennenga,Come Alive,2026-07-03,62,1977483726,No Good In The Head,,QT4K32675980,https://too.fm/comealive",
        "jaxon@therecordbase.com,release-come-alive,TOOLOST3001074436,0672896188768,Daniel Mennenga,Come Alive,2026-07-03,63,1977483727,Sold Out,,QT4K32675981,https://too.fm/comealive",
    ])

    fake_db = SimpleNamespace(
        releases=FakeReleasesCollection([
            {
                "id": "release-come-alive",
                "catalog_number": "TOOLOST3001074436",
                "title": "Come Alive",
                "release_date": "2026-07-03",
                "upc": None,
                "isrc": None,
                "primary_artists": ["Daniel Mennenga"],
                "tracks": [
                    {"title": "Hard Times (Faith)", "isrc": None},
                    {"title": "No Good In The Head", "isrc": None},
                    {"title": "Sold Out", "isrc": None},
                ],
            }
        ]),
    )

    class FakeUploadFile:
        filename = "catalog-overview.csv"

        async def read(self):
            return csv_content.encode("utf-8")

    user = {"_id": "admin-1", "role": "owner", "plan": "enterprise", "has_paid_subscription": True, "active_paid_plan": "enterprise"}

    monkeypatch.setattr(server, "db", fake_db)

    result = asyncio.run(server._process_catalog_isrc_import(FakeUploadFile(), user, apply_updates=True, release_scope_query={}))

    updated_release = fake_db.releases.docs[0]
    assert result["releases_updated"] == 1
    assert result["rows_matched"] == 3
    assert result["track_updates"] == 3
    assert updated_release["upc"] == "0672896188768"
    assert updated_release["isrc"] == "QZTB32668768"
    assert updated_release["tracks"][0]["isrc"] == "QZTB32668768"
    assert updated_release["tracks"][1]["isrc"] == "QT4K32675980"
    assert updated_release["tracks"][2]["isrc"] == "QT4K32675981"


def test_live_catalog_scan_separates_existing_and_missing_releases(monkeypatch):
    class FakeCursor:
        def __init__(self, items):
            self.items = list(items)

        def sort(self, *_args, **_kwargs):
            return self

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
        "User Email,Release ID,Catalog Number,UPC,Primary Artist,C-Line,C-Year,Release Format,Label Name,ISRC,P-Line,P-Year,Release Title,Release Date,Original Release Date,Track Listing,Track ID,Track P-Line,Track P-Year,Track Title,Track Version,Track Share,Licensing Type,Language,ISWC,Explicit Lyrics,Track Preview Link,Artwork File,Release Link",
        "artist1@example.com,live-100,CAT-100,111111111111,Artist One,Label One,2026,Single,Label One,QZAAA1111111,Label One,2026,Existing Song,2026-04-10,,1,track-100,Label One,2026,Existing Song,,100,Copyright,en,,NO,https://toolost.com/track/100,https://toolost.com/art/100.jpg,https://too.fm/existing-song",
        "artist2@example.com,live-200,CAT-200,222222222222,Artist Two,Label Two,2026,Single,Label Two,QZBBB2222222,Label Two,2026,Missing Song,2026-04-11,,1,track-200,Label Two,2026,Missing Song,,100,Copyright,en,,YES,https://toolost.com/track/200,https://toolost.com/art/200.jpg,https://too.fm/missing-song",
    ])

    fake_db = SimpleNamespace(
        releases=FakeCollection([
            {
                "id": "release-existing",
                "catalog_source_release_id": "live-100",
                "catalog_number": "CAT-100",
                "title": "Existing Song",
                "release_date": "2026-04-10",
                "status": "distributed",
                "label_name": "Label One",
                "upc": "111111111111",
                "primary_artists": ["Artist One"],
                "primary_artists_full": [{"name": "Artist One"}],
                "tracks": [{"title": "Existing Song", "isrc": "QZAAA1111111"}],
                "imported_from_catalog": True,
            }
        ]),
        users=FakeCollection([
            {
                "_id": "user-artist-2",
                "email": "artist2@example.com",
                "name": "Artist Two User",
                "artist_name": "Artist Two",
                "label_name": None,
                "role": "artist",
                "team_id": None,
            }
        ]),
    )

    monkeypatch.setattr(server, "db", fake_db)

    result = asyncio.run(server.build_live_catalog_scan_result(csv_content))

    assert result["matched_count"] == 1
    assert result["missing_count"] == 1
    assert result["ambiguous_count"] == 0
    assert result["matched"][0]["existing_release"]["id"] == "release-existing"
    assert result["missing"][0]["release_title"] == "Missing Song"
    assert result["missing"][0]["suggested_user"]["email"] == "artist2@example.com"
    assert result["missing"][0]["target_user_email"] == "artist2@example.com"


def test_live_catalog_import_creates_read_only_distributed_release_for_target_user(monkeypatch):
    class FakeCursor:
        def __init__(self, items):
            self.items = list(items)

        def sort(self, *_args, **_kwargs):
            return self

        async def to_list(self, _limit):
            return list(self.items)

    class FakeReleasesCollection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]

        def find(self, query=None, projection=None):
            return FakeCursor(self.docs)

        async def insert_one(self, doc):
            self.docs.append(dict(doc))
            return SimpleNamespace(inserted_id=doc.get("id"))

        async def find_one(self, query, projection=None):
            for doc in self.docs:
                if all(str(doc.get(key)) == str(value) for key, value in query.items()):
                    return dict(doc)
            return None

    class FakeUsersCollection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]

        def find(self, query=None, projection=None):
            query = query or {}
            if query.get("email", {}).get("$in"):
                emails = {str(item).lower() for item in query["email"]["$in"]}
                return FakeCursor([doc for doc in self.docs if str(doc.get("email") or "").lower() in emails])
            return FakeCursor(self.docs)

        async def find_one(self, query, projection=None):
            if "email" in query:
                for doc in self.docs:
                    if str(doc.get("email") or "").lower() == str(query["email"]).lower():
                        return dict(doc)
            if "_id" in query:
                for doc in self.docs:
                    if str(doc.get("_id")) == str(query["_id"]):
                        return dict(doc)
            return None

    fake_db = SimpleNamespace(
        releases=FakeReleasesCollection([]),
        users=FakeUsersCollection([
            {
                "_id": "artist-user-1",
                "email": "artist2@example.com",
                "name": "Artist Two User",
                "artist_name": "Artist Two",
                "label_name": None,
                "role": "artist",
                "team_id": None,
            }
        ]),
    )

    async def fake_get_current_user(_request):
        return {"_id": "admin-1", "email": "admin@therecordbase.com", "role": "admin", "plan": "enterprise"}

    async def fake_build_release_slug(_title, _artists, release_id=None):
        return f"imported-{release_id}"

    async def fake_log_activity_event(**_kwargs):
        return None

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_get_current_user)
    monkeypatch.setattr(server, "require_admin_panel_access", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "build_release_slug", fake_build_release_slug)
    monkeypatch.setattr(server, "log_activity_event", fake_log_activity_event)

    payload = server.AdminCatalogImportRequest(
        releases=[
            {
                "source_release_id": "live-200",
                "user_email": "artist2@example.com",
                "catalog_number": "CAT-200",
                "upc": "222222222222",
                "primary_artist": "Artist Two",
                "release_title": "Missing Song",
                "release_date": "2026-04-11",
                "original_release_date": "2026-04-11",
                "release_format": "Single",
                "label_name": "Label Two",
                "language": "en",
                "explicit": True,
                "c_line": "© 2026 Label Two",
                "p_line": "℗ 2026 Label Two",
                "artwork_url": "https://toolost.com/art/200.jpg",
                "release_link": "https://too.fm/missing-song",
                "target_user_email": "artist2@example.com",
                "tracks": [
                    {
                        "source_track_id": "track-200",
                        "track_number": 1,
                        "title": "Missing Song",
                        "isrc": "QZBBB2222222",
                        "preview_url": "https://toolost.com/track/200",
                    }
                ],
            }
        ]
    )

    result = asyncio.run(server.import_live_catalog_releases(payload, request=SimpleNamespace()))

    assert result["imported_count"] == 1
    assert result["skipped_count"] == 0
    assert len(fake_db.releases.docs) == 1
    imported_release = fake_db.releases.docs[0]
    assert imported_release["title"] == "Missing Song"
    assert imported_release["user_id"] == "artist-user-1"
    assert imported_release["status"] == "distributed"
    assert imported_release["imported_from_catalog"] is True
    assert imported_release["import_source"] == "too_lost_catalog"
    assert imported_release["release_link"] == "https://too.fm/missing-song"
    assert imported_release["artwork_external_url"] == "https://toolost.com/art/200.jpg"
    assert imported_release["tracks"][0]["audio_external_url"] == "https://toolost.com/track/200"
    assert imported_release["promo_slug"].startswith("imported-")


def test_live_catalog_scan_renumbers_absolute_track_listing_per_release(monkeypatch):
    csv_content = "\n".join([
        "User Email,Release ID,Catalog Number,UPC,Primary Artist,Release Title,Release Date,Track Listing,Track ID,Track Title,Track Version,ISRC,Release Link",
        "jaxon@therecordbase.com,album-1,CAT-ALBUM,999999999999,Daniel Mennenga,Beginning-End,2026-04-13,11,track-11,Beginning To The End,,ISRC001,https://too.fm/album-1",
        "jaxon@therecordbase.com,album-1,CAT-ALBUM,999999999999,Daniel Mennenga,Beginning-End,2026-04-13,12,track-12,Love Like HIM,,ISRC002,https://too.fm/album-1",
        "jaxon@therecordbase.com,album-1,CAT-ALBUM,999999999999,Daniel Mennenga,Beginning-End,2026-04-13,13,track-13,Name of Jesus,,ISRC003,https://too.fm/album-1",
    ])

    fake_db = SimpleNamespace(
        releases=FakeCollection([]),
        users=FakeCollection([
            {
                "_id": "artist-user-1",
                "email": "jaxon@therecordbase.com",
                "name": "Jaxon West",
                "artist_name": "Daniel Mennenga",
                "label_name": None,
                "role": "artist",
                "team_id": None,
            }
        ]),
    )

    monkeypatch.setattr(server, "db", fake_db)

    result = asyncio.run(server.build_live_catalog_scan_result(csv_content))

    assert result["missing_count"] == 1
    missing_release = result["missing"][0]
    assert [track["track_number"] for track in missing_release["tracks"]] == [1, 2, 3]
    assert [track["title"] for track in missing_release["tracks"]] == [
        "Beginning To The End",
        "Love Like HIM",
        "Name of Jesus",
    ]


def test_live_catalog_import_sends_notification_email(monkeypatch):
    class FakeCursor:
        def __init__(self, items):
            self.items = list(items)

        def sort(self, *_args, **_kwargs):
            return self

        async def to_list(self, _limit):
            return list(self.items)

    class FakeReleasesCollection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]

        def find(self, query=None, projection=None):
            return FakeCursor(self.docs)

        async def insert_one(self, doc):
            self.docs.append(dict(doc))
            return SimpleNamespace(inserted_id=doc.get("id"))

    class FakeUsersCollection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]

        def find(self, query=None, projection=None):
            return FakeCursor(self.docs)

        async def find_one(self, query, projection=None):
            if "email" in query:
                for doc in self.docs:
                    if str(doc.get("email") or "").lower() == str(query["email"]).lower():
                        return dict(doc)
            if "_id" in query:
                for doc in self.docs:
                    if str(doc.get("_id")) == str(query["_id"]):
                        return dict(doc)
            return None

    fake_db = SimpleNamespace(
        releases=FakeReleasesCollection([]),
        users=FakeUsersCollection([
            {
                "_id": "artist-user-1",
                "email": "artist2@example.com",
                "name": "Artist Two User",
                "artist_name": "Artist Two",
                "label_name": None,
                "role": "artist",
                "team_id": None,
            }
        ]),
    )

    sent = []

    async def fake_get_current_user(_request):
        return {"_id": "admin-1", "email": "admin@therecordbase.com", "role": "admin", "plan": "enterprise"}

    async def fake_build_release_slug(_title, _artists, release_id=None):
        return f"imported-{release_id}"

    async def fake_log_activity_event(**_kwargs):
        return None

    async def fake_send_catalog_imported_email(**kwargs):
        sent.append(kwargs)
        return {"sent": True}

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_get_current_user)
    monkeypatch.setattr(server, "require_admin_panel_access", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "build_release_slug", fake_build_release_slug)
    monkeypatch.setattr(server, "log_activity_event", fake_log_activity_event)
    monkeypatch.setattr(server, "send_catalog_imported_email", fake_send_catalog_imported_email)

    payload = server.AdminCatalogImportRequest(
        releases=[
            {
                "source_release_id": "live-300",
                "user_email": "artist2@example.com",
                "catalog_number": "CAT-300",
                "upc": "333333333333",
                "primary_artist": "Artist Two",
                "release_title": "Imported Song",
                "release_date": "2026-04-11",
                "release_format": "Single",
                "label_name": "Label Two",
                "language": "en",
                "target_user_email": "artist2@example.com",
                "tracks": [
                    {
                        "source_track_id": "track-300",
                        "track_number": 7,
                        "title": "Imported Song",
                        "isrc": "QZCCC3333333",
                        "preview_url": "https://toolost.com/track/300",
                    }
                ],
            }
        ]
    )

    result = asyncio.run(server.import_live_catalog_releases(payload, request=SimpleNamespace()))

    assert result["imported_count"] == 1
    assert len(sent) == 1
    assert sent[0]["to_email"] == "artist2@example.com"
    assert sent[0]["release"]["title"] == "Imported Song"
    assert fake_db.releases.docs[0]["release_format"] == "Single"


def test_serialize_release_infers_release_format_for_older_imported_album():
    release = {
        "id": "release-album-1",
        "title": "Beginning-End",
        "genre": "Unknown",
        "tracks": [
            {"id": "t1", "title": "Track 1"},
            {"id": "t2", "title": "Track 2"},
            {"id": "t3", "title": "Track 3"},
            {"id": "t4", "title": "Track 4"},
            {"id": "t5", "title": "Track 5"},
            {"id": "t6", "title": "Track 6"},
            {"id": "t7", "title": "Track 7"},
        ],
        "imported_from_catalog": True,
    }

    serialized = server.serialize_release(release)

    assert serialized["release_format"] == "Album"


def test_serialize_release_prefers_genre_when_it_contains_release_format():
    release = {
        "id": "release-ep-1",
        "title": "Come Alive",
        "genre": "EP",
        "tracks": [
            {"id": "t1", "title": "Track 1"},
            {"id": "t2", "title": "Track 2"},
            {"id": "t3", "title": "Track 3"},
        ],
    }

    serialized = server.serialize_release(release)

    assert serialized["release_format"] == "EP"


def test_live_catalog_scan_does_not_treat_album_with_same_song_isrc_as_existing_single(monkeypatch):
    csv_content = "\n".join([
        "User Email,Release ID,Catalog Number,UPC,Primary Artist,Release Title,Release Date,Release Format,Track Listing,Track ID,Track Title,ISRC",
        "artist@example.com,single-100,CAT-SINGLE-100,111111111111,Daniel Mennenga,Hard Times (Faith),2026-04-10,Single,1,track-1,Hard Times (Faith),QZTB32668768",
    ])

    fake_db = SimpleNamespace(
        releases=FakeCollection([
            {
                "id": "album-200",
                "title": "Come Alive",
                "release_date": "2026-04-10",
                "release_format": "Album",
                "primary_artists": ["Daniel Mennenga"],
                "tracks": [
                    {"id": "track-a", "track_number": 1, "title": "Hard Times (Faith)", "isrc": "QZTB32668768"},
                    {"id": "track-b", "track_number": 2, "title": "Another Day", "isrc": "QT4K32675983"},
                ],
            }
        ]),
        users=FakeCollection([
            {
                "_id": "artist-user-1",
                "email": "artist@example.com",
                "name": "Artist User",
                "artist_name": "Daniel Mennenga",
                "label_name": None,
                "role": "artist",
                "team_id": None,
            }
        ]),
    )

    monkeypatch.setattr(server, "db", fake_db)

    result = asyncio.run(server.build_live_catalog_scan_result(csv_content))

    assert result["matched_count"] == 0
    assert result["missing_count"] == 1
    assert result["missing"][0]["release_title"] == "Hard Times (Faith)"


def test_live_catalog_scan_still_matches_single_when_existing_single_has_same_isrc(monkeypatch):
    csv_content = "\n".join([
        "User Email,Release ID,Catalog Number,UPC,Primary Artist,Release Title,Release Date,Release Format,Track Listing,Track ID,Track Title,ISRC",
        "artist@example.com,single-100,CAT-SINGLE-100,111111111111,Daniel Mennenga,Hard Times (Faith),2026-04-10,Single,1,track-1,Hard Times (Faith),QZTB32668768",
    ])

    fake_db = SimpleNamespace(
        releases=FakeCollection([
            {
                "id": "single-200",
                "title": "Hard Times (Faith)",
                "release_date": "2026-04-10",
                "release_format": "Single",
                "primary_artists": ["Daniel Mennenga"],
                "tracks": [
                    {"id": "track-a", "track_number": 1, "title": "Hard Times (Faith)", "isrc": "QZTB32668768"},
                ],
            }
        ]),
        users=FakeCollection([
            {
                "_id": "artist-user-1",
                "email": "artist@example.com",
                "name": "Artist User",
                "artist_name": "Daniel Mennenga",
                "label_name": None,
                "role": "artist",
                "team_id": None,
            }
        ]),
    )

    monkeypatch.setattr(server, "db", fake_db)

    result = asyncio.run(server.build_live_catalog_scan_result(csv_content))

    assert result["matched_count"] == 1
    assert result["missing_count"] == 0
    assert result["matched"][0]["match_reason"] in {"title_artist_date", "track_isrc"}


def test_get_account_manager_assignment_for_user_prefers_direct_assignment(monkeypatch):
    class FakeCursor:
        def __init__(self, items):
            self.items = list(items)

        async def to_list(self, _limit):
            return list(self.items)

    class FakeCollection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]

        async def find_one(self, query, projection=None):
            for doc in self.docs:
                if all(doc.get(key) == value for key, value in query.items()):
                    return dict(doc)
            return None

        def find(self, query=None, projection=None):
            query = query or {}
            results = []
            for doc in self.docs:
                include = True
                for key, value in query.items():
                    doc_value = doc.get(key)
                    if isinstance(value, dict):
                        if "$exists" in value:
                            exists = key in doc and doc_value is not None
                            if exists != bool(value["$exists"]):
                                include = False
                                break
                        if "$nin" in value and doc_value in value["$nin"]:
                            include = False
                            break
                    elif doc_value != value:
                        include = False
                        break
                if include:
                    results.append(dict(doc))
            return FakeCursor(results)

    fake_db = SimpleNamespace(
        account_managers=FakeCollection([
            {"id": "mgr-1", "name": "Taylor Support", "active": True},
        ]),
        users=FakeCollection([]),
    )
    monkeypatch.setattr(server, "db", fake_db)

    assignment = asyncio.run(server.get_account_manager_assignment_for_user({
        "_id": "user-1",
        "plan": "label",
        "account_manager_id": "mgr-1",
    }))

    assert assignment["eligible"] is True
    assert assignment["source"] == "direct"
    assert assignment["manager"]["id"] == "mgr-1"


def test_get_account_manager_assignment_for_user_inherits_from_label_team(monkeypatch):
    class FakeCursor:
        def __init__(self, items):
            self.items = list(items)

        async def to_list(self, _limit):
            return list(self.items)

    class FakeCollection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]

        async def find_one(self, query, projection=None):
            for doc in self.docs:
                if all(doc.get(key) == value for key, value in query.items()):
                    return dict(doc)
            return None

        def find(self, query=None, projection=None):
            query = query or {}
            results = []
            for doc in self.docs:
                include = True
                for key, value in query.items():
                    doc_value = doc.get(key)
                    if isinstance(value, dict):
                        if "$exists" in value:
                            exists = key in doc and doc_value is not None
                            if exists != bool(value["$exists"]):
                                include = False
                                break
                        if "$nin" in value and doc_value in value["$nin"]:
                            include = False
                            break
                    elif doc_value != value:
                        include = False
                        break
                if include:
                    results.append(dict(doc))
            return FakeCursor(results)

    fake_db = SimpleNamespace(
        account_managers=FakeCollection([
            {"id": "mgr-1", "name": "Taylor Support", "active": True},
        ]),
        users=FakeCollection([
            {"_id": "owner-1", "team_id": "team-1", "role": "label_owner", "account_manager_id": "mgr-1"},
            {"_id": "member-1", "team_id": "team-1", "role": "artist"},
        ]),
    )
    monkeypatch.setattr(server, "db", fake_db)

    assignment = asyncio.run(server.get_account_manager_assignment_for_user({
        "_id": "member-1",
        "team_id": "team-1",
        "role": "artist",
        "plan": "artist",
    }))

    assert assignment["eligible"] is True
    assert assignment["source"] == "team"
    assert assignment["manager"]["id"] == "mgr-1"


def test_preserve_existing_track_audio_metadata_keeps_audio_links_on_release_edits():
    normalized_tracks = [
        {
            "id": "new-track-1",
            "track_number": 1,
            "title": "Updated Song One",
            "audio_path": None,
            "audio_url": None,
            "audio_uploaded": False,
            "isrc": "ISRC001",
        },
        {
            "id": "new-track-2",
            "track_number": 2,
            "title": "Updated Song Two",
            "audio_path": None,
            "audio_url": None,
            "audio_uploaded": False,
            "isrc": "ISRC002",
        },
    ]
    existing_tracks = [
        {
            "id": "track-1",
            "track_number": 1,
            "title": "Song One",
            "audio_path": "/secure/audio/release-1-track-1.mp3",
            "audio_url": "/uploads/audio/release-1-track-1.mp3",
            "audio_uploaded": True,
            "audio_original_filename": "song-one.mp3",
            "audio_size_bytes": 12345,
            "audio_uploaded_at": "2026-05-01T12:00:00+00:00",
        },
        {
            "id": "track-2",
            "track_number": 2,
            "title": "Song Two",
            "audio_path": "/secure/audio/release-1-track-2.mp3",
            "audio_url": "/uploads/audio/release-1-track-2.mp3",
            "audio_uploaded": True,
        },
    ]

    merged_tracks = server.preserve_existing_track_audio_metadata(
        normalized_tracks,
        existing_tracks,
        release_audio_path="/secure/audio/release-1-track-1.mp3",
    )

    assert merged_tracks[0]["id"] == "track-1"
    assert merged_tracks[0]["audio_path"] == "/secure/audio/release-1-track-1.mp3"
    assert merged_tracks[0]["audio_url"] == "/uploads/audio/release-1-track-1.mp3"
    assert merged_tracks[0]["audio_uploaded"] is True
    assert merged_tracks[0]["audio_original_filename"] == "song-one.mp3"
    assert merged_tracks[1]["id"] == "track-2"
    assert merged_tracks[1]["audio_path"] == "/secure/audio/release-1-track-2.mp3"
    assert merged_tracks[1]["audio_uploaded"] is True


def test_build_export_audio_url_uses_release_id_and_track_audio_when_release_audio_is_missing(monkeypatch):
    monkeypatch.setattr(server, "PUBLIC_API_BASE_URL", "https://api.therecordbase.com")
    monkeypatch.setattr(server, "get_audio_file_candidates", lambda release_id: [])
    monkeypatch.setattr(server.Path, "exists", lambda self: str(self) == "/secure/audio/release-1-track-1.mp3")

    release = {
        "_id": "mongo-object-id",
        "id": "release-1",
        "audio_path": None,
        "tracks": [
            {
                "track_number": 1,
                "audio_path": "/secure/audio/release-1-track-1.mp3",
            }
        ],
    }

    assert server.resolve_release_audio_path(release) == "/secure/audio/release-1-track-1.mp3"
    assert server.build_export_audio_url(release) == "https://api.therecordbase.com/uploads/audio/release-1-track-1.mp3"


def test_tonegrid_payload_uses_public_upload_audio_urls_for_local_tracks(monkeypatch, tmp_path):
    audio_dir = tmp_path / "uploads" / "audio"
    audio_dir.mkdir(parents=True)
    track_one = audio_dir / "release-1_audio.wav"
    track_two = audio_dir / "release-1_track_2.wav"
    track_one.write_bytes(b"RIFF....WAVE")
    track_two.write_bytes(b"RIFF....WAVE")

    monkeypatch.setattr(server, "AUDIO_UPLOAD_DIR", audio_dir)
    monkeypatch.setattr(server, "PUBLIC_API_BASE_URL", "https://api.therecordbase.com")

    release = {
        "id": "release-1",
        "title": "Local Audio",
        "genre": "Pop",
        "release_date": "2026-07-01",
        "label_name": "The Record Base",
        "language": "en",
        "p_line": "P 2026 The Record Base",
        "c_line": "C 2026 The Record Base",
        "primary_artists": ["Artist One"],
        "primary_artists_full": [{"name": "Artist One", "spotify_uri": "spotify:artist:abc123"}],
        "artwork_url": "https://cdn.example.com/artwork.jpg",
        "tracks": [
            {"track_number": 1, "title": "One", "audio_url": "/api/releases/release-1/tracks/1/audio"},
            {"track_number": 2, "title": "Two", "audio_url": "/api/releases/release-1/tracks/2/audio"},
        ],
    }

    payload = server.build_tonegrid_release_payload(release)

    assert payload["tracks"][0]["audio_url"] == "https://api.therecordbase.com/uploads/audio/release-1_audio.wav"
    assert payload["tracks"][1]["audio_url"] == "https://api.therecordbase.com/uploads/audio/release-1_track_2.wav"
    assert payload["artwork_url"] == "https://cdn.example.com/artwork.jpg"
    assert payload["cover_url"] == "https://cdn.example.com/artwork.jpg"
    assert payload["cover_art_url"] == "https://cdn.example.com/artwork.jpg"
    assert payload["artist_name"] == "Artist One"
    assert payload["primary_artist"] == "Artist One"
    assert payload["primary_artist_names"] == ["Artist One"]
    assert payload["primary_artists"][0]["spotify_artist_id"] == "abc123"
    assert payload["tracks"][0]["artist_name"] == "Artist One"
    assert payload["tracks"][0]["primary_artist_names"] == ["Artist One"]


def test_tonegrid_payload_rewrites_admin_asset_urls_to_api_host(monkeypatch, tmp_path):
    audio_dir = tmp_path / "uploads" / "audio"
    artwork_dir = tmp_path / "uploads" / "artwork"
    audio_dir.mkdir(parents=True)
    artwork_dir.mkdir(parents=True)
    audio_file = audio_dir / "release-1_audio.wav"
    artwork_file = artwork_dir / "release-1_artwork.jpg"
    audio_file.write_bytes(b"RIFF....WAVE")
    artwork_file.write_bytes(b"\xff\xd8\xff")

    monkeypatch.setattr(server, "AUDIO_UPLOAD_DIR", audio_dir)
    monkeypatch.setattr(server, "PUBLIC_API_BASE_URL", "https://admin.therecordbase.com")
    monkeypatch.setattr(server, "TONEGRID_PUBLIC_ASSET_BASE_URL", "https://therecordbase.com")

    release = {
        "id": "release-1",
        "title": "Admin Host Assets",
        "genre": "Pop",
        "release_date": "2026-07-01",
        "label_name": "The Record Base",
        "language": "en",
        "p_line": "P 2026 The Record Base",
        "c_line": "C 2026 The Record Base",
        "primary_artists": ["Artist One"],
        "artwork_path": str(artwork_file),
        "tracks": [{"track_number": 1, "title": "One", "audio_path": str(audio_file)}],
    }

    payload = server.build_tonegrid_release_payload(release)

    assert payload["artwork_url"] == "https://therecordbase.com/uploads/artwork/release-1_artwork.jpg"
    assert payload["cover_url"] == "https://therecordbase.com/uploads/artwork/release-1_artwork.jpg"
    assert payload["tracks"][0]["audio_url"] == "https://therecordbase.com/uploads/audio/release-1_audio.wav"


def test_get_track_audio_file_path_preserves_first_track_extension():
    path = server.get_track_audio_file_path("release-1", 1, "mp3")
    assert path.name == "release-1_audio.mp3"


def test_preserve_existing_track_audio_metadata_matches_album_tracks_by_track_id_when_reordered():
    normalized_tracks = [
        {
            "id": "track-b",
            "track_number": 1,
            "title": "Second Song",
            "audio_path": None,
            "audio_url": None,
            "audio_uploaded": False,
        },
        {
            "id": "track-a",
            "track_number": 2,
            "title": "First Song",
            "audio_path": None,
            "audio_url": None,
            "audio_uploaded": False,
        },
    ]
    existing_tracks = [
        {
            "id": "track-a",
            "track_number": 1,
            "title": "First Song",
            "audio_path": "/secure/audio/release-ep_audio.mp3",
            "audio_url": "/uploads/audio/release-ep_audio.mp3",
            "audio_uploaded": True,
        },
        {
            "id": "track-b",
            "track_number": 2,
            "title": "Second Song",
            "audio_path": "/secure/audio/release-ep_track_2.mp3",
            "audio_url": "/uploads/audio/release-ep_track_2.mp3",
            "audio_uploaded": True,
        },
    ]

    merged_tracks = server.preserve_existing_track_audio_metadata(normalized_tracks, existing_tracks)

    assert merged_tracks[0]["audio_path"] == "/secure/audio/release-ep_track_2.mp3"
    assert merged_tracks[1]["audio_path"] == "/secure/audio/release-ep_audio.mp3"


def test_spotify_pre_save_callback_sends_link_email_once(monkeypatch):
    class FakeSignupsCollection:
        def __init__(self):
            self.docs = {}

        async def find_one(self, query, projection=None):
            for doc in self.docs.values():
                if doc.get("release_id") == query.get("release_id") and doc.get("email") == query.get("email"):
                    return dict(doc)
            return None

        async def insert_one(self, doc):
            self.docs[doc["id"]] = dict(doc)
            return SimpleNamespace(inserted_id=doc["id"])

        async def update_one(self, query, update, upsert=False):
            matched = None
            for doc_id, doc in self.docs.items():
                if doc.get("release_id") == query.get("release_id") and doc.get("email") == query.get("email"):
                    matched = doc_id
                    break
            if matched is None:
                if not upsert:
                    return SimpleNamespace(matched_count=0, modified_count=0)
                new_doc = {
                    "id": query.get("id") or "signup-new",
                    "release_id": query.get("release_id"),
                    "email": query.get("email"),
                }
                new_doc.update(update.get("$set", {}))
                self.docs[new_doc["id"]] = new_doc
                return SimpleNamespace(matched_count=1, modified_count=1)
            self.docs[matched].update(update.get("$set", {}))
            return SimpleNamespace(matched_count=1, modified_count=1)

    class FakeSessionsCollection:
        def __init__(self, docs):
            self.docs = {doc["state"]: dict(doc) for doc in docs}

        async def find_one(self, query, projection=None):
            doc = self.docs.get(query.get("state"))
            return dict(doc) if doc else None

        async def insert_one(self, doc):
            self.docs[doc["state"]] = dict(doc)
            return SimpleNamespace(inserted_id=doc["id"])

        async def delete_one(self, query):
            existed = self.docs.pop(query.get("state"), None)
            return SimpleNamespace(deleted_count=1 if existed else 0)

    class FakeReleasesCollection:
        def __init__(self, docs):
            self.docs = {doc["id"]: dict(doc) for doc in docs}

        async def find_one(self, query, projection=None):
            if "$or" in query:
                for clause in query["$or"]:
                    if clause.get("id") and clause["id"] in self.docs:
                        return dict(self.docs[clause["id"]])
                    if clause.get("promo_slug"):
                        for doc in self.docs.values():
                            if doc.get("promo_slug") == clause["promo_slug"]:
                                return dict(doc)
                return None
            if query.get("id") in self.docs:
                return dict(self.docs[query["id"]])
            for doc in self.docs.values():
                if doc.get("promo_slug") == query.get("promo_slug"):
                    return dict(doc)
            return None

    release = {
        "id": "release-spotify-presave",
        "promo_slug": "release-spotify-presave-slug",
        "status": "approved",
        "title": "Spotify Presave Release",
        "primary_artists": ["Test Artist"],
        "release_date": "2026-12-31",
    }
    signup = {
        "id": "signup-1",
        "release_id": release["id"],
        "email": "fan@example.com",
        "created_at": "2026-04-20T10:00:00+00:00",
        "status": "new",
        "tags": [],
        "notes": None,
    }
    fake_signups = FakeSignupsCollection()
    fake_signups.docs[signup["id"]] = dict(signup)
    fake_db = SimpleNamespace(
        releases=FakeReleasesCollection([release]),
        pre_save_signups=fake_signups,
        spotify_pre_save_sessions=FakeSessionsCollection([
            {"id": "session-1", "state": "state-1", "release_id": release["id"], "release_ref": release["promo_slug"], "email": signup["email"]},
            {"id": "session-2", "state": "state-2", "release_id": release["id"], "release_ref": release["promo_slug"], "email": signup["email"]},
        ]),
    )
    sent_messages = []

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "spotify_is_configured", lambda: True)
    monkeypatch.setattr(server, "is_release_live_by_date", lambda _value: False)

    async def fake_exchange(_code):
        return {"access_token": "access-token", "refresh_token": "refresh-token", "expires_in": 3600}

    async def fake_profile(_url, _access_token):
        return {"id": "spotify-user-1"}

    async def fake_send_email(to_email, subject, html):
        sent_messages.append({"to_email": to_email, "subject": subject, "html": html})

    monkeypatch.setattr(server, "spotify_exchange_code_for_tokens", fake_exchange)
    monkeypatch.setattr(server, "spotify_get_json", fake_profile)
    monkeypatch.setattr(server, "send_notification_email", fake_send_email)

    first_result = asyncio.run(server.spotify_pre_save_callback(code="code-1", state="state-1"))
    second_result = asyncio.run(server.spotify_pre_save_callback(code="code-2", state="state-2"))

    assert first_result.status_code == 302
    assert second_result.status_code == 302
    assert len(sent_messages) == 1
    assert sent_messages[0]["to_email"] == signup["email"]
    assert "Spotify pre-save is ready" in sent_messages[0]["html"]
    assert "/pre-save/release-spotify-presave-slug" in sent_messages[0]["html"]
    stored_signup = fake_signups.docs[signup["id"]]
    assert stored_signup["spotify_connected_at"]
    assert stored_signup["spotify_refresh_token"] == "refresh-token"
    assert stored_signup["spotify_user_id"] == "spotify-user-1"
    assert stored_signup["spotify_presave_link_sent_at"]
    assert stored_signup["spotify_presave_link_url"].endswith("/pre-save/release-spotify-presave-slug")


def test_admin_presave_link_save_notifies_release_owner_once(monkeypatch):
    class UpdateableCollection(FakeCollection):
        async def update_one(self, query, update):
            for doc in self.docs:
                if self._matches(query, doc):
                    doc.update(update.get("$set", {}))
                    return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

        async def count_documents(self, query):
            return sum(1 for doc in self.docs if self._matches(query, doc))

    release = {
        "id": "release-owner-presave",
        "promo_slug": "owner-presave-ready",
        "status": "approved",
        "title": "Owner Presave Release",
        "primary_artists": ["Test Artist"],
        "release_date": "2026-12-31",
        "user_id": "owner-1",
    }
    owner = {"_id": "owner-1", "email": "owner@example.com", "name": "Owner One"}
    fake_db = SimpleNamespace(
        releases=UpdateableCollection([release]),
        users=UpdateableCollection([owner]),
        pre_save_signups=UpdateableCollection([]),
    )
    sent_messages = []

    async def fake_current_user(_request):
        return {"_id": "admin-1", "role": "admin", "email": "admin@example.com", "name": "Admin"}

    async def fake_send_email(to_email, subject, html):
        sent_messages.append({"to_email": to_email, "subject": subject, "html": html})

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "require_admin_panel_access", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "send_notification_email", fake_send_email)

    presave_url = "https://therecordbase.ffm.to/demonshavenoholdonme"
    payload = server.AdminPreSaveLinkUpdate(external_pre_save_url=presave_url)
    first_result = asyncio.run(server.update_admin_presave_links("release-owner-presave", payload, SimpleNamespace()))
    second_result = asyncio.run(server.update_admin_presave_links("release-owner-presave", payload, SimpleNamespace()))

    assert first_result["external_pre_save_url"] == presave_url
    assert first_result["pre_save_url"] == presave_url
    assert second_result["external_pre_save_url"] == presave_url
    assert len(sent_messages) == 1
    assert sent_messages[0]["to_email"] == "owner@example.com"
    assert "Your pre-save link is available now" in sent_messages[0]["html"]
    assert presave_url in sent_messages[0]["html"]
    updated_release = fake_db.releases.docs[0]
    assert updated_release["owner_presave_link_email_status"] == "sent"
    assert updated_release["external_pre_save_url"] == presave_url
    assert updated_release["owner_presave_link_email_url"] == presave_url


def test_admin_ai_summary_route_exposes_get_and_post():
    spec = server.app.openapi()
    ai_summary = spec.get("paths", {}).get("/api/admin/releases/{release_id}/ai-summary")
    assert ai_summary is not None, "Admin AI summary route should exist in OpenAPI"
    assert {"GET", "POST"}.issubset({method.upper() for method in ai_summary.keys()})


def test_admin_release_edit_routes_are_exposed_in_openapi():
    spec = server.app.openapi()
    release_edit = spec.get("paths", {}).get("/api/admin/releases/{release_id}")
    assert release_edit is not None, "Admin release edit route should exist in OpenAPI"
    assert {"GET", "PATCH"}.issubset({method.upper() for method in release_edit.keys()})


def test_admin_release_library_handles_mixed_owner_id_types(monkeypatch):
    owner_id = "0123456789abcdef01234567"
    second_owner_id = "abcdef0123456789abcdef01"

    class FakeCursor:
      def __init__(self, items):
          self.items = items

      def sort(self, *_args, **_kwargs):
          return self

      async def to_list(self, _limit):
          return list(self.items)

    class FakeReleasesCollection:
      def __init__(self, docs):
          self.docs = [dict(doc) for doc in docs]

      def find(self, query, projection=None):
          return FakeCursor(self.docs)

    class FakeUsersCollection:
      def __init__(self, docs):
          self.docs = {str(doc["_id"]): dict(doc) for doc in docs}

      async def find_one(self, query, projection=None):
          return dict(self.docs.get(str(query.get("_id")))) if str(query.get("_id")) in self.docs else None

    releases = [
        {
            "id": "release-1",
            "user_id": owner_id,
            "title": "String Owner Release",
            "primary_artists": ["Artist One"],
            "label_name": "Label One",
            "created_at": "2026-04-20T10:00:00+00:00",
        },
        {
            "id": "release-2",
            "user_id": server.ObjectId(second_owner_id),
            "title": "ObjectId Owner Release",
            "primary_artists": ["Artist Two"],
            "label_name": "Label Two",
            "created_at": "2026-04-21T10:00:00+00:00",
        },
    ]
    fake_db = SimpleNamespace(
        releases=FakeReleasesCollection(releases),
        users=FakeUsersCollection([
            {"_id": server.ObjectId(owner_id), "email": "owner1@example.com", "name": "Owner One", "label_name": "Label One", "artist_name": "Artist One", "role": "owner", "plan": "artist"},
            {"_id": server.ObjectId(second_owner_id), "email": "owner2@example.com", "name": "Owner Two", "label_name": "Label Two", "artist_name": "Artist Two", "role": "owner", "plan": "label"},
        ]),
    )

    async def fake_user(_request):
        return {"_id": "admin-user", "role": "owner", "plan": "artist", "team_id": None}

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_user)

    sections = asyncio.run(server.get_admin_release_library(SimpleNamespace()))

    assert sections
    flattened = [release for section in sections for group in section["groups"] for release in group["releases"]]
    assert {release["id"] for release in flattened} == {"release-1", "release-2"}
    assert all(release.get("owner") for release in flattened)


def test_admin_release_library_serializes_nested_object_ids(monkeypatch):
    class FakeCursor:
        def __init__(self, items):
            self.items = items

        def sort(self, *_args, **_kwargs):
            return self

        async def to_list(self, _limit):
            return list(self.items)

    class FakeReleasesCollection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]

        def find(self, query, projection=None):
            return FakeCursor(self.docs)

    release_id = "release-json-safe"
    nested_object_id = server.ObjectId()
    owner_team_id = server.ObjectId()

    class FakeUsersCollection:
        async def find_one(self, query, projection=None):
            return {
                "_id": "user-1",
                "email": "owner@example.com",
                "name": "Owner",
                "role": "artist",
                "team_id": owner_team_id,
            }

    fake_db = SimpleNamespace(
        releases=FakeReleasesCollection([
            {
                "id": release_id,
                "user_id": "user-1",
                "title": "JSON Safe Release",
                "primary_artists": ["Artist One"],
                "label_name": "Label One",
                "created_at": "2026-04-20T10:00:00+00:00",
                "tracks": [
                    {
                        "id": "track-1",
                        "title": "Track One",
                        "source_id": nested_object_id,
                        "credits": [{"name": "Writer", "person_id": nested_object_id}],
                    }
                ],
                "metadata": {"owner_ref": nested_object_id},
            }
        ]),
        users=FakeUsersCollection(),
    )

    async def fake_user(_request):
        return {"_id": "admin-user", "role": "owner", "plan": "artist", "team_id": None}

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_user)

    sections = asyncio.run(server.get_admin_release_library(SimpleNamespace()))

    flattened = [release for section in sections for group in section["groups"] for release in group["releases"]]
    assert len(flattened) == 1
    release = flattened[0]
    assert release["tracks"][0]["source_id"] == str(nested_object_id)
    assert release["tracks"][0]["credits"][0]["person_id"] == str(nested_object_id)
    assert release["metadata"]["owner_ref"] == str(nested_object_id)
    assert release["owner"]["team_id"] == str(owner_team_id)


def test_active_paid_subscription_best_effort_times_out_quickly(monkeypatch):
    async def slow_subscription(_user):
        await asyncio.sleep(0.05)
        return {"plan": "label"}

    monkeypatch.setattr(server, "get_active_paid_subscription", slow_subscription)

    result = asyncio.run(server.get_active_paid_subscription_best_effort({"_id": "user-1"}, timeout_seconds=0.01))

    assert result is None

def test_enterprise_portal_access_allows_label_scoped_team_access():
    assert server.has_enterprise_portal_access({"role": "label_owner"}) is False
    assert server.has_enterprise_portal_access({"role": "label_manager"}) is False
    assert server.has_enterprise_portal_access({"role": "label_owner", "team_id": "team-1"}) is True
    assert server.has_enterprise_portal_access({"role": "label_manager", "team_id": "team-1"}) is True
    assert server.has_enterprise_portal_access({"role": "artist", "team_id": "team-1"}) is True
    assert server.has_enterprise_portal_access({"role": "viewer", "team_id": "team-1"}) is True
    assert server.has_team_access({"role": "label_owner"}) is True
    assert server.has_team_access({"role": "label_manager"}) is True
    assert server.has_branding_access({"role": "artist", "team_id": "team-1", "plan": "artist"}) is True
    assert server.has_free_artist_site_access({"role": "artist", "team_id": "team-1", "plan": "artist"}) is True
    assert server.has_enterprise_portal_access({"plan": "enterprise"}) is True
    assert server.has_enterprise_portal_access({"plan": "enterprise", "active_paid_plan": "manager"}) is True
    assert server.has_artist_site_access({"plan": "artist"}) is True
    assert server.get_user_entitlement_plan({"role": "artist", "team_id": "team-1", "plan": "artist"}) == "label"
    assert server.get_plan_compliance_rules(server.get_user_entitlement_plan({"role": "artist", "team_id": "team-1", "plan": "artist"}))["royalty_split"] == 100
    assert server.normalize_ticket_priority("normal", "general", {"role": "artist", "team_id": "team-1", "plan": "artist"}) == "high"


def test_can_access_release_handles_object_id_owner_records():
    owner_id = server.ObjectId("0123456789abcdef01234567")
    user = {"_id": str(owner_id), "role": "artist"}
    release = {"user_id": owner_id, "team_id": None}

    assert server.can_access_release(user, release) is True


def test_enterprise_releases_default_to_priority_queue():
    assert server.get_release_queue_priority_for_user({"plan": "enterprise"}) == "high"
    assert server.get_release_queue_priority_for_user({"plan": "label"}) == "normal"
    assert server.get_release_queue_priority_for_user({"role": "label_owner"}) == "normal"


def test_partner_plan_uses_all_store_distribution():
    plan_rules = server.get_plan_compliance_rules("partner")

    assert plan_rules["distribution_target"] == "all_stores"
    assert server.normalize_delivery_store_selection(plan_rules, "all_stores", []) == {
        "delivery_store_mode": "all_stores",
        "selected_delivery_stores": [],
        "limited_distribution_stores": [],
    }
    assert server.normalize_delivery_store_selection(plan_rules, "limited", server.LIMITED_DISTRIBUTION_STORES) == {
        "delivery_store_mode": "all_stores",
        "selected_delivery_stores": [],
        "limited_distribution_stores": [],
    }


def test_giveaway_status_counts_paid_claims_and_pending_checkout_separately():
    status = server.build_giveaway_status([
        {"id": "txn-1", "session_id": "sess-1", "plan": "musician", "payment_status": "paid"},
        {"id": "txn-2", "session_id": "sess-2", "plan": "musician", "payment_status": "pending"},
        {"id": "txn-3", "session_id": "sess-3", "plan": "musician_pro", "subscription_status": "active"},
        {"id": "txn-4", "session_id": "sess-4", "plan": "label", "status": "open"},
        {"id": "txn-5", "session_id": "sess-5", "plan": "api_portal", "payment_status": "paid"},
    ])

    assert status["code"] == "GIVEAWAY"
    assert status["total"] == 7
    assert status["claimed"] == 2
    assert status["remaining"] == 5
    assert status["pending"] == 2
    assert status["plans"]["musician"] == {"limit": 5, "claimed": 1, "remaining": 4, "pending": 1}
    assert status["plans"]["musician_pro"] == {"limit": 1, "claimed": 1, "remaining": 0, "pending": 0}
    assert status["plans"]["label"] == {"limit": 1, "claimed": 0, "remaining": 1, "pending": 1}

def test_build_cors_allow_origins_includes_portal_defaults(monkeypatch):
    monkeypatch.setattr(server, "FRONTEND_URL", "https://therecordbase.com")
    monkeypatch.setenv("CORS_ORIGINS", "")

    origins = server.build_cors_allow_origins()

    assert "https://therecordbase.com" in origins
    assert "https://www.therecordbase.com" in origins
    assert "https://portal.therecordbase.com" in origins
    assert "https://admin.therecordbase.com" in origins
    assert "" not in origins


def test_build_cors_allow_origins_normalizes_and_deduplicates(monkeypatch):
    monkeypatch.setattr(server, "FRONTEND_URL", "https://portal.therecordbase.com/")
    monkeypatch.setenv(
        "CORS_ORIGINS",
        " https://portal.therecordbase.com/ , https://admin.therecordbase.com/ , https://custom.therecordbase.com , , https://custom.therecordbase.com ",
    )

    origins = server.build_cors_allow_origins()

    assert origins.count("https://portal.therecordbase.com") == 1
    assert origins.count("https://admin.therecordbase.com") == 1
    assert origins.count("https://custom.therecordbase.com") == 1
    assert all(origin == origin.rstrip("/") for origin in origins)
    assert "" not in origins


def test_portal_custom_domains_are_allowed_origins(monkeypatch):
    monkeypatch.setenv("CORS_ORIGINS", "")

    assert server.is_allowed_request_origin("https://portal.mennengarecords.com") is True
    assert server.is_allowed_request_origin("https://portal.mennengarecords.com/") is True
    assert server.is_allowed_request_origin("http://portal.mennengarecords.com") is False
    assert server.is_allowed_request_origin("https://app.mennengarecords.com") is False


def test_startup_does_not_wait_on_chromaprint_backfill(monkeypatch):
    class FakeCollection:
        async def create_index(self, *args, **kwargs):
            return None

        async def update_many(self, *args, **kwargs):
            return None

    fake_db = SimpleNamespace(
        users=FakeCollection(),
        login_attempts=FakeCollection(),
        releases=FakeCollection(),
        help_articles=FakeCollection(),
        news_posts=FakeCollection(),
        site_settings=FakeCollection(),
        career_applications=FakeCollection(),
    )
    calls = {"reconcile": 0, "task": 0}

    async def fake_seed_admin():
        return None

    async def fake_seed_help_articles():
        return None

    async def fake_reconcile_approved_catalogs():
        calls["reconcile"] += 1
        raise AssertionError("startup should not await Chromaprint reconciliation")

    def fake_create_task(coro):
        calls["task"] += 1
        coro.close()
        return SimpleNamespace(done=lambda: True, cancel=lambda: None)

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "ensure_upload_dirs", lambda: None)
    monkeypatch.setattr(server, "seed_admin", fake_seed_admin)
    monkeypatch.setattr(server, "seed_help_articles", fake_seed_help_articles)
    monkeypatch.setattr(server, "_reconcile_approved_catalogs", fake_reconcile_approved_catalogs)
    monkeypatch.setattr(server.asyncio, "create_task", fake_create_task)

    asyncio.run(server.startup())

    assert calls["reconcile"] == 0
    assert calls["task"] == 1


def test_public_status_overview_sanitizes_and_summarizes_services():
    announcement = server.serialize_announcement_banner(None)
    overview = server.build_public_status_overview(
        maintenance_mode=False,
        version="dev",
        help_articles_count=4,
        announcement=announcement,
    )

    assert overview["headline"] == "Everything looks healthy"
    assert "Support Center" in overview["working"]
    assert any(component["key"] == "secure-storage" for component in overview["components"])
    assert "compliance" in " ".join(overview["watchouts"]).lower() or overview["watchouts"]
    assert overview["tone"] == "success"


def test_public_site_status_route_includes_overview_data(monkeypatch):
    class FakeHelpArticles:
        async def count_documents(self, query):
            assert query == {"published": True}
            return 2

    class FakeSiteSettings:
        async def find_one(self, query, projection):
            assert query == {"key": "global_announcement"}
            assert projection == {"_id": 0}
            return {
                "enabled": True,
                "title": "Scheduled maintenance",
                "message": "A short maintenance window is in progress.",
            }

    monkeypatch.setattr(server, "db", SimpleNamespace(help_articles=FakeHelpArticles(), site_settings=FakeSiteSettings()))

    result = asyncio.run(server.get_public_site_status())

    assert isinstance(result["maintenance_mode"], bool)
    assert result["help_articles_count"] == 2
    assert result["announcement"]["enabled"] is True
    assert "overview" in result
    assert result["overview"]["components"]


def test_run_audio_qc_check_handles_peak_count_order(monkeypatch):
    monkeypatch.setattr(server, "resolve_media_binary", lambda *args, **kwargs: "/usr/bin/ffmpeg")

    async def fake_run_ffprobe_json(audio_path):
        return {
            "passed": True,
            "payload": {
                "streams": [
                    {
                        "codec_type": "audio",
                        "duration": "180.0",
                        "sample_rate": "44100",
                        "channels": 2,
                        "bit_rate": "320000",
                    }
                ],
                "format": {"duration": "180.0", "bit_rate": "320000"},
            },
        }

    async def fake_run_media_command(*args, **kwargs):
        if "-af" in args and "astats=metadata=1:reset=0" in args:
            return {
                "returncode": 0,
                "stderr": (
                    "Overall\n"
                    "RMS level dB: -10.0\n"
                    "Peak level dB: -0.2\n"
                    "Peak count: 3\n"
                ),
            }

        if "-af" in args and "volumedetect" in args:
            return {
                "returncode": 0,
                "stderr": "mean_volume: -12.0 dB\nmax_volume: -0.1 dB\n",
            }

        return {"returncode": 0, "stderr": ""}

    monkeypatch.setattr(server, "run_ffprobe_json", fake_run_ffprobe_json)
    monkeypatch.setattr(server, "run_media_command", fake_run_media_command)

    result = asyncio.run(
        server.run_audio_qc_check(
            {"id": "release-1"},
            {"audio_path": "/tmp/audio.wav", "track_number": 1, "title": "Track 1"},
        )
    )

    assert result["passed"] is True
    assert result["metrics"]["peak_count"] == 3


def test_run_audio_qc_check_allows_short_outro_silence(monkeypatch):
    monkeypatch.setattr(server, "resolve_media_binary", lambda *args, **kwargs: "/usr/bin/ffmpeg")

    async def fake_run_ffprobe_json(audio_path):
        return {
            "passed": True,
            "payload": {
                "streams": [
                    {
                        "codec_type": "audio",
                        "duration": "180.0",
                        "sample_rate": "44100",
                        "channels": 2,
                        "bit_rate": "320000",
                    }
                ],
                "format": {"duration": "180.0", "bit_rate": "320000"},
            },
        }

    async def fake_run_media_command(*args, **kwargs):
        if "-af" in args and "silencedetect=noise=-45dB:d=1.5" in args:
            return {
                "returncode": 0,
                "stderr": (
                    "silence_start: 177.1\n"
                    "silence_end: 180.0 | silence_duration: 2.9\n"
                ),
            }

        if "-af" in args and "astats=metadata=1:reset=0" in args:
            return {
                "returncode": 0,
                "stderr": "Overall\nRMS level dB: -10.0\nPeak level dB: -3.0\nPeak count: 0\n",
            }

        if "-af" in args and "volumedetect" in args:
            return {
                "returncode": 0,
                "stderr": "mean_volume: -12.0 dB\nmax_volume: -3.0 dB\n",
            }

        if "-sseof" in args:
            return {
                "returncode": 0,
                "stderr": "mean_volume: -12.0 dB\nmax_volume: -3.0 dB\n",
            }

        return {"returncode": 0, "stderr": ""}

    monkeypatch.setattr(server, "run_ffprobe_json", fake_run_ffprobe_json)
    monkeypatch.setattr(server, "run_media_command", fake_run_media_command)

    result = asyncio.run(
        server.run_audio_qc_check(
            {"id": "release-1"},
            {"audio_path": "/tmp/audio.wav", "track_number": 1, "title": "Track 1"},
        )
    )

    assert result["passed"] is True
    assert all("outro silence" not in item.lower() for item in result["findings"])


def test_run_chromaprint_check_marks_missing_fpcalc_unavailable(monkeypatch):
    async def fake_preflight(_audio_path):
        return {"passed": True, "available": True, "reason": "Audio preflight passed."}

    monkeypatch.setattr(server, "run_audio_preflight_check", fake_preflight)
    monkeypatch.setattr(server, "resolve_media_binary", lambda *args, **kwargs: None)
    result = asyncio.run(server.run_chromaprint_check("/tmp/audio.wav"))

    assert result["passed"] is None
    assert result["available"] is False
    assert "fpcalc" in result["reason"].lower()
    assert "install" in result["support_action"].lower()


class FakeCursor:
    def __init__(self, items):
        self.items = list(items)
        self._index = 0

    def sort(self, field, direction):
        reverse = direction == -1
        self.items = sorted(self.items, key=lambda item: item.get(field) or "", reverse=reverse)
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


class FakeCollection:
    def __init__(self, docs):
        self.docs = [dict(doc) for doc in docs]

    def _matches(self, query, doc):
        for key, value in query.items():
            if key == "$or":
                if not any(self._matches(clause, doc) for clause in value):
                    return False
                continue

            doc_value = doc.get(key)
            if isinstance(value, dict) and "$in" in value:
                if not any(str(doc_value) == str(candidate) for candidate in value["$in"]):
                    return False
                continue

            if str(doc_value) != str(value):
                return False
        return True

    def find(self, query, projection=None):
        return FakeCursor(doc for doc in self.docs if self._matches(query, doc))

    async def find_one(self, query, projection=None):
        for doc in self.docs:
            if self._matches(query, doc):
                return dict(doc)
        return None


def test_bank_summary_scopes_label_manager_to_team_earnings(monkeypatch):
    manager = {"_id": "manager-1", "role": "label_manager", "team_id": "team-1", "wallet_balance": 0, "bank_balance": 0, "compliance_status": "VERIFIED"}
    owner = {"_id": "team-1", "role": "label_owner", "name": "Owner", "email": "owner@example.com", "label_name": "Label One", "wallet_balance": 125, "bank_balance": 125}
    artist = {"_id": "artist-1", "role": "artist", "team_id": "team-1", "name": "Artist One", "email": "artist@example.com", "wallet_balance": 75, "bank_balance": 75, "artist_name": "Artist One"}

    transactions = [
        {"id": "tx-owner", "user_id": "team-1", "release_id": "release-1", "amount": 125.0, "source": "Royalty", "type": "Credit", "status": "completed", "description": "Owner credit", "created_at": "2026-04-20T10:00:00+00:00"},
        {"id": "tx-artist", "user_id": "artist-1", "release_id": "release-1", "amount": 75.0, "source": "Royalty", "type": "Credit", "status": "completed", "description": "Artist credit", "created_at": "2026-04-21T10:00:00+00:00"},
    ]

    releases = [{"id": "release-1", "title": "Team Release", "primary_artists": ["Artist One"]}]

    fake_db = SimpleNamespace(
        users=FakeCollection([manager, owner, artist]),
        transactions=FakeCollection([]),
        transaction_history=FakeCollection(transactions),
        withdrawals=FakeCollection([
            {"id": "wd-1", "user_id": "artist-1", "amount": 15.0, "status": "pending", "created_at": "2026-04-22T10:00:00+00:00"},
        ]),
        royalty_splits=FakeCollection([
            {"id": "split-1", "owner_id": "team-1", "release_id": "release-1", "share_percent": 50},
        ]),
        releases=FakeCollection(releases),
    )

    async def fake_current_user(_request):
        return dict(manager)

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)

    response = asyncio.run(server.get_bank_summary(SimpleNamespace()))

    assert response["scope_type"] == "label_team"
    assert response["bank_balance"] == 200.0
    assert response["wallet_balance"] == 200.0
    assert response["pending_withdrawals"] == 15.0
    assert response["net_income"] == 200.0
    assert [item["total_earnings"] for item in response["release_breakdown"]] == [200.0]
    assert response["release_breakdown"][0]["release_title"] == "Team Release • Artist One"


def test_bank_monthly_statement_csv_includes_all_team_earnings_and_transaction_sources(monkeypatch):
    manager = {"_id": "manager-1", "role": "label_manager", "team_id": "team-1", "wallet_balance": 0, "bank_balance": 0, "compliance_status": "VERIFIED"}
    owner = {"_id": "team-1", "role": "label_owner", "name": "Owner", "email": "owner@example.com", "label_name": "Label One", "wallet_balance": 125, "bank_balance": 125}
    artist = {"_id": "artist-1", "role": "artist", "team_id": "team-1", "name": "Artist One", "email": "artist@example.com", "wallet_balance": 75, "bank_balance": 75, "artist_name": "Artist One"}

    fake_db = SimpleNamespace(
        transactions=FakeCollection([
            {"id": "tx-owner", "user_id": "team-1", "amount": 125.0, "type": "Credit", "status": "completed", "created_at": "2026-04-20T10:00:00+00:00"},
        ]),
        transaction_history=FakeCollection([
            {"id": "tx-artist", "user_id": "artist-1", "amount": 75.0, "type": "Credit", "status": "completed", "created_at": "2026-04-21T10:00:00+00:00"},
            {"id": "tx-old", "user_id": "artist-1", "amount": 999.0, "type": "Credit", "status": "completed", "created_at": "2026-03-21T10:00:00+00:00"},
        ]),
        withdrawals=FakeCollection([
            {"id": "wd-1", "user_id": "artist-1", "amount": 15.0, "status": "pending", "created_at": "2026-04-22T10:00:00+00:00"},
        ]),
        users=FakeCollection([manager, owner, artist]),
    )

    async def fake_current_user(_request):
        return dict(manager)

    async def fake_label_scope_users(_user):
        return [dict(owner), dict(artist)]

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "get_label_bank_scope_users", fake_label_scope_users)

    response = asyncio.run(server.download_bank_monthly_statement_csv(SimpleNamespace(), period="2026-04"))
    rows = list(csv.DictReader(response.body.decode("utf-8").splitlines()))

    assert response.headers["content-disposition"] == 'attachment; filename="bank-statement-2026-04.csv"'
    assert len(rows) == 2
    assert {row["user_name"] for row in rows} == {"Owner", "Artist One"}
    assert next(row for row in rows if row["user_name"] == "Owner")["credits"] == "125.00"
    artist_row = next(row for row in rows if row["user_name"] == "Artist One")
    assert artist_row["credits"] == "75.00"
    assert artist_row["pending_withdrawals"] == "15.00"
    assert artist_row["transaction_count"] == "1"


def test_merge_collaborator_splits_preserves_accepted_status_until_share_changes():
    existing = [{
        "email": "collab@example.com",
        "share_percent": 25,
        "status": "accepted",
        "accepted_at": "2026-04-01T00:00:00+00:00",
        "responded_at": "2026-04-01T00:00:00+00:00",
    }]

    unchanged = server.merge_collaborator_splits(
        [{"email": "collab@example.com", "share_percent": 25}],
        existing,
        invited_by_user_id="owner-1",
    )
    assert unchanged[0]["status"] == "accepted"
    assert unchanged[0]["accepted_at"] == "2026-04-01T00:00:00+00:00"

    changed = server.merge_collaborator_splits(
        [{"email": "collab@example.com", "share_percent": 30}],
        existing,
        invited_by_user_id="owner-1",
    )
    assert changed[0]["status"] == "pending"
    assert changed[0]["accepted_at"] is None
    assert changed[0]["responded_at"] is None


def test_royalty_import_only_pays_accepted_collaborator_splits(monkeypatch):
    class UpdateableCollection(FakeCollection):
        async def update_one(self, query, update):
            for doc in self.docs:
                if self._matches(query, doc):
                    if "$set" in update:
                        doc.update(update["$set"])
                    if "$inc" in update:
                        for key, value in update["$inc"].items():
                            doc[key] = float(doc.get(key, 0) or 0) + float(value)
                    return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    class FakeUploadFile:
        filename = "royalties.csv"

        async def read(self):
            return "\n".join([
                "period,description,isrc,upc,net amount",
                "2026-04,Spotify Royalties,USABC2400001,123456789012,100.00",
            ]).encode("utf-8")

    release = {
        "id": "release-1",
        "user_id": "owner-1",
        "title": "Split Song",
        "primary_artists": ["Artist One"],
        "release_date": "2026-04-10",
        "upc": "123456789012",
        "isrc": "USABC2400001",
        "tracks": [{"title": "Split Song", "isrc": "USABC2400001"}],
        "streams": 0,
        "revenue": 0.0,
        "collaborator_splits": [
            {"email": "accepted@example.com", "share_percent": 25, "status": "accepted"},
            {"email": "pending@example.com", "share_percent": 25, "status": "pending"},
        ],
    }
    owner = {"_id": "owner-1", "email": "owner@example.com", "wallet_balance": 0.0, "bank_balance": 0.0}
    accepted_user = {"_id": "accepted-1", "email": "accepted@example.com", "wallet_balance": 0.0, "bank_balance": 0.0}
    pending_user = {"_id": "pending-1", "email": "pending@example.com", "wallet_balance": 0.0, "bank_balance": 0.0}

    fake_db = SimpleNamespace(
        releases=UpdateableCollection([release]),
        users=UpdateableCollection([owner, accepted_user, pending_user]),
    )
    recorded_transactions = []

    async def fake_create_transaction_entry(**kwargs):
        recorded_transactions.append(kwargs)
        return kwargs

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "create_transaction_entry", fake_create_transaction_entry)

    asyncio.run(server.process_royalty_report_file(FakeUploadFile()))

    owner_doc = next(doc for doc in fake_db.users.docs if doc["_id"] == "owner-1")
    accepted_doc = next(doc for doc in fake_db.users.docs if doc["_id"] == "accepted-1")
    pending_doc = next(doc for doc in fake_db.users.docs if doc["_id"] == "pending-1")

    assert owner_doc["wallet_balance"] == 75.0
    assert accepted_doc["wallet_balance"] == 25.0
    assert pending_doc["wallet_balance"] == 0.0
    assert {str(entry.get("user_id")) for entry in recorded_transactions} == {"owner-1", "accepted-1"}
    assert {entry.get("extra", {}).get("split_role") for entry in recorded_transactions} == {"owner", "collaborator"}
    assert len(recorded_transactions) == 2


def test_grant_trial_offer_marks_user_and_sends_email(monkeypatch):
    class UpdateableCollection(FakeCollection):
        async def update_one(self, query, update):
            for doc in self.docs:
                if all(str(doc.get(key)) == str(value) for key, value in query.items()):
                    doc.update(update.get("$set", {}))
                    return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    user = {"_id": "user-1", "name": "Trial User", "email": "trial@example.com", "plan": "artist"}
    fake_db = SimpleNamespace(
        users=UpdateableCollection([user]),
        payment_transactions=FakeCollection([]),
    )
    captured = {}

    async def fake_send_notification_email(to_email, subject, html):
        captured["to_email"] = to_email
        captured["subject"] = subject
        captured["html"] = html
        return {"sent": True}

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "send_notification_email", fake_send_notification_email)
    monkeypatch.setattr(server, "FRONTEND_URL", "https://therecordbase.com")

    result = asyncio.run(server.grant_trial_offer_for_user(user, {"_id": "admin-1"}, plan="label", days=7))

    stored = fake_db.users.docs[0]
    assert result["trial_offer_status"] == "preselected"
    assert stored["trial_offer_status"] == "preselected"
    assert stored["trial_offer_plan"] == "label"
    assert stored["trial_offer_expires_at"]
    assert captured["to_email"] == "trial@example.com"
    assert "free Label trial" in captured["subject"]
    assert "Billing Center" in captured["html"]


def test_trial_activation_email_sends_once_for_transaction(monkeypatch):
    class UpdateableCollection(FakeCollection):
        def _matches(self, query, doc):
            for key, value in query.items():
                if key == "$or":
                    if not any(self._matches(clause, doc) for clause in value):
                        return False
                    continue
                doc_value = doc.get(key)
                if isinstance(value, dict):
                    if "$exists" in value:
                        exists = key in doc
                        if bool(value["$exists"]) != exists:
                            return False
                    if "$in" in value:
                        if not any(str(doc_value) == str(candidate) for candidate in value["$in"]):
                            return False
                    continue
                if str(doc_value) != str(value):
                    return False
            return True

        async def find_one_and_update(self, query, update, return_document=None):
            for doc in self.docs:
                if self._matches(query, doc):
                    doc.update(update.get("$set", {}))
                    return dict(doc)
            return None

        async def update_one(self, query, update):
            for doc in self.docs:
                if self._matches(query, doc):
                    doc.update(update.get("$set", {}))
                    return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    transaction = {
        "id": "txn-trial-1",
        "user_id": "user-1",
        "user_email": "trial@example.com",
        "plan": "label",
        "trial_offer_plan": "label",
        "trial_offer_applied": True,
        "subscription_id": "sub_trial_1",
    }
    user = {
        "_id": "user-1",
        "name": "Trial User",
        "email": "trial@example.com",
        "subscription_current_period_end": "2026-05-10T00:00:00+00:00",
    }
    fake_db = SimpleNamespace(
        payment_transactions=UpdateableCollection([transaction]),
        users=UpdateableCollection([user]),
    )
    captured = []

    async def fake_send_notification_email(to_email, subject, html):
        captured.append({"to_email": to_email, "subject": subject, "html": html})
        return {"sent": True}

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "send_notification_email", fake_send_notification_email)
    monkeypatch.setattr(server, "FRONTEND_URL", "https://therecordbase.com")

    first = asyncio.run(server.send_trial_activation_email_for_transaction(transaction))
    second = asyncio.run(server.send_trial_activation_email_for_transaction(transaction))

    assert first == {"sent": True}
    assert second is None
    assert len(captured) == 1
    assert "free trial is active" in captured[0]["subject"].lower()
    assert "open billing center" in captured[0]["html"].lower()
    assert fake_db.payment_transactions.docs[0]["trial_activation_email_status"] == "sent"


def test_trial_reminder_email_sends_once_for_due_subscription(monkeypatch):
    class UpdateableCollection(FakeCollection):
        def _matches(self, query, doc):
            for key, value in query.items():
                if key == "$or":
                    if not any(self._matches(clause, doc) for clause in value):
                        return False
                    continue
                doc_value = doc.get(key)
                if isinstance(value, dict):
                    if "$exists" in value:
                        exists = key in doc
                        if bool(value["$exists"]) != exists:
                            return False
                    if "$in" in value:
                        if not any(str(doc_value) == str(candidate) for candidate in value["$in"]):
                            return False
                    continue
                if str(doc_value) != str(value):
                    return False
            return True

        async def find_one_and_update(self, query, update, return_document=None):
            for doc in self.docs:
                if self._matches(query, doc):
                    doc.update(update.get("$set", {}))
                    return dict(doc)
            return None

        async def update_one(self, query, update):
            for doc in self.docs:
                if self._matches(query, doc):
                    doc.update(update.get("$set", {}))
                    return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    user = {
        "_id": "user-1",
        "name": "Trial User",
        "email": "trial@example.com",
        "plan": "label",
        "active_paid_plan": "label",
        "subscription_status": "trialing",
        "subscription_current_period_end": "2026-05-02T00:00:00+00:00",
    }
    fake_db = SimpleNamespace(users=UpdateableCollection([user]), payment_transactions=FakeCollection([]))
    captured = []

    async def fake_send_notification_email(to_email, subject, html):
        captured.append({"to_email": to_email, "subject": subject, "html": html})
        return {"sent": True}

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "send_notification_email", fake_send_notification_email)
    monkeypatch.setattr(server, "FRONTEND_URL", "https://therecordbase.com")

    first = asyncio.run(server.send_trial_reminder_email_for_user(user, days_left=2))
    second = asyncio.run(server.send_trial_reminder_email_for_user(user, days_left=2))

    assert first == {"sent": True}
    assert second is None
    assert len(captured) == 1
    assert "ends in 2 days" in captured[0]["subject"].lower()
    assert "review billing" in captured[0]["html"].lower()
    assert fake_db.users.docs[0]["trial_reminder_email_status"] == "sent"


def test_create_checkout_applies_trial_offer_to_subscription_session(monkeypatch):
    class InsertCollection:
        def __init__(self):
            self.docs = []

        async def insert_one(self, doc):
            self.docs.append(dict(doc))
            return SimpleNamespace(inserted_id=doc.get("id"))

    class FakeSession:
        def __init__(self, url="https://stripe.test/session", session_id="cs_trial"):
            self.url = url
            self.id = session_id

    captured = {}

    async def fake_current_user(_request):
        return {
            "_id": "user-1",
            "email": "trial@example.com",
            "plan": "artist",
            "trial_offer_status": "preselected",
            "trial_offer_plan": "label",
            "trial_offer_expires_at": "2026-05-02T00:00:00+00:00",
        }

    async def fake_get_active_paid_subscription(_user):
        return None

    def fake_get_paid_plan_config(plan):
        return {"price_id": "price_label_trial", "display_name": "Label"}

    def fake_create_checkout_session(**kwargs):
        captured.update(kwargs)
        return FakeSession()

    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "get_active_paid_subscription", fake_get_active_paid_subscription)
    monkeypatch.setattr(server, "get_paid_plan_config", fake_get_paid_plan_config)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "test-key")
    monkeypatch.setattr(server.stripe.checkout.Session, "create", fake_create_checkout_session)
    monkeypatch.setattr(server, "db", SimpleNamespace(payment_transactions=InsertCollection(), affiliate_pages=SimpleNamespace(find_one=lambda *args, **kwargs: None)))

    class FakeRequest:
        async def json(self):
            return {"origin_url": "https://therecordbase.com", "plan": "label"}

    result = asyncio.run(server.create_checkout(FakeRequest()))

    assert result["session_id"] == "cs_trial"
    assert captured["subscription_data"]["trial_period_days"] == 7
    assert captured["metadata"]["trial_offer_applied"] == "true"
    assert captured["metadata"]["trial_offer_plan"] == "label"
    assert server.db.payment_transactions.docs[0]["trial_offer_applied"] is True


def test_create_signup_card_check_checkout_uses_setup_mode(monkeypatch):
    class InsertCollection:
        def __init__(self):
            self.docs = []

        async def insert_one(self, doc):
            self.docs.append(dict(doc))
            return SimpleNamespace(inserted_id=doc.get("id"))

    class UsersCollection:
        def __init__(self):
            self.updated = []

        async def update_one(self, query, update):
            self.updated.append((query, update))
            return SimpleNamespace(matched_count=1, modified_count=1)

    class FakeSession:
        id = "cs_signup_check"
        url = "https://stripe.test/signup-check"

    captured = {}

    async def fake_current_user(_request):
        return {"_id": "user-1", "email": "new@example.com"}

    async def fake_ensure_stripe_customer(_user):
        return "cus_signup_check"

    def fake_create_checkout_session(**kwargs):
        captured.update(kwargs)
        return FakeSession()

    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "ensure_stripe_customer_for_user", fake_ensure_stripe_customer)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "test-key")
    monkeypatch.setattr(server.stripe.checkout.Session, "create", fake_create_checkout_session)
    monkeypatch.setattr(server, "db", SimpleNamespace(payment_transactions=InsertCollection(), users=UsersCollection()))

    class FakeRequest:
        async def json(self):
            return {"origin_url": "https://therecordbase.com", "next_path": "/onboarding/plan?ref=jaxon"}

    result = asyncio.run(server.create_signup_card_check_checkout(FakeRequest()))

    assert result["session_id"] == "cs_signup_check"
    assert captured["mode"] == "setup"
    assert captured["currency"] == "usd"
    assert captured["customer"] == "cus_signup_check"
    assert "line_items" not in captured
    assert captured["metadata"]["purpose"] == "signup_card_check"
    assert captured["setup_intent_data"]["metadata"]["purpose"] == "signup_card_check"
    assert "flow=signup_card_check" in captured["success_url"]
    assert server.db.payment_transactions.docs[0]["purpose"] == "signup_card_check"
    assert server.db.payment_transactions.docs[0]["amount"] == 0
    assert server.db.payment_transactions.docs[0]["signup_card_check_status"] == "pending"
    assert server.db.users.updated[0][1]["$set"]["signup_card_check_status"] == "pending"


def test_signup_card_check_verification_is_idempotent(monkeypatch):
    class PaymentTransactionsCollection:
        def __init__(self):
            self.updated = []
            self.lock_count = 0

        async def update_one(self, query, update):
            self.updated.append((query, update))
            return SimpleNamespace(matched_count=1, modified_count=1)

        async def find_one_and_update(self, query, update, return_document=None):
            self.lock_count += 1
            if self.lock_count > 1:
                return None
            self.updated.append((query, update))
            return {"id": "txn-card-check"}

    class UsersCollection:
        def __init__(self):
            self.updated = []

        async def update_one(self, query, update):
            self.updated.append((query, update))
            return SimpleNamespace(matched_count=1, modified_count=1)

    monkeypatch.setattr(server, "db", SimpleNamespace(payment_transactions=PaymentTransactionsCollection(), users=UsersCollection()))

    txn = {
        "id": "txn-card-check",
        "session_id": "cs_signup_check",
        "user_id": "user-1",
        "purpose": "signup_card_check",
        "setup_intent": "seti_signup_check",
        "payment_method": "pm_signup_check",
    }

    first = asyncio.run(server.apply_signup_card_check_checkout(txn, session_id="cs_signup_check", setup_intent_id="seti_signup_check", payment_method_id="pm_signup_check"))
    second = asyncio.run(server.apply_signup_card_check_checkout(txn, session_id="cs_signup_check", setup_intent_id="seti_signup_check", payment_method_id="pm_signup_check"))

    assert first["signup_card_check_status"] == "verified"
    assert second["id"] == "txn-card-check"
    assert server.db.users.updated[0][1]["$set"]["signup_card_check_status"] == "verified"
    assert server.db.users.updated[0][1]["$set"]["signup_card_check_payment_method_id"] == "pm_signup_check"
    assert any(update[1]["$set"].get("signup_card_check_status") == "verified" for update in server.db.payment_transactions.updated)


def test_create_checkout_supports_enterprise_plan(monkeypatch):
    class InsertCollection:
        def __init__(self):
            self.docs = []

        async def insert_one(self, doc):
            self.docs.append(dict(doc))
            return SimpleNamespace(inserted_id=doc.get("id"))

    class FakeSession:
        def __init__(self, url="https://stripe.test/session", session_id="cs_enterprise"):
            self.url = url
            self.id = session_id

    captured = {}

    async def fake_current_user(_request):
        return {
            "_id": "user-1",
            "email": "enterprise@example.com",
            "plan": "artist",
            "trial_offer_status": None,
            "trial_offer_plan": None,
            "trial_offer_expires_at": None,
        }

    async def fake_get_active_paid_subscription(_user):
        return None

    def fake_get_paid_plan_config(plan):
        assert plan == "enterprise"
        return {"price_id": "price_enterprise", "display_name": "Enterprise"}

    async def fake_get_approved_enterprise_application_for_user(user, application_id=None):
        assert user["email"] == "enterprise@example.com"
        assert application_id == "app-enterprise-1"
        return {
            "id": "app-enterprise-1",
            "plan_type": "enterprise",
            "status": "approved",
            "user_id": "user-1",
            "user_email": "enterprise@example.com",
            "seat_count": 12,
        }

    def fake_create_checkout_session(**kwargs):
        captured.update(kwargs)
        return FakeSession()

    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "get_active_paid_subscription", fake_get_active_paid_subscription)
    monkeypatch.setattr(server, "get_paid_plan_config", fake_get_paid_plan_config)
    monkeypatch.setattr(server, "get_approved_enterprise_application_for_user", fake_get_approved_enterprise_application_for_user)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "test-key")
    monkeypatch.setattr(server.stripe.checkout.Session, "create", fake_create_checkout_session)
    monkeypatch.setattr(server, "db", SimpleNamespace(payment_transactions=InsertCollection(), affiliate_pages=SimpleNamespace(find_one=lambda *args, **kwargs: None)))

    class FakeRequest:
        async def json(self):
            return {"origin_url": "https://therecordbase.com", "plan": "enterprise", "application_id": "app-enterprise-1"}

    result = asyncio.run(server.create_checkout(FakeRequest()))

    assert result["session_id"] == "cs_enterprise"
    assert captured["line_items"][0]["price"] == "price_enterprise"
    assert captured["metadata"]["plan"] == "enterprise"
    assert captured["metadata"]["price_id"] == "price_enterprise"
    assert captured["metadata"]["enterprise_application_id"] == "app-enterprise-1"
    assert captured["metadata"]["enterprise_seat_count"] == "12"
    assert captured["metadata"]["enterprise_extra_seats"] == "2"
    assert len(captured["line_items"]) == 2
    assert captured["line_items"][1]["quantity"] == 2
    assert captured["line_items"][1]["price_data"]["unit_amount"] == 200
    assert "subscription_data" not in captured
    assert captured["allow_promotion_codes"] is True
    assert server.db.payment_transactions.docs[0]["plan"] == "enterprise"


def test_create_checkout_supports_growth_plan(monkeypatch):
    class InsertCollection:
        def __init__(self):
            self.docs = []

        async def insert_one(self, doc):
            self.docs.append(dict(doc))
            return SimpleNamespace(inserted_id=doc.get("id"))

    class FakeSession:
        def __init__(self, url="https://stripe.test/session", session_id="cs_growth"):
            self.url = url
            self.id = session_id

    captured = {}

    async def fake_current_user(_request):
        return {
            "_id": "user-1",
            "email": "growth@example.com",
            "plan": "artist",
            "trial_offer_status": None,
            "trial_offer_plan": None,
            "trial_offer_expires_at": None,
        }

    async def fake_get_active_paid_subscription(_user):
        return None

    def fake_get_paid_plan_config(plan):
        assert plan == "growth"
        return {"price_id": "price_growth", "display_name": "Growth"}

    def fake_create_checkout_session(**kwargs):
        captured.update(kwargs)
        return FakeSession()

    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "get_active_paid_subscription", fake_get_active_paid_subscription)
    monkeypatch.setattr(server, "get_paid_plan_config", fake_get_paid_plan_config)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "test-key")
    monkeypatch.setattr(server.stripe.checkout.Session, "create", fake_create_checkout_session)
    monkeypatch.setattr(server, "db", SimpleNamespace(payment_transactions=InsertCollection(), affiliate_pages=SimpleNamespace(find_one=lambda *args, **kwargs: None)))

    class FakeRequest:
        async def json(self):
            return {"origin_url": "https://therecordbase.com", "plan": "growth"}

    result = asyncio.run(server.create_checkout(FakeRequest()))

    assert result["session_id"] == "cs_growth"
    assert captured["metadata"]["plan"] == "growth"
    assert captured["metadata"]["price_id"] == "price_growth"
    assert captured["line_items"][0]["price"] == "price_growth"
    assert server.db.payment_transactions.docs[0]["plan"] == "growth"


def test_create_artist_site_checkout_uses_one_time_payment(monkeypatch):
    class InsertCollection:
        def __init__(self):
            self.docs = []

        async def insert_one(self, doc):
            self.docs.append(dict(doc))
            return SimpleNamespace(inserted_id=doc.get("id"))

    class UpdateCollection:
        def __init__(self):
            self.docs = []

        async def find_one(self, query, projection=None):
            return None

        async def update_one(self, query, update, upsert=False):
            self.docs.append((query, update, upsert))
            return SimpleNamespace(matched_count=1, modified_count=1)

    class FakeSession:
        def __init__(self, url="https://stripe.test/session", session_id="cs_artist_site"):
            self.url = url
            self.id = session_id

    captured = {}

    async def fake_current_user(_request):
        return {
            "_id": "user-artist-1",
            "email": "artist@example.com",
            "plan": "artist",
            "role": "artist",
            "artist_name": "Artist Name",
        }

    async def fake_load_artist_site_for_user(user):
        assert user["email"] == "artist@example.com"
        return {
            "id": "site-artist-1",
            "slug": "artistname",
            "artist_name": "Artist Name",
            "payment_status": "unpaid",
        }

    def fake_create_checkout_session(**kwargs):
        captured.update(kwargs)
        return FakeSession()

    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "load_artist_site_for_user", fake_load_artist_site_for_user)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "test-key")
    monkeypatch.setattr(server.stripe.checkout.Session, "create", fake_create_checkout_session)
    monkeypatch.setattr(server, "db", SimpleNamespace(payment_transactions=InsertCollection(), artist_sites=UpdateCollection()))

    class FakeRequest:
        async def json(self):
            return {"origin_url": "https://therecordbase.com", "site_slug": "artistname"}

    result = asyncio.run(server.create_artist_site_checkout(FakeRequest()))

    assert result["session_id"] == "cs_artist_site"
    assert captured["mode"] == "payment"
    assert captured["line_items"][0]["price_data"]["unit_amount"] == 100
    assert captured["metadata"]["purpose"] == "artist_site_purchase"
    assert captured["metadata"]["artist_site_slug"] == "artistname"
    assert server.db.payment_transactions.docs[0]["purpose"] == "artist_site_purchase"


def test_artist_site_editor_requires_payment(monkeypatch):
    async def fake_current_user(_request):
        return {
            "_id": "user-artist-1",
            "email": "artist@example.com",
            "plan": "artist",
            "role": "artist",
            "artist_name": "Artist Name",
        }

    async def fake_load_artist_site_for_user(user):
        assert user["email"] == "artist@example.com"
        return {
            "id": "site-artist-1",
            "slug": "artistname",
            "artist_name": "Artist Name",
            "payment_status": "unpaid",
        }

    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "load_artist_site_for_user", fake_load_artist_site_for_user)

    class FakeRequest:
        pass

    with pytest.raises(server.HTTPException) as exc:
        asyncio.run(server.get_my_artist_site(FakeRequest()))

    assert exc.value.status_code == 402


def test_create_priority_release_checkout_uses_one_time_payment(monkeypatch):
    class InsertCollection:
        def __init__(self):
            self.docs = []

        async def insert_one(self, doc):
            self.docs.append(dict(doc))
            return SimpleNamespace(inserted_id=doc.get("id"))

    class UpdateCollection:
        def __init__(self):
            self.docs = []

        async def find_one(self, query, projection=None):
            return {
                "id": "release-priority-1",
                "title": "Priority Release",
                "distribution_mode": "video",
                "primary_artists": ["Artist One"],
                "admin_priority": "normal",
                "priority_release_payment_status": "unpaid",
                "user_id": "user-1",
            }

        async def update_one(self, query, update, upsert=False):
            self.docs.append((query, update, upsert))
            return SimpleNamespace(matched_count=1, modified_count=1)

    class FakeSession:
        def __init__(self, url="https://stripe.test/session", session_id="cs_priority"):
            self.url = url
            self.id = session_id

    captured = {}

    async def fake_current_user(_request):
        return {
            "_id": "user-1",
            "email": "artist@example.com",
            "plan": "artist",
            "role": "artist",
            "artist_name": "Artist Name",
        }

    def fake_create_checkout_session(**kwargs):
        captured.update(kwargs)
        return FakeSession()

    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "test-key")
    monkeypatch.setattr(server.stripe.checkout.Session, "create", fake_create_checkout_session)
    monkeypatch.setattr(server, "db", SimpleNamespace(payment_transactions=InsertCollection(), releases=UpdateCollection()))

    class FakeRequest:
        async def json(self):
            return {"origin_url": "https://therecordbase.com", "release_id": "release-priority-1"}

    result = asyncio.run(server.create_priority_release_checkout(FakeRequest()))

    assert result["session_id"] == "cs_priority"
    assert result["distribution_mode"] == "video"
    assert captured["mode"] == "payment"
    assert captured["line_items"][0]["price_data"]["unit_amount"] == 100
    assert captured["metadata"]["purpose"] == "priority_release"
    assert captured["metadata"]["release_id"] == "release-priority-1"
    assert server.db.payment_transactions.docs[0]["purpose"] == "priority_release"
    assert server.db.releases.docs[0][1]["$set"]["priority_release_payment_status"] == "pending"


def test_priority_release_alert_email_uses_admin_inbox(monkeypatch):
    class PaymentTransactionsCollection:
        def __init__(self):
            self.updated = []

        async def find_one_and_update(self, query, update, return_document=None):
            return {
                "id": "tx-priority-1",
                "release_id": "release-priority-1",
                "user_email": "artist@example.com",
                "amount_total": 100,
                "currency": "usd",
                "purpose": "priority_release",
                "session_id": "cs_priority",
            }

        async def update_one(self, query, update):
            self.updated.append((query, update))
            return SimpleNamespace(matched_count=1, modified_count=1)

    class ReleasesCollection:
        async def find_one(self, query, projection=None):
            return {
                "id": "release-priority-1",
                "title": "Priority Release",
                "distribution_mode": "music",
                "primary_artists": ["Artist One"],
            }

    sent = {}

    async def fake_send_notification_email(to_email, subject, html):
        sent["to_email"] = to_email
        sent["subject"] = subject
        sent["html"] = html
        return {"sent": True}

    monkeypatch.setattr(server, "send_notification_email", fake_send_notification_email)
    monkeypatch.setattr(server, "db", SimpleNamespace(payment_transactions=PaymentTransactionsCollection(), releases=ReleasesCollection()))

    result = asyncio.run(server.send_priority_release_alert_email_for_transaction({
        "id": "tx-priority-1",
        "release_id": "release-priority-1",
        "user_email": "artist@example.com",
    }))

    assert result == {"sent": True}
    assert sent["to_email"] == "jaxon@therecordbase.com"
    assert "Priority release paid" in sent["subject"]
    assert "Priority Release" in sent["html"]


def test_enterprise_approval_sends_checkout_email(monkeypatch):
    class AppCollection:
        def __init__(self):
            self.updated = []
            self.docs = [{"id": "app-enterprise-1", "plan_type": "enterprise", "status": "pending", "user_id": "user-1", "user_email": "enterprise@example.com"}]

        async def find_one(self, query):
            for doc in self.docs:
                if all(doc.get(k) == v for k, v in query.items() if k != "_id"):
                    return doc
            return None

        async def update_one(self, query, update):
            self.updated.append((query, update))
            for doc in self.docs:
                if doc["id"] == query["id"]:
                    doc.update(update.get("$set", {}))
                    return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    class UserCollection:
        def __init__(self):
            self.updated = []

        async def update_one(self, query, update):
            self.updated.append((query, update))
            return SimpleNamespace(matched_count=1, modified_count=1)

    sent = {}

    async def fake_get_current_user(_request):
        return {"_id": "admin-1", "role": "admin"}

    async def fake_send_notification_email(*, to_email, subject, html):
        sent["to_email"] = to_email
        sent["subject"] = subject
        sent["html"] = html
        return {"ok": True}

    monkeypatch.setattr(server, "get_current_user", fake_get_current_user)
    monkeypatch.setattr(server, "send_notification_email", fake_send_notification_email)
    monkeypatch.setattr(server, "FRONTEND_URL", "https://therecordbase.com")
    monkeypatch.setattr(server, "db", SimpleNamespace(partner_applications=AppCollection(), users=UserCollection()))

    result = asyncio.run(server.approve_partner("app-enterprise-1", None))

    assert result["email_sent"] is True
    assert sent["subject"] == "Enterprise application approved - The Record Base"
    assert "Proceed to Stripe" in sent["html"]
    assert server.db.partner_applications.docs[0]["status"] == "approved_pending_payment"


def test_enterprise_demo_approval_sends_scheduling_email(monkeypatch):
    class AppCollection:
        def __init__(self):
            self.updated = []
            self.docs = [{
                "id": "app-enterprise-demo-1",
                "plan_type": "enterprise",
                "intake_type": "demo",
                "status": "pending",
                "user_email": "demo@example.com",
                "user_name": "Mennenga Records",
                "contact_name": "Jake Mennenga",
            }]

        async def find_one(self, query):
            for doc in self.docs:
                if all(doc.get(k) == v for k, v in query.items() if k != "_id"):
                    return doc
            return None

        async def update_one(self, query, update):
            self.updated.append((query, update))
            for doc in self.docs:
                if doc["id"] == query["id"]:
                    doc.update(update.get("$set", {}))
                    return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    class UserCollection:
        async def update_one(self, query, update):
            return SimpleNamespace(matched_count=1, modified_count=1)

    sent = {}

    async def fake_get_current_user(_request):
        return {"_id": "admin-1", "role": "admin"}

    async def fake_send_notification_email(*, to_email, subject, html):
        sent["to_email"] = to_email
        sent["subject"] = subject
        sent["html"] = html
        return {"ok": True}

    monkeypatch.setattr(server, "get_current_user", fake_get_current_user)
    monkeypatch.setattr(server, "send_notification_email", fake_send_notification_email)
    monkeypatch.setattr(server, "db", SimpleNamespace(partner_applications=AppCollection(), users=UserCollection()))

    result = asyncio.run(server.approve_partner("app-enterprise-demo-1", None))

    assert result["email_sent"] is True
    assert sent["subject"] == "Enterprise demo request received - The Record Base"
    assert "Proceed to Stripe" not in sent["html"]
    assert "schedule" in sent["html"].lower()
    assert server.db.partner_applications.docs[0]["status"] == "approved"


def test_active_trialing_subscription_grants_access(monkeypatch):
    user = {
        "_id": "user-1",
        "plan": "artist",
        "active_paid_plan": "manager",
        "subscription_status": "trialing",
        "subscription_current_period_end": "2026-05-02T00:00:00+00:00",
    }

    result = asyncio.run(server.get_active_paid_subscription(user))

    assert result is not None
    assert result["plan"] == "manager"
    assert result["subscription_status"] == "trialing"


def test_support_ticket_timeline_tracks_create_and_reply(monkeypatch):
    class UpdateableCollection(FakeCollection):
        async def insert_one(self, doc):
            self.docs.append(dict(doc))
            return SimpleNamespace(inserted_id=doc.get("id"))

        async def update_one(self, query, update):
            for doc in self.docs:
                if self._matches(query, doc):
                    doc.update(update.get("$set", {}))
                    return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    user = {"_id": "user-1", "role": "artist", "email": "support@example.com", "name": "Support User"}
    fake_db = SimpleNamespace(
        tickets=UpdateableCollection([]),
        ticket_messages=UpdateableCollection([]),
    )

    async def fake_current_user(_request):
        return dict(user)

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)

    create_payload = server.TicketCreate(subject="Need help", message="I need a hand", category="general")
    created = asyncio.run(server.create_ticket(create_payload, SimpleNamespace()))

    assert created["id"]
    stored_ticket = fake_db.tickets.docs[0]
    assert stored_ticket["status"] == "waiting_on_admin"
    assert stored_ticket["status_history"][0]["type"] == "created"

    reply_payload = server.TicketReplyCreate(message="Any update?")
    replied = asyncio.run(server.reply_to_ticket(created["id"], reply_payload, SimpleNamespace()))

    assert replied["status_history"][-1]["type"] == "reply"
    assert replied["status_history"][-1]["status"] == "waiting_on_admin"
    assert replied["message_count"] == 2


def test_enterprise_catalog_includes_uncapped_results_and_real_artist_groups(monkeypatch):
    class IterableCollection(FakeCollection):
        def find(self, query=None, projection=None):
            docs = self._filter_docs(query)
            if projection:
                docs = [self._project(doc, projection) for doc in docs]

            class Cursor:
                def __init__(self, rows):
                    self.rows = list(rows)

                def sort(self, field, direction):
                    reverse = direction == -1
                    self.rows.sort(key=lambda item: item.get(field) or "", reverse=reverse)
                    return self

                def __aiter__(self):
                    self._index = 0
                    return self

                async def __anext__(self):
                    if self._index >= len(self.rows):
                        raise StopAsyncIteration
                    value = self.rows[self._index]
                    self._index += 1
                    return value

            return Cursor(docs)

    user = {"_id": "enterprise-1", "role": "artist", "enterprise_access": True}
    releases = []
    for index in range(5002):
        releases.append({
            "id": f"rel-{index}",
            "user_id": "enterprise-1",
            "title": f"Release {index}",
            "created_at": f"2026-04-{(index % 28) + 1:02d}T00:00:00+00:00",
            "primary_artists": ["Boone McCord"] if index < 5001 else [],
            "assigned_artist_name": None if index < 5001 else "Late Night Choir",
            "label_name": "Label Bucket That Should Not Group",
            "tracks": [{"title": "Track"}],
        })

    fake_db = SimpleNamespace(releases=IterableCollection(releases))

    async def fake_current_user(_request):
        return dict(user)

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)

    result = asyncio.run(server.get_enterprise_catalog(SimpleNamespace()))

    assert result["total_releases"] == 5002
    assert len(result["items"]) == 5002
    artist_names = {group["artist_name"] for group in result["artist_groups"]}
    assert "Boone McCord" in artist_names
    assert "Late Night Choir" in artist_names
    assert "Label Bucket That Should Not Group" not in artist_names


def test_mark_release_distributed_succeeds_when_post_actions_fail(monkeypatch):
    class UpdateableCollection(FakeCollection):
        async def find_one(self, query, projection=None):
            for doc in self.docs:
                if self._matches(query, doc):
                    return self._project(doc, projection) if projection else dict(doc)
            return None

        async def update_one(self, query, update):
            for doc in self.docs:
                if self._matches(query, doc):
                    doc.update(update.get("$set", {}))
                    return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    fake_db = SimpleNamespace(
        releases=UpdateableCollection([
            {
                "id": "release-1",
                "title": "Export Test",
                "status": "approved",
                "moderation_status": "CLEARED",
                "is_exported": False,
                "user_id": "not-an-object-id",
            }
        ]),
        users=UpdateableCollection([]),
    )

    async def fake_current_user(_request):
        return {"_id": "admin-1", "role": "admin", "email": "admin@example.com", "name": "Admin"}

    async def fake_log_activity_event(**_kwargs):
        return None

    async def fake_log_audit_event(**_kwargs):
        return None

    async def fake_attempt_spotify(_release):
        raise RuntimeError("spotify downstream unavailable")

    async def fake_notify_live(_release):
        raise RuntimeError("email downstream unavailable")

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "log_activity_event", fake_log_activity_event)
    monkeypatch.setattr(server, "log_audit_event", fake_log_audit_event)
    monkeypatch.setattr(server, "attempt_spotify_presaves_for_release", fake_attempt_spotify)
    monkeypatch.setattr(server, "notify_pre_save_signups_release_live", fake_notify_live)

    result = asyncio.run(
        server.mark_release_distributed(
            "release-1",
            server.MarkDistributedRequest(upc="123456789012", isrc="USABC2400001"),
            SimpleNamespace(),
        )
    )

    assert result["message"] == "Release marked as distributed"
    assert len(result["warnings"]) == 2
    updated_release = fake_db.releases.docs[0]
    assert updated_release["status"] == "distributed"
    assert updated_release["is_exported"] is True
    assert updated_release["upc"] == "123456789012"
    assert updated_release["isrc"] == "USABC2400001"


def test_queue_release_manual_override_moves_approved_release(monkeypatch):
    class UpdateableCollection(FakeCollection):
        async def find_one(self, query, projection=None):
            for doc in self.docs:
                if self._matches(query, doc):
                    return self._project(doc, projection) if projection else dict(doc)
            return None

        async def update_one(self, query, update):
            for doc in self.docs:
                if self._matches(query, doc):
                    doc.update(update.get("$set", {}))
                    return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    fake_db = SimpleNamespace(
        releases=UpdateableCollection([
            {
                "id": "release-manual-queue",
                "title": "Manual Queue Test",
                "status": "approved",
                "moderation_status": "PROCESSING",
                "is_exported": False,
            }
        ]),
    )

    async def fake_current_user(_request):
        return {"_id": "admin-1", "role": "admin", "email": "admin@example.com", "name": "Admin"}

    async def fake_log_activity_event(**_kwargs):
        return None

    async def fake_log_audit_event(**_kwargs):
        return None

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "log_activity_event", fake_log_activity_event)
    monkeypatch.setattr(server, "log_audit_event", fake_log_audit_event)

    result = asyncio.run(server.queue_release_manual_override("release-manual-queue", SimpleNamespace()))

    assert result["message"] == "Release moved to the Manual Override Queue"
    updated_release = fake_db.releases.docs[0]
    assert updated_release["status"] == "manual_override_queue"
    assert updated_release["manual_override_reason"] == "entered_manually"
    assert updated_release["is_exported"] is False


def test_manual_override_distribution_requires_all_codes(monkeypatch):
    class UpdateableCollection(FakeCollection):
        async def find_one(self, query, projection=None):
            for doc in self.docs:
                if self._matches(query, doc):
                    return self._project(doc, projection) if projection else dict(doc)
            return None

    fake_db = SimpleNamespace(
        releases=UpdateableCollection([
            {
                "id": "release-manual-codes",
                "title": "Manual Code Test",
                "status": "manual_override_queue",
                "moderation_status": "PROCESSING",
                "is_exported": False,
                "tracks": [
                    {"track_number": 1, "title": "One"},
                    {"track_number": 2, "title": "Two"},
                ],
            }
        ]),
        users=UpdateableCollection([]),
    )

    async def fake_current_user(_request):
        return {"_id": "admin-1", "role": "admin", "email": "admin@example.com", "name": "Admin"}

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(
            server.mark_release_distributed(
                "release-manual-codes",
                server.MarkDistributedRequest(
                    upc="123456789012",
                    manual_override=True,
                    force=True,
                    tracks=[server.AdminReleaseCodesTrackUpdate(track_number=1, isrc="USABC2400001")],
                ),
                SimpleNamespace(),
            )
        )

    assert exc_info.value.status_code == 400
    assert "Track 2 ISRC" in exc_info.value.detail["missing_codes"]


def test_mark_release_distributed_preserves_existing_codes_when_form_is_blank(monkeypatch):
    class UpdateableCollection(FakeCollection):
        async def find_one(self, query, projection=None):
            for doc in self.docs:
                if self._matches(query, doc):
                    return self._project(doc, projection) if projection else dict(doc)
            return None

        async def update_one(self, query, update):
            for doc in self.docs:
                if self._matches(query, doc):
                    doc.update(update.get("$set", {}))
                    return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    fake_db = SimpleNamespace(
        releases=UpdateableCollection([
            {
                "id": "release-keep-codes",
                "title": "Keep Codes Test",
                "status": "approved",
                "moderation_status": "CLEARED",
                "is_exported": False,
                "upc": "123456789012",
                "isrc": "USABC2400001",
                "user_id": "not-an-object-id",
            }
        ]),
        users=UpdateableCollection([]),
    )

    async def fake_current_user(_request):
        return {"_id": "admin-1", "role": "admin", "email": "admin@example.com", "name": "Admin"}

    async def fake_log_activity_event(**_kwargs):
        return None

    async def fake_log_audit_event(**_kwargs):
        return None

    async def fake_attempt_spotify(_release):
        return {"configured": False, "album_found": False, "saved_count": 0}

    async def fake_notify_live(_release):
        return 0

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "log_activity_event", fake_log_activity_event)
    monkeypatch.setattr(server, "log_audit_event", fake_log_audit_event)
    monkeypatch.setattr(server, "attempt_spotify_presaves_for_release", fake_attempt_spotify)
    monkeypatch.setattr(server, "notify_pre_save_signups_release_live", fake_notify_live)

    result = asyncio.run(
        server.mark_release_distributed(
            "release-keep-codes",
            server.MarkDistributedRequest(),
            SimpleNamespace(),
        )
    )

    assert result["message"] == "Release marked as distributed"
    updated_release = fake_db.releases.docs[0]
    assert updated_release["upc"] == "123456789012"
    assert updated_release["isrc"] == "USABC2400001"


def test_mark_release_distributed_allows_force_override(monkeypatch):
    class UpdateableCollection(FakeCollection):
        async def find_one(self, query, projection=None):
            for doc in self.docs:
                if self._matches(query, doc):
                    return self._project(doc, projection) if projection else dict(doc)
            return None

        async def update_one(self, query, update):
            for doc in self.docs:
                if self._matches(query, doc):
                    doc.update(update.get("$set", {}))
                    return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    fake_db = SimpleNamespace(
        releases=UpdateableCollection([
            {
                "id": "release-override-1",
                "title": "Override Test",
                "status": "approved",
                "moderation_status": "PROCESSING",
                "is_exported": False,
                "user_id": "not-an-object-id",
            }
        ]),
        users=UpdateableCollection([]),
    )

    async def fake_current_user(_request):
        return {"_id": "admin-1", "role": "admin", "email": "admin@example.com", "name": "Admin"}

    async def fake_log_activity_event(**_kwargs):
        return None

    async def fake_log_audit_event(**_kwargs):
        return None

    async def fake_attempt_spotify(_release):
        return {"configured": False, "album_found": False, "saved_count": 0}

    async def fake_notify_live(_release):
        return 0

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "log_activity_event", fake_log_activity_event)
    monkeypatch.setattr(server, "log_audit_event", fake_log_audit_event)
    monkeypatch.setattr(server, "attempt_spotify_presaves_for_release", fake_attempt_spotify)
    monkeypatch.setattr(server, "notify_pre_save_signups_release_live", fake_notify_live)

    result = asyncio.run(
        server.mark_release_distributed(
            "release-override-1",
            server.MarkDistributedRequest(force=True),
            SimpleNamespace(),
        )
    )

    assert result["override_used"] is True
    updated_release = fake_db.releases.docs[0]
    assert updated_release["status"] == "distributed"
    assert updated_release["distribution_override"] is True
    assert updated_release["distribution_override_by"] == "admin-1"


def test_dismiss_trial_offer_records_dismissal_without_hiding_it(monkeypatch):
    class UpdateableCollection(FakeCollection):
        async def update_one(self, query, update):
            for doc in self.docs:
                if all(str(doc.get(key)) == str(value) for key, value in query.items()):
                    doc.update(update.get("$set", {}))
                    return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    user = {
        "_id": "user-1",
        "trial_offer_status": "preselected",
        "trial_offer_plan": "label",
        "trial_offer_expires_at": "2026-05-02T00:00:00+00:00",
    }
    fake_db = SimpleNamespace(users=UpdateableCollection([user]))

    async def fake_current_user(_request):
        return dict(user)

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)

    today = datetime.now(timezone.utc).date().isoformat()
    response = asyncio.run(server.dismiss_trial_offer(SimpleNamespace()))

    assert response["message"] == "Trial offer dismissed for today"
    assert fake_db.users.docs[0]["trial_offer_dismissed_for_date"] == today
    assert fake_db.users.docs[0]["trial_offer_dismissed_at"]
    assert server.get_trial_offer_state(fake_db.users.docs[0])["visible"] is True


def test_cancel_my_subscription_schedules_period_end_cancellation(monkeypatch):
    class UpdateableCollection(FakeCollection):
        async def update_one(self, query, update):
            for doc in self.docs:
                matches = all(str(doc.get(key)) == str(value) for key, value in query.items())
                if not matches:
                    continue
                doc.update(update.get("$set", {}))
                return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    user = {"_id": "user-1", "role": "artist", "plan": "manager", "active_paid_plan": "manager", "has_paid_subscription": True, "subscription_status": "active", "subscription_current_period_end": "2026-05-01T00:00:00+00:00"}
    transaction = {"id": "txn-1", "user_id": "user-1", "plan": "manager", "payment_status": "paid", "subscription_id": "sub_123", "created_at": "2026-04-20T10:00:00+00:00"}

    fake_db = SimpleNamespace(
        users=UpdateableCollection([user]),
        payment_transactions=UpdateableCollection([transaction]),
    )

    class FakeSubscription:
        status = "active"
        current_period_end = int(datetime(2026, 5, 1, tzinfo=timezone.utc).timestamp())
        canceled_at = None

    async def fake_current_user(_request):
        return dict(user)

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "test-key")
    monkeypatch.setattr(server.stripe.Subscription, "modify", lambda *args, **kwargs: FakeSubscription())

    response = asyncio.run(server.cancel_my_subscription(server.CancelMySubscriptionRequest(reason="No longer needed"), SimpleNamespace()))

    assert response["message"] == "Subscription set to cancel at period end"
    assert response["previous_plan"] == "manager"
    assert fake_db.users.docs[0]["subscription_status"] == "canceling"
    assert fake_db.users.docs[0]["subscription_cancel_at_period_end"] is True
    assert fake_db.payment_transactions.docs[0]["subscription_status"] == "canceling"


def test_cancel_my_subscription_uses_billing_owner_for_team_accounts(monkeypatch):
    class UpdateableCollection(FakeCollection):
        async def find_one(self, query, projection=None):
            for doc in self.docs:
                if all(str(doc.get(key)) == str(value) for key, value in query.items()):
                    return dict(doc)
            return None

        async def update_one(self, query, update):
            for doc in self.docs:
                matches = all(str(doc.get(key)) == str(value) for key, value in query.items())
                if not matches:
                    continue
                doc.update(update.get("$set", {}))
                return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    seat_user = {
        "_id": "seat-1",
        "role": "label_manager",
        "plan": "artist",
        "team_id": "owner-1",
        "team_access_enabled": True,
    }
    owner_user = {
        "_id": "owner-1",
        "role": "label_owner",
        "plan": "label",
        "active_paid_plan": "label",
        "has_paid_subscription": True,
        "subscription_status": "active",
        "subscription_current_period_end": "2026-05-01T00:00:00+00:00",
    }
    transaction = {
        "id": "txn-owner-1",
        "user_id": "owner-1",
        "plan": "label",
        "payment_status": "paid",
        "subscription_id": "sub_owner_123",
        "created_at": "2026-04-20T10:00:00+00:00",
    }

    fake_db = SimpleNamespace(
        users=UpdateableCollection([seat_user, owner_user]),
        payment_transactions=UpdateableCollection([transaction]),
    )

    class FakeSubscription:
        status = "active"
        current_period_end = int(datetime(2026, 5, 1, tzinfo=timezone.utc).timestamp())
        canceled_at = None

    async def fake_current_user(_request):
        return dict(seat_user)

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "test-key")
    monkeypatch.setattr(server.stripe.Subscription, "modify", lambda *args, **kwargs: FakeSubscription())

    response = asyncio.run(server.cancel_my_subscription(server.CancelMySubscriptionRequest(reason="No longer needed"), SimpleNamespace()))

    assert response["message"] == "Subscription set to cancel at period end"
    assert fake_db.users.docs[1]["subscription_status"] == "canceling"
    assert fake_db.users.docs[1]["subscription_cancel_at_period_end"] is True
    assert fake_db.payment_transactions.docs[0]["subscription_status"] == "canceling"


def test_cancel_my_subscription_falls_back_to_paid_transaction_subscription_id(monkeypatch):
    class UpdateableCollection(FakeCollection):
        async def update_one(self, query, update):
            for doc in self.docs:
                matches = all(str(doc.get(key)) == str(value) for key, value in query.items())
                if not matches:
                    continue
                doc.update(update.get("$set", {}))
                return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    user = {
        "_id": "user-1",
        "role": "artist",
        "plan": "growth",
        "active_paid_plan": "growth",
        "has_paid_subscription": True,
        "subscription_status": "active",
        "subscription_current_period_end": "2026-05-01T00:00:00+00:00",
        "subscription_id": None,
        "subscription_session_id": None,
    }
    transaction = {
        "id": "txn-1",
        "user_id": "user-1",
        "plan": "growth",
        "payment_status": "paid",
        "subscription_id": "sub_from_txn",
        "session_id": "cs_from_txn",
        "created_at": "2026-04-20T10:00:00+00:00",
    }

    fake_db = SimpleNamespace(
        users=UpdateableCollection([user]),
        payment_transactions=UpdateableCollection([transaction]),
    )

    class FakeSubscription:
        status = "active"
        current_period_end = int(datetime(2026, 5, 1, tzinfo=timezone.utc).timestamp())
        canceled_at = None

    captured = {}

    async def fake_current_user(_request):
        return dict(user)

    def fake_modify(subscription_id, **kwargs):
        captured["subscription_id"] = subscription_id
        captured["cancel_at_period_end"] = kwargs.get("cancel_at_period_end")
        return FakeSubscription()

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "test-key")
    monkeypatch.setattr(server.stripe.Subscription, "modify", fake_modify)

    response = asyncio.run(server.cancel_my_subscription(server.CancelMySubscriptionRequest(reason="Need a downgrade"), SimpleNamespace()))

    assert response["message"] == "Subscription set to cancel at period end"
    assert captured["subscription_id"] == "sub_from_txn"
    assert captured["cancel_at_period_end"] is True
    assert fake_db.users.docs[0]["subscription_status"] == "canceling"
    assert fake_db.payment_transactions.docs[0]["subscription_status"] == "canceling"


def test_cancel_my_subscription_resolves_subscription_from_session_only_dict_payload(monkeypatch):
    class UpdateableCollection(FakeCollection):
        async def update_one(self, query, update):
            for doc in self.docs:
                matches = all(str(doc.get(key)) == str(value) for key, value in query.items())
                if not matches:
                    continue
                doc.update(update.get("$set", {}))
                return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    user = {
        "_id": "user-1",
        "role": "artist",
        "plan": "growth",
        "active_paid_plan": "growth",
        "has_paid_subscription": True,
        "subscription_status": "active",
        "subscription_current_period_end": "2026-05-01T00:00:00+00:00",
        "subscription_id": None,
        "subscription_session_id": "cs_only_123",
    }
    transaction = {
        "id": "txn-1",
        "user_id": "user-1",
        "plan": "growth",
        "payment_status": "paid",
        "subscription_id": None,
        "session_id": "cs_only_123",
        "created_at": "2026-04-20T10:00:00+00:00",
    }

    fake_db = SimpleNamespace(
        users=UpdateableCollection([user]),
        payment_transactions=UpdateableCollection([transaction]),
    )

    captured = {}

    async def fake_current_user(_request):
        return dict(user)

    def fake_session_retrieve(session_id, expand=None):
        assert session_id == "cs_only_123"
        return {"id": session_id, "subscription": {"id": "sub_from_session"}}

    def fake_modify(subscription_id, **kwargs):
        captured["subscription_id"] = subscription_id
        captured["cancel_at_period_end"] = kwargs.get("cancel_at_period_end")
        return {
            "id": subscription_id,
            "status": "active",
            "current_period_end": int(datetime(2026, 5, 1, tzinfo=timezone.utc).timestamp()),
            "canceled_at": None,
        }

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "test-key")
    monkeypatch.setattr(server.stripe.checkout.Session, "retrieve", fake_session_retrieve)
    monkeypatch.setattr(server.stripe.Subscription, "modify", fake_modify)

    response = asyncio.run(server.cancel_my_subscription(server.CancelMySubscriptionRequest(reason="Need to stop for now"), SimpleNamespace()))

    assert response["message"] == "Subscription set to cancel at period end"
    assert captured["subscription_id"] == "sub_from_session"
    assert captured["cancel_at_period_end"] is True
    assert fake_db.users.docs[0]["subscription_status"] == "canceling"


def test_get_active_paid_subscription_matches_object_id_transaction_user_ids(monkeypatch):
    owner_id = server.ObjectId("0123456789abcdef01234567")
    user = {
        "_id": owner_id,
        "role": "artist",
        "plan": "growth",
        "active_paid_plan": "growth",
        "has_paid_subscription": True,
        "subscription_status": "active",
        "subscription_current_period_end": "2026-05-01T00:00:00+00:00",
        "subscription_id": None,
        "subscription_session_id": None,
    }
    transaction = {
        "id": "txn-1",
        "user_id": owner_id,
        "plan": "growth",
        "payment_status": "paid",
        "subscription_id": "sub_objid_user",
        "session_id": "cs_objid_user",
        "created_at": "2026-04-20T10:00:00+00:00",
    }

    fake_db = SimpleNamespace(
        payment_transactions=FakeCollection([transaction]),
    )

    monkeypatch.setattr(server, "db", fake_db)

    result = asyncio.run(server.get_active_paid_subscription(user))

    assert result is not None
    assert result["plan"] == "growth"
    assert result["subscription_id"] == "sub_objid_user"
    assert result["session_id"] == "cs_objid_user"


def test_resolve_billing_subscription_reference_uses_checkout_session_id_fallback(monkeypatch):
    user = {
        "_id": "user-1",
        "role": "artist",
        "plan": "growth",
        "active_paid_plan": "growth",
        "has_paid_subscription": True,
        "subscription_status": "active",
    }
    transaction = {
        "id": "txn-1",
        "user_id": "user-1",
        "plan": "growth",
        "payment_status": "paid",
        "subscription_id": None,
        "session_id": None,
        "checkout_session_id": "cs_checkout_only",
        "created_at": "2026-04-20T10:00:00+00:00",
    }

    fake_db = SimpleNamespace(
        payment_transactions=FakeCollection([transaction]),
    )

    async def fake_session_lookup(session_id):
        assert session_id == "cs_checkout_only"
        return "sub_checkout_only"

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_checkout_session_subscription_id", fake_session_lookup)

    subscription_id, resolved_session_id, resolved_txn = asyncio.run(
        server.resolve_billing_subscription_reference(user, {"plan": "growth"})
    )

    assert subscription_id == "sub_checkout_only"
    assert resolved_session_id == "cs_checkout_only"
    assert resolved_txn["id"] == "txn-1"


def test_change_my_subscription_updates_existing_stripe_subscription(monkeypatch):
    class UpdateableCollection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]

        async def find_one(self, query, projection=None):
            for doc in self.docs:
                matches = all(str(doc.get(key)) == str(value) for key, value in query.items())
                if matches:
                    return dict(doc)
            return None

        async def update_one(self, query, update):
            for doc in self.docs:
                matches = all(str(doc.get(key)) == str(value) for key, value in query.items())
                if not matches:
                    continue
                doc.update(update.get("$set", {}))
                return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    user = {
        "_id": "user-1",
        "role": "artist",
        "plan": "growth",
        "active_paid_plan": "growth",
        "has_paid_subscription": True,
        "subscription_status": "active",
        "subscription_current_period_end": "2026-05-01T00:00:00+00:00",
    }
    transaction = {
        "id": "txn-1",
        "user_id": "user-1",
        "plan": "growth",
        "payment_status": "paid",
        "subscription_status": "active",
        "subscription_id": "sub_123",
        "session_id": "sess_123",
        "created_at": "2026-04-20T10:00:00+00:00",
    }

    fake_db = SimpleNamespace(
        users=UpdateableCollection([user]),
        payment_transactions=UpdateableCollection([transaction]),
    )
    captured = {}

    async def fake_current_user(_request):
        return dict(user)

    async def fake_active_subscription(_user):
        return {
            "plan": "growth",
            "subscription_id": "sub_123",
            "session_id": "sess_123",
            "payment_status": "paid",
            "subscription_status": "active",
        }

    def fake_retrieve(subscription_id, expand=None):
        assert subscription_id == "sub_123"
        return SimpleNamespace(
            status="active",
            cancel_at_period_end=False,
            current_period_end=int(datetime(2026, 5, 1, tzinfo=timezone.utc).timestamp()),
            canceled_at=None,
            items=SimpleNamespace(data=[SimpleNamespace(id="si_123", price=SimpleNamespace(id="price_old"))]),
        )

    def fake_modify(subscription_id, **kwargs):
        captured["subscription_id"] = subscription_id
        captured["kwargs"] = kwargs
        return SimpleNamespace(
            status="active",
            cancel_at_period_end=False,
            current_period_end=int(datetime(2026, 5, 1, tzinfo=timezone.utc).timestamp()),
            canceled_at=None,
        )

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "get_active_paid_subscription", fake_active_subscription)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "test-key")
    monkeypatch.setattr(server.stripe.Subscription, "retrieve", fake_retrieve)
    monkeypatch.setattr(server.stripe.Subscription, "modify", fake_modify)

    response = asyncio.run(server.change_my_subscription(server.ChangeMySubscriptionPlanRequest(plan="label"), SimpleNamespace()))

    assert response["message"] == "Subscription plan updated"
    assert response["previous_plan"] == "growth"
    assert response["plan"] == "label"
    assert captured["subscription_id"] == "sub_123"
    assert captured["kwargs"]["items"][0]["price"] == server.get_paid_plan_config("label")["price_id"]
    assert fake_db.users.docs[0]["plan"] == "label"
    assert fake_db.users.docs[0]["active_paid_plan"] == "label"
    assert fake_db.payment_transactions.docs[0]["plan"] == "label"
    assert fake_db.payment_transactions.docs[0]["subscription_status"] == "active"


def test_change_my_subscription_handles_dict_style_stripe_subscription_items(monkeypatch):
    class UpdateableCollection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]

        async def find_one(self, query, projection=None):
            for doc in self.docs:
                matches = all(str(doc.get(key)) == str(value) for key, value in query.items())
                if matches:
                    return dict(doc)
            return None

        async def update_one(self, query, update):
            for doc in self.docs:
                matches = all(str(doc.get(key)) == str(value) for key, value in query.items())
                if not matches:
                    continue
                doc.update(update.get("$set", {}))
                return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    user = {
        "_id": "user-1",
        "role": "artist",
        "plan": "growth",
        "active_paid_plan": "growth",
        "has_paid_subscription": True,
        "subscription_status": "active",
        "subscription_current_period_end": "2026-05-01T00:00:00+00:00",
    }
    transaction = {
        "id": "txn-1",
        "user_id": "user-1",
        "plan": "growth",
        "payment_status": "paid",
        "subscription_status": "active",
        "subscription_id": "sub_123",
        "session_id": "sess_123",
        "created_at": "2026-04-20T10:00:00+00:00",
    }

    fake_db = SimpleNamespace(
        users=UpdateableCollection([user]),
        payment_transactions=UpdateableCollection([transaction]),
    )
    captured = {}

    async def fake_current_user(_request):
        return dict(user)

    async def fake_active_subscription(_user):
        return {
            "plan": "growth",
            "subscription_id": "sub_123",
            "session_id": "sess_123",
            "payment_status": "paid",
            "subscription_status": "active",
        }

    def fake_retrieve(subscription_id, expand=None):
        assert subscription_id == "sub_123"
        return {
            "id": "sub_123",
            "status": "active",
            "cancel_at_period_end": False,
            "current_period_end": int(datetime(2026, 5, 1, tzinfo=timezone.utc).timestamp()),
            "items": {
                "data": [
                    {"id": "si_123", "price": {"id": "price_old", "recurring": {"interval": "year"}}},
                ],
            },
        }

    def fake_modify(subscription_id, **kwargs):
        captured["subscription_id"] = subscription_id
        captured["kwargs"] = kwargs
        return {
            "id": subscription_id,
            "status": "active",
            "cancel_at_period_end": False,
            "current_period_end": int(datetime(2026, 5, 1, tzinfo=timezone.utc).timestamp()),
            "canceled_at": None,
        }

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "get_active_paid_subscription", fake_active_subscription)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "test-key")
    monkeypatch.setattr(server.stripe.Subscription, "retrieve", fake_retrieve)
    monkeypatch.setattr(server.stripe.Subscription, "modify", fake_modify)

    response = asyncio.run(server.change_my_subscription(server.ChangeMySubscriptionPlanRequest(plan="label"), SimpleNamespace()))

    assert response["message"] == "Subscription plan updated"
    assert captured["subscription_id"] == "sub_123"
    assert captured["kwargs"]["items"][0]["id"] == "si_123"
    assert captured["kwargs"]["items"][0]["price"] == server.get_paid_plan_config("label")["price_id"]


def test_dashboard_stats_treat_distributed_releases_as_live_and_count_stream_history(monkeypatch):
    class FakeStatsCollection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]

        def _matches(self, query, doc):
            for key, value in query.items():
                doc_value = doc.get(key)
                if isinstance(value, dict) and "$in" in value:
                    if not any(str(doc_value) == str(candidate) for candidate in value["$in"]):
                        return False
                    continue
                if str(doc_value) != str(value):
                    return False
            return True

        async def count_documents(self, query):
            return sum(1 for doc in self.docs if self._matches(query, doc))

        def aggregate(self, pipeline):
            match_stage = next((stage.get("$match") for stage in pipeline if "$match" in stage), {})
            matched_docs = [doc for doc in self.docs if self._matches(match_stage, doc)]
            total_streams = sum(int(doc.get("streams", 0) or 0) for doc in matched_docs)
            total_revenue = sum(float(doc.get("revenue", 0) or 0) for doc in matched_docs)
            return FakeCursor([{"total_streams": total_streams, "total_revenue": total_revenue}])

    class FakeHistoryCollection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]

        def find(self, *args, **kwargs):
            return FakeCursor(self.docs)

    class FakeCountCollection:
        async def count_documents(self, *_args, **_kwargs):
            return 0

    fake_db = SimpleNamespace(
        releases=FakeStatsCollection([
            {"id": "release-1", "status": "distributed", "streams": 0, "revenue": 0},
            {"id": "release-2", "status": "approved", "streams": 0, "revenue": 0},
            {"id": "release-3", "status": "pending", "streams": 0, "revenue": 0},
            {"id": "release-4", "status": "owner_review", "streams": 0, "revenue": 0},
        ]),
        transaction_history=FakeHistoryCollection([
            {"created_at": "2026-04-20T10:00:00+00:00", "amount": 12.5, "stream_count": 250, "source_platform": "spotify", "type": "actual"},
            {"created_at": "2026-04-21T10:00:00+00:00", "amount": 7.5, "stream_count": 150, "source_platform": "apple music", "type": "estimate", "estimated_amount": 7.5},
        ]),
        artist_profiles=FakeCountCollection(),
    )

    async def fake_current_user(_request):
        return {"_id": "user-1", "role": "label_owner", "team_id": "team-1", "wallet_balance": 0}

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "get_release_scope_query", lambda _user: {})

    response = asyncio.run(server.get_dashboard_stats(SimpleNamespace(), owned_only=True))

    assert response["approved_releases"] == 2
    assert response["pending_releases"] == 2
    assert response["total_streams"] == 400
    assert response["total_earnings"] == 20.0
    assert response["estimated_streams"] == 400


def test_store_chromaprint_catalog_entries_adds_album_summary_for_multitrack_releases(monkeypatch, tmp_path):
    track_one = tmp_path / "track-1.wav"
    track_two = tmp_path / "track-2.wav"
    track_one.write_bytes(b"track-one")
    track_two.write_bytes(b"track-two")

    release = {
        "id": "release-1",
        "title": "Album One",
        "approved_at": "2026-04-22T10:00:00+00:00",
        "primary_artists": ["Artist One"],
        "tracks": [
            {"track_number": 1, "title": "Song One", "audio_path": str(track_one), "isrc": "ISRC001"},
            {"track_number": 2, "title": "Song Two", "audio_path": str(track_two), "isrc": "ISRC002"},
        ],
    }

    class FakeCatalog:
        def __init__(self):
            self.docs = []

        async def delete_many(self, query):
            self.docs = [doc for doc in self.docs if doc.get("release_id") != query.get("release_id")]
            return SimpleNamespace(deleted_count=0)

        async def insert_many(self, docs):
            self.docs.extend(docs)
            return SimpleNamespace(inserted_ids=[doc["id"] for doc in docs])

    fake_db = SimpleNamespace(chromaprint_catalog=FakeCatalog())
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "resolve_media_binary", lambda *args, **kwargs: "/usr/bin/fpcalc")
    monkeypatch.setattr(server, "_run_fpcalc_json", lambda audio_path, *_args, **_kwargs: {
        "fingerprint": f"fp-{Path(audio_path).stem}",
        "duration": 12.0,
        "raw_fingerprint": [1, 2, 3],
        "raw": {"fingerprint": f"fp-{Path(audio_path).stem}", "duration": 12.0},
    })

    result = asyncio.run(server._store_chromaprint_catalog_entries(release))

    assert result["available"] is True
    assert result["stored"] == 3
    assert len(fake_db.chromaprint_catalog.docs) == 3
    album_entry = next(doc for doc in fake_db.chromaprint_catalog.docs if doc.get("entry_type") == "album")
    track_entries = [doc for doc in fake_db.chromaprint_catalog.docs if doc.get("entry_type") == "track"]
    assert album_entry["track_title"] == "Album One"
    assert album_entry["track_count"] == 2
    assert len(track_entries) == 2
    assert {entry["track_title"] for entry in track_entries} == {"Song One", "Song Two"}


def test_run_chromaprint_check_passes_when_no_match(monkeypatch):
    async def fake_preflight(_audio_path):
        return {"passed": True, "available": True, "reason": "Audio preflight passed."}

    class FakeCatalog:
        async def find_one(self, *args, **kwargs):
            return None

    class FakePath:
        def __init__(self, _value):
            pass

        def exists(self):
            return True

    monkeypatch.setattr(server, "run_audio_preflight_check", fake_preflight)
    monkeypatch.setattr(server, "resolve_media_binary", lambda *args, **kwargs: "/usr/bin/fpcalc")
    monkeypatch.setattr(server, "_run_fpcalc_json", lambda *args, **kwargs: {
        "fingerprint": "abc123",
        "duration": 12.0,
        "raw": {"fingerprint": "abc123", "duration": 12.0},
    })
    monkeypatch.setattr(server, "Path", FakePath)
    monkeypatch.setattr(server.db, "chromaprint_catalog", FakeCatalog(), raising=False)

    result = asyncio.run(server.run_chromaprint_check("/tmp/audio.wav"))

    assert result["passed"] is True
    assert result["reason"] == "No Chromaprint catalog match detected."


def test_run_chromaprint_check_flags_catalog_match(monkeypatch):
    async def fake_preflight(_audio_path):
        return {"passed": True, "available": True, "reason": "Audio preflight passed."}

    class FakeCatalog:
        async def find_one(self, *args, **kwargs):
            return {
                "release_id": "release-1",
                "track_id": "track-1",
                "track_title": "Blank Space",
                "artist_text": "Taylor Swift",
                "release_title": "1989",
                "status": "approved",
            }

    class FakePath:
        def __init__(self, _value):
            pass

        def exists(self):
            return True

    monkeypatch.setattr(server, "run_audio_preflight_check", fake_preflight)
    monkeypatch.setattr(server, "resolve_media_binary", lambda *args, **kwargs: "/usr/bin/fpcalc")
    monkeypatch.setattr(server, "_run_fpcalc_json", lambda *args, **kwargs: {
        "fingerprint": "abc123",
        "duration": 12.0,
        "raw": {"fingerprint": "abc123", "duration": 12.0},
    })
    monkeypatch.setattr(server, "Path", FakePath)
    monkeypatch.setattr(server.db, "chromaprint_catalog", FakeCatalog(), raising=False)

    result = asyncio.run(server.run_chromaprint_check("/tmp/audio.wav"))

    assert result["passed"] is False
    assert "Chromaprint match found" in result["reason"]


def test_run_chromaprint_check_flags_partial_catalog_match_with_timeline(monkeypatch):
    async def fake_preflight(_audio_path):
        return {"passed": True, "available": True, "reason": "Audio preflight passed."}

    class FakeCursor:
        def __init__(self, items):
            self.items = items
            self._index = 0

        def __aiter__(self):
            self._index = 0
            return self

        async def __anext__(self):
            if self._index >= len(self.items):
                raise StopAsyncIteration
            item = self.items[self._index]
            self._index += 1
            return item

        async def to_list(self, limit):
            return self.items[:limit]

    class FakeCatalog:
        async def find_one(self, *args, **kwargs):
            return None

        def find(self, *args, **kwargs):
            return FakeCursor([
                {
                    "release_id": "release-1",
                    "track_id": "track-1",
                    "track_title": "Blank Space",
                    "artist_text": "Taylor Swift",
                    "release_title": "1989",
                    "status": "approved",
                    "audio_path": "/secure/audio/release-1-track-1.mp3",
                    "raw_fingerprint": [0, 0, 1, 2, 3, 4, 5, 6, 7, 8],
                    "duration": 100.0,
                }
            ])

    monkeypatch.setattr(server, "run_audio_preflight_check", fake_preflight)
    monkeypatch.setattr(server, "resolve_media_binary", lambda *args, **kwargs: "/usr/bin/fpcalc")
    monkeypatch.setattr(server, "_run_fpcalc_json", lambda *args, **kwargs: {
        "fingerprint": "abc123",
        "duration": 6.0,
        "raw_fingerprint": [1, 2, 3, 4, 5, 6],
        "raw": {"fingerprint": "abc123", "duration": 6.0},
    })
    monkeypatch.setattr(server, "build_public_upload_url", lambda value: f"https://cdn.example.test{value}")
    monkeypatch.setattr(server.db, "chromaprint_catalog", FakeCatalog(), raising=False)

    result = asyncio.run(server.run_chromaprint_check("/tmp/audio.wav"))

    assert result["passed"] is False
    assert result["raw"]["match"]["match_type"] == "partial"
    assert result["raw"]["match"]["match_start_seconds"] == 20.0
    assert result["raw"]["match"]["match_timeline"] == "0:20 - 1:20"
    assert result["raw"]["match"]["audio_url"] == "https://cdn.example.test/secure/audio/release-1-track-1.mp3"
    assert "partial match" in result["reason"].lower()


def test_run_chromaprint_check_rebuilds_missing_raw_fingerprint_for_short_instrumental_snippet(monkeypatch):
    async def fake_preflight(_audio_path):
        return {"passed": True, "available": True, "reason": "Audio preflight passed."}

    class FakeCursor:
        def __init__(self, items):
            self.items = items
            self._index = 0

        def __aiter__(self):
            self._index = 0
            return self

        async def __anext__(self):
            if self._index >= len(self.items):
                raise StopAsyncIteration
            item = self.items[self._index]
            self._index += 1
            return item

        async def to_list(self, limit):
            return self.items[:limit]

    class FakeCatalog:
        async def find_one(self, *args, **kwargs):
            return None

        def find(self, *args, **kwargs):
            return FakeCursor([
                {
                    "release_id": "release-1",
                    "track_id": "track-1",
                    "track_title": "Instrumental Beat",
                    "artist_text": "Artist A",
                    "release_title": "Beat Pack",
                    "status": "approved",
                    "audio_path": "/catalog/track.wav",
                    "duration": 60.0,
                }
            ])

    def fake_fpcalc(audio_path, *_args, **_kwargs):
        if audio_path == "/tmp/audio.wav":
            return {
                "fingerprint": "query-fp",
                "duration": 3.0,
                "raw_fingerprint": [101, 202, 303],
                "raw": {"fingerprint": "query-fp", "duration": 3.0},
            }
        return {
            "fingerprint": "catalog-fp",
            "duration": 60.0,
            "raw_fingerprint": [50, 101, 202, 303, 60],
            "raw": {"fingerprint": "catalog-fp", "duration": 60.0},
        }

    monkeypatch.setattr(server, "run_audio_preflight_check", fake_preflight)
    monkeypatch.setattr(server, "resolve_media_binary", lambda *args, **kwargs: "/usr/bin/fpcalc")
    monkeypatch.setattr(server, "_run_fpcalc_json", fake_fpcalc)
    monkeypatch.setattr(server, "build_public_upload_url", lambda value: f"https://cdn.example.test{value}")
    monkeypatch.setattr(server.db, "chromaprint_catalog", FakeCatalog(), raising=False)

    result = asyncio.run(server.run_chromaprint_check("/tmp/audio.wav"))

    assert result["passed"] is False
    assert result["raw"]["match"]["match_type"] == "partial"
    assert result["raw"]["match"]["match_timeline"] == "0:12 - 0:48"
    assert result["raw"]["match"]["audio_url"] == "https://cdn.example.test/catalog/track.wav"


def test_run_chromaprint_check_fails_audio_preflight(monkeypatch):
    async def fake_preflight(_audio_path):
        return {"passed": False, "available": True, "reason": "Uploaded file is not a valid audio stream."}

    monkeypatch.setattr(server, "run_audio_preflight_check", fake_preflight)

    result = asyncio.run(server.run_chromaprint_check("/tmp/audio.wav"))

    assert result["passed"] is False
    assert result["available"] is True
    assert "valid audio stream" in result["reason"].lower()


def test_run_metadata_match_check_flags_spotify_isrc_match(monkeypatch):
    monkeypatch.setattr(server, "spotify_is_configured", lambda: True)
    monkeypatch.setattr(server, "apple_music_is_configured", lambda: False)

    async def fake_spotify_find_track_by_isrc(isrc):
        assert isrc == "USUG12345678"
        return {
            "id": "spotify-track-1",
            "url": "https://open.spotify.com/track/spotify-track-1",
            "name": "Blank Space",
            "artist_text": "Taylor Swift",
            "album_name": "1989",
            "isrc": isrc,
        }

    monkeypatch.setattr(server, "spotify_find_track_by_isrc", fake_spotify_find_track_by_isrc)

    result = asyncio.run(
        server.run_metadata_match_check(
            {
                "title": "Blank Space",
                "upc": "123456789012",
                "primary_artists": ["Taylor Swift"],
                "primary_artists_full": [{"name": "Taylor Swift"}],
            },
            {
                "track_number": 1,
                "title": "Blank Space",
                "isrc": "USUG12345678",
                "primary_artists": [{"name": "Taylor Swift"}],
                "featured_artists_full": [],
            },
        )
    )

    assert result["passed"] is False
    assert result["provider"] == "spotify"
    assert result["match_type"] == "isrc"
    assert "Spotify metadata match found" in result["reason"]


def test_run_metadata_match_check_matches_internal_approved_catalog(monkeypatch):
    monkeypatch.setattr(server, "spotify_is_configured", lambda: False)
    monkeypatch.setattr(server, "apple_music_is_configured", lambda: False)

    class FakeCatalog:
        async def find_one(self, query, projection=None):
            if query.get("track_isrc") == "USXX00000001":
                return {
                    "id": "internal-1",
                    "release_id": "release-1",
                    "track_id": "track-1",
                    "track_number": 1,
                    "track_title": "Independent Song",
                    "artist_text": "Independent Artist",
                    "release_title": "Independent Release",
                    "track_isrc": "USXX00000001",
                    "release_upc": "123456789012",
                    "normalized_track_title": "independent song",
                    "normalized_artist_text": "independent artist",
                    "normalized_release_title": "independent release",
                    "status": "approved",
                }
            return None

        async def find(self, *args, **kwargs):
            class _Cursor:
                async def to_list(self, limit):
                    return []

            return _Cursor()

    monkeypatch.setattr(server.db, "approved_release_catalog", FakeCatalog(), raising=False)

    result = asyncio.run(
        server.run_metadata_match_check(
            {
                "title": "Independent Song",
                "upc": "123456789012",
                "primary_artists": ["Independent Artist"],
                "primary_artists_full": [{"name": "Independent Artist"}],
            },
            {
                "track_number": 1,
                "title": "Independent Song",
                "isrc": "USXX00000001",
                "primary_artists": [{"name": "Independent Artist"}],
                "featured_artists_full": [],
            },
        )
    )

    assert result["passed"] is False
    assert result["provider"] == "internal approved catalog"
    assert result["match_type"] == "approved_catalog"
    assert "Internal approved catalog metadata match found" in result["reason"]


def test_run_metadata_match_check_passes_when_no_match(monkeypatch):
    monkeypatch.setattr(server, "spotify_is_configured", lambda: True)
    monkeypatch.setattr(server, "apple_music_is_configured", lambda: True)

    class FakeCatalog:
        async def find_one(self, *args, **kwargs):
            return None

        def find(self, *args, **kwargs):
            class _Cursor:
                async def to_list(self, limit):
                    return []

            return _Cursor()

    async def fake_spotify_find_track_by_isrc(isrc):
        return None

    async def fake_spotify_find_album_by_upc(upc):
        return None

    async def fake_spotify_search_track_by_title_artist(title, artist_text):
        return None

    async def fake_apple_find_song_by_isrc(isrc):
        return None

    async def fake_apple_find_album_by_upc(upc):
        return None

    async def fake_apple_search_song_by_title_artist(title, artist_text):
        return None

    monkeypatch.setattr(server, "spotify_find_track_by_isrc", fake_spotify_find_track_by_isrc)
    monkeypatch.setattr(server, "spotify_find_album_by_upc", fake_spotify_find_album_by_upc)
    monkeypatch.setattr(server, "spotify_search_track_by_title_artist", fake_spotify_search_track_by_title_artist)
    monkeypatch.setattr(server, "apple_music_find_song_by_isrc", fake_apple_find_song_by_isrc)
    monkeypatch.setattr(server, "apple_music_find_album_by_upc", fake_apple_find_album_by_upc)
    monkeypatch.setattr(server, "apple_music_search_song_by_title_artist", fake_apple_search_song_by_title_artist)
    monkeypatch.setattr(server.db, "approved_release_catalog", FakeCatalog(), raising=False)

    result = asyncio.run(
        server.run_metadata_match_check(
            {
                "title": "Independent Song",
                "upc": "123456789012",
                "primary_artists": ["Independent Artist"],
                "primary_artists_full": [{"name": "Independent Artist"}],
            },
            {
                "track_number": 1,
                "title": "Independent Song",
                "isrc": "USXX00000001",
                "primary_artists": [{"name": "Independent Artist"}],
                "featured_artists_full": [],
            },
        )
    )

    assert result["passed"] is True
    assert result["reason"] == "No platform metadata match detected."
    assert result["warnings"] == []


def test_run_metadata_match_check_treats_title_search_as_informational(monkeypatch):
    monkeypatch.setattr(server, "spotify_is_configured", lambda: True)
    monkeypatch.setattr(server, "apple_music_is_configured", lambda: False)

    class FakeCatalog:
        async def find_one(self, *args, **kwargs):
            return None

        def find(self, *args, **kwargs):
            class _Cursor:
                async def to_list(self, limit):
                    return []

            return _Cursor()

    async def fake_none(*args, **kwargs):
        return None

    async def fake_spotify_search_track_by_title_artist(title, artist_text):
        return {
            "name": title,
            "artist_text": artist_text,
            "album_name": "Different Release",
            "url": "https://open.spotify.com/track/title-only",
        }

    monkeypatch.setattr(server.db, "approved_release_catalog", FakeCatalog(), raising=False)
    monkeypatch.setattr(server, "spotify_find_track_by_isrc", fake_none)
    monkeypatch.setattr(server, "spotify_find_album_by_upc", fake_none)
    monkeypatch.setattr(server, "spotify_search_track_by_title_artist", fake_spotify_search_track_by_title_artist)
    monkeypatch.setattr(server, "apple_music_find_song_by_isrc", fake_none)
    monkeypatch.setattr(server, "apple_music_find_album_by_upc", fake_none)
    monkeypatch.setattr(server, "apple_music_search_song_by_title_artist", fake_none)

    result = asyncio.run(
        server.run_metadata_match_check(
            {
                "title": "Common Song Title",
                "primary_artists": ["Independent Artist"],
                "primary_artists_full": [{"name": "Independent Artist"}],
            },
            {
                "track_number": 1,
                "title": "Common Song Title",
                "primary_artists": [{"name": "Independent Artist"}],
                "featured_artists_full": [],
            },
        )
    )

    spotify_evidence = next(item for item in result["raw"]["sources_checked"] if item.get("provider") == "spotify" and item.get("status") == "possible_match")
    assert result["passed"] is True
    assert result["scan_status"] in {"auto_cleared", "needs_review"}
    assert spotify_evidence["match_type"] == "title_artist_similarity"
    assert 0.1 <= spotify_evidence["confidence"] <= 1.0


def test_run_metadata_match_check_auto_clears_with_multiple_sources(monkeypatch):
    monkeypatch.setattr(server, "spotify_is_configured", lambda: True)
    monkeypatch.setattr(server, "apple_music_is_configured", lambda: True)

    class FakeCatalog:
        async def find_one(self, *args, **kwargs):
            return None

        def find(self, *args, **kwargs):
            class _Cursor:
                async def to_list(self, limit):
                    return []

            return _Cursor()

    async def fake_none(*args, **kwargs):
        return None

    monkeypatch.setattr(server.db, "approved_release_catalog", FakeCatalog(), raising=False)
    monkeypatch.setattr(server, "spotify_find_track_by_isrc", fake_none)
    monkeypatch.setattr(server, "spotify_find_album_by_upc", fake_none)
    monkeypatch.setattr(server, "spotify_search_track_by_title_artist", fake_none)
    monkeypatch.setattr(server, "apple_music_find_song_by_isrc", fake_none)
    monkeypatch.setattr(server, "apple_music_find_album_by_upc", fake_none)
    monkeypatch.setattr(server, "apple_music_search_song_by_title_artist", fake_none)

    result = asyncio.run(
        server.run_metadata_match_check(
            {
                "title": "Independent Song",
                "upc": "123456789012",
                "primary_artists": ["Independent Artist"],
                "primary_artists_full": [{"name": "Independent Artist"}],
            },
            {
                "track_number": 1,
                "title": "Independent Song",
                "isrc": "USXX00000001",
                "primary_artists": [{"name": "Independent Artist"}],
                "featured_artists_full": [],
            },
        )
    )

    assert result["passed"] is True
    assert result["scan_status"] == "auto_cleared"
    assert result["confidence"] >= server.MODERATION_AUTO_CLEAR_CONFIDENCE_THRESHOLD
    assert len(result["sources_checked"]) >= server.MODERATION_AUTO_CLEAR_MIN_SOURCES


def test_musicbrainz_find_recording_by_isrc_uses_public_web_search(monkeypatch):
    monkeypatch.setattr(server, "WEB_EVIDENCE_ENABLED", True)

    class FakeResponse:
        status_code = 200

        def raise_for_status(self):
            return None

        def json(self):
            return {
                "recordings": [
                    {
                        "id": "musicbrainz-recording-1",
                        "title": "Blank Space",
                        "artist-credit": [
                            {
                                "name": "Taylor Swift",
                                "artist": {"name": "Taylor Swift"},
                            }
                        ],
                        "releases": [
                            {
                                "id": "musicbrainz-release-1",
                                "title": "1989",
                                "artist-credit": [
                                    {
                                        "name": "Taylor Swift",
                                        "artist": {"name": "Taylor Swift"},
                                    }
                                ],
                            }
                        ],
                    }
                ]
            }

    def fake_get(url, headers=None, timeout=None):
        assert "musicbrainz.org/ws/2/recording" in url
        assert headers["User-Agent"] == server.WEB_EVIDENCE_USER_AGENT
        assert timeout == server.WEB_EVIDENCE_TIMEOUT_SECONDS
        return FakeResponse()

    monkeypatch.setattr(server.requests, "get", fake_get)

    result = asyncio.run(server.musicbrainz_find_recording_by_isrc("USUG12345678"))

    assert result["id"] == "musicbrainz-recording-1"
    assert result["url"] == "https://musicbrainz.org/recording/musicbrainz-recording-1"
    assert result["name"] == "Blank Space"
    assert result["artist_text"] == "Taylor Swift"
    assert result["release_title"] == "1989"


def test_wikipedia_search_page_by_title_artist_returns_exact_page(monkeypatch):
    monkeypatch.setattr(server, "WEB_EVIDENCE_ENABLED", True)

    class FakeResponse:
        status_code = 200

        def raise_for_status(self):
            return None

        def json(self):
            return ["Blank Space", ["Blank Space"], ["https://en.wikipedia.org/wiki/Blank_Space"], [""]]

    def fake_get(url, headers=None, timeout=None):
        assert "wikipedia.org/w/api.php" in url
        return FakeResponse()

    monkeypatch.setattr(server.requests, "get", fake_get)

    result = asyncio.run(server.wikipedia_search_page_by_title_artist("Blank Space", "Taylor Swift"))

    assert result["name"] == "Blank Space"
    assert result["url"] == "https://en.wikipedia.org/wiki/Blank_Space"


def test_run_metadata_match_check_uses_web_evidence(monkeypatch):
    monkeypatch.setattr(server, "WEB_EVIDENCE_ENABLED", True)
    monkeypatch.setattr(server, "spotify_is_configured", lambda: False)
    monkeypatch.setattr(server, "apple_music_is_configured", lambda: False)

    class FakeCatalog:
        async def find_one(self, *args, **kwargs):
            return None

        def find(self, *args, **kwargs):
            class _Cursor:
                async def to_list(self, limit):
                    return []

            return _Cursor()

    async def fake_musicbrainz_find_recording_by_isrc(isrc):
        assert isrc == "USUG12345678"
        return {
            "id": "musicbrainz-recording-1",
            "url": "https://musicbrainz.org/recording/musicbrainz-recording-1",
            "name": "Blank Space",
            "artist_text": "Taylor Swift",
            "release_title": "1989",
        }

    async def fake_wikipedia_search_page_by_title_artist(*args, **kwargs):
        return None

    monkeypatch.setattr(server.db, "approved_release_catalog", FakeCatalog(), raising=False)
    monkeypatch.setattr(server, "musicbrainz_find_recording_by_isrc", fake_musicbrainz_find_recording_by_isrc)
    monkeypatch.setattr(server, "wikipedia_search_page_by_title_artist", fake_wikipedia_search_page_by_title_artist)

    result = asyncio.run(
        server.run_metadata_match_check(
            {
                "title": "Blank Space",
                "upc": "123456789012",
                "primary_artists": ["Taylor Swift"],
                "primary_artists_full": [{"name": "Taylor Swift"}],
            },
            {
                "track_number": 1,
                "title": "Blank Space",
                "isrc": "USUG12345678",
                "primary_artists": [{"name": "Taylor Swift"}],
                "featured_artists_full": [],
            },
        )
    )

    assert result["passed"] is False
    assert result["provider"] == "musicbrainz"
    assert result["match_type"] == "isrc"
    assert "MusicBrainz metadata match found" in result["reason"]


def test_admin_rescan_moderation_route_triggers_pipeline(monkeypatch):
    class FakeReleases:
        def __init__(self):
            self.release = {
                "id": "release-1",
                "title": "Blank Space",
                "tracks": [],
            }

        async def find_one(self, query, projection=None):
            if query.get("id") == "release-1":
                return self.release
            return None

    fake_releases = FakeReleases()
    called = {"pipeline": 0}

    async def fake_get_current_user(request):
        return {"_id": "user-1", "role": "admin"}

    def fake_require_admin_panel_access(user, section):
        return None

    async def fake_run_release_moderation_pipeline(release_id):
        called["pipeline"] += 1
        assert release_id == "release-1"

    monkeypatch.setattr(server, "get_current_user", fake_get_current_user)
    monkeypatch.setattr(server, "require_admin_panel_access", fake_require_admin_panel_access)
    monkeypatch.setattr(server, "run_release_moderation_pipeline", fake_run_release_moderation_pipeline)
    monkeypatch.setattr(server.db, "releases", fake_releases, raising=False)

    result = asyncio.run(server.rescan_release_moderation("release-1", SimpleNamespace()))

    assert called["pipeline"] == 1
    assert result["id"] == "release-1"


def test_build_release_moderation_insight_prefers_metadata_match(monkeypatch):
    release = {
        "distribution_mode": "music",
        "moderation_details": {
            "tracks": [
                {
                    "track_number": 1,
                    "title": "Blank Space",
                    "metadata_match": {
                        "passed": False,
                        "provider": "spotify",
                        "match_type": "isrc",
                        "reason": "Spotify metadata match found: \"Blank Space\" by Taylor Swift.",
                        "raw": {
                            "provider": "spotify",
                            "match": {
                                "title": "Blank Space",
                                "artist_text": "Taylor Swift",
                                "release_title": "1989",
                                "link": "https://open.spotify.com/track/spotify-track-1",
                                "score": 1.0,
                                "match_type": "isrc",
                            },
                        },
                    },
                    "audio_qc": {"passed": True},
                    "acoustid": {"passed": True},
                }
            ]
        },
    }

    insight = server.build_release_moderation_insight(release)

    assert insight["source"] == "metadata_match"
    assert insight["status"] == "matched"
    assert insight["provider"] == "spotify"
    assert insight["title"] == "Blank Space"


def test_build_release_moderation_insight_exposes_chromaprint_timeline_and_audio(monkeypatch):
    monkeypatch.setattr(server, "build_public_upload_url", lambda value: f"https://cdn.example.test{value}")

    release = {
        "distribution_mode": "music",
        "moderation_details": {
            "tracks": [
                {
                    "track_number": 1,
                    "title": "Snippet",
                    "acoustid": {
                        "passed": False,
                        "reason": "Chromaprint partial match found: \"Blank Space\" by Taylor Swift around 0:20 - 1:20.",
                        "score": 0.6,
                        "raw": {
                            "query": {"fingerprint": "abc123", "duration": 6.0},
                            "match": {
                                "track_title": "Blank Space",
                                "artist_text": "Taylor Swift",
                                "release_title": "1989",
                                "audio_path": "/secure/audio/release-1-track-1.mp3",
                                "match_type": "partial",
                                "match_hashes": 6,
                                "match_start_seconds": 20.0,
                                "match_end_seconds": 80.0,
                                "match_timeline": "0:20 - 1:20",
                                "score": 0.6,
                            },
                        },
                    },
                    "audio_qc": {"passed": True},
                }
            ]
        },
    }

    insight = server.build_release_moderation_insight(release)

    assert insight["source"] == "chromaprint"
    assert insight["status"] == "matched"
    assert insight["match_type"] == "partial"
    assert insight["match_timeline"] == "0:20 - 1:20"
    assert insight["matched_audio_url"] == "https://cdn.example.test/secure/audio/release-1-track-1.mp3"


def test_build_release_audio_scan_decision_requires_review_for_low_coverage():
    decision = server.build_release_audio_scan_decision(
        [
            {
                "audio_source_scan": {
                    "scan_status": "needs_review",
                    "confidence": 0.78,
                    "sources_checked": ["internal approved catalog"],
                    "reason": "Audio verification needs review. Confidence is 0.78.",
                }
            }
        ]
    )

    assert decision["scan_status"] == "needs_review"
    assert decision["confidence"] == 0.78
    assert "review" in decision["reason"].lower()


def test_build_release_audio_scan_decision_reports_reuse_evidence():
    decision = server.build_release_audio_scan_decision(
        [
            {
                "track_number": 1,
                "title": "Sampled Interlude",
                "audio_source_scan": {
                    "scan_status": "source_mismatch",
                    "provider": "chromaprint",
                    "match_type": "partial",
                    "evidence_type": "sample_or_reuse",
                    "confidence": 0.84,
                    "reason": "Chromaprint partial match found: \"Reference Track\" by Reference Artist around 0:20 - 1:20.",
                    "sources_checked": ["chromaprint", "internal approved catalog"],
                    "warnings": [],
                },
            }
        ]
    )

    assert decision["scan_status"] == "source_mismatch"
    assert decision["evidence"][0]["evidence_type"] == "sample_or_reuse"
    assert decision["risk_signals"][0]["provider"] == "chromaprint"
    assert decision["risk_signals"][0]["reason"].startswith("Chromaprint partial match")


def test_build_release_moderation_insight_exposes_pipeline_evidence():
    release = {
        "distribution_mode": "music",
        "moderation_details": {
            "scan_decision": {
                "scan_status": "source_mismatch",
                "reason": "Chromaprint partial match found.",
                "confidence": 0.84,
                "sources_checked": ["chromaprint", "internal approved catalog"],
                "evidence": [
                    {
                        "track_number": 1,
                        "track_title": "Sampled Interlude",
                        "scan_status": "source_mismatch",
                        "provider": "chromaprint",
                        "match_type": "partial",
                        "evidence_type": "sample_or_reuse",
                        "confidence": 0.84,
                        "reason": "Chromaprint partial match found.",
                        "sources_checked": ["chromaprint", "internal approved catalog"],
                        "warnings": [],
                    }
                ],
            },
            "tracks": [
                {
                    "track_number": 1,
                    "title": "Sampled Interlude",
                    "acoustid": {
                        "passed": False,
                        "reason": "Chromaprint partial match found.",
                        "evidence_type": "sample_or_reuse",
                        "raw": {
                            "query": {"fingerprint": "abc123", "duration": 6.0},
                            "match": {
                                "track_title": "Reference Track",
                                "artist_text": "Reference Artist",
                                "release_title": "Reference Release",
                                "audio_path": "/secure/audio/reference-track.mp3",
                                "match_type": "partial",
                                "match_timeline": "0:20 - 1:20",
                                "score": 0.84,
                            },
                        },
                    },
                    "audio_qc": {"passed": True},
                }
            ],
        },
    }

    insight = server.build_release_moderation_insight(release)

    assert insight["source"] == "pipeline"
    assert insight["status"] == "source_mismatch"
    assert insight["evidence"][0]["evidence_type"] == "sample_or_reuse"
    assert insight["evidence_label"] == "Theft / reuse evidence trail"


def test_approve_release_allows_force_override(monkeypatch):
    class FakeReleases:
        def __init__(self):
            self.docs = {
                "release-1": {
                    "id": "release-1",
                    "title": "Test Release",
                    "moderation_status": "FLAGGED",
                    "moderation_reason": "Needs manual review.",
                    "user_id": "user-1",
                }
            }
            self.updated = []

        async def find_one(self, query, projection=None):
            return self.docs.get(query.get("id"))

        async def update_one(self, query, update):
            self.updated.append((query, update))

    fake_releases = FakeReleases()
    monkeypatch.setattr(server, "db", SimpleNamespace(releases=fake_releases))

    async def fake_get_current_user(request):
        return {"_id": "admin-1", "role": "owner"}

    monkeypatch.setattr(server, "get_current_user", fake_get_current_user)
    monkeypatch.setattr(server, "require_admin_panel_access", lambda user, area: None)

    async def fake_store_internal_approved_catalog_entries(release):
        return {"available": True}

    monkeypatch.setattr(server, "_store_internal_approved_catalog_entries", fake_store_internal_approved_catalog_entries)

    async def fake_background(_release):
        return None

    monkeypatch.setattr(server, "_store_chromaprint_catalog_entries_background", fake_background)

    async def fake_get_release_owner(release):
        return None

    monkeypatch.setattr(server, "get_release_owner", fake_get_release_owner)

    result = asyncio.run(server.approve_release("release-1", SimpleNamespace(), force=True))

    assert result["message"] == "Release approved"
    assert fake_releases.updated
    assert fake_releases.updated[0][1]["$set"]["status"] == "approved"
    assert fake_releases.updated[0][1]["$set"]["approval_override"] is True
    assert fake_releases.updated[0][1]["$push"]["moderation_history"]["approval_override"] is True


def test_tonegrid_delivery_requires_cleared_edit_review(monkeypatch):
    class FakeReleases:
        async def find_one(self, query, projection=None):
            return {
                "id": query.get("id"),
                "title": "Ready But Edited",
                "status": "approved",
                "moderation_status": "CLEARED",
                "edit_pending_review": True,
                "tonegrid_release_uuid": "tg-release-1",
                "tracks": [{"track_number": 1, "title": "Track One", "audio_url": "https://example.com/audio.mp3"}],
            }

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=FakeReleases()))

    async def fake_get_current_user(request):
        return {"_id": "admin-1", "role": "owner"}

    async def fake_reclaim_release_audio_links(release):
        return release

    monkeypatch.setattr(server, "get_current_user", fake_get_current_user)
    monkeypatch.setattr(server, "require_admin_panel_access", lambda user, area: None)
    monkeypatch.setattr(server, "reclaim_release_audio_links", fake_reclaim_release_audio_links)

    with pytest.raises(server.HTTPException) as exc:
        asyncio.run(
            server.deliver_admin_release_tonegrid(
                "release-1",
                server.ToneGridDeliverRequest(dsp_slug="spotify"),
                SimpleNamespace(),
            )
        )

    assert exc.value.status_code == 400
    assert "edits must clear TRB review" in exc.value.detail


def test_tonegrid_webhook_takedown_events_do_not_complete_until_success():
    queued = server.tonegrid_status_updates_from_event({
        "type": "takedown_queued",
        "data": {"release_uuid": "tg-release-1"},
    })
    completed = server.tonegrid_status_updates_from_event({
        "type": "takedown_completed",
        "data": {"release_uuid": "tg-release-1"},
    })

    assert queued["tonegrid_status"] == "takedown_queued"
    assert queued["status"] == "takedown_requested"
    assert "takedown_completed_at" not in queued
    assert completed["tonegrid_status"] == "taken_down"
    assert completed["status"] == "takedown_completed"
    assert completed["takedown_completed_at"]


def test_tonegrid_payload_uses_absolute_asset_urls(monkeypatch):
    monkeypatch.setattr(server, "PUBLIC_API_BASE_URL", "https://therecordbase.com")
    monkeypatch.setattr(server, "TONEGRID_PUBLIC_ASSET_BASE_URL", "https://therecordbase.com")
    release = {
        "id": "release-1",
        "title": "Absolute Assets",
        "genre": "Pop",
        "release_date": "2026-07-01",
        "label_name": "The Record Base",
        "language": "en",
        "p_line": "P 2026 The Record Base",
        "c_line": "C 2026 The Record Base",
        "primary_artists": ["Artist One"],
        "artwork_url": "/uploads/artwork/release-1_artwork.jpg",
        "tracks": [
            {
                "track_number": 1,
                "title": "Track One",
                "audio_url": "/api/releases/release-1/tracks/1/audio",
            }
        ],
    }

    payload = server.build_tonegrid_release_payload(release)

    assert payload["artwork"] == "https://therecordbase.com/uploads/artwork/release-1_artwork.jpg"
    assert payload["artwork_url"] == "https://therecordbase.com/uploads/artwork/release-1_artwork.jpg"
    assert payload["cover_artwork_url"] == "https://therecordbase.com/uploads/artwork/release-1_artwork.jpg"
    assert payload["tracks"][0]["audio_url"] == "https://therecordbase.com/api/releases/release-1/tracks/1/audio"


def test_tonegrid_payload_does_not_invent_artwork_url_for_missing_local_file(monkeypatch):
    monkeypatch.setattr(server, "get_artwork_file_candidates", lambda release_id: [])
    release = {
        "id": "release-1",
        "title": "No Artwork",
        "genre": "Pop",
        "release_date": "2026-07-01",
        "label_name": "The Record Base",
        "language": "en",
        "primary_artists": ["Artist One"],
        "tracks": [{"track_number": 1, "title": "Track One", "audio_external_url": "https://cdn.example.com/audio.wav"}],
    }

    payload = server.build_tonegrid_release_payload(release)

    assert "artwork_url" not in payload
    assert "cover_url" not in payload


def test_build_export_artwork_url_uses_exact_stored_artwork_path(monkeypatch, tmp_path):
    artwork_dir = tmp_path / "uploads" / "artwork"
    artwork_dir.mkdir(parents=True)
    artwork_file = artwork_dir / "custom-cover.png"
    artwork_file.write_bytes(b"\x89PNG")

    monkeypatch.setattr(server, "PUBLIC_API_BASE_URL", "https://api.therecordbase.com")

    release = {
        "id": "release-1",
        "artwork_path": str(artwork_file),
    }

    assert server.build_export_artwork_url(release) == "https://api.therecordbase.com/uploads/artwork/custom-cover.png"


def test_build_export_artwork_url_uses_newest_candidate_when_path_missing(monkeypatch, tmp_path):
    artwork_dir = tmp_path / "uploads" / "artwork"
    artwork_dir.mkdir(parents=True)
    older_file = artwork_dir / "release-1_artwork.jpg"
    newer_file = artwork_dir / "release-1_artwork.png"
    older_file.write_bytes(b"old")
    newer_file.write_bytes(b"new")

    monkeypatch.setattr(server, "PUBLIC_API_BASE_URL", "https://api.therecordbase.com")
    monkeypatch.setattr(server, "ARTWORK_UPLOAD_DIR", artwork_dir)
    os.utime(older_file, (100, 100))
    os.utime(newer_file, (200, 200))

    assert server.build_export_artwork_url({"id": "release-1"}) == "https://api.therecordbase.com/uploads/artwork/release-1_artwork.png"


def test_tonegrid_payload_includes_imported_catalog_asset_urls():
    release = {
        "id": "release-1",
        "title": "Imported Assets",
        "genre": "Pop",
        "release_date": "2026-07-01",
        "label_name": "The Record Base",
        "language": "en",
        "primary_artists": ["Artist One"],
        "artwork_external_url": "https://cdn.toolost.example/artwork.jpg",
        "tracks": [
            {
                "track_number": 1,
                "title": "Track One",
                "audio_external_url": "https://cdn.toolost.example/audio.wav",
                "isrc": "USRC12345678",
            }
        ],
    }

    payload = server.build_tonegrid_release_payload(release)

    assert payload["artwork_url"] == "https://cdn.toolost.example/artwork.jpg"
    assert payload["tracks"][0]["audio_url"] == "https://cdn.toolost.example/audio.wav"


def test_tonegrid_payload_includes_artist_links_credits_and_writers():
    release = {
        "id": "release-1",
        "title": "People Metadata",
        "genre": "Pop",
        "release_date": "2026-07-01",
        "label_name": "The Record Base",
        "language": "en",
        "spotify_uri": "https://open.spotify.com/artist/spotify-primary",
        "apple_uri": "https://music.apple.com/us/artist/example/id123456789",
        "primary_artists": ["Artist One"],
        "primary_artists_full": [
            {
                "name": "Artist One",
                "spotifyUri": "https://open.spotify.com/artist/spotify-primary",
                "appleId": "https://music.apple.com/us/artist/example/id123456789",
                "instagram": "artistone",
            }
        ],
        "credits": [{"name": "Producer One", "roles": ["Producer"], "ipi": "12345", "publisher": "Pub Co"}],
        "songwriter_names": ["Writer One"],
        "tracks": [
            {
                "track_number": 1,
                "title": "Track One",
                "audio_url": "https://cdn.example.com/audio.wav",
                "credits": [
                    {"name": "Mixer One", "role": "Mix Engineer", "pro": "ASCAP"},
                    {"name": "Composer One", "role": "Composer", "ipi": "22222"},
                    {"name": "Lyricist One", "role": "Lyricist", "ipi": "33333"},
                ],
                "songwriter_names": ["Writer One", "Writer Two"],
            }
        ],
    }

    payload = server.build_tonegrid_release_payload(release)

    artist = payload["primary_artists"][0]
    assert artist["spotify_uri"] == "spotify:artist:spotify-primary"
    assert artist["spotify_artist_id"] == "spotify-primary"
    assert artist["spotify_url"] == "https://open.spotify.com/artist/spotify-primary"
    assert artist["apple_id"] == "123456789"
    assert artist["apple_music_url"] == "https://music.apple.com/artist/id123456789"
    assert payload["credits"][0]["ipi"] == "12345"
    assert payload["credits"][0]["publisher"] == "Pub Co"
    assert payload["writers"] == [
        {"name": "Writer One", "role": "composer_lyricist"},
        {"name": "Writer Two", "role": "composer_lyricist"},
        {"name": "Composer One", "role": "composer"},
        {"name": "Lyricist One", "role": "lyricist"},
    ]
    assert payload["main_primary_artists"][0]["name"] == "Artist One"
    assert payload["performer_credits"][0]["role"] == "primary_artist"
    assert payload["producer_engineer_credits"] == [
        {"name": "Producer One", "role": "Producer", "ipi": "12345", "publisher": "Pub Co"},
        {"name": "Mixer One", "role": "Mix Engineer", "pro": "ASCAP"},
    ]
    assert payload["contributors"]["primary_artists"][0]["spotify_artist_id"] == "spotify-primary"
    assert payload["metadata"]["artist_profiles"]["primary_artists"][0]["spotify_artist_id"] == "spotify-primary"
    assert payload["tracks"][0]["credits"][0]["pro"] == "ASCAP"
    assert payload["tracks"][0]["performer_credits"][0]["role"] == "primary_artist"
    assert payload["tracks"][0]["producer_engineer_credits"] == [
        {"name": "Mixer One", "role": "Mix Engineer", "pro": "ASCAP"},
        {"name": "Producer One", "role": "Producer", "ipi": "12345", "publisher": "Pub Co"},
    ]
    assert payload["tracks"][0]["writers"] == [
        {"name": "Writer One", "role": "composer_lyricist"},
        {"name": "Writer Two", "role": "composer_lyricist"},
        {"name": "Composer One", "role": "composer"},
        {"name": "Lyricist One", "role": "lyricist"},
    ]


def test_tonegrid_catalog_transfer_requires_export_assets():
    release = {
        "id": "release-1",
        "title": "Missing Audio",
        "status": "distributed",
        "moderation_status": "APPROVED",
        "genre": "Pop",
        "language": "en",
        "release_date": "2026-07-01",
        "label_name": "The Record Base",
        "primary_artists": ["Artist One"],
        "upc": "0123456789012",
        "p_line": "P 2026 The Record Base",
        "c_line": "C 2026 The Record Base",
        "explicit": False,
        "artwork_external_url": "https://cdn.toolost.example/artwork.jpg",
        "tracks": [
            {
                "track_number": 1,
                "title": "Track One",
                "isrc": "USRC12345678",
            }
        ],
    }

    with pytest.raises(server.HTTPException) as exc:
        server.tonegrid_release_is_ready_for_catalog_transfer(release)

    assert exc.value.status_code == 400
    assert "readiness" in exc.value.detail
    assert "Track 1 audio" in exc.value.detail["readiness"]["missing_assets"]


def test_tonegrid_catalog_transfer_defaults_old_catalog_metadata(monkeypatch):
    updates = []
    release = {
        "id": "release-1",
        "title": "Old Catalog Release",
        "status": "distributed",
        "moderation_status": "APPROVED",
        "release_date": "2026-07-01",
        "label_name": "Too Lost Label",
        "primary_artists": ["Artist One"],
        "upc": "0672896418582",
        "catalog_number": "TL-123",
        "artwork_external_url": "https://cdn.toolost.example/artwork.jpg",
        "tracks": [
            {
                "track_number": 1,
                "title": "Track One",
                "audio_url": "https://cdn.toolost.example/audio.wav",
            }
        ],
    }

    class FakeReleases:
        async def update_one(self, query, update):
            updates.append({"query": query, "update": update})
            return SimpleNamespace(modified_count=1)

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=FakeReleases()))

    prepared = asyncio.run(server.prepare_release_for_tonegrid_catalog_transfer(release))

    assert prepared["genre"] == "Pop"
    assert prepared["language"] == "en"
    assert prepared["p_line"] == "℗ 2026 Too Lost Label"
    assert prepared["c_line"] == "© 2026 Too Lost Label"
    assert prepared["copyright_holder"] == "Too Lost Label"
    assert prepared["is_explicit"] is False
    assert prepared["is_transfer"] is True
    assert prepared["tracks"][0]["genre"] == "Pop"
    assert prepared["tracks"][0]["language"] == "en"
    assert prepared["tracks"][0]["is_explicit"] is False
    assert prepared["tracks"][0]["songwriter_names"] == ["Artist One"]
    assert prepared["tracks"][0]["credits"] == [{"name": "Artist One", "role": "Producer"}]
    assert prepared["tracks"][0]["track_properties"] == ["none_of_the_above"]
    assert prepared["tracks"][0]["track_properties_none_of_the_above"] is True
    assert prepared["tracks"][0]["lyrics_origin"] == "unknown"
    payload = server.build_tonegrid_release_payload(prepared)
    assert payload["copyright_holder"] == "Too Lost Label"
    assert payload["publisher"] == "Too Lost Label"
    assert payload["metadata_language"] == "en"
    assert payload["metadata_language_name"] == "English"
    assert payload["catalog_id"] == "TL-123"
    assert payload["upc_ean_jan"] == "0672896418582"
    assert payload["previously_released"] is True
    assert payload["release_history"]["previously_released"] is True
    assert payload["compilation"] is False
    assert payload["main_primary_artists"][0]["name"] == "Artist One"
    assert payload["performer_credits"][0]["role"] == "primary_artist"
    assert payload["contributors"]["producer_engineer_credits"] == [{"name": "Artist One", "role": "Producer"}]
    assert payload["tracks"][0]["primary_genre"] == "Pop"
    assert payload["tracks"][0]["producer_engineer_credits"] == [{"name": "Artist One", "role": "Producer"}]
    assert payload["tracks"][0]["writers"] == [{"name": "Artist One", "role": "composer_lyricist"}]
    assert payload["tracks"][0]["track_properties"] == ["none_of_the_above"]
    api_payload = server.build_tonegrid_release_api_payload(prepared, payload)
    assert api_payload["metadata_language_name"] == "English"
    assert api_payload["catalog_id"] == "TL-123"
    assert api_payload["contributors"]["primary_artists"][0]["name"] == "Artist One"
    update_payload = server.tonegrid_release_metadata_update_payload(prepared, payload)
    assert update_payload["metadata_language_name"] == "English"
    assert update_payload["catalog_number"] == "TL-123"
    assert update_payload["performer_credits"][0]["name"] == "Artist One"
    server.tonegrid_release_is_ready_for_catalog_transfer(prepared)
    assert updates
    assert updates[0]["query"] == {"id": "release-1"}
    assert updates[0]["update"]["$set"]["tonegrid_transfer_prepared"] is True


def test_tonegrid_catalog_transfer_defaults_missing_primary_artist(monkeypatch):
    updates = []
    release = {
        "id": "release-1",
        "title": "Old Catalog Release",
        "status": "distributed",
        "moderation_status": "APPROVED",
        "release_date": "2026-07-01",
        "label_name": "Fallback Label",
        "artwork_external_url": "https://cdn.toolost.example/artwork.jpg",
        "tracks": [{"track_number": 1, "title": "Track One", "audio_url": "https://cdn.toolost.example/audio.wav"}],
    }

    class FakeReleases:
        async def update_one(self, query, update):
            updates.append({"query": query, "update": update})
            return SimpleNamespace(modified_count=1)

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=FakeReleases()))

    prepared = asyncio.run(server.prepare_release_for_tonegrid_catalog_transfer(release))

    assert prepared["primary_artists"] == ["Fallback Label"]
    assert prepared["primary_artists_full"] == [{"name": "Fallback Label", "isNewArtist": False}]
    assert prepared["tracks"][0]["songwriter_names"] == ["Fallback Label"]
    assert prepared["tracks"][0]["credits"] == [{"name": "Fallback Label", "role": "Producer"}]
    payload = server.build_tonegrid_release_payload(prepared)
    assert payload["primary_artist_names"] == ["Fallback Label"]
    assert payload["tracks"][0]["artist_name"] == "Fallback Label"


def test_tonegrid_catalog_transfer_updates_existing_tonegrid_id(monkeypatch):
    captured = {}
    release = {
        "id": "release-1",
        "title": "Existing ToneGrid Transfer",
        "status": "distributed",
        "moderation_status": "APPROVED",
        "genre": "Pop",
        "language": "en",
        "release_date": "2026-07-01",
        "label_name": "The Record Base",
        "p_line": "P 2026 The Record Base",
        "c_line": "C 2026 The Record Base",
        "explicit": False,
        "primary_artists": ["Artist One"],
        "artwork_external_url": "https://cdn.toolost.example/artwork.jpg",
        "tonegrid_env": "live",
        "tonegrid_release_uuid": "stale-tonegrid-release",
        "tracks": [{"track_number": 1, "title": "Track One", "audio_url": "https://cdn.toolost.example/audio.wav"}],
    }

    async def fake_current_user(request):
        return {"_id": "admin-1", "role": "owner"}

    async def fake_get_release(release_id, require_export_ready=False):
        return dict(release)

    async def fake_prepare_release(release_doc):
        return dict(release_doc)

    async def fake_ingest(release_id, release_doc, user, **kwargs):
        captured.update(kwargs)
        return {"release": {**release_doc, "tonegrid_release_uuid": "new-tonegrid-release"}}

    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "require_admin_panel_access", lambda user, area: None)
    monkeypatch.setattr(server, "get_tonegrid_admin_release", fake_get_release)
    monkeypatch.setattr(server, "prepare_release_for_tonegrid_catalog_transfer", fake_prepare_release)
    monkeypatch.setattr(server, "tonegrid_ingest_or_update_release", fake_ingest)

    result = asyncio.run(server.transfer_admin_release_to_tonegrid("release-1", SimpleNamespace()))

    assert captured["allow_exported_initial"] is True
    assert captured.get("force_initial") in (None, False)
    assert captured["transfer_source"] == "too_lost_catalog"
    assert result["release"]["tonegrid_release_uuid"] == "new-tonegrid-release"


def test_tonegrid_store_slugs_use_canonical_api_values():
    release = {
        "delivery_store_mode": "manual",
        "selected_delivery_stores": ["spotify", "applemusic", "Apple Music", "youtube", "amazonmusic"],
    }

    assert server.tonegrid_delivery_dsps_for_release(release) == [
        "spotify",
        "applemusic",
        "youtubemusic",
        "amazonmusic",
    ]


def test_tonegrid_delivery_dsps_force_all_stores_ignores_release_store_settings():
    release = {
        "delivery_store_mode": "manual",
        "selected_delivery_stores": ["spotify", "applemusic"],
    }

    assert server.tonegrid_delivery_dsps_for_release(
        release,
        server.ToneGridDeliverRequest(use_ddex=True, force_all_stores=True),
    ) is None


def test_tonegrid_single_dsp_ddex_delivery_uses_path_slug(monkeypatch):
    calls = []

    class FakeReleases:
        def __init__(self):
            self.release = {
                "id": "release-1",
                "title": "Ready Release",
                "status": "approved",
                "moderation_status": "CLEARED",
                "tonegrid_release_uuid": "tg-release-1",
                "tracks": [{"track_number": 1, "title": "Track One", "audio_url": "https://example.com/audio.mp3"}],
            }

        async def find_one(self, query, projection=None):
            return dict(self.release)

        async def update_one(self, query, update):
            self.release.update(update.get("$set", {}))

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=FakeReleases()))
    monkeypatch.setattr(server, "TONEGRID_SANDBOX_DELIVERY_ENABLED", True)

    async def fake_get_current_user(request):
        return {"_id": "admin-1", "role": "owner"}

    async def fake_reclaim_release_audio_links(release):
        return release

    def fake_tonegrid_request(method, path, *, json_payload=None, idempotency_key=None):
        calls.append({"method": method, "path": path, "json_payload": json_payload, "idempotency_key": idempotency_key})
        return {"status_code": 202, "body": {"success": True, "data": {"queued": [{"dsp": "applemusic"}]}}, "headers": {}}

    monkeypatch.setattr(server, "get_current_user", fake_get_current_user)
    monkeypatch.setattr(server, "require_admin_panel_access", lambda user, area: None)
    monkeypatch.setattr(server, "reclaim_release_audio_links", fake_reclaim_release_audio_links)
    monkeypatch.setattr(server, "tonegrid_request", fake_tonegrid_request)
    monkeypatch.setattr(server, "tonegrid_active_ddex_dsp_slug", AsyncMock(return_value="applemusic"))
    monkeypatch.setattr(server, "ensure_release_in_store", AsyncMock(return_value={"synced": True}))
    monkeypatch.setattr(server, "log_activity_event", AsyncMock(return_value=None))

    asyncio.run(
        server.deliver_admin_release_tonegrid(
            "release-1",
            server.ToneGridDeliverRequest(dsp_slug="applemusic", use_ddex=True),
            SimpleNamespace(),
        )
    )

    assert calls[0]["method"] == "POST"
    assert calls[0]["path"] == "/releases/tg-release-1/ddex/deliver/applemusic"
    assert calls[0]["json_payload"] is None


def test_tonegrid_all_dsp_delivery_uses_all_dsp_delivery_route(monkeypatch):
    calls = []

    class FakeReleases:
        def __init__(self):
            self.release = {
                "id": "release-1",
                "title": "Ready Release",
                "status": "approved",
                "moderation_status": "CLEARED",
                "tonegrid_release_uuid": "tg-release-1",
                "tracks": [{"track_number": 1, "title": "Track One", "audio_url": "https://example.com/audio.mp3"}],
            }

        async def find_one(self, query, projection=None):
            return dict(self.release)

        async def update_one(self, query, update):
            self.release.update(update.get("$set", {}))

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=FakeReleases()))
    monkeypatch.setattr(server, "TONEGRID_SANDBOX_DELIVERY_ENABLED", True)

    async def fake_get_current_user(request):
        return {"_id": "admin-1", "role": "owner"}

    async def fake_reclaim_release_audio_links(release):
        return release

    def fake_tonegrid_request(method, path, *, json_payload=None, idempotency_key=None):
        calls.append({"method": method, "path": path, "json_payload": json_payload, "idempotency_key": idempotency_key})
        if path == "/supply-chain/releases/tg-release-1/delivery-plan":
            return {
                "status_code": 200,
                "body": {
                    "data": {
                        "delivery_plan": [
                            {"dsp_slug": "applemusic"},
                            {"dsp_slug": "boomplay"},
                            {"dsp_slug": "tiktok"},
                        ]
                    }
                },
                "headers": {},
            }
        return {"status_code": 202, "body": {"success": True, "message": "Delivery queued."}, "headers": {}}

    monkeypatch.setattr(server, "get_current_user", fake_get_current_user)
    monkeypatch.setattr(server, "require_admin_panel_access", lambda user, area: None)
    monkeypatch.setattr(server, "reclaim_release_audio_links", fake_reclaim_release_audio_links)
    monkeypatch.setattr(server, "tonegrid_request", fake_tonegrid_request)
    monkeypatch.setattr(server, "ensure_release_in_store", AsyncMock(return_value={"synced": True}))
    monkeypatch.setattr(server, "log_activity_event", AsyncMock(return_value=None))

    asyncio.run(
        server.deliver_admin_release_tonegrid(
            "release-1",
            server.ToneGridDeliverRequest(use_ddex=True),
            SimpleNamespace(),
        )
    )

    assert calls[0]["method"] == "POST"
    assert calls[0]["path"] == "/releases/tg-release-1/ddex/deliver"
    assert calls[0]["json_payload"] is None


def test_tonegrid_send_to_stores_attaches_available_dsps_before_ddex_delivery(monkeypatch):
    calls = []

    class FakeReleases:
        def __init__(self):
            self.release = {
                "id": "release-1",
                "title": "Ready Release",
                "status": "approved",
                "moderation_status": "CLEARED",
                "tonegrid_release_uuid": "tg-release-1",
                "delivery_store_mode": "manual",
                "selected_delivery_stores": ["spotify"],
                "tonegrid_delivery_plan": {
                    "data": {
                        "delivery_plan": [
                            {"dsp": {"slug": "spotify"}, "status": "inactive", "error_message": "DSP 'spotify' not found or inactive."},
                            {"dsp": {"slug": "applemusic"}, "status": "pending"},
                        ]
                    }
                },
                "tracks": [{"track_number": 1, "title": "Track One", "audio_url": "https://example.com/audio.mp3"}],
            }

        async def find_one(self, query, projection=None):
            return dict(self.release)

        async def update_one(self, query, update):
            self.release.update(update.get("$set", {}))

    async def fake_get_current_user(request):
        return {"_id": "admin-1", "role": "owner"}

    async def fake_reclaim_release_audio_links(release):
        return release

    def fake_tonegrid_request(method, path, *, json_payload=None, idempotency_key=None):
        calls.append({"method": method, "path": path, "json_payload": json_payload, "idempotency_key": idempotency_key})
        if path == "/supply-chain/dsps":
            return {
                "status_code": 200,
                "body": {
                    "data": {
                        "dsps": [
                            {"slug": "spotify", "is_active": True, "delivery_method": "ddex_ern"},
                            {"slug": "applemusic", "is_active": True, "delivery_method": "ddex_ern"},
                            {"slug": "boomplay", "is_active": False, "delivery_method": "ddex_ern"},
                        ]
                    }
                },
                "headers": {},
            }
        if path == "/supply-chain/releases/tg-release-1/delivery-plan":
            return {
                "status_code": 200,
                "body": {"data": {"delivery_plan": [{"dsp_slug": "spotify"}, {"dsp_slug": "applemusic"}]}},
                "headers": {},
            }
        return {"status_code": 202, "body": {"success": True, "message": "Delivery queued."}, "headers": {}}

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=FakeReleases()))
    monkeypatch.setattr(server, "TONEGRID_DELIVERY_ENABLED", True)
    monkeypatch.setattr(server, "get_current_user", fake_get_current_user)
    monkeypatch.setattr(server, "require_admin_panel_access", lambda user, area: None)
    monkeypatch.setattr(server, "reclaim_release_audio_links", fake_reclaim_release_audio_links)
    monkeypatch.setattr(server, "tonegrid_request", fake_tonegrid_request)
    monkeypatch.setattr(server, "ensure_release_in_store", AsyncMock(return_value={"synced": True}))
    monkeypatch.setattr(server, "log_activity_event", AsyncMock(return_value=None))

    asyncio.run(server.send_admin_release_tonegrid_to_stores("release-1", SimpleNamespace()))

    assert [call["path"] for call in calls] == [
        "/supply-chain/dsps",
        "/releases/tg-release-1/dsps",
        "/supply-chain/releases/tg-release-1/delivery-plan",
        "/releases/tg-release-1/ddex/deliver",
    ]
    assert calls[1]["json_payload"] == {"dsps": ["spotify", "applemusic"]}
    assert calls[3]["json_payload"] is None


def test_tonegrid_send_to_stores_reingests_when_release_uuid_is_from_other_env(monkeypatch):
    calls = []

    class FakeReleases:
        def __init__(self):
            self.release = {
                "id": "release-1",
                "title": "Ready Release",
                "status": "approved",
                "moderation_status": "CLEARED",
                "tonegrid_env": "sandbox",
                "tonegrid_release_uuid": "sandbox-release-1",
                "tracks": [{"track_number": 1, "title": "Track One", "audio_url": "https://example.com/audio.mp3"}],
            }

        async def find_one(self, query, projection=None):
            return dict(self.release)

        async def update_one(self, query, update):
            self.release.update(update.get("$set", {}))

    fake_releases = FakeReleases()

    async def fake_get_current_user(request):
        return {"_id": "admin-1", "role": "owner"}

    async def fake_reclaim_release_audio_links(release):
        return release

    async def fake_ingest(release_id, release, user):
        assert release["tonegrid_release_uuid"] == "sandbox-release-1"
        fake_releases.release.update({
            "tonegrid_env": "live",
            "tonegrid_release_uuid": "live-release-1",
            "tonegrid_delivered_at": None,
            "tonegrid_delivery_statuses": None,
        })
        return {"release": dict(fake_releases.release)}

    def fake_tonegrid_request(method, path, *, json_payload=None, idempotency_key=None):
        calls.append({"method": method, "path": path, "json_payload": json_payload, "idempotency_key": idempotency_key})
        if path == "/supply-chain/dsps":
            return {
                "status_code": 200,
                "body": {"data": {"dsps": [{"slug": "spotify", "is_active": True, "delivery_method": "ddex_ern"}]}},
                "headers": {},
            }
        if path == "/supply-chain/releases/live-release-1/delivery-plan":
            return {"status_code": 200, "body": {"data": {"delivery_plan": [{"dsp_slug": "spotify"}]}}, "headers": {}}
        return {"status_code": 202, "body": {"success": True, "message": "Delivery queued."}, "headers": {}}

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=fake_releases))
    monkeypatch.setattr(server, "TONEGRID_ENV", "live")
    monkeypatch.setattr(server, "TONEGRID_DELIVERY_ENABLED", True)
    monkeypatch.setattr(server, "get_current_user", fake_get_current_user)
    monkeypatch.setattr(server, "require_admin_panel_access", lambda user, area: None)
    monkeypatch.setattr(server, "reclaim_release_audio_links", fake_reclaim_release_audio_links)
    monkeypatch.setattr(server, "tonegrid_ingest_or_update_release", fake_ingest)
    monkeypatch.setattr(server, "tonegrid_request", fake_tonegrid_request)
    monkeypatch.setattr(server, "ensure_release_in_store", AsyncMock(return_value={"synced": True}))
    monkeypatch.setattr(server, "log_activity_event", AsyncMock(return_value=None))

    asyncio.run(server.send_admin_release_tonegrid_to_stores("release-1", SimpleNamespace()))

    assert [call["path"] for call in calls] == [
        "/supply-chain/dsps",
        "/releases/live-release-1/dsps",
        "/supply-chain/releases/live-release-1/delivery-plan",
        "/releases/live-release-1/ddex/deliver",
    ]
    assert calls[1]["json_payload"] == {"dsps": ["spotify"]}
    assert fake_releases.release["tonegrid_env"] == "live"
    assert fake_releases.release["tonegrid_status"] == "delivery_queued"


def test_tonegrid_send_to_stores_reingests_when_current_release_uuid_not_found(monkeypatch):
    calls = []

    class FakeReleases:
        def __init__(self):
            self.release = {
                "id": "release-1",
                "title": "Ready Release",
                "status": "approved",
                "moderation_status": "CLEARED",
                "tonegrid_env": "live",
                "tonegrid_release_uuid": "missing-live-release",
                "tracks": [{"track_number": 1, "title": "Track One", "audio_url": "https://example.com/audio.mp3"}],
            }

        async def find_one(self, query, projection=None):
            return dict(self.release)

        async def update_one(self, query, update):
            self.release.update(update.get("$set", {}))

    fake_releases = FakeReleases()
    ingest_calls = []

    async def fake_get_current_user(request):
        return {"_id": "admin-1", "role": "owner"}

    async def fake_reclaim_release_audio_links(release):
        return release

    async def fake_ingest(release_id, release, user, **kwargs):
        ingest_calls.append(kwargs)
        assert kwargs["force_initial"] is True
        fake_releases.release.update({
            "tonegrid_env": "live",
            "tonegrid_release_uuid": "new-live-release",
            "tonegrid_delivered_at": None,
            "tonegrid_delivery_statuses": None,
        })
        return {"release": dict(fake_releases.release)}

    def fake_tonegrid_request(method, path, *, json_payload=None, idempotency_key=None):
        calls.append({"method": method, "path": path, "json_payload": json_payload, "idempotency_key": idempotency_key})
        if path == "/supply-chain/dsps":
            return {
                "status_code": 200,
                "body": {"data": {"dsps": [{"slug": "spotify", "is_active": True, "delivery_method": "ddex_ern"}]}},
                "headers": {},
            }
        if path == "/releases/missing-live-release/dsps":
            raise server.HTTPException(
                status_code=404,
                detail={"message": "Release not found.", "status_code": 404, "body": {"success": False, "error": "Release not found."}},
            )
        if path == "/supply-chain/releases/new-live-release/delivery-plan":
            return {"status_code": 200, "body": {"data": {"delivery_plan": [{"dsp_slug": "spotify"}]}}, "headers": {}}
        return {"status_code": 202, "body": {"success": True, "message": "Delivery queued."}, "headers": {}}

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=fake_releases))
    monkeypatch.setattr(server, "TONEGRID_ENV", "live")
    monkeypatch.setattr(server, "TONEGRID_DELIVERY_ENABLED", True)
    monkeypatch.setattr(server, "get_current_user", fake_get_current_user)
    monkeypatch.setattr(server, "require_admin_panel_access", lambda user, area: None)
    monkeypatch.setattr(server, "reclaim_release_audio_links", fake_reclaim_release_audio_links)
    monkeypatch.setattr(server, "tonegrid_ingest_or_update_release", fake_ingest)
    monkeypatch.setattr(server, "tonegrid_request", fake_tonegrid_request)
    monkeypatch.setattr(server, "ensure_release_in_store", AsyncMock(return_value={"synced": True}))
    monkeypatch.setattr(server, "log_activity_event", AsyncMock(return_value=None))

    asyncio.run(server.send_admin_release_tonegrid_to_stores("release-1", SimpleNamespace()))

    assert [call["path"] for call in calls] == [
        "/supply-chain/dsps",
        "/releases/missing-live-release/dsps",
        "/supply-chain/dsps",
        "/releases/new-live-release/dsps",
        "/supply-chain/releases/new-live-release/delivery-plan",
        "/releases/new-live-release/ddex/deliver",
    ]
    assert len(ingest_calls) == 1
    assert calls[3]["json_payload"] == {"dsps": ["spotify"]}
    assert fake_releases.release["tonegrid_release_uuid"] == "new-live-release"
    assert fake_releases.release["tonegrid_status"] == "delivery_queued"


def test_tonegrid_send_to_stores_uses_fallback_dsps_when_catalog_is_unavailable(monkeypatch):
    calls = []

    class FakeReleases:
        def __init__(self):
            self.release = {
                "id": "release-1",
                "title": "Ready Release",
                "status": "approved",
                "moderation_status": "CLEARED",
                "tonegrid_release_uuid": "tg-release-1",
                "tracks": [{"track_number": 1, "title": "Track One", "audio_url": "https://example.com/audio.mp3"}],
            }

        async def find_one(self, query, projection=None):
            return dict(self.release)

        async def update_one(self, query, update):
            self.release.update(update.get("$set", {}))

    async def fake_get_current_user(request):
        return {"_id": "admin-1", "role": "owner"}

    async def fake_reclaim_release_audio_links(release):
        return release

    def fake_tonegrid_request(method, path, *, json_payload=None, idempotency_key=None):
        calls.append({"method": method, "path": path, "json_payload": json_payload, "idempotency_key": idempotency_key})
        if path in {"/supply-chain/dsps", "/distribution/dsps"}:
            raise server.HTTPException(
                status_code=404,
                detail={"message": "Endpoint not found.", "body": {"error": "Endpoint not found."}},
            )
        if path == "/supply-chain/releases/tg-release-1/delivery-plan":
            return {
                "status_code": 200,
                "body": {"data": {"delivery_plan": [{"dsp_slug": "spotify"}, {"dsp_slug": "applemusic"}]}},
                "headers": {},
            }
        return {"status_code": 202, "body": {"success": True, "message": "Delivery queued."}, "headers": {}}

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=FakeReleases()))
    monkeypatch.setattr(server, "TONEGRID_DELIVERY_ENABLED", True)
    monkeypatch.setattr(server, "get_current_user", fake_get_current_user)
    monkeypatch.setattr(server, "require_admin_panel_access", lambda user, area: None)
    monkeypatch.setattr(server, "reclaim_release_audio_links", fake_reclaim_release_audio_links)
    monkeypatch.setattr(server, "tonegrid_request", fake_tonegrid_request)
    monkeypatch.setattr(server, "TONEGRID_FALLBACK_DSP_SLUGS", [])
    monkeypatch.setattr(server, "TONEGRID_DEFAULT_DSP_SLUGS", ["spotify", "applemusic"])
    monkeypatch.setattr(server, "ensure_release_in_store", AsyncMock(return_value={"synced": True}))
    monkeypatch.setattr(server, "log_activity_event", AsyncMock(return_value=None))

    asyncio.run(server.send_admin_release_tonegrid_to_stores("release-1", SimpleNamespace()))

    assert [call["path"] for call in calls] == [
        "/supply-chain/dsps",
        "/distribution/dsps",
        "/releases/tg-release-1/dsps",
        "/supply-chain/releases/tg-release-1/delivery-plan",
        "/releases/tg-release-1/ddex/deliver",
    ]
    assert calls[2]["json_payload"] == {"dsps": ["spotify", "applemusic"]}
    assert calls[4]["json_payload"] is None


def test_tonegrid_send_to_stores_stops_when_sandbox_catalog_has_no_active_dsps(monkeypatch):
    calls = []

    class FakeReleases:
        def __init__(self):
            self.release = {
                "id": "release-1",
                "title": "Ready Release",
                "status": "approved",
                "moderation_status": "CLEARED",
                "tonegrid_release_uuid": "tg-release-1",
                "tracks": [{"track_number": 1, "title": "Track One", "audio_url": "https://example.com/audio.mp3"}],
            }

        async def find_one(self, query, projection=None):
            return dict(self.release)

        async def update_one(self, query, update):
            self.release.update(update.get("$set", {}))

    async def fake_get_current_user(request):
        return {"_id": "admin-1", "role": "owner"}

    async def fake_reclaim_release_audio_links(release):
        return release

    def fake_tonegrid_request(method, path, *, json_payload=None, idempotency_key=None):
        calls.append({"method": method, "path": path, "json_payload": json_payload, "idempotency_key": idempotency_key})
        if path == "/supply-chain/dsps":
            return {
                "status_code": 200,
                "body": {"success": True, "data": {"dsps": [], "summary": {"total_active": 0}}},
                "headers": {},
            }
        raise AssertionError(f"unexpected ToneGrid path {path}")

    fake_releases = FakeReleases()
    monkeypatch.setattr(server, "db", SimpleNamespace(releases=fake_releases))
    monkeypatch.setattr(server, "TONEGRID_DELIVERY_ENABLED", True)
    monkeypatch.setattr(server, "get_current_user", fake_get_current_user)
    monkeypatch.setattr(server, "require_admin_panel_access", lambda user, area: None)
    monkeypatch.setattr(server, "reclaim_release_audio_links", fake_reclaim_release_audio_links)
    monkeypatch.setattr(server, "tonegrid_request", fake_tonegrid_request)

    with pytest.raises(server.HTTPException) as exc:
        asyncio.run(server.send_admin_release_tonegrid_to_stores("release-1", SimpleNamespace()))

    assert [call["path"] for call in calls] == ["/supply-chain/dsps"]
    assert exc.value.detail["message"] == "ToneGrid returned zero active DSPs for this sandbox workspace"
    assert fake_releases.release["tonegrid_status"] == "delivery_failed"
    assert fake_releases.release["tonegrid_last_error"]["next_step"].startswith("Enable sandbox DSPs")


def test_tonegrid_send_to_stores_records_distribution_failure(monkeypatch):
    calls = []

    class FakeReleases:
        def __init__(self):
            self.release = {
                "id": "release-1",
                "title": "Ready Release",
                "status": "approved",
                "moderation_status": "CLEARED",
                "tonegrid_release_uuid": "tg-release-1",
                "tracks": [{"track_number": 1, "title": "Track One", "audio_url": "https://example.com/audio.mp3"}],
            }

        async def find_one(self, query, projection=None):
            return dict(self.release)

        async def update_one(self, query, update):
            self.release.update(update.get("$set", {}))

    async def fake_get_current_user(request):
        return {"_id": "admin-1", "role": "owner"}

    async def fake_reclaim_release_audio_links(release):
        return release

    def fake_tonegrid_request(method, path, *, json_payload=None, idempotency_key=None):
        calls.append({"method": method, "path": path, "json_payload": json_payload, "idempotency_key": idempotency_key})
        if path == "/supply-chain/dsps":
            return {
                "status_code": 200,
                "body": {"data": {"dsps": [{"slug": "spotify", "is_active": True, "delivery_method": "ddex_ern"}]}},
                "headers": {},
            }
        if path == "/supply-chain/releases/tg-release-1/delivery-plan":
            return {"status_code": 200, "body": {"data": {"delivery_plan": [{"dsp_slug": "spotify"}]}}, "headers": {}}
        if path == "/releases/tg-release-1/ddex/deliver":
            raise server.HTTPException(
                status_code=422,
                detail={
                    "message": "No DSPs attached to this release. Add DSPs via POST /releases/:uuid/dsps first.",
                    "status_code": 422,
                    "body": {"success": False, "error": "No DSPs attached to this release. Add DSPs via POST /releases/:uuid/dsps first."},
                },
            )
        return {"status_code": 202, "body": {"success": True}, "headers": {}}

    fake_releases = FakeReleases()
    monkeypatch.setattr(server, "db", SimpleNamespace(releases=fake_releases))
    monkeypatch.setattr(server, "TONEGRID_DELIVERY_ENABLED", True)
    monkeypatch.setattr(server, "get_current_user", fake_get_current_user)
    monkeypatch.setattr(server, "require_admin_panel_access", lambda user, area: None)
    monkeypatch.setattr(server, "reclaim_release_audio_links", fake_reclaim_release_audio_links)
    monkeypatch.setattr(server, "tonegrid_request", fake_tonegrid_request)
    monkeypatch.setattr(server, "ensure_release_in_store", AsyncMock(return_value={"synced": True}))
    monkeypatch.setattr(server, "log_activity_event", AsyncMock(return_value=None))

    with pytest.raises(server.HTTPException):
        asyncio.run(server.send_admin_release_tonegrid_to_stores("release-1", SimpleNamespace()))

    assert [call["path"] for call in calls] == [
        "/supply-chain/dsps",
        "/releases/tg-release-1/dsps",
        "/supply-chain/releases/tg-release-1/delivery-plan",
        "/releases/tg-release-1/ddex/deliver",
    ]
    assert fake_releases.release["tonegrid_status"] == "delivery_failed"
    assert fake_releases.release["tonegrid_last_error"]["message"] == "ToneGrid still reports no DSPs attached after TRB attached all available DSPs"


def test_tonegrid_multi_dsp_delivery_skips_inactive_dsp(monkeypatch):
    calls = []

    class FakeReleases:
        def __init__(self):
            self.release = {
                "id": "release-1",
                "title": "Ready Release",
                "status": "approved",
                "moderation_status": "CLEARED",
                "tonegrid_release_uuid": "tg-release-1",
                "tracks": [{"track_number": 1, "title": "Track One", "audio_url": "https://example.com/audio.mp3"}],
            }

        async def find_one(self, query, projection=None):
            return dict(self.release)

        async def update_one(self, query, update):
            self.release.update(update.get("$set", {}))

    async def fake_get_current_user(request):
        return {"_id": "admin-1", "role": "owner"}

    async def fake_reclaim_release_audio_links(release):
        return release

    def fake_tonegrid_request(method, path, *, json_payload=None, idempotency_key=None):
        calls.append({"method": method, "path": path, "json_payload": json_payload, "idempotency_key": idempotency_key})
        if path.endswith("/spotify"):
            raise server.HTTPException(
                status_code=400,
                detail={
                    "message": "DSP 'spotify' not found or inactive.",
                    "status_code": 404,
                    "body": {"success": False, "error": "DSP 'spotify' not found or inactive."},
                },
            )
        return {"status_code": 202, "body": {"success": True, "message": "Delivery queued."}, "headers": {}}

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=FakeReleases()))
    monkeypatch.setattr(server, "TONEGRID_DELIVERY_ENABLED", True)
    monkeypatch.setattr(server, "get_current_user", fake_get_current_user)
    monkeypatch.setattr(server, "require_admin_panel_access", lambda user, area: None)
    monkeypatch.setattr(server, "reclaim_release_audio_links", fake_reclaim_release_audio_links)
    monkeypatch.setattr(server, "tonegrid_request", fake_tonegrid_request)
    monkeypatch.setattr(server, "ensure_release_in_store", AsyncMock(return_value={"synced": True}))
    monkeypatch.setattr(server, "log_activity_event", AsyncMock(return_value=None))

    result = asyncio.run(
        server.deliver_admin_release_tonegrid(
            "release-1",
            server.ToneGridDeliverRequest(dsps=["spotify", "applemusic"], use_ddex=True),
            SimpleNamespace(),
        )
    )

    assert [call["path"] for call in calls] == [
        "/releases/tg-release-1/ddex/deliver/spotify",
        "/releases/tg-release-1/ddex/deliver/applemusic",
    ]
    queued = result["response"]["body"]["data"]["queued"]
    skipped = result["response"]["body"]["data"]["skipped"]
    assert [item["dsp"] for item in queued] == ["applemusic"]
    assert [item["dsp"] for item in skipped] == ["spotify"]


def test_tonegrid_all_configured_delivery_blocks_inactive_dsp_and_retries(monkeypatch):
    calls = []

    class FakeReleases:
        def __init__(self):
            self.release = {
                "id": "release-1",
                "title": "Ready Release",
                "status": "approved",
                "moderation_status": "CLEARED",
                "tonegrid_release_uuid": "tg-release-1",
                "tracks": [{"track_number": 1, "title": "Track One", "audio_url": "https://example.com/audio.mp3"}],
            }

        async def find_one(self, query, projection=None):
            return dict(self.release)

        async def update_one(self, query, update):
            self.release.update(update.get("$set", {}))

    async def fake_get_current_user(request):
        return {"_id": "admin-1", "role": "owner"}

    async def fake_reclaim_release_audio_links(release):
        return release

    def fake_tonegrid_request(method, path, *, json_payload=None, idempotency_key=None):
        calls.append({"method": method, "path": path, "json_payload": json_payload, "idempotency_key": idempotency_key})
        if path == "/releases/tg-release-1/ddex/deliver" and len([call for call in calls if call["path"] == path]) == 1:
            raise server.HTTPException(
                status_code=400,
                detail={
                    "message": "DSP 'spotify' not found or inactive.",
                    "status_code": 404,
                    "body": {"success": False, "error": "DSP 'spotify' not found or inactive."},
                },
            )
        return {"status_code": 202, "body": {"success": True, "message": "Delivery queued."}, "headers": {}}

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=FakeReleases()))
    monkeypatch.setattr(server, "TONEGRID_DELIVERY_ENABLED", True)
    monkeypatch.setattr(server, "get_current_user", fake_get_current_user)
    monkeypatch.setattr(server, "require_admin_panel_access", lambda user, area: None)
    monkeypatch.setattr(server, "reclaim_release_audio_links", fake_reclaim_release_audio_links)
    monkeypatch.setattr(server, "tonegrid_request", fake_tonegrid_request)
    monkeypatch.setattr(server, "ensure_release_in_store", AsyncMock(return_value={"synced": True}))
    monkeypatch.setattr(server, "log_activity_event", AsyncMock(return_value=None))

    result = asyncio.run(
        server.deliver_admin_release_tonegrid(
            "release-1",
            server.ToneGridDeliverRequest(use_ddex=True),
            SimpleNamespace(),
        )
    )

    assert [call["path"] for call in calls] == [
        "/releases/tg-release-1/ddex/deliver",
        "/supply-chain/releases/tg-release-1/dsps/spotify/overrides",
        "/releases/tg-release-1/ddex/deliver",
    ]
    assert calls[1]["json_payload"] == {"is_blocked": True}
    assert result["response"]["blocked_inactive_dsps"][0]["dsp"] == "spotify"


def test_tonegrid_all_configured_delivery_attaches_dsps_and_retries(monkeypatch):
    calls = []

    class FakeReleases:
        def __init__(self):
            self.release = {
                "id": "release-1",
                "title": "Ready Release",
                "status": "approved",
                "moderation_status": "CLEARED",
                "tonegrid_release_uuid": "tg-release-1",
                "tracks": [{"track_number": 1, "title": "Track One", "audio_url": "https://example.com/audio.mp3"}],
            }

        async def find_one(self, query, projection=None):
            return dict(self.release)

        async def update_one(self, query, update):
            self.release.update(update.get("$set", {}))

    async def fake_get_current_user(request):
        return {"_id": "admin-1", "role": "owner"}

    async def fake_reclaim_release_audio_links(release):
        return release

    async def fake_active_dsps():
        return ["applemusic", "boomplay"]

    def fake_tonegrid_request(method, path, *, json_payload=None, idempotency_key=None):
        calls.append({"method": method, "path": path, "json_payload": json_payload, "idempotency_key": idempotency_key})
        if path == "/releases/tg-release-1/ddex/deliver" and len([call for call in calls if call["path"] == path]) == 1:
            raise server.HTTPException(
                status_code=400,
                detail={
                    "message": "No DSPs attached to this release. Add DSPs via POST /releases/:uuid/dsps first.",
                    "status_code": 422,
                    "body": {"success": False, "error": "No DSPs attached to this release. Add DSPs via POST /releases/:uuid/dsps first."},
                },
            )
        if path == "/supply-chain/releases/tg-release-1/delivery-plan":
            return {
                "status_code": 200,
                "body": {"data": {"delivery_plan": [{"dsp_slug": "applemusic"}, {"dsp_slug": "boomplay"}]}},
                "headers": {},
            }
        return {"status_code": 202, "body": {"success": True, "message": "Delivery queued."}, "headers": {}}

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=FakeReleases()))
    monkeypatch.setattr(server, "TONEGRID_DELIVERY_ENABLED", True)
    monkeypatch.setattr(server, "get_current_user", fake_get_current_user)
    monkeypatch.setattr(server, "require_admin_panel_access", lambda user, area: None)
    monkeypatch.setattr(server, "reclaim_release_audio_links", fake_reclaim_release_audio_links)
    monkeypatch.setattr(server, "tonegrid_active_dsp_slugs", fake_active_dsps)
    monkeypatch.setattr(server, "tonegrid_request", fake_tonegrid_request)
    monkeypatch.setattr(server, "ensure_release_in_store", AsyncMock(return_value={"synced": True}))
    monkeypatch.setattr(server, "log_activity_event", AsyncMock(return_value=None))

    result = asyncio.run(
        server.deliver_admin_release_tonegrid(
            "release-1",
            server.ToneGridDeliverRequest(use_ddex=True),
            SimpleNamespace(),
        )
    )

    assert [call["path"] for call in calls] == [
        "/releases/tg-release-1/ddex/deliver",
        "/releases/tg-release-1/dsps",
        "/supply-chain/releases/tg-release-1/delivery-plan",
        "/releases/tg-release-1/ddex/deliver",
    ]
    assert calls[1]["json_payload"] == {"dsps": ["applemusic", "boomplay"]}
    assert result["response"]["attached_dsps"]["dsps"] == ["applemusic", "boomplay"]


def test_tonegrid_all_configured_delivery_does_not_use_hardcoded_fallback_when_catalog_empty(monkeypatch):
    calls = []

    class FakeReleases:
        def __init__(self):
            self.release = {
                "id": "release-1",
                "title": "Ready Release",
                "status": "approved",
                "moderation_status": "CLEARED",
                "tonegrid_release_uuid": "tg-release-1",
                "tracks": [{"track_number": 1, "title": "Track One", "audio_url": "https://example.com/audio.mp3"}],
            }

        async def find_one(self, query, projection=None):
            return dict(self.release)

        async def update_one(self, query, update):
            self.release.update(update.get("$set", {}))

    async def fake_get_current_user(request):
        return {"_id": "admin-1", "role": "owner"}

    async def fake_reclaim_release_audio_links(release):
        return release

    async def fake_active_dsps():
        return []

    def fake_tonegrid_request(method, path, *, json_payload=None, idempotency_key=None):
        calls.append({"method": method, "path": path, "json_payload": json_payload, "idempotency_key": idempotency_key})
        if path == "/releases/tg-release-1/ddex/deliver":
            raise server.HTTPException(
                status_code=422,
                detail={
                    "message": "No DSPs attached to this release. Add DSPs via POST /releases/:uuid/dsps first.",
                    "status_code": 422,
                    "body": {"success": False, "error": "No DSPs attached to this release. Add DSPs via POST /releases/:uuid/dsps first."},
                },
            )
        raise AssertionError(f"unexpected path {path}")

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=FakeReleases()))
    monkeypatch.setattr(server, "TONEGRID_DELIVERY_ENABLED", True)
    monkeypatch.setattr(server, "get_current_user", fake_get_current_user)
    monkeypatch.setattr(server, "require_admin_panel_access", lambda user, area: None)
    monkeypatch.setattr(server, "reclaim_release_audio_links", fake_reclaim_release_audio_links)
    monkeypatch.setattr(server, "tonegrid_active_dsp_slugs", fake_active_dsps)
    monkeypatch.setattr(server, "tonegrid_request", fake_tonegrid_request)

    try:
        asyncio.run(
            server.deliver_admin_release_tonegrid(
                "release-1",
                server.ToneGridDeliverRequest(use_ddex=True),
                SimpleNamespace(),
            )
        )
    except server.HTTPException as exc:
        assert exc.status_code == 400
        assert exc.detail["message"] == "ToneGrid reported no DSPs attached, and no active DSPs were returned by the catalog"
    else:
        raise AssertionError("Expected no-active-DSP error")

    assert [call["path"] for call in calls] == ["/releases/tg-release-1/ddex/deliver"]


def test_marketing_broadcast_skips_banned_and_duplicate_emails(monkeypatch):
    captured = []

    class FakeCursor:
        def __init__(self, docs):
            self.docs = docs

        async def to_list(self, limit):
            return self.docs[:limit]

    class FakeUsersCollection:
        def __init__(self, docs):
            self.docs = docs

        def find(self, *args, **kwargs):
            return FakeCursor(self.docs)

    async def fake_send_notification_email(to_email, subject, html):
        captured.append((to_email, subject, html))
        return {"sent": True}

    fake_users = FakeUsersCollection([
        {"email": "Fan@One.com", "banned_at": None},
        {"email": "fan@one.com", "banned_at": None},
        {"email": "blocked@example.com", "banned_at": "2026-04-12T00:00:00+00:00"},
        {"email": "", "banned_at": None},
    ])

    monkeypatch.setattr(server.db, "users", fake_users, raising=False)
    monkeypatch.setattr(server, "send_notification_email", fake_send_notification_email)

    result = asyncio.run(server.send_marketing_broadcast(subject="Launch Day", body="Hello fans!\n\nThanks for being here."))

    assert result["recipient_count"] == 1
    assert result["sent_count"] == 1
    assert captured[0][0] == "fan@one.com"
    assert captured[0][1] == "Launch Day"
    assert "Thanks for being here." in captured[0][2]
    assert "blocked@example.com" not in {email for email, _, _ in captured}


def test_payment_receipt_sends_once_per_transaction(monkeypatch):
    captured = []

    class FakePaymentTransactionsCollection:
        def __init__(self, doc):
            self.doc = dict(doc)

        async def find_one_and_update(self, query, update, return_document=None):
            receipt_status = self.doc.get("receipt_email_status")
            if receipt_status not in {None, "failed"}:
                return None
            self.doc.update(update.get("$set", {}))
            return dict(self.doc)

        async def update_one(self, query, update):
            self.doc.update(update.get("$set", {}))

    class FakeUsersCollection:
        async def find_one(self, query, projection=None):
            return {"name": "Receipt Test User", "email": "recipient@example.com"}

    async def fake_send_notification_email(to_email, subject, html):
        captured.append((to_email, subject, html))
        return {"sent": True}

    fake_transaction = {
        "id": "txn_123",
        "user_id": "user_123",
        "user_email": "recipient@example.com",
        "amount_total": 1000,
        "currency": "usd",
        "purpose": "plan_subscription",
        "plan": "label",
        "payment_status": "paid",
        "created_at": "2026-04-22T00:00:00+00:00",
    }

    monkeypatch.setattr(server.db, "payment_transactions", FakePaymentTransactionsCollection(fake_transaction), raising=False)
    monkeypatch.setattr(server.db, "users", FakeUsersCollection(), raising=False)
    monkeypatch.setattr(server, "send_notification_email", fake_send_notification_email)

    asyncio.run(server.send_payment_receipt_email_for_transaction(fake_transaction))
    asyncio.run(server.send_payment_receipt_email_for_transaction(fake_transaction))

    assert len(captured) == 1
    assert captured[0][0] == "recipient@example.com"
    assert "Your receipt for Label Plan Subscription" in captured[0][1]
    assert "Receipt Test User" in captured[0][2]


def test_payment_receipt_uses_artist_plus_plan_name(monkeypatch):
    captured = []

    class FakePaymentTransactionsCollection:
        def __init__(self, doc):
            self.doc = dict(doc)

        async def find_one_and_update(self, query, update, return_document=None):
            receipt_status = self.doc.get("receipt_email_status")
            if receipt_status not in {None, "failed"}:
                return None
            self.doc.update(update.get("$set", {}))
            return dict(self.doc)

        async def update_one(self, query, update):
            self.doc.update(update.get("$set", {}))

    class FakeUsersCollection:
        async def find_one(self, query, projection=None):
            return {"name": "Artist Plus User", "email": "artistplus@example.com"}

    async def fake_send_notification_email(to_email, subject, html):
        captured.append((to_email, subject, html))
        return {"sent": True}

    fake_transaction = {
        "id": "txn_artist_plus",
        "user_id": "user_artist_plus",
        "user_email": "artistplus@example.com",
        "amount_total": 500,
        "currency": "usd",
        "purpose": "plan_subscription",
        "plan": "manager",
        "payment_status": "paid",
        "created_at": "2026-04-22T00:00:00+00:00",
    }

    monkeypatch.setattr(server.db, "payment_transactions", FakePaymentTransactionsCollection(fake_transaction), raising=False)
    monkeypatch.setattr(server.db, "users", FakeUsersCollection(), raising=False)
    monkeypatch.setattr(server, "send_notification_email", fake_send_notification_email)

    asyncio.run(server.send_payment_receipt_email_for_transaction(fake_transaction))

    assert len(captured) == 1
    assert captured[0][0] == "artistplus@example.com"
    assert "Your receipt for Artist+ Plan Subscription" in captured[0][1]
    assert "Artist+ Plan Subscription" in captured[0][2]


def test_build_fallback_receipt_line_items_uses_config_display_names():
    priority_display_name = server.PRIORITY_RELEASE_CONFIG["display_name"]
    cover_display_name = server.COVER_SONG_LICENSE_CONFIG["display_name"]

    items = server.build_fallback_receipt_line_items(
        {
            "purpose": "release_addons",
            "currency": "usd",
            "release_title": "Neon Nights",
            "selected_addons": ["priority_release", "cover_song_license"],
        }
    )

    descriptions = [item["description"] for item in items]

    assert f'{priority_display_name} for "Neon Nights"' in descriptions
    assert f'{cover_display_name} for "Neon Nights"' in descriptions


async def test_send_trial_offer_email_uses_artist_plus_plan_name(monkeypatch):
    captured = {}

    async def fake_send_notification_email(to_email, subject, html):
        captured["to_email"] = to_email
        captured["subject"] = subject
        captured["html"] = html
        return {"sent": True}

    monkeypatch.setattr(server, "send_notification_email", fake_send_notification_email)

    result = await server.send_trial_offer_email(
        to_email="artistplus@example.com",
        user_name="Artist Plus User",
        plan="manager",
        billing_url="https://therecordbase.com/billing",
        expires_at="2026-05-12T00:00:00+00:00",
    )

    assert result == {"sent": True}
    assert captured["to_email"] == "artistplus@example.com"
    assert "Artist+" in captured["subject"]
    assert "Manager" not in captured["subject"]
    assert "Artist+" in captured["html"]


def test_safe_career_application_email_swallows_mail_errors(monkeypatch):
    async def boom(*args, **kwargs):
        raise RuntimeError("mail down")

    monkeypatch.setattr(server, "send_career_application_status_email", boom)

    result = asyncio.run(
        server.send_career_application_status_email_safe(
            to_email="test@example.com",
            application={"id": "app-1"},
            status="submitted",
        )
    )

    assert result is None


def test_generate_career_listing_draft_falls_back_when_ai_disabled(monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    monkeypatch.delenv("ADMIN_CAREERS_AI_MODEL", raising=False)
    monkeypatch.delenv("ADMIN_QUEUE_AI_MODEL", raising=False)

    result = asyncio.run(
        server.generate_career_listing_draft(
            {
                "title": "Artist Relations Manager",
                "department": "Operations",
                "location": "Remote",
                "employment_type": "full-time",
                "summary": "",
                "description": "",
                "responsibilities_text": "Own releases\nCoordinate ops",
                "requirements_text": "Communication\nOrganization",
                "salary_range": "$60k-$80k",
            }
        )
    )

    draft = result["career_listing_draft"]
    assert result["career_listing_ai_provider"] == "fallback"
    assert draft["title"] == "Artist Relations Manager"
    assert draft["responsibilities"] == ["Own releases", "Coordinate ops"]
    assert draft["requirements"] == ["Communication", "Organization"]


def test_build_career_listing_ai_source_includes_prompt():
    source = server.build_career_listing_ai_source(
        {
            "title": "Artist Relations Manager",
            "department": "Operations",
            "location": "Remote",
            "employment_type": "full-time",
            "summary": "Short summary",
            "description": "Longer description",
            "responsibilities_text": "Own releases\nCoordinate ops",
            "requirements_text": "Communication\nOrganization",
            "salary_range": "$60k-$80k",
            "prompt": "Make this more strategic and senior.",
        }
    )

    assert source["prompt"] == "Make this more strategic and senior."
    assert source["responsibilities"] == ["Own releases", "Coordinate ops"]


def test_build_career_listing_ai_fallback_uses_prompt_when_fields_are_blank():
    draft = server.build_career_listing_ai_fallback(
        {
            "title": "",
            "department": "",
            "location": "",
            "employment_type": "",
            "summary": "",
            "description": "",
            "responsibilities": [],
            "requirements": [],
            "salary_range": None,
            "prompt": "Create a remote artist relations role focused on release coordination and clear communication.",
        }
    )

    assert draft["title"] == "Artist Relations Manager"
    assert draft["department"] == "Artist Relations"
    assert "artist relations" in draft["summary"].lower() or "release" in draft["summary"].lower()
    assert "artist relations" in draft["description"].lower() or "release" in draft["description"].lower()


def test_normalize_career_listing_prompt_and_role_hint():
    normalized = server.normalize_career_listing_prompt(
        "Write me a prompt to generate a listing for our New CCO (Chief Compliance Officer)"
    )
    role_hint = server.extract_career_role_hint(
        "Write me a prompt to generate a listing for our New CCO (Chief Compliance Officer)"
    )

    assert "prompt" not in normalized.lower()
    assert "listing" in normalized.lower()
    assert role_hint["title"] == "Chief Compliance Officer"
    assert role_hint["department"] == "Compliance"


def test_build_career_listing_ai_fallback_uses_role_specific_templates():
    draft = server.build_career_listing_ai_fallback(
        {
            "title": "",
            "department": "",
            "location": "",
            "employment_type": "",
            "summary": "",
            "description": "",
            "responsibilities": [],
            "requirements": [],
            "salary_range": None,
            "prompt": "Create a listing for our new CCO (Chief Compliance Officer).",
        }
    )

    assert draft["title"] == "Chief Compliance Officer"
    assert draft["department"] == "Compliance"
    assert any("copyright" in item.lower() or "compliance" in item.lower() for item in draft["responsibilities"])


def test_ensure_career_listing_description_expands_short_copy():
    source = {
        "title": "",
        "department": "",
        "prompt": "Create a Chief Compliance Officer role. This person will be going through songs, approving them, and making sure all the songs look good.",
        "summary": "",
        "description": "",
    }
    draft = {
        "title": "Chief Compliance Officer",
        "department": "Compliance",
        "summary": "Short summary",
        "description": "Too short.",
    }

    description = server.ensure_career_listing_description(source, draft)

    assert len(description.split()) >= 45
    assert "songs" in description.lower()
    assert "approv" in description.lower() or "review" in description.lower()


def test_create_plan_inquiry_allows_anonymous_submission(monkeypatch):
    class FakePartnerApplications:
        def __init__(self):
            self.inserted_docs = []
            self.queries = []

        async def find_one(self, query):
            self.queries.append(query)
            return None

        async def insert_one(self, doc):
            self.inserted_docs.append(doc)

    fake_partner_applications = FakePartnerApplications()
    monkeypatch.setattr(server.db, "partner_applications", fake_partner_applications)

    inquiry = server.PlanInquiryCreate(
        plan_type="enterprise",
        company_name="The Record Base",
        website="https://example.com",
        team_size=5,
        roster_size=20,
        monthly_listeners=100000,
        instagram="@recordbase",
        spotify="spotify:artist:123",
        youtube="https://youtube.com/@recordbase",
        description="Need a tailored workflow.",
    )

    result = asyncio.run(server.create_plan_inquiry(None, inquiry))

    assert result["plan_type"] == "enterprise"
    assert result["user_id"] is None
    assert result["user_name"] == "Anonymous"
    assert fake_partner_applications.inserted_docs[0]["plan_type"] == "enterprise"


def test_create_enterprise_plan_inquiry_persists_application_fields(monkeypatch):
    class FakePartnerApplications:
        def __init__(self):
            self.inserted_docs = []

        async def find_one(self, query):
            return None

        async def insert_one(self, doc):
            self.inserted_docs.append(doc)

    fake_partner_applications = FakePartnerApplications()
    monkeypatch.setattr(server.db, "partner_applications", fake_partner_applications)

    user = {
        "_id": server.ObjectId("507f1f77bcf86cd799439011"),
        "email": "enterprise@example.com",
        "name": "Enterprise Lead",
    }
    inquiry = server.PlanInquiryCreate(
        plan_type="enterprise",
        company_name="The Record Base",
        website="https://example.com",
        primary_genre="Hip-Hop",
        top_artist_link="https://spotify.com/artist/abc",
        catalog_size=42,
        team_size=5,
        roster_size=20,
        seat_count=12,
        seat_contacts=[
            {"role": "Primary Admin", "name": "Jane One", "email": "jane1@example.com"},
            {"role": "Second Admin", "name": "Jane Two", "email": "jane2@example.com"},
            {"role": "Seat 3", "name": "Jane Three", "email": "jane3@example.com"},
        ],
        terms_accepted=True,
        description="Need white-label onboarding and migration help.",
    )

    result = asyncio.run(server.create_plan_inquiry(user, inquiry))

    assert result["plan_type"] == "enterprise"
    assert result["user_id"] == str(user["_id"])
    assert fake_partner_applications.inserted_docs[0]["primary_genre"] == "Hip-Hop"
    assert fake_partner_applications.inserted_docs[0]["top_artist_link"] == "https://spotify.com/artist/abc"
    assert fake_partner_applications.inserted_docs[0]["catalog_size"] == 42
    assert fake_partner_applications.inserted_docs[0]["seat_count"] == 12
    assert fake_partner_applications.inserted_docs[0]["seat_contacts"][0]["email"] == "jane1@example.com"
    assert fake_partner_applications.inserted_docs[0]["terms_accepted"] is True


def test_create_enterprise_demo_inquiry_uses_contact_identity(monkeypatch):
    class FakePartnerApplications:
        def __init__(self):
            self.inserted_docs = []

        async def find_one(self, query):
            return None

        async def insert_one(self, doc):
            self.inserted_docs.append(doc)

    fake_partner_applications = FakePartnerApplications()
    monkeypatch.setattr(server.db, "partner_applications", fake_partner_applications)

    inquiry = server.PlanInquiryCreate(
        plan_type="enterprise",
        intake_type="demo",
        company_name="Mennenga Records",
        contact_name="Jake Mennenga",
        contact_email="jake@example.com",
        contact_phone="801-477-0159",
        contact_role="Founder",
        description="Need to book a demo for migration.",
    )

    result = asyncio.run(server.create_plan_inquiry(None, inquiry))

    assert result["plan_type"] == "enterprise"
    assert result["user_email"] == "jake@example.com"
    assert result["user_name"] == "Jake Mennenga"
    assert fake_partner_applications.inserted_docs[0]["intake_type"] == "demo"
    assert fake_partner_applications.inserted_docs[0]["contact_phone"] == "801-477-0159"


def test_serialize_partner_application_converts_object_ids():
    application = {
        "_id": server.ObjectId("507f1f77bcf86cd799439012"),
        "user_id": server.ObjectId("507f1f77bcf86cd799439013"),
        "status": "pending",
    }

    serialized = server.serialize_partner_application(application)

    assert serialized["_id"] == "507f1f77bcf86cd799439012"
    assert serialized["user_id"] == "507f1f77bcf86cd799439013"
    assert serialized["status"] == "pending"


def test_serialize_label_site_builds_public_url_and_orders_entries():
    site = {
        "slug": "holyhouserecords",
        "label_name": "Holy House Records",
        "active": True,
        "white_label_signups_enabled": False,
        "owner_user_id": server.ObjectId("507f1f77bcf86cd799439014"),
        "owner_team_id": server.ObjectId("507f1f77bcf86cd799439015"),
        "staff": [
            {"name": "Jordan", "title": "A&R", "order_index": 2},
            {"name": "Alex", "title": "CEO", "order_index": 1},
        ],
        "artists": [
            {"name": "Night Bloom", "headline": "Dream-pop duo", "order_index": 2},
            {"name": "Skyline", "headline": "Pop artist", "order_index": 1},
        ],
    }

    serialized = server.serialize_label_site(site)

    assert serialized["public_url"].endswith("/holyhouserecords")
    assert serialized["owner_user_id"] == "507f1f77bcf86cd799439014"
    assert serialized["owner_team_id"] == "507f1f77bcf86cd799439015"
    assert serialized["white_label_signups_enabled"] is False
    assert [item["name"] for item in serialized["staff"]] == ["Alex", "Jordan"]
    assert [item["name"] for item in serialized["artists"]] == ["Skyline", "Night Bloom"]


def test_serialize_artist_site_builds_public_url_and_normalizes_status():
    site = {
        "slug": "artistname",
        "artist_name": "Artist Name",
        "payment_status": "PAID",
        "active": 1,
        "owner_user_id": server.ObjectId("507f1f77bcf86cd799439016"),
    }

    serialized = server.serialize_artist_site(site)

    assert serialized["public_url"].endswith("/artistname")
    assert serialized["payment_status"] == "paid"
    assert serialized["active"] is True
    assert serialized["owner_user_id"] == "507f1f77bcf86cd799439016"


def test_sourceaudio_claims_request_falls_back_when_configured_endpoint_is_empty(monkeypatch):
    calls = []

    async def fake_sourceaudio_request(endpoint, payload):
        calls.append((endpoint, payload))
        if endpoint == "/api/contentid/claim":
            return {"claim": [], "res": {"count": 0}}
        if endpoint == "/api/contentid/claims":
            return {
                "claim": {
                    "claim_id": "claim-1",
                    "video_id": "video-1",
                    "channel_id": "channel-1",
                    "track_id": 7640946,
                    "released": 0,
                },
                "res": {"count": 1},
            }
        raise AssertionError(f"Unexpected endpoint {endpoint}")

    monkeypatch.setattr(server, "SOURCEAUDIO_CLAIMS_ENDPOINT", "/api/contentid/claim")
    monkeypatch.setattr(server, "sourceaudio_request", fake_sourceaudio_request)

    result = asyncio.run(server.sourceaudio_claims_request({"track_id": 7640946}))

    assert [endpoint for endpoint, _payload in calls] == ["/api/contentid/claim", "/api/contentid/claims"]
    assert calls[0][1] == {"track_id": 7640946}
    assert result["claim"] == result["claims"]
    assert result["claim"][0]["claim_id"] == "claim-1"


def test_sourceaudio_claim_helpers_keep_claim_ids_separate_from_import_ids():
    assert server._sourceaudio_upload_id_from_response({"upload_id": 51223}) == "51223"
    assert server._sourceaudio_claim_ids_from_value("claim-1, claim-2; claim-1") == ["claim-1", "claim-2"]

    serialized = server.serialize_youtube_resolution_case({
        "id": "case-1",
        "type": "application",
        "status": "SOURCEAUDIO_SUBMITTED",
        "sourceaudio_track_id": "51223",
        "sourceaudio_import_job_id": "job-1",
        "sourceaudio_claim_ids": ["real-claim-1"],
        "sourceaudio_claims": [{"claim_id": "real-claim-1", "video_id": "video-1"}],
    })

    assert serialized["sourceaudio_track_id"] == "51223"
    assert serialized["sourceaudio_import_job_id"] == "job-1"
    assert serialized["sourceaudio_claim_ids"] == ["real-claim-1"]
    assert serialized["sourceaudio_claims"][0]["claim_id"] == "real-claim-1"


def test_release_update_is_split_only_allows_unchanged_full_payload():
    existing_release = {
        "title": "Night Run",
        "genre": "Hip-Hop/Rap",
        "language": "English",
        "release_date": "2026-06-01",
        "collaborator_splits": [],
        "owner_split_percent": 100,
        "tracks": [{"title": "Night Run", "track_number": 1, "audio_path": "uploads/audio.wav"}],
    }
    update_dict = {
        "title": "Night Run",
        "genre": "Hip-Hop/Rap",
        "language": "English",
        "release_date": "2026-06-01",
        "collaborator_splits": [{"email": "producer@example.com", "share_percent": 10}],
        "owner_split_percent": 90,
        "tracks": [{"title": "Night Run", "track_number": 1, "audio_path": "uploads/audio.wav"}],
        "updated_at": "2026-05-17T19:30:00+00:00",
    }

    assert server.release_update_is_split_only(update_dict, existing_release) is True


def test_release_update_is_split_only_rejects_metadata_changes():
    existing_release = {
        "title": "Night Run",
        "genre": "Hip-Hop/Rap",
        "collaborator_splits": [],
        "owner_split_percent": 100,
    }
    update_dict = {
        "title": "Night Run Deluxe",
        "genre": "Hip-Hop/Rap",
        "collaborator_splits": [{"email": "producer@example.com", "share_percent": 10}],
        "owner_split_percent": 90,
        "updated_at": "2026-05-17T19:30:00+00:00",
    }

    assert server.release_update_is_split_only(update_dict, existing_release) is False


def test_tonegrid_settings_fall_back_to_sandbox_specific_env(monkeypatch):
    monkeypatch.setenv("TONEGRID_ENV", "sandbox")
    monkeypatch.delenv("TONEGRID_API_KEY", raising=False)
    monkeypatch.delenv("TONEGRID_API_BASE_URL", raising=False)
    monkeypatch.delenv("TONEGRID_WEBHOOK_SECRET", raising=False)
    monkeypatch.setenv("TONEGRID_SANDBOX_API_KEY", "sandbox-key-123")
    monkeypatch.setenv("TONEGRID_SANDBOX_API_BASE_URL", "https://sandbox.example/api")
    monkeypatch.setenv("TONEGRID_SANDBOX_WEBHOOK_SECRET", "sandbox-secret")

    assert server._tonegrid_setting("API_KEY") == "sandbox-key-123"
    assert server._tonegrid_setting("API_BASE_URL") == "https://sandbox.example/api"
    assert server._tonegrid_setting("WEBHOOK_SECRET") == "sandbox-secret"


def test_tonegrid_settings_use_live_specific_env_and_live_default_url(monkeypatch):
    monkeypatch.setenv("TONEGRID_ENV", "live")
    monkeypatch.setenv("TONEGRID_API_KEY", "generic-key-should-not-win")
    monkeypatch.delenv("TONEGRID_API_BASE_URL", raising=False)
    monkeypatch.setenv("TONEGRID_LIVE_API_KEY", "live-key-123")

    assert server._tonegrid_setting("API_KEY") == "live-key-123"
    assert server._tonegrid_default_api_base_url() == "https://api.tonegrid.pro"


def test_tonegrid_settings_support_demo_specific_env(monkeypatch):
    monkeypatch.setenv("TONEGRID_ENV", "demo")
    monkeypatch.delenv("TONEGRID_API_KEY", raising=False)
    monkeypatch.setenv("TONEGRID_SANDBOX_API_KEY", "sandbox-demo-fallback")
    monkeypatch.setenv("TONEGRID_DEMO_API_KEY", "demo-key-123")

    assert server._tonegrid_setting("API_KEY") == "demo-key-123"
    assert server._tonegrid_default_api_base_url() == "https://api-sandbox.tonegrid.pro/api"


def test_tonegrid_demo_env_falls_back_to_sandbox_specific_env(monkeypatch):
    monkeypatch.setenv("TONEGRID_ENV", "demo")
    monkeypatch.delenv("TONEGRID_API_KEY", raising=False)
    monkeypatch.delenv("TONEGRID_DEMO_API_KEY", raising=False)
    monkeypatch.setenv("TONEGRID_SANDBOX_API_KEY", "sandbox-demo-fallback")

    assert server._tonegrid_setting("API_KEY") == "sandbox-demo-fallback"


def test_tonegrid_normalize_api_key_strips_wrappers():
    assert server._tonegrid_normalize_api_key("Authorization: Bearer sandbox-key-123") == "sandbox-key-123"
    assert server._tonegrid_normalize_api_key("X-Api-Key: sandbox-key-123") == "sandbox-key-123"


def test_tonegrid_headers_honor_configured_auth_header(monkeypatch):
    monkeypatch.setattr(server, "TONEGRID_API_KEY", "sandbox-key-123")
    monkeypatch.setattr(server, "TONEGRID_AUTH_HEADER", "X-Api-Key")
    monkeypatch.setattr(server, "TONEGRID_AUTH_SCHEME", "Bearer")

    headers = server.tonegrid_headers("idem-123")

    assert headers["Authorization"] == "Bearer sandbox-key-123"
    assert headers["X-Api-Key"] == "sandbox-key-123"
    assert headers["Idempotency-Key"] == "idem-123"


def test_trb_public_base_url_normalizes_api_path_and_dead_api_subdomain():
    assert server._normalize_trb_public_base_url("https://therecordbase.com/api") == "https://therecordbase.com"
    assert server._normalize_trb_public_base_url("https://api.therecordbase.com") == "https://therecordbase.com"
    assert server._normalize_trb_public_base_url("https://admin.therecordbase.com") == "https://therecordbase.com"


def test_tonegrid_sync_credits_fetches_track_ids_and_preserves_writer_roles(monkeypatch):
    calls = []
    updates = []
    release = {
        "id": "release-1",
        "title": "Credit Sync",
        "tonegrid_release_uuid": "tg-release-1",
        "tracks": [
            {
                "track_number": 1,
                "title": "Track One",
                "credits": [
                    {"name": "Composer One", "role": "Composer"},
                    {"name": "Lyricist One", "role": "Lyricist"},
                    {"name": "Producer One", "role": "Producer"},
                ],
            }
        ],
    }

    class FakeReleases:
        async def update_one(self, query, update):
            updates.append({"query": query, "update": update})
            return SimpleNamespace(modified_count=1)

    def fake_tonegrid_request(method, path, *, json_payload=None, idempotency_key=None):
        calls.append({"method": method, "path": path, "json_payload": json_payload, "idempotency_key": idempotency_key})
        if method == "GET" and path == "/releases/tg-release-1/tracks":
            return {"status_code": 200, "body": {"tracks": [{"uuid": "tg-track-1", "title": "Track One", "position": 1}]}, "headers": {}}
        if method == "POST" and path == "/writers":
            name = json_payload["name"]
            return {"status_code": 201, "body": {"data": {"writer": {"uuid": f"writer-{name.lower().replace(' ', '-')}"}}}, "headers": {}}
        if method == "PUT" and path == "/tracks/tg-track-1/writers":
            return {"status_code": 200, "body": {"success": True}, "headers": {}}
        if method == "PUT" and path == "/tracks/tg-track-1/collaborators":
            return {"status_code": 200, "body": {"success": True}, "headers": {}}
        raise AssertionError(f"unexpected ToneGrid call {method} {path}")

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=FakeReleases()))
    monkeypatch.setattr(server, "tonegrid_request", fake_tonegrid_request)

    result = asyncio.run(server.tonegrid_sync_credits(release, "payloadhash123456"))

    writer_call = next(call for call in calls if call["path"] == "/tracks/tg-track-1/writers")
    assert writer_call["json_payload"]["writers"] == [
        {"writer_uuid": "writer-composer-one", "role": "composer", "composer_share_percent": 50.0, "master_share_percent": 0},
        {"writer_uuid": "writer-lyricist-one", "role": "lyricist", "composer_share_percent": 50.0, "master_share_percent": 0},
    ]
    collaborator_call = next(call for call in calls if call["path"] == "/tracks/tg-track-1/collaborators")
    assert collaborator_call["json_payload"]["collaborators"] == [{"name": "Producer One", "role": "producer", "credit_order": 3}]
    assert result["track_writers"]
    assert any((update["update"].get("$set") or {}).get("tonegrid_tracks") for update in updates)


def test_tonegrid_config_rejects_record_base_api_base_url(monkeypatch):
    monkeypatch.setattr(server, "TONEGRID_ENV", "live")
    monkeypatch.setattr(server, "TONEGRID_API_KEY", "live-key-123")
    monkeypatch.setattr(server, "TONEGRID_API_BASE_URL", "https://admin.therecordbase.com/api")

    with pytest.raises(server.HTTPException) as exc_info:
        server.require_tonegrid_configured()

    assert exc_info.value.status_code == 500
    assert exc_info.value.detail["message"] == "ToneGrid API base URL is pointed at The Record Base instead of ToneGrid"
    assert exc_info.value.detail["expected_live"] == "https://api.tonegrid.pro"


def test_tonegrid_payload_includes_created_by_from_release_owner():
    release = {
        "id": "release-1",
        "title": "Created By Release",
        "genre": "Pop",
        "release_date": "2026-07-01",
        "label_name": "The Record Base",
        "language": "en",
        "user_id": "owner-user-1",
        "primary_artists": ["Artist One"],
        "primary_artists_full": [{"name": "Artist One", "spotifyUri": "spotify:artist:spotify-primary"}],
        "credits": [{"name": "Producer One", "role": "Producer"}],
        "songwriter_names": ["Writer One"],
        "tracks": [
            {
                "track_number": 1,
                "title": "Track One",
                "audio_url": "https://example.com/audio.mp3",
                "credits": [{"name": "Mixer One", "role": "Mix Engineer"}],
                "songwriter_names": ["Writer One"],
            }
        ],
    }

    payload = server.build_tonegrid_release_payload(release)

    assert payload["created_by"] == "owner-user-1"
    assert payload["created_by_id"] == "owner-user-1"
    assert payload["created_by_user_id"] == "owner-user-1"
    assert payload["created_by_name"] == "owner-user-1"
    assert payload["metadata"]["created_by"] == "owner-user-1"
    assert payload["metadata"]["created_by_id"] == "owner-user-1"
    assert payload["metadata"]["created_by_user_id"] == "owner-user-1"
    assert payload["source"]["created_by"] == "owner-user-1"
    assert payload["source"]["created_by_id"] == "owner-user-1"
    assert payload["source"]["created_by_user_id"] == "owner-user-1"
    assert payload["metadata"]["trb"]["created_by"] == "owner-user-1"
    assert payload["metadata"]["trb"]["created_by_id"] == "owner-user-1"
    assert payload["metadata"]["trb"]["created_by_user_id"] == "owner-user-1"


def test_tonegrid_created_by_falls_back_when_owner_is_missing():
    release = {
        "assigned_artist_name": "Fallback Artist",
        "label_name": "Fallback Label",
    }

    assert server.tonegrid_created_by(release) == "Fallback Artist"
    assert server.tonegrid_created_by({"label_name": "Fallback Label"}) == "Fallback Label"
    assert server.tonegrid_created_by({}) == "trb_system"


def test_tonegrid_created_by_integrity_error_detection():
    exc = server.HTTPException(
        status_code=502,
        detail={
            "message": "Ingest failed: SQLSTATE[23000]: Integrity constraint violation: 1048 Column 'created_by' cannot be null",
            "body": {
                "success": False,
                "error": "Ingest failed: SQLSTATE[23000]: Integrity constraint violation: 1048 Column 'created_by' cannot be null",
            },
        },
    )

    assert server.tonegrid_is_created_by_integrity_error(exc) is True


def test_tonegrid_dsp_inactive_error_detection():
    exc = server.HTTPException(
        status_code=404,
        detail={
            "message": "DSP 'spotify' not found or inactive.",
            "body": {"success": False, "error": "DSP 'spotify' not found or inactive."},
        },
    )

    assert server.tonegrid_is_dsp_inactive_error(exc) is True
    assert server.tonegrid_inactive_dsp_slug_from_error(exc.detail) == "spotify"


def test_tonegrid_active_ddex_dsp_slug_uses_matrix_fallback(monkeypatch):
    calls = []

    def fake_tonegrid_request(method, path, *, json_payload=None, idempotency_key=None):
        calls.append({"method": method, "path": path})
        return {
            "status_code": 200,
            "body": {
                "success": True,
                "data": {
                    "dsps": [
                        {"slug": "spotify", "is_active": False, "delivery_method": "ddex_sftp_direct", "ddex_ern_version": "4.3"},
                        {"slug": "applemusic", "is_active": True, "delivery_method": "ddex_sftp_direct", "ddex_ern_version": "4.3"},
                    ]
                },
            },
            "headers": {},
        }

    monkeypatch.setattr(server, "tonegrid_request", fake_tonegrid_request)

    assert asyncio.run(server.tonegrid_active_ddex_dsp_slug("spotify")) == "applemusic"
    assert calls[0]["path"] == "/supply-chain/dsps"


def test_tonegrid_active_dsp_slugs_include_all_active_matrix_entries():
    dsps = [
        {"slug": "spotify", "is_active": False, "delivery_method": "ddex_sftp_direct", "ddex_ern_version": "4.3"},
        {"slug": "applemusic", "is_active": True, "delivery_method": "ddex_sftp_direct", "ddex_ern_version": "4.3"},
        {"slug": "boomplay", "is_active": True, "delivery_method": "partner_routed", "ddex_ern_version": ""},
        {"slug": "tiktok", "is_active": True},
        {"slug": "applemusic", "is_active": True, "delivery_method": "ddex_sftp_direct", "ddex_ern_version": "4.3"},
    ]

    assert server.tonegrid_active_dsp_slugs_from_list(dsps) == ["applemusic", "boomplay", "tiktok"]


def test_tonegrid_dsp_list_extracts_items_shape_and_fallback_has_slugs():
    response = {
        "body": {
            "data": {
                "items": [
                    {"slug": "applemusic", "is_active": True},
                    {"slug": "spotify", "is_active": False},
                ]
            }
        }
    }

    assert server.extract_tonegrid_dsp_list(response) == [
        {"slug": "applemusic", "is_active": True},
        {"slug": "spotify", "is_active": False},
    ]
    assert "applemusic" in server.tonegrid_fallback_dsp_slugs()
    assert "youtubecontentid" in server.tonegrid_fallback_dsp_slugs()
    assert len(server.tonegrid_fallback_dsp_slugs()) == 29


def test_tonegrid_dsp_list_extracts_data_list_and_grouped_shapes():
    data_list_response = {
        "body": {
            "data": [
                {"slug": "spotify", "active": True},
                {"slug": "applemusic", "active": True},
            ]
        }
    }
    grouped_response = {
        "body": {
            "data": {
                "global_streaming": [
                    {"slug": "spotify", "is_active": True},
                    {"slug": "applemusic", "is_active": True},
                ],
                "social": {"items": [{"slug": "tiktok", "enabled": True}]},
            }
        }
    }

    assert [dsp["slug"] for dsp in server.extract_tonegrid_dsp_list(data_list_response)] == ["spotify", "applemusic"]
    assert [dsp["slug"] for dsp in server.extract_tonegrid_dsp_list(grouped_response)] == ["spotify", "applemusic", "tiktok"]


def test_tonegrid_active_dsp_slugs_falls_back_to_distribution_catalog(monkeypatch):
    calls = []

    def fake_tonegrid_request(method, path, *, json_payload=None, idempotency_key=None):
        calls.append({"method": method, "path": path})
        if path == "/supply-chain/dsps":
            return {"status_code": 200, "body": {"data": {"dsps": []}}, "headers": {}}
        if path == "/distribution/dsps":
            return {
                "status_code": 200,
                "body": {"dsps": [{"slug": "spotify"}, {"slug": "apple_music"}]},
                "headers": {},
            }
        raise AssertionError(f"unexpected path {path}")

    monkeypatch.setattr(server, "tonegrid_request", fake_tonegrid_request)

    assert asyncio.run(server.tonegrid_active_dsp_slugs()) == ["spotify", "applemusic"]
    assert [call["path"] for call in calls] == ["/supply-chain/dsps", "/distribution/dsps"]


def test_tonegrid_attach_release_dsps_only_sends_required_dsps_payload(monkeypatch):
    calls = []

    def fake_tonegrid_request(method, path, *, json_payload=None, idempotency_key=None):
        calls.append({"method": method, "path": path, "json_payload": json_payload, "idempotency_key": idempotency_key})
        if path == "/supply-chain/releases/tg-release-1/delivery-plan":
            return {
                "status_code": 200,
                "body": {"data": {"delivery_plan": [{"dsp_slug": "applemusic"}]}},
                "headers": {},
            }
        return {"status_code": 202, "body": {"success": True}, "headers": {}}

    monkeypatch.setattr(server, "tonegrid_request", fake_tonegrid_request)

    result = asyncio.run(
        server.tonegrid_attach_release_dsps(
            "release-1",
            "tg-release-1",
            ["applemusic", "applemusic", " boomplay "],
            "pre-delivery",
        )
    )

    assert [call["path"] for call in calls] == [
        "/releases/tg-release-1/dsps",
        "/supply-chain/releases/tg-release-1/delivery-plan",
    ]
    assert calls[0]["json_payload"] == {"dsps": ["applemusic", "boomplay"]}
    assert server.tonegrid_payload_hash(calls[0]["json_payload"])[:12] in calls[0]["idempotency_key"]
    assert result["payload"] == {"dsps": ["applemusic", "boomplay"]}
    assert result["attached"] is True


def test_tonegrid_attach_release_dsps_returns_attempted_payload_on_validation(monkeypatch):
    def fake_tonegrid_request(method, path, *, json_payload=None, idempotency_key=None):
        raise server.HTTPException(
            status_code=422,
            detail={
                "message": "Validation failed",
                "status_code": 422,
                "body": {"success": False, "errors": {"dsps": ["Provide dsps (array of slugs or ids)."]}},
            },
        )

    monkeypatch.setattr(server, "tonegrid_request", fake_tonegrid_request)

    try:
        asyncio.run(server.tonegrid_attach_release_dsps("release-1", "tg-release-1", ["applemusic"], "pre-delivery"))
    except server.HTTPException as exc:
        assert exc.status_code == 422
        assert exc.detail["attempted_payload"] == {"dsps": ["applemusic"]}
        assert exc.detail["tonegrid_error"]["body"]["errors"]["dsps"] == ["Provide dsps (array of slugs or ids)."]
    else:
        raise AssertionError("Expected ToneGrid validation error")


def test_tonegrid_attach_release_dsps_skips_inactive_dsp_and_retries(monkeypatch):
    calls = []

    def fake_tonegrid_request(method, path, *, json_payload=None, idempotency_key=None):
        calls.append({"method": method, "path": path, "json_payload": json_payload, "idempotency_key": idempotency_key})
        if path == "/releases/tg-release-1/dsps" and "boomplay" in (json_payload or {}).get("dsps", []):
            raise server.HTTPException(
                status_code=422,
                detail={
                    "message": "Validation failed",
                    "status_code": 422,
                    "body": {
                        "success": False,
                        "error": "Validation failed",
                        "errors": {"dsps": ["DSP 'boomplay' not found or inactive."]},
                    },
                },
            )
        if path == "/supply-chain/releases/tg-release-1/delivery-plan":
            return {
                "status_code": 200,
                "body": {"data": {"delivery_plan": [{"dsp_slug": "applemusic"}, {"dsp_slug": "spotify"}]}},
                "headers": {},
            }
        return {"status_code": 202, "body": {"success": True}, "headers": {}}

    monkeypatch.setattr(server, "tonegrid_request", fake_tonegrid_request)

    result = asyncio.run(
        server.tonegrid_attach_release_dsps(
            "release-1",
            "tg-release-1",
            ["boomplay", "applemusic", "spotify"],
            "pre-delivery",
        )
    )

    assert [call["json_payload"] for call in calls if call["path"] == "/releases/tg-release-1/dsps"] == [
        {"dsps": ["boomplay", "applemusic", "spotify"]},
        {"dsps": ["applemusic", "spotify"]},
    ]
    assert result["attached"] is True
    assert result["dsps"] == ["applemusic", "spotify"]
    assert result["requested_dsps"] == ["boomplay", "applemusic", "spotify"]
    assert result["skipped_dsps"][0]["dsp"] == "boomplay"


def test_tonegrid_delivery_plan_active_dsp_slugs_filters_inactive_and_blocked():
    payload = {
        "body": {
            "data": {
                "delivery_plan": [
                    {"dsp": {"slug": "spotify"}, "status": "inactive", "error_message": "DSP 'spotify' not found or inactive."},
                    {"dsp_slug": "applemusic", "status": "pending"},
                    {"slug": "boomplay", "state": "ready"},
                    {"dsp": "tiktok", "is_blocked": True},
                ]
            }
        }
    }

    assert server.tonegrid_delivery_plan_active_dsp_slugs_from_payload(payload) == ["applemusic", "boomplay"]


def test_tonegrid_request_with_active_dsp_fallback_retries_inactive_dsp(monkeypatch):
    calls = []

    def fake_tonegrid_request(method, path, *, json_payload=None, idempotency_key=None):
        calls.append({"method": method, "path": path})
        if path == "/releases/tg-release-1/ddex/validate/spotify":
            raise server.HTTPException(
                status_code=400,
                detail={"message": "DSP 'spotify' not found or inactive.", "body": {"error": "DSP 'spotify' not found or inactive."}},
            )
        if path == "/supply-chain/dsps":
            return {
                "status_code": 200,
                "body": {
                    "data": {
                        "dsps": [
                            {"slug": "spotify", "is_active": False, "delivery_method": "ddex_sftp_direct", "ddex_ern_version": "4.3"},
                            {"slug": "applemusic", "is_active": True, "delivery_method": "ddex_sftp_direct", "ddex_ern_version": "4.3"},
                        ]
                    }
                },
                "headers": {},
            }
        if path == "/releases/tg-release-1/ddex/validate/applemusic":
            return {"status_code": 200, "body": {"valid": True}, "headers": {}}
        raise AssertionError(f"unexpected path {path}")

    monkeypatch.setattr(server, "tonegrid_request", fake_tonegrid_request)

    response, used_dsp, requested_dsp = asyncio.run(
        server.tonegrid_request_with_active_dsp_fallback(
            "GET",
            "tg-release-1",
            "/releases/{release_uuid}/ddex/validate/{dsp}",
            "spotify",
        )
    )

    assert response["body"]["valid"] is True
    assert response["fallback_dsp"] == "applemusic"
    assert used_dsp == "applemusic"
    assert requested_dsp == "spotify"
    assert [call["path"] for call in calls] == [
        "/releases/tg-release-1/ddex/validate/spotify",
        "/supply-chain/dsps",
        "/releases/tg-release-1/ddex/validate/applemusic",
    ]


def test_tonegrid_release_api_fallback_creates_release_and_tracks(monkeypatch):
    calls = []

    async def fake_save_sync_step(*args, **kwargs):
        return None

    def fake_tonegrid_request(method, path, *, json_payload=None, idempotency_key=None):
        calls.append({"method": method, "path": path, "json_payload": json_payload, "idempotency_key": idempotency_key})
        if path == "/releases":
            return {"status_code": 201, "body": {"release": {"uuid": "tg-release-1", "title": json_payload["title"]}}, "headers": {}}
        if path == "/releases/tg-release-1/tracks":
            return {"status_code": 201, "body": {"track": {"uuid": "tg-track-1", "title": json_payload["title"]}}, "headers": {}}
        raise AssertionError(f"unexpected path {path}")

    release = {
        "id": "release-1",
        "title": "Fallback Release",
        "genre": "Pop",
        "release_date": "2026-07-01",
        "label_name": "The Record Base",
        "language": "en",
        "user_id": "owner-user-1",
        "primary_artists": ["Artist One"],
        "primary_artists_full": [{"name": "Artist One", "spotifyUri": "spotify:artist:spotify-primary"}],
        "credits": [{"name": "Producer One", "role": "Producer"}],
        "songwriter_names": ["Writer One"],
        "tracks": [
            {
                "track_number": 1,
                "title": "Track One",
                "audio_url": "https://example.com/audio.mp3",
                "credits": [{"name": "Mixer One", "role": "Mix Engineer"}],
                "songwriter_names": ["Writer One"],
            }
        ],
    }
    payload = server.build_tonegrid_release_payload(release)
    payload_hash = server.tonegrid_payload_hash(payload)

    monkeypatch.setattr(server, "tonegrid_save_sync_step", fake_save_sync_step)
    monkeypatch.setattr(server, "tonegrid_request", fake_tonegrid_request)

    response = asyncio.run(server.tonegrid_create_release_via_catalog_api("release-1", release, payload, payload_hash))

    assert response["body"]["data"]["release"]["uuid"] == "tg-release-1"
    assert response["body"]["data"]["tracks"][0]["uuid"] == "tg-track-1"
    assert calls[0]["path"] == "/releases"
    assert calls[0]["json_payload"]["label"] == "The Record Base"
    assert calls[0]["json_payload"]["type"] == "single"
    assert calls[0]["idempotency_key"].startswith("trb.release.release-1.tonegrid.release-api.v2.")
    assert "created_by" not in calls[0]["json_payload"]
    assert "primary_artists" not in calls[0]["json_payload"]
    assert "credits" not in calls[0]["json_payload"]
    assert "writers" not in calls[0]["json_payload"]
    assert "artwork_url" not in calls[0]["json_payload"]
    assert calls[1]["path"] == "/releases/tg-release-1/tracks"
    assert calls[1]["json_payload"]["position"] == 1
    assert calls[1]["idempotency_key"].startswith("trb.release.release-1.tonegrid.release-api.track.v2.1.")
    assert "audio_url" not in calls[1]["json_payload"]
    assert "primary_artists" not in calls[1]["json_payload"]
    assert "credits" not in calls[1]["json_payload"]
    assert "writers" not in calls[1]["json_payload"]


def test_tonegrid_release_api_empty_500_falls_back_to_minimal_ingestion(monkeypatch):
    calls = []

    async def fake_save_sync_step(*args, **kwargs):
        return None

    def fake_tonegrid_request(method, path, *, json_payload=None, idempotency_key=None):
        calls.append({"method": method, "path": path, "json_payload": json_payload, "idempotency_key": idempotency_key})
        if path == "/releases":
            raise server.HTTPException(
                status_code=server.TONEGRID_UPSTREAM_ERROR_STATUS,
                detail={
                    "message": "ToneGrid live returned HTTP 500 with an empty response body for POST /releases",
                    "status_code": 500,
                    "method": "POST",
                    "path": "/releases",
                    "body": {"success": False, "empty_response": True},
                },
            )
        if path == "/ingestion/json":
            return {
                "status_code": 201,
                "body": {
                    "success": True,
                    "data": {
                        "ingestion_job_id": "job-1",
                        "release": {"uuid": "tg-release-1", "title": json_payload["title"], "type": json_payload["type"]},
                        "tracks": [{"uuid": "tg-track-1", "title": "Track One", "track_number": 1}],
                    },
                },
                "headers": {},
            }
        raise AssertionError(f"unexpected path {path}")

    release = {
        "id": "release-1",
        "title": "Fallback Release",
        "genre": "Pop",
        "release_date": "2026-07-01",
        "label_name": "The Record Base",
        "language": "en",
        "user_id": "owner-user-1",
        "created_by_email": "owner@example.com",
        "primary_artists": ["Artist One"],
        "tracks": [{"track_number": 1, "title": "Track One", "isrc": "QZTBB2600171", "audio_url": "https://example.com/audio.mp3"}],
    }
    payload = server.build_tonegrid_release_payload(release)
    payload_hash = server.tonegrid_payload_hash(payload)

    monkeypatch.setattr(server, "tonegrid_save_sync_step", fake_save_sync_step)
    monkeypatch.setattr(server, "tonegrid_request", fake_tonegrid_request)

    response = asyncio.run(server.tonegrid_create_release_via_catalog_api("release-1", release, payload, payload_hash))

    assert [call["path"] for call in calls] == ["/releases", "/ingestion/json"]
    assert calls[1]["json_payload"]["title"] == "Fallback Release"
    assert calls[1]["json_payload"]["type"] == "single"
    assert calls[1]["json_payload"]["tracks"] == [{
        "title": "Track One",
        "track_number": 1,
        "isrc": "QZTBB2600171",
        "explicit": False,
        "language": "en",
        "created_by": "owner@example.com",
        "createdBy": "owner@example.com",
        "created_by_name": "owner@example.com",
        "createdByName": "owner@example.com",
        "created_by_id": "owner-user-1",
        "createdById": "owner-user-1",
        "created_by_user_id": "owner-user-1",
        "createdByUserId": "owner-user-1",
        "user_id": "owner-user-1",
        "owner_user_id": "owner-user-1",
        "created_by_email": "owner@example.com",
        "createdByEmail": "owner@example.com",
        "submitted_by": "owner@example.com",
        "submittedBy": "owner@example.com",
        "submitted_by_user_id": "owner-user-1",
        "submittedByUserId": "owner-user-1",
    }]
    assert calls[1]["json_payload"]["created_by"] == "owner@example.com"
    assert calls[1]["json_payload"]["createdBy"] == "owner@example.com"
    assert calls[1]["json_payload"]["created_by_id"] == "owner-user-1"
    assert calls[1]["json_payload"]["createdById"] == "owner-user-1"
    assert calls[1]["json_payload"]["created_by_user_id"] == "owner-user-1"
    assert calls[1]["json_payload"]["createdByUserId"] == "owner-user-1"
    assert calls[1]["json_payload"]["created_by_email"] == "owner@example.com"
    assert calls[1]["json_payload"]["source"]["created_by"] == "owner@example.com"
    assert calls[1]["json_payload"]["metadata"]["created_by"] == "owner@example.com"
    assert calls[1]["idempotency_key"].startswith("trb.release.release-1.tonegrid.minimal-ingestion.v4.")
    assert response["body"]["data"]["release"]["uuid"] == "tg-release-1"
    assert response["body"]["data"]["fallback"] == "minimal_ingestion_json"
    assert response["body"]["data"]["release_api_error"]["path"] == "/releases"


def test_tonegrid_minimal_ingestion_created_by_error_falls_back_to_ddex(monkeypatch):
    calls = []
    xml_calls = []

    async def fake_save_sync_step(*args, **kwargs):
        return None

    def fake_tonegrid_request(method, path, *, json_payload=None, idempotency_key=None):
        calls.append({"method": method, "path": path, "json_payload": json_payload, "idempotency_key": idempotency_key})
        if path == "/releases":
            raise server.HTTPException(
                status_code=server.TONEGRID_UPSTREAM_ERROR_STATUS,
                detail={
                    "message": "ToneGrid live returned HTTP 500 with an empty response body for POST /releases",
                    "status_code": 500,
                    "method": "POST",
                    "path": "/releases",
                    "body": {"success": False, "empty_response": True},
                },
            )
        if path == "/ingestion/json":
            raise server.HTTPException(
                status_code=server.TONEGRID_UPSTREAM_ERROR_STATUS,
                detail={
                    "message": "Ingest failed: SQLSTATE[23000]: Integrity constraint violation: 1048 Column 'created_by' cannot be null",
                    "status_code": 500,
                    "method": "POST",
                    "path": "/ingestion/json",
                    "body": {"success": False, "error": "Ingest failed: SQLSTATE[23000]: Integrity constraint violation: 1048 Column 'created_by' cannot be null"},
                },
            )
        raise AssertionError(f"unexpected path {path}")

    def fake_tonegrid_request_xml(method, path, xml_payload, *, idempotency_key=None):
        xml_calls.append({"method": method, "path": path, "xml_payload": xml_payload, "idempotency_key": idempotency_key})
        return {
            "status_code": 202,
            "body": {
                "success": True,
                "data": {
                    "ingestion_job_id": "job-ddex-1",
                    "state": "received",
                    "ddex_message_id": "TRB-MSG-1",
                    "ddex_ern_version": "4.3",
                },
            },
            "headers": {},
        }

    release = {
        "id": "release-1",
        "title": "DDEX Fallback",
        "genre": "Pop",
        "release_date": "2026-07-01",
        "label_name": "The Record Base",
        "language": "en",
        "user_id": "owner-user-1",
        "primary_artists": ["Artist One"],
        "artwork_url": "https://example.com/art.jpg",
        "tracks": [{"track_number": 1, "title": "Track One", "isrc": "QZTBB2600171", "audio_url": "https://example.com/audio.wav"}],
    }
    payload = server.build_tonegrid_release_payload(release)
    payload_hash = server.tonegrid_payload_hash(payload)

    monkeypatch.setattr(server, "tonegrid_save_sync_step", fake_save_sync_step)
    monkeypatch.setattr(server, "tonegrid_request", fake_tonegrid_request)
    monkeypatch.setattr(server, "tonegrid_request_xml", fake_tonegrid_request_xml)

    response = asyncio.run(server.tonegrid_create_release_via_catalog_api("release-1", release, payload, payload_hash))

    assert [call["path"] for call in calls] == ["/releases", "/ingestion/json"]
    assert xml_calls[0]["path"] == "/ingestion/ddex"
    assert "NewReleaseMessage" in xml_calls[0]["xml_payload"]
    assert "<Image>" in xml_calls[0]["xml_payload"]
    assert "https://example.com/art.jpg" in xml_calls[0]["xml_payload"]
    assert xml_calls[0]["idempotency_key"].startswith("trb.release.release-1.tonegrid.ddex-ingestion.v1.")
    assert response["body"]["data"]["fallback"] == "ddex_ingestion_xml"
    assert response["body"]["data"]["ingestion_job_id"] == "job-ddex-1"


def test_tonegrid_ingestion_job_refresh_stores_resulting_release_id(monkeypatch):
    updates = []
    release = {"id": "release-1", "tonegrid_ingestion_job_id": "job-ddex-1"}

    class FakeReleases:
        async def update_one(self, query, update):
            updates.append({"query": query, "update": update})
            return SimpleNamespace(modified_count=1)

    async def fake_tonegrid_call_step(release_id, step, method, path, **kwargs):
        assert step == "ingestion_job_status"
        assert method == "GET"
        assert path == "/ingestion/jobs/job-ddex-1"
        return {
            "status_code": 200,
            "body": {
                "success": True,
                "data": {
                    "state": "accepted",
                    "resulting_release_id": "tg-release-1",
                },
            },
            "headers": {},
        }

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=FakeReleases()))
    monkeypatch.setattr(server, "tonegrid_call_step", fake_tonegrid_call_step)

    body = asyncio.run(server.tonegrid_refresh_ingestion_job_status(release))

    assert body["data"]["resulting_release_id"] == "tg-release-1"
    update_fields = updates[-1]["update"]["$set"]
    assert update_fields["tonegrid_release_uuid"] == "tg-release-1"
    assert update_fields["tonegrid_status"] == "ingestion_accepted"
    assert update_fields["tonegrid_last_error"] is None


def test_tonegrid_ingestion_job_refresh_runs_companion_sync_after_release_id(monkeypatch):
    updates = []
    companion_calls = []
    release = {
        "id": "release-1",
        "title": "Accepted DDEX",
        "tonegrid_ingestion_job_id": "job-ddex-1",
        "status": "approved",
        "moderation_status": "CLEARED",
        "genre": "Pop",
        "release_date": "2026-07-01",
        "language": "en",
        "label_name": "The Record Base",
        "artwork_url": "https://cdn.example.com/artwork.jpg",
        "primary_artists": ["Artist One"],
        "tracks": [{"track_number": 1, "title": "Track One", "audio_url": "https://cdn.example.com/audio.wav"}],
    }

    class FakeReleases:
        def __init__(self, doc):
            self.doc = dict(doc)

        async def find_one(self, query, projection=None):
            return dict(self.doc)

        async def update_one(self, query, update):
            updates.append({"query": query, "update": update})
            self.doc.update((update or {}).get("$set") or {})
            return SimpleNamespace(modified_count=1)

    async def fake_tonegrid_call_step(release_id, step, method, path, **kwargs):
        assert path == "/ingestion/jobs/job-ddex-1"
        return {
            "status_code": 200,
            "body": {"success": True, "data": {"state": "accepted", "resulting_release_id": "tg-release-1"}},
            "headers": {},
        }

    async def fake_companion_sync(release_doc, release_uuid, payload, mode):
        companion_calls.append({"release": release_doc, "release_uuid": release_uuid, "payload": payload, "mode": mode})
        return {"tracks": {"audio_uploads": [{"track_uuid": "tg-track-1"}]}}

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=FakeReleases(release)))
    monkeypatch.setattr(server, "tonegrid_call_step", fake_tonegrid_call_step)
    monkeypatch.setattr(server, "tonegrid_sync_companion_data", fake_companion_sync)

    body = asyncio.run(server.tonegrid_refresh_ingestion_job_status(release))

    assert body["data"]["resulting_release_id"] == "tg-release-1"
    assert body["companion_sync"]["tracks"]["audio_uploads"][0]["track_uuid"] == "tg-track-1"
    assert companion_calls[0]["release_uuid"] == "tg-release-1"
    assert companion_calls[0]["payload"]["artwork_url"] == "https://cdn.example.com/artwork.jpg"
    assert companion_calls[0]["payload"]["tracks"][0]["title"] == "Track One"


def test_tonegrid_payload_includes_every_album_track():
    release = {
        "id": "release-ep-1",
        "title": "Two Song EP",
        "genre": "Hip-Hop/Rap",
        "release_date": "2026-07-01",
        "label_name": "The Record Base",
        "language": "en",
        "primary_artists": ["Artist One"],
        "tracks": [
            {
                "track_number": 1,
                "title": "Walk With Him",
                "isrc": "QZTBB2600171",
                "audio_url": "https://cdn.example.com/walk-with-him.wav",
            },
            {
                "track_number": 2,
                "title": "Too Much Noise",
                "isrc": "QT4K42666287",
                "audio_url": "https://cdn.example.com/too-much-noise.wav",
            },
        ],
    }

    payload = server.build_tonegrid_release_payload(release)

    assert [track["title"] for track in payload["tracks"]] == ["Walk With Him", "Too Much Noise"]
    assert [track["isrc"] for track in payload["tracks"]] == ["QZTBB2600171", "QT4K42666287"]
    assert [track["position"] for track in payload["tracks"]] == [1, 2]
    assert [track["audio_url"] for track in payload["tracks"]] == [
        "https://cdn.example.com/walk-with-him.wav",
        "https://cdn.example.com/too-much-noise.wav",
    ]


def test_tonegrid_existing_release_creates_missing_album_tracks(monkeypatch):
    calls = []
    updates = []
    release = {
        "id": "release-ep-1",
        "title": "Two Song EP",
        "genre": "Hip-Hop/Rap",
        "release_date": "2026-07-01",
        "label_name": "The Record Base",
        "language": "en",
        "primary_artists": ["Artist One"],
        "tonegrid_release_uuid": "tg-release-1",
        "tonegrid_tracks": [{"uuid": "tg-track-1", "track_number": 1, "title": "Walk With Him", "isrc": "QZTBB2600171"}],
        "tracks": [
            {
                "track_number": 1,
                "title": "Walk With Him",
                "isrc": "QZTBB2600171",
                "audio_url": "https://cdn.example.com/walk-with-him.wav",
            },
            {
                "track_number": 2,
                "title": "Too Much Noise",
                "isrc": "QT4K42666287",
                "audio_url": "https://cdn.example.com/too-much-noise.wav",
            },
        ],
    }
    payload = server.build_tonegrid_release_payload(release)
    payload_hash = server.tonegrid_payload_hash(payload)

    class FakeReleases:
        def __init__(self, doc):
            self.doc = dict(doc)

        async def find_one(self, query, projection=None):
            return dict(self.doc)

        async def update_one(self, query, update):
            updates.append(update)
            self.doc.update((update or {}).get("$set") or {})
            return SimpleNamespace(modified_count=1)

    def fake_tonegrid_request(method, path, *, json_payload=None, idempotency_key=None):
        calls.append({"method": method, "path": path, "json_payload": json_payload, "idempotency_key": idempotency_key})
        if method == "GET" and path == "/releases/tg-release-1/tracks":
            return {"status_code": 200, "body": {"tracks": [{"uuid": "tg-track-1", "position": 1, "title": "Walk With Him", "isrc": "QZTBB2600171"}]}, "headers": {}}
        if method == "POST" and path == "/releases/tg-release-1/tracks":
            return {"status_code": 201, "body": {"track": {"uuid": "tg-track-2", "position": 2, "title": json_payload["title"], "isrc": json_payload["isrc"]}}, "headers": {}}
        raise AssertionError(f"unexpected ToneGrid call {method} {path}")

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=FakeReleases(release)))
    monkeypatch.setattr(server, "tonegrid_request", fake_tonegrid_request)

    result = asyncio.run(server.tonegrid_sync_release_tracks(release, "tg-release-1", payload, payload_hash, create_missing=True))

    created_calls = [call for call in calls if call["method"] == "POST"]
    assert len(created_calls) == 1
    assert created_calls[0]["json_payload"]["title"] == "Too Much Noise"
    assert created_calls[0]["json_payload"]["position"] == 2
    assert created_calls[0]["json_payload"]["isrc"] == "QT4K42666287"
    assert "audio_url" not in created_calls[0]["json_payload"]
    assert result["created_tracks"][0]["uuid"] == "tg-track-2"
    assert len(updates[-1]["$set"]["tonegrid_tracks"]) == 2


def test_tonegrid_missing_track_uploads_local_audio_after_create(monkeypatch, tmp_path):
    calls = []
    uploads = []
    audio_file = tmp_path / "too-much-noise.wav"
    audio_file.write_bytes(b"RIFF....WAVE")
    release = {
        "id": "release-ep-1",
        "title": "Two Song EP",
        "genre": "Hip-Hop/Rap",
        "release_date": "2026-07-01",
        "label_name": "The Record Base",
        "language": "en",
        "primary_artists": ["Artist One"],
        "tonegrid_release_uuid": "tg-release-1",
        "tonegrid_tracks": [{"uuid": "tg-track-1", "track_number": 1, "title": "Walk With Him", "isrc": "QZTBB2600171"}],
        "tracks": [
            {"track_number": 1, "title": "Walk With Him", "isrc": "QZTBB2600171", "audio_url": "https://cdn.example.com/walk-with-him.wav"},
            {"track_number": 2, "title": "Too Much Noise", "isrc": "QT4K42666287", "audio_path": str(audio_file)},
        ],
    }
    payload = server.build_tonegrid_release_payload(release)
    payload_hash = server.tonegrid_payload_hash(payload)

    class FakeReleases:
        def __init__(self, doc):
            self.doc = dict(doc)

        async def find_one(self, query, projection=None):
            return dict(self.doc)

        async def update_one(self, query, update):
            self.doc.update((update or {}).get("$set") or {})
            return SimpleNamespace(modified_count=1)

    def fake_tonegrid_request(method, path, *, json_payload=None, idempotency_key=None):
        calls.append({"method": method, "path": path, "json_payload": json_payload, "idempotency_key": idempotency_key})
        if method == "GET" and path == "/releases/tg-release-1/tracks":
            return {"status_code": 200, "body": {"tracks": [{"uuid": "tg-track-1", "position": 1, "title": "Walk With Him", "isrc": "QZTBB2600171"}]}, "headers": {}}
        if method == "POST" and path == "/releases/tg-release-1/tracks":
            return {"status_code": 201, "body": {"track": {"uuid": "tg-track-2", "position": 2, "title": json_payload["title"], "isrc": json_payload["isrc"]}}, "headers": {}}
        raise AssertionError(f"unexpected ToneGrid call {method} {path}")

    def fake_upload_track_audio_file(track_uuid, audio_path, *, release_id, track_number, idempotency_key=None):
        uploads.append({"track_uuid": track_uuid, "audio_path": audio_path, "release_id": release_id, "track_number": track_number, "idempotency_key": idempotency_key})
        return {"status_code": 202, "body": {"audio_status": "processing"}, "headers": {}}

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=FakeReleases(release)))
    monkeypatch.setattr(server, "tonegrid_request", fake_tonegrid_request)
    monkeypatch.setattr(server, "tonegrid_upload_track_audio_file", fake_upload_track_audio_file)

    result = asyncio.run(server.tonegrid_sync_release_tracks(release, "tg-release-1", payload, payload_hash, create_missing=True))

    assert calls[-1]["json_payload"] == {"title": "Too Much Noise", "position": 2, "explicit": False, "isrc": "QT4K42666287", "language": "en"}
    assert len(uploads) == 1
    assert uploads[0]["track_uuid"] == "tg-track-2"
    assert uploads[0]["audio_path"] == str(audio_file)
    assert uploads[0]["release_id"] == "release-ep-1"
    assert uploads[0]["track_number"] == 2
    assert uploads[0]["idempotency_key"].startswith("trb.release.release-ep-1.tonegrid.track.2.audio.")
    uploaded_audio = [upload for upload in result["audio_uploads"] if not upload.get("skipped") and not upload.get("failed")]
    assert uploaded_audio[0]["response"]["audio_status"] == "processing"


def test_tonegrid_existing_remote_tracks_upload_local_audio(monkeypatch, tmp_path):
    uploads = []
    audio_one = tmp_path / "walk-with-him.wav"
    audio_two = tmp_path / "too-much-noise.wav"
    audio_one.write_bytes(b"RIFF....WAVE")
    audio_two.write_bytes(b"RIFF....WAVE")
    release = {
        "id": "release-ep-1",
        "title": "Two Song EP",
        "genre": "Hip-Hop/Rap",
        "release_date": "2026-07-01",
        "label_name": "The Record Base",
        "language": "en",
        "primary_artists": ["Artist One"],
        "tonegrid_release_uuid": "tg-release-1",
        "tonegrid_tracks": [
            {"uuid": "tg-track-1", "track_number": 1, "title": "Walk With Him", "isrc": "QZTBB2600171"},
            {"uuid": "tg-track-2", "track_number": 2, "title": "Too Much Noise", "isrc": "QT4K42666287"},
        ],
        "tracks": [
            {"track_number": 1, "title": "Walk With Him", "isrc": "QZTBB2600171", "audio_path": str(audio_one)},
            {"track_number": 2, "title": "Too Much Noise", "isrc": "QT4K42666287", "audio_path": str(audio_two)},
        ],
    }
    payload = server.build_tonegrid_release_payload(release)
    payload_hash = server.tonegrid_payload_hash(payload)

    class FakeReleases:
        def __init__(self, doc):
            self.doc = dict(doc)

        async def find_one(self, query, projection=None):
            return dict(self.doc)

        async def update_one(self, query, update):
            self.doc.update((update or {}).get("$set") or {})
            return SimpleNamespace(modified_count=1)

    def fake_upload_track_audio_file(track_uuid, audio_path, *, release_id, track_number, idempotency_key=None):
        uploads.append({"track_uuid": track_uuid, "audio_path": audio_path, "release_id": release_id, "track_number": track_number, "idempotency_key": idempotency_key})
        return {"status_code": 202, "body": {"audio_status": "processing"}, "headers": {}}

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=FakeReleases(release)))
    monkeypatch.setattr(server, "tonegrid_upload_track_audio_file", fake_upload_track_audio_file)

    result = asyncio.run(server.tonegrid_sync_release_tracks(release, "tg-release-1", payload, payload_hash, create_missing=True))

    assert [upload["track_uuid"] for upload in uploads] == ["tg-track-1", "tg-track-2"]
    assert [upload["track_number"] for upload in uploads] == [1, 2]
    uploaded_audio = [upload for upload in result["audio_uploads"] if not upload.get("skipped") and not upload.get("failed")]
    assert len(uploaded_audio) == 2
    assert uploaded_audio[0]["response"]["audio_status"] == "processing"


def test_tonegrid_companion_sync_uploads_artwork_artists_rights_and_credits(monkeypatch, tmp_path):
    calls = []
    artwork_uploads = []
    artwork_file = tmp_path / "cover.jpg"
    artwork_file.write_bytes(b"\xff\xd8\xff")
    release = {
        "id": "release-1",
        "title": "Companion Sync",
        "genre": "Pop",
        "release_date": "2026-07-01",
        "label_name": "The Record Base",
        "language": "en",
        "p_line": "P 2026 The Record Base",
        "c_line": "C 2026 The Record Base",
        "artwork_path": str(artwork_file),
        "artwork_url": "https://cdn.example.com/artwork.jpg",
        "primary_artists": ["Artist One"],
        "primary_artists_full": [{"name": "Artist One", "spotifyUri": "https://open.spotify.com/artist/spotify-primary", "appleId": "123456789"}],
        "credits": [{"name": "Producer One", "role": "Producer"}],
        "tracks": [
            {
                "track_number": 1,
                "title": "Track One",
                "tonegrid_track_uuid": "tg-track-1",
                "audio_url": "https://cdn.example.com/audio.wav",
                "credits": [
                    {"name": "Writer One", "role": "Songwriter", "ipi": "12345", "pro": "ASCAP", "publisher": "Writer One Publishing"},
                    {"name": "Mixer One", "role": "Mix Engineer"},
                ],
                "songwriter_names": ["Writer One"],
            }
        ],
    }
    payload = server.build_tonegrid_release_payload(release)

    class FakeReleases:
        def __init__(self, doc):
            self.doc = dict(doc)

        async def find_one(self, query, projection=None):
            return dict(self.doc)

        async def update_one(self, query, update):
            self.doc.update((update or {}).get("$set") or {})
            return SimpleNamespace(modified_count=1)

    def fake_tonegrid_request(method, path, *, json_payload=None, idempotency_key=None):
        calls.append({"method": method, "path": path, "json_payload": json_payload})
        if path == "/artists":
            return {"status_code": 201, "body": {"data": {"uuid": f"artist-{json_payload['name'].lower().replace(' ', '-')}", **json_payload}}, "headers": {}}
        if path == "/writers":
            return {"status_code": 201, "body": {"data": {"uuid": f"writer-{json_payload['name'].lower().replace(' ', '-')}", **json_payload}}, "headers": {}}
        if path == "/publishers":
            return {"status_code": 201, "body": {"data": {"uuid": "publisher-writer-one", **json_payload}}, "headers": {}}
        return {"status_code": 200, "body": {"success": True, "path": path, "payload": json_payload}, "headers": {}}

    def fake_upload_release_artwork_file(release_uuid, artwork_path, *, release_id, idempotency_key=None):
        artwork_uploads.append({"release_uuid": release_uuid, "artwork_path": artwork_path, "release_id": release_id, "idempotency_key": idempotency_key})
        return {
            "status_code": 201,
            "body": {"success": True, "data": {"artwork_url": "https://cdn.tonegrid.pro/artwork/tg-release-1.jpg"}},
            "headers": {},
        }

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=FakeReleases(release)))
    monkeypatch.setattr(server, "tonegrid_request", fake_tonegrid_request)
    monkeypatch.setattr(server, "tonegrid_upload_release_artwork_file", fake_upload_release_artwork_file)

    result = asyncio.run(server.tonegrid_sync_companion_data(release, "tg-release-1", payload, "initial_ingest"))

    by_path = {(call["method"], call["path"]): call for call in calls}
    assert by_path[("PUT", "/releases/tg-release-1")]["json_payload"]["artwork_url"] == "https://cdn.example.com/artwork.jpg"
    assert by_path[("PUT", "/releases/tg-release-1")]["json_payload"]["primary_artists"][0]["tonegrid_artist_uuid"] == "artist-artist-one"
    assert by_path[("PUT", "/releases/tg-release-1")]["json_payload"]["tracks"][0]["primary_artists"][0]["tonegrid_artist_uuid"] == "artist-artist-one"
    assert by_path[("POST", "/artists")]["json_payload"]["spotify_artist_id"] == "spotify-primary"
    assert by_path[("PUT", "/releases/tg-release-1/rights")]["json_payload"]["p_line"] == "P 2026 The Record Base"
    assert by_path[("PUT", "/releases/tg-release-1/rights")]["json_payload"]["c_line"] == "C 2026 The Record Base"
    assert any(call["path"] == "/writers" and call["json_payload"]["ipi_name_number"] == "12345" for call in calls)
    assert any(call["path"] == "/publishers" and call["json_payload"]["name"] == "Writer One Publishing" for call in calls)
    assert by_path[("PUT", "/tracks/tg-track-1/writers")]["json_payload"]["writers"][0]["writer_uuid"] == "writer-writer-one"
    assert by_path[("PUT", "/tracks/tg-track-1/publishers")]["json_payload"]["publishers"][0]["publisher_uuid"] == "publisher-writer-one"
    assert by_path[("PUT", "/tracks/tg-track-1/collaborators")]["json_payload"]["collaborators"][0]["role"] == "mix_engineer"
    assert result["release_metadata"]["payload"]["artwork_url"] == "https://cdn.example.com/artwork.jpg"
    assert artwork_uploads[0]["release_uuid"] == "tg-release-1"
    assert artwork_uploads[0]["artwork_path"] == str(artwork_file)
    assert artwork_uploads[0]["idempotency_key"].startswith("trb.release.release-1.tonegrid.artwork.")
    assert result["artwork"]["tonegrid_artwork_url"] == "https://cdn.tonegrid.pro/artwork/tg-release-1.jpg"
    assert result["release_metadata"]["payload"]["primary_artists"][0]["artist_uuid"] == "artist-artist-one"
    assert result["artists"]["primary_artists"][0]["artist"]["tonegrid_artist_uuid"] == "artist-artist-one"


def test_tonegrid_companion_sync_continues_when_optional_endpoint_is_missing(monkeypatch):
    calls = []
    saved_steps = []
    release = {
        "id": "release-1",
        "title": "Companion Missing Endpoint",
        "genre": "Pop",
        "release_date": "2026-07-01",
        "label_name": "The Record Base",
        "language": "en",
        "artwork_url": "https://cdn.example.com/artwork.jpg",
        "primary_artists": ["Artist One"],
        "tracks": [{"track_number": 1, "title": "Track One", "tonegrid_track_uuid": "tg-track-1", "audio_url": "https://cdn.example.com/audio.wav"}],
    }
    payload = server.build_tonegrid_release_payload(release)

    class FakeReleases:
        def __init__(self, doc):
            self.doc = dict(doc)

        async def find_one(self, query, projection=None):
            return dict(self.doc)

        async def update_one(self, query, update):
            self.doc.update((update or {}).get("$set") or {})
            return SimpleNamespace(modified_count=1)

    async def fake_save_sync_step(release_id, step, status, detail=None):
        saved_steps.append({"release_id": release_id, "step": step, "status": status, "detail": detail})

    def fake_tonegrid_request(method, path, *, json_payload=None, idempotency_key=None):
        calls.append({"method": method, "path": path, "json_payload": json_payload})
        if path == "/artists":
            raise server.HTTPException(
                status_code=400,
                detail={"message": "Endpoint not found.", "status_code": 404, "body": {"success": False, "error": "Endpoint not found."}},
            )
        return {"status_code": 200, "body": {"success": True, "path": path, "payload": json_payload}, "headers": {}}

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=FakeReleases(release)))
    monkeypatch.setattr(server, "tonegrid_save_sync_step", fake_save_sync_step)
    monkeypatch.setattr(server, "tonegrid_request", fake_tonegrid_request)

    result = asyncio.run(server.tonegrid_sync_companion_data(release, "tg-release-1", payload, "initial_ingest"))

    assert any(call["path"] == "/artists" for call in calls)
    assert result["warnings"][0]["step"] == "artists"
    assert result["artists"] == {"primary_artists": [], "featured_artists": []}
    assert any(step["step"] == "artists" and step["status"] == "skipped" for step in saved_steps)
    assert result["release_metadata"]["payload"]["artwork_url"] == "https://cdn.example.com/artwork.jpg"


def test_tonegrid_companion_sync_continues_when_metadata_update_returns_html(monkeypatch):
    calls = []
    saved_steps = []
    release = {
        "id": "release-1",
        "title": "Companion HTML",
        "genre": "Pop",
        "release_date": "2026-07-01",
        "label_name": "The Record Base",
        "language": "en",
        "artwork_url": "https://cdn.example.com/artwork.jpg",
        "primary_artists": ["Artist One"],
        "tracks": [{"track_number": 1, "title": "Track One", "tonegrid_track_uuid": "tg-track-1", "audio_url": "https://cdn.example.com/audio.wav"}],
    }
    payload = server.build_tonegrid_release_payload(release)

    class FakeReleases:
        def __init__(self, doc):
            self.doc = dict(doc)

        async def find_one(self, query, projection=None):
            return dict(self.doc)

        async def update_one(self, query, update):
            self.doc.update((update or {}).get("$set") or {})
            return SimpleNamespace(modified_count=1)

    async def fake_save_sync_step(release_id, step, status, detail=None):
        saved_steps.append({"release_id": release_id, "step": step, "status": status, "detail": detail})

    def fake_tonegrid_request(method, path, *, json_payload=None, idempotency_key=None):
        calls.append({"method": method, "path": path, "json_payload": json_payload})
        if path == "/releases/tg-release-1":
            raise server.HTTPException(
                status_code=403,
                detail={"message": "ToneGrid live returned HTML instead of JSON", "status_code": 403, "body": {"success": False, "error": "ToneGrid live returned HTML instead of JSON"}},
            )
        return {"status_code": 200, "body": {"success": True, "path": path, "payload": json_payload}, "headers": {}}

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=FakeReleases(release)))
    monkeypatch.setattr(server, "tonegrid_save_sync_step", fake_save_sync_step)
    monkeypatch.setattr(server, "tonegrid_request", fake_tonegrid_request)

    result = asyncio.run(server.tonegrid_sync_companion_data(release, "tg-release-1", payload, "initial_ingest"))

    assert any(call["path"] == "/releases/tg-release-1" for call in calls)
    assert result["release_metadata"] is None
    assert result["warnings"][0]["step"] == "release_metadata"
    assert "core release sync continued" in result["warnings"][0]["message"]
    assert any(step["step"] == "release_metadata" and step["status"] == "skipped" for step in saved_steps)


def test_tonegrid_sync_release_tracks_blocks_failed_audio_upload(monkeypatch):
    saved_steps = []
    release = {
        "id": "release-1",
        "title": "Audio Failure",
        "status": "approved",
        "genre": "Pop",
        "release_date": "2026-07-01",
        "label_name": "The Record Base",
        "language": "en",
        "primary_artists": ["Artist One"],
        "tonegrid_tracks": [{"track_number": 1, "position": 1, "title": "Track One", "uuid": "tg-track-1"}],
        "tracks": [{"track_number": 1, "title": "Track One", "audio_url": "https://cdn.example.com/audio.wav"}],
    }
    payload = server.build_tonegrid_release_payload(release)

    class FakeReleases:
        async def update_one(self, query, update):
            return SimpleNamespace(modified_count=1)

    async def fake_save_sync_step(release_id, step, status, detail=None):
        saved_steps.append({"release_id": release_id, "step": step, "status": status, "detail": detail})

    async def fake_upload_audio_for_remote_tracks(release_doc, source_track_payloads, remote_tracks):
        return [{
            "track_number": 1,
            "track_uuid": "tg-track-1",
            "title": "Track One",
            "failed": True,
            "error": {"message": "Unsupported audio format."},
        }]

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=FakeReleases()))
    monkeypatch.setattr(server, "tonegrid_save_sync_step", fake_save_sync_step)
    monkeypatch.setattr(server, "tonegrid_upload_audio_for_remote_tracks", fake_upload_audio_for_remote_tracks)

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.tonegrid_sync_release_tracks(release, "tg-release-1", payload, "hash-1"))

    assert exc_info.value.status_code == 400
    assert exc_info.value.detail["message"] == "ToneGrid audio upload failed for one or more tracks"
    assert exc_info.value.detail["audio_upload_failed_count"] == 1
    assert saved_steps[-1]["step"] == "tracks"
    assert saved_steps[-1]["status"] == "failed"


def test_tonegrid_send_to_stores_uses_distribution_api_for_all_stores(monkeypatch):
    calls = []
    companion_syncs = []
    updates = []
    release = {
        "id": "release-1",
        "title": "All Stores",
        "status": "approved",
        "moderation_status": "CLEARED",
        "distribution_mode": "music",
        "genre": "Pop",
        "release_date": "2026-07-01",
        "label_name": "The Record Base",
        "language": "en",
        "p_line": "P 2026 The Record Base",
        "c_line": "C 2026 The Record Base",
        "primary_artists": ["Artist One"],
        "artwork_url": "https://cdn.example.com/artwork.jpg",
        "tonegrid_env": "live",
        "tonegrid_release_uuid": "tg-release-1",
        "tracks": [{"track_number": 1, "title": "Track One", "audio_url": "https://cdn.example.com/audio.wav"}],
    }

    class FakeReleases:
        def __init__(self, doc):
            self.doc = dict(doc)

        async def find_one(self, query, projection=None):
            return dict(self.doc)

        async def update_one(self, query, update):
            updates.append(update)
            self.doc.update((update or {}).get("$set") or {})
            return SimpleNamespace(modified_count=1)

    def fake_tonegrid_request(method, path, *, json_payload=None, idempotency_key=None):
        calls.append({"method": method, "path": path, "json_payload": json_payload, "idempotency_key": idempotency_key})
        return {"status_code": 202, "body": {"message": "Distribution queued.", "deliveries": []}, "headers": {}}

    async def fake_log_activity_event(**kwargs):
        return None

    async def fake_ensure_release_in_store(release_doc, source=None, actor=None):
        return {"synced": True, "source": source}

    async def fake_sync_companion_data(release_doc, release_uuid, payload, mode):
        companion_syncs.append({"release_uuid": release_uuid, "title": payload["title"], "mode": mode})
        return {"synced": True}

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=FakeReleases(release)))
    monkeypatch.setattr(server, "TONEGRID_ENV", "live")
    monkeypatch.setattr(server, "TONEGRID_DELIVERY_ENABLED", True)
    monkeypatch.setattr(server, "tonegrid_request", fake_tonegrid_request)
    monkeypatch.setattr(server, "tonegrid_sync_companion_data", fake_sync_companion_data)
    monkeypatch.setattr(server, "log_activity_event", fake_log_activity_event)
    monkeypatch.setattr(server, "ensure_release_in_store", fake_ensure_release_in_store)

    result = asyncio.run(server.tonegrid_send_release_to_stores_for_admin("release-1", {"_id": "admin-1", "role": "owner"}))

    assert companion_syncs == [{"release_uuid": "tg-release-1", "title": "All Stores", "mode": "pre_delivery_update"}]
    assert calls == [{
        "method": "POST",
        "path": "/releases/tg-release-1/distribute",
        "json_payload": None,
        "idempotency_key": "trb.release.release-1.tonegrid.distribute.all.send-to-stores",
    }]
    assert result["response"]["distribution_api"] is True
    assert updates[-1]["$set"]["tonegrid_sync_steps"]["delivery"]["detail"]["path"] == "/releases/tg-release-1/distribute"


def test_tonegrid_send_to_stores_submits_review_when_distribution_needs_approval(monkeypatch):
    calls = []
    updates = []
    attach_calls = []
    companion_syncs = []
    counters = {"submit": 0}
    release = {
        "id": "release-1",
        "title": "Needs ToneGrid Review",
        "status": "approved",
        "moderation_status": "CLEARED",
        "distribution_mode": "music",
        "genre": "Pop",
        "release_date": "2026-07-01",
        "label_name": "The Record Base",
        "language": "en",
        "p_line": "P 2026 The Record Base",
        "c_line": "C 2026 The Record Base",
        "primary_artists": ["Artist One"],
        "artwork_url": "https://cdn.example.com/artwork.jpg",
        "tonegrid_env": "live",
        "tonegrid_release_uuid": "tg-release-1",
        "tracks": [{"track_number": 1, "title": "Track One", "audio_url": "https://cdn.example.com/audio.wav"}],
    }

    class FakeReleases:
        def __init__(self, doc):
            self.doc = dict(doc)

        async def find_one(self, query, projection=None):
            return dict(self.doc)

        async def update_one(self, query, update):
            updates.append(update)
            self.doc.update((update or {}).get("$set") or {})
            return SimpleNamespace(modified_count=1)

    def fake_tonegrid_request(method, path, *, json_payload=None, idempotency_key=None):
        calls.append({"method": method, "path": path, "json_payload": json_payload, "idempotency_key": idempotency_key})
        if path == "/releases/tg-release-1/distribute":
            raise server.HTTPException(
                status_code=409,
                detail={
                    "message": "Only approved releases can be distributed.",
                    "status_code": 409,
                    "body": {"success": False, "error": "Only approved releases can be distributed."},
                },
            )
        if path == "/releases/tg-release-1/submit":
            counters["submit"] += 1
            if counters["submit"] == 1:
                raise server.HTTPException(
                    status_code=422,
                    detail={
                        "message": "Validation failed",
                        "status_code": 422,
                        "body": {
                            "success": False,
                            "error": "Validation failed",
                            "errors": {"dsps": ["Please select at least one store before submitting."]},
                        },
                    },
                )
            return {"status_code": 202, "body": {"success": True, "message": "Release submitted for review."}, "headers": {}}
        return {"status_code": 200, "body": {"success": True, "path": path}, "headers": {}}

    async def fake_attach_available_dsps_for_delivery(release_id, release_uuid, reason="pre-delivery"):
        attach_calls.append({"release_id": release_id, "release_uuid": release_uuid, "reason": reason})
        return {"attached": True, "dsps": ["spotify", "apple_music"], "attached_dsps": ["spotify", "apple_music"]}

    async def fake_log_activity_event(**kwargs):
        return None

    async def fake_ensure_release_in_store(release_doc, source=None, actor=None):
        raise AssertionError("store sync should wait until ToneGrid delivery is actually queued")

    async def fake_sync_companion_data(release_doc, release_uuid, payload, mode):
        companion_syncs.append({"release_uuid": release_uuid, "title": payload["title"], "mode": mode})
        return {"synced": True}

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=FakeReleases(release)))
    monkeypatch.setattr(server, "TONEGRID_ENV", "live")
    monkeypatch.setattr(server, "TONEGRID_DELIVERY_ENABLED", True)
    monkeypatch.setattr(server, "tonegrid_request", fake_tonegrid_request)
    monkeypatch.setattr(server, "tonegrid_sync_companion_data", fake_sync_companion_data)
    monkeypatch.setattr(server, "tonegrid_attach_available_dsps_for_delivery", fake_attach_available_dsps_for_delivery)
    monkeypatch.setattr(server, "log_activity_event", fake_log_activity_event)
    monkeypatch.setattr(server, "ensure_release_in_store", fake_ensure_release_in_store)

    result = asyncio.run(server.tonegrid_send_release_to_stores_for_admin("release-1", {"_id": "admin-1", "role": "owner"}))

    assert companion_syncs == [{"release_uuid": "tg-release-1", "title": "Needs ToneGrid Review", "mode": "pre_delivery_update"}]
    assert [call["path"] for call in calls] == [
        "/releases/tg-release-1/distribute",
        "/releases/tg-release-1/submit",
        "/releases/tg-release-1/submit",
    ]
    assert calls[2]["idempotency_key"] == "trb.release.release-1.tonegrid.submit-review.send-to-stores.retry-attached-dsps"
    assert attach_calls == [{"release_id": "release-1", "release_uuid": "tg-release-1", "reason": "send-to-stores-submit"}]
    assert result["status"] == "review_submitted"
    assert result["response"]["attached_dsps"]["attached"] is True
    final_update = updates[-1]["$set"]
    assert final_update["tonegrid_status"] == "review_submitted"
    assert final_update["tonegrid_review_status"] == "pending"
    assert final_update["tonegrid_sync_steps"]["delivery"]["status"] == "waiting_for_review"
    assert "is_exported" not in final_update
    assert "tonegrid_delivered_at" not in final_update


def test_tonegrid_request_keeps_bearer_auth_on_ingest_errors(monkeypatch):
    calls = []

    class FakeResponse:
        def __init__(self, status_code, body):
            self.status_code = status_code
            self._body = body
            self.headers = {}
            self.text = ""

        def json(self):
            return self._body

    def fake_request(method, url, json=None, headers=None, timeout=None):
        calls.append({"method": method, "url": url, "headers": dict(headers or {}), "json": json, "timeout": timeout})
        return FakeResponse(500, {"success": False, "error": "Column 'created_by' cannot be null"})

    monkeypatch.setattr(server, "TONEGRID_ENV", "sandbox")
    monkeypatch.setattr(server, "TONEGRID_API_BASE_URL", "https://api-sandbox.tonegrid.pro/api")
    monkeypatch.setattr(server, "TONEGRID_API_KEY", "sandbox-key-123")
    monkeypatch.setattr(server, "TONEGRID_AUTH_HEADER", "Authorization")
    monkeypatch.setattr(server, "TONEGRID_AUTH_SCHEME", "Bearer")
    monkeypatch.setattr(server.requests, "request", fake_request)

    with pytest.raises(server.HTTPException) as exc_info:
        server.tonegrid_request("POST", "/ingestion/json", json_payload={"title": "Retry Me"}, idempotency_key="idem-123")

    assert exc_info.value.status_code == server.TONEGRID_UPSTREAM_ERROR_STATUS
    assert len(calls) == 1
    assert calls[0]["headers"]["Authorization"] == "Bearer sandbox-key-123"
    assert calls[0]["headers"]["Idempotency-Key"] == "idem-123"
    assert exc_info.value.detail["method"] == "POST"
    assert exc_info.value.detail["path"] == "/ingestion/json"


def test_tonegrid_request_sanitizes_html_error_bodies(monkeypatch):
    class FakeResponse:
        status_code = 502
        headers = {}
        text = "<!doctype html><html><body><div>Maintenance mode</div></body></html>"

        def json(self):
            raise ValueError("not json")

    monkeypatch.setattr(server, "TONEGRID_ENV", "live")
    monkeypatch.setattr(server, "TONEGRID_API_BASE_URL", "https://api.tonegrid.pro")
    monkeypatch.setattr(server, "TONEGRID_API_KEY", "live-key-123")
    monkeypatch.setattr(server.requests, "request", lambda *args, **kwargs: FakeResponse())

    with pytest.raises(server.HTTPException) as exc_info:
        server.tonegrid_request("POST", "/ingestion/json", json_payload={"title": "HTML"})

    assert exc_info.value.status_code == server.TONEGRID_UPSTREAM_ERROR_STATUS
    assert exc_info.value.detail["message"] == "ToneGrid live returned HTML instead of JSON"
    assert "<html" not in json.dumps(exc_info.value.detail)


def test_tonegrid_request_names_empty_error_body(monkeypatch):
    class FakeResponse:
        status_code = 500
        headers = {"X-Request-Id": "tg-req-1"}
        text = ""

        def json(self):
            raise ValueError("not json")

    monkeypatch.setattr(server, "TONEGRID_ENV", "live")
    monkeypatch.setattr(server, "TONEGRID_API_BASE_URL", "https://api.tonegrid.pro")
    monkeypatch.setattr(server, "TONEGRID_API_KEY", "live-key-123")
    monkeypatch.setattr(server.requests, "request", lambda *args, **kwargs: FakeResponse())

    with pytest.raises(server.HTTPException) as exc_info:
        server.tonegrid_request("POST", "/releases/tg-release-1/tracks", json_payload={"title": "Track 2"})

    assert exc_info.value.status_code == server.TONEGRID_UPSTREAM_ERROR_STATUS
    assert exc_info.value.detail["message"] == "ToneGrid live returned HTTP 500 with an empty response body for POST /releases/tg-release-1/tracks"
    assert exc_info.value.detail["body"]["empty_response"] is True
    assert exc_info.value.detail["headers"]["x_request_id"] == "tg-req-1"


def test_tonegrid_update_endpoint_not_found_does_not_duplicate_release(monkeypatch):
    calls = []
    updates = []
    release = {
        "id": "release-1",
        "title": "Reingest Me",
        "status": "distributed",
        "moderation_status": "APPROVED",
        "genre": "Pop",
        "language": "en",
        "release_date": "2026-07-01",
        "label_name": "The Record Base",
        "p_line": "P 2026 The Record Base",
        "c_line": "C 2026 The Record Base",
        "is_explicit": False,
        "primary_artists": ["Artist One"],
        "artwork_url": "https://cdn.example.com/artwork.jpg",
        "tonegrid_env": "live",
        "tonegrid_release_uuid": "old-tonegrid-release",
        "tracks": [{"track_number": 1, "title": "Track One", "audio_url": "https://cdn.example.com/audio.wav"}],
    }

    class FakeReleases:
        def __init__(self, doc):
            self.doc = dict(doc)

        async def find_one(self, query, projection=None):
            return dict(self.doc)

        async def update_one(self, query, update):
            updates.append(update)
            self.doc.update((update or {}).get("$set") or {})
            return SimpleNamespace(modified_count=1)

    def fake_tonegrid_request(method, path, *, json_payload=None, idempotency_key=None):
        calls.append({"method": method, "path": path, "json_payload": json_payload, "idempotency_key": idempotency_key})
        if method == "PUT" and path == "/releases/old-tonegrid-release":
            raise server.HTTPException(
                status_code=400,
                detail={
                    "message": "Endpoint not found.",
                    "status_code": 404,
                    "method": "PUT",
                    "path": "/releases/old-tonegrid-release",
                    "body": {"success": False, "error": "Endpoint not found."},
                },
            )
        return {
            "status_code": 201,
            "body": {
                "success": True,
                "data": {
                    "release": {"uuid": "new-tonegrid-release"},
                    "tracks": [{"uuid": "new-tonegrid-track", "track_number": 1}],
                },
            },
            "headers": {},
        }

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=FakeReleases(release)))
    monkeypatch.setattr(server, "TONEGRID_ENV", "live")
    monkeypatch.setattr(server, "tonegrid_request", fake_tonegrid_request)

    async def fake_companion_sync(release_doc, release_uuid, payload, mode):
        return {"release_uuid": release_uuid, "mode": mode, "continued": True}

    async def fake_log_activity_event(**kwargs):
        return None

    monkeypatch.setattr(server, "tonegrid_sync_companion_data", fake_companion_sync)
    monkeypatch.setattr(server, "log_activity_event", fake_log_activity_event)

    result = asyncio.run(server.tonegrid_ingest_or_update_release(
        "release-1",
        release,
        {"_id": "admin-1", "role": "owner"},
        allow_exported_initial=True,
        transfer_source="too_lost_catalog",
    ))

    assert [call["path"] for call in calls] == ["/releases/old-tonegrid-release"]
    assert result["release"]["tonegrid_release_uuid"] == "old-tonegrid-release"
    assert result["response"]["body"]["skipped_core_update"] is True
    assert result["companion_sync"] == {"release_uuid": "old-tonegrid-release", "mode": "pre_delivery_update", "continued": True}
    assert updates[-1]["$set"]["tonegrid_core_update_warning"]["tonegrid_release_uuid"] == "old-tonegrid-release"
    assert updates[-1]["$set"]["tonegrid_sync_steps"]["ingest_or_update"]["status"] == "skipped"
    assert updates[-1]["$set"]["tonegrid_sync_steps"]["ingest_or_update"]["detail"]["path"] == "/releases/old-tonegrid-release"


def test_tonegrid_update_permission_denied_does_not_duplicate_release(monkeypatch):
    calls = []
    updates = []
    release = {
        "id": "release-1",
        "title": "Permission Reingest",
        "status": "distributed",
        "moderation_status": "APPROVED",
        "genre": "Pop",
        "language": "en",
        "release_date": "2026-07-01",
        "label_name": "The Record Base",
        "p_line": "P 2026 The Record Base",
        "c_line": "C 2026 The Record Base",
        "is_explicit": False,
        "primary_artists": ["Artist One"],
        "artwork_url": "https://cdn.example.com/artwork.jpg",
        "tonegrid_env": "live",
        "tonegrid_release_uuid": "foreign-tonegrid-release",
        "tracks": [{"track_number": 1, "title": "Track One", "audio_url": "https://cdn.example.com/audio.wav"}],
    }

    class FakeReleases:
        def __init__(self, doc):
            self.doc = dict(doc)

        async def find_one(self, query, projection=None):
            return dict(self.doc)

        async def update_one(self, query, update):
            updates.append(update)
            self.doc.update((update or {}).get("$set") or {})
            return SimpleNamespace(modified_count=1)

    def fake_tonegrid_request(method, path, *, json_payload=None, idempotency_key=None):
        calls.append({"method": method, "path": path, "json_payload": json_payload, "idempotency_key": idempotency_key})
        if method == "PUT" and path == "/releases/foreign-tonegrid-release":
            raise server.HTTPException(
                status_code=403,
                detail={
                    "message": "You do not have permission to perform this action.",
                    "status_code": 403,
                    "method": "PUT",
                    "path": "/releases/foreign-tonegrid-release",
                    "body": {"success": False, "error": "You do not have permission to perform this action."},
                },
            )
        return {
            "status_code": 201,
            "body": {"success": True, "data": {"release": {"uuid": "new-tonegrid-release"}, "tracks": [{"uuid": "new-tonegrid-track", "track_number": 1}]}},
            "headers": {},
        }

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=FakeReleases(release)))
    monkeypatch.setattr(server, "TONEGRID_ENV", "live")
    monkeypatch.setattr(server, "tonegrid_request", fake_tonegrid_request)

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.tonegrid_ingest_or_update_release(
            "release-1",
            release,
            {"_id": "admin-1", "role": "owner"},
            allow_exported_initial=True,
            transfer_source="too_lost_catalog",
        ))

    assert [call["path"] for call in calls] == ["/releases/foreign-tonegrid-release"]
    assert exc_info.value.detail["message"] == "ToneGrid rejected the update for the existing release. TRB did not create a duplicate release."
    assert exc_info.value.detail["tonegrid_release_uuid"] == "foreign-tonegrid-release"
    assert updates[-1]["$set"]["tonegrid_last_error"]["tonegrid_release_uuid"] == "foreign-tonegrid-release"
    assert updates[-1]["$set"]["tonegrid_sync_steps"]["ingest_or_update"]["detail"]["path"] == "/releases/foreign-tonegrid-release"


def test_tonegrid_update_endpoint_not_found_does_not_fallback_to_catalog_create(monkeypatch):
    calls = []
    updates = []
    release = {
        "id": "release-1",
        "title": "Catalog Fallback",
        "status": "distributed",
        "moderation_status": "APPROVED",
        "genre": "Pop",
        "language": "en",
        "release_date": "2026-07-01",
        "label_name": "The Record Base",
        "p_line": "P 2026 The Record Base",
        "c_line": "C 2026 The Record Base",
        "is_explicit": False,
        "primary_artists": ["Artist One"],
        "artwork_url": "https://cdn.example.com/artwork.jpg",
        "tonegrid_env": "live",
        "tonegrid_release_uuid": "old-tonegrid-release",
        "tracks": [{"track_number": 1, "title": "Track One", "audio_url": "https://cdn.example.com/audio.wav"}],
    }

    class FakeReleases:
        def __init__(self, doc):
            self.doc = dict(doc)

        async def find_one(self, query, projection=None):
            return dict(self.doc)

        async def update_one(self, query, update):
            updates.append(update)
            self.doc.update((update or {}).get("$set") or {})
            return SimpleNamespace(modified_count=1)

    def fake_tonegrid_request(method, path, *, json_payload=None, idempotency_key=None):
        calls.append({"method": method, "path": path, "json_payload": json_payload, "idempotency_key": idempotency_key})
        if method == "PUT" and path == "/releases/old-tonegrid-release":
            raise server.HTTPException(
                status_code=400,
                detail={"message": "Endpoint not found.", "status_code": 404, "path": path, "body": {"success": False, "error": "Endpoint not found."}},
            )
        if method == "POST" and path == "/ingestion/json":
            raise server.HTTPException(
                status_code=502,
                detail={"message": "Column 'created_by' cannot be null", "status_code": 500, "path": path, "body": {"success": False, "error": "Column 'created_by' cannot be null"}},
            )
        if method == "POST" and path == "/releases":
            return {"status_code": 201, "body": {"data": {"release": {"uuid": "catalog-tonegrid-release"}}}, "headers": {}}
        if method == "POST" and path == "/releases/catalog-tonegrid-release/tracks":
            return {"status_code": 201, "body": {"data": {"uuid": "catalog-tonegrid-track", "track_number": 1}}, "headers": {}}
        raise AssertionError(f"unexpected ToneGrid call {method} {path}")

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=FakeReleases(release)))
    monkeypatch.setattr(server, "TONEGRID_ENV", "live")
    monkeypatch.setattr(server, "tonegrid_request", fake_tonegrid_request)

    async def fake_companion_sync(release_doc, release_uuid, payload, mode):
        return {"release_uuid": release_uuid, "mode": mode, "continued": True}

    async def fake_log_activity_event(**kwargs):
        return None

    monkeypatch.setattr(server, "tonegrid_sync_companion_data", fake_companion_sync)
    monkeypatch.setattr(server, "log_activity_event", fake_log_activity_event)

    result = asyncio.run(server.tonegrid_ingest_or_update_release(
        "release-1",
        release,
        {"_id": "admin-1", "role": "owner"},
        allow_exported_initial=True,
        transfer_source="too_lost_catalog",
    ))

    assert [call["path"] for call in calls] == ["/releases/old-tonegrid-release"]
    assert result["release"]["tonegrid_release_uuid"] == "old-tonegrid-release"
    assert result["response"]["body"]["skipped_core_update"] is True
    assert result["companion_sync"]["continued"] is True
    assert updates[-1]["$set"]["tonegrid_sync_steps"]["ingest_or_update"]["detail"]["path"] == "/releases/old-tonegrid-release"
