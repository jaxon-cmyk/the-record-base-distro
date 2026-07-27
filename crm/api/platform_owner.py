from __future__ import annotations

import argparse
import asyncio
import sys

from sqlalchemy import select

from .database import SessionFactory
from .models import AuditEvent, Membership, User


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
        description="Grant or revoke the protected CRM platform-owner role."
    )
    parser.add_argument("action", choices=("grant", "revoke"))
    parser.add_argument("--email", required=True, help="Exact verified CRM login email")
    parser.add_argument(
        "--confirm",
        required=True,
        choices=("GRANT_PLATFORM_OWNER", "REVOKE_PLATFORM_OWNER"),
        help="Explicit operator confirmation",
    )
    args = parser.parse_args()
    expected = "GRANT_PLATFORM_OWNER" if args.action == "grant" else "REVOKE_PLATFORM_OWNER"
    if args.confirm != expected:
        parser.error(f"{args.action} requires --confirm {expected}")
    raise SystemExit(asyncio.run(set_platform_owner(args.email, enabled=args.action == "grant")))


if __name__ == "__main__":
    main()
