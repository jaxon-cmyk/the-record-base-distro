import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Inbox,
  Loader2,
  RefreshCw,
  Send,
  Store,
  XCircle,
} from 'lucide-react';
import { adminAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Textarea } from '../components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';

const statusStyles = {
  received: 'border-blue-500/30 bg-blue-500/10 text-blue-200',
  reviewing: 'border-amber-500/30 bg-amber-500/10 text-amber-200',
  accepted: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  rejected: 'border-red-500/30 bg-red-500/10 text-red-300',
};

function formatDateTime(value) {
  if (!value) return 'Not set';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString();
}

function StatusBadge({ status }) {
  const normalized = status || 'received';
  return (
    <Badge className={`${statusStyles[normalized] || statusStyles.received} capitalize`}>
      {normalized.replace(/_/g, ' ')}
    </Badge>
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

function SnapshotBlock({ title, children }) {
  return (
    <section className="rounded-xl border border-white/10 bg-white/[0.03]">
      <div className="border-b border-white/10 px-4 py-3">
        <h3 className="font-unbounded text-sm text-white">{title}</h3>
      </div>
      {children}
    </section>
  );
}

export default function DummyStoreDashboard() {
  const { user, logout } = useAuth();
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [data, setData] = useState({ summary: {}, deliveries: [] });
  const [selectedDelivery, setSelectedDelivery] = useState(null);
  const [rejectReason, setRejectReason] = useState('');

  const loadData = async () => {
    setLoading(true);
    try {
      const { data: response } = await adminAPI.getDummyStoreDeliveries();
      setData(response);
      setErrorMessage('');
    } catch (err) {
      console.error('Failed to load dummy store deliveries:', err);
      setErrorMessage(err.response?.data?.detail || err.message || 'Failed to load dummy store deliveries.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openDelivery = async (delivery) => {
    setActionLoading(`open-${delivery.id}`);
    setRejectReason('');
    try {
      if (delivery.status === 'received') {
        await adminAPI.markDummyStoreDeliveryReviewing(delivery.id);
      }
      const { data: response } = await adminAPI.getDummyStoreDelivery(delivery.id);
      setSelectedDelivery(response);
      await loadData();
      setErrorMessage('');
    } catch (err) {
      console.error('Failed to open dummy store delivery:', err);
      setErrorMessage(err.response?.data?.detail || err.message || 'Failed to open dummy store delivery.');
    } finally {
      setActionLoading('');
    }
  };

  const acceptDelivery = async (delivery) => {
    setActionLoading(`accept-${delivery.id}`);
    try {
      const { data: response } = await adminAPI.acceptDummyStoreDelivery(delivery.id);
      setSelectedDelivery(response.delivery);
      setSuccessMessage('Delivery accepted. Release moved to dummy_store_accepted.');
      await loadData();
    } catch (err) {
      console.error('Failed to accept dummy store delivery:', err);
      setErrorMessage(err.response?.data?.detail || err.message || 'Failed to accept dummy store delivery.');
    } finally {
      setActionLoading('');
    }
  };

  const rejectDelivery = async (delivery) => {
    if (!rejectReason.trim()) {
      setErrorMessage('Add a rejection reason before rejecting this delivery.');
      return;
    }
    setActionLoading(`reject-${delivery.id}`);
    try {
      const { data: response } = await adminAPI.rejectDummyStoreDelivery(delivery.id, rejectReason.trim());
      setSelectedDelivery(response.delivery);
      setSuccessMessage('Delivery rejected and release was marked store_rejected.');
      await loadData();
    } catch (err) {
      console.error('Failed to reject dummy store delivery:', err);
      setErrorMessage(err.response?.data?.detail || err.message || 'Failed to reject dummy store delivery.');
    } finally {
      setActionLoading('');
    }
  };

  const manifestFiles = useMemo(() => selectedDelivery?.manifest_snapshot?.files || [], [selectedDelivery]);
  const readiness = selectedDelivery?.readiness_snapshot || {};
  const summary = data.summary || {};

  return (
    <div className="min-h-screen bg-[#050505] text-white">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-black/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-blue-400/30 bg-blue-500/15 text-blue-200">
              <Store className="h-5 w-5" />
            </div>
            <div>
              <p className="font-unbounded text-lg font-semibold">TRB Dummy Store</p>
              <p className="text-xs text-white/45">Sandbox DSP intake portal</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Badge className="border-white/10 bg-white/[0.04] text-white/70">{user?.name || user?.email || 'Staff'}</Badge>
            <Button onClick={loadData} disabled={loading} variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
              {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
              Refresh
            </Button>
            <Button onClick={logout} variant="ghost" className="text-white/60 hover:bg-white/[0.06] hover:text-white">
              Sign out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-5 py-8">
        <div className="mb-8">
          <Badge className="border-amber-400/30 bg-amber-400/10 text-amber-200">Internal sandbox only</Badge>
          <h1 className="mt-4 font-unbounded text-3xl font-bold">Store Delivery Inbox</h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-white/60">
            Review test DDEX deliveries sent from The Record Base. Accepting here marks the release as dummy_store_accepted, not live distributed.
          </p>
        </div>

        {(errorMessage || successMessage) && (
          <div className={`mb-6 rounded-xl border px-4 py-3 text-sm ${errorMessage ? 'border-red-500/30 bg-red-500/10 text-red-200' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'}`}>
            {errorMessage || successMessage}
          </div>
        )}

        <div className="mb-8 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Received" value={summary.received || 0} icon={Inbox} tone="text-blue-200" />
          <StatCard label="Reviewing" value={summary.reviewing || 0} icon={Eye} tone="text-amber-200" />
          <StatCard label="Accepted" value={summary.accepted || 0} icon={CheckCircle2} tone="text-emerald-300" />
          <StatCard label="Rejected" value={summary.rejected || 0} icon={XCircle} tone="text-red-300" />
        </div>

        <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
          <div className="border-b border-white/10 px-5 py-4">
            <h2 className="font-unbounded text-lg font-semibold">Deliveries</h2>
            <p className="mt-1 text-sm text-white/50">{summary.total || 0} dummy deliveries received</p>
          </div>
          {loading ? (
            <div className="flex items-center justify-center px-6 py-16 text-white/60">
              <Loader2 className="mr-2 h-5 w-5 animate-spin" />
              Loading dummy store deliveries...
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] text-left">
                <thead className="border-b border-white/10 text-xs uppercase tracking-[0.18em] text-white/40">
                  <tr>
                    <th className="px-5 py-4 font-medium">Release</th>
                    <th className="px-5 py-4 font-medium">Artist</th>
                    <th className="px-5 py-4 font-medium">UPC</th>
                    <th className="px-5 py-4 font-medium">Tracks</th>
                    <th className="px-5 py-4 font-medium">Received</th>
                    <th className="px-5 py-4 font-medium">Status</th>
                    <th className="px-5 py-4 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {data.deliveries.map((delivery) => (
                    <tr key={delivery.id}>
                      <td className="px-5 py-4">
                        <p className="font-medium text-white">{delivery.release_title}</p>
                        <p className="mt-1 text-xs text-white/40">{delivery.ddex_profile}</p>
                      </td>
                      <td className="px-5 py-4 text-sm text-white/70">{delivery.artist_name}</td>
                      <td className="px-5 py-4 text-sm text-white/70">{delivery.upc || 'Not Assigned'}</td>
                      <td className="px-5 py-4 text-sm text-white/70">{delivery.isrc_count}/{delivery.track_count}</td>
                      <td className="px-5 py-4 text-sm text-white/70">{formatDateTime(delivery.created_at)}</td>
                      <td className="px-5 py-4"><StatusBadge status={delivery.status} /></td>
                      <td className="px-5 py-4 text-right">
                        <Button size="sm" onClick={() => openDelivery(delivery)} disabled={actionLoading === `open-${delivery.id}`} className="bg-white text-black hover:bg-white/90">
                          {actionLoading === `open-${delivery.id}` ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Eye className="mr-2 h-4 w-4" />}
                          Open
                        </Button>
                      </td>
                    </tr>
                  ))}
                  {data.deliveries.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-5 py-12 text-center text-white/50">
                        No dummy store deliveries yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>

      <Dialog open={Boolean(selectedDelivery)} onOpenChange={(open) => !open && setSelectedDelivery(null)}>
        <DialogContent className="max-h-[88vh] max-w-6xl overflow-y-auto border-white/10 bg-[#111318] text-white">
          {selectedDelivery && (
            <>
              <DialogHeader>
                <DialogTitle className="font-unbounded text-2xl">{selectedDelivery.release_title}</DialogTitle>
                <DialogDescription className="text-white/50">
                  {selectedDelivery.artist_name} - Received {formatDateTime(selectedDelivery.created_at)} <StatusBadge status={selectedDelivery.status} />
                </DialogDescription>
              </DialogHeader>

              <div className="grid gap-4 md:grid-cols-4">
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-white/40">UPC</p>
                  <p className="mt-2 text-lg font-semibold">{selectedDelivery.upc || 'Not Assigned'}</p>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-white/40">ISRCs</p>
                  <p className="mt-2 text-lg font-semibold">{selectedDelivery.isrc_count}/{selectedDelivery.track_count}</p>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-white/40">Readiness</p>
                  <p className="mt-2 text-lg font-semibold capitalize">{(readiness.status || 'unknown').replace(/_/g, ' ')}</p>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-white/40">Reviewed</p>
                  <p className="mt-2 text-sm font-semibold">{selectedDelivery.reviewed_by || 'Not reviewed'}</p>
                </div>
              </div>

              {selectedDelivery.rejection_reason && (
                <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">
                  {selectedDelivery.rejection_reason}
                </div>
              )}

              <div className="grid gap-4 lg:grid-cols-2">
                <SnapshotBlock title="Package Manifest">
                  <div className="divide-y divide-white/5">
                    {manifestFiles.map((file) => (
                      <div key={file.path} className="flex items-center justify-between gap-3 px-4 py-3">
                        <div>
                          <p className="text-sm font-medium text-white">{file.path}</p>
                          <p className="mt-1 text-xs text-white/45">{file.type}</p>
                        </div>
                        {file.available ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                        ) : (
                          <AlertTriangle className="h-4 w-4 text-amber-300" />
                        )}
                      </div>
                    ))}
                  </div>
                </SnapshotBlock>
                <SnapshotBlock title="Readiness Snapshot">
                  <div className="space-y-3 p-4 text-sm text-white/70">
                    <p>Missing metadata: {(readiness.missing_metadata || []).join(', ') || 'None'}</p>
                    <p>Missing assets: {(readiness.missing_assets || []).join(', ') || 'None'}</p>
                    <p>Missing codes: {(readiness.missing_codes || []).join(', ') || 'None'}</p>
                    <p>Warnings: {(readiness.warnings || []).join(', ') || 'None'}</p>
                  </div>
                </SnapshotBlock>
              </div>

              <SnapshotBlock title="DDEX XML Snapshot">
                <pre className="max-h-80 overflow-auto p-4 text-xs leading-5 text-blue-100">{selectedDelivery.xml_snapshot}</pre>
              </SnapshotBlock>

              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <p className="text-sm font-semibold text-white">Reject delivery</p>
                <Textarea
                  value={rejectReason}
                  onChange={(event) => setRejectReason(event.target.value)}
                  placeholder="Explain what the dummy store rejected..."
                  className="mt-3 min-h-[90px] border-white/10 bg-black/30 text-white"
                />
              </div>

              <div className="flex flex-wrap justify-end gap-3 border-t border-white/10 pt-4">
                <Button
                  onClick={() => rejectDelivery(selectedDelivery)}
                  disabled={actionLoading === `reject-${selectedDelivery.id}` || selectedDelivery.status === 'rejected'}
                  variant="outline"
                  className="border-red-500/30 bg-red-500/10 text-red-200 hover:bg-red-500/20"
                >
                  {actionLoading === `reject-${selectedDelivery.id}` ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <XCircle className="mr-2 h-4 w-4" />}
                  Reject Delivery
                </Button>
                <Button
                  onClick={() => acceptDelivery(selectedDelivery)}
                  disabled={actionLoading === `accept-${selectedDelivery.id}` || selectedDelivery.status === 'accepted'}
                  className="bg-emerald-600 text-white hover:bg-emerald-500"
                >
                  {actionLoading === `accept-${selectedDelivery.id}` ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                  Accept Delivery
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
