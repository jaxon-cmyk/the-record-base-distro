from __future__ import annotations

import base64
import hashlib
import json
import re
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any, Awaitable, Callable, Literal, Mapping, Sequence
from urllib.parse import quote, urlencode, urlsplit

from cryptography.fernet import Fernet, InvalidToken
import httpx


GOOGLE_AUTHORIZATION_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_REVOCATION_URL = "https://oauth2.googleapis.com/revoke"
GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo"
GOOGLE_CALENDAR_LIST_URL = (
    "https://www.googleapis.com/calendar/v3/users/me/calendarList"
)
GOOGLE_FREE_BUSY_URL = "https://www.googleapis.com/calendar/v3/freeBusy"
GOOGLE_CALENDAR_EVENTS_URL = "https://www.googleapis.com/calendar/v3/calendars"
GOOGLE_CALENDAR_LIST_SCOPE = (
    "https://www.googleapis.com/auth/calendar.calendarlist.readonly"
)
GOOGLE_CALENDAR_EVENTS_SCOPE = "https://www.googleapis.com/auth/calendar.events"
GOOGLE_CALENDAR_FREE_BUSY_SCOPE = (
    "https://www.googleapis.com/auth/calendar.freebusy"
)
GOOGLE_SCOPES = (
    "openid",
    "email",
    GOOGLE_CALENDAR_LIST_SCOPE,
    GOOGLE_CALENDAR_EVENTS_SCOPE,
    GOOGLE_CALENDAR_FREE_BUSY_SCOPE,
)
REQUIRED_CALENDAR_SCOPES = frozenset(
    {
        GOOGLE_CALENDAR_LIST_SCOPE,
        GOOGLE_CALENDAR_EVENTS_SCOPE,
        GOOGLE_CALENDAR_FREE_BUSY_SCOPE,
    }
)

_GOOGLE_EVENT_ID = re.compile(r"[0-9a-v]{5,1024}")


def pkce_challenge(verifier: str) -> str:
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")


class GoogleOAuthError(RuntimeError):
    """Sanitized Google failure that never retains tokens or response bodies."""

    def __init__(
        self, code: str, *, retryable: bool, status_code: int | None = None
    ) -> None:
        self.code = code
        self.retryable = retryable
        self.status_code = status_code
        super().__init__(f"Google OAuth failed: {code}")


@dataclass(frozen=True)
class GoogleOAuthConfig:
    client_id: str
    client_secret: str = field(repr=False)
    redirect_uri: str
    timeout_seconds: float = 15.0

    def __post_init__(self) -> None:
        if not self.client_id.strip() or len(self.client_id) > 512:
            raise ValueError("Google OAuth client ID is invalid")
        if not self.client_secret.strip():
            raise ValueError("Google OAuth client secret is required")
        redirect = urlsplit(self.redirect_uri)
        if (
            redirect.scheme not in {"http", "https"}
            or not redirect.hostname
            or redirect.username
            or redirect.password
            or redirect.fragment
        ):
            raise ValueError("Google OAuth redirect URI is invalid")
        if self.timeout_seconds <= 0:
            raise ValueError("Google OAuth timeout must be positive")


@dataclass(frozen=True)
class GoogleTokenSet:
    access_token: str = field(repr=False)
    refresh_token: str | None = field(default=None, repr=False)
    expires_at: datetime = field(
        default_factory=lambda: datetime.now(timezone.utc) + timedelta(minutes=55)
    )
    scopes: tuple[str, ...] = ()
    token_type: str = "Bearer"

    def __post_init__(self) -> None:
        if not self.access_token:
            raise ValueError("Google access token is missing")


@dataclass(frozen=True)
class GoogleIdentity:
    subject: str
    email: str | None = None


@dataclass(frozen=True)
class GoogleCalendarEntry:
    id: str
    summary: str
    primary: bool
    access_role: str
    timezone: str | None


@dataclass(frozen=True)
class GoogleBusyInterval:
    calendar_id: str
    start: datetime
    end: datetime


@dataclass(frozen=True)
class GoogleCalendarBusy:
    calendar_id: str
    intervals: tuple[GoogleBusyInterval, ...]


@dataclass(frozen=True)
class GoogleFreeBusyResult:
    time_min: datetime
    time_max: datetime
    calendars: tuple[GoogleCalendarBusy, ...]

    def intervals_for(self, calendar_id: str) -> tuple[GoogleBusyInterval, ...]:
        for calendar in self.calendars:
            if calendar.calendar_id == calendar_id:
                return calendar.intervals
        return ()


@dataclass(frozen=True)
class GoogleCalendarEvent:
    id: str
    calendar_id: str
    status: str
    html_link: str | None
    start: datetime | None
    end: datetime | None
    timezone: str | None
    etag: str | None
    summary: str | None = field(default=None, repr=False)
    attendee_emails: tuple[str, ...] = field(default=(), repr=False)
    private_extended_properties: Mapping[str, str] = field(
        default_factory=dict, repr=False
    )


def _aware_datetime(value: datetime, *, field_name: str) -> datetime:
    if value.tzinfo is None or value.utcoffset() is None:
        raise ValueError(f"{field_name} must include a timezone")
    return value


def _rfc3339(value: datetime, *, field_name: str) -> str:
    aware = _aware_datetime(value, field_name=field_name)
    rendered = aware.isoformat()
    return rendered[:-6] + "Z" if rendered.endswith("+00:00") else rendered


def _parse_rfc3339(value: Any) -> datetime | None:
    if not isinstance(value, str) or not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is None or parsed.utcoffset() is None:
        return None
    return parsed


def _calendar_id(value: str) -> str:
    if not isinstance(value, str) or not value or value != value.strip():
        raise ValueError("Google calendar ID is invalid")
    if len(value) > 1024 or any(ord(character) < 32 for character in value):
        raise ValueError("Google calendar ID is invalid")
    return value


def _calendar_event(
    payload: Mapping[str, Any], *, calendar_id: str, expected_id: str | None = None
) -> GoogleCalendarEvent:
    event_id = payload.get("id")
    if (
        not isinstance(event_id, str)
        or not event_id
        or len(event_id) > 1024
        or (expected_id is not None and event_id != expected_id)
    ):
        raise GoogleOAuthError("invalid_event_response", retryable=False)

    start_payload = payload.get("start")
    end_payload = payload.get("end")
    start = (
        _parse_rfc3339(start_payload.get("dateTime"))
        if isinstance(start_payload, Mapping)
        else None
    )
    end = (
        _parse_rfc3339(end_payload.get("dateTime"))
        if isinstance(end_payload, Mapping)
        else None
    )
    # Timed events must either contain both valid boundaries or neither (for
    # example, a cancelled event returned with fields omitted).
    if (start is None) != (end is None):
        raise GoogleOAuthError("invalid_event_response", retryable=False)

    timezone_name: str | None = None
    if isinstance(start_payload, Mapping):
        candidate = start_payload.get("timeZone")
        if isinstance(candidate, str) and 0 < len(candidate) <= 100:
            timezone_name = candidate
    if timezone_name is None and isinstance(end_payload, Mapping):
        candidate = end_payload.get("timeZone")
        if isinstance(candidate, str) and 0 < len(candidate) <= 100:
            timezone_name = candidate

    attendee_emails: list[str] = []
    attendees = payload.get("attendees")
    if isinstance(attendees, list):
        for attendee in attendees[:200]:
            if not isinstance(attendee, Mapping):
                continue
            email = attendee.get("email")
            if isinstance(email, str) and 0 < len(email) <= 320:
                attendee_emails.append(email)

    private_properties: dict[str, str] = {}
    extended = payload.get("extendedProperties")
    private = extended.get("private") if isinstance(extended, Mapping) else None
    if isinstance(private, Mapping):
        for key, value in private.items():
            if isinstance(key, str) and isinstance(value, str):
                private_properties[key] = value

    status = payload.get("status")
    html_link = payload.get("htmlLink")
    etag = payload.get("etag")
    summary = payload.get("summary")
    return GoogleCalendarEvent(
        id=event_id,
        calendar_id=calendar_id,
        status=str(status)[:40] if status is not None else "confirmed",
        html_link=(
            html_link
            if isinstance(html_link, str) and 0 < len(html_link) <= 2048
            else None
        ),
        start=start,
        end=end,
        timezone=timezone_name,
        etag=etag if isinstance(etag, str) and len(etag) <= 512 else None,
        summary=(
            summary if isinstance(summary, str) and len(summary) <= 1024 else None
        ),
        attendee_emails=tuple(attendee_emails),
        private_extended_properties=private_properties,
    )


class IntegrationCredentialCipher:
    """Fernet authenticated encryption for CRM-only integration secrets."""

    def __init__(self, key: str):
        try:
            self._fernet = Fernet(key.encode("ascii"))
        except (UnicodeEncodeError, ValueError) as exc:
            raise ValueError("Integration encryption key is invalid") from exc

    def encrypt_mapping(self, payload: Mapping[str, Any]) -> str:
        encoded = json.dumps(
            dict(payload), sort_keys=True, separators=(",", ":"), ensure_ascii=False
        ).encode("utf-8")
        return self._fernet.encrypt(encoded).decode("ascii")

    def decrypt_mapping(self, ciphertext: str) -> dict[str, Any]:
        try:
            decoded = self._fernet.decrypt(ciphertext.encode("ascii"))
            payload = json.loads(decoded)
        except (InvalidToken, UnicodeEncodeError, UnicodeDecodeError, ValueError, TypeError):
            raise ValueError("Integration credential cannot be decrypted") from None
        if not isinstance(payload, dict):
            raise ValueError("Integration credential is invalid")
        return payload

    def encrypt_text(self, value: str) -> str:
        return self._fernet.encrypt(value.encode("utf-8")).decode("ascii")

    def decrypt_text(self, ciphertext: str) -> str:
        try:
            return self._fernet.decrypt(ciphertext.encode("ascii")).decode("utf-8")
        except (InvalidToken, UnicodeEncodeError, UnicodeDecodeError, ValueError):
            raise ValueError("Encrypted integration value cannot be decrypted") from None


class GoogleCalendarOAuthClient:
    def __init__(
        self,
        config: GoogleOAuthConfig,
        *,
        http_client: httpx.AsyncClient | None = None,
        request_guard: Callable[[Literal["normal", "recovery"]], Awaitable[None]]
        | None = None,
        response_observer: Callable[[int], Awaitable[None]] | None = None,
    ) -> None:
        self.config = config
        self._http_client = http_client
        self._request_guard = request_guard
        self._response_observer = response_observer

    def authorization_url(self, *, state: str, code_challenge: str) -> str:
        query = urlencode(
            {
                "client_id": self.config.client_id,
                "redirect_uri": self.config.redirect_uri,
                "response_type": "code",
                "scope": " ".join(GOOGLE_SCOPES),
                "access_type": "offline",
                "include_granted_scopes": "true",
                "prompt": "consent select_account",
                "state": state,
                "code_challenge": code_challenge,
                "code_challenge_method": "S256",
            }
        )
        return f"{GOOGLE_AUTHORIZATION_URL}?{query}"

    async def _request(
        self,
        method: str,
        url: str,
        *,
        quota_priority: Literal["normal", "recovery"] = "normal",
        **kwargs: Any,
    ) -> httpx.Response:
        if self._request_guard is not None:
            await self._request_guard(quota_priority)
        kwargs.setdefault("timeout", self.config.timeout_seconds)
        headers = dict(kwargs.pop("headers", {}))
        headers.setdefault("User-Agent", "standalone-crm/0.1")
        kwargs["headers"] = headers
        try:
            if self._http_client is not None:
                response = await self._http_client.request(method, url, **kwargs)
            else:
                async with httpx.AsyncClient(timeout=self.config.timeout_seconds) as client:
                    response = await client.request(method, url, **kwargs)
        except httpx.TimeoutException:
            raise GoogleOAuthError("timeout", retryable=True) from None
        except httpx.HTTPError:
            raise GoogleOAuthError("network_error", retryable=True) from None
        if self._response_observer is not None and self._is_quota_response(response):
            await self._response_observer(response.status_code)
        return response

    @staticmethod
    def _is_quota_response(response: httpx.Response) -> bool:
        if response.status_code == 429:
            return True
        if response.status_code != 403:
            return False
        try:
            payload = response.json()
        except (TypeError, ValueError):
            return False
        error = payload.get("error") if isinstance(payload, Mapping) else None
        errors = error.get("errors") if isinstance(error, Mapping) else None
        if not isinstance(errors, list):
            return False
        return any(
            isinstance(item, Mapping)
            and item.get("reason")
            in {"rateLimitExceeded", "userRateLimitExceeded", "quotaExceeded"}
            for item in errors
        )

    @staticmethod
    def _mapping(response: httpx.Response) -> Mapping[str, Any]:
        try:
            payload = response.json()
        except (TypeError, ValueError):
            raise GoogleOAuthError(
                "invalid_response", retryable=False, status_code=response.status_code
            ) from None
        if not isinstance(payload, Mapping):
            raise GoogleOAuthError(
                "invalid_response", retryable=False, status_code=response.status_code
            )
        return payload

    @staticmethod
    def _raise_for_status(response: httpx.Response) -> None:
        if 200 <= response.status_code < 300:
            return
        if response.status_code == 429:
            code, retryable = "rate_limited", True
        elif response.status_code in {500, 502, 503, 504}:
            code, retryable = "provider_unavailable", True
        elif response.status_code == 403:
            reasons: set[str] = set()
            try:
                payload = response.json()
                error = payload.get("error") if isinstance(payload, Mapping) else None
                errors = error.get("errors") if isinstance(error, Mapping) else None
                if isinstance(errors, list):
                    for item in errors:
                        reason = item.get("reason") if isinstance(item, Mapping) else None
                        if isinstance(reason, str):
                            reasons.add(reason)
            except (TypeError, ValueError):
                pass
            if reasons.intersection(
                {
                    "rateLimitExceeded",
                    "userRateLimitExceeded",
                    "quotaExceeded",
                    "backendError",
                    "internalError",
                }
            ):
                code, retryable = "rate_limited", True
            else:
                code, retryable = "authorization_failed", False
        elif response.status_code == 401:
            code, retryable = "authorization_failed", False
        elif response.status_code == 404:
            code, retryable = "not_found", False
        elif response.status_code == 409:
            code, retryable = "conflict", False
        else:
            code, retryable = "invalid_request", False
        raise GoogleOAuthError(
            code, retryable=retryable, status_code=response.status_code
        )

    @staticmethod
    def _token_set(
        payload: Mapping[str, Any],
        *,
        fallback_refresh_token: str | None = None,
        fallback_scopes: tuple[str, ...] = (),
    ) -> GoogleTokenSet:
        access_token = payload.get("access_token")
        if not isinstance(access_token, str) or not access_token:
            raise GoogleOAuthError("invalid_token_response", retryable=False)
        refresh_token = payload.get("refresh_token")
        if not isinstance(refresh_token, str) or not refresh_token:
            refresh_token = fallback_refresh_token
        expires_in = payload.get("expires_in")
        try:
            expires_seconds = int(expires_in)
        except (TypeError, ValueError, OverflowError):
            raise GoogleOAuthError("invalid_token_response", retryable=False) from None
        if expires_seconds < 30 or expires_seconds > 86_400:
            raise GoogleOAuthError("invalid_token_response", retryable=False)
        scope_value = payload.get("scope")
        scopes = tuple(
            item for item in str(scope_value or "").split() if item
        )
        if not scopes:
            scopes = fallback_scopes
        token_type = str(payload.get("token_type") or "Bearer")
        return GoogleTokenSet(
            access_token=access_token,
            refresh_token=refresh_token,
            expires_at=datetime.now(timezone.utc) + timedelta(seconds=expires_seconds),
            scopes=scopes,
            token_type=token_type,
        )

    async def exchange_code(self, *, code: str, code_verifier: str) -> GoogleTokenSet:
        response = await self._request(
            "POST",
            GOOGLE_TOKEN_URL,
            quota_priority="recovery",
            data={
                "code": code,
                "client_id": self.config.client_id,
                "client_secret": self.config.client_secret,
                "redirect_uri": self.config.redirect_uri,
                "grant_type": "authorization_code",
                "code_verifier": code_verifier,
            },
        )
        self._raise_for_status(response)
        return self._token_set(self._mapping(response))

    async def refresh(
        self, refresh_token: str, *, scopes: tuple[str, ...] = ()
    ) -> GoogleTokenSet:
        response = await self._request(
            "POST",
            GOOGLE_TOKEN_URL,
            quota_priority="recovery",
            data={
                "refresh_token": refresh_token,
                "client_id": self.config.client_id,
                "client_secret": self.config.client_secret,
                "grant_type": "refresh_token",
            },
        )
        self._raise_for_status(response)
        return self._token_set(
            self._mapping(response),
            fallback_refresh_token=refresh_token,
            fallback_scopes=scopes,
        )

    async def identity(self, access_token: str) -> GoogleIdentity:
        response = await self._request(
            "GET",
            GOOGLE_USERINFO_URL,
            headers={"Authorization": f"Bearer {access_token}"},
        )
        self._raise_for_status(response)
        payload = self._mapping(response)
        subject = payload.get("sub")
        if not isinstance(subject, str) or not subject or len(subject) > 255:
            raise GoogleOAuthError("invalid_identity", retryable=False)
        email = payload.get("email")
        return GoogleIdentity(
            subject=subject,
            email=email if isinstance(email, str) and len(email) <= 320 else None,
        )

    async def list_calendars(
        self, access_token: str, *, max_results: int = 100
    ) -> list[GoogleCalendarEntry]:
        response = await self._request(
            "GET",
            GOOGLE_CALENDAR_LIST_URL,
            headers={"Authorization": f"Bearer {access_token}"},
            params={"maxResults": min(max(max_results, 1), 250)},
        )
        self._raise_for_status(response)
        payload = self._mapping(response)
        items = payload.get("items", [])
        if not isinstance(items, list):
            raise GoogleOAuthError("invalid_calendar_response", retryable=False)
        calendars: list[GoogleCalendarEntry] = []
        for item in items[:250]:
            if not isinstance(item, Mapping):
                continue
            calendar_id = item.get("id")
            if not isinstance(calendar_id, str) or not calendar_id:
                continue
            summary = item.get("summaryOverride") or item.get("summary") or "Calendar"
            access_role = item.get("accessRole") or "reader"
            timezone_name = item.get("timeZone")
            calendars.append(
                GoogleCalendarEntry(
                    id=calendar_id[:1024],
                    summary=str(summary)[:500],
                    primary=item.get("primary") is True,
                    access_role=str(access_role)[:40],
                    timezone=(
                        str(timezone_name)[:100] if timezone_name is not None else None
                    ),
                )
            )
        return calendars

    async def free_busy(
        self,
        access_token: str,
        *,
        calendar_ids: Sequence[str],
        time_min: datetime,
        time_max: datetime,
        timezone_name: str | None = None,
    ) -> GoogleFreeBusyResult:
        if isinstance(calendar_ids, (str, bytes)):
            raise ValueError("Google calendar IDs must be a sequence")
        normalized_ids = tuple(dict.fromkeys(_calendar_id(item) for item in calendar_ids))
        if not normalized_ids or len(normalized_ids) > 50:
            raise ValueError("Google free/busy requires between 1 and 50 calendars")
        _aware_datetime(time_min, field_name="time_min")
        _aware_datetime(time_max, field_name="time_max")
        if time_min >= time_max:
            raise ValueError("Google free/busy time range is invalid")
        if time_max - time_min > timedelta(days=366):
            raise ValueError("Google free/busy time range is too large")
        if timezone_name is not None and (
            not timezone_name.strip()
            or len(timezone_name) > 100
            or any(ord(character) < 32 for character in timezone_name)
        ):
            raise ValueError("Google calendar timezone is invalid")

        request_payload: dict[str, object] = {
            "timeMin": _rfc3339(time_min, field_name="time_min"),
            "timeMax": _rfc3339(time_max, field_name="time_max"),
            "items": [{"id": calendar_id} for calendar_id in normalized_ids],
        }
        if timezone_name is not None:
            request_payload["timeZone"] = timezone_name

        response = await self._request(
            "POST",
            GOOGLE_FREE_BUSY_URL,
            headers={"Authorization": f"Bearer {access_token}"},
            json=request_payload,
        )
        self._raise_for_status(response)
        payload = self._mapping(response)
        calendars_payload = payload.get("calendars")
        if not isinstance(calendars_payload, Mapping):
            raise GoogleOAuthError("invalid_free_busy_response", retryable=False)

        calendars: list[GoogleCalendarBusy] = []
        for calendar_id in normalized_ids:
            calendar_payload = calendars_payload.get(calendar_id)
            if not isinstance(calendar_payload, Mapping):
                raise GoogleOAuthError("invalid_free_busy_response", retryable=False)
            errors = calendar_payload.get("errors")
            if isinstance(errors, list) and errors:
                reasons = {
                    item.get("reason")
                    for item in errors
                    if isinstance(item, Mapping)
                    and isinstance(item.get("reason"), str)
                }
                retryable = bool(
                    reasons.intersection(
                        {
                            "rateLimitExceeded",
                            "userRateLimitExceeded",
                            "backendError",
                            "internalError",
                        }
                    )
                )
                # Provider details are deliberately not copied into the error.
                raise GoogleOAuthError(
                    "calendar_unavailable" if retryable else "calendar_mapping_invalid",
                    retryable=retryable,
                )
            busy_payload = calendar_payload.get("busy", [])
            if not isinstance(busy_payload, list):
                raise GoogleOAuthError("invalid_free_busy_response", retryable=False)
            intervals: list[GoogleBusyInterval] = []
            for interval_payload in busy_payload:
                if not isinstance(interval_payload, Mapping):
                    raise GoogleOAuthError(
                        "invalid_free_busy_response", retryable=False
                    )
                start = _parse_rfc3339(interval_payload.get("start"))
                end = _parse_rfc3339(interval_payload.get("end"))
                if start is None or end is None or start >= end:
                    raise GoogleOAuthError(
                        "invalid_free_busy_response", retryable=False
                    )
                intervals.append(
                    GoogleBusyInterval(
                        calendar_id=calendar_id,
                        start=start,
                        end=end,
                    )
                )
            calendars.append(
                GoogleCalendarBusy(
                    calendar_id=calendar_id,
                    intervals=tuple(intervals),
                )
            )
        return GoogleFreeBusyResult(
            time_min=time_min,
            time_max=time_max,
            calendars=tuple(calendars),
        )

    async def insert_event(
        self,
        access_token: str,
        *,
        calendar_id: str,
        event_id: str,
        summary: str,
        start: datetime,
        end: datetime,
        timezone_name: str,
        attendee_emails: Sequence[str] = (),
        description: str | None = None,
        send_updates: Literal["all", "externalOnly", "none"] = "all",
        extended_properties: Mapping[str, str] | None = None,
    ) -> GoogleCalendarEvent:
        normalized_calendar_id = _calendar_id(calendar_id)
        if not isinstance(event_id, str) or _GOOGLE_EVENT_ID.fullmatch(event_id) is None:
            raise ValueError("Google event ID is invalid")
        if not isinstance(summary, str) or not summary.strip() or len(summary) > 1024:
            raise ValueError("Google event summary is invalid")
        _aware_datetime(start, field_name="start")
        _aware_datetime(end, field_name="end")
        if start >= end:
            raise ValueError("Google event time range is invalid")
        if (
            not isinstance(timezone_name, str)
            or not timezone_name.strip()
            or len(timezone_name) > 100
            or any(ord(character) < 32 for character in timezone_name)
        ):
            raise ValueError("Google event timezone is invalid")
        if description is not None and (
            not isinstance(description, str) or len(description) > 8192
        ):
            raise ValueError("Google event description is invalid")
        if send_updates not in {"all", "externalOnly", "none"}:
            raise ValueError("Google event send_updates is invalid")

        if isinstance(attendee_emails, (str, bytes)):
            raise ValueError("Google event attendees must be a sequence")
        normalized_attendees: list[str] = []
        seen_attendees: set[str] = set()
        for email in attendee_emails:
            if (
                not isinstance(email, str)
                or email != email.strip()
                or len(email) > 320
                or "@" not in email
                or any(ord(character) < 32 for character in email)
            ):
                raise ValueError("Google event attendee is invalid")
            key = email.casefold()
            if key not in seen_attendees:
                normalized_attendees.append(email)
                seen_attendees.add(key)
        if len(normalized_attendees) > 200:
            raise ValueError("Google event has too many attendees")

        private_properties: dict[str, str] = {}
        if extended_properties is not None:
            if not isinstance(extended_properties, Mapping) or len(extended_properties) > 20:
                raise ValueError("Google event extended properties are invalid")
            for key, value in extended_properties.items():
                if (
                    not isinstance(key, str)
                    or not key
                    or len(key) > 256
                    or not isinstance(value, str)
                    or len(value) > 2048
                ):
                    raise ValueError("Google event extended properties are invalid")
                private_properties[key] = value

        request_payload: dict[str, object] = {
            "id": event_id,
            "summary": summary,
            "transparency": "opaque",
            "start": {
                "dateTime": _rfc3339(start, field_name="start"),
                "timeZone": timezone_name,
            },
            "end": {
                "dateTime": _rfc3339(end, field_name="end"),
                "timeZone": timezone_name,
            },
        }
        if description is not None:
            request_payload["description"] = description
        if normalized_attendees:
            request_payload["attendees"] = [
                {"email": email, "responseStatus": "needsAction"}
                for email in normalized_attendees
            ]
        if private_properties:
            request_payload["extendedProperties"] = {"private": private_properties}

        url = (
            f"{GOOGLE_CALENDAR_EVENTS_URL}/"
            f"{quote(normalized_calendar_id, safe='')}/events"
        )
        response = await self._request(
            "POST",
            url,
            headers={"Authorization": f"Bearer {access_token}"},
            params={"sendUpdates": send_updates},
            json=request_payload,
        )
        self._raise_for_status(response)
        return _calendar_event(
            self._mapping(response),
            calendar_id=normalized_calendar_id,
            expected_id=event_id,
        )

    async def get_event(
        self,
        access_token: str,
        *,
        calendar_id: str,
        event_id: str,
    ) -> GoogleCalendarEvent:
        normalized_calendar_id = _calendar_id(calendar_id)
        if not isinstance(event_id, str) or _GOOGLE_EVENT_ID.fullmatch(event_id) is None:
            raise ValueError("Google event ID is invalid")
        url = (
            f"{GOOGLE_CALENDAR_EVENTS_URL}/"
            f"{quote(normalized_calendar_id, safe='')}/events/"
            f"{quote(event_id, safe='')}"
        )
        response = await self._request(
            "GET",
            url,
            quota_priority="recovery",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        self._raise_for_status(response)
        return _calendar_event(
            self._mapping(response),
            calendar_id=normalized_calendar_id,
            expected_id=event_id,
        )

    async def revoke(self, token: str) -> bool:
        response = await self._request(
            "POST",
            GOOGLE_REVOCATION_URL,
            quota_priority="recovery",
            data={"token": token},
        )
        if 200 <= response.status_code < 300:
            return True
        # Google returns 400 for an invalid/already inactive token. The desired
        # disconnected state has already been reached in that definitive case.
        if response.status_code == 400:
            return True
        self._raise_for_status(response)
        return False
