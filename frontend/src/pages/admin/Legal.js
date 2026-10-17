import { useCallback, useEffect, useMemo, useState } from 'react';
import { ExternalLink, FileText, Loader2, Plus, Save, Trash2 } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { buildPublicSiteUrl } from '../../lib/backendUrl';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';

const pageMeta = {
  privacy: { label: 'Privacy Policy', path: '/privacy' },
  terms: { label: 'Terms of Service', path: '/terms' },
  copyright: { label: 'Copyright Policy', path: '/copyright-policy' },
  dmca: { label: 'DMCA Policy', path: '/dmca' },
  community: { label: 'Community Guidelines', path: '/community-guidelines' },
  'verification-policy': { label: 'Verification Policy', path: '/verification-policy' },
  'sponsored-content': { label: 'Sponsored Content Policy', path: '/sponsored-content-policy' },
  trust: { label: 'Trust & Safety', path: '/trust' },
};

const emptySection = { title: '', body: '' };

const createFormFromPage = (page) => ({
  eyebrow: page?.eyebrow || '',
  title: page?.title || '',
  subtitle: page?.subtitle || '',
  last_updated: page?.last_updated || '',
  intro: page?.intro || '',
  badge_text: page?.badge_text || '',
  callout_title: page?.callout_title || '',
  callout_body: page?.callout_body || '',
  callout_tone: page?.callout_tone || 'info',
  sections: Array.isArray(page?.sections) && page.sections.length > 0
    ? page.sections.map((section) => ({
        title: section?.title || '',
        body: section?.body || '',
      }))
    : [{ ...emptySection }],
});

export default function AdminLegal() {
  const [pages, setPages] = useState([]);
  const [selectedSlug, setSelectedSlug] = useState('privacy');
  const [form, setForm] = useState(createFormFromPage(pageMeta.privacy));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [agreementDraft, setAgreementDraft] = useState(null);
  const [draftLoading, setDraftLoading] = useState(false);
  const [draftError, setDraftError] = useState('');

  const loadPages = useCallback(async () => {
    try {
      const { data } = await adminAPI.getLegalPages();
      const nextPages = Array.isArray(data) ? data : [];
      setPages(nextPages);
      if (nextPages.length) {
        setSelectedSlug((current) => (nextPages.some((page) => page.slug === current) ? current : nextPages[0].slug));
      }
    } catch (err) {
      console.error('Failed to load legal pages:', err);
      setError(err.response?.data?.detail || 'Unable to load legal pages.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPages();
  }, [loadPages]);

  const currentPage = useMemo(() => {
    return pages.find((page) => page.slug === selectedSlug) || null;
  }, [pages, selectedSlug]);

  useEffect(() => {
    setForm(createFormFromPage(currentPage || pageMeta[selectedSlug]));
  }, [currentPage, selectedSlug]);

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const updateSection = (index, field, value) => {
    setForm((current) => {
      const sections = current.sections.map((section, sectionIndex) => (
        sectionIndex === index ? { ...section, [field]: value } : section
      ));
      return { ...current, sections };
    });
  };

  const addSection = () => {
    setForm((current) => ({
      ...current,
      sections: [...current.sections, { ...emptySection }],
    }));
  };

  const removeSection = (index) => {
    setForm((current) => {
      const sections = current.sections.filter((_, sectionIndex) => sectionIndex !== index);
      return {
        ...current,
        sections: sections.length > 0 ? sections : [{ ...emptySection }],
      };
    });
  };

  const handleSave = async () => {
    setError('');
    setSuccess('');
    setSaving(true);
    try {
      const payload = {
        eyebrow: form.eyebrow.trim(),
        title: form.title.trim(),
        subtitle: form.subtitle.trim() || null,
        last_updated: form.last_updated.trim() || null,
        intro: form.intro.trim() || null,
        badge_text: form.badge_text.trim() || null,
        callout_title: form.callout_title.trim() || null,
        callout_body: form.callout_body.trim() || null,
        callout_tone: form.callout_tone,
        sections: form.sections
          .map((section) => ({
            title: section.title.trim(),
            body: section.body.trim(),
          }))
          .filter((section) => section.title || section.body),
      };

      const { data } = await adminAPI.updateLegalPage(selectedSlug, payload);
      setPages((current) => current.map((page) => (page.slug === selectedSlug ? data : page)));
      setSuccess(
        data?.requires_reacceptance
          ? `Updated ${pageMeta[selectedSlug]?.label || 'legal page'}. Users will be required to re-accept the latest agreement.`
          : `Updated ${pageMeta[selectedSlug]?.label || 'legal page'}.`,
      );
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to save legal page.');
    } finally {
      setSaving(false);
    }
  };

  const loadAgreementDraft = async () => {
    setDraftError('');
    setDraftLoading(true);
    try {
      const { data } = await adminAPI.getMasterAgreementV101Draft();
      setAgreementDraft(data);
    } catch (err) {
      setDraftError(err.response?.data?.detail || 'Unable to load the agreement draft.');
    } finally {
      setDraftLoading(false);
    }
  };

  const previewPath = buildPublicSiteUrl(pageMeta[selectedSlug]?.path || '/privacy');

  return (
    <Layout>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0070f3]/15">
              <FileText className="h-5 w-5 text-[#66a8ff]" />
            </div>
            <div>
              <h1 className="font-unbounded text-2xl font-bold text-white">Legal Pages</h1>
              <p className="text-sm text-gray-400">Edit the public policy pages directly from the dashboard.</p>
            </div>
          </div>
          <a href={previewPath} target="_blank" rel="noreferrer" className="inline-flex">
            <Button type="button" variant="outline" className="border-white/10 text-white hover:bg-white/5">
              <ExternalLink className="mr-2 h-4 w-4" />
              Preview Page
            </Button>
          </a>
        </div>

        {(error || success) && (
          <div className={`mb-6 rounded-xl border p-4 text-sm ${error ? 'border-red-500/40 bg-red-500/10 text-red-200' : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'}`}>
            {error || success}
          </div>
        )}

        <section className="mb-6 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="font-semibold text-white">Master Agreement 10.1 — internal draft</h2>
              <p className="mt-2 text-sm leading-6 text-amber-100">
                Read-only review copy. It is not published, effective, or available for customer acceptance.
                Legal and operational review are required before a separate rollout.
              </p>
            </div>
            <Button type="button" variant="outline" onClick={loadAgreementDraft} disabled={draftLoading} className="border-amber-500/30 text-white hover:bg-white/5">
              {draftLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {agreementDraft ? 'Refresh draft' : 'View full draft'}
            </Button>
          </div>
          {draftError && <p role="alert" className="mt-3 text-sm text-red-300">{draftError}</p>}
          {agreementDraft && (
            <div className="mt-4">
              <p className="break-all text-xs text-gray-400">Draft content SHA-256: {agreementDraft.sha256}. This identifies this preview, not customer consent.</p>
              <pre className="mt-3 max-h-[70vh] overflow-auto whitespace-pre-wrap break-words rounded-xl border border-white/10 bg-black/40 p-5 font-sans text-sm leading-7 text-gray-200">{agreementDraft.content_markdown}</pre>
            </div>
          )}
        </section>

        <div className="grid gap-6 xl:grid-cols-[0.9fr_1.1fr]">
          <section className="rounded-3xl border border-white/10 bg-surface p-6">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h2 className="font-unbounded text-lg text-white">Policies</h2>
                <p className="text-sm text-gray-400">Select a policy to edit its live copy.</p>
              </div>
              <span className="text-xs text-gray-500">{Object.keys(pageMeta).length} pages</span>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="h-8 w-8 animate-spin text-[#0070f3]" />
              </div>
            ) : (
              <div className="space-y-3">
                {Object.entries(pageMeta).map(([slug, meta]) => {
                  const page = pages.find((entry) => entry.slug === slug);
                  const active = slug === selectedSlug;
                  return (
                    <button
                      key={slug}
                      type="button"
                      onClick={() => setSelectedSlug(slug)}
                      className={`w-full rounded-2xl border p-4 text-left transition-colors ${
                        active ? 'border-[#0070f3]/40 bg-[#0070f3]/10' : 'border-white/10 bg-black/20 hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-medium text-white">{meta.label}</p>
                          <p className="mt-1 text-xs text-gray-500">{meta.path}</p>
                        </div>
                        {page?.last_updated && (
                          <span className="rounded-full bg-white/5 px-2 py-1 text-[11px] text-gray-300">
                            {page.last_updated}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <section className="rounded-3xl border border-white/10 bg-surface p-6">
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h2 className="font-unbounded text-lg text-white">
                  Edit {pageMeta[selectedSlug]?.label || 'Policy'}
                </h2>
                <p className="text-sm text-gray-400">Changes publish immediately after you save.</p>
              </div>
              <span className="text-xs text-gray-500">{previewPath}</span>
            </div>

            <div className="space-y-4">
              <div>
                <Label className="text-gray-300">Eyebrow</Label>
                <Input value={form.eyebrow} onChange={(event) => updateField('eyebrow', event.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" />
              </div>
              <div>
                <Label className="text-gray-300">Title</Label>
                <Input value={form.title} onChange={(event) => updateField('title', event.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" />
              </div>
              <div>
                <Label className="text-gray-300">Subtitle</Label>
                <Input value={form.subtitle} onChange={(event) => updateField('subtitle', event.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" />
              </div>
              <div>
                <Label className="text-gray-300">Last Updated</Label>
                <Input value={form.last_updated} onChange={(event) => updateField('last_updated', event.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" />
              </div>
              <div>
                <Label className="text-gray-300">Intro</Label>
                <Textarea value={form.intro} onChange={(event) => updateField('intro', event.target.value)} rows={4} className="mt-1 bg-surface-elevated border-white/10 text-white resize-none" />
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <Label className="text-gray-300">Badge Text</Label>
                  <Input value={form.badge_text} onChange={(event) => updateField('badge_text', event.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" />
                </div>
                <div>
                  <Label className="text-gray-300">Callout Tone</Label>
                  <Select value={form.callout_tone} onValueChange={(value) => updateField('callout_tone', value)}>
                    <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white">
                      <SelectValue placeholder="Choose tone" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="info">Info</SelectItem>
                      <SelectItem value="success">Success</SelectItem>
                      <SelectItem value="warning">Warning</SelectItem>
                      <SelectItem value="critical">Critical</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div>
                <Label className="text-gray-300">Callout Title</Label>
                <Input value={form.callout_title} onChange={(event) => updateField('callout_title', event.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" />
              </div>
              <div>
                <Label className="text-gray-300">Callout Body</Label>
                <Textarea value={form.callout_body} onChange={(event) => updateField('callout_body', event.target.value)} rows={4} className="mt-1 bg-surface-elevated border-white/10 text-white resize-none" />
              </div>

              <div className="pt-2">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-white">Sections</p>
                    <p className="text-xs text-gray-400">These are the individual policy blocks shown on the public page.</p>
                  </div>
                  <Button type="button" variant="outline" onClick={addSection} className="border-white/10 text-white hover:bg-white/5">
                    <Plus className="mr-2 h-4 w-4" />
                    Add Section
                  </Button>
                </div>
                <div className="space-y-4">
                  {form.sections.map((section, index) => (
                    <div key={`section-${index}`} className="rounded-2xl border border-white/10 bg-black/20 p-4">
                      <div className="mb-3 flex items-center justify-between">
                        <p className="text-sm font-medium text-white">Section {index + 1}</p>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => removeSection(index)}
                          className="text-red-300 hover:bg-red-500/10 hover:text-red-200"
                        >
                          <Trash2 className="mr-2 h-4 w-4" />
                          Remove
                        </Button>
                      </div>
                      <div className="space-y-3">
                        <div>
                          <Label className="text-gray-300">Section Title</Label>
                          <Input value={section.title} onChange={(event) => updateSection(index, 'title', event.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" />
                        </div>
                        <div>
                          <Label className="text-gray-300">Section Body</Label>
                          <Textarea value={section.body} onChange={(event) => updateSection(index, 'body', event.target.value)} rows={5} className="mt-1 bg-surface-elevated border-white/10 text-white resize-none" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <Button onClick={handleSave} disabled={saving} className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white">
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Save Legal Page
              </Button>
            </div>
          </section>
        </div>
      </div>
    </Layout>
  );
}
