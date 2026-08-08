import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Loader2, MessageSquare, Send, ShieldCheck, Sparkles } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import { SiteFooter } from '../components/SiteFooter';
import { releasesAPI, ticketsAPI } from '../lib/api';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { supportCategories, getSupportCategory } from '../lib/supportDesk';

const impactOptions = [
  'Release day is blocked',
  'A store rejected the release',
  'Money or payout is affected',
  'A claim or rights issue is active',
  'I need guidance before taking action',
];

export default function SupportNewTicket() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialCategory = searchParams.get('category') || 'general';
  const initialReleaseId = searchParams.get('release_id') || '';
  const [releases, setReleases] = useState([]);
  const [loadingReleases, setLoadingReleases] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiAssist, setAiAssist] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    category: initialCategory,
    release_id: initialReleaseId,
    subject: '',
    store_name: '',
    external_link: '',
    impact: '',
    message: '',
  });

  useDocumentMeta({
    title: 'Start a Support Ticket | The Record Base',
    description: 'Open a guided TRB support ticket for release review, store rejection, payout, Content ID, migration, and account help.',
    canonicalPath: '/support/new',
    noindex: true,
  });

  useEffect(() => {
    let active = true;
    const loadReleases = async () => {
      try {
        const { data } = await releasesAPI.getAll(undefined, true, 200);
        if (active) setReleases(Array.isArray(data) ? data : []);
      } catch (err) {
        console.error('Failed to load release options:', err);
        if (active) setReleases([]);
      } finally {
        if (active) setLoadingReleases(false);
      }
    };
    loadReleases();
    return () => {
      active = false;
    };
  }, []);

  const selectedCategory = useMemo(() => getSupportCategory(form.category), [form.category]);
  const selectedRelease = releases.find((release) => release.id === form.release_id);
  const showStoreField = ['store_rejection', 'content_id', 'youtube_oac'].includes(form.category);
  const showExternalLink = ['content_id', 'youtube_oac', 'store_rejection', 'migration'].includes(form.category);

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const handleSubmit = async () => {
    setError('');
    if (!form.subject.trim() || !form.message.trim()) {
      setError('Subject and details are required.');
      return;
    }
    setSubmitting(true);
    try {
      const { data } = await ticketsAPI.create({
        subject: form.subject.trim(),
        message: form.message.trim(),
        category: selectedCategory.key,
        department: selectedCategory.department,
        priority: selectedCategory.priority,
        release_id: form.release_id || undefined,
        store_name: form.store_name.trim() || undefined,
        impact: form.impact || undefined,
        external_link: form.external_link.trim() || undefined,
      });
      navigate(`/support/tickets/${data.id}`);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not create this ticket.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAiAssist = async () => {
    setError('');
    if (!form.subject.trim() && !form.message.trim()) {
      setError('Add a subject or a few details first so AI can help improve the ticket.');
      return;
    }
    setAiLoading(true);
    try {
      const { data } = await ticketsAPI.aiAssist({
        category: selectedCategory.key,
        subject: form.subject.trim(),
        message: form.message.trim(),
        release_id: form.release_id || undefined,
        store_name: form.store_name.trim() || undefined,
        impact: form.impact || undefined,
        external_link: form.external_link.trim() || undefined,
      });
      setAiAssist(data);
    } catch (err) {
      setError(err.response?.data?.detail || 'AI could not help draft this ticket right now. You can still send it to the team.');
    } finally {
      setAiLoading(false);
    }
  };

  const applyAiSuggestion = () => {
    if (!aiAssist) return;
    setForm((current) => ({
      ...current,
      subject: aiAssist.suggested_subject || current.subject,
      message: aiAssist.suggested_message || current.message,
    }));
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(0,112,243,0.2),rgba(10,10,10,0.96)_48%)]" />
      <div className="relative">
        <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0a0a0a]/95 backdrop-blur-xl">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
            <Link to="/support" className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0070f3]">
                <ShieldCheck className="h-5 w-5 text-white" />
              </div>
              <div>
                <span className="font-unbounded text-base font-bold text-white">TRB Desk</span>
                <p className="text-[11px] uppercase tracking-[0.22em] text-gray-500">New ticket</p>
              </div>
            </Link>
            <Link to="/support">
              <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                <ArrowLeft className="mr-2 h-4 w-4" />
                Support Home
              </Button>
            </Link>
          </div>
        </header>

        <main className="mx-auto grid max-w-7xl gap-6 px-4 py-10 sm:px-6 lg:grid-cols-[0.9fr_1.1fr] lg:px-8 lg:py-14">
          <aside className="rounded-3xl border border-white/10 bg-surface p-6 lg:sticky lg:top-24 lg:self-start">
            <div className="mb-5 flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#0070f3]/15">
                <MessageSquare className="h-5 w-5 text-[#66a8ff]" />
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-[0.2em] text-[#66a8ff]">Choose a path</p>
                <h1 className="font-unbounded text-xl text-white">What do you need help with?</h1>
              </div>
            </div>

            <div className="grid gap-2">
              {supportCategories.map((category) => (
                <button
                  key={category.key}
                  type="button"
                  onClick={() => updateField('category', category.key)}
                  className={`rounded-2xl border px-4 py-3 text-left transition-colors ${form.category === category.key ? 'border-[#66a8ff]/40 bg-[#0070f3]/15' : 'border-white/10 bg-surface-elevated hover:border-white/20'}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-white">{category.label}</p>
                      <p className="mt-1 text-xs leading-5 text-gray-400">{category.description}</p>
                    </div>
                    {form.category === category.key && <CheckCircle2 className="mt-0.5 h-4 w-4 text-[#66a8ff]" />}
                  </div>
                </button>
              ))}
            </div>
          </aside>

          <section className="rounded-3xl border border-white/10 bg-surface p-6 md:p-8">
            <div className="mb-6 rounded-2xl border border-[#66a8ff]/20 bg-[#0070f3]/10 p-4">
              <div className="flex items-start gap-3">
                <Sparkles className="mt-0.5 h-5 w-5 text-[#9cc7ff]" />
                <div>
                  <p className="font-semibold text-white">{selectedCategory.label}</p>
                  <p className="mt-1 text-sm leading-6 text-gray-300">
                    This routes to {selectedCategory.department}. Add as much context as you can so the team does not have to ask for basics later.
                  </p>
                </div>
              </div>
            </div>

            <div className="mb-6 rounded-2xl border border-[#66a8ff]/20 bg-surface-elevated p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-[#9cc7ff]" />
                  <div>
                    <p className="font-semibold text-white">AI ticket helper</p>
                    <p className="mt-1 text-sm leading-6 text-gray-300">Turn your notes into a clearer ticket and see what information may still be needed. Review every suggestion before sending.</p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleAiAssist}
                  disabled={aiLoading || (!form.subject.trim() && !form.message.trim())}
                  className="shrink-0 border-[#66a8ff]/35 bg-[#0070f3]/10 text-[#c7ddff] hover:bg-[#0070f3]/20"
                >
                  {aiLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
                  Improve My Ticket
                </Button>
              </div>
              {aiAssist && (
                <div className="mt-4 rounded-xl border border-white/10 bg-black/15 p-4">
                  <p className="text-sm font-semibold text-white">Suggested ticket</p>
                  <p className="mt-2 text-sm text-gray-200">{aiAssist.suggested_subject}</p>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-gray-300">{aiAssist.suggested_message}</p>
                  {(aiAssist.missing_information || []).length > 0 && (
                    <div className="mt-3 space-y-1 text-sm text-amber-100/90">
                      {aiAssist.missing_information.map((item) => <p key={item}>- {item}</p>)}
                    </div>
                  )}
                  <Button type="button" size="sm" onClick={applyAiSuggestion} className="mt-4 bg-[#0070f3] text-white hover:bg-[#328bf6]">
                    Use Suggestion
                  </Button>
                </div>
              )}
            </div>

            {error && (
              <div className="mb-5 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
                {error}
              </div>
            )}

            <div className="space-y-5">
              <div>
                <Label className="text-gray-300">Subject</Label>
                <Input
                  value={form.subject}
                  onChange={(event) => updateField('subject', event.target.value)}
                  placeholder="Short version of what is happening"
                  className="mt-1 border-white/10 bg-surface-elevated text-white"
                />
              </div>

              <div>
                <Label className="text-gray-300">Related release</Label>
                <select
                  value={form.release_id}
                  onChange={(event) => updateField('release_id', event.target.value)}
                  className="mt-1 h-11 w-full rounded-md border border-white/10 bg-surface-elevated px-3 text-sm text-white"
                >
                  <option value="">{loadingReleases ? 'Loading releases...' : 'No specific release'}</option>
                  {releases.map((release) => (
                    <option key={release.id} value={release.id}>
                      {release.title || 'Untitled Release'}{release.status ? ` - ${release.status}` : ''}
                    </option>
                  ))}
                </select>
                {selectedRelease && (
                  <p className="mt-2 text-xs text-gray-500">
                    We will attach this release status, UPC, ISRCs, and artist context to the ticket.
                  </p>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                {showStoreField && (
                  <div>
                    <Label className="text-gray-300">Store / platform</Label>
                    <Input
                      value={form.store_name}
                      onChange={(event) => updateField('store_name', event.target.value)}
                      placeholder="Spotify, Apple, TikTok, YouTube..."
                      className="mt-1 border-white/10 bg-surface-elevated text-white"
                    />
                  </div>
                )}
                {showExternalLink && (
                  <div>
                    <Label className="text-gray-300">Link or reference</Label>
                    <Input
                      value={form.external_link}
                      onChange={(event) => updateField('external_link', event.target.value)}
                      placeholder="Claim URL, rejection link, distributor URL..."
                      className="mt-1 border-white/10 bg-surface-elevated text-white"
                    />
                  </div>
                )}
              </div>

              <div>
                <Label className="text-gray-300">Impact</Label>
                <select
                  value={form.impact}
                  onChange={(event) => updateField('impact', event.target.value)}
                  className="mt-1 h-11 w-full rounded-md border border-white/10 bg-surface-elevated px-3 text-sm text-white"
                >
                  <option value="">Choose the closest impact</option>
                  {impactOptions.map((impact) => (
                    <option key={impact} value={impact}>{impact}</option>
                  ))}
                </select>
              </div>

              <div>
                <Label className="text-gray-300">Details</Label>
                <Textarea
                  value={form.message}
                  onChange={(event) => updateField('message', event.target.value)}
                  rows={8}
                  placeholder="Tell us what happened, what you expected, and any exact store messages, dates, links, UPCs, or screenshots you have."
                  className="mt-1 resize-none border-white/10 bg-surface-elevated text-white placeholder:text-gray-500"
                />
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs leading-5 text-gray-500">
                  TRB Desk keeps this thread attached to your account and release history.
                </p>
                <Button
                  type="button"
                  onClick={handleSubmit}
                  disabled={submitting}
                  className="bg-[#0070f3] text-white hover:bg-[#328bf6]"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Creating...
                    </>
                  ) : (
                    <>
                      <Send className="mr-2 h-4 w-4" />
                      Create Ticket
                    </>
                  )}
                </Button>
              </div>
            </div>
          </section>
        </main>
      </div>

      <SiteFooter />
    </div>
  );
}
