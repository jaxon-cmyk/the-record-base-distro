import asyncio
import importlib
import os
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from fastapi import HTTPException


os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "test_db")
os.environ.setdefault("JWT_SECRET", "test-secret")

server = importlib.import_module("backend.server")


class FakeFreelanceInquiries:
    def __init__(self, recent_count=0):
        self.recent_count = recent_count
        self.inserted = []
        self.last_count_query = None

    async def count_documents(self, query):
        self.last_count_query = query
        return self.recent_count

    async def insert_one(self, document):
        self.inserted.append(dict(document))
        return SimpleNamespace(inserted_id="mongo-id")


def test_freelance_inquiry_is_available_during_site_maintenance():
    assert "/api/public/freelance/inquiries" in server.MAINTENANCE_ALLOWED_API_PATHS


@pytest.mark.parametrize(
    "service_key",
    [
        "boone_production",
        "boone_mastering",
        "boone_cover_art",
        "boone_feature",
        "jaxon_dolby_atmos",
        "jaxon_feature",
        "jaxon_company_ad",
        "jaxon_brand_deal",
    ],
)
def test_freelance_team_service_is_supported(service_key):
    assert service_key in server.FREELANCE_SERVICE_LABELS


def build_payload(**overrides):
    data = {
        "name": "Artist Name",
        "email": "Artist@Example.com",
        "project_title": "New single",
        "service": "stereo_mix_master",
        "target_deadline": "2026-09-01",
        "demo_url": "https://example.com/private-demo",
        "budget": "$250-$500",
        "project_notes": "The vocal needs more clarity and the chorus should feel wider.",
        "rights_confirmed": True,
    }
    data.update(overrides)
    return server.FreelanceInquiryCreate(**data)


def build_request():
    return SimpleNamespace(
        headers={"x-forwarded-for": "203.0.113.10"},
        client=SimpleNamespace(host="127.0.0.1"),
    )


def test_freelance_inquiry_isolated_storage_and_email(monkeypatch):
    collection = FakeFreelanceInquiries()
    email_sender = AsyncMock(return_value={"sent": True})
    monkeypatch.setattr(server.db, "freelance_inquiries", collection, raising=False)
    monkeypatch.setattr(server, "send_notification_email", email_sender)
    monkeypatch.setenv("FREELANCE_INQUIRY_EMAIL", "projects@example.com")

    result = asyncio.run(server.create_freelance_inquiry(build_payload(), build_request()))

    assert result["inquiry_id"]
    assert len(collection.inserted) == 1
    stored = collection.inserted[0]
    assert stored["email"] == "artist@example.com"
    assert stored["service_label"] == "Stereo mixing and mastering"
    assert stored["source"] == "freelance_landing_page"
    assert "ip_address" not in stored
    assert len(stored["ip_hash"]) == 64
    email_sender.assert_awaited_once()
    assert email_sender.await_args.args[0] == "projects@example.com"
    assert email_sender.await_args.kwargs["reply_to_email"] == "artist@example.com"
    assert email_sender.await_args.kwargs["include_standard_footer"] is False


def test_freelance_inquiry_honeypot_is_a_noop(monkeypatch):
    collection = FakeFreelanceInquiries()
    email_sender = AsyncMock()
    monkeypatch.setattr(server.db, "freelance_inquiries", collection, raising=False)
    monkeypatch.setattr(server, "send_notification_email", email_sender)

    result = asyncio.run(
        server.create_freelance_inquiry(
            build_payload(company_website="https://spam.example"),
            build_request(),
        )
    )

    assert "received" in result["message"].lower()
    assert collection.inserted == []
    email_sender.assert_not_awaited()


def test_freelance_inquiry_without_project_link_does_not_require_rights_confirmation(monkeypatch):
    collection = FakeFreelanceInquiries()
    email_sender = AsyncMock(return_value={"sent": True})
    monkeypatch.setattr(server.db, "freelance_inquiries", collection, raising=False)
    monkeypatch.setattr(server, "send_notification_email", email_sender)

    result = asyncio.run(
        server.create_freelance_inquiry(
            build_payload(demo_url=None, rights_confirmed=False),
            build_request(),
        )
    )

    assert result["inquiry_id"]
    assert collection.inserted[0]["demo_url"] is None
    email_sender.assert_awaited_once()


@pytest.mark.parametrize(
    ("overrides", "detail"),
    [
        ({"service": "unsupported"}, "Choose a supported service"),
        ({"rights_confirmed": False}, "Confirm that you have permission"),
        ({"demo_url": "not-a-url"}, "complete http or https URL"),
    ],
)
def test_freelance_inquiry_rejects_invalid_project_details(monkeypatch, overrides, detail):
    collection = FakeFreelanceInquiries()
    monkeypatch.setattr(server.db, "freelance_inquiries", collection, raising=False)

    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(server.create_freelance_inquiry(build_payload(**overrides), build_request()))

    assert detail in exc_info.value.detail
    assert collection.inserted == []


def test_freelance_inquiry_rate_limit(monkeypatch):
    collection = FakeFreelanceInquiries(recent_count=5)
    monkeypatch.setattr(server.db, "freelance_inquiries", collection, raising=False)

    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(server.create_freelance_inquiry(build_payload(), build_request()))

    assert exc_info.value.status_code == 429
    assert collection.inserted == []
