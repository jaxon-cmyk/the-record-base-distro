import asyncio
import os
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "test_db")
os.environ.setdefault("JWT_SECRET", "test-secret")

from backend import server


@pytest.fixture
def token_store(monkeypatch):
    encrypted = server.encrypt_toolost_payload({"access_token": "saved-token", "refresh_token": "saved-refresh"})
    settings = SimpleNamespace(find_one=AsyncMock(return_value={
        "encrypted_value": encrypted,
        "metadata": {"validation_error": "token_invalid"},
    }), update_one=AsyncMock())
    monkeypatch.setattr(server, "db", SimpleNamespace(site_settings=settings))
    monkeypatch.setattr(server, "load_toolost_oauth_credentials", AsyncMock(return_value=("client", "secret")))
    return settings, encrypted


def test_rejection_is_scoped_to_exact_saved_token(token_store):
    settings, encrypted = token_store
    asyncio.run(server.mark_toolost_token_rejected("saved-token"))
    query, update = settings.update_one.await_args.args
    assert query["encrypted_value"] == encrypted
    assert update == {"$set": {"metadata.validation_error": "token_invalid"}}
    assert "saved-token" not in str(update)


def test_old_request_cannot_mark_refreshed_token_invalid(token_store):
    settings, _ = token_store
    asyncio.run(server.mark_toolost_token_rejected("old-token"))
    settings.update_one.assert_not_awaited()


def test_rejected_token_status_does_not_expose_secrets(token_store):
    status = asyncio.run(server.load_toolost_token(client_id="client"))
    assert status["validation_error"] == "token_invalid"
    assert "saved-token" not in str(status)
    assert "saved-refresh" not in str(status)


def test_refresh_replaces_rejection_metadata(token_store):
    settings, _ = token_store
    asyncio.run(server.save_toolost_token({"access_token": "fresh-token"}, client_id="client"))
    metadata = settings.update_one.await_args.args[1]["$set"]["metadata"]
    assert "validation_error" not in metadata


def test_status_requires_reconnect_after_explicit_provider_rejection(monkeypatch, token_store):
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"role": "owner"}))
    monkeypatch.setattr(server, "get_toolost_usage_status_best_effort", AsyncMock(return_value={}))
    status = asyncio.run(server.get_admin_toolost_status(SimpleNamespace()))
    assert status["configured"] is True
    assert status["connected"] is False
    assert status["needs_oauth"] is True


def test_invalid_token_response_records_rejection_without_replaying_request(monkeypatch):
    monkeypatch.setattr(server, "get_toolost_access_token", AsyncMock(return_value="rejected-token"))
    for name in ("reserve_toolost_api_call", "release_toolost_api_call_reservation", "record_toolost_quota_headers"):
        monkeypatch.setattr(server, name, AsyncMock(return_value={}))
    rejected = AsyncMock()
    monkeypatch.setattr(server, "mark_toolost_token_rejected", rejected)
    calls = []

    def request(*args):
        calls.append(args)
        return 401, {"error": "Unauthenticated.", "code": "token_invalid"}, {}

    monkeypatch.setattr(server, "_request_toolost_api", request)
    with pytest.raises(server.HTTPException) as error:
        asyncio.run(server.request_toolost_api("GET", "/me"))
    assert error.value.status_code == 401
    assert "reconnect Delivery API" in error.value.detail["message"]
    rejected.assert_awaited_once_with("rejected-token")
    assert len(calls) == 1
