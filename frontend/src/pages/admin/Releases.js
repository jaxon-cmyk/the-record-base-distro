import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { getPlanSortRank } from '../../lib/entitlements';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import TrackList from '../../components/TrackList';
import { motion } from 'framer-motion';
import { AlertTriangle, Building2, CheckCheck, Copy, Disc3, FileUp, Loader2, Pencil, Search, Users } from 'lucide-react';
import { getCurrentHostname } from '../../lib/portalHost';
import { CatalogDirectory, catalogEntries } from './AdminReleaseWorkspace';
import ReleaseManagementDashboard from './ReleaseManagementDashboard';

const categoryStyles = {
  manager_managed: {
    icon: Users,
    accent: 'text-cyan-300',
    bg: 'bg-cyan-500/10',
    border: 'border-cyan-500/20',
  },
  label_accounts: {
    icon: Building2,
    accent: 'text-[#66a8ff]',
    bg: 'bg-[#0070f3]/10',
    border: 'border-[#0070f3]/20',
  },
  artist_accounts: {
    icon: Disc3,
    accent: 'text-emerald-300',
    bg: 'bg-emerald-500/10',
    border: 'border-emerald-500/20',
  },
};

const statusLabels = {
  release_edits: 'Release edits',
  draft: 'Draft',
  owner_review: 'Owner Review',
  pending: 'Pending',
  processing: 'Processing',
  approved: 'Approved',
  dummy_store_accepted: 'Dummy Store Accepted',
  pending_distribution: 'Pending Distribution',
  distributed: 'Distributed',
  live: 'Live',
  store_rejected: 'Rejected by Stores',
  rejected: 'Rejected',
  takedown_requested: 'Takedown Pending',
  takedown_completed: 'Taken Down',
  deleted: 'Deleted',
};

const releaseStatusOptions = [
  'draft',
  'owner_review',
  'pending',
  'processing',
  'approved',
  'dummy_store_accepted',
  'pending_distribution',
  'distributed',
  'live',
  'store_rejected',
  'rejected',
  'takedown_requested',
  'takedown_completed',
  'deleted',
];

const releaseStatusFilters = [
  { key: 'all', label: 'All Releases' },
  { key: 'release_edits', label: 'Release edits' },
  ...releaseStatusOptions.map((status) => ({ key: status, label: statusLabels[status] || status })),
];

const isPartnerOwner = (owner) => (owner?.plan || '').toLowerCase() === 'partner';
const hasPartnerReviewLane = (owner) => isPartnerOwner(owner) && owner?.partner_review_lane_enabled !== false;
const AccountPriorityBadge = ({ level }) => {
  if (level === 'vip') {
    return <span className="rounded-full border border-amber-400/20 bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-200">Priority VIP</span>;
  }
  if (level === 'priority') {
    return <span className="rounded-full border border-[#0070f3]/20 bg-[#0070f3]/15 px-2 py-0.5 text-[11px] font-medium text-[#8fc2ff]">Priority Account</span>;
  }
  return null;
};
const getReleaseStatusLabel = (release) => (
  release?.status === 'pending' && hasPartnerReviewLane(release?.owner)
    ? 'Priority Pending'
    : (statusLabels[release?.status] || release?.status)
);
const canAdminResubmitRelease = (release) => (
  !release?.imported_from_catalog
  && ['draft', 'rejected', 'store_rejected', 'takedown_requested', 'takedown_completed'].includes(release?.status)
);
const getGroupPlan = (group) => group?.owner?.plan || group?.owner?.subscription_plan || group?.owner?.current_plan || 'artist';
const getCatalogPreviewKey = (item) => [
  item?.source_release_id || '',
  item?.catalog_number || '',
  item?.upc || '',
  item?.release_title || '',
  item?.primary_artist || '',
  item?.release_date || '',
].join('::');

const getSuggestedUserLabel = (user) => {
  if (!user) return '';
  return user.artist_name || user.label_name || user.name || user.email || '';
};

const sanitizeEditableCode = (value) => {
  if (!value || value === 'Not Assigned') return '';
  return value;
};

const buildReleaseCodeDraft = (release) => ({
  upc: sanitizeEditableCode(release?.upc),
  isrc: sanitizeEditableCode(release?.isrc),
  tracks: (release?.tracks || []).map((track, index) => ({
    track_number: track?.track_number || index + 1,
    title: track?.title || `Track ${track?.track_number || index + 1}`,
    isrc: sanitizeEditableCode(track?.isrc),
  })),
});

const formatApiErrorDetail = (errorOrDetail, fallback) => {
  const response = errorOrDetail?.response;
  const status = response?.status;
  const responseData = response?.data;
  const detail = responseData?.detail ?? responseData ?? errorOrDetail;
  const containsMaintenanceHtml = (value) => {
    if (typeof value === 'string') {
      return /<!doctype html|<html/i.test(value) && /maintenance mode|updating our servers/i.test(value);
    }
    if (Array.isArray(value)) {
      return value.some(containsMaintenanceHtml);
    }
    if (value && typeof value === 'object') {
      return Object.values(value).some(containsMaintenanceHtml);
    }
    return false;
  };
  if (!detail) return fallback;
  if (containsMaintenanceHtml(detail)) {
    return 'The API returned the TRB maintenance page instead of JSON. Check PM2/nginx and backend.env first, then retry.';
  }
  if (typeof detail === 'string') {
    return detail.trim();
  }
  if (detail.message) {
    const nested = detail.error || detail.body || detail.readiness || detail.errors;
    const message = nested ? `${detail.message}\n${JSON.stringify(nested, null, 2)}` : detail.message;
    return status ? `HTTP ${status}: ${message}` : message;
  }
  try {
    return `${status ? `HTTP ${status}: ` : ''}${JSON.stringify(detail, null, 2)}`;
  } catch {
    return fallback;
  }
};

const sortSectionsByPlan = (items = []) => [...items].sort((left, right) => {
  const leftRank = left?.plan_rank ?? Math.min(...(left?.groups || []).map((group) => getPlanSortRank(getGroupPlan(group))));
  const rightRank = right?.plan_rank ?? Math.min(...(right?.groups || []).map((group) => getPlanSortRank(getGroupPlan(group))));
  return leftRank - rightRank || (left?.label || '').localeCompare(right?.label || '');
}).map((section) => ({
  ...section,
  groups: [...(section.groups || [])].sort((left, right) => {
    const leftRank = getPlanSortRank(getGroupPlan(left));
    const rightRank = getPlanSortRank(getGroupPlan(right));
    return leftRank - rightRank || (left?.title || '').localeCompare(right?.title || '');
  }),
}));

export default function AdminReleases() {
  const [searchParams, setSearchParams] = useSearchParams();
  const linkedReleaseSearch = searchParams.get('search') || searchParams.get('releaseId') || '';
  const catalogPanelRef = useRef(null);
  const catalogHeadingRef = useRef(null);
  const isAdminWorkspace = getCurrentHostname().startsWith('admin.');
  const managedReleaseId = isAdminWorkspace ? searchParams.get('manage') : null;
  const [catalogOpen, setCatalogOpen] = useState(() => searchParams.get('tool') === 'catalog-import');
  const [sections, setSections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');
  const [search, setSearch] = useState(linkedReleaseSearch);
  const [statusFilter, setStatusFilter] = useState('all');
  const [actionLoadingId, setActionLoadingId] = useState('');
  const [catalogFile, setCatalogFile] = useState(null);
  const [catalogScan, setCatalogScan] = useState(null);
  const [catalogTargetEmails, setCatalogTargetEmails] = useState({});
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogImportingKey, setCatalogImportingKey] = useState('');
  const [catalogSyncingStatuses, setCatalogSyncingStatuses] = useState(false);
  const [catalogMerging, setCatalogMerging] = useState(false);
  const [catalogTakedownFile, setCatalogTakedownFile] = useState(null);
  const [catalogSyncingTakedowns, setCatalogSyncingTakedowns] = useState(false);
  const [catalogError, setCatalogError] = useState('');
  const [catalogSuccess, setCatalogSuccess] = useState('');
  const [catalogLinkSelections, setCatalogLinkSelections] = useState({});
  const [catalogLinkSearches, setCatalogLinkSearches] = useState({});
  const [catalogLinkingKey, setCatalogLinkingKey] = useState('');
  const [releaseCodeDrafts, setReleaseCodeDrafts] = useState({});
  const [codeSavingId, setCodeSavingId] = useState('');
  const [copiedDetectorUrl, setCopiedDetectorUrl] = useState('');

  const loadLibrary = useCallback(async () => {
    setError('');
    try {
      const { data } = await adminAPI.getReleaseLibrary();
      setSections(Array.isArray(data) ? data : []);
      const nextDrafts = {};
      (Array.isArray(data) ? data : []).forEach((section) => {
        (section.groups || []).forEach((group) => {
          (group.releases || []).forEach((release) => {
            nextDrafts[release.id] = buildReleaseCodeDraft(release);
          });
        });
      });
      setReleaseCodeDrafts(nextDrafts);
    } catch (err) {
      console.error('Failed to load admin release library:', err);
      setError(err.response?.data?.detail || 'Failed to load release library.');
      setSections([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const scanCatalogFile = useCallback(async (fileToScan) => {
    if (!fileToScan) {
      setCatalogError('Choose a catalog CSV file first.');
      return;
    }

    setCatalogLoading(true);
    setCatalogError('');
    setCatalogSuccess('');
    try {
      const { data } = await adminAPI.scanLiveCatalogReleases(fileToScan);
      setCatalogScan(data);
      setCatalogTargetEmails(Object.fromEntries(
        (data?.missing || []).map((item) => [
          getCatalogPreviewKey(item),
          item?.target_user_email || item?.user_email || '',
        ]),
      ));
      setCatalogLinkSelections(Object.fromEntries(
        (data?.missing || []).map((item) => [
          getCatalogPreviewKey(item),
          item?.link_candidates?.[0]?.id || '',
        ]),
      ));
    } catch (err) {
      console.error('Failed to scan live catalog CSV:', err);
      setCatalogError(err.response?.data?.detail || 'Failed to scan the live catalog CSV.');
      setCatalogScan(null);
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLibrary();
  }, [loadLibrary]);

  useEffect(() => {
    setSearch(linkedReleaseSearch);
  }, [linkedReleaseSearch]);

  useEffect(() => {
    if (managedReleaseId || searchParams.get('tool') !== 'catalog-import') return;
    setCatalogOpen(true);
    const timer = window.setTimeout(() => {
      catalogPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [managedReleaseId, searchParams]);

  const handleMarkStoreRejected = async (release) => {
    const storeName = window.prompt('Which store rejected this release?', release.store_rejection_store || '');
    if (storeName === null) return;
    const reason = window.prompt('Why was this rejected by stores?', release.store_rejection_reason || 'Rejected by stores');
    if (reason === null) return;

    setActionLoadingId(release.id);
    setError('');
    try {
      await adminAPI.markStoreRejected(release.id, { reason, store_name: storeName.trim() || null });
      await loadLibrary();
    } catch (err) {
      console.error('Failed to mark release as store rejected:', err);
      setError(err.response?.data?.detail || 'Failed to mark the release as rejected by stores.');
    } finally {
      setActionLoadingId('');
    }
  };

  const handleMarkAcceptedByStores = async (release) => {
    setActionLoadingId(release.id);
    setError('');
    try {
      await adminAPI.markStoreAccepted(release.id);
      await loadLibrary();
    } catch (err) {
      console.error('Failed to mark release as accepted by stores:', err);
      setError(err.response?.data?.detail || 'Failed to mark the release as accepted by stores.');
    } finally {
      setActionLoadingId('');
    }
  };

  const handleResubmitRelease = async (release) => {
    if (!window.confirm(`Resubmit "${release.title}" for review? Existing artwork and audio files will be preserved.`)) {
      return;
    }

    setActionLoadingId(release.id);
    setError('');
    try {
      await adminAPI.resubmitRelease(release.id);
      await loadLibrary();
    } catch (err) {
      console.error('Failed to resubmit release:', err);
      setError(err.response?.data?.detail || 'Failed to resubmit the release.');
    } finally {
      setActionLoadingId('');
    }
  };

  const handleDeleteRelease = async (release) => {
    if (!window.confirm(`Mark "${release.title}" as taken down? The release record will stay in the user's catalog history.`)) {
      return;
    }

    setActionLoadingId(release.id);
    setError('');
    try {
      await adminAPI.purgeRelease(release.id);
      await loadLibrary();
    } catch (err) {
      console.error('Failed to mark release as taken down:', err);
      setError(err.response?.data?.detail || 'Failed to mark the release as taken down.');
    } finally {
      setActionLoadingId('');
    }
  };

  const handleReleaseStatusChange = async (release, nextStatus) => {
    if (!nextStatus || nextStatus === release.status) return;

    const nextLabel = statusLabels[nextStatus] || nextStatus;
    if (!window.confirm(`Change "${release.title}" status to ${nextLabel}?`)) {
      return;
    }

    setActionLoadingId(`${release.id}:status`);
    setError('');
    try {
      await adminAPI.updateReleaseStatus(release.id, { status: nextStatus });
      await loadLibrary();
    } catch (err) {
      console.error('Failed to update release status:', err);
      setError(err.response?.data?.detail || 'Failed to update the release status.');
    } finally {
      setActionLoadingId('');
    }
  };

  const filteredSections = useMemo(() => {
    const sourceSections = sortSectionsByPlan(sections);
    const searchValue = search.toLowerCase();
    const normalizedStatusFilter = statusFilter === 'all' ? '' : statusFilter;

    return sortSectionsByPlan(sourceSections
      .map((section) => ({
        ...section,
        groups: section.groups
          .map((group) => ({
            ...group,
            releases: group.releases.filter((release) => {
              const displayStatus = release.release_edit_request_pending ? 'release_edits' : release.status;
              if (normalizedStatusFilter && displayStatus !== normalizedStatusFilter) {
                return false;
              }
              if (!search.trim()) {
                return true;
              }
              const haystack = [
                release.id,
                release.upc,
                release.isrc,
                ...(release.tracks || []).map(track => track.isrc),
                release.title,
                release.primary_artists?.join(' '),
                release.label_name,
                release.owner?.name,
                release.owner?.artist_name,
                release.owner?.label_name,
                release.owner?.email,
                release.assigned_artist_name,
                statusLabels[release.status] || release.status,
              ].join(' ').toLowerCase();
              return haystack.includes(searchValue);
            }),
          }))
          .filter((group) => group.releases.length > 0),
      }))
      .filter((section) => section.groups.length > 0));
  }, [sections, search, statusFilter]);

  const entries = useMemo(() => catalogEntries(filteredSections), [filteredSections]);
  const managedEntry = useMemo(() => {
    if (!managedReleaseId) return null;
    return catalogEntries(sections).find(entry => entry.release.id === managedReleaseId) || null;
  }, [managedReleaseId, sections]);

  const selectCatalogRelease = (key) => {
    const entry = entries.find(item => item.key === key);
    if (!entry) return;
    setError('');
    setActionSuccess('');
    setCopiedDetectorUrl('');
    setSearchParams(current => {
      const next = new URLSearchParams(current);
      next.set('manage', entry.release.id);
      return next;
    });
  };

  const closeManagement = () => {
    setSearchParams(current => {
      const next = new URLSearchParams(current);
      next.delete('manage');
      return next;
    }, { replace: true });
  };

  useEffect(() => {
    if (!isAdminWorkspace) return;
    window.scrollTo({ top: 0 });
    if (!managedReleaseId) catalogHeadingRef.current?.focus({ preventScroll: true });
  }, [isAdminWorkspace, managedReleaseId]);

  const releaseStatusCounts = useMemo(() => {
    const counts = { all: 0 };
    sections.forEach((section) => {
      (section.groups || []).forEach((group) => {
        (group.releases || []).forEach((release) => {
          const status = release.release_edit_request_pending ? 'release_edits' : release.status || 'unknown';
          counts.all += 1;
          counts[status] = (counts[status] || 0) + 1;
        });
      });
    });
    return counts;
  }, [sections]);

  const filteredReleaseCount = useMemo(() => filteredSections.reduce(
    (sectionTotal, section) => sectionTotal + (section.groups || []).reduce(
      (groupTotal, group) => groupTotal + (group.releases || []).length,
      0,
    ),
    0,
  ), [filteredSections]);

  const readyMissingCatalogItems = useMemo(
    () => (catalogScan?.missing || []).filter((item) => {
      const targetEmail = (catalogTargetEmails[getCatalogPreviewKey(item)] || '').trim();
      return targetEmail.length > 0;
    }),
    [catalogScan, catalogTargetEmails],
  );

  const handleImportCatalogItems = useCallback(async (items, importKey = 'bulk') => {
    if (!items.length) return;

    setCatalogImportingKey(importKey);
    setCatalogError('');
    setCatalogSuccess('');
    try {
      const payload = {
        releases: items.map((item) => ({
          source_release_id: item.source_release_id || undefined,
          user_email: item.user_email || undefined,
          catalog_number: item.catalog_number || undefined,
          upc: item.upc || undefined,
          primary_artist: item.primary_artist || undefined,
          release_title: item.release_title,
          release_date: item.release_date || undefined,
          original_release_date: item.original_release_date || undefined,
          release_format: item.release_format || undefined,
          label_name: item.label_name || undefined,
          language: item.language || undefined,
          explicit: Boolean(item.explicit),
          c_line: item.c_line || undefined,
          p_line: item.p_line || undefined,
          artwork_url: item.artwork_url || undefined,
          release_link: item.release_link || undefined,
          target_user_email: (catalogTargetEmails[getCatalogPreviewKey(item)] || item.target_user_email || item.user_email || '').trim(),
          tracks: (item.tracks || []).map((track) => ({
            source_track_id: track.source_track_id || undefined,
            track_number: track.track_number || undefined,
            title: track.title,
            version: track.version || undefined,
            isrc: track.isrc || undefined,
            preview_url: track.preview_url || undefined,
          })),
        })),
      };
      const { data } = await adminAPI.importLiveCatalogReleases(payload);
      const importedCount = Number(data?.imported_count || 0);
      const skippedCount = Number(data?.skipped_count || 0);
      setCatalogSuccess(
        importedCount > 0
          ? `Imported ${importedCount} live catalog release${importedCount === 1 ? '' : 's'}${skippedCount ? ` and skipped ${skippedCount}.` : '.'}`
          : `No releases were imported${skippedCount ? ` and ${skippedCount} were skipped.` : '.'}`,
      );
      await Promise.all([
        loadLibrary(),
        catalogFile ? scanCatalogFile(catalogFile) : Promise.resolve(),
      ]);
    } catch (err) {
      console.error('Failed to import live catalog releases:', err);
      setCatalogError(err.response?.data?.detail || 'Failed to import the selected live catalog releases.');
    } finally {
      setCatalogImportingKey('');
    }
  }, [catalogFile, catalogTargetEmails, loadLibrary, scanCatalogFile]);

  const handleSyncCatalogStatuses = useCallback(async () => {
    if (!catalogFile) {
      setCatalogError('Choose a catalog CSV file first.');
      return;
    }

    setCatalogSyncingStatuses(true);
    setCatalogError('');
    setCatalogSuccess('');
    try {
      const { data } = await adminAPI.syncLiveCatalogReleaseStatuses(catalogFile);
      setCatalogSuccess(
        `Status sync complete: ${Number(data?.matched_distributed_count || 0)} release${Number(data?.matched_distributed_count || 0) === 1 ? '' : 's'} confirmed distributed, `
        + `${Number(data?.pending_distribution_count || 0)} set to pending distribution, `
        + `${Number(data?.presave_links_imported_count || 0)} presave link${Number(data?.presave_links_imported_count || 0) === 1 ? '' : 's'} imported, `
        + `${Number(data?.protected_takedown_count || 0)} takedown${Number(data?.protected_takedown_count || 0) === 1 ? '' : 's'} preserved.`
      );
      await Promise.all([
        loadLibrary(),
        scanCatalogFile(catalogFile),
      ]);
    } catch (err) {
      console.error('Failed to sync live catalog statuses:', err);
      setCatalogError(err.response?.data?.detail || 'Failed to sync distribution statuses from the live catalog CSV.');
    } finally {
      setCatalogSyncingStatuses(false);
    }
  }, [catalogFile, loadLibrary, scanCatalogFile]);

  const handleSyncCatalogTakedowns = useCallback(async () => {
    if (!catalogTakedownFile) {
      setCatalogError('Choose a takedown CSV file first.');
      return;
    }
    if (!window.confirm('Mark every matched release in this file as taken down? These takedowns will stay protected during future full catalog syncs.')) {
      return;
    }

    setCatalogSyncingTakedowns(true);
    setCatalogError('');
    setCatalogSuccess('');
    try {
      const { data } = await adminAPI.syncLiveCatalogTakedowns(catalogTakedownFile);
      setCatalogSuccess(
        `Takedown sync complete: ${Number(data?.taken_down_count || 0)} newly marked taken down, `
        + `${Number(data?.already_taken_down_count || 0)} already remembered, `
        + `${Number(data?.upc_mismatch_count || 0)} skipped for different UPCs, `
        + `${Number(data?.unmatched_count || 0)} unmatched, `
        + `${Number(data?.ambiguous_count || 0)} needing review.`
      );
      await loadLibrary();
    } catch (err) {
      console.error('Failed to sync catalog takedowns:', err);
      setCatalogError(err.response?.data?.detail || 'Failed to sync takedowns from the catalog CSV.');
    } finally {
      setCatalogSyncingTakedowns(false);
    }
  }, [catalogTakedownFile, loadLibrary]);

  const handleMergeCatalogMatches = useCallback(async () => {
    if (!catalogFile) {
      setCatalogError('Choose a catalog CSV file first.');
      return;
    }
    if (!window.confirm('Merge high-confidence Too Lost catalog matches into existing TRB releases? This updates identifiers, release links, presaves, and track ISRCs. Ambiguous matches will be left for review.')) return;
    setCatalogMerging(true);
    setCatalogError('');
    setCatalogSuccess('');
    try {
      const { data } = await adminAPI.mergeLiveCatalogReleases(catalogFile);
      setCatalogSuccess(`Catalog merge complete: ${Number(data?.merged_count || 0)} release${Number(data?.merged_count || 0) === 1 ? '' : 's'} merged; ${Number(data?.skipped_count || 0)} left for review or unmatched.`);
      await Promise.all([loadLibrary(), scanCatalogFile(catalogFile)]);
    } catch (err) {
      console.error('Failed to merge Too Lost catalog matches:', err);
      setCatalogError(err.response?.data?.detail || 'Failed to merge Too Lost catalog matches.');
    } finally {
      setCatalogMerging(false);
    }
  }, [catalogFile, loadLibrary, scanCatalogFile]);

  const handleLinkCatalogItem = useCallback(async (item) => {
    const itemKey = getCatalogPreviewKey(item);
    const existingReleaseId = (catalogLinkSelections[itemKey] || '').trim();
    if (!existingReleaseId) {
      setCatalogError('Choose an existing release to link first.');
      return;
    }

    setCatalogLinkingKey(itemKey);
    setCatalogError('');
    setCatalogSuccess('');
    try {
      await adminAPI.linkLiveCatalogReleaseToExisting({
        existing_release_id: existingReleaseId,
        source_release_id: item.source_release_id || undefined,
        user_email: item.user_email || undefined,
        catalog_number: item.catalog_number || undefined,
        upc: item.upc || undefined,
        primary_artist: item.primary_artist || undefined,
        release_title: item.release_title,
        release_date: item.release_date || undefined,
        original_release_date: item.original_release_date || undefined,
        release_format: item.release_format || undefined,
        label_name: item.label_name || undefined,
        language: item.language || undefined,
        explicit: Boolean(item.explicit),
        c_line: item.c_line || undefined,
        p_line: item.p_line || undefined,
        artwork_url: item.artwork_url || undefined,
        release_link: item.release_link || undefined,
        tracks: (item.tracks || []).map((track) => ({
          source_track_id: track.source_track_id || undefined,
          track_number: track.track_number || undefined,
          title: track.title,
          version: track.version || undefined,
          isrc: track.isrc || undefined,
          preview_url: track.preview_url || undefined,
        })),
      });
      setCatalogSuccess(`Linked "${item.release_title}" to the selected existing release.`);
      await Promise.all([
        loadLibrary(),
        catalogFile ? scanCatalogFile(catalogFile) : Promise.resolve(),
      ]);
    } catch (err) {
      console.error('Failed to link live catalog release:', err);
      setCatalogError(err.response?.data?.detail || 'Failed to link the live catalog release.');
    } finally {
      setCatalogLinkingKey('');
    }
  }, [catalogFile, catalogLinkSelections, loadLibrary, scanCatalogFile]);

  const updateReleaseCodeDraft = useCallback((releaseId, updater) => {
    setReleaseCodeDrafts((current) => {
      const base = current[releaseId] || { upc: '', isrc: '', tracks: [] };
      const nextValue = typeof updater === 'function' ? updater(base) : updater;
      return { ...current, [releaseId]: nextValue };
    });
  }, []);

  const handleSaveReleaseCodes = useCallback(async (release) => {
    const draft = releaseCodeDrafts[release.id] || buildReleaseCodeDraft(release);
    setActionSuccess('');
    setCodeSavingId(release.id);
    setError('');
    setCatalogSuccess('');
    try {
      await adminAPI.updateReleaseCodes(release.id, {
        upc: draft.upc || undefined,
        isrc: draft.isrc || undefined,
        tracks: (draft.tracks || []).map((track) => ({
          track_number: track.track_number,
          isrc: track.isrc || undefined,
        })),
      });
      setActionSuccess('Release codes saved.');
      await loadLibrary();
    } catch (err) {
      console.error('Failed to save release codes:', err);
      setError(err.response?.data?.detail || 'Failed to save release codes.');
    } finally {
      setCodeSavingId('');
    }
  }, [loadLibrary, releaseCodeDrafts]);

  const copyDetectorUrl = useCallback(async (url, trackTitle) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedDetectorUrl(url);
      setActionSuccess(`Copied the public audio URL for ${trackTitle || 'this track'}.`);
    } catch {
      setError('Could not copy the audio URL. Please copy it from a supported browser.');
    }
  }, []);

  const releaseEditPath = (release) => {
    const params = new URLSearchParams({
      releaseId: release.id,
      adminEdit: '1',
      returnTo: managedReleaseId ? `/admin/releases?${searchParams.toString()}` : '/admin/releases',
    });
    return `/upload?${params.toString()}`;
  };

  const renderTrackDetails = (release) => (
    <>
      {release.tracks?.length > 0 && (
      <div className="mt-4 max-w-2xl">
        <TrackList tracks={release.tracks} title="Songs in this album" />
      </div>
    )}
    {(release.tracks || []).some((track) => track.detector_audio_url) && (
      <div className="mt-4 max-w-2xl rounded-xl border border-cyan-400/20 bg-cyan-500/5 p-4">
        <p className="text-xs uppercase tracking-[0.18em] text-cyan-200">AI detector audio</p>
        <p className="mt-1 text-xs text-gray-400">Copy a public audio URL to paste into a detector that accepts URLs. Detector results still need staff review and evidence.</p>
        <div className="mt-3 space-y-2">
          {release.tracks.filter((track) => track.detector_audio_url).map((track, index) => (
            <div key={track.track_number || index} className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-black/20 px-3 py-2">
              <span className="min-w-0 truncate text-sm text-white">{track.title || `Track ${track.track_number || index + 1}`}</span>
              <Button type="button" variant="outline" size="sm" onClick={() => copyDetectorUrl(track.detector_audio_url, track.title)} className="shrink-0 border-cyan-300/25 text-cyan-100 hover:bg-cyan-500/10">
                <Copy className="mr-2 h-3.5 w-3.5" />{copiedDetectorUrl === track.detector_audio_url ? 'Copied' : 'Copy audio URL'}
              </Button>
            </div>
          ))}
        </div>
      </div>
    )}
    </>
  );

  const renderCodes = (release, inDashboard = false) => (
    <div className={inDashboard ? "trb-manage-codes" : "mt-4 rounded-xl border border-white/10 bg-black/20 p-4"}>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div>
            {!inDashboard && <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Admin Codes</p>}
            <p className="mt-1 text-xs text-gray-400">Assign release UPC / ISRC and track ISRCs here without sending the release back into review.</p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => handleSaveReleaseCodes(release)}
            disabled={codeSavingId === release.id}
            className="border-[#0070f3]/20 text-[#cfe6ff] hover:bg-[#0070f3]/10"
          >
            {codeSavingId === release.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Save Codes
          </Button>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <div>
            <p className="mb-1 text-[11px] uppercase tracking-[0.18em] text-gray-500">UPC</p>
            <Input
              value={(releaseCodeDrafts[release.id] || buildReleaseCodeDraft(release)).upc}
              onChange={(event) => updateReleaseCodeDraft(release.id, (current) => ({
                ...current,
                upc: event.target.value,
              }))}
              aria-label="Release UPC"
                placeholder="Assign UPC"
              className="bg-surface border-white/10 text-white"
            />
          </div>
          <div>
            <p className="mb-1 text-[11px] uppercase tracking-[0.18em] text-gray-500">Release ISRC</p>
            <Input
              value={(releaseCodeDrafts[release.id] || buildReleaseCodeDraft(release)).isrc}
              onChange={(event) => updateReleaseCodeDraft(release.id, (current) => ({
                ...current,
                isrc: event.target.value,
              }))}
              aria-label="Release ISRC"
                placeholder="Assign release ISRC"
              className="bg-surface border-white/10 text-white"
            />
          </div>
        </div>

        {!!release.tracks?.length && (
          <div className="mt-4 grid gap-3">
            {(releaseCodeDrafts[release.id] || buildReleaseCodeDraft(release)).tracks.map((track, index) => (
              <div key={`${release.id}-code-track-${track.track_number || index + 1}`} className="rounded-lg border border-white/8 bg-white/[0.03] px-3 py-3">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white">
                      {track.track_number || index + 1}. {track.title}
                    </p>
                  </div>
                  <div className="w-full lg:w-80">
                    <p className="mb-1 text-[11px] uppercase tracking-[0.18em] text-gray-500">Track ISRC</p>
                    <Input
                      value={track.isrc}
                      onChange={(event) => updateReleaseCodeDraft(release.id, (current) => ({
                        ...current,
                        tracks: (current.tracks || []).map((entry, entryIndex) => (
                          entryIndex === index
                            ? { ...entry, isrc: event.target.value }
                            : entry
                        )),
                      }))}
                      aria-label={`Track ${track.track_number || index + 1} ISRC`}
                      placeholder="Assign track ISRC"
                      className="bg-surface border-white/10 text-white"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
  );

  const renderActions = (release, inDashboard = false) => (
    <div className="rounded-lg border border-white/10 bg-black/20 p-3">
        <label className="mb-2 block text-xs font-semibold text-gray-500" htmlFor={inDashboard ? "manage-release-status" : undefined}>{inDashboard ? "Change release status" : "Release Actions"}</label>
        <select
          id={inDashboard ? "manage-release-status" : undefined}
          value={release.status || ''}
          onChange={(event) => handleReleaseStatusChange(release, event.target.value)}
          disabled={actionLoadingId === `${release.id}:status`}
          className="mb-3 min-h-10 w-full rounded-md border border-white/10 bg-surface px-3 py-2 text-sm text-white outline-none hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-60"
          aria-label={`Change status for ${release.title}`}
        >
          {releaseStatusOptions.map((status) => (
            <option key={status} value={status}>
              {statusLabels[status] || status}
            </option>
          ))}
        </select>
        <div className="grid gap-2">
          {!inDashboard && !release.imported_from_catalog && (
            <Link className="w-full" to={releaseEditPath(release)}>
              <Button className="w-full justify-start bg-[#0070f3] hover:bg-[#328bf6] text-white">
                <Pencil className="w-4 h-4 mr-2" />
                Edit Release
              </Button>
            </Link>
          )}
          {release.status === 'distributed' && (
            <Button
              variant="outline"
              disabled
              className="w-full justify-start border-emerald-500/20 text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/10"
            >
              Sent to Stores
            </Button>
          )}
          {canAdminResubmitRelease(release) && (
            <Button
              variant="outline"
              onClick={() => handleResubmitRelease(release)}
              disabled={actionLoadingId === release.id}
              className="w-full justify-start border-[#0070f3]/20 text-[#8fc2ff] hover:bg-[#0070f3]/10"
            >
              {actionLoadingId === release.id ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <CheckCheck className="w-4 h-4 mr-2" />
              )}
              Resubmit for Review
            </Button>
          )}
          {release.status === 'store_rejected' ? (
            <Button
              variant="outline"
              onClick={() => handleMarkAcceptedByStores(release)}
              disabled={actionLoadingId === release.id}
              className="w-full justify-start border-emerald-500/20 text-emerald-300 hover:bg-emerald-500/10"
            >
              {actionLoadingId === release.id ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : null}
              Accepted by Stores
            </Button>
          ) : (
            <Button
              variant="outline"
              onClick={() => handleMarkStoreRejected(release)}
              disabled={actionLoadingId === release.id}
              className="w-full justify-start border-red-500/20 text-red-300 hover:bg-red-500/10"
            >
              {actionLoadingId === release.id ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : null}
              Rejected by Stores
            </Button>
          )}
          <Button
            variant="outline"
            onClick={() => handleDeleteRelease(release)}
            disabled={actionLoadingId === release.id}
            className="w-full justify-start border-red-500/20 text-red-300 hover:bg-red-500/10"
          >
            {actionLoadingId === release.id ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : null}
            Mark Taken Down
          </Button>
          {(release.release_link || release.smart_link_url) && (
            <a className="w-full" href={release.imported_from_catalog ? (release.release_link || release.smart_link_url) : (release.smart_link_url || release.release_link)} target="_blank" rel="noreferrer">
              <Button variant="outline" className="w-full justify-start border-white/10 text-white hover:bg-white/5">
                {release.imported_from_catalog ? 'Open Live Link' : 'Open Promo Link'}
              </Button>
            </a>
          )}
          {release.external_pre_save_url && release.pre_save_url && release.release_date && new Date(release.release_date) > new Date() && (
            <a className="w-full" href={release.pre_save_url} target="_blank" rel="noreferrer">
              <Button variant="outline" className="w-full justify-start border-emerald-500/20 text-emerald-300 hover:bg-emerald-500/10">
                Open Pre-Save Page
              </Button>
            </a>
          )}
        </div>
      </div>
  );

  const managedRelease = managedEntry?.release;

  return (
    <Layout>
      <div className={isAdminWorkspace ? "trb-release-workspace" : "max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8"}>
        {managedReleaseId && (managedRelease ? (
          <ReleaseManagementDashboard
            key={managedRelease.id}
            entry={managedEntry}
            onBack={closeManagement}
            statusLabel={getReleaseStatusLabel(managedRelease)}
            editPath={managedRelease.imported_from_catalog ? null : releaseEditPath(managedRelease)}
            visibilityBadges={<>
              {managedRelease.release_edit_request_pending && <span className="trb-release-status warning">Edit requested</span>}
              {managedRelease.imported_from_catalog && <span className="trb-release-status neutral">Imported</span>}
              {hasPartnerReviewLane(managedRelease.owner) && managedRelease.status === 'pending' && <span className="trb-release-status neutral">Partner review lane</span>}
              <AccountPriorityBadge level={(managedRelease.owner?.account_priority_level || 'default').toLowerCase()} />
            </>}
            trackDetails={renderTrackDetails(managedRelease)}
            codes={renderCodes(managedRelease, true)}
            actions={renderActions(managedRelease, true)}
            busy={loading || Boolean(actionLoadingId) || codeSavingId === managedRelease.id}
            error={error}
            feedback={actionSuccess}
          />
        ) : <div className="trb-release-panel p-6" role={loading ? 'status' : undefined}>
          <button type="button" className="trb-release-secondary" onClick={closeManagement}>Back to catalog</button>
          <p className="trb-release-empty">{loading ? 'Loading release…' : error || 'This release is unavailable in the catalog.'}</p>
        </div>)}
        <div hidden={Boolean(managedReleaseId)}>
        <div className="mb-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 ref={catalogHeadingRef} tabIndex={isAdminWorkspace ? -1 : undefined} className="font-unbounded text-2xl font-bold text-white">{isAdminWorkspace ? "Release management" : "Release Manager"}</h1>
            <p className="text-sm text-gray-400 mt-1">
              Browse the catalog, manage release metadata, and review distribution status.
            </p>
          </div>
          <div className="relative w-full lg:max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search release, artist, label, UPC or ISRC..."
              className="pl-10 bg-surface border-white/10 text-white"
            />
          </div>
        </div>

        <div className="mb-8 rounded-lg border border-white/10 bg-surface p-4">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Release Filters</p>
              <p className="mt-1 text-sm text-gray-300">
                Showing {filteredReleaseCount} of {releaseStatusCounts.all || 0} releases
                {statusFilter !== 'all' ? ` • ${statusLabels[statusFilter] || statusFilter}` : ''}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setSearch('');
                setStatusFilter('all');
              }}
              disabled={!search.trim() && statusFilter === 'all'}
              className="border-white/10 text-white hover:bg-white/5 disabled:opacity-40"
            >
              Clear Filters
            </Button>
          </div>

          {isAdminWorkspace ? <div className="mt-4 flex flex-wrap gap-3 items-center"><label className="trb-release-muted" htmlFor="catalog-status-filter">Release status</label><select id="catalog-status-filter" className="trb-release-select" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}>{releaseStatusFilters.map(filter => <option key={filter.key} value={filter.key}>{filter.label} ({releaseStatusCounts[filter.key] || 0})</option>)}</select></div> : <div className="mt-4 flex flex-wrap gap-2">
            {releaseStatusFilters.map((filter) => {
              const count = releaseStatusCounts[filter.key] || 0;
              const active = statusFilter === filter.key;
              return (
                <button
                  key={filter.key}
                  type="button"
                  onClick={() => setStatusFilter(filter.key)}
                  className={`rounded-md border px-3 py-2 text-sm transition ${
                    active
                      ? 'border-white bg-white text-black'
                      : 'border-white/10 bg-black/20 text-gray-300 hover:bg-white/5'
                  }`}
                >
                  <span>{filter.label}</span>
                  <span className={`ml-2 text-xs ${active ? 'text-black/60' : 'text-gray-500'}`}>{count}</span>
                </button>
              );
            })}
          </div>}
        </div>

        {isAdminWorkspace && <div className="trb-release-import-heading"><div><h2>Catalog tools</h2><p>Import or sync the live distributor catalog using the existing CSV workflows.</p></div><div className="trb-release-nav-actions"><Link to="/admin/export" className="trb-release-secondary">Delivery &amp; export</Link><button type="button" className="trb-release-primary" aria-expanded={catalogOpen} onClick={() => setCatalogOpen(value => !value)}><FileUp size={16}/>{catalogOpen ? "Hide import tools" : "Catalog import"}</button></div></div>}
        <div ref={catalogPanelRef} hidden={isAdminWorkspace && !catalogOpen} className="mb-8 rounded-2xl border border-white/10 bg-gradient-to-br from-white/[0.05] to-[#0070f3]/[0.05] p-5">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
            <div className="max-w-2xl">
              <div className="flex items-center gap-2 text-sm text-[#66a8ff]">
                <FileUp className="h-4 w-4" />
                Live Catalog Import
              </div>
              <h2 className="mt-2 font-unbounded text-xl text-white">Scan the live catalog before importing anything</h2>
              <p className="mt-2 text-sm text-gray-400">
                Upload a catalog export, check what already exists in the system, and then attach only the missing releases to the right user by email. Valid Release Link values automatically fill missing Presaves links.
              </p>
            </div>
            <div className="w-full max-w-xl space-y-3">
              <Input
                type="file"
                accept=".csv,text/csv"
                onChange={(event) => {
                  const nextFile = event.target.files?.[0] || null;
                  setCatalogFile(nextFile);
                  setCatalogScan(null);
                  setCatalogError('');
                  setCatalogSuccess('');
                }}
                className="bg-surface border-white/10 text-white file:mr-4 file:rounded-md file:border-0 file:bg-[#0070f3] file:px-3 file:py-2 file:text-sm file:font-medium file:text-white"
              />
              <div className="flex flex-wrap gap-3">
                <Button
                  type="button"
                  onClick={() => scanCatalogFile(catalogFile)}
                  disabled={!catalogFile || catalogLoading}
                  className="bg-[#0070f3] hover:bg-[#328bf6] text-white"
                >
                  {catalogLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
                  Scan Catalog
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleSyncCatalogStatuses}
                  disabled={!catalogFile || catalogLoading || catalogSyncingStatuses}
                  className="border-amber-500/20 bg-amber-500/10 text-amber-200 hover:bg-amber-500/15"
                >
                  {catalogSyncingStatuses ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCheck className="mr-2 h-4 w-4" />}
                  Sync Statuses & Presaves
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleMergeCatalogMatches}
                  disabled={!catalogFile || catalogLoading || catalogMerging}
                  className="border-cyan-500/20 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/15"
                >
                  {catalogMerging ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCheck className="mr-2 h-4 w-4" />}
                  Merge Existing Matches
                </Button>
                {catalogScan?.missing?.length > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleImportCatalogItems(readyMissingCatalogItems)}
                    disabled={!readyMissingCatalogItems.length || catalogImportingKey === 'bulk'}
                    className="border-emerald-500/20 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/15"
                  >
                    {catalogImportingKey === 'bulk' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCheck className="mr-2 h-4 w-4" />}
                    Import All Ready
                  </Button>
                )}
              </div>
              <div className="rounded-xl border border-rose-500/20 bg-rose-500/[0.06] p-4">
                <div className="mb-3">
                  <p className="text-sm font-medium text-rose-200">Sync Takedowns</p>
                  <p className="mt-1 text-xs text-gray-400">
                    Upload a Catalog Overview export containing only takedown releases. Every matched row is permanently remembered as taken down and will not be changed by future full catalog status syncs. Matches with a different UPC are skipped.
                  </p>
                </div>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <Input
                    type="file"
                    accept=".csv,text/csv"
                    onChange={(event) => {
                      setCatalogTakedownFile(event.target.files?.[0] || null);
                      setCatalogError('');
                      setCatalogSuccess('');
                    }}
                    className="bg-surface border-white/10 text-white file:mr-4 file:rounded-md file:border-0 file:bg-rose-600 file:px-3 file:py-2 file:text-sm file:font-medium file:text-white"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleSyncCatalogTakedowns}
                    disabled={!catalogTakedownFile || catalogSyncingTakedowns}
                    className="shrink-0 border-rose-500/30 bg-rose-500/10 text-rose-200 hover:bg-rose-500/15"
                  >
                    {catalogSyncingTakedowns ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <AlertTriangle className="mr-2 h-4 w-4" />}
                    Sync Takedowns
                  </Button>
                </div>
              </div>
              {catalogError && (
                <div className="rounded-lg border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-200">
                  {catalogError}
                </div>
              )}
              {catalogSuccess && (
                <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
                  {catalogSuccess}
                </div>
              )}
            </div>
          </div>

          {catalogScan && (
            <div className="mt-6 space-y-5">
              <div className="flex flex-wrap gap-3 text-xs">
                <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-gray-300">
                  {catalogScan.total_releases_in_file} releases in file
                </span>
                <span className="rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-emerald-300">
                  {catalogScan.matched_count} already in system
                </span>
                <span className="rounded-full border border-[#0070f3]/20 bg-[#0070f3]/10 px-3 py-1 text-[#8fc2ff]">
                  {catalogScan.missing_count} missing
                </span>
                {!!catalogScan.ambiguous_count && (
                  <span className="rounded-full border border-amber-500/20 bg-amber-500/10 px-3 py-1 text-amber-300">
                    {catalogScan.ambiguous_count} need review
                  </span>
                )}
              </div>

              {!!catalogScan.missing?.length && (
                <div className="rounded-xl border border-white/10 bg-black/20">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
                    <div>
                      <h3 className="text-white font-semibold">Missing Releases</h3>
                      <p className="text-xs text-gray-400">These are the catalog releases that do not appear to exist in the system yet.</p>
                    </div>
                    <p className="text-xs text-gray-500">
                      {readyMissingCatalogItems.length} of {catalogScan.missing.length} ready to import
                    </p>
                  </div>
                  <div className="max-h-[34rem] overflow-y-auto divide-y divide-white/5">
                    {catalogScan.missing.map((item) => {
                      const itemKey = getCatalogPreviewKey(item);
                      const targetEmail = catalogTargetEmails[itemKey] || '';
                      const suggestedUser = item.suggested_user;
                      const linkSearch = (catalogLinkSearches[itemKey] || '').trim().toLowerCase();
                      const linkCandidates = item.link_candidates || [];
                      const filteredLinkCandidates = linkSearch
                        ? linkCandidates.filter((candidate) => {
                          const haystack = [
                            candidate.title,
                            ...(candidate.primary_artists || []),
                            candidate.upc,
                            candidate.isrc,
                            ...(candidate.tracks || []).flatMap((track) => [track?.title, track?.isrc]),
                            `${candidate.matching_track_isrc_count || 0} isrc`,
                          ].filter(Boolean).join(' ').toLowerCase();
                          return haystack.includes(linkSearch);
                        })
                        : linkCandidates;
                      const selectedLinkCandidate = linkCandidates.find((candidate) => candidate.id === catalogLinkSelections[itemKey]);
                      return (
                        <div key={itemKey} className="px-4 py-4">
                          <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-white font-medium">{item.release_title}</p>
                                <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[11px] text-gray-300">
                                  {item.release_format || 'Release'}
                                </span>
                                {item.upc && (
                                  <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[11px] text-gray-400">
                                    {item.upc}
                                  </span>
                                )}
                              </div>
                              <p className="mt-1 text-sm text-gray-400">
                                {item.primary_artist || 'Unknown artist'}
                                {item.release_date ? ` • ${item.release_date}` : ''}
                                {item.label_name ? ` • ${item.label_name}` : ''}
                              </p>
                              <p className="mt-2 text-xs text-gray-500">
                                {item.tracks?.length || 0} track{item.tracks?.length === 1 ? '' : 's'}
                                {item.user_email ? ` • Catalog email: ${item.user_email}` : ''}
                              </p>
                              {!!item.tracks?.length && (
                                <p className="mt-2 text-xs text-gray-400">
                                  {(item.tracks || []).slice(0, 4).map((track) => `${track.track_number || '?'}: ${track.title}`).join(' • ')}
                                  {item.tracks.length > 4 ? ` • +${item.tracks.length - 4} more` : ''}
                                </p>
                              )}
                            </div>
                            <div className="w-full max-w-sm space-y-3">
                              {suggestedUser && (
                                <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                                  Suggested account: {getSuggestedUserLabel(suggestedUser)}
                                  {suggestedUser.email ? ` • ${suggestedUser.email}` : ''}
                                </div>
                              )}
                              <Input
                                value={targetEmail}
                                onChange={(event) => setCatalogTargetEmails((current) => ({
                                  ...current,
                                  [itemKey]: event.target.value,
                                }))}
                                placeholder="Target user email"
                                className="bg-surface border-white/10 text-white"
                              />
                              <Button
                                type="button"
                                onClick={() => handleImportCatalogItems([item], itemKey)}
                                disabled={!targetEmail.trim() || catalogImportingKey === itemKey}
                                className="w-full bg-white text-black hover:bg-white/90"
                              >
                                {catalogImportingKey === itemKey ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                                Import To User
                              </Button>
                              {!!item.link_candidates?.length && (
                                <div className="rounded-lg border border-[#0070f3]/20 bg-[#0070f3]/10 p-3">
                                  <p className="text-xs font-medium text-[#8fc2ff]">Link To Existing Release By Artist / ISRC</p>
                                  <p className="mt-1 text-[11px] text-[#b9d8ff]/80">
                                    Use this when the song already exists in our system and you just want to attach the live catalog metadata and ISRCs.
                                  </p>
                                  <Input
                                    value={catalogLinkSearches[itemKey] || ''}
                                    onChange={(event) => setCatalogLinkSearches((current) => ({
                                      ...current,
                                      [itemKey]: event.target.value,
                                    }))}
                                    placeholder="Search by title, artist, UPC, or ISRC"
                                    className="mt-3 bg-surface border-white/10 text-white"
                                  />
                                  <select
                                    value={catalogLinkSelections[itemKey] || ''}
                                    onChange={(event) => setCatalogLinkSelections((current) => ({
                                      ...current,
                                      [itemKey]: event.target.value,
                                    }))}
                                    className="mt-3 w-full rounded-md border border-white/10 bg-surface px-3 py-2 text-sm text-white outline-none"
                                  >
                                    <option value="">Choose existing release</option>
                                    {filteredLinkCandidates.map((candidate) => (
                                      <option key={candidate.id} value={candidate.id}>
                                        {candidate.title} • {(candidate.primary_artists || []).join(', ') || 'Unknown artist'} • {candidate.matching_track_isrc_count} ISRC match{candidate.matching_track_isrc_count === 1 ? '' : 'es'}
                                      </option>
                                    ))}
                                  </select>
                                  {linkSearch && filteredLinkCandidates.length === 0 && (
                                    <p className="mt-2 text-xs text-amber-200">No matching releases found.</p>
                                  )}
                                  {selectedLinkCandidate && (
                                    <p className="mt-2 text-xs text-[#b9d8ff]/80">
                                      Selected: {selectedLinkCandidate.title} by {(selectedLinkCandidate.primary_artists || []).join(', ') || 'Unknown artist'}
                                      {selectedLinkCandidate.upc ? ` • UPC ${selectedLinkCandidate.upc}` : ''}
                                    </p>
                                  )}
                                  <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => handleLinkCatalogItem(item)}
                                    disabled={!catalogLinkSelections[itemKey] || catalogLinkingKey === itemKey}
                                    className="mt-3 w-full border-[#0070f3]/20 bg-black/20 text-[#cfe6ff] hover:bg-[#0070f3]/15"
                                  >
                                    {catalogLinkingKey === itemKey ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                                    Link Existing Release
                                  </Button>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {!!catalogScan.ambiguous?.length && (
                <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 p-4">
                  <div className="flex items-center gap-2 text-amber-300">
                    <AlertTriangle className="h-4 w-4" />
                    <h3 className="font-semibold">Needs Review</h3>
                  </div>
                  <div className="mt-3 space-y-2 text-sm text-amber-100/90">
                    {catalogScan.ambiguous.slice(0, 6).map((item) => (
                      <div key={getCatalogPreviewKey(item)} className="rounded-lg border border-amber-500/20 bg-black/10 px-3 py-2">
                        <p className="font-medium">{item.release_title} • {item.primary_artist || 'Unknown artist'}</p>
                        <p className="text-xs text-amber-100/70">
                          Match rule: {String(item.match_reason || 'ambiguous').replace(/_/g, ' ')}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {actionSuccess && (
          <div className="mb-6 rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
            {actionSuccess}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
          </div>
        ) : error ? (
          <div className="rounded-lg border border-red-500/20 bg-red-500/10 p-8 text-center text-red-200">
            <p className="font-medium">Release action could not be completed.</p>
            <p className="mt-2 text-sm text-red-200/80">{error}</p>
            <Button
              type="button"
              onClick={() => {
                setLoading(true);
                loadLibrary();
              }}
              className="mt-4 bg-[#0070f3] hover:bg-[#328bf6] text-white"
            >
              Retry
            </Button>
          </div>
        ) : filteredSections.length === 0 ? (
          <div className="rounded-lg border border-white/10 bg-surface p-10 text-center text-gray-400">
            {search.trim() || statusFilter !== 'all' ? 'No releases matched these filters.' : 'No releases are available in the library yet.'}
          </div>
        ) : (
          <div className="space-y-8">
            {isAdminWorkspace && <CatalogDirectory entries={entries} onSelect={selectCatalogRelease} statusLabel={getReleaseStatusLabel} counts={releaseStatusCounts} onStatusFilter={setStatusFilter} filterKey={search + "|" + statusFilter} />}
            {!isAdminWorkspace && filteredSections.map((section) => {
              const sectionStyle = categoryStyles[section.category] || categoryStyles.artist_accounts;
              const SectionIcon = sectionStyle.icon;

              return (
                <section key={section.category}>
                  <div className="flex items-center gap-3 mb-4">
                    <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${sectionStyle.bg} ${sectionStyle.border} border`}>
                      <SectionIcon className={`w-5 h-5 ${sectionStyle.accent}`} />
                    </div>
                    <div>
                      <h2 className="font-unbounded text-xl text-white">{section.label}</h2>
                      <p className="text-xs text-gray-500">
                        {section.groups.reduce((count, group) => count + group.releases.length, 0)} releases across {section.groups.length} section{section.groups.length === 1 ? '' : 's'}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-5">
                    {section.groups.map((group, groupIndex) => (
                      <motion.div
                        key={group.key}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: groupIndex * 0.03 }}
                        className="rounded-lg border border-white/10 bg-surface overflow-hidden"
                      >
                        <div className={`px-5 py-4 border-b border-white/10 ${sectionStyle.bg}`}>
                          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="text-white font-semibold">{group.title}</h3>
                                {isPartnerOwner(group.owner) && (
                                  <span className="rounded-full border border-purple-400/20 bg-purple-500/15 px-2 py-0.5 text-[11px] font-medium text-purple-200">
                                    Partner
                                  </span>
                                )}
                                <AccountPriorityBadge level={(group.owner?.account_priority_level || 'default').toLowerCase()} />
                              </div>
                              <p className="text-xs text-gray-300">
                                {(group.owner?.artist_name || group.owner?.label_name || group.owner?.name || group.owner?.email || 'Unknown owner')}
                                {group.owner?.email ? ` • ${group.owner.email}` : ''}
                              </p>
                            </div>
                            <p className="text-xs text-gray-300 uppercase tracking-[0.2em]">
                              {(group.owner?.plan || 'no plan').replace('_', ' ')} • {(group.owner?.role || 'unknown role').replace('_', ' ')}
                            </p>
                          </div>
                        </div>

                        <div className="divide-y divide-white/5">
                          {group.releases.map((release) => (
                            <div key={release.id} className="grid gap-5 px-5 py-5 xl:grid-cols-[minmax(0,1fr)_240px] xl:items-start">
                              <div className="flex-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-3 mb-1">
                                  <p className="text-white font-medium truncate">{release.title}</p>
                                  <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-white/10 text-gray-300">
                                    {release.release_edit_request_pending ? 'Release edit requested' : getReleaseStatusLabel(release)}
                                  </span>
                                  {release.release_edit_request_pending && <Link to="/admin/export?queue=edits" className="text-xs text-sky-300 underline">Review edit request</Link>}
                                  {hasPartnerReviewLane(release.owner) && release.status === 'pending' && (
                                    <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-purple-500/15 text-purple-200 border border-purple-400/20">
                                      Partner Review Lane
                                    </span>
                                  )}
                                  <AccountPriorityBadge level={(release.owner?.account_priority_level || 'default').toLowerCase()} />
                                  {release.imported_from_catalog && (
                                    <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-amber-500/10 text-amber-300">
                                      Imported
                                    </span>
                                  )}
                                  <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-[#0070f3]/10 text-[#66a8ff]">
                                    {release.label_name || 'The Record Base'}
                                  </span>
                                </div>
                                <p className="text-sm text-gray-400 truncate">
                                  {release.primary_artists?.join(', ') || 'Unknown artist'}
                                </p>
                                <div className="flex flex-wrap items-center gap-4 mt-2 text-xs text-gray-500">
                                  <span>Genre: {release.genre || '—'}{release.secondary_genre ? ` / ${release.secondary_genre}` : ''}</span>
                                  <span>Release date: {release.release_date || 'TBA'}</span>
                                  <span>Created: {release.created_at ? new Date(release.created_at).toLocaleDateString() : 'Unknown'}</span>
                                  {release.assigned_artist_name && <span>Assigned artist: {release.assigned_artist_name}</span>}
                                </div>
                                {renderTrackDetails(release)}
                                {renderCodes(release)}
                              </div>
                              {renderActions(release)}

                            </div>
                          ))}
                        </div>
                      </motion.div>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        )}
        </div>
      </div>
    </Layout>
  );
}
