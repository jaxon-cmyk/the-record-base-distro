from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import and_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..alpha_services import add_outbox, is_suppressed, require_idempotency_key
from ..database import get_db
from ..dependencies import WorkspaceContext, require_workspace_permission
from ..models import Contact, Conversation, ConversationMessage, utc_now
from ..schemas import (
    ConversationCreate,
    ConversationMessageCreate,
    ConversationMessageRead,
    ConversationPage,
    ConversationRead,
    MessagePage,
)
from ..services import decode_cursor, encode_cursor, record_audit


router = APIRouter(prefix="/workspaces/{workspace_id}/conversations", tags=["conversations"])


async def _contact(db: AsyncSession, workspace_id: str, contact_id: str) -> Contact:
    contact = await db.scalar(
        select(Contact).where(
            Contact.id == contact_id,
            Contact.workspace_id == workspace_id,
            Contact.deleted_at.is_(None),
        )
    )
    if not contact:
        raise HTTPException(status_code=404, detail="Contact not found")
    return contact


async def _conversation(
    db: AsyncSession, workspace_id: str, conversation_id: str, *, lock: bool = False
) -> Conversation:
    query = select(Conversation).where(
        Conversation.id == conversation_id,
        Conversation.workspace_id == workspace_id,
        Conversation.deleted_at.is_(None),
    )
    if lock:
        query = query.with_for_update()
    conversation = await db.scalar(query)
    if not conversation:
        raise HTTPException(status_code=404, detail="Conversation not found")
    return conversation


@router.get("", response_model=ConversationPage)
async def list_conversations(
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("conversations.read"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
    cursor: str | None = None,
    limit: int = Query(default=50, ge=1, le=100),
) -> ConversationPage:
    query = select(Conversation).where(
        Conversation.workspace_id == context.workspace.id,
        Conversation.deleted_at.is_(None),
    )
    if cursor:
        try:
            created_at, entity_id = decode_cursor(cursor)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Invalid cursor") from exc
        query = query.where(
            or_(
                Conversation.created_at < created_at,
                and_(Conversation.created_at == created_at, Conversation.id < entity_id),
            )
        )
    rows = list(
        await db.scalars(
            query.order_by(Conversation.created_at.desc(), Conversation.id.desc()).limit(limit + 1)
        )
    )
    page = rows[:limit]
    return ConversationPage(
        items=[ConversationRead.model_validate(item) for item in page],
        next_cursor=(
            encode_cursor(page[-1].created_at, page[-1].id)
            if len(rows) > limit and page
            else None
        ),
    )


@router.post("", response_model=ConversationRead, status_code=status.HTTP_201_CREATED)
async def create_conversation(
    payload: ConversationCreate,
    request: Request,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("conversations.write"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Conversation:
    key = require_idempotency_key(request)
    existing = await db.scalar(
        select(Conversation).where(
            Conversation.workspace_id == context.workspace.id,
            Conversation.idempotency_key == key,
        )
    )
    if existing:
        if existing.contact_id != payload.contact_id or existing.channel != payload.channel:
            raise HTTPException(status_code=409, detail="Idempotency-Key payload conflict")
        return existing
    await _contact(db, context.workspace.id, payload.contact_id)
    conversation = Conversation(
        workspace_id=context.workspace.id,
        contact_id=payload.contact_id,
        channel=payload.channel,
        idempotency_key=key,
    )
    db.add(conversation)
    await db.flush()
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        actor_user_id=context.user.id,
        action="conversation.created",
        target_type="conversation",
        target_id=conversation.id,
        after={"contact_id": payload.contact_id, "channel": payload.channel},
        request_id=getattr(request.state, "request_id", None),
    )
    await db.commit()
    await db.refresh(conversation)
    return conversation


@router.get("/{conversation_id}/messages", response_model=MessagePage)
async def list_messages(
    conversation_id: str,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("conversations.read"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
    cursor: str | None = None,
    limit: int = Query(default=50, ge=1, le=100),
) -> MessagePage:
    await _conversation(db, context.workspace.id, conversation_id)
    query = select(ConversationMessage).where(
        ConversationMessage.workspace_id == context.workspace.id,
        ConversationMessage.conversation_id == conversation_id,
    )
    if cursor:
        try:
            created_at, entity_id = decode_cursor(cursor)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Invalid cursor") from exc
        query = query.where(
            or_(
                ConversationMessage.created_at < created_at,
                and_(
                    ConversationMessage.created_at == created_at,
                    ConversationMessage.id < entity_id,
                ),
            )
        )
    rows = list(
        await db.scalars(
            query.order_by(
                ConversationMessage.created_at.desc(), ConversationMessage.id.desc()
            ).limit(limit + 1)
        )
    )
    page = rows[:limit]
    return MessagePage(
        items=[ConversationMessageRead.model_validate(item) for item in page],
        next_cursor=(
            encode_cursor(page[-1].created_at, page[-1].id)
            if len(rows) > limit and page
            else None
        ),
    )


@router.post(
    "/{conversation_id}/messages",
    response_model=ConversationMessageRead,
    status_code=status.HTTP_201_CREATED,
)
async def send_sandbox_message(
    conversation_id: str,
    payload: ConversationMessageCreate,
    request: Request,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("conversations.write"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ConversationMessage:
    key = require_idempotency_key(request)
    existing = await db.scalar(
        select(ConversationMessage).where(
            ConversationMessage.workspace_id == context.workspace.id,
            ConversationMessage.idempotency_key == key,
        )
    )
    if existing:
        requested_channel = payload.channel or existing.channel
        if (
            existing.conversation_id != conversation_id
            or existing.body != payload.body
            or existing.channel != requested_channel
        ):
            raise HTTPException(status_code=409, detail="Idempotency-Key payload conflict")
        return existing
    conversation = await _conversation(
        db, context.workspace.id, conversation_id, lock=True
    )
    channel = payload.channel or conversation.channel
    if channel != conversation.channel:
        raise HTTPException(status_code=422, detail="Message channel must match conversation")
    contact = await _contact(db, context.workspace.id, conversation.contact_id)
    if await is_suppressed(
        db,
        workspace_id=context.workspace.id,
        contact_id=contact.id,
        channel=channel,
    ):
        raise HTTPException(status_code=409, detail="Contact is opted out for this channel")
    recipient = contact.email if channel == "email" else contact.phone
    if not recipient:
        raise HTTPException(status_code=422, detail="Contact has no address for this channel")
    now = utc_now()
    message = ConversationMessage(
        workspace_id=context.workspace.id,
        conversation_id=conversation.id,
        contact_id=contact.id,
        channel=channel,
        direction="outbound",
        body=payload.body,
        status="sandbox_sent",
        idempotency_key=key,
        sent_by_user_id=context.user.id,
    )
    db.add(message)
    conversation.last_message_at = now
    conversation.version += 1
    await db.flush()
    add_outbox(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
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
            "idempotency_key": key,
            "correlation_id": getattr(request.state, "request_id", message.id),
        },
    )
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        actor_user_id=context.user.id,
        action="sandbox.message.sent",
        target_type="conversation_message",
        target_id=message.id,
        after={"conversation_id": conversation.id, "channel": channel},
        request_id=getattr(request.state, "request_id", None),
    )
    await db.commit()
    await db.refresh(message)
    return message
