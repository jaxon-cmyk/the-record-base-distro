import asyncio
import importlib
import os
from types import SimpleNamespace

import pytest


os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "test_db")
os.environ.setdefault("JWT_SECRET", "test-secret")

server = importlib.import_module("backend.server")


class FakeBioLinksCollection:
    def __init__(self, profile):
        self.profile = profile
        self.last_query = None

    async def find_one(self, query, projection=None):
        self.last_query = query
        if query == {"slug": self.profile["slug"]}:
            return dict(self.profile)
        return None


class FakeUsersCollection:
    def __init__(self, owner):
        self.owner = owner
        self.last_query = None

    async def find_one(self, query, projection=None):
        self.last_query = query
        candidates = query.get("_id", {}).get("$in", [])
        if self.owner["_id"] in candidates:
            return dict(self.owner)
        return None


def paid_owner(owner_id):
    return {
        "_id": owner_id,
        "email": "artist@example.com",
        "role": "label_owner",
        "plan": "label",
        "active_paid_plan": "label",
        "has_paid_subscription": True,
    }


def active_profile(**overrides):
    profile = {
        "id": "bio-1",
        "owner_key": "owner-1",
        "owner_user_id": "owner-1",
        "slug": "new-artist",
        "artist_name": "New Artist",
        "active": True,
        "links": [{"id": "link-1", "type": "custom", "title": "Website", "url": "https://example.com", "active": True}],
        "social_links": {},
    }
    profile.update(overrides)
    return profile


def run_public_lookup(monkeypatch, profile, owner):
    bio_links = FakeBioLinksCollection(profile)
    users = FakeUsersCollection(owner)
    monkeypatch.setattr(server, "db", SimpleNamespace(bio_links=bio_links, users=users))
    monkeypatch.setattr(server, "get_active_paid_subscription_best_effort", lambda _owner: asyncio.sleep(0, {"plan": owner.get("active_paid_plan")}))

    result = asyncio.run(server.get_public_bio_link(profile["slug"]))

    assert result["slug"] == profile["slug"]
    assert result["public_url"].endswith(f"/@{profile['slug']}")
    assert len(result["links"]) == 1
    assert result["links"][0]["id"] == "link-1"
    assert result["links"][0]["url"] == "https://example.com"
    assert result["links"][0]["position"] == 0
    return users.last_query


def test_public_bio_link_created_with_owner_user_id_resolves_owner(monkeypatch):
    owner_id = server.ObjectId()
    profile = active_profile(owner_key=str(owner_id), owner_user_id=str(owner_id))
    owner = paid_owner(owner_id)

    query = run_public_lookup(monkeypatch, profile, owner)

    assert owner_id in query["_id"]["$in"]
    assert str(owner_id) in query["_id"]["$in"]


def test_public_bio_link_legacy_owner_key_only_profile_still_works(monkeypatch):
    owner_id = server.ObjectId()
    profile = active_profile(owner_key=str(owner_id), owner_user_id=None)
    owner = paid_owner(owner_id)

    query = run_public_lookup(monkeypatch, profile, owner)

    assert owner_id in query["_id"]["$in"]
    assert str(owner_id) in query["_id"]["$in"]
