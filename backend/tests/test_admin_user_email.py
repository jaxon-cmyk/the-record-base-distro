import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from backend import server

USER_ID = '507f1f77bcf86cd799439011'
TARGET = {'email': 'artist@example.com', 'name': 'Artist'}
ADMIN = {'_id': 'staff-1', 'role': 'owner'}
MAILBOX = {'id': 'billing', 'address': 'billing@example.com', 'display_name': 'TRB Billing', 'default_signature': 'Billing team'}


def setup(monkeypatch, delivery=None):
    users = SimpleNamespace(find_one=AsyncMock(return_value=TARGET))
    messages = SimpleNamespace(insert_one=AsyncMock(), update_one=AsyncMock(), find_one=AsyncMock())
    monkeypatch.setattr(server, 'db', SimpleNamespace(users=users, staff_mail_messages=messages))
    monkeypatch.setattr(server, 'get_current_user', AsyncMock(return_value=ADMIN))
    monkeypatch.setattr(server, 'has_admin_panel_access', lambda *args: True)
    monkeypatch.setattr(server, 'resolve_ticket_sender', AsyncMock(return_value=MAILBOX))
    send = AsyncMock(return_value=delivery)
    monkeypatch.setattr(server, 'send_notification_email', send)
    monkeypatch.setattr(server, 'ticket_delivery_message_id', AsyncMock(return_value='<actual@example.com>'))
    return messages, send


def payload(**changes):
    return server.AdminUserEmailCreate(**{'subject': 'Account update', 'message': '<Hello>\nYour update',
        'recipient_email': TARGET['email'], 'from_email': MAILBOX['address'], 'request_id': 'test-request-123456', **changes})


def test_send_binds_recipient_and_records_sender_signature_and_transport(monkeypatch):
    messages, send = setup(monkeypatch, {'id': 'provider-id'})
    result = asyncio.run(server.send_user_email(USER_ID, payload(), None))
    assert result['status'] == 'accepted'
    assert send.await_args.args[0] == TARGET['email']
    assert '&lt;Hello&gt;' in send.await_args.args[2]
    assert 'Billing team' in send.await_args.args[2]
    assert send.await_args.kwargs['from_email'] == 'TRB Billing <billing@example.com>'
    assert send.await_args.kwargs['reply_to_email'] == MAILBOX['address']
    record = messages.insert_one.await_args.args[0]
    assert record['actor_id'] == 'staff-1'
    assert record['user_id'] == USER_ID
    assert messages.update_one.await_args.args[1]['$addToSet']['message_ids'] == '<actual@example.com>'


@pytest.mark.parametrize('case,expected', [('access',403),('missing',404),('changed',409),('subject',400),('sender',403),('invalid_id',400)])
def test_invalid_or_unauthorized_send_never_reserves_or_sends(monkeypatch, case, expected):
    messages, send = setup(monkeypatch)
    values = {}
    if case == 'access': monkeypatch.setattr(server, 'has_admin_panel_access', lambda *args: False)
    if case == 'missing': server.db.users.find_one.return_value = None
    if case == 'changed': values['recipient_email'] = 'someoneelse@example.com'
    if case == 'subject': values['subject'] = 'bad\r\nheader'
    if case == 'sender': server.resolve_ticket_sender.side_effect = server.HTTPException(403, 'Denied')
    with pytest.raises(server.HTTPException) as error:
        asyncio.run(server.send_user_email('invalid' if case == 'invalid_id' else USER_ID, payload(**values), None))
    assert error.value.status_code == expected
    messages.insert_one.assert_not_awaited()
    send.assert_not_awaited()


@pytest.mark.parametrize('status', ['accepted', 'sending', 'failed'])
def test_duplicate_attempt_does_not_send_again(monkeypatch, status):
    messages, send = setup(monkeypatch)
    messages.insert_one.side_effect = server.DuplicateKeyError('duplicate')
    messages.find_one.return_value = {'email_delivery_status': status, 'from': MAILBOX['address'], 'to': [TARGET['email']]}
    if status == 'accepted':
        assert asyncio.run(server.send_user_email(USER_ID, payload(), None))['status'] == status
    else:
        with pytest.raises(server.HTTPException) as error:
            asyncio.run(server.send_user_email(USER_ID, payload(), None))
        assert error.value.status_code == 409
    send.assert_not_awaited()


def test_provider_failure_recorded_and_not_reported_as_sent(monkeypatch):
    messages, _ = setup(monkeypatch)
    with pytest.raises(server.HTTPException) as error:
        asyncio.run(server.send_user_email(USER_ID, payload(), None))
    assert error.value.status_code == 502
    assert messages.update_one.await_args.args[1]['$set']['email_delivery_status'] == 'failed'


def test_individual_email_default_is_support(monkeypatch):
    _, send = setup(monkeypatch, {'id': 'provider-id'})
    server.resolve_ticket_sender.return_value = None
    result = asyncio.run(server.send_user_email(USER_ID, payload(from_email=None), None))
    assert result['from_email'] == 'support@therecordbase.com'
    assert send.await_args.kwargs['reply_to_email'] == 'support@therecordbase.com'
    assert 'support@therecordbase.com' in send.await_args.kwargs['from_email']


def test_individual_email_uses_chosen_display_name(monkeypatch):
    messages, send = setup(monkeypatch, {'id': 'provider-id'})
    asyncio.run(server.send_user_email(USER_ID, payload(from_name='Jaxon at TRB'), None))
    assert send.await_args.kwargs['from_email'] == 'Jaxon at TRB <billing@example.com>'
    assert messages.insert_one.await_args.args[0]['from_name'] == 'Jaxon at TRB'
