"""Delivery API's documented form-encoded token exchange and safe diagnostics."""

import logging
import re

import requests
from fastapi import HTTPException


logger = logging.getLogger(__name__)

# Never forward provider descriptions: they can contain credentials, codes or HTML.
OAUTH_ERRORS = {
    "invalid_client": "Check that the saved client ID and secret belong to the same Delivery API application.",
    "invalid_grant": "Reconnect Delivery API to obtain a fresh authorization code and refresh token.",
    "invalid_request": "The OAuth request is missing a required parameter or contains an invalid parameter.",
    "invalid_scope": "Check the requested scopes against the permissions approved for the Delivery API application.",
    "unauthorized_client": "The Delivery API application is not authorized to use this OAuth grant.",
    "unsupported_grant_type": "Delivery API did not accept the requested OAuth grant type.",
    "access_denied": "Delivery API denied authorization for this application.",
}


def request_token(url: str, data: dict, environment: str) -> dict:
    try:
        response = requests.post(
            url,
            data=data,
            headers={"Accept": "application/json"},
            timeout=30,
            allow_redirects=False,
        )
    except requests.RequestException:
        raise HTTPException(502, f"Delivery API {environment} OAuth token request could not reach the provider. Try again.") from None

    status = response.status_code
    is_html = "text/html" in response.headers.get("Content-Type", "").lower()
    cloudflare_block = response.headers.get("cf-mitigated", "").lower() == "challenge" or (
        status in {403, 429, 503}
        and is_html
        and "cloudflare" in response.text[:5000].lower()
    )
    if cloudflare_block:
        ray = response.headers.get("cf-ray", "")
        ray = ray if re.fullmatch(r"[a-fA-F0-9]{16,32}(?:-[A-Za-z0-9]{3,10})?", ray) else None
        logger.warning("Delivery API %s OAuth blocked by Cloudflare: HTTP %s, Ray ID %s", environment, status, ray or "unavailable")
        reference = f"; Ray ID {ray}" if ray else ""
        raise HTTPException(502, (
            f"Delivery API blocked this server's OAuth request at Cloudflare (HTTP {status}{reference}). "
            "Delivery API must allow server-to-server access to /oauth/token before the connection can be completed. "
            "This response does not validate the client ID or secret."
        ))

    try:
        payload = response.json()
    except ValueError:
        payload = None

    if status >= 300:
        error = payload.get("error") if isinstance(payload, dict) else None
        guidance = OAUTH_ERRORS.get(error) if isinstance(error, str) else None
        detail = (
            f"Delivery API {environment} OAuth failed ({error}). {guidance}"
            if guidance else f"Delivery API {environment} rejected the OAuth token request (HTTP {status})."
        )
        # A provider 401 is about TRB's client credentials, not the admin's
        # session; passing it through makes the browser refresh/log out.
        raise HTTPException(502 if status < 400 or status == 401 else status, detail)
    access_token = (payload.get("access_token") or payload.get("accessToken")) if isinstance(payload, dict) else None
    if not isinstance(access_token, str) or not access_token:
        raise HTTPException(502, f"Delivery API {environment} returned an invalid OAuth token response.")
    return payload
