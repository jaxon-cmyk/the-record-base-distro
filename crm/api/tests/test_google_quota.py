from __future__ import annotations

import httpx
import pytest

from crm.api.config import get_settings
from crm.api.google_quota import google_provider_quota_guard
from crm.api.providers import (
    GoogleCalendarOAuthClient,
    GoogleOAuthConfig,
    GoogleOAuthError,
)


async def test_project_quota_reserves_capacity_for_recovery(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "redis_url", None)
    monkeypatch.setattr(settings, "google_project_request_limit_per_minute", 10)
    monkeypatch.setattr(settings, "google_quota_recovery_reserve_percent", 20)
    await google_provider_quota_guard.clear_local_state()
    try:
        for _ in range(8):
            await google_provider_quota_guard.check_project()
        with pytest.raises(GoogleOAuthError) as blocked:
            await google_provider_quota_guard.check_project()
        assert blocked.value.code == "rate_limited"

        await google_provider_quota_guard.check_project("recovery")
        await google_provider_quota_guard.check_project("recovery")
        with pytest.raises(GoogleOAuthError):
            await google_provider_quota_guard.check_project("recovery")
    finally:
        await google_provider_quota_guard.clear_local_state()


async def test_workspace_quota_isolated_and_keeps_recovery_headroom(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "redis_url", None)
    monkeypatch.setattr(settings, "google_workspace_request_limit_per_minute", 5)
    monkeypatch.setattr(settings, "google_quota_recovery_reserve_percent", 20)
    await google_provider_quota_guard.clear_local_state()
    try:
        for _ in range(4):
            await google_provider_quota_guard.check_workspace("workspace-one")
        with pytest.raises(GoogleOAuthError):
            await google_provider_quota_guard.check_workspace("workspace-one")

        await google_provider_quota_guard.check_workspace(
            "workspace-one", priority="recovery"
        )
        await google_provider_quota_guard.check_workspace("workspace-two")
    finally:
        await google_provider_quota_guard.clear_local_state()


async def test_provider_429_circuit_breaker_preserves_recovery_calls(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "redis_url", None)
    monkeypatch.setattr(settings, "google_project_request_limit_per_minute", 10)
    await google_provider_quota_guard.clear_local_state()
    try:
        await google_provider_quota_guard.observe_response(429)
        with pytest.raises(GoogleOAuthError) as blocked:
            await google_provider_quota_guard.check_project()
        assert blocked.value.code == "rate_limited"

        await google_provider_quota_guard.check_project("recovery")
    finally:
        await google_provider_quota_guard.clear_local_state()


async def test_google_client_counts_physical_request_and_observes_429():
    priorities: list[str] = []
    statuses: list[int] = []

    async def guard(priority: str) -> None:
        priorities.append(priority)

    async def observer(status_code: int) -> None:
        statuses.append(status_code)

    transport = httpx.MockTransport(
        lambda request: httpx.Response(429, json={"error": "quota"})
    )
    async with httpx.AsyncClient(transport=transport) as http_client:
        client = GoogleCalendarOAuthClient(
            GoogleOAuthConfig(
                client_id="client-id",
                client_secret="client-secret",
                redirect_uri="https://crm.example.test/callback",
            ),
            http_client=http_client,
            request_guard=guard,
            response_observer=observer,
        )
        with pytest.raises(GoogleOAuthError) as failure:
            await client.list_calendars("access-token")

    assert failure.value.code == "rate_limited"
    assert priorities == ["normal"]
    assert statuses == [429]


async def test_google_client_opens_circuit_for_quota_403_only():
    statuses: list[int] = []

    async def observer(status_code: int) -> None:
        statuses.append(status_code)

    responses = iter(
        (
            httpx.Response(
                403,
                json={
                    "error": {
                        "errors": [{"reason": "userRateLimitExceeded"}]
                    }
                },
            ),
            httpx.Response(
                403,
                json={"error": {"errors": [{"reason": "forbidden"}]}},
            ),
        )
    )
    transport = httpx.MockTransport(lambda request: next(responses))
    async with httpx.AsyncClient(transport=transport) as http_client:
        client = GoogleCalendarOAuthClient(
            GoogleOAuthConfig(
                client_id="client-id",
                client_secret="client-secret",
                redirect_uri="https://crm.example.test/callback",
            ),
            http_client=http_client,
            response_observer=observer,
        )
        for _ in range(2):
            with pytest.raises(GoogleOAuthError):
                await client.list_calendars("access-token")

    assert statuses == [403]
