import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient

from backend.tests.test_api_contract import server


def run(coro):
    return asyncio.run(coro)


@pytest.fixture
def keys(monkeypatch):
    docs = {
        'external': {'id': 'external', 'user_id': 'customer', 'status': 'active', 'scopes': ['bank:read'], 'key_hash': 'secret-hash'},
        'self-serve': {'id': 'self-serve', 'user_id': 'other', 'status': 'active', 'self_serve': True, 'scopes': ['bank:read']},
        'revoked': {'id': 'revoked', 'status': 'revoked', 'scopes': ['bank:read']},
    }

    async def find_one(query, projection=None):
        doc = docs.get(query.get('id')) if 'id' in query else docs['external']
        if not doc:
            return None
        result = dict(doc)
        if projection and projection.get('key_hash') == 0:
            result.pop('key_hash', None)
        return result

    async def update_one(query, update):
        doc = docs[query['id']]
        if any(doc.get(key) != value for key, value in query.items()):
            return SimpleNamespace(matched_count=0)
        doc.update(update['$set'])
        if '$push' in update:
            doc.setdefault('permissions_history', []).extend(update['$push']['permissions_history']['$each'])
        return SimpleNamespace(matched_count=1)

    collection = SimpleNamespace(find_one=AsyncMock(side_effect=find_one), update_one=AsyncMock(side_effect=update_one))
    monkeypatch.setattr(server, 'db', SimpleNamespace(developer_api_keys=collection))
    monkeypatch.setattr(server, 'get_current_user', AsyncMock(return_value={'_id': 'admin', 'role': 'admin'}))
    return docs, collection


@pytest.mark.parametrize('key_id', ['external', 'self-serve'])
def test_admin_can_edit_any_owners_key_and_changes_apply_on_next_request(keys, key_id):
    docs, collection = keys
    client = TestClient(server.app)
    response = client.patch(f'/api/admin/developer/keys/{key_id}/permissions', json={'scopes': ['releases:read', 'releases:read']})
    assert response.status_code == 200, response.text
    key = response.json()['api_key']
    assert key['scopes'] == ['releases:read']
    assert 'key_hash' not in key and 'key' not in key
    assert docs[key_id]['user_id'] in {'customer', 'other'}
    assert key['permissions_history'][-1]['previous_scopes'] == ['bank:read']
    assert key['permissions_updated_by'] == 'admin'

    # Authentication reads the persisted scopes anew; removed access fails.
    collection.find_one.side_effect = None
    collection.find_one.return_value = docs[key_id]
    request = SimpleNamespace(headers={'X-API-Key': 'dummy'})
    assert run(server.get_developer_api_key_from_request(request, ['releases:read']))['id'] == key_id
    with pytest.raises(server.HTTPException) as error:
        run(server.get_developer_api_key_from_request(request, ['bank:read']))
    assert error.value.status_code == 403


def test_empty_selection_stays_empty(keys):
    docs, _ = keys
    result = run(server.admin_update_developer_api_key_permissions('external', server.AdminDeveloperApiKeyPermissionsUpdate(scopes=[]), SimpleNamespace()))
    assert result['api_key']['scopes'] == []
    assert docs['external']['key_hash'] == 'secret-hash'


@pytest.mark.parametrize('body', [{'scopes': ['admin:*']}, {'scopes': ['']}, {'scopes': ['bank:read'], 'status': 'active'}, {}])
def test_invalid_permissions_are_rejected_without_writing(keys, body):
    _, collection = keys
    client = TestClient(server.app)
    response = client.patch('/api/admin/developer/keys/external/permissions', json=body)
    assert response.status_code == 422
    collection.update_one.assert_not_awaited()


@pytest.mark.parametrize('key_id,status', [('missing', 404), ('revoked', 409)])
def test_missing_or_revoked_keys_cannot_be_edited(keys, key_id, status):
    _, collection = keys
    client = TestClient(server.app)
    response = client.patch(f'/api/admin/developer/keys/{key_id}/permissions', json={'scopes': ['bank:read']})
    assert response.status_code == status
    collection.update_one.assert_not_awaited()


def test_customer_cannot_change_permissions(keys, monkeypatch):
    _, collection = keys
    monkeypatch.setattr(server, 'get_current_user', AsyncMock(return_value={'_id': 'customer', 'role': 'artist'}))
    client = TestClient(server.app)
    response = client.patch('/api/admin/developer/keys/external/permissions', json={'scopes': ['bank:read']})
    assert response.status_code == 403
    collection.find_one.assert_not_awaited()
    collection.update_one.assert_not_awaited()


def test_concurrent_revoke_or_permissions_change_is_not_overwritten(keys):
    _, collection = keys
    collection.update_one.side_effect = None
    collection.update_one.return_value = SimpleNamespace(matched_count=0)
    client = TestClient(server.app)
    response = client.patch('/api/admin/developer/keys/external/permissions', json={'scopes': []})
    assert response.status_code == 409
