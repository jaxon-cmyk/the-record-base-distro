import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Code2, KeyRound, LockKeyhole, Server, ShieldCheck } from 'lucide-react';
import { PublicPageShell } from '../components/PublicPageShell';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { developerAPI } from '../lib/api';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { createBreadcrumbSchema } from '../lib/seo';

const scopeOptions = [
  ['account:read', 'Account profile'],
  ['releases:read', 'Read releases'],
  ['releases:write', 'Create and update releases'],
  ['uploads:write', 'Upload artwork and audio'],
  ['releases:submit', 'Submit releases'],
  ['awards:read', 'Read awards'],
  ['bank:read', 'Read bank summary'],
  ['content_id:read', 'Read Content ID'],
  ['support:read', 'Read support tickets'],
  ['support:write', 'Create support tickets'],
];

const defaultScopes = ['account:read', 'releases:read', 'releases:write', 'uploads:write', 'releases:submit'];

const workflow = [
  'Apply with the project and scopes you need.',
  'TRB reviews the use case, account, and data access risk.',
  'If approved, an admin grants a test or live API key.',
  'The raw key is shown once and can be revoked by TRB at any time.',
];

function DeveloperPreview() {
  return (
    <div className="rounded-3xl border border-white/10 bg-surface p-6 shadow-[0_20px_80px_rgba(0,0,0,0.35)]">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-[11px] uppercase tracking-[0.22em] text-[#66a8ff]">Developer access</p>
          <h2 className="mt-2 font-unbounded text-2xl text-white">Keys are granted by TRB only</h2>
        </div>
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0070f3]/15">
          <KeyRound className="h-5 w-5 text-[#66a8ff]" />
        </div>
      </div>
      <div className="mt-6 space-y-3">
        {[
          ['Prefix', 'trb_test_... / trb_live_...'],
          ['Auth', 'Authorization: Bearer'],
          ['Access', 'Scoped per approved app'],
        ].map(([label, value]) => (
          <div key={label} className="rounded-2xl border border-white/10 bg-surface-elevated p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-gray-500">{label}</p>
            <p className="mt-2 font-mono text-sm text-white">{value}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Developer() {
  const [form, setForm] = useState({
    contact_name: '',
    contact_email: '',
    company_name: '',
    website: '',
    project_name: '',
    project_type: '',
    intended_use: '',
    requested_scopes: defaultScopes,
    expected_volume: '',
    callback_url: '',
    notes: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  useDocumentMeta({
    title: 'Developer API Access | The Record Base',
    description: 'Apply for approved developer API access to The Record Base.',
    canonicalPath: '/developer',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Developer', path: '/developer' },
    ]),
  });

  const selectedScopes = useMemo(() => new Set(form.requested_scopes), [form.requested_scopes]);

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const toggleScope = (scope) => {
    setForm((current) => {
      const currentScopes = new Set(current.requested_scopes);
      if (currentScopes.has(scope)) {
        currentScopes.delete(scope);
      } else {
        currentScopes.add(scope);
      }
      return { ...current, requested_scopes: Array.from(currentScopes) };
    });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await developerAPI.apply(form);
      setSubmitted(true);
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to submit developer request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PublicPageShell
      eyebrow="Developer program"
      title={<>Build on The Record Base with approved API access.</>}
      description="Developer API access is manually reviewed and granted by The Record Base. Apply for a project key when you need to connect an external app, upload tool, label system, or mobile experience to TRB."
      primaryCta={{ to: '/api-docs', label: 'View API Docs' }}
      secondaryCta={{ to: '/contact', label: 'Talk to TRB' }}
      navLinks={[
        { to: '/api-docs', label: 'API Docs' },
        { to: '/stores', label: 'Stores' },
        { to: '/contact', label: 'Contact' },
      ]}
      heroAside={<DeveloperPreview />}
    >
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid gap-8 lg:grid-cols-[0.85fr_1.15fr]">
          <div>
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">How it works</p>
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">No public self-serve keys.</h2>
            <p className="mt-4 text-sm leading-7 text-gray-400">
              API keys are issued only after review. This keeps artist data, uploads, releases, and royalty surfaces protected while still allowing serious integrations.
            </p>
            <div className="mt-6 grid gap-3">
              {workflow.map((item) => (
                <div key={item} className="flex items-start gap-3 rounded-2xl border border-white/10 bg-surface p-4">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 text-emerald-300" />
                  <p className="text-sm leading-6 text-gray-300">{item}</p>
                </div>
              ))}
            </div>
          </div>

          <form onSubmit={handleSubmit} className="rounded-3xl border border-white/10 bg-surface p-6">
            {submitted ? (
              <div className="flex min-h-[420px] flex-col items-start justify-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15">
                  <ShieldCheck className="h-6 w-6 text-emerald-300" />
                </div>
                <h2 className="mt-5 font-unbounded text-2xl text-white">Developer request submitted.</h2>
                <p className="mt-3 max-w-xl text-sm leading-7 text-gray-400">
                  TRB will review the project and grant access from the admin Developer dashboard if it is approved.
                </p>
                <Link to="/api-docs" className="mt-6">
                  <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                    View API Docs
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                </Link>
              </div>
            ) : (
              <>
                <div className="mb-6">
                  <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Apply</p>
                  <h2 className="mt-2 font-unbounded text-2xl text-white">Request an API key</h2>
                </div>

                {error && (
                  <div className="mb-5 rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">
                    {error}
                  </div>
                )}

                <div className="grid gap-4 md:grid-cols-2">
                  <Input required placeholder="Contact name" value={form.contact_name} onChange={(e) => updateField('contact_name', e.target.value)} className="border-white/10 bg-black/30 text-white" />
                  <Input required type="email" placeholder="Contact email" value={form.contact_email} onChange={(e) => updateField('contact_email', e.target.value)} className="border-white/10 bg-black/30 text-white" />
                  <Input placeholder="Company or label" value={form.company_name} onChange={(e) => updateField('company_name', e.target.value)} className="border-white/10 bg-black/30 text-white" />
                  <Input placeholder="Website" value={form.website} onChange={(e) => updateField('website', e.target.value)} className="border-white/10 bg-black/30 text-white" />
                  <Input required placeholder="Project name" value={form.project_name} onChange={(e) => updateField('project_name', e.target.value)} className="border-white/10 bg-black/30 text-white" />
                  <Input placeholder="Project type" value={form.project_type} onChange={(e) => updateField('project_type', e.target.value)} className="border-white/10 bg-black/30 text-white" />
                  <Input placeholder="Expected volume" value={form.expected_volume} onChange={(e) => updateField('expected_volume', e.target.value)} className="border-white/10 bg-black/30 text-white" />
                  <Input placeholder="Callback URL" value={form.callback_url} onChange={(e) => updateField('callback_url', e.target.value)} className="border-white/10 bg-black/30 text-white" />
                </div>

                <textarea
                  required
                  placeholder="What are you building?"
                  value={form.intended_use}
                  onChange={(e) => updateField('intended_use', e.target.value)}
                  className="mt-4 min-h-28 w-full rounded-md border border-white/10 bg-black/30 px-3 py-3 text-sm text-white outline-none placeholder:text-gray-500 focus:border-[#0070f3]"
                />

                <div className="mt-5">
                  <p className="text-sm font-semibold text-white">Requested scopes</p>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {scopeOptions.map(([scope, label]) => (
                      <label key={scope} className="flex cursor-pointer items-center gap-3 rounded-2xl border border-white/10 bg-black/20 p-3 text-sm text-gray-300">
                        <input type="checkbox" checked={selectedScopes.has(scope)} onChange={() => toggleScope(scope)} className="h-4 w-4 accent-[#0070f3]" />
                        <span>
                          <span className="block text-white">{label}</span>
                          <span className="font-mono text-xs text-gray-500">{scope}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </div>

                <textarea
                  placeholder="Extra notes"
                  value={form.notes}
                  onChange={(e) => updateField('notes', e.target.value)}
                  className="mt-4 min-h-20 w-full rounded-md border border-white/10 bg-black/30 px-3 py-3 text-sm text-white outline-none placeholder:text-gray-500 focus:border-[#0070f3]"
                />

                <Button disabled={submitting} className="mt-5 w-full bg-[#0070f3] text-white hover:bg-[#328bf6]">
                  {submitting ? 'Submitting...' : 'Submit Developer Request'}
                </Button>
              </>
            )}
          </form>
        </div>
      </section>

      <section className="border-y border-white/10 bg-white/[0.02]">
        <div className="mx-auto grid max-w-7xl gap-5 px-4 py-16 sm:px-6 md:grid-cols-3 lg:px-8">
          {[
            [Code2, 'External apps', 'Connect trusted builders like Base44, FlutterFlow, Expo, or internal label systems.'],
            [Server, 'Upload workflows', 'Create draft releases, upload artwork/audio, and submit releases after review-ready metadata is present.'],
            [LockKeyhole, 'Scoped access', 'Keys are scoped, revocable, and limited to the approved project.'],
          ].map(([Icon, title, body]) => (
            <article key={title} className="rounded-3xl border border-white/10 bg-surface p-6">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0070f3]/15">
                <Icon className="h-5 w-5 text-[#66a8ff]" />
              </div>
              <h3 className="mt-5 font-unbounded text-xl text-white">{title}</h3>
              <p className="mt-3 text-sm leading-7 text-gray-400">{body}</p>
            </article>
          ))}
        </div>
      </section>
    </PublicPageShell>
  );
}
