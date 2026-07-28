from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..alpha_services import (
    add_outbox,
    execute_workflow,
    require_idempotency_key,
    validate_workflow_actions,
)
from ..database import get_db
from ..dependencies import WorkspaceContext, require_workspace_permission
from ..models import (
    Contact,
    Organization,
    PlanVersion,
    WorkflowDefinition,
    WorkflowRun,
    WorkflowVersion,
)
from ..schemas import (
    WorkflowCreate,
    WorkflowRead,
    WorkflowRunRead,
    WorkflowRunRequest,
    WorkflowSimulateRequest,
    WorkflowSimulation,
)
from ..services import record_audit


router = APIRouter(prefix="/workspaces/{workspace_id}/workflows", tags=["workflows"])


async def _get_workflow(
    db: AsyncSession, workspace_id: str, workflow_id: str, *, lock: bool = False
) -> WorkflowDefinition:
    query = select(WorkflowDefinition).where(
        WorkflowDefinition.id == workflow_id,
        WorkflowDefinition.workspace_id == workspace_id,
        WorkflowDefinition.deleted_at.is_(None),
    )
    if lock:
        query = query.with_for_update()
    workflow = await db.scalar(query)
    if not workflow:
        raise HTTPException(status_code=404, detail="Workflow not found")
    return workflow


@router.get("", response_model=list[WorkflowRead])
async def list_workflows(
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("workflows.read"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[WorkflowRead]:
    workflows = list(
        await db.scalars(
            select(WorkflowDefinition)
            .where(
                WorkflowDefinition.workspace_id == context.workspace.id,
                WorkflowDefinition.deleted_at.is_(None),
            )
            .order_by(WorkflowDefinition.created_at.desc())
        )
    )
    if not workflows:
        return []
    run_counts = dict(
        (
            await db.execute(
                select(WorkflowRun.workflow_id, func.count(WorkflowRun.id))
                .where(
                    WorkflowRun.workspace_id == context.workspace.id,
                    WorkflowRun.workflow_id.in_([workflow.id for workflow in workflows]),
                )
                .group_by(WorkflowRun.workflow_id)
            )
        ).all()
    )
    return [
        WorkflowRead.model_validate(workflow).model_copy(
            update={"run_count": int(run_counts.get(workflow.id, 0))}
        )
        for workflow in workflows
    ]


@router.post("", response_model=WorkflowRead, status_code=status.HTTP_201_CREATED)
async def create_workflow(
    payload: WorkflowCreate,
    request: Request,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("workflows.write"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> WorkflowDefinition:
    validate_workflow_actions(payload.actions)
    workflow = WorkflowDefinition(
        workspace_id=context.workspace.id,
        name=payload.name.strip(),
        trigger=payload.trigger,
        actions=payload.actions,
    )
    db.add(workflow)
    await db.flush()
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        actor_user_id=context.user.id,
        action="workflow.created",
        target_type="workflow",
        target_id=workflow.id,
        after={"name": workflow.name, "trigger": workflow.trigger},
        request_id=getattr(request.state, "request_id", None),
    )
    await db.commit()
    await db.refresh(workflow)
    return workflow


@router.post("/{workflow_id}/simulate", response_model=WorkflowSimulation)
async def simulate_workflow(
    workflow_id: str,
    payload: WorkflowSimulateRequest,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("workflows.read"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> WorkflowSimulation:
    workflow = await _get_workflow(db, context.workspace.id, workflow_id)
    if payload.contact_id and not await db.scalar(
        select(Contact.id).where(
            Contact.id == payload.contact_id,
            Contact.workspace_id == context.workspace.id,
            Contact.deleted_at.is_(None),
        )
    ):
        raise HTTPException(status_code=404, detail="Contact not found")
    return WorkflowSimulation(
        trigger=workflow.trigger,
        actions=workflow.actions,
        actions_count=len(workflow.actions),
        estimated_cost_cents=0,
    )


@router.post("/{workflow_id}/publish", response_model=WorkflowRead)
async def publish_workflow(
    workflow_id: str,
    request: Request,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("workflows.write"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> WorkflowDefinition:
    key = require_idempotency_key(request)
    workflow = await _get_workflow(db, context.workspace.id, workflow_id, lock=True)
    if workflow.last_publish_key == key:
        return workflow
    validate_workflow_actions(workflow.actions)
    organization = await db.scalar(
        select(Organization)
        .where(Organization.id == context.organization.id)
        .with_for_update()
    )
    if not organization:
        raise HTTPException(status_code=404, detail="Organization not found")
    if workflow.status != "published":
        plan = await db.scalar(
            select(PlanVersion).where(
                PlanVersion.code == organization.plan_code,
                PlanVersion.version == organization.plan_version,
            )
        )
        if not plan:
            raise HTTPException(status_code=409, detail="Organization plan is unavailable")
        limit = int(plan.entitlements.get("published_workflows", 0))
        count = int(
            await db.scalar(
                select(func.count(WorkflowDefinition.id)).where(
                    WorkflowDefinition.workspace_id == context.workspace.id,
                    WorkflowDefinition.status == "published",
                    WorkflowDefinition.deleted_at.is_(None),
                )
            )
            or 0
        )
        if limit >= 0 and count >= limit:
            raise HTTPException(status_code=403, detail="Published workflow plan limit reached")
    version_number = int(workflow.published_version or 0) + 1
    version = WorkflowVersion(
        workspace_id=context.workspace.id,
        workflow_id=workflow.id,
        version=version_number,
        trigger=workflow.trigger,
        actions=workflow.actions,
        published_by_user_id=context.user.id,
    )
    db.add(version)
    workflow.status = "published"
    workflow.published_version = version_number
    workflow.last_publish_key = key
    workflow.version += 1
    add_outbox(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        event_type="workflow.published",
        aggregate_type="workflow",
        aggregate_id=workflow.id,
        payload={"version": version_number},
    )
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        actor_user_id=context.user.id,
        action="workflow.published",
        target_type="workflow",
        target_id=workflow.id,
        after={"version": version_number},
        request_id=getattr(request.state, "request_id", None),
    )
    await db.commit()
    await db.refresh(workflow)
    return workflow


@router.post("/{workflow_id}/run", response_model=WorkflowRunRead)
async def run_workflow(
    workflow_id: str,
    payload: WorkflowRunRequest,
    request: Request,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("workflows.write"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> WorkflowRunRead:
    key = require_idempotency_key(request)
    workflow = await _get_workflow(db, context.workspace.id, workflow_id)
    contact = await db.scalar(
        select(Contact).where(
            Contact.id == payload.contact_id,
            Contact.workspace_id == context.workspace.id,
            Contact.deleted_at.is_(None),
        )
    )
    if not contact:
        raise HTTPException(status_code=404, detail="Contact not found")
    run = await execute_workflow(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        workflow_definition=workflow,
        contact=contact,
        event=payload.event,
        idempotency_key=key,
        actor_user_id=context.user.id,
    )
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        actor_user_id=context.user.id,
        action="workflow.run",
        target_type="workflow_run",
        target_id=run.id,
        after={"workflow_id": workflow.id, "status": run.status},
        request_id=getattr(request.state, "request_id", None),
    )
    await db.commit()
    return WorkflowRunRead(
        run_id=run.id, status=run.status, actions_executed=run.actions_executed
    )
