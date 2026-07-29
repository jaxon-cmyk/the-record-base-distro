from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
from datetime import timedelta
from urllib.parse import parse_qs, urlencode, urlsplit

from pydantic import SecretStr
from pydantic_core import ValidationError
import pytest
from sqlalchemy import func, select
from twilio.request_validator import RequestValidator

from crm.api.config import Settings, get_settings
from crm.api.database import SessionFactory
from crm.api.models import (
    Calendar,
    IntegrationConnection,
    IntegrationCredential,
    IntegrationOAuthState,
    ProviderWebhookEvent,
    utc_now,
)
from crm.api.providers import (
    GOOGLE_SCOPES,
    GoogleCalendarEntry,
    GoogleCalendarOAuthClient,
    GoogleIdentity,
    GoogleOAuthConfig,
    GoogleOAuthError,
    GoogleTokenSet,
    IntegrationCredentialCipher,
)
from crm.api.routers import integrations as integrations_router
from crm.api.tests.conftest import csrf_headers, signup


async def test_workspace_integration_status_is_server_derived_and_hides_secrets(
    client, monkeypatch
):
    session = await signup(client)
    workspace_id = session["workspace"]["id"]
    async with SessionFactory() as db:
        db.add(
            IntegrationConnection(
                workspace_id=workspace_id,
                provider="twilio",
                status="connected",
                external_account_id="AC1234567890ABCDEF",
                secret_reference="vault://crm/workspaces/private/twilio",
                scopes=["sms"],
                capabilities={"messaging": "active"},
            )
        )
        db.add(
            IntegrationConnection(
                workspace_id=workspace_id,
                provider="resend",
                status="connected",
                external_account_id="domain-private-example",
                secret_reference="vault://crm/workspaces/private/resend",
                scopes=["email.send"],
                capabilities={"email": "active"},
            )
        )
        await db.commit()

    # Credentials make the platform foundation configurable, but must not make
    # an adapter appear live before onboarding and worker dispatch are shipped.
    settings = get_settings()
    monkeypatch.setattr(settings, "resend_api_key", SecretStr("re_private_test_key"))
    monkeypatch.setattr(settings, "resend_from_address", "CRM <crm@example.com>")
    monkeypatch.setattr(
        settings,
        "resend_webhook_secret",
        SecretStr("whsec_YXNlY3VyZXdlYmhvb2tzZWNyZXQ="),
    )

    response = await client.get(f"/api/crm/v1/workspaces/{workspace_id}/integrations")

    assert response.status_code == 200, response.text
    items = {item["provider"]: item for item in response.json()}
    assert set(items) == {
        "stripe-billing",
        "stripe-connect",
        "twilio",
        "resend",
        "google",
        "microsoft",
            "meta",
            "gemini",
            "api",
        "storage",
    }
    # A stale database row cannot produce a green status if the platform-side
    # verifier/credentials are unavailable.
    assert items["twilio"]["connection_status"] == "degraded"
    assert items["twilio"]["platform_configured"] is False
    assert items["twilio"]["external_account_hint"] == "AC12••••CDEF"
    assert items["twilio"]["capabilities"] == {"messaging": "active"}
    assert items["resend"]["platform_configured"] is True
    assert items["resend"]["connection_status"] == "degraded"
    assert items["stripe-connect"]["connection_status"] == "not_connected"
    serialized = response.text
    assert "vault://" not in serialized
    assert "AC1234567890ABCDEF" not in serialized


def test_production_google_oauth_allows_blank_disable_and_rejects_partial_setup():
    base = {
        "CRM_ENVIRONMENT": "production",
        "CRM_DATABASE_URL": "postgresql+asyncpg://crm@localhost/crm",
        "CRM_REDIS_URL": "rediss://localhost/0",
        "CRM_JWT_SECRET": "vY8qZ2mN7pR4tW9xC6bK3sF1hD5jL0aQ",
        "CRM_REFRESH_SECRET": "B4nM8zX2cV6lK0jH5gF9dS3aP7oI1uYq",
        "CRM_ACTION_TOKEN_SECRET": "Z9vQ4mR7tY2pL8dN5cK1sH6jF3aW0xBu",
        "CRM_COOKIE_SECURE": True,
        "CRM_ALLOWED_ORIGINS": "https://crm.test.invalid",
        "CRM_BILLING_ENABLED": False,
        "CRM_GOOGLE_CLIENT_ID": "",
        "CRM_GOOGLE_CLIENT_SECRET": "",
        "CRM_GOOGLE_REDIRECT_URL": "",
        "CRM_INTEGRATION_ENCRYPTION_KEY": "",
    }
    disabled = Settings(**base)
    assert disabled.google_oauth_configured is False
    whitespace_disabled = Settings(
        **{
            **base,
            "CRM_GOOGLE_CLIENT_ID": "   ",
            "CRM_GOOGLE_CLIENT_SECRET": "\t",
            "CRM_GOOGLE_REDIRECT_URL": "\n",
            "CRM_INTEGRATION_ENCRYPTION_KEY": "   ",
        }
    )
    assert whitespace_disabled.google_oauth_configured is False
    with pytest.raises(ValidationError, match="Production Google OAuth requires"):
        Settings(**{**base, "CRM_GOOGLE_CLIENT_ID": "configured-client-id"})


def test_api_scheduling_readiness_does_not_require_the_worker_database_secret():
    settings = Settings(
        CRM_ENVIRONMENT="production",
        CRM_DATABASE_URL="postgresql+asyncpg://crm_api@localhost/crm",
        CRM_REDIS_URL="rediss://localhost/0",
        CRM_TEMPORAL_ADDRESS="temporal.internal:7233",
        CRM_TEMPORAL_NAMESPACE="crm-production",
        CRM_TEMPORAL_TASK_QUEUE="crm-production",
        CRM_WORKER_ENABLED=True,
        CRM_JWT_SECRET="vY8qZ2mN7pR4tW9xC6bK3sF1hD5jL0aQ",
        CRM_REFRESH_SECRET="B4nM8zX2cV6lK0jH5gF9dS3aP7oI1uYq",
        CRM_ACTION_TOKEN_SECRET="Z9vQ4mR7tY2pL8dN5cK1sH6jF3aW0xBu",
        CRM_COOKIE_SECURE=True,
        CRM_BILLING_ENABLED=False,
        CRM_GOOGLE_CLIENT_ID="crm-calendar-client.apps.googleusercontent.com",
        CRM_GOOGLE_CLIENT_SECRET="GCalSecret9vQ4mR7tY2pL8dN5cK1sH6j",
        CRM_GOOGLE_REDIRECT_URL=(
            "https://therecordbase.com/api/crm/v1/integrations/google/callback"
        ),
        CRM_INTEGRATION_ENCRYPTION_KEY=base64.urlsafe_b64encode(
            bytes(range(32))
        ).decode(),
    )

    assert settings.worker_database_url is None
    assert settings.google_scheduling_configured is True


async def test_integration_status_rejects_an_unowned_workspace(client):
    await signup(client)
    response = await client.get(
        "/api/crm/v1/workspaces/00000000-0000-7000-8000-000000000000/integrations"
    )
    assert response.status_code == 404


async def test_google_calendar_oauth_health_and_safe_disconnect(client, monkeypatch):
    session = await signup(
        client, email="google-owner@example.com", plan_code="pro"
    )
    workspace_id = session["workspace"]["id"]
    settings = get_settings()
    encryption_key = "Y3JtLXRlc3QtaW50ZWdyYXRpb24ta2V5LTMyYnl0ZSE="
    monkeypatch.setattr(settings, "google_client_id", "google-test-client-id")
    monkeypatch.setattr(
        settings, "google_client_secret", SecretStr("google-test-client-secret")
    )
    monkeypatch.setattr(
        settings,
        "google_redirect_url",
        "https://testserver/api/crm/v1/integrations/google/callback",
    )
    monkeypatch.setattr(
        settings, "integration_encryption_key", SecretStr(encryption_key)
    )
    monkeypatch.setattr(settings, "temporal_address", "temporal.test:7233")

    class FakeGoogle:
        def __init__(self) -> None:
            self.delegate = GoogleCalendarOAuthClient(
                GoogleOAuthConfig(
                    client_id="google-test-client-id",
                    client_secret="google-test-client-secret",
                    redirect_uri=(
                        "https://testserver/api/crm/v1/integrations/google/callback"
                    ),
                )
            )
            self.refresh_calls = 0
            self.revoke_calls = 0
            self.missing_scope = False
            self.identity_subject = "google-subject-123456789"
            self.revoke_error: GoogleOAuthError | None = None
            self.mutate_workspace_during_list: str | None = None

        def authorization_url(self, *, state: str, code_challenge: str) -> str:
            return self.delegate.authorization_url(
                state=state, code_challenge=code_challenge
            )

        async def exchange_code(self, *, code: str, code_verifier: str) -> GoogleTokenSet:
            assert code == "provider-code"
            assert len(code_verifier) >= 43
            return GoogleTokenSet(
                access_token="private-google-access-token",
                refresh_token="private-google-refresh-token",
                expires_at=utc_now() + timedelta(seconds=30),
                scopes=("openid", "email") if self.missing_scope else GOOGLE_SCOPES,
            )

        async def identity(self, access_token: str) -> GoogleIdentity:
            assert access_token == "private-google-access-token"
            return GoogleIdentity(
                subject=self.identity_subject,
                email="owner.calendar@example.com",
            )

        async def list_calendars(
            self, access_token: str, *, max_results: int = 100
        ) -> list[GoogleCalendarEntry]:
            assert access_token in {
                "private-google-access-token",
                "refreshed-google-access-token",
            }
            if self.mutate_workspace_during_list is not None:
                target_workspace_id = self.mutate_workspace_during_list
                self.mutate_workspace_during_list = None
                async with SessionFactory() as concurrent_db:
                    concurrent_connection = await concurrent_db.scalar(
                        select(IntegrationConnection).where(
                            IntegrationConnection.workspace_id
                            == target_workspace_id,
                            IntegrationConnection.provider == "google",
                        )
                    )
                    assert concurrent_connection is not None
                    concurrent_connection.status = "disconnected"
                    concurrent_connection.scopes = []
                    concurrent_connection.capabilities = {
                        "_revocation_pending": True
                    }
                    concurrent_connection.last_error_code = "concurrent_change"
                    concurrent_connection.version += 1
                    await concurrent_db.commit()
            return [
                GoogleCalendarEntry(
                    id="primary@example.com",
                    summary="Primary calendar",
                    primary=True,
                    access_role="owner",
                    timezone="America/Denver",
                )
            ]

        async def refresh(
            self, refresh_token: str, *, scopes: tuple[str, ...] = ()
        ) -> GoogleTokenSet:
            assert refresh_token == "private-google-refresh-token"
            assert scopes == GOOGLE_SCOPES
            self.refresh_calls += 1
            return GoogleTokenSet(
                access_token="refreshed-google-access-token",
                refresh_token=refresh_token,
                expires_at=utc_now() + timedelta(hours=1),
                scopes=scopes,
            )

        async def revoke(self, token: str) -> bool:
            assert token == "private-google-refresh-token"
            self.revoke_calls += 1
            if self.revoke_error:
                raise self.revoke_error
            return True

    fake_google = FakeGoogle()
    cipher = IntegrationCredentialCipher(encryption_key)
    monkeypatch.setattr(
        integrations_router,
        "_google_components",
        lambda: (fake_google, cipher),
    )

    fake_google.missing_scope = True
    rejected_authorize = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/integrations/google/authorize",
        headers=csrf_headers(client),
    )
    rejected_state = parse_qs(
        urlsplit(rejected_authorize.json()["authorization_url"]).query
    )["state"][0]
    rejected_callback = await client.get(
        "/api/crm/v1/integrations/google/callback",
        params={"state": rejected_state, "code": "provider-code"},
        follow_redirects=False,
    )
    assert rejected_callback.status_code == 303
    assert rejected_callback.headers["location"].endswith(
        "status=error&code=required_scope_missing"
    )
    assert fake_google.revoke_calls == 1
    async with SessionFactory() as db:
        assert await db.scalar(select(IntegrationCredential)) is None
    fake_google.missing_scope = False

    authorize = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/integrations/google/authorize",
        headers=csrf_headers(client),
    )
    assert authorize.status_code == 200, authorize.text
    authorization_url = urlsplit(authorize.json()["authorization_url"])
    authorization_query = parse_qs(authorization_url.query)
    assert authorization_url.netloc == "accounts.google.com"
    assert authorization_query["scope"] == [" ".join(GOOGLE_SCOPES)]
    assert authorization_query["access_type"] == ["offline"]
    assert authorization_query["code_challenge_method"] == ["S256"]
    state = authorization_query["state"][0]

    async with SessionFactory() as db:
        oauth_state = await db.scalar(select(IntegrationOAuthState))
        assert oauth_state is not None
        assert oauth_state.token_hash != state
        assert state not in oauth_state.code_verifier_ciphertext

    callback = await client.get(
        "/api/crm/v1/integrations/google/callback",
        params={"state": state, "code": "provider-code"},
        follow_redirects=False,
    )
    assert callback.status_code == 303, callback.text
    assert callback.headers["location"].endswith(
        "/integrations?provider=google&status=connected"
    )
    replay = await client.get(
        "/api/crm/v1/integrations/google/callback",
        params={"state": state, "code": "provider-code"},
        follow_redirects=False,
    )
    assert replay.status_code == 400

    # The same Google OAuth subject cannot be attached to another workspace.
    # The error is deliberately generic and the rejected grant is revoked.
    second_workspace = await client.post(
        f'/api/crm/v1/organizations/{session["organization"]["id"]}/workspaces',
        headers=csrf_headers(client),
        json={"name": "Second Calendar Workspace"},
    )
    assert second_workspace.status_code == 201, second_workspace.text
    second_workspace_id = second_workspace.json()["id"]
    duplicate_authorize = await client.post(
        f"/api/crm/v1/workspaces/{second_workspace_id}/integrations/google/authorize",
        headers=csrf_headers(client),
    )
    duplicate_state = parse_qs(
        urlsplit(duplicate_authorize.json()["authorization_url"]).query
    )["state"][0]
    duplicate_callback = await client.get(
        "/api/crm/v1/integrations/google/callback",
        params={"state": duplicate_state, "code": "provider-code"},
        follow_redirects=False,
    )
    assert duplicate_callback.status_code == 303
    assert duplicate_callback.headers["location"].endswith(
        "status=error&code=google_account_conflict"
    )
    assert fake_google.revoke_calls == 2
    async with SessionFactory() as db:
        duplicate_connection = await db.scalar(
            select(IntegrationConnection).where(
                IntegrationConnection.workspace_id == second_workspace_id,
                IntegrationConnection.provider == "google",
            )
        )
        assert duplicate_connection is None

    # A same-account reconnect replaces the encrypted local token without
    # revoking it: Google revocation is grant-wide and would invalidate the
    # freshly issued token as well.
    reconnect_authorize = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/integrations/google/authorize",
        headers=csrf_headers(client),
    )
    reconnect_state = parse_qs(
        urlsplit(reconnect_authorize.json()["authorization_url"]).query
    )["state"][0]
    reconnect_callback = await client.get(
        "/api/crm/v1/integrations/google/callback",
        params={"state": reconnect_state, "code": "provider-code"},
        follow_redirects=False,
    )
    assert reconnect_callback.status_code == 303
    assert reconnect_callback.headers["location"].endswith(
        "/integrations?provider=google&status=connected"
    )
    assert fake_google.revoke_calls == 2

    # Choosing a different Google subject cannot silently overwrite the only
    # token capable of revoking the old account. The new rejected grant is
    # cleaned up and the user must explicitly disconnect the old account first.
    fake_google.identity_subject = "different-google-subject"
    switch_authorize = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/integrations/google/authorize",
        headers=csrf_headers(client),
    )
    switch_state = parse_qs(
        urlsplit(switch_authorize.json()["authorization_url"]).query
    )["state"][0]
    switch_callback = await client.get(
        "/api/crm/v1/integrations/google/callback",
        params={"state": switch_state, "code": "provider-code"},
        follow_redirects=False,
    )
    assert switch_callback.status_code == 303
    assert switch_callback.headers["location"].endswith(
        "status=error&code=google_account_switch_requires_disconnect"
    )
    assert fake_google.revoke_calls == 3
    fake_google.identity_subject = "google-subject-123456789"

    async with SessionFactory() as db:
        connection = await db.scalar(
            select(IntegrationConnection).where(
                IntegrationConnection.workspace_id == workspace_id,
                IntegrationConnection.provider == "google",
            )
        )
        credential = await db.scalar(select(IntegrationCredential))
        assert connection is not None and connection.status == "connected"
        assert connection.external_account_id == "google-subject-123456789"
        assert connection.capabilities == {
            "calendar_list_read": True,
            "freebusy_read": True,
            "event_write": True,
            "scheduling_worker": True,
            "event_sync": False,
            "watch_active": False,
            "offline_refresh": True,
            "calendar_count": 1,
        }
        assert credential is not None
        assert "private-google" not in credential.ciphertext
        decrypted = cipher.decrypt_mapping(credential.ciphertext)
        assert decrypted["workspace_id"] == workspace_id
        assert decrypted["refresh_token"] == "private-google-refresh-token"
        db.add(
            Calendar(
                workspace_id=workspace_id,
                name="Mapped Google calendar",
                slug="mapped-google-calendar",
                timezone="America/Denver",
                duration_minutes=30,
                availability={},
                provider="google",
                integration_connection_id=connection.id,
                provider_calendar_id="primary@example.com",
                provider_calendar_name="Primary calendar",
                provider_status="ready",
            )
        )
        await db.commit()

    statuses = await client.get(
        f"/api/crm/v1/workspaces/{workspace_id}/integrations"
    )
    google_status = next(
        item for item in statuses.json() if item["provider"] == "google"
    )
    assert google_status["implementation"] == "live"
    assert google_status["platform_configured"] is True
    assert google_status["connection_status"] == "connected"

    tested = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/integrations/google/test",
        headers=csrf_headers(client),
    )
    assert tested.status_code == 200, tested.text
    assert tested.json()["account_hint"] == "ow•••@example.com"
    assert tested.json()["calendars"][0]["id"] == "primary@example.com"
    assert fake_google.refresh_calls == 1

    # A slow provider result cannot overwrite a concurrent disconnect,
    # reconnect, or other connection update made after the initial snapshot.
    fake_google.mutate_workspace_during_list = workspace_id
    stale_test = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/integrations/google/test",
        headers=csrf_headers(client),
    )
    assert stale_test.status_code == 409, stale_test.text
    assert stale_test.json() == {
        "detail": "Google Calendar changed while the connection was being tested"
    }
    async with SessionFactory() as db:
        concurrently_changed = await db.scalar(
            select(IntegrationConnection).where(
                IntegrationConnection.workspace_id == workspace_id,
                IntegrationConnection.provider == "google",
            )
        )
        assert concurrently_changed is not None
        assert concurrently_changed.status == "disconnected"
        assert concurrently_changed.last_error_code == "concurrent_change"

    fake_google.revoke_error = GoogleOAuthError(
        "provider_unavailable", retryable=True, status_code=503
    )
    transient = await client.request(
        "DELETE",
        f"/api/crm/v1/workspaces/{workspace_id}/integrations/google",
        headers={**csrf_headers(client), "Idempotency-Key": "google-disconnect-1"},
    )
    assert transient.status_code == 200
    assert transient.json() == {
        "provider": "google",
        "connection_status": "disconnected",
        "revoked": False,
        "local_access_disabled": True,
        "cleanup_pending": True,
    }
    async with SessionFactory() as db:
        retained = await db.scalar(select(IntegrationCredential))
        connection = await db.scalar(
            select(IntegrationConnection).where(
                IntegrationConnection.workspace_id == workspace_id,
                IntegrationConnection.provider == "google",
            )
        )
        assert retained is not None
        assert connection is not None and connection.status == "disconnected"
        assert connection.last_error_code == "revocation_pending:provider_unavailable"
        mapped_calendar = await db.scalar(
            select(Calendar).where(Calendar.workspace_id == workspace_id)
        )
        assert mapped_calendar is not None
        assert mapped_calendar.provider_status == "not_connected"

    blocked_test = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/integrations/google/test",
        headers=csrf_headers(client),
    )
    assert blocked_test.status_code == 409

    fake_google.revoke_error = None
    disconnected = await client.request(
        "DELETE",
        f"/api/crm/v1/workspaces/{workspace_id}/integrations/google",
        headers={**csrf_headers(client), "Idempotency-Key": "google-disconnect-2"},
    )
    assert disconnected.status_code == 200, disconnected.text
    assert disconnected.json() == {
        "provider": "google",
        "connection_status": "disconnected",
        "revoked": True,
        "local_access_disabled": True,
        "cleanup_pending": False,
    }
    async with SessionFactory() as db:
        assert await db.scalar(select(IntegrationCredential)) is None
        mapped_calendar = await db.scalar(
            select(Calendar).where(Calendar.workspace_id == workspace_id)
        )
        assert mapped_calendar is not None
        assert mapped_calendar.provider_status == "not_connected"


async def test_resend_webhook_verifies_signature_and_deduplicates_without_payload(client, monkeypatch):
    secret_bytes = b"a secure integration webhook secret"
    secret = "whsec_" + base64.b64encode(secret_bytes).decode("ascii")
    raw_body = b'{"type":"email.delivered","data":{"email_id":"email-1","to":["private@example.com"]}}'
    event_id = "msg_integration_event"
    timestamp = str(int(time.time()))
    signed_content = b".".join((event_id.encode(), timestamp.encode(), raw_body))
    signature = base64.b64encode(
        hmac.new(secret_bytes, signed_content, hashlib.sha256).digest()
    ).decode("ascii")
    monkeypatch.setattr(get_settings(), "resend_webhook_secret", SecretStr(secret))
    headers = {
        "content-type": "application/json",
        "svix-id": event_id,
        "svix-timestamp": timestamp,
        "svix-signature": f"v1,{signature}",
    }

    first = await client.post("/api/crm/v1/webhooks/resend", content=raw_body, headers=headers)
    duplicate = await client.post("/api/crm/v1/webhooks/resend", content=raw_body, headers=headers)

    assert first.status_code == 200, first.text
    assert first.json() == {"received": True, "duplicate": False}
    assert duplicate.status_code == 200
    assert duplicate.json() == {"received": True, "duplicate": True}
    async with SessionFactory() as db:
        count = await db.scalar(
            select(func.count()).select_from(ProviderWebhookEvent).where(
                ProviderWebhookEvent.provider == "resend"
            )
        )
        receipt = await db.scalar(
            select(ProviderWebhookEvent).where(ProviderWebhookEvent.provider == "resend")
        )
    assert count == 1
    assert receipt is not None
    assert receipt.payload_sha256 == hashlib.sha256(raw_body).hexdigest()
    assert "private@example.com" not in repr(receipt.__dict__)


async def test_resend_webhook_rejects_invalid_signature(client, monkeypatch):
    monkeypatch.setattr(
        get_settings(),
        "resend_webhook_secret",
        SecretStr("whsec_YXNlY3VyZXdlYmhvb2tzZWNyZXQ="),
    )
    response = await client.post(
        "/api/crm/v1/webhooks/resend",
        content=b'{"type":"email.delivered"}',
        headers={
            "content-type": "application/json",
            "svix-id": "bad-event",
            "svix-timestamp": str(int(time.time())),
            "svix-signature": "v1,invalid",
        },
    )
    assert response.status_code == 400
    assert response.json()["detail"] == "Invalid Resend webhook signature"

    oversized = await client.post(
        "/api/crm/v1/webhooks/resend",
        content=b"x" * 1_000_001,
        headers={"content-type": "application/json"},
    )
    assert oversized.status_code == 413


async def test_twilio_webhook_verifies_mapped_subaccount_and_deduplicates(client, monkeypatch):
    session = await signup(client)
    workspace_id = session["workspace"]["id"]
    account_sid = "AC1234567890"
    auth_token = "test-twilio-auth-token"
    public_url = "https://testserver"
    path = "/api/crm/v1/webhooks/twilio"
    form = {
        "AccountSid": account_sid,
        "MessageSid": "SM123",
        "MessageStatus": "delivered",
        "Body": "private callback body",
    }
    raw_body = urlencode(form).encode("utf-8")
    signature = RequestValidator(auth_token).compute_signature(public_url + path, form)
    settings = get_settings()
    monkeypatch.setattr(settings, "twilio_public_base_url", public_url)
    monkeypatch.setattr(
        settings,
        "twilio_webhook_accounts_json",
        SecretStr(json.dumps({
            account_sid: {"auth_token": auth_token, "workspace_id": workspace_id}
        })),
    )
    headers = {
        "content-type": "application/x-www-form-urlencoded",
        "x-twilio-signature": signature,
    }

    first = await client.post(path, content=raw_body, headers=headers)
    duplicate = await client.post(path, content=raw_body, headers=headers)

    assert first.status_code == 200, first.text
    assert first.json() == {"received": True, "duplicate": False}
    assert duplicate.json() == {"received": True, "duplicate": True}
    async with SessionFactory() as db:
        receipt = await db.scalar(
            select(ProviderWebhookEvent).where(ProviderWebhookEvent.provider == "twilio")
        )
    assert receipt is not None
    assert receipt.workspace_id == workspace_id
    assert receipt.external_account_id == account_sid
    assert receipt.event_type == "delivered"
    assert "private callback body" not in repr(receipt.__dict__)


async def test_twilio_webhook_rejects_invalid_form_encoding(client, monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "twilio_public_base_url", "https://testserver")
    monkeypatch.setattr(
        settings,
        "twilio_webhook_accounts_json",
        SecretStr(json.dumps({
            "AC1234567890": {"auth_token": "test-twilio-auth-token"}
        })),
    )

    response = await client.post(
        "/api/crm/v1/webhooks/twilio",
        content=b"AccountSid=AC1234567890&Body=\xff",
        headers={"content-type": "application/x-www-form-urlencoded"},
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "Invalid Twilio form payload"


async def test_twilio_webhook_does_not_mask_invalid_workspace_as_duplicate(
    client, monkeypatch
):
    account_sid = "AC1234567890"
    auth_token = "test-twilio-auth-token"
    public_url = "https://testserver"
    path = "/api/crm/v1/webhooks/twilio"
    form = {
        "AccountSid": account_sid,
        "MessageSid": "SM-invalid-workspace",
        "MessageStatus": "delivered",
    }
    raw_body = urlencode(form).encode("utf-8")
    signature = RequestValidator(auth_token).compute_signature(public_url + path, form)
    settings = get_settings()
    monkeypatch.setattr(settings, "twilio_public_base_url", public_url)
    monkeypatch.setattr(
        settings,
        "twilio_webhook_accounts_json",
        SecretStr(json.dumps({
            account_sid: {
                "auth_token": auth_token,
                "workspace_id": "00000000-0000-7000-8000-000000000000",
            }
        })),
    )

    response = await client.post(
        path,
        content=raw_body,
        headers={
            "content-type": "application/x-www-form-urlencoded",
            "x-twilio-signature": signature,
        },
    )

    assert response.status_code == 503
    assert response.json()["detail"] == "Webhook receipt could not be persisted"
