from __future__ import annotations

import asyncio
import base64
import json
from datetime import timedelta

import pytest
from fastapi import HTTPException
from pydantic import SecretStr, ValidationError
from sqlalchemy import select

from crm.api.config import Settings, get_settings
from crm.api.credential_rotation import (
    _assert_rotation_database_authority,
    _has_rotation_database_authority,
    inspect_and_rotate_credentials,
)
from crm.api.database import SessionFactory, engine
from crm.api.integration_credentials import IntegrationCredentialVault
from crm.api.models import (
    AuditEvent,
    IntegrationConnection,
    IntegrationCredential,
    Organization,
    utc_now,
)
from crm.api.providers import ProviderCredentialCheckResult, ProviderCredentialError
from crm.api.routers import ai as ai_router
from crm.api.routers import integrations as integrations_router
from crm.api.tests.conftest import csrf_headers, signup


VALID_GEMINI_KEY = "AIzaSyCRMWorkspaceGeminiKey_1234567890"


async def test_rotation_cli_rejects_non_postgresql_inventory_connection() -> None:
    with pytest.raises(RuntimeError, match="requires PostgreSQL"):
        await _assert_rotation_database_authority(engine)


@pytest.mark.parametrize(
    ("authority", "allowed"),
    [
        (None, False),
        (
            {
                "is_superuser": False,
                "bypasses_rls": False,
                "owns_credential_table": False,
                "forces_rls": False,
            },
            False,
        ),
        (
            {
                "is_superuser": False,
                "bypasses_rls": False,
                "owns_credential_table": True,
                "forces_rls": True,
            },
            False,
        ),
        (
            {
                "is_superuser": False,
                "bypasses_rls": False,
                "owns_credential_table": True,
                "forces_rls": False,
            },
            True,
        ),
        (
            {
                "is_superuser": False,
                "bypasses_rls": True,
                "owns_credential_table": False,
                "forces_rls": True,
            },
            True,
        ),
    ],
)
def test_rotation_database_authority_decision(authority, allowed) -> None:
    assert _has_rotation_database_authority(authority) is allowed


def test_workspace_vault_key_cannot_reuse_google_oauth_key() -> None:
    shared_key = base64.urlsafe_b64encode(bytes(range(32))).decode()
    with pytest.raises(
        ValidationError, match="independent of all signing and Google OAuth keys"
    ):
        Settings(
            CRM_ENVIRONMENT="test",
            CRM_DATABASE_URL="sqlite+aiosqlite:///:memory:",
            CRM_JWT_SECRET="test-access-secret-that-is-longer-than-32-characters",
            CRM_REFRESH_SECRET=(
                "test-refresh-secret-that-is-longer-than-32-characters"
            ),
            CRM_ACTION_TOKEN_SECRET=(
                "test-action-token-secret-that-is-longer-than-32-characters"
            ),
            CRM_INTEGRATION_ENCRYPTION_KEY=shared_key,
            CRM_WORKSPACE_CREDENTIAL_ENCRYPTION_KEY=shared_key,
        )


async def _verified_gemini(config):
    assert config.api_key == VALID_GEMINI_KEY
    assert config.model == "gemini-3.6-flash"
    return ProviderCredentialCheckResult(
        provider="gemini",
        external_account_id=config.model,
        resource_id=f"models/{config.model}",
        capabilities=("generate_content",),
    )


async def _verified_resend(config, *, test_recipient, idempotency_key):
    assert config.api_key == "re_workspace_key_1234567890"
    assert config.from_address == "CRM <crm@example.com>"
    assert test_recipient == "test@example.com"
    assert idempotency_key.startswith("crm_credential_")
    return ProviderCredentialCheckResult(
        provider="resend",
        external_account_id="crm@example.com",
        resource_id="email-test-1",
        capabilities=("email_send",),
    )


async def test_gemini_credentials_are_verified_bound_encrypted_and_write_only(
    client, monkeypatch
):
    session = await signup(client, email="credential-owner@example.com")
    workspace_id = session["workspace"]["id"]
    monkeypatch.setattr(
        integrations_router, "check_gemini_credentials", _verified_gemini
    )

    empty = await client.get(
        f"/api/crm/v1/workspaces/{workspace_id}/integrations/gemini/credentials"
    )
    assert empty.status_code == 200, empty.text
    assert empty.json()["configured"] is False
    assert {field["name"] for field in empty.json()["fields"]} == {
        "api_key",
        "model",
    }

    saved = await client.put(
        f"/api/crm/v1/workspaces/{workspace_id}/integrations/gemini/credentials",
        headers={**csrf_headers(client), "Idempotency-Key": "gemini-save-1"},
        json={
            "provider": "gemini",
            "api_key": VALID_GEMINI_KEY,
            "model": "gemini-3.6-flash",
        },
    )
    assert saved.status_code == 200, saved.text
    body = saved.json()
    assert body["configured"] is True
    assert body["connection_status"] == "connected"
    assert body["configured_fields"] == ["api_key", "model"]
    assert VALID_GEMINI_KEY not in saved.text
    assert "dbenc://" not in saved.text

    async with SessionFactory() as db:
        connection = await db.scalar(
            select(IntegrationConnection).where(
                IntegrationConnection.workspace_id == workspace_id,
                IntegrationConnection.provider == "gemini",
            )
        )
        credential = await db.scalar(
            select(IntegrationCredential).where(
                IntegrationCredential.workspace_id == workspace_id,
                IntegrationCredential.provider == "gemini",
            )
        )
        assert connection is not None and credential is not None
        assert VALID_GEMINI_KEY not in credential.ciphertext
        decrypted = IntegrationCredentialVault.from_settings().decrypt(
            credential,
            workspace_id=workspace_id,
            connection_id=connection.id,
            provider="gemini",
        )
        assert decrypted == {
            "api_key": VALID_GEMINI_KEY,
            "model": "gemini-3.6-flash",
        }
        audit_rows = list(
            await db.scalars(
                select(AuditEvent).where(AuditEvent.workspace_id == workspace_id)
            )
        )
        serialized_audit = json.dumps(
            [{"before": item.before, "after": item.after} for item in audit_rows]
        )
        assert VALID_GEMINI_KEY not in serialized_audit

    status = await client.get(
        f"/api/crm/v1/workspaces/{workspace_id}/integrations"
    )
    gemini = next(item for item in status.json() if item["provider"] == "gemini")
    assert gemini["connection_status"] == "connected"
    assert gemini["platform_configured"] is True
    assert gemini["capabilities"] == {
        "credential_source": "workspace_byo",
        "generate_content": True,
        "sales_agent": True,
        "model": "gemini-3.6-flash",
    }
    assert VALID_GEMINI_KEY not in status.text

    settings = get_settings()
    monkeypatch.setattr(settings, "gemini_api_key", None)
    async with SessionFactory() as db:
        runtime_key, runtime_model = await ai_router._workspace_gemini_runtime(
            db, workspace_id
        )
    assert runtime_key == VALID_GEMINI_KEY
    assert runtime_model == "gemini-3.6-flash"


async def test_failed_replacement_preserves_working_ciphertext_and_safe_error(
    client, monkeypatch
):
    session = await signup(client, email="credential-replace@example.com")
    workspace_id = session["workspace"]["id"]
    monkeypatch.setattr(
        integrations_router, "check_gemini_credentials", _verified_gemini
    )
    first = await client.put(
        f"/api/crm/v1/workspaces/{workspace_id}/integrations/gemini/credentials",
        headers={**csrf_headers(client), "Idempotency-Key": "gemini-first"},
        json={
            "provider": "gemini",
            "api_key": VALID_GEMINI_KEY,
            "model": "gemini-3.6-flash",
        },
    )
    assert first.status_code == 200
    async with SessionFactory() as db:
        stored = await db.scalar(
            select(IntegrationCredential).where(
                IntegrationCredential.workspace_id == workspace_id
            )
        )
        assert stored is not None
        original_ciphertext = stored.ciphertext

    rejected_key = "AIzaSyRejectedWorkspaceKey_9876543210"

    async def reject(_config):
        raise ProviderCredentialError(
            "gemini_authentication_failed", status_code=401, retryable=False
        )

    monkeypatch.setattr(integrations_router, "check_gemini_credentials", reject)
    failed = await client.put(
        f"/api/crm/v1/workspaces/{workspace_id}/integrations/gemini/credentials",
        headers={**csrf_headers(client), "Idempotency-Key": "gemini-replace"},
        json={
            "provider": "gemini",
            "api_key": rejected_key,
            "model": "gemini-3.6-flash",
        },
    )
    assert failed.status_code == 422
    assert rejected_key not in failed.text
    assert "gemini_authentication_failed" in failed.json()["detail"]
    async with SessionFactory() as db:
        retained = await db.scalar(
            select(IntegrationCredential).where(
                IntegrationCredential.workspace_id == workspace_id
            )
        )
        assert retained is not None
        assert retained.ciphertext == original_ciphertext
        failures = list(
            await db.scalars(
                select(AuditEvent).where(
                    AuditEvent.workspace_id == workspace_id,
                    AuditEvent.action
                    == "integration.gemini.credentials_verification_failed",
                )
            )
        )
        assert len(failures) == 1
        serialized_failure = json.dumps(failures[0].after)
        assert failures[0].after == {
            "provider": "gemini",
            "error_code": "gemini_authentication_failed",
            "retryable": False,
        }
        assert rejected_key not in serialized_failure


async def test_credential_save_replays_and_rejects_idempotency_payload_conflict(
    client, monkeypatch
):
    session = await signup(client, email="credential-idempotency@example.com")
    workspace_id = session["workspace"]["id"]
    calls = 0

    async def verified(config):
        nonlocal calls
        calls += 1
        return await _verified_gemini(config)

    monkeypatch.setattr(integrations_router, "check_gemini_credentials", verified)
    url = f"/api/crm/v1/workspaces/{workspace_id}/integrations/gemini/credentials"
    headers = {**csrf_headers(client), "Idempotency-Key": "gemini-replay"}
    payload = {
        "provider": "gemini",
        "api_key": VALID_GEMINI_KEY,
        "model": "gemini-3.6-flash",
    }

    first = await client.put(url, headers=headers, json=payload)
    replay = await client.put(url, headers=headers, json=payload)
    conflict = await client.put(
        url,
        headers=headers,
        json={**payload, "api_key": "AIzaSyDifferentWorkspaceKey_123456789"},
    )

    assert first.status_code == 200
    assert replay.status_code == 200
    assert replay.json() == first.json()
    assert conflict.status_code == 409
    assert conflict.json()["detail"] == "Idempotency-Key payload conflict"
    assert calls == 1


async def test_concurrent_same_key_save_performs_one_provider_call(
    client, monkeypatch
):
    session = await signup(client, email="credential-concurrent@example.com")
    workspace_id = session["workspace"]["id"]
    entered = asyncio.Event()
    release = asyncio.Event()
    calls = 0

    async def slow_verified(config):
        nonlocal calls
        calls += 1
        entered.set()
        await release.wait()
        return await _verified_gemini(config)

    monkeypatch.setattr(
        integrations_router, "check_gemini_credentials", slow_verified
    )
    url = f"/api/crm/v1/workspaces/{workspace_id}/integrations/gemini/credentials"
    headers = {**csrf_headers(client), "Idempotency-Key": "gemini-concurrent"}
    payload = {
        "provider": "gemini",
        "api_key": VALID_GEMINI_KEY,
        "model": "gemini-3.6-flash",
    }

    first = asyncio.create_task(client.put(url, headers=headers, json=payload))
    await asyncio.wait_for(entered.wait(), timeout=2)
    second = asyncio.create_task(client.put(url, headers=headers, json=payload))
    await asyncio.sleep(0.1)
    assert calls == 1
    release.set()
    first_response, second_response = await asyncio.gather(first, second)

    assert first_response.status_code == 200, first_response.text
    assert second_response.status_code == 200, second_response.text
    assert second_response.json() == first_response.json()
    assert calls == 1


async def test_provider_checks_have_a_conservative_shared_rate_cap(
    client, monkeypatch
):
    session = await signup(client, email="credential-rate-limit@example.com")
    workspace_id = session["workspace"]["id"]
    calls = 0

    async def verified(config):
        nonlocal calls
        calls += 1
        return await _verified_gemini(config)

    monkeypatch.setattr(integrations_router, "check_gemini_credentials", verified)
    settings = get_settings()
    # With the 20% recovery reserve, a hard user limit of four permits three
    # normal checks while preserving one recovery slot.
    monkeypatch.setattr(
        settings, "provider_credential_user_limit_per_hour", 4
    )
    url = f"/api/crm/v1/workspaces/{workspace_id}/integrations/gemini/credentials"
    payload = {
        "provider": "gemini",
        "api_key": VALID_GEMINI_KEY,
        "model": "gemini-3.6-flash",
    }

    responses = [
        await client.put(
            url,
            headers={**csrf_headers(client), "Idempotency-Key": f"rate-{index}"},
            json=payload,
        )
        for index in range(4)
    ]

    assert [response.status_code for response in responses] == [200, 200, 200, 429]
    assert responses[-1].json()["detail"] == (
        "Too many integration credential checks; try again later"
    )
    assert calls == 3


async def test_resend_test_requires_recipient_without_degrading_connection(
    client, monkeypatch
):
    session = await signup(client, email="credential-resend@example.com")
    workspace_id = session["workspace"]["id"]
    monkeypatch.setattr(
        integrations_router, "check_resend_credentials", _verified_resend
    )
    saved = await client.put(
        f"/api/crm/v1/workspaces/{workspace_id}/integrations/resend/credentials",
        headers={**csrf_headers(client), "Idempotency-Key": "resend-save"},
        json={
            "provider": "resend",
            "api_key": "re_workspace_key_1234567890",
            "from_address": "CRM <crm@example.com>",
            "test_recipient": "test@example.com",
        },
    )
    assert saved.status_code == 200, saved.text
    async with SessionFactory() as db:
        connection = await db.scalar(
            select(IntegrationConnection).where(
                IntegrationConnection.workspace_id == workspace_id,
                IntegrationConnection.provider == "resend",
            )
        )
        assert connection is not None
        original = (connection.status, connection.version, connection.last_error_code)

    rejected = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/integrations/resend/credentials/test",
        headers={**csrf_headers(client), "Idempotency-Key": "resend-test-missing"},
        json={},
    )

    assert rejected.status_code == 422
    async with SessionFactory() as db:
        connection = await db.scalar(
            select(IntegrationConnection).where(
                IntegrationConnection.workspace_id == workspace_id,
                IntegrationConnection.provider == "resend",
            )
        )
        assert connection is not None
        assert (connection.status, connection.version, connection.last_error_code) == original


async def test_stale_provider_check_cannot_overwrite_newer_connection_state(
    client, monkeypatch
):
    session = await signup(client, email="credential-cas@example.com")
    workspace_id = session["workspace"]["id"]

    async def changes_connection_during_check(config):
        async with SessionFactory() as other_db:
            connection = await other_db.scalar(
                select(IntegrationConnection).where(
                    IntegrationConnection.workspace_id == workspace_id,
                    IntegrationConnection.provider == "gemini",
                )
            )
            if connection is not None:
                connection.status = "disconnected"
                connection.secret_reference = None
                connection.version += 1
                await other_db.commit()
        return await _verified_gemini(config)

    monkeypatch.setattr(
        integrations_router,
        "check_gemini_credentials",
        changes_connection_during_check,
    )
    response = await client.put(
        f"/api/crm/v1/workspaces/{workspace_id}/integrations/gemini/credentials",
        headers={**csrf_headers(client), "Idempotency-Key": "gemini-cas"},
        json={
            "provider": "gemini",
            "api_key": VALID_GEMINI_KEY,
            "model": "gemini-3.6-flash",
        },
    )

    # The first connection has no existing row, so the provider callback cannot
    # mutate it. Create a baseline and exercise replacement below.
    assert response.status_code == 200
    response = await client.put(
        f"/api/crm/v1/workspaces/{workspace_id}/integrations/gemini/credentials",
        headers={**csrf_headers(client), "Idempotency-Key": "gemini-cas-replace"},
        json={
            "provider": "gemini",
            "api_key": VALID_GEMINI_KEY,
            "model": "gemini-3.6-flash",
        },
    )
    assert response.status_code == 409
    async with SessionFactory() as db:
        connection = await db.scalar(
            select(IntegrationConnection).where(
                IntegrationConnection.workspace_id == workspace_id,
                IntegrationConnection.provider == "gemini",
            )
        )
        assert connection is not None
        assert connection.status == "disconnected"
        assert connection.secret_reference is None


async def test_expired_customer_can_inspect_and_remove_stored_credentials(
    client, monkeypatch
):
    session = await signup(client, email="credential-expired@example.com")
    workspace_id = session["workspace"]["id"]
    organization_id = session["organization"]["id"]
    monkeypatch.setattr(
        integrations_router, "check_gemini_credentials", _verified_gemini
    )
    saved = await client.put(
        f"/api/crm/v1/workspaces/{workspace_id}/integrations/gemini/credentials",
        headers={**csrf_headers(client), "Idempotency-Key": "gemini-expired-save"},
        json={
            "provider": "gemini",
            "api_key": VALID_GEMINI_KEY,
            "model": "gemini-3.6-flash",
        },
    )
    assert saved.status_code == 200
    async with SessionFactory() as db:
        organization = await db.get(Organization, organization_id)
        assert organization is not None
        organization.status = "canceled"
        organization.trial_ends_at = utc_now() - timedelta(days=1)
        await db.commit()

    inspected = await client.get(
        f"/api/crm/v1/workspaces/{workspace_id}/integrations/gemini/credentials"
    )
    removed = await client.request(
        "DELETE",
        f"/api/crm/v1/workspaces/{workspace_id}/integrations/gemini/credentials",
        headers={**csrf_headers(client), "Idempotency-Key": "gemini-expired-remove"},
    )

    assert inspected.status_code == 200
    assert removed.status_code == 200
    assert removed.json()["configured"] is False


async def test_degraded_workspace_gemini_never_falls_back_to_platform_key(
    client, monkeypatch
):
    session = await signup(client, email="credential-fail-closed@example.com")
    workspace_id = session["workspace"]["id"]
    monkeypatch.setattr(
        integrations_router, "check_gemini_credentials", _verified_gemini
    )
    saved = await client.put(
        f"/api/crm/v1/workspaces/{workspace_id}/integrations/gemini/credentials",
        headers={**csrf_headers(client), "Idempotency-Key": "gemini-fail-closed"},
        json={
            "provider": "gemini",
            "api_key": VALID_GEMINI_KEY,
            "model": "gemini-3.6-flash",
        },
    )
    assert saved.status_code == 200
    async with SessionFactory() as db:
        connection = await db.scalar(
            select(IntegrationConnection).where(
                IntegrationConnection.workspace_id == workspace_id,
                IntegrationConnection.provider == "gemini",
            )
        )
        assert connection is not None
        connection.status = "degraded"
        connection.last_error_code = "gemini_authentication_failed"
        connection.version += 1
        await db.commit()

    settings = get_settings()
    monkeypatch.setattr(
        settings, "gemini_api_key", SecretStr("AIzaSyCRMPlatformKey_123456789012345")
    )
    async with SessionFactory() as db:
        with pytest.raises(HTTPException, match="requires attention") as blocked:
            await ai_router._workspace_gemini_runtime(db, workspace_id)
    assert blocked.value.status_code == 503


async def test_malformed_secret_is_never_reflected_and_provider_is_discriminated(
    client,
):
    session = await signup(client, email="credential-validation@example.com")
    workspace_id = session["workspace"]["id"]
    leaked = "SECRET_SHOULD_NEVER_RETURN_" + ("x" * 600)
    malformed = await client.put(
        f"/api/crm/v1/workspaces/{workspace_id}/integrations/gemini/credentials",
        headers={**csrf_headers(client), "Idempotency-Key": "gemini-invalid"},
        json={
            "provider": "gemini",
            "api_key": leaked,
            "model": "not a valid model",
            "unexpected": leaked,
        },
    )
    assert malformed.status_code == 422
    assert leaked not in malformed.text
    assert all(set(error) == {"loc", "type", "msg"} for error in malformed.json()["detail"])

    mismatch = await client.put(
        f"/api/crm/v1/workspaces/{workspace_id}/integrations/twilio/credentials",
        headers={**csrf_headers(client), "Idempotency-Key": "provider-mismatch"},
        json={
            "provider": "gemini",
            "api_key": VALID_GEMINI_KEY,
            "model": "gemini-3.6-flash",
        },
    )
    assert mismatch.status_code == 422


async def test_health_check_rotates_old_key_and_delete_removes_ciphertext(
    client, monkeypatch
):
    session = await signup(client, email="credential-rotation@example.com")
    workspace_id = session["workspace"]["id"]
    monkeypatch.setattr(
        integrations_router, "check_gemini_credentials", _verified_gemini
    )
    created = await client.put(
        f"/api/crm/v1/workspaces/{workspace_id}/integrations/gemini/credentials",
        headers={**csrf_headers(client), "Idempotency-Key": "gemini-rotate-create"},
        json={
            "provider": "gemini",
            "api_key": VALID_GEMINI_KEY,
            "model": "gemini-3.6-flash",
        },
    )
    assert created.status_code == 200

    settings = get_settings()
    old_key = settings.workspace_credential_encryption_key.get_secret_value()
    new_key = base64.urlsafe_b64encode(bytes(reversed(range(32)))).decode()
    monkeypatch.setattr(settings, "workspace_credential_encryption_key_id", "v2")
    monkeypatch.setattr(
        settings, "workspace_credential_encryption_key", SecretStr(new_key)
    )
    monkeypatch.setattr(
        settings,
        "workspace_credential_previous_keys_json",
        SecretStr(json.dumps({"v1": old_key})),
    )

    tested = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/integrations/gemini/credentials/test",
        headers={**csrf_headers(client), "Idempotency-Key": "gemini-rotate-test"},
        json={},
    )
    assert tested.status_code == 200, tested.text
    async with SessionFactory() as db:
        credential = await db.scalar(
            select(IntegrationCredential).where(
                IntegrationCredential.workspace_id == workspace_id
            )
        )
        assert credential is not None
        assert credential.key_version == "v2"
        assert VALID_GEMINI_KEY not in credential.ciphertext

    removed = await client.request(
        "DELETE",
        f"/api/crm/v1/workspaces/{workspace_id}/integrations/gemini/credentials",
        headers={**csrf_headers(client), "Idempotency-Key": "gemini-remove"},
    )
    assert removed.status_code == 200
    assert removed.json()["configured"] is False
    assert removed.json()["connection_status"] == "disconnected"
    async with SessionFactory() as db:
        assert await db.scalar(select(IntegrationCredential)) is None


async def test_missing_credential_key_degrades_status_without_platform_fallback(
    client, monkeypatch
):
    session = await signup(client, email="credential-missing-key@example.com")
    workspace_id = session["workspace"]["id"]
    monkeypatch.setattr(
        integrations_router, "check_gemini_credentials", _verified_gemini
    )
    saved = await client.put(
        f"/api/crm/v1/workspaces/{workspace_id}/integrations/gemini/credentials",
        headers={**csrf_headers(client), "Idempotency-Key": "gemini-key-v1"},
        json={
            "provider": "gemini",
            "api_key": VALID_GEMINI_KEY,
            "model": "gemini-3.6-flash",
        },
    )
    assert saved.status_code == 200, saved.text

    settings = get_settings()
    new_key = base64.urlsafe_b64encode(bytes(reversed(range(32)))).decode()
    monkeypatch.setattr(settings, "workspace_credential_encryption_key_id", "v2")
    monkeypatch.setattr(
        settings, "workspace_credential_encryption_key", SecretStr(new_key)
    )
    monkeypatch.setattr(settings, "workspace_credential_previous_keys_json", None)
    monkeypatch.setattr(
        settings,
        "gemini_api_key",
        SecretStr("AIzaSyCRMPlatformKey_123456789012345"),
    )

    configuration = await client.get(
        f"/api/crm/v1/workspaces/{workspace_id}/integrations/gemini/credentials"
    )
    assert configuration.status_code == 200
    assert configuration.json()["configured"] is True
    assert configuration.json()["connection_status"] == "degraded"
    assert configuration.json()["last_error_code"] == "credential_key_unavailable"

    statuses = await client.get(
        f"/api/crm/v1/workspaces/{workspace_id}/integrations"
    )
    gemini = next(
        item for item in statuses.json() if item["provider"] == "gemini"
    )
    assert gemini["platform_configured"] is False
    assert gemini["connection_status"] == "degraded"
    assert gemini["last_error_code"] == "credential_key_unavailable"


async def test_batch_inventory_rotates_all_rows_before_old_key_retirement(
    client, monkeypatch
):
    session = await signup(client, email="credential-batch-rotation@example.com")
    workspace_id = session["workspace"]["id"]
    monkeypatch.setattr(
        integrations_router, "check_gemini_credentials", _verified_gemini
    )
    saved = await client.put(
        f"/api/crm/v1/workspaces/{workspace_id}/integrations/gemini/credentials",
        headers={**csrf_headers(client), "Idempotency-Key": "gemini-batch-v1"},
        json={
            "provider": "gemini",
            "api_key": VALID_GEMINI_KEY,
            "model": "gemini-3.6-flash",
        },
    )
    assert saved.status_code == 200, saved.text

    settings = get_settings()
    old_key = settings.workspace_credential_encryption_key.get_secret_value()
    new_key = base64.urlsafe_b64encode(bytes(reversed(range(32)))).decode()
    rotating_vault = IntegrationCredentialVault(
        active_key_id="v2", keys={"v1": old_key, "v2": new_key}
    )
    inventory = await inspect_and_rotate_credentials(
        SessionFactory, vault=rotating_vault, apply=False
    )
    assert inventory["rows_by_key_version"] == {"v1": 1}
    assert inventory["safe_to_retire_previous_keys"] is False

    applied = await inspect_and_rotate_credentials(
        SessionFactory, vault=rotating_vault, apply=True
    )
    assert applied["rotated"] == 1
    assert applied["remaining_old_rows"] == 0
    assert applied["safe_to_retire_previous_keys"] is True
    async with SessionFactory() as db:
        credential = await db.scalar(select(IntegrationCredential))
        connection = await db.scalar(select(IntegrationConnection))
        rotation_audit = await db.scalar(
            select(AuditEvent).where(
                AuditEvent.action
                == "integration.credentials.master_key_rotated"
            )
        )
        assert credential is not None and credential.key_version == "v2"
        assert connection is not None
        assert connection.capabilities["_credential_key_version"] == "v2"
        assert rotation_audit is not None
