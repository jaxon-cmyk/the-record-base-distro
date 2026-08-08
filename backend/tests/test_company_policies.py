import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from backend import server


def test_company_policy_read_access_includes_internal_and_custom_admin_users():
    assert server.has_company_policy_read_access({"role": "support_agent"})
    assert server.has_company_policy_read_access({
        "role": "artist",
        "custom_admin_permissions_enabled": True,
        "admin_permissions": ["queue"],
    })
    assert not server.has_company_policy_read_access({"role": "artist"})


def test_company_policy_serializes_last_published_snapshot_for_editor_preview():
    policy = {
        "id": "policy-1",
        "slug": "security",
        "title": "Security draft",
        "category": "Information Security",
        "body": "Draft text",
        "status": "draft",
        "version": 2,
        "published_snapshot": {
            "title": "Security",
            "category": "Information Security",
            "body": "Published text",
            "version": 1,
            "published_at": "2026-08-01T00:00:00+00:00",
        },
    }

    serialized = server.serialize_company_policy(policy)

    assert serialized["has_unpublished_changes"] is True
    assert serialized["published_version"] == 1
    assert serialized["published_content"]["body"] == "Published text"
    assert server.serialize_company_policy(policy, published_view=True)["body"] == "Published text"


def test_publish_company_policy_increments_version_and_records_publisher(monkeypatch):
    policy = {
        "id": "policy-1",
        "slug": "security",
        "title": "Security",
        "category": "Information Security",
        "body": "Current text",
        "status": "draft",
        "version": 1,
        "published_snapshot": {"version": 1},
    }
    collection = SimpleNamespace(
        find_one=AsyncMock(return_value=policy.copy()),
        update_one=AsyncMock(),
    )
    monkeypatch.setattr(server, "db", SimpleNamespace(company_policies=collection))
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "u1", "email": "admin@example.com", "role": "admin"}))

    result = asyncio.run(server.publish_company_policy("policy-1", object()))

    update = collection.update_one.await_args.args[1]["$set"]
    assert result["version"] == 2
    assert update["version"] == 2
    assert update["published_snapshot"]["published_by"] == "admin@example.com"


def test_company_policy_payload_rejects_unknown_category():
    with pytest.raises(server.HTTPException) as exc_info:
        server._company_policy_payload({"title": "Test", "category": "Unknown"})
    assert exc_info.value.status_code == 400


def test_seed_company_policies_creates_the_full_baseline_without_overwriting_existing_data(monkeypatch):
    collection = SimpleNamespace(
        count_documents=AsyncMock(return_value=0),
        insert_many=AsyncMock(),
    )
    monkeypatch.setattr(server, "db", SimpleNamespace(company_policies=collection))

    asyncio.run(server.seed_company_policies())

    seeded = collection.insert_many.await_args.args[0]
    assert len(seeded) == 13
    assert all(policy["status"] == "published" and policy["version"] == 1 for policy in seeded)
    assert {policy["category"] for policy in seeded} == set(server.COMPANY_POLICY_CATEGORIES)
