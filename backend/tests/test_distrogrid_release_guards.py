import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from backend import distrogrid_api as dg


def run(coro):
    return asyncio.run(coro)


def test_client_supplied_audio_fields_cannot_complete_a_release(monkeypatch):
    inserted = []

    async def insert_one(document):
        inserted.append(document)

    monkeypatch.setattr(dg, "db", SimpleNamespace(releases=SimpleNamespace(insert_one=insert_one), distrogrid_api_keys=SimpleNamespace(find_one=AsyncMock(return_value=None)), distrogrid_users=SimpleNamespace(find_one=AsyncMock(return_value=None))))
    monkeypatch.setattr(dg, "audit", AsyncMock())
    monkeypatch.setattr(dg, "_release_normalizer", None)
    monkeypatch.setattr(dg, "_submission_validator", None)
    payload = dg.ReleaseCreate(
        title="Test", primary_artists=["Artist"], label_name="Label",
        tracks=[{"title": "Track", "audio_path": "/tmp/forged.wav", "audio_url": "https://example.com/audio", "audio_uploaded": True}],
    )
    run(dg.create_canonical_release("tenant-1", "artist-1", payload))

    assert "audio_path" not in inserted[0]["tracks"][0]
    assert "audio_url" not in inserted[0]["tracks"][0]
    assert not dg.release_assets_complete({**inserted[0], "artwork_path": "/tmp/artwork.jpg"})


def test_track_metadata_edit_retains_only_server_stored_assets():
    existing = [{"title": "Old", "audio_path": "/trusted/audio.wav", "audio_url": "/api/audio", "audio_uploaded": True}]
    edited = dg.trusted_tracks([{"title": "New", "audio_path": "/forged/audio.wav", "audio_url": "https://example.com/forged"}], existing)

    assert edited[0]["title"] == "New"
    assert edited[0]["audio_path"] == "/trusted/audio.wav"
    assert edited[0]["audio_url"] == "/api/audio"


def test_approved_release_cannot_be_resubmitted_or_replaced(monkeypatch):
    release = {
        "id": "release-1", "distrogrid_tenant_id": "tenant-1", "distrogrid_submitter_id": "artist-1",
        "status": "pending", "distrogrid_label_status": "approved", "delivery_status": "not_submitted",
        "title": "Test", "primary_artists": ["Artist"], "label_name": "Label", "release_date": "2026-12-01", "territories": ["Worldwide"], "tracks": [{"title": "Track", "credits": [{"name": "Writer", "role": "Composer"}], "audio_path": "/trusted/audio.wav"}],
        "artwork_path": "/trusted/artwork.jpg", "metadata": {"rights_certified": True, "genre": "Pop", "license_type": "Copyright"},
    }
    releases = SimpleNamespace(find_one=AsyncMock(return_value=release), update_one=AsyncMock())
    monkeypatch.setattr(dg, "db", SimpleNamespace(releases=releases))
    user = {"id": "artist-1", "tenant_id": "tenant-1", "role": "artist", "permissions": ["releases:create"]}

    with pytest.raises(dg.HTTPException) as error:
        run(dg.submit_to_label("release-1", dg.BackgroundTasks(), user))
    assert error.value.status_code == 409

    with pytest.raises(dg.HTTPException) as error:
        run(dg.upload_release_artwork("release-1", SimpleNamespace(), file=SimpleNamespace(filename="replacement.jpg"), user=user))
    assert error.value.status_code == 409
    releases.update_one.assert_not_awaited()


def test_branding_patch_keeps_existing_logo_and_favicon(monkeypatch):
    previous = {"branding": {"brand_name": "Label", "logo_url": "https://example.com/logo.png", "favicon_url": "https://example.com/icon.png"}}
    tenants = SimpleNamespace(find_one=AsyncMock(return_value=previous), update_one=AsyncMock())
    monkeypatch.setattr(dg, "db", SimpleNamespace(distrogrid_tenants=tenants))
    monkeypatch.setattr(dg, "audit", AsyncMock())
    monkeypatch.setattr(dg, "_release_normalizer", None)
    monkeypatch.setattr(dg, "_submission_validator", None)
    user = {"id": "owner-1", "tenant_id": "tenant-1", "role": "owner"}

    result = run(dg.update_branding(dg.BrandingUpdate(primary_color="#112233"), SimpleNamespace(headers={}), user))

    assert result["branding"] == {**previous["branding"], "primary_color": "#112233"}
    assert tenants.update_one.await_args.args[1]["$set"]["branding"]["favicon_url"] == "https://example.com/icon.png"


def test_artist_submission_and_label_approval_move_forward_once(monkeypatch):
    release = {
        "id": "release-1", "distrogrid_tenant_id": "tenant-1", "distrogrid_submitter_id": "artist-1",
        "status": "draft", "distrogrid_label_status": "draft", "delivery_status": "not_submitted",
        "title": "Test", "primary_artists": ["Artist"], "label_name": "Label", "release_date": "2026-12-01", "territories": ["Worldwide"], "tracks": [{"title": "Track", "credits": [{"name": "Writer", "role": "Composer"}], "audio_path": "/trusted/audio.wav"}],
        "artwork_path": "/trusted/artwork.jpg", "metadata": {"rights_certified": True, "genre": "Pop", "license_type": "Copyright"},
    }

    async def find_one(_query):
        return dict(release)

    async def update_one(query, update):
        if any((release.get(key) not in value["$in"] if isinstance(value, dict) and "$in" in value else release.get(key) != value) for key, value in query.items()):
            return SimpleNamespace(matched_count=0)
        release.update(update["$set"])
        return SimpleNamespace(matched_count=1)

    monkeypatch.setattr(dg, "db", SimpleNamespace(releases=SimpleNamespace(find_one=find_one, update_one=update_one), distrogrid_tenants=SimpleNamespace(find_one=AsyncMock(return_value=None))))
    monkeypatch.setattr(dg, "audit", AsyncMock())
    monkeypatch.setattr(dg, "_release_normalizer", None)
    monkeypatch.setattr(dg, "_submission_validator", None)
    monkeypatch.setattr(dg, "_moderation_runner", None)
    artist = {"id": "artist-1", "tenant_id": "tenant-1", "role": "artist", "permissions": ["releases:create"]}
    reviewer = {"id": "reviewer-1", "tenant_id": "tenant-1", "role": "reviewer", "permissions": ["releases:approve"]}

    assert run(dg.submit_to_label("release-1", dg.BackgroundTasks(), artist))["status"] == "label_review"
    assert run(dg.label_decision("release-1", dg.DecisionRequest(decision="approve"), dg.BackgroundTasks(), reviewer))["status"] == "pending"
    with pytest.raises(dg.HTTPException) as error:
        run(dg.submit_to_label("release-1", dg.BackgroundTasks(), artist))
    assert error.value.status_code == 409


def test_portal_release_limit_follows_plan_and_admin_override():
    assert dg.portal_release_limit({"portal_plan": "starter"}) == 2_000
    assert dg.portal_release_limit({"portal_plan": "scale"}) == 10_000
    assert dg.portal_release_limit({"portal_plan": "enterprise"}) is None
    assert dg.portal_release_limit({"portal_plan": "starter", "release_limit": 5}) == 5
    assert dg.portal_release_limit({"api_plan": "launch"}) is None
    assert dg.tenant_entitlements({"portal_plan": "starter", "release_limit": 5})["limits"]["portal_submissions_per_year"] == 5


def test_admin_release_actions_wait_for_label_approval(monkeypatch):
    release = {"id": "release-1", "distrogrid_tenant_id": "tenant-1", "status": "label_review", "distrogrid_label_status": "submitted"}
    releases = SimpleNamespace(find_one=AsyncMock(return_value=release), update_one=AsyncMock())
    monkeypatch.setattr(dg, "db", SimpleNamespace(releases=releases))
    monkeypatch.setattr(dg, "require_admin", AsyncMock(return_value={"_id": "admin-1"}))
    monkeypatch.setattr(dg, "audit", AsyncMock())
    for action in ("rescan", "approve", "request_fixes"):
        with pytest.raises(dg.HTTPException) as error:
            run(dg.admin_release_action("release-1", dg.AdminReleaseAction(action=action, reason="staff check"), SimpleNamespace(headers={}), dg.BackgroundTasks()))
        assert error.value.status_code == 409
    releases.update_one.assert_not_awaited()
