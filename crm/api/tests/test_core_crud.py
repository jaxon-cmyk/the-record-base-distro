from __future__ import annotations

from httpx import AsyncClient
from sqlalchemy import select

from crm.api.database import SessionFactory
from crm.api.models import PlanVersion

from .conftest import csrf_headers, signup


async def test_contact_crud_search_soft_delete_and_version_conflict(
    client: AsyncClient,
) -> None:
    session = await signup(client)
    workspace_id = session["workspace"]["id"]
    base = f"/api/crm/v1/workspaces/{workspace_id}/contacts"

    created = await client.post(
        base,
        headers=csrf_headers(client),
        json={
            "first_name": "Ada",
            "last_name": "Lovelace",
            "email": "ADA@EXAMPLE.COM",
            "tags": ["vip"],
            "custom_fields": {"source": "referral"},
        },
    )
    assert created.status_code == 201, created.text
    contact = created.json()
    assert contact["email"] == "ada@example.com"

    search = await client.get(base, params={"q": "Lovelace", "limit": 1})
    assert search.status_code == 200
    assert [item["id"] for item in search.json()["items"]] == [contact["id"]]

    updated = await client.patch(
        f"{base}/{contact['id']}",
        headers=csrf_headers(client),
        json={"version": contact["version"], "status": "customer"},
    )
    assert updated.status_code == 200
    assert updated.json()["version"] == 2

    stale = await client.patch(
        f"{base}/{contact['id']}",
        headers=csrf_headers(client),
        json={"version": 1, "status": "lost"},
    )
    assert stale.status_code == 409

    deleted = await client.delete(
        f"{base}/{contact['id']}",
        params={"version": 2},
        headers=csrf_headers(client),
    )
    assert deleted.status_code == 204
    assert (await client.get(f"{base}/{contact['id']}")).status_code == 404


async def test_pipeline_opportunity_task_audit_and_usage(client: AsyncClient) -> None:
    session = await signup(client)
    workspace_id = session["workspace"]["id"]
    prefix = f"/api/crm/v1/workspaces/{workspace_id}"
    headers = csrf_headers(client)

    pipelines = await client.get(f"{prefix}/pipelines")
    assert pipelines.status_code == 200
    pipeline = pipelines.json()[0]
    assert [stage["name"] for stage in pipeline["stages"]] == [
        "New Lead",
        "Qualified",
        "Won",
    ]

    opportunity_response = await client.post(
        f"{prefix}/opportunities",
        headers=headers,
        json={
            "pipeline_id": pipeline["id"],
            "stage_id": pipeline["stages"][0]["id"],
            "name": "Website redesign",
            "value_cents": 125000,
        },
    )
    assert opportunity_response.status_code == 201, opportunity_response.text
    opportunity = opportunity_response.json()

    moved = await client.post(
        f"{prefix}/opportunities/{opportunity['id']}/move",
        headers=headers,
        json={
            "stage_id": pipeline["stages"][1]["id"],
            "version": opportunity["version"],
        },
    )
    assert moved.status_code == 200
    assert moved.json()["stage_id"] == pipeline["stages"][1]["id"]

    task_response = await client.post(
        f"{prefix}/tasks",
        headers=headers,
        json={
            "title": "Send proposal",
            "opportunity_id": opportunity["id"],
            "priority": "high",
        },
    )
    assert task_response.status_code == 201, task_response.text
    task = task_response.json()
    completed = await client.post(
        f"{prefix}/tasks/{task['id']}/status",
        headers=headers,
        json={"status": "completed", "version": task["version"]},
    )
    assert completed.status_code == 200
    assert completed.json()["completed_at"] is not None

    audit = await client.get(f"{prefix}/audit-events")
    assert audit.status_code == 200
    actions = {event["action"] for event in audit.json()["items"]}
    assert {"opportunity.created", "opportunity.moved", "task.created"}.issubset(actions)

    usage = await client.get(f"{prefix}/usage/summary")
    assert usage.status_code == 200
    assert usage.json()["spent_cents"] == 0
    assert usage.json()["plan_code"] == "starter"


async def test_contact_limit_is_transactional_and_delete_releases_capacity(
    client: AsyncClient,
) -> None:
    session = await signup(client, email="quota@example.com")
    async with SessionFactory() as db:
        plan = await db.scalar(
            select(PlanVersion).where(
                PlanVersion.code == "starter", PlanVersion.version == 1
            )
        )
        assert plan
        plan.entitlements = {**plan.entitlements, "active_contacts": 1}
        await db.commit()

    base = f'/api/crm/v1/workspaces/{session["workspace"]["id"]}/contacts'
    headers = csrf_headers(client)
    first = await client.post(base, headers=headers, json={"first_name": "First"})
    assert first.status_code == 201
    limited = await client.post(base, headers=headers, json={"first_name": "Second"})
    assert limited.status_code == 403
    deleted = await client.delete(
        f'{base}/{first.json()["id"]}',
        params={"version": first.json()["version"]},
        headers=headers,
    )
    assert deleted.status_code == 204
    replacement = await client.post(
        base, headers=headers, json={"first_name": "Replacement"}
    )
    assert replacement.status_code == 201


async def test_additional_workspace_receives_safe_defaults(client: AsyncClient) -> None:
    session = await signup(client, email="agency@example.com", plan_code="pro")
    organization_id = session["organization"]["id"]
    created = await client.post(
        f"/api/crm/v1/organizations/{organization_id}/workspaces",
        headers=csrf_headers(client),
        json={"name": "Client Workspace"},
    )
    assert created.status_code == 201, created.text
    workspace_id = created.json()["id"]
    pipelines = await client.get(f"/api/crm/v1/workspaces/{workspace_id}/pipelines")
    assert pipelines.status_code == 200
    assert [stage["name"] for stage in pipelines.json()[0]["stages"]] == [
        "New Lead",
        "Qualified",
        "Won",
    ]
    usage = await client.get(f"/api/crm/v1/workspaces/{workspace_id}/usage/summary")
    assert usage.status_code == 200
    assert usage.json()["hard_limit"] is True
    assert usage.json()["budget_cents"] == 0


async def test_default_pipeline_displacement_and_stage_position_reuse(
    client: AsyncClient,
) -> None:
    session = await signup(client, email="pipelines@example.com")
    prefix = f'/api/crm/v1/workspaces/{session["workspace"]["id"]}'
    headers = csrf_headers(client)
    original = (await client.get(f"{prefix}/pipelines")).json()[0]

    replacement = await client.post(
        f"{prefix}/pipelines",
        headers=headers,
        json={"name": "Renewals", "is_default": True},
    )
    assert replacement.status_code == 201, replacement.text
    pipelines = (await client.get(f"{prefix}/pipelines")).json()
    assert [item["name"] for item in pipelines if item["is_default"]] == ["Renewals"]
    displaced = next(item for item in pipelines if item["id"] == original["id"])
    assert displaced["version"] == original["version"] + 1

    stage = await client.post(
        f'{prefix}/pipelines/{original["id"]}/stages',
        headers=headers,
        json={"name": "Temporary", "position": 99},
    )
    assert stage.status_code == 201, stage.text
    deleted = await client.delete(
        f'{prefix}/pipelines/{original["id"]}/stages/{stage.json()["id"]}',
        params={"version": stage.json()["version"]},
        headers=headers,
    )
    assert deleted.status_code == 204
    reused = await client.post(
        f'{prefix}/pipelines/{original["id"]}/stages',
        headers=headers,
        json={"name": "Replacement", "position": 99},
    )
    assert reused.status_code == 201, reused.text

    audit = await client.get(f"{prefix}/audit-events")
    assert "pipeline.default_displaced" in {
        event["action"] for event in audit.json()["items"]
    }
