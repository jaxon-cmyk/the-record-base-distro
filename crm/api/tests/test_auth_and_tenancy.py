from __future__ import annotations

import uuid
from datetime import timedelta

from httpx import AsyncClient
import pytest
from pydantic import ValidationError
from sqlalchemy import select

import crm.api.platform_owner as platform_owner_module
from crm.api.config import Settings
from crm.api.database import SessionFactory, set_tenant_user
from crm.api.models import (
    AuditEvent,
    AuthActionToken,
    Membership,
    Organization,
    RefreshSession,
    User,
    new_uuid,
    utc_now,
)
from crm.api.platform_owner import (
    create_platform_owner,
    create_platform_owner_setup,
    reissue_platform_owner_setup,
    reset_platform_owner_password,
)
from crm.api.security import hash_token, verify_password_async

from .conftest import csrf_headers, signup


async def test_health_plans_signup_me_refresh_and_logout(client: AsyncClient) -> None:
    health = await client.get("/api/crm/v1/health")
    assert health.status_code == 200
    assert health.json() == {
        "status": "ok",
        "service": "crm-api",
        "database": "ok",
    }

    plans = await client.get("/api/crm/v1/plans")
    assert plans.status_code == 200
    assert [item["code"] for item in plans.json()] == ["starter", "pro", "agency"]

    session = await signup(client)
    assert session["organization"]["plan_code"] == "starter"
    assert session["membership"]["role"] == "workspace_admin"
    assert {"crm_access", "crm_refresh", "crm_csrf"}.issubset(client.cookies.keys())

    me = await client.get("/api/crm/v1/auth/me")
    assert me.status_code == 200
    assert me.json()["user"]["email"] == "owner@example.com"
    assert me.json()["organizations"][0]["workspaces"][0]["id"] == session["workspace"]["id"]

    missing_csrf = await client.post("/api/crm/v1/auth/refresh")
    assert missing_csrf.status_code == 403
    refreshed = await client.post(
        "/api/crm/v1/auth/refresh", headers=csrf_headers(client)
    )
    assert refreshed.status_code == 200
    assert "access_expires_at" in refreshed.json()

    logged_out = await client.post(
        "/api/crm/v1/auth/logout", headers=csrf_headers(client)
    )
    assert logged_out.status_code == 204
    assert not client.cookies.get("crm_access")


def test_generated_ids_are_uuidv7() -> None:
    assert uuid.UUID(new_uuid()).version == 7


async def test_tenant_identity_survives_session_commits() -> None:
    async with SessionFactory() as db:
        await set_tenant_user(db, "test-user")
        await db.commit()
        assert db.info["crm_user_id"] == "test-user"


async def test_csrf_and_workspace_plan_limit(client: AsyncClient) -> None:
    session = await signup(client)
    organization_id = session["organization"]["id"]
    missing_csrf = await client.post(
        f"/api/crm/v1/organizations/{organization_id}/workspaces",
        json={"name": "Second Workspace"},
    )
    assert missing_csrf.status_code == 403

    limited = await client.post(
        f"/api/crm/v1/organizations/{organization_id}/workspaces",
        headers=csrf_headers(client),
        json={"name": "Second Workspace"},
    )
    assert limited.status_code == 403
    assert limited.json()["detail"] == "Workspace plan limit reached"


async def test_organization_grant_is_not_lost_to_workspace_role(
    client: AsyncClient,
) -> None:
    session = await signup(client)
    async with SessionFactory() as db:
        memberships = list(
            await db.scalars(
                select(Membership).where(
                    Membership.user_id == session["user"]["id"]
                )
            )
        )
        for membership in memberships:
            membership.role = (
                "organization_owner"
                if membership.workspace_id is None
                else "viewer"
            )
        await db.commit()

    created = await client.post(
        f'/api/crm/v1/workspaces/{session["workspace"]["id"]}/contacts',
        headers=csrf_headers(client),
        json={"first_name": "Organization", "last_name": "Owner"},
    )
    assert created.status_code == 201, created.text


async def test_login_throttling_keeps_errors_generic(client: AsyncClient) -> None:
    for _ in range(2):
        response = await client.post(
            "/api/crm/v1/auth/login",
            json={"email": "missing@example.com", "password": "wrong-password"},
        )
        assert response.status_code == 401
        assert response.json()["detail"] == "Invalid email or password"

    limited = await client.post(
        "/api/crm/v1/auth/login",
        json={"email": "missing@example.com", "password": "wrong-password"},
    )
    assert limited.status_code == 429
    assert limited.headers["retry-after"] == "900"


async def test_refresh_reuse_revokes_its_rotated_family(client: AsyncClient) -> None:
    await signup(client, email="rotate@example.com")
    old_refresh = client.cookies.get("crm_refresh")
    old_csrf = client.cookies.get("crm_csrf")
    assert old_refresh and old_csrf

    rotated = await client.post(
        "/api/crm/v1/auth/refresh", headers={"X-CSRF-Token": old_csrf}
    )
    assert rotated.status_code == 200
    new_refresh = client.cookies.get("crm_refresh")
    new_csrf = client.cookies.get("crm_csrf")
    assert new_refresh and new_csrf and new_refresh != old_refresh

    client.cookies.delete("crm_refresh")
    client.cookies.delete("crm_csrf")
    client.cookies.set("crm_refresh", old_refresh, domain="testserver.local", path="/")
    client.cookies.set("crm_csrf", old_csrf, domain="testserver.local", path="/")
    replay = await client.post(
        "/api/crm/v1/auth/refresh", headers={"X-CSRF-Token": old_csrf}
    )
    assert replay.status_code == 401
    assert replay.json()["detail"] == "Refresh session reuse detected"
    assert not client.cookies.get("crm_access")
    assert not client.cookies.get("crm_refresh")
    assert not client.cookies.get("crm_csrf")

    client.cookies.delete("crm_refresh")
    client.cookies.delete("crm_csrf")
    client.cookies.set("crm_refresh", new_refresh, domain="testserver.local", path="/")
    client.cookies.set("crm_csrf", new_csrf, domain="testserver.local", path="/")
    family_revoked = await client.post(
        "/api/crm/v1/auth/refresh", headers={"X-CSRF-Token": new_csrf}
    )
    assert family_revoked.status_code == 401


async def test_logout_revokes_the_full_rotated_device_family(client: AsyncClient) -> None:
    await signup(client, email="logout-family@example.com")
    old_refresh = client.cookies.get("crm_refresh")
    old_csrf = client.cookies.get("crm_csrf")
    assert old_refresh and old_csrf
    assert (
        await client.post(
            "/api/crm/v1/auth/refresh", headers={"X-CSRF-Token": old_csrf}
        )
    ).status_code == 200
    new_refresh = client.cookies.get("crm_refresh")
    new_csrf = client.cookies.get("crm_csrf")
    assert new_refresh and new_csrf

    client.cookies.delete("crm_refresh")
    client.cookies.delete("crm_csrf")
    client.cookies.set("crm_refresh", old_refresh, domain="testserver.local", path="/")
    client.cookies.set("crm_csrf", old_csrf, domain="testserver.local", path="/")
    logged_out = await client.post(
        "/api/crm/v1/auth/logout", headers={"X-CSRF-Token": old_csrf}
    )
    assert logged_out.status_code == 204

    client.cookies.set("crm_refresh", new_refresh, domain="testserver.local", path="/")
    client.cookies.set("crm_csrf", new_csrf, domain="testserver.local", path="/")
    revoked = await client.post(
        "/api/crm/v1/auth/refresh", headers={"X-CSRF-Token": new_csrf}
    )
    assert revoked.status_code == 401


def test_production_settings_reject_unsafe_secrets_and_cookies() -> None:
    with pytest.raises(ValidationError):
        Settings(
            CRM_ENVIRONMENT="production",
            CRM_DATABASE_URL="postgresql+asyncpg://crm@localhost/crm",
            CRM_REDIS_URL="redis://localhost/0",
            CRM_JWT_SECRET="REPLACE_WITH_AT_LEAST_32_RANDOM_BYTES",
            CRM_REFRESH_SECRET="REPLACE_WITH_A_DIFFERENT_32_RANDOM_BYTES",
            CRM_COOKIE_SECURE=False,
        )
    with pytest.raises(ValidationError):
        Settings(
            CRM_ENVIRONMENT="production",
            CRM_DATABASE_URL="postgresql+asyncpg://crm@localhost/crm",
            CRM_REDIS_URL="rediss://localhost/0",
            CRM_JWT_SECRET="vY8qZ2mN7pR4tW9xC6bK3sF1hD5jL0aQ",
            CRM_REFRESH_SECRET="B4nM8zX2cV6lK0jH5gF9dS3aP7oI1uYq",
            CRM_COOKIE_SECURE=True,
            CRM_ALLOWED_ORIGINS="*",
        )


async def test_expired_trial_is_read_only(client: AsyncClient) -> None:
    session = await signup(client, email="expired@example.com")
    async with SessionFactory() as db:
        organization = await db.get(Organization, session["organization"]["id"])
        assert organization
        organization.trial_ends_at = utc_now() - timedelta(seconds=1)
        await db.commit()

    workspace_id = session["workspace"]["id"]
    readable = await client.get(f"/api/crm/v1/workspaces/{workspace_id}/contacts")
    assert readable.status_code == 200
    blocked = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/contacts",
        headers=csrf_headers(client),
        json={"first_name": "Blocked"},
    )
    assert blocked.status_code == 402


async def test_platform_owner_completes_single_use_first_login_setup(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch,
) -> None:
    create_workspace = platform_owner_module.create_workspace_foundation

    async def assert_owner_context(session, **kwargs):
        owner_user_id = kwargs["owner_user_id"]
        organization_id = kwargs["organization_id"]
        assert session.info["crm_user_id"] == owner_user_id
        owner_membership = await session.scalar(
            select(Membership).where(
                Membership.user_id == owner_user_id,
                Membership.organization_id == organization_id,
                Membership.workspace_id.is_(None),
            )
        )
        assert owner_membership is not None
        return await create_workspace(session, **kwargs)

    monkeypatch.setattr(platform_owner_module, "create_workspace_foundation", assert_owner_context)

    email = "first-owner@example.com"
    code, setup_credential = await create_platform_owner_setup(email, "First Owner")
    assert code == 0
    assert setup_credential

    async with SessionFactory() as db:
        owner = await db.scalar(select(User).where(User.email == email))
        assert owner
        assert owner.is_platform_owner is True
        assert owner.password_setup_required is True
        token = await db.scalar(
            select(AuthActionToken).where(AuthActionToken.user_id == owner.id)
        )
        assert token
        assert token.token_hash == hash_token(setup_credential)
        assert token.token_hash != setup_credential

    invalid = await client.post(
        "/api/crm/v1/auth/login",
        json={"email": email, "password": "not-the-setup-credential"},
    )
    assert invalid.status_code == 401
    assert invalid.json()["detail"] == "Invalid email or password"

    setup = await client.post(
        "/api/crm/v1/auth/login",
        json={"email": email, "password": setup_credential},
    )
    assert setup.status_code == 428
    assert setup.json()["code"] == "initial_password_setup_required"
    assert not client.cookies.get("crm_access")

    permanent_password = "permanent-owner-password-4821"
    completed = await client.post(
        "/api/crm/v1/auth/initial-password-setup/confirm",
        json={"token": setup_credential, "password": permanent_password},
    )
    assert completed.status_code == 200, completed.text

    replay = await client.post(
        "/api/crm/v1/auth/initial-password-setup/confirm",
        json={"token": setup_credential, "password": "another-password-4821"},
    )
    assert replay.status_code == 400

    old_credential = await client.post(
        "/api/crm/v1/auth/login",
        json={"email": email, "password": setup_credential},
    )
    assert old_credential.status_code == 401

    signed_in = await client.post(
        "/api/crm/v1/auth/login",
        json={"email": email, "password": permanent_password},
    )
    assert signed_in.status_code == 200, signed_in.text
    assert signed_in.json()["user"]["is_platform_owner"] is True
    assert signed_in.json()["user"]["password_setup_required"] is False


async def test_reissuing_owner_setup_invalidates_previous_credential(
    client: AsyncClient,
) -> None:
    email = "reissued-owner@example.com"
    code, first_credential = await create_platform_owner_setup(email, "Reissued Owner")
    assert code == 0
    assert first_credential

    code, replacement_credential = await reissue_platform_owner_setup(email)
    assert code == 0
    assert replacement_credential
    assert replacement_credential != first_credential

    old_login = await client.post(
        "/api/crm/v1/auth/login",
        json={"email": email, "password": first_credential},
    )
    assert old_login.status_code == 401

    replacement_login = await client.post(
        "/api/crm/v1/auth/login",
        json={"email": email, "password": replacement_credential},
    )
    assert replacement_login.status_code == 428


async def test_resetting_owner_password_revokes_sessions_tokens_and_is_audited(
    client: AsyncClient,
) -> None:
    email = "rotated-owner@example.com"
    old_password = "old-owner-password-4821"
    new_password = "new-owner-password-5932"
    assert await create_platform_owner(email, "Rotated Owner", old_password) == 0

    signed_in = await client.post(
        "/api/crm/v1/auth/login",
        json={"email": email, "password": old_password},
    )
    assert signed_in.status_code == 200, signed_in.text

    async with SessionFactory() as db:
        owner = await db.scalar(select(User).where(User.email == email))
        assert owner
        token = AuthActionToken(
            user_id=owner.id,
            purpose="password_reset",
            token_hash=hash_token("unused-owner-reset-token"),
            expires_at=utc_now() + timedelta(hours=1),
        )
        db.add(token)
        await db.commit()
        token_id = token.id

    assert await reset_platform_owner_password(email, new_password) == 0

    async with SessionFactory() as db:
        owner = await db.scalar(select(User).where(User.email == email))
        assert owner
        assert await verify_password_async(new_password, owner.password_hash)
        assert not await verify_password_async(old_password, owner.password_hash)
        assert owner.password_setup_required is False
        sessions = list(
            await db.scalars(select(RefreshSession).where(RefreshSession.user_id == owner.id))
        )
        assert sessions
        assert all(item.revoked_at is not None for item in sessions)
        token = await db.get(AuthActionToken, token_id)
        assert token and token.used_at is not None
        audit = await db.scalar(
            select(AuditEvent).where(
                AuditEvent.target_id == owner.id,
                AuditEvent.action == "auth.platform_owner_password_rotated",
            )
        )
        assert audit
        assert audit.after["revoked_sessions"] == len(sessions)
        assert audit.after["invalidated_action_tokens"] == 1

    old_login = await client.post(
        "/api/crm/v1/auth/login",
        json={"email": email, "password": old_password},
    )
    assert old_login.status_code == 401
    new_login = await client.post(
        "/api/crm/v1/auth/login",
        json={"email": email, "password": new_password},
    )
    assert new_login.status_code == 200, new_login.text
