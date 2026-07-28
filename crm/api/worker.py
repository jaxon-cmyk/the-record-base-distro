from __future__ import annotations

import asyncio
from contextlib import suppress
from functools import lru_cache
import hashlib
import json
import logging
import os
import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta

from temporalio import activity, workflow
from temporalio.client import Client
from temporalio.common import WorkflowIDConflictPolicy, WorkflowIDReusePolicy
from temporalio.exceptions import ApplicationError, WorkflowAlreadyStartedError
from temporalio.worker import Worker
from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from .calendar_workflows import (
    GOOGLE_APPOINTMENT_OUTBOX_LEASE,
    GOOGLE_APPOINTMENT_WORKFLOW_TIMEOUT,
    GoogleAppointmentRequest,
    GoogleAppointmentResponse,
    GoogleBusyRequest,
    GoogleBusyResponse,
    GoogleCalendarAppointmentWorkflow,
    GoogleCalendarAvailabilityWorkflow,
)
from .calendar_orchestration import (
    WORKER_HEARTBEAT_TTL_SECONDS,
    worker_heartbeat_key,
)
from .config import get_settings
from .google_calendar_service import (
    GoogleConnectionError,
    as_utc,
    execute_google_operation,
)
from .models import (
    Appointment,
    Calendar,
    OutboxEvent,
    utc_now,
)
from .providers import GoogleOAuthError


logger = logging.getLogger("crm.worker")
GOOGLE_OUTBOX_MAX_ATTEMPTS = 5
_ACTIVE_WORKER_ID: str | None = None


@lru_cache(maxsize=1)
def _worker_session_factory() -> async_sessionmaker[AsyncSession]:
    settings = get_settings()
    database_url = settings.worker_database_url or settings.database_url
    if settings.environment.lower() == "production":
        if not settings.worker_database_url:
            raise RuntimeError("CRM_WORKER_DATABASE_URL is required in production")
        if settings.worker_database_url == settings.database_url:
            raise RuntimeError(
                "CRM worker and API must use different database roles"
            )
    engine = create_async_engine(database_url, pool_pre_ping=True)
    return async_sessionmaker(
        engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )


@dataclass
class CRMJob:
    workspace_id: str
    job_type: str
    payload: dict[str, object]


@activity.defn
async def record_job_checkpoint(job: CRMJob) -> dict[str, str]:
    """Initial durable activity used to prove worker execution and routing.

    Provider adapters will replace or extend this activity as their individual
    contracts are enabled. Payloads are deliberately not logged so tenant data
    cannot leak through the worker's operational logs.
    """

    activity.logger.info(
        "CRM job checkpoint recorded",
        extra={"workspace_id": job.workspace_id, "job_type": job.job_type},
    )
    if _ACTIVE_WORKER_ID is None:
        raise RuntimeError("CRM worker process identity is unavailable")
    return {
        "workspace_id": job.workspace_id,
        "job_type": job.job_type,
        "status": "checkpointed",
        "worker_id": _ACTIVE_WORKER_ID,
    }


@workflow.defn
class CRMJobWorkflow:
    @workflow.run
    async def run(self, job: CRMJob) -> dict[str, str]:
        return await workflow.execute_activity(
            record_job_checkpoint,
            job,
            start_to_close_timeout=timedelta(minutes=2),
        )


class _ExternalCalendarConflict(RuntimeError):
    pass


def _google_event_id(appointment_id: str) -> str:
    # UUID hex is valid lowercase base32hex and remains stable across retries.
    return f"crm{appointment_id.replace('-', '').lower()}"


def _appointment_query(
    workspace_id: str, appointment_id: str, *, lock: bool = False
):
    query = select(Appointment).where(
        Appointment.id == appointment_id,
        Appointment.workspace_id == workspace_id,
        Appointment.deleted_at.is_(None),
    )
    return query.with_for_update() if lock else query


def _appointment_outbox_query(
    workspace_id: str, appointment_id: str, *, lock: bool = False
):
    query = (
        select(OutboxEvent)
        .where(
            OutboxEvent.event_type == "appointment.booked",
            OutboxEvent.aggregate_type == "appointment",
            OutboxEvent.aggregate_id == appointment_id,
            OutboxEvent.workspace_id == workspace_id,
        )
        .order_by(OutboxEvent.created_at.desc())
        .limit(1)
    )
    return query.with_for_update() if lock else query


async def _outbox_for_appointment(
    db: AsyncSession,
    workspace_id: str,
    appointment_id: str,
    *,
    lock: bool = False,
) -> OutboxEvent | None:
    return await db.scalar(
        _appointment_outbox_query(
            workspace_id, appointment_id, lock=lock
        )
    )


@activity.defn(name="google_calendar_free_busy")
async def google_calendar_free_busy(
    request: GoogleBusyRequest,
) -> GoogleBusyResponse:
    session_factory = _worker_session_factory()
    async with session_factory() as db:
        calendar = await db.scalar(
            select(Calendar).where(
                Calendar.id == request.calendar_id,
                Calendar.workspace_id == request.workspace_id,
                Calendar.provider == "google",
                Calendar.provider_status == "ready",
                Calendar.deleted_at.is_(None),
            )
        )
        if not calendar or not calendar.provider_calendar_id:
            raise ApplicationError(
                "Google calendar mapping is unavailable",
                type="calendar_mapping_unavailable",
                non_retryable=True,
            )
        try:
            time_min = datetime.fromisoformat(request.time_min)
            time_max = datetime.fromisoformat(request.time_max)

            async def query_busy(client, access_token: str):
                return await client.free_busy(
                    access_token,
                    calendar_ids=[calendar.provider_calendar_id],
                    time_min=time_min,
                    time_max=time_max,
                    timezone_name=request.timezone,
                )

            result, _ = await execute_google_operation(
                db, request.workspace_id, query_busy, lock=True
            )
            await db.commit()
        except (GoogleConnectionError, GoogleOAuthError, ValueError) as exc:
            retryable = bool(getattr(exc, "retryable", False))
            code = getattr(exc, "code", "invalid_availability_request")
            if not retryable:
                if calendar.provider_status != "degraded":
                    calendar.provider_status = "degraded"
                    calendar.version += 1
            # Persist a degraded connection/calendar state set by the provider
            # boundary so public pages stop presenting a stale healthy status.
            await db.commit()
            raise ApplicationError(
                "Google Calendar availability failed",
                type=str(code),
                non_retryable=not retryable,
            ) from None
        intervals = result.intervals_for(calendar.provider_calendar_id)
        return GoogleBusyResponse(
            intervals=[
                (item.start.isoformat(), item.end.isoformat()) for item in intervals
            ]
        )


@activity.defn(name="google_calendar_schedule_appointment")
async def google_calendar_schedule_appointment(
    request: GoogleAppointmentRequest,
) -> GoogleAppointmentResponse:
    session_factory = _worker_session_factory()
    async with session_factory() as db:
        appointment = await db.scalar(
            _appointment_query(
                request.workspace_id, request.appointment_id, lock=True
            )
        )
        if not appointment:
            raise ApplicationError(
                "CRM appointment is unavailable",
                type="appointment_unavailable",
                non_retryable=True,
            )
        outbox = await _outbox_for_appointment(
            db, request.workspace_id, appointment.id, lock=True
        )
        if (
            appointment.provider_sync_status == "synced"
            and appointment.provider_event_id
        ):
            if outbox and outbox.status == "pending":
                outbox.status = "processed"
                outbox.processed_at = utc_now()
                await db.commit()
            return GoogleAppointmentResponse(
                status="synced",
                event_id=appointment.provider_event_id,
                event_url=appointment.provider_event_url,
            )
        calendar = await db.scalar(
            select(Calendar).where(
                Calendar.id == appointment.calendar_id,
                Calendar.workspace_id == request.workspace_id,
                Calendar.provider == "google",
                Calendar.provider_status == "ready",
                Calendar.deleted_at.is_(None),
            )
        )
        attendee_email = appointment.attendee_email_snapshot.strip()
        guest_name = (
            appointment.attendee_display_name_snapshot.strip() or attendee_email
        )
        if not calendar or not calendar.provider_calendar_id or not attendee_email:
            appointment.provider_sync_status = "action_needed"
            appointment.provider_last_error_code = "booking_mapping_incomplete"
            appointment.version += 1
            if outbox:
                outbox.status = "failed"
                outbox.attempts += 1
                outbox.processed_at = utc_now()
            await db.commit()
            return GoogleAppointmentResponse(
                status="action_needed", error_code="booking_mapping_incomplete"
            )

        event_id = _google_event_id(appointment.id)
        appointment_start = as_utc(appointment.start_at)
        appointment_end = as_utc(appointment.end_at)

        def event_matches_appointment(event) -> bool:
            attendees = {value.casefold() for value in event.attendee_emails}
            return bool(
                event.private_extended_properties.get("crmAppointmentId")
                == appointment.id
                and event.status != "cancelled"
                and event.start is not None
                and event.end is not None
                and as_utc(event.start) == appointment_start
                and as_utc(event.end) == appointment_end
                and attendee_email.casefold() in attendees
            )

        async def schedule(client, access_token: str):
            try:
                existing = await client.get_event(
                    access_token,
                    calendar_id=calendar.provider_calendar_id,
                    event_id=event_id,
                )
            except GoogleOAuthError as exc:
                if exc.code != "not_found":
                    raise
            else:
                if not event_matches_appointment(existing):
                    raise GoogleOAuthError(
                        "event_state_conflict", retryable=False, status_code=409
                    )
                return existing

            availability = await client.free_busy(
                access_token,
                calendar_ids=[calendar.provider_calendar_id],
                time_min=appointment_start,
                time_max=appointment_end,
                timezone_name=calendar.timezone,
            )
            if any(
                item.start < appointment_end and item.end > appointment_start
                for item in availability.intervals_for(calendar.provider_calendar_id)
            ):
                raise _ExternalCalendarConflict()
            try:
                created = await client.insert_event(
                    access_token,
                    calendar_id=calendar.provider_calendar_id,
                    event_id=event_id,
                    summary=f"{calendar.name} — {guest_name}"[:1024],
                    description="Scheduled through the standalone CRM.",
                    start=appointment_start,
                    end=appointment_end,
                    timezone_name=calendar.timezone,
                    attendee_emails=[attendee_email],
                    send_updates="all",
                    extended_properties={"crmAppointmentId": appointment.id},
                )
                if not event_matches_appointment(created):
                    raise GoogleOAuthError(
                        "invalid_event_response",
                        retryable=False,
                        status_code=502,
                    )
                return created
            except GoogleOAuthError as exc:
                if exc.code != "conflict":
                    raise
                replay = await client.get_event(
                    access_token,
                    calendar_id=calendar.provider_calendar_id,
                    event_id=event_id,
                )
                if not event_matches_appointment(replay):
                    raise GoogleOAuthError(
                        "event_state_conflict", retryable=False, status_code=409
                    )
                return replay

        try:
            event, google_session = await execute_google_operation(
                db, request.workspace_id, schedule, lock=True
            )
        except _ExternalCalendarConflict:
            appointment.status = "cancelled"
            appointment.provider_sync_status = "conflict"
            appointment.provider_last_error_code = "external_calendar_busy"
            appointment.version += 1
            if outbox:
                outbox.status = "failed"
                outbox.attempts += 1
                outbox.processed_at = utc_now()
            await db.commit()
            return GoogleAppointmentResponse(
                status="conflict", error_code="external_calendar_busy"
            )
        except (GoogleConnectionError, GoogleOAuthError, ValueError) as exc:
            code = str(getattr(exc, "code", "provider_request_invalid"))
            retryable = bool(getattr(exc, "retryable", False))
            appointment.provider_last_error_code = code
            if outbox:
                outbox.attempts += 1
            if retryable:
                appointment.version += 1
                if not outbox or outbox.attempts >= GOOGLE_OUTBOX_MAX_ATTEMPTS:
                    appointment.provider_sync_status = "action_needed"
                    if outbox:
                        outbox.status = "dead_letter"
                        outbox.processed_at = utc_now()
                    await db.commit()
                    return GoogleAppointmentResponse(
                        status="action_needed", error_code=code
                    )
                appointment.provider_sync_status = "pending"
                # Temporal owns the retry schedule while this workflow is live.
                # Keep the outbox leased beyond the workflow execution timeout
                # so the dispatcher cannot count or start a competing attempt.
                outbox.available_at = utc_now() + GOOGLE_APPOINTMENT_OUTBOX_LEASE
                await db.commit()
                raise ApplicationError(
                    "Google Calendar scheduling failed",
                    type=code,
                    non_retryable=False,
                ) from None
            appointment.provider_sync_status = "action_needed"
            appointment.version += 1
            if calendar.provider_status != "degraded":
                calendar.provider_status = "degraded"
                calendar.version += 1
            if outbox:
                outbox.status = "failed"
                outbox.processed_at = utc_now()
            await db.commit()
            return GoogleAppointmentResponse(
                status="action_needed", error_code=code
            )

        appointment.provider_event_id = event.id
        appointment.provider_event_etag = event.etag
        appointment.provider_event_url = event.html_link
        appointment.provider_sync_status = "synced"
        appointment.provider_last_error_code = None
        appointment.provider_synced_at = utc_now()
        appointment.version += 1
        if calendar.provider_status != "ready":
            calendar.provider_status = "ready"
            calendar.version += 1
        google_session.connection.last_event_at = utc_now()
        if outbox:
            outbox.status = "processed"
            outbox.attempts += 1
            outbox.processed_at = utc_now()
        await db.commit()
        return GoogleAppointmentResponse(
            status="synced", event_id=event.id, event_url=event.html_link
        )


@activity.defn(name="google_calendar_finalize_schedule_failure")
async def google_calendar_finalize_schedule_failure(
    request: GoogleAppointmentRequest,
) -> GoogleAppointmentResponse:
    """Close an exhausted Temporal run without racing a valid provider write."""

    session_factory = _worker_session_factory()
    async with session_factory() as db:
        appointment = await db.scalar(
            _appointment_query(
                request.workspace_id, request.appointment_id, lock=True
            )
        )
        outbox = await _outbox_for_appointment(
            db, request.workspace_id, request.appointment_id, lock=True
        )
        if not appointment:
            if outbox and outbox.status == "pending":
                outbox.status = "dead_letter"
                outbox.attempts = max(
                    outbox.attempts, GOOGLE_OUTBOX_MAX_ATTEMPTS
                )
                outbox.processed_at = utc_now()
                await db.commit()
            return GoogleAppointmentResponse(
                status="action_needed", error_code="appointment_unavailable"
            )
        if (
            appointment.provider_sync_status == "synced"
            and appointment.provider_event_id
        ):
            if outbox and outbox.status == "pending":
                outbox.status = "processed"
                outbox.processed_at = utc_now()
                await db.commit()
            return GoogleAppointmentResponse(
                status="synced",
                event_id=appointment.provider_event_id,
                event_url=appointment.provider_event_url,
            )

        if appointment.provider_sync_status != "action_needed":
            appointment.provider_sync_status = "action_needed"
            appointment.provider_last_error_code = "workflow_retry_exhausted"
            appointment.version += 1
        if outbox and outbox.status == "pending":
            outbox.status = "dead_letter"
            outbox.attempts = max(
                outbox.attempts, GOOGLE_OUTBOX_MAX_ATTEMPTS
            )
            outbox.processed_at = utc_now()
        await db.commit()
        return GoogleAppointmentResponse(
            status="action_needed",
            error_code=appointment.provider_last_error_code
            or "workflow_retry_exhausted",
        )


async def _lease_google_outbox(
    session_factory: async_sessionmaker[AsyncSession],
) -> list[tuple[str, str]]:
    """Lease due rows without consuming provider-attempt accounting."""

    async with session_factory() as db:
        query = (
            select(OutboxEvent)
            .where(
                OutboxEvent.status == "pending",
                OutboxEvent.event_type == "appointment.booked",
                OutboxEvent.payload["provider"].as_string() == "google",
                OutboxEvent.available_at <= utc_now(),
            )
            .order_by(OutboxEvent.created_at)
            .limit(25)
        )
        if db.bind and db.bind.dialect.name == "postgresql":
            query = query.with_for_update(skip_locked=True)
        events = list(await db.scalars(query))
        work_items: list[tuple[str, str]] = []
        lease_until = utc_now() + GOOGLE_APPOINTMENT_OUTBOX_LEASE
        for event in events:
            if not event.workspace_id or event.payload.get("provider") != "google":
                continue
            event.available_at = lease_until
            work_items.append((event.workspace_id, event.aggregate_id))
        await db.commit()
        return work_items


async def _dispatch_google_outbox(
    temporal_client: Client,
    session_factory: async_sessionmaker[AsyncSession],
    task_queue: str,
) -> None:
    while True:
        try:
            work_items = await _lease_google_outbox(session_factory)
            for workspace_id, aggregate_id in work_items:
                try:
                    await temporal_client.start_workflow(
                        GoogleCalendarAppointmentWorkflow.run,
                        GoogleAppointmentRequest(
                            workspace_id=workspace_id,
                            appointment_id=aggregate_id,
                        ),
                        id=f"crm-google-appointment-{aggregate_id}",
                        task_queue=task_queue,
                        execution_timeout=GOOGLE_APPOINTMENT_WORKFLOW_TIMEOUT,
                        id_reuse_policy=(
                            WorkflowIDReusePolicy.ALLOW_DUPLICATE_FAILED_ONLY
                        ),
                        id_conflict_policy=WorkflowIDConflictPolicy.USE_EXISTING,
                    )
                except WorkflowAlreadyStartedError:
                    continue
                except Exception:
                    logger.exception(
                        "CRM Google appointment workflow could not start",
                        extra={"appointment_id": aggregate_id},
                    )
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("CRM Google outbox dispatch pass failed")
        await asyncio.sleep(2)


async def _publish_worker_heartbeat(
    redis_url: str | None,
    namespace: str,
    task_queue: str,
    release_identity: str,
    worker_id: str,
) -> None:
    if not redis_url:
        return
    redis = Redis.from_url(redis_url, decode_responses=True)
    key = worker_heartbeat_key(namespace, task_queue, release_identity)
    last_payload: str | None = None
    try:
        while True:
            try:
                payload = json.dumps(
                    {
                        "version": 1,
                        "release": release_identity,
                        "worker_id": worker_id,
                        "observed_at": utc_now().isoformat(),
                    },
                    sort_keys=True,
                    separators=(",", ":"),
                )
                await redis.set(
                    key, payload, ex=WORKER_HEARTBEAT_TTL_SECONDS
                )
                last_payload = payload
            except RedisError:
                logger.exception("CRM worker heartbeat could not reach Redis")
            await asyncio.sleep(5)
    finally:
        if last_payload is not None:
            try:
                # Delete only the heartbeat value written by this process. A
                # replacement worker for the same release may already own it.
                await redis.eval(
                    "if redis.call('get', KEYS[1]) == ARGV[1] then "
                    "return redis.call('del', KEYS[1]) else return 0 end",
                    1,
                    key,
                    last_payload,
                )
            except RedisError:
                logger.exception("CRM worker heartbeat could not be cleared")
        await redis.aclose()


async def _prove_worker_polling(
    client: Client,
    task_queue: str,
    release_identity: str,
    worker_id: str,
) -> None:
    """Require one workflow and activity poll before advertising readiness."""

    loop = asyncio.get_running_loop()
    deadline = loop.time() + 30
    while True:
        remaining = deadline - loop.time()
        if remaining <= 0:
            raise RuntimeError("CRM worker did not pass its polling smoke test")
        try:
            result = await client.execute_workflow(
                CRMJobWorkflow.run,
                CRMJob(
                    workspace_id="system-readiness",
                    job_type="worker-poller-smoke",
                    payload={"release": release_identity},
                ),
                id=(
                    "crm-worker-poller-smoke-"
                    f"{hashlib.sha256(release_identity.encode()).hexdigest()[:12]}-"
                    f"{secrets.token_hex(8)}"
                ),
                task_queue=task_queue,
                execution_timeout=timedelta(
                    seconds=min(10, max(1, remaining))
                ),
            )
        except Exception as exc:
            if loop.time() >= deadline:
                raise RuntimeError(
                    "CRM worker did not pass its polling smoke test"
                ) from exc
            await asyncio.sleep(0.1)
            continue
        if (
            isinstance(result, dict)
            and result.get("status") == "checkpointed"
            and result.get("job_type") == "worker-poller-smoke"
            and result.get("worker_id") == worker_id
        ):
            return
        # During a rolling restart an older worker can consume the first smoke
        # task. Keep probing until this exact release process executes one.
        await asyncio.sleep(0.1)


async def run_worker() -> None:
    global _ACTIVE_WORKER_ID
    settings = get_settings()
    address = settings.temporal_address or os.environ["CRM_TEMPORAL_ADDRESS"]
    namespace = settings.temporal_namespace
    task_queue = settings.temporal_task_queue
    session_factory = _worker_session_factory()
    client = await Client.connect(address, namespace=namespace)
    worker_id = (
        f"{settings.app_version}:{os.getpid()}:"
        f"{secrets.token_hex(12)}"
    )
    _ACTIVE_WORKER_ID = worker_id
    logger.info(
        "CRM Temporal worker connected",
        extra={"namespace": namespace, "task_queue": task_queue},
    )
    worker = Worker(
        client,
        task_queue=task_queue,
        identity=worker_id,
        workflows=[
            CRMJobWorkflow,
            GoogleCalendarAvailabilityWorkflow,
            GoogleCalendarAppointmentWorkflow,
        ],
        activities=[
            record_job_checkpoint,
            google_calendar_free_busy,
            google_calendar_schedule_appointment,
            google_calendar_finalize_schedule_failure,
        ],
    )
    worker_task = asyncio.create_task(worker.run())
    smoke_task = asyncio.create_task(
        _prove_worker_polling(
            client, task_queue, settings.app_version, worker_id
        )
    )
    dispatcher: asyncio.Task[None] | None = None
    heartbeat: asyncio.Task[None] | None = None
    try:
        done, _ = await asyncio.wait(
            {worker_task, smoke_task}, return_when=asyncio.FIRST_COMPLETED
        )
        if worker_task in done:
            smoke_task.cancel()
            with suppress(asyncio.CancelledError):
                await smoke_task
            await worker_task
            raise RuntimeError("CRM worker stopped before its polling smoke test")
        await smoke_task
        if not worker.is_running:
            raise RuntimeError("CRM worker is not polling after its smoke test")
        dispatcher = asyncio.create_task(
            _dispatch_google_outbox(client, session_factory, task_queue)
        )
        heartbeat = asyncio.create_task(
            _publish_worker_heartbeat(
                settings.redis_url,
                namespace,
                task_queue,
                settings.app_version,
                worker_id,
            )
        )
        await worker_task
    finally:
        if dispatcher is not None:
            dispatcher.cancel()
        if heartbeat is not None:
            heartbeat.cancel()
        if dispatcher is not None:
            with suppress(asyncio.CancelledError):
                await dispatcher
        if heartbeat is not None:
            with suppress(asyncio.CancelledError):
                await heartbeat
        if not worker_task.done():
            await worker.shutdown()
        with suppress(asyncio.CancelledError):
            await worker_task
        _ACTIVE_WORKER_ID = None


def main() -> None:
    logging.basicConfig(
        level=os.environ.get("CRM_LOG_LEVEL", "INFO").upper(),
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )
    asyncio.run(run_worker())


if __name__ == "__main__":
    main()
