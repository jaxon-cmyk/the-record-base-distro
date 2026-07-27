from __future__ import annotations

from httpx import ASGITransport, AsyncClient
import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from crm.api.app import app
from crm.api.database import SessionFactory
from crm.api.models import Opportunity

from .conftest import csrf_headers, signup


async def test_cross_tenant_workspace_and_contact_idor_is_denied(
    client: AsyncClient,
) -> None:
    tenant_a = await signup(
        client,
        email="owner-a@example.com",
        organization="Tenant A",
        workspace="Tenant A Workspace",
    )
    workspace_a = tenant_a["workspace"]["id"]
    contact_response = await client.post(
        f"/api/crm/v1/workspaces/{workspace_a}/contacts",
        headers=csrf_headers(client),
        json={"first_name": "Private", "email": "private@tenant-a.example"},
    )
    assert contact_response.status_code == 201
    contact_a = contact_response.json()["id"]

    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://testserver"
    ) as tenant_b_client:
        tenant_b = await signup(
            tenant_b_client,
            email="owner-b@example.com",
            organization="Tenant B",
            workspace="Tenant B Workspace",
        )
        workspace_b = tenant_b["workspace"]["id"]

        assert (
            await tenant_b_client.get(f"/api/crm/v1/workspaces/{workspace_a}")
        ).status_code == 404
        assert (
            await tenant_b_client.get(
                f"/api/crm/v1/workspaces/{workspace_a}/contacts/{contact_a}"
            )
        ).status_code == 404
        assert (
            await tenant_b_client.get(
                f"/api/crm/v1/workspaces/{workspace_b}/contacts/{contact_a}"
            )
        ).status_code == 404


async def test_cross_tenant_relationship_ids_are_rejected(client: AsyncClient) -> None:
    tenant_a = await signup(
        client,
        email="sales-a@example.com",
        organization="Sales A",
        workspace="Sales A Workspace",
    )
    workspace_a = tenant_a["workspace"]["id"]
    pipeline_a = (
        await client.get(f"/api/crm/v1/workspaces/{workspace_a}/pipelines")
    ).json()[0]

    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://testserver"
    ) as tenant_b_client:
        tenant_b = await signup(
            tenant_b_client,
            email="sales-b@example.com",
            organization="Sales B",
            workspace="Sales B Workspace",
        )
        workspace_b = tenant_b["workspace"]["id"]
        response = await tenant_b_client.post(
            f"/api/crm/v1/workspaces/{workspace_b}/opportunities",
            headers=csrf_headers(tenant_b_client),
            json={
                "pipeline_id": pipeline_a["id"],
                "stage_id": pipeline_a["stages"][0]["id"],
                "name": "Injected opportunity",
            },
        )
        assert response.status_code == 422

        async with SessionFactory() as db:
            await db.execute(text("PRAGMA foreign_keys=ON"))
            db.add(
                Opportunity(
                    workspace_id=workspace_b,
                    pipeline_id=pipeline_a["id"],
                    stage_id=pipeline_a["stages"][0]["id"],
                    name="Database-level tenant injection",
                )
            )
            with pytest.raises(IntegrityError):
                await db.commit()
