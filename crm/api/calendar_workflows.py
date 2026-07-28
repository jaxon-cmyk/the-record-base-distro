from __future__ import annotations

from dataclasses import dataclass, field
from datetime import timedelta

from temporalio import workflow
from temporalio.common import RetryPolicy
from temporalio.exceptions import ActivityError


# Provider requests use a 15-second timeout. These activity budgets include a
# valid 401, token refresh, one replay, database commit, and response headroom.
GOOGLE_FREEBUSY_ACTIVITY_TIMEOUT = timedelta(seconds=60)
GOOGLE_FREEBUSY_MAX_ATTEMPTS = 3
GOOGLE_FREEBUSY_WORKFLOW_TIMEOUT = timedelta(minutes=4)
# Scheduling can perform GET + FreeBusy + insert, then refresh/replay and a
# deterministic conflict GET, so it receives the larger bounded budget.
GOOGLE_APPOINTMENT_ACTIVITY_TIMEOUT = timedelta(seconds=150)
GOOGLE_APPOINTMENT_MAX_ATTEMPTS = 3
GOOGLE_APPOINTMENT_FINALIZER_TIMEOUT = timedelta(seconds=10)
GOOGLE_APPOINTMENT_FINALIZER_MAX_ATTEMPTS = 3
GOOGLE_APPOINTMENT_WORKFLOW_TIMEOUT = timedelta(minutes=9)
GOOGLE_APPOINTMENT_OUTBOX_LEASE = timedelta(minutes=10)


@dataclass(frozen=True)
class GoogleBusyRequest:
    workspace_id: str
    calendar_id: str
    time_min: str
    time_max: str
    timezone: str


@dataclass(frozen=True)
class GoogleBusyResponse:
    intervals: list[tuple[str, str]] = field(default_factory=list)


@dataclass(frozen=True)
class GoogleAppointmentRequest:
    workspace_id: str
    appointment_id: str


@dataclass(frozen=True)
class GoogleAppointmentResponse:
    status: str
    event_id: str | None = None
    event_url: str | None = None
    error_code: str | None = None


@workflow.defn
class GoogleCalendarAvailabilityWorkflow:
    @workflow.run
    async def run(self, request: GoogleBusyRequest) -> GoogleBusyResponse:
        return await workflow.execute_activity(
            "google_calendar_free_busy",
            request,
            result_type=GoogleBusyResponse,
            start_to_close_timeout=GOOGLE_FREEBUSY_ACTIVITY_TIMEOUT,
            retry_policy=RetryPolicy(
                initial_interval=timedelta(milliseconds=500),
                backoff_coefficient=2,
                maximum_interval=timedelta(seconds=4),
                maximum_attempts=GOOGLE_FREEBUSY_MAX_ATTEMPTS,
            ),
        )


@workflow.defn
class GoogleCalendarAppointmentWorkflow:
    @workflow.run
    async def run(
        self, request: GoogleAppointmentRequest
    ) -> GoogleAppointmentResponse:
        try:
            return await workflow.execute_activity(
                "google_calendar_schedule_appointment",
                request,
                result_type=GoogleAppointmentResponse,
                start_to_close_timeout=GOOGLE_APPOINTMENT_ACTIVITY_TIMEOUT,
                retry_policy=RetryPolicy(
                    initial_interval=timedelta(seconds=1),
                    backoff_coefficient=2,
                    maximum_interval=timedelta(seconds=20),
                    maximum_attempts=GOOGLE_APPOINTMENT_MAX_ATTEMPTS,
                ),
            )
        except ActivityError:
            # Timeouts and worker interruption can occur outside the provider
            # activity's transaction. Finalize them durably so a pending outbox
            # row cannot be redispatched forever after Temporal exhausts retries.
            return await workflow.execute_activity(
                "google_calendar_finalize_schedule_failure",
                request,
                result_type=GoogleAppointmentResponse,
                start_to_close_timeout=GOOGLE_APPOINTMENT_FINALIZER_TIMEOUT,
                retry_policy=RetryPolicy(
                    initial_interval=timedelta(seconds=1),
                    backoff_coefficient=2,
                    maximum_interval=timedelta(seconds=5),
                    maximum_attempts=GOOGLE_APPOINTMENT_FINALIZER_MAX_ATTEMPTS,
                ),
            )
