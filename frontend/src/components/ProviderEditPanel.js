import { useEffect, useState } from 'react';
import { adminAPI } from '../lib/api';
import { Button } from './ui/button';
import { Input } from './ui/input';

export function ProviderEditPanel({ release, onUpdated }) {
  const [packet, setPacket] = useState(null);
  const [providerId, setProviderId] = useState('');
  const [reference, setReference] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  useEffect(() => {
    let active = true;
    setPacket(null); setError(''); setReference(''); setConfirmed(false); setCopied('');
    adminAPI.getProviderEdit(release.id).then(({ data }) => {
      if (active) { setPacket(data); setProviderId(data.provider_release_id || ''); }
    }).catch(err => { if (active) setError(typeof err.response?.data?.detail === 'string' ? err.response.data.detail : 'Could not load the edit request.'); });
    return () => { active = false; };
  }, [release.id, release.updated_at]);
  const submitted = packet?.status === 'submitted';
  const copyValue = async (change) => {
    try { await navigator.clipboard.writeText(change.copy_value ?? change.after ?? ''); setCopied(change.field); }
    catch { setError('Could not copy this value. Select and copy the requested value below.'); }
  };
  const changeLocation = (change) => {
    if (change.location) return change.location;
    if (change.field === 'tracks') return 'Manage tracks → Compare the track details below';
    if (['title', 'primary_artists', 'featured_artists'].includes(change.field)) return 'Basic information';
    if (change.field === 'artwork_path') return 'Artwork';
    return 'Release information';
  };
  const save = async () => {
    setBusy(true); setError('');
    try {
      const { data } = await adminAPI.recordProviderEdit(release.id, {
        status: submitted ? 'completed' : 'submitted', fingerprint: packet.fingerprint,
        reference: reference.trim(), provider_release_id: providerId, confirmed,
      });
      await onUpdated(data.release);
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : 'Could not record this edit. Reload and check the request.');
    } finally { setBusy(false); }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(packet, null, 2)], { type: 'application/json' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = `release-${release.id}-edit-request.json`;
    anchor.click(); URL.revokeObjectURL(url);
  };
  return <section className="rounded-xl border border-sky-400/30 bg-sky-500/5 p-5 space-y-4" aria-label="Existing release edit request">
    <div><h3 className="font-semibold text-white">Update existing release</h3>
      <p className="mt-2 text-sm text-gray-300">Submit the reviewed changes using Edit Request on the existing release in the delivery dashboard. Record its confirmation here. Completion is a separate step after the edits are confirmed live.</p>
      <p className="mt-2 text-xs text-sky-200">{submitted ? 'Submitted to provider — awaiting confirmed completion' : 'Reviewed update — staff submission required'}</p>
    </div>
    {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
    {!packet && !error && <p className="text-sm text-gray-400">Loading edit request…</p>}
    {packet && <>
      <p className="text-sm text-gray-300">Original UPC: {packet.upc || 'Missing — reconcile catalog identifiers before submission'}</p>
      <div className="space-y-3 text-sm" aria-label="Exact changes to make">
        <h4 className="font-semibold text-white">Exactly what to edit ({packet.changes.length})</h4>
        {!packet.changes.length && <p className="text-amber-200">No field differences are available. Reconcile the original release before submitting an edit.</p>}
        {packet.changes.map((change, index) => <article key={change.field} className="rounded-lg border border-white/10 bg-black/15 p-4 space-y-3">
          <div><p className="font-medium text-white">{index + 1}. {change.label}</p><p className="mt-1 text-xs text-sky-200">Where: {changeLocation(change)}</p>
            {change.track_isrc && <p className="mt-1 text-xs text-gray-400">Track ISRC: {change.track_isrc}{change.provider_track_id ? ` · Existing track ID: ${change.provider_track_id}` : ''}</p>}
          </div>
          <p className="text-xs font-medium text-gray-300">{change.action || 'Replace the current value with the requested value'}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="min-w-0"><p className="mb-1 text-xs font-medium uppercase text-gray-400">Current value</p><pre className="max-h-64 overflow-y-auto whitespace-pre-wrap break-words rounded bg-black/20 p-3 font-sans text-gray-300">{change.before}</pre></div>
            <div className="min-w-0"><p className="mb-1 text-xs font-medium uppercase text-sky-200">Requested value</p><pre className="max-h-64 overflow-y-auto whitespace-pre-wrap break-words rounded bg-sky-500/5 p-3 font-sans text-sky-100">{change.after}</pre></div>
          </div>
          {change.action !== 'Remove this participant' && <Button type="button" size="sm" variant="outline" aria-label={`Copy requested value: ${change.label}`} onClick={() => copyValue(change)}>{copied === change.field ? 'Copied' : 'Copy requested value'}</Button>}
        </article>)}
      </div>
      <Button type="button" variant="outline" onClick={download}>Download edit request</Button>
      {packet.provider_edit_url && <a className="inline-flex ml-3 text-sm text-sky-200 underline" href={packet.provider_edit_url} target="_blank" rel="noopener noreferrer">Open original release</a>}
      <label className="block text-sm text-gray-300">Existing provider release ID<Input aria-label="Existing provider release ID" className="mt-2" inputMode="numeric" value={providerId} disabled={busy || Boolean(packet.provider_release_id)} onChange={event => setProviderId(event.target.value)} /></label>
      <label className="block text-sm text-gray-300">{submitted ? 'Completion evidence or provider confirmation' : 'Edit Request confirmation or reference'}<Input aria-label="Provider edit confirmation" className="mt-2" maxLength={500} value={reference} disabled={busy} onChange={event => setReference(event.target.value)} /></label>
      <label className="flex items-start gap-2 text-sm text-gray-300"><input type="checkbox" className="mt-1" checked={confirmed} disabled={busy} onChange={event => setConfirmed(event.target.checked)} /><span>{submitted ? 'I verified that these edits are live on the existing release.' : 'I submitted these edits through Edit Request on the existing release.'}</span></label>
      <Button type="button" disabled={busy || !confirmed || reference.trim().length < 3 || !/^[1-9][0-9]*$/.test(providerId) || release.edit_pending_review || release.moderation_status !== 'CLEARED'} onClick={save}>{busy ? 'Saving…' : submitted ? 'Record confirmed completion' : 'Record provider submission'}</Button>
    </>}
  </section>;
}
