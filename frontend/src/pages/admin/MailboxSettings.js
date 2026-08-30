import { useCallback, useEffect, useState } from 'react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Loader2, Mail, Plus, Save, ShieldOff } from 'lucide-react';

const blankMailbox = {
  address: '', display_name: '', department: 'General', mailbox_type: 'shared', owner_staff_ids: [], reader_staff_ids: [], sender_staff_ids: [],
  default_signature: '', create_ticket: false, ticket_category: 'general', active: true,
};

export default function MailboxSettings() {
  const [mailboxes, setMailboxes] = useState([]);
  const [staff, setStaff] = useState([]);
  const [form, setForm] = useState(blankMailbox);
  const [editingId, setEditingId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await adminAPI.getStaffMailboxes();
      setMailboxes(data?.items || []);
      setStaff(data?.staff || []);
    } catch (err) {
      setError(err?.response?.data?.detail || 'Unable to load staff mailboxes.');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const startNew = () => { setEditingId(null); setForm(blankMailbox); setError(''); };
  const edit = (mailbox) => { setEditingId(mailbox.id); setForm({ ...blankMailbox, ...mailbox }); setError(''); };
  const toggleStaff = (key, id) => update(key, form[key].includes(id) ? form[key].filter((item) => item !== id) : [...form[key], id]);

  const save = async (event) => {
    event.preventDefault(); setSaving(true); setError('');
    try {
      if (editingId) await adminAPI.updateStaffMailbox(editingId, form);
      else await adminAPI.createStaffMailbox(form);
      await load(); startNew();
    } catch (err) { setError(err?.response?.data?.detail || 'Unable to save mailbox.'); }
    finally { setSaving(false); }
  };

  const disable = async () => {
    if (!editingId || !window.confirm('Disable this mailbox?')) return;
    await adminAPI.disableStaffMailbox(editingId); await load(); startNew();
  };

  return <Layout><div className="min-h-screen bg-[#090b10] px-4 py-6 text-white md:px-8"><div className="mx-auto max-w-6xl">
    <div className="mb-6 flex items-center justify-between gap-4"><div><p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff]">TRB Mail</p><h1 className="mt-1 text-3xl font-semibold">Mailbox administration</h1><p className="mt-1 text-sm text-gray-400">Create staff addresses and control where their messages go.</p></div><Button onClick={startNew} className="bg-[#1478ff] hover:bg-[#2b88ff]"><Plus className="mr-2 h-4 w-4" />New mailbox</Button></div>
    {error && <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">{error}</div>}
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_420px]">
      <section className="rounded-2xl border border-white/10 bg-[#10131a] p-4"><h2 className="mb-3 text-sm font-semibold text-gray-300">Configured mailboxes</h2>{loading ? <Loader2 className="m-8 h-5 w-5 animate-spin text-[#66a8ff]" /> : mailboxes.length === 0 ? <p className="p-8 text-sm text-gray-500">No mailboxes yet.</p> : <div className="space-y-2">{mailboxes.map((mailbox) => <button key={mailbox.id} onClick={() => edit(mailbox)} className={`flex w-full items-center justify-between rounded-xl border p-4 text-left ${editingId === mailbox.id ? 'border-[#1478ff]/50 bg-[#1478ff]/10' : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]'}`}><span className="flex items-center gap-3"><Mail className="h-5 w-5 text-[#66a8ff]" /><span><span className="block font-medium">{mailbox.display_name || mailbox.address}</span><span className="block text-xs text-gray-500">{mailbox.address} · {mailbox.department} · {mailbox.mailbox_type}</span><span className={`mt-1 block text-[11px] ${mailbox.resend_sending_configured ? 'text-emerald-300' : 'text-amber-300'}`}>{mailbox.resend_sending_configured ? 'Resend sending configured' : 'Add to STAFF_MAIL_FROM_ADDRESSES'}</span></span></span><span className={`text-xs ${mailbox.active ? 'text-emerald-300' : 'text-gray-500'}`}>{mailbox.active ? 'Active' : 'Disabled'}</span></button>)}</div>}</section>
      <form onSubmit={save} className="rounded-2xl border border-white/10 bg-[#10131a] p-5"><h2 className="mb-4 text-lg font-semibold">{editingId ? 'Edit mailbox' : 'Create mailbox'}</h2><div className="space-y-4">
        <div><Label>Email address</Label><Input required type="email" value={form.address} onChange={(e) => update('address', e.target.value)} placeholder="support@therecordbase.com" className="mt-1 border-white/10 bg-white/5 text-white" /></div>
        <div><Label>Display name</Label><Input value={form.display_name} onChange={(e) => update('display_name', e.target.value)} placeholder="TRB Support" className="mt-1 border-white/10 bg-white/5 text-white" /></div>
        <div className="grid grid-cols-2 gap-3"><div><Label>Department</Label><Input value={form.department} onChange={(e) => update('department', e.target.value)} className="mt-1 border-white/10 bg-white/5 text-white" /></div><div><Label>Type</Label><select value={form.mailbox_type} onChange={(e) => update('mailbox_type', e.target.value)} className="mt-1 h-10 w-full rounded-md border border-white/10 bg-[#171b24] px-3 text-sm text-white"><option value="shared">Shared</option><option value="private">Private</option></select></div></div>
        <div><Label>Readers</Label><div className="mt-2 max-h-28 space-y-1 overflow-y-auto rounded-lg border border-white/10 p-2">{staff.map((person) => <label key={person.id} className="flex items-center gap-2 text-sm text-gray-300"><input type="checkbox" checked={form.reader_staff_ids.includes(person.id)} onChange={() => toggleStaff('reader_staff_ids', person.id)} />{person.name} <span className="text-xs text-gray-500">{person.role}</span></label>)}</div></div>
        <div><Label>Senders</Label><div className="mt-2 max-h-28 space-y-1 overflow-y-auto rounded-lg border border-white/10 p-2">{staff.map((person) => <label key={person.id} className="flex items-center gap-2 text-sm text-gray-300"><input type="checkbox" checked={form.sender_staff_ids.includes(person.id)} onChange={() => toggleStaff('sender_staff_ids', person.id)} />{person.name} <span className="text-xs text-gray-500">{person.role}</span></label>)}</div></div>
        <div><Label>Default signature</Label><textarea value={form.default_signature} onChange={(e) => update('default_signature', e.target.value)} rows={3} className="mt-1 w-full rounded-md border border-white/10 bg-white/5 p-3 text-sm text-white outline-none" placeholder="The Record Base Staff" /></div>
        <label className="flex items-start gap-3 rounded-lg border border-white/10 bg-white/[0.03] p-3 text-sm"><input type="checkbox" checked={form.create_ticket} onChange={(e) => update('create_ticket', e.target.checked)} className="mt-1" /><span><span className="block font-medium">Create support ticket for inbound mail</span><span className="text-xs text-gray-500">Use this for support and billing addresses.</span></span></label>
        {form.create_ticket && <div><Label>Ticket category</Label><Input value={form.ticket_category} onChange={(e) => update('ticket_category', e.target.value)} placeholder="general or billing" className="mt-1 border-white/10 bg-white/5 text-white" /></div>}
        <div className="flex gap-2"><Button type="submit" disabled={saving} className="flex-1 bg-[#1478ff] hover:bg-[#2b88ff]"><Save className="mr-2 h-4 w-4" />{saving ? 'Saving...' : 'Save mailbox'}</Button>{editingId && <Button type="button" variant="outline" onClick={disable} className="border-red-500/30 text-red-200 hover:bg-red-500/10"><ShieldOff className="mr-2 h-4 w-4" />Disable</Button>}</div>
      </div></form>
    </div>
  </div></div></Layout>;
}
