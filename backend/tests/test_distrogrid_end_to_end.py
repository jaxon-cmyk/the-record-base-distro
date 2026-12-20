"""Exercise HTTP contracts and the real TRB file handlers with isolated storage."""
import asyncio
import base64
import copy
import hashlib
import hmac
import io
import json
import os
import threading
import uuid
import wave
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

import jwt
import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from pymongo.errors import DuplicateKeyError

os.environ.setdefault('MONGO_URL', 'mongodb://127.0.0.1:27017')
os.environ.setdefault('DB_NAME', 'distrogrid_isolated_tests')
os.environ.setdefault('JWT_SECRET', 'distrogrid-test-secret')
from backend import server
from backend import distrogrid_api as dg

MISSING = object()

def value(row, path):
    for key in path.split('.'):
        if isinstance(row, list):
            try: row = row[int(key)]
            except (ValueError, IndexError): return MISSING
        elif isinstance(row, dict): row = row.get(key, MISSING)
        else: return MISSING
    return row

def matches(row, query):
    for key, expected in query.items():
        if key == '$and':
            if not all(matches(row, item) for item in expected): return False
        elif key == '$or':
            if not any(matches(row, item) for item in expected): return False
        else:
            actual = value(row, key)
            if isinstance(expected, dict):
                for op, operand in expected.items():
                    if op == '$exists' and (actual is not MISSING) != operand: return False
                    if op == '$in' and (None if actual is MISSING else actual) not in operand: return False
                    if op == '$nin' and (None if actual is MISSING else actual) in operand: return False
                    if op == '$ne' and actual == operand: return False
                    if op == '$gt' and (actual is MISSING or actual is None or actual <= operand): return False
                    if op == '$gte' and (actual is MISSING or actual is None or actual < operand): return False
                    if op == '$lt' and (actual is MISSING or actual is None or actual >= operand): return False
                    if op == '$lte' and (actual is MISSING or actual is None or actual > operand): return False
            elif (None if actual is MISSING else actual) != expected: return False
    return True

def set_value(row, path, new):
    parts = path.split('.')
    for key in parts[:-1]:
        if isinstance(row, list): row = row[int(key)]
        else: row = row.setdefault(key, {})
    if isinstance(row, list): row[int(parts[-1])] = new
    else: row[parts[-1]] = new

class Cursor:
    def __init__(self, rows): self.rows = copy.deepcopy(rows)
    def sort(self, key, direction=1):
        self.rows.sort(key=lambda row: str(value(row, key)) if value(row,key) is not MISSING else '', reverse=direction == -1);return self
    def limit(self, n): self.rows = self.rows[:n]; return self
    async def to_list(self, n): return self.rows if n is None else self.rows[:n]
    def __aiter__(self): self.iterator = iter(self.rows); return self
    async def __anext__(self):
        try: return next(self.iterator)
        except StopIteration: raise StopAsyncIteration

class Collection:
    def __init__(self): self.rows=[]
    def find(self, query=None, projection=None): return Cursor([row for row in self.rows if matches(row, query or {})])
    async def find_one(self, query, projection=None, **kwargs):
        return next((copy.deepcopy(row) for row in self.rows if matches(row,query)),None)
    async def insert_one(self, row):
        row=copy.deepcopy(row); row.setdefault('_id',uuid.uuid4().hex)
        if any(existing['_id']==row['_id'] for existing in self.rows): raise DuplicateKeyError('duplicate')
        self.rows.append(row); return SimpleNamespace(inserted_id=row['_id'])
    def mutate(self, row, update, inserting=False):
        for key,new in update.get('$set',{}).items(): set_value(row,key,copy.deepcopy(new))
        if inserting:
            for key,new in update.get('$setOnInsert',{}).items(): set_value(row,key,copy.deepcopy(new))
        for key,n in update.get('$inc',{}).items():
            old=value(row,key);set_value(row,key,(0 if old is MISSING else old)+n)
        for key,new in update.get('$push',{}).items(): row.setdefault(key,[]).append(copy.deepcopy(new))
        for key in update.get('$unset',{}): row.pop(key,None)
    async def find_one_and_update(self, query, update, upsert=False, return_document=False, **kwargs):
        row=next((row for row in self.rows if matches(row,query)),None)
        if row is None:
            if not upsert:return None
            if '_id' in query and any(row['_id']==query['_id'] for row in self.rows): raise DuplicateKeyError('locked')
            row={key:copy.deepcopy(val) for key,val in query.items() if not key.startswith('$') and not isinstance(val,dict)};row.setdefault('_id',uuid.uuid4().hex);self.rows.append(row);old=None;self.mutate(row,update,True)
        else:old=copy.deepcopy(row);self.mutate(row,update)
        return copy.deepcopy(row) if return_document else old
    async def update_one(self, query, update, upsert=False):
        found=next((row for row in self.rows if matches(row,query)),None)
        if found is None:
            if not upsert:return SimpleNamespace(matched_count=0,modified_count=0,upserted_id=None)
            await self.find_one_and_update(query,update,True,True);return SimpleNamespace(matched_count=0,modified_count=0,upserted_id=True)
        self.mutate(found,update);return SimpleNamespace(matched_count=1,modified_count=1,upserted_id=None)
    async def update_many(self, query, update):
        rows=[row for row in self.rows if matches(row,query)]
        for row in rows:self.mutate(row,update)
        return SimpleNamespace(modified_count=len(rows))
    async def delete_one(self, query):
        for row in self.rows:
            if matches(row,query):self.rows.remove(row);return SimpleNamespace(deleted_count=1)
        return SimpleNamespace(deleted_count=0)
    async def delete_many(self, query): self.rows[:]=[row for row in self.rows if not matches(row,query)]
    async def count_documents(self, query):return sum(matches(row,query) for row in self.rows)
    async def distinct(self, key, query):return list({value(row,key) for row in self.rows if matches(row,query) and value(row,key) is not MISSING})

class Database:
    def __init__(self):self.collections={}
    def __getattr__(self,name):return self.collections.setdefault(name,Collection())

@pytest.fixture
def harness(monkeypatch,tmp_path):
    db=Database();monkeypatch.setattr(dg,'db',db);monkeypatch.setattr(server,'db',db)
    monkeypatch.setenv('JWT_SECRET','distrogrid-test-secret')
    monkeypatch.setattr(dg,'_release_normalizer',server.normalize_distrogrid_uploader_release)
    monkeypatch.setattr(dg,'_submission_validator',server.validate_distrogrid_uploader_submission)
    monkeypatch.setattr(dg,'_asset_uploader',server.store_distrogrid_release_asset)
    monkeypatch.setattr(dg,'_uploader_support',server.distrogrid_uploader_support)
    monkeypatch.setattr(dg,'notify_release_lifecycle',AsyncMock())
    monkeypatch.setattr(server,'finalize_release_asset_mutation_review',AsyncMock())
    for name in ['ARTWORK_UPLOAD_DIR','AUDIO_UPLOAD_DIR','RELEASE_DOC_UPLOAD_DIR','TRACK_VARIANT_UPLOAD_DIR']:
        path=tmp_path/name;path.mkdir();monkeypatch.setattr(server,name,path)
    app=FastAPI();app.include_router(dg.router);app.include_router(dg.public_api)
    client=TestClient(app)
    tenant={'id':'tenant-1','status':'active','api_plan':'launch','portal_plan':'starter','company_name':'Label','portal_slug':'label','subscription_status':'active'}
    db.distrogrid_tenants.rows.append({'_id':'tenant-1',**tenant})
    artist={'id':'artist-1','tenant_id':'tenant-1','status':'active','role':'artist','name':'Artist','email':'artist@example.com','permissions':sorted(dg.ROLE_PERMISSIONS['artist'])}
    db.distrogrid_users.rows.append({'_id':'artist-1',**artist})
    keys={}
    for env in ('test','live'):
        raw=f'dg_{env}_example';keys[env]=raw
        db.distrogrid_api_keys.rows.append({'_id':f'key-{env}','id':f'key-{env}','tenant_id':'tenant-1','created_by':'artist-1','key_hash':dg.key_digest(raw),'environment':env,'status':'active','scopes':sorted(dg.API_SCOPES)})
    return SimpleNamespace(db=db,client=client,tenant=tenant,artist=artist,keys=keys,monkeypatch=monkeypatch)

def headers(h,env='test',key='create-1'):return {'Authorization':f'Bearer {h.keys[env]}','Idempotency-Key':key}

def payload():return {'title':'Release','genre':'Afrobeats','language':'English','release_date':'2026-12-01','primary_artists':[{'name':'Artist','isNewArtist':True}], 'rights_certified':True,'upc':'123456789012','p_line':'2026 Label','tracks':[{'title':'Song','isrc':'USAAA2600001','credits':[{'name':'Legal Writer','role':'Composer'}],'lyrics':'Test lyrics'}]}

def create(h,env='test',key='create-1'):
    response=h.client.post('/api/distrogrid/v1/releases',headers=headers(h,env,key),json=payload());assert response.status_code==201,response.text;return response.json()

def artist_cookie(h):
    token=jwt.encode({'sub':'artist-1','type':'access','aud':'distrogrid','exp':datetime.now(timezone.utc)+timedelta(minutes=5)},'distrogrid-test-secret',algorithm='HS256')
    h.client.cookies.set(dg.ACCESS_COOKIE,token)

def wav_bytes():
    out=io.BytesIO()
    with wave.open(out,'wb') as file:file.setnchannels(1);file.setsampwidth(2);file.setframerate(44100);file.writeframes(b'\0\0'*4410)
    return out.getvalue()

def upload_assets(h,release,env='test'):
    id=release['id'];base=f'/api/distrogrid/v1/releases/{id}'
    png=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jY9kAAAAASUVORK5CYII=')
    art=h.client.post(base+'/artwork',headers=headers(h,env),files={'file':('art.png',png,'image/png')});assert art.status_code==200,art.text
    audio=h.client.post(base+'/tracks/1/audio',headers=headers(h,env),files={'file':('song.wav',wav_bytes(),'audio/wav')});assert audio.status_code==200,audio.text
    return art,audio

def test_full_api_uploader_roundtrip_and_sandbox_isolation(harness):
    h=harness;r=create(h);id=r['id'];assert r['genre']=='Afrobeats';assert r['p_line']=='2026 Label';assert r['primary_artists_full'][0]['isNewArtist'] is True
    assert r['tracks'][0]['lyrics']=='Test lyrics'
    assert h.client.get(f'/api/distrogrid/v1/releases/{id}',headers=headers(h,'live')).status_code==404
    assert h.client.post(f'/api/distrogrid/v1/releases/{id}/submit',headers=headers(h,key='submit-1')).status_code==422
    art,audio=upload_assets(h,r);assert audio.json()['scan_status']=='pending_label_approval'
    patch=h.client.patch(f'/api/distrogrid/v1/releases/{id}',headers=headers(h),json={'title':'Changed','tracks':[{**r['tracks'][0],'lyrics':'Changed lyrics','audio_path':'/forged/path'}]})
    assert patch.status_code==200,patch.text;stored=patch.json();assert Path(stored['tracks'][0]['audio_path']).is_file();assert stored['tracks'][0]['audio_path']!='/forged/path'
    submit=h.client.post(f'/api/distrogrid/v1/releases/{id}/submit',headers=headers(h,key='submit-1'));assert submit.status_code==200,submit.text;assert submit.json()['status']=='sandbox_validating'
    repeat=h.client.post(f'/api/distrogrid/v1/releases/{id}/submit',headers=headers(h,key='submit-1'));assert repeat.json()==submit.json()
    assert not h.db.distrogrid_submission_usage.rows
    assert h.client.post(f'/api/distrogrid/v1/releases/{id}/artwork',headers=headers(h),files={'file':('art.png',b'bad')}).status_code==409

def test_live_submit_enters_staff_review_without_export(harness):
    h=harness;r=create(h,'live');assert r['toolost_sandbox_test'] is False;upload_assets(h,r,'live')
    response=h.client.post(f"/api/distrogrid/v1/releases/{r['id']}/submit",headers=headers(h,'live','submit-live'));assert response.status_code==200,response.text
    assert response.json()['status']=='pending';assert h.db.distrogrid_submission_usage.rows[0]['submissions']==1
    assert not h.db.toolost_exports.rows

def test_portal_uses_same_payload_and_assets_then_label_approval(harness):
    h=harness;artist_cookie(h)
    r=h.client.post('/api/distrogrid/releases',json=payload());assert r.status_code==201,r.text;r=r.json();upload_assets(h,r,'live')
    response=h.client.post(f"/api/distrogrid/releases/{r['id']}/submit-to-label");assert response.status_code==200,response.text;assert response.json()['status']=='label_review'
    h.db.distrogrid_users.rows[0].update(role='reviewer',permissions=['releases:view','releases:approve'])
    decision=h.client.post(f"/api/distrogrid/releases/{r['id']}/label-decision",json={'decision':'request_changes','reason':'Correct the credits'});assert decision.status_code==200,decision.text
    h.db.distrogrid_users.rows[0].update(role='artist',permissions=sorted(dg.ROLE_PERMISSIONS['artist']))
    assert h.client.post(f"/api/distrogrid/releases/{r['id']}/submit-to-label").status_code==200
    h.db.distrogrid_users.rows[0].update(role='reviewer',permissions=['releases:view','releases:approve'])
    assert h.client.post(f"/api/distrogrid/releases/{r['id']}/label-decision",json={'decision':'approve'}).json()['status']=='pending'
    usage=h.db.distrogrid_portal_release_usage.rows;assert len(usage)==1 and usage[0]['releases']==1 and usage[0]['tenant_id']=='tenant-1'
    me=h.client.get('/api/distrogrid/me').json();assert me['entitlements']['usage']['portal_releases_this_year']==1;assert me['entitlements']['limits']['portal_submissions_per_year']==2000

def test_portal_yearly_release_cap_blocks_submission_and_approval(harness):
    h=harness;artist_cookie(h)
    def submitted_release():
        h.db.distrogrid_users.rows[0].update(role='artist',permissions=sorted(dg.ROLE_PERMISSIONS['artist']))
        r=h.client.post('/api/distrogrid/releases',json=payload());assert r.status_code==201,r.text;r=r.json();upload_assets(h,r,'live')
        return r
    first=submitted_release();second=submitted_release()
    assert h.client.post(f"/api/distrogrid/releases/{first['id']}/submit-to-label").status_code==200
    assert h.client.post(f"/api/distrogrid/releases/{second['id']}/submit-to-label").status_code==200
    next(row for row in h.db.distrogrid_tenants.rows if row['id']=='tenant-1')['release_limit']=1
    h.db.distrogrid_users.rows[0].update(role='reviewer',permissions=['releases:view','releases:approve'])
    assert h.client.post(f"/api/distrogrid/releases/{first['id']}/label-decision",json={'decision':'approve'}).status_code==200
    blocked=h.client.post(f"/api/distrogrid/releases/{second['id']}/label-decision",json={'decision':'approve'})
    assert blocked.status_code==429,blocked.text;assert '1 releases a year' in blocked.json()['detail']
    held=next(row for row in h.db.releases.rows if row['id']==second['id']);assert held['status']=='label_review' and held['distrogrid_label_status']=='submitted'
    assert h.db.distrogrid_portal_release_usage.rows[0]['releases']==1
    third=submitted_release()
    early=h.client.post(f"/api/distrogrid/releases/{third['id']}/submit-to-label");assert early.status_code==429,early.text

def test_uploads_reject_invalid_files_and_supplemental_forgery(harness):
    h=harness;r=create(h);id=r['id'];base=f'/api/distrogrid/v1/releases/{id}'
    assert h.client.post(base+'/artwork',headers=headers(h),files={'file':('art.png',b'not a png')}).status_code==400
    assert h.client.post(base+'/tracks/1/audio',headers=headers(h),files={'file':('song.wav',b'not a wav')}).status_code==400
    forged=h.client.patch(base,headers=headers(h),json={'tracks':[{**r['tracks'][0],'atmos_audio_path':'/forged.wav','atmos_qc_status':'passed','apple_digital_master_path':'/forged.wav'}]});assert forged.status_code==200,forged.text
    track=forged.json()['tracks'][0];assert not track.get('atmos_audio_path');assert not track.get('apple_digital_master_path')

def test_supplemental_upload_download_and_delete_use_trb(harness):
    h=harness;r=create(h);base=f"/api/distrogrid/v1/releases/{r['id']}";upload_assets(h,r)
    result=h.client.post(base+'/tracks/1/instrumental-alternate',headers=headers(h),files={'file':('instrumental.wav',wav_bytes(),'audio/wav')});assert result.status_code==200,result.text
    get=h.client.get(base+'/tracks/1/instrumental-alternate',headers=headers(h));assert get.status_code==200,get.text;assert get.content==wav_bytes()
    assert h.client.delete(base+'/tracks/1/instrumental-alternate',headers=headers(h)).status_code==200
    assert h.client.get(base+'/tracks/1/instrumental-alternate',headers=headers(h)).status_code==404

def test_missing_scope_wrong_tenant_and_revocation(harness):
    h=harness;r=create(h);h.db.distrogrid_api_keys.rows[0]['scopes']=['releases:read']
    assert h.client.patch(f"/api/distrogrid/v1/releases/{r['id']}",headers=headers(h),json={'title':'Bad'}).status_code==403
    h.db.distrogrid_api_keys.rows[0]['tenant_id']='tenant-2';h.db.distrogrid_tenants.rows.append({'_id':'tenant-2','id':'tenant-2','status':'active','api_plan':'launch'})
    assert h.client.get(f"/api/distrogrid/v1/releases/{r['id']}",headers=headers(h)).status_code==404
    h.db.distrogrid_api_keys.rows[0]['status']='revoked';assert h.client.get('/api/distrogrid/v1/releases',headers=headers(h)).status_code==401

def test_repeated_create_and_payload_conflict(harness):
    h=harness;r=create(h);assert create(h)['id']==r['id'];assert len(h.db.releases.rows)==1
    changed=payload();changed['title']='Another release'
    assert h.client.post('/api/distrogrid/v1/releases',headers=headers(h),json=changed).status_code==409
    assert len(h.db.releases.rows)==1

def test_operation_lock_and_usage_boundaries(harness):
    h=harness
    async def locking():
        token=await dg.claim_operation_lock('operation')
        with pytest.raises(HTTPException) as err:await dg.claim_operation_lock('operation')
        assert err.value.status_code==409
        await dg.release_operation_lock('operation',token)
        await dg.claim_operation_lock('operation')
    asyncio.run(locking())
    month=datetime.now(timezone.utc).strftime('%Y-%m');h.db.distrogrid_api_usage.rows.append({'_id':f'tenant-1:{month}','tenant_id':'tenant-1','month':month,'requests':dg.API_PLANS['launch']['requests']-1})
    assert h.client.get('/api/distrogrid/v1/releases',headers=headers(h)).status_code==200
    assert h.client.get('/api/distrogrid/v1/releases',headers=headers(h)).status_code==429

def test_test_keys_cannot_read_live_financial_data(harness):
    h=harness;h.db.distrogrid_statements.rows.append({'_id':'statement','tenant_id':'tenant-1','period':'2026-09','amount_cents':900})
    h.db.distrogrid_royalty_ledger.rows.append({'_id':'ledger','tenant_id':'tenant-1','status':'cleared','amount_cents':900})
    assert h.client.get('/api/distrogrid/v1/statements',headers=headers(h)).json()['data']==[]
    assert h.client.get('/api/distrogrid/v1/bank/summary',headers=headers(h)).json()['available_cents']==0
    assert len(h.client.get('/api/distrogrid/v1/statements',headers=headers(h,'live')).json()['data'])==1

def test_openapi_matches_routes_and_reference(harness):
    schema=harness.client.get('/api/distrogrid/v1/openapi.json');assert schema.status_code==200,schema.text
    paths=schema.json()['paths'];assert '/api/v1/releases/{release_id}/tracks/{track_number}/atmos' in paths
    assert '/api/v1/webhooks/{webhook_id}/test' in paths
    assert harness.client.get('/api/distrogrid/v1/reference').json()['webhooks']['maximum_attempts']==10

def test_every_documented_api_operation_is_routed_and_requires_a_key(harness):
    paths=harness.client.get('/api/distrogrid/v1/openapi.json').json()['paths']
    operations=[(method.upper(),path) for path,methods in paths.items()
                for method in methods if method.lower() in {'get','post','patch','put','delete'}]
    assert len(operations)==43
    placeholders={'release_id':'missing-release','track_number':'1','aspect':'square',
                  'webhook_id':'missing-webhook','event_id':'missing-event'}
    for method,path in operations:
        routed=path.replace('/api/v1/','/api/distrogrid/v1/',1)
        for name,value in placeholders.items():
            routed=routed.replace('{'+name+'}',value)
        response=harness.client.request(method,routed)
        expected={200} if path in {'/api/v1/reference','/api/v1/openapi.json'} else {401,422}
        assert response.status_code in expected,(method,path,response.status_code,response.text)

def test_authenticated_read_routes_handle_empty_and_missing_resources(harness):
    h=harness
    h.db.distrogrid_tenants.rows[0]['api_plan']='scale'
    release=create(h)
    release_id=release['id']
    routes={
        '/releases':200, f'/releases/{release_id}':200,
        f'/releases/{release_id}/assets':200,
        '/artists':200, '/catalog':200, '/labels':200,
        f'/delivery/{release_id}':200, '/statements':200,
        '/catalog/export':200, '/analytics/releases':200,
        '/usage':200, '/analytics/streams':200, '/bank/summary':200,
        '/webhooks':200, '/webhooks/missing-webhook/deliveries':404,
    }
    for route,expected in routes.items():
        response=h.client.get('/api/distrogrid/v1'+route,headers=headers(h))
        assert response.status_code==expected,(route,response.status_code,response.text)

def test_provider_delivery_state_is_not_masked():
    release={'id':'r','status':'pending','delivery_status':'not_submitted','toolost_production_export_status':'submitted','upc':'123456789012','tracks':[{'isrc':'USAAA2600001'}]}
    result=dg.webhook_event_snapshot('delivery.status.changed',release)
    assert result['status']=='submitted';assert result['tracks'][0]['isrc']=='USAAA2600001'
    release['status']='distributed';assert dg.delivery_snapshot(release)['status']=='live'

def test_signed_webhook_over_real_http_receiver_with_retry(harness,monkeypatch):
    h=harness;received=[]
    class Receiver(BaseHTTPRequestHandler):
        def do_POST(self):
            body=self.rfile.read(int(self.headers['Content-Length']));stamp=self.headers['X-DistroGrid-Timestamp'];sig=hmac.new(b'dgwsec_example',stamp.encode()+b'.'+body,hashlib.sha256).hexdigest()
            assert self.headers['X-DistroGrid-Signature']=='sha256='+sig
            received.append(json.loads(body));self.send_response(503 if len(received)==1 else 204);self.end_headers()
        def log_message(self,*args):pass
    receiver=HTTPServer(('127.0.0.1',0),Receiver);thread=threading.Thread(target=receiver.serve_forever,daemon=True);thread.start()
    hook={'_id':'hook-1','id':'hook-1','tenant_id':'tenant-1','environment':'test','status':'active','url':f'http://127.0.0.1:{receiver.server_port}/receiver','secret_encrypted':dg.protect_webhook_secret('dgwsec_example'),'events':['delivery.status.changed'],'created_at':'2000-01-01'};h.db.distrogrid_webhooks.rows.append(hook)
    # Only this isolated local receiver bypasses the public HTTPS DNS guard.
    monkeypatch.setattr(dg,'validate_webhook_url',lambda value:value)
    try:
        response=h.client.post('/api/distrogrid/v1/webhooks/hook-1/test',headers=headers(h),json={});assert response.status_code==202,response.text
        asyncio.run(dg.process_webhook_outbox());row=h.db.distrogrid_webhook_outbox.rows[0];assert row['status']=='pending';assert row['attempts']==1
        row['next_attempt_at']='2000-01-01';asyncio.run(dg.process_webhook_outbox());assert row['status']=='delivered';assert len(received)==2;assert received[0]['id']==received[1]['id'];assert received[0]['test'] is True
        history=h.client.get('/api/distrogrid/v1/webhooks/hook-1/deliveries',headers=headers(h));assert history.json()['data'][0]['status']=='delivered'
        assert h.client.post('/api/distrogrid/v1/webhooks/hook-1/test',headers=headers(h,'live'),json={}).status_code==404
    finally:receiver.shutdown();receiver.server_close();thread.join()


def test_create_recovers_after_response_record_was_lost(harness):
    h=harness;first=create(h);h.db.distrogrid_idempotency.rows.clear()
    second=create(h);assert first['id']==second['id'];assert len(h.db.releases.rows)==1
    h.db.distrogrid_idempotency.rows.clear();changed=payload();changed['title']='Different'
    response=h.client.post('/api/distrogrid/v1/releases',headers=headers(h),json=changed)
    assert response.status_code==409


def test_existing_monthly_usage_is_preserved(harness):
    h=harness;month=datetime.now(timezone.utc).strftime('%Y-%m')
    h.db.distrogrid_api_usage.rows.append({'_id':'legacy-object-id','tenant_id':'tenant-1','month':month,'requests':dg.API_PLANS['launch']['requests']})
    response=h.client.get('/api/distrogrid/v1/releases',headers=headers(h))
    assert response.status_code==429;assert len(h.db.distrogrid_api_usage.rows)==1


def test_invalid_trb_metadata_returns_validation_error(harness):
    h=harness;data=payload();data['rights_certified']='invalid'
    response=h.client.post('/api/distrogrid/v1/releases',headers=headers(h),json=data)
    assert response.status_code==422;assert not h.db.releases.rows


def test_paused_tenant_keeps_webhooks_pending(harness,monkeypatch):
    h=harness;h.db.distrogrid_tenants.rows[0]['status']='suspended'
    h.db.distrogrid_webhook_outbox.rows.append({'_id':'event','id':'event','tenant_id':'tenant-1','webhook_id':'hook','event':{'environment':'live'},'status':'pending','next_attempt_at':'2000-01-01'})
    post=AsyncMock();monkeypatch.setattr(dg.requests,'post',post)
    asyncio.run(dg.process_webhook_outbox());assert h.db.distrogrid_webhook_outbox.rows[0]['status']=='pending';post.assert_not_called()


def test_test_release_is_excluded_from_live_trb_queue(harness):
    h=harness;r=create(h)
    assert r['toolost_sandbox_test'] is True
    assert r['sandbox_test_release'] is True
    assert not server.is_release_waiting_in_admin_export_queue({**r, 'status':'approved'})
    assert not matches({**r, 'status':'pending'},server.build_admin_queue_query('pending'))


def test_shared_upload_lock_preserves_first_party_staff_mutations():
    release={'id':'r','status':'pending','distrogrid_label_status':'approved','distrogrid_tenant_id':'t','toolost_source_mutation_lock_id':'lock'}
    assert matches(release,server.toolost_owned_source_mutation_query('r','lock'))
    assert not matches(release,server.toolost_owned_source_mutation_query('r','lock',require_distrogrid_editable=True))


def test_distrogrid_webhooks_use_fast_worker():
    import inspect
    fast=inspect.getsource(server._developer_webhook_loop)
    slow=inspect.getsource(server._status_monitor_loop)
    assert 'distrogrid_api.scan_webhook_events()' in fast
    assert 'timeout=30' in fast
    assert 'distrogrid_api.scan_webhook_events()' not in slow


def test_openapi_public_docs_and_exact_business_scopes(harness):
    schema=harness.client.get('/api/distrogrid/v1/openapi.json').json();paths=schema['paths']
    assert next(item for item in paths['/api/v1/webhooks']['post']['parameters'] if item['name']=='authorization')['required'] is True
    assert paths['/api/v1/reference']['get']['security']==[]
    assert paths['/api/v1/openapi.json']['get']['security']==[]
    expected={('/api/v1/releases','get'):'releases:read',('/api/v1/releases','post'):'releases:write',('/api/v1/webhooks','post'):'webhooks:manage',('/api/v1/analytics/streams','get'):'analytics:read',('/api/v1/bank/summary','get'):'royalties:read'}
    for (path,method),scope in expected.items():
        operation=paths[path][method];assert operation['x-required-scopes']==[scope];assert operation['security']==[{'DistroGridKey':[]}]
    for path in ['/api/v1/releases','/api/v1/releases/{release_id}/submit']:
        assert next(item for item in paths[path]['post']['parameters'] if item['name']=='Idempotency-Key')['required'] is True
    assert schema['components']['schemas']['ReleaseCreate']['properties']['metadata']['x-supported-fields']==sorted(dg.TRB_METADATA_FIELDS)


def test_documented_release_example_can_be_created(harness):
    data={'title':'Horizon','primary_artists':[{'name':'Glass','isNewArtist':True}],'label_name':'Northline','release_date':'2026-12-01','territories':['Worldwide'],'metadata':{'genre':'Afrobeats','language':'English','rights_certified':True,'license_type':'Copyright'},'tracks':[{'title':'Horizon','credits':[{'name':'Writer Legal Name','role':'Composer'}],'lyrics':'Optional original lyrics'}]}
    response=harness.client.post('/api/distrogrid/v1/releases',headers=headers(harness),json=data)
    assert response.status_code==201,response.text
    assert response.json()['genre']=='Afrobeats';assert response.json()['rights_certified'] is True

@pytest.mark.parametrize('product,tiers', [('portal',['starter','pro','scale','enterprise']),('api',['launch','growth','scale','enterprise'])])
def test_upgrades_retain_all_features_and_add_new_capabilities(product,tiers):
    plans=dg.PORTAL_PLANS if product=='portal' else dg.API_PLANS
    for lower,higher in zip(tiers,tiers[1:]):
        assert set(plans[lower]['features']) < set(plans[higher]['features'])

@pytest.mark.parametrize('tier,reporting,diagnostics', [('launch',403,403),('growth',200,403),('scale',200,200),('enterprise',200,200)])
def test_api_tier_features_are_enforced_and_core_stays_available(harness,tier,reporting,diagnostics):
    h=harness;h.db.distrogrid_tenants.rows[0]['api_plan']=tier
    release=create(h);h.db.releases.rows[0].update(streams=12,revenue=1.5)
    h.db.releases.rows.append({'id':'foreign','distrogrid_tenant_id':'other','distrogrid_environment':'test','streams':999})
    h.db.releases.rows.append({'id':'live-other','distrogrid_tenant_id':'tenant-1','distrogrid_environment':'live','streams':999})
    response=h.client.get('/api/distrogrid/v1/analytics/releases',headers=headers(h));assert response.status_code==reporting,response.text
    if reporting==200:
        assert response.json()['data']==[{'release_id':release['id'],'title':'Release','upc':'123456789012','streams':12,'revenue':1.5}]
    export=h.client.get('/api/distrogrid/v1/catalog/export',headers=headers(h));assert export.status_code==reporting,export.text
    if reporting==200:
        assert release['id'] in export.text and 'foreign' not in export.text and 'live-other' not in export.text
        assert export.headers['content-type'].startswith('text/csv')
    usage=h.client.get('/api/distrogrid/v1/usage',headers=headers(h));assert usage.status_code==diagnostics,usage.text
    if diagnostics==200:assert usage.json()['plan']==tier and usage.json()['active_keys']==2
    assert h.client.get('/api/distrogrid/v1/analytics/streams',headers=headers(h)).status_code==200
    assert h.client.get('/api/distrogrid/v1/releases',headers=headers(h)).status_code==200
    # An upper plan does not override insufficient key scopes.
    h.db.distrogrid_api_keys.rows[0]['scopes']=['releases:read']
    assert h.client.get('/api/distrogrid/v1/analytics/releases',headers=headers(h)).status_code==403
    assert h.client.get('/api/distrogrid/v1/usage',headers=headers(h)).status_code==403

@pytest.mark.parametrize('tier,export_status,audit_status', [('starter',403,403),('pro',200,403),('scale',200,200),('enterprise',200,200)])
def test_portal_feature_tiers_and_activity_privacy(harness,tier,export_status,audit_status):
    h=harness;h.db.distrogrid_tenants.rows[0]['portal_plan']=tier;artist_cookie(h)
    response=h.client.post('/api/distrogrid/releases',json=payload());assert response.status_code==201,response.text
    release=response.json();h.db.releases.rows[0]['title']='=HYPERLINK("bad")'
    h.db.releases.rows.append({'id':'other-artist','distrogrid_tenant_id':'tenant-1','distrogrid_environment':'live','distrogrid_submitter_id':'other'})
    export=h.client.get('/api/distrogrid/tenant/catalog.csv');assert export.status_code==export_status,export.text
    if export_status==200:
        import csv
        rows=list(csv.reader(io.StringIO(export.text)));assert len(rows)==2 and rows[1][0]==release['id'] and rows[1][1].startswith("'=")
    # Artists cannot see staff activity, even on Scale.
    assert h.client.get('/api/distrogrid/tenant/activity').status_code==403
    h.db.distrogrid_users.rows[0].update(role='owner',permissions=sorted(dg.ROLE_PERMISSIONS['owner']))
    h.db.distrogrid_audit_events.rows.append({'id':'safe-event','tenant_id':'tenant-1','action':'member.updated','actor':'owner','before':{'email':'private@example.com'},'ip':'private','created_at':'2026-10-07T12:00:00Z'})
    h.db.distrogrid_audit_events.rows.append({'id':'other-tenant','tenant_id':'tenant-2','action':'secret'})
    response=h.client.get('/api/distrogrid/tenant/activity');assert response.status_code==audit_status,response.text
    if audit_status==200:
        assert all(set(row)<= {'id','action','actor','target','created_at'} for row in response.json()['data'])
        assert 'other-tenant' not in response.text and 'private@example.com' not in response.text

@pytest.mark.parametrize('tier,expected', [('starter',403),('pro',200),('scale',200),('enterprise',200)])
def test_existing_catalog_link_is_pro_tool(harness,tier,expected):
    h=harness;h.db.distrogrid_tenants.rows[0]['portal_plan']=tier;artist_cookie(h)
    response=h.client.get('/api/distrogrid/catalog-transfer/preview');assert response.status_code==expected,response.text


def test_schema_documents_feature_gates_and_csv(harness):
    paths=harness.client.get('/api/distrogrid/v1/openapi.json').json()['paths']
    for route,scope,feature in [('/api/v1/analytics/releases','analytics:read','release_analytics'),('/api/v1/catalog/export','releases:read','catalog_export'),('/api/v1/usage','webhooks:manage','usage_diagnostics')]:
        assert paths[route]['get']['x-required-scopes']==[scope]
        assert paths[route]['get']['x-required-features']==[feature]
    assert 'text/csv' in paths['/api/v1/catalog/export']['get']['responses']['200']['content']


def test_release_analytics_cursor_covers_catalog_without_environment_leaks(harness):
    h=harness;h.db.distrogrid_tenants.rows[0]['api_plan']='growth'
    first=create(h,key='one');second=create(h,key='two')
    expected=sorted([first['id'],second['id']])
    response=h.client.get('/api/distrogrid/v1/analytics/releases?limit=1',headers=headers(h));assert response.status_code==200,response.text
    assert response.json()['data'][0]['release_id']==expected[0] and response.json()['next_cursor']==expected[0]
    response=h.client.get('/api/distrogrid/v1/analytics/releases',params={'limit':1,'after':response.json()['next_cursor']},headers=headers(h));assert response.status_code==200,response.text
    assert response.json()['data'][0]['release_id']==expected[1] and response.json()['next_cursor'] is None


def live_distrogrid_release(h, release_id='dg-release-1', upc='123456789012', **extra):
    row={'_id':release_id,'id':release_id,'title':'Horizon','primary_artists':['Artist'],'upc':upc,'user_id':'artist-1','status':'live',
         'distrogrid_tenant_id':'tenant-1','distrogrid_submitter_id':'artist-1','distrogrid_environment':'live',
         'tracks':[{'title':'Horizon','isrc':'USAAA2600001'}],**extra}
    h.db.releases.rows.append(row);return row

def test_royalty_credit_takes_trb_fee_and_reimport_replaces(harness):
    h=harness;release=live_distrogrid_release(h)
    first=asyncio.run(dg.credit_release_royalty(release,gross_amount=100,period='2026-10',source='test',import_key='k1',stream_count=1000))
    assert first['gross_cents']==10000 and first['fee_cents']==750 and first['amount_cents']==9250
    asyncio.run(dg.credit_release_royalty(release,gross_amount=40,period='2026-10',source='test',import_key='k1'))
    ledger=h.db.distrogrid_royalty_ledger.rows;assert len(ledger)==1 and ledger[0]['amount_cents']==3700 and ledger[0]['fee_cents']==300
    statement=h.db.distrogrid_statements.rows;assert len(statement)==1 and statement[0]['net_cents']==3700 and statement[0]['gross_cents']==4000
    assert asyncio.run(dg.credit_release_royalty({**release,'distrogrid_environment':'test'},gross_amount=5,period='2026-10',source='test')) is None
    assert asyncio.run(dg.credit_release_royalty({'id':'trb-only','user_id':'u'},gross_amount=5,period='2026-10',source='test')) is None
    assert dg.split_royalty_cents(-1000)==(-925,-75)

def test_artist_sees_statements_and_admin_marks_payout_paid(harness):
    h=harness;release=live_distrogrid_release(h);artist_cookie(h)
    asyncio.run(dg.credit_release_royalty(release,gross_amount=200,period='2026-10',source='test',import_key='k2',stream_count=50))
    summary=h.client.get('/api/distrogrid/bank/summary').json();assert summary['available_cents']==18500 and summary['fee_percent']==7.5
    statements=h.client.get('/api/distrogrid/statements').json()['data'];assert statements[0]['net_cents']==18500 and statements[0]['lines'][0]['release_title']=='Horizon'
    csv_response=h.client.get('/api/distrogrid/statements/2026-10.csv');assert csv_response.status_code==200 and '185.00' in csv_response.text and 'Horizon' in csv_response.text
    assert h.client.post('/api/distrogrid/bank/payout-requests',json={'amount_cents':20000}).status_code==422
    payout=h.client.post('/api/distrogrid/bank/payout-requests',json={'amount_cents':10000,'payout_method':'PayPal artist@example.com'});assert payout.status_code==201,payout.text
    assert h.client.get('/api/distrogrid/bank/summary').json()['available_cents']==8500
    h.monkeypatch.setattr(dg,'require_admin',AsyncMock(return_value={'_id':'admin-1'}))
    payout_id=payout.json()['payout']['id']
    paid=h.client.post(f'/api/distrogrid/admin/payout-requests/{payout_id}/decision',json={'decision':'paid','reason':'Paid by PayPal','reference':'PP-1'});assert paid.status_code==200,paid.text
    assert h.client.post(f'/api/distrogrid/admin/payout-requests/{payout_id}/decision',json={'decision':'paid','reason':'again'}).status_code==409
    after=h.client.get('/api/distrogrid/bank/summary').json();assert after['available_cents']==8500 and after['paid_cents']==10000
    royalties=h.client.get('/api/distrogrid/admin/royalties').json();assert royalties['payout_requests'][0]['tenant_name']=='Label' and royalties['statements'][0]['net_cents']==18500

def upload(name,text):
    from fastapi import UploadFile
    return UploadFile(file=io.BytesIO(text.encode()),filename=name)

def test_trb_detailed_royalty_import_credits_distrogrid_artist(harness):
    h=harness;live_distrogrid_release(h)
    csv_text='song name,artist name,net amount,isrc,upc,period,description,quantity\nHorizon,Artist,10.00,USAAA2600001,123456789012,2026-11,Spotify streams,400\n'
    result=asyncio.run(server.process_royalty_report_file(upload('report.csv',csv_text)))
    assert result['matched_rows']==1
    ledger=h.db.distrogrid_royalty_ledger.rows;assert len(ledger)==1 and ledger[0]['amount_cents']==925 and ledger[0]['beneficiary_user_id']=='artist-1' and ledger[0]['period']=='2026-11'
    release=next(row for row in h.db.releases.rows if row['id']=='dg-release-1');assert release['revenue']==10.0

def test_trb_upc_summary_import_credits_distrogrid_artist_once(harness):
    h=harness;live_distrogrid_release(h)
    csv_text='Release Artist,Release Title,Release UPC,Track ISRC,Track Title,Total\nArtist,Horizon,123456789012,USAAA2600001,Horizon,20.00\n'
    for _ in range(2):
        result=asyncio.run(server.process_royalty_report_file(upload('Track Earning Summary October 2026.csv',csv_text)))
        assert result['matched_rows']==1 and result['artist_breakdown'][0]['status']=='distrogrid_credited'
    ledger=h.db.distrogrid_royalty_ledger.rows;assert len(ledger)==1 and ledger[0]['amount_cents']==1850

def test_portal_reporting_scopes_artists_to_their_releases(harness):
    h=harness;live_distrogrid_release(h,streams=1200,revenue=4.5);live_distrogrid_release(h,'dg-release-2','000000000017',distrogrid_submitter_id='someone-else',streams=99,revenue=1)
    artist_cookie(h);report=h.client.get('/api/distrogrid/tenant/reporting').json()
    assert [row['release_id'] for row in report['data']]==['dg-release-1'] and report['total_streams']==1200

class FakeStripe:
    """Minimal stand-in for the Stripe calls DistroGrid billing makes."""
    def __init__(self):self.prices={};self.created=[];self.sessions=[];self.modified=[]
    def obj(self,**data):return dict(data)

def install_fake_stripe(h):
    fake=FakeStripe();import stripe as stripe_module
    h.monkeypatch.setattr(stripe_module,'api_key','sk_test_example')
    def price_list(lookup_keys=None,**_):
        if lookup_keys and len(lookup_keys)>10: raise stripe_module.error.InvalidRequestError('Array lookup_keys exceeded maximum 10 allowed elements.',param='lookup_keys')
        return {'data':[fake.prices[k] for k in (lookup_keys or []) if k in fake.prices]}
    def price_create(**params):
        price={'id':f"price_{len(fake.created)+1}",'unit_amount':params['unit_amount'],'currency':params['currency'],'lookup_key':params['lookup_key']};fake.prices[params['lookup_key']]=price;fake.created.append(params);return price
    h.monkeypatch.setattr(stripe_module.Price,'list',price_list);h.monkeypatch.setattr(stripe_module.Price,'create',price_create)
    h.monkeypatch.setattr(stripe_module.Product,'create',lambda **p:{'id':'prod_1'})
    h.monkeypatch.setattr(stripe_module.Customer,'create',lambda **p:{'id':'cus_1'})
    def session_create(**params):fake.sessions.append(params);return {'id':'cs_1','url':'https://checkout.stripe.com/c/cs_1'}
    h.monkeypatch.setattr(stripe_module.checkout.Session,'create',session_create)
    subscription={'id':'sub_1','status':'active','cancel_at_period_end':False,'items':{'data':[{'id':'si_1','current_period_end':1798761600,'price':{'recurring':{'interval':'month'}}}]}}
    h.monkeypatch.setattr(stripe_module.Subscription,'retrieve',lambda id,**_:subscription)
    h.monkeypatch.setattr(stripe_module.Subscription,'list',lambda **_:{'data':[subscription]})
    def modify(id,**params):
        if getattr(fake,'decline',False) and params.get('payment_behavior')=='error_if_incomplete': raise stripe_module.error.CardError('Your card was declined.',param=None,code='card_declined')
        fake.modified.append(params);subscription.update({k:v for k,v in params.items() if k=='cancel_at_period_end'})
        if 'items' in params:
            by_id={price['id']:(key,price) for key,price in fake.prices.items()}
            subscription['items']={'data':[{'id':f"si_{n+2}",'current_period_end':1798761600,'price':{'id':item['price'],'recurring':{'interval':'year' if by_id[item['price']][0].endswith('_annual') else 'month'}}} for n,item in enumerate(i for i in params['items'] if not i.get('deleted'))]}
        return subscription
    h.monkeypatch.setattr(stripe_module.Subscription,'modify',modify)
    h.monkeypatch.setattr(stripe_module.Invoice,'list',lambda **_:{'data':[{'id':'in_1','number':'DG-1','status':'paid','currency':'usd','amount_due':10000,'amount_paid':10000,'created':1796083200,'hosted_invoice_url':'https://invoice','invoice_pdf':'https://pdf'}]})
    return fake,subscription

def test_label_checkout_uses_plan_prices_and_admin_controls_billing(harness):
    h=harness;fake,subscription=install_fake_stripe(h)
    owner={'id':'owner-1','tenant_id':'tenant-1','status':'active','role':'owner','name':'Owner','email':'owner@example.com','permissions':sorted(dg.ROLE_PERMISSIONS['owner'])}
    h.db.distrogrid_users.rows.append({'_id':'owner-1',**owner})
    token=jwt.encode({'sub':'owner-1','type':'access','aud':'distrogrid','exp':datetime.now(timezone.utc)+timedelta(minutes=5)},'distrogrid-test-secret',algorithm='HS256');h.client.cookies.set(dg.ACCESS_COOKIE,token)
    checkout=h.client.post('/api/distrogrid/tenant/billing/checkout',json={'billing_cycle':'monthly'});assert checkout.status_code==200,checkout.text
    session=fake.sessions[0];assert session['mode']=='subscription' and session['metadata']['distrogrid_tenant_id']=='tenant-1'
    amounts=sorted(params['unit_amount'] for params in fake.created);assert amounts==[10000,14900]
    assert session['success_url'].startswith('https://distrogrid.therecordbase.com/label/admin/workspace/billing')
    tenant=next(row for row in h.db.distrogrid_tenants.rows if row['id']=='tenant-1');tenant['stripe_subscription_id']='sub_1'
    billing=h.client.get('/api/distrogrid/tenant/billing').json();assert billing['subscription_status']=='active' and billing['invoices'][0]['number']=='DG-1' and billing['monthly_value_cents']==24900
    assert h.client.post('/api/distrogrid/tenant/billing/checkout',json={'billing_cycle':'monthly'}).status_code==409
    h.monkeypatch.setattr(dg,'require_admin',AsyncMock(return_value={'_id':'admin-1'}))
    changed=h.client.post('/api/distrogrid/admin/tenants/tenant-1/billing/plan',json={'portal_plan':'pro','api_plan':'launch','billing_cycle':'monthly','reason':'Upgrade'});assert changed.status_code==200,changed.text
    items=fake.modified[-1]['items'];assert {'id':'si_1','deleted':True} in items and fake.modified[-1]['proration_behavior']=='create_prorations'
    assert changed.json()['entitlements']['limits']['portal_submissions_per_year']==5000
    cancelled=h.client.post('/api/distrogrid/admin/tenants/tenant-1/billing/cancel',json={'at_period_end':True,'reason':'Customer request'});assert cancelled.json()['cancel_at_period_end'] is True
    listing=h.client.get('/api/distrogrid/admin/billing').json();assert listing['data'][0]['monthly_value_cents']>0 and listing['stripe_mode']=='test'
    comped=h.client.patch('/api/distrogrid/admin/tenants/tenant-1/billing',json={'billing_exempt':True,'reason':'Partner'});assert comped.json()['billing_exempt'] is True

def test_stripe_webhook_requires_signature_and_syncs_once(harness):
    h=harness;fake,subscription=install_fake_stripe(h)
    h.monkeypatch.setenv('DISTROGRID_STRIPE_WEBHOOK_SECRET','whsec_test')
    assert h.client.post('/api/distrogrid/stripe/webhook',content=b'{}',headers={'stripe-signature':'bad'}).status_code==400
    import stripe as stripe_module
    event={'id':'evt_1','type':'checkout.session.completed','data':{'object':{'id':'cs_1','customer':'cus_9','subscription':'sub_1','metadata':{'distrogrid_tenant_id':'tenant-1'}}}}
    h.monkeypatch.setattr(stripe_module.Webhook,'construct_event',lambda payload,sig,secret:event)
    first=h.client.post('/api/distrogrid/stripe/webhook',content=b'{}',headers={'stripe-signature':'ok'});assert first.json()=={'received':True}
    assert h.client.post('/api/distrogrid/stripe/webhook',content=b'{}',headers={'stripe-signature':'ok'}).json()['duplicate'] is True
    tenant=next(row for row in h.db.distrogrid_tenants.rows if row['id']=='tenant-1');assert tenant['stripe_customer_id']=='cus_9' and tenant['subscription_status']=='active' and tenant['current_period_end'].startswith('2027')

def test_streaming_analytics_import_delivers_to_label_and_artist(harness):
    h=harness;live_distrogrid_release(h);live_distrogrid_release(h,'dg-release-2','000000000017',distrogrid_submitter_id='artist-2',title='Other',tracks=[{'title':'Other','isrc':'USBBB2600002'}])
    h.db.distrogrid_users.rows.append({'_id':'artist-2','id':'artist-2','tenant_id':'tenant-1','status':'active','role':'artist','name':'Two','email':'two@example.com','permissions':sorted(dg.ROLE_PERMISSIONS['artist'])})
    h.db.distrogrid_users.rows.append({'_id':'owner-1','id':'owner-1','tenant_id':'tenant-1','status':'active','role':'owner','name':'Owner','email':'owner@example.com','permissions':sorted(dg.ROLE_PERMISSIONS['owner'])})
    h.monkeypatch.setattr(dg,'require_admin',AsyncMock(return_value={'_id':'admin-1'}))
    sent=AsyncMock();h.monkeypatch.setattr(dg,'notify_analytics_update',sent)
    report=('Reporting Date;Store;Country;Quantity;ISRC;UPC;Track Title\n'
            '2026-11-01;Spotify Premium;US;1,200;USAAA2600001;;Horizon\n'
            '2026-11-01;Spotify Free;US;300;USAAA2600001;;Horizon\n'
            '2026-11-02;Apple Music;GB;50;;000000000017;Other\n'
            '2026-11-02;Spotify;US;999;ZZZZZ9999999;;Unknown song\n'
            'bad-date;Spotify;US;10;USAAA2600001;;Horizon\n')
    files={'file':('trends.csv',report.encode(),'text/csv')}
    preview=h.client.post('/api/distrogrid/admin/analytics/import',files=files,data={'preview':'true'});assert preview.status_code==200,preview.text
    body=preview.json();assert body['preview'] and body['streams_matched']==1550 and body['streams_unmatched']==999 and body['rows_skipped']==1
    assert body['tenants'][0]['name']=='Label' and body['tenants'][0]['artists']==2 and body['unmatched_sample'][0]['identifier']=='ZZZZZ9999999'
    assert not h.db.distrogrid_analytics.rows
    done=h.client.post('/api/distrogrid/admin/analytics/import',files=files,data={'preview':'false','notify':'true'});assert done.status_code==200,done.text
    assert sum(r['streams'] for r in h.db.distrogrid_analytics.rows)==1550 and len(h.db.distrogrid_analytics.rows)==2  # Spotify tiers merge per day/store/country
    sent.assert_called_once();recipients=sent.call_args.args[2]['tenant-1'];assert {r['id'] for r in recipients}=={'artist-1','artist-2','owner-1'}
    owner=next(r for r in h.db.distrogrid_users.rows if r['id']=='owner-1');assert owner.get('analytics_updated_at')
    # Re-uploading the same report replaces instead of doubling.
    h.client.post('/api/distrogrid/admin/analytics/import',files=files,data={'preview':'false','notify':'false'})
    assert sum(r['streams'] for r in h.db.distrogrid_analytics.rows)==1550
    artist_cookie(h);view=h.client.get('/api/distrogrid/tenant/analytics?days=28').json()
    assert view['scope']=='artist' and view['total_streams']==1500 and [r['title'] for r in view['releases']]==['Horizon']
    assert view['platforms'][0]=={'key':'Spotify','streams':1500} and view['countries'][0]['key']=='US' and view['tracks'][0]['isrc']=='USAAA2600001'
    assert view['date_to']=='2026-11-01' and len(view['series'])==28 and view['series'][-1]['streams']==1500
    admin=h.client.get('/api/distrogrid/admin/analytics/overview').json();assert admin['total_streams']==1550 and admin['tenants'][0]['streams']==1550
    imports=h.client.get('/api/distrogrid/admin/analytics/imports').json()['data'];assert len(imports)==2 and imports[0]['streams_matched']==1550
    latest=imports[0]['id'];undo=h.client.post(f'/api/distrogrid/admin/analytics/imports/{latest}/undo');assert undo.status_code==200
    assert not h.db.distrogrid_analytics.rows and h.client.post(f'/api/distrogrid/admin/analytics/imports/{latest}/undo').status_code==409

def test_streaming_analytics_rejects_reports_without_needed_columns(harness):
    h=harness;h.monkeypatch.setattr(dg,'require_admin',AsyncMock(return_value={'_id':'admin-1'}))
    bad=h.client.post('/api/distrogrid/admin/analytics/import',files={'file':('x.csv',b'Store,Quantity\nSpotify,5\n','text/csv')})
    assert bad.status_code==422 and 'ISRC or UPC' in bad.json()['detail']
    assert dg.normalize_analytics_date('Oct 2026')=='2026-10-01' and dg.normalize_analytics_date('11/03/2026')=='2026-11-03' and dg.normalize_analytics_date('2026-10')=='2026-10-01'


def staff_cookie(h, user_id='owner-1', role='owner'):
    if not any(row['id'] == user_id for row in h.db.distrogrid_users.rows):
        h.db.distrogrid_users.rows.append({'_id': user_id, 'id': user_id, 'tenant_id': 'tenant-1', 'status': 'active', 'role': role, 'name': 'Owner', 'email': f'{user_id}@example.com', 'permissions': sorted(dg.ROLE_PERMISSIONS[role])})
    token = jwt.encode({'sub': user_id, 'type': 'access', 'aud': 'distrogrid', 'exp': datetime.now(timezone.utc) + timedelta(minutes=5)}, 'distrogrid-test-secret', algorithm='HS256')
    h.client.cookies.set(dg.ACCESS_COOKIE, token)


BULK_SHEET = ('release_title,release_artist,release_date,genre,artwork_file,artist_email,track_number,track_title,isrc,audio_file,explicit,songwriters,composers\n'
              'Horizon,June Park,2099-03-06,Pop,covers/horizon.png,artist@example.com,2,Low Tide,,02-low-tide.wav,yes,June Park; Ava Ruiz,\n'
              'Horizon,June Park,2099-03-06,Pop,covers/horizon.png,artist@example.com,1,Horizon,USAAA2699001,01-horizon.wav,no,,Leo Grant\n'
              'Broken,Nobody,03/07/2099,,broken.png,ghost@example.com,1,Song,BAD,song.wav,,,\n')


def test_bulk_upload_creates_drafts_attaches_files_and_sends_to_trb(harness):
    h = harness
    artist_cookie(h)
    assert h.client.get('/api/distrogrid/bulk-uploads/template.csv').status_code == 403
    staff_cookie(h)
    template = h.client.get('/api/distrogrid/bulk-uploads/template.csv')
    assert template.status_code == 200 and template.text.startswith('release_title,release_artist')
    files = {'file': ('catalog.csv', BULK_SHEET.encode(), 'text/csv')}
    preview = h.client.post('/api/distrogrid/bulk-uploads/preview', files=files)
    assert preview.status_code == 200, preview.text
    body = preview.json()
    assert body['release_count'] == 2 and body['ready_count'] == 1 and body['track_count'] == 3 and body['yearly_limit'] == 2000
    good, bad = body['releases']
    assert [t['title'] for t in good['tracks']] == ['Horizon', 'Low Tide'] and good['artwork_file'] == 'horizon.png'
    assert good['artist_account']['id'] == 'artist-1' and good['tracks'][1]['writers'][0]['roles'] == ['Composer', 'Lyricist']
    assert any('Genre' in e for e in bad['errors']) and any('ISRC' in e for e in bad['errors']) and any('songwriter' in e for e in bad['errors'])
    assert bad['warnings'] and bad['release_date'] == '2099-03-07'
    assert h.client.post('/api/distrogrid/bulk-uploads', files=files).status_code == 422  # rights not confirmed
    created = h.client.post('/api/distrogrid/bulk-uploads', files=files, data={'rights_confirmed': 'true'})
    assert created.status_code == 201, created.text
    result = created.json()
    assert len(result['created']) == 1 and result['skipped'] == 1
    release_id = result['created'][0]['release_id']
    stored = next(row for row in h.db.releases.rows if row['id'] == release_id)
    assert stored['distrogrid_submitter_id'] == 'artist-1' and stored['distrogrid_bulk_created_by'] == 'owner-1' and stored['status'] == 'draft'
    detail = h.client.get(f"/api/distrogrid/bulk-uploads/{result['import_id']}").json()
    assert detail['releases'][0]['state'] == 'needs_files' and detail['releases'][0]['missing_files'] == ['horizon.png', '01-horizon.wav', '02-low-tide.wav']
    early = h.client.post('/api/distrogrid/bulk-uploads/send', json={'release_ids': [release_id]}).json()
    assert early['sent'] == 0 and 'Artwork' in early['results'][0]['error']
    png = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jY9kAAAAASUVORK5CYII=')
    base = f'/api/distrogrid/bulk-uploads/releases/{release_id}'
    assert h.client.post(base + '/artwork', files={'file': ('horizon.png', png, 'image/png')}).status_code == 200
    for number in (1, 2):
        response = h.client.post(base + f'/tracks/{number}/audio', files={'file': ('song.wav', wav_bytes(), 'audio/wav')})
        assert response.status_code == 200, response.text
    assert h.client.get(f"/api/distrogrid/bulk-uploads/{result['import_id']}").json()['releases'][0]['state'] == 'ready'
    sent = h.client.post('/api/distrogrid/bulk-uploads/send', json={'release_ids': [release_id]})
    assert sent.status_code == 200 and sent.json()['sent'] == 1, sent.text
    stored = next(row for row in h.db.releases.rows if row['id'] == release_id)
    assert stored['status'] == 'pending' and stored['distrogrid_label_status'] == 'approved' and stored['moderation_status'] == 'PENDING'
    assert h.db.distrogrid_portal_release_usage.rows[0]['releases'] == 1
    assert h.client.post(base + '/artwork', files={'file': ('horizon.png', png, 'image/png')}).status_code == 409
    history = h.client.get('/api/distrogrid/bulk-uploads').json()['data']
    assert history[0]['release_count'] == 1 and history[0]['counts'] == {'sent': 1}
    # Sending is the label approval, so the release now has a pre-save page.
    campaign = h.db.presave_campaigns.rows[0]
    assert campaign['release_id'] == release_id and campaign['public_page_url'] == f"https://distrogrid.therecordbase.com/label/p/{campaign['slug']}"
    assert campaign['owner_key'] == 'distrogrid:tenant-1' and campaign['release_date'] == '2099-03-06'


def test_presave_page_collects_fans_for_label_and_artist(harness):
    h = harness
    live_distrogrid_release(h, release_date='2099-05-01', distrogrid_label_status='approved', primary_artists=['June Park'])
    staff_cookie(h)
    listing = h.client.get('/api/distrogrid/tenant/presaves').json()
    assert listing['data'] == [] and listing['available_releases'][0]['release_id'] == 'dg-release-1'
    made = h.client.post('/api/distrogrid/tenant/presaves', json={'release_id': 'dg-release-1'})
    assert made.status_code == 201, made.text
    page = made.json()
    assert page['phase'] == 'pre_save' and page['url'].endswith(f"/label/p/{page['slug']}") and page['slug'].startswith('june-park-horizon')
    again = h.client.post('/api/distrogrid/tenant/presaves', json={'release_id': 'dg-release-1'}).json()
    assert again['id'] == page['id'] and len(h.db.presave_campaigns.rows) == 1
    h.client.cookies.clear()
    public = h.client.get(f"/api/distrogrid/public/presave/{page['slug']}")
    assert public.status_code == 200 and public.json()['brand']['name'] == 'Label' and public.json()['phase'] == 'pre_save'
    signup = h.client.post(f"/api/distrogrid/public/presave/{page['slug']}/signup", json={'email': 'Fan@Example.com', 'platforms': ['apple_music', 'nope']})
    assert signup.status_code == 200
    h.client.post(f"/api/distrogrid/public/presave/{page['slug']}/signup", json={'email': 'fan@example.com'})
    assert len(h.db.presave_campaign_signups.rows) == 1 and h.db.presave_campaign_signups.rows[0]['notification_platforms'] == ['apple_music']
    staff_cookie(h)
    assert h.client.get('/api/distrogrid/tenant/presaves').json()['totals']['fans'] == 1
    fans = h.client.get(f"/api/distrogrid/tenant/presaves/{page['id']}/fans.csv")
    assert fans.status_code == 200 and 'fan@example.com' in fans.text
    updated = h.client.patch(f"/api/distrogrid/tenant/presaves/{page['id']}", json={'description': 'New single', 'platform_links': {'spotify': 'https://open.spotify.com/album/0123456789abcdefABCDEF'}})
    assert updated.status_code == 200 and updated.json()['platform_links']['spotify'].startswith('https://open.spotify.com/')
    assert h.client.patch(f"/api/distrogrid/tenant/presaves/{page['id']}", json={'platform_links': {'spotify': 'https://evil.example.com/x'}}).status_code == 422
    artist_cookie(h)
    mine = h.client.get('/api/distrogrid/tenant/presaves').json()
    assert mine['data'][0]['fans'] == 1
    assert h.client.get(f"/api/distrogrid/tenant/presaves/{page['id']}/fans.csv").status_code == 403
    staff_cookie(h)
    h.client.patch(f"/api/distrogrid/tenant/presaves/{page['id']}", json={'active': False})
    assert h.client.get(f"/api/distrogrid/public/presave/{page['slug']}").status_code == 404
    h.db.distrogrid_tenants.rows[0]['status'] = 'suspended'
    h.client.patch(f"/api/distrogrid/tenant/presaves/{page['id']}", json={'active': True})
    assert h.client.get(f"/api/distrogrid/public/presave/{page['slug']}").status_code == 404


def test_admin_stripe_status_lists_every_plan_price(harness):
    h = harness; fake = install_fake_stripe(h)
    import stripe as stripe_module
    h.monkeypatch.setattr(stripe_module.Account, 'retrieve', lambda **_: {'id': 'acct_1', 'email': 'billing@example.com'})
    h.monkeypatch.setattr(dg, 'require_admin', AsyncMock(return_value={'_id': 'admin-1'}))
    before = h.client.get('/api/distrogrid/admin/billing/stripe').json()
    assert before['error'] is None and len(before['prices']) == 12 and {row['status'] for row in before['prices']} == {'missing'}
    assert h.client.post('/api/distrogrid/admin/billing/stripe/provision').status_code == 200
    after = h.client.get('/api/distrogrid/admin/billing/stripe').json()
    assert after['error'] is None and {row['status'] for row in after['prices']} == {'ready'}
    pro = next(row for row in after['prices'] if row['product'] == 'portal' and row['plan'] == 'pro' and row['cycle'] == 'monthly')
    assert pro['amount_cents'] == 19900


def test_label_presave_pages_skip_spotify_while_paused(harness):
    h = harness
    from backend import presave_campaigns as pc
    h.monkeypatch.setattr(pc, 'S', server)
    h.monkeypatch.setattr(server, 'spotify_is_configured', lambda: True)
    h.monkeypatch.delenv('DISTROGRID_SPOTIFY_PRESAVE', raising=False)
    live_distrogrid_release(h, release_date='2099-05-01', distrogrid_label_status='approved', apple_music_release_url='https://music.apple.com/us/album/horizon/1')
    campaign = asyncio.run(dg.ensure_release_presave('tenant-1', 'dg-release-1'))
    public = h.client.get(f"/api/distrogrid/public/presave/{campaign['slug']}").json()
    assert public['spotify_presave_available'] is False
    assert h.client.post(f"/api/distrogrid/public/presave/{campaign['slug']}/spotify", json={'email': 'fan@example.com', 'consent': True}).status_code == 503
    h.monkeypatch.delenv('SPOTIFY_PRESAVE_ENABLED', raising=False)
    asyncio.run(pc.sync_distrogrid_known_links())
    assert h.db.presave_campaigns.rows[0]['platform_links'] == {'apple_music': 'https://music.apple.com/us/album/horizon/1'}
    staff_cookie(h)
    assert h.client.get('/api/distrogrid/tenant/presaves').json()['spotify_ready'] is False
    h.monkeypatch.setenv('DISTROGRID_SPOTIFY_PRESAVE', 'true')
    assert h.client.get(f"/api/distrogrid/public/presave/{campaign['slug']}").json()['spotify_presave_available'] is True


def test_unpaid_self_serve_portal_is_locked_until_stripe_payment(harness):
    h = harness
    tenant = h.db.distrogrid_tenants.rows[0]; tenant.pop('subscription_status')
    staff_cookie(h)
    me = h.client.get('/api/distrogrid/me').json()
    assert me['payment_required'] == 'first_payment' and me['billing_prices']['monthly']['portal'] == 10000
    blocked = h.client.get('/api/distrogrid/releases')
    assert blocked.status_code == 402 and 'Payment is required' in blocked.json()['detail']
    assert h.client.get('/api/distrogrid/tenant/billing').status_code == 200
    fake = install_fake_stripe(h)[0]
    checkout = h.client.post('/api/distrogrid/tenant/billing/checkout', json={'billing_cycle': 'monthly'})
    assert checkout.status_code == 200 and fake.sessions[0]['mode'] == 'subscription'
    # Live API keys stop too; test keys keep working so the label can keep building.
    live = h.client.get('/api/distrogrid/v1/releases', headers={'Authorization': f"Bearer {h.keys['live']}"})
    assert live.status_code == 402
    assert h.client.get('/api/distrogrid/v1/releases', headers={'Authorization': f"Bearer {h.keys['test']}"}).status_code == 200
    tenant.update(stripe_subscription_id='sub_1', subscription_status='past_due')
    assert h.client.get('/api/distrogrid/me').json()['payment_required'] == 'payment_failed'
    assert h.client.get('/api/distrogrid/releases').status_code == 402
    tenant['subscription_status'] = 'active'
    assert h.client.get('/api/distrogrid/me').json()['payment_required'] is None
    assert h.client.get('/api/distrogrid/releases').status_code == 200


def test_enterprise_and_trb_billed_portals_are_never_locked(harness):
    h = harness
    tenant = h.db.distrogrid_tenants.rows[0]; tenant.pop('subscription_status')
    tenant.update(portal_plan='enterprise', api_plan=None)
    staff_cookie(h)
    assert h.client.get('/api/distrogrid/me').json()['payment_required'] is None
    assert h.client.get('/api/distrogrid/releases').status_code == 200
    tenant.update(portal_plan='starter', billing_exempt=True)
    assert h.client.get('/api/distrogrid/releases').status_code == 200


def test_label_owner_can_cancel_and_resume_subscription(harness):
    h = harness
    fake, subscription = install_fake_stripe(h)
    tenant = h.db.distrogrid_tenants.rows[0]
    tenant.update(portal_plan='starter', stripe_customer_id='cus_1', stripe_subscription_id='sub_1', subscription_status='active', cancel_at_period_end=False)
    staff_cookie(h)
    cancelled = h.client.post('/api/distrogrid/tenant/billing/cancel', json={'reason': 'Too pricey'})
    assert cancelled.status_code == 200, cancelled.text
    assert cancelled.json()['cancel_at_period_end'] is True
    assert fake.modified[-1] == {'cancel_at_period_end': True, 'cancellation_details': {'comment': 'Too pricey'}}
    # The portal stays open until the paid period ends.
    assert h.client.get('/api/distrogrid/me').json()['payment_required'] is None
    resumed = h.client.post('/api/distrogrid/tenant/billing/resume')
    assert resumed.status_code == 200 and resumed.json()['cancel_at_period_end'] is False
    assert h.client.post('/api/distrogrid/tenant/billing/resume').status_code == 409
    # Ending the subscription locks the portal until they subscribe again.
    subscription['status'] = 'canceled'; tenant['subscription_status'] = 'canceled'
    assert h.client.get('/api/distrogrid/me').json()['payment_required'] == 'first_payment'
    assert h.client.post('/api/distrogrid/tenant/billing/cancel', json={}).status_code == 409
    staff_cookie(h, 'finance-1', 'finance')
    assert h.client.post('/api/distrogrid/tenant/billing/cancel', json={}).status_code == 403


def test_label_owner_upgrades_and_downgrades_plan_through_stripe(harness):
    h = harness
    fake, subscription = install_fake_stripe(h)
    tenant = h.db.distrogrid_tenants.rows[0]
    tenant.update(portal_plan='starter', api_plan=None, billing_cycle='monthly', stripe_customer_id='cus_1', stripe_subscription_id='sub_1', subscription_status='active')
    staff_cookie(h)
    billing = h.client.get('/api/distrogrid/tenant/billing').json()
    assert [row['key'] for row in billing['plan_options']] == ['starter', 'pro', 'scale'] and billing['can_change_plan'] is True
    assert set(billing['usage']) == {'artists', 'staff', 'releases_this_year'}
    # Upgrade: charged now, and only applied if the card pays.
    up = h.client.post('/api/distrogrid/tenant/billing/plan', json={'portal_plan': 'pro', 'billing_cycle': 'monthly'})
    assert up.status_code == 200, up.text
    assert up.json()['upgrade'] is True and up.json()['entitlements']['limits']['portal_submissions_per_year'] == 5000
    sent = fake.modified[-1]
    assert sent['proration_behavior'] == 'always_invoice' and sent['payment_behavior'] == 'error_if_incomplete'
    assert sent['items'][0] == {'id': 'si_1', 'deleted': True} and fake.prices['distrogrid_portal_pro_monthly']['id'] == sent['items'][1]['price']
    assert tenant['portal_plan'] == 'pro'
    assert h.client.post('/api/distrogrid/tenant/billing/plan', json={'portal_plan': 'pro', 'billing_cycle': 'monthly'}).status_code == 409
    # Switching to annual bills now too, and the cycle sticks after the Stripe sync.
    annual = h.client.post('/api/distrogrid/tenant/billing/plan', json={'portal_plan': 'pro', 'billing_cycle': 'annual'})
    assert annual.status_code == 200 and annual.json()['billing_cycle'] == 'annual'
    assert fake.modified[-1]['proration_behavior'] == 'always_invoice'
    # Downgrade: credited on the next invoice, no immediate charge.
    down = h.client.post('/api/distrogrid/tenant/billing/plan', json={'portal_plan': 'starter', 'billing_cycle': 'annual'})
    assert down.status_code == 200 and down.json()['upgrade'] is False
    assert fake.modified[-1]['proration_behavior'] == 'create_prorations' and 'payment_behavior' not in fake.modified[-1]
    assert tenant['portal_plan'] == 'starter'


def test_plan_change_is_refused_when_card_declines_or_usage_is_over_the_new_limit(harness):
    h = harness
    fake, subscription = install_fake_stripe(h)
    tenant = h.db.distrogrid_tenants.rows[0]
    tenant.update(portal_plan='pro', api_plan=None, billing_cycle='monthly', stripe_customer_id='cus_1', stripe_subscription_id='sub_1', subscription_status='active')
    staff_cookie(h)
    fake.decline = True
    declined = h.client.post('/api/distrogrid/tenant/billing/plan', json={'portal_plan': 'scale', 'billing_cycle': 'monthly'})
    assert declined.status_code == 502 and 'declined' in declined.json()['detail']
    assert tenant['portal_plan'] == 'pro'
    fake.decline = False
    for n in range(51):
        h.db.distrogrid_artists.rows.append({'id': f'artist-{n}', 'tenant_id': tenant['id'], 'status': 'active', 'name': f'A{n}'})
    blocked = h.client.post('/api/distrogrid/tenant/billing/plan', json={'portal_plan': 'starter', 'billing_cycle': 'monthly'})
    assert blocked.status_code == 409 and '50 active artists' in blocked.json()['detail']
    assert tenant['portal_plan'] == 'pro'
    tenant['subscription_status'] = 'past_due'
    assert h.client.post('/api/distrogrid/tenant/billing/plan', json={'portal_plan': 'scale', 'billing_cycle': 'monthly'}).status_code == 409


def test_unpaid_portal_picks_plan_before_checkout_and_enterprise_is_fixed(harness):
    h = harness
    fake, _ = install_fake_stripe(h)
    tenant = h.db.distrogrid_tenants.rows[0]; tenant.pop('subscription_status')
    tenant.update(portal_plan='starter', api_plan=None, billing_cycle='monthly')
    staff_cookie(h)
    me = h.client.get('/api/distrogrid/me').json()
    assert me['payment_required'] == 'first_payment' and [row['key'] for row in me['plan_options']] == ['starter', 'pro', 'scale']
    picked = h.client.post('/api/distrogrid/tenant/billing/plan', json={'portal_plan': 'scale', 'billing_cycle': 'annual'})
    assert picked.status_code == 200 and not fake.modified and tenant['portal_plan'] == 'scale'
    assert h.client.post('/api/distrogrid/tenant/billing/checkout', json={'billing_cycle': 'annual'}).status_code == 200
    assert fake.sessions[-1]['line_items'][0]['price'] == fake.prices['distrogrid_portal_scale_annual']['id']
    tenant.update(portal_plan='enterprise')
    assert h.client.post('/api/distrogrid/tenant/billing/plan', json={'portal_plan': 'pro', 'billing_cycle': 'monthly'}).status_code == 409
    tenant.update(portal_plan='starter')
    staff_cookie(h, 'finance-1', 'finance')
    assert h.client.post('/api/distrogrid/tenant/billing/plan', json={'portal_plan': 'pro', 'billing_cycle': 'monthly'}).status_code == 403
