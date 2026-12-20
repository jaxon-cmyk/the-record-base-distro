import asyncio
from copy import deepcopy
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from fastapi import HTTPException
from backend import presave_campaigns as c

SPOTIFY = 'https://open.spotify.com/track/1p80LdxRV74UKvL8gnD7ky'
ALBUM = 'https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy'
NOW = datetime(2026, 10, 14, 12, tzinfo=timezone.utc)


def matches(doc, query):
    for key, value in query.items():
        if key == '$and':
            if not all(matches(doc, branch) for branch in value): return False
            continue
        if '.' in key:
            parts=key.split('.')
            nested=doc
            for part in parts:nested=nested.get(part) if isinstance(nested,dict) else None
            if not matches({parts[-1]:nested},{parts[-1]:value}):return False
            continue
        if key == '$or':
            if not any(matches(doc, branch) for branch in value): return False
        elif isinstance(value, dict):
            for op, expected in value.items():
                actual = doc.get(key)
                if op == '$exists' and (key in doc) != expected: return False
                if op == '$lt' and (actual is None or actual >= expected): return False
                if op == '$lte' and (actual is None or actual > expected): return False
                if op == '$in' and actual not in expected: return False
                if op == '$nin' and actual in expected: return False
                if op == '$ne' and actual == expected: return False
        elif isinstance(doc.get(key),list) and not isinstance(value,list):
            if value not in doc[key]:return False
        elif doc.get(key) != value:
            return False
    return True


class Collection:
    def __init__(self, docs=()): self.docs = deepcopy(list(docs))
    async def find_one(self, query, projection=None): return next((deepcopy(doc) for doc in self.docs if matches(doc, query)), None)
    async def count_documents(self, query): return sum(matches(doc, query) for doc in self.docs)
    def find(self, query, projection=None):
        rows = [deepcopy(doc) for doc in self.docs if matches(doc, query)]
        class Cursor:
            def sort(self, *args): return self
            async def to_list(self, limit): return rows[:limit]
        return Cursor()
    async def update_one(self, query, changes, upsert=False):
        doc = next((doc for doc in self.docs if matches(doc, query)), None)
        if doc is None and upsert:
            doc = {key:value for key,value in query.items() if not key.startswith('$') and not isinstance(value,dict)}
            doc.update(deepcopy(changes.get('$setOnInsert', {})));self.docs.append(doc)
        if doc is not None:
            doc.update(deepcopy(changes.get('$set', {})))
            for key,value in changes.get('$addToSet',{}).items():
                values=value.get('$each',[]) if isinstance(value,dict) else [value]
                for item in values:
                    if item not in doc.setdefault(key,[]):doc[key].append(item)
            for key in changes.get('$unset', {}):doc.pop(key, None)
    async def insert_one(self, doc):self.docs.append(deepcopy(doc))
    async def update_many(self, query, changes):
        rows=[doc for doc in self.docs if matches(doc,query)]
        for doc in rows:await self.update_one({'id':doc['id']},changes)
        return SimpleNamespace(matched_count=len(rows))
    async def find_one_and_delete(self, query):
        doc=next((doc for doc in self.docs if matches(doc,query)),None)
        if doc is not None:self.docs.remove(doc)
        return deepcopy(doc)
    async def find_one_and_update(self, query, changes, **kwargs):
        doc=await self.find_one(query)
        if doc is None and kwargs.get('upsert'):
            if any(row.get('id')==query.get('id') for row in self.docs):
                raise c.DuplicateKeyError('Duplicate id')
            await self.update_one(query,changes,upsert=True)
            return await self.find_one({'id':query['id']})
        if doc is not None:
            await self.update_one(query,changes)
            return await self.find_one({'id':doc['id']})
    async def distinct(self, key, query):return list({doc[key] for doc in self.docs if matches(doc,query)})


def campaign(**values):
    return {'id':'campaign-1','owner_key':'artist-1','owner_user_id':'artist-1','title':'Next song','artist_name':'The Artist','slug':'next-song','release_date':'2026-10-15','active':True,'platform_links':{'spotify':SPOTIFY},'isrc':'USABC2600001','release_id':None,'rights_confirmed':True,**values}


@pytest.fixture
def service(monkeypatch):
    user={'_id':'artist-1','role':'artist'}
    db=SimpleNamespace(presave_campaigns=Collection([campaign()]),presave_campaign_signups=Collection(),spotify_pre_save_sessions=Collection(),releases=Collection(),pre_save_signups=Collection(),users=Collection([{'_id':'artist-1','email':'artist@example.com','artist_name':'The Artist'}]))
    fake=SimpleNamespace(db=db,JWT_SECRET='test-secret',FRONTEND_URL='https://therecordbase.com',SPOTIFY_CLIENT_ID='client',SPOTIFY_REDIRECT_URI='https://therecordbase.com/api/public/spotify/callback',get_current_user=AsyncMock(return_value=user),require_not_manual_review=lambda *a:None,require_bio_links_access=lambda *a:None,load_bio_link_owner=AsyncMock(return_value=user),get_active_paid_subscription_best_effort=AsyncMock(return_value={'plan':'trb_select'}),has_bio_links_access=lambda u:True,normalize_bio_link_slug=lambda value:value.lower().replace(' ','-'),RESERVED_PUBLIC_SLUGS={'admin'},validate_bio_image_url=lambda value:value,can_access_release=lambda user,release:release.get('user_id')==user['_id'],resolve_user_record_id=lambda value:value,spotify_is_configured=lambda:True,spotify_exchange_code_for_tokens=AsyncMock(return_value={'access_token':'access','refresh_token':'refresh','scope':'user-library-modify'}),spotify_refresh_access_token=AsyncMock(return_value={'access_token':'access','scope':'user-library-modify','refresh_token':'rotated'}),spotify_put=AsyncMock(),spotify_find_track_by_isrc=AsyncMock(return_value=None),build_platform_links=lambda r:r.get('platform_links',{}),extract_artist_names=lambda r:r.get('primary_artists',[]),get_release_public_artwork_url=lambda r:r.get('artwork_url',''),send_notification_email=AsyncMock(return_value={'id':'email-1'}),attempt_spotify_presaves_for_release=AsyncMock(),logger=SimpleNamespace(warning=lambda *a:None,exception=lambda *a:None))
    from backend import server
    db.presave_store_sync_jobs=Collection()
    fake.require_admin_panel_access=server.require_admin_panel_access
    monkeypatch.setattr(c,'S',fake);monkeypatch.setattr(c,'utcnow',lambda:NOW)
    # These tests cover the Spotify flow; the paused default is tested separately below.
    monkeypatch.setenv('SPOTIFY_PRESAVE_ENABLED','true')
    return fake


@pytest.mark.parametrize('url,kind',[(SPOTIFY,'track'),(ALBUM,'album'),('http://open.spotify.com/track/1p80LdxRV74UKvL8gnD7ky',None),('https://open.spotify.com.evil.com/track/1p80LdxRV74UKvL8gnD7ky',None),('https://open.spotify.com/artist/1p80LdxRV74UKvL8gnD7ky',None)])
def test_spotify_targets(url,kind):assert (c.spotify_target(url) or {}).get('kind')==kind


def test_future_campaign_with_store_url_remains_presavable(service):
    data=c.public_data(campaign())
    assert data['pre_save_eligible'] and data['spotify_presave_available']
    assert 'owner_key' not in data


def test_campaign_owner_is_enforced(service):
    with pytest.raises(HTTPException) as error:asyncio.run(c.owned('campaign-1',{'_id':'someone-else'}))
    assert error.value.status_code==404


def test_campaign_link_availability_excludes_the_current_campaign(service):
    available=asyncio.run(c.campaign_link_availability('next-song','campaign-1',None))
    assert available == {'slug':'next-song','available':True,'reason':'This campaign link is available.'}
    taken=asyncio.run(c.campaign_link_availability('next-song','other-campaign',None))
    assert taken == {'slug':'next-song','available':False,'reason':'That campaign address is already in use.'}


def test_campaign_link_availability_rejects_reserved_and_empty(service):
    assert asyncio.run(c.campaign_link_availability('admin','',None))['reason']=='That campaign address is reserved.'
    assert asyncio.run(c.campaign_link_availability('','',None))['reason']=='Enter a campaign address.'


def test_catalog_releases_with_a_upc_get_one_campaign_and_one_email(service):
    service.db.releases.docs=[{'id':'release-auto-1','user_id':'artist-1','status':'approved','title':'Auto release','primary_artists':['The Artist'],'release_date':'2026-10-20','upc':'123456789012','artwork_url':'https://example.com/cover.jpg','platform_links':{'spotify':ALBUM}}]
    assert asyncio.run(c.generate_catalog_campaigns())==1
    generated=next(row for row in service.db.presave_campaigns.docs if row['release_id']=='release-auto-1')
    assert generated['active'] is True and generated['auto_generated'] is True
    assert generated['upc']=='123456789012' and generated['platform_links']=={'spotify':ALBUM}
    assert generated['slug']=='the-artist-auto-release'
    service.send_notification_email.assert_awaited_once()
    assert 'pre-save/c/the-artist-auto-release' in service.send_notification_email.call_args.args[2]
    assert asyncio.run(c.generate_catalog_campaigns())==0
    assert service.send_notification_email.await_count==1


def test_catalog_campaign_requires_upc_and_does_not_replace_manual_campaign(service):
    service.db.releases.docs=[
        {'id':'no-upc','user_id':'artist-1','status':'approved','title':'No UPC','primary_artists':['The Artist'],'release_date':'2026-10-20'},
        {'id':'manual','user_id':'artist-1','status':'approved','title':'Manual','primary_artists':['The Artist'],'release_date':'2026-10-20','upc':'123456789012'},
    ]
    service.db.presave_campaigns.docs.append(campaign(id='manual-campaign',release_id='manual',slug='manual-link'))
    assert asyncio.run(c.generate_catalog_campaigns())==0
    assert len(service.db.presave_campaigns.docs)==2
    service.send_notification_email.assert_not_awaited()


def test_existing_campaign_backfills_release_link_and_tracks_slug_edits(service):
    service.db.releases.docs=[{'id':'release-1','user_id':'artist-1','status':'approved','title':'Release','release_date':'2026-10-20','upc':'123456789012','external_pre_save_url':'https://ffm.to/provider-link'}]
    row=campaign(release_id='release-1',slug='trb-release')
    service.db.presave_campaigns.docs=[row]
    assert asyncio.run(c.generate_catalog_campaigns())==0
    release=service.db.releases.docs[0]
    assert release['pre_save_url']=='https://therecordbase.com/pre-save/c/trb-release'
    assert release['external_pre_save_url']=='https://ffm.to/provider-link'
    row['slug']='new-address'
    asyncio.run(c.sync_release_campaign_link(row))
    assert release['trb_presave_campaign_slug']=='new-address'
    row['active']=False
    asyncio.run(c.sync_release_campaign_link(row))
    assert 'trb_presave_campaign_slug' not in release


def test_release_urls_prefer_trb_campaign_over_provider(monkeypatch):
    from backend import server
    monkeypatch.setattr(server,'FRONTEND_URL','https://therecordbase.com')
    release={'id':'release-1','promo_slug':'old-release','external_pre_save_url':'https://ffm.to/provider-link','trb_presave_campaign_id':'campaign-1','trb_presave_campaign_slug':'custom-address'}
    expected='https://therecordbase.com/pre-save/c/custom-address'
    assert server.build_release_urls(release)['pre_save_url']==expected
    assert server.get_external_pre_save_url(release)==expected
    assert server.serialize_public_release(release)['external_pre_save_url']==expected


def test_worker_refreshes_platform_links_hourly_on_release_day(service,monkeypatch):
    today=campaign(release_date='2026-10-14',last_metadata_refresh_at=(NOW-timedelta(minutes=61)).isoformat())
    service.db.presave_campaigns.docs=[today]
    lookup=AsyncMock(return_value={'candidates':[{'isrc':'USABC2600001','platform_links':DESTINATIONS}]})
    monkeypatch.setattr(c,'lookup_metadata',lookup)
    asyncio.run(c.worker_once())
    lookup.assert_awaited_once()
    assert service.db.presave_campaigns.docs[0]['platform_links']==DESTINATIONS


def test_worker_scans_released_catalog_without_fan_signups(service,monkeypatch):
    service.db.presave_campaigns.docs=[campaign(release_date='2026-09-01',upc='123456789012',platform_links={})]
    lookup=AsyncMock(return_value={'candidates':[{'platform_links':DESTINATIONS}]})
    monkeypatch.setattr(c,'lookup_upc_metadata',lookup)
    asyncio.run(c.worker_once())
    lookup.assert_awaited_once()
    assert service.db.presave_campaigns.docs[0]['platform_links']==DESTINATIONS
    service.spotify_put.assert_not_awaited()


def test_scan_budget_leaves_unscanned_campaigns_at_front_of_queue(service,monkeypatch):
    service.db.presave_campaigns.docs=[campaign(id=f'campaign-{i}',release_date='2026-09-01',upc='123456789012',platform_links={}) for i in range(6)]
    lookup=AsyncMock(return_value={'candidates':[{'platform_links':DESTINATIONS}]})
    monkeypatch.setattr(c,'lookup_upc_metadata',lookup)
    asyncio.run(c.worker_once())
    assert lookup.await_count==5
    assert 'last_worker_check_at' not in service.db.presave_campaigns.docs[-1]
    asyncio.run(c.worker_once())
    assert lookup.await_count==6


def test_four_links_stop_automatic_scans_but_artist_can_force_more(service,monkeypatch):
    complete=campaign(platform_links=DESTINATIONS,last_metadata_refresh_at='')
    assert not c.campaign_metadata_refresh_due(complete)
    lookup=AsyncMock(return_value={'candidates':[{'isrc':'USABC2600001','platform_links':DESTINATIONS}]})
    monkeypatch.setattr(c,'lookup_metadata',lookup)
    asyncio.run(c.resolve_campaign_links(complete))
    lookup.assert_not_awaited()
    asyncio.run(c.resolve_campaign_links(complete,force=True))
    lookup.assert_awaited_once()
    assert c.campaign_metadata_refresh_due(campaign(release_date='2026-09-01',last_metadata_refresh_at=(NOW-timedelta(hours=2)).isoformat()))


def test_fan_gets_only_the_chosen_service_link_and_other_service_waits(service):
    row=campaign(release_date='2026-10-01',platform_links={'spotify':ALBUM})
    service.db.presave_campaigns.docs=[row]
    asyncio.run(c.campaign_signup(row['slug'],c.FanInput(email='fan@example.com',platforms=['apple_music','tidal'])))
    asyncio.run(c.send_ready_campaign_notifications())
    service.send_notification_email.assert_not_awaited()
    row['platform_links']['apple_music']='https://music.apple.com/album/123456789'
    asyncio.run(c.send_ready_campaign_notifications())
    service.send_notification_email.assert_awaited_once()
    assert 'Apple Music' in service.send_notification_email.call_args.args[1]
    assert row['platform_links']['apple_music'] in service.send_notification_email.call_args.args[2]
    asyncio.run(c.send_ready_campaign_notifications())
    service.send_notification_email.assert_awaited_once()
    row['platform_links']['tidal']='https://listen.tidal.com/album/123456'
    asyncio.run(c.send_ready_campaign_notifications())
    assert service.send_notification_email.await_count==2
    assert 'TIDAL' in service.send_notification_email.call_args.args[1]


def test_missing_fan_service_does_not_override_four_link_cutoff(service):
    row=campaign(platform_links=DESTINATIONS,requested_notification_platforms=['soundcloud'])
    row['platform_links']=dict(DESTINATIONS)
    row['platform_links'].pop('soundcloud',None)
    assert not c.campaign_needs_store_discovery(row,row['platform_links'])
    row['platform_links']['soundcloud']='https://soundcloud.com/artist/song'
    assert not c.campaign_needs_store_discovery(row,row['platform_links'])


def test_platform_signup_is_additive_and_validated(service):
    asyncio.run(c.campaign_signup('next-song',c.FanInput(email='fan@example.com',platforms=['apple_music'])))
    asyncio.run(c.campaign_signup('next-song',c.FanInput(email='fan@example.com',platforms=['tidal','apple_music'])))
    assert service.db.presave_campaign_signups.docs[0]['notification_platforms']==['apple_music','tidal']
    assert service.db.presave_campaigns.docs[0]['requested_notification_platforms']==['apple_music','tidal']
    with pytest.raises(HTTPException):
        asyncio.run(c.campaign_signup('next-song',c.FanInput(email='fan@example.com',platforms=['bad-service'])))


def test_release_list_accepts_pending_store_links_and_emails_once_ready(service):
    row=campaign(release_date='2026-10-01',platform_links={})
    service.db.presave_campaigns.docs=[row]
    assert c.public_data(row)['pre_save_eligible']
    asyncio.run(c.campaign_signup(row['slug'],c.FanInput(email='fan@example.com')))
    asyncio.run(c.send_ready_campaign_notifications())
    service.send_notification_email.assert_not_awaited()
    row['platform_links']={'spotify':ALBUM}
    asyncio.run(c.send_ready_campaign_notifications())
    service.send_notification_email.assert_awaited_once()
    asyncio.run(c.send_ready_campaign_notifications())
    service.send_notification_email.assert_awaited_once()


def test_release_ready_email_waits_until_release_day_and_retries_failure(service,monkeypatch):
    row=campaign(release_date='2026-10-15',platform_links={'spotify':ALBUM})
    service.db.presave_campaigns.docs=[row]
    asyncio.run(c.campaign_signup(row['slug'],c.FanInput(email='fan@example.com')))
    asyncio.run(c.send_ready_campaign_notifications())
    service.send_notification_email.assert_not_awaited()
    row['release_date']='2026-10-14'
    service.send_notification_email.return_value=None
    asyncio.run(c.send_ready_campaign_notifications())
    assert 'release_ready_email_sent_at' not in service.db.presave_campaign_signups.docs[0]
    asyncio.run(c.send_ready_campaign_notifications())
    assert service.send_notification_email.await_count==1
    monkeypatch.setattr(c,'utcnow',lambda:NOW+timedelta(hours=2))
    service.send_notification_email.return_value={'id':'email-retry'}
    asyncio.run(c.send_ready_campaign_notifications())
    assert service.send_notification_email.await_count==2


def test_admin_sync_does_not_queue_complete_destinations(service):
    service.get_current_user=AsyncMock(return_value={'_id':'admin-1','role':'owner'})
    service.db.presave_campaigns.docs=[campaign(release_date='2026-10-14',platform_links=DESTINATIONS),campaign(release_date='2026-10-14',id='spotify-only')]
    progress=asyncio.run(c.queue_store_sync(None))
    assert progress['total']==1
    assert 'store_sync_status' not in service.db.presave_campaigns.docs[0]
    assert service.db.presave_campaigns.docs[1]['store_sync_status']=='queued'


def test_store_sync_rejects_artist_access(service):
    with pytest.raises(HTTPException) as error:
        asyncio.run(c.queue_store_sync(None))
    assert error.value.status_code==403
    assert not service.db.presave_store_sync_jobs.docs


def test_admin_sync_covers_all_owners_forces_recent_lookup_and_reuses_job(service,monkeypatch):
    service.get_current_user=AsyncMock(return_value={'_id':'admin-1','role':'owner'})
    service.db.presave_campaigns.docs=[
        campaign(release_date='2026-10-14',upc='123456789012',last_metadata_refresh_at=NOW.isoformat()),
        campaign(release_date='2026-10-14',id='other-artist',owner_key='artist-2',upc='123456789013',platform_links={}),
        campaign(release_date='2026-10-14',id='draft',active=False),
    ]
    lookup=AsyncMock(return_value={'candidates':[{'platform_links':DESTINATIONS}]})
    monkeypatch.setattr(c,'lookup_upc_metadata',lookup)
    progress=asyncio.run(c.queue_store_sync(None))
    assert progress['total']==2 and progress['status']=='queued'
    run_id=service.db.presave_store_sync_jobs.docs[0]['run_id']
    assert asyncio.run(c.queue_store_sync(None))['status']=='queued'
    assert service.db.presave_store_sync_jobs.docs[0]['run_id']==run_id
    assert asyncio.run(c.process_store_sync_batch())==2
    assert lookup.await_count==2
    progress=asyncio.run(c.get_store_sync(None))
    assert progress=={'status':'completed','total':2,'processed':2,'failed':0,'skipped':0}
    assert service.db.presave_campaigns.docs[1]['platform_links']==DESTINATIONS
    service.spotify_put.assert_not_awaited()


def test_store_sync_reports_failures_and_skipped_campaigns(service,monkeypatch):
    service.get_current_user=AsyncMock(return_value={'_id':'admin-1','role':'owner'})
    service.db.presave_campaigns.docs=[campaign(release_date='2026-10-14',upc='123456789012'),campaign(release_date='2026-10-14',id='no-identity',isrc='',platform_links={})]
    monkeypatch.setattr(c,'lookup_upc_metadata',AsyncMock(side_effect=HTTPException(502,'Provider unavailable')))
    asyncio.run(c.queue_store_sync(None))
    asyncio.run(c.process_store_sync_batch())
    assert asyncio.run(c.get_store_sync(None))=={'status':'completed','total':2,'processed':2,'failed':1,'skipped':1}
    assert service.db.presave_campaigns.docs[0]['platform_links']=={'spotify':SPOTIFY}


def test_admin_store_sync_continues_beyond_first_batch(service,monkeypatch):
    service.get_current_user=AsyncMock(return_value={'_id':'admin-1','role':'owner'})
    service.db.presave_campaigns.docs=[campaign(release_date='2026-10-14',id=f'campaign-{i}',upc='123456789012') for i in range(6)]
    monkeypatch.setattr(c,'lookup_upc_metadata',AsyncMock(return_value={'candidates':[{'platform_links':DESTINATIONS}]}))
    asyncio.run(c.queue_store_sync(None))
    assert asyncio.run(c.process_store_sync_batch())==5
    progress=asyncio.run(c.get_store_sync(None))
    assert progress['status']=='running' and progress['processed']==5
    assert asyncio.run(c.process_store_sync_batch())==1
    progress=asyncio.run(c.get_store_sync(None))
    assert progress['status']=='completed' and progress['processed']==6


def test_spotify_rate_limit_leaves_sync_queued_for_retry(service,monkeypatch):
    service.get_current_user=AsyncMock(return_value={'_id':'admin-1','role':'owner'})
    service.db.presave_campaigns.docs=[campaign(release_date='2026-10-14',upc='123456789012'),campaign(release_date='2026-10-14',id='second',upc='123456789013')]
    lookup=AsyncMock(side_effect=HTTPException(429,'Spotify cooldown',headers={'Retry-After':'7200'}))
    monkeypatch.setattr(c,'lookup_upc_metadata',lookup)
    asyncio.run(c.queue_store_sync(None))
    asyncio.run(c.process_store_sync_batch())
    lookup.assert_awaited_once()
    assert all(row['store_sync_status']=='queued' for row in service.db.presave_campaigns.docs)
    assert asyncio.run(c.get_store_sync(None))['processed']==0


def test_draft_is_not_public(service):
    service.db.presave_campaigns.docs[0]['active']=False
    with pytest.raises(HTTPException):asyncio.run(c.public_campaign('next-song'))


def test_fan_requires_explicit_consent(service):
    with pytest.raises(HTTPException) as error:asyncio.run(c.campaign_spotify_start('next-song',c.SpotifyFanInput(email='fan@example.com')))
    assert error.value.status_code==422
    assert not service.db.spotify_pre_save_sessions.docs


def test_oauth_session_is_expiring_and_minimal(service):
    result=asyncio.run(c.campaign_spotify_start('next-song',c.SpotifyFanInput(email='fan@example.com',consent=True)))
    assert 'accounts.spotify.com/authorize?' in result['auth_url']
    assert 'scope=user-library-modify' in result['auth_url']
    assert service.db.spotify_pre_save_sessions.docs[0]['expires_at']==NOW+timedelta(minutes=15)


def test_callback_encrypts_refresh_token_and_consumes_state(service):
    service.db.spotify_pre_save_sessions.docs=[{'state':'state','campaign_id':'campaign-1','campaign_slug':'next-song','email':'fan@example.com','expires_at':NOW+timedelta(minutes=15)}]
    response=asyncio.run(c.campaign_callback('state','code'))
    assert response.headers['location'].endswith('?spotify=connected')
    saved=service.db.presave_campaign_signups.docs[0]
    assert saved['refresh_token_encrypted']!='refresh'
    assert c.decode_token(saved['refresh_token_encrypted'])=='refresh'
    assert 'access_token' not in saved
    assert not service.db.spotify_pre_save_sessions.docs
    with pytest.raises(HTTPException):asyncio.run(c.campaign_callback('state','code'))


def test_expired_callback_never_exchanges_code(service):
    service.db.spotify_pre_save_sessions.docs=[{'state':'state','campaign_id':'campaign-1','campaign_slug':'next-song','email':'fan@example.com','expires_at':NOW-timedelta(seconds=1)}]
    response=asyncio.run(c.campaign_callback('state','code'))
    assert response.headers['location'].endswith('?spotify_error=expired')
    service.spotify_exchange_code_for_tokens.assert_not_awaited()


def test_identity_locked_after_fan_consent(service):
    service.db.presave_campaign_signups.docs=[{'campaign_id':'campaign-1','refresh_token_encrypted':'encrypted'}]
    data=c.CampaignInput(title='Different music',artist_name='The Artist',release_date='2026-10-15',slug='next-song',isrc='USABC2600001',rights_confirmed=True)
    with pytest.raises(HTTPException) as error:asyncio.run(c.save_campaign(data,{'_id':'artist-1'},campaign()))
    assert error.value.status_code==409


def test_worker_never_saves_before_release(service):
    assert asyncio.run(c.process_campaign(campaign()))==0
    service.spotify_put.assert_not_awaited()


def test_worker_saves_confirmed_track_once_and_rotates_token(service):
    mature=campaign(release_date='2026-10-01');service.db.presave_campaigns.docs=[mature]
    service.db.presave_campaign_signups.docs=[{'id':'fan-1','campaign_id':'campaign-1','email':'fan@example.com','refresh_token_encrypted':c.encode_token('refresh')}]
    assert asyncio.run(c.process_campaign(mature))==1
    assert '/v1/me/library?' in service.spotify_put.call_args.args[0]
    assert 'spotify%3Atrack%3A1p80LdxRV74UKvL8gnD7ky' in service.spotify_put.call_args.args[0]
    signup=service.db.presave_campaign_signups.docs[0]
    assert c.decode_token(signup['refresh_token_encrypted'])=='rotated'
    assert asyncio.run(c.process_campaign(mature))==0
    assert service.spotify_put.await_count==1


def test_worker_retry_is_delayed_and_error_has_no_secrets(service):
    mature=campaign(release_date='2026-10-01');service.db.presave_campaigns.docs=[mature]
    service.db.presave_campaign_signups.docs=[{'id':'fan-1','campaign_id':'campaign-1','refresh_token_encrypted':c.encode_token('refresh')}]
    service.spotify_put.side_effect=RuntimeError('sensitive provider token')
    assert asyncio.run(c.process_campaign(mature))==0
    assert 'sensitive' not in service.db.presave_campaign_signups.docs[0]['save_error']
    assert asyncio.run(c.process_campaign(mature))==0
    assert service.spotify_put.await_count==1


def test_metadata_parser_rejects_wrong_platform_and_unsafe_links():
    result=c.metadata_candidates({'data':[{'name':'Song','isrc':'USABC2600001','artists':[{'name':'Artist'}],'external_metadata':{'spotify':[{'link':'https://music.apple.com/us/album/song/1'},{'link':SPOTIFY}],'deezer':[{'link':'javascript:alert(1)'}]}}]})
    assert result[0]['platform_links']=={'spotify':SPOTIFY}


def test_lookup_uses_fixed_endpoint_and_secret_header(service,monkeypatch):
    monkeypatch.setenv('ACRCLOUD_METADATA_TOKEN','secret-metadata-token')
    captured={}
    def get(url,**kwargs):
        captured.update(url=url,**kwargs)
        return SimpleNamespace(status_code=200,json=lambda:{'data':[{'name':'Song','isrc':'USABC2600001','external_metadata':{'spotify':[{'link':SPOTIFY}]}}]})
    monkeypatch.setattr(c.requests,'get',get)
    result=asyncio.run(c.lookup_metadata(c.LookupInput(isrc='USABC2600001')))
    assert result['status']=='matched'
    assert captured['url']==c.METADATA_URL
    assert captured['params']['isrc']=='USABC2600001'
    assert captured['headers']['Authorization']=='Bearer secret-metadata-token'
    assert 'secret-metadata-token' not in str(result)


def test_unconfigured_metadata_is_honest(service,monkeypatch):
    monkeypatch.delenv('ACRCLOUD_METADATA_TOKEN',raising=False)
    result=asyncio.run(c.lookup_metadata(c.LookupInput(title='Song',artist_name='Artist')))
    assert result['status']=='not_configured' and not result['candidates']


def test_automatic_lookup_requires_exact_isrc(service,monkeypatch):
    mature=campaign(release_date='2026-10-01',platform_links={})
    monkeypatch.setattr(c,'lookup_metadata',AsyncMock(return_value={'candidates':[{'isrc':'USABC2600002','platform_links':{'spotify':SPOTIFY}}]}))
    assert asyncio.run(c.resolve_campaign_links(mature))=={}


def test_expired_fan_connection_stops_retries_until_reconnected(service):
    mature=campaign(release_date='2026-10-01');service.db.presave_campaigns.docs=[mature]
    service.db.presave_campaign_signups.docs=[{'id':'fan-1','campaign_id':'campaign-1','refresh_token_encrypted':c.encode_token('refresh')}]
    service.spotify_refresh_access_token.side_effect=HTTPException(502,'Invalid client')
    assert asyncio.run(c.process_campaign(mature))==0
    assert service.db.presave_campaign_signups.docs[0]['spotify_reconnect_required'] is True
    assert asyncio.run(c.process_campaign(mature))==0
    assert service.spotify_refresh_access_token.await_count==1


def test_lookup_preserves_the_artist_selected_album(service,monkeypatch):
    monkeypatch.setenv('ACRCLOUD_METADATA_TOKEN','metadata-token')
    monkeypatch.setattr(c.requests,'get',lambda *args,**kwargs:SimpleNamespace(status_code=200,json=lambda:{'data':[{'name':'Song','external_metadata':{'spotify':[{'link':SPOTIFY}]}}]}))
    result=asyncio.run(c.lookup_metadata(c.LookupInput(source_url=ALBUM)))
    assert result['candidates'][0]['platform_links']['spotify']==ALBUM

DESTINATIONS = {'spotify':SPOTIFY,'apple_music':'https://music.apple.com/us/album/song/123','youtube':'https://www.youtube.com/watch?v=123','youtube_music':'https://music.youtube.com/watch?v=123','deezer':'https://www.deezer.com/track/123','tidal':'https://listen.tidal.com/track/123','gaana':'https://gaana.com/song/test','awa':'https://s.awa.fm/track/123','kkbox':'https://www.kkbox.com/tw/en/song/123','soundcloud':'https://soundcloud.com/artist/song'}


def test_all_destinations_are_valid_and_youtube_variants_preserved():
    assert c.store_links(DESTINATIONS)==DESTINATIONS
    payload={'data':[{'name':'Song','isrc':'USABC2600001','external_metadata':{('applemusic' if key=='apple_music' else 'youtube' if key=='youtube_music' else key):[{'link':url}] for key,url in DESTINATIONS.items()}}]}
    payload['data'][0]['external_metadata']['youtube']=[{'link':DESTINATIONS['youtube']},{'link':DESTINATIONS['youtube_music']}]
    assert c.metadata_candidates(payload)[0]['platform_links']==DESTINATIONS


def test_all_acr_services_are_batched_and_recordings_merged(service,monkeypatch):
    monkeypatch.setenv('ACRCLOUD_METADATA_TOKEN','test-token');calls=[]
    def get(url,**kwargs):
        group=kwargs['params']['platforms'].split(',');calls.append(group)
        links={name:[{'link':DESTINATIONS[{'applemusic':'apple_music'}.get(name,name)]}] for name in group}
        return SimpleNamespace(status_code=200,json=lambda:{'data':[{'name':'Song','isrc':'USABC2600001','external_metadata':links}]})
    monkeypatch.setattr(c.requests,'get',get)
    result=asyncio.run(c.lookup_metadata(c.LookupInput(isrc='USABC2600001')))
    assert len(calls)==2 and all(len(group)<=5 for group in calls)
    assert {name for group in calls for name in group}==set(c.ACR_METADATA_PLATFORMS)
    assert len(result['candidates'])==1
    assert set(result['candidates'][0]['platform_links'])==set(DESTINATIONS)-{'youtube_music'}


def test_partial_acr_failure_keeps_available_links(service,monkeypatch):
    monkeypatch.setenv('ACRCLOUD_METADATA_TOKEN','test-token')
    def get(url,**kwargs):
        if 'gaana' in kwargs['params']['platforms']:raise c.requests.ConnectionError('private provider detail')
        return SimpleNamespace(status_code=200,json=lambda:{'data':[{'name':'Song','isrc':'USABC2600001','external_metadata':{'spotify':[{'link':SPOTIFY}]}}]})
    monkeypatch.setattr(c.requests,'get',get)
    result=asyncio.run(c.lookup_metadata(c.LookupInput(isrc='USABC2600001')))
    assert result['status']=='partial' and result['warnings']
    assert result['candidates'][0]['platform_links']['spotify']==SPOTIFY
    assert 'private' not in str(result)


def test_known_spotify_link_does_not_prevent_other_store_refresh(service,monkeypatch):
    other={**DESTINATIONS,'spotify':ALBUM}
    monkeypatch.setattr(c,'lookup_metadata',AsyncMock(return_value={'candidates':[{'isrc':'USABC2600001','platform_links':other}]}))
    links=asyncio.run(c.resolve_campaign_links(campaign(release_date='2026-10-14')))
    assert links==DESTINATIONS
    assert service.db.presave_campaigns.docs[0]['platform_links']==DESTINATIONS


def test_released_campaign_refreshes_destinations_without_fans(service,monkeypatch):
    mature=campaign(release_date='2026-10-01');service.db.presave_campaigns.docs=[mature]
    lookup=AsyncMock(return_value={'candidates':[{'isrc':'USABC2600001','platform_links':DESTINATIONS}]})
    monkeypatch.setattr(c,'lookup_metadata',lookup)
    assert asyncio.run(c.process_campaign(mature))==0
    lookup.assert_awaited_once()
    assert service.db.presave_campaigns.docs[0]['platform_links']==DESTINATIONS


def test_store_lookup_outage_does_not_block_known_spotify_presave(service,monkeypatch):
    mature=campaign(release_date='2026-10-01');service.db.presave_campaigns.docs=[mature]
    service.db.presave_campaign_signups.docs=[{'id':'fan-1','campaign_id':'campaign-1','refresh_token_encrypted':c.encode_token('refresh')}]
    monkeypatch.setattr(c,'lookup_metadata',AsyncMock(side_effect=HTTPException(502,'Metadata unavailable')))
    assert asyncio.run(c.process_campaign(mature))==1
    service.spotify_put.assert_awaited_once()


def test_batch_merge_never_combines_different_recordings(service,monkeypatch):
    monkeypatch.setenv('ACRCLOUD_METADATA_TOKEN','test-token')
    def get(url,**kwargs):
        second='gaana' in kwargs['params']['platforms']
        return SimpleNamespace(status_code=200,json=lambda:{'data':[{'name':'Same title','artists':[{'name':'Same artist'}],'isrc':'USABC2600002' if second else 'USABC2600001','external_metadata':{'gaana':[{'link':DESTINATIONS['gaana']}]} if second else {'spotify':[{'link':SPOTIFY}]}}]})
    monkeypatch.setattr(c.requests,'get',get)
    rows=asyncio.run(c.lookup_metadata(c.LookupInput(title='Same title',artist_name='Same artist')))['candidates']
    assert len(rows)==2
    assert rows[0]['platform_links']=={'spotify':SPOTIFY}
    assert rows[1]['platform_links']=={'gaana':DESTINATIONS['gaana']}


def setup_upc_album(service, barcode='0123456789012'):
    service.spotify_find_album_by_upc=AsyncMock(return_value={'url':ALBUM,'name':'Release'})
    service.spotify_get_app_access_token=AsyncMock(return_value='private-app-token')
    service.spotify_get_json=AsyncMock(return_value={'name':'Release','external_ids':{'upc':barcode},'artists':[{'name':'The Artist'}],'images':[{'url':'https://example.com/art.jpg'}],'tracks':{'items':[{'external_urls':{'spotify':SPOTIFY}}]}})


def test_upc_lookup_verifies_album_and_returns_album_not_track(service,monkeypatch):
    setup_upc_album(service)
    monkeypatch.delenv('ACRCLOUD_METADATA_TOKEN',raising=False)
    result=asyncio.run(c.lookup_metadata(c.LookupInput(upc='123456789012')))
    assert result['candidates'][0]['upc']=='123456789012'
    assert result['candidates'][0]['platform_links']=={'spotify':ALBUM}
    assert 'private-app-token' not in str(result)
    service.spotify_find_album_by_upc.assert_awaited_once_with('123456789012')


def test_upc_lookup_rejects_different_release(service):
    setup_upc_album(service,barcode='999999999999')
    result=asyncio.run(c.lookup_metadata(c.LookupInput(upc='123456789012')))
    assert result['status']=='not_found' and not result['candidates']


@pytest.mark.parametrize('barcode',['USABC2600001','123','123456789012evil'])
def test_upc_validation_rejects_recording_ids_and_invalid_barcodes(barcode):
    with pytest.raises(HTTPException):c.normalize_upc(barcode)


def test_upc_worker_saves_album_and_does_not_fall_back_to_isrc(service):
    setup_upc_album(service)
    mature=campaign(upc='123456789012',platform_links={},release_date='2026-10-01')
    service.db.presave_campaigns.docs=[mature]
    service.db.presave_campaign_signups.docs=[{'id':'fan-1','campaign_id':'campaign-1','refresh_token_encrypted':c.encode_token('refresh')}]
    assert asyncio.run(c.process_campaign(mature))==1
    assert 'spotify%3Aalbum%3A4aawyAB9vmqN3uQ7FjRGTy' in service.spotify_put.call_args.args[0]
    service.spotify_find_track_by_isrc.assert_not_awaited()


def test_upc_campaign_persists_and_locks_release_barcode(service):
    data=c.CampaignInput(title='Next song',artist_name='The Artist',release_date='2026-10-15',slug='next-song',upc='123456789012',rights_confirmed=True)
    result=asyncio.run(c.save_campaign(data,{'_id':'artist-1'},campaign()))
    assert result['upc']=='123456789012'
    assert result['isrc']=='USABC2600001'
    service.db.presave_campaign_signups.docs=[{'campaign_id':'campaign-1','refresh_token_encrypted':'encrypted'}]
    data.upc='123456789013'
    with pytest.raises(HTTPException) as error:asyncio.run(c.save_campaign(data,{'_id':'artist-1'},service.db.presave_campaigns.docs[0]))
    assert error.value.status_code==409


def test_acr_album_links_do_not_discard_recording_links():
    result=c.metadata_candidates({'data':[{'name':'Song','external_metadata':{'spotify':[{'link':SPOTIFY,'album':{'id':'4aawyAB9vmqN3uQ7FjRGTy'}}],'youtube':[{'link':'https://music.youtube.com/watch?v=123','album':{'link':'https://music.youtube.com/browse/MPRE123'}}]}}]})[0]
    assert result['platform_links']['spotify']==SPOTIFY
    assert result['album_links']['spotify']==ALBUM
    assert result['album_links']['youtube_music']=='https://music.youtube.com/browse/MPRE123'


@pytest.mark.parametrize('release_date,eligible', [('2026-10-13',True),('2026-10-14',True),('2026-10-15',False),('',False)])
def test_store_scan_starts_only_on_release_day(service,monkeypatch,release_date,eligible):
    row=campaign(release_date=release_date,upc='123456789012')
    lookup=AsyncMock(return_value={'candidates':[]})
    monkeypatch.setattr(c,'lookup_upc_metadata',lookup)
    assert c.campaign_metadata_refresh_due(row) is eligible
    asyncio.run(c.resolve_campaign_links(row))
    assert lookup.await_count==int(eligible)
    service.spotify_find_track_by_isrc.assert_not_awaited()


@pytest.mark.parametrize('count',[3,4,5])
def test_any_four_destinations_complete_scanning(service,count):
    # No Spotify/Apple/YouTube requirement: any four verified stores count.
    links={key:DESTINATIONS[key] for key in ['deezer','tidal','gaana','awa','kkbox'][:count]}
    row=campaign(release_date='2026-10-14',platform_links=links)
    assert c.campaign_metadata_refresh_due(row) is (count<4)


def test_queued_future_and_now_complete_campaigns_are_skipped(service,monkeypatch):
    service.get_current_user=AsyncMock(return_value={'_id':'admin-1','role':'owner'})
    rows=[campaign(release_date='2026-10-14'),campaign(id='future',release_date='2026-10-15')]
    service.db.presave_campaigns.docs=rows
    assert asyncio.run(c.queue_store_sync(None))['total']==1
    rows[0]['platform_links']=DESTINATIONS
    lookup=AsyncMock()
    monkeypatch.setattr(c,'lookup_metadata',lookup)
    asyncio.run(c.process_store_sync_batch())
    lookup.assert_not_awaited()
    assert rows[0]['store_sync_status']=='skipped'
    assert 'store_sync_status' not in rows[1]


def test_artist_explicit_sync_can_enrich_completed_campaign(service,monkeypatch):
    row=campaign(release_date='2026-10-14',platform_links={key:DESTINATIONS[key] for key in ['spotify','apple_music','deezer','tidal']})
    service.db.presave_campaigns.docs=[row]
    monkeypatch.setattr(c,'lookup_metadata',AsyncMock(return_value={'candidates':[{'isrc':row['isrc'],'platform_links':DESTINATIONS}]}))
    result=asyncio.run(c.artist_sync_stores(row['id'],None))
    assert result['store_link_count']==len(DESTINATIONS)
    assert result['platform_links']==DESTINATIONS


def test_artist_cannot_force_another_owners_scan(service,monkeypatch):
    service.db.presave_campaigns.docs[0]['owner_key']='someone-else'
    lookup=AsyncMock()
    monkeypatch.setattr(c,'resolve_campaign_links',lookup)
    with pytest.raises(HTTPException) as error:
        asyncio.run(c.artist_sync_stores('campaign-1',None))
    assert error.value.status_code==404
    lookup.assert_not_awaited()


@pytest.mark.parametrize('count,release_date',[(4,'2026-12-01'),(3,'2020-01-01')])
def test_admin_queue_excludes_complete_campaigns_and_ignores_bad_legacy_urls(service,monkeypatch,count,release_date):
    from backend import server
    rows=[{'id':'complete','status':'approved','release_date':release_date}, {'id':'missing','status':'approved','release_date':'2026-12-01','platform_links':{'spotify':'https://open.spotify.com/artist/not-a-release'}}]
    class Cursor:
        def __init__(self,values): self.values=values
        def sort(self,*args): return self
        async def to_list(self,*args): return self.values
    monkeypatch.setattr(server,'db',SimpleNamespace(
        releases=SimpleNamespace(find=lambda *args:Cursor(rows)),
        pre_save_signups=SimpleNamespace(aggregate=lambda *args:Cursor([])),
        presave_campaigns=SimpleNamespace(find=lambda *args:Cursor([{'release_id':'complete','platform_links':dict(list(DESTINATIONS.items())[:count])}])),
    ))
    monkeypatch.setattr(server,'get_current_user',AsyncMock(return_value={'_id':'admin','role':'owner'}))
    monkeypatch.setattr(server,'serialize_admin_presave_release',AsyncMock(side_effect=lambda release,*args:release))
    result=asyncio.run(server.get_admin_presaves(None))
    assert [row['id'] for row in result['items']]==['missing']
    assert result['summary']['total_releases']==1


def test_invalid_legacy_links_do_not_count_as_confirmed_destinations():
    assert c.confirmed_store_link_count({'spotify':'https://open.spotify.com/artist/invalid','apple_music':DESTINATIONS['apple_music'],'custom':'https://example.com'})==1


@pytest.mark.parametrize('count',[3,4])
def test_legacy_presaves_do_not_search_missing_spotify_after_completion(monkeypatch,count):
    from backend import server
    monkeypatch.setattr(server,'spotify_is_configured',lambda:True)
    links={key:DESTINATIONS[key] for key in ['deezer','tidal','gaana','awa'][:count]}
    monkeypatch.setattr(server,'build_platform_links',lambda release:links)
    lookup=AsyncMock()
    monkeypatch.setattr(server,'spotify_find_album_by_upc',lookup)
    result=asyncio.run(server.attempt_spotify_presaves_for_release({'release_date':'2020-01-01','upc':'123456789012'}))
    assert result['saved_count']==0
    lookup.assert_not_awaited()


def test_spotify_paused_hides_presave_and_skips_spotify_calls(service, monkeypatch):
    monkeypatch.delenv('SPOTIFY_PRESAVE_ENABLED', raising=False)
    monkeypatch.delenv('DISTROGRID_SPOTIFY_PRESAVE', raising=False)
    future = campaign(release_date='2026-12-30')
    assert c.public_data(future)['spotify_presave_available'] is False
    service.db.presave_campaigns.docs = [future]
    with pytest.raises(HTTPException) as error:
        asyncio.run(c.campaign_spotify_start('next-song', c.SpotifyFanInput(email='fan@example.com', consent=True)))
    assert error.value.status_code == 503
    service.spotify_find_album_by_upc = AsyncMock(side_effect=AssertionError('Spotify must not be called'))
    service.db.presave_campaign_signups.docs = [{'id': 'fan-1', 'campaign_id': 'campaign-1', 'refresh_token_encrypted': c.encode_token('refresh')}]
    asyncio.run(c.worker_once())
    service.spotify_put.assert_not_called(); service.attempt_spotify_presaves_for_release.assert_not_called()


def test_upc_lookup_uses_acrcloud_by_catalog_isrc_while_spotify_paused(service, monkeypatch):
    monkeypatch.delenv('SPOTIFY_PRESAVE_ENABLED', raising=False)
    service.spotify_find_album_by_upc = AsyncMock(side_effect=AssertionError('Spotify must not be called'))
    service.db.releases.docs = [{'id': 'release-1', 'upc': '123456789012', 'tracks': [{'isrc': 'USABC2600001'}, {'isrc': 'USABC2600002'}]}]
    seen = []
    async def acr(data):
        seen.append(data.isrc)
        other = {'isrc': data.isrc, 'upc': '00999999999999', 'platform_links': {'deezer': 'https://www.deezer.com/track/9'}, 'album_links': {'deezer': 'https://www.deezer.com/album/9'}}
        match = {'isrc': data.isrc, 'upc': '0123456789012', 'title': 'Next song', 'platform_links': {'deezer': 'https://www.deezer.com/track/1'},
                 'album_links': {'spotify': ALBUM, 'apple_music': 'https://music.apple.com/us/album/next/1', 'deezer': 'https://www.deezer.com/album/1'}}
        return {'candidates': [other, match] if data.isrc == 'USABC2600002' else [other]}
    monkeypatch.setattr(c, 'lookup_metadata', acr)
    result = asyncio.run(c.lookup_upc_metadata(c.LookupInput(upc='123456789012')))
    assert seen == ['USABC2600001', 'USABC2600002']
    links = result['candidates'][0]['platform_links']
    assert links['spotify'] == ALBUM and links['deezer'] == 'https://www.deezer.com/album/1' and links['apple_music'].startswith('https://music.apple.com/')
    service.db.releases.docs = []
    assert asyncio.run(c.lookup_upc_metadata(c.LookupInput(upc='123456789012')))['candidates'] == []
