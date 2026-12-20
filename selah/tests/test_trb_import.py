import hashlib
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx
import pytest
from bson import ObjectId
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from mongomock_motor import AsyncMongoMockClient
from starlette.requests import Request

from backend import selah_integration as M
from selah import server as S


@pytest.mark.asyncio
async def test_demo_removal_is_persistent_and_audio_is_unavailable(tmp_path, monkeypatch):
    monkeypatch.setattr(S, 'STATE', tmp_path)
    monkeypatch.setattr(S, 'SEED_DEMOS', True)
    S.initialize()
    assert len((await S.catalog())['releases']) == 8
    monkeypatch.setattr(S, 'SEED_DEMOS', False)
    S.initialize()
    assert (await S.catalog()) == {'releases': [], 'artists': [], 'commerce_enabled': False}
    S.initialize()
    assert not (await S.catalog())['releases']
    assert S.one('SELECT COUNT(*) count FROM releases WHERE demo=1')['count'] == 8
    with TestClient(S.application) as client:
        assert client.get('/selah/assets/preview-0.wav').status_code == 404
        assert client.get('/selah/api/tracks/demo-track-0/stream').status_code == 404


@pytest.mark.asyncio
async def test_real_media_consent_import_and_withdrawal(tmp_path, monkeypatch):
    monkeypatch.setattr(S, 'STATE', tmp_path / 'selah')
    monkeypatch.setattr(S, 'SEED_DEMOS', False)
    monkeypatch.setenv('SELAH_BRIDGE_KEY', 'test-only-bridge-key')
    S.initialize()
    db = AsyncMongoMockClient().trb
    user = {'_id': 'user1', 'email': 'artist@music.test', 'name': 'Opt-in Artist', 'role': 'artist'}
    async def auth(request): return user
    core = SimpleNamespace(app=FastAPI(), db=db, get_current_user=auth, ObjectId=ObjectId,
        get_artwork_file_candidates=lambda release_id: [S.ROOT / 'web/assets/still.jpg'],
        resolve_track_audio_path=lambda rid, track: str(S.ROOT / 'web/assets/preview-0.wav'),
        resolve_release_audio_path=lambda release: str(S.ROOT / 'web/assets/preview-0.wav'),
        send_notification_email=AsyncMock(), get_jwt_secret=lambda:'test-only-long-secret-at-least-32-characters')
    M.configure(core)
    core.app.include_router(M.router)
    monkeypatch.setattr(M, 'queue_sync', AsyncMock(return_value={'status':'queued','error':None}))
    await db.releases.insert_many([
        {'id':'selected-release','user_id':'user1','status':'live','title':'An actual recording','genre':'Worship','primary_artists':['Opt-in Artist'],'tracks':[{'title':'Selected song'}]},
        {'id':'not-selected','user_id':'user1','status':'live','title':'Never authorized','tracks':[{'title':'Other song'}]},
    ])
    request = Request({'type':'http','method':'PUT','path':'/','headers':[]})
    await M.save_enrollment(M.EnrollmentInput(active=True,release_ids=['selected-release'],rights_confirmed=True,christian_music_confirmed=True,consent_version=M.CONSENT_VERSION),request)
    real_client = httpx.AsyncClient
    def client_factory(**kwargs):
        return real_client(transport=httpx.ASGITransport(app=core.app), **kwargs)
    monkeypatch.setattr(S.httpx, 'AsyncClient', client_factory)
    S.execute('INSERT INTO trb_sync_jobs VALUES(?,?,?,?,?)',('job1','user1','queued',None,0))
    await S.run_trb_sync('job1')
    assert S.one('SELECT * FROM trb_sync_jobs WHERE id=?',('job1',))['status']=='complete'
    imported=S.rows('SELECT r.*,l.source_release_id FROM releases r JOIN trb_release_links l ON l.release_id=r.id')
    assert len(imported)==1 and imported[0]['source_release_id']=='selected-release'
    release=imported[0]
    assert release['status']=='pending' and release['rights_confirmed']==1
    assert S.one('SELECT badge FROM artists')['badge']=='none'
    track=S.one('SELECT * FROM tracks')
    assert track['title']=='Selected song' and track['duration']==36
    assert (S.STATE/'media'/track['audio']).is_file()
    assert (await db.selah_enrollments.find_one({'user_id':'user1'}))['sync_status']=='awaiting_review'
    # A second import is idempotent and retains IDs rather than duplicating a release.
    S.execute('INSERT INTO trb_sync_jobs VALUES(?,?,?,?,?)',('job2','user1','queued',None,1))
    await S.run_trb_sync('job2')
    assert len(S.rows('SELECT * FROM releases'))==1 and S.one('SELECT id FROM tracks')['id']==track['id']
    S.execute("UPDATE artists SET status='active'")
    S.execute("UPDATE releases SET status='published'")
    monkeypatch.setattr(S,'active_imports',lambda:{('user1','selected-release')})
    assert (await S.catalog())['releases'][0]['id']==release['id']
    # Revocation is enforced on catalog and streaming even before the hide job runs.
    await M.save_enrollment(M.EnrollmentInput(active=False,consent_version=M.CONSENT_VERSION),request)
    monkeypatch.setattr(S,'active_imports',lambda:set())
    assert not (await S.catalog())['releases']
    with pytest.raises(HTTPException): S.require_published_track(track['id'])
    S.execute('INSERT INTO trb_sync_jobs VALUES(?,?,?,?,?)',('job3','user1','queued',None,2))
    await S.run_trb_sync('job3')
    assert S.one('SELECT status FROM releases')['status']=='hidden'
    assert (await db.selah_enrollments.find_one({'user_id':'user1'}))['sync_status']=='withdrawn'
    assert (await db.releases.find_one({'id':'selected-release'}))['status']=='live'
    core.send_notification_email.assert_not_awaited()


def test_bridge_endpoint_cannot_be_called_by_listener(tmp_path, monkeypatch):
    monkeypatch.setattr(S,'STATE',tmp_path)
    monkeypatch.setattr(S,'SEED_DEMOS',False)
    monkeypatch.setenv('SELAH_BRIDGE_KEY','test-only-bridge-key')
    S.initialize()
    with TestClient(S.application) as client:
        response=client.post('/selah/api/internal/trb-sync',json={'user_id':'someone'})
        assert response.status_code==401
    assert not S.rows('SELECT * FROM trb_sync_jobs')
