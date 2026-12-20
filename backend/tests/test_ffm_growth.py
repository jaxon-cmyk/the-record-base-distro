"""Release tools: ownership, exact scheduling, public report and fan consent boundaries."""
import base64,hashlib,hmac,json
from datetime import datetime,timedelta,timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock
import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from starlette.requests import Request
from backend import ffm_site as F,ffm_business as B,ffm_presaves as C
from backend import ffm_tools as T,ffm_domains as D,ffm_connections as K,ffm_subscriptions as U
from backend.tests.test_ffm_artists import roster
from backend.tests.test_ffm_business import business,request,DBCollection
from backend.tests.test_ffm_api import Data

@pytest.fixture
def growth(roster,monkeypatch):
    db,owner,actor,grant=roster
    monkeypatch.setattr(F,'current_user',AsyncMock(return_value=owner))
    monkeypatch.setattr(F,'throttle',AsyncMock())
    monkeypatch.setattr(C,'S',SimpleNamespace(db=SimpleNamespace(presave_campaigns=db.ffm_presave_campaigns,spotify_pre_save_sessions=Data()),get_jwt_secret=lambda:'growth-secret',spotify_is_configured=lambda:True,SPOTIFY_CLIENT_ID='test',SPOTIFY_REDIRECT_URI='https://example.com/callback'))
    for name in ['ffm_rate_limits','ffm_brand_kits','ffm_reports','ffm_domains','ffm_subscription_settings','ffm_artist_subscribers','ffm_artist_subscription_tokens','ffm_email_suppressions','ffm_subscription_deliveries','ffm_settings','ffm_connection_requests','ffm_distribution_connections','users','releases']:setattr(db,name,Data())
    F.S.send_notification_email=AsyncMock(return_value={'id':'message'})
    return db,owner,actor,grant

@pytest.mark.parametrize('zone,clock,expected',[('UTC','00:00','2030-01-01T00:00:00+00:00'),('America/Denver','00:00','2030-01-01T07:00:00+00:00'),('Pacific/Auckland','00:00','2029-12-31T11:00:00+00:00')])
def test_schedule_resolves_local_time(zone,clock,expected):assert C.scheduled_release('2030-01-01',clock,zone)==expected

@pytest.mark.parametrize('day,clock,zone',[('2026-03-08','02:30','America/Denver'),('2026-11-01','01:30','America/Denver'),('2030-01-01','25:00','UTC'),('2030-01-01','12:00','Bad/Zone')])
def test_schedule_rejects_ambiguous_or_invalid_times(day,clock,zone):
    with pytest.raises(HTTPException):C.scheduled_release(day,clock,zone)

def test_exact_release_gate_overrides_calendar_date(monkeypatch):
    monkeypatch.setattr(C,'utcnow',lambda:datetime(2030,1,1,1,tzinfo=timezone.utc))
    assert not C.is_released({'release_date':'2030-01-01','release_at':'2030-01-01T07:00:00+00:00'})
    assert C.is_released({'release_date':'2030-01-02','release_at':'2030-01-01T00:30:00+00:00'})
    assert C.is_released({'release_date':'2030-01-01'})

@pytest.mark.asyncio
async def test_move_preserves_identity_fan_rows_and_traffic(growth):
    db,*_=growth;db.ffm_presave_campaigns.docs[0].update(slug='same-link',title='Original',isrc='USABC2600001')
    before=[dict(v) for v in db.ffm_presave_campaign_signups.docs]
    result=await T.move('a',T.MoveInput(workspace_id='folder_b'),request('folder_a',method='POST'))
    row=await db.ffm_presave_campaigns.find_one({'id':'a'})
    assert row['owner_key']=='folder_b' and row['slug']=='same-link' and row['isrc']=='USABC2600001'
    assert db.ffm_presave_campaign_signups.docs==before and result['public_url'].endswith('/p/same-link')
    # Roster maps event campaign IDs to their current owner after the move.
    artists={v['id']:v for v in (await B.artists(request()))['items']}
    assert artists['folder_b']['visits']==2 and artists['folder_a']['visits']==1

@pytest.mark.asyncio
async def test_move_rejects_foreign_destination_and_nonowner(growth,monkeypatch):
    db,owner,actor,grant=growth
    with pytest.raises(HTTPException):await T.move('a',T.MoveInput(workspace_id='foreign'),request('folder_a',method='POST'))
    monkeypatch.setattr(F,'current_user',AsyncMock(return_value=actor))
    with pytest.raises(HTTPException):await T.move('a',T.MoveInput(workspace_id='folder_b'),request('folder_a',method='POST'))
    assert db.ffm_presave_campaigns.docs[0]['owner_key']=='folder_a'

@pytest.mark.parametrize('host',['http://example.com','example.com/path','127.0.0.1','evil.therecordbase.com','localhost','a..example.com','a;nginx.com','*.example.com'])
def test_domain_hostname_rejects_unsafe_values(host):
    with pytest.raises(ValidationError):D.DomainInput(hostname=host)

def test_domain_normalizes_idna_and_case():assert D.DomainInput(hostname='Music.Example.com.').hostname=='music.example.com'

@pytest.mark.asyncio
@pytest.mark.parametrize('plan',['free','basic','artist','marketer'])
async def test_domain_top_plan_gate(growth,plan):
    db,owner,*_=growth;owner['admin_plan_override']={'plan':plan}
    with pytest.raises(HTTPException) as exc:await D.add_domain(D.DomainInput(hostname='music.example.com'),request('owner',method='POST'))
    assert exc.value.status_code==403 and not db.ffm_domains.docs

@pytest.mark.asyncio
@pytest.mark.parametrize('plan',['pro','pro_marketer','enterprise'])
async def test_domain_starts_pending_not_active(growth,plan):
    db,owner,*_=growth;owner['admin_plan_override']={'plan':plan}
    result=await D.add_domain(D.DomainInput(hostname='music.example.com'),request('owner',method='POST'))
    assert result['status']=='pending_dns' and result['verification_token'].startswith('trb-links-')

@pytest.mark.asyncio
async def test_dns_proof_does_not_claim_tls_ready(growth,monkeypatch):
    db,owner,*_=growth;owner['admin_plan_override']={'plan':'pro_marketer'}
    row=await D.add_domain(D.DomainInput(hostname='music.example.com'),request('owner',method='POST'))
    monkeypatch.setattr(D,'dns_proof',AsyncMock(return_value=True))
    assert (await D.verify_domain(row['id'],request('owner',method='POST')))['status']=='dns_verified'

@pytest.mark.asyncio
async def test_public_report_expiry_revocation_and_plan_downgrade(growth,monkeypatch):
    db,owner,*_=growth
    snapshot={'history_days':-1,'visits':5,'signups':2,'generated_at':F.now().isoformat()}
    monkeypatch.setattr(T,'funnel',AsyncMock(return_value=snapshot))
    report=await T.create_report(T.ReportInput(days=0),request('folder_a',method='POST'));token=report['url'].split('/')[-1]
    result=await T.public_report(token);assert result['report']==snapshot and 'token_hash' not in result
    owner['admin_plan_override']={'plan':'basic'};db.ffm_users.docs[0]['admin_plan_override']={'plan':'basic'}
    with pytest.raises(HTTPException):await T.public_report(token)
    db.ffm_users.docs[0]['admin_plan_override']={'plan':'marketer'}
    await T.revoke_report(report['id'],request('folder_a',method='DELETE'))
    with pytest.raises(HTTPException):await T.public_report(token)

@pytest.mark.asyncio
async def test_subscription_is_separate_explicit_and_confirmed(growth,monkeypatch):
    db,owner,*_=growth
    row={'id':'c','slug':'song','owner_key':'folder_a','artist_name':'Artist'}
    monkeypatch.setattr(C,'public_campaign',AsyncMock(return_value=row))
    db.ffm_subscription_settings.docs=[{'owner_key':'folder_a','enabled':True,'mailing_address':'Business address'}]
    with pytest.raises(HTTPException):await U.subscribe('song',U.Subscribe(email='fan@example.com'),request())
    assert not F.S.send_notification_email.called
    result=await U.subscribe('song',U.Subscribe(email='fan@example.com',consent=True),request())
    assert 'inbox' in result['message'] and not db.ffm_artist_subscribers.docs
    sent=F.S.send_notification_email.call_args.args[2];token=sent.split('?token=')[1].split('"')[0]
    confirmed=await U.confirm(U.Token(token=token))
    fan=db.ffm_artist_subscribers.docs[0]
    assert fan['active'] and fan['email_updates'] and not fan.get('spotify_saves') and not fan.get('refresh_token_encrypted')
    assert 'email' not in confirmed
    with pytest.raises(HTTPException):await U.save_preferences(U.Preferences(token=confirmed['token'],email_updates=True,spotify_saves=True))
    await U.unsubscribe(confirmed['token'])
    assert not db.ffm_artist_subscribers.docs[0]['active']

@pytest.mark.asyncio
async def test_subscription_preferences_tokens_work_from_older_emails(growth):
    db,*_=growth
    db.ffm_artist_subscribers.docs=[{'id':'s','confirmed_at':F.now().isoformat(),'active':True,'artist_name':'Artist','email_updates':True}]
    db.ffm_artist_subscription_tokens.docs=[{'token_hash':F.digest('old-token-long-enough-123456'),'purpose':'manage','subscription_id':'s','expires_at':F.now()+timedelta(days=1)}]
    await U.unsubscribe('old-token-long-enough-123456')
    assert not db.ffm_artist_subscribers.docs[0]['active']

@pytest.mark.asyncio
async def test_ongoing_save_authorization_stops_after_revocation_or_workspace_move(growth):
    db,*_=growth
    db.ffm_subscription_settings.docs=[{'owner_key':'folder_a','enabled':True}]
    db.ffm_artist_subscribers.docs=[{'id':'s','owner_key':'folder_a','confirmed_at':F.now().isoformat(),'active':True,'spotify_saves':True}]
    assert await U.subscription_can_save('s','folder_a')
    assert not await U.subscription_can_save('s','folder_b')
    db.ffm_artist_subscribers.docs[0]['active']=False
    assert not await U.subscription_can_save('s','folder_a')

@pytest.mark.asyncio
async def test_optional_connection_is_unconnected_until_second_account_approval(growth):
    db,*_=growth
    result=await K.start(request('folder_a',method='POST'))
    assert result['url'].startswith('https://therecordbase.com/links-connect?request=')
    assert not db.ffm_distribution_connections.docs
    assert not (await K.connection(request('folder_a')))['connected']

@pytest.mark.asyncio
async def test_webhook_rejects_unsigned_payload_and_suppresses_signed_bounces(growth,monkeypatch):
    db,*_=growth;secret='whsec_'+base64.b64encode(b'test-signing-key').decode()
    db.ffm_settings.docs=[{'id':'site','subscription_mail_webhook_secret_encrypted':C.encode_token(secret)}]
    raw=json.dumps({'type':'email.bounced','data':{'to':['fan@example.com'],'email_id':'message'}}).encode();stamp=str(int(F.now().timestamp()));sid='test-message-id'
    signature=base64.b64encode(hmac.new(b'test-signing-key',(sid+'.'+stamp+'.').encode()+raw,hashlib.sha256).digest()).decode()
    req=Request({'type':'http','method':'POST','path':'/api/ffm/public/subscription-mail-events','headers':[]});req._body=raw
    with pytest.raises(HTTPException):await U.mail_events(req)
    assert not db.ffm_email_suppressions.docs
    req=Request({'type':'http','method':'POST','path':'/api/ffm/public/subscription-mail-events','headers':[(b'svix-id',sid.encode()),(b'svix-timestamp',stamp.encode()),(b'svix-signature',('v1,'+signature).encode())]});req._body=raw
    await U.mail_events(req)
    assert db.ffm_email_suppressions.docs[0]['email']=='fan@example.com'

@pytest.mark.asyncio
async def test_different_artists_never_share_ongoing_spotify_consent(growth,monkeypatch):
    db,*_=growth
    monkeypatch.setattr(U,'settings_for',AsyncMock(return_value=({'plan':'pro','subscription_status':'active'},{'enabled':True})))
    token='confirmation-token-long-enough'
    db.ffm_artist_subscription_tokens.docs=[{'token_hash':F.digest(token),'purpose':'confirm','owner_key':'folder_a','artist_name':'Second artist','artist_key':U.artist_key('Second artist'),'email':'fan@example.com','expires_at':F.now()+timedelta(hours=1)}]
    db.ffm_artist_subscribers.docs=[{'id':'original','owner_key':'folder_a','artist_key':U.artist_key('First artist'),'artist_name':'First artist','email':'fan@example.com','active':True,'spotify_saves':True,'refresh_token_encrypted':'original-consent'}]
    await U.confirm(U.Token(token=token))
    second=next(row for row in db.ffm_artist_subscribers.docs if row['artist_name']=='Second artist')
    assert second['id']!='original' and not second.get('spotify_saves') and not second.get('refresh_token_encrypted')
    assert db.ffm_artist_subscribers.docs[0]['refresh_token_encrypted']=='original-consent'

@pytest.mark.asyncio
async def test_optional_auto_sync_only_refreshes_selected_unpublished_drafts(growth,monkeypatch):
    db,owner,*_=growth
    connection={'id':'connection','account_id':'owner','workspace_id':'folder_a','distribution_user_id':'distribution','active':True,'auto_sync':True}
    db.ffm_distribution_connections.docs=[connection];db.users.docs=[{'_id':'distribution','name':'Distribution'}]
    db.releases.docs=[{'id':'source','user_id':'distribution','status':'approved','title':'Updated title','release_date':'2030-01-01','primary_artists':['Artist A']}]
    db.ffm_presave_campaigns.docs=[{'id':'imported','owner_key':'folder_a','distribution_release_id':'source','distribution_connection_id':'connection','title':'Old title','artist_name':'Artist A','release_date':'2030-01-01','slug':'unchanged','active':False,'rights_confirmed':True}]
    F.S.resolve_user_record_id=lambda key:key;F.S.require_not_manual_review=lambda *args:None;F.S.extract_artist_names=lambda row:row['primary_artists'];F.S.get_release_public_artwork_url=lambda row:'';F.S.build_platform_links=lambda row:{}
    save=AsyncMock(return_value={'id':'imported'});monkeypatch.setattr(C,'save_campaign',save)
    await K.sync_selected_drafts()
    assert save.call_args.args[0].title=='Updated title' and save.call_args.args[0].slug=='unchanged' and not save.call_args.args[0].active
    db.ffm_distribution_connections.docs[0].pop('last_sync_at',None);db.ffm_presave_campaigns.docs[0]['active']=True;save.reset_mock()
    await K.sync_selected_drafts();save.assert_not_called()
