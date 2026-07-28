from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
from urllib.parse import urlencode

from pydantic import SecretStr
from sqlalchemy import func, select
from twilio.request_validator import RequestValidator

from crm.api.config import get_settings
from crm.api.database import SessionFactory
from crm.api.models import IntegrationConnection, ProviderWebhookEvent
from crm.api.tests.conftest import signup


async def test_workspace_integration_status_is_server_derived_and_hides_secrets(client):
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
        await db.commit()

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
    assert items["stripe-connect"]["connection_status"] == "not_connected"
    serialized = response.text
    assert "vault://" not in serialized
    assert "AC1234567890ABCDEF" not in serialized


async def test_integration_status_rejects_an_unowned_workspace(client):
    await signup(client)
    response = await client.get(
        "/api/crm/v1/workspaces/00000000-0000-7000-8000-000000000000/integrations"
    )
    assert response.status_code == 404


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
