"""Completion notifications: durable history, retry, and transport deduplication."""
import asyncio
import copy
from datetime import timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from pymongo.errors import DuplicateKeyError

from backend.tests.test_toolost_live_edits import server, workflow, progress


class EmailEvents:
    def __init__(self):
        self.documents = {}
        self.reserve_error = False
        self.ack_error = False

    async def insert_one(self, doc):
        if self.reserve_error:
            raise RuntimeError("reservation database unavailable")
        if doc["_id"] in self.documents:
            raise DuplicateKeyError("reserved")
        self.documents[doc["_id"]] = copy.deepcopy(doc)

    async def find_one(self, query):
        return self.documents.get(query["_id"])

    async def update_one(self, query, update):
        if self.ack_error:
            raise RuntimeError("ack database unavailable")
        self.documents[query["_id"]].update(update["$set"])

    async def delete_one(self, query):
        self.documents.pop(query["_id"], None)


@pytest.fixture
def notifications(workflow, monkeypatch):
    events = EmailEvents()
    transport = AsyncMock(return_value={"id": "mail-1"})
    monkeypatch.setattr(server, "db", SimpleNamespace(
        releases=workflow.collection, email_delivery_events=events,
    ))
    owner = {"email": "artist@example.com", "name": "Artist <name>", "privacy_release_updates": False}
    monkeypatch.setattr(server, "get_release_owner", AsyncMock(return_value=owner))
    monkeypatch.setattr(server, "send_notification_email", transport)
    original_update = workflow.collection.update_one

    async def update(query, values, array_filters=None):
        if array_filters:
            key = array_filters[0]["notice.email_event_key"]
            for event in workflow.collection.doc.get("provider_edit_history", []):
                if event.get("email_event_key") == key:
                    for field, value in values["$set"].items():
                        event[field.rsplit(".", 1)[-1]] = value
            return SimpleNamespace(matched_count=1)
        return await original_update(query, values)

    monkeypatch.setattr(workflow.collection, "update_one", update)
    return SimpleNamespace(workflow=workflow, events=events, transport=transport)


def completed(notifications):
    progress(notifications.workflow)
    return progress(notifications.workflow, "completed")


def retry(notifications):
    for event in notifications.workflow.collection.doc["provider_edit_history"]:
        if event.get("email_retry_at"):
            event["email_retry_at"] = (server.utc_now() - timedelta(minutes=1)).isoformat()
    asyncio.run(server.send_provider_edit_completion_emails(notifications.workflow.collection.doc))


def test_completion_sends_to_owner_only_after_saved_confirmation(notifications):
    progress(notifications.workflow)
    notifications.transport.assert_not_awaited()
    progress(notifications.workflow, "completed")
    notifications.transport.assert_awaited_once()
    recipient, subject, html = notifications.transport.await_args.args
    assert recipient == "artist@example.com"
    assert "Corrected" in subject
    assert "fulfilled" in html and "Individual stores" in html
    assert "/music/live-release/command-center" in html
    assert "Artist &lt;name&gt;" in html
    assert "Too Lost" not in html and "confirmation #123" not in html
    event = notifications.workflow.collection.doc["provider_edit_history"][-1]
    assert event["email_status"] == "sent"
    assert event["email_sent_at"]
    retry(notifications)
    assert notifications.transport.await_count == 1


def test_failed_mail_is_durable_and_retried(notifications):
    notifications.transport.return_value = None
    completed(notifications)
    event = notifications.workflow.collection.doc["provider_edit_history"][-1]
    assert notifications.workflow.collection.doc["provider_edit_status"] == "completed"
    assert event["email_status"] == "failed"
    assert event["email_retry_at"]
    key = event["email_event_key"]
    notifications.transport.return_value = {"id": "retry-success"}
    retry(notifications)
    assert event["email_status"] == "sent" and event["email_event_key"] == key
    assert notifications.transport.await_count == 2
    retry(notifications)
    assert notifications.transport.await_count == 2


def test_database_reservation_failure_never_sends_untracked_mail(notifications):
    notifications.events.reserve_error = True
    completed(notifications)
    notifications.transport.assert_not_awaited()
    assert notifications.workflow.collection.doc["provider_edit_history"][-1]["email_result"] == "reservation_unavailable"
    notifications.events.reserve_error = False
    retry(notifications)
    notifications.transport.assert_awaited_once()


def test_crash_after_send_before_history_update_uses_sent_reservation(notifications):
    completed(notifications)
    event = notifications.workflow.collection.doc["provider_edit_history"][-1]
    event["email_status"] = "pending"
    event.pop("email_retry_at", None)
    retry(notifications)
    assert event["email_status"] == "sent"
    assert notifications.transport.await_count == 1


def test_ambiguous_send_ack_failure_stays_reserved_without_duplicate(notifications):
    notifications.events.ack_error = True
    completed(notifications)
    notifications.events.ack_error = False
    retry(notifications)
    assert notifications.transport.await_count == 1
    event = notifications.workflow.collection.doc["provider_edit_history"][-1]
    assert event["email_status"] == "failed"
    assert event["email_result"] == "already_sent_or_processing"


def test_rejected_completion_and_stale_completion_never_email(notifications):
    with pytest.raises(server.HTTPException):
        progress(notifications.workflow, "completed")
    progress(notifications.workflow)
    notifications.workflow.remote["tracks"][0]["id"] = 999
    with pytest.raises(server.HTTPException):
        progress(notifications.workflow, "completed")
    notifications.transport.assert_not_awaited()
    assert not any(event.get("email_event_key") for event in notifications.workflow.collection.doc["provider_edit_history"])


def test_database_race_cannot_send_completion_email(notifications, monkeypatch):
    progress(notifications.workflow)
    monkeypatch.setattr(notifications.workflow.collection, "update_one", AsyncMock(return_value=SimpleNamespace(matched_count=0)))
    with pytest.raises(server.HTTPException):
        progress(notifications.workflow, "completed")
    notifications.transport.assert_not_awaited()


def test_concurrent_workers_send_once(notifications):
    completed(notifications)
    event = notifications.workflow.collection.doc["provider_edit_history"][-1]
    # Simulate a committed pending notice with no transport attempt yet.
    notifications.events.documents.clear()
    notifications.transport.reset_mock()
    event["email_status"] = "pending"
    event.pop("email_retry_at", None)

    async def run():
        await asyncio.gather(*[
            server.send_provider_edit_completion_emails(copy.deepcopy(notifications.workflow.collection.doc))
            for _ in range(3)
        ])
    asyncio.run(run())
    notifications.transport.assert_awaited_once()


def test_each_edit_cycle_keeps_its_own_notice_and_legacy_events_do_not_send(notifications):
    completed(notifications)
    event = notifications.workflow.collection.doc["provider_edit_history"][-1]
    second = {**event, "email_event_key": "second-edit-cycle", "email_status": "pending", "email_retry_at": None}
    notifications.workflow.collection.doc["provider_edit_history"].extend([
        {"status": "completed", "at": "legacy"}, second,
    ])
    retry(notifications)
    assert notifications.transport.await_count == 2
    assert second["email_status"] == "sent"


def test_worker_fetches_only_explicit_queued_completion_events(notifications, monkeypatch):
    completed(notifications)
    notices = AsyncMock()
    cursor = SimpleNamespace(to_list=AsyncMock(return_value=[notifications.workflow.collection.doc]))
    # find/limit are synchronous Motor cursor methods.
    from unittest.mock import Mock
    cursor.limit = Mock(return_value=cursor)
    find = Mock(return_value=cursor)
    monkeypatch.setattr(notifications.workflow.collection, "find", find, raising=False)
    monkeypatch.setattr(server, "send_provider_edit_completion_emails", notices)
    asyncio.run(server.process_provider_edit_completion_emails())
    query = find.call_args.args[0]["provider_edit_history"]["$elemMatch"]
    assert query["status"] == "completed"
    assert query["email_event_key"] == {"$exists": True}
    assert query["email_status"] == {"$in": ["pending", "failed"]}
    cursor.limit.assert_called_once_with(25)
    notices.assert_awaited_once()
