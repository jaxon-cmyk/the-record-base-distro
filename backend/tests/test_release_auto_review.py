"""Auto Review: complete evidence, regular-queue fallback, actions, locks and settings."""
import asyncio
import copy
import os
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
os.environ.setdefault('MONGO_URL', 'mongodb://localhost:27017')
os.environ.setdefault('DB_NAME', 'test_db')
os.environ.setdefault('JWT_SECRET', 'test-secret')
from backend import server, release_auto_review as review
DELIVERY_PIPELINE = server.run_automated_release_delivery_pipeline


def get(doc, key):
    value = doc
    for item in key.split('.'):
        value = value.get(item) if isinstance(value, dict) else None
    return value


def matches(doc, query):
    for key, expected in query.items():
        if key == '$and':
            if not all(matches(doc, q) for q in expected): return False
        elif key == '$or':
            if not any(matches(doc, q) for q in expected): return False
        elif isinstance(expected, dict) and any(k.startswith('$') for k in expected):
            actual = get(doc, key)
            for op, value in expected.items():
                if op == '$ne' and actual == value: return False
                if op == '$in' and actual not in value: return False
                if op == '$nin' and actual in value: return False
                if op == '$exists' and (actual is not None) != value: return False
                if op == '$lt' and (actual is None or actual >= value): return False
        elif get(doc, key) != expected: return False
    return True


class Cursor:
    def __init__(self, docs): self.docs = docs
    def sort(self, *args): return self
    def limit(self, value): self.docs = self.docs[:value]; return self
    async def to_list(self, length): return copy.deepcopy(self.docs[:length])


class Collection:
    def __init__(self, docs=()): self.docs = copy.deepcopy(list(docs)); self.race = None
    async def find_one(self, query, *args):
        return copy.deepcopy(next((d for d in self.docs if matches(d, query)), None))
    def find(self, query, *args): return Cursor([d for d in self.docs if matches(d, query)])
    async def update_one(self, query, update, upsert=False, array_filters=None):
        if self.race:
            self.race(self.docs[0]); self.race = None
        doc = next((d for d in self.docs if matches(d, query)), None)
        if doc is None and upsert: doc = dict(query); self.docs.append(doc)
        if doc is None: return SimpleNamespace(matched_count=0)
        for key, value in update.get('$set', {}).items():
            if '.$[notice].' in key:
                array, field = key.split('.$[notice].')
                marker, expected = next(iter(array_filters[0].items()))
                for event in doc.get(array, []):
                    if event.get(marker.split('.', 1)[1]) == expected: event[field] = copy.deepcopy(value)
            else:
                parts = key.split('.'); target = doc
                for part in parts[:-1]: target = target.setdefault(part, {})
                target[parts[-1]] = copy.deepcopy(value)
        for key, value in update.get('$push', {}).items():
            items = doc.setdefault(key, [])
            if '$each' in value:
                items.extend(copy.deepcopy(value['$each']))
                if '$slice' in value: doc[key] = items[value['$slice']:]
            else: items.append(copy.deepcopy(value))
        return SimpleNamespace(matched_count=1)


@pytest.fixture
def workflow(monkeypatch, tmp_path):
    from PIL import Image
    artwork = tmp_path / 'artwork.jpg'; Image.new('RGB', (1000, 1000)).save(artwork)
    release = {'id':'release', 'user_id':'artist', 'status':'pending', 'updated_at':'submitted',
        'distribution_mode':'music', 'title':'Original', 'genre':'Rock', 'language':'English',
        'rights_certified':True, 'artwork_path':str(artwork), 'release_date':'2026-12-01',
        'primary_artists':['Artist'], 'tracks':[{'id':'track1','track_number':1,'title':'Original','audio_path':'original.flac'}],
        'moderation_status':'CLEARED', 'moderation_checked_at':'scan-finished',
        'moderation_details':{'scan_decision':{'scan_status':'auto_cleared','passed':True,'risk_signals':[]},
            'tracks':[{'track_number':1,'audio_qc':{'passed':True},'free_ai':{'passed':True},'audio_source_scan':{'passed':True}}]}}
    release['moderation_details']['auto_review_source_fingerprint'] = review.source_fingerprint(server, release)
    history = [{'id':f'old-{i}', 'user_id':'artist', 'status':'approved'} for i in range(5)]
    releases = Collection([release, *history]); settings = Collection()
    db = SimpleNamespace(releases=releases, site_settings=settings, account_risk_strikes=Collection())
    owner = {'_id':'artist','email':'artist@example.com'}
    monkeypatch.setattr(server, 'db', db)
    monkeypatch.setattr(server, 'get_release_owner', AsyncMock(return_value=owner))
    monkeypatch.setattr(server, 'validate_toolost_release_preflight', lambda *_: None)
    for name in ('_store_internal_approved_catalog_entries','_store_chromaprint_catalog_entries_background','ensure_release_in_store', '_delete_internal_approved_catalog_entries','_delete_chromaprint_catalog_entries'):
        monkeypatch.setattr(server, name, AsyncMock(return_value={}))
    mail = AsyncMock(return_value={'sent':True}); monkeypatch.setattr(server,'send_release_owner_lifecycle_email_once',mail)
    delivery = AsyncMock(); monkeypatch.setattr(server,'run_automated_release_delivery_pipeline',delivery)
    return SimpleNamespace(release=releases.docs[0], releases=releases, settings=settings, owner=owner, mail=mail, delivery=delivery)


def run(workflow, **settings):
    workflow.settings.docs = [{'key':review.KEY, **settings}]
    return asyncio.run(review.run(server, 'release'))


def test_preview_recommends_without_approving_emailing_or_delivering(workflow):
    decision = run(workflow)
    assert decision['decision'] == 'approve' and decision['action'] == 'preview'
    assert workflow.release['status'] == 'pending'
    assert len(workflow.release['auto_review_history']) == 1
    workflow.mail.assert_not_awaited(); workflow.delivery.assert_not_awaited()
    run(workflow)
    assert len(workflow.release['auto_review_history']) == 1


def test_automatic_approval_is_once_and_does_not_claim_staff_checklist(workflow):
    decision = run(workflow, mode='automatic')
    assert decision['action'] == 'approved' and workflow.release['status'] == 'approved'
    assert workflow.release['approved_by'] == 'system:auto-review'
    assert 'approval_review_checklist' not in workflow.release
    assert workflow.release['auto_review_history'][0]['notification_status'] == 'sent'
    workflow.mail.assert_awaited_once(); workflow.delivery.assert_not_awaited()
    assert run(workflow, mode='automatic') is None
    workflow.mail.assert_awaited_once()


@pytest.mark.parametrize('change', [
    {'moderation_status':'PENDING'}, {'moderation_status':'FAILED'},
    {'verification_status':'requested'}, {'verification_status':'responded'},
    {'senior_review_status':'escalated'}, {'auto_review_manual_hold':True},
    {'distrogrid_quality_queue_at':'2026-12-20T00:00:00+00:00'},
    {'rights_certified':False}, {'is_cover_song':True}, {'agreement_document_path':'license.pdf'},
    {'apple_motion_artwork_enabled':True}, {'additional_delivery_services':['youtube_content_id']},
    {'provider_edit_original_status':'live'},
])
def test_additional_review_stays_in_regular_queue(workflow, change):
    workflow.release.update(change)
    decision = run(workflow, mode='automatic', correction_enabled=True)
    assert decision['decision'] == 'staff_review' and decision['route'] == 'regular_queue'
    assert decision['reasons'] and workflow.release['status'] == 'pending'
    workflow.mail.assert_not_awaited(); workflow.delivery.assert_not_awaited()


@pytest.mark.parametrize('kind', ['stale','missing','unavailable','match','risk','warnings','missing_track'])
def test_incomplete_or_uncertain_evidence_cannot_approve(workflow, kind):
    details = workflow.release['moderation_details']
    if kind == 'stale': workflow.release['tracks'][0]['lyrics'] = 'changed since scan'
    if kind == 'missing': details.pop('auto_review_source_fingerprint')
    if kind == 'unavailable': details['scan_decision']['scan_status'] = 'provider_unavailable'
    if kind == 'match': details['scan_decision']['risk_signals'] = [{'evidence_type':'source_mismatch'}]
    if kind == 'risk': server.db.account_risk_strikes.docs.append({'user_id':'artist'})
    if kind == 'warnings': details['tracks'][0]['audio_qc']['warnings'] = ['Abrupt cutoff risk']
    if kind == 'missing_track': details['tracks'] = []
    assert run(workflow, mode='automatic')['decision'] == 'staff_review'
    assert workflow.release['status'] == 'pending'


def test_new_account_and_manual_low_risk_override_do_not_bypass_history(workflow):
    workflow.releases.docs = [workflow.release]
    workflow.owner['risk_score_override'] = 0
    assert run(workflow, mode='automatic')['decision'] == 'staff_review'


@pytest.mark.parametrize('state', [{'banned_at':'now'},{'manual_review_status':'active'}])
def test_restricted_account_remains_for_staff(workflow, state):
    workflow.owner.update(state)
    assert run(workflow, mode='automatic')['decision'] == 'staff_review'


def test_known_artwork_failure_can_request_correction_only_when_enabled(workflow, monkeypatch):
    monkeypatch.setattr(review,'artwork_check',lambda _: {'result':'correction','reason':'Upload square artwork.'})
    assert run(workflow, mode='automatic')['decision'] == 'needs_correction'
    assert workflow.release['status'] == 'pending'
    decision = run(workflow, mode='automatic',correction_enabled=True)
    assert decision['action'] == 'rejected' and workflow.release['status'] == 'rejected'
    assert 'Upload square artwork.' in workflow.release['rejection_reason']
    workflow.mail.assert_awaited_once()


@pytest.mark.parametrize('status', ['draft','owner_review','approved','live','rejected','takedown_requested'])
def test_does_not_touch_non_pending_releases(workflow, status):
    workflow.release['status'] = status
    assert run(workflow, mode='automatic') is None
    assert 'auto_review' not in workflow.release


@pytest.mark.parametrize('field', ['toolost_sandbox_test','sandbox_test_release','tenant_id','distrogrid_tenant_id'])
def test_excludes_sandbox_and_tenant_workflows(workflow, field):
    workflow.release[field] = True
    assert run(workflow, mode='automatic') is None


def test_export_lock_and_paused_mode_prevent_mutations(workflow):
    assert run(workflow, mode='paused') is None
    workflow.release.update(toolost_production_export_lock_id='worker',toolost_production_export_locked_at=server.utc_now().isoformat())
    assert run(workflow, mode='automatic') is None
    workflow.mail.assert_not_awaited()


def test_concurrent_staff_or_source_change_cannot_be_overwritten(workflow):
    workflow.releases.race = lambda doc: doc.update(updated_at='staff-changed',status='rejected')
    assert run(workflow, mode='automatic') is None
    assert workflow.release['status'] == 'rejected'
    workflow.mail.assert_not_awaited()


def test_mail_failure_preserves_durable_retry_without_undoing_approval(workflow):
    workflow.mail.return_value = {'sent':False,'reason':'delivery_failed'}
    run(workflow, mode='automatic')
    notice = workflow.release['auto_review_history'][0]
    assert notice['notification_status'] == 'failed' and notice['notification_retry_at']
    assert workflow.release['status'] == 'approved'
    notice['notification_retry_at'] = '2000'
    workflow.mail.return_value = {'sent':False,'reason':'already_sent'}
    asyncio.run(review.send_decision_notices(server, workflow.release))
    assert notice['notification_status'] == 'sent'
    key = workflow.mail.await_args.kwargs['event_key']
    assert key == notice['notification_event_key']


def test_policy_change_during_evaluation_invalidates_action(workflow, monkeypatch):
    calls = 0
    original = review.assess
    async def assess(*args):
        result = await original(*args)
        workflow.settings.docs[0]['mode'] = 'paused'
        return result
    monkeypatch.setattr(review,'assess',assess)
    assert run(workflow, mode='automatic') is None
    assert workflow.release['status'] == 'pending'


def test_settings_validation_and_release_fields_are_protected():
    from pydantic import ValidationError
    for value in ({'mode':'anything'},{'maximum_risk_score':80},{'minimum_accepted_releases':0},{'unknown':True}):
        with pytest.raises(ValidationError): review.SettingsUpdate(**value)
    cleaned = server.remove_server_owned_release_update_fields({'title':'Allowed','auto_review':{'decision':'approve'},'auto_review_manual_hold':False}, {})
    assert cleaned == {'title':'Allowed'}


def test_settings_read_allowed_but_regular_staff_cannot_change_policy(workflow, monkeypatch):
    monkeypatch.setattr(server,'get_current_user',AsyncMock(return_value={'role':'admin','power_level':5}))
    monkeypatch.setattr(server,'require_admin_panel_access',lambda *_: None)
    assert asyncio.run(server.get_release_auto_review_settings(SimpleNamespace()))['can_manage'] is False
    with pytest.raises(server.HTTPException) as exc:
        asyncio.run(server.update_release_auto_review_settings(review.SettingsUpdate(mode='automatic'), SimpleNamespace()))
    assert exc.value.status_code == 403


def test_staff_hold_endpoint_rechecks_without_new_queue(workflow, monkeypatch):
    monkeypatch.setattr(server,'get_current_user',AsyncMock(return_value={'_id':'staff'}))
    monkeypatch.setattr(server,'require_admin_panel_access',lambda *_: None)
    result = asyncio.run(server.recheck_release_auto_review('release',review.ReviewRequest(hold_for_staff=True),SimpleNamespace()))
    assert result['auto_review']['decision'] == 'staff_review'
    assert workflow.release['auto_review_manual_hold'] is True and workflow.release['status'] == 'pending'


def test_artwork_inspection_validates_actual_file_and_fails_closed(workflow, tmp_path):
    from PIL import Image
    assert review.artwork_check(workflow.release)['result'] == 'pass'
    path = tmp_path/'small.jpg'; Image.new('RGB',(500,1000)).save(path)
    assert review.artwork_check({'artwork_path':str(path)})['result'] == 'correction'
    assert review.artwork_check({'artwork_path':str(tmp_path/'missing.jpg')})['result'] == 'review'
    path.write_bytes(b'not-an-image')
    assert review.artwork_check({'artwork_path':str(path)})['result'] == 'review'


def test_automatic_submission_is_separate_and_off_by_default(workflow):
    run(workflow, mode='automatic')
    asyncio.run(review.process_followups(server))
    workflow.delivery.assert_not_awaited()
    workflow.settings.docs[0]['submission_enabled'] = True
    asyncio.run(review.process_followups(server))
    workflow.delivery.assert_awaited_once_with('release',enabled_by_auto_review=True)


def test_live_edit_never_reaches_new_submission_lane(workflow):
    workflow.release.update(provider_edit_original_status='live',toolost_production_release_id='123')
    assert run(workflow, mode='automatic',submission_enabled=True)['decision'] == 'staff_review'
    asyncio.run(review.process_followups(server))
    workflow.delivery.assert_not_awaited()


def test_manual_override_rejects_stale_snapshot(workflow, monkeypatch):
    monkeypatch.setattr(server,'get_current_user',AsyncMock(return_value={'_id':'staff'}))
    monkeypatch.setattr(server,'require_admin_panel_access',lambda *_:None)
    monkeypatch.setattr(server,'is_toolost_export_lock_active',lambda *_:False)
    workflow.releases.race = lambda doc: doc.update(status='approved',updated_at='automation-won')
    with pytest.raises(server.HTTPException) as exc:
        asyncio.run(server.reject_release('release', SimpleNamespace(), reason='staff decision'))
    assert exc.value.status_code == 409
    assert workflow.release['status'] == 'approved'


def test_paused_settings_stop_pending_queue_processing(workflow, monkeypatch):
    workflow.settings.docs=[{'key':review.KEY,'mode':'paused'}]
    runner=AsyncMock();monkeypatch.setattr(review,'run',runner)
    asyncio.run(review.process_queue(server))
    runner.assert_not_awaited()


def test_provider_delivery_prepares_then_submits_once(workflow, monkeypatch):
    run(workflow, mode='automatic',submission_enabled=True)
    export = AsyncMock(return_value={})
    monkeypatch.setattr(server,'export_admin_toolost_release',export)
    monkeypatch.setattr(server,'run_automated_release_preflight',AsyncMock(return_value={'passed':True,'reasons':[]}))
    asyncio.run(DELIVERY_PIPELINE('release',enabled_by_auto_review=True))
    assert export.await_count == 2
    assert export.await_args_list[0].args[1].submit_to_provider is False
    assert export.await_args_list[1].args[1].submit_to_provider is True
    assert workflow.release['automated_delivery_status'] == 'submitted'
    asyncio.run(DELIVERY_PIPELINE('release',enabled_by_auto_review=True))
    assert export.await_count == 2


@pytest.mark.parametrize('change', ['paused','submission_off','source_changed','live_edit','raced'])
def test_delivery_fails_closed_before_provider_writes(workflow, monkeypatch, change):
    run(workflow, mode='automatic',submission_enabled=True)
    export=AsyncMock();monkeypatch.setattr(server,'export_admin_toolost_release',export)
    monkeypatch.setattr(server,'run_automated_release_preflight',AsyncMock(return_value={'passed':True,'reasons':[]}))
    if change == 'paused': workflow.settings.docs[0]['mode'] = 'paused'
    if change == 'submission_off': workflow.settings.docs[0]['submission_enabled'] = False
    if change == 'source_changed': workflow.release['tracks'][0]['title'] = 'new title'
    if change == 'live_edit': workflow.release['provider_edit_original_status'] = 'live'
    if change == 'raced': workflow.releases.race = lambda doc: doc.update(updated_at='changed-by-staff')
    asyncio.run(DELIVERY_PIPELINE('release',enabled_by_auto_review=True))
    export.assert_not_awaited()


def test_runtime_preflight_errors_go_to_regular_queue(workflow, monkeypatch):
    def fail(*args): raise server.HTTPException(400,'delivery API preflight failed: FFmpeg is required before non-FLAC audio can be sent to delivery API')
    monkeypatch.setattr(server,'validate_toolost_release_preflight',fail)
    assert run(workflow,mode='automatic',correction_enabled=True)['decision'] == 'staff_review'
    assert workflow.release['status'] == 'pending'


def test_unavailable_check_records_staff_fallback(workflow, monkeypatch):
    monkeypatch.setattr(review,'assess',AsyncMock(side_effect=RuntimeError('temporary check failure')))
    result=run(workflow,mode='automatic',correction_enabled=True)
    assert result['decision'] == 'staff_review' and result['route'] == 'regular_queue'
    assert workflow.release['auto_review']['reasons']
    assert workflow.release['status'] == 'pending'
    workflow.mail.assert_not_awaited()
