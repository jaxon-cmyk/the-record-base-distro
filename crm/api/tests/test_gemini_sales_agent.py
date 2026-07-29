from __future__ import annotations

import asyncio
from datetime import datetime, timezone
from types import SimpleNamespace

import httpx
from pydantic import SecretStr
import pytest
from sqlalchemy import func, select

from crm.api.ai import GeminiSalesAgent, GeminiUsage
from crm.api.database import SessionFactory
from crm.api.models import UsageBudget, UsageEntry, utc_now
from crm.api.routers import ai as ai_router

from .conftest import csrf_headers, signup


async def _set_ai_budget(
    workspace_id: str, *, budget_cents: int, hard_limit: bool = True
) -> None:
    async with SessionFactory() as db:
        budget = await db.scalar(
            select(UsageBudget).where(
                UsageBudget.workspace_id == workspace_id,
                UsageBudget.deleted_at.is_(None),
            )
        )
        assert budget
        budget.budget_cents = budget_cents
        budget.hard_limit = hard_limit
        await db.commit()


def test_crm_gemini_never_falls_back_to_the_record_base_key(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "unrelated-trb-key-must-be-ignored")
    settings = SimpleNamespace(
        gemini_api_key=None,
        gemini_model="gemini-3.6-flash",
        gemini_timeout_seconds=30.0,
    )

    assert ai_router._gemini_configured(settings) is False
    with pytest.raises(ai_router.HTTPException) as exc:
        ai_router._gemini_agent(settings)
    assert exc.value.status_code == 503


async def test_gemini_adapter_uses_server_key_structured_output_and_safety():
    async def handler(request: httpx.Request) -> httpx.Response:
        assert request.headers["x-goog-api-key"] == "restricted-test-key"
        assert request.url.path.endswith("/gemini-3.6-flash:generateContent")
        payload = __import__("json").loads(request.content)
        assert payload["systemInstruction"]["parts"][0]["text"] == "system policy"
        assert payload["generationConfig"]["responseFormat"]["text"]["mimeType"] == "application/json"
        assert payload["generationConfig"]["maxOutputTokens"] == 4_096
        assert len(payload["safetySettings"]) == 4
        assert "temperature" not in payload["generationConfig"]
        return httpx.Response(
            200,
            json={
                "candidates": [
                    {"content": {"parts": [{"text": '{"summary":"Grounded"}'}]}}
                ],
                "usageMetadata": {
                    "promptTokenCount": 12,
                    "candidatesTokenCount": 4,
                    "totalTokenCount": 16,
                },
            },
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        agent = GeminiSalesAgent(
            api_key="restricted-test-key", http_client=client
        )
        output, usage = await agent.generate(
            system_instruction="system policy",
            input_text="lead context",
            response_schema={"type": "object"},
        )
    assert output == {"summary": "Grounded"}
    assert usage == GeminiUsage(input_tokens=12, output_tokens=4, total_tokens=16)
    assert "restricted-test-key" not in repr(agent)


@pytest.mark.parametrize("limit", [0, 32_769, True])
def test_gemini_adapter_rejects_invalid_output_token_limits(limit):
    with pytest.raises(ValueError, match="output token limit"):
        GeminiSalesAgent(api_key="restricted-test-key", max_output_tokens=limit)


async def test_sales_agent_policy_consent_draft_and_idempotency(client, monkeypatch):
    session = await signup(client, email="gemini-owner@example.com")
    workspace_id = session["workspace"]["id"]
    await _set_ai_budget(workspace_id, budget_cents=1_000)
    policy = await client.get(f"/api/crm/v1/workspaces/{workspace_id}/ai/policy")
    assert policy.status_code == 200, policy.text
    assert policy.json()["mode"] == "observe"
    assert policy.json()["provider_configured"] is False

    settings = SimpleNamespace(
        gemini_api_key=SecretStr("restricted-gemini-test-key"),
        gemini_model="gemini-3.6-flash",
        gemini_timeout_seconds=30.0,
    )
    monkeypatch.setattr(ai_router, "get_settings", lambda: settings)
    updated = await client.put(
        f"/api/crm/v1/workspaces/{workspace_id}/ai/policy",
        headers=csrf_headers(client),
        json={
            "version": policy.json()["version"],
            "mode": "draft",
            "business_name": "Example CRM",
            "business_summary": "B2B customer operations software.",
            "offering_summary": "CRM, scheduling, and workflow tools.",
            "ideal_customer_profile": "Growing service businesses.",
            "tone": "warm, direct, and concise",
            "qualification_questions": ["What outcome matters most?"],
            "prohibited_claims": ["Guaranteed revenue"],
            "max_daily_runs": 10,
        },
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["provider_configured"] is True

    contact = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/contacts",
        headers=csrf_headers(client),
        json={
            "first_name": "Morgan",
            "last_name": "Lead",
            "email": "morgan.lead@example.com",
            "company_name": "Example Buyer",
        },
    )
    assert contact.status_code == 201, contact.text

    blocked = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/ai/sales-agent",
        headers={**csrf_headers(client), "Idempotency-Key": "gemini-blocked-1"},
        json={"contact_id": contact.json()["id"], "task": "draft", "channel": "email"},
    )
    assert blocked.status_code == 409
    assert "opt-in" in blocked.json()["detail"]

    consent = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/contacts/{contact.json()['id']}/consents",
        headers=csrf_headers(client),
        json={
            "channel": "email",
            "status": "opted_in",
            "source": "signed_form",
            "evidence": {"form_version": "v1"},
        },
    )
    assert consent.status_code == 201, consent.text

    calls: list[tuple[str, str]] = []

    class FakeGemini:
        def __init__(self, **_: object) -> None:
            pass

        async def generate(self, *, system_instruction: str, input_text: str, response_schema: dict):
            calls.append((system_instruction, input_text))
            assert "Guaranteed revenue" in system_instruction
            assert "morgan.lead@example.com" not in input_text
            assert response_schema["type"] == "object"
            return (
                {
                    "summary": "Morgan appears to be an early-stage lead.",
                    "lead_score": 62,
                    "qualification_state": "nurture",
                    "next_best_action": "Ask about the desired customer-operations outcome.",
                    "draft_message": "Hi Morgan, what customer-operations outcome matters most right now?",
                    "qualification_questions": ["What outcome matters most?"],
                    "evidence": ["Lead status in CRM", "Recorded email opt-in"],
                    "risk_flags": ["No budget or timeline evidence"],
                    "requires_human_approval": False,
                },
                GeminiUsage(input_tokens=100, output_tokens=40, total_tokens=140),
            )

    monkeypatch.setattr(ai_router, "GeminiSalesAgent", FakeGemini)
    headers = {**csrf_headers(client), "Idempotency-Key": "gemini-draft-1"}
    body = {
        "contact_id": contact.json()["id"],
        "task": "draft",
        "channel": "email",
        "goal": "Qualify the lead and propose a useful next step.",
    }
    generated = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/ai/sales-agent",
        headers=headers,
        json=body,
    )
    assert generated.status_code == 200, generated.text
    assert generated.json()["output"]["requires_human_approval"] is True
    assert generated.json()["output"]["lead_score"] == 62
    assert generated.json()["total_tokens"] == 140

    async with SessionFactory() as db:
        usage_entries = list(
            await db.scalars(
                select(UsageEntry)
                .where(
                    UsageEntry.workspace_id == workspace_id,
                    UsageEntry.provider == "gemini",
                )
                .order_by(UsageEntry.provider_event_id)
            )
        )
        spent_cents = await db.scalar(
            select(func.sum(UsageEntry.customer_cost_cents)).where(
                UsageEntry.workspace_id == workspace_id,
                UsageEntry.provider == "gemini",
            )
        )
    assert len(usage_entries) == 2
    assert {
        entry.details["entry_type"] for entry in usage_entries
    } == {"conservative_reservation", "reservation_reconciliation"}
    assert all(
        entry.details["credential_source"] == "crm_platform"
        for entry in usage_entries
    )
    assert int(spent_cents or 0) == 3

    replay = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/ai/sales-agent",
        headers=headers,
        json=body,
    )
    assert replay.status_code == 200, replay.text
    assert replay.json()["id"] == generated.json()["id"]
    assert len(calls) == 1

    runs = await client.get(f"/api/crm/v1/workspaces/{workspace_id}/ai/runs")
    assert runs.status_code == 200
    assert len(runs.json()) == 1

    saved_policy = updated.json()
    capped_policy = await client.put(
        f"/api/crm/v1/workspaces/{workspace_id}/ai/policy",
        headers=csrf_headers(client),
        json={
            "version": saved_policy["version"],
            "mode": saved_policy["mode"],
            "kill_switch": saved_policy["kill_switch"],
            "business_name": saved_policy["business_name"],
            "business_summary": saved_policy["business_summary"],
            "offering_summary": saved_policy["offering_summary"],
            "ideal_customer_profile": saved_policy["ideal_customer_profile"],
            "tone": saved_policy["tone"],
            "qualification_questions": saved_policy["qualification_questions"],
            "prohibited_claims": saved_policy["prohibited_claims"],
            "max_daily_runs": 1,
        },
    )
    assert capped_policy.status_code == 200
    capped = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/ai/sales-agent",
        headers={**csrf_headers(client), "Idempotency-Key": "gemini-cap-2"},
        json={"contact_id": contact.json()["id"], "task": "observe", "channel": "email"},
    )
    assert capped.status_code == 429
    assert capped.json()["detail"] == "Daily AI run cap reached"


async def test_observe_mode_removes_any_provider_draft(client, monkeypatch):
    session = await signup(client, email="gemini-observe@example.com")
    workspace_id = session["workspace"]["id"]
    await _set_ai_budget(workspace_id, budget_cents=1_000)
    contact = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/contacts",
        headers=csrf_headers(client),
        json={"first_name": "Observe", "email": "observe@example.com"},
    )
    settings = SimpleNamespace(
        gemini_api_key=SecretStr("restricted-gemini-test-key"),
        gemini_model="gemini-3.6-flash",
        gemini_timeout_seconds=30.0,
    )
    monkeypatch.setattr(ai_router, "get_settings", lambda: settings)

    class FakeGemini:
        def __init__(self, **_: object) -> None:
            pass

        async def generate(self, **_: object):
            return (
                {
                    "summary": "Needs discovery.",
                    "lead_score": 20,
                    "qualification_state": "unknown",
                    "next_best_action": "Gather more evidence.",
                    "draft_message": "This must be removed.",
                    "qualification_questions": [],
                    "evidence": [],
                    "risk_flags": ["Insufficient evidence"],
                    "requires_human_approval": True,
                },
                GeminiUsage(),
            )

    monkeypatch.setattr(ai_router, "GeminiSalesAgent", FakeGemini)
    response = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/ai/sales-agent",
        headers={**csrf_headers(client), "Idempotency-Key": "gemini-observe-1"},
        json={"contact_id": contact.json()["id"], "task": "observe", "channel": "email"},
    )
    assert response.status_code == 200, response.text
    assert response.json()["output"]["draft_message"] is None


async def test_sales_agent_fails_closed_without_usable_hard_budget(
    client, monkeypatch
):
    session = await signup(client, email="gemini-budget@example.com")
    workspace_id = session["workspace"]["id"]
    contact = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/contacts",
        headers=csrf_headers(client),
        json={"first_name": "Budget", "email": "budget@example.com"},
    )
    settings = SimpleNamespace(
        gemini_api_key=SecretStr("restricted-gemini-test-key"),
        gemini_model="gemini-3.6-flash",
        gemini_timeout_seconds=30.0,
    )
    monkeypatch.setattr(ai_router, "get_settings", lambda: settings)
    calls = 0

    class FakeGemini:
        def __init__(self, **_: object) -> None:
            pass

        async def generate(self, **_: object):
            nonlocal calls
            calls += 1
            raise AssertionError("provider must not be called")

    monkeypatch.setattr(ai_router, "GeminiSalesAgent", FakeGemini)
    exhausted = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/ai/sales-agent",
        headers={**csrf_headers(client), "Idempotency-Key": "gemini-budget-zero"},
        json={
            "contact_id": contact.json()["id"],
            "task": "observe",
            "channel": "email",
        },
    )
    assert exhausted.status_code == 429

    await _set_ai_budget(
        workspace_id,
        budget_cents=10_000,
        hard_limit=False,
    )
    no_hard_limit = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/ai/sales-agent",
        headers={**csrf_headers(client), "Idempotency-Key": "gemini-budget-soft"},
        json={
            "contact_id": contact.json()["id"],
            "task": "observe",
            "channel": "email",
        },
    )
    assert no_hard_limit.status_code == 409
    assert "hard usage budget" in no_hard_limit.json()["detail"]
    assert calls == 0
    async with SessionFactory() as db:
        usage_count = await db.scalar(
            select(func.count(UsageEntry.id)).where(
                UsageEntry.workspace_id == workspace_id,
            )
        )
    assert usage_count == 0


def test_byo_gemini_never_receives_platform_markup():
    metering = ai_router._GeminiMetering(
        max_output_tokens=4_096,
        input_cost_cents_per_million=500,
        output_cost_cents_per_million=3_000,
        platform_fee_percent=20,
    )
    platform = ai_router._gemini_cost(
        input_tokens=100,
        output_tokens=40,
        credential_source="crm_platform",
        metering=metering,
    )
    byo = ai_router._gemini_cost(
        input_tokens=100,
        output_tokens=40,
        credential_source="workspace_byo",
        metering=metering,
    )
    assert platform.provider_cost_cents == byo.provider_cost_cents == 2
    assert platform.platform_fee_cents == 1
    assert byo.platform_fee_cents == 0


async def test_reconciliation_stays_in_reservation_billing_period(
    client, monkeypatch
):
    session = await signup(client, email="gemini-month-boundary@example.com")
    workspace_id = session["workspace"]["id"]
    reserved_at = datetime(2030, 1, 31, 23, 59, tzinfo=timezone.utc)
    reconciled_at = datetime(2030, 2, 1, 0, 1, tzinfo=timezone.utc)
    monkeypatch.setattr(ai_router, "utc_now", lambda: reconciled_at)
    metering = ai_router._GeminiMetering(
        max_output_tokens=4_096,
        input_cost_cents_per_million=500,
        output_cost_cents_per_million=3_000,
        platform_fee_percent=20,
    )
    reserved_cost = ai_router._gemini_cost(
        input_tokens=1_000,
        output_tokens=4_096,
        credential_source="crm_platform",
        metering=metering,
    )
    reservation = ai_router._GeminiReservation(
        workspace_id=workspace_id,
        run_id="month-boundary",
        credential_source="crm_platform",
        cost=reserved_cost,
        period_start=datetime(2030, 1, 1, tzinfo=timezone.utc),
        reserved_at=reserved_at,
        reservation_event_id="gemini:reservation:month-boundary",
    )

    async with SessionFactory() as db:
        await ai_router._reconcile_gemini_usage(
            db,
            reservation=reservation,
            model="gemini-3.6-flash",
            usage=GeminiUsage(input_tokens=10, output_tokens=10, total_tokens=20),
            metering=metering,
        )
        await db.commit()
        adjustment = await db.scalar(
            select(UsageEntry).where(
                UsageEntry.provider_event_id
                == "gemini:reconciliation:month-boundary"
            )
        )

    assert adjustment is not None
    assert adjustment.occurred_at.replace(tzinfo=timezone.utc) == reserved_at
    assert adjustment.details["reconciled_at"] == reconciled_at.isoformat()


async def test_inflight_reservation_blocks_concurrent_overspend(client, monkeypatch):
    session = await signup(client, email="gemini-concurrency@example.com")
    workspace_id = session["workspace"]["id"]
    await _set_ai_budget(workspace_id, budget_cents=2)
    contact = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/contacts",
        headers=csrf_headers(client),
        json={"first_name": "Concurrent", "email": "concurrent@example.com"},
    )
    settings = SimpleNamespace(
        gemini_api_key=SecretStr("restricted-gemini-test-key"),
        gemini_model="gemini-3.6-flash",
        gemini_timeout_seconds=30.0,
        gemini_max_output_tokens=1,
        gemini_input_cost_cents_per_million=1,
        gemini_output_cost_cents_per_million=1,
        gemini_platform_fee_percent=0,
    )
    monkeypatch.setattr(ai_router, "get_settings", lambda: settings)
    provider_started = asyncio.Event()
    release_provider = asyncio.Event()
    calls = 0

    class FakeGemini:
        def __init__(self, **_: object) -> None:
            pass

        async def generate(self, **_: object):
            nonlocal calls
            calls += 1
            provider_started.set()
            await release_provider.wait()
            return (
                {
                    "summary": "Concurrent budget test.",
                    "lead_score": 10,
                    "qualification_state": "unknown",
                    "next_best_action": "Wait.",
                    "draft_message": None,
                    "qualification_questions": [],
                    "evidence": [],
                    "risk_flags": [],
                    "requires_human_approval": True,
                },
                GeminiUsage(input_tokens=1, output_tokens=1, total_tokens=2),
            )

    monkeypatch.setattr(ai_router, "GeminiSalesAgent", FakeGemini)
    first = asyncio.create_task(
        client.post(
            f"/api/crm/v1/workspaces/{workspace_id}/ai/sales-agent",
            headers={
                **csrf_headers(client),
                "Idempotency-Key": "gemini-concurrent-first",
            },
            json={
                "contact_id": contact.json()["id"],
                "task": "observe",
                "channel": "email",
            },
        )
    )
    await asyncio.wait_for(provider_started.wait(), timeout=2)
    second = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/ai/sales-agent",
        headers={
            **csrf_headers(client),
            "Idempotency-Key": "gemini-concurrent-second",
        },
        json={
            "contact_id": contact.json()["id"],
            "task": "observe",
            "channel": "email",
        },
    )
    assert second.status_code == 429
    release_provider.set()
    first_response = await asyncio.wait_for(first, timeout=2)
    assert first_response.status_code == 200, first_response.text
    assert calls == 1
