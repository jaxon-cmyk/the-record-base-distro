from __future__ import annotations

import hashlib
import json
from typing import Annotated, Any
from urllib.parse import parse_qsl

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..config import get_settings
from ..database import get_db, set_provider_event_identity
from ..dependencies import WorkspaceContext, require_workspace_permission
from ..models import IntegrationConnection, ProviderWebhookEvent
from ..providers import WebhookVerificationError, verify_resend_webhook, verify_twilio_webhook
from ..schemas import IntegrationStatusRead


router = APIRouter(tags=["integrations"])

PROVIDERS: dict[str, tuple[str, str]] = {
    "stripe-billing": ("Stripe Billing", "live"),
    "stripe-connect": ("Stripe Connect", "foundation"),
    "twilio": ("Twilio", "foundation"),
    "resend": ("Resend", "foundation"),
    "google": ("Google Workspace", "setup_only"),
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
        if status == "connected" and not readiness.get(provider, False):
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
    except IntegrityError:
        await db.rollback()
        return False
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
        form = dict(parse_qsl(raw_body.decode("utf-8"), keep_blank_values=True))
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
