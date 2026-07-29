from __future__ import annotations

from datetime import date, timedelta

from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select

from crm.api.app import app
from crm.api.database import SessionFactory
from crm.api.models import (
    Appointment,
    AuthActionToken,
    Contact,
    LeadSubmission,
    OrganizationInvitation,
    OutboxEvent,
    RefreshSession,
    Task,
    User,
)
from crm.api.security import create_action_token, hash_token

from .conftest import csrf_headers, signup


async def _action_token(email: str, purpose: str) -> str:
    async with SessionFactory() as db:
        user = await db.scalar(select(User).where(User.email == email))
        assert user
        row = await db.scalar(
            select(AuthActionToken)
            .where(AuthActionToken.user_id == user.id, AuthActionToken.purpose == purpose)
            .order_by(AuthActionToken.created_at.desc())
        )
        assert row
        raw = create_action_token(row.id, purpose, user.id)
        assert row.token_hash == hash_token(raw)
        return raw


async def _invitation_token(invitation_id: str, email: str) -> str:
    async with SessionFactory() as db:
        row = await db.get(OrganizationInvitation, invitation_id)
        assert row
        raw = create_action_token(row.id, "organization_invitation", email)
        assert row.token_hash == hash_token(raw)
        return raw


async def test_verification_and_password_reset_are_single_use_and_generic(client):
    await signup(client, email="lifecycle@example.com")
    verification = await client.post(
        "/api/crm/v1/auth/email-verification/request",
        json={"email": "lifecycle@example.com"},
    )
    missing = await client.post(
        "/api/crm/v1/auth/email-verification/request",
        json={"email": "missing-lifecycle@example.com"},
    )
    assert verification.status_code == missing.status_code == 200
    assert verification.json() == missing.json()
    assert "token" not in verification.text

    verification_token = await _action_token(
        "lifecycle@example.com", "email_verification"
    )
    confirmed = await client.post(
        "/api/crm/v1/auth/email-verification/confirm",
        json={"token": verification_token},
    )
    assert confirmed.status_code == 200
    replay = await client.post(
        "/api/crm/v1/auth/email-verification/confirm",
        json={"token": verification_token},
    )
    assert replay.status_code == 400

    reset = await client.post(
        "/api/crm/v1/auth/password-reset/request",
        json={"email": "lifecycle@example.com"},
    )
    assert reset.status_code == 200
    reset_token = await _action_token("lifecycle@example.com", "password_reset")
    completed = await client.post(
        "/api/crm/v1/auth/password-reset/confirm",
        json={"token": reset_token, "password": "new-correct-horse-456"},
    )
    assert completed.status_code == 200
    assert client.cookies.get("crm_refresh") is None
    assert (
        await client.post(
            "/api/crm/v1/auth/login",
            json={"email": "lifecycle@example.com", "password": "correct-horse-123"},
        )
    ).status_code == 401
    assert (
        await client.post(
            "/api/crm/v1/auth/login",
            json={"email": "lifecycle@example.com", "password": "new-correct-horse-456"},
        )
    ).status_code == 200
    async with SessionFactory() as db:
        assert int(
            await db.scalar(
                select(func.count(RefreshSession.id)).where(
                    RefreshSession.user_id
                    == select(User.id).where(User.email == "lifecycle@example.com").scalar_subquery(),
                    RefreshSession.revoked_at.is_(None),
                )
            )
            or 0
        ) == 1
        payloads = list(
            await db.scalars(
                select(OutboxEvent).where(
                    OutboxEvent.event_type.in_(
                        [
                            "auth.email_verification.requested",
                            "auth.password_reset.requested",
                        ]
                    )
                )
            )
        )
        assert payloads
        assert all("token" not in event.payload and "token_ciphertext" not in event.payload for event in payloads)


async def test_account_action_delivery_is_rate_limited(client):
    for _ in range(2):
        response = await client.post(
            "/api/crm/v1/auth/password-reset/request",
            json={"email": "rate-limit-alpha@example.com"},
        )
        assert response.status_code == 200
    blocked = await client.post(
        "/api/crm/v1/auth/password-reset/request",
        json={"email": "rate-limit-alpha@example.com"},
    )
    assert blocked.status_code == 429


async def test_invitation_new_user_and_existing_user_authentication(client):
    owner = await signup(client, email="invite-owner@example.com", plan_code="pro")
    org_id = owner["organization"]["id"]
    workspace_id = owner["workspace"]["id"]
    headers = {**csrf_headers(client), "Idempotency-Key": "invite-new-1"}
    created = await client.post(
        f"/api/crm/v1/organizations/{org_id}/invitations",
        headers=headers,
        json={
            "email": "new-invitee@example.com",
            "role": "sales",
            "workspace_ids": [workspace_id],
            "permissions": [],
        },
    )
    assert created.status_code == 201, created.text
    assert created.json()["development_token"] is None
    raw = await _invitation_token(created.json()["id"], "new-invitee@example.com")
    accepted = await client.post(
        "/api/crm/v1/invitations/accept",
        json={
            "token": raw,
            "full_name": "New Invitee",
            "password": "invited-person-123",
        },
    )
    assert accepted.status_code == 200, accepted.text

    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://testserver"
    ) as invitee_client:
        await signup(
            invitee_client,
            email="existing-invitee@example.com",
            organization="Existing Org",
            workspace="Existing Workspace",
            plan_code="pro",
        )
        created_existing = await client.post(
            f"/api/crm/v1/organizations/{org_id}/invitations",
            headers={**csrf_headers(client), "Idempotency-Key": "invite-existing-1"},
            json={
                "email": "existing-invitee@example.com",
                "role": "sales",
                "workspace_ids": [workspace_id],
            },
        )
        assert created_existing.status_code == 201
        existing_token = await _invitation_token(
            created_existing.json()["id"], "existing-invitee@example.com"
        )
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://testserver"
        ) as anonymous:
            denied = await anonymous.post(
                "/api/crm/v1/invitations/accept", json={"token": existing_token}
            )
            assert denied.status_code == 401
        accepted_existing = await invitee_client.post(
            "/api/crm/v1/invitations/accept",
            headers=csrf_headers(invitee_client),
            json={"token": existing_token},
        )
        assert accepted_existing.status_code == 200, accepted_existing.text


async def test_pending_invitations_reserve_staff_capacity(client):
    owner = await signup(client, email="staff-owner@example.com")
    org_id = owner["organization"]["id"]
    workspace_id = owner["workspace"]["id"]
    for index in range(2):
        response = await client.post(
            f"/api/crm/v1/organizations/{org_id}/invitations",
            headers={**csrf_headers(client), "Idempotency-Key": f"staff-invite-{index}"},
            json={
                "email": f"staff-{index}@example.com",
                "role": "sales",
                "workspace_ids": [workspace_id],
            },
        )
        assert response.status_code == 201, response.text
    blocked = await client.post(
        f"/api/crm/v1/organizations/{org_id}/invitations",
        headers={**csrf_headers(client), "Idempotency-Key": "staff-invite-over"},
        json={
            "email": "staff-over@example.com",
            "role": "sales",
            "workspace_ids": [workspace_id],
        },
    )
    assert blocked.status_code == 403


async def test_hosted_form_deduplicates_records_consent_and_runs_workflow(client):
    session = await signup(client, email="forms-owner@example.com", plan_code="pro")
    workspace_id = session["workspace"]["id"]
    workspace_slug = session["workspace"]["slug"]
    pipeline = (
        await client.get(f"/api/crm/v1/workspaces/{workspace_id}/pipelines")
    ).json()[0]
    workflow = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/workflows",
        headers=csrf_headers(client),
        json={
            "name": "Lead follow-up",
            "trigger": "lead.created",
            "actions": [
                {"type": "create_task", "title": "Call new lead"},
                {"type": "add_tag", "tag": "form-lead"},
            ],
        },
    )
    assert workflow.status_code == 201, workflow.text
    simulation = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/workflows/{workflow.json()['id']}/simulate",
        headers=csrf_headers(client),
        json={},
    )
    assert simulation.status_code == 200
    assert simulation.json()["estimated_cost_cents"] == 0
    assert (
        await client.post(
            f"/api/crm/v1/workspaces/{workspace_id}/workflows/{workflow.json()['id']}/publish",
            headers={**csrf_headers(client), "Idempotency-Key": "publish-workflow-1"},
        )
    ).status_code == 200
    form = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/lead-forms",
        headers=csrf_headers(client),
        json={
            "name": "Demo request",
            "create_opportunity": True,
            "pipeline_id": pipeline["id"],
            "stage_id": pipeline["stages"][0]["id"],
            "fields": [{"name": "email", "required": True}],
        },
    )
    assert form.status_code == 201, form.text
    assert (
        await client.post(
            f"/api/crm/v1/workspaces/{workspace_id}/lead-forms/{form.json()['id']}/publish",
            headers={**csrf_headers(client), "Idempotency-Key": "publish-form-1"},
        )
    ).status_code == 200
    submission_headers = {"Idempotency-Key": "public-lead-1"}
    body = {
        "first_name": "Taylor",
        "last_name": "Lead",
        "email": "Taylor.Lead@example.com",
        "consents": {"email": True, "sms": False},
    }
    wrong_workspace = await client.post(
        f"/api/crm/v1/public/forms/not-this-workspace/{form.json()['slug']}/submissions",
        headers={"Idempotency-Key": "wrong-workspace-form"},
        json=body,
    )
    assert wrong_workspace.status_code == 404
    first = await client.post(
        f"/api/crm/v1/public/forms/{workspace_slug}/{form.json()['slug']}/submissions",
        headers=submission_headers,
        json=body,
    )
    assert first.status_code == 201, first.text
    replay = await client.post(
        f"/api/crm/v1/public/forms/{workspace_slug}/{form.json()['slug']}/submissions",
        headers=submission_headers,
        json=body,
    )
    assert replay.status_code == 201
    assert replay.json() == first.json()
    conflict = await client.post(
        f"/api/crm/v1/public/forms/{workspace_slug}/{form.json()['slug']}/submissions",
        headers=submission_headers,
        json={**body, "first_name": "Different"},
    )
    assert conflict.status_code == 409
    workflows = await client.get(
        f"/api/crm/v1/workspaces/{workspace_id}/workflows"
    )
    assert workflows.status_code == 200, workflows.text
    assert workflows.json()[0]["run_count"] == 1
    consent = await client.get(
        f"/api/crm/v1/workspaces/{workspace_id}/contacts/{first.json()['contact_id']}/consents"
    )
    assert {item["channel"]: item["status"] for item in consent.json()} == {
        "email": "opted_in",
        "sms": "opted_out",
    }
    async with SessionFactory() as db:
        assert int(await db.scalar(select(func.count(Contact.id))) or 0) == 1
        assert int(await db.scalar(select(func.count(LeadSubmission.id))) or 0) == 1
        assert int(await db.scalar(select(func.count(Task.id))) or 0) == 1
        contact = await db.get(Contact, first.json()["contact_id"])
        assert contact and "form-lead" in contact.tags


async def test_sandbox_message_respects_opt_out_and_is_idempotent(client):
    session = await signup(client, email="message-owner@example.com")
    workspace_id = session["workspace"]["id"]
    contact = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/contacts",
        headers=csrf_headers(client),
        json={"first_name": "Casey", "email": "casey@example.com"},
    )
    conversation = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/conversations",
        headers={**csrf_headers(client), "Idempotency-Key": "conversation-1"},
        json={"contact_id": contact.json()["id"], "channel": "email"},
    )
    assert conversation.status_code == 201
    consent_url = f"/api/crm/v1/workspaces/{workspace_id}/contacts/{contact.json()['id']}/consents"
    assert (
        await client.post(
            consent_url,
            headers=csrf_headers(client),
            json={"channel": "email", "status": "opted_out", "source": "contact_request"},
        )
    ).status_code == 201
    message_url = f"/api/crm/v1/workspaces/{workspace_id}/conversations/{conversation.json()['id']}/messages"
    blocked = await client.post(
        message_url,
        headers={**csrf_headers(client), "Idempotency-Key": "message-1"},
        json={"body": "Hello"},
    )
    assert blocked.status_code == 409
    assert (
        await client.post(
            consent_url,
            headers=csrf_headers(client),
            json={"channel": "email", "status": "opted_in", "source": "contact_request"},
        )
    ).status_code == 201
    sent = await client.post(
        message_url,
        headers={**csrf_headers(client), "Idempotency-Key": "message-1"},
        json={"body": "Hello"},
    )
    assert sent.status_code == 201, sent.text
    replay = await client.post(
        message_url,
        headers={**csrf_headers(client), "Idempotency-Key": "message-1"},
        json={"body": "Hello"},
    )
    assert replay.json()["id"] == sent.json()["id"]
    conflict = await client.post(
        message_url,
        headers={**csrf_headers(client), "Idempotency-Key": "message-1"},
        json={"body": "Different"},
    )
    assert conflict.status_code == 409
    async with SessionFactory() as db:
        event = await db.scalar(
            select(OutboxEvent).where(
                OutboxEvent.aggregate_id == sent.json()["id"],
                OutboxEvent.event_type == "sandbox.message.requested",
            )
        )
        assert event
        assert event.payload["provider_mode"] == "sandbox"
        assert event.payload["recipient"] == "casey@example.com"


async def test_public_booking_slots_are_collision_safe_and_idempotent(client):
    session = await signup(client, email="calendar-owner@example.com")
    workspace_id = session["workspace"]["id"]
    workspace_slug = session["workspace"]["slug"]
    target = date.today() + timedelta(days=1)
    day_name = target.strftime("%A").lower()
    calendar = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/calendars",
        headers={
            **csrf_headers(client),
            "Idempotency-Key": "demo-calendar-create",
        },
        json={
            "name": "Demo calendar",
            "timezone": "UTC",
            "duration_minutes": 30,
            "availability": {day_name: [{"start": "09:00", "end": "11:00"}]},
        },
    )
    assert calendar.status_code == 201, calendar.text
    slots = await client.get(
        f"/api/crm/v1/public/booking/{workspace_slug}/{calendar.json()['slug']}/slots",
        params={"date": target.isoformat()},
    )
    assert slots.status_code == 200, slots.text
    assert slots.json()["slots"]
    wrong_workspace = await client.get(
        f"/api/crm/v1/public/booking/not-this-workspace/{calendar.json()['slug']}/slots",
        params={"date": target.isoformat()},
    )
    assert wrong_workspace.status_code == 404
    booking_url = f"/api/crm/v1/public/booking/{workspace_slug}/{calendar.json()['slug']}/bookings"
    payload = {
        "start_at": slots.json()["slots"][0],
        "first_name": "Booker",
        "last_name": "One",
        "email": "booker@example.com",
        "timezone": "UTC",
    }
    first = await client.post(
        booking_url, headers={"Idempotency-Key": "booking-1"}, json=payload
    )
    assert first.status_code == 201, first.text
    replay = await client.post(
        booking_url, headers={"Idempotency-Key": "booking-1"}, json=payload
    )
    assert replay.json()["appointment_id"] == first.json()["appointment_id"]
    status_url = f"{booking_url}/{first.json()['appointment_id']}"
    booking_status = await client.get(
        status_url, headers={"Idempotency-Key": "booking-1"}
    )
    assert booking_status.status_code == 200, booking_status.text
    assert booking_status.json()["appointment_id"] == first.json()["appointment_id"]
    assert booking_status.json()["contact_id"] == first.json()["contact_id"]
    assert booking_status.json()["status"] == first.json()["status"]
    assert booking_status.json()["provider_sync_status"] == first.json()[
        "provider_sync_status"
    ]
    missing_status_key = await client.get(status_url)
    assert missing_status_key.status_code == 400
    wrong_status_key = await client.get(
        status_url, headers={"Idempotency-Key": "not-the-booking-key"}
    )
    assert wrong_status_key.status_code == 404
    assert wrong_status_key.json()["detail"] == "Booking status not found"
    conflict_replay = await client.post(
        booking_url,
        headers={"Idempotency-Key": "booking-1"},
        json={**payload, "email": "different-booker@example.com"},
    )
    assert conflict_replay.status_code == 409
    collision = await client.post(
        booking_url, headers={"Idempotency-Key": "booking-2"}, json=payload
    )
    assert collision.status_code == 409
    appointments = await client.get(
        f"/api/crm/v1/workspaces/{workspace_id}/appointments"
    )
    assert len(appointments.json()["items"]) == 1


async def test_booking_replay_uses_immutable_request_hash_for_existing_contact(client):
    session = await signup(client, email="booking-replay-owner@example.com")
    workspace_id = session["workspace"]["id"]
    workspace_slug = session["workspace"]["slug"]
    existing_contact = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/contacts",
        headers=csrf_headers(client),
        json={
            "first_name": "Existing",
            "last_name": "Contact",
            "email": "returning@example.com",
            "phone": "+15550000001",
        },
    )
    assert existing_contact.status_code == 201, existing_contact.text
    target = date.today() + timedelta(days=1)
    day_name = target.strftime("%A").lower()
    calendar = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/calendars",
        headers={
            **csrf_headers(client),
            "Idempotency-Key": "existing-contact-calendar",
        },
        json={
            "name": "Returning contact calendar",
            "timezone": "UTC",
            "duration_minutes": 30,
            "availability": {day_name: [{"start": "09:00", "end": "10:00"}]},
        },
    )
    assert calendar.status_code == 201, calendar.text
    slots = await client.get(
        f"/api/crm/v1/public/booking/{workspace_slug}/{calendar.json()['slug']}/slots",
        params={"date": target.isoformat()},
    )
    assert slots.status_code == 200, slots.text
    booking_url = f"/api/crm/v1/public/booking/{workspace_slug}/{calendar.json()['slug']}/bookings"
    payload = {
        "start_at": slots.json()["slots"][0],
        "first_name": "Booking",
        "last_name": "Guest",
        "email": "returning@example.com",
        "phone": "+15550000002",
        "timezone": "UTC",
    }
    headers = {"Idempotency-Key": "existing-contact-booking"}

    first = await client.post(booking_url, headers=headers, json=payload)
    replay = await client.post(booking_url, headers=headers, json=payload)
    changed = await client.post(
        booking_url,
        headers=headers,
        json={**payload, "first_name": "Changed"},
    )

    assert first.status_code == replay.status_code == 201
    assert replay.json()["appointment_id"] == first.json()["appointment_id"]
    assert changed.status_code == 409
    assert changed.json()["detail"] == "Idempotency-Key payload conflict"
    async with SessionFactory() as db:
        appointment = await db.get(Appointment, first.json()["appointment_id"])
        assert appointment is not None
        assert appointment.contact_id == existing_contact.json()["id"]
        assert appointment.booking_request_hash is not None
        assert len(appointment.booking_request_hash) == 64


async def test_public_form_writes_are_rate_limited_before_quota_abuse(client):
    session = await signup(client, email="rate-form-owner@example.com")
    workspace_id = session["workspace"]["id"]
    workspace_slug = session["workspace"]["slug"]
    form = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/lead-forms",
        headers=csrf_headers(client),
        json={"name": "Rate protected form", "fields": []},
    )
    assert form.status_code == 201, form.text
    assert (
        await client.post(
            f"/api/crm/v1/workspaces/{workspace_id}/lead-forms/{form.json()['id']}/publish",
            headers={**csrf_headers(client), "Idempotency-Key": "publish-rate-form"},
        )
    ).status_code == 200
    url = f"/api/crm/v1/public/forms/{workspace_slug}/{form.json()['slug']}/submissions"
    payload = {
        "first_name": "Rate",
        "last_name": "Protected",
        "email": "same-public-lead@example.com",
    }
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://testserver"
    ) as anonymous:
        for index in range(3):
            response = await anonymous.post(
                url,
                headers={"Idempotency-Key": f"rate-form-{index}"},
                json=payload,
            )
            assert response.status_code == 201, response.text
        blocked = await anonymous.post(
            url,
            headers={"Idempotency-Key": "rate-form-blocked"},
            json=payload,
        )
    assert blocked.status_code == 429
    assert blocked.headers["Retry-After"] == "3600"


async def test_public_booking_writes_are_rate_limited_before_slot_abuse(client):
    session = await signup(client, email="rate-booking-owner@example.com")
    workspace_id = session["workspace"]["id"]
    workspace_slug = session["workspace"]["slug"]
    target = date.today() + timedelta(days=1)
    calendar = await client.post(
        f"/api/crm/v1/workspaces/{workspace_id}/calendars",
        headers={
            **csrf_headers(client),
            "Idempotency-Key": "rate-calendar-create",
        },
        json={
            "name": "Rate protected calendar",
            "timezone": "UTC",
            "duration_minutes": 30,
            "availability": {
                target.strftime("%A").lower(): [{"start": "09:00", "end": "12:00"}]
            },
        },
    )
    assert calendar.status_code == 201, calendar.text
    slot_response = await client.get(
        f"/api/crm/v1/public/booking/{workspace_slug}/{calendar.json()['slug']}/slots",
        params={"date": target.isoformat()},
    )
    slots = slot_response.json()["slots"]
    assert len(slots) >= 4
    url = f"/api/crm/v1/public/booking/{workspace_slug}/{calendar.json()['slug']}/bookings"
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://testserver"
    ) as anonymous:
        for index in range(3):
            response = await anonymous.post(
                url,
                headers={"Idempotency-Key": f"rate-booking-{index}"},
                json={
                    "start_at": slots[index],
                    "first_name": "Rate",
                    "last_name": "Protected",
                    "email": "same-booker@example.com",
                    "timezone": "UTC",
                },
            )
            assert response.status_code == 201, response.text
        blocked = await anonymous.post(
            url,
            headers={"Idempotency-Key": "rate-booking-blocked"},
            json={
                "start_at": slots[3],
                "first_name": "Rate",
                "last_name": "Protected",
                "email": "same-booker@example.com",
                "timezone": "UTC",
            },
        )
    assert blocked.status_code == 429
    assert blocked.headers["Retry-After"] == "3600"
