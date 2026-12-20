"""Moderation regressions against real handlers with an isolated in-memory database."""
import asyncio
from copy import deepcopy
from datetime import datetime, timedelta, timezone
import os
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from bson import ObjectId
from fastapi import HTTPException
from starlette.requests import Request

os.environ.setdefault('MONGO_URL', 'mongodb://127.0.0.1:27017')
os.environ.setdefault('DB_NAME', 'moderation_test')
os.environ.setdefault('JWT_SECRET', 'local-moderation-verification-only')
from backend import server
from backend.account_moderation import enforce_account_ip, moderation_request_ip, normalize_moderation_ip


def matches(doc, query):
    for key, value in query.items():
        if key == '$or':
            if not any(matches(doc, part) for part in value):
                return False
        elif isinstance(value, dict):
            for op, operand in value.items():
                current = doc.get(key)
                if op == '$ne' and current == operand:
                    return False
                if op == '$nin' and current in operand:
                    return False
        elif doc.get(key) != value:
            return False
    return True


class Collection:
    def __init__(self, docs=()):
        self.docs = deepcopy(list(docs))

    async def find_one(self, query, projection=None):
        return next((deepcopy(d) for d in self.docs if matches(d, query)), None)

    async def update_one(self, query, update, upsert=False):
        doc = next((d for d in self.docs if matches(d, query)), None)
        count = int(doc is not None)
        if doc is None and upsert:
            doc = {'_id': query['_id']}
            self.docs.append(doc)
        if doc is not None:
            doc.update(deepcopy(update.get('$set', {})))
            for key, value in update.get('$inc', {}).items():
                doc[key] = doc.get(key, 0) + value
            for key, value in update.get('$push', {}).items():
                doc[key] = (doc.get(key, []) + deepcopy(value['$each']))[value['$slice']:]
        return SimpleNamespace(matched_count=count)


def request(ip='9.9.9.9', headers=()):
    return Request({'type': 'http', 'client': (ip, 1234), 'headers': list(headers)})


@pytest.fixture
def setup(monkeypatch):
    user = {'_id': ObjectId(), 'name': 'Artist', 'email': 'artist@example.com', 'role': 'artist'}
    admin = {'_id': ObjectId(), 'role': 'owner'}
    db = SimpleNamespace(users=Collection([user, admin]), moderation_ip_bans=Collection(),
                         auth_sessions=Collection(), login_attempts=SimpleNamespace(find_one=AsyncMock(return_value=None), delete_one=AsyncMock()))
    monkeypatch.setattr(server, 'db', db)
    monkeypatch.setattr(server, 'create_user_notification', AsyncMock(return_value={'id': 'notice'}))
    return user, admin, db


def call(coroutine):
    return asyncio.run(coroutine)


def authenticate(monkeypatch, admin):
    monkeypatch.setattr(server, 'get_current_user', AsyncMock(return_value=admin))


def apply(user, action, **extra):
    return call(server.moderate_account(str(user['_id']), server.ModerationActionRequest(action=action, reason='Policy review', **extra), request()))


def test_trusted_address_and_normalization():
    assert moderation_request_ip(request('8.8.8.8', [(b'x-forwarded-for', b'1.1.1.1')])) == '8.8.8.8'
    assert normalize_moderation_ip('::ffff:8.8.8.8') == '8.8.8.8'
    assert normalize_moderation_ip('2606:4700:4700:0:0:0:0:1111') == '2606:4700:4700::1111'
    for value in ['127.0.0.1', '10.0.0.1', '::1', 'unknown', '', '224.0.0.1', '8.8.8.8/24']:
        assert normalize_moderation_ip(value) is None


def test_warning_notifies_without_blocking(setup, monkeypatch):
    user, admin, db = setup
    authenticate(monkeypatch, admin)
    result = apply(user, 'warn')
    assert result['user']['warning_count'] == 1
    assert result['user']['status'] == 'Active'
    assert result['notice_saved']
    assert server.create_user_notification.await_args.kwargs['body'] == 'Policy review'


def test_failed_notice_does_not_undo_action(setup, monkeypatch):
    user, admin, db = setup
    authenticate(monkeypatch, admin)
    monkeypatch.setattr(server, 'create_user_notification', AsyncMock(side_effect=RuntimeError('offline')))
    result = apply(user, 'warn')
    assert not result['notice_saved']
    assert result['user']['warning_count'] == 1


def test_suspension_expiry_and_permanent_ban(setup, monkeypatch):
    user, admin, db = setup
    authenticate(monkeypatch, admin)
    with pytest.raises(HTTPException) as exc:
        apply(user, 'suspend')
    assert exc.value.status_code == 400
    result = apply(user, 'suspend', duration_days=7)
    assert result['user']['status'] == 'Suspended'
    target = call(db.users.find_one({'_id': user['_id']}))
    assert datetime.fromisoformat(target['banned_until']) > datetime.now(timezone.utc) + timedelta(days=6)
    call(db.users.update_one({'_id': user['_id']}, {'$set': {'banned_until': (datetime.now(timezone.utc)-timedelta(seconds=1)).isoformat()}}))
    target = call(db.users.find_one({'_id': user['_id']}))
    assert not call(server.expire_account_ban(target))['banned_at']
    assert apply(user, 'ban')['user']['status'] == 'Banned'
    with pytest.raises(HTTPException):
        apply(user, 'suspend', duration_days=1)
    assert apply(user, 'unban')['user']['status'] == 'Active'


@pytest.mark.parametrize('role', ['artist', 'support_agent'])
def test_unauthorized_moderation_rejected(setup, monkeypatch, role):
    user, admin, db = setup
    authenticate(monkeypatch, {**admin, 'role': role})
    with pytest.raises(HTTPException) as exc:
        apply(user, 'ban')
    assert exc.value.status_code == 403
    assert not db.users.docs[0].get('banned_at')


def test_owner_self_and_staff_protection(setup, monkeypatch):
    user, admin, db = setup
    authenticate(monkeypatch, admin)
    with pytest.raises(HTTPException):
        apply(admin, 'ban')
    call(db.users.update_one({'_id': user['_id']}, {'$set': {'role': 'owner'}}))
    with pytest.raises(HTTPException):
        apply(user, 'ban')
    call(db.users.update_one({'_id': user['_id']}, {'$set': {'role': 'coo'}}))
    authenticate(monkeypatch, {**admin, 'role': 'admin'})
    with pytest.raises(HTTPException) as exc:
        apply(user, 'ban')
    assert exc.value.status_code == 403


def test_ip_match_permanent_idempotent_and_removal(setup, monkeypatch):
    user, admin, db = setup
    authenticate(monkeypatch, admin)
    apply(user, 'ip_ban', ip_address='8.8.8.8')
    other = {'_id': ObjectId(), 'role': 'artist'}
    db.users.docs.append(deepcopy(other))
    banned = call(enforce_account_ip(db, other, '8.8.8.8', server.INTERNAL_ROLES))
    assert banned['banned_at'] and banned['banned_until'] is None
    call(enforce_account_ip(db, other, '8.8.8.8', server.INTERNAL_ROLES))  # concurrent stale copy
    banned = call(db.users.find_one({'_id': other['_id']}))
    assert len(banned['moderation_history']) == 1
    with pytest.raises(HTTPException) as exc:
        apply(other, 'unban')
    assert exc.value.status_code == 409
    call(server.remove_moderation_ip_ban(server.ModerationRemoveIPRequest(ip_address='8.8.8.8', reason='Appeal accepted'), request()))
    assert call(db.users.find_one({'_id': other['_id']}))['banned_at']  # rule removal is not account unban
    apply(other, 'unban')
    current = call(db.users.find_one({'_id': other['_id']}))
    assert not call(enforce_account_ip(db, current, '8.8.8.8', server.INTERNAL_ROLES))['banned_at']
    apply(user, 'ip_ban', ip_address='8.8.8.8')  # new generation must enforce again
    assert call(enforce_account_ip(db, current, '8.8.8.8', server.INTERNAL_ROLES))['banned_at']


def test_nonmatching_ip_and_staff_are_not_banned(setup, monkeypatch):
    user, admin, db = setup
    authenticate(monkeypatch, admin)
    apply(user, 'ip_ban', ip_address='8.8.8.8')
    assert not call(enforce_account_ip(db, admin, '8.8.8.8', server.INTERNAL_ROLES)).get('banned_at')
    other = {'_id': ObjectId(), 'role': 'artist'}
    db.users.docs.append(deepcopy(other))
    assert not call(enforce_account_ip(db, other, '1.1.1.1', server.INTERNAL_ROLES)).get('banned_at')


def test_banned_ip_rejects_signup_and_authenticated_request(setup, monkeypatch):
    user, admin, db = setup
    authenticate(monkeypatch, admin)
    apply(user, 'ip_ban', ip_address='8.8.8.8')
    with pytest.raises(HTTPException) as exc:
        call(server.reject_banned_signup_ip(request('8.8.8.8')))
    assert exc.value.status_code == 403
    other = {'_id': ObjectId(), 'role': 'artist'}
    db.users.docs.append(deepcopy(other))
    with pytest.raises(HTTPException) as exc:
        call(server.enforce_request_moderation(other, request('8.8.8.8')))
    assert exc.value.detail['code'] == 'account_banned'


@pytest.mark.parametrize('mobile', [True, False])
def test_refresh_denies_ip_match_before_token_issuance(setup, monkeypatch, mobile):
    user, admin, db = setup
    authenticate(monkeypatch, admin)
    apply(user, 'ip_ban', ip_address='8.8.8.8')
    other = {'_id': ObjectId(), 'role': 'artist', 'email': 'other@example.com'}
    db.users.docs.append(deepcopy(other))
    monkeypatch.setattr(server.jwt, 'decode', lambda *a, **k: {'type': 'refresh', 'sub': str(other['_id']), 'jti': 'session'})
    monkeypatch.setattr(server, 'refresh_token_id_is_valid', lambda *a: True)
    with pytest.raises(HTTPException) as exc:
        if mobile:
            call(server.mobile_refresh_token(server.MobileRefreshRequest(refresh_token='test'), request('8.8.8.8')))
        else:
            call(server.refresh_token(request('8.8.8.8', [(b'cookie', b'refresh_token=test')]), server.Response()))
    assert exc.value.detail['code'] == 'account_banned'
    assert call(db.users.find_one({'_id': other['_id']}))['banned_at']


def test_token_issuance_and_api_key_enforce_ip(setup, monkeypatch):
    user, admin, db = setup
    authenticate(monkeypatch, admin)
    apply(user, 'ip_ban', ip_address='8.8.8.8')
    for mode in ['tokens', 'api_key']:
        other = {'_id': ObjectId(), 'role': 'artist', 'email': 'other@example.com'}
        db.users.docs.append(deepcopy(other))
        with pytest.raises(HTTPException) as exc:
            if mode == 'tokens':
                call(server.issue_auth_tokens(other['_id'], other['email'], request=request('8.8.8.8')))
            else:
                call(server.resolve_developer_api_user({'user_id': str(other['_id'])}, request('8.8.8.8')))
        assert exc.value.detail['code'] == 'account_banned'


def test_invalid_ip_and_self_ip_do_not_create_rules(setup, monkeypatch):
    user, admin, db = setup
    authenticate(monkeypatch, admin)
    for address in ['9.9.9.9', '127.0.0.1', 'bad-ip']:
        with pytest.raises(HTTPException):
            apply(user, 'ip_ban', ip_address=address)
    assert not db.moderation_ip_bans.docs


def test_existing_access_token_detects_matching_ip(setup, monkeypatch):
    user, admin, db = setup
    db.moderation_ip_bans.docs.append({'_id': '8.8.8.8', 'active': True, 'rule_id': 'rule', 'reason': 'IP enforcement'})
    monkeypatch.setattr(server.jwt, 'decode', lambda *a, **k: {'type': 'access', 'sub': str(user['_id'])})
    with pytest.raises(HTTPException) as exc:
        call(server.get_current_user(request('8.8.8.8', [(b'authorization', b'Bearer token')])) )
    assert exc.value.status_code == 403
    assert exc.value.detail['code'] == 'account_banned'
    assert call(db.users.find_one({'_id': user['_id']}))['banned_at']


@pytest.mark.parametrize('mobile', [True, False])
def test_login_detects_ip_only_after_valid_credentials(setup, monkeypatch, mobile):
    user, admin, db = setup
    db.users.docs[0]['password_hash'] = 'test-hash'
    db.moderation_ip_bans.docs.append({'_id': '8.8.8.8', 'active': True, 'rule_id': 'rule', 'reason': 'IP enforcement'})
    monkeypatch.setattr(server, 'verify_password', lambda password, hashed: password == 'valid')
    monkeypatch.setattr(server, 'increment_login_attempts', AsyncMock())
    def sign_in(password):
        credentials = server.UserLogin(email=user['email'], password=password)
        if mobile:
            return call(server.mobile_login(credentials, request('8.8.8.8')))
        return call(server.login(credentials, server.Response(), request('8.8.8.8')))
    with pytest.raises(HTTPException) as exc:
        sign_in('wrong')
    assert exc.value.status_code == 401
    assert not call(db.users.find_one({'_id': user['_id']})).get('banned_at')
    with pytest.raises(HTTPException) as exc:
        sign_in('valid')
    assert exc.value.status_code == 403
    assert exc.value.detail['code'] == 'account_banned'
