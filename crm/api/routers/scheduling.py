from __future__ import annotations

from datetime import date, datetime, time, timedelta, timezone
import hashlib
import json
from typing import Annotated, Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request, status
from sqlalchemy import and_, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..auth_limiter import public_write_rate_limiter
from ..alpha_services import add_outbox, as_utc, find_or_create_contact, require_idempotency_key
from ..calendar_orchestration import (
    CalendarOrchestrationError,
    google_busy_windows,
    scheduling_worker_available,
    schedule_google_appointment,
)
from ..config import get_settings
from ..database import get_db, set_public_calendar
from ..dependencies import WorkspaceContext, require_workspace_permission
from ..google_calendar_service import GoogleConnectionError, execute_google_operation
from ..models import (
    Appointment,
    Calendar,
    Contact,
    IdempotencyRecord,
    Workspace,
    new_uuid,
    utc_now,
)
from ..providers import GoogleOAuthError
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
PUBLIC_BOOKING_HORIZON_DAYS = 90
PUBLIC_GOOGLE_FREEBUSY_PURPOSE = "public-google-freebusy"
PUBLIC_BOOKING_STATUS_PURPOSE = "public-booking-status"
CALENDAR_IDEMPOTENCY_TTL = timedelta(days=1)
ATTENDEE_DISPLAY_NAME_MAX_LENGTH = 240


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


def _validate_public_booking_date(calendar: Calendar, target: date) -> None:
    today = utc_now().astimezone(_timezone(calendar.timezone)).date()
    if target < today or target > today + timedelta(days=PUBLIC_BOOKING_HORIZON_DAYS):
        raise HTTPException(
            status_code=422,
            detail=f"Booking dates must be within the next {PUBLIC_BOOKING_HORIZON_DAYS} days",
        )


def _calendar_request_hash(payload: CalendarCreate) -> str:
    encoded = json.dumps(
        payload.model_dump(mode="json"),
        sort_keys=True,
        separators=(",", ":"),
    ).encode()
    return hashlib.sha256(encoded).hexdigest()


def _booking_request_hash(payload: BookingCreate, *, calendar_timezone: str) -> str:
    encoded = json.dumps(
        {
            "email": str(payload.email).strip().casefold(),
            "first_name": payload.first_name.strip(),
            "last_name": payload.last_name.strip(),
            "phone": (payload.phone or "").strip(),
            "start_at": as_utc(payload.start_at).isoformat(),
            "timezone": payload.timezone or calendar_timezone,
        },
        sort_keys=True,
        separators=(",", ":"),
    ).encode()
    return hashlib.sha256(encoded).hexdigest()


def _attendee_display_name(first_name: str, last_name: str, email: str) -> str:
    display_name = " ".join(
        value.strip() for value in (first_name, last_name) if value.strip()
    ) or email
    # Booking names are independently bounded, but the standards-compliant
    # email fallback can still be longer than the snapshot column. Keep the
    # immutable provider payload within the same explicit database contract.
    return display_name[:ATTENDEE_DISPLAY_NAME_MAX_LENGTH]


async def _calendar_idempotency_replay(
    db: AsyncSession,
    *,
    user_id: str,
    workspace_id: str,
    path: str,
    key: str,
    request_hash: str,
) -> CalendarRead | None:
    existing = await db.scalar(
        select(IdempotencyRecord).where(
            IdempotencyRecord.user_id == user_id,
            IdempotencyRecord.workspace_id == workspace_id,
            IdempotencyRecord.method == "POST",
            IdempotencyRecord.path == path,
            IdempotencyRecord.idempotency_key == key,
        )
    )
    if not existing:
        return None
    if existing.request_hash != request_hash:
        raise HTTPException(
            status_code=409, detail="Idempotency-Key payload conflict"
        )
    if existing.response_status != status.HTTP_201_CREATED or not isinstance(
        existing.response_body, dict
    ):
        raise HTTPException(
            status_code=409, detail="Idempotent response is unavailable"
        )
    return CalendarRead.model_validate(existing.response_body)


async def _calendar_by_slug(
    db: AsyncSession,
    workspace_slug: str,
    calendar_slug: str,
    *,
    lock: bool = False,
) -> Calendar:
    query = select(Calendar).join(
        Workspace, Workspace.id == Calendar.workspace_id
    ).where(
        Workspace.slug == workspace_slug,
        Workspace.deleted_at.is_(None),
        Calendar.slug == calendar_slug,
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
    _validate_public_booking_date(calendar, target)
    windows = calendar.availability.get(WEEKDAYS[target.weekday()], [])
    day_start = datetime.combine(target, time.min, tzinfo=tz).astimezone(timezone.utc)
    day_end = datetime.combine(
        target + timedelta(days=1), time.min, tzinfo=tz
    ).astimezone(timezone.utc)
    busy = list(
        await db.scalars(
            select(Appointment).where(
                Appointment.calendar_id == calendar.id,
                Appointment.status == "confirmed",
                Appointment.start_at < day_end,
                Appointment.end_at > day_start,
                Appointment.deleted_at.is_(None),
            )
        )
    )
    external_busy: list[tuple[datetime, datetime]] = []
    if calendar.provider == "google":
        if calendar.provider_status != "ready":
            raise HTTPException(
                status_code=503,
                detail="Google Calendar scheduling needs attention",
            )
        try:
            external_busy = await google_busy_windows(
                workspace_id=calendar.workspace_id,
                calendar_id=calendar.id,
                time_min=day_start,
                time_max=day_end,
                timezone_name=calendar.timezone,
            )
        except CalendarOrchestrationError as exc:
            raise HTTPException(
                status_code=503,
                detail="Google Calendar availability could not be verified",
            ) from exc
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
            ) and not any(
                as_utc(external_start) < end_utc
                and as_utc(external_end) > start_utc
                for external_start, external_end in external_busy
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
) -> Calendar | CalendarRead:
    key = require_idempotency_key(request)
    path = request.url.path
    request_hash = _calendar_request_hash(payload)
    replay = await _calendar_idempotency_replay(
        db,
        user_id=context.user.id,
        workspace_id=context.workspace.id,
        path=path,
        key=key,
        request_hash=request_hash,
    )
    if replay:
        return replay
    _timezone(payload.timezone)
    availability = _validate_availability(payload.availability or DEFAULT_AVAILABILITY)
    integration_connection_id: str | None = None
    provider_calendar_name: str | None = None
    provider_status = "not_connected"
    if payload.provider == "crm":
        if payload.provider_calendar_id:
            raise HTTPException(
                status_code=422,
                detail="A provider calendar can only be selected for Google scheduling",
            )
    else:
        if (
            not get_settings().google_scheduling_configured
            or not await scheduling_worker_available()
        ):
            raise HTTPException(
                status_code=503,
                detail="Google Calendar scheduling worker is not configured",
            )
        if not payload.provider_calendar_id:
            raise HTTPException(
                status_code=422,
                detail="Choose a writable Google Calendar",
            )

        async def discover_google_calendars(client, access_token: str):
            return await client.list_calendars(access_token)

        try:
            calendars, google_session = await execute_google_operation(
                db,
                context.workspace.id,
                discover_google_calendars,
                lock=True,
            )
        except (GoogleConnectionError, GoogleOAuthError) as exc:
            error_code = exc.code
            # No calendar row exists yet. Commit provider health/token changes
            # from the workspace-bound operation instead of hiding a degraded
            # connection behind a rollback.
            await db.commit()
            status_code = 409 if error_code in {
                "not_connected",
                "required_scope_missing",
            } else 503
            raise HTTPException(
                status_code=status_code,
                detail="Google Calendar must be reconnected for scheduling",
            ) from exc
        selected = next(
            (item for item in calendars if item.id == payload.provider_calendar_id),
            None,
        )
        if not selected or selected.access_role not in {"owner", "writer"}:
            raise HTTPException(
                status_code=422,
                detail="The selected Google Calendar is not writable",
            )
        integration_connection_id = google_session.connection.id
        provider_calendar_name = selected.summary
        provider_status = "ready"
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
        provider=payload.provider,
        integration_connection_id=integration_connection_id,
        provider_calendar_id=payload.provider_calendar_id,
        provider_calendar_name=provider_calendar_name,
        provider_status=provider_status,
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
        after={
            "name": calendar.name,
            "slug": calendar.slug,
            "provider": calendar.provider,
            "provider_calendar_name": calendar.provider_calendar_name,
        },
        request_id=getattr(request.state, "request_id", None),
    )
    response = CalendarRead.model_validate(calendar)
    db.add(
        IdempotencyRecord(
            user_id=context.user.id,
            workspace_id=context.workspace.id,
            method="POST",
            path=path,
            idempotency_key=key,
            request_hash=request_hash,
            response_status=status.HTTP_201_CREATED,
            response_body=response.model_dump(mode="json"),
            expires_at=utc_now() + CALENDAR_IDEMPOTENCY_TTL,
        )
    )
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        replay = await _calendar_idempotency_replay(
            db,
            user_id=context.user.id,
            workspace_id=context.workspace.id,
            path=path,
            key=key,
            request_hash=request_hash,
        )
        if replay:
            return replay
        raise
    await db.refresh(calendar)
    return calendar


@router.get(
    "/public/booking/{workspace_slug}/{calendar_slug}",
    response_model=PublicCalendar,
)
async def public_calendar(
    workspace_slug: str,
    calendar_slug: str,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> PublicCalendar:
    await set_public_calendar(db, calendar_slug)
    calendar = await _calendar_by_slug(db, workspace_slug, calendar_slug)
    return PublicCalendar(
        name=calendar.name,
        slug=calendar.slug,
        timezone=calendar.timezone,
        duration_minutes=calendar.duration_minutes,
        provider=calendar.provider,
        provider_status=calendar.provider_status,
    )


@router.get(
    "/public/booking/{workspace_slug}/{calendar_slug}/slots",
    response_model=AvailabilitySlots,
)
async def public_slots(
    workspace_slug: str,
    calendar_slug: str,
    request: Request,
    date_value: date = Query(alias="date"),
    db: Annotated[AsyncSession, Depends(get_db)] = None,
) -> AvailabilitySlots:
    await set_public_calendar(db, calendar_slug)
    calendar = await _calendar_by_slug(db, workspace_slug, calendar_slug)
    _validate_public_booking_date(calendar, date_value)
    if calendar.provider == "google":
        await public_write_rate_limiter.check_read(
            purpose=PUBLIC_GOOGLE_FREEBUSY_PURPOSE,
            ip_address=request.client.host[:64] if request.client else "unknown",
            target=f"google:{calendar.id}",
            variant=date_value.isoformat(),
        )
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
        provider=appointment.provider,
        provider_sync_status=appointment.provider_sync_status,
        provider_event_url=appointment.provider_event_url,
    )


@router.get(
    "/public/booking/{workspace_slug}/{calendar_slug}/bookings/{appointment_id}",
    response_model=BookingResponse,
)
async def public_booking_status(
    workspace_slug: str,
    calendar_slug: str,
    appointment_id: Annotated[str, Path(min_length=36, max_length=36)],
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> BookingResponse:
    """Return only the booking created by this browser's original request.

    Appointment IDs are unguessable UUIDs, while the original idempotency key
    acts as a second bearer secret and never appears in the URL. PostgreSQL RLS
    is scoped by the globally unique calendar slug, then the route's workspace
    slug is independently matched before any booking state is returned.
    """

    key = require_idempotency_key(request)
    await set_public_calendar(db, calendar_slug)
    calendar = await _calendar_by_slug(db, workspace_slug, calendar_slug)
    await public_write_rate_limiter.check_read(
        purpose=PUBLIC_BOOKING_STATUS_PURPOSE,
        ip_address=request.client.host[:64] if request.client else "unknown",
        target=f"booking:{calendar.id}:{appointment_id}",
        variant=key,
    )
    appointment = await db.scalar(
        select(Appointment).where(
            Appointment.id == appointment_id,
            Appointment.calendar_id == calendar.id,
            Appointment.idempotency_key == key,
            Appointment.deleted_at.is_(None),
        )
    )
    if not appointment:
        # Deliberately use the same response for a wrong appointment, slug, or
        # idempotency key so this public endpoint cannot be used as an oracle.
        raise HTTPException(status_code=404, detail="Booking status not found")
    return _booking_response(appointment)


@router.post(
    "/public/booking/{workspace_slug}/{calendar_slug}/bookings",
    response_model=BookingResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_booking(
    workspace_slug: str,
    calendar_slug: str,
    payload: BookingCreate,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> BookingResponse:
    key = require_idempotency_key(request)
    await set_public_calendar(db, calendar_slug)
    calendar = await _calendar_by_slug(
        db, workspace_slug, calendar_slug, lock=True
    )
    request_hash = _booking_request_hash(payload, calendar_timezone=calendar.timezone)
    existing = await db.scalar(
        select(Appointment).where(
            Appointment.calendar_id == calendar.id,
            Appointment.idempotency_key == key,
        )
    )
    if existing:
        if existing.booking_request_hash is not None:
            payload_conflict = existing.booking_request_hash != request_hash
        else:
            # Legacy appointments predate immutable request hashes. Retain the
            # old best-effort comparison only for those historical rows; new
            # booking retries never depend on a mutable Contact.
            existing_contact = await db.scalar(
                select(Contact).where(
                    Contact.id == existing.contact_id,
                    Contact.workspace_id == calendar.workspace_id,
                    Contact.deleted_at.is_(None),
                )
            )
            requested_timezone = payload.timezone or calendar.timezone
            payload_conflict = (
                not existing_contact
                or as_utc(existing.start_at) != as_utc(payload.start_at)
                or existing.timezone != requested_timezone
                or existing_contact.first_name != payload.first_name.strip()
                or existing_contact.last_name != payload.last_name.strip()
                or (existing_contact.email or "").casefold()
                != str(payload.email).casefold()
                or (existing_contact.phone or "") != (payload.phone or "").strip()
            )
        if payload_conflict:
            raise HTTPException(status_code=409, detail="Idempotency-Key payload conflict")
        if existing.provider_sync_status == "conflict":
            raise HTTPException(
                status_code=409,
                detail="That time is no longer available on Google Calendar",
            )
        return _booking_response(existing)
    await public_write_rate_limiter.check(
        purpose="public-booking",
        ip_address=request.client.host[:64] if request.client else "unknown",
        target=f"calendar:{calendar.id}",
        identity=str(payload.email),
    )
    start_at = as_utc(payload.start_at)
    local_date = start_at.astimezone(_timezone(calendar.timezone)).date()
    _validate_public_booking_date(calendar, local_date)
    if calendar.provider == "google":
        await public_write_rate_limiter.check_read(
            purpose=PUBLIC_GOOGLE_FREEBUSY_PURPOSE,
            ip_address=request.client.host[:64] if request.client else "unknown",
            target=f"google:{calendar.id}",
            variant=local_date.isoformat(),
        )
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
        id=new_uuid(),
        workspace_id=workspace.id,
        calendar_id=calendar.id,
        contact_id=contact.id,
        attendee_email_snapshot=str(payload.email).strip(),
        attendee_display_name_snapshot=_attendee_display_name(
            payload.first_name, payload.last_name, str(payload.email).strip()
        ),
        booking_request_hash=request_hash,
        start_at=start_at,
        end_at=start_at + timedelta(minutes=calendar.duration_minutes),
        timezone=payload.timezone or calendar.timezone,
        idempotency_key=key,
        provider=calendar.provider,
        provider_sync_status=(
            "pending" if calendar.provider == "google" else "not_applicable"
        ),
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
        payload={
            "contact_id": contact.id,
            "calendar_id": calendar.id,
            "provider": calendar.provider,
        },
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
        await set_public_calendar(db, calendar_slug)
        replay = await db.scalar(
            select(Appointment).where(
                Appointment.calendar_id == calendar.id,
                Appointment.idempotency_key == key,
            )
        )
        if replay:
            if (
                replay.booking_request_hash is not None
                and replay.booking_request_hash != request_hash
            ):
                raise HTTPException(
                    status_code=409, detail="Idempotency-Key payload conflict"
                )
            return _booking_response(replay)
        raise
    if calendar.provider == "google":
        try:
            provider_result = await schedule_google_appointment(
                workspace_id=workspace.id,
                appointment_id=appointment.id,
            )
            await db.refresh(appointment)
            if provider_result.status == "conflict":
                raise HTTPException(
                    status_code=409,
                    detail="That time is no longer available on Google Calendar",
                )
        except CalendarOrchestrationError:
            # The committed outbox row is the durable recovery path. Return an
            # honest pending state instead of losing or duplicating the booking.
            appointment.provider_sync_status = "pending"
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
