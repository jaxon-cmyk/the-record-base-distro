import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, FileText, Loader2, Plus, RefreshCw, Save, ShieldCheck, Trash2, XCircle } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { adminAPI } from '../../lib/api';

const tabs = [
  ['applications', 'Applications'],
  ['leadership', 'Leadership'],
  ['members', 'Members'],
  ['partners', 'Partners'],
  ['initiatives', 'Initiatives'],
  ['news', 'News'],
];

const emptyContentForm = {
  name: '',
  title: '',
  company_name: '',
  category: '',
  description: '',
  website_url: '',
  image_url: '',
  order_index: 0,
  active: true,
  featured: false,
};

const emptyNewsForm = {
  title: '',
  slug: '',
  category: 'agency',
  summary: '',
  body: '',
  image_url: '',
  order_index: 0,
  active: true,
  featured: false,
  published: true,
};

function formatDate(value) {
  if (!value) return 'Not recorded';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString();
}

function statusTone(status) {
  const normalized = (status || '').toLowerCase();
  if (normalized === 'approved') return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200';
  if (normalized === 'rejected') return 'border-red-500/30 bg-red-500/10 text-red-200';
  if (normalized === 'contacted') return 'border-[#66a8ff]/30 bg-[#0070f3]/10 text-[#c7ddff]';
  return 'border-amber-500/30 bg-amber-500/10 text-amber-200';
}

export default function AdminMafa() {
  const [activeTab, setActiveTab] = useState('applications');
  const [data, setData] = useState({ applications: [], leadership: [], members: [], partners: [], initiatives: [], news: [] });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [actionId, setActionId] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [contentForm, setContentForm] = useState(emptyContentForm);
  const [newsForm, setNewsForm] = useState(emptyNewsForm);
  const [selectedImageFile, setSelectedImageFile] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const { data: mafaData } = await adminAPI.getMafa();
      setData({
        applications: mafaData.applications || [],
        leadership: mafaData.leadership || [],
        members: mafaData.members || [],
        partners: mafaData.partners || [],
        initiatives: mafaData.initiatives || [],
        news: mafaData.news || [],
      });
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to load MFEB dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const counts = useMemo(() => ({
    pending: data.applications.filter((item) => item.status === 'pending').length,
    content: data.leadership.length + data.members.length + data.partners.length + data.initiatives.length + data.news.length,
    activeMembers: data.members.filter((item) => item.active !== false).length,
  }), [data]);

  const resetForms = () => {
    setSelectedId('');
    setContentForm(emptyContentForm);
    setNewsForm(emptyNewsForm);
    setSelectedImageFile(null);
  };

  const openContent = (item) => {
    setSelectedId(item.id);
    setContentForm({
      name: item.name || '',
      title: item.title || '',
      company_name: item.company_name || '',
      category: item.category || '',
      description: item.description || '',
      website_url: item.website_url || '',
      image_url: item.image_url || '',
      order_index: Number(item.order_index || 0),
      active: item.active !== false,
      featured: Boolean(item.featured),
    });
    setSelectedImageFile(null);
  };

  const openNews = (item) => {
    setSelectedId(item.id);
    setNewsForm({
      title: item.title || '',
      slug: item.slug || '',
      category: item.category || 'agency',
      summary: item.summary || '',
      body: item.body || '',
      image_url: item.image_url || '',
      order_index: Number(item.order_index || 0),
      active: item.active !== false,
      featured: Boolean(item.featured),
      published: item.published !== false,
    });
    setSelectedImageFile(null);
  };

  const updateApplication = async (app, status, createMemberDraft = false) => {
    const adminNotes = window.prompt(`Notes for ${status.replace(/_/g, ' ')}:`, app.admin_notes || '');
    if (adminNotes === null) return;
    setActionId(`${status}-${app.id}`);
    setError('');
    setSuccess('');
    try {
      await adminAPI.updateMafaApplication(app.id, {
        status,
        admin_notes: adminNotes,
        decision_reason: status === 'rejected' ? adminNotes : '',
        create_member_draft: createMemberDraft,
      });
      setSuccess(`Application marked ${status}.`);
      await loadData();
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to update MFEB application.');
    } finally {
      setActionId('');
    }
  };

  const saveContent = async () => {
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const payload = {
        ...contentForm,
        order_index: Number(contentForm.order_index || 0),
        title: contentForm.title.trim() || null,
        company_name: contentForm.company_name.trim() || null,
        category: contentForm.category.trim() || 'general',
        website_url: contentForm.website_url.trim() || null,
        image_url: contentForm.image_url.trim() || null,
      };
      if (selectedImageFile) {
        const { data: uploadData } = await adminAPI.uploadMafaImage(selectedImageFile);
        payload.image_url = uploadData?.image_url || payload.image_url;
      }
      if (selectedId) {
        await adminAPI.updateMafaContent(activeTab, selectedId, payload);
        setSuccess('MFEB content updated.');
      } else {
        await adminAPI.createMafaContent(activeTab, payload);
        setSuccess('MFEB content created.');
      }
      resetForms();
      await loadData();
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to save MFEB content.');
    } finally {
      setSaving(false);
    }
  };

  const saveNews = async () => {
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const payload = {
        ...newsForm,
        order_index: Number(newsForm.order_index || 0),
        slug: newsForm.slug.trim() || undefined,
        image_url: newsForm.image_url.trim() || null,
      };
      if (selectedImageFile) {
        const { data: uploadData } = await adminAPI.uploadMafaImage(selectedImageFile);
        payload.image_url = uploadData?.image_url || payload.image_url;
      }
      if (selectedId) {
        await adminAPI.updateMafaNews(selectedId, payload);
        setSuccess('MFEB news updated.');
      } else {
        await adminAPI.createMafaNews(payload);
        setSuccess('MFEB news created.');
      }
      resetForms();
      await loadData();
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to save MFEB news.');
    } finally {
      setSaving(false);
    }
  };

  const deleteItem = async (kind, item) => {
    if (!window.confirm(`Delete "${item.name || item.title}" from MFEB?`)) return;
    setActionId(`delete-${item.id}`);
    try {
      await adminAPI.deleteMafaContent(kind, item.id);
      setSuccess('MFEB item deleted.');
      if (selectedId === item.id) resetForms();
      await loadData();
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to delete MFEB item.');
    } finally {
      setActionId('');
    }
  };

  const currentItems = data[activeTab] || [];

  return (
    <Layout>
      <div className="mx-auto max-w-7xl px-4 py-8 text-white sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#66a8ff]/25 bg-[#0070f3]/10 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#c7ddff]">
              <ShieldCheck className="h-3.5 w-3.5" />
              MFEB
            </div>
            <h1 className="font-unbounded text-3xl font-black text-white">Music Fraud Enforcement Bureau</h1>
            <p className="mt-3 max-w-3xl text-sm leading-7 text-gray-400">Review Join Us applications and manage MFEB leadership, company members, partners, initiatives, and news.</p>
          </div>
          <Button onClick={loadData} variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
            <RefreshCw className="mr-2 h-4 w-4" />
            Refresh
          </Button>
        </div>

        <div className="mb-6 grid gap-4 md:grid-cols-3">
          <StatCard label="Pending applications" value={counts.pending} />
          <StatCard label="Public content records" value={counts.content} />
          <StatCard label="Active company members" value={counts.activeMembers} />
        </div>

        {(error || success) && (
          <div className={`mb-6 rounded-2xl border p-4 text-sm ${error ? 'border-red-500/30 bg-red-500/10 text-red-200' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'}`}>
            {error || success}
          </div>
        )}

        <div className="mb-6 flex flex-wrap gap-2 rounded-2xl border border-white/10 bg-surface p-2">
          {tabs.map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setActiveTab(key);
                resetForms();
              }}
              className={`rounded-xl px-4 py-2 text-sm ${activeTab === key ? 'bg-white text-black' : 'text-gray-300 hover:bg-white/5'}`}
            >
              {label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="flex min-h-[360px] items-center justify-center rounded-3xl border border-white/10 bg-surface">
            <Loader2 className="h-8 w-8 animate-spin text-[#66a8ff]" />
          </div>
        ) : activeTab === 'applications' ? (
          <ApplicationsPanel applications={data.applications} actionId={actionId} onUpdate={updateApplication} />
        ) : activeTab === 'news' ? (
          <div className="grid gap-6 xl:grid-cols-[1fr_420px]">
            <ContentList items={currentItems} kind="news" onOpen={openNews} onDelete={deleteItem} actionId={actionId} />
            <NewsForm form={newsForm} setForm={setNewsForm} selectedId={selectedId} saving={saving} onSave={saveNews} onNew={resetForms} selectedImageFile={selectedImageFile} onImageFileChange={setSelectedImageFile} />
          </div>
        ) : (
          <div className="grid gap-6 xl:grid-cols-[1fr_420px]">
            <ContentList items={currentItems} kind={activeTab} onOpen={openContent} onDelete={deleteItem} actionId={actionId} />
            <ContentForm kind={activeTab} form={contentForm} setForm={setContentForm} selectedId={selectedId} saving={saving} onSave={saveContent} onNew={resetForms} selectedImageFile={selectedImageFile} onImageFileChange={setSelectedImageFile} />
          </div>
        )}
      </div>
    </Layout>
  );
}

function StatCard({ label, value }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-surface p-5">
      <p className="text-sm text-gray-400">{label}</p>
      <p className="mt-3 font-unbounded text-3xl text-white">{value}</p>
    </div>
  );
}

function ApplicationsPanel({ applications, actionId, onUpdate }) {
  if (!applications.length) {
    return <div className="rounded-3xl border border-white/10 bg-surface p-8 text-sm text-gray-400">No MFEB applications yet.</div>;
  }

  return (
    <div className="space-y-4">
      {applications.map((app) => (
        <article key={app.id} className="rounded-3xl border border-white/10 bg-surface p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-unbounded text-xl text-white">{app.organization_name}</h2>
                <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${statusTone(app.status)}`}>{app.status || 'pending'}</span>
              </div>
              <p className="mt-2 text-sm text-gray-400">{app.contact_name} · {app.contact_email}</p>
              <p className="mt-3 max-w-3xl text-sm leading-7 text-gray-300">{app.fraud_concerns}</p>
              <div className="mt-4 grid gap-2 text-sm text-gray-400 md:grid-cols-3">
                <p>Type: <span className="text-gray-200">{app.company_type || 'Not provided'}</span></p>
                <p>Catalog: <span className="text-gray-200">{app.catalog_size || 'Not provided'}</span></p>
                <p>Volume: <span className="text-gray-200">{app.expected_yearly_volume || 'Not provided'}</span></p>
                <p>Role: <span className="text-gray-200">{app.desired_role || 'Not provided'}</span></p>
                <p>Website: <span className="text-gray-200">{app.website || 'Not provided'}</span></p>
                <p>Submitted: <span className="text-gray-200">{formatDate(app.created_at)}</span></p>
              </div>
              {app.admin_notes && <p className="mt-4 rounded-2xl border border-white/10 bg-black/20 p-3 text-sm text-gray-300">{app.admin_notes}</p>}
            </div>
            <div className="flex flex-wrap gap-2 lg:justify-end">
              <Button disabled={Boolean(actionId)} onClick={() => onUpdate(app, 'contacted')} variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                <FileText className="mr-2 h-4 w-4" />
                Contacted
              </Button>
              <Button disabled={Boolean(actionId)} onClick={() => onUpdate(app, 'approved', true)} className="bg-emerald-500 text-white hover:bg-emerald-600">
                <CheckCircle2 className="mr-2 h-4 w-4" />
                Approve
              </Button>
              <Button disabled={Boolean(actionId)} onClick={() => onUpdate(app, 'rejected')} variant="outline" className="border-red-500/30 bg-red-500/10 text-red-200 hover:bg-red-500/20">
                <XCircle className="mr-2 h-4 w-4" />
                Reject
              </Button>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}

function ContentList({ items, kind, onOpen, onDelete, actionId }) {
  return (
    <section className="rounded-3xl border border-white/10 bg-surface">
      <div className="border-b border-white/10 p-6">
        <h2 className="font-unbounded text-2xl capitalize text-white">{kind}</h2>
        <p className="mt-2 text-sm text-gray-400">Click an item to edit it.</p>
      </div>
      <div className="divide-y divide-white/10">
        {items.length === 0 ? (
          <p className="p-6 text-sm text-gray-400">No records yet.</p>
        ) : items.map((item) => (
          <article key={item.id} className="p-6">
            <div className="flex items-start justify-between gap-4">
              <button type="button" onClick={() => onOpen(item)} className="flex flex-1 items-start gap-4 text-left">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-black/30">
                  {item.image_url ? (
                    <img src={item.image_url} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <ShieldCheck className="h-6 w-6 text-gray-500" />
                  )}
                </div>
                <div>
                  <p className="font-semibold text-white">{item.name || item.title}</p>
                  {item.company_name && <p className="mt-1 text-sm font-medium text-gray-200">{item.company_name}</p>}
                  <p className="mt-1 text-xs uppercase tracking-[0.2em] text-[#66a8ff]">{(item.category || 'general').replace(/_/g, ' ')}</p>
                  {item.title && item.name && <p className="mt-2 text-sm text-gray-300">{item.title}</p>}
                  {item.website_url && <p className="mt-1 text-xs text-gray-500">{item.website_url}</p>}
                  <p className="mt-3 line-clamp-2 text-sm leading-6 text-gray-400">{item.description || item.summary}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <span className={`rounded-full px-2 py-1 text-[11px] font-semibold ${item.active !== false ? 'bg-emerald-500/10 text-emerald-300' : 'bg-red-500/10 text-red-300'}`}>{item.active !== false ? 'Active' : 'Hidden'}</span>
                    {item.featured && <span className="rounded-full bg-[#0070f3]/15 px-2 py-1 text-[11px] font-semibold text-[#9cc7ff]">Featured</span>}
                    {kind === 'news' && <span className={`rounded-full px-2 py-1 text-[11px] font-semibold ${item.published !== false ? 'bg-emerald-500/10 text-emerald-300' : 'bg-amber-500/10 text-amber-300'}`}>{item.published !== false ? 'Published' : 'Draft'}</span>}
                  </div>
                </div>
              </button>
              <Button disabled={Boolean(actionId)} onClick={() => onDelete(kind, item)} variant="ghost" size="sm" className="text-red-300 hover:bg-red-500/10 hover:text-red-200">
                <Trash2 className="mr-2 h-4 w-4" />
                Delete
              </Button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function CheckboxField({ label, checked, onChange }) {
  return (
    <label className="flex items-center gap-3 rounded-2xl border border-white/10 bg-black/20 p-3 text-sm text-gray-300">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="h-4 w-4 accent-[#0070f3]" />
      {label}
    </label>
  );
}

function ImageControl({ imageUrl, selectedImageFile, onImageFileChange }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-black/20 p-4">
      <div className="flex items-center gap-4">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-black/30">
          {imageUrl ? (
            <img src={imageUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <ShieldCheck className="h-6 w-6 text-gray-500" />
          )}
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white">Picture or logo</p>
          <p className="mt-1 text-xs text-gray-500">{selectedImageFile ? selectedImageFile.name : 'Upload an image or paste an image URL below.'}</p>
        </div>
      </div>
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={(event) => onImageFileChange(event.target.files?.[0] || null)}
        className="mt-4 block w-full text-sm text-gray-300 file:mr-4 file:rounded-lg file:border-0 file:bg-[#0070f3] file:px-4 file:py-2 file:text-sm file:font-semibold file:text-white hover:file:bg-[#328bf6]"
      />
    </div>
  );
}

function ContentForm({ kind, form, setForm, selectedId, saving, onSave, onNew, selectedImageFile, onImageFileChange }) {
  const update = (field, value) => setForm((current) => ({ ...current, [field]: value }));
  return (
    <aside className="rounded-3xl border border-white/10 bg-surface p-6">
      <div className="mb-5 flex items-center justify-between">
        <h2 className="font-unbounded text-xl text-white">{selectedId ? 'Edit' : 'Create'} {kind}</h2>
        <Button onClick={onNew} variant="outline" size="sm" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
          <Plus className="mr-2 h-4 w-4" />
          New
        </Button>
      </div>
      <div className="space-y-4">
        <Input required placeholder="Name or company" value={form.name} onChange={(e) => update('name', e.target.value)} className="border-white/10 bg-black/30 text-white" />
        <Input placeholder="Title" value={form.title} onChange={(e) => update('title', e.target.value)} className="border-white/10 bg-black/30 text-white" />
        <Input placeholder="Affiliated company" value={form.company_name} onChange={(e) => update('company_name', e.target.value)} className="border-white/10 bg-black/30 text-white" />
        <Input placeholder="Category" value={form.category} onChange={(e) => update('category', e.target.value)} className="border-white/10 bg-black/30 text-white" />
        <textarea required placeholder="Description" value={form.description} onChange={(e) => update('description', e.target.value)} className="min-h-28 w-full rounded-md border border-white/10 bg-black/30 px-3 py-3 text-sm text-white outline-none placeholder:text-gray-500 focus:border-[#0070f3]" />
        <Input placeholder="Website URL" value={form.website_url} onChange={(e) => update('website_url', e.target.value)} className="border-white/10 bg-black/30 text-white" />
        <ImageControl imageUrl={form.image_url} selectedImageFile={selectedImageFile} onImageFileChange={onImageFileChange} />
        <Input placeholder="Logo/image URL" value={form.image_url} onChange={(e) => update('image_url', e.target.value)} className="border-white/10 bg-black/30 text-white" />
        <Input type="number" placeholder="Order" value={form.order_index} onChange={(e) => update('order_index', e.target.value)} className="border-white/10 bg-black/30 text-white" />
        <div className="grid gap-2 sm:grid-cols-2">
          <CheckboxField label="Active" checked={form.active} onChange={(value) => update('active', value)} />
          <CheckboxField label="Featured" checked={form.featured} onChange={(value) => update('featured', value)} />
        </div>
        <Button onClick={onSave} disabled={saving} className="w-full bg-[#0070f3] text-white hover:bg-[#328bf6]">
          {saving ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving</> : <><Save className="mr-2 h-4 w-4" /> Save</>}
        </Button>
      </div>
    </aside>
  );
}

function NewsForm({ form, setForm, selectedId, saving, onSave, onNew, selectedImageFile, onImageFileChange }) {
  const update = (field, value) => setForm((current) => ({ ...current, [field]: value }));
  return (
    <aside className="rounded-3xl border border-white/10 bg-surface p-6">
      <div className="mb-5 flex items-center justify-between">
        <h2 className="font-unbounded text-xl text-white">{selectedId ? 'Edit' : 'Create'} News</h2>
        <Button onClick={onNew} variant="outline" size="sm" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
          <Plus className="mr-2 h-4 w-4" />
          New
        </Button>
      </div>
      <div className="space-y-4">
        <Input required placeholder="Title" value={form.title} onChange={(e) => update('title', e.target.value)} className="border-white/10 bg-black/30 text-white" />
        <Input placeholder="Slug" value={form.slug} onChange={(e) => update('slug', e.target.value)} className="border-white/10 bg-black/30 text-white" />
        <Input placeholder="Category" value={form.category} onChange={(e) => update('category', e.target.value)} className="border-white/10 bg-black/30 text-white" />
        <textarea required placeholder="Summary" value={form.summary} onChange={(e) => update('summary', e.target.value)} className="min-h-20 w-full rounded-md border border-white/10 bg-black/30 px-3 py-3 text-sm text-white outline-none placeholder:text-gray-500 focus:border-[#0070f3]" />
        <textarea required placeholder="Body" value={form.body} onChange={(e) => update('body', e.target.value)} className="min-h-36 w-full rounded-md border border-white/10 bg-black/30 px-3 py-3 text-sm text-white outline-none placeholder:text-gray-500 focus:border-[#0070f3]" />
        <ImageControl imageUrl={form.image_url} selectedImageFile={selectedImageFile} onImageFileChange={onImageFileChange} />
        <Input placeholder="Image URL" value={form.image_url} onChange={(e) => update('image_url', e.target.value)} className="border-white/10 bg-black/30 text-white" />
        <Input type="number" placeholder="Order" value={form.order_index} onChange={(e) => update('order_index', e.target.value)} className="border-white/10 bg-black/30 text-white" />
        <div className="grid gap-2 sm:grid-cols-3">
          <CheckboxField label="Active" checked={form.active} onChange={(value) => update('active', value)} />
          <CheckboxField label="Featured" checked={form.featured} onChange={(value) => update('featured', value)} />
          <CheckboxField label="Published" checked={form.published} onChange={(value) => update('published', value)} />
        </div>
        <Button onClick={onSave} disabled={saving} className="w-full bg-[#0070f3] text-white hover:bg-[#328bf6]">
          {saving ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving</> : <><Save className="mr-2 h-4 w-4" /> Save</>}
        </Button>
      </div>
    </aside>
  );
}
