from __future__ import annotations

import uuid
from datetime import timedelta

from httpx import AsyncClient
import pytest
from pydantic import ValidationError
from sqlalchemy import select

import crm.api.platform_owner as platform_owner_module
import crm.api.routers.auth_lifecycle as auth_lifecycle_module
from crm.api.app import _safe_validation_location
from crm.api.config import Settings
from crm.api.database import SessionFactory, set_tenant_user
from crm.api.dependencies import (
    INTEGRATION_CREDENTIALS_WRITE_PERMISSION,
    has_permission,
)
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
    provision_platform_owner_setup,
    reissue_platform_owner_setup,
    reset_platform_owner_password,
)
from crm.api.security import (
    ACCESS_COOKIE_PATH,
    CSRF_COOKIE_PATH,
    REFRESH_COOKIE_PATH,
    hash_action_credential,
    hash_password_async,
    hash_token,
    verify_password_async,
)

from .conftest import csrf_headers, signup


def _active_set_cookie(response, name: str) -> str:
    matches = [
        value
        for value in response.headers.get_list("set-cookie")
        if value.startswith(f"{name}=") and "Max-Age=0" not in value
    ]
    assert len(matches) == 1
    return matches[0]


async def test_validation_errors_never_echo_secret_input_or_context(
    client: AsyncClient,
) -> None:
    secret = "sk_live_NEVER_ECHO_" + ("z" * 400)
    malformed_payloads = (
        {"email": "owner@example.com", "password": secret},
        {"email": "owner@example.com", "password": {"nested": secret}},
    )

    for payload in malformed_payloads:
        response = await client.post("/api/crm/v1/auth/login", json=payload)

        assert response.status_code == 422
        assert secret not in response.text
        errors = response.json()["detail"]
        assert errors
        assert all(set(error) == {"loc", "type", "msg"} for error in errors)
        assert "input" not in response.text
        assert "ctx" not in response.text


def test_validation_locations_never_echo_user_controlled_field_names() -> None:
    secret_shaped_key = "sk_live_NEVER_ECHO_123456789"

    assert _safe_validation_location("body", index=0) == "body"
    assert _safe_validation_location(secret_shaped_key, index=1) == "field"


def test_integration_credential_write_permission_is_admin_only_by_default() -> None:
    for role in ("organization_owner", "organization_admin", "workspace_admin"):
        assert has_permission(
            Membership(role=role, permissions=[]),
            INTEGRATION_CREDENTIALS_WRITE_PERMISSION,
        )

    for role in (
        "billing_admin",
        "sales",
        "marketing",
        "support",
        "operations",
        "analyst",
        "viewer",
        "portal_customer",
    ):
        assert not has_permission(
            Membership(role=role, permissions=[]),
            INTEGRATION_CREDENTIALS_WRITE_PERMISSION,
        )

    assert has_permission(
        Membership(
            role="viewer",
            permissions=[INTEGRATION_CREDENTIALS_WRITE_PERMISSION],
        ),
        INTEGRATION_CREDENTIALS_WRITE_PERMISSION,
    )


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


async def test_session_cookies_are_scoped_to_the_crm_surfaces(
    client: AsyncClient,
) -> None:
    response = await client.post(
        "/api/crm/v1/auth/signup",
        json={
            "email": "cookie-boundary@example.com",
            "password": "correct-horse-123",
            "full_name": "Cookie Boundary",
            "organization_name": "Cookie Boundary Company",
            "workspace_name": "Main Workspace",
            "plan_code": "starter",
        },
    )
    assert response.status_code == 201, response.text

    access = _active_set_cookie(response, "crm_access")
    refresh = _active_set_cookie(response, "crm_refresh")
    csrf = _active_set_cookie(response, "crm_csrf")
    assert f"Path={ACCESS_COOKIE_PATH}" in access
    assert f"Path={REFRESH_COOKIE_PATH}" in refresh
    assert f"Path={CSRF_COOKIE_PATH}" in csrf
    assert "HttpOnly" in access
    assert "HttpOnly" in refresh
    assert "HttpOnly" not in csrf

    crm_page_request = client.build_request("GET", "/crm/login")
    crm_page_cookies = crm_page_request.headers.get("cookie", "")
    assert "crm_csrf=" in crm_page_cookies
    assert "crm_access=" not in crm_page_cookies
    assert "crm_refresh=" not in crm_page_cookies

    # The readable /crm cookie is intentionally absent from the API Cookie
    # header. Its value must still validate when copied into X-CSRF-Token.
    refresh_request = client.build_request(
        "POST",
        "/api/crm/v1/auth/refresh",
        headers=csrf_headers(client),
    )
    api_cookies = refresh_request.headers.get("cookie", "")
    assert "crm_access=" in api_cookies
    assert "crm_refresh=" in api_cookies
    assert "crm_csrf=" not in api_cookies
    refresh_response = await client.send(refresh_request)
    assert refresh_response.status_code == 200, refresh_response.text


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
    client.cookies.set(
        "crm_refresh",
        old_refresh,
        domain="testserver.local",
        path=REFRESH_COOKIE_PATH,
    )
    client.cookies.set(
        "crm_csrf", old_csrf, domain="testserver.local", path=CSRF_COOKIE_PATH
    )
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
    client.cookies.set(
        "crm_refresh",
        new_refresh,
        domain="testserver.local",
        path=REFRESH_COOKIE_PATH,
    )
    client.cookies.set(
        "crm_csrf", new_csrf, domain="testserver.local", path=CSRF_COOKIE_PATH
    )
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
    client.cookies.set(
        "crm_refresh",
        old_refresh,
        domain="testserver.local",
        path=REFRESH_COOKIE_PATH,
    )
    client.cookies.set(
        "crm_csrf", old_csrf, domain="testserver.local", path=CSRF_COOKIE_PATH
    )
    logged_out = await client.post(
        "/api/crm/v1/auth/logout", headers={"X-CSRF-Token": old_csrf}
    )
    assert logged_out.status_code == 204

    client.cookies.set(
        "crm_refresh",
        new_refresh,
        domain="testserver.local",
        path=REFRESH_COOKIE_PATH,
    )
    client.cookies.set(
        "crm_csrf", new_csrf, domain="testserver.local", path=CSRF_COOKIE_PATH
    )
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


async def test_operator_supplied_setup_password_is_keyed_and_must_be_replaced(
    client: AsyncClient,
) -> None:
    email = "jaxon@jaxonwestmusic.com"
    temporary_password = "SetupPass42!"
    permanent_password = "Permanent-owner-password-4821"

    assert len(temporary_password) == 12
    assert (
        await provision_platform_owner_setup(
            email,
            "Jaxon West",
            temporary_password,
        )
        == 0
    )

    async with SessionFactory() as db:
        owner = await db.scalar(select(User).where(User.email == email))
        assert owner
        assert owner.is_platform_owner is True
        assert owner.password_setup_required is True
        assert not await verify_password_async(
            temporary_password, owner.password_hash
        )
        token = await db.scalar(
            select(AuthActionToken).where(
                AuthActionToken.user_id == owner.id,
                AuthActionToken.purpose == "initial_password_setup",
            )
        )
        assert token
        assert token.token_hash == hash_action_credential(
            temporary_password, "initial_password_setup"
        )
        assert token.token_hash != hash_token(temporary_password)
        assert temporary_password not in token.token_hash

    setup = await client.post(
        "/api/crm/v1/auth/login",
        json={"email": email, "password": temporary_password},
    )
    assert setup.status_code == 428
    assert setup.json() == {
        "detail": "Choose a new password to finish setting up this account.",
        "code": "initial_password_setup_required",
    }
    assert not client.cookies.get("crm_access")

    too_short = await client.post(
        "/api/crm/v1/auth/initial-password-setup/confirm",
        json={"token": "ShortPass1!", "password": permanent_password},
    )
    assert too_short.status_code == 422

    unchanged = await client.post(
        "/api/crm/v1/auth/initial-password-setup/confirm",
        json={"token": temporary_password, "password": temporary_password},
    )
    assert unchanged.status_code == 422
    assert (
        unchanged.json()["detail"]
        == "The permanent password must differ from the temporary password"
    )

    completed = await client.post(
        "/api/crm/v1/auth/initial-password-setup/confirm",
        json={"token": temporary_password, "password": permanent_password},
    )
    assert completed.status_code == 200, completed.text

    signed_in = await client.post(
        "/api/crm/v1/auth/login",
        json={"email": email, "password": permanent_password},
    )
    assert signed_in.status_code == 200, signed_in.text
    assert signed_in.json()["user"]["is_platform_owner"] is True
    assert signed_in.json()["user"]["password_setup_required"] is False


async def test_active_setup_credential_restores_drifted_flag_and_revokes_sessions(
    client: AsyncClient,
) -> None:
    email = "drifted-owner@example.com"
    temporary_password = "DriftedPass7!"
    code, returned_credential = await create_platform_owner_setup(
        email,
        "Drifted Owner",
        setup_credential=temporary_password,
    )
    assert code == 0
    assert returned_credential == temporary_password

    async with SessionFactory() as db:
        owner = await db.scalar(select(User).where(User.email == email))
        assert owner
        owner.password_setup_required = False
        owner.password_hash = await hash_password_async(temporary_password)
        version_before = owner.version
        stale_session = RefreshSession(
            user_id=owner.id,
            family_id=new_uuid(),
            token_hash=hash_token("drifted-refresh-token"),
            csrf_hash=hash_token("drifted-csrf-token"),
            expires_at=utc_now() + timedelta(hours=1),
        )
        db.add(stale_session)
        await db.commit()
        stale_session_id = stale_session.id

    setup = await client.post(
        "/api/crm/v1/auth/login",
        json={"email": email, "password": temporary_password},
    )
    assert setup.status_code == 428
    assert setup.json()["code"] == "initial_password_setup_required"

    async with SessionFactory() as db:
        owner = await db.scalar(select(User).where(User.email == email))
        assert owner
        assert owner.password_setup_required is True
        assert owner.version == version_before + 1
        assert not await verify_password_async(
            temporary_password, owner.password_hash
        )
        stale_session = await db.get(RefreshSession, stale_session_id)
        assert stale_session and stale_session.revoked_at is not None
        token = await db.scalar(
            select(AuthActionToken).where(
                AuthActionToken.user_id == owner.id,
                AuthActionToken.purpose == "initial_password_setup",
            )
        )
        assert token and token.used_at is None
        audit = await db.scalar(
            select(AuditEvent).where(
                AuditEvent.target_id == owner.id,
                AuditEvent.action == "auth.initial_password_setup_restored",
            )
        )
        assert audit
        assert audit.after["revoked_sessions"] == 1
        assert audit.after["setup_credential_reactivated"] is False


async def test_provision_rearms_only_an_existing_platform_owner(
    client: AsyncClient,
) -> None:
    email = "existing-platform-owner@example.com"
    permanent_password = "Existing-owner-password-4821"
    temporary_password = "RearmOwner42!"
    assert (
        await create_platform_owner(email, "Existing Owner", permanent_password)
        == 0
    )
    signed_in = await client.post(
        "/api/crm/v1/auth/login",
        json={"email": email, "password": permanent_password},
    )
    assert signed_in.status_code == 200, signed_in.text

    async with SessionFactory() as db:
        owner = await db.scalar(select(User).where(User.email == email))
        assert owner
        owner_id = owner.id
        old_setup = AuthActionToken(
            user_id=owner.id,
            purpose="initial_password_setup",
            token_hash=hash_token("previous-generated-setup-credential"),
            expires_at=utc_now() + timedelta(hours=1),
        )
        old_reset = AuthActionToken(
            user_id=owner.id,
            purpose="password_reset",
            token_hash=hash_token("previous-password-reset-credential"),
            expires_at=utc_now() + timedelta(hours=1),
        )
        db.add_all([old_setup, old_reset])
        await db.commit()
        old_setup_id = old_setup.id
        old_reset_id = old_reset.id

    assert (
        await provision_platform_owner_setup(
            email,
            "Existing Owner",
            temporary_password,
        )
        == 0
    )

    async with SessionFactory() as db:
        owner = await db.scalar(select(User).where(User.email == email))
        assert owner and owner.id == owner_id
        assert owner.password_setup_required is True
        assert not await verify_password_async(
            permanent_password, owner.password_hash
        )
        sessions = list(
            await db.scalars(
                select(RefreshSession).where(RefreshSession.user_id == owner.id)
            )
        )
        assert sessions and all(item.revoked_at is not None for item in sessions)
        old_setup = await db.get(AuthActionToken, old_setup_id)
        old_reset = await db.get(AuthActionToken, old_reset_id)
        assert old_setup and old_setup.used_at is not None
        assert old_reset and old_reset.used_at is not None
        active_setup = list(
            await db.scalars(
                select(AuthActionToken).where(
                    AuthActionToken.user_id == owner.id,
                    AuthActionToken.purpose == "initial_password_setup",
                    AuthActionToken.used_at.is_(None),
                )
            )
        )
        assert len(active_setup) == 1
        assert active_setup[0].token_hash == hash_action_credential(
            temporary_password, "initial_password_setup"
        )
        active_setup_id = active_setup[0].id
        total_token_count = len(
            list(
                await db.scalars(
                    select(AuthActionToken).where(
                        AuthActionToken.user_id == owner.id
                    )
                )
            )
        )

    # Running the explicit operator action again with the same credential
    # extends the same keyed setup record instead of creating duplicates.
    assert (
        await provision_platform_owner_setup(
            email,
            "Existing Owner",
            temporary_password,
        )
        == 0
    )
    async with SessionFactory() as db:
        tokens = list(
            await db.scalars(
                select(AuthActionToken).where(AuthActionToken.user_id == owner_id)
            )
        )
        assert len(tokens) == total_token_count
        active_setup = [token for token in tokens if token.used_at is None]
        assert len(active_setup) == 1
        assert active_setup[0].id == active_setup_id

    tenant = await signup(client, email="ordinary-owner@example.com")
    assert (
        await provision_platform_owner_setup(
            tenant["user"]["email"],
            "Ordinary Owner",
            "TenantSetup42!",
        )
        == 2
    )
    async with SessionFactory() as db:
        ordinary = await db.get(User, tenant["user"]["id"])
        assert ordinary
        assert ordinary.is_platform_owner is False
        assert ordinary.password_setup_required is False


async def test_consumed_setup_credential_never_rearms_from_login(
    client: AsyncClient,
) -> None:
    email = "consumed-owner@example.com"
    temporary_password = "ConsumedPass8!"
    code, _ = await create_platform_owner_setup(
        email,
        "Consumed Owner",
        setup_credential=temporary_password,
    )
    assert code == 0

    async with SessionFactory() as db:
        owner = await db.scalar(select(User).where(User.email == email))
        assert owner
        token = await db.scalar(
            select(AuthActionToken).where(AuthActionToken.user_id == owner.id)
        )
        assert token
        token.used_at = utc_now()
        owner.password_setup_required = False
        owner.password_hash = await hash_password_async(temporary_password)
        version_before = owner.version
        used_at = token.used_at
        await db.commit()

    rejected = await client.post(
        "/api/crm/v1/auth/login",
        json={"email": email, "password": temporary_password},
    )
    assert rejected.status_code == 401
    assert rejected.json()["detail"] == "Invalid email or password"

    async with SessionFactory() as db:
        owner = await db.scalar(select(User).where(User.email == email))
        assert owner
        assert owner.password_setup_required is False
        assert owner.version == version_before
        token = await db.scalar(
            select(AuthActionToken).where(AuthActionToken.user_id == owner.id)
        )
        assert token and token.used_at is not None
        assert token.used_at.replace(tzinfo=used_at.tzinfo) == used_at
        restored_audit = await db.scalar(
            select(AuditEvent).where(
                AuditEvent.target_id == owner.id,
                AuditEvent.action == "auth.initial_password_setup_restored",
            )
        )
        assert restored_audit is None


async def test_setup_required_blocks_stale_access_and_refresh_sessions(
    client: AsyncClient,
) -> None:
    email = "stale-session-owner@example.com"
    permanent_password = "Owner-current-password-4821"
    assert (
        await create_platform_owner(email, "Stale Session Owner", permanent_password)
        == 0
    )
    signed_in = await client.post(
        "/api/crm/v1/auth/login",
        json={"email": email, "password": permanent_password},
    )
    assert signed_in.status_code == 200, signed_in.text
    stale_access = client.cookies.get("crm_access")
    stale_refresh = client.cookies.get("crm_refresh")
    stale_csrf = client.cookies.get("crm_csrf")
    assert stale_access and stale_refresh and stale_csrf

    async with SessionFactory() as db:
        owner = await db.scalar(select(User).where(User.email == email))
        assert owner
        owner.password_setup_required = True
        await db.commit()

    blocked_refresh = await client.post(
        "/api/crm/v1/auth/refresh",
        headers={"X-CSRF-Token": stale_csrf},
    )
    assert blocked_refresh.status_code == 428
    assert blocked_refresh.json()["code"] == "initial_password_setup_required"
    assert not client.cookies.get("crm_access")
    assert not client.cookies.get("crm_refresh")
    assert not client.cookies.get("crm_csrf")

    async with SessionFactory() as db:
        owner = await db.scalar(select(User).where(User.email == email))
        assert owner
        sessions = list(
            await db.scalars(
                select(RefreshSession).where(RefreshSession.user_id == owner.id)
            )
        )
        assert sessions
        assert all(item.revoked_at is not None for item in sessions)

    client.cookies.set(
        "crm_access",
        stale_access,
        domain="testserver.local",
        path=ACCESS_COOKIE_PATH,
    )
    blocked_me = await client.get("/api/crm/v1/auth/me")
    assert blocked_me.status_code == 428
    assert blocked_me.json() == {
        "detail": "Choose a new password to finish setting up this account.",
        "code": "initial_password_setup_required",
    }
    assert not client.cookies.get("crm_access")


async def test_pre_provision_access_token_cannot_revive_after_setup_completion(
    client: AsyncClient,
) -> None:
    email = "epoch-owner@example.com"
    old_password = "Epoch-owner-password-4821"
    temporary_password = "EpochSetup42!"
    new_password = "Epoch-owner-password-5932"
    assert await create_platform_owner(email, "Epoch Owner", old_password) == 0
    signed_in = await client.post(
        "/api/crm/v1/auth/login",
        json={"email": email, "password": old_password},
    )
    assert signed_in.status_code == 200, signed_in.text
    stale_access = client.cookies.get("crm_access")
    assert stale_access

    assert (
        await provision_platform_owner_setup(
            email,
            "Epoch Owner",
            temporary_password,
        )
        == 0
    )
    completed = await client.post(
        "/api/crm/v1/auth/initial-password-setup/confirm",
        json={"token": temporary_password, "password": new_password},
    )
    assert completed.status_code == 200, completed.text

    # The setup flag is now false, but the signed token still carries the user
    # version from before provisioning and must remain permanently invalid.
    client.cookies.set(
        "crm_access",
        stale_access,
        domain="testserver.local",
        path=ACCESS_COOKIE_PATH,
    )
    replay = await client.get("/api/crm/v1/auth/me")
    assert replay.status_code == 401
    assert replay.json()["detail"] == "Session is no longer valid"
    assert not client.cookies.get("crm_access")

    fresh_login = await client.post(
        "/api/crm/v1/auth/login",
        json={"email": email, "password": new_password},
    )
    assert fresh_login.status_code == 200, fresh_login.text


async def test_setup_confirmation_rate_limit_uses_keyed_identifier(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    email = "rate-limit-owner@example.com"
    temporary_password = "RateSetup42!"
    permanent_password = "Rate-owner-password-4821"
    code, _ = await create_platform_owner_setup(
        email,
        "Rate Limit Owner",
        setup_credential=temporary_password,
    )
    assert code == 0
    captured: dict[str, str] = {}

    async def capture_identifier(
        ip_address: str, identifier: str, purpose: str
    ) -> None:
        captured.update(
            ip_address=ip_address,
            identifier=identifier,
            purpose=purpose,
        )

    monkeypatch.setattr(
        auth_lifecycle_module.login_rate_limiter,
        "check_account_action",
        capture_identifier,
    )
    completed = await client.post(
        "/api/crm/v1/auth/initial-password-setup/confirm",
        json={"token": temporary_password, "password": permanent_password},
    )
    assert completed.status_code == 200, completed.text
    assert captured["purpose"] == "initial-password-setup"
    assert captured["identifier"] == hash_action_credential(
        temporary_password, "initial_password_setup_rate_limit"
    )
    assert captured["identifier"] != hash_token(temporary_password)
    assert temporary_password not in captured["identifier"]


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
