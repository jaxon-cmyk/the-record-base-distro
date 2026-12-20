"""Changed queue drafts restart; delivered releases keep their provider identity."""

import asyncio
import copy
import os
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "test_db")
os.environ.setdefault("JWT_SECRET", "test-secret")

from backend import server


@pytest.mark.parametrize("export_status", ["submitted"])
@pytest.mark.parametrize("previous_fingerprint", ["before-edit", None])
@pytest.mark.parametrize("submit_requested", [False, True])
def test_changed_export_keeps_provider_identity_and_never_recreates_release(
    monkeypatch, export_status, previous_fingerprint, submit_requested,
):
    stages = ["draft_created", "metadata", "tracks"]
    if export_status == "submitted":
        stages.append("submitted")
    original = {
        "id": "edited-release",
        "status": "approved",
        "title": "Updated Title",
        "is_exported": False,
        "tracks": [{"track_number": 1, "title": "Existing Track"}],
        "toolost_production_release_id": None if export_status == "missing_id" else "existing-provider-release",
        "toolost_production_source_fingerprint": previous_fingerprint,
        "toolost_production_export_status": export_status,
        "toolost_production_completed_stages": stages,
        "toolost_production_audio_file_keys": {"1": "existing-upload-key"},
    }

    class Releases:
        def __init__(self):
            self.doc = copy.deepcopy(original)
            self.updates = []

        def apply(self, update):
            self.updates.append(copy.deepcopy(update))
            self.doc.update(update.get("$set", {}))
            for key in update.get("$unset", {}):
                self.doc.pop(key, None)

        async def find_one(self, *_args, **_kwargs):
            return copy.deepcopy(self.doc)

        async def find_one_and_update(self, _query, update, **_kwargs):
            self.apply(update)
            return copy.deepcopy(self.doc)

        async def update_one(self, query, update):
            if any(self.doc.get(key) != value for key, value in query.items() if not key.startswith("$")):
                return SimpleNamespace(matched_count=0)
            self.apply(update)
            return SimpleNamespace(matched_count=1)

    releases = Releases()
    provider = AsyncMock(side_effect=AssertionError("An edit must not call provider creation/upload/submit"))
    monkeypatch.setattr(server, "db", SimpleNamespace(releases=releases))
    monkeypatch.setattr(server, "TOOLOST_ENVIRONMENT", "production")
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "admin"}))
    monkeypatch.setattr(server, "require_admin_panel_access", lambda *_args: None)
    monkeypatch.setattr(server, "validate_toolost_release_preflight", lambda *_args: None)
    monkeypatch.setattr(server, "validate_toolost_supplemental_assets", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "build_toolost_source_fingerprint", lambda *_args: "after-edit")
    monkeypatch.setattr(server, "enrich_toolost_release_with_saved_artist_preferences", AsyncMock(side_effect=lambda value: value))
    monkeypatch.setattr(server, "enrich_toolost_release_with_provider_artist_preferences", AsyncMock(side_effect=lambda value: value))
    monkeypatch.setattr(server, "request_toolost_api", provider)
    monkeypatch.setattr(server, "create_toolost_export_log", AsyncMock())

    with pytest.raises(server.HTTPException) as exc:
        asyncio.run(server.export_admin_toolost_release(
            original["id"],
            server.ToolostProductionExportRequest(submit_to_provider=submit_requested),
            SimpleNamespace(),
        ))

    assert exc.value.status_code == 409
    assert "existing release" in exc.value.detail
    provider.assert_not_awaited()
    for field, value in original.items():
        if field.startswith("toolost_production_"):
            assert releases.doc[field] == value
    assert not any(key.startswith("toolost_production_") for update in releases.updates for key in update.get("$unset", {}))
    assert "toolost_queue_export_lock_id" not in releases.doc


@pytest.fixture
def changed_draft(monkeypatch):
    original = {
        "id": "changed-draft", "status": "approved", "is_exported": False,
        "title": "Updated Title", "genre": "Rock", "label_name": "Label",
        "primary_artists": ["Artist"], "rights_certified": True,
        "tracks": [{"id": "local-track", "track_number": 1, "title": "Updated Track",
                    "audio_path": "uploads/current.wav", "songwriter_names": ["Legal Writer"]}],
        "toolost_production_release_id": "old-provider-id",
        "toolost_production_source_fingerprint": "before-edit",
        "toolost_production_export_status": "draft_ready",
        "toolost_production_completed_stages": ["draft_created", "metadata", "delivery", "tracks", "draft_ready"],
        "toolost_production_audio_file_keys": {"1": "old-audio"},
        "toolost_production_dolby_file_keys": {"1": "old-dolby"},
        "toolost_provider_release_id": "old-provider-id",
        "toolost_provider_snapshot": {"id": "old-provider-id", "tracks": [{"id": "old-track"}]},
    }

    class Releases:
        def __init__(self):
            self.doc = copy.deepcopy(original)
            self.reject_reset = False

        def apply(self, update):
            self.doc.update(copy.deepcopy(update.get("$set", {})))
            for key in update.get("$unset", {}):
                self.doc.pop(key, None)
            for key, value in update.get("$push", {}).items():
                self.doc.setdefault(key, []).append(copy.deepcopy(value))

        async def find_one(self, *_args, **_kwargs):
            return copy.deepcopy(self.doc)

        async def find_one_and_update(self, query, update, **_kwargs):
            if self.reject_reset and "$push" in update:
                return None
            self.apply(update)
            return copy.deepcopy(self.doc)

        async def update_one(self, query, update):
            if any(self.doc.get(key) != value for key, value in query.items()
                   if not key.startswith("$") and not isinstance(value, dict)):
                return SimpleNamespace(matched_count=0)
            self.apply(update)
            return SimpleNamespace(matched_count=1)

    releases = Releases()
    calls = []

    async def provider(method, path, payload=None):
        calls.append((method, path, payload))
        if (method, path) == ("GET", "/lookup/platforms"):
            return {"body": {"data": {"platforms": ["Spotify"]}}}
        if (method, path) == ("GET", "/lookup/genres"):
            return {"body": {"data": ["Rock"]}}
        if (method, path) == ("POST", "/releases"):
            return {"body": {"data": {"id": "new-provider-id"}}}
        if (method, path) == ("POST", "/releases/new-provider-id/tracks/upload-url"):
            return {"body": {"data": {"uploadUrl": "https://uploads.example/audio", "fileKey": "new-audio"}}}
        if (method, path) == ("GET", "/releases/new-provider-id"):
            return {"body": {"data": {"id": "new-provider-id", "status": "draft"}}}
        if method in {"PATCH", "PUT"} and path.startswith("/releases/new-provider-id/"):
            return {"body": {"data": {}}}
        raise AssertionError(f"Unexpected provider call: {method} {path}")

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=releases))
    monkeypatch.setattr(server, "TOOLOST_ENVIRONMENT", "production")
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "admin"}))
    monkeypatch.setattr(server, "require_admin_panel_access", lambda *_args: None)
    monkeypatch.setattr(server, "validate_toolost_release_preflight", lambda *_args: None)
    monkeypatch.setattr(server, "validate_toolost_supplemental_assets", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "build_toolost_source_fingerprint", lambda *_args: "after-edit")
    for name in ("enrich_toolost_release_with_saved_artist_preferences", "enrich_toolost_release_with_provider_artist_preferences"):
        monkeypatch.setattr(server, name, AsyncMock(side_effect=lambda value: value))
    for name in ("_ensure_toolost_export_capacity", "create_toolost_export_log", "log_activity_event", "send_release_owner_lifecycle_email_once"):
        monkeypatch.setattr(server, name, AsyncMock())
    monkeypatch.setattr(server, "get_toolost_usage_status_best_effort", AsyncMock(return_value={}))
    monkeypatch.setattr(server, "prepare_toolost_flac", AsyncMock(return_value="current.flac"))
    monkeypatch.setattr(server, "put_toolost_presigned_file", lambda *_args: None)
    monkeypatch.setattr(server, "request_toolost_api", provider)
    return SimpleNamespace(releases=releases, calls=calls)


@pytest.mark.parametrize("previous_fingerprint", ["before-edit", None])
@pytest.mark.parametrize("request_fields", [{}, {"submit_to_provider": True}, {"reprepare_draft": True}])
def test_changed_draft_creates_fresh_unpublished_release_and_reuses_it_on_retry(changed_draft, previous_fingerprint, request_fields):
    state = changed_draft
    state.releases.doc["toolost_production_source_fingerprint"] = previous_fingerprint
    original = copy.deepcopy(state.releases.doc)
    response = asyncio.run(server.export_admin_toolost_release(
        original["id"], server.ToolostProductionExportRequest(**request_fields), SimpleNamespace(),
    ))
    assert response["toolost_release_id"] == "new-provider-id"
    assert response["draft_ready"] is True
    assert response["provider_submitted"] is False
    doc = state.releases.doc
    assert doc["toolost_production_source_fingerprint"] == "after-edit"
    assert doc["toolost_production_audio_file_keys"] == {"1": "new-audio"}
    assert "toolost_production_dolby_file_keys" not in doc
    assert "toolost_provider_snapshot" not in doc
    assert doc["tracks"][0]["id"] == "local-track"
    assert doc["toolost_export_history"][0]["checkpoint"]["toolost_production_release_id"] == "old-provider-id"
    assert doc["toolost_export_history"][0]["reason"] == "source_changed"
    assert "toolost_queue_export_lock_id" not in doc
    assert not any("old-provider-id" in path or path.endswith("/submit") for _, path, _ in state.calls)
    track_payload = next(payload for method, path, payload in state.calls if method == "PUT")
    assert track_payload["tracks"][0]["audioFileKey"] == "new-audio"

    asyncio.run(server.export_admin_toolost_release(original["id"], server.ToolostProductionExportRequest(), SimpleNamespace()))
    assert sum((method, path) == ("POST", "/releases") for method, path, _ in state.calls) == 1
    assert len(doc["toolost_export_history"]) == 1


def test_changed_draft_reset_lock_loss_prevents_new_provider_release(changed_draft):
    changed_draft.releases.reject_reset = True
    with pytest.raises(server.HTTPException) as exc:
        asyncio.run(server.export_admin_toolost_release(
            "changed-draft", server.ToolostProductionExportRequest(), SimpleNamespace(),
        ))
    assert exc.value.status_code == 409
    assert changed_draft.calls == []
    assert changed_draft.releases.doc["toolost_production_release_id"] == "old-provider-id"
