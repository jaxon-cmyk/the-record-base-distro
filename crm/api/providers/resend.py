from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone

import httpx

from .contracts import DispatchResult, MessageChannel, MessageDispatch
from .errors import ProviderDispatchError, ProviderErrorKind, ProviderFailure
from .utils import parse_retry_after, provider_code_from_json, response_json_mapping


@dataclass(frozen=True)
class ResendEmailConfig:
    api_key: str = field(repr=False)
    from_address: str
    default_subject: str = "New message"
    timeout_seconds: float = 10.0

    def __post_init__(self) -> None:
        if not self.api_key.strip():
            raise ValueError("Resend API key is required")
        if not self.from_address.strip():
            raise ValueError("Resend from address is required")
        if not self.default_subject.strip():
            raise ValueError("Resend default subject is required")
        if self.timeout_seconds <= 0:
            raise ValueError("Resend timeout must be positive")


class ResendEmailAdapter:
    provider_name = "resend"
    supported_channels: frozenset[MessageChannel] = frozenset({"email"})
    _SEND_URL = "https://api.resend.com/emails"

    def __init__(
        self,
        config: ResendEmailConfig,
        *,
        http_client: httpx.AsyncClient | None = None,
    ) -> None:
        self.config = config
        self._http_client = http_client

    def _failure(
        self,
        message: MessageDispatch,
        *,
        kind: ProviderErrorKind,
        retryable: bool,
        delivery_unknown: bool = False,
        status_code: int | None = None,
        provider_code: str | None = None,
        retry_after_seconds: float | None = None,
    ) -> ProviderDispatchError:
        return ProviderDispatchError(
            ProviderFailure(
                provider=self.provider_name,
                kind=kind,
                retryable=retryable,
                delivery_unknown=delivery_unknown,
                idempotency_key=message.idempotency_key,
                correlation_id=message.correlation_id,
                status_code=status_code,
                provider_code=provider_code,
                retry_after_seconds=retry_after_seconds,
            )
        )

    async def _post(
        self, *, headers: dict[str, str], payload: dict[str, object]
    ) -> httpx.Response:
        if self._http_client is not None:
            return await self._http_client.post(
                self._SEND_URL,
                headers=headers,
                json=payload,
                timeout=self.config.timeout_seconds,
            )
        async with httpx.AsyncClient(timeout=self.config.timeout_seconds) as client:
            return await client.post(self._SEND_URL, headers=headers, json=payload)

    async def send(self, message: MessageDispatch) -> DispatchResult:
        if message.channel != "email":
            raise self._failure(
                message, kind=ProviderErrorKind.UNSUPPORTED, retryable=False
            )

        request_headers = {
            "Authorization": f"Bearer {self.config.api_key}",
            "Idempotency-Key": message.idempotency_key,
            "User-Agent": "standalone-crm/0.1",
            "X-CRM-Correlation-ID": message.correlation_id,
        }
        request_payload: dict[str, object] = {
            "from": self.config.from_address,
            "to": [message.recipient],
            "subject": message.subject or self.config.default_subject,
            "text": message.body,
            "headers": {
                "X-CRM-Correlation-ID": message.correlation_id,
                "X-CRM-Message-ID": message.message_id,
            },
        }

        try:
            response = await self._post(headers=request_headers, payload=request_payload)
        except httpx.TimeoutException:
            # Resend retains idempotency keys for 24 hours, so the same request
            # remains safe to retry even when the first result is ambiguous.
            raise self._failure(
                message,
                kind=ProviderErrorKind.TIMEOUT,
                retryable=True,
                delivery_unknown=True,
            ) from None
        except httpx.HTTPError:
            raise self._failure(
                message,
                kind=ProviderErrorKind.NETWORK,
                retryable=True,
                delivery_unknown=True,
            ) from None

        if 200 <= response.status_code < 300:
            payload = response_json_mapping(response)
            provider_message_id = payload.get("id") if payload is not None else None
            if not isinstance(provider_message_id, str) or not provider_message_id:
                raise self._failure(
                    message,
                    kind=ProviderErrorKind.INVALID_RESPONSE,
                    retryable=True,
                    delivery_unknown=True,
                    status_code=response.status_code,
                )
            return DispatchResult(
                provider=self.provider_name,
                channel=message.channel,
                provider_message_id=provider_message_id,
                provider_status="accepted",
                idempotency_key=message.idempotency_key,
                correlation_id=message.correlation_id,
                accepted_at=datetime.now(timezone.utc),
                provider_idempotency=True,
            )

        provider_code = provider_code_from_json(response, "name", "type", "code")
        retry_after = parse_retry_after(response.headers.get("retry-after"))
        status = response.status_code
        if status == 409:
            retryable = provider_code == "concurrent_idempotent_requests"
            raise self._failure(
                message,
                kind=ProviderErrorKind.CONFLICT,
                retryable=retryable,
                status_code=status,
                provider_code=provider_code,
                retry_after_seconds=retry_after,
            )
        if status == 429:
            quota_error = provider_code in {
                "daily_quota_exceeded",
                "monthly_quota_exceeded",
            }
            raise self._failure(
                message,
                kind=(
                    ProviderErrorKind.QUOTA_EXCEEDED
                    if quota_error
                    else ProviderErrorKind.RATE_LIMITED
                ),
                retryable=not quota_error,
                status_code=status,
                provider_code=provider_code,
                retry_after_seconds=retry_after,
            )
        if status >= 500 or status == 408:
            raise self._failure(
                message,
                kind=ProviderErrorKind.UNAVAILABLE,
                retryable=True,
                status_code=status,
                provider_code=provider_code,
                retry_after_seconds=retry_after,
            )
        if status == 401:
            kind = ProviderErrorKind.AUTHENTICATION
        elif status in {403, 451}:
            kind = ProviderErrorKind.AUTHORIZATION
        else:
            kind = ProviderErrorKind.INVALID_REQUEST
        raise self._failure(
            message,
            kind=kind,
            retryable=False,
            status_code=status,
            provider_code=provider_code,
            retry_after_seconds=retry_after,
        )
