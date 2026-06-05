import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Disc3,
  Eye,
  Inbox,
  Loader2,
  Music2,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Store,
  XCircle,
} from 'lucide-react';
import { adminAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Textarea } from '../components/ui/textarea';
import VerifiedBadge from '../components/VerifiedBadge';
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

function getReleaseSnapshot(delivery) {
  return delivery?.release_snapshot || delivery || {};
}

function getArtworkUrl(delivery) {
  const release = getReleaseSnapshot(delivery);
  return release.artwork_url || release.artwork_external_url || delivery?.artwork_url || '';
}

function getResources(delivery) {
  const release = getReleaseSnapshot(delivery);
  if (Array.isArray(delivery?.tracks)) return delivery.tracks;
  return Array.isArray(release.resources) ? release.resources : [];
}

function DeliveryTable({ loading, data, summary, actionLoading, openDelivery }) {
  return (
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
              {(data.deliveries || []).map((delivery) => (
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
              {(!data.deliveries || data.deliveries.length === 0) && (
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
  );
}

function StoreReleaseDialog({ delivery, playingTrackKey, onToggleTrack, onClose }) {
  const release = getReleaseSnapshot(delivery);
  const artworkUrl = getArtworkUrl(delivery);
  const resources = getResources(delivery);
  const title = delivery?.release_title || delivery?.title || release?.title || 'Untitled release';
  const artistName = delivery?.artist_name || release?.artist_name || 'Unknown artist';

  return (
    <Dialog open={Boolean(delivery)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[88vh] max-w-5xl overflow-y-auto border-white/10 bg-[#111318] text-white">
        {delivery && (
          <>
            <DialogHeader>
              <DialogTitle className="font-unbounded text-2xl">{title}</DialogTitle>
              <DialogDescription className="text-white/50">
                {artistName} • {release.label_name || 'The Record Base'} • Private dummy store playback
              </DialogDescription>
            </DialogHeader>

            <div className="grid gap-6 md:grid-cols-[260px_1fr]">
              <div>
                <div className="aspect-square overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04]">
                  {artworkUrl ? (
                    <img src={artworkUrl} alt={`${title} artwork`} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <Music2 className="h-20 w-20 text-white/20" />
                    </div>
                  )}
                </div>
                <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm text-white/60">
                  <p>UPC: <span className="text-white">{delivery.upc || 'Not Assigned'}</span></p>
                      <p className="mt-2">Release date: <span className="text-white">{release.release_date || 'Not set'}</span></p>
                      <p className="mt-2">DDEX profile: <span className="text-white">{delivery.ddex_profile}</span></p>
                </div>
              </div>

              <div>
                <h3 className="font-unbounded text-lg text-white">Tracks</h3>
                <div className="mt-4 divide-y divide-white/5 overflow-hidden rounded-2xl border border-white/10 bg-black/20">
                  {resources.map((resource, index) => {
                    const key = `${delivery.id}:${resource.resource_reference || resource.track_number || resource.title}`;
                    const isPlaying = playingTrackKey === key;
                    return (
                      <div key={key} className="grid gap-3 px-4 py-4 md:grid-cols-[44px_1fr_auto] md:items-center">
                        <button
                          type="button"
                          onClick={() => onToggleTrack(delivery, resource)}
                          className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500 text-black hover:bg-emerald-400"
                        >
                          {isPlaying ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
                        </button>
                        <div>
                          <p className="font-medium text-white">{index + 1}. {resource.title || 'Untitled track'}</p>
                          <p className="mt-1 text-xs text-white/45">{resource.isrc || 'No ISRC'} - {(resource.artists || []).join(', ') || artistName}</p>
                          {isPlaying && resource.audio_url && (
                            <audio className="mt-3 w-full" src={resource.audio_url} controls autoPlay />
                          )}
                        </div>
                        <Badge className="w-fit border-white/10 bg-white/[0.04] text-white/60">
                          {resource.explicit ? 'Explicit' : 'Clean'}
                        </Badge>
                      </div>
                    );
                  })}
                  {resources.length === 0 && (
                    <div className="px-4 py-10 text-center text-white/45">
                      This package does not include track resources.
                    </div>
                  )}
                </div>

                <div className="mt-5 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4 text-sm text-emerald-100">
                  This is sandbox playback only. It proves the accepted DDEX package can render like a store listing without sending anything to a real DSP.
                </div>
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function DummyStoreDashboard() {
  const { user, logout } = useAuth();
  const [activeView, setActiveView] = useState('store');
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [data, setData] = useState({ summary: {}, deliveries: [] });
  const [storeData, setStoreData] = useState({ summary: {}, releases: [] });
  const [claimData, setClaimData] = useState({ claims: [] });
  const [claimDashboard, setClaimDashboard] = useState({ summary: {}, artists: [], releases: [], claims: [] });
  const [selectedDelivery, setSelectedDelivery] = useState(null);
  const [selectedStoreRelease, setSelectedStoreRelease] = useState(null);
  const [playingTrackKey, setPlayingTrackKey] = useState('');
  const [catalogSearch, setCatalogSearch] = useState('');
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

  const openStoreRelease = async (release) => {
    setActionLoading(`store-${release.id}`);
    try {
      const { data: response } = await adminAPI.getStoreRelease(release.id || release.release_id);
      setSelectedStoreRelease(response);
      setErrorMessage('');
    } catch (err) {
      console.error('Failed to open TRB Store release:', err);
      setErrorMessage(err.response?.data?.detail || err.message || 'Failed to open TRB Store release.');
    } finally {
      setActionLoading('');
    }
  };

  const backfillStore = async () => {
    setActionLoading('backfill-store');
    setSuccessMessage('');
    setErrorMessage('');
    try {
      const { data: response } = await adminAPI.backfillStoreReleases();
      setSuccessMessage(`${response.synced_count || 0} releases synced into TRB Store.`);
      await loadData();
    } catch (err) {
      console.error('Failed to backfill TRB Store:', err);
      setErrorMessage(err.response?.data?.detail || err.message || 'Failed to backfill TRB Store.');
    } finally {
      setActionLoading('');
    }
  };

  const reviewClaim = async (claim, status) => {
    setActionLoading(`claim-${claim.id}-${status}`);
    try {
      await adminAPI.reviewStoreClaim(claim.id, { status, note: status === 'approved' ? 'Approved from TRB Store dashboard.' : 'Updated from TRB Store dashboard.' });
      await loadData();
      setSuccessMessage(`Claim ${status}.`);
    } catch (err) {
      console.error('Failed to review TRB Store claim:', err);
      setErrorMessage(err.response?.data?.detail || err.message || 'Failed to review claim.');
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
  const acceptedDeliveries = useMemo(
    () => (data.deliveries || []).filter((delivery) => delivery.status === 'accepted'),
    [data.deliveries]
  );
  const catalogDeliveries = useMemo(() => {
    const query = catalogSearch.trim().toLowerCase();
    if (!query) return acceptedDeliveries;
    return acceptedDeliveries.filter((delivery) => [
      delivery.release_title,
      delivery.artist_name,
      delivery.upc,
      getReleaseSnapshot(delivery).label_name,
    ].filter(Boolean).some((value) => String(value).toLowerCase().includes(query)));
  }, [acceptedDeliveries, catalogSearch]);

  const toggleTrack = async (delivery, resource) => {
    const audioUrl = resource?.audio_url;
    if (!audioUrl) {
      setErrorMessage('This test track does not have a streamable audio URL in the DDEX package.');
      return;
    }
    const key = `${delivery.id}:${resource.resource_reference || resource.track_number || resource.title}`;
    setPlayingTrackKey((current) => (current === key ? '' : key));
  };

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
          <div className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] p-1">
            <button
              type="button"
              onClick={() => setActiveView('store')}
              className={`rounded-full px-4 py-2 text-sm font-medium transition ${activeView === 'store' ? 'bg-white text-black' : 'text-white/65 hover:bg-white/10 hover:text-white'}`}
            >
              Store
            </button>
            <button
              type="button"
              onClick={() => setActiveView('review')}
              className={`rounded-full px-4 py-2 text-sm font-medium transition ${activeView === 'review' ? 'bg-white text-black' : 'text-white/65 hover:bg-white/10 hover:text-white'}`}
            >
              DDEX Review
            </button>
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
        {(errorMessage || successMessage) && (
          <div className={`mb-6 rounded-xl border px-4 py-3 text-sm ${errorMessage ? 'border-red-500/30 bg-red-500/10 text-red-200' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'}`}>
            {errorMessage || successMessage}
          </div>
        )}

        {activeView === 'store' ? (
          <>
            <section className="mb-8 overflow-hidden rounded-[28px] border border-white/10 bg-[radial-gradient(circle_at_20%_10%,rgba(29,185,84,0.24),transparent_32%),linear-gradient(135deg,#111318,#050505_65%)] p-6 md:p-8">
              <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
                <div>
                  <Badge className="border-emerald-400/30 bg-emerald-400/10 text-emerald-200">TRB Dummy Store</Badge>
                  <h1 className="mt-4 font-unbounded text-4xl font-bold md:text-5xl">Test the store like a real DSP.</h1>
                  <p className="mt-4 max-w-3xl text-sm leading-6 text-white/65">
                    Accepted DDEX packages appear here as a private streaming-style catalog so TRB can test artwork, metadata, tracks, and store review flow before real partner delivery.
                  </p>
                </div>
                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
                    <p className="text-2xl font-semibold">{acceptedDeliveries.length}</p>
                    <p className="text-xs text-white/45">Live tests</p>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
                    <p className="text-2xl font-semibold">{summary.received || 0}</p>
                    <p className="text-xs text-white/45">Inbox</p>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
                    <p className="text-2xl font-semibold">{summary.rejected || 0}</p>
                    <p className="text-xs text-white/45">Rejected</p>
                  </div>
                </div>
              </div>
            </section>

            <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div>
                <h2 className="font-unbounded text-2xl font-semibold">Store Catalog</h2>
                <p className="mt-1 text-sm text-white/50">Only accepted dummy store deliveries are playable here.</p>
              </div>
              <div className="relative w-full md:w-80">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
                  <input
                    value={catalogSearch}
                    onChange={(event) => setCatalogSearch(event.target.value)}
                    placeholder="Search releases..."
                    className="h-11 w-full rounded-full border border-white/10 bg-white/[0.04] pl-10 pr-4 text-sm text-white outline-none transition focus:border-emerald-400/40"
                  />
              </div>
            </div>

            {loading ? (
              <div className="flex items-center justify-center px-6 py-16 text-white/60">
                <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                Loading store catalog...
              </div>
            ) : catalogDeliveries.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.03] p-10 text-center text-white/50">
                <Disc3 className="mx-auto mb-4 h-10 w-10 text-white/25" />
                Accept a DDEX delivery in DDEX Review and it will show up in this test store catalog.
              </div>
            ) : (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {catalogDeliveries.map((delivery) => {
                  const release = getReleaseSnapshot(delivery);
                  const artworkUrl = getArtworkUrl(delivery);
                  const resources = getResources(delivery);
                  const firstTrack = resources[0];
                  return (
                    <button
                      key={delivery.id}
                      type="button"
                      onClick={() => setSelectedStoreRelease(delivery)}
                      className="group overflow-hidden rounded-2xl border border-white/10 bg-white/[0.035] text-left transition hover:-translate-y-0.5 hover:border-emerald-400/35 hover:bg-white/[0.06]"
                    >
                      <div className="relative aspect-square bg-white/[0.04]">
                        {artworkUrl ? (
                          <img src={artworkUrl} alt={`${delivery.release_title} artwork`} className="h-full w-full object-cover" />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center">
                            <Music2 className="h-16 w-16 text-white/20" />
                          </div>
                        )}
                        <span
                          role="button"
                          tabIndex={0}
                          onClick={(event) => {
                            event.stopPropagation();
                            toggleTrack(delivery, firstTrack);
                          }}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              event.stopPropagation();
                              toggleTrack(delivery, firstTrack);
                            }
                          }}
                          className="absolute bottom-4 right-4 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500 text-black opacity-0 shadow-xl transition group-hover:opacity-100"
                        >
                          {playingTrackKey.startsWith(`${delivery.id}:`) ? <Pause className="h-5 w-5 fill-current" /> : <Play className="h-5 w-5 fill-current" />}
                        </span>
                      </div>
                      <div className="p-4">
                        <div className="flex items-center gap-1">
                          <p className="truncate text-base font-semibold text-white">{delivery.release_title}</p>
                        </div>
                        <p className="mt-1 truncate text-sm text-white/55">{delivery.artist_name}</p>
                        <p className="mt-3 text-xs text-white/35">{resources.length || delivery.track_count || 0} tracks • {release.label_name || 'The Record Base'}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        ) : activeView === 'claims' ? (
          <>
            <div className="mb-8">
              <Badge className="border-emerald-400/30 bg-emerald-400/10 text-emerald-200">Instant Claim</Badge>
              <h1 className="mt-4 font-unbounded text-3xl font-bold">Artist Claims</h1>
              <p className="mt-3 max-w-3xl text-sm leading-6 text-white/60">Known release owners are auto-claimed. Imported or ambiguous releases can be reviewed here.</p>
            </div>
            <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
              <table className="w-full min-w-[900px] text-left">
                <thead className="border-b border-white/10 text-xs uppercase tracking-[0.18em] text-white/40">
                  <tr>
                    <th className="px-5 py-4 font-medium">Artist</th>
                    <th className="px-5 py-4 font-medium">Release</th>
                    <th className="px-5 py-4 font-medium">Claimant</th>
                    <th className="px-5 py-4 font-medium">Status</th>
                    <th className="px-5 py-4 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {(claimData.claims || []).map((claim) => (
                    <tr key={claim.id}>
                      <td className="px-5 py-4 text-white">{claim.artist_name}</td>
                      <td className="px-5 py-4 text-white/70">{claim.release_title || claim.release_id || 'Artist profile claim'}</td>
                      <td className="px-5 py-4 text-white/60">{claim.claimant_email || claim.claimant_user_id || 'Auto claim'}</td>
                      <td className="px-5 py-4"><StatusBadge status={claim.status || 'pending'} /></td>
                      <td className="px-5 py-4 text-right">
                        <div className="flex justify-end gap-2">
                          <Button size="sm" onClick={() => reviewClaim(claim, 'approved')} disabled={claim.status === 'approved' || actionLoading === `claim-${claim.id}-approved`} className="bg-emerald-600 text-white hover:bg-emerald-500">Approve</Button>
                          <Button size="sm" onClick={() => reviewClaim(claim, 'rejected')} disabled={claim.status === 'rejected' || actionLoading === `claim-${claim.id}-rejected`} variant="outline" className="border-red-500/30 text-red-200 hover:bg-red-500/10">Reject</Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {(!claimData.claims || claimData.claims.length === 0) && (
                    <tr><td colSpan={5} className="px-5 py-12 text-center text-white/50">No store claims yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        ) : activeView === 'guide' ? (
          <>
            <div className="mb-8">
              <Badge className="border-blue-400/30 bg-blue-400/10 text-blue-200">Verified by The Record Base</Badge>
              <h1 className="mt-4 font-unbounded text-3xl font-bold">Badge Progress</h1>
              <p className="mt-3 max-w-3xl text-sm leading-6 text-white/60">Claimed artists earn the TRB badge after reaching 10 unique monthly TRB Store listeners.</p>
            </div>
            <div className="grid gap-5 lg:grid-cols-3">
              <StatCard label="Status" value={claimDashboard.summary?.status || 'Not claimed'} icon={CheckCircle2} tone="text-emerald-300" />
              <StatCard label="Monthly listeners" value={Number(claimDashboard.summary?.monthly_listener_count || 0).toLocaleString()} icon={Radio} tone="text-blue-200" />
              <StatCard label="Remaining" value={Number(claimDashboard.summary?.remaining_listeners || 10).toLocaleString()} icon={Sparkles} tone="text-amber-200" />
            </div>
            <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.03] p-6">
              <div className="h-3 overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.min(100, (Number(claimDashboard.summary?.monthly_listener_count || 0) / 10) * 100)}%` }} />
              </div>
              <div className="mt-6 grid gap-4 md:grid-cols-4">
                {['Not claimed', 'Claimed', 'Eligible', 'Verified'].map((step) => (
                  <div key={step} className="rounded-xl border border-white/10 bg-black/20 p-4">
                    <p className="font-semibold text-white">{step}</p>
                    <p className="mt-2 text-xs leading-5 text-white/50">
                      {step === 'Not claimed' && 'Submit or receive an auto-claim for an artist profile.'}
                      {step === 'Claimed' && 'Your artist profile is attached to a TRB account.'}
                      {step === 'Eligible' && 'Reach 10 unique monthly listeners in the TRB Store.'}
                      {step === 'Verified' && 'The Verified by The Record Base badge appears on the profile.'}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="mb-8">
              <Badge className="border-amber-400/30 bg-amber-400/10 text-amber-200">Internal sandbox only</Badge>
              <h1 className="mt-4 font-unbounded text-3xl font-bold">DDEX Review Inbox</h1>
              <p className="mt-3 max-w-3xl text-sm leading-6 text-white/60">
                Review test DDEX deliveries sent from The Record Base. Accepting here publishes the release into the private dummy store catalog and marks it dummy_store_accepted.
              </p>
            </div>

            <div className="mb-8 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              <StatCard label="Received" value={summary.received || 0} icon={Inbox} tone="text-blue-200" />
              <StatCard label="Reviewing" value={summary.reviewing || 0} icon={Eye} tone="text-amber-200" />
              <StatCard label="Accepted" value={summary.accepted || 0} icon={CheckCircle2} tone="text-emerald-300" />
              <StatCard label="Rejected" value={summary.rejected || 0} icon={XCircle} tone="text-red-300" />
            </div>

            <DeliveryTable
              loading={loading}
              data={data}
              summary={summary}
              actionLoading={actionLoading}
              openDelivery={openDelivery}
            />
          </>
        )}
      </main>

      <StoreReleaseDialog
        delivery={selectedStoreRelease}
        playingTrackKey={playingTrackKey}
        onToggleTrack={toggleTrack}
        onClose={() => setSelectedStoreRelease(null)}
      />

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
