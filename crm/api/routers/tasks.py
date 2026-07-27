from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import and_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..database import get_db
from ..dependencies import WorkspaceContext, require_workspace_permission
from ..models import Contact, Membership, Opportunity, Task, utc_now
from ..schemas import TaskCreate, TaskPage, TaskRead, TaskStatusUpdate, TaskUpdate
from ..services import decode_cursor, encode_cursor, model_snapshot, record_audit


router = APIRouter(prefix="/workspaces/{workspace_id}/tasks", tags=["tasks"])


async def _task(
    db: AsyncSession, workspace_id: str, task_id: str, *, lock: bool = False
) -> Task:
    query = select(Task).where(
        Task.id == task_id,
        Task.workspace_id == workspace_id,
        Task.deleted_at.is_(None),
    )
    if lock:
        query = query.with_for_update()
    task = await db.scalar(query)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    return task


async def _validate_relationships(
    db: AsyncSession,
    workspace_id: str,
    *,
    assignee_user_id: str | None,
    contact_id: str | None,
    opportunity_id: str | None,
) -> None:
    if assignee_user_id and not await db.scalar(
        select(Membership.id).where(
            Membership.user_id == assignee_user_id,
            Membership.workspace_id == workspace_id,
            Membership.deleted_at.is_(None),
        )
    ):
        raise HTTPException(status_code=422, detail="Assignee is not a workspace member")
    if contact_id and not await db.scalar(
        select(Contact.id).where(
            Contact.id == contact_id,
            Contact.workspace_id == workspace_id,
            Contact.deleted_at.is_(None),
        )
    ):
        raise HTTPException(status_code=422, detail="Contact is invalid")
    if opportunity_id and not await db.scalar(
        select(Opportunity.id).where(
            Opportunity.id == opportunity_id,
            Opportunity.workspace_id == workspace_id,
            Opportunity.deleted_at.is_(None),
        )
    ):
        raise HTTPException(status_code=422, detail="Opportunity is invalid")


@router.get("", response_model=TaskPage)
async def list_tasks(
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("tasks.read"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
    q: str | None = Query(default=None, max_length=200),
    task_status: str | None = Query(default=None, alias="status", max_length=32),
    assignee_user_id: str | None = None,
    cursor: str | None = None,
    limit: int = Query(default=50, ge=1, le=100),
) -> TaskPage:
    query = select(Task).where(
        Task.workspace_id == context.workspace.id,
        Task.deleted_at.is_(None),
    )
    if q:
        query = query.where(Task.title.ilike(f"%{q.strip()}%"))
    if task_status:
        query = query.where(Task.status == task_status)
    if assignee_user_id:
        query = query.where(Task.assignee_user_id == assignee_user_id)
    if cursor:
        try:
            created_at, entity_id = decode_cursor(cursor)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Invalid cursor") from exc
        query = query.where(
            or_(
                Task.created_at < created_at,
                and_(Task.created_at == created_at, Task.id < entity_id),
            )
        )
    items = list(
        await db.scalars(
            query.order_by(Task.created_at.desc(), Task.id.desc()).limit(limit + 1)
        )
    )
    has_more = len(items) > limit
    page = items[:limit]
    return TaskPage(
        items=[TaskRead.model_validate(item) for item in page],
        next_cursor=(
            encode_cursor(page[-1].created_at, page[-1].id) if has_more and page else None
        ),
    )


@router.post("", response_model=TaskRead, status_code=status.HTTP_201_CREATED)
async def create_task(
    payload: TaskCreate,
    request: Request,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("tasks.write"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Task:
    await _validate_relationships(
        db,
        context.workspace.id,
        assignee_user_id=payload.assignee_user_id,
        contact_id=payload.contact_id,
        opportunity_id=payload.opportunity_id,
    )
    task = Task(workspace_id=context.workspace.id, **payload.model_dump())
    if task.status == "completed":
        task.completed_at = utc_now()
    db.add(task)
    await db.flush()
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        actor_user_id=context.user.id,
        action="task.created",
        target_type="task",
        target_id=task.id,
        after=model_snapshot(task),
        request_id=getattr(request.state, "request_id", None),
    )
    await db.commit()
    await db.refresh(task)
    return task


@router.get("/{task_id}", response_model=TaskRead)
async def get_task(
    task_id: str,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("tasks.read"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Task:
    return await _task(db, context.workspace.id, task_id)


@router.patch("/{task_id}", response_model=TaskRead)
async def update_task(
    task_id: str,
    payload: TaskUpdate,
    request: Request,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("tasks.write"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Task:
    task = await _task(db, context.workspace.id, task_id, lock=True)
    if task.version != payload.version:
        raise HTTPException(status_code=409, detail="Task version conflict")
    changes = payload.model_dump(exclude_unset=True, exclude={"version"})
    await _validate_relationships(
        db,
        context.workspace.id,
        assignee_user_id=changes.get("assignee_user_id", task.assignee_user_id),
        contact_id=changes.get("contact_id", task.contact_id),
        opportunity_id=changes.get("opportunity_id", task.opportunity_id),
    )
    before = model_snapshot(task)
    for field, value in changes.items():
        setattr(task, field, value)
    task.version += 1
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        actor_user_id=context.user.id,
        action="task.updated",
        target_type="task",
        target_id=task.id,
        before=before,
        after=model_snapshot(task),
        request_id=getattr(request.state, "request_id", None),
    )
    await db.commit()
    await db.refresh(task)
    return task


@router.post("/{task_id}/status", response_model=TaskRead)
async def set_task_status(
    task_id: str,
    payload: TaskStatusUpdate,
    request: Request,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("tasks.write"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Task:
    task = await _task(db, context.workspace.id, task_id, lock=True)
    if task.version != payload.version:
        raise HTTPException(status_code=409, detail="Task version conflict")
    before = model_snapshot(task)
    task.status = payload.status
    task.completed_at = utc_now() if payload.status == "completed" else None
    task.version += 1
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        actor_user_id=context.user.id,
        action="task.status_changed",
        target_type="task",
        target_id=task.id,
        before=before,
        after=model_snapshot(task),
        request_id=getattr(request.state, "request_id", None),
    )
    await db.commit()
    await db.refresh(task)
    return task


@router.delete("/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_task(
    task_id: str,
    request: Request,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("tasks.write"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
    version: int = Query(ge=1),
) -> Response:
    task = await _task(db, context.workspace.id, task_id, lock=True)
    if task.version != version:
        raise HTTPException(status_code=409, detail="Task version conflict")
    before = model_snapshot(task)
    task.deleted_at = utc_now()
    task.version += 1
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        actor_user_id=context.user.id,
        action="task.deleted",
        target_type="task",
        target_id=task.id,
        before=before,
        request_id=getattr(request.state, "request_id", None),
    )
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
