from __future__ import annotations

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any, TypeVar

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .config import get_settings
from .google_quota import GoogleQuotaPriority, google_provider_quota_guard
from .models import IntegrationConnection, IntegrationCredential, utc_now
from .providers import (
    REQUIRED_CALENDAR_SCOPES,
    GoogleCalendarOAuthClient,
    GoogleOAuthConfig,
    GoogleOAuthError,
    GoogleTokenSet,
    IntegrationCredentialCipher,
)


T = TypeVar("T")


class GoogleConnectionError(RuntimeError):
    """Sanitized workspace-connection failure safe for API and worker logs."""

    def __init__(self, code: str, *, retryable: bool = False) -> None:
        self.code = code
        self.retryable = retryable
        super().__init__(f"Google Calendar connection failed: {code}")


@dataclass
class GoogleAuthorizedSession:
    client: GoogleCalendarOAuthClient
    cipher: IntegrationCredentialCipher
    connection: IntegrationConnection
    credential: IntegrationCredential
    secret_payload: dict[str, Any]
    tokens: GoogleTokenSet


def as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def google_components() -> tuple[GoogleCalendarOAuthClient, IntegrationCredentialCipher]:
    settings = get_settings()
    if not settings.google_oauth_configured:
        raise GoogleConnectionError("platform_not_configured")
    assert settings.google_client_secret is not None
    assert settings.google_redirect_url is not None
    assert settings.integration_encryption_key is not None
    return (
        GoogleCalendarOAuthClient(
            GoogleOAuthConfig(
                client_id=settings.google_client_id or "",
                client_secret=settings.google_client_secret.get_secret_value(),
                redirect_uri=settings.google_redirect_url,
            ),
            request_guard=google_provider_quota_guard.check_project,
            response_observer=google_provider_quota_guard.observe_response,
        ),
        IntegrationCredentialCipher(
            settings.integration_encryption_key.get_secret_value()
        ),
    )


def google_secret_payload(
    *,
    workspace_id: str,
    tokens: GoogleTokenSet,
    account_email: str | None,
) -> dict[str, Any]:
    return {
        "version": 1,
        "provider": "google",
        "workspace_id": workspace_id,
        "access_token": tokens.access_token,
        "refresh_token": tokens.refresh_token,
        "expires_at": tokens.expires_at.isoformat(),
        "scopes": list(tokens.scopes),
        "token_type": tokens.token_type,
        "account_email": account_email,
    }


def google_tokens_from_secret(
    payload: dict[str, Any], *, workspace_id: str
) -> GoogleTokenSet:
    if (
        payload.get("version") != 1
        or payload.get("provider") != "google"
        or payload.get("workspace_id") != workspace_id
    ):
        raise GoogleConnectionError("credential_binding_invalid")
    access_token = payload.get("access_token")
    refresh_token = payload.get("refresh_token")
    expires_at_value = payload.get("expires_at")
    scopes_value = payload.get("scopes")
    if (
        not isinstance(access_token, str)
        or not access_token
        or not isinstance(refresh_token, str)
        or not refresh_token
        or not isinstance(expires_at_value, str)
        or not isinstance(scopes_value, list)
    ):
        raise GoogleConnectionError("credential_incomplete")
    try:
        expires_at = datetime.fromisoformat(expires_at_value)
    except ValueError:
        raise GoogleConnectionError("credential_expiry_invalid") from None
    scopes = tuple(item for item in scopes_value if isinstance(item, str) and item)
    return GoogleTokenSet(
        access_token=access_token,
        refresh_token=refresh_token,
        expires_at=as_utc(expires_at),
        scopes=scopes,
        token_type=str(payload.get("token_type") or "Bearer"),
    )


async def google_connection(
    db: AsyncSession, workspace_id: str, *, lock: bool = False
) -> IntegrationConnection | None:
    query = select(IntegrationConnection).where(
        IntegrationConnection.workspace_id == workspace_id,
        IntegrationConnection.provider == "google",
        IntegrationConnection.deleted_at.is_(None),
    )
    if lock:
        query = query.with_for_update()
    return await db.scalar(query)


async def google_credential(
    db: AsyncSession, connection: IntegrationConnection
) -> IntegrationCredential | None:
    return await db.scalar(
        select(IntegrationCredential).where(
            IntegrationCredential.workspace_id == connection.workspace_id,
            IntegrationCredential.integration_connection_id == connection.id,
            IntegrationCredential.provider == "google",
        )
    )


async def load_google_session(
    db: AsyncSession,
    workspace_id: str,
    *,
    required_scopes: frozenset[str] = REQUIRED_CALENDAR_SCOPES,
    lock: bool = False,
) -> GoogleAuthorizedSession:
    client, cipher = google_components()
    connection = await google_connection(db, workspace_id, lock=lock)
    if not connection or connection.status not in {"connected", "degraded"}:
        raise GoogleConnectionError("not_connected")
    credential = await google_credential(db, connection)
    if not credential:
        connection.status = "degraded"
        connection.last_error_code = "credential_missing"
        connection.version += 1
        raise GoogleConnectionError("credential_missing")
    try:
        secret_payload = cipher.decrypt_mapping(credential.ciphertext)
        tokens = google_tokens_from_secret(secret_payload, workspace_id=workspace_id)
    except (GoogleConnectionError, ValueError):
        connection.status = "degraded"
        connection.last_error_code = "credential_error"
        connection.version += 1
        raise GoogleConnectionError("credential_error") from None
    if not required_scopes.issubset(tokens.scopes):
        connection.status = "degraded"
        connection.last_error_code = "required_scope_missing"
        connection.version += 1
        raise GoogleConnectionError("required_scope_missing")
    return GoogleAuthorizedSession(
        client=client,
        cipher=cipher,
        connection=connection,
        credential=credential,
        secret_payload=secret_payload,
        tokens=tokens,
    )


def _persist_tokens(session: GoogleAuthorizedSession, tokens: GoogleTokenSet) -> None:
    account_email = session.secret_payload.get("account_email")
    session.credential.ciphertext = session.cipher.encrypt_mapping(
        google_secret_payload(
            workspace_id=session.connection.workspace_id,
            tokens=tokens,
            account_email=account_email if isinstance(account_email, str) else None,
        )
    )
    session.tokens = tokens


async def _refresh_session(session: GoogleAuthorizedSession) -> None:
    refresh_token = session.tokens.refresh_token
    if not refresh_token:
        session.connection.status = "degraded"
        session.connection.last_error_code = "offline_token_missing"
        session.connection.version += 1
        raise GoogleConnectionError("offline_token_missing")
    try:
        tokens = await session.client.refresh(
            refresh_token, scopes=session.tokens.scopes
        )
    except GoogleOAuthError as exc:
        session.connection.status = "degraded"
        session.connection.last_error_code = exc.code
        session.connection.version += 1
        raise
    _persist_tokens(session, tokens)


async def execute_google_operation(
    db: AsyncSession,
    workspace_id: str,
    operation: Callable[[GoogleCalendarOAuthClient, str], Awaitable[T]],
    *,
    required_scopes: frozenset[str] = REQUIRED_CALENDAR_SCOPES,
    lock: bool = False,
) -> tuple[T, GoogleAuthorizedSession]:
    """Run one workspace-bound Google call with refresh and one 401 replay."""

    await google_provider_quota_guard.check_workspace(workspace_id)
    session = await load_google_session(
        db, workspace_id, required_scopes=required_scopes, lock=lock
    )
    refreshed = False
    if session.tokens.expires_at <= utc_now() + timedelta(minutes=1):
        await _refresh_session(session)
        refreshed = True
    try:
        result = await operation(session.client, session.tokens.access_token)
    except GoogleOAuthError as exc:
        if exc.status_code == 401 and not refreshed:
            await _refresh_session(session)
            try:
                result = await operation(session.client, session.tokens.access_token)
            except GoogleOAuthError as replay_exc:
                session.connection.last_error_code = replay_exc.code
                if not replay_exc.retryable:
                    session.connection.status = "degraded"
                session.connection.version += 1
                raise
        else:
            session.connection.last_error_code = exc.code
            if not exc.retryable:
                session.connection.status = "degraded"
            session.connection.version += 1
            raise
    session.connection.status = "connected"
    session.connection.last_health_at = utc_now()
    session.connection.last_error_code = None
    session.connection.version += 1
    return result, session


async def check_google_workspace_quota(
    workspace_id: str,
    *,
    priority: GoogleQuotaPriority = "normal",
) -> None:
    """Guard direct OAuth/health operations that do not use the session helper."""

    await google_provider_quota_guard.check_workspace(
        workspace_id, priority=priority
    )
