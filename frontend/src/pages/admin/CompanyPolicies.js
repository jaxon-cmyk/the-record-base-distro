import { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, CheckCircle2, FileText, Loader2, Plus, Save, Search, ShieldCheck, Users } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { buildPublicSiteUrl } from '../../lib/backendUrl';
import { useAuth } from '../../contexts/AuthContext';
import { adminPanelRoles, userCanAccessAdminRoles } from '../../components/ProtectedRoute';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select';

const emptyForm = {
  title: '', category: '', summary: '', body: '', requires_acknowledgment: false, public_legal_slug: '', effective_date: '',
};

const formFromPolicy = (policy) => policy ? {
  title: policy.title || '', category: policy.category || '', summary: policy.summary || '', body: policy.body || '',
  requires_acknowledgment: Boolean(policy.requires_acknowledgment), public_legal_slug: policy.public_legal_slug || '', effective_date: policy.effective_date || '',
} : { ...emptyForm };

export default function AdminCompanyPolicies() {
  const { user } = useAuth();
  const canEdit = userCanAccessAdminRoles(user, adminPanelRoles.legal);
  const [policies, setPolicies] = useState([]);
  const [categories, setCategories] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [acknowledging, setAcknowledging] = useState(false);
  const [ackSummary, setAckSummary] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadPolicies = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [{ data }, categoryResponse] = await Promise.all([
        adminAPI.getCompanyPolicies(),
        adminAPI.getCompanyPolicyCategories(),
      ]);
      const nextPolicies = Array.isArray(data) ? data : [];
      setPolicies(nextPolicies);
      setCategories(Array.isArray(categoryResponse.data) ? categoryResponse.data : []);
      setSelectedId((current) => current && nextPolicies.some((policy) => policy.id === current) ? current : nextPolicies[0]?.id || null);
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to load company policies.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadPolicies(); }, [loadPolicies]);

  const visiblePolicies = useMemo(() => {
    const query = search.trim().toLowerCase();
    return policies.filter((policy) => {
      if (category !== 'all' && policy.category !== category) return false;
      if (!query) return true;
      return [policy.title, policy.category, policy.summary, policy.body]
        .filter(Boolean).some((value) => String(value).toLowerCase().includes(query));
    });
  }, [category, policies, search]);

  const selectedPolicy = policies.find((policy) => policy.id === selectedId) || null;
  const readerPolicy = selectedPolicy?.has_unpublished_changes && !editing
    ? { ...selectedPolicy, ...(selectedPolicy.published_content || {}), status: 'published' }
    : selectedPolicy;

  useEffect(() => {
    if (!editing) setForm(formFromPolicy(selectedPolicy));
  }, [editing, selectedPolicy]);

  const updateField = (field, value) => setForm((current) => ({ ...current, [field]: value }));

  const selectPolicy = (policy) => {
    setSelectedId(policy.id);
    setEditing(false);
    setSuccess('');
    setAckSummary(null);
  };

  const startNew = () => {
    setSelectedId(null);
    setEditing(true);
    setForm({ ...emptyForm, category: categories[0] || '' });
    setSuccess('');
    setError('');
  };

  const savePolicy = async () => {
    setSaving(true); setError(''); setSuccess('');
    try {
      const payload = {
        ...form,
        title: form.title.trim(), category: form.category, summary: form.summary.trim() || null,
        body: form.body.trim() || null, public_legal_slug: form.public_legal_slug.trim() || null,
        effective_date: form.effective_date.trim() || null,
      };
      const response = selectedId
        ? await adminAPI.updateCompanyPolicy(selectedId, payload)
        : await adminAPI.createCompanyPolicy(payload);
      setSelectedId(response.data.id);
      setEditing(false);
      setSuccess('Draft saved. Publish it when the policy is ready for staff.');
      await loadPolicies();
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to save this policy.');
    } finally { setSaving(false); }
  };

  const publishPolicy = async () => {
    if (!selectedPolicy || !window.confirm('Publish this policy version for all staff?')) return;
    setSaving(true); setError(''); setSuccess('');
    try {
      await adminAPI.publishCompanyPolicy(selectedPolicy.id);
      setSuccess('Policy published.');
      await loadPolicies();
    } catch (err) { setError(err.response?.data?.detail || 'Unable to publish this policy.'); }
    finally { setSaving(false); }
  };

  const archivePolicy = async () => {
    if (!selectedPolicy || !window.confirm('Archive this policy? It will no longer appear to staff.')) return;
    setSaving(true); setError(''); setSuccess('');
    try {
      await adminAPI.archiveCompanyPolicy(selectedPolicy.id);
      setSuccess('Policy archived.');
      await loadPolicies();
    } catch (err) { setError(err.response?.data?.detail || 'Unable to archive this policy.'); }
    finally { setSaving(false); }
  };

  const acknowledge = async () => {
    if (!readerPolicy || !readerPolicy.requires_acknowledgment) return;
    setAcknowledging(true); setError(''); setSuccess('');
    try {
      await adminAPI.acknowledgeCompanyPolicy(readerPolicy.id, readerPolicy.version);
      setSuccess('Your acknowledgment was recorded.');
    } catch (err) { setError(err.response?.data?.detail || 'Unable to record acknowledgment.'); }
    finally { setAcknowledging(false); }
  };

  const loadAcknowledgments = async () => {
    if (!selectedPolicy) return;
    try {
      const { data } = await adminAPI.getCompanyPolicyAcknowledgments(selectedPolicy.slug);
      setAckSummary(data);
    } catch (err) { setError(err.response?.data?.detail || 'Unable to load acknowledgment status.'); }
  };

  return (
    <Layout>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-cyan-500/15"><ShieldCheck className="h-6 w-6 text-cyan-300" /></div>
            <div><h1 className="font-unbounded text-2xl font-bold text-white">Company Policies</h1><p className="text-sm text-gray-400">Internal policies, operating standards, and staff acknowledgments.</p></div>
          </div>
          {canEdit && <Button onClick={startNew} className="bg-[#0070f3] text-white hover:bg-[#328bf6]"><Plus className="mr-2 h-4 w-4" />New Policy</Button>}
        </div>

        {(error || success) && <div className={`mb-6 rounded-xl border p-4 text-sm ${error ? 'border-red-500/30 bg-red-500/10 text-red-200' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'}`}>{error || success}</div>}

        <div className="mb-6 grid gap-3 md:grid-cols-[1fr_260px]">
          <div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search policies..." className="bg-surface pl-10 text-white" /></div>
          <Select value={category} onValueChange={setCategory}><SelectTrigger className="bg-surface text-white"><SelectValue placeholder="All categories" /></SelectTrigger><SelectContent><SelectItem value="all">All categories</SelectItem>{categories.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent></Select>
        </div>

        <div className="grid gap-6 xl:grid-cols-[340px_1fr]">
          <section className="rounded-3xl border border-white/10 bg-surface p-4">
            <div className="mb-4 flex items-center justify-between"><div><h2 className="font-unbounded text-lg text-white">Policy catalog</h2><p className="text-xs text-gray-500">{visiblePolicies.length} visible policies</p></div><FileText className="h-5 w-5 text-gray-500" /></div>
            {loading ? <div className="flex justify-center py-16"><Loader2 className="h-7 w-7 animate-spin text-[#0070f3]" /></div> : visiblePolicies.length === 0 ? <p className="py-12 text-center text-sm text-gray-500">No policies have been added yet.</p> : <div className="space-y-2">{visiblePolicies.map((policy) => <button key={policy.id} type="button" onClick={() => selectPolicy(policy)} className={`w-full rounded-2xl border p-4 text-left transition-colors ${policy.id === selectedId ? 'border-cyan-400/40 bg-cyan-400/10' : 'border-white/10 bg-black/20 hover:border-white/20'}`}><div className="flex items-start justify-between gap-3"><div><p className="font-medium text-white">{policy.title}</p><p className="mt-1 text-xs text-gray-500">{policy.category}</p></div><span className={`rounded-full px-2 py-1 text-[10px] uppercase tracking-wide ${policy.status === 'published' ? 'bg-emerald-500/15 text-emerald-200' : policy.status === 'archived' ? 'bg-gray-500/15 text-gray-400' : 'bg-amber-500/15 text-amber-200'}`}>{policy.status}</span></div><p className="mt-3 text-xs text-gray-400">{policy.has_unpublished_changes ? `Published v${policy.published_version}; draft ready` : policy.version ? `Version ${policy.version}` : 'Not published'}</p></button>)}</div>}
          </section>

          <section className="rounded-3xl border border-white/10 bg-surface p-6">
            {!selectedPolicy && !editing ? <div className="flex min-h-[420px] flex-col items-center justify-center text-center"><ShieldCheck className="mb-4 h-12 w-12 text-cyan-300/60" /><h2 className="text-xl font-semibold text-white">Your company handbook</h2><p className="mt-2 max-w-md text-sm text-gray-400">Published policies will appear here for staff. Editors can create the first policy using the button above.</p></div> : editing ? <div><div className="mb-6 flex items-center justify-between"><div><h2 className="font-unbounded text-lg text-white">{selectedPolicy ? 'Edit policy draft' : 'New company policy'}</h2><p className="text-sm text-gray-400">Draft changes stay private until published.</p></div><Button variant="ghost" onClick={() => setEditing(false)} className="text-gray-300">Cancel</Button></div><div className="space-y-4"><div><Label className="text-gray-300">Title</Label><Input value={form.title} onChange={(event) => updateField('title', event.target.value)} className="mt-1 bg-surface-elevated text-white" /></div><div className="grid gap-4 md:grid-cols-2"><div><Label className="text-gray-300">Category</Label><Select value={form.category} onValueChange={(value) => updateField('category', value)}><SelectTrigger className="mt-1 bg-surface-elevated text-white"><SelectValue placeholder="Choose a category" /></SelectTrigger><SelectContent>{categories.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent></Select></div><div><Label className="text-gray-300">Effective date</Label><Input value={form.effective_date} onChange={(event) => updateField('effective_date', event.target.value)} placeholder="2026-08-08" className="mt-1 bg-surface-elevated text-white" /></div></div><div><Label className="text-gray-300">Summary</Label><Textarea value={form.summary} onChange={(event) => updateField('summary', event.target.value)} rows={3} className="mt-1 resize-none bg-surface-elevated text-white" /></div><div><Label className="text-gray-300">Policy text</Label><Textarea value={form.body} onChange={(event) => updateField('body', event.target.value)} rows={15} className="mt-1 bg-surface-elevated text-white" /></div><div><Label className="text-gray-300">Related public Legal slug (optional)</Label><Input value={form.public_legal_slug} onChange={(event) => updateField('public_legal_slug', event.target.value)} placeholder="privacy, terms, community..." className="mt-1 bg-surface-elevated text-white" /></div><label className="flex items-center gap-3 text-sm text-gray-300"><input type="checkbox" checked={form.requires_acknowledgment} onChange={(event) => updateField('requires_acknowledgment', event.target.checked)} className="h-4 w-4 accent-[#0070f3]" />Require staff acknowledgment for the published version</label><Button onClick={savePolicy} disabled={saving || !form.title || !form.category} className="w-full bg-[#0070f3] text-white hover:bg-[#328bf6]"><Save className="mr-2 h-4 w-4" />{saving ? 'Saving...' : 'Save Draft'}</Button></div></div> : <div><div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between"><div><div className="mb-2 flex items-center gap-2"><span className="rounded-full bg-cyan-500/15 px-2 py-1 text-xs text-cyan-200">{readerPolicy.category}</span><span className="text-xs text-gray-500">Version {readerPolicy.version}</span></div><h2 className="font-unbounded text-2xl text-white">{readerPolicy.title}</h2>{readerPolicy.summary && <p className="mt-3 text-gray-300">{readerPolicy.summary}</p>}<p className="mt-2 text-xs text-gray-500">{readerPolicy.effective_date ? `Effective ${readerPolicy.effective_date}` : 'Effective date not set'}{readerPolicy.published_at ? ` · Published ${new Date(readerPolicy.published_at).toLocaleDateString()}` : ''}</p></div><div className="flex flex-wrap gap-2">{canEdit && <><Button variant="outline" onClick={() => setEditing(true)} className="border-white/10 text-white hover:bg-white/5"><FileText className="mr-2 h-4 w-4" />Edit Draft</Button>{selectedPolicy.status !== 'archived' && <Button variant="outline" onClick={archivePolicy} className="border-red-500/30 text-red-200 hover:bg-red-500/10"><Archive className="mr-2 h-4 w-4" />Archive</Button>}</>}{readerPolicy.requires_acknowledgment && <Button onClick={acknowledge} disabled={acknowledging} className="bg-emerald-600 text-white hover:bg-emerald-500"><CheckCircle2 className="mr-2 h-4 w-4" />{acknowledging ? 'Recording...' : 'I acknowledge'}</Button>}</div></div><article className="whitespace-pre-wrap rounded-2xl border border-white/10 bg-black/20 p-6 text-sm leading-7 text-gray-200">{readerPolicy.body || 'Policy text has not been added yet.'}</article>{readerPolicy.public_legal_slug && <a href={buildPublicSiteUrl(`/${readerPolicy.public_legal_slug}`)} target="_blank" rel="noreferrer" className="mt-4 inline-block text-sm text-cyan-300 hover:text-cyan-200">View related public Legal page →</a>}{canEdit && <div className="mt-6 flex flex-wrap gap-3">{selectedPolicy.status === 'draft' && <Button onClick={publishPolicy} disabled={saving} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">Publish Version</Button>}<Button variant="outline" onClick={loadAcknowledgments} className="border-white/10 text-white hover:bg-white/5"><Users className="mr-2 h-4 w-4" />Acknowledgment Status</Button></div>}{ackSummary && <div className="mt-4 rounded-2xl border border-white/10 bg-black/20 p-4 text-sm text-gray-300"><p className="font-medium text-white">Outstanding acknowledgments: {ackSummary.total_outstanding || 0}</p>{(ackSummary.policies || []).map((row) => <p key={row.policy.slug} className="mt-2 text-xs text-gray-400">{row.policy.title}: {row.outstanding_count} staff member(s) remaining</p>)}</div>}</div>}
          </section>
        </div>
      </div>
    </Layout>
  );
}
