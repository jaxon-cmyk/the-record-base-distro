from __future__ import annotations

import base64
import json

import httpx
import pytest

from crm.api.providers import (
    GeminiCredentialCheckConfig,
    ProviderCredentialError,
    ResendCredentialCheckConfig,
    TwilioCredentialCheckConfig,
    check_gemini_credentials,
    check_resend_credentials,
    check_twilio_credentials,
)


ACCOUNT_SID = "AC" + "1" * 32
API_KEY_SID = "SK" + "2" * 32
API_KEY_SECRET = "twilio-secret-" + "3" * 32
SERVICE_SID = "MG" + "4" * 32
GEMINI_KEY = "gemini-private-key-" + "5" * 32
RESEND_KEY = "re_" + "6" * 32


def twilio_config() -> TwilioCredentialCheckConfig:
    return TwilioCredentialCheckConfig(
        account_sid=ACCOUNT_SID,
        api_key_sid=API_KEY_SID,
        api_key_secret=API_KEY_SECRET,
        messaging_service_sid=SERVICE_SID,
    )


def test_credential_config_repr_and_validation_never_expose_secrets():
    twilio = twilio_config()
    gemini = GeminiCredentialCheckConfig(api_key=GEMINI_KEY)
    resend = ResendCredentialCheckConfig(
        api_key=RESEND_KEY, from_address="CRM <crm@example.com>"
    )

    assert API_KEY_SECRET not in repr(twilio)
    assert GEMINI_KEY not in repr(gemini)
    assert RESEND_KEY not in repr(resend)

    invalid_secret = "private-but-short"
    with pytest.raises(ProviderCredentialError) as caught:
        TwilioCredentialCheckConfig(
            account_sid=ACCOUNT_SID,
            api_key_sid=API_KEY_SID,
            api_key_secret=invalid_secret,
            messaging_service_sid=SERVICE_SID,
        )
    assert caught.value.code == "invalid_twilio_api_key_secret"
    assert invalid_secret not in str(caught.value)
    assert invalid_secret not in repr(caught.value)


@pytest.mark.asyncio
async def test_twilio_check_fetches_exact_service_with_api_key_auth():
    captured: list[httpx.Request] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        captured.append(request)
        return httpx.Response(
            200, json={"sid": SERVICE_SID, "account_sid": ACCOUNT_SID}
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        result = await check_twilio_credentials(twilio_config(), http_client=client)

    assert captured[0].method == "GET"
    assert captured[0].url == httpx.URL(
        f"https://messaging.twilio.com/v1/Services/{SERVICE_SID}"
    )
    expected_auth = base64.b64encode(
        f"{API_KEY_SID}:{API_KEY_SECRET}".encode("ascii")
    ).decode("ascii")
    assert captured[0].headers["Authorization"] == f"Basic {expected_auth}"
    assert result.provider == "twilio"
    assert result.external_account_id == ACCOUNT_SID
    assert result.resource_id == SERVICE_SID
    assert result.capabilities == ("messaging_service_read",)


@pytest.mark.asyncio
async def test_twilio_check_rejects_mismatched_identity_without_secret_leakage():
    async def handler(_: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={"sid": SERVICE_SID, "account_sid": "AC" + "9" * 32},
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        with pytest.raises(ProviderCredentialError) as caught:
            await check_twilio_credentials(twilio_config(), http_client=client)

    assert caught.value.code == "twilio_identity_mismatch"
    assert caught.value.retryable is False
    assert API_KEY_SECRET not in str(caught.value)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("status", "code", "retryable"),
    [
        (401, "twilio_authentication_failed", False),
        (403, "twilio_authorization_failed", False),
        (429, "twilio_rate_limited", True),
        (503, "twilio_unavailable", True),
    ],
)
async def test_twilio_check_classifies_provider_failures_safely(
    status: int, code: str, retryable: bool
):
    async def handler(_: httpx.Request) -> httpx.Response:
        return httpx.Response(status, json={"message": API_KEY_SECRET})

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        with pytest.raises(ProviderCredentialError) as caught:
            await check_twilio_credentials(twilio_config(), http_client=client)

    assert caught.value.code == code
    assert caught.value.status_code == status
    assert caught.value.retryable is retryable
    assert API_KEY_SECRET not in str(caught.value)


@pytest.mark.asyncio
async def test_gemini_check_fetches_exact_model_and_requires_generation_capability():
    captured: list[httpx.Request] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        captured.append(request)
        return httpx.Response(
            200,
            json={
                "name": "models/gemini-3.6-flash",
                "supportedGenerationMethods": ["generateContent", "countTokens"],
            },
        )

    config = GeminiCredentialCheckConfig(api_key=GEMINI_KEY)
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        result = await check_gemini_credentials(config, http_client=client)

    assert captured[0].method == "GET"
    assert captured[0].url == httpx.URL(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash"
    )
    assert captured[0].headers["x-goog-api-key"] == GEMINI_KEY
    assert result.provider == "gemini"
    assert result.resource_id == "models/gemini-3.6-flash"
    assert result.capabilities == ("generate_content",)


@pytest.mark.asyncio
async def test_gemini_check_accepts_supported_actions_and_rejects_wrong_model():
    responses = iter(
        [
            httpx.Response(
                200,
                json={
                    "name": "models/gemini-3.6-flash",
                    "supportedActions": ["generateContent"],
                },
            ),
            httpx.Response(
                200,
                json={
                    "name": "models/private-wrong-model",
                    "supportedGenerationMethods": ["generateContent"],
                    "private": GEMINI_KEY,
                },
            ),
        ]
    )

    async def handler(_: httpx.Request) -> httpx.Response:
        return next(responses)

    config = GeminiCredentialCheckConfig(api_key=GEMINI_KEY)
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        assert (await check_gemini_credentials(config, http_client=client)).provider == (
            "gemini"
        )
        with pytest.raises(ProviderCredentialError) as caught:
            await check_gemini_credentials(config, http_client=client)

    assert caught.value.code == "gemini_model_capability_missing"
    assert GEMINI_KEY not in str(caught.value)


@pytest.mark.asyncio
async def test_resend_check_sends_only_explicit_controlled_test_with_idempotency():
    captured: list[httpx.Request] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        captured.append(request)
        return httpx.Response(200, json={"id": "resend-message-id"})

    config = ResendCredentialCheckConfig(
        api_key=RESEND_KEY, from_address="CRM <crm@example.com>"
    )
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        result = await check_resend_credentials(
            config,
            test_recipient="owner@example.com",
            idempotency_key="credential-test/workspace-1/resend-1",
            http_client=client,
        )

    payload = json.loads(captured[0].content)
    assert captured[0].method == "POST"
    assert captured[0].url == httpx.URL("https://api.resend.com/emails")
    assert captured[0].headers["Authorization"] == f"Bearer {RESEND_KEY}"
    assert captured[0].headers["Idempotency-Key"] == (
        "credential-test/workspace-1/resend-1"
    )
    assert payload["from"] == "CRM <crm@example.com>"
    assert payload["to"] == ["owner@example.com"]
    assert payload["subject"] == "CRM integration test"
    assert "controlled message" in payload["text"]
    assert result.provider == "resend"
    assert result.external_account_id == "crm@example.com"
    assert result.resource_id == "resend-message-id"
    assert result.capabilities == ("email_send",)


@pytest.mark.asyncio
async def test_resend_check_translates_adapter_failures_without_provider_body():
    async def handler(_: httpx.Request) -> httpx.Response:
        return httpx.Response(
            403,
            json={"name": "validation_error", "message": RESEND_KEY},
        )

    config = ResendCredentialCheckConfig(
        api_key=RESEND_KEY, from_address="CRM <crm@example.com>"
    )
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        with pytest.raises(ProviderCredentialError) as caught:
            await check_resend_credentials(
                config,
                test_recipient="owner@example.com",
                idempotency_key="credential-test/workspace-1/resend-2",
                http_client=client,
            )

    assert caught.value.code == "resend_authorization"
    assert caught.value.status_code == 403
    assert caught.value.retryable is False
    assert RESEND_KEY not in str(caught.value)


@pytest.mark.asyncio
async def test_resend_check_rejects_invalid_recipient_before_network():
    requests = 0

    async def handler(_: httpx.Request) -> httpx.Response:
        nonlocal requests
        requests += 1
        return httpx.Response(500)

    config = ResendCredentialCheckConfig(
        api_key=RESEND_KEY, from_address="CRM <crm@example.com>"
    )
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        with pytest.raises(ProviderCredentialError) as caught:
            await check_resend_credentials(
                config,
                test_recipient="private invalid recipient",
                idempotency_key="credential-test/workspace-1/resend-3",
                http_client=client,
            )

    assert caught.value.code == "invalid_resend_test_recipient"
    assert "private invalid recipient" not in str(caught.value)
    assert requests == 0
