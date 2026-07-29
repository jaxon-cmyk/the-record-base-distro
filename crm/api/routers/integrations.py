from __future__ import annotations

import asyncio
import hashlib
import json
import re
import secrets
import time
from dataclasses import dataclass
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
from ..calendar_orchestration import scheduling_worker_available
from ..config import get_settings
from ..database import get_db, set_provider_event_identity
from ..dependencies import (
    INTEGRATION_CREDENTIALS_WRITE_PERMISSION,
    CurrentUserDep,
    WorkspaceContext,
    require_workspace_permission,
)
from ..google_calendar_service import (
    GoogleConnectionError,
    check_google_workspace_quota,
    google_components as _service_google_components,
    google_connection as _google_connection,
    google_credential as _google_credential,
    google_secret_payload as _secret_payload,
    google_tokens_from_secret as _tokens_from_secret,
)
from ..models import (
    Calendar,
    IdempotencyRecord,
    IntegrationConnection,
    IntegrationCredential,
    IntegrationOAuthState,
    ProviderWebhookEvent,
    new_uuid,
    utc_now,
)
from ..integration_credentials import (
    BYO_CREDENTIAL_PROVIDERS,
    IntegrationCredentialError,
    IntegrationCredentialVault,
)
from ..integration_quota import (
    CredentialQuotaError,
    credential_provider_quota_guard,
)
from ..providers import (
    GeminiCredentialCheckConfig,
    REQUIRED_CALENDAR_SCOPES,
    GoogleCalendarOAuthClient,
    GoogleOAuthError,
    GoogleTokenSet,
    IntegrationCredentialCipher,
    ProviderCredentialCheckResult,
    ProviderCredentialError,
    ResendCredentialCheckConfig,
    TwilioCredentialCheckConfig,
    WebhookVerificationError,
    check_gemini_credentials,
    check_resend_credentials,
    check_twilio_credentials,
    pkce_challenge,
    verify_resend_webhook,
    verify_twilio_webhook,
)
from ..schemas import (
    GoogleCalendarSummary,
    GoogleConnectionTestRead,
    GeminiCredentialWrite,
    IntegrationDisconnectRead,
    IntegrationCredentialConfigurationRead,
    IntegrationCredentialFieldRead,
    IntegrationCredentialTestRequest,
    IntegrationCredentialWrite,
    IntegrationStatusRead,
    OAuthAuthorizationRead,
    ResendCredentialWrite,
    TwilioCredentialWrite,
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

_PUBLIC_CAPABILITIES: dict[str, frozenset[str]] = {
    "google": frozenset(
        {
            "calendar_list_read",
            "freebusy_read",
            "event_write",
            "scheduling_worker",
            "event_sync",
            "watch_active",
            "offline_refresh",
            "calendar_count",
        }
    ),
    "twilio": frozenset(
        {
            "messaging",
            "credential_source",
            "messaging_service_read",
            "outbound_sms_adapter",
            "inbound_sms",
            "voice",
        }
    ),
    "resend": frozenset(
        {
            "email",
            "credential_source",
            "controlled_send_verified",
            "outbound_email_adapter",
            "delivery_webhooks",
            "inbound_email",
        }
    ),
    "gemini": frozenset(
        {
            "credential_source",
            "generate_content",
            "sales_agent",
            "model",
        }
    ),
}

_CREDENTIAL_PROVIDER_DETAILS: dict[str, dict[str, Any]] = {
    "twilio": {
        "name": "Twilio",
        "verification_mode": "read_only",
        "requires_test_recipient": False,
        "fields": [
            ("account_sid", "Account SID", "text", True, "AC…", "The workspace or subaccount Account SID."),
            ("api_key_sid", "API Key SID", "text", True, "SK…", "Use a dedicated restricted production API key."),
            ("api_key_secret", "API Key secret", "password", True, "Paste once", "Used only by the CRM server for Twilio REST requests."),
            ("messaging_service_sid", "Messaging Service SID", "text", True, "MG…", "A purpose-specific Messaging Service for this workspace."),
        ],
    },
    "resend": {
        "name": "Resend",
        "verification_mode": "controlled_send",
        "requires_test_recipient": True,
        "fields": [
            ("api_key", "Sending API key", "password", True, "re_…", "Create a domain-restricted Sending access key."),
            ("from_address", "Verified From address", "text", True, "Sales <sales@example.com>", "Must use a domain already verified in Resend."),
            ("test_recipient", "Test recipient", "email", True, "you@example.com", "Not stored. Verify & encrypt sends exactly one controlled test email."),
        ],
    },
    "gemini": {
        "name": "Google Gemini",
        "verification_mode": "read_only",
        "requires_test_recipient": False,
        "fields": [
            ("api_key", "Gemini API key", "password", True, "Paste once", "Use a key dedicated and restricted to this CRM workspace."),
            ("model", "Approved model", "text", True, "gemini-3.6-flash", "The CRM verifies that the model supports generateContent."),
        ],
    },
}


def _public_capabilities(provider: str, capabilities: object) -> dict[str, Any]:
    if not isinstance(capabilities, dict):
        return {}
    allowed = _PUBLIC_CAPABILITIES.get(provider, frozenset())
    return {key: value for key, value in capabilities.items() if key in allowed}


async def _set_google_calendar_statuses(
    db: AsyncSession,
    *,
    workspace_id: str,
    connection_id: str,
    default_status: str,
    writable_calendar_ids: set[str] | None = None,
) -> None:
    calendars = list(
        await db.scalars(
            select(Calendar).where(
                Calendar.workspace_id == workspace_id,
                Calendar.integration_connection_id == connection_id,
                Calendar.provider == "google",
                Calendar.deleted_at.is_(None),
            )
        )
    )
    for calendar in calendars:
        next_status = (
            "ready"
            if writable_calendar_ids is not None
            and calendar.provider_calendar_id in writable_calendar_ids
            else default_status
        )
        if calendar.provider_status != next_status:
            calendar.provider_status = next_status
            calendar.version += 1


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
    settings = get_settings()
    readiness = settings.provider_platform_readiness
    google_worker_ready = await scheduling_worker_available()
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
        internal_capabilities = connection.capabilities if connection else {}
        credential_key_version = internal_capabilities.get(
            "_credential_key_version"
        )
        workspace_byo_selected = bool(
            provider in BYO_CREDENTIAL_PROVIDERS
            and connection
            and connection.secret_reference
            and (
                internal_capabilities.get("credential_source") == "workspace_byo"
                or connection.secret_reference.startswith(
                    "dbenc://integration_credentials/"
                )
            )
        )
        workspace_credential_ready = bool(
            workspace_byo_selected
            and isinstance(credential_key_version, str)
            and credential_key_version in settings.workspace_credential_encryption_keys
        )
        # Once a workspace has selected BYO credentials, never silently fall
        # back to a platform key when that encrypted row becomes unreadable.
        platform_configured = (
            workspace_credential_ready
            if workspace_byo_selected
            else bool(readiness.get(provider, False))
        )
        if status == "connected" and (
            implementation != "live" or not platform_configured
        ):
            status = "degraded"
        if status == "connected" and provider == "google":
            last_health_at = connection.last_health_at if connection else None
            if (
                last_health_at is None
                or _as_utc(last_health_at) < utc_now() - timedelta(hours=24)
                or not google_worker_ready
            ):
                status = "degraded"
        capabilities = _public_capabilities(provider, internal_capabilities)
        if provider == "google":
            capabilities["scheduling_worker"] = google_worker_ready
        result.append(
            IntegrationStatusRead(
                provider=provider,
                name=name,
                implementation=implementation,  # type: ignore[arg-type]
                platform_configured=platform_configured,
                connection_status=status,
                external_account_hint=_account_hint(
                    connection.external_account_id if connection else None
                ),
                scopes=connection.scopes if connection else [],
                capabilities=capabilities,
                last_health_at=connection.last_health_at if connection else None,
                last_event_at=connection.last_event_at if connection else None,
                last_error_code=(
                    "credential_key_unavailable"
                    if workspace_byo_selected and not workspace_credential_ready
                    else connection.last_error_code if connection else None
                ),
            )
        )
    return result


def _credential_provider(provider: str) -> str:
    if provider not in BYO_CREDENTIAL_PROVIDERS:
        raise HTTPException(
            status_code=404, detail="Workspace credential provider not found"
        )
    return provider


async def _limit_credential_provider_check(
    *,
    workspace_id: str,
    user_id: str,
    provider: str,
    recipient: str | None = None,
) -> None:
    """Apply global, workspace, user, and recipient caps before provider I/O."""

    try:
        await credential_provider_quota_guard.check(
            provider=provider,
            workspace_id=workspace_id,
            user_id=user_id,
            recipient=recipient,
        )
    except CredentialQuotaError as exc:
        status_code = 503 if exc.code == "quota_guard_unavailable" else 429
        detail = (
            "Integration credential protection is temporarily unavailable"
            if status_code == 503
            else "Too many integration credential checks; try again later"
        )
        raise HTTPException(
            status_code=status_code,
            detail=detail,
            headers={"Retry-After": str(exc.retry_after_seconds)},
        ) from exc


def _credential_vault() -> IntegrationCredentialVault:
    try:
        return IntegrationCredentialVault.from_settings()
    except (IntegrationCredentialError, ValueError) as exc:
        raise HTTPException(
            status_code=503, detail="Workspace credential vault is not configured"
        ) from exc


async def _credential_connection(
    db: AsyncSession, *, workspace_id: str, provider: str, lock: bool = False
) -> IntegrationConnection | None:
    query = select(IntegrationConnection).where(
        IntegrationConnection.workspace_id == workspace_id,
        IntegrationConnection.provider == provider,
        IntegrationConnection.deleted_at.is_(None),
    )
    if lock:
        query = query.with_for_update()
    return await db.scalar(query)


async def _credential_row(
    db: AsyncSession,
    *,
    workspace_id: str,
    connection_id: str,
    provider: str,
    lock: bool = False,
) -> IntegrationCredential | None:
    query = select(IntegrationCredential).where(
        IntegrationCredential.workspace_id == workspace_id,
        IntegrationCredential.integration_connection_id == connection_id,
        IntegrationCredential.provider == provider,
    )
    if lock:
        query = query.with_for_update()
    return await db.scalar(query)


@dataclass(frozen=True)
class _CredentialState:
    connection_id: str | None
    connection_version: int | None
    credential_id: str | None
    credential_key_version: str | None
    credential_ciphertext: str | None


def _credential_state(
    connection: IntegrationConnection | None,
    credential: IntegrationCredential | None,
) -> _CredentialState:
    return _CredentialState(
        connection_id=connection.id if connection else None,
        connection_version=connection.version if connection else None,
        credential_id=credential.id if credential else None,
        credential_key_version=credential.key_version if credential else None,
        credential_ciphertext=credential.ciphertext if credential else None,
    )


async def _read_credential_state(
    db: AsyncSession, *, workspace_id: str, provider: str, lock: bool = False
) -> tuple[
    IntegrationConnection | None,
    IntegrationCredential | None,
    _CredentialState,
]:
    connection = await _credential_connection(
        db, workspace_id=workspace_id, provider=provider, lock=lock
    )
    credential = (
        await _credential_row(
            db,
            workspace_id=workspace_id,
            connection_id=connection.id,
            provider=provider,
            lock=lock,
        )
        if connection
        else None
    )
    return connection, credential, _credential_state(connection, credential)


async def _lock_matching_credential_state(
    db: AsyncSession,
    *,
    workspace_id: str,
    provider: str,
    expected: _CredentialState,
    action: str,
) -> tuple[IntegrationConnection | None, IntegrationCredential | None]:
    connection, credential, current = await _read_credential_state(
        db, workspace_id=workspace_id, provider=provider, lock=True
    )
    if current != expected:
        raise HTTPException(
            status_code=409,
            detail=f"The integration changed while credentials were being {action}",
        )
    return connection, credential


def _credential_request_hash(payload: dict[str, Any]) -> str:
    encoded = json.dumps(
        payload,
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=True,
    ).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def _provider_credential_idempotency_key(
    *, operation: str, workspace_id: str, user_id: str, provider: str, key: str
) -> str:
    digest = hashlib.sha256(
        f"{operation}:{workspace_id}:{user_id}:{provider}:{key}".encode("utf-8")
    ).hexdigest()
    return f"crm_credential_{operation}_{digest}"


_CREDENTIAL_IDEMPOTENCY_PENDING = 202
_CREDENTIAL_IDEMPOTENCY_PENDING_TTL = timedelta(minutes=2)
_CREDENTIAL_IDEMPOTENCY_WAIT_SECONDS = 20.0
_credential_idempotency_events: dict[str, asyncio.Event] = {}
_credential_idempotency_events_lock = asyncio.Lock()


@dataclass(frozen=True)
class _CredentialIdempotencyClaim:
    reservation_id: str | None = None
    replay: IntegrationCredentialConfigurationRead | None = None


async def _register_credential_idempotency_event(reservation_id: str) -> None:
    async with _credential_idempotency_events_lock:
        _credential_idempotency_events.setdefault(reservation_id, asyncio.Event())


async def _notify_credential_idempotency_event(reservation_id: str) -> None:
    async with _credential_idempotency_events_lock:
        event = _credential_idempotency_events.pop(reservation_id, None)
    if event is not None:
        event.set()


async def _wait_for_credential_idempotency_event(
    reservation_id: str, *, timeout: float
) -> bool:
    async with _credential_idempotency_events_lock:
        event = _credential_idempotency_events.get(reservation_id)
    if event is None:
        return False
    try:
        await asyncio.wait_for(event.wait(), timeout=timeout)
    except TimeoutError:
        return False
    return True


async def _claim_credential_idempotency(
    db: AsyncSession,
    *,
    user_id: str,
    workspace_id: str,
    method: str,
    path: str,
    key: str,
    request_hash: str,
) -> _CredentialIdempotencyClaim:
    """Reserve one provider side effect before releasing the DB connection.

    A committed pending row closes the race where two API processes could both
    reach a provider before either had stored a completed idempotency record.
    Followers wait briefly for the owner and then replay its sanitized result.
    """

    deadline = time.monotonic() + _CREDENTIAL_IDEMPOTENCY_WAIT_SECONDS
    while True:
        existing = await db.scalar(
            select(IdempotencyRecord).where(
                IdempotencyRecord.user_id == user_id,
                IdempotencyRecord.workspace_id == workspace_id,
                IdempotencyRecord.method == method,
                IdempotencyRecord.path == path,
                IdempotencyRecord.idempotency_key == key,
            )
        )
        if existing is None:
            pending = IdempotencyRecord(
                user_id=user_id,
                workspace_id=workspace_id,
                method=method,
                path=path,
                idempotency_key=key,
                request_hash=request_hash,
                response_status=_CREDENTIAL_IDEMPOTENCY_PENDING,
                response_body=None,
                expires_at=utc_now() + _CREDENTIAL_IDEMPOTENCY_PENDING_TTL,
            )
            db.add(pending)
            try:
                await db.flush()
                reservation_id = pending.id
                await db.commit()
                await _register_credential_idempotency_event(reservation_id)
                return _CredentialIdempotencyClaim(
                    reservation_id=reservation_id
                )
            except IntegrityError:
                # Another API process won the unique-key race. Read and replay
                # its reservation instead of performing a duplicate provider call.
                await db.rollback()
                continue

        if existing.request_hash != request_hash:
            raise HTTPException(
                status_code=409, detail="Idempotency-Key payload conflict"
            )
        if existing.response_status == 200 and isinstance(
            existing.response_body, dict
        ):
            return _CredentialIdempotencyClaim(
                replay=IntegrationCredentialConfigurationRead.model_validate(
                    existing.response_body
                )
            )

        expires_at = _as_utc(existing.expires_at)
        if expires_at <= utc_now():
            expired_reservation_id = existing.id
            await db.delete(existing)
            try:
                await db.commit()
                await _notify_credential_idempotency_event(
                    expired_reservation_id
                )
            except IntegrityError:
                await db.rollback()
            continue
        if existing.response_status != _CREDENTIAL_IDEMPOTENCY_PENDING:
            raise HTTPException(
                status_code=409, detail="Idempotent response is unavailable"
            )
        if time.monotonic() >= deadline:
            await db.rollback()
            raise HTTPException(
                status_code=409,
                detail="This integration credential operation is still in progress",
                headers={"Retry-After": "2"},
            )
        # End the read transaction so the owner can finish even in single-
        # connection development/test databases. Same-process requests wait on
        # an event; requests owned by another API process poll the committed row.
        pending_reservation_id = existing.id
        await db.rollback()
        remaining = max(0.0, deadline - time.monotonic())
        if not await _wait_for_credential_idempotency_event(
            pending_reservation_id, timeout=min(remaining, 0.5)
        ):
            await asyncio.sleep(0.05)


async def _complete_credential_idempotency(
    db: AsyncSession,
    *,
    reservation_id: str,
    request_hash: str,
    response: IntegrationCredentialConfigurationRead,
) -> None:
    reservation = await db.scalar(
        select(IdempotencyRecord)
        .where(IdempotencyRecord.id == reservation_id)
        .with_for_update()
    )
    if (
        reservation is None
        or reservation.request_hash != request_hash
        or reservation.response_status != _CREDENTIAL_IDEMPOTENCY_PENDING
    ):
        raise HTTPException(
            status_code=409, detail="Credential operation reservation was lost"
        )
    reservation.response_status = 200
    reservation.response_body = response.model_dump(mode="json")
    reservation.expires_at = utc_now() + timedelta(days=1)


async def _abandon_credential_idempotency(
    db: AsyncSession,
    *,
    reservation_id: str,
    request_hash: str,
    preserve_transaction: bool = False,
) -> None:
    """Remove only this request's pending claim so a safe retry can proceed."""

    if not preserve_transaction:
        await db.rollback()
    reservation = await db.scalar(
        select(IdempotencyRecord)
        .where(IdempotencyRecord.id == reservation_id)
        .with_for_update()
    )
    if (
        reservation is not None
        and reservation.request_hash == request_hash
        and reservation.response_status == _CREDENTIAL_IDEMPOTENCY_PENDING
    ):
        await db.delete(reservation)
    if not preserve_transaction:
        await db.commit()
        await _notify_credential_idempotency_event(reservation_id)


def _credential_fields(provider: str) -> list[IntegrationCredentialFieldRead]:
    details = _CREDENTIAL_PROVIDER_DETAILS[provider]
    return [
        IntegrationCredentialFieldRead(
            name=name,
            label=label,
            input_type=input_type,
            required=required,
            placeholder=placeholder,
            help=help_text,
        )
        for name, label, input_type, required, placeholder, help_text in details["fields"]
    ]


async def _credential_configuration(
    db: AsyncSession, *, workspace_id: str, provider: str
) -> IntegrationCredentialConfigurationRead:
    details = _CREDENTIAL_PROVIDER_DETAILS[provider]
    connection = await _credential_connection(
        db, workspace_id=workspace_id, provider=provider
    )
    credential = (
        await _credential_row(
            db,
            workspace_id=workspace_id,
            connection_id=connection.id,
            provider=provider,
        )
        if connection
        else None
    )
    configured = bool(credential and connection and connection.secret_reference)
    status = connection.status if connection else "not_connected"
    effective_error_code = connection.last_error_code if connection else None
    if status not in {
        "not_connected",
        "pending",
        "connected",
        "degraded",
        "disconnected",
    }:
        status = "degraded"
    if configured and credential and connection:
        try:
            vault = IntegrationCredentialVault.from_settings()
            vault.decrypt(
                credential,
                workspace_id=workspace_id,
                connection_id=connection.id,
                provider=provider,
            )
        except IntegrationCredentialError as exc:
            status = "degraded"
            effective_error_code = exc.code
    configured_fields: list[str] = []
    allowed_fields = {
        field.name for field in _credential_fields(provider) if field.name != "test_recipient"
    }
    if configured and connection:
        raw_fields = connection.capabilities.get("_configured_fields")
        if isinstance(raw_fields, list):
            configured_fields = sorted(
                {
                    field
                    for field in raw_fields
                    if isinstance(field, str) and field in allowed_fields
                }
            )
        if not configured_fields:
            configured_fields = sorted(allowed_fields)
    return IntegrationCredentialConfigurationRead(
        provider=provider,  # type: ignore[arg-type]
        name=details["name"],
        configured=configured,
        connection_status=status,  # type: ignore[arg-type]
        account_hint=_account_hint(
            connection.external_account_id if connection else None
        ),
        configured_fields=configured_fields,
        verification_mode=details["verification_mode"],
        requires_test_recipient=bool(details["requires_test_recipient"]),
        fields=_credential_fields(provider),
        last_health_at=connection.last_health_at if connection else None,
        last_error_code=effective_error_code,
    )


def _safe_secret(value: str, *, code: str) -> str:
    if (
        not value
        or value != value.strip()
        or len(value) > 512
        or any(ord(character) <= 32 or ord(character) >= 127 for character in value)
    ):
        raise ProviderCredentialError(code, retryable=False)
    return value


def _submitted_credentials(
    payload: IntegrationCredentialWrite,
) -> tuple[dict[str, str], str | None]:
    if isinstance(payload, TwilioCredentialWrite):
        credentials = {
            "account_sid": payload.account_sid,
            "api_key_sid": payload.api_key_sid,
            "api_key_secret": _safe_secret(
                payload.api_key_secret.get_secret_value(),
                code="invalid_twilio_api_key_secret",
            ),
            "messaging_service_sid": payload.messaging_service_sid,
        }
        return credentials, None
    if isinstance(payload, ResendCredentialWrite):
        credentials = {
            "api_key": _safe_secret(
                payload.api_key.get_secret_value(), code="invalid_resend_api_key"
            ),
            "from_address": payload.from_address,
        }
        return credentials, str(payload.test_recipient)
    if isinstance(payload, GeminiCredentialWrite):
        return {
            "api_key": _safe_secret(
                payload.api_key.get_secret_value(), code="invalid_gemini_api_key"
            ),
            "model": payload.model,
        }, None
    raise ProviderCredentialError("provider_not_supported", retryable=False)


async def _verify_submitted_credentials(
    *,
    provider: str,
    credentials: dict[str, str],
    idempotency_key: str,
    test_recipient: str | None = None,
) -> ProviderCredentialCheckResult:
    if provider == "twilio":
        return await check_twilio_credentials(
            TwilioCredentialCheckConfig(
                account_sid=credentials["account_sid"],
                api_key_sid=credentials["api_key_sid"],
                api_key_secret=credentials["api_key_secret"],
                messaging_service_sid=credentials["messaging_service_sid"],
            )
        )
    if provider == "resend":
        if not test_recipient:
            raise ProviderCredentialError(
                "resend_test_recipient_required", retryable=False
            )
        return await check_resend_credentials(
            ResendCredentialCheckConfig(
                api_key=credentials["api_key"],
                from_address=credentials["from_address"],
            ),
            test_recipient=test_recipient,
            idempotency_key=idempotency_key,
        )
    if provider == "gemini":
        return await check_gemini_credentials(
            GeminiCredentialCheckConfig(
                api_key=credentials["api_key"], model=credentials["model"]
            )
        )
    raise ProviderCredentialError("provider_not_supported", retryable=False)


def _credential_capabilities(
    provider: str,
    result: ProviderCredentialCheckResult,
    configured_fields: list[str],
) -> dict[str, Any]:
    common: dict[str, Any] = {
        "credential_source": "workspace_byo",
        "_configured_fields": configured_fields,
    }
    if provider == "twilio":
        return {
            **common,
            "messaging_service_read": "messaging_service_read" in result.capabilities,
            "outbound_sms_adapter": True,
            "inbound_sms": False,
            "voice": False,
        }
    if provider == "resend":
        return {
            **common,
            "controlled_send_verified": True,
            "outbound_email_adapter": True,
            "delivery_webhooks": False,
            "inbound_email": False,
        }
    return {
        **common,
        "generate_content": "generate_content" in result.capabilities,
        "sales_agent": True,
        "model": result.external_account_id,
    }


def _raise_credential_check_error(
    provider: str, exc: ProviderCredentialError
) -> None:
    if exc.code.endswith("rate_limited"):
        status_code = 429
    elif exc.retryable:
        status_code = 502
    else:
        status_code = 422
    name = _CREDENTIAL_PROVIDER_DETAILS[provider]["name"]
    raise HTTPException(
        status_code=status_code,
        detail=f"{name} credential verification failed ({exc.code})",
    ) from exc


def _record_credential_failure(
    db: AsyncSession,
    *,
    organization_id: str,
    workspace_id: str,
    user_id: str,
    provider: str,
    action: str,
    error_code: str,
    retryable: bool,
    request: Request,
    connection_id: str | None = None,
) -> None:
    """Audit a sanitized failure without retaining submitted secret material."""

    record_audit(
        db,
        organization_id=organization_id,
        workspace_id=workspace_id,
        actor_user_id=user_id,
        action=f"integration.{provider}.{action}",
        target_type="integration_connection" if connection_id else "integration_provider",
        target_id=connection_id or provider,
        after={
            "provider": provider,
            "error_code": error_code,
            "retryable": retryable,
        },
        request_id=getattr(request.state, "request_id", None),
    )


@router.get(
    "/workspaces/{workspace_id}/integrations/{provider}/credentials",
    response_model=IntegrationCredentialConfigurationRead,
    summary="Read a write-only workspace credential configuration",
)
async def get_workspace_integration_credentials(
    provider: str,
    context: Annotated[
        WorkspaceContext,
        Depends(
            require_workspace_permission(
                INTEGRATION_CREDENTIALS_WRITE_PERMISSION,
                enforce_write_entitlement=False,
            )
        ),
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> IntegrationCredentialConfigurationRead:
    selected = _credential_provider(provider)
    _credential_vault()
    return await _credential_configuration(
        db, workspace_id=context.workspace.id, provider=selected
    )


@router.put(
    "/workspaces/{workspace_id}/integrations/{provider}/credentials",
    response_model=IntegrationCredentialConfigurationRead,
    summary="Verify and encrypt workspace provider credentials",
)
async def put_workspace_integration_credentials(
    provider: str,
    payload: IntegrationCredentialWrite,
    request: Request,
    context: Annotated[
        WorkspaceContext,
        Depends(require_workspace_permission(INTEGRATION_CREDENTIALS_WRITE_PERMISSION)),
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> IntegrationCredentialConfigurationRead:
    selected = _credential_provider(provider)
    if payload.provider != selected:
        raise HTTPException(status_code=422, detail="Credential provider does not match path")
    key = require_idempotency_key(request)
    vault = _credential_vault()
    workspace_id = context.workspace.id
    organization_id = context.organization.id
    user_id = context.user.id
    path = request.url.path
    try:
        credentials, test_recipient = _submitted_credentials(payload)
    except ProviderCredentialError as exc:
        _raise_credential_check_error(selected, exc)
    request_hash = _credential_request_hash(
        {
            "provider": selected,
            "credentials": credentials,
            "test_recipient": test_recipient,
        }
    )
    claim = await _claim_credential_idempotency(
        db,
        user_id=user_id,
        workspace_id=workspace_id,
        method="PUT",
        path=path,
        key=key,
        request_hash=request_hash,
    )
    if claim.replay is not None:
        return claim.replay
    if claim.reservation_id is None:
        raise HTTPException(status_code=409, detail="Credential operation reservation failed")
    reservation_released = False
    try:
        _, _, expected_state = await _read_credential_state(
            db, workspace_id=workspace_id, provider=selected
        )
        # Release the dependency's read transaction and pool connection before
        # a potentially slow provider request. Session RLS identity is restored
        # by the database session hook when the next transaction begins.
        await db.rollback()
        await _limit_credential_provider_check(
            workspace_id=workspace_id,
            user_id=user_id,
            provider=selected,
            recipient=test_recipient,
        )
        provider_key = _provider_credential_idempotency_key(
            operation="save",
            workspace_id=workspace_id,
            user_id=user_id,
            provider=selected,
            key=key,
        )
        try:
            result = await _verify_submitted_credentials(
                provider=selected,
                credentials=credentials,
                idempotency_key=provider_key,
                test_recipient=test_recipient,
            )
        except ProviderCredentialError as exc:
            if exc.code.endswith("rate_limited"):
                await credential_provider_quota_guard.observe_provider_rate_limit(
                    selected, workspace_id=workspace_id
                )
            _record_credential_failure(
                db,
                organization_id=organization_id,
                workspace_id=workspace_id,
                user_id=user_id,
                provider=selected,
                action="credentials_verification_failed",
                error_code=exc.code,
                retryable=exc.retryable,
                request=request,
            )
            await _abandon_credential_idempotency(
                db,
                reservation_id=claim.reservation_id,
                request_hash=request_hash,
                preserve_transaction=True,
            )
            await db.commit()
            await _notify_credential_idempotency_event(claim.reservation_id)
            reservation_released = True
            _raise_credential_check_error(selected, exc)

        connection, credential = await _lock_matching_credential_state(
            db,
            workspace_id=workspace_id,
            provider=selected,
            expected=expected_state,
            action="saved",
        )
        if connection is None:
            connection = IntegrationConnection(
                id=new_uuid(),
                workspace_id=workspace_id,
                provider=selected,
                status="pending",
                version=1,
            )
            db.add(connection)
        encrypted = vault.encrypt(
            workspace_id=workspace_id,
            connection_id=connection.id,
            provider=selected,
            credentials=credentials,
        )
        if credential is None:
            credential = IntegrationCredential(
                id=new_uuid(),
                workspace_id=workspace_id,
                integration_connection_id=connection.id,
                provider=selected,
                ciphertext=encrypted.ciphertext,
                key_version=encrypted.key_version,
            )
            db.add(credential)
        else:
            credential.ciphertext = encrypted.ciphertext
            credential.key_version = encrypted.key_version
        now = utc_now()
        configured_fields = sorted(credentials)
        connection.status = "connected"
        connection.external_account_id = result.external_account_id
        connection.secret_reference = f"dbenc://integration_credentials/{credential.id}"
        connection.scopes = list(result.capabilities)
        connection.capabilities = _credential_capabilities(
            selected, result, configured_fields
        )
        connection.capabilities = {
            **connection.capabilities,
            "_credential_key_version": encrypted.key_version,
        }
        connection.last_health_at = now
        connection.last_error_code = None
        connection.version += 1
        record_audit(
            db,
            organization_id=organization_id,
            workspace_id=workspace_id,
            actor_user_id=user_id,
            action=f"integration.{selected}.credentials_replaced",
            target_type="integration_connection",
            target_id=connection.id,
            after={
                "provider": selected,
                "connection_status": "connected",
                "configured_fields": configured_fields,
                "verification_mode": _CREDENTIAL_PROVIDER_DETAILS[selected][
                    "verification_mode"
                ],
            },
            request_id=getattr(request.state, "request_id", None),
        )
        await db.flush()
        response = await _credential_configuration(
            db, workspace_id=workspace_id, provider=selected
        )
        await _complete_credential_idempotency(
            db,
            reservation_id=claim.reservation_id,
            request_hash=request_hash,
            response=response,
        )
        await db.commit()
        await _notify_credential_idempotency_event(claim.reservation_id)
        reservation_released = True
        return response
    except Exception:
        if not reservation_released:
            await _abandon_credential_idempotency(
                db,
                reservation_id=claim.reservation_id,
                request_hash=request_hash,
            )
        raise


@router.post(
    "/workspaces/{workspace_id}/integrations/{provider}/credentials/test",
    response_model=IntegrationCredentialConfigurationRead,
    summary="Test an encrypted workspace provider credential",
)
async def test_workspace_integration_credentials(
    provider: str,
    payload: IntegrationCredentialTestRequest,
    request: Request,
    context: Annotated[
        WorkspaceContext,
        Depends(require_workspace_permission(INTEGRATION_CREDENTIALS_WRITE_PERMISSION)),
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> IntegrationCredentialConfigurationRead:
    selected = _credential_provider(provider)
    key = require_idempotency_key(request)
    vault = _credential_vault()
    if selected == "resend" and payload.test_recipient is None:
        raise HTTPException(
            status_code=422,
            detail="A test recipient is required for a Resend connection check",
        )
    if selected != "resend" and payload.test_recipient is not None:
        raise HTTPException(
            status_code=422,
            detail="A test recipient is accepted only for Resend",
        )
    workspace_id = context.workspace.id
    organization_id = context.organization.id
    user_id = context.user.id
    path = request.url.path
    test_recipient = (
        str(payload.test_recipient) if payload.test_recipient else None
    )
    request_hash = _credential_request_hash(
        {"provider": selected, "test_recipient": test_recipient}
    )
    claim = await _claim_credential_idempotency(
        db,
        user_id=user_id,
        workspace_id=workspace_id,
        method="POST",
        path=path,
        key=key,
        request_hash=request_hash,
    )
    if claim.replay is not None:
        return claim.replay
    if claim.reservation_id is None:
        raise HTTPException(
            status_code=409, detail="Credential operation reservation failed"
        )
    reservation_released = False
    try:
        connection, credential, expected_state = await _read_credential_state(
            db, workspace_id=workspace_id, provider=selected
        )
        if connection is None or credential is None:
            raise HTTPException(
                status_code=409, detail="Provider credentials are not configured"
            )
        try:
            credentials = vault.decrypt(
                credential,
                workspace_id=workspace_id,
                connection_id=connection.id,
                provider=selected,
            )
        except IntegrationCredentialError as exc:
            await db.rollback()
            locked_connection, _ = await _lock_matching_credential_state(
                db,
                workspace_id=workspace_id,
                provider=selected,
                expected=expected_state,
                action="tested",
            )
            if locked_connection is not None:
                locked_connection.status = "degraded"
                locked_connection.last_error_code = exc.code
                locked_connection.version += 1
            _record_credential_failure(
                db,
                organization_id=organization_id,
                workspace_id=workspace_id,
                user_id=user_id,
                provider=selected,
                action="health_failed",
                error_code=exc.code,
                retryable=False,
                request=request,
                connection_id=locked_connection.id if locked_connection else None,
            )
            await _abandon_credential_idempotency(
                db,
                reservation_id=claim.reservation_id,
                request_hash=request_hash,
                preserve_transaction=True,
            )
            await db.commit()
            await _notify_credential_idempotency_event(claim.reservation_id)
            reservation_released = True
            raise HTTPException(
                status_code=503,
                detail="Encrypted provider credential is unavailable",
            ) from exc

        await db.rollback()
        await _limit_credential_provider_check(
            workspace_id=workspace_id,
            user_id=user_id,
            provider=selected,
            recipient=test_recipient,
        )
        provider_key = _provider_credential_idempotency_key(
            operation="test",
            workspace_id=workspace_id,
            user_id=user_id,
            provider=selected,
            key=key,
        )
        try:
            result = await _verify_submitted_credentials(
                provider=selected,
                credentials=credentials,
                idempotency_key=provider_key,
                test_recipient=test_recipient,
            )
        except ProviderCredentialError as exc:
            if exc.code.endswith("rate_limited"):
                await credential_provider_quota_guard.observe_provider_rate_limit(
                    selected, workspace_id=workspace_id
                )
            locked_connection, _ = await _lock_matching_credential_state(
                db,
                workspace_id=workspace_id,
                provider=selected,
                expected=expected_state,
                action="tested",
            )
            if locked_connection is not None:
                locked_connection.status = "degraded"
                locked_connection.last_error_code = exc.code
                locked_connection.version += 1
            _record_credential_failure(
                db,
                organization_id=organization_id,
                workspace_id=workspace_id,
                user_id=user_id,
                provider=selected,
                action="health_failed",
                error_code=exc.code,
                retryable=exc.retryable,
                request=request,
                connection_id=locked_connection.id if locked_connection else None,
            )
            await _abandon_credential_idempotency(
                db,
                reservation_id=claim.reservation_id,
                request_hash=request_hash,
                preserve_transaction=True,
            )
            await db.commit()
            await _notify_credential_idempotency_event(claim.reservation_id)
            reservation_released = True
            _raise_credential_check_error(selected, exc)

        connection, credential = await _lock_matching_credential_state(
            db,
            workspace_id=workspace_id,
            provider=selected,
            expected=expected_state,
            action="tested",
        )
        if connection is None or credential is None:
            raise HTTPException(
                status_code=409, detail="Provider credentials are not configured"
            )
        connection.status = "connected"
        connection.external_account_id = result.external_account_id
        connection.last_health_at = utc_now()
        connection.last_error_code = None
        connection.capabilities = _credential_capabilities(
            selected, result, sorted(credentials)
        )
        connection.version += 1
        if vault.rotate(
            credential,
            workspace_id=workspace_id,
            connection_id=connection.id,
            provider=selected,
        ):
            connection.capabilities = {
                **connection.capabilities,
                "_credential_rotated_at": utc_now().isoformat(),
            }
        connection.capabilities = {
            **connection.capabilities,
            "_credential_key_version": credential.key_version,
        }
        record_audit(
            db,
            organization_id=organization_id,
            workspace_id=workspace_id,
            actor_user_id=user_id,
            action=f"integration.{selected}.health_checked",
            target_type="integration_connection",
            target_id=connection.id,
            after={"provider": selected, "connection_status": "connected"},
            request_id=getattr(request.state, "request_id", None),
        )
        await db.flush()
        response = await _credential_configuration(
            db, workspace_id=workspace_id, provider=selected
        )
        await _complete_credential_idempotency(
            db,
            reservation_id=claim.reservation_id,
            request_hash=request_hash,
            response=response,
        )
        await db.commit()
        await _notify_credential_idempotency_event(claim.reservation_id)
        reservation_released = True
        return response
    except Exception:
        if not reservation_released:
            await _abandon_credential_idempotency(
                db,
                reservation_id=claim.reservation_id,
                request_hash=request_hash,
            )
        raise


@router.delete(
    "/workspaces/{workspace_id}/integrations/{provider}/credentials",
    response_model=IntegrationCredentialConfigurationRead,
    summary="Remove locally stored workspace provider credentials",
)
async def delete_workspace_integration_credentials(
    provider: str,
    request: Request,
    context: Annotated[
        WorkspaceContext,
        Depends(
            require_workspace_permission(
                INTEGRATION_CREDENTIALS_WRITE_PERMISSION,
                enforce_write_entitlement=False,
            )
        ),
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> IntegrationCredentialConfigurationRead:
    selected = _credential_provider(provider)
    require_idempotency_key(request)
    connection = await _credential_connection(
        db, workspace_id=context.workspace.id, provider=selected, lock=True
    )
    if connection:
        credential = await _credential_row(
            db,
            workspace_id=context.workspace.id,
            connection_id=connection.id,
            provider=selected,
            lock=True,
        )
        if credential:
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
            action=f"integration.{selected}.credentials_removed",
            target_type="integration_connection",
            target_id=connection.id,
            after={"provider": selected, "connection_status": "disconnected"},
            request_id=getattr(request.state, "request_id", None),
        )
        await db.commit()
    return await _credential_configuration(
        db, workspace_id=context.workspace.id, provider=selected
    )


GOOGLE_OAUTH_STATE_TTL = timedelta(minutes=10)
_SAFE_OAUTH_ERROR = re.compile(r"^[A-Za-z0-9_.:-]{1,80}$")


def _as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def _google_components() -> tuple[GoogleCalendarOAuthClient, IntegrationCredentialCipher]:
    try:
        return _service_google_components()
    except GoogleConnectionError as exc:
        raise HTTPException(
            status_code=503, detail="Google Calendar is not configured"
        ) from exc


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


def _email_hint(value: object) -> str | None:
    if not isinstance(value, str) or "@" not in value:
        return None
    local, domain = value.rsplit("@", 1)
    if not local or not domain:
        return None
    return f"{local[:2]}•••@{domain}"


@dataclass(frozen=True)
class _GoogleCredentialState:
    """Immutable state used to reject stale provider health-check results."""

    connection_id: str
    connection_version: int
    connection_status: str
    credential_id: str
    credential_key_version: str
    credential_ciphertext: str


def _google_credential_state(
    connection: IntegrationConnection,
    credential: IntegrationCredential,
) -> _GoogleCredentialState:
    return _GoogleCredentialState(
        connection_id=connection.id,
        connection_version=connection.version,
        connection_status=connection.status,
        credential_id=credential.id,
        credential_key_version=credential.key_version,
        credential_ciphertext=credential.ciphertext,
    )


async def _lock_matching_google_credential_state(
    db: AsyncSession,
    *,
    workspace_id: str,
    expected: _GoogleCredentialState,
) -> tuple[IntegrationConnection, IntegrationCredential]:
    """Lock and compare fresh database values after an outbound Google call."""

    connection = await db.scalar(
        select(IntegrationConnection)
        .where(
            IntegrationConnection.workspace_id == workspace_id,
            IntegrationConnection.provider == "google",
            IntegrationConnection.deleted_at.is_(None),
        )
        .execution_options(populate_existing=True)
        .with_for_update()
    )
    if connection is None:
        raise HTTPException(
            status_code=409,
            detail="Google Calendar changed while the connection was being tested",
        )
    credential = await db.scalar(
        select(IntegrationCredential)
        .where(
            IntegrationCredential.workspace_id == workspace_id,
            IntegrationCredential.integration_connection_id == connection.id,
            IntegrationCredential.provider == "google",
        )
        .execution_options(populate_existing=True)
        .with_for_update()
    )
    if (
        credential is None
        or _google_credential_state(connection, credential) != expected
    ):
        raise HTTPException(
            status_code=409,
            detail="Google Calendar changed while the connection was being tested",
        )
    return connection, credential


async def _revoke_rejected_google_grant(
    client: GoogleCalendarOAuthClient,
    tokens: GoogleTokenSet,
) -> bool:
    """Clean up a rejected OAuth grant only after database locks are released."""

    try:
        await client.revoke(tokens.refresh_token or tokens.access_token)
    except GoogleOAuthError:
        return False
    return True


@router.post(
    "/workspaces/{workspace_id}/integrations/google/authorize",
    response_model=OAuthAuthorizationRead,
    summary="Begin a workspace-bound Google Calendar OAuth flow",
)
async def authorize_google_calendar(
    context: Annotated[
        WorkspaceContext,
        Depends(require_workspace_permission(INTEGRATION_CREDENTIALS_WRITE_PERMISSION)),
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
    permission_dependency = require_workspace_permission(
        INTEGRATION_CREDENTIALS_WRITE_PERMISSION
    )
    context = await permission_dependency(workspace_id, current, db)
    workspace_slug = context.workspace.slug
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
        return _oauth_redirect(workspace_slug, status="error", code=safe_error)
    if not code or len(code) > 4_096:
        return _oauth_redirect(workspace_slug, status="error", code="missing_code")

    client, cipher = _google_components()
    tokens: GoogleTokenSet | None = None
    try:
        await check_google_workspace_quota(workspace_id, priority="recovery")
        code_verifier = cipher.decrypt_text(oauth_state.code_verifier_ciphertext)
        tokens = await client.exchange_code(code=code, code_verifier=code_verifier)
        if not tokens.refresh_token:
            raise GoogleOAuthError("offline_token_missing", retryable=False)
        if not REQUIRED_CALENDAR_SCOPES.issubset(tokens.scopes):
            raise GoogleOAuthError("required_scope_missing", retryable=False)
        identity = await client.identity(tokens.access_token)
        calendars = await client.list_calendars(tokens.access_token)
    except (GoogleOAuthError, GoogleConnectionError, ValueError) as exc:
        error_code = exc.code if isinstance(exc, (GoogleOAuthError, GoogleConnectionError)) else "credential_error"
        if tokens is not None:
            try:
                await client.revoke(tokens.refresh_token or tokens.access_token)
            except GoogleOAuthError:
                error_code = "oauth_cleanup_failed"
        return _oauth_redirect(workspace_slug, status="error", code=error_code)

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
                workspace_slug, status="error", code="oauth_cleanup_failed"
            )
        return _oauth_redirect(
            workspace_slug, status="error", code="credential_error"
        )
    # This readiness check can touch Redis. Finish it before acquiring any
    # connection row lock so a slow cache or provider cannot block disconnects.
    scheduling_ready = await scheduling_worker_available()

    connection = await _google_connection(db, workspace_id, lock=True)
    conflicting_subject = await db.scalar(
        select(IntegrationConnection.id)
        .where(
            IntegrationConnection.provider == "google",
            IntegrationConnection.external_account_id == identity.subject,
            IntegrationConnection.workspace_id != workspace_id,
            IntegrationConnection.deleted_at.is_(None),
        )
        .with_for_update()
        .limit(1)
    )
    credential = (
        await _google_credential(db, connection) if connection is not None else None
    )
    rejection_code: str | None = None
    if conflicting_subject is not None:
        # Do not disclose which customer or workspace owns the existing grant.
        # Rows awaiting revocation remain reserved because revoking either token
        # can invalidate the grant used by both workspaces.
        rejection_code = "google_account_conflict"
    elif credential is not None and connection.status == "disconnected":
        rejection_code = "google_disconnect_cleanup_pending"
    elif (
        connection is not None
        and connection.external_account_id
        and connection.external_account_id != identity.subject
    ):
        # Require an explicit disconnect before switching Google subjects so
        # the only token capable of cleaning up the old grant is not replaced.
        rejection_code = "google_account_switch_requires_disconnect"
    elif (
        connection is not None
        and credential is not None
        and not connection.external_account_id
    ):
        # A legacy/corrupt row with no stable Google subject cannot be proven to
        # represent the same grant. Preserve it until explicit disconnect.
        rejection_code = "google_account_identity_missing"

    if rejection_code is not None:
        # Explicit rollback releases every connection/subject lock before the
        # network cleanup request. Provider slowness must not extend DB locks.
        await db.rollback()
        cleaned_up = await _revoke_rejected_google_grant(client, tokens)
        return _oauth_redirect(
            workspace_slug,
            status="error",
            code=rejection_code if cleaned_up else "oauth_cleanup_failed",
        )

    if connection is None:
        connection = IntegrationConnection(
            id=new_uuid(),
            workspace_id=workspace_id,
            provider="google",
            status="pending",
            version=1,
        )
        db.add(connection)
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
        "freebusy_read": True,
        "event_write": True,
        "scheduling_worker": scheduling_ready,
        "event_sync": False,
        "watch_active": False,
        "offline_refresh": True,
        "calendar_count": len(calendars),
    }
    connection.last_health_at = now
    connection.last_error_code = None
    connection.version += 1
    await _set_google_calendar_statuses(
        db,
        workspace_id=workspace_id,
        connection_id=connection.id,
        default_status="degraded",
        writable_calendar_ids=(
            {item.id for item in calendars if item.access_role in {"owner", "writer"}}
            if scheduling_ready
            else None
        ),
    )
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
                workspace_slug,
                status="error",
                code="oauth_cleanup_failed",
            )
        return _oauth_redirect(
            workspace_slug, status="error", code="connection_persist_failed"
        )
    return _oauth_redirect(workspace_slug, status="connected")


@router.post(
    "/workspaces/{workspace_id}/integrations/google/test",
    response_model=GoogleConnectionTestRead,
    summary="Refresh and test a Google Calendar connection",
)
async def test_google_calendar_connection(
    request: Request,
    context: Annotated[
        WorkspaceContext,
        Depends(require_workspace_permission(INTEGRATION_CREDENTIALS_WRITE_PERMISSION)),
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
        connection.version += 1
        await _set_google_calendar_statuses(
            db,
            workspace_id=context.workspace.id,
            connection_id=connection.id,
            default_status="degraded",
        )
        await db.commit()
        raise HTTPException(status_code=503, detail="Google Calendar credential is unavailable")

    expected = _google_credential_state(connection, credential)
    previous_capabilities = dict(connection.capabilities)
    # Release the snapshot lock and transaction before quota checks, Redis
    # readiness, token refresh, or any Google request. The result is applied
    # only if the same connection and ciphertext still exist afterward.
    await db.commit()

    refreshed_ciphertext: str | None = None
    try:
        await check_google_workspace_quota(context.workspace.id)
        secret_payload = cipher.decrypt_mapping(expected.credential_ciphertext)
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
            refreshed_ciphertext = cipher.encrypt_mapping(
                _secret_payload(
                    workspace_id=context.workspace.id,
                    tokens=tokens,
                    account_email=secret_payload.get("account_email")
                    if isinstance(secret_payload.get("account_email"), str)
                    else None,
                )
            )
        scheduling_ready = await scheduling_worker_available()
    except (GoogleOAuthError, GoogleConnectionError, ValueError) as exc:
        error_code = exc.code if isinstance(exc, (GoogleOAuthError, GoogleConnectionError)) else "credential_error"
        connection, _ = await _lock_matching_google_credential_state(
            db,
            workspace_id=context.workspace.id,
            expected=expected,
        )
        connection.status = "degraded"
        connection.last_error_code = error_code
        connection.version += 1
        await _set_google_calendar_statuses(
            db,
            workspace_id=context.workspace.id,
            connection_id=connection.id,
            default_status="degraded",
        )
        await db.commit()
        status_code = 429 if error_code == "rate_limited" else 502
        raise HTTPException(status_code=status_code, detail="Google Calendar test failed") from exc

    checked_at = utc_now()
    connection, credential = await _lock_matching_google_credential_state(
        db,
        workspace_id=context.workspace.id,
        expected=expected,
    )
    if refreshed_ciphertext is not None:
        credential.ciphertext = refreshed_ciphertext
    connection.status = "connected"
    connection.last_health_at = checked_at
    connection.last_error_code = None
    connection.capabilities = {
        **previous_capabilities,
        "calendar_list_read": True,
        "freebusy_read": True,
        "event_write": True,
        "scheduling_worker": scheduling_ready,
        "event_sync": False,
        "watch_active": False,
        "offline_refresh": True,
        "calendar_count": len(calendars),
    }
    connection.version += 1
    await _set_google_calendar_statuses(
        db,
        workspace_id=context.workspace.id,
        connection_id=connection.id,
        default_status="degraded",
        writable_calendar_ids=(
            {item.id for item in calendars if item.access_role in {"owner", "writer"}}
            if scheduling_ready
            else None
        ),
    )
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
        WorkspaceContext,
        Depends(
            require_workspace_permission(
                INTEGRATION_CREDENTIALS_WRITE_PERMISSION,
                enforce_write_entitlement=False,
            )
        ),
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> IntegrationDisconnectRead:
    require_idempotency_key(request)
    connection = await _google_connection(db, context.workspace.id, lock=True)
    if not connection:
        return IntegrationDisconnectRead(
            provider="google", revoked=False, cleanup_pending=False
        )
    credential = await _google_credential(db, connection)
    if credential is None:
        connection.status = "disconnected"
        connection.external_account_id = None
        connection.secret_reference = None
        connection.scopes = []
        connection.capabilities = {}
        connection.last_error_code = None
        connection.version += 1
        await _set_google_calendar_statuses(
            db,
            workspace_id=context.workspace.id,
            connection_id=connection.id,
            default_status="not_connected",
        )
        await db.commit()
        return IntegrationDisconnectRead(
            provider="google", revoked=False, cleanup_pending=False
        )

    # Disable local use and booking writes before making the fallible provider
    # revocation request. A Google outage must never leave a credential usable
    # after an administrator selected Disconnect.
    connection.status = "disconnected"
    connection.scopes = []
    connection.capabilities = {"_revocation_pending": True}
    connection.last_error_code = "revocation_pending"
    connection.version += 1
    await _set_google_calendar_statuses(
        db,
        workspace_id=context.workspace.id,
        connection_id=connection.id,
        default_status="not_connected",
    )
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        actor_user_id=context.user.id,
        action="integration.google.disconnected",
        target_type="integration_connection",
        target_id=connection.id,
        after={
            "provider": "google",
            "local_access_disabled": True,
            "revocation_pending": True,
        },
        request_id=getattr(request.state, "request_id", None),
    )
    await db.commit()

    revoked = False
    error_code: str | None = None
    try:
        client, cipher = _google_components()
        payload = cipher.decrypt_mapping(credential.ciphertext)
        tokens = _tokens_from_secret(payload, workspace_id=context.workspace.id)
        await check_google_workspace_quota(
            context.workspace.id, priority="recovery"
        )
        revoked = await client.revoke(tokens.refresh_token or tokens.access_token)
    except (GoogleOAuthError, GoogleConnectionError, ValueError) as exc:
        error_code = (
            exc.code
            if isinstance(exc, (GoogleOAuthError, GoogleConnectionError))
            else "credential_error"
        )

    locked_connection = await _google_connection(
        db, context.workspace.id, lock=True
    )
    if locked_connection is None:
        return IntegrationDisconnectRead(
            provider="google", revoked=revoked, cleanup_pending=not revoked
        )
    locked_credential = await _google_credential(db, locked_connection)
    if error_code is not None:
        locked_connection.status = "disconnected"
        locked_connection.last_error_code = f"revocation_pending:{error_code}"[:80]
        locked_connection.version += 1
        await db.commit()
        return IntegrationDisconnectRead(
            provider="google", revoked=False, cleanup_pending=True
        )

    if locked_credential and locked_credential.id == credential.id:
        await db.delete(locked_credential)
    locked_connection.status = "disconnected"
    locked_connection.external_account_id = None
    locked_connection.secret_reference = None
    locked_connection.scopes = []
    locked_connection.capabilities = {}
    locked_connection.last_error_code = None
    locked_connection.version += 1
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        actor_user_id=context.user.id,
        action="integration.google.revocation_completed",
        target_type="integration_connection",
        target_id=locked_connection.id,
        after={"provider": "google", "revoked": revoked},
        request_id=getattr(request.state, "request_id", None),
    )
    await db.commit()
    return IntegrationDisconnectRead(
        provider="google", revoked=revoked, cleanup_pending=False
    )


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
