from __future__ import annotations

import argparse
import asyncio
import getpass
import secrets
import sys
from datetime import timedelta

from sqlalchemy import select

from .database import SessionFactory, set_tenant_user
from .models import (
    AuditEvent,
    AuthActionToken,
    Membership,
    Organization,
    PlanVersion,
    RefreshSession,
    User,
    new_uuid,
    utc_now,
)
from .security import create_action_token, hash_password_async, hash_token
from .services import create_workspace_foundation


def _validate_password(password: str) -> None:
    if len(password) < 12 or not any(char.isalpha() for char in password) or not any(
        char.isdigit() for char in password
    ):
        raise ValueError("Password must contain at least 12 characters, a letter, and a number.")


async def create_platform_owner(email: str, full_name: str, password: str) -> int:
    normalized_email = email.strip().lower()
    _validate_password(password)
    async with SessionFactory() as session:
        if await session.scalar(select(User.id).where(User.email == normalized_email)):
            print("CRM user already exists; use the grant action instead.", file=sys.stderr)
            return 2
        plan = await session.scalar(
            select(PlanVersion)
            .where(PlanVersion.code == "enterprise", PlanVersion.active.is_(True))
            .order_by(PlanVersion.version.desc())
        )
        if not plan:
            print("Enterprise plan configuration is missing; run CRM migrations first.", file=sys.stderr)
            return 5
        now = utc_now()
        user = User(
            email=normalized_email,
            full_name=full_name.strip(),
            password_hash=await hash_password_async(password),
            email_verified_at=now,
            is_platform_owner=True,
        )
        session.add(user)
        await session.flush()
        organization = await session.scalar(
            select(Organization).where(
                Organization.slug == "crm-platform-operations",
                Organization.is_internal.is_(True),
                Organization.deleted_at.is_(None),
            )
        )
        if not organization:
            organization = Organization(
                name="CRM Platform Operations",
                slug="crm-platform-operations",
                plan_code=plan.code,
                plan_version=plan.version,
                status="active",
                is_internal=True,
            )
            session.add(organization)
            await session.flush()
        session.add(
            Membership(
                user_id=user.id,
                organization_id=organization.id,
                workspace_id=None,
                role="organization_owner",
            )
        )
        await session.flush()
        await set_tenant_user(session, user.id)
        workspace, _ = await create_workspace_foundation(
            session,
            organization_id=organization.id,
            owner_user_id=user.id,
            name="Platform Operations",
            slug=f"platform-operations-{user.id[:8]}",
        )
        session.add(
            AuditEvent(
                organization_id=organization.id,
                workspace_id=workspace.id,
                actor_user_id=user.id,
                action="platform_owner.created",
                target_type="user",
                target_id=user.id,
                before=None,
                after={"is_platform_owner": True, "operator": "out_of_band_cli"},
                request_id="platform-owner-cli",
            )
        )
        await session.commit()
        print(
            f"Created dedicated platform owner {normalized_email}. "
            "Sign in through /crm/login; the account opens the protected /crm/admin console."
        )
        return 0


async def create_platform_owner_setup(
    email: str, full_name: str, *, expires_hours: int = 24
) -> tuple[int, str | None]:
    """Create a platform owner with a single-use first-login credential."""

    normalized_email = email.strip().lower()
    async with SessionFactory() as session:
        if await session.scalar(select(User.id).where(User.email == normalized_email)):
            print("CRM user already exists; use reissue-setup when eligible.", file=sys.stderr)
            return 2, None
        plan = await session.scalar(
            select(PlanVersion)
            .where(PlanVersion.code == "enterprise", PlanVersion.active.is_(True))
            .order_by(PlanVersion.version.desc())
        )
        if not plan:
            print("Enterprise plan configuration is missing; run CRM migrations first.", file=sys.stderr)
            return 5, None
        now = utc_now()
        user = User(
            email=normalized_email,
            full_name=full_name.strip(),
            password_hash=await hash_password_async(secrets.token_urlsafe(64)),
            email_verified_at=now,
            is_platform_owner=True,
            password_setup_required=True,
        )
        session.add(user)
        await session.flush()
        organization = await session.scalar(
            select(Organization).where(
                Organization.slug == "crm-platform-operations",
                Organization.is_internal.is_(True),
                Organization.deleted_at.is_(None),
            )
        )
        if not organization:
            organization = Organization(
                name="CRM Platform Operations",
                slug="crm-platform-operations",
                plan_code=plan.code,
                plan_version=plan.version,
                status="active",
                is_internal=True,
            )
            session.add(organization)
            await session.flush()
        session.add(
            Membership(
                user_id=user.id,
                organization_id=organization.id,
                workspace_id=None,
                role="organization_owner",
            )
        )
        await session.flush()
        await set_tenant_user(session, user.id)
        workspace, _ = await create_workspace_foundation(
            session,
            organization_id=organization.id,
            owner_user_id=user.id,
            name="Platform Operations",
            slug=f"platform-operations-{user.id[:8]}",
        )
        token_id = new_uuid()
        raw = create_action_token(token_id, "initial_password_setup", user.id)
        session.add(
            AuthActionToken(
                id=token_id,
                user_id=user.id,
                purpose="initial_password_setup",
                token_hash=hash_token(raw),
                expires_at=now + timedelta(hours=expires_hours),
            )
        )
        session.add(
            AuditEvent(
                organization_id=organization.id,
                workspace_id=workspace.id,
                actor_user_id=user.id,
                action="platform_owner.created",
                target_type="user",
                target_id=user.id,
                before=None,
                after={
                    "is_platform_owner": True,
                    "password_setup_required": True,
                    "operator": "out_of_band_cli",
                },
                request_id="platform-owner-cli",
            )
        )
        await session.commit()
        print(f"Created dedicated platform owner {normalized_email} with one-time setup.")
        return 0, raw


async def reissue_platform_owner_setup(
    email: str, *, expires_hours: int = 24
) -> tuple[int, str | None]:
    normalized_email = email.strip().lower()
    async with SessionFactory() as session:
        user = await session.scalar(
            select(User).where(User.email == normalized_email, User.deleted_at.is_(None))
        )
        if not user or not user.is_platform_owner:
            print("Dedicated CRM platform owner not found.", file=sys.stderr)
            return 2, None
        if not user.password_setup_required:
            print(
                "Initial setup is already complete; use the normal password-reset flow.",
                file=sys.stderr,
            )
            return 3, None
        await set_tenant_user(session, user.id)
        now = utc_now()
        active = list(
            await session.scalars(
                select(AuthActionToken)
                .where(
                    AuthActionToken.user_id == user.id,
                    AuthActionToken.purpose == "initial_password_setup",
                    AuthActionToken.used_at.is_(None),
                )
                .with_for_update()
            )
        )
        for item in active:
            item.used_at = now
        token_id = new_uuid()
        raw = create_action_token(token_id, "initial_password_setup", user.id)
        session.add(
            AuthActionToken(
                id=token_id,
                user_id=user.id,
                purpose="initial_password_setup",
                token_hash=hash_token(raw),
                expires_at=now + timedelta(hours=expires_hours),
            )
        )
        membership = await session.scalar(
            select(Membership)
            .where(Membership.user_id == user.id, Membership.deleted_at.is_(None))
            .order_by(Membership.workspace_id.is_(None).desc())
        )
        if membership:
            session.add(
                AuditEvent(
                    organization_id=membership.organization_id,
                    workspace_id=membership.workspace_id,
                    actor_user_id=user.id,
                    action="auth.initial_password_setup_reissued",
                    target_type="user",
                    target_id=user.id,
                    before={"active_setup_credentials": len(active)},
                    after={"expires_hours": expires_hours},
                    request_id="platform-owner-cli",
                )
            )
        await session.commit()
        print(f"Reissued one-time password setup for {normalized_email}.")
        return 0, raw


async def reset_platform_owner_password(email: str, password: str) -> int:
    """Rotate an existing CRM platform owner's password and revoke its sessions."""

    normalized_email = email.strip().lower()
    _validate_password(password)
    async with SessionFactory() as session:
        user = await session.scalar(
            select(User)
            .where(User.email == normalized_email, User.deleted_at.is_(None))
            .with_for_update()
        )
        if not user or not user.is_platform_owner or not user.is_active:
            print("Active dedicated CRM platform owner not found.", file=sys.stderr)
            return 2

        await set_tenant_user(session, user.id)
        membership = await session.scalar(
            select(Membership)
            .where(
                Membership.user_id == user.id,
                Membership.workspace_id.is_(None),
                Membership.deleted_at.is_(None),
            )
            .order_by(Membership.created_at.asc())
        )
        if not membership:
            print("CRM platform owner has no organization membership.", file=sys.stderr)
            return 3

        now = utc_now()
        active_sessions = list(
            await session.scalars(
                select(RefreshSession)
                .where(
                    RefreshSession.user_id == user.id,
                    RefreshSession.revoked_at.is_(None),
                )
                .with_for_update()
            )
        )
        for refresh_session in active_sessions:
            refresh_session.revoked_at = now

        active_action_tokens = list(
            await session.scalars(
                select(AuthActionToken)
                .where(
                    AuthActionToken.user_id == user.id,
                    AuthActionToken.purpose.in_(("initial_password_setup", "password_reset")),
                    AuthActionToken.used_at.is_(None),
                )
                .with_for_update()
            )
        )
        for token in active_action_tokens:
            token.used_at = now

        setup_was_required = user.password_setup_required
        user.password_hash = await hash_password_async(password)
        user.password_setup_required = False
        user.version += 1
        session.add(
            AuditEvent(
                organization_id=membership.organization_id,
                workspace_id=None,
                actor_user_id=user.id,
                action="auth.platform_owner_password_rotated",
                target_type="user",
                target_id=user.id,
                before={"password_setup_required": setup_was_required},
                after={
                    "password_setup_required": False,
                    "revoked_sessions": len(active_sessions),
                    "invalidated_action_tokens": len(active_action_tokens),
                    "operator": "out_of_band_cli",
                },
                request_id="platform-owner-cli",
            )
        )
        await session.commit()
        print(
            f"Rotated the dedicated CRM platform-owner password for {normalized_email}; "
            "all existing CRM sessions and password-setup/reset credentials were revoked."
        )
        return 0


async def set_platform_owner(email: str, *, enabled: bool) -> int:
    normalized_email = email.strip().lower()
    async with SessionFactory() as session:
        user = await session.scalar(
            select(User).where(User.email == normalized_email, User.deleted_at.is_(None))
        )
        if not user:
            print("CRM user not found. Create and verify the account through /crm/signup first.", file=sys.stderr)
            return 2
        if not user.email_verified_at:
            print("CRM user email must be verified before platform-owner access is granted.", file=sys.stderr)
            return 3
        membership = await session.scalar(
            select(Membership)
            .where(
                Membership.user_id == user.id,
                Membership.workspace_id.is_(None),
                Membership.deleted_at.is_(None),
            )
            .order_by(Membership.created_at.asc())
        )
        if not membership:
            print("CRM user has no organization membership; refusing owner promotion.", file=sys.stderr)
            return 4
        before = user.is_platform_owner
        if before == enabled:
            print(f"No change: {normalized_email} platform-owner={str(enabled).lower()}.")
            return 0
        user.is_platform_owner = enabled
        user.version += 1
        session.add(
            AuditEvent(
                organization_id=membership.organization_id,
                workspace_id=None,
                actor_user_id=user.id,
                action="platform_owner.granted" if enabled else "platform_owner.revoked",
                target_type="user",
                target_id=user.id,
                before={"is_platform_owner": before},
                after={"is_platform_owner": enabled, "operator": "out_of_band_cli"},
                request_id="platform-owner-cli",
            )
        )
        await session.commit()
        print(
            f"Updated {normalized_email}: platform-owner={str(enabled).lower()}. "
            "Sign out and sign back in through /crm/login."
        )
        return 0


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Create, set up, reset, grant, or revoke the protected CRM platform-owner role."
    )
    parser.add_argument(
        "action",
        choices=("create", "create-setup", "reissue-setup", "reset-password", "grant", "revoke"),
    )
    parser.add_argument("--email", required=True, help="Exact verified CRM login email")
    parser.add_argument("--full-name", help="Required display name for a new owner")
    parser.add_argument(
        "--confirm",
        required=True,
        choices=(
            "CREATE_PLATFORM_OWNER",
            "CREATE_PLATFORM_OWNER_SETUP",
            "REISSUE_PLATFORM_OWNER_SETUP",
            "RESET_PLATFORM_OWNER_PASSWORD",
            "GRANT_PLATFORM_OWNER",
            "REVOKE_PLATFORM_OWNER",
        ),
        help="Explicit operator confirmation",
    )
    args = parser.parse_args()
    expected = {
        "create": "CREATE_PLATFORM_OWNER",
        "create-setup": "CREATE_PLATFORM_OWNER_SETUP",
        "reissue-setup": "REISSUE_PLATFORM_OWNER_SETUP",
        "reset-password": "RESET_PLATFORM_OWNER_PASSWORD",
        "grant": "GRANT_PLATFORM_OWNER",
        "revoke": "REVOKE_PLATFORM_OWNER",
    }[args.action]
    if args.confirm != expected:
        parser.error(f"{args.action} requires --confirm {expected}")
    if args.action in {"create", "create-setup"}:
        if not args.full_name or not args.full_name.strip():
            parser.error(f"{args.action} requires --full-name")
    if args.action == "create-setup":
        code, raw = asyncio.run(create_platform_owner_setup(args.email, args.full_name))
        if raw:
            print("One-time setup credential (shown once):")
            print(raw)
            print(
                "At /crm/login, enter the owner email and this credential. "
                "Then choose the new permanent password."
            )
        raise SystemExit(code)
    if args.action == "reissue-setup":
        code, raw = asyncio.run(reissue_platform_owner_setup(args.email))
        if raw:
            print("Replacement one-time setup credential (shown once):")
            print(raw)
        raise SystemExit(code)
    if args.action == "create":
        password = getpass.getpass("New platform-owner password: ")
        confirmation = getpass.getpass("Confirm password: ")
        if password != confirmation:
            parser.error("passwords do not match")
        try:
            code = asyncio.run(create_platform_owner(args.email, args.full_name, password))
        except ValueError as exc:
            parser.error(str(exc))
        raise SystemExit(code)
    if args.action == "reset-password":
        password = getpass.getpass("New platform-owner password: ")
        confirmation = getpass.getpass("Confirm password: ")
        if password != confirmation:
            parser.error("passwords do not match")
        try:
            code = asyncio.run(reset_platform_owner_password(args.email, password))
        except ValueError as exc:
            parser.error(str(exc))
        raise SystemExit(code)
    raise SystemExit(asyncio.run(set_platform_owner(args.email, enabled=args.action == "grant")))


if __name__ == "__main__":
    main()
