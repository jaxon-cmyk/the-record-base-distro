import asyncio
import hashlib
from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient

from backend.tests.test_api_contract import server


def test_legal_admin_can_read_complete_draft_without_changing_active_agreement(monkeypatch):
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"role": "owner"}))
    active_version = server.CURRENT_AGREEMENT_VERSION

    response = server.Response()
    result = asyncio.run(server.get_master_agreement_v101_draft(object(), response))

    assert result["status"] == "draft_not_effective"
    assert result["display_version"] == "10.1"
    assert "FINAL REVIEW DRAFT — NOT PUBLISHED OR EFFECTIVE" in result["content_markdown"]
    assert "## 1. Eligibility and Representation" in result["content_markdown"]
    assert "## 32. Miscellaneous" in result["content_markdown"]
    assert result["sha256"] == hashlib.sha256(result["content_markdown"].encode("utf-8")).hexdigest()
    assert response.headers["cache-control"] == "private, no-store"
    assert server.CURRENT_AGREEMENT_VERSION == active_version


def test_customer_cannot_access_internal_draft(monkeypatch):
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"role": "artist"}))

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.get_master_agreement_v101_draft(object(), server.Response()))

    assert exc_info.value.status_code == 403


def test_draft_endpoint_is_not_public():
    paths = server.app.openapi()["paths"]
    assert "/api/admin/legal-drafts/master-agreement-v10.1" in paths
    assert "/api/public/legal-drafts/master-agreement-v10.1" not in paths


def test_http_route_rejects_unauthenticated_access():
    # Do not start the application's database-dependent lifespan for this request.
    client = TestClient(server.app)
    result = client.get("/api/admin/legal-drafts/master-agreement-v10.1")
    assert result.status_code == 401
    assert "content_markdown" not in result.json()
