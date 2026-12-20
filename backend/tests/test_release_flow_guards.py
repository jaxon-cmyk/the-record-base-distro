"""Release lifecycle guards: review vs takedown, delete vs delivery, live-edit
baselines, export lock staleness, and delivery API token handling."""
import asyncio
import importlib
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest
import requests
from mongomock_motor import AsyncMongoMockClient

from backend import toolost_oauth

server = importlib.import_module("backend.server")

ADMIN = {"_id": "admin-1", "role": "owner", "email": "admin@example.test"}
ARTIST = {"_id": "user-1", "role": "artist", "email": "artist@example.test"}


@pytest.fixture
def db(monkeypatch):
    database = AsyncMongoMockClient().release_flow_guards
    monkeypatch.setattr(server, "db", database)
    return database


def use_user(monkeypatch, user):
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=user))
    monkeypatch.setattr(server, "require_admin_panel_access", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "require_non_viewer", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "require_not_manual_review", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "can_access_release", lambda *_args, **_kwargs: True)


# 1. Approve / reject never overwrite a takedown.

@pytest.mark.parametrize("status", ["takedown_requested", "takedown_completed"])
def test_approve_refuses_release_with_takedown(monkeypatch, db, status):
    use_user(monkeypatch, ADMIN)
    asyncio.run(db.releases.insert_one({"id": "r1", "status": status, "moderation_status": "CLEARED"}))
    with pytest.raises(server.HTTPException) as caught:
        asyncio.run(server.approve_release("r1", server.ReleaseApprovalRequest(
            checklist=sorted(server.RELEASE_APPROVAL_CHECKLIST_KEYS)), SimpleNamespace()))
    assert caught.value.status_code == 409
    assert asyncio.run(db.releases.find_one({"id": "r1"}))["status"] == status


def test_reject_refuses_release_with_takedown(monkeypatch, db):
    use_user(monkeypatch, ADMIN)
    asyncio.run(db.releases.insert_one({"id": "r1", "status": "takedown_requested"}))
    with pytest.raises(server.HTTPException) as caught:
        asyncio.run(server.reject_release("r1", SimpleNamespace(), reason="stale queue"))
    assert caught.value.status_code == 409
    assert asyncio.run(db.releases.find_one({"id": "r1"}))["status"] == "takedown_requested"


# 2. Releases that reached stores need a takedown, never a hard delete.

@pytest.mark.parametrize("delivery_field", ["exported_at", "live_at", "distributed_at", "toolost_production_submitted_at"])
@pytest.mark.parametrize("status", ["store_rejected", "pending", "rejected", "approved"])
def test_delete_refuses_release_that_reached_stores(monkeypatch, db, status, delivery_field):
    use_user(monkeypatch, ARTIST)
    asyncio.run(db.releases.insert_one({"id": "r1", "user_id": "user-1", "status": status, delivery_field: "2026-01-01T00:00:00+00:00"}))
    with pytest.raises(server.HTTPException) as caught:
        asyncio.run(server.delete_release("r1", SimpleNamespace()))
    assert caught.value.status_code == 400
    assert "takedown" in caught.value.detail.lower()
    assert asyncio.run(db.releases.find_one({"id": "r1"})) is not None


def test_release_reached_stores_only_for_delivered_releases():
    assert not server.release_reached_stores({"status": "draft"})
    assert not server.release_reached_stores({"status": "store_rejected"})
    assert server.release_reached_stores({"status": "store_rejected", "exported_at": "2026-01-01T00:00:00+00:00"})
    assert server.release_reached_stores({"status": "pending", "provider_edit_original_status": "live"})


# 5. A rejected live edit keeps the original live baseline.

def test_rejected_live_edit_reuses_original_baseline():
    baseline = {"genre": "Pop", "title": "Original"}
    release = {
        "status": "rejected", "edit_pending_review": False, "edit_baseline_snapshot": baseline,
        "live_at": "2026-01-01T00:00:00+00:00",
    }
    assert server.reusable_release_edit_baseline(release) == baseline


def test_baseline_is_recaptured_when_not_a_pending_or_rejected_live_edit():
    baseline = {"genre": "Pop"}
    # Never delivered: rejection is a normal review, so start fresh.
    assert server.reusable_release_edit_baseline({"status": "rejected", "edit_baseline_snapshot": baseline}) is None
    # Provider already applied the earlier edit.
    assert server.reusable_release_edit_baseline({
        "status": "rejected", "edit_baseline_snapshot": baseline,
        "live_at": "2026-01-01T00:00:00+00:00", "provider_edit_status": "completed",
    }) is None
    # Pending edits always keep theirs.
    assert server.reusable_release_edit_baseline({"edit_pending_review": True, "edit_baseline_snapshot": baseline}) == baseline


# 7a. An orphaned export lock (id but no timestamp) does not lock forever.

@pytest.mark.parametrize("prefix", ["toolost_queue_export", "toolost_production_export"])
@pytest.mark.parametrize("locked_at", [None, ""])
def test_orphaned_export_lock_is_stale(db, prefix, locked_at):
    release = {"id": "r1", f"{prefix}_lock_id": "lock-1", f"{prefix}_locked_at": locked_at}
    assert server.is_toolost_export_lock_active(release) is False
    asyncio.run(db.releases.insert_one(dict(release)))
    assert asyncio.run(db.releases.find_one(server.toolost_release_unlocked_query("r1"))) is not None


@pytest.mark.parametrize("prefix", ["toolost_queue_export", "toolost_production_export"])
def test_fresh_export_lock_still_blocks(db, prefix):
    now = datetime.now(timezone.utc).isoformat()
    release = {"id": "r1", f"{prefix}_lock_id": "lock-1", f"{prefix}_locked_at": now}
    assert server.is_toolost_export_lock_active(release) is True
    asyncio.run(db.releases.insert_one(dict(release)))
    assert asyncio.run(db.releases.find_one(server.toolost_release_unlocked_query("r1"))) is None


# 7b. A provider OAuth 401 must not look like the admin's session expiring.

def test_provider_oauth_401_is_reported_as_502(monkeypatch):
    response = requests.Response()
    response.status_code = 401
    response.json = Mock(return_value={"error": "invalid_client"})
    response._content = b""
    monkeypatch.setattr(toolost_oauth.requests, "post", Mock(return_value=response))
    with pytest.raises(server.HTTPException) as caught:
        toolost_oauth.request_token("https://toolost.com/oauth/token", {"grant_type": "refresh_token"}, "production")
    assert caught.value.status_code == 502
    assert "invalid_client" in caught.value.detail


# 7c. Concurrent exports refresh an expiring token only once.

def test_concurrent_token_requests_refresh_once(monkeypatch, db):
    expiring = {"access_token": "old", "refresh_token": "r-old", "expires_at": datetime.now(timezone.utc).isoformat()}
    state = {"token": dict(expiring)}
    refreshes = []

    async def load_token(include_secret=False, *, client_id=None):
        return dict(state["token"])

    async def refresh(token_doc=None, *, credentials=None):
        refreshes.append(token_doc["refresh_token"])
        await asyncio.sleep(0.05)
        state["token"] = {
            "access_token": "new", "refresh_token": "r-new",
            "expires_at": (datetime.now(timezone.utc) + timedelta(days=10)).isoformat(),
        }
        return dict(state["token"])

    monkeypatch.setattr(server, "load_toolost_oauth_credentials", AsyncMock(return_value=("client", "secret")))
    monkeypatch.setattr(server, "load_toolost_token", load_token)
    monkeypatch.setattr(server, "refresh_toolost_token", refresh)
    monkeypatch.setattr(server, "_toolost_token_refresh_lock", asyncio.Lock())

    async def both():
        return await asyncio.gather(server.get_toolost_access_token(), server.get_toolost_access_token())

    assert asyncio.run(both()) == ["new", "new"]
    assert refreshes == ["r-old"]
