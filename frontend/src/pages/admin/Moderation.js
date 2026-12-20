import { useCallback, useEffect, useRef, useState } from 'react';
import { ShieldAlert, Search, Loader2 } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../components/ui/dialog';

const date = (value) => value ? new Date(value).toLocaleString() : 'Not recorded';
const errorText = (error) => typeof error.response?.data?.detail === 'string' ? error.response.data.detail : 'Request failed. Refresh and try again.';
const labels = { warn: 'Warn', suspend: 'Suspend', ban: 'Permanently ban', ip_ban: 'Ban account and IP', unban: 'Lift account ban' };
const fieldClass = 'w-full rounded-lg border border-white/15 bg-[#171717] p-3 text-white';

export default function AdminModeration() {
  const [data, setData] = useState({ users: [], total: 0, ip_bans: [] });
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [selected, setSelected] = useState(null);
  const [action, setAction] = useState('warn');
  const [reason, setReason] = useState('');
  const [days, setDays] = useState('7');
  const [ip, setIp] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [removing, setRemoving] = useState(null);
  const requestId = useRef(0);
  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    try {
      const result = await adminAPI.getModeration({ search: query, page });
      if (id === requestId.current) { setData(result.data); setError(''); }
    } catch (err) {
      if (id === requestId.current) setError(errorText(err));
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [query, page]);
  useEffect(() => { load(); return () => { requestId.current += 1; }; }, [load]);
  const open = (user) => {
    setSelected(user); setAction('warn'); setReason(''); setIp(user.last_ip || '');
    setConfirmed(false); setError(''); setMessage('');
  };
  const submit = async (event) => {
    event.preventDefault();
    setSaving(true); setError(''); setMessage('');
    try {
      const result = await adminAPI.moderateUser(selected.id, {
        action, reason: reason.trim(), duration_days: action === 'suspend' ? Number(days) : null,
        ip_address: action === 'ip_ban' ? ip.trim() : null,
      });
      setSelected(result.data.user); setReason(''); setConfirmed(false);
      setMessage(result.data.notice_saved ? `${labels[action]}: action saved.` : 'Action saved, but the account notification failed.');
      await load();
    } catch (err) { setError(errorText(err)); }
    finally { setSaving(false); }
  };
  const removeIP = async (event) => {
    event.preventDefault(); setSaving(true); setError('');
    try {
      const result = await adminAPI.removeModerationIP({ ip_address: removing.ip_address, reason: reason.trim() });
      setMessage(result.data.message); setRemoving(null); setReason(''); await load();
    } catch (err) { setError(errorText(err)); }
    finally { setSaving(false); }
  };
  const feedback = <>{error && <p role="alert" className="rounded-lg bg-red-500/15 p-3 text-sm text-red-200">{error}</p>}{message && <p role="status" className="rounded-lg bg-emerald-500/10 p-3 text-sm text-emerald-200">{message}</p>}</>;
  return <Layout><div className="mx-auto max-w-7xl space-y-6 p-4 md:p-8">
    <div><div className="flex items-center gap-3"><ShieldAlert className="text-amber-400" /><h1 className="font-unbounded text-3xl font-bold text-white">Moderation</h1></div>
      <p className="mt-2 text-gray-400">Review accounts, issue warnings, and manage account and IP restrictions.</p></div>
    {!selected && !removing && feedback}
    <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 text-sm text-amber-100">
      Active IP bans automatically ban matching accounts at sign-in or their next authenticated request, and block new registrations.
      Shared networks can affect multiple people. Internal staff are exempt from automatic IP bans.
    </div>
    <section className="rounded-xl border border-white/10 bg-[#111] p-4 md:p-6">
      <form className="mb-5 flex gap-2" onSubmit={(event) => { event.preventDefault(); if (search.trim() === query && page === 1) load(); else { setQuery(search.trim()); setPage(1); } }}>
        <Input aria-label="Search accounts" placeholder="Search name, email, or observed IP" value={search} onChange={(event) => setSearch(event.target.value)} maxLength={200} />
        <Button type="submit"><Search className="mr-2 h-4 w-4" />Search</Button>
      </form>
      <p className="mb-3 text-sm text-gray-400">{data.total} accounts · IP addresses appear after authenticated activity.</p>
      {loading ? <div role="status" className="flex items-center gap-2 py-12 text-gray-400"><Loader2 className="animate-spin" />Loading accounts…</div> : <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead className="text-gray-400"><tr>{['Account', 'Status', 'Warnings', 'Last observed IP', ''].map((title, i) => <th key={i} className="p-3">{title}</th>)}</tr></thead>
        <tbody>{data.users.map((user) => <tr key={user.id} className="border-t border-white/10 text-gray-300">
          <td className="p-3"><p className="font-medium text-white">{user.name || user.email}</p><p>{user.email}</p><p className="text-xs text-gray-500">{user.role}</p></td>
          <td className="p-3"><span className={user.status === 'Active' ? 'text-emerald-300' : 'text-red-300'}>{user.status}</span>{user.ban?.active && user.ban.banned_until && <p className="text-xs">Until {date(user.ban.banned_until)}</p>}</td>
          <td className="p-3">{user.warning_count}</td><td className="p-3 font-mono">{user.last_ip || 'Not yet recorded'}</td>
          <td className="p-3"><Button variant="outline" onClick={() => open(user)}>Review</Button></td>
        </tr>)}</tbody></table>{!data.users.length && <p className="py-8 text-gray-400">No accounts match this search.</p>}</div>}
      <div className="mt-4 flex items-center justify-between text-gray-400"><Button variant="outline" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>Previous</Button><span>Page {page}</span><Button variant="outline" disabled={page * 50 >= data.total || loading} onClick={() => setPage(page + 1)}>Next</Button></div>
    </section>
    <section className="rounded-xl border border-white/10 bg-[#111] p-6"><h2 className="text-lg font-semibold text-white">Active IP bans</h2>
      <p className="mt-1 text-sm text-gray-400">Removing a rule stops future IP matches. Lift existing account bans separately.</p>
      {!data.ip_bans.length && <p className="mt-5 text-gray-400">No active IP bans.</p>}
      {data.ip_bans.map((rule) => <div key={rule.ip_address} className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4"><div><p className="font-mono text-white">{rule.ip_address}</p><p className="text-sm text-gray-300">{rule.reason}</p><p className="text-xs text-gray-500">{date(rule.created_at)}</p></div><Button variant="outline" onClick={() => { setRemoving(rule); setReason(''); setError(''); setMessage(''); }}>Remove IP ban</Button></div>)}
    </section>
    <Dialog open={!!selected} onOpenChange={(isOpen) => { if (!isOpen && !saving) setSelected(null); }}><DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto border-white/10 bg-[#111] text-white"><DialogHeader><DialogTitle>Moderate {selected?.name || selected?.email}</DialogTitle></DialogHeader>
      {selected && <><p className="text-sm text-gray-400">{selected.email} · {selected.status}</p>{selected.ban?.active && <p className="rounded-lg bg-red-500/10 p-3 text-sm text-red-200">{selected.ban.reason}{selected.ban.banned_until && ` · Ends ${date(selected.ban.banned_until)}`}</p>}{feedback}
        <form onSubmit={submit} className="space-y-4">
          <label className="block text-sm">Action<select className={`${fieldClass} mt-1`} value={action} disabled={saving} onChange={(event) => { setAction(event.target.value); setConfirmed(false); setMessage(''); setError(''); }}>{Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          {action === 'warn' && <p className="text-sm text-gray-400">Saves a warning to the account history and sends an in-app notification. Account access stays active.</p>}
          {action === 'suspend' && <label className="block text-sm">Suspension length<select className={`${fieldClass} mt-1`} value={days} disabled={saving} onChange={(event) => setDays(event.target.value)}>{[1, 3, 7, 14, 30, 90, 365].map((day) => <option key={day} value={day}>{day} days</option>)}</select><span className="mt-1 block text-gray-400">Blocks account access until the suspension expires.</span></label>}
          {action === 'ip_ban' && <><label className="block text-sm">Public IP address<Input className="mt-1" required value={ip} disabled={saving} maxLength={64} onChange={(event) => { setIp(event.target.value); setConfirmed(false); }} placeholder="IPv4 or IPv6 address" /></label><p className="text-sm text-amber-200">This permanently bans this account and creates an automatic ban rule for matching accounts. Last observed: {date(selected.ip_seen_at)}.</p><label className="flex items-start gap-2 text-sm"><input type="checkbox" required checked={confirmed} disabled={saving} onChange={(event) => setConfirmed(event.target.checked)} className="mt-1" />I reviewed this IP and understand that other people on the same network can be banned.</label></>}
          <label className="block text-sm">Reason shown to the account holder<textarea className={`${fieldClass} mt-1`} required maxLength={500} rows={3} value={reason} disabled={saving} onChange={(event) => setReason(event.target.value)} /></label>
          <Button type="submit" disabled={saving || !reason.trim() || (action === 'ip_ban' && !confirmed)}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{saving ? 'Saving…' : labels[action]}</Button>
        </form>
        <div className="mt-4 border-t border-white/10 pt-4"><h3 className="font-semibold">Moderation history</h3><p className="mt-1 text-xs text-gray-500">Most recent 100 actions from Moderation.</p>{!selected.history.length && <p className="mt-3 text-sm text-gray-400">No moderation actions recorded.</p>}{selected.history.map((event) => <div key={event.id} className="mt-3 rounded-lg bg-white/5 p-3 text-sm"><p className="font-medium">{labels[event.action] || event.action.replaceAll('_', ' ')}</p><p className="mt-1 whitespace-pre-wrap text-gray-300">{event.reason}</p><p className="mt-2 text-xs text-gray-500">{date(event.created_at)} · {event.actor_id}{event.ip_address && ` · ${event.ip_address}`}</p></div>)}</div>
      </>}
    </DialogContent></Dialog>
    <Dialog open={!!removing} onOpenChange={(isOpen) => { if (!isOpen && !saving) setRemoving(null); }}><DialogContent className="border-white/10 bg-[#111] text-white"><DialogHeader><DialogTitle>Remove IP ban: {removing?.ip_address}</DialogTitle></DialogHeader>{feedback}<form onSubmit={removeIP} className="space-y-4"><p className="text-sm text-gray-400">Existing account bans remain in place.</p><label className="block">Reason<textarea className={`${fieldClass} mt-1`} required maxLength={500} value={reason} disabled={saving} onChange={(event) => setReason(event.target.value)} /></label><Button type="submit" disabled={saving || !reason.trim()}>{saving ? 'Removing…' : 'Remove IP ban'}</Button></form></DialogContent></Dialog>
  </div></Layout>;
}
