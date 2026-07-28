from __future__ import annotations

import base64
import hashlib
import json
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any, Mapping
from urllib.parse import urlencode, urlsplit

from cryptography.fernet import Fernet, InvalidToken
import httpx


GOOGLE_AUTHORIZATION_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_REVOCATION_URL = "https://oauth2.googleapis.com/revoke"
GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo"
GOOGLE_CALENDAR_LIST_URL = (
    "https://www.googleapis.com/calendar/v3/users/me/calendarList"
)
GOOGLE_SCOPES = (
    "openid",
    "email",
    "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
)
REQUIRED_CALENDAR_SCOPES = frozenset({GOOGLE_SCOPES[2]})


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
    ) -> None:
        self.config = config
        self._http_client = http_client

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

    async def _request(self, method: str, url: str, **kwargs: Any) -> httpx.Response:
        kwargs.setdefault("timeout", self.config.timeout_seconds)
        headers = dict(kwargs.pop("headers", {}))
        headers.setdefault("User-Agent", "standalone-crm/0.1")
        kwargs["headers"] = headers
        try:
            if self._http_client is not None:
                return await self._http_client.request(method, url, **kwargs)
            async with httpx.AsyncClient(timeout=self.config.timeout_seconds) as client:
                return await client.request(method, url, **kwargs)
        except httpx.TimeoutException:
            raise GoogleOAuthError("timeout", retryable=True) from None
        except httpx.HTTPError:
            raise GoogleOAuthError("network_error", retryable=True) from None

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
        elif response.status_code in {401, 403}:
            code, retryable = "authorization_failed", False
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

    async def revoke(self, token: str) -> bool:
        response = await self._request(
            "POST", GOOGLE_REVOCATION_URL, data={"token": token}
        )
        if 200 <= response.status_code < 300:
            return True
        # Google returns 400 for an invalid/already inactive token. The desired
        # disconnected state has already been reached in that definitive case.
        if response.status_code == 400:
            return True
        self._raise_for_status(response)
        return False
