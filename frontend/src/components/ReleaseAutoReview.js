import { useEffect, useState } from 'react';
import { adminAPI } from '../lib/api';
import { Button } from './ui/button';
import { Loader2, RefreshCw, ShieldCheck } from 'lucide-react';

const labels = { approve: 'Eligible for approval', needs_correction: 'Needs correction', staff_review: 'Additional staff review' };
const modes = { preview: 'Preview', automatic: 'Automatic', paused: 'Paused' };
const errorText = (error) => typeof error?.response?.data?.detail === 'string' ? error.response.data.detail : 'Unable to update Auto Review. Please try again.';

export function ReleaseAutoReviewControls({ onChange }) {
  const [settings, setSettings] = useState(null);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    let active = true;
    adminAPI.getReleaseAutoReviewSettings().then(({ data }) => {
      if (active) { setSettings(data); setDraft(data); }
    }).catch((err) => { if (active) setError(errorText(err)); });
    return () => { active = false; };
  }, []);
  const save = async () => {
    setBusy(true); setError(''); setSaved(false);
    try {
      const payload = Object.fromEntries(['mode', 'approve_enabled', 'correction_enabled', 'submission_enabled', 'minimum_accepted_releases', 'maximum_risk_score'].map((key) => [key, draft[key]]));
      const { data } = await adminAPI.updateReleaseAutoReviewSettings(payload);
      setSettings(data); setDraft(data); setSaved(true); onChange?.();
    } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  };
  const change = (key, value) => { setDraft((current) => ({ ...current, [key]: value })); setSaved(false); };
  return (
    <section className="mb-6 rounded-xl border border-blue-400/20 bg-blue-500/5 p-4 sm:p-5" data-testid="release-auto-review-controls">
      <div className="flex flex-wrap items-center gap-2">
        <ShieldCheck className="h-5 w-5 text-blue-300" />
        <h2 className="text-base font-semibold text-white">Auto Review</h2>
        {settings && <span className="rounded-full border border-blue-400/20 px-2 py-0.5 text-xs text-blue-200" data-testid="auto-review-mode">{modes[settings.mode]}</span>}
      </div>
      <p className="mt-2 text-sm text-gray-300">Anything needing additional review stays here in the regular queue. Approved live-release edits continue through Release edits.</p>
      {settings?.mode === 'preview' && <p className="mt-1 text-xs text-blue-200">Preview recommends decisions. Staff still approves or returns each release; no automatic deliveries or decision emails are sent.</p>}
      {settings?.mode === 'paused' && <p className="mt-1 text-xs text-amber-200">Automatic decisions and submissions are paused. Staff can continue reviewing normally.</p>}
      {error && <p role="alert" className="mt-3 text-sm text-red-300">{error}</p>}
      {!settings && !error && <p className="mt-3 text-sm text-gray-400">Loading Auto Review…</p>}
      {settings && <details className="mt-3">
        <summary className="cursor-pointer text-sm text-blue-200">Settings and automatic actions</summary>
        <div className="mt-4 space-y-4">
          <div>
            <label htmlFor="auto-review-mode" className="mb-1 block text-sm text-gray-200">Review mode</label>
            <select id="auto-review-mode" value={draft.mode} disabled={!settings.can_manage || busy} onChange={(e) => change('mode', e.target.value)} className="w-full rounded-md border border-white/15 bg-[#111] p-2 text-sm text-white sm:w-64">
              <option value="preview">Preview recommendations</option><option value="automatic">Automatic decisions</option><option value="paused">Paused</option>
            </select>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              ['approve_enabled', 'Approve eligible releases', 'Only when all required checks pass.'],
              ['correction_enabled', 'Return clear failures for correction', 'Artists receive the exact fixes required. Uncertainty stays with staff.'],
              ['submission_enabled', 'Submit approved new releases', 'Uses the delivery queue. Existing-release edits always require the edit workflow.'],
            ].map(([key, title, description]) => <label key={key} className="flex items-start gap-2 rounded-lg border border-white/10 p-3">
              <input type="checkbox" checked={!!draft[key]} disabled={!settings.can_manage || busy} onChange={(e) => change(key, e.target.checked)} className="mt-1" />
              <span><span className="block text-sm text-white">{title}</span><span className="mt-1 block text-xs text-gray-400">{description}</span></span>
            </label>)}
          </div>
          <div className="flex flex-wrap gap-4">
            <label className="text-xs text-gray-300">Previously accepted releases required<input aria-label="Previously accepted releases required" type="number" min="1" max="100" value={draft.minimum_accepted_releases} disabled={!settings.can_manage || busy} onChange={(e) => change('minimum_accepted_releases', Number(e.target.value))} className="mt-1 block w-28 rounded border border-white/15 bg-[#111] p-2 text-white" /></label>
            <label className="text-xs text-gray-300">Maximum account risk score<input aria-label="Maximum account risk score" type="number" min="0" max="44" value={draft.maximum_risk_score} disabled={!settings.can_manage || busy} onChange={(e) => change('maximum_risk_score', Number(e.target.value))} className="mt-1 block w-28 rounded border border-white/15 bg-[#111] p-2 text-white" /></label>
          </div>
          <p className="text-xs text-gray-400">Automatic mode applies to eligible releases already in the queue and future submissions. These switches take effect only in Automatic mode. Staff holds, rights questions, missing checks and live edits always stay with staff.</p>
          {settings.can_manage ? <Button onClick={save} disabled={busy} className="bg-[#0070f3] text-white hover:bg-blue-500">{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save Auto Review settings</Button> : <p className="text-xs text-gray-400">A senior admin can change these settings.</p>}
          {saved && <span role="status" className="ml-3 text-sm text-emerald-300">Settings saved</span>}
        </div>
      </details>}
    </section>
  );
}

export function ReleaseAutoReviewDecision({ release, onChange }) {
  const review = release.auto_review;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const recheck = async (hold) => {
    setBusy(true); setError('');
    try {
      await adminAPI.recheckReleaseAutoReview(release.id, typeof hold === 'boolean' ? { hold_for_staff: hold } : {});
      onChange?.();
    } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  };
  return <section className="mb-4 rounded-lg border border-white/10 bg-white/[0.025] p-3" data-testid={`auto-review-decision-${release.id}`}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm font-medium text-blue-200">Auto Review: {review ? labels[review.decision] || 'Awaiting review' : 'Awaiting checks'}{review?.mode === 'preview' ? ' · Preview' : ''}</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => recheck()} className="text-xs text-gray-300">{busy ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <RefreshCw className="mr-1 h-3 w-3" />}Recheck</Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => recheck(!release.auto_review_manual_hold)} className="text-xs text-gray-300">{release.auto_review_manual_hold ? 'Remove staff hold' : 'Keep for staff'}</Button>
      </div>
    </div>
    {review?.decision === 'staff_review' && <p className="mt-1 text-xs text-gray-400">Stays in this regular queue for a staff decision.</p>}
    {!review && <p className="mt-1 text-xs text-gray-400">Remains in the regular queue until the checks finish.</p>}
    {review?.mode === 'preview' && review.decision === 'approve' && <p className="mt-1 text-xs text-gray-400">Would be eligible for automatic approval. Preview keeps it here for staff approval.</p>}
    {!!review?.reasons?.length && <ul className="ml-4 mt-2 list-disc space-y-1 text-xs text-gray-300">{review.reasons.map((reason, index) => <li key={index}>{reason}</li>)}</ul>}
    {!!review?.checks?.length && <details className="mt-2 text-xs text-gray-400"><summary className="cursor-pointer">Checks and decision evidence · policy v{review.policy_version}</summary><ul className="mt-2 space-y-1">{review.checks.map((check) => <li key={check.code}><span className={check.result === 'pass' ? 'text-emerald-300' : 'text-amber-200'}>{check.result === 'pass' ? 'Passed' : 'Review'}:</span> {check.code.replace(/_/g, ' ')}{check.result !== 'pass' ? ` — ${check.reason}` : ''}</li>)}</ul>{review.checked_at && <p className="mt-2">Checked {new Date(review.checked_at).toLocaleString()}</p>}</details>}
    {error && <p role="alert" className="mt-2 text-xs text-red-300">{error}</p>}
  </section>;
}
