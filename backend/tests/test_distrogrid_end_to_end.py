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
    tenant={'id':'tenant-1','status':'active','api_plan':'launch','portal_plan':'starter','company_name':'Label','portal_slug':'label'}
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
