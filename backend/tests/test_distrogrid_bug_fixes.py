import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from fastapi import HTTPException

from backend import distrogrid_api as dg


class FindOne:
    def __init__(self, row):
        self.row = row

    async def find_one(self, *_args, **_kwargs):
        return self.row


def test_approval_email_says_approved_for_decision_and_event_names(monkeypatch):
    tenant = {"id": "tenant-1", "company_name": "Northline", "portal_slug": "northline"}
    release = {"id": "release-1", "title": "Horizon", "distrogrid_submitter_id": "artist-1"}
    submitter = {"id": "artist-1", "email": "artist@example.com"}
    monkeypatch.setattr(dg, "db", SimpleNamespace(
        distrogrid_tenants=FindOne(tenant), releases=FindOne(release), distrogrid_users=FindOne(submitter),
    ))
    sent = AsyncMock(return_value=True)
    monkeypatch.setattr(dg, "send_tenant_transactional_email", sent)
    monkeypatch.setattr(dg, "audit", AsyncMock())
    for event in ("approve", "approved"):
        sent.reset_mock()
        asyncio.run(dg.notify_release_lifecycle("tenant-1", "release-1", event, "2026-12-16T00:00:00+00:00"))
        subject = sent.await_args.kwargs["subject"]
        assert subject == "Horizon was approved"
        assert "not approved" not in subject


def test_statement_and_fan_csv_exports_neutralize_formulas():
    row = dg.csv_safe_row(["=HYPERLINK(\"x\")", "+1", "Plain", None, 0, "-cmd"])
    assert row == ["'=HYPERLINK(\"x\")", "'+1", "Plain", "", 0, "'-cmd"]


def test_stripe_event_is_retried_when_processing_fails(monkeypatch):
    events = {}

    class Events:
        async def insert_one(self, doc):
            if doc["_id"] in events:
                raise dg.DuplicateKeyError("dup")
            events[doc["_id"]] = doc

        async def delete_one(self, query):
            events.pop(query["_id"], None)

    monkeypatch.setattr(dg, "db", SimpleNamespace(distrogrid_stripe_events=Events()))
    monkeypatch.setattr(dg, "_stripe_webhook_secret", AsyncMock(return_value="whsec_test"))
    event = {"id": "evt_1", "type": "invoice.paid", "data": {"object": {}}}
    monkeypatch.setattr(dg.stripe.Webhook, "construct_event", lambda *_args: event)
    monkeypatch.setattr(dg, "_apply_stripe_event", AsyncMock(side_effect=HTTPException(502, "Stripe down")))
    request = SimpleNamespace(body=AsyncMock(return_value=b"{}"), headers={"stripe-signature": "sig"})
    with pytest.raises(HTTPException):
        asyncio.run(dg.distrogrid_stripe_webhook(request))
    assert "evt_1" not in events  # Stripe's retry will be processed, not ignored as a duplicate.


def test_bulk_plan_rejects_upc_shared_by_two_releases(monkeypatch):
    class Cursor:
        def __init__(self, rows): self.rows = rows
        async def to_list(self, _): return self.rows

    class Collection:
        def find(self, *_args, **_kwargs): return Cursor([])
        async def find_one(self, *_args, **_kwargs): return None

    monkeypatch.setattr(dg, "db", SimpleNamespace(
        distrogrid_users=Collection(), releases=Collection(), distrogrid_tenants=Collection(),
        distrogrid_portal_release_usage=Collection(),
    ))
    header = "release_title,release_artist,release_date,genre,upc,artwork_file,track_title,audio_file,songwriters\n"
    sheet = header + (
        "One,June,2027-03-06,Pop,123456789012,one.jpg,Song A,a.wav,June\n"
        "Two,June,2027-03-06,Pop,123456789012,two.jpg,Song B,b.wav,June\n"
    )
    plan = asyncio.run(dg.build_bulk_plan("tenant-1", sheet.encode()))
    assert all(any("more than one release" in error for error in release["errors"]) for release in plan["releases"])


def test_new_passwords_cannot_exceed_bcrypt_limit():
    base = {"portal_slug": "northline", "name": "June Park", "email": "june@example.com"}
    assert dg.PublicArtistSignup(**base, password="a" * 72).password == "a" * 72
    for too_long in ("a" * 73, "é" * 37):  # 73 chars, and 74 UTF-8 bytes
        with pytest.raises(dg.ValidationError):
            dg.PublicArtistSignup(**base, password=too_long)
    with pytest.raises(dg.ValidationError):
        dg.TenantInvitationAccept(token="t" * 32, password="a" * 80)
    # Sign-in still accepts longer passwords chosen before this limit existed.
    assert dg.LoginRequest(email="june@example.com", password="a" * 100).password
