from __future__ import annotations

import hashlib
import math
import re
from dataclasses import dataclass, field
from email.utils import parseaddr
from typing import Literal
from urllib.parse import quote

import httpx
from email_validator import EmailNotValidError, validate_email

from .contracts import MessageDispatch
from .errors import ProviderDispatchError
from .resend import ResendEmailAdapter, ResendEmailConfig


TWILIO_MESSAGING_SERVICE_URL = "https://messaging.twilio.com/v1/Services"
GEMINI_MODELS_URL = "https://generativelanguage.googleapis.com/v1beta/models"

_ACCOUNT_SID = re.compile(r"AC[0-9a-fA-F]{32}")
_API_KEY_SID = re.compile(r"SK[0-9a-fA-F]{32}")
_MESSAGING_SERVICE_SID = re.compile(r"MG[0-9a-fA-F]{32}")
_GEMINI_MODEL = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,99}")
_SAFE_ERROR_CODE = re.compile(r"[a-z][a-z0-9_]{0,79}")


class ProviderCredentialError(RuntimeError):
    """Sanitized connection-test failure that never retains credential values."""

    def __init__(
        self,
        code: str,
        *,
        status_code: int | None = None,
        retryable: bool,
    ) -> None:
        safe_code = code if _SAFE_ERROR_CODE.fullmatch(code) else "credential_check_failed"
        self.code = safe_code
        self.status_code = status_code
        self.retryable = retryable
        super().__init__(f"Provider credential check failed: {safe_code}")


def _valid_secret(value: object, *, minimum: int, maximum: int) -> bool:
    return bool(
        isinstance(value, str)
        and minimum <= len(value) <= maximum
        and value == value.strip()
        and all(32 < ord(character) < 127 for character in value)
    )


def _valid_timeout(value: object) -> bool:
    return bool(
        not isinstance(value, bool)
        and isinstance(value, (int, float))
        and math.isfinite(value)
        and 0 < value <= 120
    )


def _email_address(value: object, *, allow_display_name: bool) -> str | None:
    if (
        not isinstance(value, str)
        or not value
        or value != value.strip()
        or len(value) > (512 if allow_display_name else 320)
        or "\r" in value
        or "\n" in value
    ):
        return None
    address = value
    if allow_display_name:
        _, address = parseaddr(value, strict=True)
    try:
        validated = validate_email(address, check_deliverability=False)
    except EmailNotValidError:
        return None
    return validated.normalized


@dataclass(frozen=True)
class TwilioCredentialCheckConfig:
    account_sid: str
    api_key_sid: str
    api_key_secret: str = field(repr=False)
    messaging_service_sid: str
    timeout_seconds: float = 10.0

    def __post_init__(self) -> None:
        if not isinstance(self.account_sid, str) or not _ACCOUNT_SID.fullmatch(
            self.account_sid
        ):
            raise ProviderCredentialError(
                "invalid_twilio_account_sid", retryable=False
            )
        if not isinstance(self.api_key_sid, str) or not _API_KEY_SID.fullmatch(
            self.api_key_sid
        ):
            raise ProviderCredentialError("invalid_twilio_api_key_sid", retryable=False)
        if not _valid_secret(self.api_key_secret, minimum=32, maximum=256):
            raise ProviderCredentialError(
                "invalid_twilio_api_key_secret", retryable=False
            )
        if not isinstance(
            self.messaging_service_sid, str
        ) or not _MESSAGING_SERVICE_SID.fullmatch(self.messaging_service_sid):
            raise ProviderCredentialError(
                "invalid_twilio_messaging_service_sid", retryable=False
            )
        if not _valid_timeout(self.timeout_seconds):
            raise ProviderCredentialError("invalid_twilio_timeout", retryable=False)


@dataclass(frozen=True)
class GeminiCredentialCheckConfig:
    api_key: str = field(repr=False)
    model: str = "gemini-3.6-flash"
    timeout_seconds: float = 15.0

    def __post_init__(self) -> None:
        if not _valid_secret(self.api_key, minimum=20, maximum=512):
            raise ProviderCredentialError("invalid_gemini_api_key", retryable=False)
        if not isinstance(self.model, str) or not _GEMINI_MODEL.fullmatch(self.model):
            raise ProviderCredentialError("invalid_gemini_model", retryable=False)
        if not _valid_timeout(self.timeout_seconds):
            raise ProviderCredentialError("invalid_gemini_timeout", retryable=False)


@dataclass(frozen=True)
class ResendCredentialCheckConfig:
    api_key: str = field(repr=False)
    from_address: str
    timeout_seconds: float = 10.0

    def __post_init__(self) -> None:
        if (
            not _valid_secret(self.api_key, minimum=20, maximum=512)
            or not self.api_key.startswith("re_")
        ):
            raise ProviderCredentialError("invalid_resend_api_key", retryable=False)
        if _email_address(self.from_address, allow_display_name=True) is None:
            raise ProviderCredentialError("invalid_resend_from_address", retryable=False)
        if not _valid_timeout(self.timeout_seconds):
            raise ProviderCredentialError("invalid_resend_timeout", retryable=False)


@dataclass(frozen=True)
class ProviderCredentialCheckResult:
    provider: Literal["twilio", "gemini", "resend"]
    external_account_id: str
    resource_id: str
    capabilities: tuple[str, ...]


async def _request(
    method: str,
    url: str,
    *,
    http_client: httpx.AsyncClient | None,
    timeout_seconds: float,
    **kwargs: object,
) -> httpx.Response:
    try:
        if http_client is not None:
            return await http_client.request(
                method, url, timeout=timeout_seconds, **kwargs
            )
        async with httpx.AsyncClient(timeout=timeout_seconds) as client:
            return await client.request(method, url, **kwargs)
    except httpx.TimeoutException:
        raise ProviderCredentialError("provider_timeout", retryable=True) from None
    except httpx.HTTPError:
        raise ProviderCredentialError("provider_network_error", retryable=True) from None


def _http_failure(provider: str, status_code: int) -> ProviderCredentialError:
    if status_code == 401:
        code, retryable = f"{provider}_authentication_failed", False
    elif status_code == 403:
        code, retryable = f"{provider}_authorization_failed", False
    elif status_code == 404:
        code, retryable = f"{provider}_resource_not_found", False
    elif status_code == 429:
        code, retryable = f"{provider}_rate_limited", True
    elif status_code >= 500:
        code, retryable = f"{provider}_unavailable", True
    else:
        code, retryable = f"{provider}_invalid_request", False
    return ProviderCredentialError(
        code, status_code=status_code, retryable=retryable
    )


async def check_twilio_credentials(
    config: TwilioCredentialCheckConfig,
    *,
    http_client: httpx.AsyncClient | None = None,
) -> ProviderCredentialCheckResult:
    service_sid = quote(config.messaging_service_sid, safe="")
    response = await _request(
        "GET",
        f"{TWILIO_MESSAGING_SERVICE_URL}/{service_sid}",
        http_client=http_client,
        timeout_seconds=config.timeout_seconds,
        auth=(config.api_key_sid, config.api_key_secret),
        headers={"User-Agent": "standalone-crm/0.1"},
    )
    if not 200 <= response.status_code < 300:
        raise _http_failure("twilio", response.status_code)
    try:
        payload = response.json()
    except (TypeError, ValueError):
        raise ProviderCredentialError(
            "twilio_invalid_response", status_code=response.status_code, retryable=False
        ) from None
    if (
        not isinstance(payload, dict)
        or payload.get("sid") != config.messaging_service_sid
        or payload.get("account_sid") != config.account_sid
    ):
        raise ProviderCredentialError(
            "twilio_identity_mismatch",
            status_code=response.status_code,
            retryable=False,
        )
    return ProviderCredentialCheckResult(
        provider="twilio",
        external_account_id=config.account_sid,
        resource_id=config.messaging_service_sid,
        capabilities=("messaging_service_read",),
    )


async def check_gemini_credentials(
    config: GeminiCredentialCheckConfig,
    *,
    http_client: httpx.AsyncClient | None = None,
) -> ProviderCredentialCheckResult:
    model = quote(config.model, safe="-._")
    response = await _request(
        "GET",
        f"{GEMINI_MODELS_URL}/{model}",
        http_client=http_client,
        timeout_seconds=config.timeout_seconds,
        headers={
            "x-goog-api-key": config.api_key,
            "User-Agent": "standalone-crm/0.1",
        },
    )
    if not 200 <= response.status_code < 300:
        raise _http_failure("gemini", response.status_code)
    try:
        payload = response.json()
    except (TypeError, ValueError):
        raise ProviderCredentialError(
            "gemini_invalid_response", status_code=response.status_code, retryable=False
        ) from None
    methods: object = None
    if isinstance(payload, dict):
        methods = payload.get("supportedGenerationMethods")
        if methods is None:
            methods = payload.get("supportedActions")
    if (
        not isinstance(payload, dict)
        or payload.get("name") != f"models/{config.model}"
        or not isinstance(methods, list)
        or "generateContent" not in methods
    ):
        raise ProviderCredentialError(
            "gemini_model_capability_missing",
            status_code=response.status_code,
            retryable=False,
        )
    return ProviderCredentialCheckResult(
        provider="gemini",
        external_account_id=config.model,
        resource_id=f"models/{config.model}",
        capabilities=("generate_content",),
    )


async def check_resend_credentials(
    config: ResendCredentialCheckConfig,
    *,
    test_recipient: str,
    idempotency_key: str,
    http_client: httpx.AsyncClient | None = None,
    adapter: ResendEmailAdapter | None = None,
) -> ProviderCredentialCheckResult:
    normalized_recipient = _email_address(
        test_recipient, allow_display_name=False
    )
    if normalized_recipient is None:
        raise ProviderCredentialError("invalid_resend_test_recipient", retryable=False)
    if (
        not isinstance(idempotency_key, str)
        or not 1 <= len(idempotency_key) <= 256
        or idempotency_key != idempotency_key.strip()
        or any(ord(character) < 32 or ord(character) > 126 for character in idempotency_key)
    ):
        raise ProviderCredentialError("invalid_resend_idempotency_key", retryable=False)
    if adapter is not None and http_client is not None:
        raise ProviderCredentialError("ambiguous_resend_test_client", retryable=False)
    selected_adapter = adapter or ResendEmailAdapter(
        ResendEmailConfig(
            api_key=config.api_key,
            from_address=config.from_address,
            default_subject="CRM integration test",
            timeout_seconds=config.timeout_seconds,
        ),
        http_client=http_client,
    )
    identifier = hashlib.sha256(idempotency_key.encode("utf-8")).hexdigest()[:32]
    message = MessageDispatch(
        message_id=f"credential-test-{identifier}",
        conversation_id=f"credential-test-{identifier}",
        contact_id=f"credential-test-{identifier}",
        channel="email",
        recipient=normalized_recipient,
        body=(
            "This controlled message confirms that your CRM Resend credentials "
            "can send email."
        ),
        provider_mode="resend",
        idempotency_key=idempotency_key,
        correlation_id=f"credential-test/{identifier}",
        subject="CRM integration test",
    )
    try:
        dispatch = await selected_adapter.send(message)
    except ProviderDispatchError as exc:
        failure = exc.failure
        raise ProviderCredentialError(
            f"resend_{failure.kind.value}",
            status_code=failure.status_code,
            retryable=failure.retryable,
        ) from None
    if (
        dispatch.provider != "resend"
        or dispatch.channel != "email"
        or not dispatch.provider_message_id
    ):
        raise ProviderCredentialError("resend_invalid_response", retryable=False)
    return ProviderCredentialCheckResult(
        provider="resend",
        external_account_id=_email_address(
            config.from_address, allow_display_name=True
        )
        or "configured-sender",
        resource_id=dispatch.provider_message_id,
        capabilities=("email_send",),
    )
