"""Standalone workspace presentation, duplication and analytics boundaries."""
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock
import pytest
from pydantic import ValidationError
from fastapi import HTTPException
from backend import ffm_site as f, ffm_presaves as c
from backend.tests.test_presave_campaigns import Collection, campaign

@pytest.mark.parametrize('settings',[{'background_color':'red'},{'service_order':['unknown']},{'social_links':{'unknown':'https://example.com'}},{'cta_labels':{'spotify':'x'*41}}])
def test_page_settings_reject_invalid_values(settings):
    with pytest.raises(ValidationError):c.CampaignPageSettings(**settings)

def test_settings_deduplicate_services():
    assert c.CampaignPageSettings(service_order=['spotify','spotify']).service_order==['spotify']

@pytest.mark.asyncio
async def test_archived_campaign_cannot_publish():
    data=c.CampaignInput(title='A',artist_name='B',release_date='2026-10-30',slug='a',archived=True,active=True)
    with pytest.raises(HTTPException) as exc:await c.save_campaign(data,{'_id':'a'})
    assert exc.value.status_code==422

@pytest.mark.asyncio
async def test_duplicate_creates_draft_without_fan_identity(monkeypatch):
    original=campaign(active=True,refresh_token_encrypted='private',spotify_connected=10)
    monkeypatch.setattr(c,'owner',AsyncMock(return_value={'_id':'artist-1'}))
    monkeypatch.setattr(c,'owned',AsyncMock(return_value=original))
    save=AsyncMock(return_value={'id':'copy'});monkeypatch.setattr(c,'save_campaign',save)
    await c.duplicate_campaign(original['id'],None)
    data=save.call_args.args[0].model_dump()
    assert not data['active'] and not data['archived'] and data['release_id'] is None
    assert data['slug']!=original['slug']
    assert 'refresh_token_encrypted' not in data and 'spotify_connected' not in data

@pytest.mark.asyncio
async def test_analytics_clamps_history_and_scopes_campaign(monkeypatch):
    user={'id':'mine','plan':'free','status':'active','email_verified':True}
    monkeypatch.setattr(f,'current_user',AsyncMock(return_value=user))
    aggregate=Mock(side_effect=[SimpleNamespace(to_list=AsyncMock(return_value=[{'_id':{'campaign':'c','event':'visit','platform':'','referrer':'Direct','channel':'TikTok','day':'2026-10-16'},'count':2}])),SimpleNamespace(to_list=AsyncMock(return_value=[{'_id':'c','visitors':2,'conversions':1}]))])
    db=SimpleNamespace(ffm_campaign_events=SimpleNamespace(aggregate=aggregate),ffm_presave_campaigns=Collection([{'id':'c','title':'Song','owner_key':'mine'},{'id':'other','title':'Private','owner_key':'other'}]))
    monkeypatch.setattr(f,'S',SimpleNamespace(db=db))
    result=await f.analytics(None,days=90,campaign_id='c')
    assert result['history_days']==7 and result['ctr']==50
    assert result['channels']=={'TikTok':2}
    query=aggregate.call_args_list[0].args[0][0]['$match']
    assert query['owner_key']=='mine' and query['campaign_id']=='c' and 'created_at' in query
    with pytest.raises(HTTPException) as exc:await f.analytics(None,campaign_id='other')
    assert exc.value.status_code==404

@pytest.mark.asyncio
@pytest.mark.parametrize('fields',[{}, {'plan':'basic','subscription_status':'active','subscription_expires_at':'2000-01-01T00:00:00+00:00'}])
async def test_free_or_expired_campaign_cannot_hide_branding(fields):
    data=c.CampaignInput(title='Song',artist_name='Artist',release_date='2030-01-01',slug='song',page_settings={'hide_branding':True})
    with pytest.raises(HTTPException) as exc:await c.save_campaign(data,{'_id':'a',**fields})
    assert exc.value.status_code==403

@pytest.mark.asyncio
@pytest.mark.parametrize('paid',[False,True])
async def test_public_campaign_branding_uses_current_owner_plan(monkeypatch,paid):
    owner={'id':'a','_id':'a','plan':'basic' if paid else 'free','subscription_status':'active'}
    row=campaign(page_settings={'hide_branding':True})
    server=SimpleNamespace(db=SimpleNamespace(presave_campaigns=Collection([row])),load_bio_link_owner=AsyncMock(return_value=owner),get_active_paid_subscription_best_effort=AsyncMock(return_value={'plan':owner['plan']}),has_bio_links_access=lambda _:True,ffm_platforms=lambda _:['spotify'])
    monkeypatch.setattr(c,'S',server)
    result=await c.public_campaign(row['slug'])
    assert result['page_settings']['hide_branding'] is paid

@pytest.mark.asyncio
@pytest.mark.parametrize('paid',[False,True])
async def test_public_bio_branding_uses_current_owner_plan(monkeypatch,paid):
    from backend import ffm_bio as b
    owner={'plan':'basic' if paid else 'free','subscription_status':'active','status':'active','email_verified':True}
    monkeypatch.setattr(b,'db',SimpleNamespace(bio_links=Collection([{'slug':'artist','active':True,'hide_branding':True}])),raising=False)
    monkeypatch.setattr(b,'normalize_bio_link_slug',lambda x:x)
    monkeypatch.setattr(b,'load_bio_link_owner',AsyncMock(return_value=owner))
    monkeypatch.setattr(b,'serialize_bio_link_profile',AsyncMock(side_effect=lambda row,**_:row))
    result=await b.get_public_bio_link('artist')
    assert result['hide_branding'] is paid
