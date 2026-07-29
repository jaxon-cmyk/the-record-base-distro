from __future__ import annotations

import asyncio
from datetime import date, datetime, time, timedelta, timezone
import json

from fastapi import HTTPException
from pydantic import SecretStr
import pytest
from sqlalchemy import func, select
from sqlalchemy.dialects import postgresql, sqlite

from crm.api import (
    calendar_orchestration,
    calendar_workflows,
    google_calendar_service,
)
from crm.api import worker as crm_worker
from crm.api.calendar_workflows import (
    GoogleAppointmentRequest,
    GoogleAppointmentResponse,
)
from crm.api.config import get_settings
from crm.api.database import SessionFactory
from crm.api.models import (
    Appointment,
    Calendar,
    Contact,
    IdempotencyRecord,
    IntegrationConnection,
    IntegrationCredential,
    OutboxEvent,
    new_uuid,
    utc_now,
)
from crm.api.providers import (
    GOOGLE_SCOPES,
    GoogleCalendarBusy,
    GoogleCalendarEntry,
    GoogleCalendarEvent,
    GoogleFreeBusyResult,
    GoogleOAuthConfig,
    GoogleOAuthError,
    GoogleTokenSet,
    IntegrationCredentialCipher,
)
from crm.api.routers import scheduling as scheduling_router
from crm.api.schemas import BookingCreate
from crm.api.tests.conftest import csrf_headers, signup


class FakeSchedulingGoogle:
    def __init__(self) -> None:
        self.insert_calls = 0
        self.last_insert: dict[str, object] | None = None
        self.events: dict[tuple[str, str], GoogleCalendarEvent] = {}

    async def list_calendars(
        self, access_token: str, *, max_results: int = 100
    ) -> list[GoogleCalendarEntry]:
        assert access_token == "google-access"
        return [
            GoogleCalendarEntry(
                id="primary@example.com",
                summary="Primary Google Calendar",
                primary=True,
                access_role="owner",
                timezone="UTC",
            ),
            GoogleCalendarEntry(
                id="read-only@example.com",
                summary="Read only",
                primary=False,
                access_role="reader",
                timezone="UTC",
            ),
        ]

    async def refresh(
        self, refresh_token: str, *, scopes: tuple[str, ...] = ()
    ) -> GoogleTokenSet:
        return GoogleTokenSet(
            access_token="google-access",
            refresh_token=refresh_token,
            expires_at=utc_now() + timedelta(hours=1),
            scopes=scopes,
        )

    async def get_event(
        self, access_token: str, *, calendar_id: str, event_id: str
    ) -> GoogleCalendarEvent:
        event = self.events.get((calendar_id, event_id))
        if event:
            return event
        raise GoogleOAuthError("not_found", retryable=False, status_code=404)

    async def free_busy(
        self,
        access_token: str,
        *,
        calendar_ids,
        time_min: datetime,
        time_max: datetime,
        timezone_name: str | None = None,
    ) -> GoogleFreeBusyResult:
        return GoogleFreeBusyResult(
            time_min=time_min,
            time_max=time_max,
            calendars=(
                GoogleCalendarBusy(calendar_id=calendar_ids[0], intervals=()),
            ),
        )

    async def insert_event(self, access_token: str, **kwargs) -> GoogleCalendarEvent:
        self.insert_calls += 1
        self.last_insert = kwargs
        event = GoogleCalendarEvent(
            id=str(kwargs["event_id"]),
            calendar_id=str(kwargs["calendar_id"]),
            status="confirmed",
            html_link="https://calendar.google.com/calendar/event?eid=safe",
            start=kwargs["start"],
            end=kwargs["end"],
            timezone=str(kwargs["timezone_name"]),
            etag='"etag-1"',
            attendee_emails=tuple(kwargs["attendee_emails"]),
            private_extended_properties=dict(kwargs["extended_properties"]),
        )
        self.events[(event.calendar_id, event.id)] = event
        return event


def test_blank_attendee_names_use_a_bounded_maximum_length_email_snapshot():
    maximum_email = (
        "a" * 64
        + "@"
        + "b" * 63
        + "."
        + "c" * 63
        + "."
        + "d" * 61
    )
    assert len(maximum_email) == 254
    payload = BookingCreate(
        start_at=utc_now() + timedelta(days=1),
        first_name="   ",
        last_name="",
        email=maximum_email,
    )

    display_name = scheduling_router._attendee_display_name(
        payload.first_name, payload.last_name, str(payload.email)
    )

    assert display_name == maximum_email[:240]
    assert len(display_name) == scheduling_router.ATTENDEE_DISPLAY_NAME_MAX_LENGTH


def test_worker_schedule_state_queries_lock_on_postgresql_and_compile_on_sqlite():
    queries = (
        crm_worker._appointment_query("workspace-1", "appointment-1", lock=True),
        crm_worker._appointment_outbox_query(
            "workspace-1", "appointment-1", lock=True
        ),
    )
    for query in queries:
        assert "FOR UPDATE" in str(
            query.compile(dialect=postgresql.dialect())
        ).upper()
        assert "FOR UPDATE" not in str(
            query.compile(dialect=sqlite.dialect())
        ).upper()


async def _install_google_connection(
    workspace_id: str,
    *,
    fake: FakeSchedulingGoogle,
    monkeypatch,
) -> IntegrationConnection:
    settings = get_settings()
    encryption_key = "Y3JtLXRlc3QtaW50ZWdyYXRpb24ta2V5LTMyYnl0ZSE="
    monkeypatch.setattr(settings, "google_client_id", "google-test-client-id")
    monkeypatch.setattr(
        settings, "google_client_secret", SecretStr("google-test-client-secret")
    )
    monkeypatch.setattr(
        settings,
        "google_redirect_url",
        "https://testserver/api/crm/v1/integrations/google/callback",
    )
    monkeypatch.setattr(
        settings, "integration_encryption_key", SecretStr(encryption_key)
    )
    monkeypatch.setattr(settings, "temporal_address", "temporal.test:7233")
    cipher = IntegrationCredentialCipher(encryption_key)
    monkeypatch.setattr(
        google_calendar_service, "google_components", lambda: (fake, cipher)
    )
    tokens = GoogleTokenSet(
        access_token="google-access",
        refresh_token="google-refresh",
        expires_at=utc_now() + timedelta(hours=1),
        scopes=GOOGLE_SCOPES,
    )
    connection = IntegrationConnection(
        id=new_uuid(),
        workspace_id=workspace_id,
        provider="google",
        status="connected",
        scopes=list(GOOGLE_SCOPES),
        capabilities={
            "calendar_list_read": True,
            "freebusy_read": True,
            "event_write": True,
            "scheduling_worker": True,
        },
    )
    credential = IntegrationCredential(
        id=new_uuid(),
        workspace_id=workspace_id,
        integration_connection_id=connection.id,
        provider="google",
        ciphertext=cipher.encrypt_mapping(
            google_calendar_service.google_secret_payload(
                workspace_id=workspace_id,
                tokens=tokens,
                account_email="owner@example.com",
            )
        ),
        key_version="v1",
    )
    async with SessionFactory() as db:
        db.add_all([connection, credential])
        await db.commit()
    return connection


async def test_calendar_create_is_idempotent_without_suffixed_duplicates(client):
    session = await signup(client, email="calendar-idempotency@example.com")
    workspace_id = session["workspace"]["id"]
    url = f"/api/crm/v1/workspaces/{workspace_id}/calendars"
    headers = {
        **csrf_headers(client),
        "Idempotency-Key": "calendar-create-one",
    }
    payload = {
        "name": "Discovery calls",
        "slug": "discovery-calls",
        "timezone": "UTC",
        "duration_minutes": 30,
        "availability": {},
        "provider": "crm",
    }

    first = await client.post(url, headers=headers, json=payload)
    replay = await client.post(url, headers=headers, json=payload)

    assert first.status_code == replay.status_code == 201
    assert replay.json()["id"] == first.json()["id"]
    assert replay.json()["slug"] == "discovery-calls"
    conflict = await client.post(
        url,
        headers=headers,
        json={**payload, "name": "A different request"},
    )
    assert conflict.status_code == 409
    assert conflict.json()["detail"] == "Idempotency-Key payload conflict"

    async with SessionFactory() as db:
        assert await db.scalar(
            select(func.count(Calendar.id)).where(
                Calendar.workspace_id == workspace_id,
                Calendar.slug.like("discovery-calls%"),
            )
        ) == 1
        record = await db.scalar(
            select(IdempotencyRecord).where(
                IdempotencyRecord.workspace_id == workspace_id,
                IdempotencyRecord.idempotency_key == "calendar-create-one",
            )
        )
        assert record is not None
        assert record.path == url
        assert record.response_status == 201


async def test_google_calendar_mapping_merges_busy_and_reports_synced_booking(
    client, monkeypatch
):
    session = await signup(client, email="scheduler-owner@example.com")
    workspace_id = session["workspace"]["id"]
    workspace_slug = session["workspace"]["slug"]
    fake = FakeSchedulingGoogle()
    await _install_google_connection(
        workspace_id, fake=fake, monkeypatch=monkeypatch
    )
    target = date.today() + timedelta(days=2)
    weekday = target.strftime("%A").lower()
    created = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/calendars",
        headers={
            **csrf_headers(client),
            "Idempotency-Key": "google-calendar-create-1",
        },
        json={
            "name": "Google discovery calls",
            "timezone": "UTC",
            "duration_minutes": 30,
            "availability": {weekday: [{"start": "09:00", "end": "11:00"}]},
            "provider": "google",
            "provider_calendar_id": "primary@example.com",
        },
    )
    assert created.status_code == 201, created.text
    assert created.json()["provider_status"] == "ready"
    assert created.json()["provider_calendar_name"] == "Primary Google Calendar"

    outside_horizon = await client.get(
        f"/api/crm/v1/public/booking/{workspace_slug}/{created.json()['slug']}/slots",
        # The calendar uses UTC. Keep this boundary assertion independent of
        # the machine's local date around midnight UTC.
        params={
            "date": (
                datetime.now(timezone.utc).date() + timedelta(days=91)
            ).isoformat()
        },
    )
    assert outside_horizon.status_code == 422

    busy_start = datetime.combine(target, time(9), tzinfo=timezone.utc)

    async def fake_busy_windows(**kwargs):
        assert kwargs["workspace_id"] == workspace_id
        assert kwargs["calendar_id"] == created.json()["id"]
        return [(busy_start, busy_start + timedelta(minutes=30))]

    monkeypatch.setattr(scheduling_router, "google_busy_windows", fake_busy_windows)
    provider_guard_calls: list[dict[str, str]] = []

    async def capture_provider_guard(**kwargs):
        provider_guard_calls.append(kwargs)

    monkeypatch.setattr(
        scheduling_router.public_write_rate_limiter,
        "check_read",
        capture_provider_guard,
    )
    slots = await client.get(
        f"/api/crm/v1/public/booking/{workspace_slug}/{created.json()['slug']}/slots",
        params={"date": target.isoformat()},
    )
    assert slots.status_code == 200, slots.text
    assert all(not value.startswith(busy_start.isoformat()) for value in slots.json()["slots"])
    assert len(slots.json()["slots"]) == 3

    async def fake_schedule(*, workspace_id: str, appointment_id: str):
        async with SessionFactory() as db:
            appointment = await db.scalar(
                select(Appointment).where(
                    Appointment.id == appointment_id,
                    Appointment.workspace_id == workspace_id,
                )
            )
            assert appointment is not None
            appointment.provider_sync_status = "synced"
            appointment.provider_event_id = f"crm{appointment.id.replace('-', '')}"
            appointment.provider_event_url = (
                "https://calendar.google.com/calendar/event?eid=safe"
            )
            appointment.provider_synced_at = utc_now()
            await db.commit()
        return GoogleAppointmentResponse(
            status="synced",
            event_id=f"crm{appointment_id.replace('-', '')}",
            event_url="https://calendar.google.com/calendar/event?eid=safe",
        )

    monkeypatch.setattr(
        scheduling_router, "schedule_google_appointment", fake_schedule
    )
    payload = {
        "start_at": slots.json()["slots"][0],
        "first_name": "Scheduled",
        "last_name": "Guest",
        "email": "guest@example.com",
        "timezone": "UTC",
    }
    booked = await client.post(
        f"/api/crm/v1/public/booking/{workspace_slug}/{created.json()['slug']}/bookings",
        headers={"Idempotency-Key": "google-booking-1"},
        json=payload,
    )
    assert booked.status_code == 201, booked.text
    assert booked.json()["provider"] == "google"
    assert booked.json()["provider_sync_status"] == "synced"
    assert booked.json()["provider_event_url"].startswith(
        "https://calendar.google.com/"
    )
    listed = await client.get(
        f"/api/crm/v1/workspaces/{workspace_id}/appointments"
    )
    assert listed.status_code == 200, listed.text
    listed_start = listed.json()["items"][0]["start_at"]
    assert listed_start.endswith("Z") or listed_start.endswith("+00:00")
    assert len(provider_guard_calls) == 2
    assert {call["purpose"] for call in provider_guard_calls} == {
        scheduling_router.PUBLIC_GOOGLE_FREEBUSY_PURPOSE
    }
    assert len({call["target"] for call in provider_guard_calls}) == 1
    assert {call["variant"] for call in provider_guard_calls} == {
        target.isoformat()
    }


async def test_google_worker_writes_one_idempotent_invitation(client, monkeypatch):
    session = await signup(client, email="worker-owner@example.com")
    workspace_id = session["workspace"]["id"]
    organization_id = session["organization"]["id"]
    fake = FakeSchedulingGoogle()
    connection = await _install_google_connection(
        workspace_id, fake=fake, monkeypatch=monkeypatch
    )
    appointment_id = new_uuid()
    calendar = Calendar(
        id=new_uuid(),
        workspace_id=workspace_id,
        name="Worker calendar",
        slug=f"worker-{new_uuid()[:8]}",
        timezone="UTC",
        duration_minutes=30,
        availability={},
        provider="google",
        integration_connection_id=connection.id,
        provider_calendar_id="primary@example.com",
        provider_calendar_name="Primary Google Calendar",
        provider_status="ready",
    )
    contact = Contact(
        id=new_uuid(),
        workspace_id=workspace_id,
        first_name="Durable",
        last_name="Guest",
        email="durable@example.com",
    )
    start = utc_now() + timedelta(days=3)
    appointment = Appointment(
        id=appointment_id,
        workspace_id=workspace_id,
        calendar_id=calendar.id,
        contact_id=contact.id,
        attendee_email_snapshot="durable@example.com",
        attendee_display_name_snapshot="Durable Guest",
        start_at=start,
        end_at=start + timedelta(minutes=30),
        timezone="UTC",
        idempotency_key="worker-booking-1",
        provider="google",
        provider_sync_status="pending",
    )
    outbox = OutboxEvent(
        organization_id=organization_id,
        workspace_id=workspace_id,
        event_type="appointment.booked",
        aggregate_type="appointment",
        aggregate_id=appointment_id,
        payload={"provider": "google", "calendar_id": calendar.id},
    )
    async with SessionFactory() as db:
        db.add_all([calendar, contact])
        await db.flush()
        db.add_all([appointment, outbox])
        await db.commit()

    monkeypatch.setattr(crm_worker, "_worker_session_factory", lambda: SessionFactory)
    lease_started_at = utc_now()
    work_items = await crm_worker._lease_google_outbox(SessionFactory)
    assert work_items == [(workspace_id, appointment_id)]
    async with SessionFactory() as db:
        leased = await db.scalar(
            select(OutboxEvent).where(OutboxEvent.aggregate_id == appointment_id)
        )
        assert leased is not None
        assert leased.status == "pending"
        assert leased.attempts == 0
        assert google_calendar_service.as_utc(leased.available_at) >= (
            lease_started_at
            + calendar_workflows.GOOGLE_APPOINTMENT_OUTBOX_LEASE
            - timedelta(seconds=1)
        )
    first = await crm_worker.google_calendar_schedule_appointment(
        GoogleAppointmentRequest(
            workspace_id=workspace_id, appointment_id=appointment_id
        )
    )
    # Model a provider write that succeeded while the worker's local outcome
    # was lost. Contact edits/deletion after booking must not change the retry
    # identity or orphan the deterministic Google event.
    async with SessionFactory() as db:
        stored = await db.scalar(
            select(Appointment).where(Appointment.id == appointment_id)
        )
        mutable_contact = await db.scalar(
            select(Contact).where(Contact.id == contact.id)
        )
        replay_outbox = await db.scalar(
            select(OutboxEvent).where(OutboxEvent.aggregate_id == appointment_id)
        )
        assert stored is not None and mutable_contact is not None
        assert replay_outbox is not None
        stored.provider_sync_status = "pending"
        stored.provider_event_id = None
        stored.provider_event_etag = None
        stored.provider_event_url = None
        stored.provider_synced_at = None
        mutable_contact.first_name = "Changed"
        mutable_contact.last_name = "After booking"
        mutable_contact.email = "changed@example.com"
        mutable_contact.deleted_at = utc_now()
        replay_outbox.status = "pending"
        replay_outbox.processed_at = None
        await db.commit()
    second = await crm_worker.google_calendar_schedule_appointment(
        GoogleAppointmentRequest(
            workspace_id=workspace_id, appointment_id=appointment_id
        )
    )
    assert first.status == second.status == "synced"
    assert first.event_id == f"crm{appointment_id.replace('-', '')}"
    assert fake.insert_calls == 1
    assert fake.last_insert is not None
    assert fake.last_insert["attendee_emails"] == ["durable@example.com"]
    assert fake.last_insert["send_updates"] == "all"
    assert fake.last_insert["extended_properties"] == {
        "crmAppointmentId": appointment_id
    }
    async with SessionFactory() as db:
        stored = await db.scalar(
            select(Appointment).where(Appointment.id == appointment_id)
        )
        outbox_status = await db.scalar(
            select(OutboxEvent.status).where(
                OutboxEvent.aggregate_id == appointment_id
            )
        )
        outbox_attempts = await db.scalar(
            select(OutboxEvent.attempts).where(
                OutboxEvent.aggregate_id == appointment_id
            )
        )
        assert stored is not None and stored.provider_sync_status == "synced"
        assert stored.attendee_email_snapshot == "durable@example.com"
        assert stored.attendee_display_name_snapshot == "Durable Guest"
        assert outbox_status == "processed"
        assert outbox_attempts == 2
        assert await db.scalar(
            select(func.count(Appointment.id)).where(
                Appointment.provider_event_id == first.event_id
            )
        ) == 1

    # Simulate a worker losing its activity response after the provider write
    # committed. The failure-finalizer must preserve that valid synced event.
    async with SessionFactory() as db:
        replay_outbox = await db.scalar(
            select(OutboxEvent).where(OutboxEvent.aggregate_id == appointment_id)
        )
        assert replay_outbox is not None
        replay_outbox.status = "pending"
        replay_outbox.processed_at = None
        await db.commit()
    finalized = await crm_worker.google_calendar_finalize_schedule_failure(
        GoogleAppointmentRequest(
            workspace_id=workspace_id, appointment_id=appointment_id
        )
    )
    assert finalized.status == "synced"
    async with SessionFactory() as db:
        replay_outbox = await db.scalar(
            select(OutboxEvent).where(OutboxEvent.aggregate_id == appointment_id)
        )
        assert replay_outbox is not None
        assert replay_outbox.status == "processed"
        assert replay_outbox.attempts == 2


def test_worker_heartbeat_is_release_bound_fresh_and_well_formed():
    now = datetime(2026, 8, 3, 15, 0, tzinfo=timezone.utc)
    payload = json.dumps(
        {
            "version": 1,
            "release": "release-123",
            "worker_id": "release-123:42:worker",
            "observed_at": now.isoformat(),
        }
    )
    assert calendar_orchestration.worker_heartbeat_is_current(
        payload, release_identity="release-123", now=now
    )
    assert not calendar_orchestration.worker_heartbeat_is_current(
        payload, release_identity="release-older", now=now
    )
    assert not calendar_orchestration.worker_heartbeat_is_current(
        payload,
        release_identity="release-123",
        now=now
        + timedelta(
            seconds=calendar_orchestration.WORKER_HEARTBEAT_MAX_AGE_SECONDS + 1
        ),
    )
    assert not calendar_orchestration.worker_heartbeat_is_current(
        "not-json", release_identity="release-123", now=now
    )
    assert calendar_orchestration.worker_heartbeat_key(
        "default", "crm-primary", "release-123"
    ) != calendar_orchestration.worker_heartbeat_key(
        "default", "crm-primary", "release-older"
    )


async def test_worker_polling_smoke_requires_this_worker_process():
    class FakeTemporalClient:
        def __init__(self) -> None:
            self.calls = 0

        async def execute_workflow(self, *args, **kwargs):
            self.calls += 1
            return {
                "status": "checkpointed",
                "job_type": "worker-poller-smoke",
                "worker_id": (
                    "old-release:worker"
                    if self.calls == 1
                    else "release-123:worker"
                ),
            }

    client = FakeTemporalClient()
    await crm_worker._prove_worker_polling(
        client,  # type: ignore[arg-type]
        "crm-primary",
        "release-123",
        "release-123:worker",
    )
    assert client.calls == 2


async def test_worker_heartbeat_clears_only_its_own_value(monkeypatch):
    class FakeRedis:
        def __init__(self) -> None:
            self.values: dict[str, str] = {}
            self.written = asyncio.Event()
            self.closed = False

        async def set(self, key: str, value: str, *, ex: int):
            assert ex == calendar_orchestration.WORKER_HEARTBEAT_TTL_SECONDS
            self.values[key] = value
            self.written.set()

        async def eval(self, script: str, key_count: int, key: str, value: str):
            assert key_count == 1
            if self.values.get(key) == value:
                self.values.pop(key, None)
                return 1
            return 0

        async def aclose(self):
            self.closed = True

    redis = FakeRedis()
    monkeypatch.setattr(
        crm_worker.Redis,
        "from_url",
        lambda *args, **kwargs: redis,
    )
    task = asyncio.create_task(
        crm_worker._publish_worker_heartbeat(
            "redis://test",
            "default",
            "crm-primary",
            "release-123",
            "release-123:worker",
        )
    )
    await asyncio.wait_for(redis.written.wait(), timeout=1)
    key = calendar_orchestration.worker_heartbeat_key(
        "default", "crm-primary", "release-123"
    )
    assert key in redis.values
    task.cancel()
    try:
        await task
    except asyncio.CancelledError:
        pass
    assert key not in redis.values
    assert redis.closed is True


async def test_public_freebusy_guard_has_one_aggregate_target_bucket(monkeypatch):
    limiter = scheduling_router.public_write_rate_limiter
    monkeypatch.setattr(limiter, "redis", None)
    monkeypatch.setattr(limiter.settings, "public_read_target_limit", 30)
    target = "google:calendar-aggregate"
    for day_offset in range(30):
        await limiter.check_read(
            purpose=scheduling_router.PUBLIC_GOOGLE_FREEBUSY_PURPOSE,
            ip_address="203.0.113.10",
            target=target,
            variant=f"2026-08-{day_offset + 1:02d}",
        )
    with pytest.raises(HTTPException) as caught:
        await limiter.check_read(
            purpose=scheduling_router.PUBLIC_GOOGLE_FREEBUSY_PURPOSE,
            ip_address="203.0.113.10",
            target=target,
            variant="2026-09-01",
        )
    assert caught.value.status_code == 429

    # The aggregate key is scoped to the provider calendar, not globally to
    # every customer calendar.
    await limiter.check_read(
        purpose=scheduling_router.PUBLIC_GOOGLE_FREEBUSY_PURPOSE,
        ip_address="203.0.113.10",
        target="google:another-calendar",
        variant="2026-09-01",
    )


async def test_public_freebusy_aggregate_bucket_is_shared_in_redis(monkeypatch):
    class FakePipeline:
        def __init__(self, redis) -> None:
            self.redis = redis
            self.key: str | None = None

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return None

        def incr(self, key: str):
            self.key = key

        def expire(self, key: str, seconds: int, *, nx: bool):
            assert key == self.key
            assert nx is True

        async def execute(self):
            assert self.key is not None
            self.redis.counts[self.key] = self.redis.counts.get(self.key, 0) + 1
            return [self.redis.counts[self.key], True]

    class FakeRedis:
        def __init__(self) -> None:
            self.counts: dict[str, int] = {}

        def pipeline(self, *, transaction: bool):
            assert transaction is True
            return FakePipeline(self)

    limiter = scheduling_router.public_write_rate_limiter
    redis = FakeRedis()
    monkeypatch.setattr(limiter, "redis", redis)
    for variant in ("2026-08-01", "2026-08-02"):
        await limiter.check_read(
            purpose=scheduling_router.PUBLIC_GOOGLE_FREEBUSY_PURPOSE,
            ip_address="203.0.113.20",
            target="google:calendar-aggregate",
            variant=variant,
        )
    aggregate_counts = [
        count for key, count in redis.counts.items() if ":target-all:" in key
    ]
    variant_counts = [
        count
        for key, count in redis.counts.items()
        if ":target:" in key and ":target-all:" not in key
    ]
    assert aggregate_counts == [2]
    assert sorted(variant_counts) == [1, 1]


async def test_busy_memory_cache_evicts_lru_and_expired_entries(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "redis_url", None)
    monkeypatch.setattr(
        calendar_orchestration, "_BUSY_MEMORY_CACHE_MAX_ENTRIES", 2
    )
    cache = calendar_orchestration._busy_memory_cache
    cache.clear()
    try:
        await calendar_orchestration._cache_busy("one", [])
        await calendar_orchestration._cache_busy("two", [])
        await calendar_orchestration._cache_busy("three", [])
        assert list(cache) == ["two", "three"]

        cache["two"] = (
            calendar_orchestration.time.monotonic() - 1,
            [],
        )
        assert await calendar_orchestration._cached_busy("missing") is None
        assert list(cache) == ["three"]
    finally:
        cache.clear()


def test_google_workflow_budgets_cover_valid_provider_call_chains():
    provider_timeout = GoogleOAuthConfig(
        client_id="client-id",
        client_secret="client-secret",
        redirect_uri="https://crm.example.com/google/callback",
    ).timeout_seconds
    assert (
        calendar_workflows.GOOGLE_FREEBUSY_ACTIVITY_TIMEOUT.total_seconds()
        >= provider_timeout * 3 + 10
    )
    assert (
        calendar_workflows.GOOGLE_APPOINTMENT_ACTIVITY_TIMEOUT.total_seconds()
        >= provider_timeout * 8 + 20
    )
    assert calendar_workflows.GOOGLE_FREEBUSY_WORKFLOW_TIMEOUT >= (
        calendar_workflows.GOOGLE_FREEBUSY_ACTIVITY_TIMEOUT
        * calendar_workflows.GOOGLE_FREEBUSY_MAX_ATTEMPTS
        + timedelta(seconds=30)
    )
    assert calendar_workflows.GOOGLE_APPOINTMENT_WORKFLOW_TIMEOUT >= (
        calendar_workflows.GOOGLE_APPOINTMENT_ACTIVITY_TIMEOUT
        * calendar_workflows.GOOGLE_APPOINTMENT_MAX_ATTEMPTS
        + calendar_workflows.GOOGLE_APPOINTMENT_FINALIZER_TIMEOUT
        * calendar_workflows.GOOGLE_APPOINTMENT_FINALIZER_MAX_ATTEMPTS
        + timedelta(seconds=30)
    )
    assert calendar_workflows.GOOGLE_APPOINTMENT_OUTBOX_LEASE >= (
        calendar_workflows.GOOGLE_APPOINTMENT_WORKFLOW_TIMEOUT
        + timedelta(seconds=30)
    )


async def test_booking_wait_timeout_leaves_server_workflow_running(monkeypatch):
    class FakeHandle:
        def __init__(self) -> None:
            self.result_wait_cancelled = False
            self.cancel_calls = 0

        async def result(self):
            try:
                await asyncio.Event().wait()
            finally:
                self.result_wait_cancelled = True

        async def cancel(self):
            self.cancel_calls += 1

    class FakeTemporalClient:
        def __init__(self) -> None:
            self.handle = FakeHandle()
            self.start_kwargs: dict[str, object] = {}

        async def start_workflow(self, *args, **kwargs):
            self.start_kwargs = kwargs
            return self.handle

    client = FakeTemporalClient()

    async def fake_client():
        return client

    monkeypatch.setattr(calendar_orchestration, "_client", fake_client)
    monkeypatch.setattr(
        calendar_orchestration,
        "GOOGLE_APPOINTMENT_FAST_RESULT_TIMEOUT_SECONDS",
        0.01,
    )
    with pytest.raises(calendar_orchestration.CalendarOrchestrationError):
        await calendar_orchestration.schedule_google_appointment(
            workspace_id="workspace-1",
            appointment_id="appointment-1",
        )
    assert client.handle.result_wait_cancelled is True
    assert client.handle.cancel_calls == 0
    assert client.start_kwargs["execution_timeout"] == (
        calendar_workflows.GOOGLE_APPOINTMENT_WORKFLOW_TIMEOUT
    )


def test_public_read_aggregate_default_is_practical_and_constrained():
    settings = get_settings()
    assert settings.public_read_target_limit == 600


async def test_freebusy_wait_timeout_coalesces_without_cancelling_workflow(monkeypatch):
    class FakeHandle:
        def __init__(self) -> None:
            self.result_wait_cancelled = False
            self.cancel_calls = 0

        async def result(self):
            try:
                await asyncio.Event().wait()
            finally:
                self.result_wait_cancelled = True

        async def cancel(self):
            self.cancel_calls += 1

    class FakeTemporalClient:
        def __init__(self) -> None:
            self.handles: list[FakeHandle] = []
            self.start_kwargs: list[dict[str, object]] = []

        async def start_workflow(self, *args, **kwargs):
            handle = FakeHandle()
            self.handles.append(handle)
            self.start_kwargs.append(kwargs)
            return handle

    client = FakeTemporalClient()

    async def fake_client():
        return client

    settings = get_settings()
    monkeypatch.setattr(settings, "redis_url", None)
    monkeypatch.setattr(calendar_orchestration, "_client", fake_client)
    monkeypatch.setattr(
        calendar_orchestration,
        "GOOGLE_FREEBUSY_FAST_RESULT_TIMEOUT_SECONDS",
        0.01,
    )
    monkeypatch.setattr(calendar_orchestration.time, "time", lambda: 1_800_000_000.0)
    calendar_orchestration._busy_memory_cache.clear()
    request = {
        "workspace_id": "workspace-1",
        "calendar_id": "calendar-1",
        "time_min": datetime(2026, 8, 1, tzinfo=timezone.utc),
        "time_max": datetime(2026, 8, 2, tzinfo=timezone.utc),
        "timezone_name": "UTC",
    }
    try:
        for _ in range(2):
            with pytest.raises(calendar_orchestration.CalendarOrchestrationError):
                await calendar_orchestration.google_busy_windows(**request)
    finally:
        calendar_orchestration._busy_memory_cache.clear()

    assert len(client.start_kwargs) == 2
    assert client.start_kwargs[0]["id"] == client.start_kwargs[1]["id"]
    assert client.start_kwargs[0]["execution_timeout"] == (
        calendar_workflows.GOOGLE_FREEBUSY_WORKFLOW_TIMEOUT
    )
    assert all(handle.result_wait_cancelled for handle in client.handles)
    assert all(handle.cancel_calls == 0 for handle in client.handles)


async def test_freebusy_collects_completed_coalesced_workflow_after_first_wait_timeout(
    monkeypatch,
):
    class FakeHandle:
        def __init__(self) -> None:
            self.calls = 0

        async def result(self):
            self.calls += 1
            if self.calls == 1:
                await asyncio.Event().wait()
            return calendar_workflows.GoogleBusyResponse(
                intervals=[
                    (
                        "2026-08-01T16:00:00+00:00",
                        "2026-08-01T16:30:00+00:00",
                    )
                ]
            )

    class FakeTemporalClient:
        def __init__(self) -> None:
            self.handle = FakeHandle()
            self.starts = 0
            self.requested_handle: tuple[str, object] | None = None

        async def start_workflow(self, *args, **kwargs):
            self.starts += 1
            if self.starts > 1:
                raise calendar_orchestration.WorkflowAlreadyStartedError(
                    "workflow-id", "workflow-type"
                )
            return self.handle

        def get_workflow_handle(self, workflow_id, *, result_type=None):
            self.requested_handle = (workflow_id, result_type)
            return self.handle

    client = FakeTemporalClient()

    async def fake_client():
        return client

    settings = get_settings()
    monkeypatch.setattr(settings, "redis_url", None)
    monkeypatch.setattr(calendar_orchestration, "_client", fake_client)
    monkeypatch.setattr(
        calendar_orchestration,
        "GOOGLE_FREEBUSY_FAST_RESULT_TIMEOUT_SECONDS",
        0.01,
    )
    monkeypatch.setattr(calendar_orchestration.time, "time", lambda: 1_800_000_000.0)
    calendar_orchestration._busy_memory_cache.clear()
    request = {
        "workspace_id": "workspace-1",
        "calendar_id": "calendar-1",
        "time_min": datetime(2026, 8, 1, tzinfo=timezone.utc),
        "time_max": datetime(2026, 8, 2, tzinfo=timezone.utc),
        "timezone_name": "UTC",
    }
    try:
        with pytest.raises(calendar_orchestration.CalendarOrchestrationError):
            await calendar_orchestration.google_busy_windows(**request)
        windows = await calendar_orchestration.google_busy_windows(**request)
    finally:
        calendar_orchestration._busy_memory_cache.clear()

    assert windows == [
        (
            datetime(2026, 8, 1, 16, 0, tzinfo=timezone.utc),
            datetime(2026, 8, 1, 16, 30, tzinfo=timezone.utc),
        )
    ]
    assert client.starts == 2
    assert client.requested_handle is not None
    assert client.requested_handle[1] is calendar_workflows.GoogleBusyResponse
