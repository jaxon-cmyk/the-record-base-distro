import asyncio
import io
import os
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock
from urllib.error import HTTPError

import pytest
from fastapi import HTTPException

os.environ.setdefault('MONGO_URL', 'mongodb://localhost:27017')
os.environ.setdefault('DB_NAME', 'test_db')
from backend import server, spotify_request_control as control


class Collection:
    def __init__(self): self.rows = {}
    async def find_one(self, query):
        row = self.rows.get(query['_id'])
        if row and 'expires_at' in query and row['expires_at'] <= query['expires_at']['$gt']:
            return None
        return row
    async def update_one(self, query, update, **kwargs):
        row = self.rows.setdefault(query['_id'], {})
        row.update(update.get('$set', {}))
        for key, value in update.get('$max', {}).items():row[key] = max(row.get(key, ''), value)


@pytest.fixture
def db(monkeypatch):
    value = SimpleNamespace(provider_api_state=Collection(), spotify_catalogue_cache=Collection())
    monkeypatch.setattr(server, 'db', value)
    return value


def test_429_cooldown_is_shared_and_stops_the_next_http_request(db, monkeypatch):
    monkeypatch.setattr(control, 'pace', AsyncMock(side_effect=lambda _: control.check_cooldown(db)))
    # Use a real asynchronous guard, rather than a mock returning a coroutine.
    async def guard(_db): await control.check_cooldown(_db)
    monkeypatch.setattr(control, 'pace', guard)
    network = Mock(side_effect=HTTPError('https://api.spotify.com/v1/search', 429, 'Too many', {'Retry-After': '7200'}, io.BytesIO(b'{}')))
    monkeypatch.setattr(server, 'urlopen', network)
    for _ in range(2):
        with pytest.raises(HTTPException) as error:
            asyncio.run(server.spotify_get_json('https://api.spotify.com/v1/search?q=upc:123&type=album', 'private-token'))
        assert error.value.status_code == 429
        assert int(error.value.headers['Retry-After']) >= 7200
    assert network.call_count == 1
    assert db.provider_api_state.rows['spotify-cooldown']['until'] > control.now().isoformat()


def test_expired_cooldown_resumes_and_malformed_header_has_fallback(db):
    db.provider_api_state.rows['spotify-cooldown'] = {'until': (control.now() - timedelta(seconds=1)).isoformat()}
    asyncio.run(control.check_cooldown(db))
    with pytest.raises(HTTPException) as error:
        asyncio.run(control.rate_limited(db, {'Retry-After': 'bad'}))
    assert error.value.headers['Retry-After'] == '305'


def test_only_public_catalogue_responses_are_cached(db, monkeypatch):
    url = 'https://api.spotify.com/v1/albums/abc?market=US'
    payload = {'external_ids': {'upc': '123456789012'}}
    asyncio.run(control.cache_catalogue(db, url, payload))
    monkeypatch.setattr(server, 'urlopen', Mock(side_effect=AssertionError('Must use cache')))
    assert asyncio.run(server.spotify_get_json(url, 'token')) == payload
    assert control.cache_key('https://api.spotify.com/v1/me') is None
    assert control.cache_key('https://api.spotify.com/v1/me/library') is None


def test_app_token_is_reused_until_expiry(monkeypatch):
    monkeypatch.setattr(server, '_spotify_app_token_cache', {})
    monkeypatch.setattr(server, 'spotify_is_configured', lambda: True)
    request = AsyncMock(return_value={'access_token': 'app-token', 'expires_in': 3600})
    monkeypatch.setattr(server, 'spotify_post_form', request)
    async def calls():
        assert await server.spotify_get_app_access_token() == 'app-token'
        assert await server.spotify_get_app_access_token() == 'app-token'
    asyncio.run(calls())
    request.assert_awaited_once()
