from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import and_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..database import get_db
from ..dependencies import WorkspaceContext, require_workspace_permission
from ..models import (
    Contact,
    Membership,
    Opportunity,
    Pipeline,
    PipelineStage,
    utc_now,
)
from ..schemas import (
    OpportunityCreate,
    OpportunityMove,
    OpportunityPage,
    OpportunityRead,
    OpportunityUpdate,
)
from ..services import decode_cursor, encode_cursor, model_snapshot, record_audit


router = APIRouter(
    prefix="/workspaces/{workspace_id}/opportunities", tags=["opportunities"]
)


async def _opportunity(
    db: AsyncSession, workspace_id: str, opportunity_id: str, *, lock: bool = False
) -> Opportunity:
    query = select(Opportunity).where(
        Opportunity.id == opportunity_id,
        Opportunity.workspace_id == workspace_id,
        Opportunity.deleted_at.is_(None),
    )
    if lock:
        query = query.with_for_update()
    opportunity = await db.scalar(query)
    if not opportunity:
        raise HTTPException(status_code=404, detail="Opportunity not found")
    return opportunity


async def _validate_relationships(
    db: AsyncSession,
    workspace_id: str,
    *,
    pipeline_id: str,
    stage_id: str,
    contact_id: str | None,
    owner_user_id: str | None,
) -> None:
    pipeline = await db.scalar(
        select(Pipeline.id).where(
            Pipeline.id == pipeline_id,
            Pipeline.workspace_id == workspace_id,
            Pipeline.deleted_at.is_(None),
        )
    )
    stage = await db.scalar(
        select(PipelineStage.id).where(
            PipelineStage.id == stage_id,
            PipelineStage.pipeline_id == pipeline_id,
            PipelineStage.workspace_id == workspace_id,
            PipelineStage.deleted_at.is_(None),
        )
    )
    if not pipeline or not stage:
        raise HTTPException(status_code=422, detail="Pipeline or stage is invalid")
    if contact_id and not await db.scalar(
        select(Contact.id).where(
            Contact.id == contact_id,
            Contact.workspace_id == workspace_id,
            Contact.deleted_at.is_(None),
        )
    ):
        raise HTTPException(status_code=422, detail="Contact is invalid")
    if owner_user_id and not await db.scalar(
        select(Membership.id).where(
            Membership.user_id == owner_user_id,
            Membership.workspace_id == workspace_id,
            Membership.deleted_at.is_(None),
        )
    ):
        raise HTTPException(status_code=422, detail="Owner is not a workspace member")


@router.get("", response_model=OpportunityPage)
async def list_opportunities(
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("opportunities.read"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
    q: str | None = Query(default=None, max_length=200),
    pipeline_id: str | None = None,
    stage_id: str | None = None,
    opportunity_status: str | None = Query(default=None, alias="status", max_length=32),
    cursor: str | None = None,
    limit: int = Query(default=50, ge=1, le=100),
) -> OpportunityPage:
    query = select(Opportunity).where(
        Opportunity.workspace_id == context.workspace.id,
        Opportunity.deleted_at.is_(None),
    )
    if q:
        query = query.where(Opportunity.name.ilike(f"%{q.strip()}%"))
    if pipeline_id:
        query = query.where(Opportunity.pipeline_id == pipeline_id)
    if stage_id:
        query = query.where(Opportunity.stage_id == stage_id)
    if opportunity_status:
        query = query.where(Opportunity.status == opportunity_status)
    if cursor:
        try:
            created_at, entity_id = decode_cursor(cursor)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Invalid cursor") from exc
        query = query.where(
            or_(
                Opportunity.created_at < created_at,
                and_(Opportunity.created_at == created_at, Opportunity.id < entity_id),
            )
        )
    items = list(
        await db.scalars(
            query.order_by(Opportunity.created_at.desc(), Opportunity.id.desc()).limit(
                limit + 1
            )
        )
    )
    has_more = len(items) > limit
    page = items[:limit]
    return OpportunityPage(
        items=[OpportunityRead.model_validate(item) for item in page],
        next_cursor=(
            encode_cursor(page[-1].created_at, page[-1].id) if has_more and page else None
        ),
    )


@router.post("", response_model=OpportunityRead, status_code=status.HTTP_201_CREATED)
async def create_opportunity(
    payload: OpportunityCreate,
    request: Request,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("opportunities.write"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Opportunity:
    await _validate_relationships(
        db,
        context.workspace.id,
        pipeline_id=payload.pipeline_id,
        stage_id=payload.stage_id,
        contact_id=payload.contact_id,
        owner_user_id=payload.owner_user_id,
    )
    values = payload.model_dump()
    values["currency"] = values["currency"].upper()
    opportunity = Opportunity(workspace_id=context.workspace.id, **values)
    if opportunity.status in {"won", "lost"}:
        opportunity.closed_at = utc_now()
    db.add(opportunity)
    await db.flush()
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        actor_user_id=context.user.id,
        action="opportunity.created",
        target_type="opportunity",
        target_id=opportunity.id,
        after=model_snapshot(opportunity),
        request_id=getattr(request.state, "request_id", None),
    )
    await db.commit()
    await db.refresh(opportunity)
    return opportunity


@router.get("/{opportunity_id}", response_model=OpportunityRead)
async def get_opportunity(
    opportunity_id: str,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("opportunities.read"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Opportunity:
    return await _opportunity(db, context.workspace.id, opportunity_id)


@router.patch("/{opportunity_id}", response_model=OpportunityRead)
async def update_opportunity(
    opportunity_id: str,
    payload: OpportunityUpdate,
    request: Request,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("opportunities.write"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Opportunity:
    opportunity = await _opportunity(
        db, context.workspace.id, opportunity_id, lock=True
    )
    if opportunity.version != payload.version:
        raise HTTPException(status_code=409, detail="Opportunity version conflict")
    changes = payload.model_dump(exclude_unset=True, exclude={"version"})
    await _validate_relationships(
        db,
        context.workspace.id,
        pipeline_id=opportunity.pipeline_id,
        stage_id=opportunity.stage_id,
        contact_id=changes.get("contact_id", opportunity.contact_id),
        owner_user_id=changes.get("owner_user_id", opportunity.owner_user_id),
    )
    if changes.get("currency"):
        changes["currency"] = changes["currency"].upper()
    before = model_snapshot(opportunity)
    for field, value in changes.items():
        setattr(opportunity, field, value)
    if "status" in changes:
        opportunity.closed_at = (
            utc_now() if opportunity.status in {"won", "lost"} else None
        )
    opportunity.version += 1
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        actor_user_id=context.user.id,
        action="opportunity.updated",
        target_type="opportunity",
        target_id=opportunity.id,
        before=before,
        after=model_snapshot(opportunity),
        request_id=getattr(request.state, "request_id", None),
    )
    await db.commit()
    await db.refresh(opportunity)
    return opportunity


@router.post("/{opportunity_id}/move", response_model=OpportunityRead)
async def move_opportunity(
    opportunity_id: str,
    payload: OpportunityMove,
    request: Request,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("opportunities.write"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Opportunity:
    opportunity = await _opportunity(
        db, context.workspace.id, opportunity_id, lock=True
    )
    if opportunity.version != payload.version:
        raise HTTPException(status_code=409, detail="Opportunity version conflict")
    stage = await db.scalar(
        select(PipelineStage).where(
            PipelineStage.id == payload.stage_id,
            PipelineStage.pipeline_id == opportunity.pipeline_id,
            PipelineStage.workspace_id == context.workspace.id,
            PipelineStage.deleted_at.is_(None),
        )
    )
    if not stage:
        raise HTTPException(status_code=422, detail="Destination stage is invalid")
    before = model_snapshot(opportunity)
    opportunity.stage_id = stage.id
    opportunity.version += 1
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        actor_user_id=context.user.id,
        action="opportunity.moved",
        target_type="opportunity",
        target_id=opportunity.id,
        before=before,
        after=model_snapshot(opportunity),
        request_id=getattr(request.state, "request_id", None),
    )
    await db.commit()
    await db.refresh(opportunity)
    return opportunity


@router.delete("/{opportunity_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_opportunity(
    opportunity_id: str,
    request: Request,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("opportunities.write"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
    version: int = Query(ge=1),
) -> Response:
    opportunity = await _opportunity(
        db, context.workspace.id, opportunity_id, lock=True
    )
    if opportunity.version != version:
        raise HTTPException(status_code=409, detail="Opportunity version conflict")
    before = model_snapshot(opportunity)
    opportunity.deleted_at = utc_now()
    opportunity.version += 1
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        actor_user_id=context.user.id,
        action="opportunity.deleted",
        target_type="opportunity",
        target_id=opportunity.id,
        before=before,
        request_id=getattr(request.state, "request_id", None),
    )
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
