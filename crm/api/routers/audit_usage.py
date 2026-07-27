from __future__ import annotations

from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..database import get_db
from ..dependencies import WorkspaceContext, require_workspace_permission
from ..models import AuditEvent, PlanVersion, UsageBudget, UsageEntry
from ..schemas import (
    AuditEventRead,
    AuditPage,
    UsageCategorySummary,
    UsageSummary,
)
from ..services import decode_cursor, encode_cursor


router = APIRouter(prefix="/workspaces/{workspace_id}", tags=["operations"])


def _month_bounds(now: datetime) -> tuple[datetime, datetime]:
    start = now.astimezone(timezone.utc).replace(
        day=1, hour=0, minute=0, second=0, microsecond=0
    )
    if start.month == 12:
        end = start.replace(year=start.year + 1, month=1)
    else:
        end = start.replace(month=start.month + 1)
    return start, end


@router.get("/audit-events", response_model=AuditPage)
async def list_audit_events(
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("audit.read"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
    action: str | None = Query(default=None, max_length=100),
    target_type: str | None = Query(default=None, max_length=80),
    cursor: str | None = None,
    limit: int = Query(default=50, ge=1, le=100),
) -> AuditPage:
    query = select(AuditEvent).where(
        AuditEvent.workspace_id == context.workspace.id,
        AuditEvent.organization_id == context.organization.id,
    )
    if action:
        query = query.where(AuditEvent.action == action)
    if target_type:
        query = query.where(AuditEvent.target_type == target_type)
    if cursor:
        try:
            created_at, entity_id = decode_cursor(cursor)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Invalid cursor") from exc
        query = query.where(
            or_(
                AuditEvent.created_at < created_at,
                and_(
                    AuditEvent.created_at == created_at, AuditEvent.id < entity_id
                ),
            )
        )
    items = list(
        await db.scalars(
            query.order_by(AuditEvent.created_at.desc(), AuditEvent.id.desc()).limit(
                limit + 1
            )
        )
    )
    has_more = len(items) > limit
    page = items[:limit]
    return AuditPage(
        items=[AuditEventRead.model_validate(item) for item in page],
        next_cursor=(
            encode_cursor(page[-1].created_at, page[-1].id) if has_more and page else None
        ),
    )


@router.get("/usage/summary", response_model=UsageSummary)
async def usage_summary(
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("usage.read"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> UsageSummary:
    start, end = _month_bounds(datetime.now(timezone.utc))
    budget = await db.scalar(
        select(UsageBudget).where(
            UsageBudget.workspace_id == context.workspace.id,
            UsageBudget.period_start == start,
            UsageBudget.deleted_at.is_(None),
        )
    )
    rows = (
        await db.execute(
            select(
                UsageEntry.category,
                func.coalesce(func.sum(UsageEntry.customer_cost_cents), 0),
                func.coalesce(func.sum(UsageEntry.provider_cost_cents), 0),
                func.coalesce(func.sum(UsageEntry.platform_fee_cents), 0),
            )
            .where(
                UsageEntry.workspace_id == context.workspace.id,
                UsageEntry.occurred_at >= start,
                UsageEntry.occurred_at < end,
            )
            .group_by(UsageEntry.category)
            .order_by(UsageEntry.category.asc())
        )
    ).all()
    categories = [
        UsageCategorySummary(
            category=row[0],
            customer_cost_cents=int(row[1]),
            provider_cost_cents=int(row[2]),
            platform_fee_cents=int(row[3]),
        )
        for row in rows
    ]
    spent_cents = sum(row.customer_cost_cents for row in categories)
    budget_cents = budget.budget_cents if budget else 0
    plan = await db.scalar(
        select(PlanVersion).where(
            PlanVersion.code == context.organization.plan_code,
            PlanVersion.version == context.organization.plan_version,
        )
    )
    return UsageSummary(
        workspace_id=context.workspace.id,
        period_start=start,
        period_end=end,
        budget_cents=budget_cents,
        spent_cents=spent_cents,
        remaining_cents=max(0, budget_cents - spent_cents),
        hard_limit=budget.hard_limit if budget else True,
        auto_replenish_cents=budget.auto_replenish_cents if budget else 0,
        categories=categories,
        plan_code=context.organization.plan_code,
        plan_entitlements=plan.entitlements if plan else {},
    )
