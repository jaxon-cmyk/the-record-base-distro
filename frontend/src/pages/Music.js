import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Layout } from '../components/Layout';
import ReleaseTimelineTracker from '../components/ReleaseTimelineTracker';
import { paymentsAPI, releasesAPI, vevoAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { hasArtistRosterAccess, hasBulkUploadAccess, isWhiteLabelArtistPortalUser } from '../lib/entitlements';
import { getReleaseTimelineSummary } from '../lib/releaseTimeline';
import ManualReviewNotice from '../components/ManualReviewNotice';
import { isManualReviewActive } from '../lib/manualReview';
import { COVER_SONG_LICENSE_PRICE_LABEL } from '../lib/coverSongLicensing';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import TrackList from '../components/TrackList';
import { 
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue 
} from '../components/ui/select';
import { 
  Disc, Search, Filter, Loader2, Calendar,
  CheckCircle2, Clock, XCircle, FileText, Trash2, Info, Pencil, Link2, Video, Users, ArrowRightLeft
} from 'lucide-react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';

const statusConfig = {
  draft: { label: 'Draft', color: 'badge-draft', icon: FileText },
  owner_review: { label: 'Owner Review', color: 'badge-pending', icon: Clock },
  pending: { label: 'Pending', color: 'badge-pending', icon: Clock },
  approved: { label: 'Approved', color: 'badge-approved', icon: CheckCircle2 },
  dummy_store_accepted: { label: 'Internal Store Accepted', color: 'badge-pending', icon: Clock },
  pending_distribution: { label: 'Delivered', color: 'badge-pending', icon: Clock },
  distributed: { label: 'Delivered', color: 'badge-approved', icon: CheckCircle2 },
  store_rejected: { label: 'Rejected by Stores', color: 'badge-rejected', icon: XCircle },
  rejected: { label: 'Needs Fixes', color: 'badge-rejected', icon: XCircle },
  takedown_requested: { label: 'Takedown Pending', color: 'badge-pending', icon: Clock },
  takedown_completed: { label: 'Taken Down', color: 'badge-rejected', icon: XCircle },
  deleted: { label: 'Deleted', color: 'badge-rejected', icon: XCircle }
};

const normalizeArtistFilterKey = (value = '') => String(value || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'unknown-artist';

const getReleaseArtistFilterMeta = (release) => {
  const assignedName = String(release?.assigned_artist_name || '').trim();
  const assignedKey = String(release?.assigned_artist_key || '').trim();
  if (assignedName || assignedKey) {
    return {
      key: normalizeArtistFilterKey(assignedName || assignedKey),
      name: assignedName || assignedKey,
    };
  }

  const primaryArtists = Array.isArray(release?.primary_artists) ? release.primary_artists : [];
  const firstArtist = primaryArtists
    .map((artist) => (typeof artist === 'string' ? artist : artist?.name))
    .map((name) => String(name || '').trim())
    .find(Boolean);
  return {
    key: normalizeArtistFilterKey(firstArtist || 'Unknown Artist'),
    name: firstArtist || 'Unknown Artist',
  };
};

const sortReleasesForRoster = (items, selectedArtistKey) => {
  const copy = [...items];
  return copy.sort((a, b) => {
    const aDate = String(a.release_date || a.created_at || '');
    const bDate = String(b.release_date || b.created_at || '');
    const dateCompare = bDate.localeCompare(aDate);
    if (dateCompare !== 0) return dateCompare;
    return String(b.created_at || '').localeCompare(String(a.created_at || ''));
  });
};

// Mirrors release_reached_stores() in backend/server.py: once sent to stores, takedown only.
const releaseReachedStores = (release) => Boolean(
  release?.provider_edit_original_status
  || release?.exported_at || release?.distributed_at || release?.live_at
  || release?.toolost_production_submitted_at
  || release?.toolost_production_export_status === 'submitted'
);

const canDeleteReleaseFromCatalog = (release) => {
  const status = (release?.status || '').toLowerCase();
  return ['draft', 'owner_review', 'pending', 'rejected', 'store_rejected', 'approved'].includes(status) && !releaseReachedStores(release);
};

const canRequestReleaseTakedown = (release) => {
  const status = (release?.status || '').toLowerCase();
  if (['takedown_requested', 'takedown_completed'].includes(status)) return false;
  if (canDeleteReleaseFromCatalog(release)) return false;
  return ['approved', 'dummy_store_accepted', 'pending_distribution', 'distributed', 'live'].includes(status) || releaseReachedStores(release);
};

const canDeleteReleaseFromWebsite = (release) => {
  const status = (release?.status || '').toLowerCase();
  return ['takedown_requested', 'takedown_completed'].includes(status);
};

const coverSongNeedsCheckout = (release) => Boolean(release?.is_cover_song)
  && String(release?.cover_song_license_payment_status || '').trim().toLowerCase() !== 'paid';

export default function MusicCatalog() {
  const { user, refreshUser } = useAuth();
  const isWhiteLabelPortalUser = isWhiteLabelArtistPortalUser(user);
  const isViewer = user?.role === 'viewer';
  const manualReviewLocked = isManualReviewActive(user);
  const canUseArtistRoster = hasArtistRosterAccess(user);
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const refreshedEntitlementsRef = useRef(false);
  const [releases, setReleases] = useState([]);
  const [vevoSignup, setVevoSignup] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submittingReleaseId, setSubmittingReleaseId] = useState('');
  const [checkoutLoadingKey, setCheckoutLoadingKey] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [artistFilter, setArtistFilter] = useState('all');
  const [viewMode, setViewMode] = useState('list');
  const [successMessage, setSuccessMessage] = useState(location.state?.successMessage || '');
  const [errorMessage, setErrorMessage] = useState('');
  const [showTakedownInfo, setShowTakedownInfo] = useState(Boolean(location.state?.showTakedownInfo));
  const catalogType = 'music';
  const isVideoCatalog = catalogType === 'video';
  const catalogTitle = isVideoCatalog ? 'TRB Video Dashboard' : 'Music Catalog';
  const catalogSubtitle = isVideoCatalog
    ? 'Manage TRB Managed Channel requests, video payments, and upload handoff.'
    : 'Manage your releases and track their status.';
  const catalogEmptyTitle = isVideoCatalog ? 'No TRB video releases yet' : 'No releases yet';
  const catalogEmptyDescription = isVideoCatalog
    ? 'Start your first video release and it will appear here as soon as the draft is created.'
    : 'Start distributing your music to 450+ platforms';
  const catalogEmptyActionLabel = isVideoCatalog ? 'Create Your First TRB Video Release' : 'Create Your First Release';
  const uploadPath = isWhiteLabelPortalUser ? '/enterprise/upload' : '/upload';
  const bulkUploadPath = isWhiteLabelPortalUser ? '/enterprise/upload/bulk' : '/upload/bulk';
  const catalogEmptyActionLink = isVideoCatalog ? `${uploadPath}?mode=video` : uploadPath;
  const primaryActionLabel = isVideoCatalog ? 'New TRB Video Release' : 'New Release';
  const primaryActionLink = isVideoCatalog ? `${uploadPath}?mode=video` : uploadPath;
  const bulkActionVisible = !isVideoCatalog && hasBulkUploadAccess(user);
  const isVevoDashboard = isVideoCatalog && searchParams.get('tab') === 'vevo';
  const createVevoChannelLink = '/videos/channel/create';
  const getVevoChannelReady = (release) => {
    const action = (release?.vevo_channel_action || '').toString().trim().toLowerCase();
    if (action === 'existing') {
      return Boolean((release?.vevo_channel_reference || '').toString().trim());
    }
    if (action === 'create') {
      return (release?.vevo_channel_review_status || '').toString().trim().toLowerCase() === 'approved' && (release?.vevo_channel_payment_status || '').toString().trim().toLowerCase() === 'paid';
    }
    return false;
  };
  const updateVideoTab = (nextTab) => {
    navigate(nextTab === 'vevo' ? '/videos?tab=vevo' : '/videos');
  };

  useEffect(() => {
    if (refreshedEntitlementsRef.current) return;
    refreshedEntitlementsRef.current = true;
    refreshUser().catch((err) => {
      console.error('Failed to refresh music entitlements:', err);
    });
  }, [refreshUser]);

  const videoCatalogReleases = useMemo(
    () => releases.filter((release) => (release.distribution_mode || 'music').toLowerCase() === 'video'),
    [releases],
  );
  const vevoSignupItems = useMemo(() => (vevoSignup ? [vevoSignup] : []), [vevoSignup]);
  const pendingVideoPayments = useMemo(
    () => videoCatalogReleases.filter((release) => getVevoChannelReady(release) && (release.video_distribution_payment_status || '').toLowerCase() !== 'paid'),
    [videoCatalogReleases],
  );
  const pendingVevoChannelReviews = useMemo(
    () => vevoSignupItems.filter((signup) => (signup.review_status || 'pending').toLowerCase() === 'pending'),
    [vevoSignupItems],
  );
  const approvedVevoChannelPayments = useMemo(
    () => vevoSignupItems.filter((signup) => (signup.payment_status || '').toLowerCase() === 'paid' && (signup.review_status || '').toLowerCase() !== 'approved'),
    [vevoSignupItems],
  );
  const readyToUpload = useMemo(
    () => videoCatalogReleases.filter((release) => getVevoChannelReady(release) && (release.video_distribution_payment_status || '').toLowerCase() === 'paid' && !(release.video_path || release.video_original_filename)),
    [videoCatalogReleases],
  );

  const startCheckout = useCallback(async (release, kind) => {
    if (!release?.id) return;
    setCheckoutLoadingKey(`${kind}:${release.id}`);
    try {
      const originUrl = window.location.origin;
      const checkoutFn = kind === 'vevo' ? paymentsAPI.createVevoChannelCheckout : paymentsAPI.createVideoCheckout;
      const { data } = await checkoutFn(originUrl, release.id);
      if (data?.url) {
        window.location.href = data.url;
      }
    } catch (err) {
      console.error('Failed to start checkout:', err);
      setErrorMessage(err.response?.data?.detail || 'Unable to start checkout right now.');
    } finally {
      setCheckoutLoadingKey('');
    }
  }, []);

  const startCoverSongCheckout = useCallback(async (release) => {
    if (!release?.id) return;
    setCheckoutLoadingKey(`cover:${release.id}`);
    setErrorMessage('');
    try {
      const priorityNeedsPayment = Boolean(release.priority_release_requested)
        && String(release.priority_release_payment_status || '').trim().toLowerCase() !== 'paid'
        && String(release.admin_priority || '').trim().toLowerCase() !== 'urgent';
      const { data } = await paymentsAPI.createReleaseAddonsCheckout(window.location.origin, release.id, {
        cover_song_license: true,
        priority_release: priorityNeedsPayment,
      });
      if (!data?.url) throw new Error('Stripe checkout did not return a redirect URL.');
      window.location.href = data.url;
    } catch (err) {
      console.error('Failed to start cover song licensing checkout:', err);
      setErrorMessage(err.response?.data?.detail || err.message || 'Unable to start the cover song licensing checkout right now.');
    } finally {
      setCheckoutLoadingKey('');
    }
  }, []);

  const loadReleases = useCallback(async () => {
    setLoading(true);
    setErrorMessage('');
    const loadingTimer = window.setTimeout(() => setLoading(false), 2500);
    try {
      const status = statusFilter !== 'all' ? statusFilter : undefined;
      const { data } = await releasesAPI.getAll(status, true);
      setReleases(Array.isArray(data) ? data : []);
      if (!Array.isArray(data)) {
        setErrorMessage('Release data could not be loaded. Please retry.');
      }
    } catch (err) {
      console.error('Failed to load releases:', err);
    } finally {
      window.clearTimeout(loadingTimer);
      setLoading(false);
    }
  }, [statusFilter]);

  const loadVevoSignup = useCallback(async () => {
    if (!isVideoCatalog) {
      setVevoSignup(null);
      return;
    }
    try {
      const { data } = await vevoAPI.getCurrentSignup();
      setVevoSignup(data?.signup || null);
    } catch (err) {
      console.error('Failed to load TRB channel request:', err);
      setVevoSignup(null);
    }
  }, [isVideoCatalog]);

  useEffect(() => {
    loadReleases();
  }, [loadReleases]);

  useEffect(() => {
    loadVevoSignup();
  }, [loadVevoSignup]);

  useEffect(() => {
    if (!successMessage) return;
    const timer = window.setTimeout(() => setSuccessMessage(''), 4000);
    return () => window.clearTimeout(timer);
  }, [successMessage]);

  useEffect(() => {
    if (!errorMessage) return;
    const timer = window.setTimeout(() => setErrorMessage(''), 5000);
    return () => window.clearTimeout(timer);
  }, [errorMessage]);

  useEffect(() => {
    if (!showTakedownInfo) return;
    const timer = window.setTimeout(() => setShowTakedownInfo(false), 7000);
    return () => window.clearTimeout(timer);
  }, [showTakedownInfo]);

  const handleSubmit = async (releaseId) => {
    setSubmittingReleaseId(releaseId);
    setErrorMessage('');
    setSuccessMessage('');
    try {
      const { data } = await releasesAPI.submit(releaseId);
      setSuccessMessage(data?.message || 'Release submitted for review.');
      await loadReleases();
    } catch (err) {
      console.error('Failed to submit release:', err);
      if (err.response?.status === 402) {
        const blockedRelease = releases.find((release) => release.id === releaseId);
        if (coverSongNeedsCheckout(blockedRelease)) {
          await startCoverSongCheckout(blockedRelease);
          await loadReleases();
          return;
        }
      }
      setErrorMessage(err.response?.data?.detail || err.response?.data?.message || 'Unable to submit this draft right now.');
    } finally {
      setSubmittingReleaseId('');
    }
  };

  const handleOwnerApprove = async (releaseId) => {
    setSubmittingReleaseId(releaseId);
    setErrorMessage('');
    setSuccessMessage('');
    try {
      const { data } = await releasesAPI.ownerApprove(releaseId);
      setSuccessMessage(data?.message || 'Release approved for platform review.');
      await loadReleases();
    } catch (err) {
      setErrorMessage(err.response?.data?.detail || 'Unable to move this release into platform review.');
    } finally {
      setSubmittingReleaseId('');
    }
  };

  const handleRequestTakedown = async (releaseId, title) => {
    if (!window.confirm(`Request takedown for "${title}"? This will request a takedown from all stores. This process can take 2-5 business days. Proceed?`)) return;
    setErrorMessage('');
    setSuccessMessage('');
    try {
      const { data } = await releasesAPI.requestTakedown(releaseId);
      setSuccessMessage(data?.message || 'Takedown requested. The release is now in the admin takedown queue.');
      await loadReleases();
    } catch (err) {
      console.error('Failed to request takedown:', err);
      setErrorMessage(err.response?.data?.detail || 'Unable to request takedown right now.');
    }
  };

  const handleDeleteRelease = async (releaseId, title, options = {}) => {
    const message = options.websiteOnly
      ? `Delete "${title}" from the website? This hides it from your Music page while keeping the takedown request in the admin queue.`
      : `Delete "${title}"? This permanently removes the release from your catalog. Use request takedown instead for releases that have already been delivered to stores.`;
    if (!window.confirm(message)) return;
    setErrorMessage('');
    setSuccessMessage('');
    try {
      const { data } = await releasesAPI.delete(releaseId);
      setSuccessMessage(data?.message || (options.websiteOnly ? 'Release deleted from website.' : 'Release deleted.'));
      await loadReleases();
    } catch (err) {
      console.error('Failed to delete release:', err);
      setErrorMessage(err.response?.data?.detail || 'Unable to delete this release right now.');
    }
  };

  const catalogReleases = useMemo(
    () => releases.filter((release) => (release.distribution_mode || 'music').toLowerCase() === catalogType),
    [catalogType, releases],
  );
  const artistOptions = useMemo(() => {
    const artistMap = new Map();
    catalogReleases.forEach((release) => {
      const meta = getReleaseArtistFilterMeta(release);
      if (!artistMap.has(meta.key)) {
        artistMap.set(meta.key, {
          ...meta,
          count: 0,
          distributed: 0,
          draft: 0,
        });
      }
      const current = artistMap.get(meta.key);
      current.count += 1;
      if ((release.status || '').toLowerCase() === 'distributed') current.distributed += 1;
      if ((release.status || '').toLowerCase() === 'draft') current.draft += 1;
    });
    return Array.from(artistMap.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [catalogReleases]);
  const selectedArtistMeta = artistOptions.find((artist) => artist.key === artistFilter) || null;
  const showArtistFilter = canUseArtistRoster && artistOptions.length > 1;

  useEffect(() => {
    if (artistFilter === 'all') return;
    if (!artistOptions.some((artist) => artist.key === artistFilter)) {
      setArtistFilter('all');
    }
  }, [artistFilter, artistOptions]);

  const filteredReleases = sortReleasesForRoster(catalogReleases.filter((r) =>
    (artistFilter === 'all' || getReleaseArtistFilterMeta(r).key === artistFilter) &&
    (
      (r.title || '').toLowerCase().includes(search.toLowerCase()) ||
      (r.assigned_artist_name || '').toLowerCase().includes(search.toLowerCase()) ||
      (r.primary_artists || []).some((a) => (a || '').toLowerCase().includes(search.toLowerCase()))
    )
  ), artistFilter);
  const calendarGroups = useMemo(() => {
    const groups = {};
    filteredReleases.forEach((release) => {
      const label = release.release_date
        ? new Date(release.release_date).toLocaleString(undefined, { month: 'long', year: 'numeric' })
        : 'No Release Date';
      if (!groups[label]) groups[label] = [];
      groups[label].push(release);
    });
    return Object.entries(groups);
  }, [filteredReleases]);

  const getReleaseTypeLabel = (release) => {
    const explicitType = (release.release_format || '').trim();
    if (explicitType) return explicitType;
    const trackCount = Array.isArray(release.tracks) ? release.tracks.length : 0;
    if (trackCount <= 1) return 'Single';
    if (trackCount <= 6) return 'EP';
    return 'Album';
  };

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="font-unbounded text-2xl sm:text-3xl font-bold text-white" data-testid="music-title">
              {catalogTitle}
            </h1>
            <p className="text-gray-400 mt-1">
              {catalogSubtitle}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            {!isVideoCatalog && (manualReviewLocked ? (
              <Button variant="outline" className="cursor-not-allowed border-white/10 text-gray-500 hover:bg-transparent" disabled>
                <ArrowRightLeft className="w-4 h-4 mr-2" />
                Migrate Catalog
              </Button>
            ) : (
              <Link to="/catalog-migration">
                <Button variant="outline" className="border-white/10 text-white hover:bg-white/5">
                  <ArrowRightLeft className="w-4 h-4 mr-2" />
                  Migrate Catalog
                </Button>
              </Link>
            ))}
            {bulkActionVisible && !manualReviewLocked && (
              <Link to={bulkUploadPath}>
                <Button variant="outline" className="border-white/10 text-white hover:bg-white/5">
                  Bulk Upload
                </Button>
              </Link>
            )}
            {manualReviewLocked ? (
              <Button className="cursor-not-allowed bg-white/10 text-gray-400 hover:bg-white/10" disabled data-testid="new-release-btn">
                {isVideoCatalog ? <Video className="w-4 h-4 mr-2" /> : <Disc className="w-4 h-4 mr-2" />}
                {primaryActionLabel}
              </Button>
            ) : (
              <Link to={primaryActionLink}>
              <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white" data-testid="new-release-btn">
                {isVideoCatalog ? <Video className="w-4 h-4 mr-2" /> : <Disc className="w-4 h-4 mr-2" />}
                {primaryActionLabel}
              </Button>
              </Link>
            )}
          </div>
        </div>

        <ManualReviewNotice user={user} compact className="mb-6" />

        {isVideoCatalog && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className="mb-8 rounded-2xl border border-amber-500/20 bg-[radial-gradient(circle_at_top_left,rgba(245,158,11,0.14),rgba(12,12,12,0.96)_58%)] p-6"
          >
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="max-w-2xl">
                <p className="text-xs uppercase tracking-[0.22em] text-amber-300">TRB Video Network</p>
                <h2 className="font-unbounded text-2xl sm:text-3xl font-bold text-white mt-2">
                  Payments, channel requests, and upload handoff in one place.
                </h2>
                <p className="mt-3 text-sm sm:text-base text-gray-300 leading-7">
                  Use this board to clear the $5 video submission fee for each upload, pay the $30 TRB Managed Channel fee when needed, and jump back into the upload flow once the release is unlocked.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => navigate(createVevoChannelLink)}
                  className="border-amber-400/40 bg-amber-500/15 text-amber-100 hover:bg-amber-500/20"
                >
                  Create TRB Managed Channel
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => updateVideoTab('catalog')}
                  className={!isVevoDashboard ? 'border-amber-400/40 bg-amber-500/15 text-amber-100 hover:bg-amber-500/20' : 'border-white/10 text-gray-300 hover:bg-white/5'}
                >
                  Catalog
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => updateVideoTab('vevo')}
                  className={isVevoDashboard ? 'border-amber-400/40 bg-amber-500/15 text-amber-100 hover:bg-amber-500/20' : 'border-white/10 text-gray-300 hover:bg-white/5'}
                >
                  TRB Video Dashboard
                </Button>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3 mt-6">
              <div className="rounded-xl border border-white/10 bg-black/20 p-4">
                <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Signup reviews</p>
                <p className="mt-2 text-2xl font-semibold text-white">{pendingVevoChannelReviews.length}</p>
                <p className="mt-1 text-sm text-gray-400">New TRB Managed Channel requests waiting for admin approval.</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/20 p-4">
                <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Paid signups</p>
                <p className="mt-2 text-2xl font-semibold text-white">{approvedVevoChannelPayments.length}</p>
                <p className="mt-1 text-sm text-gray-400">Paid TRB channel requests ready for admin review.</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/20 p-4">
                <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Video fees</p>
                <p className="mt-2 text-2xl font-semibold text-white">{pendingVideoPayments.length}</p>
                <p className="mt-1 text-sm text-gray-400">Approved releases waiting on the $5 checkout.</p>
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-2 mt-6">
              <div className="rounded-xl border border-white/10 bg-black/20 p-4">
                <div className="flex items-center justify-between gap-3 mb-4">
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-amber-300">Channel setup queue</p>
                    <h3 className="text-lg font-semibold text-white">Create new TRB Managed Channel</h3>
                  </div>
                  <span className="text-xs text-gray-500">{pendingVevoChannelReviews.length} review{pendingVevoChannelReviews.length === 1 ? '' : 's'}</span>
                </div>
                <div className="space-y-3 max-h-[340px] overflow-auto pr-1">
                  {pendingVevoChannelReviews.length === 0 ? (
                    <p className="text-sm text-gray-400">No TRB Managed Channel requests are waiting for admin review.</p>
                  ) : pendingVevoChannelReviews.slice(0, 5).map((signup) => (
                    <div key={signup.id} className="rounded-lg border border-white/10 bg-surface p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-medium text-white">{signup.vevo_channel_name || signup.artist_name || 'Untitled signup'}</p>
                          <p className="text-sm text-gray-400">{signup.contact_name || signup.contact_email || 'Unknown artist'}</p>
                          <p className="text-xs text-amber-200 mt-1">Waiting for admin review</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-black/20 p-4">
                <div className="flex items-center justify-between gap-3 mb-4">
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-[#66a8ff]">Paid signups</p>
                    <h3 className="text-lg font-semibold text-white">Pay to unlock upload</h3>
                  </div>
                  <span className="text-xs text-gray-500">{approvedVevoChannelPayments.length} item{approvedVevoChannelPayments.length === 1 ? '' : 's'}</span>
                </div>
                <div className="space-y-3 max-h-[340px] overflow-auto pr-1">
                  {approvedVevoChannelPayments.length === 0 ? (
                    <p className="text-sm text-gray-400">No TRB channel requests are waiting on payment.</p>
                  ) : approvedVevoChannelPayments.slice(0, 5).map((signup) => {
                    return (
                      <div key={signup.id} className="rounded-lg border border-white/10 bg-surface p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="font-medium text-white">{signup.vevo_channel_name || signup.artist_name || 'Untitled signup'}</p>
                            <p className="text-sm text-gray-400">{signup.contact_name || signup.contact_email || 'Unknown artist'}</p>
                            <p className="text-xs text-gray-500 mt-1">Paid signup waiting for admin review.</p>
                          </div>
                          <div className="flex flex-col gap-2 items-end">
                            <Button
                              size="sm"
                              onClick={() => navigate('/videos/channel/create')}
                              className="bg-amber-500 hover:bg-amber-400 text-black"
                            >
                              Open Signup
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-6 border-t border-white/10 pt-5">
                  <div className="flex items-center justify-between gap-3 mb-4">
                    <div>
                      <p className="text-xs uppercase tracking-[0.18em] text-[#66a8ff]">Video fee queue</p>
                      <h3 className="text-lg font-semibold text-white">Pay the $5 video fee</h3>
                    </div>
                    <span className="text-xs text-gray-500">{pendingVideoPayments.length} item{pendingVideoPayments.length === 1 ? '' : 's'}</span>
                  </div>
                  <div className="space-y-3 max-h-[260px] overflow-auto pr-1">
                    {pendingVideoPayments.length === 0 ? (
                      <p className="text-sm text-gray-400">No approved video releases are waiting on the $40 checkout.</p>
                    ) : pendingVideoPayments.slice(0, 5).map((release) => (
                      <div key={release.id} className="rounded-lg border border-white/10 bg-surface p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="font-medium text-white">{release.title}</p>
                            <p className="text-sm text-gray-400">{release.primary_artists?.join(', ') || 'Unknown artist'}</p>
                            <p className="text-xs text-gray-500 mt-1">Waiting on the $40 checkout.</p>
                          </div>
                          <Button
                            size="sm"
                            onClick={() => startCheckout(release, 'video')}
                            disabled={checkoutLoadingKey === `video:${release.id}`}
                            className="bg-[#0070f3] hover:bg-[#328bf6] text-white"
                          >
                            {checkoutLoadingKey === `video:${release.id}` ? 'Starting...' : 'Pay $40'}
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {readyToUpload.length > 0 && (
              <div className="mt-6 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-4">
                <div className="flex items-center justify-between gap-3 mb-3">
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-emerald-300">Ready to upload</p>
                    <h3 className="text-lg font-semibold text-white">Paid releases waiting for the file</h3>
                  </div>
                  <span className="text-xs text-emerald-100/80">{readyToUpload.length} item{readyToUpload.length === 1 ? '' : 's'}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {readyToUpload.slice(0, 6).map((release) => (
                    <Link key={release.id} to={`/upload?mode=video&releaseId=${encodeURIComponent(release.id)}`}>
                      <Button variant="outline" className="border-emerald-400/30 text-emerald-100 hover:bg-emerald-500/10">
                        Resume {release.title}
                      </Button>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </motion.div>
        )}

        {/* Filters */}
        {successMessage && (
          <div className="mb-6 p-3 rounded bg-emerald-500/10 border border-emerald-500/40 text-emerald-300 text-sm" data-testid="music-success">
            {successMessage}
          </div>
        )}

        {errorMessage && (
          <div className="mb-6 p-3 rounded bg-red-500/10 border border-red-500/40 text-red-300 text-sm" data-testid="music-error">
            {errorMessage}
          </div>
        )}

        <div className="mb-6 rounded-lg border border-[#0070f3]/25 bg-[#0070f3]/10 p-4 flex items-start gap-3">
          <Info className="w-4 h-4 text-[#66a8ff] mt-0.5 shrink-0" />
          <p className="text-sm text-blue-100">
            Need to remove a release? Click the trashcan icon to start a formal Takedown Request. Please allow 2-5 business days for stores to process.
          </p>
        </div>

        {showTakedownInfo && (
          <div className="mb-6 rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
            Use the trashcan icon next to the release you want removed. That will start a formal takedown request instead of deleting the release immediately.
          </div>
        )}

        {showArtistFilter && (
          <div className="mb-6 rounded-lg border border-white/10 bg-surface p-4">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#0070f3]/15">
                  <Users className="h-5 w-5 text-[#66a8ff]" />
                </div>
                <div>
                  <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff]">Artist Roster</p>
                  <h2 className="mt-1 font-unbounded text-base text-white">
                    {artistFilter === 'all' ? 'All artists' : selectedArtistMeta?.name || 'Selected artist'}
                  </h2>
                  <p className="mt-1 text-sm text-gray-400">
                    {artistFilter === 'all'
                      ? 'Switch between artists on your label plan and keep each catalog view focused.'
                      : `${selectedArtistMeta?.count || 0} release${selectedArtistMeta?.count === 1 ? '' : 's'} in this artist view.`}
                  </p>
                </div>
              </div>
              <div className="grid gap-2 text-sm text-gray-300 sm:grid-cols-3 lg:min-w-[420px]">
                <div className="rounded-lg border border-white/10 bg-black/20 px-3 py-2">
                  <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Artists</p>
                  <p className="mt-1 text-white">{artistOptions.length}</p>
                </div>
                <div className="rounded-lg border border-white/10 bg-black/20 px-3 py-2">
                  <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Visible</p>
                  <p className="mt-1 text-white">{filteredReleases.length}</p>
                </div>
                <div className="rounded-lg border border-white/10 bg-black/20 px-3 py-2">
                  <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Sorted</p>
                  <p className="mt-1 text-white">Newest first</p>
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-4 mb-6">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isVideoCatalog ? 'Search videos...' : 'Search releases...'}
              className="pl-10 bg-surface border-white/10 text-white"
              data-testid="search-input"
            />
          </div>
          {showArtistFilter && (
            <Select value={artistFilter} onValueChange={setArtistFilter}>
              <SelectTrigger className="w-full sm:w-64 bg-surface border-white/10 text-white" data-testid="artist-filter">
                <Users className="w-4 h-4 mr-2" />
                <SelectValue placeholder="Filter by artist" />
              </SelectTrigger>
              <SelectContent className="bg-surface border-white/10">
                <SelectItem value="all" className="text-white">
                  All Artists ({artistOptions.reduce((sum, artist) => sum + artist.count, 0)})
                </SelectItem>
                {artistOptions.map((artist) => (
                  <SelectItem key={artist.key} value={artist.key} className="text-white">
                    {artist.name} ({artist.count})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-full sm:w-48 bg-surface border-white/10 text-white" data-testid="status-filter">
              <Filter className="w-4 h-4 mr-2" />
              <SelectValue placeholder="Filter by status" />
            </SelectTrigger>
            <SelectContent className="bg-surface border-white/10">
              <SelectItem value="all" className="text-white">All Status</SelectItem>
              <SelectItem value="draft" className="text-white">Draft</SelectItem>
              <SelectItem value="owner_review" className="text-white">Owner Review</SelectItem>
              <SelectItem value="pending" className="text-white">Pending</SelectItem>
              <SelectItem value="approved" className="text-white">Approved</SelectItem>
              <SelectItem value="pending_distribution" className="text-white">Delivered</SelectItem>
              <SelectItem value="distributed" className="text-white">Delivered / Live</SelectItem>
              <SelectItem value="store_rejected" className="text-white">Rejected by Stores</SelectItem>
              <SelectItem value="rejected" className="text-white">Needs Fixes</SelectItem>
              <SelectItem value="takedown_requested" className="text-white">Takedown Pending</SelectItem>
              <SelectItem value="takedown_completed" className="text-white">Taken Down</SelectItem>
            </SelectContent>
          </Select>
          <div className="flex rounded-lg border border-white/10 bg-surface p-1">
            <Button type="button" variant="ghost" onClick={() => setViewMode('list')} className={viewMode === 'list' ? 'bg-[#0070f3] text-white hover:bg-[#328bf6]' : 'text-gray-400 hover:text-white'}>
              List
            </Button>
            <Button type="button" variant="ghost" onClick={() => setViewMode('calendar')} className={viewMode === 'calendar' ? 'bg-[#0070f3] text-white hover:bg-[#328bf6]' : 'text-gray-400 hover:text-white'}>
              Calendar
            </Button>
          </div>
        </div>

        {/* Releases List */}
        {loading && releases.length === 0 ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
          </div>
        ) : filteredReleases.length === 0 ? (
              <div className="text-center py-20">
                {isVideoCatalog ? (
                  <Video className="w-16 h-16 text-gray-600 mx-auto mb-4" />
                ) : (
                  <Disc className="w-16 h-16 text-gray-600 mx-auto mb-4" />
                )}
            <h3 className="text-xl font-semibold text-white mb-2">{catalogEmptyTitle}</h3>
            <p className="text-gray-400 mb-6">
              {catalogEmptyDescription}
            </p>
            <Link to={catalogEmptyActionLink}>
              <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white">
                {catalogEmptyActionLabel}
              </Button>
            </Link>
          </div>
        ) : viewMode === 'calendar' ? (
          <div className="space-y-6">
            {calendarGroups.map(([monthLabel, monthReleases]) => (
              <div key={monthLabel} className="rounded-lg border border-white/10 bg-surface p-5">
                <div className="flex items-center gap-2 mb-4">
                  <Calendar className="w-4 h-4 text-[#66a8ff]" />
                  <h3 className="font-unbounded text-lg text-white">{monthLabel}</h3>
                  <span className="text-xs text-gray-500">{monthReleases.length} release{monthReleases.length === 1 ? '' : 's'}</span>
                </div>
                <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {monthReleases.map((release) => {
                    const status = statusConfig[release.status] || statusConfig.draft;
                    const StatusIcon = status.icon;
                    const timelineSummary = getReleaseTimelineSummary(release);
                    return (
                      <div key={release.id} className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                        <p className="text-xs text-gray-500 mb-2">{release.release_date || 'No date set'}</p>
                        <p className="font-semibold text-white mb-1">{release.title}</p>
                        <p className="text-sm text-gray-400 mb-3">{release.primary_artists?.join(', ')}</p>
                        <span className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium ${status.color}`}>
                          <StatusIcon className="w-3 h-3" />
                          {timelineSummary.label}
                        </span>
                        {release.is_catalog_migration && (
                          <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-blue-500/10 px-3 py-1 text-xs font-medium text-blue-300">
                            <ArrowRightLeft className="h-3 w-3" />
                            Migration
                          </span>
                        )}
                        <div className="mt-4">
                          <ReleaseTimelineTracker release={release} compact showHeader={false} />
                        </div>
                        <div className="mt-3">
                          <Link to={`/music/${release.id}/command-center`} className="text-sm text-[#66a8ff] hover:text-white">
                            Open Command Center
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            {filteredReleases.map((release, i) => {
              const status = statusConfig[release.status] || statusConfig.draft;
              const StatusIcon = status.icon;
              const timelineSummary = getReleaseTimelineSummary(release);
              const canOwnerApprove = release.status === 'owner_review'
                && (['label_owner', 'label_manager'].includes(user?.role) || ['owner', 'admin', 'qc_officer'].includes(user?.role));

              return (
                <motion.div
                  key={release.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, delay: i * 0.05 }}
                  className="p-4 rounded-lg bg-surface border border-white/10 hover:border-white/20 transition-colors"
                  data-testid={`release-${release.id}`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                    {/* Artwork placeholder */}
                    <div className="w-16 h-16 rounded bg-surface-elevated flex items-center justify-center shrink-0">
                      {release.artwork_path ? (
                        <div className="w-full h-full bg-gradient-to-br from-[#0070f3]/30 to-purple-500/30 rounded" />
                      ) : (
                        <Disc className="w-8 h-8 text-gray-500" />
                      )}
                    </div>

                    {/* Info */}
                  <div className="flex-1 min-w-0">
                    <h3 className="font-semibold text-white truncate">{release.title}</h3>
                    {release.provider_edit_original_status && <p className="mt-1 text-xs text-sky-200">Existing release · {release.provider_edit_status === 'completed' ? 'Update confirmed complete' : release.provider_edit_status === 'submitted' ? 'Update submitted — awaiting completion' : 'Update awaiting review and processing'}</p>}
                    <p className="text-sm text-gray-400 truncate">
                      {release.primary_artists?.join(', ')}
                    </p>
                      <div className="flex items-center gap-4 mt-2 text-xs text-gray-500">
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          {release.release_date}
                        </span>
                        <span>{getReleaseTypeLabel(release)}</span>
                        {release.genre && release.genre !== release.release_format && <span>{release.genre}</span>}
                        {release.assigned_artist_name && <span>Artist: {release.assigned_artist_name}</span>}
                        {release.upc && !String(release.upc).startsWith('TRB') && (
                          <span className="font-mono">UPC: {release.upc}</span>
                        )}
                        <span className="flex items-center gap-1 text-[#66a8ff]">
                          <Users className="w-3 h-3" />
                          {Number(release.pre_save_count || release.pre_save_signup_count || 0).toLocaleString()} pre-save{Number(release.pre_save_count || release.pre_save_signup_count || 0) === 1 ? '' : 's'}
                        </span>
                      </div>
                    </div>

                    {/* Status & Actions */}
                    <div className="flex items-center gap-3">
                      <span className={`px-3 py-1 rounded-full text-xs font-medium flex items-center gap-1 ${status.color}`}>
                        <StatusIcon className="w-3 h-3" />
                        {timelineSummary.label}
                      </span>
                      {release.imported_from_catalog && (
                        <span className="px-3 py-1 rounded-full text-xs font-medium bg-amber-500/10 text-amber-300">
                          Imported
                        </span>
                      )}
                      {release.is_catalog_migration && (
                        <span className="flex items-center gap-1 rounded-full bg-blue-500/10 px-3 py-1 text-xs font-medium text-blue-300">
                          <ArrowRightLeft className="h-3 w-3" />
                          Migration
                        </span>
                      )}

                      {release.status === 'draft' && !isViewer && !manualReviewLocked && (
                        <Button
                          size="sm"
                          onClick={() => handleSubmit(release.id)}
                          disabled={submittingReleaseId === release.id}
                          className="bg-[#0070f3] hover:bg-[#328bf6] text-white"
                          data-testid={`submit-${release.id}`}
                        >
                          {submittingReleaseId === release.id ? (
                            <>
                              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                              Submitting...
                            </>
                          ) : (
                            'Submit'
                          )}
                        </Button>
                      )}

                      {coverSongNeedsCheckout(release) && (release.cover_song_license_checkout_required || release.status === 'rejected') && !isViewer && !manualReviewLocked && (
                        <Button
                          size="sm"
                          onClick={() => startCoverSongCheckout(release)}
                          disabled={checkoutLoadingKey === `cover:${release.id}`}
                          className="bg-amber-500 text-black hover:bg-amber-400"
                          data-testid={`cover-license-checkout-${release.id}`}
                        >
                          {checkoutLoadingKey === `cover:${release.id}` ? (
                            <>
                              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                              Starting Checkout...
                            </>
                          ) : (
                            `Complete ${COVER_SONG_LICENSE_PRICE_LABEL} Checkout`
                          )}
                        </Button>
                      )}

                      {canOwnerApprove && !manualReviewLocked && (
                        <Button
                          size="sm"
                          onClick={() => handleOwnerApprove(release.id)}
                          disabled={submittingReleaseId === release.id}
                          className="bg-white/10 hover:bg-white/20 text-white border border-white/10"
                        >
                          {submittingReleaseId === release.id ? (
                            <>
                              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                              Sending...
                            </>
                          ) : (
                            'Approve For Review'
                          )}
                        </Button>
                      )}

                      {release.status === 'pending_distribution' && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled
                          className="border-amber-500/30 bg-amber-500/10 text-amber-200 hover:bg-amber-500/10 hover:text-amber-200"
                        >
                          <Clock className="w-4 h-4 mr-2" />
                          Delivered
                        </Button>
                      )}

                      {release.status === 'distributed' && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled
                          className="border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/10 hover:text-emerald-300"
                        >
                          <CheckCircle2 className="w-4 h-4 mr-2" />
                          Sent to Stores
                        </Button>
                      )}

                      <Link to={`/music/${release.id}/command-center`}>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-[#66a8ff] hover:text-white hover:bg-[#0070f3]/10"
                        >
                          Command Center
                        </Button>
                      </Link>

                      {!['takedown_requested', 'takedown_completed'].includes(release.status) && !isViewer && !manualReviewLocked && (
                        <Link to={`${uploadPath}?releaseId=${release.id}`}>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-gray-400 hover:text-white hover:bg-white/10"
                          >
                            <Pencil className="w-4 h-4" />
                          </Button>
                        </Link>
                      )}

                      {(release.release_link || release.smart_link_url) && (
                        <a href={release.imported_from_catalog ? (release.release_link || release.smart_link_url) : release.smart_link_url} target="_blank" rel="noreferrer">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-gray-400 hover:text-[#66a8ff] hover:bg-[#0070f3]/10"
                          >
                            <Link2 className="w-4 h-4" />
                          </Button>
                        </a>
                      )}

                      {release.pre_save_url && release.external_pre_save_url && (
                        <a href={release.pre_save_url} target="_blank" rel="noreferrer">
                          <Button
                            size="sm"
                            variant="outline"
                            className="border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 hover:text-emerald-200"
                          >
                            <Link2 className="w-4 h-4 mr-2" />
                            Pre-save link ready
                          </Button>
                        </a>
                      )}

                      {!isViewer && !manualReviewLocked && !release.imported_from_catalog && (
                        <>
                          {canDeleteReleaseFromCatalog(release) ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleDeleteRelease(release.id, release.title)}
                              className="text-gray-500 hover:text-red-400 hover:bg-red-500/10"
                              data-testid={`delete-release-${release.id}`}
                            >
                              <Trash2 className="w-4 h-4 mr-2" />
                              Delete
                            </Button>
                          ) : canRequestReleaseTakedown(release) ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleRequestTakedown(release.id, release.title)}
                              className="text-gray-500 hover:text-red-400 hover:bg-red-500/10"
                              data-testid={`request-takedown-${release.id}`}
                            >
                              <Trash2 className="w-4 h-4 mr-2" />
                              Request takedown
                            </Button>
                          ) : canDeleteReleaseFromWebsite(release) ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleDeleteRelease(release.id, release.title, { websiteOnly: true })}
                              className="text-gray-500 hover:text-red-400 hover:bg-red-500/10"
                              data-testid={`delete-release-from-website-${release.id}`}
                            >
                              <Trash2 className="w-4 h-4 mr-2" />
                              Delete from website
                            </Button>
                          ) : null}
                        </>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 rounded-lg border border-white/10 bg-black/20 p-4">
                    <ReleaseTimelineTracker release={release} compact />
                  </div>

                  {coverSongNeedsCheckout(release) && (release.cover_song_license_checkout_required || release.status === 'rejected') && (
                    <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-4">
                      <p className="text-sm font-semibold text-amber-200">Cover song licensing checkout required</p>
                      <p className="mt-1 text-sm text-amber-100/80">
                        This release is marked Needs Fixes and cannot enter review until the {COVER_SONG_LICENSE_PRICE_LABEL} mechanical licensing payment is complete.
                      </p>
                      {!isViewer && !manualReviewLocked && (
                        <Button
                          size="sm"
                          onClick={() => startCoverSongCheckout(release)}
                          disabled={checkoutLoadingKey === `cover:${release.id}`}
                          className="mt-3 bg-amber-500 text-black hover:bg-amber-400"
                        >
                          {checkoutLoadingKey === `cover:${release.id}` ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                          {checkoutLoadingKey === `cover:${release.id}` ? 'Starting Checkout...' : `Pay ${COVER_SONG_LICENSE_PRICE_LABEL} and Continue`}
                        </Button>
                      )}
                    </div>
                  )}

                  {release.tracks?.length > 0 && (
                    <div className="mt-4 border-t border-white/10 pt-4">
                      <TrackList tracks={release.tracks} />
                    </div>
                  )}

                  {release.status === 'takedown_requested' && (
                    <div className="mt-3 p-3 rounded bg-amber-500/10 border border-amber-500/30">
                      <p className="text-sm text-amber-300">
                        Takedown requested. Store removals usually complete within 2-5 business days.
                      </p>
                    </div>
                  )}

                  {release.status === 'takedown_completed' && (
                    <div className="mt-3 p-3 rounded bg-red-500/10 border border-red-500/30">
                      <p className="text-sm text-red-300">
                        This release has been taken down from stores and remains saved in your catalog history.
                      </p>
                    </div>
                  )}

                  {(release.internal_notes || release.status === 'owner_review') && (
                    <div className="mt-3 p-3 rounded bg-white/5 border border-white/10 space-y-2">
                      {release.status === 'owner_review' && (
                        <p className="text-sm text-amber-200">
                          This release is waiting on a label owner or manager before it enters platform review.
                        </p>
                      )}
                      {release.internal_notes && (
                        <p className="text-sm text-gray-300">
                          <strong className="text-white">Internal Notes:</strong> {release.internal_notes}
                        </p>
                      )}
                    </div>
                  )}

                  {release.status === 'rejected' && release.rejection_reason && (
                    <div className="mt-3 p-3 rounded bg-red-500/10 border border-red-500/30">
                      <p className="text-sm text-red-400">
                        <strong>Rejection reason:</strong> {release.rejection_reason}
                      </p>
                    </div>
                  )}

                  {release.status === 'store_rejected' && (
                    <div className="mt-3 p-3 rounded bg-red-500/10 border border-red-500/30">
                      <p className="text-sm text-red-400">
                        <strong>Needs fixes from stores:</strong> {release.store_rejection_reason || 'This release was rejected by one or more stores.'}
                      </p>
                    </div>
                  )}
                </motion.div>
              );
            })}
          </div>
        )}
      </div>
    </Layout>
  );
}
