import { useEffect, useState } from 'react';
import { AlertCircle, Loader2, Pencil, X } from 'lucide-react';
import { adminAPI } from '../lib/api';
import { Button } from './ui/button';
import { Input } from './ui/input';

const EMPTY_CASE = {
  title: 'Takedown fee',
  customer_message: '',
  requires_payment: false,
  amount: '',
  category: 'takedown_fee',
  due_date: '',
  internal_notes: '',
};

export default function AdminUserCasesPanel({ user }) {
  const [cases, setCases] = useState([]);
  const [form, setForm] = useState(EMPTY_CASE);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [updatingId, setUpdatingId] = useState('');
  const [editingId, setEditingId] = useState('');
  const [editDraft, setEditDraft] = useState(null);
  const [error, setError] = useState('');

  const loadCases = async () => {
    setLoading(true);
    try {
      const { data } = await adminAPI.getUserCases(user.id);
      setCases(data.cases || []);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not load cases.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setForm(EMPTY_CASE);
    setError('');
    loadCases();
    // The selected user is the only dependency for this panel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  const createCase = async () => {
    const amountCents = Math.round(Number(form.amount) * 100);
    if (!form.title.trim() || !form.customer_message.trim()) {
      setError('Add a title and customer-facing explanation.');
      return;
    }
    if (form.requires_payment && (!Number.isFinite(amountCents) || amountCents < 50)) {
      setError('Payment requests need an amount of at least $0.50.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const { data } = await adminAPI.createUserCase(user.id, {
        ...form,
        amount_cents: form.requires_payment ? amountCents : 0,
      });
      setCases((current) => [data.case, ...current]);
      setForm(EMPTY_CASE);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not create the case.');
    } finally {
      setSaving(false);
    }
  };

  const updateStatus = async (caseItem, status) => {
    setUpdatingId(caseItem.id);
    setError('');
    try {
      const { data } = await adminAPI.updateUserCase(user.id, caseItem.id, { status });
      setCases((current) => current.map((item) => item.id === caseItem.id ? data.case : item));
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not update the case status.');
    } finally {
      setUpdatingId('');
    }
  };

  const beginEdit = (caseItem) => {
    setEditingId(caseItem.id);
    setEditDraft({
      title: caseItem.title || '',
      customer_message: caseItem.customer_message || '',
      category: caseItem.category || 'other',
      due_date: caseItem.due_date || '',
      internal_notes: caseItem.internal_notes || '',
      requires_payment: Boolean(caseItem.requires_payment),
      amount: caseItem.requires_payment ? (caseItem.amount_cents / 100).toFixed(2) : '',
    });
    setError('');
  };

  const saveEdit = async (caseItem) => {
    const amountCents = Math.round(Number(editDraft.amount) * 100);
    if (!editDraft.title.trim() || !editDraft.customer_message.trim()) {
      setError('Add a title and customer-facing explanation.');
      return;
    }
    if (editDraft.requires_payment && (!Number.isFinite(amountCents) || amountCents < 50)) {
      setError('Payment requests need an amount of at least $0.50.');
      return;
    }
    setUpdatingId(caseItem.id);
    setError('');
    try {
      const { data } = await adminAPI.updateUserCase(user.id, caseItem.id, {
        ...editDraft,
        amount_cents: editDraft.requires_payment ? amountCents : 0,
      });
      setCases((current) => current.map((item) => item.id === caseItem.id ? data.case : item));
      setEditingId('');
      setEditDraft(null);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not save the case.');
    } finally {
      setUpdatingId('');
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-amber-400/20 bg-amber-400/10 p-4 text-xs leading-5 text-amber-100">
        Cases begin as private drafts. A case can be shown to the customer without charging them. Turn on Requires payment only when this specific case should become a bill.
      </div>
      {error && (
        <div className="flex gap-2 rounded-lg border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-100">
          <AlertCircle className="h-4 w-4 shrink-0" />{error}
        </div>
      )}
      <div className="space-y-3 rounded-xl border border-white/10 bg-surface-elevated p-4">
        <p className="font-medium text-white">Create case</p>
        <Input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Takedown fee" className="border-white/10 bg-black/20 text-white" />
        <textarea value={form.customer_message} onChange={(event) => setForm({ ...form, customer_message: event.target.value })} placeholder="Explain what the customer needs to know and why this payment is requested." className="min-h-24 w-full rounded-md border border-white/10 bg-black/20 p-3 text-sm text-white placeholder:text-gray-500" />
        <div className="grid grid-cols-2 gap-3">
          <select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} className="rounded-md border border-white/10 bg-black/20 px-3 text-sm text-white">
            <option value="takedown_fee">Takedown fee</option>
            <option value="policy_fee">Policy fee</option>
            <option value="other">Other</option>
          </select>
          <label className="flex items-center gap-2 rounded-md border border-white/10 bg-black/20 px-3 text-sm text-white">
            <input type="checkbox" checked={form.requires_payment} onChange={(event) => setForm({ ...form, requires_payment: event.target.checked })} />
            Requires payment
          </label>
        </div>
        {form.requires_payment && <Input type="number" min="0.50" step="0.01" value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} placeholder="Amount (USD)" className="border-white/10 bg-black/20 text-white" />}
        <Input type="date" value={form.due_date} onChange={(event) => setForm({ ...form, due_date: event.target.value })} className="border-white/10 bg-black/20 text-white" />
        <textarea value={form.internal_notes} onChange={(event) => setForm({ ...form, internal_notes: event.target.value })} placeholder="Internal notes (not shown to customer)" className="min-h-16 w-full rounded-md border border-white/10 bg-black/20 p-3 text-sm text-white placeholder:text-gray-500" />
        <Button type="button" onClick={createCase} disabled={saving} className="w-full bg-[#0070f3] text-white hover:bg-[#328bf6]">
          {saving ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Creating...</> : 'Create draft case'}
        </Button>
      </div>
      <div className="space-y-3">
        <p className="text-sm font-medium text-white">Case history</p>
        {loading ? (
          <Loader2 className="mx-auto h-5 w-5 animate-spin text-[#66a8ff]" />
        ) : cases.length === 0 ? (
          <p className="text-sm text-gray-400">No cases for this customer.</p>
        ) : cases.map((item) => (
          <div key={item.id} className="rounded-lg border border-white/10 bg-black/20 p-3">
            <div className="flex justify-between gap-3">
              <p className="font-medium text-white">{item.title}</p>
              <div className="flex items-center gap-2">
                <p className="text-sm text-white">{item.requires_payment ? '$' + (item.amount_cents / 100).toFixed(2) : 'No payment'}</p>
                <Button type="button" variant="outline" size="sm" onClick={() => beginEdit(item)} className="h-8 border-white/10 px-2 text-gray-200 hover:bg-white/10">
                  <Pencil className="h-3.5 w-3.5" /><span className="sr-only">Edit {item.title}</span>
                </Button>
              </div>
            </div>
            <p className="mt-1 text-xs text-gray-400">{item.payment_status} · {item.status}{item.due_date ? ' · due ' + item.due_date : ''}</p>
            <p className="mt-2 text-sm text-gray-300">{item.customer_message}</p>
            {editingId === item.id && editDraft && (
              <div className="mt-3 space-y-3 rounded-lg border border-[#0070f3]/25 bg-[#0070f3]/5 p-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-white">Edit case</p>
                  <button type="button" onClick={() => { setEditingId(''); setEditDraft(null); }} className="text-gray-400 hover:text-white" aria-label="Cancel editing"><X className="h-4 w-4" /></button>
                </div>
                <Input value={editDraft.title} onChange={(event) => setEditDraft({ ...editDraft, title: event.target.value })} placeholder="Case title" className="border-white/10 bg-black/20 text-white" />
                <textarea value={editDraft.customer_message} onChange={(event) => setEditDraft({ ...editDraft, customer_message: event.target.value })} placeholder="Customer-facing explanation" className="min-h-24 w-full rounded-md border border-white/10 bg-black/20 p-3 text-sm text-white placeholder:text-gray-500" />
                <select value={editDraft.category} onChange={(event) => setEditDraft({ ...editDraft, category: event.target.value })} className="h-9 w-full rounded-md border border-white/10 bg-black/20 px-3 text-sm text-white">
                  <option value="takedown_fee">Takedown fee</option><option value="policy_fee">Policy fee</option><option value="other">Other</option>
                </select>
                <Input type="date" value={editDraft.due_date} onChange={(event) => setEditDraft({ ...editDraft, due_date: event.target.value })} className="border-white/10 bg-black/20 text-white" />
                <textarea value={editDraft.internal_notes} onChange={(event) => setEditDraft({ ...editDraft, internal_notes: event.target.value })} placeholder="Internal notes (not shown to customer)" className="min-h-16 w-full rounded-md border border-white/10 bg-black/20 p-3 text-sm text-white placeholder:text-gray-500" />
                <label className="flex items-center gap-2 rounded-md border border-white/10 bg-black/20 px-3 py-2 text-sm text-white">
                  <input type="checkbox" checked={editDraft.requires_payment} disabled={item.payment_status === 'paid'} onChange={(event) => setEditDraft({ ...editDraft, requires_payment: event.target.checked })} />
                  Requires payment
                </label>
                {editDraft.requires_payment && <Input type="number" min="0.50" step="0.01" disabled={item.payment_status === 'paid'} value={editDraft.amount} onChange={(event) => setEditDraft({ ...editDraft, amount: event.target.value })} placeholder="Amount (USD)" className="border-white/10 bg-black/20 text-white" />}
                <Button type="button" onClick={() => saveEdit(item)} disabled={updatingId === item.id} className="w-full bg-[#0070f3] text-white hover:bg-[#328bf6]">
                  {updatingId === item.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Save case
                </Button>
              </div>
            )}
            <div className="mt-3 flex items-center gap-2">
              <select
                value={item.status}
                onChange={(event) => updateStatus(item, event.target.value)}
                disabled={updatingId === item.id}
                className="h-9 flex-1 rounded-md border border-white/10 bg-surface px-3 text-sm text-white"
                aria-label={'Status for ' + item.title}
              >
                <option value="draft">Draft</option>
                <option value="investigating">Investigating</option>
                <option value="customer_visible">Show customer — no payment</option>
                <option value="payment_due" disabled={!item.requires_payment}>Payment due — show customer</option>
                <option value="resolved">Resolved</option>
                <option value="closed">Closed</option>
              </select>
              {updatingId === item.id && <Loader2 className="h-4 w-4 animate-spin text-[#66a8ff]" />}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
