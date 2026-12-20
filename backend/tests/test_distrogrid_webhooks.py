import asyncio
import hashlib
import hmac
import json
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from fastapi import HTTPException

from backend import distrogrid_api as dg


def test_webhook_secret_and_event_projection(monkeypatch):
    monkeypatch.setenv("JWT_SECRET", "distrogrid-test-secret")
    encrypted = dg.protect_webhook_secret("dgwsec_example")
    assert "dgwsec_example" not in encrypted
    assert dg.reveal_webhook_secret(encrypted) == "dgwsec_example"
    assert "secret_encrypted" not in dg.json_safe({"id": "hook", "secret_encrypted": encrypted})
    release = {"id": "release-1", "moderation_status": "CLEARED", "status": "pending", "delivery_status": "not_submitted"}
    assert dg.webhook_event_snapshot("release.moderation.completed", release)["status"] == "CLEARED"
    assert dg.webhook_event_snapshot("delivery.status.changed", release) is None
    release["delivery_status"] = "delivered"
    assert dg.webhook_event_snapshot("delivery.status.changed", release)["status"] == "delivered"


def test_webhook_url_rejects_private_networks(monkeypatch):
    monkeypatch.setattr(dg.socket, "getaddrinfo", lambda *args, **kwargs: [(None, None, None, None, ("127.0.0.1", 443))])
    with pytest.raises(HTTPException) as exc:
        dg.validate_webhook_url("https://internal.example/hook")
    assert exc.value.status_code == 400
    with pytest.raises(HTTPException):
        dg.validate_webhook_url("https://user:pass@example.com/hook")


def test_webhook_delivery_is_signed_and_marked_delivered(monkeypatch):
    monkeypatch.setenv("JWT_SECRET", "distrogrid-test-secret")
    monkeypatch.setattr(dg.socket, "getaddrinfo", lambda *args, **kwargs: [(None, None, None, None, ("8.8.8.8", 443))])
    event = {"id": "event-1", "type": "delivery.status.changed", "data": {"release_id": "release-1", "status": "delivered"}}
    outbox_row = {"_id": "event-1", "id": "event-1", "webhook_id": "hook-1", "tenant_id": "tenant-1", "status": "pending", "next_attempt_at": "2000-01-01", "event": event, "attempts": 0}
    secret = "dgwsec_example"
    hook = {"id": "hook-1", "url": "https://events.example/hook", "status": "active", "secret_encrypted": dg.protect_webhook_secret(secret)}
    sent = []

    def post(url, **kwargs):
        sent.append((url, kwargs))
        timestamp = kwargs["headers"]["X-DistroGrid-Timestamp"]
        expected = hmac.new(secret.encode(), timestamp.encode() + b"." + kwargs["data"], hashlib.sha256).hexdigest()
        assert kwargs["headers"]["X-DistroGrid-Signature"] == f"sha256={expected}"
        assert kwargs["allow_redirects"] is False
        assert json.loads(kwargs["data"])["type"] == "delivery.status.changed"
        return SimpleNamespace(status_code=200)

    monkeypatch.setattr(dg.requests, "post", post)

    class Cursor:
        def sort(self, *_): return self
        async def to_list(self, _): return [outbox_row]

    class Outbox:
        def find(self, *_): return Cursor()
        async def update_many(self, *_): return None
        async def find_one_and_update(self, *_args, **_kwargs):
            outbox_row["status"] = "processing"
            return outbox_row
        async def update_one(self, _query, update):
            outbox_row.update(update["$set"])

    class Hooks:
        async def find_one(self, *_): return hook
        async def update_one(self, _query, update): hook.update(update["$set"])

    monkeypatch.setattr(dg, "db", SimpleNamespace(distrogrid_tenants=SimpleNamespace(find_one=AsyncMock(return_value={"status": "active"})), distrogrid_webhook_outbox=Outbox(), distrogrid_webhooks=Hooks()))
    asyncio.run(dg.process_webhook_outbox())
    assert len(sent) == 1
    assert outbox_row["status"] == "delivered"
    assert hook["failure_count"] == 0


def test_scanner_queues_only_matching_environment_and_completed_state(monkeypatch):
    hook = {"id": "hook-1", "tenant_id": "tenant-1", "environment": "live",
            "created_at": "2026-10-01T00:00:00+00:00", "events": ["release.moderation.completed", "delivery.status.changed"]}
    release = {"id": "release-1", "moderation_status": "CLEARED", "delivery_status": "not_submitted",
               "status": "pending", "updated_at": "2026-10-02T00:00:00+00:00"}
    queued = []

    class HookCursor:
        async def to_list(self, _): return [hook]

    class Hooks:
        def find(self, query):
            assert query == {"status": "active", "secret_encrypted": {"$exists": True}}
            return HookCursor()

    class ReleaseCursor:
        def __aiter__(self):
            async def rows(): yield release
            return rows()

    class Releases:
        def find(self, query):
            assert query["distrogrid_tenant_id"] == "tenant-1"
            assert query["distrogrid_environment"] == "live"
            assert query["updated_at"] == {"$gt": hook["created_at"]}
            return ReleaseCursor()

    class States:
        async def find_one(self, _): return None
        async def update_one(self, *_args, **_kwargs): return None

    class Outbox:
        async def insert_one(self, row): queued.append(row)

    monkeypatch.setattr(dg, "db", SimpleNamespace(distrogrid_tenants=SimpleNamespace(find_one=AsyncMock(return_value={"status": "active"})), distrogrid_webhooks=Hooks(), releases=Releases(),
                                                   distrogrid_webhook_states=States(), distrogrid_webhook_outbox=Outbox()))
    asyncio.run(dg.scan_webhook_events())
    assert len(queued) == 1
    assert queued[0]["event"]["type"] == "release.moderation.completed"


def test_api_release_lookup_is_environment_scoped(monkeypatch):
    class Releases:
        async def find_one(self, query):
            assert query == {"id": "release-1", "distrogrid_tenant_id": "tenant-1", "distrogrid_environment": "test"}
            return None

    monkeypatch.setattr(dg, "db", SimpleNamespace(releases=Releases()))
    principal = {"tenant": {"id": "tenant-1"}, "environment": "test"}
    with pytest.raises(HTTPException) as exc:
        asyncio.run(dg.scoped_api_release("release-1", principal))
    assert exc.value.status_code == 404
