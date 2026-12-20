import io
import time

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from selah import server as S


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(S, 'STATE', tmp_path)
    monkeypatch.setattr(S, 'SEED_DEMOS', True)
    monkeypatch.setattr(S, 'ORIGIN', 'http://testserver')
    S.initialize()
    with TestClient(S.application) as client:
        yield client


def register(client, name):
    response = client.post('/selah/api/auth/register', json={'email': name+'@music.test', 'name': name, 'password': 'test-only-password-123'})
    assert response.status_code == 200


def test_verse_bookmarks_are_validated_deduplicated_and_account_private(client):
    assert client.get('/selah/api/bible/bookmarks').status_code == 401
    register(client, 'first')
    ref = {'book': 42, 'chapter': 3, 'verse': 16}
    for _ in range(2):
        assert client.put('/selah/api/bible/bookmarks', json=ref).status_code == 200
    saved = client.get('/selah/api/bible/bookmarks').json()
    assert len(saved) == 1 and saved[0]['verse'] == 16
    assert client.put('/selah/api/bible/bookmarks', json={'book': 42, 'chapter': 30, 'verse': 1}).status_code == 422
    assert client.put('/selah/api/bible/bookmarks', json={'book': 42, 'chapter': 3, 'verse': 176}).status_code == 422
    client.post('/selah/api/auth/logout')
    register(client, 'second')
    assert client.get('/selah/api/bible/bookmarks').json() == []
    assert client.delete('/selah/api/bible/bookmarks/42/3/16').status_code == 200
    assert S.one('SELECT COUNT(*) n FROM bible_bookmarks')['n'] == 1


def test_charts_respect_selected_time_period_and_hidden_releases(client):
    assert client.get('/selah/listen.css').status_code == 200
    for track, age in [('demo-track-0', 20), ('demo-track-1', 1)]:
        S.execute('INSERT INTO plays(track_id,listener,bucket,created) VALUES(?,?,?,?)', (track, 'test-listener', age, time.time()-age*86400))
    week = {row['id']: row['plays'] for row in client.get('/selah/api/charts?days=7').json()}
    month = {row['id']: row['plays'] for row in client.get('/selah/api/charts?days=30').json()}
    assert week['demo-track-0'] == 0 and week['demo-track-1'] == 1
    assert month['demo-track-0'] == 1
    S.execute("UPDATE releases SET status='hidden' WHERE id='demo-release-1'")
    assert 'demo-track-1' not in {x['id'] for x in client.get('/selah/api/charts?days=7').json()}
    assert client.get('/selah/api/charts?days=365').status_code == 422


def test_artist_banner_is_separate_from_photo_and_survives_migration(client):
    register(client, 'artist')
    assert client.post('/selah/api/studio/artist', json={'name': 'Real Artist', 'bio': 'Test biography', 'genre': 'Worship'}).status_code == 200
    image = io.BytesIO()
    Image.new('RGB', (100, 50), 'navy').save(image, format='JPEG')
    response = client.post('/selah/api/studio/artist/image?kind=banner', files={'file': ('banner.jpg', image.getvalue(), 'image/jpeg')})
    assert response.status_code == 200
    artist = client.get('/selah/api/studio').json()['artist']
    assert artist['banner'].startswith('media/') and artist['image'] == ''
    S.initialize()
    assert client.get('/selah/api/studio').json()['artist']['banner'] == artist['banner']
    assert client.post('/selah/api/studio/artist/image?kind=badge', files={'file': ('banner.jpg', image.getvalue(), 'image/jpeg')}).status_code == 422
