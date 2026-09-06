import asyncio
import os
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

os.environ.setdefault('MONGO_URL', 'mongodb://127.0.0.1:27017')
os.environ.setdefault('DB_NAME', 'test_db')
os.environ.setdefault('JWT_SECRET', 'test-secret')
from backend import server


STAFF = {'_id': 'staff-1', 'email': 'agent@therecordbase.com', 'name': 'Alex Morgan', 'role': 'support_agent'}
MAILBOX = {'id': 'billing', 'address': 'billing@therecordbase.com', 'active': True, 'display_name': 'TRB Billing', 'sender_staff_ids': ['staff-1'], 'default_signature': 'Alex\nTRB Billing'}


def test_sender_options_only_include_active_allowed_mailboxes_with_send_access(monkeypatch):
    mailboxes = [MAILBOX, {**MAILBOX, 'address': 'private@therecordbase.com', 'sender_staff_ids': ['other']}, {**MAILBOX, 'address': 'unconfigured@therecordbase.com'}]
    cursor = SimpleNamespace(to_list=AsyncMock(return_value=mailboxes))
    collection = SimpleNamespace(find=lambda *args: SimpleNamespace(sort=lambda *args: cursor))
    monkeypatch.setattr(server, 'db', SimpleNamespace(staff_mailboxes=collection))
    monkeypatch.setattr(server, 'staff_mail_from_addresses', lambda: ['billing@therecordbase.com', 'private@therecordbase.com'])
    result = asyncio.run(server.get_ticket_sender_options(STAFF))
    assert [sender['address'] for sender in result] == ['billing@therecordbase.com']
    assert result[0]['signature'] == MAILBOX['default_signature']


@pytest.mark.parametrize('mailbox,allowed', [(None, True), ({**MAILBOX, 'sender_staff_ids': ['someone-else']}, True), (MAILBOX, False)])
def test_revoked_missing_or_unconfigured_sender_is_rejected(monkeypatch, mailbox, allowed):
    collection = SimpleNamespace(find_one=AsyncMock(return_value=mailbox))
    monkeypatch.setattr(server, 'db', SimpleNamespace(staff_mailboxes=collection))
    monkeypatch.setattr(server, 'staff_mail_from_addresses', lambda: [MAILBOX['address']] if allowed else [])
    with pytest.raises(server.HTTPException) as error:
        asyncio.run(server.resolve_ticket_sender(STAFF, MAILBOX['address']))
    assert error.value.status_code == 403
    assert collection.find_one.await_args.args[0]['active'] is True


def test_personal_mailbox_owner_can_send_without_a_separate_sender_grant(monkeypatch):
    mailbox = {**MAILBOX, 'mailbox_type': 'private', 'sender_staff_ids': [], 'owner_staff_ids': ['staff-1']}
    monkeypatch.setattr(server, 'db', SimpleNamespace(staff_mailboxes=SimpleNamespace(find_one=AsyncMock(return_value=mailbox))))
    monkeypatch.setattr(server, 'staff_mail_from_addresses', lambda: [MAILBOX['address']])
    assert asyncio.run(server.resolve_ticket_sender(STAFF, MAILBOX['address'])) == mailbox


def test_default_sender_keeps_older_clients_working_without_mailbox_lookup(monkeypatch):
    monkeypatch.setattr(server, 'db', SimpleNamespace())
    assert asyncio.run(server.resolve_ticket_sender(STAFF, None)) is None


def test_email_uses_selected_from_reply_to_headers_and_full_escaped_reply(monkeypatch):
    send = AsyncMock(return_value={'id': 'provider-1'})
    monkeypatch.setattr(server, 'send_notification_email', send)
    message = '<artist> ' + 'Long reply. ' * 100 + 'The final instruction.'
    headers = {'Message-ID': '<outbound@example.test>', 'In-Reply-To': '<original@example.test>'}
    result = asyncio.run(server.send_ticket_reply_email({'id': 't1', 'ticket_number': 1, 'subject': 'Question'}, 'artist@example.test', reply_message=message, from_email=MAILBOX['address'], from_name='TRB Billing', headers=headers))
    assert result == {'id': 'provider-1'}
    assert send.await_args.kwargs['from_email'] == 'TRB Billing <billing@therecordbase.com>'
    assert send.await_args.kwargs['reply_to_email'] == MAILBOX['address']
    assert send.await_args.kwargs['headers'] == headers
    assert '&lt;artist&gt;' in send.await_args.args[2]
    assert 'The final instruction.' in send.await_args.args[2]


def setup_reply(monkeypatch, user=STAFF, delivery={'id': 'sent-1'}):
    ticket = {'id': 'ticket-1', 'ticket_number': 42, 'subject': 'Question', 'user_id': 'artist-1', 'user_email': 'artist@example.test', 'inbound_message_ids': ['<original@example.test>']}
    ticket_messages = SimpleNamespace(insert_one=AsyncMock(), update_one=AsyncMock())
    mail_messages = SimpleNamespace(insert_one=AsyncMock(), update_one=AsyncMock())
    db = SimpleNamespace(tickets=SimpleNamespace(find_one=AsyncMock(return_value=ticket), update_one=AsyncMock()), ticket_messages=ticket_messages, staff_mail_messages=mail_messages, staff_mailboxes=SimpleNamespace(find_one=AsyncMock(return_value=MAILBOX)))
    monkeypatch.setattr(server, 'db', db)
    monkeypatch.setattr(server, 'get_current_user', AsyncMock(return_value=user))
    monkeypatch.setattr(server, 'require_non_viewer', lambda *args: None)
    monkeypatch.setattr(server, 'ensure_ticket_number', AsyncMock(side_effect=lambda value: value))
    monkeypatch.setattr(server, 'get_ticket_thread', AsyncMock(return_value=[]))
    monkeypatch.setattr(server, 'staff_mail_from_addresses', lambda: [MAILBOX['address']])
    monkeypatch.setattr(server, 'create_user_notification', AsyncMock())
    monkeypatch.setattr(server, 'ticket_delivery_message_id', AsyncMock(return_value='<transport@example.test>'))
    send = AsyncMock(return_value=delivery)
    monkeypatch.setattr(server, 'send_ticket_reply_email', send)
    return db, send


@pytest.mark.parametrize('delivery,status', [({'id': 'sent-1'}, 'accepted'), (None, 'failed')])
def test_staff_reply_records_identity_signature_threading_and_delivery(monkeypatch, delivery, status):
    db, send = setup_reply(monkeypatch, delivery=delivery)
    result = asyncio.run(server.reply_to_ticket('ticket-1', server.TicketReplyCreate(message='Here is the answer.', from_email=MAILBOX['address']), None))
    stored = db.ticket_messages.insert_one.await_args.args[0]
    assert stored['from_email'] == MAILBOX['address']
    assert stored['sender_name'] == 'TRB Billing'
    assert stored['message'].endswith(MAILBOX['default_signature'])
    assert send.await_args.kwargs['reply_message'] == stored['message']
    outbound = db.staff_mail_messages.insert_one.await_args.args[0]
    assert outbound['ticket_id'] == 'ticket-1'
    assert outbound['message_id'] == send.await_args.kwargs['headers']['Message-ID']
    assert send.await_args.kwargs['headers']['In-Reply-To'] == '<original@example.test>'
    assert result['reply_email_delivery'] == {'status': status, 'from_email': MAILBOX['address']}
    assert db.ticket_messages.insert_one.await_count == 1


def test_artist_cannot_choose_staff_from_address_before_message_is_saved(monkeypatch):
    db, send = setup_reply(monkeypatch, user={'_id': 'artist-1', 'role': 'artist'})
    with pytest.raises(server.HTTPException) as error:
        asyncio.run(server.reply_to_ticket('ticket-1', server.TicketReplyCreate(message='Hello', from_email=MAILBOX['address']), None))
    assert error.value.status_code == 403
    db.ticket_messages.insert_one.assert_not_awaited()
    send.assert_not_awaited()


def test_sender_permissions_are_rechecked_before_reply_is_saved(monkeypatch):
    db, send = setup_reply(monkeypatch)
    db.staff_mailboxes.find_one.return_value = {**MAILBOX, 'sender_staff_ids': []}
    with pytest.raises(server.HTTPException) as error:
        asyncio.run(server.reply_to_ticket('ticket-1', server.TicketReplyCreate(message='Hello', from_email=MAILBOX['address']), None))
    assert error.value.status_code == 403
    db.ticket_messages.insert_one.assert_not_awaited()
    send.assert_not_awaited()


def test_transport_message_id_is_retrieved_after_resend_acceptance(monkeypatch):
    monkeypatch.setattr(server.resend, 'api_key', 'test-key')
    monkeypatch.setattr(server.requests, 'get', lambda *args, **kwargs: SimpleNamespace(raise_for_status=lambda: None, json=lambda: {'message_id': '<transport@resend.test>'}))
    assert asyncio.run(server.ticket_delivery_message_id({'id': 'email-1'}, '<local@test>')) == '<transport@resend.test>'


def test_smtp_retains_the_outbound_message_id_without_resend_lookup(monkeypatch):
    assert asyncio.run(server.ticket_delivery_message_id({'sent': True, 'provider': 'smtp'}, '<local@test>')) == '<local@test>'
