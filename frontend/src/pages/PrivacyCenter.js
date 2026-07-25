import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Database, Download, FileText, Loader2, Lock, Trash2 } from 'lucide-react';
import { Layout } from '../components/Layout';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { privacyAPI } from '../lib/api';

const detail = (error, fallback) => error?.response?.data?.detail?.message || error?.response?.data?.detail || fallback;

export default function PrivacyCenter() {
  const [data, setData] = useState(null);
  const [preferences, setPreferences] = useState({
    product_updates: true,
    marketing_emails: false,
    research_invites: false,
    release_updates: true,
    payout_updates: true,
    team_updates: true,
    collaborator_updates: true,
    onboarding_emails: true,
  });
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    try {
      const { data: next } = await privacyAPI.getCenter();
      setData(next);
      setPreferences({
        product_updates: Boolean(next.preferences?.product_updates),
        marketing_emails: Boolean(next.preferences?.marketing_emails),
        research_invites: Boolean(next.preferences?.research_invites),
        release_updates: next.preferences?.release_updates !== false,
        payout_updates: next.preferences?.payout_updates !== false,
        team_updates: next.preferences?.team_updates !== false,
        collaborator_updates: next.preferences?.collaborator_updates !== false,
        onboarding_emails: next.preferences?.onboarding_emails !== false,
      });
      setError('');
    } catch (err) { setError(detail(err, 'Privacy settings could not be loaded.')); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const run = async (key, action, success) => {
    setBusy(key); setError(''); setMessage('');
    try { const result = await action(); setMessage(success || result?.data?.message || 'Privacy settings updated.'); await load(); return result; }
    catch (err) { setError(detail(err, 'That privacy request could not be completed.')); return null; }
    finally { setBusy(''); }
  };

  const downloadExport = async () => {
    setBusy('export'); setError('');
    try {
      const response = await privacyAPI.exportData();
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url; link.download = `trb-account-data-${new Date().toISOString().slice(0, 10)}.json`; link.click();
      URL.revokeObjectURL(url);
      setMessage('Your account data was downloaded.');
    } catch (err) { setError(detail(err, 'Your data export could not be prepared.')); }
    finally { setBusy(''); }
  };

  const inventory = data?.inventory || {};
  const deletion = data?.deletion_request;
  return (
    <Layout>
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs uppercase tracking-[0.24em] text-gray-500">Your information</p><h1 className="mt-2 font-unbounded text-3xl font-bold text-white">Privacy Center</h1><p className="mt-2 text-gray-400">See what your account contains, manage communication choices, and control your data.</p></div><Link to="/security" className="text-sm text-gray-300 hover:text-white">Open Security Center →</Link></div>
        {error && <div className="mb-5 rounded-xl border border-red-500/25 bg-red-500/10 p-4 text-sm text-red-200">{String(error)}</div>}
        {message && <div className="mb-5 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-4 text-sm text-emerald-200">{message}</div>}

        <section className="rounded-2xl border border-white/10 bg-surface p-6"><div className="flex items-center gap-3"><span className="rounded-xl bg-white/5 p-3"><Database className="h-5 w-5 text-gray-200" /></span><div><h2 className="font-unbounded text-lg text-white">Your data at a glance</h2><p className="text-sm text-gray-500">Live counts connected to your account</p></div></div><div className="mt-5 grid gap-3 sm:grid-cols-3">{[['Releases', inventory.releases], ['Support tickets', inventory.support_tickets], ['TRB Today posts', inventory.social_posts]].map(([label, value]) => <div key={label} className="rounded-xl border border-white/10 bg-black/40 p-4"><p className="text-2xl font-semibold text-white">{value ?? '—'}</p><p className="mt-1 text-sm text-gray-500">{label}</p></div>)}</div><Button onClick={downloadExport} disabled={busy === 'export'} className="mt-5 bg-gray-200 text-black hover:bg-white">{busy === 'export' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}Download my data</Button></section>

        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-white/10 bg-surface p-6"><div className="flex items-center gap-3"><span className="rounded-xl bg-white/5 p-3"><FileText className="h-5 w-5 text-gray-200" /></span><h2 className="font-unbounded text-lg text-white">Communication choices</h2></div><div className="mt-5 space-y-3">{[
            ['product_updates', 'Product updates', 'Important feature and platform news.'],
            ['marketing_emails', 'Marketing emails', 'Offers, announcements, and promotions.'],
            ['research_invites', 'Research invitations', 'Optional product feedback opportunities.'],
            ['release_updates', 'Release updates', 'Queue, distribution, store, takedown, and release-date alerts.'],
            ['payout_updates', 'Payout updates', 'Payout requests, processing updates, and completion notices.'],
            ['team_updates', 'Team updates', 'Changes to your label role or team access.'],
            ['collaborator_updates', 'Royalty split updates', 'Split invitations, changes, responses, and removals.'],
            ['onboarding_emails', 'Getting started', 'Welcome email and account setup guidance.'],
          ].map(([key, label, copy]) => <label key={key} className="flex cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-black/40 p-4"><div><p className="text-sm font-medium text-white">{label}</p><p className="mt-1 text-xs text-gray-500">{copy}</p></div><input type="checkbox" checked={preferences[key]} onChange={(e) => setPreferences((old) => ({ ...old, [key]: e.target.checked }))} className="h-5 w-5 accent-gray-200" /></label>)}<div className="rounded-xl border border-white/10 p-4 text-xs text-gray-500"><Lock className="mr-2 inline h-4 w-4" />Security, legal, action-required, and transactional billing emails always remain on. These choices control optional progress and milestone emails.</div></div><Button onClick={() => run('preferences', () => privacyAPI.updatePreferences(preferences), 'Communication choices saved.')} disabled={busy === 'preferences'} className="mt-5 bg-gray-200 text-black hover:bg-white">Save choices</Button></section>

          <section className="rounded-2xl border border-white/10 bg-surface p-6"><div className="flex items-center gap-3"><span className="rounded-xl bg-red-500/10 p-3"><Trash2 className="h-5 w-5 text-red-300" /></span><div><h2 className="font-unbounded text-lg text-white">Delete account</h2><p className="text-sm text-gray-500">A 14-day cancellation window applies</p></div></div>{deletion ? <div className="mt-5 rounded-xl border border-amber-500/25 bg-amber-500/10 p-4"><p className="font-medium text-amber-100">Deletion scheduled</p><p className="mt-2 text-sm text-amber-200/80">Scheduled for {deletion.scheduled_for ? new Date(deletion.scheduled_for).toLocaleString() : 'review'}.</p><Button variant="outline" onClick={() => run('cancel', () => privacyAPI.cancelDeletion())} className="mt-4 border-white/10 bg-black text-white">Cancel deletion request</Button></div> : <div className="mt-5 space-y-3"><p className="text-sm leading-6 text-gray-400">This schedules account deletion for 14 days from now. Distribution, royalty, legal, fraud-prevention, and tax records may still be retained where required.</p><Label className="text-gray-300">Current password</Label><Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="border-white/10 bg-black text-white" /><Label className="text-gray-300">Type DELETE</Label><Input value={confirmation} onChange={(e) => setConfirmation(e.target.value)} className="border-white/10 bg-black text-white" /><Label className="text-gray-300">Reason (optional)</Label><Input value={reason} onChange={(e) => setReason(e.target.value)} className="border-white/10 bg-black text-white" /><Button variant="outline" onClick={async () => { const result = await run('delete', () => privacyAPI.requestDeletion({ password, confirmation, reason })); if (result) { setPassword(''); setConfirmation(''); setReason(''); } }} disabled={!password || confirmation !== 'DELETE' || busy === 'delete'} className="border-red-500/30 bg-red-500/10 text-red-200">Request account deletion</Button></div>}</section>
        </div>
        <div className="mt-6 flex flex-wrap gap-4 text-sm text-gray-500"><Link to="/privacy" className="hover:text-white">Privacy Policy</Link><Link to="/terms" className="hover:text-white">Terms of Service</Link><Link to="/contact" className="hover:text-white">Privacy question</Link></div>
      </div>
    </Layout>
  );
}
