from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..database import get_db
from ..dependencies import WorkspaceContext, require_workspace_permission
from ..models import Opportunity, Pipeline, PipelineStage, Workspace, utc_now
from ..schemas import (
    PipelineCreate,
    PipelineRead,
    PipelineUpdate,
    StageCreate,
    StageRead,
    StageUpdate,
)
from ..services import model_snapshot, record_audit


router = APIRouter(prefix="/workspaces/{workspace_id}/pipelines", tags=["pipelines"])


async def _pipeline(
    db: AsyncSession, workspace_id: str, pipeline_id: str, *, lock: bool = False
) -> Pipeline:
    query = select(Pipeline).where(
        Pipeline.id == pipeline_id,
        Pipeline.workspace_id == workspace_id,
        Pipeline.deleted_at.is_(None),
    )
    if lock:
        query = query.with_for_update()
    pipeline = await db.scalar(query)
    if not pipeline:
        raise HTTPException(status_code=404, detail="Pipeline not found")
    return pipeline


async def _stage(
    db: AsyncSession,
    workspace_id: str,
    pipeline_id: str,
    stage_id: str,
    *,
    lock: bool = False,
) -> PipelineStage:
    query = select(PipelineStage).where(
        PipelineStage.id == stage_id,
        PipelineStage.workspace_id == workspace_id,
        PipelineStage.pipeline_id == pipeline_id,
        PipelineStage.deleted_at.is_(None),
    )
    if lock:
        query = query.with_for_update()
    stage = await db.scalar(query)
    if not stage:
        raise HTTPException(status_code=404, detail="Pipeline stage not found")
    return stage


async def _read_pipeline(db: AsyncSession, pipeline: Pipeline) -> PipelineRead:
    stages = list(
        await db.scalars(
            select(PipelineStage)
            .where(
                PipelineStage.pipeline_id == pipeline.id,
                PipelineStage.workspace_id == pipeline.workspace_id,
                PipelineStage.deleted_at.is_(None),
            )
            .order_by(PipelineStage.position.asc())
        )
    )
    result = PipelineRead.model_validate(pipeline)
    result.stages = [StageRead.model_validate(stage) for stage in stages]
    return result


async def _lock_workspace(db: AsyncSession, workspace_id: str) -> None:
    workspace = await db.scalar(
        select(Workspace.id).where(Workspace.id == workspace_id).with_for_update()
    )
    if not workspace:
        raise HTTPException(status_code=404, detail="Workspace not found")


async def _displace_default_pipelines(
    db: AsyncSession,
    *,
    context: WorkspaceContext,
    request: Request,
    exclude_id: str | None = None,
) -> None:
    query = (
        select(Pipeline)
        .where(
            Pipeline.workspace_id == context.workspace.id,
            Pipeline.is_default.is_(True),
            Pipeline.deleted_at.is_(None),
        )
        .with_for_update()
    )
    if exclude_id:
        query = query.where(Pipeline.id != exclude_id)
    displaced = list(await db.scalars(query))
    for pipeline in displaced:
        before = model_snapshot(pipeline)
        pipeline.is_default = False
        pipeline.version += 1
        record_audit(
            db,
            organization_id=context.organization.id,
            workspace_id=context.workspace.id,
            actor_user_id=context.user.id,
            action="pipeline.default_displaced",
            target_type="pipeline",
            target_id=pipeline.id,
            before=before,
            after=model_snapshot(pipeline),
            request_id=getattr(request.state, "request_id", None),
        )


@router.get("", response_model=list[PipelineRead])
async def list_pipelines(
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("pipelines.read"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[PipelineRead]:
    pipelines = list(
        await db.scalars(
            select(Pipeline)
            .where(
                Pipeline.workspace_id == context.workspace.id,
                Pipeline.deleted_at.is_(None),
            )
            .order_by(Pipeline.is_default.desc(), Pipeline.created_at.asc())
        )
    )
    return [await _read_pipeline(db, pipeline) for pipeline in pipelines]


@router.post("", response_model=PipelineRead, status_code=status.HTTP_201_CREATED)
async def create_pipeline(
    payload: PipelineCreate,
    request: Request,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("pipelines.write"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> PipelineRead:
    if payload.is_default:
        await _lock_workspace(db, context.workspace.id)
        await _displace_default_pipelines(
            db, context=context, request=request
        )
    pipeline = Pipeline(
        workspace_id=context.workspace.id,
        name=payload.name.strip(),
        is_default=payload.is_default,
    )
    db.add(pipeline)
    await db.flush()
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        actor_user_id=context.user.id,
        action="pipeline.created",
        target_type="pipeline",
        target_id=pipeline.id,
        after=model_snapshot(pipeline),
        request_id=getattr(request.state, "request_id", None),
    )
    await db.commit()
    await db.refresh(pipeline)
    return await _read_pipeline(db, pipeline)


@router.get("/{pipeline_id}", response_model=PipelineRead)
async def get_pipeline(
    pipeline_id: str,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("pipelines.read"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> PipelineRead:
    return await _read_pipeline(
        db, await _pipeline(db, context.workspace.id, pipeline_id)
    )


@router.patch("/{pipeline_id}", response_model=PipelineRead)
async def update_pipeline(
    pipeline_id: str,
    payload: PipelineUpdate,
    request: Request,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("pipelines.write"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> PipelineRead:
    changes = payload.model_dump(exclude_unset=True, exclude={"version"})
    if changes.get("is_default"):
        await _lock_workspace(db, context.workspace.id)
    pipeline = await _pipeline(db, context.workspace.id, pipeline_id, lock=True)
    if pipeline.version != payload.version:
        raise HTTPException(status_code=409, detail="Pipeline version conflict")
    if changes.get("is_default"):
        await _displace_default_pipelines(
            db,
            context=context,
            request=request,
            exclude_id=pipeline.id,
        )
    before = model_snapshot(pipeline)
    for field, value in changes.items():
        setattr(pipeline, field, value)
    pipeline.version += 1
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        actor_user_id=context.user.id,
        action="pipeline.updated",
        target_type="pipeline",
        target_id=pipeline.id,
        before=before,
        after=model_snapshot(pipeline),
        request_id=getattr(request.state, "request_id", None),
    )
    await db.commit()
    await db.refresh(pipeline)
    return await _read_pipeline(db, pipeline)


@router.delete("/{pipeline_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_pipeline(
    pipeline_id: str,
    request: Request,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("pipelines.write"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
    version: int = Query(ge=1),
) -> Response:
    pipeline = await _pipeline(db, context.workspace.id, pipeline_id, lock=True)
    if pipeline.version != version:
        raise HTTPException(status_code=409, detail="Pipeline version conflict")
    opportunity_id = await db.scalar(
        select(Opportunity.id).where(
            Opportunity.workspace_id == context.workspace.id,
            Opportunity.pipeline_id == pipeline.id,
            Opportunity.deleted_at.is_(None),
        )
    )
    if opportunity_id:
        raise HTTPException(status_code=409, detail="Pipeline still has opportunities")
    before = model_snapshot(pipeline)
    deleted_at = utc_now()
    pipeline.deleted_at = deleted_at
    pipeline.version += 1
    stages = list(
        await db.scalars(
            select(PipelineStage).where(
                PipelineStage.pipeline_id == pipeline.id,
                PipelineStage.workspace_id == context.workspace.id,
                PipelineStage.deleted_at.is_(None),
            )
        )
    )
    for stage in stages:
        stage.deleted_at = deleted_at
        stage.version += 1
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        actor_user_id=context.user.id,
        action="pipeline.deleted",
        target_type="pipeline",
        target_id=pipeline.id,
        before=before,
        request_id=getattr(request.state, "request_id", None),
    )
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{pipeline_id}/stages", response_model=StageRead, status_code=status.HTTP_201_CREATED
)
async def create_stage(
    pipeline_id: str,
    payload: StageCreate,
    request: Request,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("pipelines.write"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> PipelineStage:
    await _pipeline(db, context.workspace.id, pipeline_id)
    stage = PipelineStage(
        workspace_id=context.workspace.id,
        pipeline_id=pipeline_id,
        **payload.model_dump(),
    )
    db.add(stage)
    await db.flush()
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        actor_user_id=context.user.id,
        action="pipeline_stage.created",
        target_type="pipeline_stage",
        target_id=stage.id,
        after=model_snapshot(stage),
        request_id=getattr(request.state, "request_id", None),
    )
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(status_code=409, detail="Stage position is already used") from exc
    await db.refresh(stage)
    return stage


@router.patch("/{pipeline_id}/stages/{stage_id}", response_model=StageRead)
async def update_stage(
    pipeline_id: str,
    stage_id: str,
    payload: StageUpdate,
    request: Request,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("pipelines.write"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> PipelineStage:
    stage = await _stage(
        db, context.workspace.id, pipeline_id, stage_id, lock=True
    )
    if stage.version != payload.version:
        raise HTTPException(status_code=409, detail="Pipeline stage version conflict")
    before = model_snapshot(stage)
    for field, value in payload.model_dump(
        exclude_unset=True, exclude={"version"}
    ).items():
        setattr(stage, field, value)
    stage.version += 1
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        actor_user_id=context.user.id,
        action="pipeline_stage.updated",
        target_type="pipeline_stage",
        target_id=stage.id,
        before=before,
        after=model_snapshot(stage),
        request_id=getattr(request.state, "request_id", None),
    )
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(status_code=409, detail="Stage position is already used") from exc
    await db.refresh(stage)
    return stage


@router.delete(
    "/{pipeline_id}/stages/{stage_id}", status_code=status.HTTP_204_NO_CONTENT
)
async def delete_stage(
    pipeline_id: str,
    stage_id: str,
    request: Request,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("pipelines.write"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
    version: int = Query(ge=1),
) -> Response:
    stage = await _stage(
        db, context.workspace.id, pipeline_id, stage_id, lock=True
    )
    if stage.version != version:
        raise HTTPException(status_code=409, detail="Pipeline stage version conflict")
    if await db.scalar(
        select(Opportunity.id).where(
            Opportunity.workspace_id == context.workspace.id,
            Opportunity.stage_id == stage.id,
            Opportunity.deleted_at.is_(None),
        )
    ):
        raise HTTPException(status_code=409, detail="Stage still has opportunities")
    before = model_snapshot(stage)
    stage.deleted_at = utc_now()
    stage.version += 1
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        actor_user_id=context.user.id,
        action="pipeline_stage.deleted",
        target_type="pipeline_stage",
        target_id=stage.id,
        before=before,
        request_id=getattr(request.state, "request_id", None),
    )
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
