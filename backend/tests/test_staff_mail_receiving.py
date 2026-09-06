import asyncio
import base64
import hashlib
import hmac
import json
import time
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from starlette.datastructures import Headers
from backend import server

SECRET = 'whsec_' + base64.b64encode(b'receiving-test-secret').decode()


def request(event=None, timestamp=None, valid=True):
    raw = json.dumps(event or {'type': 'email.received', 'data': {'email_id': 'incoming-1'}}).encode()
    stamp = str(timestamp or int(time.time()))
    signature = base64.b64encode(hmac.new(b'receiving-test-secret', b'event-1.' + stamp.encode() + b'.' + raw, hashlib.sha256).digest()).decode()
    return SimpleNamespace(body=AsyncMock(return_value=raw), headers=Headers({'svix-id': 'event-1', 'svix-timestamp': stamp, 'svix-signature': 'v1,' + (signature if valid else 'invalid')}))


def setup(monkeypatch, existing=None, duplicate=None):
    monkeypatch.setattr(server, 'RESEND_RECEIVING_WEBHOOK_SECRET', SECRET)
    mailbox = {'id': 'support', 'address': 'support@therecordbase.com', 'active': True, 'create_ticket': True}
    messages = SimpleNamespace(find_one=AsyncMock(side_effect=[duplicate, existing]), insert_one=AsyncMock(), update_one=AsyncMock())
    db = SimpleNamespace(staff_mail_messages=messages, staff_mailboxes=SimpleNamespace(find_one=AsyncMock(return_value=mailbox)), ticket_messages=SimpleNamespace(insert_one=AsyncMock()), tickets=SimpleNamespace(update_one=AsyncMock()))
    monkeypatch.setattr(server, 'db', db)
    monkeypatch.setattr(server, 'ensure_default_staff_mailboxes', AsyncMock())
    fetch = AsyncMock(return_value={'from': 'Artist <artist@example.com>', 'to': ['TRB Support <support@therecordbase.com>'], 'text': 'Here is my reply', 'message_id': '<incoming@example.com>', 'headers': {'In-Reply-To': '<outgoing@example.com>'}})
    monkeypatch.setattr(server, 'fetch_resend_received_email', fetch)
    monkeypatch.setattr(server, 'send_admin_alert_email', AsyncMock())
    monkeypatch.setattr(server, 'create_staff_mail_ticket', AsyncMock(return_value={'id': 'new-ticket'}))
    return db, fetch


def test_signed_reply_routes_to_original_ticket(monkeypatch):
    db, fetch = setup(monkeypatch, existing={'thread_id': 'thread-1', 'ticket_id': 'ticket-1'})
    result = asyncio.run(server.staff_mail_webhook(request()))
    fetch.assert_awaited_once_with('incoming-1')
    assert db.ticket_messages.insert_one.await_args.args[0]['ticket_id'] == 'ticket-1'
    assert db.ticket_messages.insert_one.await_args.args[0]['is_admin_reply'] is False
    assert db.tickets.update_one.await_args.args[1]['$set']['status'] == 'waiting_on_staff'
    assert db.staff_mailboxes.find_one.await_args.args[0]['address']['$in'] == ['support@therecordbase.com']
    assert result['ticket_id'] == 'ticket-1'
    server.create_staff_mail_ticket.assert_not_awaited()


def test_new_signed_email_uses_mailbox_ticket_routing(monkeypatch):
    _, _ = setup(monkeypatch)
    result = asyncio.run(server.staff_mail_webhook(request()))
    assert result['ticket_id'] == 'new-ticket'
    assert server.create_staff_mail_ticket.await_args.args[1]['text'] == 'Here is my reply'


@pytest.mark.parametrize('valid,stamp', [(False, None), (True, 100)])
def test_invalid_or_expired_signature_never_fetches_or_writes(monkeypatch, valid, stamp):
    db, fetch = setup(monkeypatch)
    with pytest.raises(server.HTTPException) as error:
        asyncio.run(server.staff_mail_webhook(request(valid=valid, timestamp=stamp)))
    assert error.value.status_code == 401
    fetch.assert_not_awaited()
    db.staff_mail_messages.insert_one.assert_not_awaited()


def test_duplicate_webhook_does_not_append_another_reply(monkeypatch):
    db, fetch = setup(monkeypatch, duplicate={'_id': 'existing'})
    assert asyncio.run(server.staff_mail_webhook(request()))['duplicate'] is True
    fetch.assert_not_awaited()
    db.ticket_messages.insert_one.assert_not_awaited()


def test_non_receiving_event_is_ignored(monkeypatch):
    _, fetch = setup(monkeypatch)
    assert asyncio.run(server.staff_mail_webhook(request({'type': 'email.delivered'})))['ignored'] is True
    fetch.assert_not_awaited()


def test_new_email_ticket_owner_uses_api_user_id_format(monkeypatch):
    owner_id = server.ObjectId('507f1f77bcf86cd799439011')
    db = SimpleNamespace(users=SimpleNamespace(find_one=AsyncMock(return_value={'_id': owner_id, 'name': 'Artist'})), tickets=SimpleNamespace(insert_one=AsyncMock()), ticket_messages=SimpleNamespace(insert_one=AsyncMock()), staff_mail_messages=SimpleNamespace(update_one=AsyncMock()))
    monkeypatch.setattr(server, 'db', db)
    monkeypatch.setattr(server, 'get_next_ticket_number', AsyncMock(return_value=42))
    ticket = asyncio.run(server.create_staff_mail_ticket({'id': 'support', 'address': 'support@therecordbase.com', 'create_ticket': True}, {'id': 'mail-1', 'from': 'artist@example.com', 'subject': 'Help', 'text': 'Hello', 'created_at': '2026-09-06T12:00:00Z'}))
    assert ticket['user_id'] == str(owner_id)


def test_receiving_uses_separate_read_key(monkeypatch):
    monkeypatch.setenv('RESEND_API_KEY', 'sending-test-key')
    monkeypatch.setenv('RESEND_RECEIVING_API_KEY', 'receiving-test-key')
    calls = []
    def get(url, **kwargs):
        calls.append((url, kwargs))
        return SimpleNamespace(raise_for_status=lambda: None, json=lambda: {'text': 'Received content'})
    monkeypatch.setattr(server.requests, 'get', get)
    assert asyncio.run(server.fetch_resend_received_email('email-1'))['text'] == 'Received content'
    assert calls[0][1]['headers']['Authorization'] == 'Bearer receiving-test-key'
