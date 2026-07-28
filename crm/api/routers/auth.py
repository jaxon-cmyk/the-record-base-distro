from __future__ import annotations

import secrets
from datetime import datetime, timedelta, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from ..config import get_settings
from ..auth_limiter import login_rate_limiter
from ..database import get_db, set_action_token_hash, set_tenant_user
from ..dependencies import (
    INITIAL_PASSWORD_SETUP_CODE,
    INITIAL_PASSWORD_SETUP_DETAIL,
    CurrentUserDep,
)
from ..models import (
    AuthActionToken,
    Membership,
    Organization,
    PlanVersion,
    RefreshSession,
    User,
    Workspace,
    new_uuid,
    utc_now,
)
from ..schemas import (
    LoginRequest,
    MeResponse,
    MembershipRead,
    OrganizationAccess,
    OrganizationRead,
    SessionResponse,
    SignupRequest,
    UserRead,
    WorkspaceRead,
)
from ..security import (
    CSRF_COOKIE,
    REFRESH_COOKIE,
    action_credential_hashes,
    clear_session_cookies,
    create_token,
    decode_token,
    hash_password,
    hash_password_async,
    hash_token,
    new_csrf_token,
    require_csrf,
    session_version_matches,
    set_session_cookies,
    verify_password_async,
)
from ..services import create_workspace_foundation, record_audit, slugify


router = APIRouter(prefix="/auth", tags=["authentication"])
_DUMMY_PASSWORD_HASH = hash_password("not-a-real-password-12345")


def _client_ip(request: Request) -> str | None:
    # Uvicorn resolves the client through its trusted-proxy configuration.
    # Never parse a caller-controlled X-Forwarded-For chain here.
    return request.client.host[:64] if request.client else None


def _as_utc(value: datetime) -> datetime:
    return (
        value.replace(tzinfo=timezone.utc)
        if value.tzinfo is None
        else value.astimezone(timezone.utc)
    )


def _invalid_session(detail: str) -> JSONResponse:
    response = JSONResponse(status_code=401, content={"detail": detail})
    clear_session_cookies(response)
    return response


def _initial_password_setup_response() -> JSONResponse:
    response = JSONResponse(
        status_code=428,
        content={
            "detail": INITIAL_PASSWORD_SETUP_DETAIL,
            "code": INITIAL_PASSWORD_SETUP_CODE,
        },
    )
    clear_session_cookies(response)
    return response


async def _matching_initial_setup_token(
    db: AsyncSession, user: User, credential: str
) -> AuthActionToken | None:
    for token_hash in action_credential_hashes(
        credential, "initial_password_setup"
    ):
        await set_action_token_hash(db, token_hash)
        token = await db.scalar(
            select(AuthActionToken).where(
                AuthActionToken.user_id == user.id,
                AuthActionToken.purpose == "initial_password_setup",
                AuthActionToken.token_hash == token_hash,
            )
        )
        if token:
            return token
    return None


async def _restore_initial_setup_state(
    db: AsyncSession,
    request: Request,
    user: User,
    setup_token: AuthActionToken,
) -> None:
    """Make a drifted temporary credential one-time again before responding."""

    await set_tenant_user(db, user.id)
    now = utc_now()
    sessions = list(
        await db.scalars(
            select(RefreshSession)
            .where(
                RefreshSession.user_id == user.id,
                RefreshSession.revoked_at.is_(None),
            )
            .with_for_update()
        )
    )
    for refresh_session in sessions:
        refresh_session.revoked_at = now

    setup_was_required = user.password_setup_required
    # Ensure the temporary value can no longer authenticate through the normal
    # Argon2 password path while the account is waiting for replacement.
    user.password_hash = await hash_password_async(secrets.token_urlsafe(64))
    user.password_setup_required = True
    user.version += 1

    organization, workspace, _ = await _primary_access(db, user)
    record_audit(
        db,
        organization_id=organization.id,
        workspace_id=workspace.id,
        actor_user_id=user.id,
        action="auth.initial_password_setup_restored",
        target_type="user",
        target_id=user.id,
        before={"password_setup_required": setup_was_required},
        after={
            "password_setup_required": True,
            "setup_credential_reactivated": False,
            "setup_credential_id": setup_token.id,
            "revoked_sessions": len(sessions),
        },
        request_id=getattr(request.state, "request_id", None),
    )
    await db.commit()


async def _unique_slug(db: AsyncSession, model: type, value: str) -> str:
    base = slugify(value)
    candidate = base
    counter = 1
    while await db.scalar(select(model.id).where(model.slug == candidate)):
        counter += 1
        candidate = f"{base[:72]}-{counter}"
    return candidate


async def _issue_session(
    db: AsyncSession,
    response: Response,
    request: Request,
    user: User,
    *,
    family_id: str | None = None,
) -> tuple[datetime, RefreshSession]:
    settings = get_settings()
    csrf_token = new_csrf_token()
    refresh_jti = new_uuid()
    refresh_token, refresh_expires_at = create_token(
        user_id=user.id,
        user_version=user.version,
        token_type="refresh",
        csrf_token=csrf_token,
        jti=refresh_jti,
        ttl_seconds=settings.refresh_token_ttl_seconds,
    )
    access_token, access_expires_at = create_token(
        user_id=user.id,
        user_version=user.version,
        token_type="access",
        csrf_token=csrf_token,
        jti=new_uuid(),
        ttl_seconds=settings.access_token_ttl_seconds,
    )
    refresh_session = RefreshSession(
            id=refresh_jti,
            user_id=user.id,
            family_id=family_id or refresh_jti,
            token_hash=hash_token(refresh_token),
            csrf_hash=hash_token(csrf_token),
            expires_at=refresh_expires_at,
            user_agent=request.headers.get("user-agent", "")[:500] or None,
            ip_address=_client_ip(request),
        )
    db.add(refresh_session)
    set_session_cookies(
        response,
        access_token=access_token,
        refresh_token=refresh_token,
        csrf_token=csrf_token,
    )
    return access_expires_at, refresh_session


@router.post(
    "/signup", response_model=SessionResponse, status_code=status.HTTP_201_CREATED
)
async def signup(
    payload: SignupRequest,
    request: Request,
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> SessionResponse:
    await login_rate_limiter.check_signup(_client_ip(request) or "unknown")
    email = payload.email.lower()
    if await db.scalar(select(User.id).where(User.email == email)):
        raise HTTPException(status_code=409, detail="An account with this email exists")
    plan = await db.scalar(
        select(PlanVersion)
        .where(
            PlanVersion.code == payload.plan_code,
            PlanVersion.active.is_(True),
            PlanVersion.self_serve.is_(True),
        )
        .order_by(PlanVersion.version.desc())
    )
    if not plan:
        raise HTTPException(status_code=422, detail="Unknown or unavailable plan")

    now = utc_now()
    user = User(
        email=email,
        full_name=payload.full_name.strip(),
        password_hash=await hash_password_async(payload.password),
    )
    db.add(user)
    await db.flush()
    await set_tenant_user(db, user.id)

    organization = Organization(
        name=payload.organization_name.strip(),
        slug=await _unique_slug(db, Organization, payload.organization_name),
        plan_code=plan.code,
        plan_version=plan.version,
        trial_ends_at=now + timedelta(days=plan.trial_days),
        status="trialing",
    )
    db.add(organization)
    await db.flush()

    organization_membership = Membership(
        user_id=user.id,
        organization_id=organization.id,
        workspace_id=None,
        role="organization_owner",
    )
    db.add(organization_membership)
    await db.flush()

    workspace, workspace_membership = await create_workspace_foundation(
        db,
        organization_id=organization.id,
        owner_user_id=user.id,
        name=payload.workspace_name.strip(),
        slug=slugify(payload.workspace_name),
    )
    record_audit(
        db,
        organization_id=organization.id,
        workspace_id=workspace.id,
        actor_user_id=user.id,
        action="crm.signup",
        target_type="organization",
        target_id=organization.id,
        after={"plan_code": plan.code, "workspace_id": workspace.id},
        request_id=getattr(request.state, "request_id", None),
    )
    access_expires_at, _ = await _issue_session(db, response, request, user)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(status_code=409, detail="Account could not be created") from exc
    await db.refresh(user)
    await db.refresh(organization)
    await db.refresh(workspace)
    await db.refresh(workspace_membership)
    return SessionResponse(
        user=UserRead.model_validate(user),
        organization=OrganizationRead.model_validate(organization),
        workspace=WorkspaceRead.model_validate(workspace),
        membership=MembershipRead.model_validate(workspace_membership),
        access_expires_at=access_expires_at,
    )


async def _primary_access(
    db: AsyncSession, user: User
) -> tuple[Organization, Workspace, Membership]:
    membership = await db.scalar(
        select(Membership)
        .where(
            Membership.user_id == user.id,
            Membership.workspace_id.is_not(None),
            Membership.deleted_at.is_(None),
        )
        .order_by(Membership.created_at.asc())
    )
    if membership and membership.workspace_id:
        workspace = await db.scalar(
            select(Workspace).where(
                Workspace.id == membership.workspace_id,
                Workspace.deleted_at.is_(None),
            )
        )
    else:
        # Organization-wide administrators may intentionally have no explicit
        # workspace membership.  They still need a safe initial workspace in
        # the session response so they can reach organization billing/admin.
        membership = await db.scalar(
            select(Membership)
            .where(
                Membership.user_id == user.id,
                Membership.workspace_id.is_(None),
                Membership.role.in_(
                    ["organization_owner", "organization_admin", "billing_admin"]
                ),
                Membership.deleted_at.is_(None),
            )
            .order_by(Membership.created_at.asc())
        )
        workspace = None
        if membership:
            workspace = await db.scalar(
                select(Workspace)
                .where(
                    Workspace.organization_id == membership.organization_id,
                    Workspace.deleted_at.is_(None),
                )
                .order_by(Workspace.created_at.asc())
            )
    if not membership or not workspace:
        raise HTTPException(status_code=403, detail="No CRM workspace access")
    organization = await db.scalar(
        select(Organization).where(
            Organization.id == membership.organization_id,
            Organization.deleted_at.is_(None),
        )
    )
    if not workspace or not organization:
        raise HTTPException(status_code=403, detail="No CRM workspace access")
    return organization, workspace, membership


@router.post("/login", response_model=SessionResponse)
async def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> SessionResponse | JSONResponse:
    user = await db.scalar(
        select(User).where(User.email == payload.email.lower(), User.deleted_at.is_(None))
    )
    await login_rate_limiter.check(_client_ip(request) or "unknown", payload.email)
    setup_token = (
        await _matching_initial_setup_token(db, user, payload.password)
        if user and user.is_active
        else None
    )
    setup_token_is_active = bool(
        setup_token
        and not setup_token.used_at
        and _as_utc(setup_token.expires_at) > utc_now()
    )
    if user and user.is_active and setup_token_is_active:
        if not user.password_setup_required:
            await _restore_initial_setup_state(
                db,
                request,
                user,
                setup_token,
            )
        await login_rate_limiter.reset_email(payload.email)
        return _initial_password_setup_response()

    valid = await verify_password_async(
        payload.password, user.password_hash if user else _DUMMY_PASSWORD_HASH
    )
    if valid and setup_token:
        # A consumed or expired temporary credential is permanently ineligible
        # for ordinary login. Do not mutate state or re-arm it from an incoming
        # request; only the out-of-band provisioning command may do that.
        raise HTTPException(status_code=401, detail="Invalid email or password")

    if user and user.password_setup_required and user.is_active:
        if not valid:
            # Keep invalid first-time credentials on the same expensive and
            # generic path as any other bad login attempt.
            raise HTTPException(status_code=401, detail="Invalid email or password")
        # A setup-required user may not fall through to the ordinary password
        # path even if an old password hash still happens to verify.
        raise HTTPException(status_code=401, detail="Invalid email or password")
    if not user or not valid or not user.is_active:
        raise HTTPException(status_code=401, detail="Invalid email or password")
    await login_rate_limiter.reset_email(payload.email)
    await set_tenant_user(db, user.id)
    organization, workspace, membership = await _primary_access(db, user)
    access_expires_at, _ = await _issue_session(db, response, request, user)
    record_audit(
        db,
        organization_id=organization.id,
        workspace_id=workspace.id,
        actor_user_id=user.id,
        action="auth.login",
        target_type="user",
        target_id=user.id,
        request_id=getattr(request.state, "request_id", None),
    )
    await db.commit()
    return SessionResponse(
        user=UserRead.model_validate(user),
        organization=OrganizationRead.model_validate(organization),
        workspace=WorkspaceRead.model_validate(workspace),
        membership=MembershipRead.model_validate(membership),
        access_expires_at=access_expires_at,
    )


@router.post("/refresh", response_model=None)
async def refresh(
    request: Request,
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict[str, datetime] | JSONResponse:
    refresh_token = request.cookies.get(REFRESH_COOKIE)
    if not refresh_token:
        raise HTTPException(status_code=401, detail="Refresh session required")
    try:
        payload = decode_token(refresh_token, "refresh")
    except HTTPException as exc:
        if exc.status_code == 401:
            return _invalid_session(str(exc.detail))
        raise
    require_csrf(request, payload)
    refresh_session = await db.scalar(
        select(RefreshSession).where(
            RefreshSession.id == payload["jti"],
            RefreshSession.user_id == payload["sub"],
            RefreshSession.token_hash == hash_token(refresh_token),
        ).with_for_update()
    )
    if not refresh_session or _as_utc(refresh_session.expires_at) <= utc_now():
        return _invalid_session("Refresh session is unavailable")
    if refresh_session.csrf_hash != hash_token(request.cookies.get(CSRF_COOKIE, "")):
        raise HTTPException(status_code=403, detail="CSRF validation failed")
    user = await db.scalar(
        select(User).where(
            User.id == payload["sub"], User.deleted_at.is_(None), User.is_active.is_(True)
        )
    )
    if not user:
        return _invalid_session("Session user is unavailable")
    if not session_version_matches(payload, user.version):
        await set_tenant_user(db, user.id)
        active_family = list(
            await db.scalars(
                select(RefreshSession)
                .where(
                    RefreshSession.family_id == refresh_session.family_id,
                    RefreshSession.revoked_at.is_(None),
                )
                .with_for_update()
            )
        )
        now = utc_now()
        for member in active_family:
            member.revoked_at = now
        await db.commit()
        return _invalid_session("Session is no longer valid")
    if user.password_setup_required:
        await set_tenant_user(db, user.id)
        active_family = list(
            await db.scalars(
                select(RefreshSession)
                .where(
                    RefreshSession.family_id == refresh_session.family_id,
                    RefreshSession.revoked_at.is_(None),
                )
                .with_for_update()
            )
        )
        now = utc_now()
        for member in active_family:
            member.revoked_at = now
        await db.commit()
        return _initial_password_setup_response()
    if refresh_session.revoked_at:
        active_family = list(
            await db.scalars(
                select(RefreshSession)
                .where(
                    RefreshSession.family_id == refresh_session.family_id,
                    RefreshSession.revoked_at.is_(None),
                )
                .with_for_update()
            )
        )
        now = utc_now()
        for member in active_family:
            member.revoked_at = now
        await db.commit()
        return _invalid_session("Refresh session reuse detected")
    refresh_session.revoked_at = utc_now()
    access_expires_at, successor = await _issue_session(
        db,
        response,
        request,
        user,
        family_id=refresh_session.family_id,
    )
    refresh_session.replaced_by_id = successor.id
    await db.commit()
    return {"access_expires_at": access_expires_at}


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    request: Request,
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    refresh_token = request.cookies.get(REFRESH_COOKIE)
    if refresh_token:
        try:
            payload = decode_token(refresh_token, "refresh")
            require_csrf(request, payload)
            refresh_session = await db.scalar(
                select(RefreshSession).where(
                    RefreshSession.id == payload["jti"],
                    RefreshSession.token_hash == hash_token(refresh_token),
                ).with_for_update()
            )
            if refresh_session:
                active_family = list(
                    await db.scalars(
                        select(RefreshSession)
                        .where(
                            RefreshSession.family_id == refresh_session.family_id,
                            RefreshSession.revoked_at.is_(None),
                        )
                        .with_for_update()
                    )
                )
                now = utc_now()
                for member in active_family:
                    member.revoked_at = now
                await db.commit()
        except HTTPException as exc:
            if exc.status_code == 403:
                raise
    clear_session_cookies(response)
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@router.get("/me", response_model=MeResponse)
async def me(
    current: CurrentUserDep,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MeResponse:
    memberships = list(
        await db.scalars(
            select(Membership).where(
                Membership.user_id == current.user.id,
                Membership.deleted_at.is_(None),
            )
        )
    )
    organization_ids = sorted({membership.organization_id for membership in memberships})
    organizations = list(
        await db.scalars(
            select(Organization).where(
                Organization.id.in_(organization_ids), Organization.deleted_at.is_(None)
            )
        )
    )
    access_rows: list[OrganizationAccess] = []
    for organization in organizations:
        scoped = [m for m in memberships if m.organization_id == organization.id]
        org_membership = next((m for m in scoped if m.workspace_id is None), scoped[0])
        query = select(Workspace).where(
            Workspace.organization_id == organization.id,
            Workspace.deleted_at.is_(None),
        )
        if org_membership.workspace_id is not None:
            allowed_ids = [m.workspace_id for m in scoped if m.workspace_id]
            query = query.where(Workspace.id.in_(allowed_ids))
        workspaces = list(await db.scalars(query.order_by(Workspace.created_at.asc())))
        access_rows.append(
            OrganizationAccess(
                organization=OrganizationRead.model_validate(organization),
                membership=MembershipRead.model_validate(org_membership),
                workspaces=[WorkspaceRead.model_validate(item) for item in workspaces],
            )
        )
    return MeResponse(
        user=UserRead.model_validate(current.user), organizations=access_rows
    )
