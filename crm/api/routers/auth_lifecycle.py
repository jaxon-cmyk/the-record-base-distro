from __future__ import annotations

import hmac
from datetime import timedelta, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..alpha_services import add_outbox
from ..auth_limiter import login_rate_limiter
from ..database import get_db, set_action_token_hash, set_tenant_user
from ..models import (
    AuthActionToken,
    Membership,
    RefreshSession,
    User,
    new_uuid,
    utc_now,
)
from ..schemas import (
    EmailRequest,
    InitialPasswordSetupConfirm,
    MessageResponse,
    PasswordResetConfirm,
    TokenConfirm,
)
from ..security import (
    ACCESS_COOKIE,
    action_credential_hashes,
    clear_session_cookies,
    decode_token,
    create_action_token,
    hash_action_credential,
    hash_password_async,
    hash_token,
    session_version_matches,
)
from ..services import record_audit


router = APIRouter(prefix="/auth", tags=["authentication"])

_VERIFY_RESPONSE = "If the account is eligible, verification instructions will be sent."
_RESET_RESPONSE = "If the account exists, password reset instructions will be sent."


def _client_ip(request: Request) -> str:
    return request.client.host[:64] if request.client else "unknown"


def _as_utc(value):
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


async def _user_from_request(
    payload: EmailRequest, request: Request, db: AsyncSession
) -> User | None:
    email = str(payload.email).lower() if payload.email else None
    if not email:
        token = request.cookies.get(ACCESS_COOKIE)
        if token:
            try:
                decoded = decode_token(token, "access")
                user = await db.scalar(
                    select(User).where(
                        User.id == decoded["sub"],
                        User.deleted_at.is_(None),
                        User.is_active.is_(True),
                    )
                )
                if (
                    user
                    and session_version_matches(decoded, user.version)
                    and not user.password_setup_required
                ):
                    return user
                return None
            except HTTPException:
                return None
        return None
    return await db.scalar(
        select(User).where(
            User.email == email,
            User.deleted_at.is_(None),
            User.is_active.is_(True),
        )
    )


async def _new_action_token(
    db: AsyncSession, *, user: User, purpose: str, ttl: timedelta
) -> str:
    now = utc_now()
    active = list(
        await db.scalars(
            select(AuthActionToken)
            .where(
                AuthActionToken.user_id == user.id,
                AuthActionToken.purpose == purpose,
                AuthActionToken.used_at.is_(None),
            )
            .with_for_update()
        )
    )
    for item in active:
        item.used_at = now
    token_id = new_uuid()
    raw = create_action_token(token_id, purpose, user.id)
    db.add(
        AuthActionToken(
            id=token_id,
            user_id=user.id,
            purpose=purpose,
            token_hash=hash_token(raw),
            expires_at=now + ttl,
        )
    )
    return raw


async def _organization_context(db: AsyncSession, user_id: str) -> tuple[str | None, str | None]:
    membership = await db.scalar(
        select(Membership)
        .where(Membership.user_id == user_id, Membership.deleted_at.is_(None))
        .order_by(Membership.workspace_id.is_(None).desc(), Membership.created_at.asc())
    )
    return (
        (membership.organization_id, membership.workspace_id) if membership else (None, None)
    )


@router.post("/email-verification/request", response_model=MessageResponse)
async def request_email_verification(
    payload: EmailRequest,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    await login_rate_limiter.check_account_action(
        _client_ip(request), str(payload.email or "unspecified"), "verification"
    )
    user = await _user_from_request(payload, request, db)
    if user and not user.email_verified_at:
        await set_tenant_user(db, user.id)
        raw = await _new_action_token(
            db, user=user, purpose="email_verification", ttl=timedelta(hours=24)
        )
        organization_id, workspace_id = await _organization_context(db, user.id)
        add_outbox(
            db,
            organization_id=organization_id,
            workspace_id=workspace_id,
            event_type="auth.email_verification.requested",
            aggregate_type="user",
            aggregate_id=user.id,
            payload={
                "email": user.email,
                "action_token_id": raw.split(".", 1)[0],
                "purpose": "email_verification",
                "expires_in_seconds": 86_400,
            },
        )
        await db.commit()
    return MessageResponse(message=_VERIFY_RESPONSE)


@router.post("/email-verification/confirm", response_model=MessageResponse)
async def confirm_email_verification(
    payload: TokenConfirm,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    await set_action_token_hash(db, hash_token(payload.token))
    token = await db.scalar(
        select(AuthActionToken)
        .where(
            AuthActionToken.token_hash == hash_token(payload.token),
            AuthActionToken.purpose == "email_verification",
        )
        .with_for_update()
    )
    if not token or token.used_at or _as_utc(token.expires_at) <= utc_now():
        raise HTTPException(status_code=400, detail="Invalid or expired verification token")
    user = await db.scalar(
        select(User).where(User.id == token.user_id, User.deleted_at.is_(None))
    )
    if not user:
        raise HTTPException(status_code=400, detail="Invalid or expired verification token")
    await set_tenant_user(db, user.id)
    now = utc_now()
    token.used_at = now
    if not user.email_verified_at:
        user.email_verified_at = now
        user.version += 1
    organization_id, workspace_id = await _organization_context(db, user.id)
    if organization_id:
        record_audit(
            db,
            organization_id=organization_id,
            workspace_id=workspace_id,
            actor_user_id=user.id,
            action="auth.email_verified",
            target_type="user",
            target_id=user.id,
            request_id=getattr(request.state, "request_id", None),
        )
    await db.commit()
    return MessageResponse(message="Email verified.")


@router.post("/password-reset/request", response_model=MessageResponse)
async def request_password_reset(
    payload: EmailRequest,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    await login_rate_limiter.check_account_action(
        _client_ip(request), str(payload.email or "unspecified"), "password-reset"
    )
    user = await _user_from_request(payload, request, db)
    if user:
        await set_tenant_user(db, user.id)
        raw = await _new_action_token(
            db, user=user, purpose="password_reset", ttl=timedelta(hours=1)
        )
        organization_id, workspace_id = await _organization_context(db, user.id)
        add_outbox(
            db,
            organization_id=organization_id,
            workspace_id=workspace_id,
            event_type="auth.password_reset.requested",
            aggregate_type="user",
            aggregate_id=user.id,
            payload={
                "email": user.email,
                "action_token_id": raw.split(".", 1)[0],
                "purpose": "password_reset",
                "expires_in_seconds": 3_600,
            },
        )
        await db.commit()
    return MessageResponse(message=_RESET_RESPONSE)


@router.post("/password-reset/confirm", response_model=MessageResponse)
async def confirm_password_reset(
    payload: PasswordResetConfirm,
    request: Request,
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    await set_action_token_hash(db, hash_token(payload.token))
    token = await db.scalar(
        select(AuthActionToken)
        .where(
            AuthActionToken.token_hash == hash_token(payload.token),
            AuthActionToken.purpose == "password_reset",
        )
        .with_for_update()
    )
    if not token or token.used_at or _as_utc(token.expires_at) <= utc_now():
        raise HTTPException(status_code=400, detail="Invalid or expired reset token")
    user = await db.scalar(
        select(User).where(User.id == token.user_id, User.deleted_at.is_(None))
    )
    if not user:
        raise HTTPException(status_code=400, detail="Invalid or expired reset token")
    await set_tenant_user(db, user.id)
    token.used_at = utc_now()
    user.password_hash = await hash_password_async(payload.password)
    user.password_setup_required = False
    user.version += 1
    sessions = list(
        await db.scalars(
            select(RefreshSession)
            .where(RefreshSession.user_id == user.id, RefreshSession.revoked_at.is_(None))
            .with_for_update()
        )
    )
    now = utc_now()
    for session in sessions:
        session.revoked_at = now
    organization_id, workspace_id = await _organization_context(db, user.id)
    if organization_id:
        record_audit(
            db,
            organization_id=organization_id,
            workspace_id=workspace_id,
            actor_user_id=user.id,
            action="auth.password_reset",
            target_type="user",
            target_id=user.id,
            after={"session_families_revoked": len({s.family_id for s in sessions})},
            request_id=getattr(request.state, "request_id", None),
        )
    await db.commit()
    clear_session_cookies(response)
    return MessageResponse(message="Password reset complete. Sign in again.")


@router.post("/initial-password-setup/confirm", response_model=MessageResponse)
async def confirm_initial_password_setup(
    payload: InitialPasswordSetupConfirm,
    request: Request,
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    await login_rate_limiter.check_account_action(
        _client_ip(request),
        hash_action_credential(
            payload.token, "initial_password_setup_rate_limit"
        ),
        "initial-password-setup",
    )
    token = None
    for token_hash in action_credential_hashes(
        payload.token, "initial_password_setup"
    ):
        await set_action_token_hash(db, token_hash)
        token = await db.scalar(
            select(AuthActionToken)
            .where(
                AuthActionToken.token_hash == token_hash,
                AuthActionToken.purpose == "initial_password_setup",
            )
            .with_for_update()
        )
        if token:
            break
    if not token or token.used_at or _as_utc(token.expires_at) <= utc_now():
        raise HTTPException(status_code=400, detail="Invalid or expired setup credential")
    if hmac.compare_digest(payload.token, payload.password):
        raise HTTPException(
            status_code=422,
            detail="The permanent password must differ from the temporary password",
        )
    user = await db.scalar(
        select(User).where(
            User.id == token.user_id,
            User.deleted_at.is_(None),
            User.is_active.is_(True),
        )
    )
    if not user or not user.password_setup_required:
        raise HTTPException(status_code=400, detail="Initial password setup is unavailable")
    await set_tenant_user(db, user.id)
    now = utc_now()
    token.used_at = now
    user.password_hash = await hash_password_async(payload.password)
    user.password_setup_required = False
    user.version += 1
    sessions = list(
        await db.scalars(
            select(RefreshSession)
            .where(RefreshSession.user_id == user.id, RefreshSession.revoked_at.is_(None))
            .with_for_update()
        )
    )
    for session in sessions:
        session.revoked_at = now
    organization_id, workspace_id = await _organization_context(db, user.id)
    if organization_id:
        record_audit(
            db,
            organization_id=organization_id,
            workspace_id=workspace_id,
            actor_user_id=user.id,
            action="auth.initial_password_setup_completed",
            target_type="user",
            target_id=user.id,
            after={"session_families_revoked": len({s.family_id for s in sessions})},
            request_id=getattr(request.state, "request_id", None),
        )
    await db.commit()
    clear_session_cookies(response)
    return MessageResponse(message="Password created. Signing you in now.")
