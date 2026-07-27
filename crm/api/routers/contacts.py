from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import and_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..database import get_db
from ..dependencies import WorkspaceContext, require_workspace_permission
from ..models import Contact, Membership, Organization, PlanVersion, utc_now
from ..schemas import ContactCreate, ContactPage, ContactRead, ContactUpdate
from ..services import decode_cursor, encode_cursor, model_snapshot, record_audit


router = APIRouter(prefix="/workspaces/{workspace_id}/contacts", tags=["contacts"])


async def _get_contact(db: AsyncSession, workspace_id: str, contact_id: str) -> Contact:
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


async def _validate_owner(
    db: AsyncSession, workspace_id: str, owner_user_id: str | None
) -> None:
    if not owner_user_id:
        return
    membership = await db.scalar(
        select(Membership.id).where(
            Membership.user_id == owner_user_id,
            Membership.workspace_id == workspace_id,
            Membership.deleted_at.is_(None),
        )
    )
    if not membership:
        raise HTTPException(status_code=422, detail="Owner is not a workspace member")


@router.get("", response_model=ContactPage)
async def list_contacts(
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("contacts.read"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
    q: str | None = Query(default=None, max_length=200),
    cursor: str | None = None,
    limit: int = Query(default=50, ge=1, le=100),
) -> ContactPage:
    query = select(Contact).where(
        Contact.workspace_id == context.workspace.id,
        Contact.deleted_at.is_(None),
    )
    if q:
        pattern = f"%{q.strip()}%"
        query = query.where(
            or_(
                Contact.first_name.ilike(pattern),
                Contact.last_name.ilike(pattern),
                Contact.email.ilike(pattern),
                Contact.phone.ilike(pattern),
                Contact.company_name.ilike(pattern),
            )
        )
    if cursor:
        try:
            created_at, entity_id = decode_cursor(cursor)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Invalid cursor") from exc
        query = query.where(
            or_(
                Contact.created_at < created_at,
                and_(Contact.created_at == created_at, Contact.id < entity_id),
            )
        )
    items = list(
        await db.scalars(
            query.order_by(Contact.created_at.desc(), Contact.id.desc()).limit(limit + 1)
        )
    )
    has_more = len(items) > limit
    page_items = items[:limit]
    next_cursor = (
        encode_cursor(page_items[-1].created_at, page_items[-1].id)
        if has_more and page_items
        else None
    )
    return ContactPage(
        items=[ContactRead.model_validate(item) for item in page_items],
        next_cursor=next_cursor,
    )


@router.post("", response_model=ContactRead, status_code=status.HTTP_201_CREATED)
async def create_contact(
    payload: ContactCreate,
    request: Request,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("contacts.write"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Contact:
    organization = await db.scalar(
        select(Organization)
        .where(Organization.id == context.organization.id)
        .with_for_update()
    )
    if not organization:
        raise HTTPException(status_code=404, detail="Organization not found")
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
    await _validate_owner(db, context.workspace.id, payload.owner_user_id)
    values = payload.model_dump()
    if values.get("email"):
        values["email"] = str(values["email"]).lower()
    contact = Contact(workspace_id=context.workspace.id, **values)
    db.add(contact)
    organization.active_contact_count += 1
    await db.flush()
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        actor_user_id=context.user.id,
        action="contact.created",
        target_type="contact",
        target_id=contact.id,
        after=model_snapshot(contact),
        request_id=getattr(request.state, "request_id", None),
    )
    await db.commit()
    await db.refresh(contact)
    return contact


@router.get("/{contact_id}", response_model=ContactRead)
async def get_contact(
    contact_id: str,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("contacts.read"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Contact:
    return await _get_contact(db, context.workspace.id, contact_id)


@router.patch("/{contact_id}", response_model=ContactRead)
async def update_contact(
    contact_id: str,
    payload: ContactUpdate,
    request: Request,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("contacts.write"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Contact:
    contact = await db.scalar(
        select(Contact)
        .where(
            Contact.id == contact_id,
            Contact.workspace_id == context.workspace.id,
            Contact.deleted_at.is_(None),
        )
        .with_for_update()
    )
    if not contact:
        raise HTTPException(status_code=404, detail="Contact not found")
    if contact.version != payload.version:
        raise HTTPException(status_code=409, detail="Contact version conflict")
    changes = payload.model_dump(exclude_unset=True, exclude={"version"})
    await _validate_owner(db, context.workspace.id, changes.get("owner_user_id"))
    if changes.get("email"):
        changes["email"] = str(changes["email"]).lower()
    before = model_snapshot(contact)
    for field, value in changes.items():
        setattr(contact, field, value)
    contact.version += 1
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        actor_user_id=context.user.id,
        action="contact.updated",
        target_type="contact",
        target_id=contact.id,
        before=before,
        after=model_snapshot(contact),
        request_id=getattr(request.state, "request_id", None),
    )
    await db.commit()
    await db.refresh(contact)
    return contact


@router.delete("/{contact_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_contact(
    contact_id: str,
    request: Request,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("contacts.write"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
    version: int = Query(ge=1),
) -> Response:
    contact = await db.scalar(
        select(Contact)
        .where(
            Contact.id == contact_id,
            Contact.workspace_id == context.workspace.id,
            Contact.deleted_at.is_(None),
        )
        .with_for_update()
    )
    if not contact:
        raise HTTPException(status_code=404, detail="Contact not found")
    if contact.version != version:
        raise HTTPException(status_code=409, detail="Contact version conflict")
    organization = await db.scalar(
        select(Organization)
        .where(Organization.id == context.organization.id)
        .with_for_update()
    )
    if not organization:
        raise HTTPException(status_code=404, detail="Organization not found")
    before = model_snapshot(contact)
    contact.deleted_at = utc_now()
    contact.version += 1
    organization.active_contact_count = max(0, organization.active_contact_count - 1)
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        actor_user_id=context.user.id,
        action="contact.deleted",
        target_type="contact",
        target_id=contact.id,
        before=before,
        request_id=getattr(request.state, "request_id", None),
    )
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
