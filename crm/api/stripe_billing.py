from __future__ import annotations

import asyncio
import hashlib
import string
from functools import lru_cache
from typing import Any, Mapping

import stripe

from .config import Settings, get_settings


class StripeBillingUnavailable(RuntimeError):
    """Raised when Stripe billing is disabled or a provider request fails safely."""


class StripeWebhookVerificationError(ValueError):
    """Raised when a Stripe webhook cannot be authenticated or decoded."""


def _plain_mapping(value: object) -> dict[str, Any]:
    if hasattr(value, "to_dict_recursive"):
        result = value.to_dict_recursive()  # type: ignore[attr-defined]
    elif hasattr(value, "to_dict"):
        # stripe-python 15.x renamed the public recursive converter.  Keep the
        # compatibility branch above for older supported response objects.
        result = value.to_dict()  # type: ignore[attr-defined]
    elif isinstance(value, Mapping):
        result = dict(value)
    else:
        raise StripeBillingUnavailable("Stripe returned an unsupported response")
    if not isinstance(result, dict):
        raise StripeBillingUnavailable("Stripe returned an unsupported response")
    return result


def integration_identifier(organization_id: str, idempotency_key: str) -> str:
    """Return a retry-stable label ending in eight pseudorandom lowercase letters."""

    digest = hashlib.sha256(f"{organization_id}:{idempotency_key}".encode()).digest()
    suffix = "".join(string.ascii_lowercase[value % 26] for value in digest[:8])
    return f"crm_subscription_{suffix}"


def provider_idempotency_key(
    operation: str, organization_id: str, user_id: str, idempotency_key: str
) -> str:
    digest = hashlib.sha256(
        f"{operation}:{organization_id}:{user_id}:{idempotency_key}".encode()
    ).hexdigest()
    return f"crm_{operation}_{digest}"


class StripeBillingGateway:
    """Narrow Stripe boundary for hosted subscription Billing surfaces."""

    def __init__(self, settings: Settings):
        if not settings.stripe_billing_configured:
            raise StripeBillingUnavailable("CRM Stripe billing is not configured")
        restricted_key = settings.stripe_restricted_key
        webhook_secret = settings.stripe_webhook_secret
        if restricted_key is None or webhook_secret is None:
            raise StripeBillingUnavailable("CRM Stripe billing is not configured")
        self._webhook_secret = webhook_secret.get_secret_value()
        self._client = stripe.StripeClient(
            restricted_key.get_secret_value(),
            stripe_version=settings.stripe_api_version,
            max_network_retries=2,
        )

    async def create_checkout_session(
        self, params: dict[str, Any], *, idempotency_key: str
    ) -> dict[str, Any]:
        try:
            result = await asyncio.to_thread(
                self._client.v1.checkout.sessions.create,
                params,
                {"idempotency_key": idempotency_key},
            )
        except stripe.StripeError as exc:
            raise StripeBillingUnavailable("Stripe Checkout is temporarily unavailable") from exc
        return _plain_mapping(result)

    async def create_portal_session(
        self, params: dict[str, Any], *, idempotency_key: str
    ) -> dict[str, Any]:
        try:
            result = await asyncio.to_thread(
                self._client.v1.billing_portal.sessions.create,
                params,
                {"idempotency_key": idempotency_key},
            )
        except stripe.StripeError as exc:
            raise StripeBillingUnavailable("Stripe Billing Portal is temporarily unavailable") from exc
        return _plain_mapping(result)

    async def retrieve_subscription(self, subscription_id: str) -> dict[str, Any]:
        try:
            result = await asyncio.to_thread(
                self._client.v1.subscriptions.retrieve,
                subscription_id,
                {"expand": ["items.data.price.product"]},
            )
        except stripe.StripeError as exc:
            raise StripeBillingUnavailable("Stripe subscription lookup failed") from exc
        return _plain_mapping(result)

    def construct_event(self, payload: bytes, signature: str) -> dict[str, Any]:
        try:
            event = stripe.Webhook.construct_event(
                payload,
                signature,
                self._webhook_secret,
                tolerance=300,
            )
        except (ValueError, stripe.SignatureVerificationError) as exc:
            raise StripeWebhookVerificationError("Invalid Stripe webhook") from exc
        return _plain_mapping(event)


@lru_cache
def get_stripe_gateway() -> StripeBillingGateway:
    return StripeBillingGateway(get_settings())
