from __future__ import annotations

import base64
import json
import re
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import inspect
from sqlalchemy.ext.asyncio import AsyncSession

from .models import (
    AuditEvent,
    AIWorkspacePolicy,
    Membership,
    Pipeline,
    PipelineStage,
    UsageBudget,
    Workspace,
    new_uuid,
    utc_now,
)


def slugify(value: str) -> str:
    value = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return value[:80] or f"workspace-{new_uuid()[:8]}"


def encode_cursor(created_at: datetime, entity_id: str) -> str:
    payload = json.dumps(
        {"created_at": created_at.astimezone(timezone.utc).isoformat(), "id": entity_id},
        separators=(",", ":"),
    ).encode("utf-8")
    return base64.urlsafe_b64encode(payload).decode("ascii").rstrip("=")


def decode_cursor(cursor: str) -> tuple[datetime, str]:
    try:
        payload = json.loads(
            base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4)).decode("utf-8")
        )
        created_at = datetime.fromisoformat(payload["created_at"])
        if created_at.tzinfo is None:
            created_at = created_at.replace(tzinfo=timezone.utc)
        return created_at, str(payload["id"])
    except (ValueError, KeyError, TypeError, json.JSONDecodeError) as exc:
        raise ValueError("Invalid cursor") from exc


def model_snapshot(instance: object) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for column in inspect(instance.__class__).columns:
        value = getattr(instance, column.key)
        if isinstance(value, datetime):
            value = value.isoformat()
        result[column.key] = value
    return result


def record_audit(
    session: AsyncSession,
    *,
    organization_id: str,
    workspace_id: str | None,
    actor_user_id: str | None,
    action: str,
    target_type: str,
    target_id: str | None,
    before: dict[str, Any] | None = None,
    after: dict[str, Any] | None = None,
    request_id: str | None = None,
) -> None:
    session.add(
        AuditEvent(
            organization_id=organization_id,
            workspace_id=workspace_id,
            actor_user_id=actor_user_id,
            action=action,
            target_type=target_type,
            target_id=target_id,
            before=before,
            after=after,
            request_id=request_id,
        )
    )


async def create_workspace_foundation(
    session: AsyncSession,
    *,
    organization_id: str,
    owner_user_id: str,
    name: str,
    slug: str,
    timezone_name: str = "America/New_York",
    currency: str = "USD",
) -> tuple[Workspace, Membership]:
    """Create every invariant required for a usable, spend-safe workspace."""

    workspace = Workspace(
        organization_id=organization_id,
        name=name,
        slug=slug,
        timezone=timezone_name,
        currency=currency,
    )
    session.add(workspace)
    await session.flush()

    membership = Membership(
        user_id=owner_user_id,
        organization_id=organization_id,
        workspace_id=workspace.id,
        role="workspace_admin",
    )
    session.add(membership)

    pipeline = Pipeline(workspace_id=workspace.id, name="Sales Pipeline", is_default=True)
    session.add(pipeline)
    await session.flush()
    session.add_all(
        [
            PipelineStage(
                workspace_id=workspace.id,
                pipeline_id=pipeline.id,
                name="New Lead",
                position=0,
                probability=10,
            ),
            PipelineStage(
                workspace_id=workspace.id,
                pipeline_id=pipeline.id,
                name="Qualified",
                position=1,
                probability=40,
            ),
            PipelineStage(
                workspace_id=workspace.id,
                pipeline_id=pipeline.id,
                name="Won",
                position=2,
                probability=100,
            ),
        ]
    )
    now = utc_now()
    session.add(
        AIWorkspacePolicy(
            workspace_id=workspace.id,
            business_name=name,
            mode="observe",
            kill_switch=False,
        )
    )
    session.add(
        UsageBudget(
            workspace_id=workspace.id,
            period_start=now.replace(day=1, hour=0, minute=0, second=0, microsecond=0),
            budget_cents=0,
            hard_limit=True,
        )
    )
    return workspace, membership
