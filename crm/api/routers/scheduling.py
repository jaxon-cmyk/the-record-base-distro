from __future__ import annotations

from datetime import date, datetime, time, timedelta, timezone
from typing import Annotated, Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import and_, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..auth_limiter import public_write_rate_limiter
from ..alpha_services import add_outbox, as_utc, find_or_create_contact, require_idempotency_key
from ..database import get_db, set_public_calendar
from ..dependencies import WorkspaceContext, require_workspace_permission
from ..models import Appointment, Calendar, Contact, Workspace, utc_now
from ..schemas import (
    AppointmentPage,
    AppointmentRead,
    AvailabilitySlots,
    BookingCreate,
    BookingResponse,
    CalendarCreate,
    CalendarRead,
    PublicCalendar,
)
from ..services import decode_cursor, encode_cursor, record_audit, slugify


router = APIRouter(tags=["scheduling"])
WEEKDAYS = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")
DEFAULT_AVAILABILITY = {
    day: ([{"start": "09:00", "end": "17:00"}] if day in WEEKDAYS[:5] else [])
    for day in WEEKDAYS
}


def _timezone(name: str) -> ZoneInfo:
    try:
        return ZoneInfo(name)
    except ZoneInfoNotFoundError as exc:
        raise HTTPException(status_code=422, detail="Timezone is invalid") from exc


def _parse_clock(value: str) -> time:
    try:
        return time.fromisoformat(value)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Availability times must use HH:MM") from exc


def _validate_availability(value: dict[str, list[dict[str, str]]]) -> dict[str, Any]:
    result: dict[str, Any] = {day: [] for day in WEEKDAYS}
    for day, windows in value.items():
        if day not in WEEKDAYS:
            raise HTTPException(status_code=422, detail=f"Unknown availability day: {day}")
        for window in windows:
            start = _parse_clock(str(window.get("start", "")))
            end = _parse_clock(str(window.get("end", "")))
            if start >= end:
                raise HTTPException(status_code=422, detail="Availability start must precede end")
            result[day].append({"start": start.strftime("%H:%M"), "end": end.strftime("%H:%M")})
    return result


async def _calendar_by_slug(db: AsyncSession, slug: str, *, lock: bool = False) -> Calendar:
    query = select(Calendar).where(
        Calendar.slug == slug,
        Calendar.is_active.is_(True),
        Calendar.deleted_at.is_(None),
    )
    if lock:
        query = query.with_for_update()
    calendar = await db.scalar(query)
    if not calendar:
        raise HTTPException(status_code=404, detail="Booking calendar not found")
    return calendar


async def _slots_for_date(db: AsyncSession, calendar: Calendar, target: date) -> list[datetime]:
    tz = _timezone(calendar.timezone)
    windows = calendar.availability.get(WEEKDAYS[target.weekday()], [])
    busy = list(
        await db.scalars(
            select(Appointment).where(
                Appointment.calendar_id == calendar.id,
                Appointment.status == "confirmed",
                Appointment.start_at < datetime.combine(target + timedelta(days=1), time.min, tzinfo=tz).astimezone(timezone.utc),
                Appointment.end_at > datetime.combine(target, time.min, tzinfo=tz).astimezone(timezone.utc),
                Appointment.deleted_at.is_(None),
            )
        )
    )
    result: list[datetime] = []
    now = utc_now()
    duration = timedelta(minutes=calendar.duration_minutes)
    for window in windows:
        cursor = datetime.combine(target, _parse_clock(window["start"]), tzinfo=tz)
        end = datetime.combine(target, _parse_clock(window["end"]), tzinfo=tz)
        while cursor + duration <= end:
            start_utc = cursor.astimezone(timezone.utc)
            end_utc = start_utc + duration
            if start_utc > now and not any(
                as_utc(item.start_at) < end_utc and as_utc(item.end_at) > start_utc
                for item in busy
            ):
                result.append(start_utc)
            cursor += duration
    return result


@router.get("/workspaces/{workspace_id}/calendars", response_model=list[CalendarRead])
async def list_calendars(
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("calendars.read"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[Calendar]:
    return list(
        await db.scalars(
            select(Calendar)
            .where(Calendar.workspace_id == context.workspace.id, Calendar.deleted_at.is_(None))
            .order_by(Calendar.created_at.desc())
        )
    )


@router.post(
    "/workspaces/{workspace_id}/calendars",
    response_model=CalendarRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_calendar(
    payload: CalendarCreate,
    request: Request,
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("calendars.write"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Calendar:
    _timezone(payload.timezone)
    availability = _validate_availability(payload.availability or DEFAULT_AVAILABILITY)
    base = slugify(payload.slug or payload.name)
    slug = base
    suffix = 1
    while await db.scalar(select(Calendar.id).where(Calendar.slug == slug)):
        suffix += 1
        slug = f"{base[:108]}-{suffix}"
    calendar = Calendar(
        workspace_id=context.workspace.id,
        name=payload.name.strip(),
        slug=slug,
        timezone=payload.timezone,
        duration_minutes=payload.duration_minutes,
        availability=availability,
    )
    db.add(calendar)
    await db.flush()
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=context.workspace.id,
        actor_user_id=context.user.id,
        action="calendar.created",
        target_type="calendar",
        target_id=calendar.id,
        after={"name": calendar.name, "slug": calendar.slug},
        request_id=getattr(request.state, "request_id", None),
    )
    await db.commit()
    await db.refresh(calendar)
    return calendar


@router.get("/public/booking/{slug}", response_model=PublicCalendar)
async def public_calendar(
    slug: str, db: Annotated[AsyncSession, Depends(get_db)]
) -> PublicCalendar:
    await set_public_calendar(db, slug)
    calendar = await _calendar_by_slug(db, slug)
    return PublicCalendar(
        name=calendar.name,
        slug=calendar.slug,
        timezone=calendar.timezone,
        duration_minutes=calendar.duration_minutes,
    )


@router.get("/public/booking/{slug}/slots", response_model=AvailabilitySlots)
async def public_slots(
    slug: str,
    date_value: date = Query(alias="date"),
    db: Annotated[AsyncSession, Depends(get_db)] = None,
) -> AvailabilitySlots:
    await set_public_calendar(db, slug)
    calendar = await _calendar_by_slug(db, slug)
    slots = await _slots_for_date(db, calendar, date_value)
    return AvailabilitySlots(
        date=date_value.isoformat(), timezone=calendar.timezone, slots=slots
    )


def _booking_response(appointment: Appointment) -> BookingResponse:
    return BookingResponse(
        appointment_id=appointment.id,
        contact_id=appointment.contact_id,
        start_at=appointment.start_at,
        end_at=appointment.end_at,
        status=appointment.status,
    )


@router.post(
    "/public/booking/{slug}/bookings",
    response_model=BookingResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_booking(
    slug: str,
    payload: BookingCreate,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> BookingResponse:
    key = require_idempotency_key(request)
    await set_public_calendar(db, slug)
    calendar = await _calendar_by_slug(db, slug, lock=True)
    existing = await db.scalar(
        select(Appointment).where(
            Appointment.calendar_id == calendar.id,
            Appointment.idempotency_key == key,
        )
    )
    if existing:
        existing_contact = await db.scalar(
            select(Contact).where(
                Contact.id == existing.contact_id,
                Contact.workspace_id == calendar.workspace_id,
                Contact.deleted_at.is_(None),
            )
        )
        requested_timezone = payload.timezone or calendar.timezone
        if (
            not existing_contact
            or as_utc(existing.start_at) != as_utc(payload.start_at)
            or existing.timezone != requested_timezone
            or existing_contact.first_name != payload.first_name.strip()
            or existing_contact.last_name != payload.last_name.strip()
            or (existing_contact.email or "").lower() != str(payload.email).lower()
            or (existing_contact.phone or "") != (payload.phone or "")
        ):
            raise HTTPException(status_code=409, detail="Idempotency-Key payload conflict")
        return _booking_response(existing)
    await public_write_rate_limiter.check(
        purpose="public-booking",
        ip_address=request.client.host[:64] if request.client else "unknown",
        target=calendar.slug,
        identity=str(payload.email),
    )
    start_at = as_utc(payload.start_at)
    local_date = start_at.astimezone(_timezone(calendar.timezone)).date()
    valid_slots = await _slots_for_date(db, calendar, local_date)
    if start_at not in valid_slots:
        raise HTTPException(status_code=409, detail="Selected booking slot is unavailable")
    workspace = await db.scalar(
        select(Workspace).where(Workspace.id == calendar.workspace_id, Workspace.deleted_at.is_(None))
    )
    if not workspace:
        raise HTTPException(status_code=404, detail="Booking calendar not found")
    contact, _ = await find_or_create_contact(
        db,
        organization_id=workspace.organization_id,
        workspace_id=workspace.id,
        first_name=payload.first_name,
        last_name=payload.last_name,
        email=str(payload.email),
        phone=payload.phone,
    )
    appointment = Appointment(
        workspace_id=workspace.id,
        calendar_id=calendar.id,
        contact_id=contact.id,
        start_at=start_at,
        end_at=start_at + timedelta(minutes=calendar.duration_minutes),
        timezone=payload.timezone or calendar.timezone,
        idempotency_key=key,
    )
    db.add(appointment)
    await db.flush()
    add_outbox(
        db,
        organization_id=workspace.organization_id,
        workspace_id=workspace.id,
        event_type="appointment.booked",
        aggregate_type="appointment",
        aggregate_id=appointment.id,
        payload={"contact_id": contact.id, "calendar_id": calendar.id},
    )
    record_audit(
        db,
        organization_id=workspace.organization_id,
        workspace_id=workspace.id,
        actor_user_id=None,
        action="appointment.booked",
        target_type="appointment",
        target_id=appointment.id,
        after={"contact_id": contact.id, "start_at": start_at.isoformat()},
        request_id=getattr(request.state, "request_id", None),
    )
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        await set_public_calendar(db, slug)
        replay = await db.scalar(
            select(Appointment).where(
                Appointment.calendar_id == calendar.id,
                Appointment.idempotency_key == key,
            )
        )
        if replay:
            return _booking_response(replay)
        raise
    return _booking_response(appointment)


@router.get("/workspaces/{workspace_id}/appointments", response_model=AppointmentPage)
async def list_appointments(
    context: Annotated[
        WorkspaceContext, Depends(require_workspace_permission("calendars.read"))
    ],
    db: Annotated[AsyncSession, Depends(get_db)],
    cursor: str | None = None,
    limit: int = Query(default=50, ge=1, le=100),
) -> AppointmentPage:
    query = select(Appointment).where(
        Appointment.workspace_id == context.workspace.id,
        Appointment.deleted_at.is_(None),
    )
    if cursor:
        try:
            created_at, entity_id = decode_cursor(cursor)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Invalid cursor") from exc
        query = query.where(
            or_(
                Appointment.created_at < created_at,
                and_(Appointment.created_at == created_at, Appointment.id < entity_id),
            )
        )
    rows = list(
        await db.scalars(
            query.order_by(Appointment.created_at.desc(), Appointment.id.desc()).limit(limit + 1)
        )
    )
    page = rows[:limit]
    return AppointmentPage(
        items=[AppointmentRead.model_validate(item) for item in page],
        next_cursor=(
            encode_cursor(page[-1].created_at, page[-1].id)
            if len(rows) > limit and page
            else None
        ),
    )
