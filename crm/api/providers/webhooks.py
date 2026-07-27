from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Any, Mapping
from urllib.parse import parse_qs, urlsplit, urlunsplit

from svix.webhooks import Webhook, WebhookVerificationError as SvixVerificationError
from twilio.request_validator import RequestValidator

from .errors import WebhookPayloadError, WebhookVerificationError


@dataclass(frozen=True)
class VerifiedWebhook:
    provider: str
    event_id: str | None
    payload: Mapping[str, Any] = field(repr=False)


def _header(headers: Mapping[str, str], name: str) -> str | None:
    wanted = name.lower()
    for key, value in headers.items():
        if key.lower() == wanted:
            return value
    return None


def verify_resend_webhook(
    *,
    raw_body: bytes,
    headers: Mapping[str, str],
    signing_secret: str,
) -> VerifiedWebhook:
    """Verify a Resend/Svix webhook using the unmodified request body."""

    event_id = _header(headers, "svix-id")
    timestamp = _header(headers, "svix-timestamp")
    signature = _header(headers, "svix-signature")
    if not signing_secret or not event_id or not timestamp or not signature:
        raise WebhookVerificationError("resend")
    signed_headers = {
        "svix-id": event_id,
        "svix-timestamp": timestamp,
        "svix-signature": signature,
    }
    try:
        payload = Webhook(signing_secret).verify(raw_body, signed_headers)
    except (SvixVerificationError, ValueError, TypeError):
        raise WebhookVerificationError("resend") from None
    if not isinstance(payload, Mapping):
        raise WebhookPayloadError("resend")
    return VerifiedWebhook(provider="resend", event_id=event_id, payload=payload)


def verify_twilio_webhook(
    *,
    trusted_public_base_url: str,
    request_path_query: str,
    headers: Mapping[str, str],
    auth_token: str,
    form_params: Mapping[str, Any] | None = None,
    raw_body: bytes | None = None,
) -> VerifiedWebhook:
    """Verify an inbound Twilio webhook with the official RequestValidator.

    ``trusted_public_base_url`` is configuration, never a value derived from
    caller-controlled ``Host``, ``Forwarded``, or ``X-Forwarded-*`` headers.
    ``request_path_query`` is the raw path and query received by the ASGI
    server. The helper rejects absolute request targets and constructs the
    exact externally visible URL used by Twilio's signature algorithm. Pass
    form fields for standard messaging callbacks. Pass the untouched body for
    JSON callbacks that include the documented ``bodySHA256`` query parameter.
    """

    signature = _header(headers, "x-twilio-signature")
    base_url = urlsplit(trusted_public_base_url)
    request_target = urlsplit(request_path_query)
    if (
        not auth_token
        or not signature
        or base_url.scheme != "https"
        or not base_url.hostname
        or base_url.username is not None
        or base_url.password is not None
        or base_url.path not in {"", "/"}
        or base_url.query
        or base_url.fragment
        or request_target.scheme
        or request_target.netloc
        or not request_target.path.startswith("/")
        or request_target.fragment
        or (form_params is not None and raw_body is not None)
    ):
        raise WebhookVerificationError("twilio")
    request_url = urlunsplit(
        (
            base_url.scheme,
            base_url.netloc,
            request_target.path,
            request_target.query,
            "",
        )
    )

    validator_input: Mapping[str, Any] | str
    if raw_body is not None:
        if "bodySHA256" not in parse_qs(request_target.query, keep_blank_values=True):
            raise WebhookVerificationError("twilio")
        try:
            raw_text = raw_body.decode("utf-8")
        except UnicodeDecodeError:
            raise WebhookVerificationError("twilio") from None
        validator_input = raw_text
    else:
        validator_input = form_params or {}

    try:
        valid = RequestValidator(auth_token).validate(
            request_url, validator_input, signature
        )
    except (TypeError, ValueError):
        raise WebhookVerificationError("twilio") from None
    if not valid:
        raise WebhookVerificationError("twilio")

    if raw_body is not None:
        try:
            parsed_payload: Any = json.loads(raw_body)
        except (json.JSONDecodeError, UnicodeDecodeError):
            raise WebhookPayloadError("twilio") from None
        if not isinstance(parsed_payload, Mapping):
            raise WebhookPayloadError("twilio")
        payload: Mapping[str, Any] = parsed_payload
    else:
        payload = dict(form_params or {})

    event_id = next(
        (
            str(payload[key])
            for key in ("MessageSid", "SmsSid", "CallSid", "EventSid")
            if payload.get(key)
        ),
        None,
    )
    return VerifiedWebhook(provider="twilio", event_id=event_id, payload=payload)
