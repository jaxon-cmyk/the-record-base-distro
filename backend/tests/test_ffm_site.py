"""Plan enforcement, account isolation and trusted billing activation for TRB Links."""
from types import SimpleNamespace
from datetime import timedelta
from unittest.mock import AsyncMock
import pytest
from fastapi import HTTPException
from starlette.requests import Request
from pydantic import ValidationError
from backend import ffm_site as f, ffm_bio as b, ffm_presaves as c
from backend.tests.test_presave_campaigns import Collection,campaign

@pytest.fixture
def isolated(monkeypatch):
    user={'id':'ffm-a','_id':'ffm-a','email':'artist@example.com','name':'Artist','status':'active','email_verified':True,'plan':'free','subscription_status':'none'}
    db=SimpleNamespace(ffm_users=Collection([user]),ffm_presave_campaigns=Collection(),ffm_bio_links=Collection(),ffm_bio_link_signups=Collection(),ffm_presave_campaign_signups=Collection(),ffm_billing_catalog=Collection(),ffm_settings=Collection(),users=Collection([{'id':'main-a','plan':'label'}]))
    server=SimpleNamespace(db=db,get_jwt_secret=lambda:'test-secret',spotify_is_configured=lambda:False)
    monkeypatch.setattr(f,'S',server)
    return db,user

def test_only_current_paid_subscription_grants_plan(isolated):
    _,user=isolated
    assert f.plan_id(user)=='free'
    user.update(plan='pro',subscription_status='active',subscription_expires_at=(f.now()+timedelta(days=1)).isoformat())
    assert f.plan_id(user)=='pro'
    user['subscription_expires_at']=(f.now()-timedelta(seconds=1)).isoformat()
    assert f.plan_id(user)=='free'
    user.update(subscription_expires_at=None,subscription_status='past_due')
    assert f.plan_id(user)=='free'

@pytest.mark.parametrize('fields',[{'email_verified':False},{'status':'suspended'}])
def test_publishing_requires_active_verified_account(isolated,fields):
    _,user=isolated;user.update(fields)
    with pytest.raises(HTTPException) as exc:f.require_publish(user)
    assert exc.value.status_code==403

def test_verified_free_can_publish(isolated):
    _,user=isolated
    f.require_publish(user)
    assert f.ffm_platforms(user)==['spotify']
    user.update(plan='basic',subscription_status='active')
    assert len(f.ffm_platforms(user))==3

@pytest.mark.asyncio
async def test_free_store_discovery_never_calls_provider(isolated):
    _,user=isolated
    with pytest.raises(HTTPException) as exc:await f.CampaignAdapter().reserve_ffm_lookup(user['id'])
    assert exc.value.status_code==403

@pytest.mark.asyncio
async def test_audience_ownership_and_free_email_gating(isolated,monkeypatch):
    db,user=isolated
    db.ffm_presave_campaigns.docs=[campaign(id='mine',owner_key=user['id']),campaign(id='other',owner_key='ffm-b')]
    db.ffm_presave_campaign_signups.docs=[{'id':'a','campaign_id':'mine','email':'mine@example.com','created_at':'2026-10-15'},{'id':'b','campaign_id':'other','email':'private@example.com','created_at':'2026-10-15'}]
    monkeypatch.setattr(f,'current_user',AsyncMock(return_value=user))
    result=await f.audience(None)
    assert result['total_collected']==1 and result['items']==[]
    user.update(plan='basic',subscription_status='active')
    result=await f.audience(None)
    assert [row['email'] for row in result['items']]==['mine@example.com']

@pytest.mark.asyncio
async def test_billing_uses_price_and_customer_ownership(isolated):
    db,user=isolated;user['stripe_customer_id']='cus_ffm';db.ffm_users.docs=[user]
    db.ffm_billing_catalog.docs=[{'id':'pro','price_id':'price_pro','active':True}]
    subscription={'id':'sub_ffm','customer':'cus_other','metadata':{'application':'trb_links','ffm_user_id':user['id']},'items':{'data':[{'price':{'id':'price_pro'},'current_period_end':int((f.now()+timedelta(days=30)).timestamp())}]},'status':'active'}
    await f.apply_subscription(subscription)
    assert db.ffm_users.docs[0]['plan']=='free'
    subscription['customer']='cus_ffm';await f.apply_subscription(subscription)
    assert db.ffm_users.docs[0]['plan']=='pro'
    assert db.users.docs==[{'id':'main-a','plan':'label'}]

@pytest.mark.asyncio
async def test_unrelated_stripe_subscription_ignored(isolated):
    db,_=isolated
    await f.apply_subscription({'metadata':{'application':'distribution'}})
    assert db.ffm_users.docs[0]['plan']=='free'

@pytest.mark.asyncio
async def test_invalid_webhook_cannot_activate_plan(isolated,monkeypatch):
    db,_=isolated
    monkeypatch.setattr(f,'settings',AsyncMock(return_value={'stripe_webhook_secret_encrypted':'bad'}))
    request=Request({'type':'http','method':'POST','path':'/','headers':[]})
    with pytest.raises(HTTPException) as exc:await f.billing_webhook(request)
    assert exc.value.status_code==400
    assert db.ffm_users.docs[0]['plan']=='free'

@pytest.mark.asyncio
async def test_unverified_campaign_hidden(isolated,monkeypatch):
    db,user=isolated;user['email_verified']=False;db.ffm_users.docs=[user]
    adapter=f.CampaignAdapter();adapter.db=SimpleNamespace(presave_campaigns=Collection([campaign(owner_key=user['id'])]))
    monkeypatch.setattr(c,'S',adapter)
    with pytest.raises(HTTPException) as exc:await c.public_campaign('next-song')
    assert exc.value.status_code==404

@pytest.mark.asyncio
async def test_cross_owner_campaign_edit_hidden(monkeypatch):
    monkeypatch.setattr(c,'S',SimpleNamespace(db=SimpleNamespace(presave_campaigns=Collection([campaign()]))))
    with pytest.raises(HTTPException) as exc:await c.owned('campaign-1',{'_id':'someone-else'})
    assert exc.value.status_code==404


def test_origin_check_blocks_other_sites():
    req=Request({'type':'http','method':'POST','path':'/','headers':[(b'origin',b'https://evil.example')]})
    with pytest.raises(HTTPException):f.check_origin(req)

@pytest.mark.parametrize('model',[f.Signup,f.PasswordReset,f.Login])
def test_password_bcrypt_byte_limit(model):
    with pytest.raises(ValidationError):model(name='Test',email='artist@example.com',password='🌟'*24,token='x'*30)

def test_fan_token_encryption_round_trip(isolated,monkeypatch):
    monkeypatch.setattr(c,'S',f.CampaignAdapter())
    encrypted=c.encode_token('test-only-refresh-token')
    assert c.decode_token(encrypted)=='test-only-refresh-token'
    assert 'test-only' not in encrypted

@pytest.mark.asyncio
async def test_reminder_signup_persists_chosen_service_without_sending_email(monkeypatch):
    db=SimpleNamespace(presave_campaign_signups=Collection(),presave_campaigns=Collection([campaign()]))
    mail=AsyncMock()
    monkeypatch.setattr(c,'S',SimpleNamespace(db=db,send_notification_email=mail))
    monkeypatch.setattr(c,'public_campaign',AsyncMock(return_value=campaign(_available_platforms=['spotify'])))
    monkeypatch.setattr(f,'throttle',AsyncMock())
    request=Request({'type':'http','method':'POST','path':'/','headers':[]})
    result=await c.campaign_signup('next-song',c.FanInput(email='fan@example.com',platforms=['spotify']),request)
    assert db.presave_campaign_signups.docs[0]['notification_platforms']==['spotify']
    assert db.presave_campaign_signups.docs[0]['email']=='fan@example.com'
    assert 'direct link' in result['message']
    mail.assert_not_awaited()

@pytest.mark.asyncio
async def test_plan_service_limit_rejects_extra_reminder(monkeypatch):
    monkeypatch.setattr(c,'public_campaign',AsyncMock(return_value=campaign(_available_platforms=['spotify'])))
    monkeypatch.setattr(f,'throttle',AsyncMock())
    request=Request({'type':'http','method':'POST','path':'/','headers':[]})
    with pytest.raises(HTTPException) as exc:await c.campaign_signup('next-song',c.FanInput(email='fan@example.com',platforms=['apple_music']),request)
    assert exc.value.status_code==403

class EditableAccounts(Collection):
    async def update_one(self,query,changes,upsert=False):
        from backend.tests.test_presave_campaigns import matches
        matched=next((row for row in self.docs if matches(row,query)),None)
        await super().update_one(query,changes,upsert=upsert)
        if matched is not None and '$push' in changes:
            for key,value in changes['$push'].items():matched[key]=(matched.get(key,[])+value['$each'])[value['$slice']:]
        return SimpleNamespace(matched_count=int(matched is not None))

@pytest.fixture
def account_admin(isolated,monkeypatch):
    db,user=isolated
    db.ffm_users=EditableAccounts([user]);db.ffm_sessions=SimpleNamespace(delete_many=AsyncMock());db.ffm_tokens=SimpleNamespace(delete_many=AsyncMock())
    monkeypatch.setattr(f,'require_admin',AsyncMock(return_value={'_id':'admin-owner'}))
    return db,user

@pytest.mark.asyncio
async def test_admin_updates_profile_and_keeps_main_accounts_isolated(account_admin):
    db,user=account_admin
    result=await f.admin_account_status(user['id'],f.AccountUpdate(name='Updated Artist',admin_note='Support correction',revision=0),None)
    assert result['account']['name']=='Updated Artist'
    assert result['account']['revision']==1
    assert 'password_hash' not in result['account']
    audit=db.ffm_users.docs[0]['admin_edit_history'][0]
    assert audit['actor_id']=='admin-owner'
    assert audit['before']['name']=='Artist'
    assert audit['after']['name']=='Updated Artist'
    assert db.users.docs==[{'id':'main-a','plan':'label'}]
    db.ffm_sessions.delete_many.assert_not_awaited()

@pytest.mark.asyncio
async def test_email_change_requires_verification_and_revokes_sessions(account_admin):
    db,user=account_admin
    result=await f.admin_account_status(user['id'],f.AccountUpdate(email='NEW@example.com'),None)
    assert result['account']['email']=='new@example.com'
    assert result['account']['email_verified'] is False
    db.ffm_sessions.delete_many.assert_awaited_once_with({'user_id':user['id']})
    db.ffm_tokens.delete_many.assert_awaited_once_with({'user_id':user['id']})

@pytest.mark.asyncio
async def test_explicit_admin_verification_can_be_recorded(account_admin):
    _,user=account_admin
    result=await f.admin_account_status(user['id'],f.AccountUpdate(email='verified@example.com',email_verified=True),None)
    assert result['account']['email_verified'] is True

@pytest.mark.asyncio
async def test_plan_override_expires_without_changing_stripe(account_admin):
    db,user=account_admin
    expiry=f.now()+timedelta(days=7)
    result=await f.admin_account_status(user['id'],f.AccountUpdate(plan_override='pro',plan_override_expires_at=expiry),None)
    assert result['account']['plan']=='pro' and result['account']['plan_source']=='admin'
    assert db.ffm_users.docs[0]['plan']=='free'
    assert db.ffm_users.docs[0]['subscription_status']=='none'
    db.ffm_users.docs[0]['admin_plan_override']['expires_at']=(f.now()-timedelta(seconds=1)).isoformat()
    assert f.plan_id(db.ffm_users.docs[0])=='free'

@pytest.mark.asyncio
async def test_removing_override_restores_paid_subscription(account_admin):
    db,user=account_admin
    db.ffm_users.docs[0].update(plan='artist',subscription_status='active',admin_plan_override={'plan':'pro','expires_at':None})
    result=await f.admin_account_status(user['id'],f.AccountUpdate(plan_override='subscription'),None)
    assert result['account']['plan']=='artist' and result['account']['plan_source']=='subscription'

@pytest.mark.asyncio
async def test_explicit_free_override_can_restrict_paid_access(account_admin):
    db,user=account_admin
    db.ffm_users.docs[0].update(plan='pro',subscription_status='active')
    result=await f.admin_account_status(user['id'],f.AccountUpdate(plan_override='free'),None)
    assert result['account']['plan']=='free'
    assert db.ffm_users.docs[0]['subscription_status']=='active'

@pytest.mark.asyncio
async def test_stale_admin_revision_rejected(account_admin):
    db,user=account_admin;db.ffm_users.docs[0]['ffm_admin_revision']=2
    with pytest.raises(HTTPException) as exc:await f.admin_account_status(user['id'],f.AccountUpdate(name='Stale Name',revision=1),None)
    assert exc.value.status_code==409 and db.ffm_users.docs[0]['name']=='Artist'

@pytest.mark.asyncio
async def test_duplicate_admin_email_is_friendly_conflict(account_admin,monkeypatch):
    db,user=account_admin
    monkeypatch.setattr(db.ffm_users,'update_one',AsyncMock(side_effect=f.DuplicateKeyError('duplicate email')))
    with pytest.raises(HTTPException) as exc:await f.admin_account_status(user['id'],f.AccountUpdate(email='taken@example.com'),None)
    assert exc.value.status_code==409
    db.ffm_sessions.delete_many.assert_not_awaited()

@pytest.mark.asyncio
async def test_invalid_override_expiry_rejected(account_admin):
    _,user=account_admin
    with pytest.raises(HTTPException) as exc:await f.admin_account_status(user['id'],f.AccountUpdate(plan_override='pro',plan_override_expires_at=f.now()-timedelta(days=1)),None)
    assert exc.value.status_code==422

@pytest.mark.asyncio
async def test_account_editor_requires_admin_before_lookup(account_admin,monkeypatch):
    db,user=account_admin
    monkeypatch.setattr(f,'require_admin',AsyncMock(side_effect=HTTPException(403,'Admin required')))
    with pytest.raises(HTTPException) as exc:await f.admin_account_status(user['id'],f.AccountUpdate(name='No Access'),None)
    assert exc.value.status_code==403 and db.ffm_users.docs[0]['name']=='Artist'

@pytest.mark.parametrize('values',[{'name':'  '},{'plan_override':'owner'},{'role':'admin'},{'password_hash':'bad'},{'subscription_status':'active'}])
def test_account_editor_rejects_invalid_or_privileged_fields(values):
    with pytest.raises(ValidationError):f.AccountUpdate(**values)
