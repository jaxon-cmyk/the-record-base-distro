from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from fastapi import HTTPException, Request
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .models import (
    ConsentRecord,
    Contact,
    Conversation,
    ConversationMessage,
    Organization,
    OutboxEvent,
    PlanVersion,
    Task,
    WorkflowDefinition,
    WorkflowRun,
    WorkflowVersion,
    Workspace,
    utc_now,
)


def require_idempotency_key(request: Request) -> str:
    key = request.headers.get("idempotency-key", "").strip()
    if not key:
        raise HTTPException(status_code=400, detail="Idempotency-Key header is required")
    if len(key) > 200:
        raise HTTPException(status_code=400, detail="Idempotency-Key is too long")
    return key


def add_outbox(
    db: AsyncSession,
    *,
    organization_id: str | None,
    workspace_id: str | None,
    event_type: str,
    aggregate_type: str,
    aggregate_id: str,
    payload: dict[str, Any] | None = None,
) -> OutboxEvent:
    event = OutboxEvent(
        organization_id=organization_id,
        workspace_id=workspace_id,
        event_type=event_type,
        aggregate_type=aggregate_type,
        aggregate_id=aggregate_id,
        payload=payload or {},
    )
    db.add(event)
    return event


async def find_or_create_contact(
    db: AsyncSession,
    *,
    organization_id: str,
    workspace_id: str,
    first_name: str,
    last_name: str,
    email: str | None,
    phone: str | None,
    company_name: str | None = None,
    custom_fields: dict[str, Any] | None = None,
) -> tuple[Contact, bool]:
    # Serializing lead identity decisions on the workspace row prevents two
    # concurrent, differently-keyed public submissions from creating the same
    # contact in PostgreSQL. Idempotency keys independently protect retries.
    locked_workspace = await db.scalar(
        select(Workspace).where(Workspace.id == workspace_id).with_for_update()
    )
    if not locked_workspace:
        raise HTTPException(status_code=404, detail="Workspace not found")
    normalized_email = email.lower().strip() if email else None
    normalized_phone = phone.strip() if phone else None
    contact: Contact | None = None
    if normalized_email:
        contact = await db.scalar(
            select(Contact).where(
                Contact.workspace_id == workspace_id,
                func.lower(Contact.email) == normalized_email,
                Contact.deleted_at.is_(None),
            )
        )
    if not contact and normalized_phone:
        contact = await db.scalar(
            select(Contact).where(
                Contact.workspace_id == workspace_id,
                Contact.phone == normalized_phone,
                Contact.deleted_at.is_(None),
            )
        )
    if contact:
        return contact, False

    organization = await db.scalar(
        select(Organization)
        .where(Organization.id == organization_id)
        .with_for_update()
    )
    if not organization:
        raise HTTPException(status_code=404, detail="Workspace not found")
    plan = await db.scalar(
        select(PlanVersion).where(
            PlanVersion.code == organization.plan_code,
            PlanVersion.version == organization.plan_version,
        )
    )
    if not plan:
        raise HTTPException(status_code=409, detail="Organization plan is unavailable")
    contact_limit = int(plan.entitlements.get("active_contacts", 0))
    if contact_limit >= 0 and organization.active_contact_count >= contact_limit:
        raise HTTPException(status_code=403, detail="Active contact plan limit reached")
    contact = Contact(
        workspace_id=workspace_id,
        first_name=first_name.strip(),
        last_name=last_name.strip(),
        email=normalized_email,
        phone=normalized_phone,
        company_name=company_name.strip() if company_name else None,
        custom_fields=custom_fields or {},
        status="lead",
    )
    db.add(contact)
    organization.active_contact_count += 1
    await db.flush()
    return contact, True


async def is_suppressed(
    db: AsyncSession, *, workspace_id: str, contact_id: str, channel: str
) -> bool:
    latest = await db.scalar(
        select(ConsentRecord)
        .where(
            ConsentRecord.workspace_id == workspace_id,
            ConsentRecord.contact_id == contact_id,
            ConsentRecord.channel == channel,
        )
        .order_by(ConsentRecord.created_at.desc(), ConsentRecord.id.desc())
        .limit(1)
    )
    return bool(latest and latest.status == "opted_out")


def validate_workflow_actions(actions: list[dict[str, Any]]) -> None:
    allowed = {"create_task", "add_tag", "send_sandbox_message"}
    for index, action in enumerate(actions):
        action_type = action.get("type")
        if action_type not in allowed:
            raise HTTPException(
                status_code=422,
                detail=f"Unsupported workflow action at index {index}",
            )
        if action_type == "create_task" and not str(action.get("title", "")).strip():
            raise HTTPException(status_code=422, detail="create_task requires title")
        if action_type == "add_tag" and not str(action.get("tag", "")).strip():
            raise HTTPException(status_code=422, detail="add_tag requires tag")
        if action_type == "send_sandbox_message":
            if action.get("channel") not in {"email", "sms", "voice", "whatsapp"}:
                raise HTTPException(status_code=422, detail="Message channel is invalid")
            if not str(action.get("body", "")).strip():
                raise HTTPException(status_code=422, detail="Message action requires body")


async def execute_workflow(
    db: AsyncSession,
    *,
    organization_id: str,
    workspace_id: str,
    workflow_definition: WorkflowDefinition,
    contact: Contact,
    event: str,
    idempotency_key: str,
    actor_user_id: str | None,
) -> WorkflowRun:
    existing = await db.scalar(
        select(WorkflowRun).where(
            WorkflowRun.workflow_id == workflow_definition.id,
            WorkflowRun.idempotency_key == idempotency_key,
        )
    )
    if existing:
        if existing.contact_id != contact.id or existing.event != event:
            raise HTTPException(status_code=409, detail="Idempotency-Key payload conflict")
        return existing
    if workflow_definition.status != "published" or not workflow_definition.published_version:
        raise HTTPException(status_code=409, detail="Workflow is not published")
    if workflow_definition.trigger != event:
        raise HTTPException(status_code=409, detail="Workflow trigger does not match event")
    version = await db.scalar(
        select(WorkflowVersion).where(
            WorkflowVersion.workflow_id == workflow_definition.id,
            WorkflowVersion.workspace_id == workspace_id,
            WorkflowVersion.version == workflow_definition.published_version,
        )
    )
    if not version:
        raise HTTPException(status_code=409, detail="Published workflow version is unavailable")
    run = WorkflowRun(
        workspace_id=workspace_id,
        workflow_id=workflow_definition.id,
        workflow_version=version.version,
        contact_id=contact.id,
        event=event,
        status="running",
        actions_executed=0,
        idempotency_key=idempotency_key,
    )
    db.add(run)
    await db.flush()

    executed = 0
    for index, action in enumerate(version.actions):
        action_type = action["type"]
        if action_type == "create_task":
            task = Task(
                workspace_id=workspace_id,
                contact_id=contact.id,
                title=str(action["title"])[:240],
                description=str(action.get("description", "")) or None,
                priority=str(action.get("priority", "normal")),
            )
            db.add(task)
            await db.flush()
            add_outbox(
                db,
                organization_id=organization_id,
                workspace_id=workspace_id,
                event_type="task.created",
                aggregate_type="task",
                aggregate_id=task.id,
                payload={"workflow_run_id": run.id, "contact_id": contact.id},
            )
            executed += 1
        elif action_type == "add_tag":
            tag = str(action["tag"]).strip()[:100]
            if tag and tag not in contact.tags:
                contact.tags = [*contact.tags, tag]
                contact.version += 1
            executed += 1
        elif action_type == "send_sandbox_message":
            channel = str(action["channel"])
            if await is_suppressed(
                db, workspace_id=workspace_id, contact_id=contact.id, channel=channel
            ):
                add_outbox(
                    db,
                    organization_id=organization_id,
                    workspace_id=workspace_id,
                    event_type="message.suppressed",
                    aggregate_type="workflow_run",
                    aggregate_id=run.id,
                    payload={"channel": channel, "contact_id": contact.id},
                )
                continue
            recipient = contact.email if channel == "email" else contact.phone
            if not recipient:
                add_outbox(
                    db,
                    organization_id=organization_id,
                    workspace_id=workspace_id,
                    event_type="message.address_missing",
                    aggregate_type="workflow_run",
                    aggregate_id=run.id,
                    payload={"channel": channel, "contact_id": contact.id},
                )
                continue
            conversation_key = f"wf:{run.id}:{index}:conversation"
            message_key = f"wf:{run.id}:{index}:message"
            conversation = Conversation(
                workspace_id=workspace_id,
                contact_id=contact.id,
                channel=channel,
                idempotency_key=conversation_key,
                last_message_at=utc_now(),
            )
            db.add(conversation)
            await db.flush()
            message = ConversationMessage(
                workspace_id=workspace_id,
                conversation_id=conversation.id,
                contact_id=contact.id,
                channel=channel,
                direction="outbound",
                body=str(action["body"])[:20_000],
                status="sandbox_sent",
                idempotency_key=message_key,
                sent_by_user_id=actor_user_id,
            )
            db.add(message)
            await db.flush()
            add_outbox(
                db,
                organization_id=organization_id,
                workspace_id=workspace_id,
                event_type="sandbox.message.requested",
                aggregate_type="conversation_message",
                aggregate_id=message.id,
                payload={
                    "message_id": message.id,
                    "conversation_id": conversation.id,
                    "contact_id": contact.id,
                    "channel": channel,
                    "direction": "outbound",
                    "recipient": recipient,
                    "body": message.body,
                    "provider_mode": "sandbox",
                    "idempotency_key": message_key,
                    "correlation_id": run.id,
                    "workflow_run_id": run.id,
                },
            )
            executed += 1
    run.actions_executed = executed
    run.status = "completed"
    add_outbox(
        db,
        organization_id=organization_id,
        workspace_id=workspace_id,
        event_type="workflow.completed",
        aggregate_type="workflow_run",
        aggregate_id=run.id,
        payload={"actions_executed": executed},
    )
    return run


def as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)
