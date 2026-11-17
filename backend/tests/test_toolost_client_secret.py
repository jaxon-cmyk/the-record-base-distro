import asyncio
import os
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest

os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "test_db")
os.environ.setdefault("JWT_SECRET", "test-secret")

from backend import server


@pytest.fixture
def credentials(monkeypatch):
    collection = SimpleNamespace(
        find_one=AsyncMock(return_value=None),
        update_one=AsyncMock(),
    )
    monkeypatch.setattr(server, "db", SimpleNamespace(toolost_oauth_credentials=collection))
    monkeypatch.setattr(server, "TOOLOST_ENVIRONMENT", "production")
    monkeypatch.setattr(server, "TOOLOST_CLIENT_ID", "example-client-id")
    monkeypatch.setattr(server, "TOOLOST_CLIENT_SECRET", "existing-env-secret")
    return collection


def test_owner_can_save_encrypted_secret_used_by_oauth_refresh(monkeypatch, credentials):
    owner = {"_id": "owner-id", "role": "owner"}
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=owner))
    request = SimpleNamespace(json=AsyncMock(return_value={"client_secret": "replacement-secret"}))

    assert asyncio.run(server.load_toolost_client_secret()) == "existing-env-secret"
    result = asyncio.run(server.update_admin_toolost_client_secret(request))
    assert result == {"message": "Too Lost client secret saved"}
    stored = credentials.update_one.await_args.args[1]["$set"]
    assert stored["updated_by"] == "owner-id"
    assert "replacement-secret" not in str(stored)
    credentials.find_one.return_value = stored

    token_request = Mock(return_value={"access_token": "example-token", "expires_in": 3600})
    monkeypatch.setattr(server, "post_toolost_production_token_form", token_request)
    monkeypatch.setattr(server, "save_toolost_token", AsyncMock())
    asyncio.run(server.refresh_toolost_token({"refresh_token": "example-refresh"}))
    assert token_request.call_args.args[0]["client_secret"] == "replacement-secret"

    monkeypatch.setattr(server, "TOOLOST_ENVIRONMENT", "sandbox")
    credentials.find_one.reset_mock()
    assert asyncio.run(server.load_toolost_client_secret()) == "existing-env-secret"
    credentials.find_one.assert_not_awaited()


def test_export_admin_cannot_update_client_secret(monkeypatch, credentials):
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"role": "admin"}))
    monkeypatch.setattr(server, "require_admin_panel_access", Mock())
    request = SimpleNamespace(json=AsyncMock())

    with pytest.raises(server.HTTPException) as error:
        asyncio.run(server.update_admin_toolost_client_secret(request))
    assert error.value.status_code == 403
    request.json.assert_not_awaited()
    credentials.update_one.assert_not_awaited()


def test_invalid_secret_is_neither_saved_nor_echoed(monkeypatch, credentials):
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"role": "owner"}))
    request = SimpleNamespace(json=AsyncMock(return_value={"client_secret": "malformed secret"}))

    with pytest.raises(server.HTTPException) as error:
        asyncio.run(server.update_admin_toolost_client_secret(request))
    assert error.value.status_code == 400
    assert "malformed secret" not in error.value.detail
    credentials.update_one.assert_not_awaited()


def test_unreadable_secret_fails_closed(credentials):
    credentials.find_one.return_value = {"encrypted_value": "invalid"}
    with pytest.raises(server.HTTPException) as error:
        asyncio.run(server.load_toolost_client_secret())
    assert error.value.status_code == 503
