from __future__ import annotations

import asyncio
from collections import OrderedDict
import hashlib
import json
import time
from datetime import datetime, timedelta, timezone
from functools import lru_cache

from redis.asyncio import Redis
from redis.exceptions import RedisError
from temporalio.client import Client
from temporalio.common import WorkflowIDConflictPolicy, WorkflowIDReusePolicy
from temporalio.exceptions import WorkflowAlreadyStartedError

from .calendar_workflows import (
    GOOGLE_APPOINTMENT_WORKFLOW_TIMEOUT,
    GOOGLE_FREEBUSY_WORKFLOW_TIMEOUT,
    GoogleAppointmentRequest,
    GoogleAppointmentResponse,
    GoogleBusyRequest,
    GoogleBusyResponse,
    GoogleCalendarAppointmentWorkflow,
    GoogleCalendarAvailabilityWorkflow,
)
from .config import get_settings


class CalendarOrchestrationError(RuntimeError):
    pass


_BUSY_CACHE_TTL_SECONDS = 15
_BUSY_MEMORY_CACHE_MAX_ENTRIES = 1_024
GOOGLE_FREEBUSY_FAST_RESULT_TIMEOUT_SECONDS = 8.0
_busy_memory_cache: OrderedDict[
    str, tuple[float, list[tuple[datetime, datetime]]]
] = OrderedDict()
WORKER_HEARTBEAT_TTL_SECONDS = 15
WORKER_HEARTBEAT_MAX_AGE_SECONDS = 20
GOOGLE_APPOINTMENT_FAST_RESULT_TIMEOUT_SECONDS = 5.0


def worker_heartbeat_key(
    namespace: str, task_queue: str, release_identity: str
) -> str:
    digest = hashlib.sha256(
        f"{namespace}:{task_queue}:{release_identity}".encode()
    ).hexdigest()[:24]
    return f"crm:worker:heartbeat:{digest}"


def worker_heartbeat_is_current(
    raw: str | None,
    *,
    release_identity: str,
    now: datetime | None = None,
) -> bool:
    if not raw or len(raw) > 2_048:
        return False
    try:
        payload = json.loads(raw)
    except (TypeError, ValueError, json.JSONDecodeError):
        return False
    if (
        not isinstance(payload, dict)
        or payload.get("version") != 1
        or payload.get("release") != release_identity
    ):
        return False
    worker_id = payload.get("worker_id")
    observed_at_value = payload.get("observed_at")
    if (
        not isinstance(worker_id, str)
        or not worker_id
        or len(worker_id) > 200
        or not isinstance(observed_at_value, str)
    ):
        return False
    try:
        observed_at = datetime.fromisoformat(observed_at_value)
    except ValueError:
        return False
    if observed_at.tzinfo is None or observed_at.utcoffset() is None:
        return False
    checked_at = now or datetime.now(timezone.utc)
    if checked_at.tzinfo is None or checked_at.utcoffset() is None:
        checked_at = checked_at.replace(tzinfo=timezone.utc)
    age = checked_at.astimezone(timezone.utc) - observed_at.astimezone(
        timezone.utc
    )
    return timedelta(0) <= age <= timedelta(
        seconds=WORKER_HEARTBEAT_MAX_AGE_SECONDS
    )


def _prune_busy_memory_cache(now: float) -> None:
    expired = [
        key
        for key, (expires_at, _) in _busy_memory_cache.items()
        if expires_at <= now
    ]
    for key in expired:
        _busy_memory_cache.pop(key, None)
    while len(_busy_memory_cache) > _BUSY_MEMORY_CACHE_MAX_ENTRIES:
        _busy_memory_cache.popitem(last=False)


async def scheduling_worker_available() -> bool:
    settings = get_settings()
    if not settings.google_scheduling_configured:
        return False
    if not settings.redis_url:
        return settings.environment.lower() in {"development", "test"}
    try:
        raw = await _redis(settings.redis_url).get(
            worker_heartbeat_key(
                settings.temporal_namespace,
                settings.temporal_task_queue,
                settings.app_version,
            )
        )
        return worker_heartbeat_is_current(
            raw,
            release_identity=settings.app_version,
        )
    except RedisError:
        return False


def _busy_cache_key(
    workspace_id: str,
    calendar_id: str,
    time_min: datetime,
    time_max: datetime,
) -> str:
    digest = hashlib.sha256(
        f"{workspace_id}:{calendar_id}:{time_min.isoformat()}:{time_max.isoformat()}".encode()
    ).hexdigest()
    return f"crm:google-busy:{digest}"


def _busy_workflow_id(cache_key: str) -> str:
    """Coalesce cache misses without reusing stale completed workflow results."""

    ttl_bucket = int(time.time() // _BUSY_CACHE_TTL_SECONDS)
    digest = hashlib.sha256(f"{cache_key}:{ttl_bucket}".encode()).hexdigest()[:32]
    return f"crm-google-busy-{digest}"


@lru_cache(maxsize=4)
def _redis(url: str) -> Redis:
    return Redis.from_url(url, decode_responses=True)


async def _cached_busy(key: str) -> list[tuple[datetime, datetime]] | None:
    settings = get_settings()
    now = time.monotonic()
    _prune_busy_memory_cache(now)
    raw: str | None = None
    if settings.redis_url:
        try:
            raw = await _redis(settings.redis_url).get(key)
        except RedisError:
            raw = None
    if raw:
        try:
            payload = json.loads(raw)
            return [
                (datetime.fromisoformat(start), datetime.fromisoformat(end))
                for start, end in payload
            ]
        except (TypeError, ValueError, json.JSONDecodeError):
            pass
    cached = _busy_memory_cache.get(key)
    if cached and cached[0] > now:
        _busy_memory_cache.move_to_end(key)
        return cached[1]
    _busy_memory_cache.pop(key, None)
    return None


async def _cache_busy(key: str, intervals: list[tuple[datetime, datetime]]) -> None:
    now = time.monotonic()
    _prune_busy_memory_cache(now)
    _busy_memory_cache[key] = (
        now + _BUSY_CACHE_TTL_SECONDS,
        intervals,
    )
    _busy_memory_cache.move_to_end(key)
    _prune_busy_memory_cache(now)
    settings = get_settings()
    if settings.redis_url:
        try:
            await _redis(settings.redis_url).set(
                key,
                json.dumps([[start.isoformat(), end.isoformat()] for start, end in intervals]),
                ex=_BUSY_CACHE_TTL_SECONDS,
            )
        except RedisError:
            pass


async def _client() -> Client:
    settings = get_settings()
    if not settings.temporal_address:
        raise CalendarOrchestrationError("CRM scheduling worker is not configured")
    return await Client.connect(
        settings.temporal_address, namespace=settings.temporal_namespace
    )


async def google_busy_windows(
    *,
    workspace_id: str,
    calendar_id: str,
    time_min: datetime,
    time_max: datetime,
    timezone_name: str,
) -> list[tuple[datetime, datetime]]:
    settings = get_settings()
    cache_key = _busy_cache_key(workspace_id, calendar_id, time_min, time_max)
    cached = await _cached_busy(cache_key)
    if cached is not None:
        return cached
    client = await _client()
    workflow_id = _busy_workflow_id(cache_key)
    try:
        try:
            handle = await client.start_workflow(
                GoogleCalendarAvailabilityWorkflow.run,
                GoogleBusyRequest(
                    workspace_id=workspace_id,
                    calendar_id=calendar_id,
                    time_min=time_min.isoformat(),
                    time_max=time_max.isoformat(),
                    timezone=timezone_name,
                ),
                id=workflow_id,
                task_queue=settings.temporal_task_queue,
                execution_timeout=GOOGLE_FREEBUSY_WORKFLOW_TIMEOUT,
                id_reuse_policy=WorkflowIDReusePolicy.ALLOW_DUPLICATE_FAILED_ONLY,
                id_conflict_policy=WorkflowIDConflictPolicy.USE_EXISTING,
            )
        except WorkflowAlreadyStartedError:
            # The first HTTP waiter may have timed out just before this
            # workflow completed, so its result was never copied into Redis.
            # Reattach to the successful run instead of starting another
            # provider request or failing availability until the next bucket.
            handle = client.get_workflow_handle(
                workflow_id, result_type=GoogleBusyResponse
            )
        # Availability cannot return a useful pending response. Bound the HTTP
        # wait and fail closed while the coalesced Temporal workflow continues;
        # a follow-up request can collect that same result and populate cache.
        result: GoogleBusyResponse = await asyncio.wait_for(
            handle.result(),
            timeout=GOOGLE_FREEBUSY_FAST_RESULT_TIMEOUT_SECONDS,
        )
    except Exception as exc:
        raise CalendarOrchestrationError(
            "Google Calendar availability could not be verified"
        ) from exc
    try:
        intervals = [
            (datetime.fromisoformat(start), datetime.fromisoformat(end))
            for start, end in result.intervals
        ]
    except (TypeError, ValueError):
        raise CalendarOrchestrationError(
            "Google Calendar returned invalid availability"
        ) from None
    await _cache_busy(cache_key, intervals)
    return intervals


async def schedule_google_appointment(
    *, workspace_id: str, appointment_id: str
) -> GoogleAppointmentResponse:
    settings = get_settings()
    client = await _client()
    try:
        handle = await client.start_workflow(
            GoogleCalendarAppointmentWorkflow.run,
            GoogleAppointmentRequest(
                workspace_id=workspace_id, appointment_id=appointment_id
            ),
            id=f"crm-google-appointment-{appointment_id}",
            task_queue=settings.temporal_task_queue,
            execution_timeout=GOOGLE_APPOINTMENT_WORKFLOW_TIMEOUT,
            id_reuse_policy=WorkflowIDReusePolicy.ALLOW_DUPLICATE_FAILED_ONLY,
            id_conflict_policy=WorkflowIDConflictPolicy.USE_EXISTING,
        )
        # Timing out this local result wait does not cancel or terminate the
        # durable server-side workflow. The committed outbox remains the source
        # of truth and the booking API returns its honest pending state.
        return await asyncio.wait_for(
            handle.result(),
            timeout=GOOGLE_APPOINTMENT_FAST_RESULT_TIMEOUT_SECONDS,
        )
    except Exception as exc:
        raise CalendarOrchestrationError(
            "Google Calendar scheduling is queued for retry"
        ) from exc
