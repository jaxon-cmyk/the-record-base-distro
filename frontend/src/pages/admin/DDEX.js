import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  FileArchive,
  FileCode2,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Store,
} from 'lucide-react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';

const statusConfig = {
  ready: {
    label: 'Ready',
    className: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  },
  missing_metadata: {
    label: 'Missing Metadata',
    className: 'border-amber-500/30 bg-amber-500/10 text-amber-200',
  },
  missing_assets: {
    label: 'Missing Assets',
    className: 'border-red-500/30 bg-red-500/10 text-red-300',
  },
  blocked_by_qc: {
    label: 'Blocked By QC',
    className: 'border-red-500/30 bg-red-500/10 text-red-300',
  },
  needs_codes: {
    label: 'Needs Codes',
    className: 'border-blue-500/30 bg-blue-500/10 text-blue-200',
  },
};

const dummyStoreStatusConfig = {
  received: 'border-blue-500/30 bg-blue-500/10 text-blue-200',
  reviewing: 'border-amber-500/30 bg-amber-500/10 text-amber-200',
  accepted: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  rejected: 'border-red-500/30 bg-red-500/10 text-red-300',
};

function statusBadge(status) {
  const config = statusConfig[status] || statusConfig.missing_metadata;
  return <Badge className={`${config.className} whitespace-nowrap`}>{config.label}</Badge>;
}

function dummyStoreBadge(delivery) {
  if (!delivery) {
    return <span className="text-sm text-white/35">Not sent</span>;
  }
  const status = delivery.status || 'received';
  return (
    <Badge className={`${dummyStoreStatusConfig[status] || dummyStoreStatusConfig.received} whitespace-nowrap capitalize`}>
      {status.replace(/_/g, ' ')}
    </Badge>
  );
}

function saveBlob(blob, filename) {
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

function ChecklistGroup({ title, items }) {
  if (!items.length) return null;
  return (
    <section className="rounded-xl border border-white/10 bg-white/[0.03]">
      <div className="border-b border-white/10 px-4 py-3">
        <h3 className="font-unbounded text-sm text-white">{title}</h3>
      </div>
      <div className="divide-y divide-white/5">
        {items.map((item) => {
          const passed = item.status === 'pass';
          return (
            <div key={`${item.group}-${item.key}`} className="flex items-start justify-between gap-3 px-4 py-3">
              <div>
                <p className="text-sm font-medium text-white">{item.label}</p>
                {item.reason && <p className="mt-1 text-xs text-white/50">{item.reason}</p>}
              </div>
              {passed ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function StatCard({ label, value, icon: Icon, tone = 'text-white' }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm text-white/50">{label}</p>
          <p className={`mt-3 text-3xl font-semibold ${tone}`}>{value}</p>
        </div>
        <Icon className="h-5 w-5 text-white/40" />
      </div>
    </div>
  );
}

export default function AdminDDEX() {
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [data, setData] = useState({
    summary: {},
    releases: [],
    profile: 'Generic ERN Readiness',
    sender_party_id: 'PA-DPIDA-2026041201-E',
  });
  const [selectedRelease, setSelectedRelease] = useState(null);
  const [preview, setPreview] = useState(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const { data: response } = await adminAPI.getDdexReleases();
      setData(response);
      setErrorMessage('');
    } catch (err) {
      console.error('Failed to load DDEX readiness:', err);
      setErrorMessage(err.response?.data?.detail || err.message || 'Failed to load DDEX readiness.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const selectedChecklist = useMemo(() => {
    const items = selectedRelease?.readiness?.checklist || [];
    return {
      metadata: items.filter((item) => item.group === 'metadata'),
      codes: items.filter((item) => item.group === 'codes'),
      assets: items.filter((item) => item.group === 'assets'),
      tracks: items.filter((item) => item.group === 'tracks'),
    };
  }, [selectedRelease]);

  const handlePreview = async (release) => {
    setActionLoading(`preview-${release.id}`);
    setSelectedRelease(release);
    try {
      const { data: response } = await adminAPI.previewDdexPackage(release.id);
      setPreview(response);
      setSuccessMessage('DDEX preview generated. This did not export or deliver the release.');
      await loadData();
    } catch (err) {
      console.error('Failed to generate DDEX preview:', err);
      setErrorMessage(err.response?.data?.detail || err.message || 'Failed to generate DDEX preview.');
    } finally {
      setActionLoading('');
    }
  };

  const handleDownload = async (release, type) => {
    setActionLoading(`${type}-${release.id}`);
    try {
      const response = type === 'xml'
        ? await adminAPI.downloadDdexXml(release.id)
        : await adminAPI.downloadDdexPackage(release.id);
      const safeTitle = (release.title || 'release').replace(/[^a-z0-9._-]+/gi, '-').replace(/^-|-$/g, '') || 'release';
      saveBlob(response.data, type === 'xml' ? `${safeTitle}-ddex.xml` : `${safeTitle}-ddex-package.zip`);
      setSuccessMessage(type === 'xml' ? 'DDEX XML downloaded.' : 'DDEX package downloaded.');
      await loadData();
    } catch (err) {
      console.error('Failed to download DDEX artifact:', err);
      setErrorMessage(err.response?.data?.detail || err.message || 'Failed to download DDEX artifact.');
    } finally {
      setActionLoading('');
    }
  };

  const handleSendDummyStore = async (release) => {
    setActionLoading(`dummy-${release.id}`);
    try {
      const { data: response } = await adminAPI.sendDdexToDummyStore(release.id);
      setSuccessMessage(response.message || 'Release sent to TRB Dummy Store.');
      if (response.delivery) {
        setSelectedRelease((current) => (
          current?.id === release.id
            ? { ...current, latest_dummy_store_delivery: response.delivery }
            : current
        ));
      }
      await loadData();
    } catch (err) {
      console.error('Failed to send DDEX package to dummy store:', err);
      setErrorMessage(err.response?.data?.detail || err.message || 'Failed to send DDEX package to dummy store.');
    } finally {
      setActionLoading('');
    }
  };

  const openDetails = (release) => {
    setSelectedRelease(release);
    setPreview(null);
  };

  const summary = data.summary || {};

  return (
    <Layout>
      <div className="space-y-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Badge className="border-blue-400/30 bg-blue-400/10 text-blue-200">
              {data.profile || 'Generic ERN Readiness'}
            </Badge>
            {data.sender_party_id && (
              <Badge className="ml-2 border-emerald-400/30 bg-emerald-400/10 text-emerald-200">
                DPID {data.sender_party_id}
              </Badge>
            )}
            <h1 className="mt-4 font-unbounded text-3xl font-bold text-white">DDEX Readiness</h1>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-white/60">
              Prepare releases for future store partnerships with ERN-style package checks, XML previews, and downloadable internal packages. Nothing here sends to a store or marks a release exported.
            </p>
          </div>
          <Button onClick={loadData} disabled={loading} className="bg-white text-black hover:bg-white/90">
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
            Refresh
          </Button>
        </div>

        {(errorMessage || successMessage) && (
          <div className={`rounded-xl border px-4 py-3 text-sm ${errorMessage ? 'border-red-500/30 bg-red-500/10 text-red-200' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'}`}>
            {errorMessage || successMessage}
          </div>
        )}

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <StatCard label="DDEX Ready" value={summary.ready || 0} icon={CheckCircle2} tone="text-emerald-300" />
          <StatCard label="Missing Metadata" value={summary.missing_metadata || 0} icon={AlertTriangle} tone="text-amber-200" />
          <StatCard label="Blocked By QC" value={summary.blocked_by_qc || 0} icon={ShieldAlert} tone="text-red-300" />
          <StatCard label="Dummy Store Deliveries" value={summary.dummy_store_deliveries || 0} icon={Store} tone="text-blue-200" />
        </div>

        <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
            <div>
              <h2 className="font-unbounded text-lg font-semibold text-white">Release Readiness</h2>
              <p className="mt-1 text-sm text-white/50">{summary.total || 0} pending or approved releases scanned</p>
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center px-6 py-16 text-white/60">
              <Loader2 className="mr-2 h-5 w-5 animate-spin" />
              Loading DDEX readiness...
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1080px] text-left">
                <thead className="border-b border-white/10 text-xs uppercase tracking-[0.18em] text-white/40">
                  <tr>
                    <th className="px-5 py-4 font-medium">Release</th>
                    <th className="px-5 py-4 font-medium">Artist</th>
                    <th className="px-5 py-4 font-medium">UPC</th>
                    <th className="px-5 py-4 font-medium">ISRCs</th>
                    <th className="px-5 py-4 font-medium">Moderation</th>
                    <th className="px-5 py-4 font-medium">DDEX Status</th>
                    <th className="px-5 py-4 font-medium">Dummy Store</th>
                    <th className="px-5 py-4 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {data.releases.map((release) => (
                    <tr key={release.id} className="align-middle">
                      <td className="px-5 py-4">
                        <button type="button" onClick={() => openDetails(release)} className="text-left">
                          <p className="font-medium text-white hover:text-blue-200">{release.title || 'Untitled Release'}</p>
                          <p className="mt-1 text-xs text-white/40">{release.release_date || 'No date'} - {release.status}</p>
                        </button>
                      </td>
                      <td className="px-5 py-4 text-sm text-white/70">{release.artist}</td>
                      <td className="px-5 py-4 text-sm text-white/70">{release.upc}</td>
                      <td className="px-5 py-4 text-sm text-white/70">{release.isrc_count}/{release.track_count}</td>
                      <td className="px-5 py-4 text-sm text-white/70">{release.moderation_status || 'PENDING'}</td>
                      <td className="px-5 py-4">{statusBadge(release.readiness?.status)}</td>
                      <td className="px-5 py-4">{dummyStoreBadge(release.latest_dummy_store_delivery)}</td>
                      <td className="px-5 py-4">
                        <div className="flex flex-wrap justify-end gap-2">
                          <Button size="sm" variant="outline" onClick={() => openDetails(release)} className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
                            <Eye className="mr-2 h-4 w-4" />
                            Check
                          </Button>
                          <Button size="sm" onClick={() => handlePreview(release)} disabled={actionLoading === `preview-${release.id}`} className="bg-blue-600 text-white hover:bg-blue-500">
                            {actionLoading === `preview-${release.id}` ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileCode2 className="mr-2 h-4 w-4" />}
                            Preview
                          </Button>
                          {release.readiness?.package_eligible && (
                            <>
                              <Button size="sm" variant="outline" onClick={() => handleDownload(release, 'xml')} disabled={actionLoading === `xml-${release.id}`} className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
                                <Download className="mr-2 h-4 w-4" />
                                XML
                              </Button>
                              <Button size="sm" variant="outline" onClick={() => handleDownload(release, 'zip')} disabled={actionLoading === `zip-${release.id}`} className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
                                <FileArchive className="mr-2 h-4 w-4" />
                                ZIP
                              </Button>
                              <Button size="sm" onClick={() => handleSendDummyStore(release)} disabled={actionLoading === `dummy-${release.id}`} className="bg-emerald-600 text-white hover:bg-emerald-500">
                                {actionLoading === `dummy-${release.id}` ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Store className="mr-2 h-4 w-4" />}
                                Send to Dummy Store
                              </Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {data.releases.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-5 py-12 text-center text-white/50">
                        No pending or approved releases are available for DDEX readiness.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <Dialog open={Boolean(selectedRelease)} onOpenChange={(open) => !open && setSelectedRelease(null)}>
        <DialogContent className="max-h-[88vh] max-w-5xl overflow-y-auto border-white/10 bg-[#111318] text-white">
          {selectedRelease && (
            <>
              <DialogHeader>
                <DialogTitle className="font-unbounded text-2xl">{selectedRelease.title}</DialogTitle>
                <DialogDescription className="text-white/50">
                  {selectedRelease.artist} - {selectedRelease.release_date || 'No release date'} {statusBadge(selectedRelease.readiness?.status)}
                </DialogDescription>
              </DialogHeader>

              <div className="grid gap-4 md:grid-cols-3">
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-white/40">UPC</p>
                  <p className="mt-2 text-lg font-semibold text-white">{selectedRelease.upc}</p>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-white/40">ISRCs</p>
                  <p className="mt-2 text-lg font-semibold text-white">{selectedRelease.isrc_count}/{selectedRelease.track_count}</p>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-white/40">Moderation</p>
                  <p className="mt-2 text-lg font-semibold text-white">{selectedRelease.moderation_status || 'PENDING'}</p>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 md:col-span-3">
                  <p className="text-xs uppercase tracking-[0.2em] text-white/40">Dummy Store</p>
                  <div className="mt-2">{dummyStoreBadge(selectedRelease.latest_dummy_store_delivery)}</div>
                </div>
              </div>

              {(selectedRelease.readiness?.blockers?.length > 0 || selectedRelease.readiness?.warnings?.length > 0) && (
                <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 p-4 text-sm text-amber-100">
                  {[...(selectedRelease.readiness.blockers || []), ...(selectedRelease.readiness.warnings || [])].map((item) => (
                    <p key={item}>{item}</p>
                  ))}
                </div>
              )}

              <div className="grid gap-4 lg:grid-cols-2">
                <ChecklistGroup title="Metadata" items={selectedChecklist.metadata} />
                <ChecklistGroup title="Codes" items={selectedChecklist.codes} />
                <ChecklistGroup title="Assets" items={selectedChecklist.assets} />
                <ChecklistGroup title="Tracks" items={selectedChecklist.tracks} />
              </div>

              {preview?.xml && (
                <section className="rounded-xl border border-white/10 bg-black/30">
                  <div className="border-b border-white/10 px-4 py-3">
                    <h3 className="font-unbounded text-sm text-white">XML Preview</h3>
                  </div>
                  <pre className="max-h-80 overflow-auto p-4 text-xs leading-5 text-blue-100">{preview.xml}</pre>
                </section>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
                <Button asChild variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
                  <Link to={`/admin/releases?releaseId=${encodeURIComponent(selectedRelease.id)}`}>Open Release</Link>
                </Button>
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => handlePreview(selectedRelease)} disabled={actionLoading === `preview-${selectedRelease.id}`} className="bg-blue-600 text-white hover:bg-blue-500">
                    {actionLoading === `preview-${selectedRelease.id}` ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileCode2 className="mr-2 h-4 w-4" />}
                    Generate DDEX Preview
                  </Button>
                  {selectedRelease.readiness?.package_eligible && (
                    <>
                      <Button variant="outline" onClick={() => handleDownload(selectedRelease, 'xml')} className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
                        <Download className="mr-2 h-4 w-4" />
                        Download XML
                      </Button>
                      <Button variant="outline" onClick={() => handleDownload(selectedRelease, 'zip')} className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
                        <FileArchive className="mr-2 h-4 w-4" />
                        Download Package
                      </Button>
                      <Button onClick={() => handleSendDummyStore(selectedRelease)} disabled={actionLoading === `dummy-${selectedRelease.id}`} className="bg-emerald-600 text-white hover:bg-emerald-500">
                        {actionLoading === `dummy-${selectedRelease.id}` ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Store className="mr-2 h-4 w-4" />}
                        Send to Dummy Store
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Layout>
  );
}
