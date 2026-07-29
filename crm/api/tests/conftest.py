from __future__ import annotations

import os

os.environ["CRM_ENVIRONMENT"] = "test"
os.environ["CRM_DATABASE_URL"] = "sqlite+aiosqlite:///:memory:"
os.environ.pop("CRM_REDIS_URL", None)
os.environ["CRM_JWT_SECRET"] = "test-access-secret-that-is-longer-than-32-characters"
os.environ["CRM_REFRESH_SECRET"] = "test-refresh-secret-that-is-longer-than-32-characters"
os.environ["CRM_ACTION_TOKEN_SECRET"] = "test-action-token-secret-that-is-longer-than-32-characters"
os.environ["CRM_INTEGRATION_ENCRYPTION_KEY"] = "Y3JtLXRlc3QtaW50ZWdyYXRpb24ta2V5LTMyYnl0ZSE="
os.environ["CRM_WORKSPACE_CREDENTIAL_ENCRYPTION_KEY"] = (
    "Y3JtLXRlc3Qtd29ya3NwYWNlLWtleS0zMmJ5dGVzISE="
)
os.environ["CRM_WORKSPACE_CREDENTIAL_ENCRYPTION_KEY_ID"] = "v1"
os.environ.pop("CRM_WORKSPACE_CREDENTIAL_PREVIOUS_KEYS_JSON", None)
os.environ["CRM_COOKIE_SECURE"] = "false"
os.environ["CRM_COOKIE_SAMESITE"] = "lax"
os.environ["CRM_LOGIN_ATTEMPT_LIMIT"] = "2"
os.environ["CRM_LOGIN_IP_ATTEMPT_LIMIT"] = "100"
os.environ["CRM_SIGNUP_ATTEMPT_LIMIT"] = "100"
os.environ["CRM_PUBLIC_WRITE_IP_LIMIT"] = "6"
os.environ["CRM_PUBLIC_WRITE_IDENTITY_LIMIT"] = "3"
os.environ["CRM_PUBLIC_READ_TARGET_LIMIT"] = "600"

import pytest_asyncio
from httpx import ASGITransport, AsyncClient

from crm.api.app import app
from crm.api.auth_limiter import public_write_rate_limiter
from crm.api.database import SessionFactory, engine
from crm.api.google_quota import google_provider_quota_guard
from crm.api.integration_quota import credential_provider_quota_guard
from crm.api.models import Base, PlanVersion


def plan_fixtures() -> list[PlanVersion]:
    return [
        PlanVersion(
            code="starter",
            version=1,
            display_name="Starter",
            monthly_cents=7_900,
            annual_cents=79_000,
            trial_days=14,
            active=True,
            entitlements={
                "workspaces": 1,
                "staff": 3,
                "active_contacts": 10_000,
                "published_workflows": 10,
            },
        ),
        PlanVersion(
            code="pro",
            version=1,
            display_name="Pro",
            monthly_cents=24_900,
            annual_cents=249_000,
            trial_days=14,
            active=True,
            entitlements={
                "workspaces": 5,
                "staff": 15,
                "active_contacts": 100_000,
                "published_workflows": -1,
            },
        ),
        PlanVersion(
            code="agency",
            version=1,
            display_name="Agency",
            monthly_cents=44_900,
            annual_cents=449_000,
            trial_days=14,
            active=True,
            entitlements={
                "workspaces": -1,
                "staff": 25,
                "active_contacts": 250_000,
                "published_workflows": -1,
            },
        ),
        PlanVersion(
            code="enterprise",
            version=1,
            display_name="Enterprise",
            monthly_cents=0,
            annual_cents=0,
            trial_days=0,
            active=True,
            self_serve=False,
            entitlements={
                "workspaces": -1,
                "staff": -1,
                "active_contacts": -1,
                "published_workflows": -1,
                "sales_assisted": True,
            },
        ),
    ]


@pytest_asyncio.fixture(autouse=True)
async def fresh_database():
    await public_write_rate_limiter.clear_local_state()
    await google_provider_quota_guard.clear_local_state()
    await credential_provider_quota_guard.clear_local_state()
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.drop_all)
        await connection.run_sync(Base.metadata.create_all)
    async with SessionFactory() as session:
        session.add_all(plan_fixtures())
        await session.commit()
    yield
    await public_write_rate_limiter.clear_local_state()
    await google_provider_quota_guard.clear_local_state()
    await credential_provider_quota_guard.clear_local_state()
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.drop_all)


@pytest_asyncio.fixture
async def client() -> AsyncClient:
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://testserver"
    ) as http_client:
        yield http_client


def csrf_headers(client: AsyncClient) -> dict[str, str]:
    token = client.cookies.get("crm_csrf")
    assert token
    return {"X-CSRF-Token": token}


async def signup(
    client: AsyncClient,
    *,
    email: str = "owner@example.com",
    organization: str = "Example Company",
    workspace: str = "Main Workspace",
    plan_code: str = "starter",
) -> dict:
    response = await client.post(
        "/api/crm/v1/auth/signup",
        json={
            "email": email,
            "password": "correct-horse-123",
            "full_name": "CRM Owner",
            "organization_name": organization,
            "workspace_name": workspace,
            "plan_code": plan_code,
        },
    )
    assert response.status_code == 201, response.text
    return response.json()
