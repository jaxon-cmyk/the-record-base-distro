"""Real service permission boundaries, folder ownership, seat caps and price preservation."""
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock
from datetime import timedelta
from contextlib import asynccontextmanager
import pytest
from fastapi import HTTPException
from starlette.requests import Request
from backend import ffm_site as F, ffm_business as B, ffm_presaves as C
from backend.tests.test_presave_campaigns import Collection

class DBCollection(Collection):
    async def insert_one(self,row):self.docs.append(dict(row));return SimpleNamespace(inserted_id='test')
    async def update_one(self,query,changes,upsert=False):
        exists=await self.find_one(query)
        await super().update_one(query,changes,upsert)
        return SimpleNamespace(matched_count=bool(exists))

@pytest.fixture
def business(monkeypatch):
    owner={'id':'owner','_id':'owner','name':'Label','email':'label@example.com','email_verified':True,'status':'active','admin_plan_override':{'plan':'marketer'}}
    actor={'id':'collaborator','_id':'collaborator','name':'Editor','email':'editor@example.com','email_verified':True,'status':'active','plan':'free'}
    folder={'id':'folder_a','owner_id':'owner','name':'Artist A'}
    other={'id':'folder_b','owner_id':'owner','name':'Artist B'}
    grant={'id':'member','owner_id':'owner','user_id':'collaborator','email':actor['email'],'active':True,'scope':'folders','folder_ids':['folder_a'],'role':'viewer','audience_access':False}
    db=SimpleNamespace(ffm_users=DBCollection([owner,actor]),ffm_artist_folders=DBCollection([folder,other]),ffm_team_members=DBCollection([grant]),ffm_team_invites=DBCollection(),ffm_business_audit=DBCollection())
    monkeypatch.setattr(F,'S',SimpleNamespace(db=db,get_jwt_secret=lambda:'test-secret'))
    monkeypatch.setattr(F,'current_user',AsyncMock(return_value=actor))
    @asynccontextmanager
    async def lock(_):yield
    monkeypatch.setattr(B,'owner_lock',lock)
    return db,owner,actor,grant

def request(workspace='folder_a',method='GET'):
    return Request({'type':'http','method':method,'path':'/api/ffm/pre-save-campaigns','headers':[(b'x-ffm-workspace',workspace.encode())]})

@pytest.mark.asyncio
async def test_folder_context_preserves_owner_plan_and_scopes_identity(business):
    db,owner,actor,grant=business
    value=await B.context(request())
    assert value['id']=='folder_a' and value['_id']=='folder_a'
    assert value['_account_id']=='owner' and value['_actor_id']=='collaborator'
    assert F.plan_id(value)=='marketer' and value['name']=='Artist A'
    for key in ('folder_b','owner'):
        with pytest.raises(HTTPException) as exc:await B.context(request(key))
        assert exc.value.status_code==403

@pytest.mark.asyncio
async def test_viewer_cannot_mutate_or_read_contacts(business):
    for method in ('POST','PUT','PATCH','DELETE'):
        with pytest.raises(HTTPException) as exc:await B.context(request(method=method))
        assert exc.value.status_code==403
    with pytest.raises(HTTPException):await B.context(request(),permission='audience')

@pytest.mark.asyncio
async def test_editor_contact_permission_is_independent(business):
    db,*_=business;db.ffm_team_members.docs[0].update(role='editor')
    assert (await B.context(request(method='PUT')))['_workspace_role']=='editor'
    with pytest.raises(HTTPException):await B.context(request(),permission='audience')
    db.ffm_team_members.docs[0]['audience_access']=True
    assert (await B.context(request(),permission='audience'))['_audience_access']

@pytest.mark.asyncio
async def test_revocation_and_downgrade_remove_access_immediately(business):
    db,*_=business;db.ffm_team_members.docs[0]['active']=False
    with pytest.raises(HTTPException):await B.context(request())
    db.ffm_team_members.docs[0]['active']=True;db.ffm_users.docs[0]['admin_plan_override']={'plan':'basic'}
    with pytest.raises(HTTPException):await B.context(request())

@pytest.mark.asyncio
async def test_workspaces_do_not_disclose_other_folder_names(business):
    result=await B.workspaces(request())
    assert {v['id'] for v in result['items']}=={'collaborator','folder_a'}

@pytest.mark.asyncio
async def test_unverified_collaborator_cannot_use_grant(business):
    _,_,actor,_=business;actor['email_verified']=False
    with pytest.raises(HTTPException):await B.context(request())

@pytest.mark.asyncio
async def test_owner_folder_access_uses_separate_content_key(business,monkeypatch):
    _,owner,_,_=business;monkeypatch.setattr(F,'current_user',AsyncMock(return_value=owner))
    value=await B.context(request('folder_b',method='PUT'))
    assert value['id']=='folder_b' and value['_workspace_role']=='owner'

@pytest.mark.asyncio
async def test_invitation_ownership_and_seat_caps(business):
    db,owner,*_=business
    with pytest.raises(HTTPException):await B.validate_grant(B.GrantInput(email='a@example.com',folder_ids=['foreign']),owner)
    for i in range(3):db.ffm_team_invites.docs.append({'id':str(i),'owner_id':'owner','email':f'a{i}@example.com','scope':'account','status':'pending','expires_at':(F.now()+timedelta(days=1)).isoformat()})
    with pytest.raises(HTTPException) as exc:await B.validate_grant(B.GrantInput(email='extra@example.com',scope='account'),owner)
    assert exc.value.status_code==403

@pytest.mark.asyncio
async def test_wrong_email_cannot_accept_invite(business):
    db,*_=business;token='a'*40
    db.ffm_team_invites.docs=[{'id':'i','owner_id':'owner','email':'other@example.com','token_hash':F.digest(token),'status':'pending','expires_at':(F.now()+timedelta(days=1)).isoformat()}]
    with pytest.raises(HTTPException) as exc:await B.accept(B.AcceptInput(token=token),request(method='POST'))
    assert exc.value.status_code==404 and len(db.ffm_team_members.docs)==1

@pytest.mark.asyncio
async def test_accepted_invite_is_single_use_and_has_no_extra_permissions(business):
    db,owner,actor,_=business;db.ffm_team_members.docs=[];token='b'*40
    db.ffm_team_invites.docs=[{'id':'i','owner_id':'owner','email':actor['email'],'token_hash':F.digest(token),'status':'pending','expires_at':(F.now()+timedelta(days=1)).isoformat(),'role':'viewer','scope':'folders','folder_ids':['folder_a'],'audience_access':False}]
    result=await B.accept(B.AcceptInput(token=token),request(method='POST'))
    assert result['workspace_id']=='folder_a' and db.ffm_team_members.docs[0]['role']=='viewer'
    with pytest.raises(HTTPException):await B.accept(B.AcceptInput(token=token),request(method='POST'))
    assert db.ffm_team_invites.docs[0]['status']=='accepted'

@pytest.mark.asyncio
async def test_grant_can_be_restricted_and_revoked_only_by_owner(business,monkeypatch):
    db,owner,actor,_=business
    with pytest.raises(HTTPException):await B.revoke_member('member',request(method='POST'))
    monkeypatch.setattr(F,'current_user',AsyncMock(return_value=owner))
    await B.edit_member('member',B.GrantInput(email=actor['email'],role='editor',folder_ids=['folder_b']),request(method='PATCH'))
    assert db.ffm_team_members.docs[0]['folder_ids']==['folder_b']
    await B.revoke_member('member',request(method='POST'))
    assert not db.ffm_team_members.docs[0]['active']

def test_enterprise_admin_override_and_prices():
    data=F.AccountUpdate(plan_override='enterprise',enterprise_team_limit=42)
    user={'admin_plan_override':{'plan':data.plan_override},'enterprise_team_limit':data.enterprise_team_limit}
    assert B.limits(user)['account_seats']==42
    assert [F.PLANS[k]['amount'] for k in ('basic','artist','pro','marketer','pro_marketer')]==[500,1200,2500,4900,9900]
    assert F.PLANS['enterprise']['contact_sales'] and F.PLANS['enterprise']['amount'] is None

@pytest.mark.asyncio
async def test_enterprise_checkout_never_calls_stripe(business,monkeypatch):
    _,owner,*_=business;monkeypatch.setattr(F,'current_user',AsyncMock(return_value=owner));monkeypatch.setattr(F,'throttle',AsyncMock())
    client=Mock();monkeypatch.setattr(F,'stripe_client',client)
    with pytest.raises(HTTPException) as exc:await F.prepare_checkout(F.CheckoutInput(plan='enterprise'),request(method='POST'))
    assert exc.value.status_code==422;client.assert_not_called()

@pytest.mark.asyncio
async def test_legacy_price_still_resolves_entitlement(business):
    db,owner,*_=business;db.ffm_users.docs[0]['stripe_customer_id']='cus_legacy'
    catalog=SimpleNamespace(find_one=AsyncMock(return_value={'id':'artist','price_id':'new','legacy_price_ids':['old']}));db.ffm_billing_catalog=catalog
    await F.apply_subscription({'id':'sub_legacy','customer':'cus_legacy','metadata':{'application':'trb_links','ffm_user_id':'owner'},'items':{'data':[{'price':{'id':'old'},'current_period_end':int((F.now()+timedelta(days=30)).timestamp())}]},'status':'active'})
    assert db.ffm_users.docs[0]['plan']=='artist'
    query=catalog.find_one.call_args.args[0]
    assert query['$or'][1]=={'legacy_price_ids':{'$in':['old']}}
