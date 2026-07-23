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
        "jaxon_dolby_atmos",
        "jaxon_feature",
        "jaxon_company_ad",
        "jaxon_brand_deal",
    ],
)
def test_freelance_jaxon_service_is_supported(service_key):
    assert service_key in server.FREELANCE_SERVICE_LABELS


def build_payload(**overrides):
    data = {
        "name": "Artist Name",
        "email": "Artist@Example.com",
        "project_title": "New single",
        "service": "jaxon_dolby_atmos",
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

    result = asyncio.run(server.create_freelance_inquiry(build_payload(), build_request()))

    assert result["inquiry_id"]
    assert len(collection.inserted) == 1
    stored = collection.inserted[0]
    assert stored["email"] == "artist@example.com"
    assert stored["service_label"] == "Jaxon West Creative - Dolby Atmos mix and master"
    assert stored["source"] == "freelance_landing_page"
    assert "ip_address" not in stored
    assert len(stored["ip_hash"]) == 64
    email_sender.assert_awaited_once()
    assert email_sender.await_args.args[0] == "jaxon@jaxonwestmusic.com"
    assert email_sender.await_args.kwargs["reply_to_email"] == "artist@example.com"
    assert email_sender.await_args.kwargs["include_standard_footer"] is False
    assert email_sender.await_args.kwargs["from_email"] == "freelance@therecordbase.com"


def test_notification_email_uses_custom_from_address_with_smtp(monkeypatch):
    sent_messages = []

    class FakeSMTP:
        def __init__(self, host, port, timeout):
            assert (host, port, timeout) == ("smtp.example.com", 587, 30)

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, traceback):
            return False

        def starttls(self):
            return None

        def login(self, username, password):
            assert (username, password) == ("smtp-user", "smtp-password")

        def send_message(self, message):
            sent_messages.append(message)

    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")
    monkeypatch.setenv("SMTP_USERNAME", "smtp-user")
    monkeypatch.setenv("SMTP_PASSWORD", "smtp-password")
    monkeypatch.setattr(server.smtplib, "SMTP", FakeSMTP)

    result = asyncio.run(server.send_notification_email(
        "jaxon@jaxonwestmusic.com",
        "New inquiry",
        "<p>Project details</p>",
        reply_to_email="artist@example.com",
        from_email="freelance@therecordbase.com",
    ))

    assert result == {"sent": True, "provider": "smtp"}
    assert len(sent_messages) == 1
    assert sent_messages[0]["From"] == "freelance@therecordbase.com"
    assert sent_messages[0]["To"] == "jaxon@jaxonwestmusic.com"
    assert sent_messages[0]["Reply-To"] == "artist@example.com"


def test_notification_email_uses_custom_from_address_with_resend(monkeypatch):
    sent_params = []

    def fake_resend_send(params):
        sent_params.append(dict(params))
        return {"id": "email-id"}

    monkeypatch.delenv("SMTP_HOST", raising=False)
    monkeypatch.delenv("SMTP_USERNAME", raising=False)
    monkeypatch.delenv("SMTP_PASSWORD", raising=False)
    monkeypatch.setattr(server.resend, "api_key", "test-key")
    monkeypatch.setattr(server.resend.Emails, "send", fake_resend_send)

    result = asyncio.run(server.send_notification_email(
        "jaxon@jaxonwestmusic.com",
        "New inquiry",
        "<p>Project details</p>",
        reply_to_email="artist@example.com",
        from_email="freelance@therecordbase.com",
    ))

    assert result == {"id": "email-id"}
    assert sent_params == [{
        "from": "freelance@therecordbase.com",
        "to": ["jaxon@jaxonwestmusic.com"],
        "subject": "New inquiry",
        "html": server.wrap_email_html("<p>Project details</p>"),
        "reply_to": "artist@example.com",
    }]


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
