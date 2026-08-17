import asyncio
import os
from types import SimpleNamespace

import pytest

os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "test_db")
os.environ.setdefault("JWT_SECRET", "test-secret")

from backend import server


def test_blacklisted_user_is_rejected_from_new_content_id_submissions():
    with pytest.raises(server.HTTPException) as exc_info:
        server.require_youtube_content_id_access({"youtube_content_id_blocked": True})

    assert exc_info.value.status_code == 403
    assert "not eligible" in exc_info.value.detail


def test_unblocked_user_can_submit_content_id():
    server.require_youtube_content_id_access({"youtube_content_id_blocked": False})
    server.require_youtube_content_id_access({})


def test_additional_delivery_block_applies_to_content_id_and_other_services():
    user = {"additional_delivery_blocked": True}

    with pytest.raises(server.HTTPException) as exc_info:
        server.require_additional_delivery_access(user, ["soundexchange"])
    assert exc_info.value.status_code == 403

    with pytest.raises(server.HTTPException):
        server.require_youtube_content_id_access(user)


def test_additional_delivery_block_strips_optional_services_but_allows_standard_distribution():
    selected, confirmations = server.remove_blocked_additional_delivery_services(
        {"additional_delivery_blocked": True},
        ["youtube_content_id", "soundexchange"],
        {"youtube_content_id": True, "soundexchange": True},
    )

    assert selected == []
    assert confirmations == {}


def test_blacklisted_user_does_not_get_automatic_additional_delivery_content_id_cases(monkeypatch):
    monkeypatch.setattr(server, "db", SimpleNamespace())

    result = asyncio.run(server.ensure_release_additional_content_id_applications(
        {"id": "release-1", "additional_delivery_services": ["youtube_content_id"]},
        {"youtube_content_id_blocked": True},
        object(),
    ))

    assert result == 0


def test_additional_delivery_block_prevents_automatic_content_id_cases(monkeypatch):
    monkeypatch.setattr(server, "db", SimpleNamespace())

    result = asyncio.run(server.ensure_release_additional_content_id_applications(
        {"id": "release-2", "additional_delivery_services": ["youtube_content_id"]},
        {"additional_delivery_blocked": True},
        object(),
    ))

    assert result == 0
