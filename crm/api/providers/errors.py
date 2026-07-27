from __future__ import annotations

from dataclasses import dataclass
from enum import Enum


class ProviderErrorKind(str, Enum):
    INVALID_REQUEST = "invalid_request"
    AUTHENTICATION = "authentication"
    AUTHORIZATION = "authorization"
    CONFLICT = "conflict"
    RATE_LIMITED = "rate_limited"
    QUOTA_EXCEEDED = "quota_exceeded"
    UNAVAILABLE = "unavailable"
    NETWORK = "network"
    TIMEOUT = "timeout"
    INVALID_RESPONSE = "invalid_response"
    UNSUPPORTED = "unsupported"


@dataclass(frozen=True)
class ProviderFailure:
    provider: str
    kind: ProviderErrorKind
    retryable: bool
    delivery_unknown: bool
    idempotency_key: str
    correlation_id: str
    status_code: int | None = None
    provider_code: str | None = None
    retry_after_seconds: float | None = None


class ProviderDispatchError(Exception):
    """Sanitized provider failure that never embeds payloads or credentials."""

    def __init__(self, failure: ProviderFailure):
        self.failure = failure
        super().__init__(f"{failure.provider} dispatch failed: {failure.kind.value}")


class WebhookVerificationError(Exception):
    """A webhook was missing required signing data or failed verification."""

    def __init__(self, provider: str):
        self.provider = provider
        super().__init__(f"{provider} webhook verification failed")


class WebhookPayloadError(Exception):
    """A verified webhook body was not a supported structured payload."""

    def __init__(self, provider: str):
        self.provider = provider
        super().__init__(f"{provider} webhook payload is invalid")
