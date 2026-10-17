import asyncio
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from backend import distrogrid_api as dg


class Collection:
    def __init__(self, docs=()):
        self.docs = [dict(doc) for doc in docs]

    async def find_one(self, query, projection=None):
        for doc in self.docs:
            if all((value.get('$ne') != doc.get(key) if isinstance(value, dict) and '$ne' in value else
                    doc.get(key) in value['$in'] if isinstance(value, dict) and '$in' in value else
                    doc.get(key) == value) for key, value in query.items()):
                return dict(doc)
        return None

    async def insert_one(self, doc):
        self.docs.append(dict(doc))

    async def update_one(self, query, update):
        for doc in self.docs:
            if all(doc.get(key) == value for key, value in query.items()):
                doc.update(update['$set'])
                return SimpleNamespace(modified_count=1)
        return SimpleNamespace(modified_count=0)


def setup(monkeypatch, *, enabled=True):
    tenants = Collection([{'id': 'tenant-1', 'portal_slug': 'label', 'status': 'active', 'portal_plan': 'starter', 'artist_signup_enabled': enabled}])
    users = Collection()
    monkeypatch.setattr(dg, 'db', SimpleNamespace(distrogrid_tenants=tenants, distrogrid_users=users))
    monkeypatch.setattr(dg, 'hash_password', lambda password: 'hashed:' + password)
    async def audit(**_kwargs):
        pass
    monkeypatch.setattr(dg, 'audit', audit)
    return tenants, users


def payload(**kwargs):
    return dg.PublicArtistSignup(portal_slug='label', hostname='distrogrid.therecordbase.com', name='New Artist', email='Artist@Example.com', password='secure-password-123', **kwargs)


def test_open_signup_creates_pending_artist_and_prevents_duplicate(monkeypatch):
    _, users = setup(monkeypatch)
    result = asyncio.run(dg.public_artist_signup(payload()))
    assert result['status'] == 'pending_approval'
    assert users.docs[0]['email'] == 'artist@example.com'
    assert users.docs[0]['role'] == 'artist'
    assert users.docs[0]['status'] == 'pending_approval'
    with pytest.raises(HTTPException) as exc:
        asyncio.run(dg.public_artist_signup(payload()))
    assert exc.value.status_code == 409


def test_closed_signup_rejects_without_creating_account(monkeypatch):
    _, users = setup(monkeypatch, enabled=False)
    with pytest.raises(HTTPException) as exc:
        asyncio.run(dg.public_artist_signup(payload()))
    assert exc.value.status_code == 403
    assert not users.docs
