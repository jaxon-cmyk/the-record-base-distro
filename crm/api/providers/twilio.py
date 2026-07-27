from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from urllib.parse import parse_qsl, quote, urlencode, urlsplit, urlunsplit

import httpx

from .contracts import DispatchResult, MessageChannel, MessageDispatch
from .errors import ProviderDispatchError, ProviderErrorKind, ProviderFailure
from .utils import parse_retry_after, provider_code_from_json, response_json_mapping


@dataclass(frozen=True)
class TwilioSmsConfig:
    account_sid: str
    api_key_sid: str
    api_key_secret: str = field(repr=False)
    from_number: str | None = None
    messaging_service_sid: str | None = None
    status_callback_url: str | None = None
    timeout_seconds: float = 10.0

    def __post_init__(self) -> None:
        if not self.account_sid.strip():
            raise ValueError("Twilio Account SID is required")
        if not self.api_key_sid.strip() or not self.api_key_secret.strip():
            raise ValueError("Twilio API key credentials are required")
        if bool(self.from_number) == bool(self.messaging_service_sid):
            raise ValueError(
                "Configure exactly one Twilio from number or Messaging Service SID"
            )
        if self.status_callback_url is not None:
            parsed = urlsplit(self.status_callback_url)
            if parsed.scheme != "https" or not parsed.hostname:
                raise ValueError("Twilio status callback URL must be an absolute HTTPS URL")
        if self.timeout_seconds <= 0:
            raise ValueError("Twilio timeout must be positive")


class TwilioSmsAdapter:
    provider_name = "twilio"
    supported_channels: frozenset[MessageChannel] = frozenset({"sms"})

    def __init__(
        self,
        config: TwilioSmsConfig,
        *,
        http_client: httpx.AsyncClient | None = None,
    ) -> None:
        self.config = config
        self._http_client = http_client

    @property
    def _send_url(self) -> str:
        account_sid = quote(self.config.account_sid, safe="")
        return (
            "https://api.twilio.com/2010-04-01/Accounts/"
            f"{account_sid}/Messages.json"
        )

    def _status_callback(self, message: MessageDispatch) -> str | None:
        if self.config.status_callback_url is None:
            return None
        parsed = urlsplit(self.config.status_callback_url)
        query = parse_qsl(parsed.query, keep_blank_values=True)
        query.extend(
            [
                ("crm_correlation_id", message.correlation_id),
                ("crm_message_id", message.message_id),
            ]
        )
        return urlunsplit(parsed._replace(query=urlencode(query)))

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

    async def _post(self, form: dict[str, str]) -> httpx.Response:
        request_kwargs = {
            "data": form,
            "auth": (self.config.api_key_sid, self.config.api_key_secret),
            "headers": {"User-Agent": "standalone-crm/0.1"},
        }
        if self._http_client is not None:
            return await self._http_client.post(
                self._send_url,
                timeout=self.config.timeout_seconds,
                **request_kwargs,
            )
        async with httpx.AsyncClient(timeout=self.config.timeout_seconds) as client:
            return await client.post(self._send_url, **request_kwargs)

    async def send(self, message: MessageDispatch) -> DispatchResult:
        if message.channel != "sms":
            raise self._failure(
                message, kind=ProviderErrorKind.UNSUPPORTED, retryable=False
            )

        form = {"To": message.recipient, "Body": message.body}
        if self.config.messaging_service_sid:
            form["MessagingServiceSid"] = self.config.messaging_service_sid
        else:
            form["From"] = self.config.from_number or ""
        status_callback = self._status_callback(message)
        if status_callback is not None:
            form["StatusCallback"] = status_callback

        try:
            response = await self._post(form)
        except (httpx.ConnectError, httpx.ConnectTimeout, httpx.PoolTimeout):
            raise self._failure(
                message, kind=ProviderErrorKind.NETWORK, retryable=True
            ) from None
        except (httpx.ReadTimeout, httpx.WriteTimeout, httpx.TimeoutException):
            # The Message API has no documented idempotency key. Once a request
            # may have reached Twilio, automatic retry could send a duplicate.
            raise self._failure(
                message,
                kind=ProviderErrorKind.TIMEOUT,
                retryable=False,
                delivery_unknown=True,
            ) from None
        except httpx.HTTPError:
            raise self._failure(
                message,
                kind=ProviderErrorKind.NETWORK,
                retryable=False,
                delivery_unknown=True,
            ) from None

        if 200 <= response.status_code < 300:
            payload = response_json_mapping(response)
            provider_message_id = payload.get("sid") if payload is not None else None
            provider_status = payload.get("status") if payload is not None else None
            if not isinstance(provider_message_id, str) or not provider_message_id:
                raise self._failure(
                    message,
                    kind=ProviderErrorKind.INVALID_RESPONSE,
                    retryable=False,
                    delivery_unknown=True,
                    status_code=response.status_code,
                )
            return DispatchResult(
                provider=self.provider_name,
                channel=message.channel,
                provider_message_id=provider_message_id,
                provider_status=(
                    provider_status
                    if isinstance(provider_status, str) and provider_status
                    else "accepted"
                ),
                idempotency_key=message.idempotency_key,
                correlation_id=message.correlation_id,
                accepted_at=datetime.now(timezone.utc),
                provider_idempotency=False,
            )

        provider_code = provider_code_from_json(response, "code")
        retry_after = parse_retry_after(response.headers.get("retry-after"))
        status = response.status_code
        if status == 429:
            raise self._failure(
                message,
                kind=ProviderErrorKind.RATE_LIMITED,
                retryable=True,
                status_code=status,
                provider_code=provider_code,
                retry_after_seconds=retry_after,
            )
        if status in {500, 502, 503, 504}:
            # Twilio's Message API does not expose a request idempotency key.
            # A gateway/server error can therefore be returned after the
            # message was accepted, so automatic retry could duplicate it.
            raise self._failure(
                message,
                kind=ProviderErrorKind.UNAVAILABLE,
                retryable=False,
                delivery_unknown=True,
                status_code=status,
                provider_code=provider_code,
                retry_after_seconds=retry_after,
            )
        if status == 401:
            kind = ProviderErrorKind.AUTHENTICATION
        elif status == 403:
            kind = ProviderErrorKind.AUTHORIZATION
        elif status == 409:
            kind = ProviderErrorKind.CONFLICT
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
