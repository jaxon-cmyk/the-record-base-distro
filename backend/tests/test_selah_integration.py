"""No provider connections: draft safety, dispatch confirmation, and release-specific consent."""
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

import jwt
import pytest
from bson import ObjectId
from fastapi import BackgroundTasks, FastAPI, HTTPException
from mongomock_motor import AsyncMongoMockClient
from starlette.requests import Request

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from backend import selah_integration as M


@pytest.fixture
def env(monkeypatch, tmp_path):
    db = AsyncMongoMockClient().selah_test
    actor = {"_id": "u1", "email": "owner@music.test", "name": "Artist One", "role": "owner"}
    async def auth(request):
        if not actor:
            raise HTTPException(401, "Not authenticated")
        return actor
    def permission(user, panel):
        if user.get("role") not in {"owner", "admin", "cmo"}:
            raise HTTPException(403, "Admin permission required")
    core = SimpleNamespace(app=FastAPI(), db=db, get_current_user=auth, require_admin_panel_access=permission,
        send_notification_email=AsyncMock(return_value={"id": "provider-accepted"}), is_email_delivery_configured=lambda: True,
        get_jwt_secret=lambda: "test-only-selah-secret-at-least-32-characters", ObjectId=ObjectId,
        get_artwork_file_candidates=lambda release_id: [tmp_path / (release_id + '.jpg')],
        resolve_track_audio_path=lambda release_id, track: str(tmp_path / (release_id + '.wav')),
        resolve_release_audio_path=lambda release: str(tmp_path / (release['id'] + '.wav')))
    M.configure(core)
    monkeypatch.setattr(M.asyncio, 'sleep', AsyncMock())
    request = Request({"type": "http", "method": "GET", "path": "/", "headers": []})
    return core, actor, request


@pytest.mark.asyncio
async def test_default_invitation_is_held_and_never_sends(env):
    core, actor, request = env
    result = await M.campaigns(request)
    invitation = result['items'][0]
    assert invitation['status'] == 'draft' and invitation['held_for_approval']
    assert invitation['cta_url'].endswith('/selah/#opt-in')
    assert result['drafts_send_automatically'] is False
    await M.deliver_campaign(M.INVITE_ID)
    preview = await M.preview_campaign(M.INVITE_ID, request)
    assert 'Review my releases' in preview['html']
    assert await core.db.selah_enrollments.count_documents({}) == 0
    core.send_notification_email.assert_not_awaited()


@pytest.mark.asyncio
async def test_saved_draft_survives_refresh_and_revision_conflicts(env):
    core, _, request = env
    await M.ensure_invitation()
    updated = await M.update_campaign(M.INVITE_ID, M.CampaignInput(subject='Updated invitation', body='My saved draft', revision=1), request)
    assert updated['revision'] == 2
    await M.ensure_invitation()
    assert (await M.preview_campaign(M.INVITE_ID, request))['campaign']['body'] == 'My saved draft'
    with pytest.raises(HTTPException) as error:
        await M.update_campaign(M.INVITE_ID, M.CampaignInput(subject='Stale', body='Stale', revision=1), request)
    assert error.value.status_code == 409
    core.send_notification_email.assert_not_awaited()


@pytest.mark.asyncio
async def test_audience_has_no_5000_cap_and_honors_optouts(env):
    core, _, _ = env
    await core.db.users.insert_many([{'email': f'user{i}@music.test'} for i in range(5003)])
    await core.db.users.insert_many([{'email': 'USER1@music.test'}, {'email': 'banned@music.test', 'banned_at': 'now'}, {'email': 'optout@music.test', 'privacy_marketing_emails': False}, {'email': 'qa@example.invalid'}, {'email': 'demo@music.test', 'is_demo_account': True}])
    await core.db.marketing_email_suppressions.insert_one({'email': 'user0@music.test'})
    result = await M.audience()
    assert len(result) == 5002
    assert 'user0@music.test' not in result and 'banned@music.test' not in result


@pytest.mark.asyncio
async def test_draft_preview_escapes_html(env):
    core, _, request = env
    campaign = await M.create_campaign(M.CampaignInput(subject='Test <script>', body='<img src=x onerror=alert(1)>', revision=1), request)
    result = await M.preview_campaign(campaign['id'], request)
    assert '<script>' not in result['html'] and '<img src=x' not in result['html']
    assert '<meta charset="utf-8">' in result['html']
    core.send_notification_email.assert_not_awaited()


@pytest.mark.asyncio
async def test_send_requires_current_audience_and_explicit_confirmation(env):
    core, _, request = env
    await core.db.users.insert_one({'email': 'artist@music.test'})
    await M.ensure_invitation()
    for phrase, count, fingerprint in [('SEND', 1, M.audience_fingerprint(['artist@music.test'])), ('SEND 1', 2, 'stale'), ('SEND 1', 1, 'stale')]:
        with pytest.raises(HTTPException):
            await M.send_campaign(M.INVITE_ID, M.CampaignSend(revision=1, recipient_count=count, audience_fingerprint=fingerprint, confirmation=phrase), request, BackgroundTasks())
    assert (await core.db.marketing_campaigns.find_one({'id': M.INVITE_ID}))['status'] == 'draft'
    core.send_notification_email.assert_not_awaited()


@pytest.mark.asyncio
async def test_explicit_send_is_single_use_and_records_provider_acceptance(env):
    core, _, request = env
    await core.db.users.insert_one({'email': 'artist@music.test'})
    await M.ensure_invitation()
    payload = M.CampaignSend(revision=1, recipient_count=1, audience_fingerprint=M.audience_fingerprint(['artist@music.test']), confirmation='SEND 1')
    background = BackgroundTasks()
    await M.send_campaign(M.INVITE_ID, payload, request, background)
    core.send_notification_email.assert_not_awaited()
    await background()
    core.send_notification_email.assert_awaited_once()
    assert 'email-preferences/' in core.send_notification_email.call_args.args[2]
    campaign = await core.db.marketing_campaigns.find_one({'id': M.INVITE_ID})
    assert campaign['status'] == 'complete' and campaign['delivery_counts']['accepted'] == 1
    with pytest.raises(HTTPException):
        await M.send_campaign(M.INVITE_ID, payload, request, BackgroundTasks())
    await M.deliver_campaign(M.INVITE_ID)
    core.send_notification_email.assert_awaited_once()


@pytest.mark.asyncio
async def test_delivery_rechecks_unsubscribe_after_approval(env):
    core, _, request = env
    await core.db.users.insert_one({'email': 'artist@music.test'})
    await M.ensure_invitation()
    background = BackgroundTasks()
    await M.send_campaign(M.INVITE_ID, M.CampaignSend(revision=1, recipient_count=1, audience_fingerprint=M.audience_fingerprint(['artist@music.test']), confirmation='SEND 1'), request, background)
    await core.db.marketing_email_suppressions.insert_one({'email': 'artist@music.test'})
    await background()
    assert (await core.db.marketing_campaigns.find_one({'id': M.INVITE_ID}))['delivery_counts']['skipped'] == 1
    core.send_notification_email.assert_not_awaited()


@pytest.mark.asyncio
async def test_provider_uncertainty_does_not_auto_retry(env):
    core, _, request = env
    core.send_notification_email.return_value = None
    await core.db.users.insert_one({'email': 'artist@music.test'})
    await M.ensure_invitation()
    background = BackgroundTasks()
    await M.send_campaign(M.INVITE_ID, M.CampaignSend(revision=1, recipient_count=1, audience_fingerprint=M.audience_fingerprint(['artist@music.test']), confirmation='SEND 1'), request, background)
    await background()
    assert (await core.db.marketing_campaigns.find_one({'id': M.INVITE_ID}))['delivery_counts']['unconfirmed'] == 1
    await M.deliver_campaign(M.INVITE_ID)
    core.send_notification_email.assert_awaited_once()


@pytest.mark.asyncio
async def test_listener_cannot_manage_campaigns(env):
    core, actor, request = env
    actor['role'] = 'artist'
    with pytest.raises(HTTPException) as error:
        await M.campaigns(request)
    assert error.value.status_code == 403
    core.send_notification_email.assert_not_awaited()


@pytest.mark.asyncio
async def test_opening_opt_in_does_not_grant_permission(env):
    core, actor, request = env
    await core.db.releases.insert_one({'id': 'mine', 'user_id': 'u1', 'status': 'live', 'title': 'My Song'})
    page = await M.enrollment(request)
    assert page['consent'] is None and page['releases'][0]['id'] == 'mine'
    assert await core.db.selah_enrollments.count_documents({}) == 0
    core.send_notification_email.assert_not_awaited()


@pytest.mark.asyncio
async def test_opt_in_requires_owned_releases_and_explicit_rights(env, monkeypatch):
    core, _, request = env
    monkeypatch.setattr(M, 'queue_sync', AsyncMock(return_value={'status': 'queued', 'error': None}))
    await core.db.releases.insert_many([{'id': 'mine', 'user_id': 'u1', 'status': 'live', 'title': 'Mine'}, {'id': 'foreign', 'user_id': 'u2', 'status': 'live', 'title': 'Not mine'}, {'id': 'draft', 'user_id': 'u1', 'status': 'draft', 'title': 'Draft'}])
    for ids, rights, christian in [(['mine'], False, True), (['mine'], True, False), (['foreign'], True, True), (['draft'], True, True), ([], True, True)]:
        with pytest.raises(HTTPException):
            await M.save_enrollment(M.EnrollmentInput(active=True, release_ids=ids, rights_confirmed=rights, christian_music_confirmed=christian, consent_version=M.CONSENT_VERSION), request)
    M.queue_sync.assert_not_awaited()
    result = await M.save_enrollment(M.EnrollmentInput(active=True, release_ids=['mine'], rights_confirmed=True, christian_music_confirmed=True, consent_version=M.CONSENT_VERSION), request)
    assert result['saved']
    consent = await core.db.selah_enrollments.find_one({'user_id': 'u1'})
    assert consent['release_ids'] == ['mine'] and consent['active']
    assert await core.db.selah_consent_events.count_documents({}) == 1
    assert (await core.db.releases.find_one({'id': 'mine'}))['status'] == 'live'
    core.send_notification_email.assert_not_awaited()


@pytest.mark.asyncio
async def test_withdrawal_removes_sharing_without_touching_distribution(env, monkeypatch):
    core, _, request = env
    monkeypatch.setattr(M, 'queue_sync', AsyncMock(return_value={'status': 'queued', 'error': None}))
    await core.db.releases.insert_one({'id': 'mine', 'user_id': 'u1', 'status': 'live'})
    await core.db.selah_enrollments.insert_one({'user_id': 'u1', 'active': True, 'release_ids': ['mine']})
    await M.save_enrollment(M.EnrollmentInput(active=False, consent_version=M.CONSENT_VERSION), request)
    consent = await core.db.selah_enrollments.find_one({'user_id': 'u1'})
    assert not consent['active'] and consent['release_ids'] == []
    assert (await core.db.releases.find_one({'id': 'mine'}))['status'] == 'live'
    core.send_notification_email.assert_not_awaited()


@pytest.mark.asyncio
async def test_signed_preferences_get_is_read_only_and_post_suppresses(env):
    core, _, _ = env
    token = M.preference_token('artist@music.test')
    assert (await M.email_preferences(token))['unsubscribed'] is False
    assert await core.db.marketing_email_suppressions.count_documents({}) == 0
    await M.save_email_preferences(M.PreferencesInput(token=token))
    assert (await M.email_preferences(token))['unsubscribed']
    bad = jwt.encode({'email': 'artist@music.test', 'purpose': 'other'}, core.get_jwt_secret(), algorithm='HS256')
    with pytest.raises(HTTPException):
        await M.email_preferences(bad)
    core.send_notification_email.assert_not_awaited()


@pytest.mark.asyncio
async def test_bridge_requires_key_and_only_exports_selected_releases(env, monkeypatch):
    core, _, _ = env
    monkeypatch.setenv('SELAH_BRIDGE_KEY', 'test-bridge-secret')
    request = Request({'type': 'http', 'method': 'GET', 'path': '/', 'headers': [(b'authorization', b'Bearer test-bridge-secret')]})
    await core.db.selah_enrollments.insert_one({'user_id': 'u1', 'active': True, 'release_ids': ['mine'], 'artist_name': 'Artist One', 'email': 'artist@music.test', 'updated_at': 'revision-one'})
    await core.db.releases.insert_many([{'id': 'mine', 'user_id': 'u1', 'status': 'live', 'title': 'Mine'}, {'id': 'not-selected', 'user_id': 'u1', 'status': 'live', 'title': 'Other'}])
    result = await M.export_catalog('u1', request)
    assert [r['id'] for r in result['releases']] == ['mine']
    assert (await M.active_source_releases(request))['items'] == [{'user_id': 'u1', 'release_id': 'mine'}]
    with pytest.raises(HTTPException):
        M.bridge(Request({'type': 'http', 'method': 'GET', 'path': '/', 'headers': []}))
