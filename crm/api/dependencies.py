from __future__ import annotations

from dataclasses import dataclass
from datetime import timezone
from typing import Annotated

from fastapi import Cookie, Depends, HTTPException, Request, status
from sqlalchemy import and_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from .database import get_db, set_tenant_user
from .models import Membership, Organization, RefreshSession, User, Workspace, utc_now
from .security import (
    ACCESS_COOKIE,
    decode_token,
    require_csrf,
    session_version_matches,
)


INITIAL_PASSWORD_SETUP_CODE = "initial_password_setup_required"
INITIAL_PASSWORD_SETUP_DETAIL = (
    "Choose a new password to finish setting up this account."
)
INTEGRATION_CREDENTIALS_WRITE_PERMISSION = "integrations.credentials.write"


class InitialPasswordSetupRequired(Exception):
    """Stop an authenticated session until its first password is replaced."""


class SessionSecurityEpochMismatch(Exception):
    """Reject a signed token issued before an account-security mutation."""


ROLE_PERMISSIONS: dict[str, set[str]] = {
    "organization_owner": {"*"},
    "organization_admin": {"*"},
    "billing_admin": {"organization.read", "billing.read", "billing.write", "usage.read"},
    "workspace_admin": {"*"},
    "sales": {
        "workspace.read",
        "contacts.read",
        "contacts.write",
        "pipelines.read",
        "opportunities.read",
        "opportunities.write",
        "tasks.read",
        "tasks.write",
        "audit.read",
        "conversations.read",
        "conversations.write",
        "calendars.read",
        "calendars.write",
        "forms.read",
        "workflows.read",
        "ai.read",
        "ai.run",
    },
    "marketing": {
        "workspace.read",
        "contacts.read",
        "contacts.write",
        "pipelines.read",
        "opportunities.read",
        "tasks.read",
        "forms.read",
        "forms.write",
        "workflows.read",
        "workflows.write",
        "conversations.read",
        "conversations.write",
        "calendars.read",
        "ai.read",
        "ai.run",
    },
    "support": {
        "workspace.read",
        "contacts.read",
        "opportunities.read",
        "tasks.read",
        "tasks.write",
        "conversations.read",
        "conversations.write",
        "calendars.read",
    },
    "operations": {
        "workspace.read",
        "contacts.read",
        "pipelines.read",
        "opportunities.read",
        "opportunities.write",
        "tasks.read",
        "tasks.write",
        "usage.read",
        "audit.read",
        "forms.read",
        "forms.write",
        "workflows.read",
        "workflows.write",
        "conversations.read",
        "conversations.write",
        "calendars.read",
        "calendars.write",
        "ai.read",
        "ai.run",
        "ai.write",
    },
    "analyst": {
        "workspace.read",
        "contacts.read",
        "pipelines.read",
        "opportunities.read",
        "tasks.read",
        "usage.read",
        "audit.read",
        "forms.read",
        "workflows.read",
        "conversations.read",
        "calendars.read",
        "ai.read",
    },
    "viewer": {
        "workspace.read",
        "contacts.read",
        "pipelines.read",
        "opportunities.read",
        "tasks.read",
        "forms.read",
        "workflows.read",
        "conversations.read",
        "calendars.read",
        "ai.read",
    },
    "portal_customer": set(),
}


@dataclass(frozen=True)
class CurrentUser:
    user: User
    token_payload: dict[str, object]


@dataclass(frozen=True)
class WorkspaceContext:
    user: User
    workspace: Workspace
    organization: Organization
    membership: Membership


@dataclass(frozen=True)
class OrganizationContext:
    user: User
    organization: Organization
    membership: Membership


def has_permission(membership: Membership, permission: str) -> bool:
    defaults = ROLE_PERMISSIONS.get(membership.role, set())
    return "*" in defaults or permission in defaults or permission in membership.permissions


def require_write_entitlement(organization: Organization, permission: str) -> None:
    if not permission.endswith(".write") or permission.startswith("billing."):
        return
    if organization.status == "active":
        return
    trial_end = organization.trial_ends_at
    if trial_end and trial_end.tzinfo is None:
        trial_end = trial_end.replace(tzinfo=timezone.utc)
    if organization.status == "trialing" and trial_end and trial_end >= utc_now():
        return
    raise HTTPException(
        status_code=402,
        detail="An active CRM subscription or trial is required for changes",
    )


async def get_current_user(
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
    access_token: Annotated[str | None, Cookie(alias=ACCESS_COOKIE)] = None,
) -> CurrentUser:
    if not access_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required"
        )
    payload = decode_token(access_token, "access")
    user = await db.scalar(
        select(User).where(
            User.id == payload["sub"],
            User.deleted_at.is_(None),
            User.is_active.is_(True),
        )
    )
    if not user:
        raise HTTPException(status_code=401, detail="Session user is unavailable")
    if not session_version_matches(payload, user.version):
        raise SessionSecurityEpochMismatch
    if user.password_setup_required:
        await set_tenant_user(db, user.id)
        active_sessions = list(
            await db.scalars(
                select(RefreshSession)
                .where(
                    RefreshSession.user_id == user.id,
                    RefreshSession.revoked_at.is_(None),
                )
                .with_for_update()
            )
        )
        now = utc_now()
        for refresh_session in active_sessions:
            refresh_session.revoked_at = now
        if active_sessions:
            await db.commit()
        raise InitialPasswordSetupRequired
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        require_csrf(request, payload)
    await set_tenant_user(db, user.id)
    return CurrentUser(user=user, token_payload=payload)


CurrentUserDep = Annotated[CurrentUser, Depends(get_current_user)]


async def require_platform_owner(current: CurrentUserDep) -> CurrentUser:
    """Authorize CRM platform operations independently from tenant roles."""

    if not current.user.is_platform_owner:
        raise HTTPException(status_code=404, detail="Platform resource not found")
    return current


PlatformOwnerDep = Annotated[CurrentUser, Depends(require_platform_owner)]


def require_workspace_permission(
    permission: str, *, enforce_write_entitlement: bool = True
):
    async def dependency(
        workspace_id: str,
        current: CurrentUserDep,
        db: Annotated[AsyncSession, Depends(get_db)],
    ) -> WorkspaceContext:
        workspace = await db.scalar(
            select(Workspace).where(
                Workspace.id == workspace_id,
                Workspace.deleted_at.is_(None),
            )
        )
        if not workspace:
            raise HTTPException(status_code=404, detail="Workspace not found")

        memberships = list(
            await db.scalars(
                select(Membership)
                .where(
                    Membership.user_id == current.user.id,
                    Membership.organization_id == workspace.organization_id,
                    Membership.deleted_at.is_(None),
                    or_(
                        Membership.workspace_id == workspace.id,
                        and_(
                            Membership.workspace_id.is_(None),
                            Membership.role.in_(
                                [
                                    "organization_owner",
                                    "organization_admin",
                                    "billing_admin",
                                ]
                            ),
                        ),
                    ),
                )
                # Prefer an explicit workspace assignment without relying on
                # database-specific NULL ordering. If that role does not grant
                # the action, an organization-wide admin grant can still apply.
                .order_by(Membership.workspace_id.is_(None).asc())
            )
        )
        membership = next(
            (item for item in memberships if has_permission(item, permission)), None
        )
        if not membership:
            # Avoid confirming a tenant identifier to a caller who cannot use it.
            raise HTTPException(status_code=404, detail="Workspace not found")

        organization = await db.scalar(
            select(Organization).where(
                Organization.id == workspace.organization_id,
                Organization.deleted_at.is_(None),
            )
        )
        if not organization:
            raise HTTPException(status_code=404, detail="Workspace not found")
        if enforce_write_entitlement:
            require_write_entitlement(organization, permission)
        return WorkspaceContext(
            user=current.user,
            workspace=workspace,
            organization=organization,
            membership=membership,
        )

    return dependency


def require_organization_permission(permission: str):
    async def dependency(
        organization_id: str,
        current: CurrentUserDep,
        db: Annotated[AsyncSession, Depends(get_db)],
    ) -> OrganizationContext:
        membership = await db.scalar(
            select(Membership).where(
                Membership.user_id == current.user.id,
                Membership.organization_id == organization_id,
                Membership.workspace_id.is_(None),
                Membership.deleted_at.is_(None),
            )
        )
        if not membership or not has_permission(membership, permission):
            raise HTTPException(status_code=404, detail="Organization not found")
        organization = await db.scalar(
            select(Organization).where(
                Organization.id == organization_id,
                Organization.deleted_at.is_(None),
            )
        )
        if not organization:
            raise HTTPException(status_code=404, detail="Organization not found")
        require_write_entitlement(organization, permission)
        return OrganizationContext(
            user=current.user, organization=organization, membership=membership
        )

    return dependency
