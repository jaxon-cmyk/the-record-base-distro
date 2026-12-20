"""Enterprise API gates, scoped ownership, keys, quotas and generated documentation."""
import json
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock
from datetime import timedelta
from contextlib import asynccontextmanager
import pytest
from fastapi import HTTPException
from starlette.requests import Request
from pydantic import ValidationError
from pymongo.errors import DuplicateKeyError
from backend import ffm_site as F,ffm_api as A
from backend.tests.test_ffm_site import isolated,account_admin,EditableAccounts
from backend.tests.test_presave_campaigns import Collection,matches

class Data(Collection):
    async def find_one(self,query,projection=None):
        for row in self.docs:
            if matches(row,query) and all(not (isinstance(value,dict) and '$gt' in value and (row.get(key) is None or row[key]<=value['$gt'])) for key,value in query.items()):return dict(row)
        return None
    async def insert_one(self,row):
        if '_id' in row and any(v.get('_id')==row['_id'] for v in self.docs):raise DuplicateKeyError('unique id')
        self.docs.append(dict(row))
    async def update_one(self,query,changes,**kwargs):
        result=await self.find_one(query)
        await super().update_one(query,changes,**kwargs)
        return SimpleNamespace(matched_count=bool(result))
    async def find_one_and_update(self,query,changes,**kwargs):
        row=next((v for v in self.docs if matches(v,query)),None)
        if row is None:
            row={**query,**changes.get('$setOnInsert',{})};self.docs.append(row)
        for k,v in changes.get('$inc',{}).items():row[k]=row.get(k,0)+v
        row.update(changes.get('$set',{}));return dict(row)
    async def delete_one(self,query):self.docs=[row for row in self.docs if not matches(row,query)]

@pytest.fixture
def api_company(monkeypatch):
    owner={'id':'company-a','_id':'company-a','name':'Company','email':'company@example.com','status':'active','email_verified':True,'admin_plan_override':{'plan':'enterprise'},'enterprise_api_enabled':True}
    token='trb_ffm_live_'+'a'*48
    server=SimpleNamespace(get_jwt_secret=lambda:'test-api-secret')
    monkeypatch.setattr(F,'S',server)
    record={'id':'key-a','owner_id':owner['id'],'name':'Production','token_hash':F.digest(token),'prefix':token[:20],'scopes':A.DEFAULT_SCOPES.copy(),'workspace_ids':[],'created_at':F.now().isoformat(),'expires_at':(F.now()+timedelta(days=90)).isoformat()}
    db=SimpleNamespace(ffm_users=Data([owner]),ffm_artist_folders=Data([{'id':'folder-a','owner_id':owner['id'],'name':'Artist'},{'id':'foreign','owner_id':'company-b','name':'Other Artist'}]),ffm_api_keys=Data([record]),ffm_api_usage=Data(),ffm_api_idempotency=Data(),ffm_business_audit=Data())
    server.db=db
    @asynccontextmanager
    async def lock(_):yield
    monkeypatch.setattr(A.B,'owner_lock',lock)
    return db,owner,record,token

def request(token='',workspace='',method='GET',body=b'',idem=''):
    headers=[]
    if token:headers.append((b'authorization',('Bearer '+token).encode()))
    if workspace:headers.append((b'x-ffm-workspace',workspace.encode()))
    if idem:headers.append((b'idempotency-key',idem.encode()))
    result=Request({'type':'http','method':method,'path':'/api/ffm/v1/links','headers':headers})
    result._body=body
    return result

@pytest.mark.asyncio
async def test_api_requires_bearer_even_with_browser_cookie(api_company):
    req=request();req.scope['headers'].append((b'cookie',b'ffm_session=browser'))
    with pytest.raises(HTTPException) as exc:await A.authenticate(req,'links.read')
    assert exc.value.status_code==401

@pytest.mark.asyncio
@pytest.mark.parametrize('change',[{'enterprise_api_enabled':False},{'status':'suspended'},{'email_verified':False},{'admin_plan_override':{'plan':'pro_marketer'}}])
async def test_api_admin_switch_and_enterprise_checked_every_request(api_company,change):
    db,owner,_,token=api_company
    assert (await A.authenticate(request(token),'links.read'))['id']=='key-a'
    db.ffm_users.docs[0].update(change)
    with pytest.raises(HTTPException) as exc:await A.authenticate(request(token),'links.read')
    assert exc.value.status_code==403

@pytest.mark.asyncio
async def test_scope_and_foreign_workspace_rejected(api_company):
    _,_,_,token=api_company
    for scope,workspace,status in [('analytics.read','',403),('links.read','foreign',404)]:
        with pytest.raises(HTTPException) as exc:await A.authenticate(request(token,workspace),scope)
        assert exc.value.status_code==status

@pytest.mark.asyncio
async def test_restricted_key_cannot_fall_back_to_root(api_company):
    db,_,_,token=api_company;db.ffm_api_keys.docs[0]['workspace_ids']=['folder-a']
    with pytest.raises(HTTPException) as exc:await A.authenticate(request(token),'links.read')
    assert exc.value.status_code==403
    req=request(token,'folder-a');await A.authenticate(req,'links.read')
    actor=await F.current_user(req)
    assert actor['id']=='company-a' and req.state.ffm_api_workspace=='folder-a'

@pytest.mark.asyncio
@pytest.mark.parametrize('field,value',[('revoked_at','2026-01-01'),('expires_at','2020-01-01')])
async def test_revoked_and_expired_keys_rejected(api_company,field,value):
    db,_,_,token=api_company;db.ffm_api_keys.docs[0][field]=value
    with pytest.raises(HTTPException) as exc:await A.authenticate(request(token),'links.read')
    assert exc.value.status_code==401

@pytest.mark.asyncio
async def test_quota_has_retry_after(api_company):
    db,_,_,token=api_company
    for _ in range(60):await A.authenticate(request(token),'links.read')
    with pytest.raises(HTTPException) as exc:await A.authenticate(request(token),'links.read')
    assert exc.value.status_code==429 and exc.value.headers['Retry-After']=='60'

@pytest.mark.asyncio
async def test_key_secret_only_returned_once_and_owner_checked(api_company,monkeypatch):
    db,owner,_,_=api_company;monkeypatch.setattr(F,'current_user',AsyncMock(return_value=owner))
    created=await A.create_key(A.KeyInput(name='New production'),request(method='POST'))
    stored=await db.ffm_api_keys.find_one({'id':created['id']})
    assert stored['token_hash']==F.digest(created['key']) and 'key' not in stored and created['key'] not in json.dumps(db.ffm_api_keys.docs)
    with pytest.raises(HTTPException):await A.create_key(A.KeyInput(name='Foreign',workspace_ids=['foreign']),request(method='POST'))
    await A.revoke_key(created['id'],request(method='POST'))
    with pytest.raises(HTTPException) as exc:await A.authenticate(request(created['key']),'links.read')
    assert exc.value.status_code==401
    owner['id']='company-b'
    with pytest.raises(HTTPException) as exc:await A.revoke_key('key-a',request(method='POST'))
    assert exc.value.status_code==404

@pytest.mark.asyncio
async def test_idempotency_replays_once_and_rejects_changed_payload(api_company):
    _,_,record,token=api_company
    req=request(token,method='POST',body=b'{"title":"A"}',idem='example-001');req.state.ffm_api_key=record;req.state.ffm_api_workspace='company-a'
    operation=AsyncMock(return_value={'id':'one'})
    assert await A.idempotent(req,operation)=={'id':'one'}
    assert await A.idempotent(req,operation)=={'id':'one'}
    operation.assert_awaited_once()
    req._body=b'{"title":"B"}'
    with pytest.raises(HTTPException) as exc:await A.idempotent(req,operation)
    assert exc.value.status_code==409

@pytest.mark.asyncio
async def test_admin_can_set_company_api_and_user_limit(account_admin):
    db,user=account_admin
    result=await F.admin_account_status(user['id'],F.AccountUpdate(plan_override='enterprise',enterprise_team_limit=42,enterprise_api_enabled=True,revision=0),None)
    assert result['account']['enterprise_api_enabled'] is True and result['account']['enterprise_team_limit']==42
    audit=db.ffm_users.docs[0]['admin_edit_history'][0]
    assert audit['after']['enterprise_api_enabled'] is True
    assert audit['after']['enterprise_team_limit']==42

@pytest.mark.parametrize('field,value',[('enterprise_team_limit',0),('enterprise_team_limit',251)])
def test_invalid_admin_controls(field,value):
    if value is not None:
        with pytest.raises(ValidationError):F.AccountUpdate(**{field:value})

@pytest.mark.asyncio
async def test_documented_examples_and_generated_openapi_contract():
    examples=json.loads(Path('frontend/src/ffm/apiExamples.json').read_text())
    A.LinkInput(**examples['link']);A.BioInput(**examples['bio']);A.B.FolderInput(**examples['folder'])
    schema=await A.schema()
    paths=schema['paths']
    assert paths['/api/ffm/v1/links']['post']['responses'].get('201')
    assert paths['/api/ffm/v1/links']['post']['x-required-scope']=='links.write'
    assert paths['/api/ffm/v1/links']['get']['responses']['200']['content']['application/json']['schema']['$ref'].endswith('/LinkList')
    assert paths['/api/ffm/v1/links/{link_id}']['put']['requestBody']
    assert paths['/api/ffm/v1/bio']['put']['requestBody']
    assert paths['/api/ffm/v1/folders']['post']['security']==[{'CompanyApiKey':[]}]
    assert all(path.startswith('/api/ffm/v1/') for path in paths)
    assert schema['components']['schemas']['LinkInput']['additionalProperties'] is False
    def check_refs(value):
        if isinstance(value,dict):
            if '$ref' in value:
                ref=schema
                for part in value['$ref'][2:].split('/'):ref=ref[part]
            for child in value.values():check_refs(child)
        elif isinstance(value,list):
            for child in value:check_refs(child)
    check_refs(schema)
    with pytest.raises(ValidationError):A.KeyInput(name='Unsupported',scopes=['billing.write'])
    with pytest.raises(ValidationError):A.LinkInput(**examples['link'],unexpected='reject')

@pytest.mark.asyncio
async def test_admin_cannot_send_null_enterprise_switch(account_admin):
    _,user=account_admin
    with pytest.raises(HTTPException) as exc:await F.admin_account_status(user['id'],F.AccountUpdate(enterprise_api_enabled=None,revision=0),None)
    assert exc.value.status_code==422

@pytest.mark.asyncio
async def test_quota_first_request_race_retries_atomic_increment(api_company,monkeypatch):
    db,_,_,token=api_company
    original=db.ffm_api_usage.find_one_and_update
    calls=[]
    async def racing(query,changes,**kwargs):
        calls.append(kwargs.get('upsert',False))
        if len(calls)==1:
            await original(query,changes,**kwargs)
            raise DuplicateKeyError('concurrent insert')
        return await original(query,changes,**kwargs)
    monkeypatch.setattr(db.ffm_api_usage,'find_one_and_update',racing)
    req=request(token)
    await A.authenticate(req,'links.read')
    assert calls==[True,False,True]
    assert req.state.ffm_api_remaining==58

@pytest.mark.asyncio
async def test_uncertain_write_outcome_never_repeats_mutation(api_company):
    from pymongo.errors import AutoReconnect
    db,_,record,token=api_company
    req=request(token,method='POST',body=b'{}',idem='uncertain-001')
    req.state.ffm_api_key=record;req.state.ffm_api_workspace='company-a'
    operation=AsyncMock(side_effect=AutoReconnect('connection lost after write'))
    with pytest.raises(AutoReconnect):await A.idempotent(req,operation)
    with pytest.raises(HTTPException) as exc:await A.idempotent(req,operation)
    assert exc.value.status_code==409 and exc.value.headers['Retry-After']=='5'
    operation.assert_awaited_once()
    assert db.ffm_api_idempotency.docs[0]['status']=='pending'

@pytest.mark.asyncio
async def test_database_outage_returns_retryable_response_without_private_details(monkeypatch):
    from fastapi import FastAPI
    from httpx import AsyncClient,ASGITransport
    from pymongo.errors import AutoReconnect
    app=FastAPI();app.include_router(A.v1)
    monkeypatch.setattr(A,'authenticate',AsyncMock(side_effect=AutoReconnect('private database hostname')))
    async with AsyncClient(transport=ASGITransport(app=app),base_url='https://example.com') as client:
        response=await client.get('/v1/links')
    assert response.status_code==503 and response.headers['retry-after']=='5'
    assert response.json()['request_id']==response.headers['x-request-id']
    assert 'private database' not in response.text

@pytest.mark.asyncio
async def test_analytics_includes_signup_only_campaign_and_no_private_fields(api_company,monkeypatch):
    db,owner,_,token=api_company
    class Cursor:
        async def to_list(self,_):return [{'id':'signup-only','title':'Quiet campaign','signup_stats':[{'signups':3,'spotify_connected':2,'spotify_saved':1}]}]
    aggregate=__import__('unittest.mock',fromlist=['Mock']).Mock(return_value=Cursor())
    db.ffm_presave_campaigns=SimpleNamespace(aggregate=aggregate)
    base={'visits':0,'clicks':0,'unique_visitors':0,'conversions':0,'ctr':0,'history_days':28,'plan_history_days':0,'campaigns':[],'services':{},'referrers':{},'channels':{},'timeline':[],'bio':{'visits':0,'clicks':0},'totals':{'visits':0,'clicks':0}}
    monkeypatch.setattr(F,'analytics',AsyncMock(return_value=base))
    monkeypatch.setattr(F,'workspace_user',AsyncMock(return_value=owner))
    result=await A.analytics(request(token),28,'')
    assert result['presaves']=={'signups':3,'spotify_connected':2,'spotify_saved':1}
    assert result['campaigns'][0]['visits']==0 and result['campaigns'][0]['signups']==3
    assert result['workspace_id']==owner['id']
    assert aggregate.call_args.args[0][0]=={'$match':{'owner_key':owner['id']}}
    assert '$gte' in str(aggregate.call_args.args[0])
    A.AnalyticsOutput.model_validate(result)
