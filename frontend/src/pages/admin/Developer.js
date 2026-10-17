import { useEffect, useMemo, useState } from 'react';
import { AppWindow, Copy, KeyRound, Loader2, RefreshCw, ShieldCheck, XCircle } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { adminAPI } from '../../lib/api';

const fallbackScopes = [
  'account:read',
  'releases:read',
  'releases:write',
  'uploads:write',
  'releases:submit',
  'awards:read',
  'bank:read',
  'content_id:read',
  'support:read',
  'support:write',
];

function formatDate(value) {
  if (!value) return 'Never';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return String(value);
  return parsed.toLocaleString();
}

function statusTone(status) {
  const normalized = (status || '').toLowerCase();
  if (normalized === 'approved' || normalized === 'active') return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200';
  if (normalized === 'rejected' || normalized === 'revoked') return 'border-red-500/30 bg-red-500/10 text-red-200';
  return 'border-amber-500/30 bg-amber-500/10 text-amber-200';
}

export default function AdminDeveloper() {
  const [applications, setApplications] = useState([]);
  const [apiKeys, setApiKeys] = useState([]);
  const [allowedScopes, setAllowedScopes] = useState(fallbackScopes);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState('');
  const [error, setError] = useState('');
  const [grantingApp, setGrantingApp] = useState(null);
  const [grantForm, setGrantForm] = useState({ name: '', mode: 'test', scopes: ['account:read', 'releases:read', 'releases:write', 'uploads:write', 'releases:submit'], notes: '' });
  const [appKeyForm, setAppKeyForm] = useState({
    owner_email: '',
    project_name: 'The Record Base Mobile App',
    name: 'TRB Mobile App API Key',
    mode: 'live',
    scopes: ['account:read', 'releases:read', 'analytics:read', 'support:read', 'support:write', 'content_id:read'],
    notes: 'First-party app key for the mobile app build.',
    app_type: 'mobile_app',
  });
  const [newKey, setNewKey] = useState(null);
  const [issuedAppKey, setIssuedAppKey] = useState(null);
  const [editingKeyId, setEditingKeyId] = useState(null);
  const [editedScopes, setEditedScopes] = useState([]);
  const [permissionsError, setPermissionsError] = useState('');
  const [permissionsSaved, setPermissionsSaved] = useState('');

  const editPermissions = (key) => {
    setEditingKeyId(key.id);
    setEditedScopes([...(key.scopes || [])]);
    setPermissionsError('');
    setPermissionsSaved('');
  };

  const savePermissions = async () => {
    const keyId = editingKeyId;
    setActionLoading(`permissions-${keyId}`);
    setPermissionsError('');
    try {
      const { data } = await adminAPI.updateDeveloperApiKeyPermissions(keyId, { scopes: editedScopes });
      setApiKeys((current) => current.map((key) => key.id === keyId ? data.api_key : key));
      setEditingKeyId(null);
      setPermissionsSaved(keyId);
    } catch (err) {
      const detail = err.response?.data?.detail;
      setPermissionsError(typeof detail === 'string' ? detail : 'Unable to update permissions. Refresh and try again.');
    } finally {
      setActionLoading('');
    }
  };

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await adminAPI.getDeveloperProgram();
      setApplications(data.applications || []);
      setApiKeys(data.api_keys || []);
      setAllowedScopes(data.allowed_scopes || fallbackScopes);
      if (data.default_scopes?.length) {
        setGrantForm((current) => ({ ...current, scopes: data.default_scopes }));
        setAppKeyForm((current) => ({
          ...current,
          scopes: current.scopes?.length ? current.scopes.filter((scope) => data.default_scopes.includes(scope) || (data.allowed_scopes || []).includes(scope)) : data.default_scopes,
        }));
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to load developer dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const counts = useMemo(() => {
    const pending = applications.filter((app) => app.status === 'pending').length;
    const approved = applications.filter((app) => app.status === 'approved').length;
    const active = apiKeys.filter((key) => key.status === 'active').length;
    const revoked = apiKeys.filter((key) => key.status === 'revoked').length;
    const appKeys = apiKeys.filter((key) => key.first_party || key.admin_issued || key.key_type === 'first_party_app').length;
    return { pending, approved, active, revoked, appKeys };
  }, [applications, apiKeys]);

  const openGrant = (app) => {
    setGrantingApp(app);
    setGrantForm((current) => ({
      ...current,
      name: `${app.project_name || 'Developer'} API Key`,
      scopes: app.requested_scopes?.length ? app.requested_scopes : current.scopes,
    }));
    setNewKey(null);
  };

  const toggleScope = (scope) => {
    setGrantForm((current) => {
      const next = new Set(current.scopes || []);
      if (next.has(scope)) {
        next.delete(scope);
      } else {
        next.add(scope);
      }
      return { ...current, scopes: Array.from(next) };
    });
  };

  const toggleAppScope = (scope) => {
    setAppKeyForm((current) => {
      const next = new Set(current.scopes || []);
      if (next.has(scope)) {
        next.delete(scope);
      } else {
        next.add(scope);
      }
      return { ...current, scopes: Array.from(next) };
    });
  };

  const issueAppKey = async () => {
    if (!appKeyForm.owner_email.trim() || !appKeyForm.project_name.trim()) {
      setError('Owner account email and project name are required.');
      return;
    }
    setActionLoading('issue-app-key');
    setError('');
    setIssuedAppKey(null);
    try {
      const { data } = await adminAPI.createDeveloperApiKey({
        ...appKeyForm,
        owner_email: appKeyForm.owner_email.trim(),
        project_name: appKeyForm.project_name.trim(),
        name: appKeyForm.name.trim() || `${appKeyForm.project_name.trim()} API Key`,
        notes: appKeyForm.notes.trim() || undefined,
      });
      setIssuedAppKey(data.api_key);
      await loadData();
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to issue app API key.');
    } finally {
      setActionLoading('');
    }
  };

  const grantKey = async () => {
    if (!grantingApp) return;
    setActionLoading(`grant-${grantingApp.id}`);
    setError('');
    try {
      const { data } = await adminAPI.grantDeveloperApiKey(grantingApp.id, grantForm);
      setNewKey(data.api_key);
      await loadData();
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to grant API key.');
    } finally {
      setActionLoading('');
    }
  };

  const rejectApplication = async (app) => {
    const reason = window.prompt(`Reject developer request for ${app.project_name}?`, '');
    if (reason === null) return;
    setActionLoading(`reject-${app.id}`);
    setError('');
    try {
      await adminAPI.rejectDeveloperApplication(app.id, { reason });
      await loadData();
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to reject application.');
    } finally {
      setActionLoading('');
    }
  };

  const revokeKey = async (key) => {
    const reason = window.prompt(`Revoke API key ${key.prefix}?`, '');
    if (reason === null) return;
    setActionLoading(`revoke-${key.id}`);
    setError('');
    try {
      await adminAPI.revokeDeveloperApiKey(key.id, { reason });
      await loadData();
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to revoke API key.');
    } finally {
      setActionLoading('');
    }
  };

  const copyKey = async () => {
    if (!newKey?.key || !navigator?.clipboard) return;
    await navigator.clipboard.writeText(newKey.key);
  };

  const copyIssuedAppKey = async () => {
    if (!issuedAppKey?.key || !navigator?.clipboard) return;
    await navigator.clipboard.writeText(issuedAppKey.key);
  };

  return (
    <Layout>
      <div className="min-h-screen bg-[#050505] px-4 py-8 text-white sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#66a8ff]/25 bg-[#0070f3]/10 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#c7ddff]">
                <KeyRound className="h-3.5 w-3.5" />
                Developer
              </div>
              <h1 className="font-unbounded text-3xl font-black text-white">Developer Access</h1>
              <p className="mt-3 max-w-3xl text-sm leading-7 text-gray-400">
                Review API access requests, issue app keys, and manage permissions for any developer key.
              </p>
            </div>
            <Button onClick={loadData} variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
              <RefreshCw className="mr-2 h-4 w-4" />
              Refresh
            </Button>
          </div>

          {error && (
            <div className="mb-6 rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">
              {error}
            </div>
          )}

          <div className="mb-8 grid gap-4 md:grid-cols-4">
            {[
              ['Pending requests', counts.pending],
              ['Approved projects', counts.approved],
              ['Active keys', counts.active],
              ['App keys', counts.appKeys],
            ].map(([label, value]) => (
              <div key={label} className="rounded-2xl border border-white/10 bg-surface p-5">
                <p className="text-sm text-gray-400">{label}</p>
                <p className="mt-3 font-unbounded text-3xl text-white">{value}</p>
              </div>
            ))}
          </div>

          <section className="mb-8 rounded-3xl border border-white/10 bg-surface">
            <div className="border-b border-white/10 p-6">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                <div>
                  <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-emerald-200">
                    <AppWindow className="h-3.5 w-3.5" />
                    First-party apps
                  </div>
                  <h2 className="mt-3 font-unbounded text-2xl text-white">Issue App API Key</h2>
                  <p className="mt-2 max-w-3xl text-sm leading-6 text-gray-400">
                    Use this for server-side pieces of TRB-owned apps, including an Emergent-built mobile app backend. The key is still scoped to one Record Base owner/service account; normal mobile users should sign in through the mobile auth routes.
                  </p>
                </div>
                <Button
                  onClick={issueAppKey}
                  disabled={actionLoading === 'issue-app-key'}
                  className="bg-emerald-500 text-white hover:bg-emerald-600"
                >
                  {actionLoading === 'issue-app-key' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <KeyRound className="mr-2 h-4 w-4" />}
                  Issue App Key
                </Button>
              </div>
            </div>
            <div className="grid gap-5 p-6 xl:grid-cols-[0.95fr_1.05fr]">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="text-sm font-semibold text-gray-300">Owner account email</label>
                  <Input
                    type="email"
                    value={appKeyForm.owner_email}
                    onChange={(event) => setAppKeyForm((current) => ({ ...current, owner_email: event.target.value }))}
                    placeholder="service-account@therecordbase.com"
                    className="mt-2 border-white/10 bg-black/30 text-white"
                  />
                </div>
                <div>
                  <label className="text-sm font-semibold text-gray-300">Project</label>
                  <Input
                    value={appKeyForm.project_name}
                    onChange={(event) => setAppKeyForm((current) => ({ ...current, project_name: event.target.value }))}
                    placeholder="The Record Base Mobile App"
                    className="mt-2 border-white/10 bg-black/30 text-white"
                  />
                </div>
                <div>
                  <label className="text-sm font-semibold text-gray-300">Key name</label>
                  <Input
                    value={appKeyForm.name}
                    onChange={(event) => setAppKeyForm((current) => ({ ...current, name: event.target.value }))}
                    placeholder="TRB Mobile App API Key"
                    className="mt-2 border-white/10 bg-black/30 text-white"
                  />
                </div>
                <div>
                  <label className="text-sm font-semibold text-gray-300">App type</label>
                  <Input
                    value={appKeyForm.app_type}
                    onChange={(event) => setAppKeyForm((current) => ({ ...current, app_type: event.target.value }))}
                    placeholder="mobile_app"
                    className="mt-2 border-white/10 bg-black/30 text-white"
                  />
                </div>
                <div className="sm:col-span-2">
                  <p className="text-sm font-semibold text-gray-300">Mode</p>
                  <div className="mt-2 grid grid-cols-2 gap-3">
                    {['test', 'live'].map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setAppKeyForm((current) => ({ ...current, mode }))}
                        className={`rounded-2xl border p-4 text-left text-sm ${appKeyForm.mode === mode ? 'border-[#66a8ff] bg-[#0070f3]/15 text-white' : 'border-white/10 bg-black/20 text-gray-400'}`}
                      >
                        <span className="block font-semibold capitalize">{mode}</span>
                        <span className="mt-1 block text-xs">trb_{mode}_...</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="text-sm font-semibold text-gray-300">Internal notes</label>
                  <textarea
                    value={appKeyForm.notes}
                    onChange={(event) => setAppKeyForm((current) => ({ ...current, notes: event.target.value }))}
                    placeholder="What this app key is for"
                    className="mt-2 min-h-24 w-full rounded-md border border-white/10 bg-black/30 px-3 py-3 text-sm text-white outline-none placeholder:text-gray-500 focus:border-[#0070f3]"
                  />
                </div>
              </div>

              <div>
                <p className="text-sm font-semibold text-white">Scopes</p>
                <div className="mt-3 grid max-h-80 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                  {allowedScopes.map((scope) => (
                    <label key={scope} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-black/20 p-3 text-sm text-gray-300">
                      <input type="checkbox" checked={(appKeyForm.scopes || []).includes(scope)} onChange={() => toggleAppScope(scope)} className="h-4 w-4 accent-[#0070f3]" />
                      <span className="font-mono text-xs">{scope}</span>
                    </label>
                  ))}
                </div>
                {issuedAppKey?.key && (
                  <div className="mt-5 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5">
                    <p className="font-semibold text-emerald-100">App key issued. Save this now.</p>
                    <p className="mt-2 text-sm text-emerald-100/80">The raw key is shown once, then only the prefix is stored.</p>
                    <div className="mt-4 break-all rounded-xl border border-white/10 bg-black/40 p-4 font-mono text-sm text-white">
                      {issuedAppKey.key}
                    </div>
                    <Button onClick={copyIssuedAppKey} className="mt-4 bg-emerald-500 text-white hover:bg-emerald-600">
                      <Copy className="mr-2 h-4 w-4" />
                      Copy App Key
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </section>

          {loading ? (
            <div className="flex min-h-[360px] items-center justify-center rounded-3xl border border-white/10 bg-surface">
              <Loader2 className="h-8 w-8 animate-spin text-[#66a8ff]" />
            </div>
          ) : (
            <div className="grid gap-8 xl:grid-cols-[1.15fr_0.85fr]">
              <section className="rounded-3xl border border-white/10 bg-surface">
                <div className="border-b border-white/10 p-6">
                  <h2 className="font-unbounded text-2xl text-white">Applications</h2>
                  <p className="mt-2 text-sm text-gray-400">Approve only projects you want to grant API access to.</p>
                </div>
                <div className="divide-y divide-white/10">
                  {applications.length === 0 ? (
                    <p className="p-6 text-sm text-gray-400">No developer applications yet.</p>
                  ) : applications.map((app) => (
                    <article key={app.id} className="p-6">
                      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-xl font-semibold text-white">{app.project_name}</h3>
                            <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${statusTone(app.status)}`}>{app.status}</span>
                          </div>
                          <p className="mt-2 text-sm text-gray-400">{app.contact_name} · {app.contact_email}</p>
                          <p className="mt-3 max-w-2xl text-sm leading-6 text-gray-300">{app.intended_use}</p>
                          <div className="mt-4 flex flex-wrap gap-2">
                            {(app.requested_scopes || []).map((scope) => (
                              <span key={scope} className="rounded-full border border-white/10 bg-black/20 px-3 py-1 font-mono text-xs text-gray-300">{scope}</span>
                            ))}
                          </div>
                          <div className="mt-4 grid gap-2 text-sm text-gray-400 md:grid-cols-2">
                            <p>Company: <span className="text-gray-200">{app.company_name || 'Not provided'}</span></p>
                            <p>Type: <span className="text-gray-200">{app.project_type || 'Not provided'}</span></p>
                            <p>Volume: <span className="text-gray-200">{app.expected_volume || 'Not provided'}</span></p>
                            <p>Submitted: <span className="text-gray-200">{formatDate(app.created_at)}</span></p>
                          </div>
                        </div>
                        <div className="flex shrink-0 flex-col gap-2 sm:flex-row lg:flex-col">
                          <Button onClick={() => openGrant(app)} disabled={actionLoading || app.status === 'rejected'} className="bg-emerald-500 text-white hover:bg-emerald-600">
                            <ShieldCheck className="mr-2 h-4 w-4" />
                            Grant Key
                          </Button>
                          <Button onClick={() => rejectApplication(app)} disabled={actionLoading || app.status === 'rejected'} variant="outline" className="border-red-500/30 bg-red-500/10 text-red-100 hover:bg-red-500/20">
                            <XCircle className="mr-2 h-4 w-4" />
                            Reject
                          </Button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </section>

              <section className="rounded-3xl border border-white/10 bg-surface">
                <div className="border-b border-white/10 p-6">
                  <h2 className="font-unbounded text-2xl text-white">API Keys</h2>
                  <p className="mt-2 text-sm text-gray-400">Edit permissions for any active key. Changes apply to subsequent API requests without replacing the key.</p>
                </div>
                <div className="divide-y divide-white/10">
                  {apiKeys.length === 0 ? (
                    <p className="p-6 text-sm text-gray-400">No API keys have been granted.</p>
                  ) : apiKeys.map((key) => (
                    <article key={key.id} className="p-6">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-semibold text-white">{key.name}</h3>
                            <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${statusTone(key.status)}`}>{key.status}</span>
                            {(key.first_party || key.admin_issued || key.key_type === 'first_party_app') && (
                              <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-200">App key</span>
                            )}
                            {key.self_serve && (
                              <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-semibold text-gray-300">Self-serve</span>
                            )}
                          </div>
                          <p className="mt-2 font-mono text-xs text-[#9cc7ff]">{key.prefix}...</p>
                          <p className="mt-2 text-sm text-gray-400">{key.project_name || key.contact_email}{key.contact_email ? ` · ${key.contact_email}` : ''}</p>
                        </div>
                        {key.status === 'active' && (
                          <div className="flex shrink-0 flex-col gap-2">
                            <Button onClick={() => editPermissions(key)} disabled={Boolean(actionLoading)} variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                              Edit permissions
                            </Button>
                            <Button onClick={() => revokeKey(key)} disabled={Boolean(actionLoading)} variant="outline" className="border-red-500/30 bg-red-500/10 text-red-100 hover:bg-red-500/20">
                              Revoke
                            </Button>
                          </div>
                        )}
                      </div>
                      <div className="mt-4 flex flex-wrap gap-2">
                        {!key.scopes?.length && <span className="text-sm text-amber-200">No permissions granted</span>}
                        {(key.scopes || []).map((scope) => (
                          <span key={scope} className="rounded-full border border-white/10 bg-black/20 px-3 py-1 font-mono text-xs text-gray-300">{scope}</span>
                        ))}
                      </div>
                      {permissionsSaved === key.id && <p role="status" className="mt-4 text-sm text-emerald-200">Permissions saved.</p>}
                      {editingKeyId === key.id && (
                        <div className="mt-5 rounded-2xl border border-[#66a8ff]/30 bg-black/20 p-4">
                          <fieldset disabled={Boolean(actionLoading)}>
                            <legend className="font-semibold text-white">Permissions for {key.name}</legend>
                            <p className="mt-2 text-sm text-gray-400">Select what this key can access. Clearing every permission blocks all scoped API operations. Account and plan restrictions still apply.</p>
                            <div className="mt-4 grid gap-2 sm:grid-cols-2">
                              {allowedScopes.map((scope) => (
                                <label key={scope} className="flex items-center gap-3 rounded-xl border border-white/10 p-3 text-sm text-gray-300">
                                  <input type="checkbox" checked={editedScopes.includes(scope)} onChange={() => setEditedScopes((current) => current.includes(scope) ? current.filter((value) => value !== scope) : [...current, scope])} className="h-4 w-4 accent-[#0070f3]" />
                                  <span className="break-all font-mono text-xs">{scope}</span>
                                </label>
                              ))}
                            </div>
                            <Button type="button" variant="outline" onClick={() => setEditedScopes([])} className="mt-3 border-white/10 bg-white/5 text-white">Clear all</Button>
                          </fieldset>
                          {permissionsError && <p role="alert" className="mt-4 text-sm text-red-200">{permissionsError}</p>}
                          <div className="mt-4 flex flex-wrap gap-3">
                            <Button onClick={savePermissions} disabled={Boolean(actionLoading)} className="bg-[#0070f3] text-white hover:bg-[#0060d0]">
                              {actionLoading === `permissions-${key.id}` && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                              Save permissions
                            </Button>
                            <Button variant="outline" onClick={() => setEditingKeyId(null)} disabled={Boolean(actionLoading)} className="border-white/10 bg-white/5 text-white">Cancel</Button>
                          </div>
                        </div>
                      )}
                      <p className="mt-4 text-xs text-gray-500">Created {formatDate(key.created_at)} · Last used {formatDate(key.last_used_at)}</p>
                    </article>
                  ))}
                </div>
              </section>
            </div>
          )}
        </div>

        {grantingApp && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4">
            <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-white/10 bg-[#111] p-6 shadow-2xl">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm uppercase tracking-[0.22em] text-[#66a8ff]">Grant API key</p>
                  <h2 className="mt-2 font-unbounded text-2xl text-white">{grantingApp.project_name}</h2>
                </div>
                <Button variant="outline" onClick={() => setGrantingApp(null)} className="border-white/10 bg-white/5 text-white hover:bg-white/10">Close</Button>
              </div>

              {newKey?.key ? (
                <div className="mt-6 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5">
                  <p className="font-semibold text-emerald-100">Key granted. Save this now.</p>
                  <p className="mt-2 text-sm text-emerald-100/80">This raw key will not be shown again after this panel closes.</p>
                  <div className="mt-4 break-all rounded-xl border border-white/10 bg-black/40 p-4 font-mono text-sm text-white">
                    {newKey.key}
                  </div>
                  <Button onClick={copyKey} className="mt-4 bg-emerald-500 text-white hover:bg-emerald-600">
                    <Copy className="mr-2 h-4 w-4" />
                    Copy Key
                  </Button>
                </div>
              ) : (
                <div className="mt-6 space-y-4">
                  <Input value={grantForm.name} onChange={(e) => setGrantForm((current) => ({ ...current, name: e.target.value }))} placeholder="Key name" className="border-white/10 bg-black/30 text-white" />
                  <div className="grid grid-cols-2 gap-3">
                    {['test', 'live'].map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setGrantForm((current) => ({ ...current, mode }))}
                        className={`rounded-2xl border p-4 text-left text-sm ${grantForm.mode === mode ? 'border-[#66a8ff] bg-[#0070f3]/15 text-white' : 'border-white/10 bg-black/20 text-gray-400'}`}
                      >
                        <span className="block font-semibold capitalize">{mode}</span>
                        <span className="mt-1 block text-xs">trb_{mode}_...</span>
                      </button>
                    ))}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-white">Scopes</p>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {allowedScopes.map((scope) => (
                        <label key={scope} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-black/20 p-3 text-sm text-gray-300">
                          <input type="checkbox" checked={(grantForm.scopes || []).includes(scope)} onChange={() => toggleScope(scope)} className="h-4 w-4 accent-[#0070f3]" />
                          <span className="font-mono text-xs">{scope}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                  <textarea
                    value={grantForm.notes}
                    onChange={(e) => setGrantForm((current) => ({ ...current, notes: e.target.value }))}
                    placeholder="Internal notes"
                    className="min-h-24 w-full rounded-md border border-white/10 bg-black/30 px-3 py-3 text-sm text-white outline-none placeholder:text-gray-500 focus:border-[#0070f3]"
                  />
                  <Button onClick={grantKey} disabled={actionLoading === `grant-${grantingApp.id}`} className="w-full bg-emerald-500 text-white hover:bg-emerald-600">
                    {actionLoading === `grant-${grantingApp.id}` ? 'Granting...' : 'Grant API Key'}
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
