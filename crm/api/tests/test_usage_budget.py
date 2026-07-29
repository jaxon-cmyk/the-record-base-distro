from __future__ import annotations

from httpx import AsyncClient
from sqlalchemy import delete, select

from crm.api.database import SessionFactory
from crm.api.models import AuditEvent, Membership, UsageBudget

from .conftest import csrf_headers, signup


async def test_workspace_admin_can_set_a_hard_monthly_usage_budget(
    client: AsyncClient,
) -> None:
    session = await signup(client, email="usage-budget-owner@example.com")
    workspace_id = session["workspace"]["id"]
    base = f"/api/crm/v1/workspaces/{workspace_id}/usage/budget"

    current = await client.get(base)
    assert current.status_code == 200
    assert current.json()["budget_cents"] == 0
    assert current.json()["spent_cents"] == 0
    assert current.json()["remaining_cents"] == 0
    assert current.json()["hard_limit"] is True
    assert current.json()["version"] == 1

    updated = await client.put(
        base,
        headers=csrf_headers(client),
        json={
            "version": current.json()["version"],
            "budget_cents": 25_050,
            "hard_limit": True,
        },
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["budget_cents"] == 25_050
    assert updated.json()["remaining_cents"] == 25_050
    assert updated.json()["hard_limit"] is True
    assert updated.json()["auto_replenish_cents"] == 0
    assert updated.json()["version"] == 2

    stale = await client.put(
        base,
        headers=csrf_headers(client),
        json={"version": 1, "budget_cents": 99_999, "hard_limit": True},
    )
    assert stale.status_code == 409

    async with SessionFactory() as db:
        audit = await db.scalar(
            select(AuditEvent).where(
                AuditEvent.workspace_id == workspace_id,
                AuditEvent.action == "usage_budget.updated",
            )
        )
        assert audit
        assert audit.before == {"budget_cents": 0, "hard_limit": True}
        assert audit.after == {"budget_cents": 25_050, "hard_limit": True}


async def test_budget_update_requires_a_bounded_nonnegative_hard_cap(
    client: AsyncClient,
) -> None:
    session = await signup(client, email="usage-budget-validation@example.com")
    base = (
        f"/api/crm/v1/workspaces/{session['workspace']['id']}/usage/budget"
    )
    headers = csrf_headers(client)

    for payload in (
        {"version": 1, "budget_cents": -1, "hard_limit": True},
        {"version": 1, "budget_cents": 100_000_001, "hard_limit": True},
        {"version": 1, "budget_cents": 1_000, "hard_limit": False},
    ):
        response = await client.put(base, headers=headers, json=payload)
        assert response.status_code == 422

    unchanged = await client.get(base)
    assert unchanged.status_code == 200
    assert unchanged.json()["budget_cents"] == 0
    assert unchanged.json()["version"] == 1


async def test_usage_reader_can_view_but_cannot_adjust_budget(
    client: AsyncClient,
) -> None:
    session = await signup(client, email="usage-budget-analyst@example.com")
    workspace_id = session["workspace"]["id"]
    async with SessionFactory() as db:
        memberships = list(
            await db.scalars(
            select(Membership).where(
                Membership.user_id == session["user"]["id"],
                Membership.deleted_at.is_(None),
            )
            )
        )
        assert memberships
        for membership in memberships:
            membership.role = "analyst"
            membership.permissions = []
        await db.commit()

    base = f"/api/crm/v1/workspaces/{workspace_id}/usage/budget"
    visible = await client.get(base)
    assert visible.status_code == 200

    forbidden = await client.put(
        base,
        headers=csrf_headers(client),
        json={"version": visible.json()["version"], "budget_cents": 10_000, "hard_limit": True},
    )
    assert forbidden.status_code == 404


async def test_customer_can_initialize_a_missing_monthly_budget_without_db_access(
    client: AsyncClient,
) -> None:
    session = await signup(client, email="usage-budget-legacy@example.com")
    workspace_id = session["workspace"]["id"]
    async with SessionFactory() as db:
        await db.execute(
            delete(UsageBudget).where(UsageBudget.workspace_id == workspace_id)
        )
        await db.commit()

    base = f"/api/crm/v1/workspaces/{workspace_id}/usage/budget"
    safe_default = await client.get(base)
    assert safe_default.status_code == 200
    assert safe_default.json()["id"] is None
    assert safe_default.json()["version"] == 0
    assert safe_default.json()["budget_cents"] == 0
    assert safe_default.json()["hard_limit"] is True

    created = await client.put(
        base,
        headers=csrf_headers(client),
        json={"version": 0, "budget_cents": 5_000, "hard_limit": True},
    )
    assert created.status_code == 200, created.text
    assert created.json()["id"]
    assert created.json()["version"] == 1
    assert created.json()["budget_cents"] == 5_000
