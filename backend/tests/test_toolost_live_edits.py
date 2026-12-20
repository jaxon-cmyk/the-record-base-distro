"""Live-edit workflow: review, existing-provider verification, submission, completion."""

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
from backend import toolost_live_edits as edits

ACCESS_GATE = server.require_admin_panel_access


def matches(doc, query):
    for key, value in query.items():
        if key == "$and":
            if not all(matches(doc, item) for item in value): return False
        elif key == "$or":
            if not any(matches(doc, item) for item in value): return False
        elif isinstance(value, dict):
            for op, expected in value.items():
                actual = doc.get(key)
                if op == "$exists" and (key in doc) != expected: return False
                if op == "$ne" and actual == expected: return False
                if op == "$in" and actual not in expected: return False
                if op == "$lt" and not (actual is not None and actual < expected): return False
        elif doc.get(key) != value: return False
    return True


class Collection:
    def __init__(self, doc): self.doc = copy.deepcopy(doc)
    async def find_one(self, *_args, **_kwargs): return copy.deepcopy(self.doc)
    async def update_one(self, query, update):
        if not matches(self.doc, query): return SimpleNamespace(matched_count=0)
        self.doc.update(copy.deepcopy(update.get("$set", {})))
        for key, value in update.get("$push", {}).items(): self.doc.setdefault(key, []).append(value)
        return SimpleNamespace(matched_count=1)


@pytest.fixture
def workflow(monkeypatch):
    original = {
        "id": "live-release", "user_id": "artist", "status": "live", "is_exported": True,
        "title": "Original", "genre": "Rock", "language": "English", "rights_certified": True,
        "release_date": "2026-08-07", "primary_artists": ["Artist"],
        "upc": "123456789012", "isrc": "USABC2600001", "p_line": "℗ 2026 Label", "c_line": "© 2026 Label",
        "live_at": "2026-08-07", "exported_at": "2026-08-01", "updated_at": "before-edit",
        "moderation_status": "CLEARED", "label_name": "Label",
        "toolost_production_release_id": "73518", "toolost_production_export_status": "submitted",
        "toolost_production_completed_stages": ["draft_created", "tracks", "submitted"],
        "tracks": [{"id": "local-track-1", "track_number": 1, "title": "Original", "isrc": "USABC2600001", "audio_path": "uploads/original.wav"}],
    }
    reviewed = {**original, **edits.existing_release_review_fields(original, "requested"),
        "title": "Corrected", "status": "approved", "is_exported": False,
        "edit_pending_review": False, "edit_baseline_snapshot": server.capture_release_edit_snapshot(original)}
    collection = Collection(reviewed)
    remote = {"id": 73518, "upc": "123456789012", "status": "live", "tracks": [{"id": 98341, "isrc": "USABC2600001"}]}
    provider = AsyncMock(return_value={"body": {"data": remote}})
    monkeypatch.setattr(server, "db", SimpleNamespace(releases=collection))
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "staff"}))
    monkeypatch.setattr(server, "require_admin_panel_access", lambda *_args: None)
    monkeypatch.setattr(server, "request_toolost_api", provider)
    return SimpleNamespace(original=original, collection=collection, remote=remote, provider=provider)


def progress(workflow, status="submitted", **overrides):
    payload = {"status": status, "fingerprint": server.build_provider_edit_fingerprint(workflow.collection.doc),
        "reference": "Too Lost confirmation #123", "provider_release_id": "73518", "confirmed": True, **overrides}
    return asyncio.run(server.record_provider_edit_progress("live-release", server.ProviderEditProgressRequest(**payload), SimpleNamespace()))


def test_live_request_packet_and_full_progress_preserve_release_and_tracks(workflow):
    packet = asyncio.run(server.get_provider_edit_request("live-release", SimpleNamespace()))
    assert packet["provider_release_id"] == "73518"
    assert packet["provider_edit_url"] == "https://toolost.com/uploader/edit-request/73518"
    assert packet["api_submission_available"] is False
    assert any(change["field"] == "title" and change["before"] == "Original" and change["after"] == "Corrected" for change in packet["changes"])
    submitted = progress(workflow)
    assert submitted["release"]["provider_edit_status"] == "submitted"
    assert workflow.collection.doc["is_exported"] is False
    completed = progress(workflow, "completed", reference="Provider confirmed live on stores")
    assert completed["release"]["status"] == "live"
    assert workflow.collection.doc["is_exported"] is True
    assert workflow.collection.doc["exported_at"] == "2026-08-01"
    assert workflow.collection.doc["toolost_production_release_id"] == "73518"
    assert workflow.collection.doc["tracks"] == workflow.original["tracks"]
    assert [event["status"] for event in workflow.collection.doc["provider_edit_history"]] == ["submitted", "completed"]
    assert workflow.collection.doc["provider_edit_track_ids"] == ["98341"]
    assert workflow.provider.await_count == 2
    assert all(call.args == ("GET", "/releases/73518") for call in workflow.provider.await_args_list)


@pytest.mark.parametrize("change", [
    {"upc": "999999999999"}, {"label_name": "Different Label"}, {"p_line": "℗ 2025 Label"},
    {"audio_path": "different.wav"}, {"tracks": []},
])
def test_live_edits_reject_identity_or_unsupported_changes(workflow, change):
    with pytest.raises(server.HTTPException) as exc:
        edits.validate_existing_release_update(workflow.original, {**workflow.original, **change})
    assert exc.value.status_code == 409


@pytest.mark.parametrize("field,value", [
    ("original_release_date", "2025-01-01"), ("preorder_date", "2026-08-01"),
    ("release_time", "12:00"), ("release_timezone", "America/New_York"),
    ("license_type", "Creative Commons"),
])
def test_live_portal_locked_settings_cannot_enter_edit_review(workflow, field, value):
    with pytest.raises(server.HTTPException) as exc:
        edits.validate_existing_release_update(workflow.original, {**workflow.original, field: value})
    assert exc.value.status_code == 409


def test_live_edit_allows_release_date_and_legacy_default_settings(workflow):
    edits.validate_existing_release_update(workflow.original, {
        **workflow.original, "release_date": "2026-08-08", "release_time": "00:00",
        "license_type": "Copyright", "release_timezone": "", "preorder_date": None,
    })


def test_live_edit_preserves_legacy_timezone_and_license_aliases(workflow):
    original = {**workflow.original, "time_zone": "America/New_York", "license_type": "CreativeCommons"}
    edits.validate_existing_release_update(original, {**original, "title": "Corrected"})
    edits.validate_existing_release_update(original, {
        **original, "release_timezone": "America/New_York", "license_type": "Creative Commons",
    })


@pytest.mark.parametrize("provider_id", ["", "../new", "73518?create=true", "https://example.test"])
def test_edit_link_never_uses_invalid_provider_identity(provider_id):
    assert edits.existing_provider_edit_url({"toolost_production_release_id": provider_id}) is None


@pytest.mark.parametrize("field,value", [("id", "new-track"), ("isrc", "USABC2600002"), ("track_number", 2), ("audio_path", "different.wav")])
def test_live_track_identity_is_locked(workflow, field, value):
    proposed = copy.deepcopy(workflow.original)
    proposed["tracks"][0][field] = value
    with pytest.raises(server.HTTPException): edits.validate_existing_release_update(workflow.original, proposed)


@pytest.mark.parametrize("case", ["unreviewed", "flagged", "stale", "wrong_id", "unconfirmed", "blank", "complete_first", "missing_baseline"])
def test_progress_rejects_invalid_state_without_provider_writes(workflow, case):
    changes = {}
    if case == "unreviewed": workflow.collection.doc["edit_pending_review"] = True
    if case == "flagged": workflow.collection.doc["moderation_status"] = "FLAGGED"
    if case == "stale": changes["fingerprint"] = "old-review-token"
    if case == "wrong_id": changes["provider_release_id"] = "99999"
    if case == "unconfirmed": changes["confirmed"] = False
    if case == "blank": changes["reference"] = "   "
    if case == "complete_first": changes["status"] = "completed"
    if case == "missing_baseline": workflow.collection.doc.pop("edit_baseline_snapshot")
    with pytest.raises(server.HTTPException): progress(workflow, **changes)
    workflow.provider.assert_not_awaited()
    assert "provider_edit_history" not in workflow.collection.doc


@pytest.mark.parametrize("case", ["upc", "tracks", "status", "id", "missing_upc"])
def test_provider_identity_must_match_before_recording_submission(workflow, case):
    if case == "upc": workflow.remote["upc"] = "999999999999"
    if case == "tracks": workflow.remote["tracks"][0]["isrc"] = "USABC2600002"
    if case == "status": workflow.remote["status"] = "draft"
    if case == "id": workflow.remote["id"] = 99999
    if case == "missing_upc": workflow.collection.doc["upc"] = None
    with pytest.raises(server.HTTPException): progress(workflow)
    assert "provider_edit_history" not in workflow.collection.doc


def test_duplicate_submission_and_changes_while_submitted_are_blocked(workflow):
    progress(workflow)
    with pytest.raises(server.HTTPException): progress(workflow)
    with pytest.raises(server.HTTPException):
        edits.validate_existing_release_update(workflow.collection.doc, {**workflow.collection.doc, "title": "Changed again"})
    workflow.provider.assert_awaited_once()


def test_live_update_never_enters_new_release_export_or_auto_worker(workflow, monkeypatch):
    monkeypatch.setattr(server, "TOOLOST_ENVIRONMENT", "production")
    monkeypatch.setattr(server, "AUTOMATED_RELEASE_DELIVERY_ENABLED", True)
    with pytest.raises(server.HTTPException):
        asyncio.run(server.export_admin_toolost_release("live-release", server.ToolostProductionExportRequest(), SimpleNamespace()))
    asyncio.run(server.run_automated_release_delivery_pipeline("live-release"))
    workflow.provider.assert_not_awaited()
    assert workflow.collection.doc["automated_delivery_status"] == "manual_edit_required"


def test_stale_database_write_cannot_mark_update_submitted(workflow, monkeypatch):
    monkeypatch.setattr(workflow.collection, "update_one", AsyncMock(return_value=SimpleNamespace(matched_count=0)))
    with pytest.raises(server.HTTPException) as exc: progress(workflow)
    assert exc.value.status_code == 409
    assert "provider_edit_history" not in workflow.collection.doc


def test_edit_fingerprint_covers_lyrics_and_release_version(workflow):
    release = workflow.collection.doc
    old = server.build_provider_edit_fingerprint(release)
    assert server.build_provider_edit_fingerprint({**release, "release_version": "Deluxe"}) != old
    changed = copy.deepcopy(release); changed["tracks"][0]["lyrics"] = "Corrected lyrics"
    assert server.build_provider_edit_fingerprint(changed) != old


def test_live_update_assets_stay_locked_after_needs_fixes(workflow):
    with pytest.raises(server.HTTPException):
        server.require_release_primary_assets_mutable({**workflow.collection.doc, "status": "needs_fixes"})


def test_completion_rejects_recreated_provider_track(workflow):
    progress(workflow)
    workflow.remote["tracks"][0]["id"] = 99999
    with pytest.raises(server.HTTPException): progress(workflow, "completed")
    assert workflow.collection.doc["provider_edit_status"] == "submitted"


@pytest.mark.parametrize("include_tracks", [False, True])
def test_artist_live_metadata_edit_enters_review_and_keeps_provider_link(workflow, monkeypatch, include_tracks):
    workflow.collection.doc = copy.deepcopy(workflow.original)
    monkeypatch.setattr(server, "can_access_release", lambda *_args: True)
    monkeypatch.setattr(server, "require_non_viewer", lambda *_args: None)
    monkeypatch.setattr(server, "require_not_manual_review", lambda *_args: None)
    monkeypatch.setattr(server, "sync_release_split_records", AsyncMock())
    monkeypatch.setattr(server, "log_activity_event", AsyncMock())
    monkeypatch.setattr(server, "_delete_internal_approved_catalog_entries", AsyncMock())
    monkeypatch.setattr(server, "_delete_chromaprint_catalog_entries", AsyncMock())
    monkeypatch.setattr(server, "build_release_slug", AsyncMock(return_value="corrected"))
    data = {"title": "Corrected"}
    if include_tracks:
        data["tracks"] = copy.deepcopy(workflow.original["tracks"])
        # The editor may omit a local track ID; preserve it by position.
        data["tracks"][0].pop("id")
    response = asyncio.run(server.update_release("live-release", server.ReleaseUpdate(**data), SimpleNamespace(client=None)))
    assert response["edit_pending_review"] is True
    assert workflow.collection.doc["provider_edit_status"] == "review_pending"
    assert workflow.collection.doc["provider_edit_original_status"] == "live"
    assert workflow.collection.doc["toolost_production_release_id"] == "73518"
    for key in ("id", "track_number", "isrc", "audio_path"):
        assert workflow.collection.doc["tracks"][0][key] == workflow.original["tracks"][0][key]
    assert workflow.collection.doc["edit_baseline_snapshot"]["title"] == "Original"
    workflow.provider.assert_not_awaited()


def test_split_only_changes_do_not_invalidate_submitted_provider_edit(workflow):
    progress(workflow)
    before = server.build_provider_edit_fingerprint(workflow.collection.doc)
    workflow.collection.doc["collaborator_splits"] = [{"email": "collaborator@example.test", "share_percent": 20, "status": "accepted"}]
    assert server.build_provider_edit_fingerprint(workflow.collection.doc) == before
    progress(workflow, "completed")


def test_completed_release_can_start_another_review_without_new_identity(workflow):
    progress(workflow); progress(workflow, "completed")
    previous = workflow.collection.doc
    edits.validate_existing_release_update(previous, {**previous, "title": "Another correction"})
    fields = edits.existing_release_review_fields(previous, "next-request")
    assert fields["provider_edit_status"] == "review_pending"
    assert fields["provider_edit_original_status"] == "live"
    assert fields["provider_edit_submitted_at"] is None
    assert fields["provider_edit_original_exported_at"] == "2026-08-01"


def test_submitted_update_cannot_be_returned_for_fixes_mid_delivery(workflow):
    progress(workflow)
    with pytest.raises(server.HTTPException):
        asyncio.run(server.reject_release_from_export("live-release", server.RejectReleaseRequest(reason="Another change"), SimpleNamespace()))
    assert workflow.collection.doc["provider_edit_status"] == "submitted"


@pytest.mark.parametrize("admin", [False, True])
def test_editor_followup_submit_keeps_the_live_edit_review(workflow, monkeypatch, admin):
    workflow.collection.doc.update({"status": "pending", "edit_pending_review": True})
    monkeypatch.setattr(server, "can_access_release", lambda *_args: True)
    monkeypatch.setattr(server, "require_non_viewer", lambda *_args: None)
    monkeypatch.setattr(server, "require_not_manual_review", lambda *_args: None)
    endpoint = server.admin_resubmit_release if admin else server.submit_release
    result = asyncio.run(endpoint("live-release", SimpleNamespace(), server.BackgroundTasks()))
    assert result["edit_pending_review"] is True
    assert workflow.collection.doc["provider_edit_status"] == "review_pending"
    assert workflow.collection.doc["edit_pending_review"] is True
    workflow.provider.assert_not_awaited()


def test_live_release_cannot_be_deleted_while_its_edit_is_in_review(workflow, monkeypatch):
    workflow.collection.doc.update({"status": "pending", "edit_pending_review": True})
    monkeypatch.setattr(server, "can_access_release", lambda *_args: True)
    monkeypatch.setattr(server, "require_non_viewer", lambda *_args: None)
    monkeypatch.setattr(server, "require_not_manual_review", lambda *_args: None)
    with pytest.raises(server.HTTPException):
        asyncio.run(server.delete_release("live-release", SimpleNamespace()))
    assert workflow.collection.doc["id"] == "live-release"


def test_legacy_live_release_with_missing_provider_checkpoint_never_creates_new_release(workflow, monkeypatch):
    release = copy.deepcopy(workflow.original)
    for field in list(release):
        if field.startswith("toolost_production_"): release.pop(field)
    release.update({"is_exported": False, "status": "approved", "toolost_provider_status": "live"})
    release["toolost_production_source_fingerprint"] = server.build_toolost_source_fingerprint(release)
    workflow.collection.doc = release
    monkeypatch.setattr(server, "TOOLOST_ENVIRONMENT", "production")
    with pytest.raises(server.HTTPException):
        asyncio.run(server.export_admin_toolost_release("live-release", server.ToolostProductionExportRequest(), SimpleNamespace()))
    workflow.provider.assert_not_awaited()


def test_non_staff_cannot_read_or_record_provider_edits(workflow, monkeypatch):
    # Exercise the actual role/permission gate rather than the staff fixture.
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "artist", "role": "artist"}))
    monkeypatch.setattr(server, "require_admin_panel_access", ACCESS_GATE)
    with pytest.raises(server.HTTPException) as exc: progress(workflow)
    assert exc.value.status_code == 403
    workflow.provider.assert_not_awaited()


@pytest.mark.parametrize("marker", ["summary", "baseline", "pending", "provider"])
def test_approved_exported_edit_remains_in_release_request_queue(workflow, marker):
    release = {**workflow.original, "status": "approved", "is_exported": True}
    if marker == "summary": release["edit_change_summary"] = [{"field": "title", "label": "Title", "before": "Before", "after": "Original"}]
    if marker == "baseline": release["edit_baseline_snapshot"] = {**server.capture_release_edit_snapshot(release), "title": "Before"}
    if marker == "pending": release["edit_pending_review"] = True
    if marker == "provider": release["provider_edit_status"] = "submitted"
    assert server.has_active_approved_release_edit(release)
    assert server.is_release_waiting_in_admin_export_queue(release)
    assert not server.is_release_waiting_in_admin_export_queue({**release, "provider_edit_status": "completed"})
    assert not server.is_release_waiting_in_admin_export_queue({**release, "status": "distributed"})
    assert not server.is_release_waiting_in_admin_export_queue({**release, "toolost_sandbox_test": True})


def test_old_edit_history_without_changes_does_not_reopen_completed_delivery(workflow):
    release = {**workflow.original, "status": "approved", "edit_revision_count": 3, "edit_change_summary": []}
    release["edit_baseline_snapshot"] = server.capture_release_edit_snapshot(release)
    assert not server.has_active_approved_release_edit(release)
    assert not server.is_release_waiting_in_admin_export_queue(release)


def test_legacy_edit_summary_can_be_reviewed_and_completed_without_new_delivery(workflow):
    doc = workflow.collection.doc
    doc.pop("edit_baseline_snapshot")
    doc.pop("provider_edit_status")
    doc["edit_change_summary"] = [{"field": "title", "label": "Title", "before": "Original", "after": "Corrected"}]
    doc["is_exported"] = True
    packet = asyncio.run(server.get_provider_edit_request("live-release", SimpleNamespace()))
    assert packet["changes"] == doc["edit_change_summary"]
    progress(workflow)
    progress(workflow, "completed")
    assert not server.is_release_waiting_in_admin_export_queue(workflow.collection.doc)
    assert workflow.collection.doc["toolost_production_release_id"] == "73518"
    assert all(call.args == ("GET", "/releases/73518") for call in workflow.provider.await_args_list)


def test_approved_edit_list_and_count_agree_and_keep_new_submissions_separate(workflow, monkeypatch):
    edit = {**workflow.original, "status": "approved", "edit_change_summary": [{"field": "title", "label": "Title", "before": "Before", "after": "Original"}]}
    new = {**workflow.original, "id": "new", "status": "approved", "is_exported": False}
    for key in list(new):
        if key.startswith('toolost_') or key in {'exported_at', 'live_at', 'distributed_at'}: new.pop(key)
    old = {**workflow.original, "id": "old", "status": "approved", "edit_change_summary": []}
    old["edit_baseline_snapshot"] = server.capture_release_edit_snapshot(old)
    completed = {**edit, "id": "completed", "provider_edit_status": "completed"}
    class Cursor:
        def sort(self, *_args): return self
        async def to_list(self, *_args): return [edit, new, old, completed]
    collection = SimpleNamespace(find=lambda *_args: Cursor())
    monkeypatch.setattr(server, "db", SimpleNamespace(releases=collection))
    count = asyncio.run(server.admin_export_pending_count(SimpleNamespace()))
    rows = asyncio.run(server.admin_export_pending_releases(SimpleNamespace()))
    assert count["pending_count"] == len(rows) == 2
    assert {row["id"] for row in rows} == {"live-release", "new"}
    assert next(row for row in rows if row["id"] == "live-release")["requires_existing_release_update"] is True
    assert next(row for row in rows if row["id"] == "new")["requires_existing_release_update"] is False


def test_reapproved_delivered_release_with_erased_edit_markers_is_recovered(workflow):
    doc = workflow.collection.doc
    for key in list(doc):
        if key.startswith("provider_edit_") or key.startswith("edit_"):doc.pop(key)
    doc.update({"is_exported": True, "submitted_at": "2026-10-19T05:58:02Z", "approved_at": "2026-10-19T13:32:20Z"})
    doc["tracks"][0]["title"] = "Corrected"
    workflow.remote.update({"title": "Original"})
    assert server.was_resubmitted_after_delivery(doc)
    assert server.has_active_approved_release_edit(doc)
    assert server.is_release_waiting_in_admin_export_queue(doc)
    packet = asyncio.run(server.get_provider_edit_request("live-release", SimpleNamespace()))
    assert packet["recovered_legacy_edit"] is True
    assert any(change["field"] == "title" and change["before"] == "Original" and change["after"] == "Corrected" for change in packet["changes"])
    progress(workflow)
    progress(workflow, "completed")
    assert not server.is_release_waiting_in_admin_export_queue(workflow.collection.doc)
    assert workflow.collection.doc["status"] == "live"
    assert all(call.args == ("GET", "/releases/73518") for call in workflow.provider.await_args_list)


@pytest.mark.parametrize("submitted,approved", [(None,None), ("bad","bad"), ("2026-07-01","2026-07-02"), ("2026-10-19","2026-10-18")])
def test_reapproval_recovery_requires_a_submission_after_delivery(workflow, submitted, approved):
    assert not server.was_resubmitted_after_delivery({**workflow.original, "submitted_at": submitted, "approved_at": approved})


def test_reconciliation_compares_names_and_roles_without_treating_provider_ids_as_edits(workflow):
    release = workflow.collection.doc
    release["tracks"][0]["songwriter_names"] = ["Correct Writer"]
    remote = {"tracks": [{"id": 98341, "isrc": "USABC2600001", "title": "Original", "writers": [{"id": 456, "name": "Old Writer", "role": ["composer"]}]}]}
    changes = server.build_provider_reconciliation_changes(release, remote)
    rename = next(change for change in changes if change["field"].startswith("tracks.1.writers.name."))
    assert rename["before"] == "Old Writer" and rename["after"] == "Correct Writer"
    assert rename["copy_value"] == "Correct Writer"
    assert rename["track_isrc"] == "USABC2600001" and rename["provider_track_id"] == "98341"
    assert rename["location"].endswith("Participants → Writer roles")


def test_exact_edits_keep_provider_required_writer_role_fallback(workflow):
    release = workflow.collection.doc
    release["tracks"][0]["songwriter_names"] = ["Writer Person"]
    release["toolost_production_writer_role_fallback"] = "composer_instrumentalist"
    remote = {"tracks": [{"writers": [{"name": "Writer Person", "role": ["composer", "instrumentalist"]}]}]}
    assert server.build_provider_reconciliation_changes(release, remote) == []


def test_ambiguous_participant_changes_are_explicit_additions_and_removals(workflow):
    release = workflow.collection.doc
    release["tracks"][0]["songwriter_names"] = ["New One", "New Two"]
    remote = {"tracks": [{"writers": [{"name": "Old One", "role": ["composer", "lyricist"]}, {"name": "Old Two", "role": ["composer", "lyricist"]}]}]}
    changes = server.build_provider_reconciliation_changes(release, remote)
    assert len(changes) == 4
    assert {change["action"] for change in changes} == {"Add this participant", "Remove this participant"}


def test_submitted_exact_changes_stay_visible_when_provider_values_change(workflow):
    workflow.remote["title"] = "Original"
    workflow.collection.doc["tracks"][0]["title"] = "Corrected"
    progress(workflow)
    expected = copy.deepcopy(workflow.collection.doc["provider_edit_submitted_changes"])
    workflow.remote["title"] = "Corrected"
    packet = asyncio.run(server.get_provider_edit_request("live-release", SimpleNamespace()))
    assert packet["changes"] == expected
    workflow.provider.assert_awaited_once()


def test_recovered_edit_packet_rejects_wrong_original_catalog_identity(workflow):
    doc = workflow.collection.doc
    for key in list(doc):
        if key.startswith("provider_edit_") or key.startswith("edit_"): doc.pop(key)
    doc.update({"submitted_at": "2026-10-19T05:58:02Z", "approved_at": "2026-10-19T13:32:20Z"})
    workflow.remote["upc"] = "999999999999"
    with pytest.raises(server.HTTPException) as exc:
        asyncio.run(server.get_provider_edit_request("live-release", SimpleNamespace()))
    assert exc.value.status_code == 409


@pytest.mark.parametrize("metadata", [
    {"edit_change_summary": [{"field": "title", "before": "Old", "after": "New"}]},
    {"edit_pending_review": True, "provider_edit_original_status": "pending_distribution"},
    {"provider_edit_status": "review_pending", "toolost_production_export_status": "draft_ready",
     "toolost_production_release_id": "73518", "toolost_production_completed_stages": ["draft_created"]},
    {"toolost_sandbox_test_passed": True, "toolost_sandbox_release_id": "73518"},
])
def test_unsent_approved_release_stays_in_new_export_queue(metadata):
    release = {"id": "new", "status": "approved", "is_exported": False, **metadata}
    assert not edits.requires_existing_release_update(release)
    assert not server.has_active_approved_release_edit(release)
    assert server.is_release_waiting_in_admin_export_queue(release)
    assert edits.existing_release_review_fields(release, "now") == {}


@pytest.mark.parametrize("delivery", [
    {"toolost_production_export_status": "submitted"},
    {"toolost_production_completed_stages": ["draft_created", "submitted"]},
    {"toolost_production_submitted_at": "2026-11-01T00:00:00Z"},
    {"sent_without_api": True},
    {"sent_without_api_at": "2026-11-01T00:00:00Z"},
    {"distribution_method": "manual_without_api"},
    {"toolost_provider_status": "live"},
])
def test_actually_sent_release_can_enter_edit_queue(delivery):
    release = {"id": "existing", "status": "approved", "is_exported": False, "edit_pending_review": True, **delivery}
    assert edits.requires_existing_release_update(release)
    assert server.has_active_approved_release_edit(release)
    assert server.is_release_waiting_in_admin_export_queue(release)


def test_unsent_release_cannot_open_edit_request(workflow):
    workflow.collection.doc = {
        "id": "live-release", "status": "approved", "is_exported": False,
        "edit_change_summary": [{"field": "title", "before": "Old", "after": "New"}],
        "provider_edit_status": "review_pending", "toolost_production_export_status": "draft_ready",
    }
    with pytest.raises(server.HTTPException) as exc:
        asyncio.run(server.get_provider_edit_request("live-release", SimpleNamespace()))
    assert exc.value.status_code == 409
    workflow.provider.assert_not_awaited()
