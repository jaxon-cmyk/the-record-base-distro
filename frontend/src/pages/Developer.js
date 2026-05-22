import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Code2, Copy, KeyRound, LockKeyhole, RefreshCw, Server, ShieldCheck } from 'lucide-react';
import { PublicPageShell } from '../components/PublicPageShell';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { developerAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { createBreadcrumbSchema } from '../lib/seo';

const scopeOptions = [
  ['account:read', 'Account profile'],
  ['releases:read', 'Read releases'],
  ['releases:write', 'Create and update releases'],
  ['uploads:write', 'Upload artwork and audio'],
  ['releases:submit', 'Submit releases'],
  ['analytics:read', 'Read analytics'],
  ['awards:read', 'Read awards'],
  ['awards:write', 'Update award display'],
  ['bank:read', 'Read bank summary'],
  ['content_id:read', 'Read Content ID'],
  ['content_id:write', 'Create Content ID requests'],
  ['sites:read', 'Read artist and label sites'],
  ['sites:write', 'Update artist and label sites'],
  ['team:read', 'Read team'],
  ['vevo:read', 'Read TRB Channel status'],
  ['vevo:write', 'Submit TRB Channel requests'],
  ['billing:read', 'Read billing summary'],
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

function formatDate(value) {
  if (!value) return 'Never';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Never';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function DeveloperPortal({ user }) {
  const [account, setAccount] = useState(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [revokeId, setRevokeId] = useState('');
  const [error, setError] = useState('');
  const [newKey, setNewKey] = useState(null);
  const [copied, setCopied] = useState(false);
  const [keyForm, setKeyForm] = useState({
    name: 'Default API key',
    mode: 'test',
    scopes: defaultScopes,
  });

  const selectedScopes = useMemo(() => new Set(keyForm.scopes), [keyForm.scopes]);

  const loadAccount = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await developerAPI.getAccount();
      setAccount(data);
      if (Array.isArray(data?.default_scopes) && data.default_scopes.length) {
        setKeyForm((current) => ({ ...current, scopes: current.scopes.length ? current.scopes : data.default_scopes }));
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to load developer account.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAccount();
  }, [loadAccount]);

  const toggleScope = (scope) => {
    setKeyForm((current) => {
      const nextScopes = new Set(current.scopes);
      if (nextScopes.has(scope)) {
        nextScopes.delete(scope);
      } else {
        nextScopes.add(scope);
      }
      return { ...current, scopes: Array.from(nextScopes) };
    });
  };

  const createKey = async (event) => {
    event.preventDefault();
    setCreating(true);
    setError('');
    setNewKey(null);
    try {
      const { data } = await developerAPI.createKey(keyForm);
      setNewKey(data.api_key);
      await loadAccount();
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to create API key.');
    } finally {
      setCreating(false);
    }
  };

  const revokeKey = async (keyId) => {
    setRevokeId(keyId);
    setError('');
    try {
      await developerAPI.revokeKey(keyId);
      await loadAccount();
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to revoke API key.');
    } finally {
      setRevokeId('');
    }
  };

  const copyNewKey = async () => {
    if (!newKey?.key || !navigator?.clipboard) return;
    await navigator.clipboard.writeText(newKey.key);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const keys = account?.api_keys || [];
  const activeKeys = keys.filter((key) => key.status === 'active');
  const allowedScopes = account?.allowed_scopes || scopeOptions.map(([scope]) => scope);

  return (
    <PublicPageShell
      eyebrow="Developer account"
      title={<>API keys for {user?.name || user?.artist_name || user?.email || 'your TRB account'}.</>}
      description="Create scoped test or live keys from the same account you use for The Record Base. Raw keys are shown once, then only their prefix and status remain visible."
      primaryCta={{ to: '/api-docs', label: 'View API Docs' }}
      secondaryCta={{ to: '/dashboard', label: 'Back to Dashboard' }}
      navLinks={[
        { to: '/api-docs', label: 'API Docs' },
        { to: '/dashboard', label: 'Dashboard' },
        { to: '/account', label: 'Account' },
      ]}
      heroAside={<DeveloperPreview />}
    >
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        {error && (
          <div className="mb-5 rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">
            {error}
          </div>
        )}

        {newKey?.key && (
          <div className="mb-6 rounded-3xl border border-emerald-400/30 bg-emerald-500/10 p-5">
            <p className="text-sm font-semibold text-emerald-200">Save this key now. It will not be shown again.</p>
            <div className="mt-3 flex flex-col gap-3 rounded-2xl border border-white/10 bg-black/40 p-4 sm:flex-row sm:items-center sm:justify-between">
              <code className="break-all text-xs text-white">{newKey.key}</code>
              <Button type="button" onClick={copyNewKey} className="shrink-0 bg-emerald-500 text-black hover:bg-emerald-400">
                <Copy className="mr-2 h-4 w-4" />
                {copied ? 'Copied' : 'Copy'}
              </Button>
            </div>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
          <form onSubmit={createKey} className="rounded-3xl border border-white/10 bg-surface p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Create key</p>
                <h2 className="mt-2 font-unbounded text-2xl text-white">Generate a new API key</h2>
              </div>
              <div className="rounded-full border border-white/10 px-3 py-1 text-xs text-gray-300">
                {activeKeys.length}/10 active
              </div>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-[1fr_150px]">
              <Input
                required
                value={keyForm.name}
                onChange={(event) => setKeyForm((current) => ({ ...current, name: event.target.value }))}
                placeholder="Key name"
                className="border-white/10 bg-black/30 text-white"
              />
              <select
                value={keyForm.mode}
                onChange={(event) => setKeyForm((current) => ({ ...current, mode: event.target.value }))}
                className="rounded-md border border-white/10 bg-black/30 px-3 py-2 text-sm text-white outline-none focus:border-[#0070f3]"
              >
                <option value="test">Test</option>
                <option value="live">Live</option>
              </select>
            </div>

            <div className="mt-5">
              <p className="text-sm font-semibold text-white">Scopes</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {allowedScopes.map((scope) => {
                  const label = scopeOptions.find(([value]) => value === scope)?.[1] || scope;
                  return (
                    <label key={scope} className="flex cursor-pointer items-center gap-3 rounded-2xl border border-white/10 bg-black/20 p-3 text-sm text-gray-300">
                      <input type="checkbox" checked={selectedScopes.has(scope)} onChange={() => toggleScope(scope)} className="h-4 w-4 accent-[#0070f3]" />
                      <span>
                        <span className="block text-white">{label}</span>
                        <span className="font-mono text-xs text-gray-500">{scope}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <Button disabled={creating || loading} className="mt-5 w-full bg-[#0070f3] text-white hover:bg-[#328bf6]">
              {creating ? 'Generating...' : 'Generate API Key'}
            </Button>
          </form>

          <div className="rounded-3xl border border-white/10 bg-surface p-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Your keys</p>
                <h2 className="mt-2 font-unbounded text-2xl text-white">API key inventory</h2>
              </div>
              <Button type="button" variant="outline" onClick={loadAccount} className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                <RefreshCw className="h-4 w-4" />
              </Button>
            </div>

            <div className="mt-5 space-y-3">
              {loading ? (
                <div className="rounded-2xl border border-white/10 bg-black/20 p-4 text-sm text-gray-400">Loading developer account...</div>
              ) : keys.length === 0 ? (
                <div className="rounded-2xl border border-white/10 bg-black/20 p-4 text-sm text-gray-400">No API keys yet.</div>
              ) : (
                keys.map((key) => (
                  <div key={key.id} className="rounded-2xl border border-white/10 bg-black/20 p-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <p className="font-semibold text-white">{key.name || key.project_name || 'Developer API Key'}</p>
                        <p className="mt-1 font-mono text-xs text-[#9cc7ff]">{key.prefix}...</p>
                      </div>
                      <span className={`w-fit rounded-full border px-3 py-1 text-xs font-semibold ${key.status === 'active' ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-200' : 'border-white/10 bg-white/5 text-gray-400'}`}>
                        {key.status || 'active'} · {key.mode || 'test'}
                      </span>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {(key.scopes || []).map((scope) => (
                        <span key={scope} className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-[11px] text-gray-300">{scope}</span>
                      ))}
                    </div>
                    <div className="mt-4 flex flex-col gap-3 text-xs text-gray-500 sm:flex-row sm:items-center sm:justify-between">
                      <span>Created {formatDate(key.created_at)} · Last used {formatDate(key.last_used_at)}</span>
                      {key.status === 'active' && (
                        <Button type="button" variant="outline" disabled={revokeId === key.id} onClick={() => revokeKey(key.id)} className="border-red-400/20 bg-red-500/10 text-red-100 hover:bg-red-500/20">
                          {revokeId === key.id ? 'Revoking...' : 'Revoke'}
                        </Button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </section>
    </PublicPageShell>
  );
}

export default function Developer() {
  const { user } = useAuth();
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

  if (user && user !== false) {
    return <DeveloperPortal user={user} />;
  }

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
