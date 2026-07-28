from __future__ import annotations

import hashlib
import json
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Annotated, Any
from urllib.parse import parse_qsl, quote, urlencode

import jwt
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import RedirectResponse
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..alpha_services import require_idempotency_key
from ..config import get_settings
from ..database import get_db, set_provider_event_identity
from ..dependencies import CurrentUserDep, WorkspaceContext, require_workspace_permission
from ..models import (
    IntegrationConnection,
    IntegrationCredential,
    IntegrationOAuthState,
    ProviderWebhookEvent,
    new_uuid,
    utc_now,
)
from ..providers import (
    REQUIRED_CALENDAR_SCOPES,
    GoogleCalendarOAuthClient,
    GoogleOAuthConfig,
    GoogleOAuthError,
    GoogleTokenSet,
    IntegrationCredentialCipher,
    WebhookVerificationError,
    pkce_challenge,
    verify_resend_webhook,
    verify_twilio_webhook,
)
from ..schemas import (
    GoogleCalendarSummary,
    GoogleConnectionTestRead,
    IntegrationDisconnectRead,
    IntegrationStatusRead,
    OAuthAuthorizationRead,
)
from ..security import JWT_ALGORITHM, hash_token
from ..services import record_audit


router = APIRouter(tags=["integrations"])

PROVIDERS: dict[str, tuple[str, str]] = {
    "stripe-billing": ("Stripe Billing", "live"),
    "stripe-connect": ("Stripe Connect", "foundation"),
    "twilio": ("Twilio", "foundation"),
    "resend": ("Resend", "foundation"),
    "google": ("Google Workspace", "live"),
    "microsoft": ("Microsoft 365", "setup_only"),
    "meta": ("Meta Business", "setup_only"),
    "gemini": ("Google Gemini", "live"),
    "api": ("Open API", "foundation"),
    "storage": ("S3-compatible storage", "setup_only"),
}


def _account_hint(value: str | None) -> str | None:
    if not value:
        return None
    if len(value) <= 8:
        return "••••"
    return f"{value[:4]}••••{value[-4:]}"


async def _read_limited_body(request: Request, limit: int = 1_000_000) -> bytes:
    content_length = request.headers.get("content-length")
    if content_length:
        try:
            if int(content_length) > limit:
                raise HTTPException(status_code=413, detail="Webhook payload is too large")
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Invalid Content-Length") from exc
    body = bytearray()
    async for chunk in request.stream():
        body.extend(chunk)
        if len(body) > limit:
            raise HTTPException(status_code=413, detail="Webhook payload is too large")
    return bytes(body)


@router.get(
    "/workspaces/{workspace_id}/integrations",
    response_model=list[IntegrationStatusRead],
    summary="Workspace integration readiness and connection state",
)
async def list_integrations(
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("workspace.read"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[IntegrationStatusRead]:
    connections = {
        item.provider: item
        for item in await db.scalars(
            select(IntegrationConnection).where(
                IntegrationConnection.workspace_id == context.workspace.id,
                IntegrationConnection.deleted_at.is_(None),
            )
        )
    }
    readiness = get_settings().provider_platform_readiness
    result: list[IntegrationStatusRead] = []
    for provider, (name, implementation) in PROVIDERS.items():
        connection = connections.get(provider)
        status = connection.status if connection else "not_connected"
        if status not in {
            "not_connected",
            "pending",
            "connected",
            "degraded",
            "disconnected",
        }:
            status = "disconnected"
        # A stored connection row is not proof that an unfinished provider can
        # perform customer-facing work.  Only adapters explicitly promoted to
        # ``live`` may report a green connected state; foundation/setup rows
        # remain degraded even when platform credentials are present.
        if status == "connected" and (
            implementation != "live" or not readiness.get(provider, False)
        ):
            status = "degraded"
        if status == "connected" and provider == "google":
            last_health_at = connection.last_health_at if connection else None
            if (
                last_health_at is None
                or _as_utc(last_health_at) < utc_now() - timedelta(hours=24)
            ):
                status = "degraded"
        result.append(
            IntegrationStatusRead(
                provider=provider,
                name=name,
                implementation=implementation,  # type: ignore[arg-type]
                platform_configured=readiness.get(provider, False),
                connection_status=status,
                external_account_hint=_account_hint(
                    connection.external_account_id if connection else None
                ),
                scopes=connection.scopes if connection else [],
                capabilities=connection.capabilities if connection else {},
                last_health_at=connection.last_health_at if connection else None,
                last_event_at=connection.last_event_at if connection else None,
                last_error_code=connection.last_error_code if connection else None,
            )
        )
    return result


GOOGLE_OAUTH_STATE_TTL = timedelta(minutes=10)
_SAFE_OAUTH_ERROR = re.compile(r"^[A-Za-z0-9_.:-]{1,80}$")


def _as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def _google_components() -> tuple[GoogleCalendarOAuthClient, IntegrationCredentialCipher]:
    settings = get_settings()
    if not settings.google_oauth_configured:
        raise HTTPException(status_code=503, detail="Google Calendar is not configured")
    assert settings.google_client_secret is not None
    assert settings.google_redirect_url is not None
    assert settings.integration_encryption_key is not None
    return (
        GoogleCalendarOAuthClient(
            GoogleOAuthConfig(
                client_id=settings.google_client_id or "",
                client_secret=settings.google_client_secret.get_secret_value(),
                redirect_uri=settings.google_redirect_url,
            )
        ),
        IntegrationCredentialCipher(
            settings.integration_encryption_key.get_secret_value()
        ),
    )


def _google_state_token(
    *, user_id: str, workspace_id: str, state_id: str, expires_at: datetime
) -> str:
    settings = get_settings()
    secret = settings.action_token_secret or settings.refresh_secret
    now = utc_now()
    return jwt.encode(
        {
            "sub": user_id,
            "workspace_id": workspace_id,
            "provider": "google",
            "typ": "integration_oauth",
            "jti": state_id,
            "iat": int(now.timestamp()),
            "nbf": int(now.timestamp()),
            "exp": int(expires_at.timestamp()),
            "iss": "crm-api",
            "aud": "google-oauth",
        },
        secret,
        algorithm=JWT_ALGORITHM,
    )


def _decode_google_state(state: str) -> dict[str, Any]:
    settings = get_settings()
    secret = settings.action_token_secret or settings.refresh_secret
    try:
        payload = jwt.decode(
            state,
            secret,
            algorithms=[JWT_ALGORITHM],
            issuer="crm-api",
            audience="google-oauth",
            options={"require": ["sub", "workspace_id", "jti", "iat", "nbf", "exp"]},
        )
    except jwt.PyJWTError as exc:
        raise HTTPException(status_code=400, detail="Invalid or expired OAuth state") from exc
    if payload.get("provider") != "google" or payload.get("typ") != "integration_oauth":
        raise HTTPException(status_code=400, detail="Invalid or expired OAuth state")
    return payload


def _oauth_redirect(workspace_slug: str, *, status: str, code: str | None = None) -> RedirectResponse:
    query: dict[str, str] = {"provider": "google", "status": status}
    if code and _SAFE_OAUTH_ERROR.fullmatch(code):
        query["code"] = code
    path = f"/crm/app/{quote(workspace_slug, safe='')}/integrations?{urlencode(query)}"
    return RedirectResponse(path, status_code=303)


def _secret_payload(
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


def _tokens_from_secret(payload: dict[str, Any], *, workspace_id: str) -> GoogleTokenSet:
    if (
        payload.get("version") != 1
        or payload.get("provider") != "google"
        or payload.get("workspace_id") != workspace_id
    ):
        raise ValueError("Integration credential binding is invalid")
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
        raise ValueError("Integration credential is incomplete")
    try:
        expires_at = datetime.fromisoformat(expires_at_value)
    except ValueError:
        raise ValueError("Integration credential expiry is invalid") from None
    scopes = tuple(item for item in scopes_value if isinstance(item, str) and item)
    return GoogleTokenSet(
        access_token=access_token,
        refresh_token=refresh_token,
        expires_at=_as_utc(expires_at),
        scopes=scopes,
        token_type=str(payload.get("token_type") or "Bearer"),
    )


def _email_hint(value: object) -> str | None:
    if not isinstance(value, str) or "@" not in value:
        return None
    local, domain = value.rsplit("@", 1)
    if not local or not domain:
        return None
    return f"{local[:2]}•••@{domain}"


async def _google_connection(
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


async def _google_credential(
    db: AsyncSession, connection: IntegrationConnection
) -> IntegrationCredential | None:
    return await db.scalar(
        select(IntegrationCredential).where(
            IntegrationCredential.workspace_id == connection.workspace_id,
            IntegrationCredential.integration_connection_id == connection.id,
            IntegrationCredential.provider == "google",
        )
    )


@router.post(
    "/workspaces/{workspace_id}/integrations/google/authorize",
    response_model=OAuthAuthorizationRead,
    summary="Begin a workspace-bound Google Calendar OAuth flow",
)
async def authorize_google_calendar(
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("calendars.write"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> OAuthAuthorizationRead:
    client, cipher = _google_components()
    now = utc_now()
    expires_at = now + GOOGLE_OAUTH_STATE_TTL
    state_id = new_uuid()
    state = _google_state_token(
        user_id=context.user.id,
        workspace_id=context.workspace.id,
        state_id=state_id,
        expires_at=expires_at,
    )
    code_verifier = secrets.token_urlsafe(64)
    await db.execute(
        update(IntegrationOAuthState)
        .where(
            IntegrationOAuthState.user_id == context.user.id,
            IntegrationOAuthState.workspace_id == context.workspace.id,
            IntegrationOAuthState.provider == "google",
            IntegrationOAuthState.used_at.is_(None),
        )
        .values(used_at=now)
    )
    db.add(
        IntegrationOAuthState(
            id=state_id,
            user_id=context.user.id,
            workspace_id=context.workspace.id,
            provider="google",
            token_hash=hash_token(state),
            code_verifier_ciphertext=cipher.encrypt_text(code_verifier),
            expires_at=expires_at,
        )
    )
    await db.commit()
    return OAuthAuthorizationRead(
        authorization_url=client.authorization_url(
            state=state, code_challenge=pkce_challenge(code_verifier)
        ),
        expires_at=expires_at,
    )


@router.get(
    "/integrations/google/callback",
    summary="Complete Google Calendar OAuth",
    response_class=RedirectResponse,
)
async def google_calendar_callback(
    state: str,
    current: CurrentUserDep,
    db: Annotated[AsyncSession, Depends(get_db)],
    request: Request,
    code: str | None = None,
    error: str | None = None,
) -> RedirectResponse:
    payload = _decode_google_state(state)
    if payload.get("sub") != current.user.id:
        raise HTTPException(status_code=400, detail="Invalid or expired OAuth state")
    workspace_id = payload.get("workspace_id")
    state_id = payload.get("jti")
    if not isinstance(workspace_id, str) or not isinstance(state_id, str):
        raise HTTPException(status_code=400, detail="Invalid or expired OAuth state")
    permission_dependency = require_workspace_permission("calendars.write")
    context = await permission_dependency(workspace_id, current, db)
    oauth_state = await db.scalar(
        select(IntegrationOAuthState)
        .where(
            IntegrationOAuthState.id == state_id,
            IntegrationOAuthState.token_hash == hash_token(state),
            IntegrationOAuthState.user_id == current.user.id,
            IntegrationOAuthState.workspace_id == workspace_id,
            IntegrationOAuthState.provider == "google",
        )
        .with_for_update()
    )
    now = utc_now()
    if (
        not oauth_state
        or oauth_state.used_at is not None
        or _as_utc(oauth_state.expires_at) < now
    ):
        raise HTTPException(status_code=400, detail="Invalid or expired OAuth state")
    oauth_state.used_at = now
    await db.commit()

    if error:
        safe_error = error if _SAFE_OAUTH_ERROR.fullmatch(error) else "provider_denied"
        return _oauth_redirect(context.workspace.slug, status="error", code=safe_error)
    if not code or len(code) > 4_096:
        return _oauth_redirect(context.workspace.slug, status="error", code="missing_code")

    client, cipher = _google_components()
    tokens: GoogleTokenSet | None = None
    try:
        code_verifier = cipher.decrypt_text(oauth_state.code_verifier_ciphertext)
        tokens = await client.exchange_code(code=code, code_verifier=code_verifier)
        if not tokens.refresh_token:
            raise GoogleOAuthError("offline_token_missing", retryable=False)
        if not REQUIRED_CALENDAR_SCOPES.issubset(tokens.scopes):
            raise GoogleOAuthError("required_scope_missing", retryable=False)
        identity = await client.identity(tokens.access_token)
        calendars = await client.list_calendars(tokens.access_token)
    except (GoogleOAuthError, ValueError) as exc:
        error_code = exc.code if isinstance(exc, GoogleOAuthError) else "credential_error"
        if tokens is not None:
            try:
                await client.revoke(tokens.refresh_token or tokens.access_token)
            except GoogleOAuthError:
                error_code = "oauth_cleanup_failed"
        return _oauth_redirect(context.workspace.slug, status="error", code=error_code)

    connection = await _google_connection(db, workspace_id, lock=True)
    if connection is None:
        connection = IntegrationConnection(
            id=new_uuid(),
            workspace_id=workspace_id,
            provider="google",
            status="pending",
            version=1,
        )
        db.add(connection)
        credential = None
    else:
        credential = await _google_credential(db, connection)
    try:
        ciphertext = cipher.encrypt_mapping(
            _secret_payload(
                workspace_id=workspace_id,
                tokens=tokens,
                account_email=identity.email,
            )
        )
    except (TypeError, ValueError):
        try:
            await client.revoke(tokens.refresh_token or tokens.access_token)
        except GoogleOAuthError:
            return _oauth_redirect(
                context.workspace.slug, status="error", code="oauth_cleanup_failed"
            )
        return _oauth_redirect(
            context.workspace.slug, status="error", code="credential_error"
        )
    if credential is None:
        credential = IntegrationCredential(
            id=new_uuid(),
            workspace_id=workspace_id,
            integration_connection_id=connection.id,
            provider="google",
            ciphertext=ciphertext,
            key_version="v1",
        )
        db.add(credential)
    else:
        credential.ciphertext = ciphertext
        credential.key_version = "v1"
    connection.status = "connected"
    connection.external_account_id = identity.subject
    connection.secret_reference = f"dbenc://integration_credentials/{credential.id}"
    connection.scopes = list(tokens.scopes)
    connection.capabilities = {
        "calendar_list_read": True,
        "offline_refresh": True,
        "calendar_count": len(calendars),
    }
    connection.last_health_at = now
    connection.last_error_code = None
    connection.version += 1
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=workspace_id,
        actor_user_id=current.user.id,
        action="integration.google.connected",
        target_type="integration_connection",
        target_id=connection.id,
        after={"provider": "google", "calendar_count": len(calendars)},
        request_id=getattr(request.state, "request_id", None),
    )
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        # The OAuth grant already exists outside our transaction. If an
        # unexpected local constraint prevents persistence, revoke the newly
        # issued token immediately so no untracked provider access remains.
        try:
            await client.revoke(tokens.refresh_token or tokens.access_token)
        except GoogleOAuthError:
            return _oauth_redirect(
                context.workspace.slug,
                status="error",
                code="oauth_cleanup_failed",
            )
        return _oauth_redirect(
            context.workspace.slug, status="error", code="connection_persist_failed"
        )
    return _oauth_redirect(context.workspace.slug, status="connected")


@router.post(
    "/workspaces/{workspace_id}/integrations/google/test",
    response_model=GoogleConnectionTestRead,
    summary="Refresh and test a Google Calendar connection",
)
async def test_google_calendar_connection(
    request: Request,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("calendars.write"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> GoogleConnectionTestRead:
    client, cipher = _google_components()
    connection = await _google_connection(db, context.workspace.id, lock=True)
    if not connection or connection.status == "disconnected":
        raise HTTPException(status_code=409, detail="Google Calendar is not connected")
    credential = await _google_credential(db, connection)
    if not credential:
        connection.status = "degraded"
        connection.last_error_code = "credential_missing"
        await db.commit()
        raise HTTPException(status_code=503, detail="Google Calendar credential is unavailable")
    try:
        secret_payload = cipher.decrypt_mapping(credential.ciphertext)
        tokens = _tokens_from_secret(secret_payload, workspace_id=context.workspace.id)
        if not REQUIRED_CALENDAR_SCOPES.issubset(tokens.scopes):
            raise GoogleOAuthError("required_scope_missing", retryable=False)
        refreshed = False
        if tokens.expires_at <= utc_now() + timedelta(minutes=1):
            assert tokens.refresh_token is not None
            tokens = await client.refresh(tokens.refresh_token, scopes=tokens.scopes)
            refreshed = True
        try:
            calendars = await client.list_calendars(tokens.access_token)
        except GoogleOAuthError as exc:
            if exc.status_code != 401 or refreshed or not tokens.refresh_token:
                raise
            tokens = await client.refresh(tokens.refresh_token, scopes=tokens.scopes)
            calendars = await client.list_calendars(tokens.access_token)
            refreshed = True
        if refreshed:
            credential.ciphertext = cipher.encrypt_mapping(
                _secret_payload(
                    workspace_id=context.workspace.id,
                    tokens=tokens,
                    account_email=secret_payload.get("account_email")
                    if isinstance(secret_payload.get("account_email"), str)
                    else None,
                )
            )
    except (GoogleOAuthError, ValueError) as exc:
        error_code = exc.code if isinstance(exc, GoogleOAuthError) else "credential_error"
        connection.status = "degraded"
        connection.last_error_code = error_code
        connection.version += 1
        await db.commit()
        status_code = 429 if error_code == "rate_limited" else 502
        raise HTTPException(status_code=status_code, detail="Google Calendar test failed") from exc

    checked_at = utc_now()
    connection.status = "connected"
    connection.last_health_at = checked_at
    connection.last_error_code = None
    connection.capabilities = {
        **connection.capabilities,
        "calendar_list_read": True,
        "offline_refresh": True,
        "calendar_count": len(calendars),
    }
    connection.version += 1
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        actor_user_id=context.user.id,
        action="integration.google.health_checked",
        target_type="integration_connection",
        target_id=connection.id,
        after={"provider": "google", "calendar_count": len(calendars)},
        request_id=getattr(request.state, "request_id", None),
    )
    await db.commit()
    return GoogleConnectionTestRead(
        connected=True,
        account_hint=_email_hint(secret_payload.get("account_email")),
        calendars=[
            GoogleCalendarSummary(
                id=item.id,
                summary=item.summary,
                primary=item.primary,
                access_role=item.access_role,
                timezone=item.timezone,
            )
            for item in calendars
        ],
        checked_at=checked_at,
    )


@router.delete(
    "/workspaces/{workspace_id}/integrations/google",
    response_model=IntegrationDisconnectRead,
    summary="Revoke and remove a Google Calendar connection",
)
async def disconnect_google_calendar(
    request: Request,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("calendars.write"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> IntegrationDisconnectRead:
    require_idempotency_key(request)
    client, cipher = _google_components()
    connection = await _google_connection(db, context.workspace.id, lock=True)
    if not connection or connection.status == "disconnected":
        return IntegrationDisconnectRead(provider="google", revoked=False)
    credential = await _google_credential(db, connection)
    revoked = False
    if credential:
        try:
            payload = cipher.decrypt_mapping(credential.ciphertext)
            tokens = _tokens_from_secret(payload, workspace_id=context.workspace.id)
            revoke_token = tokens.refresh_token or tokens.access_token
            revoked = await client.revoke(revoke_token)
        except (GoogleOAuthError, ValueError) as exc:
            error_code = exc.code if isinstance(exc, GoogleOAuthError) else "credential_error"
            connection.status = "degraded"
            connection.last_error_code = error_code
            connection.version += 1
            await db.commit()
            status_code = 429 if error_code == "rate_limited" else 502
            raise HTTPException(
                status_code=status_code,
                detail="Google Calendar could not be safely disconnected",
            ) from exc
        await db.delete(credential)
    connection.status = "disconnected"
    connection.external_account_id = None
    connection.secret_reference = None
    connection.scopes = []
    connection.capabilities = {}
    connection.last_error_code = None
    connection.version += 1
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        actor_user_id=context.user.id,
        action="integration.google.disconnected",
        target_type="integration_connection",
        target_id=connection.id,
        after={"provider": "google", "revoked": revoked},
        request_id=getattr(request.state, "request_id", None),
    )
    await db.commit()
    return IntegrationDisconnectRead(provider="google", revoked=revoked)


async def _store_event(
    db: AsyncSession,
    *,
    provider: str,
    provider_event_id: str,
    event_type: str,
    payload_sha256: str,
    workspace_id: str | None = None,
    external_account_id: str | None = None,
) -> bool:
    if not provider_event_id or len(provider_event_id) > 200:
        raise HTTPException(status_code=400, detail="Invalid provider event identifier")
    await set_provider_event_identity(db, provider_event_id)
    existing = await db.scalar(
        select(ProviderWebhookEvent).where(
            ProviderWebhookEvent.provider == provider,
            ProviderWebhookEvent.provider_event_id == provider_event_id,
        )
    )
    if existing:
        return False
    db.add(
        ProviderWebhookEvent(
            workspace_id=workspace_id,
            provider=provider,
            provider_event_id=provider_event_id,
            external_account_id=external_account_id,
            event_type=event_type[:120],
            payload_sha256=payload_sha256,
            status="accepted",
        )
    )
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        # A uniqueness race is the only integrity failure that represents a
        # duplicate.  Invalid workspace mappings and other constraint failures
        # must never be acknowledged to a provider as successfully recorded.
        await set_provider_event_identity(db, provider_event_id)
        duplicate = await db.scalar(
            select(ProviderWebhookEvent.id).where(
                ProviderWebhookEvent.provider == provider,
                ProviderWebhookEvent.provider_event_id == provider_event_id,
            )
        )
        if duplicate:
            return False
        raise HTTPException(
            status_code=503, detail="Webhook receipt could not be persisted"
        ) from exc
    return True


@router.post("/webhooks/resend", summary="Receive signed Resend events")
async def resend_webhook(
    request: Request, db: Annotated[AsyncSession, Depends(get_db)]
) -> dict[str, bool]:
    settings = get_settings()
    if not settings.resend_webhook_secret:
        raise HTTPException(status_code=503, detail="Resend webhook is not configured")
    raw_body = await _read_limited_body(request)
    try:
        verified = verify_resend_webhook(
            raw_body=raw_body,
            headers=request.headers,
            signing_secret=settings.resend_webhook_secret.get_secret_value(),
        )
    except WebhookVerificationError as exc:
        raise HTTPException(status_code=400, detail="Invalid Resend webhook signature") from exc
    event_type = str(verified.payload.get("type") or "unknown")
    stored = await _store_event(
        db,
        provider="resend",
        provider_event_id=verified.event_id,
        event_type=event_type,
        payload_sha256=hashlib.sha256(raw_body).hexdigest(),
    )
    return {"received": True, "duplicate": not stored}


@router.post("/webhooks/twilio", summary="Receive signed Twilio events")
async def twilio_webhook(
    request: Request, db: Annotated[AsyncSession, Depends(get_db)]
) -> dict[str, bool]:
    settings = get_settings()
    if not settings.twilio_public_base_url or not settings.twilio_webhook_accounts:
        raise HTTPException(status_code=503, detail="Twilio webhook is not configured")
    raw_body = await _read_limited_body(request)
    content_type = request.headers.get("content-type", "").split(";", 1)[0].lower()
    form: dict[str, str] | None = None
    payload: dict[str, Any]
    if content_type == "application/json":
        try:
            decoded = json.loads(raw_body)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Invalid Twilio JSON payload") from exc
        if not isinstance(decoded, dict):
            raise HTTPException(status_code=400, detail="Invalid Twilio JSON payload")
        payload = decoded
    else:
        try:
            form = dict(
                parse_qsl(raw_body.decode("utf-8"), keep_blank_values=True)
            )
        except UnicodeDecodeError as exc:
            raise HTTPException(
                status_code=400, detail="Invalid Twilio form payload"
            ) from exc
        payload = form
    account_sid = str(payload.get("AccountSid") or payload.get("account_sid") or "")
    account = settings.twilio_webhook_accounts.get(account_sid)
    if not account:
        raise HTTPException(status_code=400, detail="Unknown Twilio account")
    path_query = request.url.path + (f"?{request.url.query}" if request.url.query else "")
    try:
        verified = verify_twilio_webhook(
            trusted_public_base_url=settings.twilio_public_base_url,
            request_path_query=path_query,
            headers=request.headers,
            auth_token=account["auth_token"],
            form_params=form,
            raw_body=raw_body if content_type == "application/json" else None,
        )
    except WebhookVerificationError as exc:
        raise HTTPException(status_code=400, detail="Invalid Twilio webhook signature") from exc
    payload_hash = hashlib.sha256(raw_body).hexdigest()
    provider_event_id = hashlib.sha256(
        f"{account_sid}:{verified.event_id}:{payload_hash}".encode("utf-8")
    ).hexdigest()
    event_type = str(
        payload.get("MessageStatus")
        or payload.get("CallStatus")
        or payload.get("EventType")
        or "callback"
    )
    stored = await _store_event(
        db,
        provider="twilio",
        provider_event_id=provider_event_id,
        event_type=event_type,
        payload_sha256=payload_hash,
        workspace_id=account.get("workspace_id"),
        external_account_id=account_sid,
    )
    return {"received": True, "duplicate": not stored}
