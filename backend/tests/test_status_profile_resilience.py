import asyncio
import importlib
import os
from types import SimpleNamespace

import pytest
from bson import ObjectId
from fastapi import HTTPException


os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "test_db")
os.environ.setdefault("JWT_SECRET", "test-secret")

server = importlib.import_module("backend.server")


class FakeUsersCollection:
    def __init__(self, document):
        self.document = dict(document)

    async def update_one(self, query, update):
        assert query == {"_id": self.document["_id"]}
        self.document.update(update.get("$set", {}))
        return SimpleNamespace(matched_count=1, modified_count=1)

    async def find_one(self, query):
        assert query == {"_id": self.document["_id"]}
        return dict(self.document)


def test_public_site_status_falls_back_when_live_metadata_is_unavailable(monkeypatch):
    class FailingHelpArticles:
        async def count_documents(self, _query):
            raise RuntimeError("database unavailable")

    class FailingSiteSettings:
        async def find_one(self, _query, _projection):
            raise RuntimeError("database unavailable")

    monkeypatch.setattr(
        server,
        "db",
        SimpleNamespace(
            help_articles=FailingHelpArticles(),
            site_settings=FailingSiteSettings(),
        ),
    )

    result = asyncio.run(server.get_public_site_status())

    assert result["stale"] is True
    assert result["help_articles_count"] == 0
    assert result["overview"]["tone"] == "warning"
    assert result["overview"]["headline"] == "Status page is using fallback data"
    support_component = next(
        component for component in result["overview"]["components"] if component["key"] == "support"
    )
    assert support_component["status"] == "degraded"


def test_update_profile_ignores_forbidden_label_name_when_other_fields_are_allowed(monkeypatch):
    user_id = ObjectId()
    stored_user = {
        "_id": user_id,
        "email": "artist@example.com",
        "name": "Artist",
        "role": "artist",
        "plan": "artist",
        "artist_name": "Original Artist",
        "label_name": "Original Artist",
        "legal_name": "Original Legal",
        "onboarding_complete": True,
    }

    async def fake_get_current_user(_request):
        return {
            **stored_user,
            "_id": str(user_id),
            "has_paid_subscription": False,
            "active_paid_plan": None,
        }

    monkeypatch.setattr(server, "get_current_user", fake_get_current_user)
    monkeypatch.setattr(server, "db", SimpleNamespace(users=FakeUsersCollection(stored_user)))

    result = asyncio.run(
        server.update_profile(
            server.UserProfileUpdate(
                legal_name="Updated Legal",
                artist_name="Updated Artist",
                label_name="Forbidden Custom Label",
            ),
            SimpleNamespace(),
        )
    )

    assert result["legal_name"] == "Updated Legal"
    assert result["artist_name"] == "Updated Artist"
    assert result["label_name"] == "Updated Artist"


def test_update_profile_rejects_label_only_change_without_branding_access(monkeypatch):
    user_id = ObjectId()
    stored_user = {
        "_id": user_id,
        "email": "artist@example.com",
        "name": "Artist",
        "role": "artist",
        "plan": "artist",
        "artist_name": "Original Artist",
        "label_name": "Original Artist",
        "legal_name": "Original Legal",
        "onboarding_complete": True,
    }

    async def fake_get_current_user(_request):
        return {
            **stored_user,
            "_id": str(user_id),
            "has_paid_subscription": False,
            "active_paid_plan": None,
        }

    monkeypatch.setattr(server, "get_current_user", fake_get_current_user)
    monkeypatch.setattr(server, "db", SimpleNamespace(users=FakeUsersCollection(stored_user)))

    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(
            server.update_profile(
                server.UserProfileUpdate(label_name="Forbidden Custom Label"),
                SimpleNamespace(),
            )
        )

    assert exc_info.value.status_code == 403
    assert "custom label name" in exc_info.value.detail
