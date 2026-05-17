import { useCallback, useEffect, useMemo, useState } from 'react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import { Switch } from '../../components/ui/switch';
import { CheckCircle2, Clock3, Construction, Loader2, Plus, Radar, Rocket, Save, Trash2 } from 'lucide-react';

const emptyForm = {
  title: '',
  summary: '',
  status: 'planned',
  category: 'platform',
  target_window: '',
  public_note: '',
  internal_note: '',
  order_index: 0,
  featured: false,
  published: true,
};

const statusOptions = [
  { value: 'shipped', label: 'Shipped', icon: CheckCircle2 },
  { value: 'in_progress', label: 'In progress', icon: Construction },
  { value: 'planned', label: 'Planned', icon: Clock3 },
  { value: 'researching', label: 'Researching', icon: Radar },
];

const statusStyles = {
  shipped: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200',
  in_progress: 'border-[#66a8ff]/30 bg-[#0070f3]/15 text-[#c7ddff]',
  planned: 'border-violet-500/25 bg-violet-500/10 text-violet-200',
  researching: 'border-amber-500/25 bg-amber-500/10 text-amber-200',
};

function getStatusLabel(status) {
  return statusOptions.find((item) => item.value === status)?.label || 'Planned';
}

export default function AdminRoadmap() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState('');
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadItems = useCallback(async () => {
    try {
      const { data } = await adminAPI.getRoadmapItems();
      setItems(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to load roadmap items:', err);
      setError(err.response?.data?.detail || 'Unable to load roadmap items.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  const statusCounts = useMemo(() => {
    return items.reduce((acc, item) => {
      const status = item.status || 'planned';
      acc[status] = (acc[status] || 0) + 1;
      return acc;
    }, {});
  }, [items]);

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const startCreate = (preserveMessages = false) => {
    setEditingId('');
    setForm(emptyForm);
    if (!preserveMessages) {
      setError('');
      setSuccess('');
    }
  };

  const startEdit = (item) => {
    setEditingId(item.id);
    setForm({
      title: item.title || '',
      summary: item.summary || '',
      status: item.status || 'planned',
      category: item.category || 'platform',
      target_window: item.target_window || '',
      public_note: item.public_note || '',
      internal_note: item.internal_note || '',
      order_index: Number(item.order_index || 0),
      featured: Boolean(item.featured),
      published: Boolean(item.published),
    });
    setError('');
    setSuccess('');
  };

  const handleSave = async () => {
    setError('');
    setSuccess('');
    if (!form.title.trim() || !form.summary.trim()) {
      setError('Title and summary are required.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        summary: form.summary.trim(),
        status: form.status,
        category: form.category.trim() || 'platform',
        target_window: form.target_window.trim() || null,
        public_note: form.public_note.trim() || null,
        internal_note: form.internal_note.trim() || null,
        order_index: Number(form.order_index || 0),
        featured: Boolean(form.featured),
        published: Boolean(form.published),
      };
      if (editingId) {
        await adminAPI.updateRoadmapItem(editingId, payload);
        setSuccess('Roadmap item updated.');
      } else {
        await adminAPI.createRoadmapItem(payload);
        setSuccess('Roadmap item created.');
      }
      startCreate(true);
      await loadItems();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to save roadmap item.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item) => {
    if (!window.confirm(`Delete "${item.title}" from the roadmap?`)) return;
    setError('');
    setSuccess('');
    try {
      await adminAPI.deleteRoadmapItem(item.id);
      setSuccess('Roadmap item deleted.');
      if (editingId === item.id) startCreate(true);
      await loadItems();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to delete roadmap item.');
    }
  };

  return (
    <Layout>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0070f3]/15">
              <Rocket className="h-5 w-5 text-[#66a8ff]" />
            </div>
            <div>
              <h1 className="font-unbounded text-2xl font-bold text-white">Feature Roadmap</h1>
              <p className="text-sm text-gray-400">Manage what appears on the public roadmap page.</p>
            </div>
          </div>
          <Button type="button" onClick={() => startCreate()} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
            <Plus className="mr-2 h-4 w-4" />
            New Item
          </Button>
        </div>

        <div className="mb-6 grid gap-4 md:grid-cols-4">
          {statusOptions.map((status) => {
            const Icon = status.icon;
            return (
              <div key={status.value} className="rounded-2xl border border-white/10 bg-surface-elevated p-4">
                <div className="flex items-center gap-2 text-gray-400">
                  <Icon className="h-4 w-4 text-[#66a8ff]" />
                  <span className="text-xs uppercase tracking-[0.18em]">{status.label}</span>
                </div>
                <p className="mt-2 font-unbounded text-2xl text-white">{statusCounts[status.value] || 0}</p>
              </div>
            );
          })}
        </div>

        {(error || success) && (
          <div className={`mb-6 rounded-xl border p-4 text-sm ${error ? 'border-red-500/40 bg-red-500/10 text-red-200' : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'}`}>
            {error || success}
          </div>
        )}

        <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
          <section className="rounded-3xl border border-white/10 bg-surface p-6">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h2 className="font-unbounded text-lg text-white">Roadmap Items</h2>
                <p className="text-sm text-gray-400">Click an item to edit public copy, status, and visibility.</p>
              </div>
              <span className="text-xs text-gray-500">{items.length} total</span>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="h-8 w-8 animate-spin text-[#0070f3]" />
              </div>
            ) : (
              <div className="space-y-3">
                {items.map((item) => (
                  <div key={item.id} className="rounded-2xl border border-white/10 bg-black/20 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <button type="button" onClick={() => startEdit(item)} className="text-left">
                        <p className="font-medium text-white">{item.title}</p>
                        <p className="mt-1 text-xs uppercase tracking-[0.22em] text-[#66a8ff]">{item.category || 'platform'}</p>
                      </button>
                      <div className="flex flex-wrap justify-end gap-2">
                        <span className={`rounded-full border px-2 py-1 text-[11px] font-semibold ${statusStyles[item.status] || statusStyles.planned}`}>
                          {getStatusLabel(item.status)}
                        </span>
                        <span className={`rounded-full px-2 py-1 text-[11px] font-semibold ${item.published ? 'bg-emerald-500/10 text-emerald-300' : 'bg-amber-500/10 text-amber-300'}`}>
                          {item.published ? 'Public' : 'Draft'}
                        </span>
                      </div>
                    </div>
                    <p className="mt-3 line-clamp-2 text-sm text-gray-400">{item.summary}</p>
                    <div className="mt-4 flex items-center justify-between">
                      <span className="text-xs text-gray-500">Order {Number(item.order_index || 0)}</span>
                      <Button variant="ghost" size="sm" onClick={() => handleDelete(item)} className="text-red-300 hover:bg-red-500/10 hover:text-red-200">
                        <Trash2 className="mr-2 h-4 w-4" />
                        Delete
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-3xl border border-white/10 bg-surface p-6">
            <div className="mb-5">
              <h2 className="font-unbounded text-lg text-white">{editingId ? 'Edit Item' : 'Create Item'}</h2>
              <p className="text-sm text-gray-400">Public notes appear on /roadmap. Internal notes stay admin-only.</p>
            </div>

            <div className="space-y-4">
              <div>
                <Label className="text-gray-300">Title</Label>
                <Input value={form.title} onChange={(e) => updateField('title', e.target.value)} className="mt-1 border-white/10 bg-surface-elevated text-white" />
              </div>
              <div>
                <Label className="text-gray-300">Summary</Label>
                <Textarea value={form.summary} onChange={(e) => updateField('summary', e.target.value)} className="mt-1 min-h-[110px] border-white/10 bg-surface-elevated text-white" />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label className="text-gray-300">Status</Label>
                  <select
                    value={form.status}
                    onChange={(e) => updateField('status', e.target.value)}
                    className="mt-1 h-10 w-full rounded-md border border-white/10 bg-surface-elevated px-3 text-sm text-white"
                  >
                    {statusOptions.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label className="text-gray-300">Category</Label>
                  <Input value={form.category} onChange={(e) => updateField('category', e.target.value)} className="mt-1 border-white/10 bg-surface-elevated text-white" />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label className="text-gray-300">Target window</Label>
                  <Input value={form.target_window} onChange={(e) => updateField('target_window', e.target.value)} placeholder="Live now, Next up, Q3" className="mt-1 border-white/10 bg-surface-elevated text-white" />
                </div>
                <div>
                  <Label className="text-gray-300">Order</Label>
                  <Input type="number" value={form.order_index} onChange={(e) => updateField('order_index', e.target.value)} className="mt-1 border-white/10 bg-surface-elevated text-white" />
                </div>
              </div>
              <div>
                <Label className="text-gray-300">Public note</Label>
                <Textarea value={form.public_note} onChange={(e) => updateField('public_note', e.target.value)} className="mt-1 min-h-[90px] border-white/10 bg-surface-elevated text-white" />
              </div>
              <div>
                <Label className="text-gray-300">Internal note</Label>
                <Textarea value={form.internal_note} onChange={(e) => updateField('internal_note', e.target.value)} className="mt-1 min-h-[90px] border-white/10 bg-surface-elevated text-white" />
              </div>
              <div className="grid gap-3 rounded-2xl border border-white/10 bg-black/20 p-4 sm:grid-cols-2">
                <label className="flex items-center justify-between gap-3">
                  <span className="text-sm text-gray-300">Featured on public page</span>
                  <Switch checked={form.featured} onCheckedChange={(checked) => updateField('featured', checked)} />
                </label>
                <label className="flex items-center justify-between gap-3">
                  <span className="text-sm text-gray-300">Published</span>
                  <Switch checked={form.published} onCheckedChange={(checked) => updateField('published', checked)} />
                </label>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
                {editingId && (
                  <Button type="button" variant="outline" onClick={startCreate} className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                    Cancel Edit
                  </Button>
                )}
                <Button type="button" onClick={handleSave} disabled={saving} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                  {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                  Save Item
                </Button>
              </div>
            </div>
          </section>
        </div>
      </div>
    </Layout>
  );
}
