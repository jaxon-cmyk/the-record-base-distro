import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  KeyRound,
  Loader2,
  Music,
  RefreshCw,
  Server,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { Layout } from '../components/Layout';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { apiPortalAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { hasApiPortalAccess } from '../lib/entitlements';

const fallbackScopes = [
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

const fallbackDefaultScopes = ['account:read', 'releases:read', 'releases:write', 'uploads:write', 'releases:submit'];

function formatDate(value) {
  if (!value) return 'Never';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Never';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatDateTime(value) {
  if (!value) return 'Never';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Never';
  return date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function formatNumber(value) {
  return Number(value || 0).toLocaleString();
}

function getReleaseArtists(release) {
  if (Array.isArray(release?.primary_artists) && release.primary_artists.length) {
    return release.primary_artists.join(', ');
  }
  return release?.assigned_artist_name || release?.artist_name || 'Unassigned artist';
}

function getReleaseIsrcSummary(release) {
  const trackIsrcs = (release?.tracks || []).map((track) => track?.isrc).filter(Boolean);
  const all = release?.isrc ? [release.isrc, ...trackIsrcs] : trackIsrcs;
  if (all.length === 0) return 'Not set';
  if (all.length === 1) return all[0];
  return `${all[0]} +${all.length - 1}`;
}

function getExportState(release) {
  const status = (release?.status || '').toLowerCase();
  if (release?.is_exported || status === 'pending_distribution') return 'Exported';
  if (status === 'distributed') return 'Live';
  if (['rejected', 'store_rejected'].includes(status)) return 'Blocked';
  if (['draft', 'owner_review', 'pending', 'processing'].includes(status)) return 'In review';
  return 'Not exported';
}

function MetricCard({ label, value, helper, icon: Icon, tone = 'text-[#66a8ff]' }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-surface p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.22em] text-gray-500">{label}</p>
          <p className="mt-2 text-2xl font-semibold text-white">{value}</p>
        </div>
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/5">
          <Icon className={`h-5 w-5 ${tone}`} />
        </div>
      </div>
      {helper && <p className="mt-3 text-sm text-gray-400">{helper}</p>}
    </div>
  );
}

export default function ApiPortal() {
  const { user } = useAuth();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [revokingId, setRevokingId] = useState('');
  const [error, setError] = useState('');
  const [newKey, setNewKey] = useState(null);
  const [copied, setCopied] = useState(false);
  const [keyForm, setKeyForm] = useState({
    name: 'API Portal key',
    mode: 'test',
    scopes: fallbackDefaultScopes,
  });
  const [webhooks, setWebhooks] = useState([]);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [newWebhookSecret, setNewWebhookSecret] = useState('');
  const [savingWebhook, setSavingWebhook] = useState(false);

  const frontendEligible = hasApiPortalAccess(user);

  const loadSummary = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) setLoading(true);
    setRefreshing(quiet);
    setError('');
    try {
      const { data } = await apiPortalAPI.getSummary();
      setSummary(data || null);
      const hooks = await apiPortalAPI.getDeliveryWebhooks();
      setWebhooks(hooks.data?.webhooks || []);
      const defaults = data?.default_scopes?.length ? data.default_scopes : fallbackDefaultScopes;
      const usedModes = new Set((data?.api_keys || []).filter((key) => key.status === 'active').map((key) => key.mode || 'test'));
      setKeyForm((current) => ({
        ...current,
        scopes: current.scopes.length ? current.scopes : defaults,
        mode: data?.access?.one_key_per_mode && usedModes.has(current.mode)
          ? (usedModes.has('test') ? 'live' : 'test')
          : current.mode,
      }));
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to load API Portal.');
    } finally {
      if (!quiet) setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!frontendEligible) {
      setLoading(false);
      return;
    }
    loadSummary();
  }, [frontendEligible, loadSummary]);

  const allowedScopes = summary?.allowed_scopes || fallbackScopes.map(([scope]) => scope);
  const selectedScopes = useMemo(() => new Set(keyForm.scopes), [keyForm.scopes]);
  const keys = summary?.api_keys || [];
  const activeKeyModes = new Set(keys.filter((key) => key.status === 'active').map((key) => key.mode || 'test'));
  const keyLimit = summary?.access?.key_limit || 10;
  const canCreateKey = Boolean(summary?.access?.can_create_api_keys) && (summary?.usage_summary?.active_keys || 0) < keyLimit && (!summary?.access?.one_key_per_mode || !activeKeyModes.has(keyForm.mode));
  const activeWebhookCount = webhooks.filter((hook) => hook.active).length;
  const canManageWebhooks = Boolean(summary?.access?.can_manage_webhooks);
  const webhookLimit = summary?.access?.webhook_limit || 5;
  const releases = summary?.releases || [];
  const usageEvents = summary?.recent_usage_events || [];
  const usageSummary = summary?.usage_summary || {};
  const releaseSummary = summary?.release_summary || {};

  const toggleScope = (scope) => {
    setKeyForm((current) => {
      const next = new Set(current.scopes);
      if (next.has(scope)) {
        next.delete(scope);
      } else {
        next.add(scope);
      }
      return { ...current, scopes: Array.from(next) };
    });
  };

  const createKey = async (event) => {
    event.preventDefault();
    setCreating(true);
    setError('');
    setNewKey(null);
    try {
      const { data } = await apiPortalAPI.createKey(keyForm);
      setNewKey(data?.api_key || null);
      await loadSummary({ quiet: true });
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to create API key.');
    } finally {
      setCreating(false);
    }
  };

  const revokeKey = async (keyId) => {
    setRevokingId(keyId);
    setError('');
    try {
      await apiPortalAPI.revokeKey(keyId);
      await loadSummary({ quiet: true });
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to delete API key.');
    } finally {
      setRevokingId('');
    }
  };

  const copyNewKey = async () => {
    if (!newKey?.key || !navigator?.clipboard) return;
    await navigator.clipboard.writeText(newKey.key);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const createWebhook = async (event) => {
    event.preventDefault();
    setSavingWebhook(true);
    setError('');
    try {
      const { data } = await apiPortalAPI.createDeliveryWebhook({ url: webhookUrl });
      setNewWebhookSecret(data.signing_secret || '');
      setWebhookUrl('');
      await loadSummary({ quiet: true });
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to create webhook.');
    } finally {
      setSavingWebhook(false);
    }
  };

  const deleteWebhook = async (id) => {
    try {
      await apiPortalAPI.deleteDeliveryWebhook(id);
      await loadSummary({ quiet: true });
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to disable webhook.');
    }
  };

  if (!frontendEligible && !loading) {
    return (
      <Layout>
        <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="rounded-3xl border border-white/10 bg-surface p-8">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-cyan-500/15">
              <KeyRound className="h-6 w-6 text-cyan-200" />
            </div>
            <p className="mt-6 text-xs uppercase tracking-[0.24em] text-[#66a8ff]">Label API</p>
            <h1 className="mt-2 font-unbounded text-3xl text-white">Label access is required.</h1>
            <p className="mt-4 max-w-2xl text-sm leading-7 text-gray-400">
              Upgrade to Label to manage API keys, monitor usage, and review your ingested catalog from one dashboard.
            </p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <Link to="/pricing">
                <Button className="w-full bg-[#0070f3] text-white hover:bg-[#328bf6] sm:w-auto">View Pricing</Button>
              </Link>
              <Link to="/api-docs">
                <Button variant="outline" className="w-full border-white/10 bg-white/5 text-white hover:bg-white/10 sm:w-auto">Read API Docs</Button>
              </Link>
            </div>
          </div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.24em] text-[#66a8ff]">API Portal</p>
            <h1 className="mt-2 font-unbounded text-3xl font-bold text-white">Keys, usage, and ingested catalog.</h1>
            <p className="mt-3 max-w-3xl text-sm leading-7 text-gray-400">
              Generate scoped API keys, watch request activity, and audit every release visible to this account or team.
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              onClick={() => loadSummary({ quiet: true })}
              disabled={refreshing}
              className="border-white/10 bg-white/5 text-white hover:bg-white/10"
            >
              <RefreshCw className={`mr-2 h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
            <Link to="/api-docs">
              <Button className="w-full bg-[#0070f3] text-white hover:bg-[#328bf6] sm:w-auto">
                API Docs
                <ExternalLink className="ml-2 h-4 w-4" />
              </Button>
            </Link>
          </div>
        </div>

        {error && (
          <div className="mb-6 rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">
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

        {loading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-[#66a8ff]" />
          </div>
        ) : (
          <>
            <div className="mb-8 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              <MetricCard label="Active Keys" value={formatNumber(usageSummary.active_keys)} helper={`${formatNumber(usageSummary.total_keys)} total keys`} icon={KeyRound} />
              <MetricCard label="API Requests This Month" value={formatNumber(usageSummary.monthly_requests)} helper={usageSummary.monthly_limit ? `of ${formatNumber(usageSummary.monthly_limit)} monthly requests` : 'Custom account allowance'} icon={Activity} tone="text-emerald-300" />
              <MetricCard label="Ingested Releases" value={formatNumber(releaseSummary.total_releases)} helper={`${formatNumber(releaseSummary.track_count)} tracks visible`} icon={Music} tone="text-cyan-300" />
              <MetricCard label="Action Needed" value={formatNumber(releaseSummary.action_needed_releases)} helper={`${formatNumber(releaseSummary.distributed_releases)} exported or live`} icon={AlertTriangle} tone="text-amber-300" />
            </div>

            <section className="mb-8 rounded-3xl border border-white/10 bg-surface p-6">
              <h2 className="font-unbounded text-xl text-white">Delivery-status webhooks</h2>
              <p className="mt-2 text-sm text-gray-400">Receive signed delivery.status events at a public HTTPS endpoint. The signing secret appears once. {activeWebhookCount}/{webhookLimit} active endpoints.</p>
              <form onSubmit={createWebhook} className="mt-4 flex flex-col gap-3 sm:flex-row">
                <Input type="url" required value={webhookUrl} onChange={(event) => setWebhookUrl(event.target.value)} placeholder="https://example.com/webhooks/trb" className="border-white/10 bg-black/30 text-white" />
                <Button disabled={savingWebhook || !canManageWebhooks || activeWebhookCount >= webhookLimit} className="bg-[#0070f3] text-white">{savingWebhook ? 'Adding...' : 'Add endpoint'}</Button>
              </form>
              {newWebhookSecret && <p className="mt-4 break-all rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 font-mono text-xs text-amber-100">Save signing secret now: {newWebhookSecret}</p>}
              <div className="mt-4 space-y-2">{webhooks.filter((hook) => hook.active).map((hook) => <div key={hook.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 p-3 text-sm text-gray-300"><span className="break-all">{hook.url}</span>{canManageWebhooks && <Button type="button" variant="outline" onClick={() => deleteWebhook(hook.id)} className="shrink-0 border-red-400/20 text-red-200">Disable</Button>}</div>)}</div>
            </section>

            <div className="mb-8 grid gap-6 xl:grid-cols-[0.95fr_1.05fr]">
              <form onSubmit={createKey} className="rounded-3xl border border-white/10 bg-surface p-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs uppercase tracking-[0.24em] text-[#66a8ff]">Create key</p>
                    <h2 className="mt-2 font-unbounded text-2xl text-white">Generate a scoped API key</h2>
                  </div>
                  <div className="rounded-full border border-white/10 px-3 py-1 text-xs text-gray-300">
                    {formatNumber(usageSummary.active_keys)}/{keyLimit} active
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
                    <option value="test" disabled={summary?.access?.one_key_per_mode && activeKeyModes.has('test')}>Test</option>
                    <option value="live" disabled={summary?.access?.one_key_per_mode && activeKeyModes.has('live')}>Live</option>
                  </select>
                </div>
                {summary?.access?.one_key_per_mode && <p className="mt-3 text-sm text-gray-400">Label includes one isolated test key and one production live key. Revoke a key to replace that slot.</p>}

                <div className="mt-5">
                  <p className="text-sm font-semibold text-white">Scopes</p>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {allowedScopes.map((scope) => {
                      const label = fallbackScopes.find(([value]) => value === scope)?.[1] || scope;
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

                <Button disabled={creating || loading || !canCreateKey} className="mt-5 w-full bg-[#0070f3] text-white hover:bg-[#328bf6]">
                  {creating ? 'Generating...' : 'Generate API Key'}
                </Button>
              </form>

              <section className="rounded-3xl border border-white/10 bg-surface p-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs uppercase tracking-[0.24em] text-[#66a8ff]">Inventory</p>
                    <h2 className="mt-2 font-unbounded text-2xl text-white">API keys</h2>
                  </div>
                  <ShieldCheck className="h-5 w-5 text-emerald-300" />
                </div>
                <div className="mt-5 space-y-3">
                  {keys.length === 0 ? (
                    <div className="rounded-2xl border border-white/10 bg-black/20 p-4 text-sm text-gray-400">No API keys yet.</div>
                  ) : keys.map((key) => (
                    <div key={key.id} className="rounded-2xl border border-white/10 bg-black/20 p-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div>
                          <p className="font-semibold text-white">{key.name || key.project_name || 'API key'}</p>
                          <p className="mt-1 font-mono text-xs text-[#9cc7ff]">{key.prefix}...</p>
                        </div>
                        <span className={`w-fit rounded-full border px-3 py-1 text-xs font-semibold ${key.status === 'active' ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-200' : 'border-white/10 bg-white/5 text-gray-400'}`}>
                          {key.status || 'active'} / {key.mode || 'test'}
                        </span>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {(key.scopes || []).map((scope) => (
                          <span key={scope} className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-[11px] text-gray-300">{scope}</span>
                        ))}
                      </div>
                      <div className="mt-4 flex flex-col gap-3 text-xs text-gray-500 sm:flex-row sm:items-center sm:justify-between">
                        <span>Created {formatDate(key.created_at)} / Last used {formatDate(key.last_used_at)}</span>
                        {key.status === 'active' && summary?.access?.can_create_api_keys && (
                          <Button type="button" variant="outline" disabled={revokingId === key.id} onClick={() => revokeKey(key.id)} className="border-red-400/20 bg-red-500/10 text-red-100 hover:bg-red-500/20">
                            {revokingId === key.id ? 'Deleting...' : 'Delete key'}
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            <div className="mb-8 grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
              <section className="rounded-3xl border border-white/10 bg-surface p-6">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-xs uppercase tracking-[0.24em] text-[#66a8ff]">Ingested music</p>
                    <h2 className="mt-2 font-unbounded text-2xl text-white">Catalog visible to this account</h2>
                  </div>
                  <div className="flex gap-2">
                    <Link to="/upload">
                      <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                        <Upload className="mr-2 h-4 w-4" />
                        Upload
                      </Button>
                    </Link>
                    <Link to="/music">
                      <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">Music</Button>
                    </Link>
                  </div>
                </div>
                <div className="mt-5 overflow-x-auto">
                  {releases.length === 0 ? (
                    <div className="rounded-2xl border border-white/10 bg-black/20 p-5 text-sm text-gray-400">No ingested music yet.</div>
                  ) : (
                    <table className="min-w-[980px] w-full text-left text-sm">
                      <thead className="border-b border-white/10 text-xs uppercase tracking-[0.18em] text-gray-500">
                        <tr>
                          <th className="py-3 pr-4">Release</th>
                          <th className="py-3 pr-4">Artist</th>
                          <th className="py-3 pr-4">UPC</th>
                          <th className="py-3 pr-4">ISRC</th>
                          <th className="py-3 pr-4">Status</th>
                          <th className="py-3 pr-4">Export</th>
                          <th className="py-3 pr-4">Updated</th>
                          <th className="py-3 pr-4">Link</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/10">
                        {releases.slice(0, 80).map((release) => (
                          <tr key={release.id} className="text-gray-300">
                            <td className="py-3 pr-4">
                              <div className="font-medium text-white">{release.title || 'Untitled release'}</div>
                              <div className="text-xs text-gray-500">{release.release_date || 'No release date'} / {(release.distribution_mode || 'music').toUpperCase()}</div>
                            </td>
                            <td className="py-3 pr-4">{getReleaseArtists(release)}</td>
                            <td className="py-3 pr-4 font-mono text-xs">{release.upc || 'Not set'}</td>
                            <td className="py-3 pr-4 font-mono text-xs">{getReleaseIsrcSummary(release)}</td>
                            <td className="py-3 pr-4">
                              <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-gray-200">{release.status || 'draft'}</span>
                            </td>
                            <td className="py-3 pr-4">{getExportState(release)}</td>
                            <td className="py-3 pr-4">{formatDate(release.updated_at || release.created_at)}</td>
                            <td className="py-3 pr-4">
                              {release.smart_link_url ? (
                                <a href={release.smart_link_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#9cc7ff] hover:text-white">
                                  Open <ExternalLink className="h-3 w-3" />
                                </a>
                              ) : '-'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </section>

              <section className="rounded-3xl border border-white/10 bg-surface p-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs uppercase tracking-[0.24em] text-[#66a8ff]">Activity</p>
                    <h2 className="mt-2 font-unbounded text-2xl text-white">Recent API requests</h2>
                  </div>
                  <Server className="h-5 w-5 text-[#66a8ff]" />
                </div>
                <div className="mt-5 space-y-3">
                  {usageEvents.length === 0 ? (
                    <div className="rounded-2xl border border-white/10 bg-black/20 p-4 text-sm text-gray-400">No API usage recorded yet.</div>
                  ) : usageEvents.map((event) => (
                    <div key={event.id} className="rounded-2xl border border-white/10 bg-black/20 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate font-mono text-xs text-white">{event.method} {event.path}</p>
                          <p className="mt-1 text-xs text-gray-500">{event.key_prefix}... / {formatDateTime(event.created_at)}</p>
                        </div>
                        <span className={`shrink-0 rounded-full border px-2.5 py-1 text-xs ${event.success ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-200' : 'border-red-400/25 bg-red-500/10 text-red-200'}`}>
                          {event.status_code}
                        </span>
                      </div>
                      <p className="mt-2 text-xs text-gray-500">{formatNumber(event.latency_ms)} ms</p>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              {[
                { to: '/api-docs', label: 'API documentation', body: 'Review endpoints, auth, scopes, and examples.', icon: Server },
                { to: '/billing', label: 'Billing', body: 'Manage your Label subscription and invoices.', icon: CheckCircle2 },
                { to: '/support', label: 'Support', body: 'Open a ticket for API ingestion or key issues.', icon: KeyRound },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <Link key={item.to} to={item.to} className="rounded-2xl border border-white/10 bg-surface p-5 transition-colors hover:border-[#0070f3]/40">
                    <Icon className="h-5 w-5 text-[#66a8ff]" />
                    <h3 className="mt-4 font-unbounded text-lg text-white">{item.label}</h3>
                    <p className="mt-2 text-sm leading-6 text-gray-400">{item.body}</p>
                  </Link>
                );
              })}
            </div>
          </>
        )}
      </div>
    </Layout>
  );
}
