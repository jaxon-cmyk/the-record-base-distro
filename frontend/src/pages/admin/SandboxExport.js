import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Loader2, RefreshCw, Send } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { Button } from '../../components/ui/button';
import { adminAPI } from '../../lib/api';

const statusGuide = [
  ['200 Success', 'Request worked. For Delivery API tests, /me should usually return this.'],
  ['201 Created', 'Create request worked and a new Delivery API resource was created.'],
  ['401 Invalid or expired token', 'The response body can be {"message":"Unauthenticated"}. Reconnect OAuth.'],
  ['403 Missing required scope', 'Token is valid, but the OAuth scope is not enough for this API call.'],
  ['404 Not Found', 'Endpoint or release ID was not found in the Delivery API sandbox.'],
  ['422 Validation error', 'Payload shape or required field is wrong. Check the response body.'],
  ['500 Internal server error', 'Delivery API server failure. 502 here can mean our backend could not reach Delivery API.'],
];

function sanitizeProviderText(value) {
  return String(value || '')
    .replace(/api-sandbox\.toolost\.com/gi, 'sandbox.delivery-api.internal')
    .replace(/api\.toolost\.com/gi, 'delivery-api.internal')
    .replace(/too\s*lost/gi, 'Delivery API')
    .replace(/toolost/gi, 'provider');
}

function formatProviderJson(value) {
  return sanitizeProviderText(JSON.stringify(value, null, 2));
}

function StatusBadge({ response }) {
  if (!response?.status_code) {
    return <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs text-white/60">No response yet</span>;
  }
  const ok = response.ok || (response.status_code >= 200 && response.status_code < 300);
  return (
    <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${ok ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200' : 'border-red-400/30 bg-red-400/10 text-red-200'}`}>
      {response.status_code} {response.status_text || ''}
    </span>
  );
}

export default function AdminSandboxExport() {
  const [toolostStatus, setToolostStatus] = useState(null);
  const [toolostMessage, setToolostMessage] = useState('');
  const [toolostLoading, setToolostLoading] = useState(false);
  const [exportLoading, setExportLoading] = useState('');
  const [sandboxExports, setSandboxExports] = useState({ releases: [], logs: [] });
  const [selectedReleaseId, setSelectedReleaseId] = useState('');
  const [testResponse, setTestResponse] = useState(null);
  const [exportResult, setExportResult] = useState(null);

  const loadTooLostStatus = useCallback(async () => {
    const { data } = await adminAPI.getTooLostSandboxStatus();
    setToolostStatus(data);
  }, []);

  const loadSandboxExports = useCallback(async () => {
    const { data } = await adminAPI.getTooLostSandboxExports();
    setSandboxExports(data || { releases: [], logs: [] });
    setSelectedReleaseId((current) => (
      current && data?.releases?.some((release) => release.id === current)
        ? current
        : data?.releases?.[0]?.id || ''
    ));
  }, []);

  const loadPage = useCallback(async () => {
    setToolostMessage('');
    try {
      await Promise.all([loadTooLostStatus(), loadSandboxExports()]);
    } catch (error) {
      setToolostMessage(error.response?.data?.detail || error.message || 'Failed to load sandbox export.');
    }
  }, [loadSandboxExports, loadTooLostStatus]);

  useEffect(() => {
    loadPage();
    const params = new URLSearchParams(window.location.search);
    const callbackStatus = params.get('toolost');
    if (callbackStatus === 'connected') {
      setToolostMessage('Delivery API sandbox OAuth connected.');
      window.history.replaceState({}, document.title, window.location.pathname);
    }
    if (callbackStatus === 'error') {
      setToolostMessage(params.get('message') || 'Delivery API sandbox OAuth failed.');
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, [loadPage]);

  const connectTooLost = async (mode = 'authorize') => {
    setToolostLoading(true);
    setToolostMessage('');
    try {
      const { data } = await adminAPI.getTooLostSandboxAuthorizeUrl(mode);
      window.location.assign(data.authorize_url);
    } catch (error) {
      setToolostMessage(error.response?.data?.detail || error.message || 'Failed to create Delivery API authorization URL.');
      setToolostLoading(false);
    }
  };

  const refreshTooLost = async () => {
    setToolostLoading(true);
    setToolostMessage('');
    try {
      await adminAPI.refreshTooLostSandboxToken();
      await loadTooLostStatus();
      setToolostMessage('Delivery API sandbox token refreshed.');
    } catch (error) {
      setToolostMessage(error.response?.data?.detail || error.message || 'Failed to refresh Delivery API sandbox token.');
    } finally {
      setToolostLoading(false);
    }
  };

  const testTooLost = async () => {
    setToolostLoading(true);
    setToolostMessage('');
    setTestResponse(null);
    try {
      const { data } = await adminAPI.testTooLostSandboxMe();
      setTestResponse(data.response);
      setToolostMessage(`Delivery API /me test returned ${data.response?.status_code || ''} ${data.response?.status_text || ''}.`);
    } catch (error) {
      const detail = error.response?.data?.detail;
      setTestResponse(detail?.response || null);
      setToolostMessage(typeof detail === 'string' ? detail : detail?.message || error.message || 'Delivery API sandbox /me test failed.');
    } finally {
      setToolostLoading(false);
    }
  };

  const exportSelectedRelease = async () => {
    if (!selectedReleaseId) return;
    setExportLoading(selectedReleaseId);
    setToolostMessage('');
    setExportResult(null);
    try {
      const { data } = await adminAPI.exportTooLostSandboxRelease(selectedReleaseId);
      setExportResult(data);
      const response = data.response_payload;
      setToolostMessage(`Sandbox export returned ${response?.status_code || ''} ${response?.status_text || ''}.`);
      await loadSandboxExports();
    } catch (error) {
      const detail = error.response?.data?.detail;
      setToolostMessage(typeof detail === 'string' ? detail : detail?.message || error.message || 'Delivery API sandbox export failed.');
      if (detail?.response) {
        setExportResult({ response_payload: detail.response });
      }
    } finally {
      setExportLoading('');
    }
  };

  const selectedRelease = sandboxExports.releases.find((release) => release.id === selectedReleaseId);
  const latestResponse = exportResult?.response_payload || testResponse;
  const oauthHelper = toolostStatus?.connected
    ? 'OAuth token is stored. Test /me should return 200 OK.'
    : toolostStatus?.needs_oauth
      ? 'Client credentials are loaded. Click Connect to create the OAuth token.'
      : 'Client credentials are missing or the backend needs a restart after backend.env changes.';

  return (
    <Layout>
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-[0.22em] text-emerald-300">Delivery API Sandbox</p>
            <h1 className="mt-2 font-unbounded text-3xl font-bold text-white">Sandbox Export</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-white/60">
              Test Delivery API sandbox auth and send hidden sandbox releases to the sandbox API.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
              <Link to="/admin/export">Current export workflow</Link>
            </Button>
            <Button type="button" onClick={loadPage} variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
              <RefreshCw className="mr-2 h-4 w-4" />
              Reload
            </Button>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-6">
            <section className="rounded-lg border border-white/10 bg-white/[0.03] p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs uppercase tracking-[0.18em] text-white/45">Auth Test</p>
                  <h2 className="mt-2 font-unbounded text-xl font-semibold text-white">Delivery API OAuth</h2>
                  <p className="mt-2 text-sm text-white/60">
                    {oauthHelper}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" onClick={connectTooLost} disabled={toolostLoading || !toolostStatus?.client_id_configured} className="bg-white text-black hover:bg-white/90">
                    {toolostLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                    Connect
                  </Button>
                  <Button type="button" onClick={() => connectTooLost('register')} disabled={toolostLoading || !toolostStatus?.client_id_configured} variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
                    Register / Connect
                  </Button>
                  <Button type="button" onClick={testTooLost} disabled={toolostLoading || !toolostStatus?.connected} variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
                    Test /me
                  </Button>
                  <Button type="button" onClick={refreshTooLost} disabled={toolostLoading || !toolostStatus?.connected} variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
                    Refresh
                  </Button>
                </div>
              </div>

              <div className="mt-4 grid gap-3 text-sm md:grid-cols-3">
                <div className="rounded-lg border border-white/10 bg-black/20 p-3">
                  <p className="text-white/45">Client ID</p>
                  <p className="mt-1 font-mono text-white">{toolostStatus?.client_id_configured ? 'Configured' : 'Missing'}</p>
                </div>
                <div className="rounded-lg border border-white/10 bg-black/20 p-3">
                  <p className="text-white/45">Client Secret</p>
                  <p className="mt-1 font-mono text-white">{toolostStatus?.client_secret_configured ? 'Configured' : 'Missing'}</p>
                </div>
                <div className="rounded-lg border border-white/10 bg-black/20 p-3">
                  <p className="text-white/45">OAuth Token</p>
                  <p className="mt-1 font-mono text-white">{toolostStatus?.connected ? 'Connected' : 'Not connected'}</p>
                </div>
                <div className="rounded-lg border border-white/10 bg-black/20 p-3">
                  <p className="text-white/45">API Base URL</p>
                  <p className="mt-1 break-all font-mono text-white">{toolostStatus?.api_base_url || 'Not loaded'}</p>
                </div>
                <div className="rounded-lg border border-white/10 bg-black/20 p-3">
                  <p className="text-white/45">Redirect URI</p>
                  <p className="mt-1 break-all font-mono text-white">{toolostStatus?.redirect_uri || 'Not loaded'}</p>
                </div>
                <div className="rounded-lg border border-white/10 bg-black/20 p-3">
                  <p className="text-white/45">Token Expires</p>
                  <p className="mt-1 break-all font-mono text-white">{toolostStatus?.token?.expires_at || 'No token yet'}</p>
                </div>
              </div>
              {toolostStatus?.needs_oauth && (
                <div className="mt-4 rounded-lg border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-100">
                  Your backend.env secret is loaded, but no OAuth token has been stored yet. Click Connect, approve Delivery API, then you should return here with OAuth Token: Connected.
                </div>
              )}
              {testResponse && (
                <div className="mt-4">
                  <StatusBadge response={testResponse} />
                </div>
              )}
            </section>

            <section className="rounded-lg border border-white/10 bg-white/[0.03] p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs uppercase tracking-[0.18em] text-white/45">Export Test</p>
                  <h2 className="mt-2 font-unbounded text-xl font-semibold text-white">Send Release</h2>
                  <p className="mt-2 text-sm text-white/60">This calls `POST /releases` on the Delivery API sandbox API.</p>
                </div>
                <Button
                  type="button"
                  onClick={exportSelectedRelease}
                  disabled={!selectedReleaseId || !toolostStatus?.connected || Boolean(exportLoading)}
                  className="bg-emerald-500 text-black hover:bg-emerald-400"
                >
                  {exportLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                  Send export
                </Button>
              </div>

              <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,340px)_1fr]">
                <div className="space-y-3">
                  {sandboxExports.releases.length === 0 ? (
                    <div className="rounded-lg border border-white/10 bg-black/20 p-4 text-sm text-white/60">No hidden sandbox releases yet.</div>
                  ) : sandboxExports.releases.map((release) => (
                    <button
                      key={release.id}
                      type="button"
                      onClick={() => {
                        setSelectedReleaseId(release.id);
                        setExportResult(null);
                      }}
                      className={`w-full rounded-lg border p-4 text-left transition ${
                        release.id === selectedReleaseId
                          ? 'border-emerald-400/40 bg-emerald-400/10'
                          : 'border-white/10 bg-black/20 hover:bg-white/[0.04]'
                      }`}
                    >
                      <p className="font-semibold text-white">{release.title}</p>
                      <p className="mt-1 text-xs text-white/50">{release.primary_artists?.join(', ') || 'No artist'} • {release.status}</p>
                      {release.toolost_latest_export?.response_payload?.status_code && (
                        <p className="mt-2 text-xs text-white/45">
                          Last: {release.toolost_latest_export.response_payload.status_code} {release.toolost_latest_export.response_payload.status_text}
                        </p>
                      )}
                    </button>
                  ))}
                </div>

                <div className="min-w-0 rounded-lg border border-white/10 bg-black/20 p-4">
                  <h3 className="font-unbounded text-sm font-semibold text-white">Outgoing payload</h3>
                  <pre className="mt-3 max-h-96 overflow-auto rounded-lg border border-white/10 bg-black/30 p-3 text-xs text-white/70">
                    {selectedRelease?.toolost_export_payload
                      ? formatProviderJson(selectedRelease.toolost_export_payload)
                      : 'Select a sandbox release to preview the request.'}
                  </pre>
                </div>
              </div>
            </section>

            {latestResponse && (
              <section className="rounded-lg border border-white/10 bg-white/[0.03] p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-unbounded text-xl font-semibold text-white">Latest Response</h2>
                  <StatusBadge response={latestResponse} />
                </div>
                <pre className="mt-4 max-h-96 overflow-auto rounded-lg border border-white/10 bg-black/30 p-3 text-xs text-white/70">
                  {formatProviderJson(latestResponse)}
                </pre>
              </section>
            )}
          </div>

          <aside className="space-y-6">
            {toolostMessage && (
              <div className="rounded-lg border border-[#0070f3]/30 bg-[#0070f3]/10 p-4 text-sm text-blue-100">{sanitizeProviderText(toolostMessage)}</div>
            )}

            <section className="rounded-lg border border-white/10 bg-white/[0.03] p-5">
              <h2 className="font-unbounded text-lg font-semibold text-white">Status Codes</h2>
              <div className="mt-4 space-y-3">
                {statusGuide.map(([code, meaning]) => (
                  <div key={code} className="rounded-lg border border-white/10 bg-black/20 p-3">
                    <p className="font-mono text-sm text-white">{code}</p>
                    <p className="mt-1 text-xs leading-5 text-white/55">{meaning}</p>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-lg border border-white/10 bg-white/[0.03] p-5">
              <h2 className="font-unbounded text-lg font-semibold text-white">Recent Attempts</h2>
              <div className="mt-4 space-y-2">
                {sandboxExports.logs?.length ? sandboxExports.logs.slice(0, 8).map((log) => (
                  <div key={log.id} className="rounded-lg border border-white/10 bg-black/20 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm text-white">{log.release_title || log.release_id}</p>
                      {log.status === 'succeeded' ? <CheckCircle2 className="h-4 w-4 text-emerald-300" /> : <span className="text-xs text-red-300">Failed</span>}
                    </div>
                    {log.response_payload?.status_code && (
                      <p className="mt-1 text-xs text-white/45">{log.response_payload.status_code} {log.response_payload.status_text}</p>
                    )}
                  </div>
                )) : (
                  <p className="text-sm text-white/55">No sandbox export attempts yet.</p>
                )}
              </div>
            </section>
          </aside>
        </div>
      </div>
    </Layout>
  );
}
