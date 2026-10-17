"""Account recovery through the real router, with isolated users and mail delivery."""
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, urlparse
from unittest.mock import AsyncMock

import pytest
from backend import distrogrid_api as dg
from backend.tests.test_distrogrid_end_to_end import harness


@pytest.fixture
def recovery(harness):
    h = harness
    h.db.distrogrid_users.rows[0]['password_hash'] = dg.hash_password('old-password-123')
    sender = AsyncMock(return_value={'id': 'isolated-email'})
    h.monkeypatch.setattr(dg, '_email_sender', sender)
    h.sender = sender
    return h


def request_link(h, **overrides):
    response = h.client.post('/api/distrogrid/auth/forgot-password', json={
        'email': 'artist@example.com', 'portal_slug': 'label',
        'hostname': 'distrogrid.therecordbase.com', **overrides,
    })
    assert response.status_code == 200, response.text
    return response


def token(h):
    link = h.sender.await_args.kwargs['text'].split('Reset password: ')[1]
    return parse_qs(urlparse(link).fragment)['token'][0]


def reset(h, raw_token, **overrides):
    return h.client.post('/api/distrogrid/auth/reset-password', json={
        'token': raw_token, 'password': 'new-password-123', 'portal_slug': 'label',
        'hostname': 'distrogrid.therecordbase.com', **overrides,
    })


def test_non_enumerating_and_tenant_bound_request(recovery):
    h = recovery
    responses = [request_link(h, email='missing@example.com'),
                 request_link(h, portal_slug='other'),
                 request_link(h, hostname='eviltherecordbase.com')]
    h.db.distrogrid_users.rows[0]['status'] = 'pending_approval'
    responses.append(request_link(h))
    h.db.distrogrid_users.rows[0]['status'] = 'active'
    responses.append(request_link(h))
    assert all(r.json() == responses[0].json() for r in responses)
    assert h.sender.await_count == 1


def test_reset_link_uses_trusted_domain_and_stores_only_digest(recovery):
    h = recovery
    h.db.distrogrid_tenants.rows[0].update(primary_domain='label.example.com', branding={'brand_name': 'Our Label'})
    request_link(h)
    raw = token(h)
    call = h.sender.await_args
    assert call.args[0] == 'artist@example.com'
    assert call.args[1] == 'Reset your Our Label password'
    assert 'https://label.example.com/reset-password#token=' in call.kwargs['text']
    stored = h.db.distrogrid_users.rows[0]['password_reset']
    assert stored['token_hash'] != raw
    expiry = datetime.fromisoformat(stored['expires_at'])
    assert timedelta(minutes=29) < expiry - datetime.now(timezone.utc) <= timedelta(minutes=30)
    assert raw not in repr(h.db.collections)
    assert 'password_reset' not in dg.json_safe(h.db.distrogrid_users.rows[0])
    assert 'password_reset_window' not in dg.json_safe(h.db.distrogrid_users.rows[0])


@pytest.mark.parametrize('role', ['artist', 'owner'])
def test_success_is_single_use_and_revokes_access_and_refresh(recovery, role):
    h = recovery
    h.artist['role'] = role
    h.db.distrogrid_users.rows[0]['role'] = role
    old_access = dg._token(h.artist, 'access', timedelta(hours=1))
    old_refresh = dg._token(h.artist, 'refresh', timedelta(days=1))
    request_link(h)
    raw = token(h)
    assert reset(h, raw).status_code == 200
    assert reset(h, raw).status_code == 400
    stored = h.db.distrogrid_users.rows[0]
    assert dg.verify_password('new-password-123', stored['password_hash'])
    assert not dg.verify_password('old-password-123', stored['password_hash'])
    assert stored['session_version'] == 1 and 'password_reset' not in stored
    assert h.client.get('/api/distrogrid/me', headers={'Authorization': f'Bearer {old_access}'}).status_code == 401
    h.client.cookies.set(dg.REFRESH_COOKIE, old_refresh)
    assert h.client.post('/api/distrogrid/auth/refresh').status_code == 401
    h.client.cookies.clear()
    login = h.client.post('/api/distrogrid/auth/login', json={'email': 'artist@example.com', 'password': 'new-password-123', 'audience': 'artist' if role == 'artist' else 'staff', 'portal_slug': 'label'})
    assert login.status_code == 200, login.text
    access = login.cookies.get(dg.ACCESS_COOKIE)
    assert h.client.get('/api/distrogrid/me', headers={'Authorization': f'Bearer {access}'}).status_code == 200


def test_expired_wrong_portal_and_inactive_tenant_cannot_reset(recovery):
    h = recovery
    request_link(h)
    raw = token(h)
    assert reset(h, raw, portal_slug='other').status_code == 400
    assert reset(h, raw, hostname='evil.example.com').status_code == 400
    h.db.distrogrid_tenants.rows[0]['status'] = 'suspended'
    assert reset(h, raw).status_code == 400
    h.db.distrogrid_tenants.rows[0]['status'] = 'active'
    h.db.distrogrid_users.rows[0]['password_reset']['expires_at'] = (datetime.now(timezone.utc)-timedelta(seconds=1)).isoformat()
    assert reset(h, raw).status_code == 400
    assert dg.verify_password('old-password-123', h.db.distrogrid_users.rows[0]['password_hash'])


def test_cooldown_and_hourly_limit_keep_existing_link(recovery):
    h = recovery
    request_link(h)
    first = token(h)
    request_link(h)
    assert h.sender.await_count == 1
    for expected in (2, 3):
        h.db.distrogrid_users.rows[0]['password_reset_window']['requested_at'] = (datetime.now(timezone.utc)-timedelta(seconds=61)).isoformat()
        request_link(h)
        assert h.sender.await_count == expected
    latest = token(h)
    h.db.distrogrid_users.rows[0]['password_reset_window']['requested_at'] = (datetime.now(timezone.utc)-timedelta(seconds=61)).isoformat()
    request_link(h)
    assert h.sender.await_count == 3
    assert reset(h, first).status_code == 400
    assert reset(h, latest).status_code == 200


def test_verified_tenant_sender_and_failure_are_non_enumerating(recovery):
    h = recovery
    h.db.distrogrid_tenants.rows[0]['email_identity'] = {'api_key_ciphertext': 'encrypted', 'from_email': 'hello@label.example.com', 'verification': {'status': 'verified', 'sending_enabled': True}}
    h.monkeypatch.setattr(dg, '_credential_decryptor', lambda _: 'isolated-mail-key')
    h.sender.side_effect = RuntimeError('Isolated provider unavailable')
    known = request_link(h)
    missing = request_link(h, email='missing@example.com')
    assert known.json() == missing.json()
    assert h.sender.await_args.kwargs['from_email'] == 'hello@label.example.com'
    assert h.sender.await_args.kwargs['resend_api_key'] == 'isolated-mail-key'
    audits = h.db.distrogrid_audit_events.rows
    assert audits[-1]['after']['email_sent'] is False


def test_password_utf8_byte_limit_and_missing_token(recovery):
    h = recovery
    request_link(h)
    assert reset(h, token(h), password='🎵'*30).status_code == 422
    assert reset(h, token(h), password='too-short').status_code == 422
    assert reset(h, 'not-a-token').status_code == 422
    assert reset(h, token(h)).status_code == 200
