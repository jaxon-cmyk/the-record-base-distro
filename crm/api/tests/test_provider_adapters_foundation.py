from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
from dataclasses import replace
from datetime import datetime, timedelta, timezone
from email.utils import format_datetime
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
from twilio.request_validator import RequestValidator

from crm.api.providers import (
    GOOGLE_SCOPES,
    GoogleCalendarOAuthClient,
    GoogleOAuthConfig,
    IntegrationCredentialCipher,
    MessageDispatch,
    MessageDispatcher,
    ProviderDispatchError,
    ProviderErrorKind,
    ResendEmailAdapter,
    ResendEmailConfig,
    SandboxMessageAdapter,
    TwilioSmsAdapter,
    TwilioSmsConfig,
    WebhookVerificationError,
    dispatch_message,
    verify_resend_webhook,
    verify_twilio_webhook,
)
from crm.api.providers.utils import parse_retry_after


def message(*, channel: str = "email", provider_mode: str = "sandbox") -> MessageDispatch:
    return MessageDispatch(
        message_id="msg-1",
        conversation_id="conversation-1",
        contact_id="contact-1",
        channel=channel,  # type: ignore[arg-type]
        recipient="customer@example.com" if channel == "email" else "+15551234567",
        body="private message body",
        provider_mode=provider_mode,
        idempotency_key="dispatch/msg-1",
        correlation_id="correlation-1",
        workflow_run_id="workflow-1",
        subject="A private subject" if channel == "email" else None,
    )


def test_message_dispatch_accepts_canonical_outbox_payload_without_repr_leakage():
    payload = {
        "message_id": "msg-1",
        "conversation_id": "conversation-1",
        "contact_id": "contact-1",
        "channel": "email",
        "direction": "outbound",
        "recipient": "private@example.com",
        "body": "do not log this body",
        "provider_mode": "sandbox",
        "idempotency_key": "dispatch/msg-1",
        "correlation_id": "correlation-1",
        "workflow_run_id": "workflow-1",
    }

    dispatch = MessageDispatch.from_payload(payload)

    assert dispatch.recipient == "private@example.com"
    assert dispatch.body == "do not log this body"
    assert "private@example.com" not in repr(dispatch)
    assert "do not log this body" not in repr(dispatch)


@pytest.mark.asyncio
async def test_google_calendar_adapter_uses_exact_scopes_and_sanitizes_credentials():
    captured: list[httpx.Request] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        captured.append(request)
        if request.url.path == "/token":
            return httpx.Response(
                200,
                json={
                    "access_token": "private-access",
                    "refresh_token": "private-refresh",
                    "expires_in": 3600,
                    "scope": " ".join(GOOGLE_SCOPES),
                    "token_type": "Bearer",
                },
            )
        if request.url.path == "/v1/userinfo":
            return httpx.Response(
                200, json={"sub": "google-subject", "email": "owner@example.com"}
            )
        if request.url.path.endswith("/calendarList"):
            return httpx.Response(
                200,
                json={
                    "items": [
                        {
                            "id": "primary@example.com",
                            "summary": "Primary",
                            "primary": True,
                            "accessRole": "owner",
                            "timeZone": "UTC",
                        }
                    ]
                },
            )
        raise AssertionError(f"Unexpected Google request: {request.url}")

    config = GoogleOAuthConfig(
        client_id="google-client-id",
        client_secret="private-client-secret",
        redirect_uri="https://crm.example.com/api/crm/v1/integrations/google/callback",
    )
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http_client:
        adapter = GoogleCalendarOAuthClient(config, http_client=http_client)
        authorization = urlsplit(
            adapter.authorization_url(state="signed-state", code_challenge="challenge")
        )
        query = parse_qs(authorization.query)
        assert query["scope"] == [" ".join(GOOGLE_SCOPES)]
        assert "calendar.events" not in query["scope"][0]
        token = await adapter.exchange_code(code="provider-code", code_verifier="verifier")
        identity = await adapter.identity(token.access_token)
        calendars = await adapter.list_calendars(token.access_token)

    assert identity.subject == "google-subject"
    assert calendars[0].primary is True
    assert "private-client-secret" in captured[0].content.decode()
    assert "private-client-secret" not in repr(config)
    assert "private-access" not in repr(token)

    cipher = IntegrationCredentialCipher(
        "Y3JtLXRlc3QtaW50ZWdyYXRpb24ta2V5LTMyYnl0ZSE="
    )
    ciphertext = cipher.encrypt_mapping({"access_token": "private-access"})
    assert "private-access" not in ciphertext
    assert cipher.decrypt_mapping(ciphertext) == {"access_token": "private-access"}
    with pytest.raises(ValueError, match="cannot be decrypted"):
        cipher.decrypt_mapping(ciphertext[:-1] + ("A" if ciphertext[-1] != "A" else "B"))


@pytest.mark.asyncio
async def test_sandbox_adapter_is_idempotent_without_retaining_payload_values():
    adapter = SandboxMessageAdapter()
    original = message()

    first = await adapter.send(original)
    second = await adapter.send(original)

    assert first == second
    assert first.provider_message_id.startswith("sandbox_")
    assert first.provider_idempotency is True
    assert original.body not in repr(adapter._dispatch_hashes)
    assert original.recipient not in repr(adapter._dispatch_hashes)

    with pytest.raises(ProviderDispatchError) as caught:
        await adapter.send(replace(original, body="different private body"))
    assert caught.value.failure.kind is ProviderErrorKind.CONFLICT
    assert caught.value.failure.retryable is False
    assert original.body not in str(caught.value)


@pytest.mark.asyncio
async def test_dispatcher_selects_adapter_by_provider_mode_and_channel():
    dispatcher = MessageDispatcher()
    dispatcher.register(
        provider_mode="sandbox", channel="sms", adapter=SandboxMessageAdapter()
    )
    sms = message(channel="sms")

    result = await dispatch_message(sms, dispatcher=dispatcher)
    assert result.provider == "sandbox"
    assert result.channel == "sms"

    with pytest.raises(ProviderDispatchError) as caught:
        await dispatch_message(replace(sms, provider_mode="twilio"), dispatcher=dispatcher)
    assert caught.value.failure.kind is ProviderErrorKind.UNSUPPORTED


@pytest.mark.asyncio
async def test_resend_propagates_idempotency_and_correlation_without_exposing_secret():
    captured: dict[str, object] = {}

    async def handler(request: httpx.Request) -> httpx.Response:
        captured["headers"] = request.headers
        captured["payload"] = json.loads(request.content)
        return httpx.Response(200, json={"id": "email-provider-id"})

    config = ResendEmailConfig(
        api_key="resend-secret-value",
        from_address="CRM <crm@example.com>",
    )
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        result = await ResendEmailAdapter(config, http_client=client).send(
            message(provider_mode="resend")
        )

    headers = captured["headers"]
    payload = captured["payload"]
    assert isinstance(headers, httpx.Headers)
    assert isinstance(payload, dict)
    assert headers["Idempotency-Key"] == "dispatch/msg-1"
    assert headers["X-CRM-Correlation-ID"] == "correlation-1"
    assert payload["headers"]["X-CRM-Correlation-ID"] == "correlation-1"
    assert payload["headers"]["X-CRM-Message-ID"] == "msg-1"
    assert result.provider_message_id == "email-provider-id"
    assert result.provider_idempotency is True
    assert "resend-secret-value" not in repr(config)


@pytest.mark.asyncio
async def test_resend_classifies_retry_after_and_concurrent_idempotency():
    responses = iter(
        [
            httpx.Response(
                429,
                headers={"Retry-After": "3"},
                json={"name": "rate_limit_exceeded", "message": "not retained"},
            ),
            httpx.Response(
                409,
                json={"name": "concurrent_idempotent_requests", "message": "not retained"},
            ),
        ]
    )

    async def handler(_: httpx.Request) -> httpx.Response:
        return next(responses)

    config = ResendEmailConfig(api_key="secret", from_address="crm@example.com")
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        adapter = ResendEmailAdapter(config, http_client=client)
        with pytest.raises(ProviderDispatchError) as rate_limited:
            await adapter.send(message(provider_mode="resend"))
        with pytest.raises(ProviderDispatchError) as concurrent:
            await adapter.send(message(provider_mode="resend"))

    assert rate_limited.value.failure.kind is ProviderErrorKind.RATE_LIMITED
    assert rate_limited.value.failure.retryable is True
    assert rate_limited.value.failure.retry_after_seconds == 3
    assert concurrent.value.failure.kind is ProviderErrorKind.CONFLICT
    assert concurrent.value.failure.retryable is True
    assert "not retained" not in str(concurrent.value)


@pytest.mark.asyncio
async def test_resend_timeout_is_safely_retryable_with_delivery_unknown():
    async def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("provider response timed out", request=request)

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        adapter = ResendEmailAdapter(
            ResendEmailConfig(api_key="secret", from_address="crm@example.com"),
            http_client=client,
        )
        with pytest.raises(ProviderDispatchError) as caught:
            await adapter.send(message(provider_mode="resend"))

    assert caught.value.failure.kind is ProviderErrorKind.TIMEOUT
    assert caught.value.failure.retryable is True
    assert caught.value.failure.delivery_unknown is True


@pytest.mark.asyncio
async def test_twilio_uses_api_key_and_propagates_correlation_to_status_callback():
    captured: dict[str, object] = {}

    async def handler(request: httpx.Request) -> httpx.Response:
        captured["request"] = request
        return httpx.Response(201, json={"sid": "SM123", "status": "queued"})

    config = TwilioSmsConfig(
        account_sid="AC123",
        api_key_sid="SK123",
        api_key_secret="twilio-secret-value",
        messaging_service_sid="MG123",
        status_callback_url="https://crm.example.com/api/crm/v1/webhooks/twilio?source=sms",
    )
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        result = await TwilioSmsAdapter(config, http_client=client).send(
            message(channel="sms", provider_mode="twilio")
        )

    request = captured["request"]
    assert isinstance(request, httpx.Request)
    form = parse_qs(request.content.decode("utf-8"))
    callback = urlsplit(form["StatusCallback"][0])
    callback_query = parse_qs(callback.query)
    assert form["MessagingServiceSid"] == ["MG123"]
    assert callback_query["crm_correlation_id"] == ["correlation-1"]
    assert callback_query["crm_message_id"] == ["msg-1"]
    assert result.provider_message_id == "SM123"
    assert result.provider_idempotency is False
    assert "twilio-secret-value" not in repr(config)


@pytest.mark.asyncio
async def test_twilio_retry_and_ambiguous_timeout_are_classified_safely():
    async def rate_limited(_: httpx.Request) -> httpx.Response:
        return httpx.Response(
            429,
            headers={"Retry-After": "7"},
            json={"code": 20429, "message": "not retained"},
        )

    config = TwilioSmsConfig(
        account_sid="AC123",
        api_key_sid="SK123",
        api_key_secret="secret",
        from_number="+15557654321",
    )
    async with httpx.AsyncClient(transport=httpx.MockTransport(rate_limited)) as client:
        with pytest.raises(ProviderDispatchError) as caught:
            await TwilioSmsAdapter(config, http_client=client).send(
                message(channel="sms", provider_mode="twilio")
            )
    assert caught.value.failure.kind is ProviderErrorKind.RATE_LIMITED
    assert caught.value.failure.retryable is True
    assert caught.value.failure.retry_after_seconds == 7
    assert caught.value.failure.provider_code == "20429"

    async def read_timeout(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("ambiguous", request=request)

    async with httpx.AsyncClient(transport=httpx.MockTransport(read_timeout)) as client:
        with pytest.raises(ProviderDispatchError) as timed_out:
            await TwilioSmsAdapter(config, http_client=client).send(
                message(channel="sms", provider_mode="twilio")
            )
    assert timed_out.value.failure.kind is ProviderErrorKind.TIMEOUT
    assert timed_out.value.failure.retryable is False
    assert timed_out.value.failure.delivery_unknown is True


@pytest.mark.asyncio
@pytest.mark.parametrize("status", [500, 502, 503, 504])
async def test_twilio_ambiguous_server_errors_are_never_automatically_retried(status):
    async def server_error(_: httpx.Request) -> httpx.Response:
        return httpx.Response(
            status,
            headers={"Retry-After": "5"},
            json={"code": 20500, "message": "not retained"},
        )

    config = TwilioSmsConfig(
        account_sid="AC123",
        api_key_sid="SK123",
        api_key_secret="secret",
        from_number="+15557654321",
    )
    async with httpx.AsyncClient(transport=httpx.MockTransport(server_error)) as client:
        with pytest.raises(ProviderDispatchError) as caught:
            await TwilioSmsAdapter(config, http_client=client).send(
                message(channel="sms", provider_mode="twilio")
            )

    failure = caught.value.failure
    assert failure.kind is ProviderErrorKind.UNAVAILABLE
    assert failure.retryable is False
    assert failure.delivery_unknown is True
    assert failure.retry_after_seconds == 5
    assert "not retained" not in str(caught.value)


def test_retry_after_supports_http_dates():
    now = datetime.now(timezone.utc).replace(microsecond=0)
    retry_at = now + timedelta(seconds=12)
    assert parse_retry_after(format_datetime(retry_at, usegmt=True), now=now) == 12


def test_resend_webhook_verification_uses_raw_body_and_svix_headers():
    secret_bytes = b"a secure test webhook secret value"
    secret = "whsec_" + base64.b64encode(secret_bytes).decode("ascii")
    raw_body = b'{"type":"email.delivered","data":{"email_id":"email-1"}}'
    event_id = "msg_test_event"
    timestamp = str(int(time.time()))
    signed_content = b".".join(
        (event_id.encode("utf-8"), timestamp.encode("utf-8"), raw_body)
    )
    signature = base64.b64encode(
        hmac.new(secret_bytes, signed_content, hashlib.sha256).digest()
    ).decode("ascii")
    headers = {
        "Svix-Id": event_id,
        "Svix-Timestamp": timestamp,
        "Svix-Signature": f"v1,{signature}",
    }

    verified = verify_resend_webhook(
        raw_body=raw_body, headers=headers, signing_secret=secret
    )

    assert verified.event_id == event_id
    assert verified.payload["type"] == "email.delivered"
    assert raw_body.decode("utf-8") not in repr(verified)
    with pytest.raises(WebhookVerificationError) as caught:
        verify_resend_webhook(
            raw_body=raw_body + b" ", headers=headers, signing_secret=secret
        )
    assert secret not in str(caught.value)
    assert raw_body.decode("utf-8") not in str(caught.value)


def test_twilio_webhook_verification_supports_form_and_json_signatures():
    auth_token = "twilio-primary-auth-token"
    validator = RequestValidator(auth_token)
    form_url = "https://crm.example.com/api/crm/v1/webhooks/twilio"
    form = {
        "MessageSid": "SM123",
        "MessageStatus": "delivered",
        "Body": "private callback body",
    }
    form_signature = validator.compute_signature(form_url, form)

    verified_form = verify_twilio_webhook(
        trusted_public_base_url="https://crm.example.com",
        request_path_query="/api/crm/v1/webhooks/twilio",
        headers={"X-Twilio-Signature": form_signature},
        auth_token=auth_token,
        form_params=form,
    )
    assert verified_form.event_id == "SM123"
    assert verified_form.payload["MessageStatus"] == "delivered"
    assert "private callback body" not in repr(verified_form)

    raw_body = b'{"MessageSid":"SM456","status":"delivered"}'
    body_hash = hashlib.sha256(raw_body).hexdigest()
    json_url = f"{form_url}?bodySHA256={body_hash}"
    json_signature = validator.compute_signature(json_url, {})
    verified_json = verify_twilio_webhook(
        trusted_public_base_url="https://crm.example.com",
        request_path_query=(
            f"/api/crm/v1/webhooks/twilio?bodySHA256={body_hash}"
        ),
        headers={"x-twilio-signature": json_signature},
        auth_token=auth_token,
        raw_body=raw_body,
    )
    assert verified_json.event_id == "SM456"

    with pytest.raises(WebhookVerificationError):
        verify_twilio_webhook(
            trusted_public_base_url="https://crm.example.com",
            request_path_query="/api/crm/v1/webhooks/twilio",
            headers={"x-twilio-signature": "invalid"},
            auth_token=auth_token,
            form_params=form,
        )

    with pytest.raises(WebhookVerificationError):
        verify_twilio_webhook(
            trusted_public_base_url="https://crm.example.com",
            request_path_query="https://attacker.example/webhook",
            headers={"x-twilio-signature": form_signature},
            auth_token=auth_token,
            form_params=form,
        )
