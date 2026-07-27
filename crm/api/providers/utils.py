from __future__ import annotations

import re
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from typing import Any, Mapping

import httpx


_SAFE_PROVIDER_CODE = re.compile(r"^[A-Za-z0-9_.:-]{1,100}$")


def parse_retry_after(value: str | None, *, now: datetime | None = None) -> float | None:
    """Parse Retry-After seconds or an HTTP date without raising."""

    if value is None:
        return None
    candidate = value.strip()
    if not candidate:
        return None
    try:
        seconds = float(candidate)
    except ValueError:
        try:
            retry_at = parsedate_to_datetime(candidate)
        except (TypeError, ValueError, OverflowError):
            return None
        if retry_at.tzinfo is None:
            retry_at = retry_at.replace(tzinfo=timezone.utc)
        reference = now or datetime.now(timezone.utc)
        seconds = (retry_at - reference).total_seconds()
    if seconds < 0:
        return 0.0
    return seconds


def provider_code_from_json(response: httpx.Response, *keys: str) -> str | None:
    """Read only a provider's machine code; never surface its response message."""

    try:
        payload: Any = response.json()
    except (ValueError, TypeError):
        return None
    if not isinstance(payload, Mapping):
        return None
    for key in keys:
        value = payload.get(key)
        if value is None:
            continue
        candidate = str(value)
        if _SAFE_PROVIDER_CODE.fullmatch(candidate):
            return candidate
    return None


def response_json_mapping(response: httpx.Response) -> Mapping[str, Any] | None:
    try:
        payload: Any = response.json()
    except (ValueError, TypeError):
        return None
    return payload if isinstance(payload, Mapping) else None
