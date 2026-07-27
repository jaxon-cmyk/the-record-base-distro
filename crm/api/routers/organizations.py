from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..database import get_db
from ..dependencies import (
    CurrentUserDep,
    OrganizationContext,
    WorkspaceContext,
    require_organization_permission,
    require_workspace_permission,
)
from ..models import Membership, Organization, PlanVersion, User, Workspace
from ..schemas import (
    MemberCreate,
    MembershipRead,
    OrganizationRead,
    WorkspaceCreate,
    WorkspaceRead,
)
from ..services import create_workspace_foundation, record_audit, slugify


router = APIRouter(tags=["tenancy"])


@router.get("/organizations", response_model=list[OrganizationRead])
async def list_organizations(
    current: CurrentUserDep,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[Organization]:
    organization_ids = select(Membership.organization_id).where(
        Membership.user_id == current.user.id,
        Membership.deleted_at.is_(None),
    )
    result = await db.scalars(
        select(Organization)
        .where(
            Organization.id.in_(organization_ids),
            Organization.deleted_at.is_(None),
        )
        .order_by(Organization.created_at.asc())
    )
    return list(result)


@router.get(
    "/organizations/{organization_id}/workspaces", response_model=list[WorkspaceRead]
)
async def list_workspaces(
    context: Annotated[
        OrganizationContext, Depends(require_organization_permission("organization.read"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[Workspace]:
    result = await db.scalars(
        select(Workspace)
        .where(
            Workspace.organization_id == context.organization.id,
            Workspace.deleted_at.is_(None),
        )
        .order_by(Workspace.created_at.asc())
    )
    return list(result)


@router.post(
    "/organizations/{organization_id}/workspaces",
    response_model=WorkspaceRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_workspace(
    payload: WorkspaceCreate,
    request: Request,
    context: Annotated[
        OrganizationContext,
        Depends(require_organization_permission("workspaces.write")),
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Workspace:
    locked_organization = await db.scalar(
        select(Organization)
        .where(Organization.id == context.organization.id)
        .with_for_update()
    )
    if not locked_organization:
        raise HTTPException(status_code=404, detail="Organization not found")
    plan = await db.scalar(
        select(PlanVersion).where(
            PlanVersion.code == locked_organization.plan_code,
            PlanVersion.version == locked_organization.plan_version,
        )
    )
    if not plan:
        raise HTTPException(status_code=409, detail="Organization plan is unavailable")
    workspace_limit = int(plan.entitlements.get("workspaces", 1))
    existing_count = await db.scalar(
        select(func.count(Workspace.id)).where(
            Workspace.organization_id == context.organization.id,
            Workspace.deleted_at.is_(None),
        )
    )
    if workspace_limit >= 0 and int(existing_count or 0) >= workspace_limit:
        raise HTTPException(status_code=403, detail="Workspace plan limit reached")

    base_slug = slugify(payload.slug or payload.name)
    candidate = base_slug
    suffix = 1
    while await db.scalar(
        select(Workspace.id).where(
            Workspace.organization_id == context.organization.id,
            Workspace.slug == candidate,
        )
    ):
        suffix += 1
        candidate = f"{base_slug[:72]}-{suffix}"
    workspace, _ = await create_workspace_foundation(
        db,
        organization_id=context.organization.id,
        owner_user_id=context.user.id,
        name=payload.name.strip(),
        slug=candidate,
        timezone_name=payload.timezone,
        currency=payload.currency,
    )
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=workspace.id,
        actor_user_id=context.user.id,
        action="workspace.created",
        target_type="workspace",
        target_id=workspace.id,
        after={"name": workspace.name, "slug": workspace.slug},
        request_id=getattr(request.state, "request_id", None),
    )
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(status_code=409, detail="Workspace already exists") from exc
    await db.refresh(workspace)
    return workspace


@router.get("/workspaces/{workspace_id}", response_model=WorkspaceRead)
async def get_workspace(
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("workspace.read"))
    ],
) -> Workspace:
    return context.workspace


@router.get(
    "/workspaces/{workspace_id}/members", response_model=list[MembershipRead]
)
async def list_members(
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("members.read"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[Membership]:
    result = await db.scalars(
        select(Membership)
        .where(
            Membership.workspace_id == context.workspace.id,
            Membership.deleted_at.is_(None),
        )
        .order_by(Membership.created_at.asc())
    )
    return list(result)


@router.post(
    "/workspaces/{workspace_id}/members",
    response_model=MembershipRead,
    status_code=status.HTTP_201_CREATED,
)
async def add_member(
    payload: MemberCreate,
    request: Request,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("members.write"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Membership:
    if payload.role in {"organization_owner", "organization_admin", "billing_admin"}:
        raise HTTPException(
            status_code=422,
            detail="Organization roles cannot be assigned at workspace scope",
        )
    user = await db.scalar(
        select(User).where(
            User.email == payload.email.lower(),
            User.deleted_at.is_(None),
            User.is_active.is_(True),
        )
    )
    if not user:
        raise HTTPException(
            status_code=404,
            detail="CRM user not found; invitation delivery is not enabled yet",
        )
    locked_organization = await db.scalar(
        select(Organization)
        .where(Organization.id == context.organization.id)
        .with_for_update()
    )
    if not locked_organization:
        raise HTTPException(status_code=404, detail="Organization not found")
    existing = await db.scalar(
        select(Membership).where(
            Membership.user_id == user.id,
            Membership.workspace_id == context.workspace.id,
            Membership.deleted_at.is_(None),
        )
    )
    if existing:
        raise HTTPException(status_code=409, detail="User is already a workspace member")
    if payload.role != "portal_customer":
        already_staff = await db.scalar(
            select(Membership.id).where(
                Membership.organization_id == context.organization.id,
                Membership.user_id == user.id,
                Membership.role != "portal_customer",
                Membership.deleted_at.is_(None),
            )
        )
        if not already_staff:
            plan = await db.scalar(
                select(PlanVersion).where(
                    PlanVersion.code == locked_organization.plan_code,
                    PlanVersion.version == locked_organization.plan_version,
                )
            )
            if not plan:
                raise HTTPException(
                    status_code=409, detail="Organization plan is unavailable"
                )
            staff_limit = int(plan.entitlements.get("staff", 1))
            staff_count = await db.scalar(
                select(func.count(func.distinct(Membership.user_id))).where(
                    Membership.organization_id == context.organization.id,
                    Membership.role != "portal_customer",
                    Membership.deleted_at.is_(None),
                )
            )
            if staff_limit >= 0 and int(staff_count or 0) >= staff_limit:
                raise HTTPException(status_code=403, detail="Staff plan limit reached")
    membership = Membership(
        user_id=user.id,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        role=payload.role,
        permissions=payload.permissions,
    )
    db.add(membership)
    await db.flush()
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        actor_user_id=context.user.id,
        action="membership.created",
        target_type="membership",
        target_id=membership.id,
        after={"user_id": user.id, "role": membership.role},
        request_id=getattr(request.state, "request_id", None),
    )
    await db.commit()
    await db.refresh(membership)
    return membership
