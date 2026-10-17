from backend.tests.test_api_contract import server


def test_every_new_share_url_uses_trb_campaign_and_custom_slug():
    release = {'id': 'release-1', 'promo_slug': 'old-share', 'trb_presave_campaign_id': 'campaign-1', 'trb_presave_campaign_slug': 'artist-custom-link', 'external_pre_save_url': 'https://too.fm/legacy'}
    urls = server.build_release_urls(release)
    assert urls['smart_link_url'] == urls['pre_save_url'] == f'{server.FRONTEND_URL}/pre-save/c/artist-custom-link'


def test_release_without_campaign_uses_internal_presave_fallback():
    urls = server.build_release_urls({'id': 'release-1', 'promo_slug': 'old-share', 'external_pre_save_url': 'https://too.fm/legacy'})
    assert urls['smart_link_url'] == urls['pre_save_url'] == f'{server.FRONTEND_URL}/pre-save/old-share'


def test_unlinked_campaign_slug_is_not_published():
    urls = server.build_release_urls({'id': 'release-1', 'trb_presave_campaign_slug': 'disabled'})
    assert urls['smart_link_url'] == f'{server.FRONTEND_URL}/pre-save/release-1'


def test_video_preview_contract_is_preserved():
    urls = server.build_release_urls({'id': 'video-1', 'distribution_mode': 'video', 'video_path': 'video.mp4'})
    assert urls['video_preview_url'] == f'{server.PUBLIC_API_BASE_URL}/api/releases/video-1/video-preview'


def test_unified_page_does_not_expose_drafts(monkeypatch):
    import asyncio
    from types import SimpleNamespace
    from unittest.mock import AsyncMock
    import pytest
    monkeypatch.setattr(server, 'get_release_by_ref', AsyncMock(return_value={'id': 'draft', 'status': 'draft'}))
    with pytest.raises(server.HTTPException) as error:
        asyncio.run(server.public_release_pre_save('draft', SimpleNamespace(method='GET')))
    assert error.value.status_code == 404
