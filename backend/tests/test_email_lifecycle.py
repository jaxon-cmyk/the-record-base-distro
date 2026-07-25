import asyncio
import importlib
import os
from types import SimpleNamespace
from unittest.mock import AsyncMock

from pymongo.errors import DuplicateKeyError


os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "test_db")
os.environ.setdefault("JWT_SECRET", "test-secret")

server = importlib.import_module("backend.server")


class FakeEmailEvents:
    def __init__(self):
        self.documents = {}

    async def insert_one(self, document):
        if document["_id"] in self.documents:
            raise DuplicateKeyError("duplicate")
        self.documents[document["_id"]] = dict(document)
        return SimpleNamespace(inserted_id=document["_id"])

    async def update_one(self, query, update):
        self.documents[query["_id"]].update(update.get("$set", {}))
        return SimpleNamespace(matched_count=1, modified_count=1)

    async def delete_one(self, query):
        self.documents.pop(query["_id"], None)
        return SimpleNamespace(deleted_count=1)


def test_email_preference_categories_default_on_and_respect_opt_out():
    assert server.user_allows_email_category({}, "release_updates") is True
    assert server.user_allows_email_category({"privacy_release_updates": False}, "release_updates") is False
    assert server.user_allows_email_category({"privacy_release_updates": False}, "release_updates", essential=True) is True


def test_lifecycle_email_html_escapes_customer_values():
    html = server.render_lifecycle_email_html(
        heading="Release <ready>",
        message="Audio & artwork checked",
        details=[("UPC", "<pending>")],
        action_url="https://therecordbase.com/music?x=1&y=2",
    )
    assert "Release &lt;ready&gt;" in html
    assert "Audio &amp; artwork checked" in html
    assert "&lt;pending&gt;" in html
    assert "x=1&amp;y=2" in html


def test_lifecycle_email_is_deduplicated(monkeypatch):
    events = FakeEmailEvents()
    send_email = AsyncMock(return_value={"sent": True, "provider": "test"})
    monkeypatch.setattr(server, "db", SimpleNamespace(email_delivery_events=events))
    monkeypatch.setattr(server, "send_notification_email", send_email)

    payload = {
        "event_key": "release_submitted:release-1:now",
        "recipient": {"email": "artist@example.com"},
        "subject": "Release received",
        "heading": "Release received",
        "message": "Your release is in review.",
        "category": "release_updates",
    }
    first = asyncio.run(server.send_lifecycle_email_once(**payload))
    second = asyncio.run(server.send_lifecycle_email_once(**payload))

    assert first["sent"] is True
    assert second == {"sent": False, "reason": "already_sent_or_processing"}
    assert send_email.await_count == 1


def test_privacy_preferences_include_lifecycle_categories():
    preferences = server.PrivacyPreferencesUpdate()
    assert preferences.release_updates is True
    assert preferences.payout_updates is True
    assert preferences.team_updates is True
    assert preferences.collaborator_updates is True
    assert preferences.onboarding_emails is True


def test_balance_credit_email_reports_new_balance_and_payout_progress(monkeypatch):
    send_email = AsyncMock(return_value={"sent": True, "provider": "test"})
    monkeypatch.setattr(server, "send_notification_email", send_email)

    result = asyncio.run(server.send_balance_credit_email(
        recipient={"email": "artist@example.com", "name": "Artist"},
        amount=2.5,
        new_balance=5.0,
        source="July royalties",
    ))

    assert result == {"sent": True, "provider": "test"}
    to_email, subject, html = send_email.await_args.args
    assert to_email == "artist@example.com"
    assert "$2.50 was added" in subject
    assert "+$2.50" in html
    assert "$5.00" in html
    assert "$2.00 away from the $7.00 payout minimum" in html


def test_release_date_risk_parser_accepts_date_and_iso_timestamp():
    assert server.parse_release_date_for_risk("2026-08-01").date().isoformat() == "2026-08-01"
    assert server.parse_release_date_for_risk("2026-08-01T12:30:00Z").date().isoformat() == "2026-08-01"
    assert server.parse_release_date_for_risk("not-a-date") is None
