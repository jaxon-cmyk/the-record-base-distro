import { useEffect, useMemo, useState } from 'react';
import { Archive, CheckCircle2, Download, FileText, Loader2, Send, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select';

const emptyForm = {
  title: '', category: '', purpose: '', body: '', placeholders: '', legal_review_required: true,
};

const formFromDocument = (document) => document ? {
  title: document.title || '',
  category: document.category || '',
  purpose: document.purpose || '',
  body: document.body || '',
  placeholders: (document.placeholders || []).join(', '),
  legal_review_required: Boolean(document.legal_review_required),
} : { ...emptyForm };

const statusLabel = (value) => String(value || '').replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());

export default function AdminBoardroomDocuments() {
  const { user } = useAuth();
  const [documents, setDocuments] = useState([]);
  const [categories, setCategories] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [reviewNotes, setReviewNotes] = useState('');

  const canReview = ['owner', 'coo', 'cao', 'admin'].includes(String(user?.role || '').toLowerCase());
  const selectedDocument = documents.find((document) => document.id === selectedId) || null;

  const loadDocuments = async (selectFirst = false) => {
    setLoading(true);
    setError('');
    try {
      const [{ data: categoryData }, { data }] = await Promise.all([
        adminAPI.getBoardroomDocumentCategories(),
        adminAPI.getBoardroomDocuments(),
      ]);
      setCategories(Array.isArray(categoryData) ? categoryData : []);
      setDocuments(Array.isArray(data) ? data : []);
      if (selectFirst && data?.length) {
        setSelectedId(data[0].id);
        setForm(formFromDocument(data[0]));
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to load Boardroom documents.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadDocuments(true); }, []);

  const visibleDocuments = useMemo(() => documents.filter((document) => (
    (categoryFilter === 'all' || document.category === categoryFilter)
    && (statusFilter === 'all' || document.status === statusFilter)
  )), [categoryFilter, documents, statusFilter]);

  const selectDocument = (document) => {
    setSelectedId(document.id);
    setForm(formFromDocument(document));
    setEditing(false);
    setReviewNotes(document.legal_review_notes || '');
    setError('');
    setSuccess('');
  };

  const updateField = (field, value) => setForm((current) => ({ ...current, [field]: value }));

  const saveDocument = async () => {
    setSaving(true);
    setError('');
    setSuccess('');
    const payload = {
      title: form.title,
      category: form.category,
      purpose: form.purpose,
      body: form.body,
      placeholders: form.placeholders.split(',').map((value) => value.trim()).filter(Boolean),
      legal_review_required: form.legal_review_required,
    };
    try {
      const response = selectedId
        ? await adminAPI.updateBoardroomDocument(selectedId, payload)
        : await adminAPI.createBoardroomDocument(payload);
      const saved = response.data;
      setSelectedId(saved.id);
      setEditing(false);
      setSuccess('Draft saved. Submit it for review when ready.');
      await loadDocuments(false);
      setForm(formFromDocument(saved));
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to save this document draft.');
    } finally {
      setSaving(false);
    }
  };

  const runAction = async (action, message) => {
    if (!selectedDocument) return;
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await action(selectedDocument.id);
      setSuccess(message);
      await loadDocuments(false);
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to update this document.');
    } finally {
      setSaving(false);
    }
  };

  const submitReview = () => runAction(adminAPI.submitBoardroomDocumentForReview, 'Document submitted for review.');
  const publish = () => runAction(adminAPI.publishBoardroomDocument, 'Document published.');
  const archive = () => runAction(adminAPI.archiveBoardroomDocument, 'Document archived.');

  const submitLegalReview = async (status) => {
    if (!selectedDocument) return;
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await adminAPI.reviewBoardroomDocument(selectedDocument.id, { status, notes: reviewNotes });
      setSuccess(status === 'reviewed' ? 'Legal review marked complete.' : 'Changes requested.');
      await loadDocuments(false);
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to save legal review.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Layout>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="mb-2 text-xs uppercase tracking-[0.25em] text-cyan-300">Boardroom</p>
            <h1 className="font-unbounded text-3xl font-bold text-white">Staff &amp; Policy Documents</h1>
            <p className="mt-2 max-w-3xl text-sm text-gray-400">Official operational templates for onboarding, approvals, incidents, policy notices, security, and staff administration.</p>
          </div>
          <Link to="/admin/boardroom" className="text-sm text-blue-300 hover:text-blue-200">← Back to Boardroom overview</Link>
        </div>

        {error && <div className="mb-5 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">{error}</div>}
        {success && <div className="mb-5 rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">{success}</div>}

        {loading ? <div className="flex justify-center py-24"><Loader2 className="h-8 w-8 animate-spin text-blue-400" /></div> : (
          <div className="grid gap-6 lg:grid-cols-[330px_1fr]">
            <aside className="rounded-2xl border border-white/10 bg-surface p-4">
              <div className="mb-4 flex items-center justify-between"><h2 className="font-semibold text-white">Templates</h2><Button size="sm" onClick={() => { setSelectedId(null); setForm({ ...emptyForm, category: categories[0] || '' }); setEditing(true); }}>New</Button></div>
              <div className="mb-4 grid gap-2">
                <Select value={categoryFilter} onValueChange={setCategoryFilter}><SelectTrigger className="border-white/10 bg-black/20 text-white"><SelectValue placeholder="All categories" /></SelectTrigger><SelectContent><SelectItem value="all">All categories</SelectItem>{categories.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent></Select>
                <Select value={statusFilter} onValueChange={setStatusFilter}><SelectTrigger className="border-white/10 bg-black/20 text-white"><SelectValue placeholder="All statuses" /></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem>{['draft', 'review', 'published', 'archived'].map((item) => <SelectItem key={item} value={item}>{statusLabel(item)}</SelectItem>)}</SelectContent></Select>
              </div>
              <div className="space-y-2">{visibleDocuments.map((document) => <button type="button" key={document.id} onClick={() => selectDocument(document)} className={`w-full rounded-xl border p-3 text-left transition ${selectedId === document.id ? 'border-blue-400/50 bg-blue-500/10' : 'border-white/10 bg-black/10 hover:bg-white/[0.04]'}`}><p className="text-sm font-medium text-white">{document.title}</p><p className="mt-1 text-xs text-gray-500">{document.category} · {statusLabel(document.status)}</p>{document.legal_review_required && <p className="mt-1 text-[11px] text-amber-300">Legal review: {statusLabel(document.legal_review_status)}</p>}</button>)}</div>
            </aside>

            <main className="rounded-2xl border border-white/10 bg-surface p-6">
              {!selectedDocument && !editing ? <div className="flex min-h-[520px] flex-col items-center justify-center text-center"><FileText className="mb-4 h-12 w-12 text-cyan-300/60" /><h2 className="text-xl font-semibold text-white">No document selected</h2><p className="mt-2 max-w-md text-sm text-gray-400">Choose a template or create a new Boardroom document draft.</p></div> : editing ? (
                <div>
                  <div className="mb-6 flex items-center justify-between"><div><h2 className="font-unbounded text-xl text-white">{selectedDocument ? 'Edit document draft' : 'New document template'}</h2><p className="mt-1 text-sm text-gray-400">Legal-facing templates require review before publication.</p></div><Button variant="ghost" onClick={() => { setEditing(false); if (selectedDocument) setForm(formFromDocument(selectedDocument)); }} className="text-gray-300">Cancel</Button></div>
                  <div className="space-y-4"><div><Label className="text-gray-300">Title</Label><Input value={form.title} onChange={(event) => updateField('title', event.target.value)} className="mt-1 border-white/10 bg-black/20 text-white" /></div><div><Label className="text-gray-300">Category</Label><Select value={form.category} onValueChange={(value) => updateField('category', value)}><SelectTrigger className="mt-1 border-white/10 bg-black/20 text-white"><SelectValue placeholder="Choose a category" /></SelectTrigger><SelectContent>{categories.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent></Select></div><div><Label className="text-gray-300">Purpose</Label><Input value={form.purpose} onChange={(event) => updateField('purpose', event.target.value)} className="mt-1 border-white/10 bg-black/20 text-white" /></div><div><Label className="text-gray-300">Placeholders</Label><Input value={form.placeholders} onChange={(event) => updateField('placeholders', event.target.value)} placeholder="date, staff_name, role_title" className="mt-1 border-white/10 bg-black/20 text-white" /><p className="mt-1 text-xs text-gray-500">Use matching tokens like [[date]] in the document body.</p></div><label className="flex items-center gap-3 text-sm text-gray-300"><input type="checkbox" checked={form.legal_review_required} onChange={(event) => updateField('legal_review_required', event.target.checked)} className="h-4 w-4 accent-blue-500" />Require legal review before publishing</label><div><Label className="text-gray-300">Template body</Label><Textarea value={form.body} onChange={(event) => updateField('body', event.target.value)} rows={24} className="mt-1 border-white/10 bg-black/20 font-mono text-sm text-white" /></div><Button onClick={saveDocument} disabled={saving || !form.title || !form.category || !form.body} className="w-full bg-blue-600 text-white hover:bg-blue-500">{saving ? 'Saving...' : 'Save Draft'}</Button></div>
                </div>
              ) : (
                <div>
                  <div className="mb-6 flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between"><div><div className="mb-2 flex flex-wrap items-center gap-2"><span className="rounded-full bg-cyan-500/15 px-2 py-1 text-xs text-cyan-200">{selectedDocument.category}</span><span className="text-xs text-gray-500">{statusLabel(selectedDocument.status)} · v{selectedDocument.version}</span></div><h2 className="font-unbounded text-2xl text-white">{selectedDocument.title}</h2><p className="mt-2 text-sm text-gray-400">{selectedDocument.purpose}</p></div><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => setEditing(true)} className="border-white/10 text-white">Edit Draft</Button>{selectedDocument.status !== 'archived' && <Button variant="outline" onClick={archive} disabled={saving} className="border-red-500/30 text-red-200"><Archive className="mr-2 h-4 w-4" />Archive</Button>}</div></div>
                  {selectedDocument.legal_review_required && <div className={`mb-5 rounded-xl border p-4 text-sm ${selectedDocument.legal_review_status === 'reviewed' ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-100' : 'border-amber-500/20 bg-amber-500/10 text-amber-100'}`}><div className="flex items-center gap-2 font-medium"><ShieldCheck className="h-4 w-4" />Legal review: {statusLabel(selectedDocument.legal_review_status)}</div>{selectedDocument.legal_review_notes && <p className="mt-2 text-xs opacity-80">{selectedDocument.legal_review_notes}</p>}</div>}
                  <div className="mb-5 flex flex-wrap gap-2">{selectedDocument.status === 'draft' && <Button onClick={submitReview} disabled={saving} className="bg-blue-600 text-white"><Send className="mr-2 h-4 w-4" />Submit for Review</Button>}{canReview && selectedDocument.status === 'review' && <><Button onClick={publish} disabled={saving} className="bg-emerald-600 text-white"><CheckCircle2 className="mr-2 h-4 w-4" />Publish</Button><Button onClick={() => submitLegalReview('reviewed')} disabled={saving || !selectedDocument.legal_review_required} variant="outline" className="border-emerald-500/30 text-emerald-200">Mark Legal Review Complete</Button><Button onClick={() => submitLegalReview('needs_changes')} disabled={saving} variant="outline" className="border-amber-500/30 text-amber-200">Request Changes</Button></>}{selectedDocument.status === 'published' && <><a href={adminAPI.downloadBoardroomDocumentUrl(selectedDocument.id, 'pdf')} className="inline-flex items-center justify-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500"><Download className="h-4 w-4" />Download PDF</a><a href={adminAPI.downloadBoardroomDocumentUrl(selectedDocument.id, 'docx')} className="inline-flex items-center justify-center gap-2 rounded-md border border-white/10 px-4 py-2 text-sm font-medium text-white hover:bg-white/10"><Download className="h-4 w-4" />Download DOCX</a></>}</div>
                  {canReview && selectedDocument.status === 'review' && <div className="mb-5"><Label className="text-xs uppercase tracking-[0.16em] text-gray-500">Review notes</Label><Textarea value={reviewNotes} onChange={(event) => setReviewNotes(event.target.value)} placeholder="Record review notes or requested changes" rows={3} className="mt-2 border-white/10 bg-black/20 text-white" /></div>}
                  <div className="rounded-xl border border-white/10 bg-black/20 p-6"><pre className="whitespace-pre-wrap font-sans text-sm leading-7 text-gray-200">{selectedDocument.body}</pre></div>
                  <div className="mt-5 rounded-xl border border-white/10 bg-black/10 p-4"><p className="mb-2 text-xs uppercase tracking-[0.16em] text-gray-500">Placeholder reference</p><div className="flex flex-wrap gap-2">{(selectedDocument.placeholders || []).map((placeholder) => <code key={placeholder} className="rounded bg-white/10 px-2 py-1 text-xs text-cyan-200">[[{placeholder}]]</code>)}</div></div>
                </div>
              )}
            </main>
          </div>
        )}
      </div>
    </Layout>
  );
}
