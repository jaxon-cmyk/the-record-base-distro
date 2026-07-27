from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..alpha_services import add_outbox
from ..database import get_db
from ..dependencies import WorkspaceContext, require_workspace_permission
from ..models import ConsentRecord, Contact
from ..schemas import ConsentCreate, ConsentRead
from ..services import record_audit


router = APIRouter(
    prefix="/workspaces/{workspace_id}/contacts/{contact_id}/consents",
    tags=["consent"],
)


async def _require_contact(db: AsyncSession, workspace_id: str, contact_id: str) -> None:
    exists = await db.scalar(
        select(Contact.id).where(
            Contact.id == contact_id,
            Contact.workspace_id == workspace_id,
            Contact.deleted_at.is_(None),
        )
    )
    if not exists:
        raise HTTPException(status_code=404, detail="Contact not found")


@router.get("", response_model=list[ConsentRead])
async def list_consents(
    contact_id: str,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("contacts.read"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[ConsentRecord]:
    await _require_contact(db, context.workspace.id, contact_id)
    return list(
        await db.scalars(
            select(ConsentRecord)
            .where(
                ConsentRecord.workspace_id == context.workspace.id,
                ConsentRecord.contact_id == contact_id,
            )
            .order_by(ConsentRecord.created_at.desc(), ConsentRecord.id.desc())
        )
    )


@router.post("", response_model=ConsentRead, status_code=status.HTTP_201_CREATED)
async def record_consent(
    contact_id: str,
    payload: ConsentCreate,
    request: Request,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("contacts.write"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ConsentRecord:
    await _require_contact(db, context.workspace.id, contact_id)
    record = ConsentRecord(
        workspace_id=context.workspace.id,
        contact_id=contact_id,
        channel=payload.channel,
        status=payload.status,
        source=payload.source.strip(),
        evidence=payload.evidence,
        legal_basis=payload.legal_basis,
        recorded_by_user_id=context.user.id,
    )
    db.add(record)
    await db.flush()
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        actor_user_id=context.user.id,
        action=f"consent.{payload.status}",
        target_type="contact",
        target_id=contact_id,
        after={"channel": payload.channel, "source": payload.source},
        request_id=getattr(request.state, "request_id", None),
    )
    add_outbox(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        event_type="consent.changed",
        aggregate_type="consent_record",
        aggregate_id=record.id,
        payload={"contact_id": contact_id, "channel": payload.channel, "status": payload.status},
    )
    await db.commit()
    await db.refresh(record)
    return record
