"""Artwork follows verified store matches and never replaces an uploaded cover."""
from copy import deepcopy
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest
from fastapi import HTTPException
from backend import ffm_presaves as c

TRACK = 'https://open.spotify.com/track/1p80LdxRV74UKvL8gnD7ky'
ALBUM = 'https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy'
COVER = 'https://i.scdn.co/image/cover'


@pytest.fixture
def service(monkeypatch):
    collection = SimpleNamespace(update_one=AsyncMock())
    server = SimpleNamespace(db=SimpleNamespace(presave_campaigns=collection), reserve_ffm_lookup=AsyncMock(), validate_bio_image_url=lambda value: value, spotify_find_track_by_isrc=AsyncMock(return_value=None), spotify_get_app_access_token=AsyncMock(return_value='app-token'), spotify_get_json=AsyncMock(return_value={'album': {'images': [{'url': COVER}]}}))
    monkeypatch.setattr(c, 'S', server)
    return server


@pytest.mark.asyncio
@pytest.mark.parametrize('url,kind', [(TRACK, 'tracks'), (ALBUM, 'albums')])
async def test_lookup_fetches_cover_from_exact_spotify_destination(service, url, kind):
    if kind == 'albums': service.spotify_get_json.return_value = {'images': [{'url': COVER}]}
    candidates = [{'artwork_url': '', 'platform_links': {'spotify': url}}]
    await c.enrich_metadata_artwork(candidates)
    assert candidates[0]['artwork_url'] == COVER
    target = c.spotify_target(url)
    service.spotify_get_json.assert_awaited_once_with(f"https://api.spotify.com/v1/{kind}/{target['id']}?market=US", 'app-token')


@pytest.mark.asyncio
async def test_existing_metadata_cover_does_not_need_spotify(service):
    candidates = [{'artwork_url': COVER, 'platform_links': {'spotify': TRACK}}]
    await c.enrich_metadata_artwork(candidates)
    service.spotify_get_app_access_token.assert_not_awaited()


@pytest.mark.asyncio
@pytest.mark.parametrize('failure', ['token', 'catalogue', 'not_configured'])
async def test_artwork_provider_failure_keeps_successful_links(service, failure):
    if failure == 'token': service.spotify_get_app_access_token.side_effect = HTTPException(502, 'Unavailable')
    elif failure == 'catalogue': service.spotify_get_json.side_effect = HTTPException(429, 'Retry later')
    else: service.spotify_get_app_access_token.return_value = None
    candidate = {'artwork_url': '', 'platform_links': {'spotify': TRACK}}
    await c.enrich_metadata_artwork([candidate])
    assert candidate == {'artwork_url': '', 'platform_links': {'spotify': TRACK}}


@pytest.mark.parametrize('value', ['javascript:alert(1)', 'http://example.com/cover', {'url': COVER}, 'https://user:password@example.com/cover', 'https://example.com:invalid/cover'])
def test_provider_cover_must_be_a_secure_image_url(value):
    assert c.metadata_artwork({'cover': value}) == ''


@pytest.mark.asyncio
@pytest.mark.parametrize('existing,count,artwork', [('', 1, COVER), (COVER, 1, 'https://example.com/other.jpg'), ('', 2, COVER), ('', 1, 'javascript:alert(1)')])
async def test_store_sync_saves_only_unambiguous_missing_artwork(service, monkeypatch, existing, count, artwork):
    row = {'id': 'song', 'release_date': '2026-11-02', 'platform_links': {'spotify': TRACK}, 'upc': '700173002992', 'artwork_url': existing}
    candidate = {'platform_links': {'spotify': ALBUM}, 'artwork_url': artwork}
    monkeypatch.setattr(c, 'lookup_upc_metadata', AsyncMock(return_value={'candidates': [deepcopy(candidate) for _ in range(count)]}))
    await c.resolve_campaign_links(row, force=True)
    writes = [call for call in service.db.presave_campaigns.update_one.call_args_list if 'artwork_url' in call.args[1].get('$set', {})]
    if not existing and count == 1 and artwork == COVER:
        assert len(writes) == 1
        assert writes[0].args[1]['$set']['artwork_url'] == COVER
        # The database condition also protects a concurrent manual upload.
        assert writes[0].args[0]['$or'] == [{'artwork_url': {'$exists': False}}, {'artwork_url': None}, {'artwork_url': ''}]
    else:
        assert not writes


@pytest.mark.asyncio
async def test_lookup_enriches_the_source_edition_after_merging(service, monkeypatch):
    monkeypatch.setenv('ACRCLOUD_METADATA_TOKEN', 'test-only')
    payload = {'data': [{'name': 'PRESCENCE', 'artists': [{'name': 'Jaxon West'}], 'isrc': 'USABC2600001', 'external_metadata': {'spotify': [{'link': TRACK}]}}]}
    monkeypatch.setattr(c.requests, 'get', Mock(return_value=SimpleNamespace(status_code=200, json=lambda: payload)))
    service.spotify_get_json.return_value = {'images': [{'url': COVER}]}
    result = await c.lookup_metadata(c.LookupInput(source_url=ALBUM))
    assert result['candidates'][0]['platform_links']['spotify'] == ALBUM
    assert result['candidates'][0]['artwork_url'] == COVER
    assert '/albums/' in service.spotify_get_json.call_args.args[0]
