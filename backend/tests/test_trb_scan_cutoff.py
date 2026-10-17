"""Distribution platform automatic store-discovery cutoff boundaries."""
import asyncio
from datetime import timedelta
from unittest.mock import AsyncMock
import pytest
from backend import presave_campaigns as c
from backend.tests.test_presave_campaigns import service,campaign,NOW,DESTINATIONS

@pytest.fixture(autouse=True)
def standalone(service,monkeypatch):
    service.reserve_ffm_lookup=AsyncMock()
    monkeypatch.setattr(c,'S',service)
    monkeypatch.setattr(c,'utcnow',lambda:NOW)


@pytest.mark.parametrize('age,count,eligible',[
    (-1,0,False),(-1,3,False),(0,3,True),(6,3,True),(7,3,True),
    (8,3,False),(30,3,False),(30,2,True),(0,4,False),(8,4,False),
])
def test_automatic_discovery_release_day_and_week_cutoff(service,age,count,eligible):
    links={key:DESTINATIONS[key] for key in ['deezer','tidal','gaana','awa'][:count]}
    row=campaign(release_date=(NOW.date()-timedelta(days=age)).isoformat(),platform_links=links,isrc='',upc='123456789012')
    assert c.campaign_store_scan_eligible(row) is eligible
    assert c.campaign_metadata_refresh_due(row) is eligible


def test_old_three_store_campaign_skips_provider_but_manual_scan_still_works(service,monkeypatch):
    row=campaign(release_date=(NOW.date()-timedelta(days=8)).isoformat(),platform_links={key:DESTINATIONS[key] for key in ['deezer','tidal','gaana']},upc='123456789012')
    lookup=AsyncMock(return_value={'candidates':[{'platform_links':DESTINATIONS}]})
    monkeypatch.setattr(c,'lookup_upc_metadata',lookup)
    asyncio.run(c.resolve_campaign_links(row))
    lookup.assert_not_awaited()
    service.spotify_find_track_by_isrc.assert_not_awaited()
    asyncio.run(c.resolve_campaign_links(row,force=True))
    lookup.assert_awaited_once()


def test_bulk_sync_skips_old_three_store_campaigns(service,monkeypatch):
    service.get_current_user=AsyncMock(return_value={'_id':'admin-1','role':'owner'})
    links={key:DESTINATIONS[key] for key in ['deezer','tidal','gaana']}
    service.db.presave_campaigns.docs=[
        campaign(id='old',release_date=(NOW.date()-timedelta(days=8)).isoformat(),platform_links=links),
        campaign(id='week',release_date=(NOW.date()-timedelta(days=7)).isoformat(),platform_links=links),
        campaign(id='future',release_date=(NOW.date()+timedelta(days=1)).isoformat(),platform_links={}),
    ]
    assert asyncio.run(c.queue_store_sync(None))['total']==1
    assert 'store_sync_status' not in service.db.presave_campaigns.docs[0]
    assert service.db.presave_campaigns.docs[1]['store_sync_status']=='queued'
    assert 'store_sync_status' not in service.db.presave_campaigns.docs[2]
