from __future__ import annotations

from datetime import timedelta, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..alpha_services import add_outbox, require_idempotency_key
from ..database import get_db, set_invitation_token_hash, set_tenant_user
from ..dependencies import (
    InitialPasswordSetupRequired,
    OrganizationContext,
    SessionSecurityEpochMismatch,
    require_organization_permission,
)
from ..models import (
    Membership,
    Organization,
    OrganizationInvitation,
    PlanVersion,
    User,
    Workspace,
    new_uuid,
    utc_now,
)
from ..schemas import InvitationAccept, InvitationCreate, InvitationRead, MessageResponse
from ..security import (
    ACCESS_COOKIE,
    decode_token,
    create_action_token,
    hash_password_async,
    hash_token,
    require_csrf,
    session_version_matches,
)
from ..services import record_audit


router = APIRouter(tags=["tenancy"])
ORG_ROLES = {"organization_admin", "billing_admin"}
WORKSPACE_ROLES = {
    "workspace_admin",
    "sales",
    "marketing",
    "support",
    "operations",
    "analyst",
    "viewer",
    "portal_customer",
}


def _as_utc(value):
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


async def _check_staff_limit(
    db: AsyncSession, organization: Organization, *, email: str, role: str
) -> None:
    if role == "portal_customer":
        return
    existing_user = await db.scalar(select(User).where(User.email == email))
    if existing_user and await db.scalar(
        select(Membership.id).where(
            Membership.organization_id == organization.id,
            Membership.user_id == existing_user.id,
            Membership.role != "portal_customer",
            Membership.deleted_at.is_(None),
        )
    ):
        return
    plan = await db.scalar(
        select(PlanVersion).where(
            PlanVersion.code == organization.plan_code,
            PlanVersion.version == organization.plan_version,
        )
    )
    if not plan:
        raise HTTPException(status_code=409, detail="Organization plan is unavailable")
    staff_limit = int(plan.entitlements.get("staff", 1))
    staff_count = int(
        await db.scalar(
            select(func.count(func.distinct(Membership.user_id))).where(
                Membership.organization_id == organization.id,
                Membership.role != "portal_customer",
                Membership.deleted_at.is_(None),
            )
        )
        or 0
    )
    pending_count = int(
        await db.scalar(
            select(func.count(func.distinct(OrganizationInvitation.email))).where(
                OrganizationInvitation.organization_id == organization.id,
                OrganizationInvitation.status == "pending",
                OrganizationInvitation.role != "portal_customer",
                OrganizationInvitation.expires_at > utc_now(),
                OrganizationInvitation.email != email,
            )
        )
        or 0
    )
    if staff_limit >= 0 and staff_count + pending_count >= staff_limit:
        raise HTTPException(status_code=403, detail="Staff plan limit reached")


@router.get(
    "/organizations/{organization_id}/invitations",
    response_model=list[InvitationRead],
)
async def list_invitations(
    context: Annotated[
        OrganizationContext, Depends(require_organization_permission("members.read"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[InvitationRead]:
    rows = list(
        await db.scalars(
            select(OrganizationInvitation)
            .where(OrganizationInvitation.organization_id == context.organization.id)
            .order_by(OrganizationInvitation.created_at.desc())
        )
    )
    return [InvitationRead.model_validate(row) for row in rows]


@router.post(
    "/organizations/{organization_id}/invitations",
    response_model=InvitationRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_invitation(
    payload: InvitationCreate,
    request: Request,
    context: Annotated[
        OrganizationContext, Depends(require_organization_permission("members.write"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> InvitationRead:
    key = require_idempotency_key(request)
    existing = await db.scalar(
        select(OrganizationInvitation).where(
            OrganizationInvitation.organization_id == context.organization.id,
            OrganizationInvitation.idempotency_key == key,
        )
    )
    if existing:
        if (
            existing.email != str(payload.email).lower()
            or existing.role != payload.role
            or existing.workspace_ids != list(dict.fromkeys(payload.workspace_ids))
            or existing.permissions != payload.permissions
        ):
            raise HTTPException(status_code=409, detail="Idempotency-Key payload conflict")
        return InvitationRead.model_validate(existing)
    if payload.role == "organization_owner":
        raise HTTPException(status_code=422, detail="Organization owner cannot be invited")
    if payload.role in ORG_ROLES and payload.workspace_ids:
        raise HTTPException(status_code=422, detail="Organization roles cannot be workspace-scoped")
    if payload.role in WORKSPACE_ROLES and not payload.workspace_ids:
        raise HTTPException(status_code=422, detail="Workspace role requires workspace_ids")
    if payload.role not in ORG_ROLES | WORKSPACE_ROLES:
        raise HTTPException(status_code=422, detail="Invitation role is invalid")
    workspace_ids = list(dict.fromkeys(payload.workspace_ids))
    if workspace_ids:
        valid_ids = set(
            await db.scalars(
                select(Workspace.id).where(
                    Workspace.organization_id == context.organization.id,
                    Workspace.id.in_(workspace_ids),
                    Workspace.deleted_at.is_(None),
                )
            )
        )
        if valid_ids != set(workspace_ids):
            raise HTTPException(status_code=422, detail="Invitation contains an invalid workspace")

    organization = await db.scalar(
        select(Organization)
        .where(Organization.id == context.organization.id)
        .with_for_update()
    )
    if not organization:
        raise HTTPException(status_code=404, detail="Organization not found")
    email = str(payload.email).lower()
    prior = list(
        await db.scalars(
            select(OrganizationInvitation)
            .where(
                OrganizationInvitation.organization_id == organization.id,
                OrganizationInvitation.email == email,
                OrganizationInvitation.status == "pending",
            )
            .with_for_update()
        )
    )
    for item in prior:
        item.status = "superseded"
    await _check_staff_limit(db, organization, email=email, role=payload.role)
    invitation_id = new_uuid()
    raw = create_action_token(
        invitation_id, "organization_invitation", email
    )
    invitation = OrganizationInvitation(
        id=invitation_id,
        organization_id=organization.id,
        email=email,
        role=payload.role,
        workspace_ids=workspace_ids,
        permissions=payload.permissions,
        token_hash=hash_token(raw),
        expires_at=utc_now() + timedelta(days=7),
        invited_by_user_id=context.user.id,
        idempotency_key=key,
    )
    db.add(invitation)
    await db.flush()
    add_outbox(
        db,
        organization_id=organization.id,
        workspace_id=workspace_ids[0] if len(workspace_ids) == 1 else None,
        event_type="organization.invitation.requested",
        aggregate_type="organization_invitation",
        aggregate_id=invitation.id,
        payload={
            "email": email,
            "action_token_id": invitation.id,
            "purpose": "organization_invitation",
            "expires_in_seconds": 604_800,
            "role": payload.role,
        },
    )
    record_audit(
        db,
        organization_id=organization.id,
        workspace_id=None,
        actor_user_id=context.user.id,
        action="invitation.created",
        target_type="organization_invitation",
        target_id=invitation.id,
        after={"email": email, "role": payload.role, "workspace_ids": workspace_ids},
        request_id=getattr(request.state, "request_id", None),
    )
    await db.commit()
    await db.refresh(invitation)
    return InvitationRead.model_validate(invitation)


@router.post("/invitations/accept", response_model=MessageResponse)
async def accept_invitation(
    payload: InvitationAccept,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    await set_invitation_token_hash(db, hash_token(payload.token))
    invitation = await db.scalar(
        select(OrganizationInvitation)
        .where(OrganizationInvitation.token_hash == hash_token(payload.token))
        .with_for_update()
    )
    if (
        not invitation
        or invitation.status != "pending"
        or _as_utc(invitation.expires_at) <= utc_now()
    ):
        raise HTTPException(status_code=400, detail="Invalid or expired invitation")
    organization = await db.scalar(
        select(Organization)
        .where(Organization.id == invitation.organization_id)
        .with_for_update()
    )
    if not organization:
        raise HTTPException(status_code=400, detail="Invalid or expired invitation")
    user = await db.scalar(select(User).where(User.email == invitation.email))
    if not user:
        if not payload.full_name or not payload.password:
            raise HTTPException(
                status_code=422,
                detail="full_name and password are required for a new CRM account",
            )
        user = User(
            email=invitation.email,
            full_name=payload.full_name.strip(),
            password_hash=await hash_password_async(payload.password),
            email_verified_at=utc_now(),
        )
        db.add(user)
        await db.flush()
    elif not user.is_active or user.deleted_at:
        raise HTTPException(status_code=400, detail="Invalid or expired invitation")
    else:
        access_token = request.cookies.get(ACCESS_COOKIE)
        if not access_token:
            raise HTTPException(
                status_code=401,
                detail="Sign in to the invited CRM account before accepting",
            )
        session_payload = decode_token(access_token, "access")
        require_csrf(request, session_payload)
        if session_payload.get("sub") != user.id:
            raise HTTPException(
                status_code=403,
                detail="Invitation belongs to a different CRM account",
            )
        if not session_version_matches(session_payload, user.version):
            raise SessionSecurityEpochMismatch
        if user.password_setup_required:
            raise InitialPasswordSetupRequired
    await set_tenant_user(db, user.id)
    await _check_staff_limit(db, organization, email=user.email, role=invitation.role)

    scopes = [None] if invitation.role in ORG_ROLES else invitation.workspace_ids
    created_memberships: list[Membership] = []
    for workspace_id in scopes:
        existing = await db.scalar(
            select(Membership).where(
                Membership.user_id == user.id,
                Membership.organization_id == organization.id,
                Membership.workspace_id == workspace_id
                if workspace_id is not None
                else Membership.workspace_id.is_(None),
                Membership.deleted_at.is_(None),
            )
        )
        if existing:
            existing.role = invitation.role
            existing.permissions = invitation.permissions
            existing.version += 1
            created_memberships.append(existing)
            continue
        membership = Membership(
            user_id=user.id,
            organization_id=organization.id,
            workspace_id=workspace_id,
            role=invitation.role,
            permissions=invitation.permissions,
        )
        db.add(membership)
        created_memberships.append(membership)
    await db.flush()
    invitation.status = "accepted"
    invitation.accepted_at = utc_now()
    record_audit(
        db,
        organization_id=organization.id,
        workspace_id=None,
        actor_user_id=user.id,
        action="invitation.accepted",
        target_type="organization_invitation",
        target_id=invitation.id,
        after={"user_id": user.id, "membership_ids": [m.id for m in created_memberships]},
        request_id=getattr(request.state, "request_id", None),
    )
    add_outbox(
        db,
        organization_id=organization.id,
        workspace_id=None,
        event_type="organization.invitation.accepted",
        aggregate_type="organization_invitation",
        aggregate_id=invitation.id,
        payload={"user_id": user.id},
    )
    await db.commit()
    return MessageResponse(message="Invitation accepted. You can now sign in.")
