from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..auth_limiter import public_write_rate_limiter
from ..alpha_services import (
    add_outbox,
    execute_workflow,
    find_or_create_contact,
    require_idempotency_key,
)
from ..database import get_db, set_public_form
from ..dependencies import WorkspaceContext, require_workspace_permission
from ..models import (
    ConsentRecord,
    LeadForm,
    LeadSubmission,
    Opportunity,
    Pipeline,
    PipelineStage,
    WorkflowDefinition,
    Workspace,
)
from ..schemas import (
    LeadFormCreate,
    LeadFormRead,
    LeadSubmissionResponse,
    PublicLeadForm,
    PublicLeadSubmission,
)
from ..services import record_audit, slugify


router = APIRouter(tags=["lead forms"])


async def _validate_pipeline(
    db: AsyncSession,
    workspace_id: str,
    pipeline_id: str | None,
    stage_id: str | None,
) -> tuple[str | None, str | None]:
    if not pipeline_id and not stage_id:
        return None, None
    if not pipeline_id or not stage_id:
        raise HTTPException(status_code=422, detail="pipeline_id and stage_id must be supplied together")
    valid = await db.scalar(
        select(PipelineStage.id).where(
            PipelineStage.workspace_id == workspace_id,
            PipelineStage.pipeline_id == pipeline_id,
            PipelineStage.id == stage_id,
            PipelineStage.deleted_at.is_(None),
        )
    )
    if not valid:
        raise HTTPException(status_code=422, detail="Pipeline stage is invalid")
    return pipeline_id, stage_id


@router.get("/workspaces/{workspace_id}/lead-forms", response_model=list[LeadFormRead])
async def list_lead_forms(
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("forms.read"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[LeadForm]:
    return list(
        await db.scalars(
            select(LeadForm)
            .where(LeadForm.workspace_id == context.workspace.id, LeadForm.deleted_at.is_(None))
            .order_by(LeadForm.created_at.desc())
        )
    )


@router.post(
    "/workspaces/{workspace_id}/lead-forms",
    response_model=LeadFormRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_lead_form(
    payload: LeadFormCreate,
    request: Request,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("forms.write"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> LeadForm:
    pipeline_id, stage_id = await _validate_pipeline(
        db, context.workspace.id, payload.pipeline_id, payload.stage_id
    )
    if payload.create_opportunity and not pipeline_id:
        pipeline = await db.scalar(
            select(Pipeline).where(
                Pipeline.workspace_id == context.workspace.id,
                Pipeline.is_default.is_(True),
                Pipeline.deleted_at.is_(None),
            )
        )
        if not pipeline:
            raise HTTPException(status_code=409, detail="Default pipeline is unavailable")
        stage = await db.scalar(
            select(PipelineStage)
            .where(
                PipelineStage.workspace_id == context.workspace.id,
                PipelineStage.pipeline_id == pipeline.id,
                PipelineStage.deleted_at.is_(None),
            )
            .order_by(PipelineStage.position.asc())
        )
        if not stage:
            raise HTTPException(status_code=409, detail="Default pipeline stage is unavailable")
        pipeline_id, stage_id = pipeline.id, stage.id
    base = slugify(payload.slug or payload.name)
    slug = base
    suffix = 1
    while await db.scalar(select(LeadForm.id).where(LeadForm.slug == slug)):
        suffix += 1
        slug = f"{base[:108]}-{suffix}"
    form = LeadForm(
        workspace_id=context.workspace.id,
        name=payload.name.strip(),
        slug=slug,
        fields=payload.fields,
        pipeline_id=pipeline_id,
        stage_id=stage_id,
        create_opportunity=payload.create_opportunity,
        opportunity_name=payload.opportunity_name.strip(),
    )
    db.add(form)
    await db.flush()
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        actor_user_id=context.user.id,
        action="lead_form.created",
        target_type="lead_form",
        target_id=form.id,
        after={"name": form.name, "slug": form.slug},
        request_id=getattr(request.state, "request_id", None),
    )
    await db.commit()
    await db.refresh(form)
    return form


@router.post(
    "/workspaces/{workspace_id}/lead-forms/{form_id}/publish",
    response_model=LeadFormRead,
)
async def publish_lead_form(
    form_id: str,
    request: Request,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("forms.write"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> LeadForm:
    require_idempotency_key(request)
    form = await db.scalar(
        select(LeadForm)
        .where(
            LeadForm.id == form_id,
            LeadForm.workspace_id == context.workspace.id,
            LeadForm.deleted_at.is_(None),
        )
        .with_for_update()
    )
    if not form:
        raise HTTPException(status_code=404, detail="Lead form not found")
    if form.status != "published":
        form.status = "published"
        form.version += 1
        add_outbox(
            db,
            organization_id=context.organization.id,
            workspace_id=context.workspace.id,
            event_type="lead_form.published",
            aggregate_type="lead_form",
            aggregate_id=form.id,
            payload={"slug": form.slug},
        )
        record_audit(
            db,
            organization_id=context.organization.id,
            workspace_id=context.workspace.id,
            actor_user_id=context.user.id,
            action="lead_form.published",
            target_type="lead_form",
            target_id=form.id,
            request_id=getattr(request.state, "request_id", None),
        )
        await db.commit()
        await db.refresh(form)
    return form


async def _public_form_by_slug(
    db: AsyncSession, workspace_slug: str, form_slug: str
) -> LeadForm:
    form = await db.scalar(
        select(LeadForm)
        .join(Workspace, Workspace.id == LeadForm.workspace_id)
        .where(
            Workspace.slug == workspace_slug,
            Workspace.deleted_at.is_(None),
            LeadForm.slug == form_slug,
            LeadForm.status == "published",
            LeadForm.deleted_at.is_(None),
        )
    )
    if not form:
        raise HTTPException(status_code=404, detail="Lead form not found")
    return form


@router.get(
    "/public/forms/{workspace_slug}/{form_slug}", response_model=PublicLeadForm
)
async def public_lead_form(
    workspace_slug: str,
    form_slug: str,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> PublicLeadForm:
    await set_public_form(db, form_slug)
    form = await _public_form_by_slug(db, workspace_slug, form_slug)
    return PublicLeadForm(name=form.name, slug=form.slug, fields=form.fields)


def _submission_response(submission: LeadSubmission) -> LeadSubmissionResponse:
    return LeadSubmissionResponse(
        submission_id=submission.id,
        contact_id=submission.contact_id,
        contact_created=submission.contact_created,
        opportunity_id=submission.opportunity_id,
    )


@router.post(
    "/public/forms/{workspace_slug}/{form_slug}/submissions",
    response_model=LeadSubmissionResponse,
    status_code=status.HTTP_201_CREATED,
)
async def submit_lead_form(
    workspace_slug: str,
    form_slug: str,
    payload: PublicLeadSubmission,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> LeadSubmissionResponse:
    key = require_idempotency_key(request)
    if not payload.email and not payload.phone:
        raise HTTPException(status_code=422, detail="Email or phone is required")
    await set_public_form(db, form_slug)
    form = await _public_form_by_slug(db, workspace_slug, form_slug)
    existing = await db.scalar(
        select(LeadSubmission).where(
            LeadSubmission.form_id == form.id,
            LeadSubmission.idempotency_key == key,
        )
    )
    if existing:
        if existing.payload != payload.model_dump(mode="json"):
            raise HTTPException(status_code=409, detail="Idempotency-Key payload conflict")
        return _submission_response(existing)
    await public_write_rate_limiter.check(
        purpose="lead-form-submission",
        ip_address=request.client.host[:64] if request.client else "unknown",
        target=f"form:{form.id}",
        identity=str(payload.email or payload.phone or "unknown"),
    )
    workspace = await db.scalar(
        select(Workspace).where(Workspace.id == form.workspace_id, Workspace.deleted_at.is_(None))
    )
    if not workspace:
        raise HTTPException(status_code=404, detail="Lead form not found")
    contact, contact_created = await find_or_create_contact(
        db,
        organization_id=workspace.organization_id,
        workspace_id=workspace.id,
        first_name=payload.first_name,
        last_name=payload.last_name,
        email=str(payload.email) if payload.email else None,
        phone=payload.phone,
        company_name=payload.company_name,
        custom_fields=payload.custom_fields,
    )
    for channel, opted_in in payload.consents.items():
        db.add(
            ConsentRecord(
                workspace_id=workspace.id,
                contact_id=contact.id,
                channel=channel,
                status="opted_in" if opted_in else "opted_out",
                source="hosted_lead_form",
                evidence={"form_id": form.id, "form_slug": form.slug},
            )
        )
    opportunity: Opportunity | None = None
    if form.create_opportunity and form.pipeline_id and form.stage_id:
        opportunity = Opportunity(
            workspace_id=workspace.id,
            pipeline_id=form.pipeline_id,
            stage_id=form.stage_id,
            contact_id=contact.id,
            name=form.opportunity_name,
            currency=workspace.currency,
        )
        db.add(opportunity)
        await db.flush()
    submission = LeadSubmission(
        workspace_id=workspace.id,
        form_id=form.id,
        contact_id=contact.id,
        opportunity_id=opportunity.id if opportunity else None,
        idempotency_key=key,
        payload=payload.model_dump(mode="json"),
        provenance={
            "source": "hosted_lead_form",
            "form_slug": form.slug,
            "request_id": getattr(request.state, "request_id", None),
            "ip_address": request.client.host[:64] if request.client else None,
            "user_agent": request.headers.get("user-agent", "")[:500] or None,
        },
        contact_created=contact_created,
    )
    db.add(submission)
    await db.flush()
    add_outbox(
        db,
        organization_id=workspace.organization_id,
        workspace_id=workspace.id,
        event_type="lead.created",
        aggregate_type="lead_submission",
        aggregate_id=submission.id,
        payload={"contact_id": contact.id, "opportunity_id": submission.opportunity_id},
    )
    record_audit(
        db,
        organization_id=workspace.organization_id,
        workspace_id=workspace.id,
        actor_user_id=None,
        action="lead_form.submitted",
        target_type="lead_submission",
        target_id=submission.id,
        after={"contact_id": contact.id, "contact_created": contact_created},
        request_id=getattr(request.state, "request_id", None),
    )
    workflows = list(
        await db.scalars(
            select(WorkflowDefinition).where(
                WorkflowDefinition.workspace_id == workspace.id,
                WorkflowDefinition.trigger == "lead.created",
                WorkflowDefinition.status == "published",
                WorkflowDefinition.deleted_at.is_(None),
            )
        )
    )
    for workflow in workflows:
        await execute_workflow(
            db,
            organization_id=workspace.organization_id,
            workspace_id=workspace.id,
            workflow_definition=workflow,
            contact=contact,
            event="lead.created",
            idempotency_key=f"submission:{submission.id}:workflow:{workflow.id}",
            actor_user_id=None,
        )
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        await set_public_form(db, form_slug)
        replay = await db.scalar(
            select(LeadSubmission).where(
                LeadSubmission.form_id == form.id,
                LeadSubmission.idempotency_key == key,
            )
        )
        if replay:
            return _submission_response(replay)
        raise
    return _submission_response(submission)
