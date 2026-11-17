import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  CheckCircle2,
  Clipboard,
  Download,
  Eye,
  FileSpreadsheet,
  Loader2,
  Pencil,
  RefreshCw,
  Save,
  Send,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { formatAcoustIdScore, getAcoustIdInsight, getVideoScanHeadline, getVideoScanSupportNote } from '../../lib/moderation';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Textarea } from '../../components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '../../components/ui/dialog';
import { Checkbox } from '../../components/ui/checkbox';

const deliveryStoreLabels = {
  spotify: 'Spotify',
  apple_music: 'Apple Music',
  youtube: 'YouTube/YouTube Music',
  amazon_music: 'Amazon Music',
  deezer: 'Deezer',
  tidal: 'TIDAL',
  pandora: 'Pandora',
  soundcloud: 'SoundCloud',
  tiktok: 'TikTok',
  instagram: 'Instagram',
  facebook: 'Facebook',
  youtube_ugc: 'YouTube',
  snapchat: 'Snapchat',
  capcut: 'CapCut',
  twitch: 'Twitch',
  shazam: 'Shazam',
  musixmatch: 'Musixmatch',
  genius: 'Genius',
  gracenote: 'Gracenote',
  jaxsta: 'Jaxsta',
  lyricfind: 'LyricFind',
  boomplay: 'Boomplay',
  audiomack: 'Audiomack',
  anghami: 'Anghami',
  jiosaavn: 'JioSaavn',
  tencent_music: 'Tencent Music',
  netease: 'NetEase Cloud Music',
  melon: 'Melon',
  beatport: 'Beatport',
  beatsource: 'Beatsource',
  traxsource: 'Traxsource',
  qobuz: 'Qobuz',
  '7digital': '7digital',
  kkbox: 'KKBOX',
  napster: 'Napster',
};

const additionalDeliveryLabels = {
  youtube_content_id: 'YouTube Content ID',
  meta_rights_manager: 'Meta Rights Manager',
  soundcloud_monetization: 'SoundCloud Monetization',
  soundexchange: 'SoundExchange',
  beatport_additional: 'Beatport',
  tracklib: 'Tracklib',
  hook: 'Hook',
  lyricfind: 'LyricFind',
  udio: 'Udio',
};
const retiredAdditionalDeliveryIds = new Set(['roblox']);

function formatDeliveryStores(release) {
  const mode = (release?.delivery_store_mode || '').toLowerCase();
  const savedLabels = release?.delivery_store_labels || {};
  const getStoreLabel = (storeId) => savedLabels[storeId] || deliveryStoreLabels[storeId] || 'Legacy delivery store';
  if (mode === 'limited' || release?.distribution_target === 'limited') {
    const stores = Array.isArray(release?.selected_delivery_stores) && release.selected_delivery_stores.length
      ? release.selected_delivery_stores
      : ['tiktok', 'instagram', 'facebook', 'youtube'];
    return stores.map(getStoreLabel).join(', ');
  }
  if (mode === 'manual') {
    const stores = Array.isArray(release?.selected_delivery_stores) ? release.selected_delivery_stores : [];
    return stores.map(getStoreLabel).join(', ') || 'Manual selection - no stores saved';
  }
  return 'All eligible stores';
}

function formatAdditionalDeliveries(release) {
  const services = Array.isArray(release?.additional_delivery_services)
    ? release.additional_delivery_services.filter((serviceId) => !retiredAdditionalDeliveryIds.has(serviceId))
    : [];
  const confirmations = release?.additional_delivery_rights_confirmations || {};
  if (!services.length) return 'None requested';
  return services
    .map((serviceId) => `${additionalDeliveryLabels[serviceId] || serviceId}${confirmations[serviceId] ? ' — rights confirmed' : ' — rights confirmation missing'}`)
    .join(', ');
}

function sanitizeDisplayCode(value) {
  if (!value || String(value).startsWith('TRB')) return 'Not Assigned';
  return value;
}

function normalizeUpcInput(value) {
  return String(value || '').replace(/\D/g, '').slice(0, 14);
}

function normalizeStoredUpc(value) {
  const rawValue = String(value || '').trim();
  return /^(?:\d{8}|\d{12,14})$/.test(rawValue) ? rawValue : '';
}

function sanitizeDisplayUpc(value) {
  return normalizeStoredUpc(value) || 'Not Assigned';
}

function isTooLostDraftReady(release, isSandbox) {
  if (!release) return false;
  if (isSandbox) {
    return release.toolost_sandbox_draft_ready === true
      && Boolean(release.toolost_sandbox_release_id);
  }
  return release.toolost_production_export_status === 'draft_ready'
    && (release.toolost_production_completed_stages || []).includes('draft_ready')
    && Boolean(release.toolost_production_release_id);
}

function buildAdminReleaseEditUrl(releaseId) {
  const params = new URLSearchParams({
    releaseId,
    adminEdit: '1',
    returnTo: '/admin/export',
  });
  return `/upload?${params.toString()}`;
}

function buildSplitSummary(release) {
  const collaboratorSplits = Array.isArray(release?.collaborator_splits) ? release.collaborator_splits : [];
  if (collaboratorSplits.length === 0) {
    return 'Owner keeps 100%';
  }

  const lines = collaboratorSplits.map((split) => `${split.email} - ${Number(split.share_percent || 0).toFixed(2)}%`);
  const ownerShare = release?.owner_split_percent ?? Math.max(0, 100 - collaboratorSplits.reduce((sum, split) => sum + Number(split.share_percent || 0), 0));
  lines.unshift(`Owner - ${Number(ownerShare || 0).toFixed(2)}%`);
  return lines.join(', ');
}

function formatDateTime(value) {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString();
}

function sanitizeProviderText(value) {
  return String(value || '')
    .replace(/api-sandbox\.toolost\.com/gi, 'sandbox.delivery-api.internal')
    .replace(/api\.toolost\.com/gi, 'delivery-api.internal')
    .replace(/too\s*lost/gi, 'Delivery API')
    .replace(/toolost/gi, 'provider');
}

function formatApiErrorMessage(detail, fallback) {
  if (!detail) return sanitizeProviderText(fallback);
  if (typeof detail === 'string') return sanitizeProviderText(detail);
  if (Array.isArray(detail)) {
    const messages = detail.map((item) => item?.msg || item?.message || String(item || '')).filter(Boolean);
    return sanitizeProviderText(messages.join('; ') || fallback);
  }
  if (typeof detail?.message === 'string' && detail.message.trim()) {
    const diagnostics = [
      detail.status_code ? `HTTP ${detail.status_code}` : '',
      detail.upstream_context || '',
      detail.next_step || '',
    ].filter(Boolean);
    return sanitizeProviderText(diagnostics.length ? `${detail.message} (${diagnostics.join(' · ')})` : detail.message);
  }
  if (typeof detail?.detail === 'string' && detail.detail.trim()) {
    return sanitizeProviderText(detail.detail);
  }
  return sanitizeProviderText(fallback);
}

function normalizeQueueRelease(release) {
  if (!release || typeof release !== 'object' || !release.id) return null;
  const arrayFields = [
    'primary_artists',
    'primary_artists_full',
    'featured_artists',
    'featured_artists_full',
    'collaborator_splits',
    'credits',
  ];
  const normalized = { ...release };
  arrayFields.forEach((field) => {
    normalized[field] = Array.isArray(release[field]) ? release[field] : [];
  });
  normalized.tracks = Array.isArray(release.tracks)
    ? release.tracks.filter((track) => track && typeof track === 'object')
    : [];
  return normalized;
}

function formatArtistMappings(artists = []) {
  return artists
    .filter((artist) => artist?.name)
    .map((artist) => {
      const parts = [];
      if (artist.isNewArtist) parts.push('New artist');
      if (artist.spotifyUri) parts.push(`Spotify: ${artist.spotifyUri}`);
      if (artist.appleId) parts.push(`Apple: ${artist.appleId}`);
      if (artist.instagram) parts.push(`IG: ${artist.instagram}`);
      if (artist.tiktok) parts.push(`TikTok: ${artist.tiktok}`);
      return `${artist.name}${parts.length ? ` • ${parts.join(' • ')}` : ''}`;
    })
    .join('\n');
}

function formatCreditsList(credits = []) {
  if (!Array.isArray(credits) || credits.length === 0) return '—';
  return credits
    .map((credit) => {
      const roles = Array.isArray(credit?.role)
        ? credit.role.filter(Boolean)
        : Array.isArray(credit?.roles)
          ? credit.roles.filter(Boolean)
          : (credit?.role ? [credit.role] : []);
      return credit?.name && roles.length > 0
        ? `${credit.name} (${roles.join(', ')})`
        : '';
    })
    .filter(Boolean)
    .join(', ') || '—';
}

function formatTrackSummary(track, releaseUpc) {
  const parts = [];
  if (track?.genre) parts.push(`Genre: ${track.genre}`);
  if (track?.secondary_genre) parts.push(`Secondary Genre: ${track.secondary_genre}`);
  if (track?.language) parts.push(`Language: ${track.language}`);
  if (releaseUpc) parts.push(`UPC: ${sanitizeDisplayCode(releaseUpc)}`);
  if (track?.isrc) parts.push(`ISRC: ${sanitizeDisplayCode(track.isrc)}`);
  return parts.join(' • ') || '—';
}

function getTrackNumber(track, fallbackIndex = 0) {
  return Number(track?.track_number || track?.position || fallbackIndex + 1);
}

const inlineMetadataEditConfig = {
  Title: { field: 'title' },
  'Primary Artists': { field: 'primary_artists', type: 'list' },
  'Featured Artists': { field: 'featured_artists', type: 'list' },
  Genre: { field: 'genre' },
  'Secondary Genre': { field: 'secondary_genre' },
  Language: { field: 'language' },
  'Release Date': { field: 'release_date', type: 'date' },
  'Release Time': { field: 'release_time', type: 'time' },
  Explicit: { field: 'is_explicit', type: 'boolean' },
  UPC: { field: 'upc' },
  'Release-level ISRC': { field: 'isrc' },
  'Label Name': { field: 'label_name' },
  'Parent Label': { field: 'parent_label_name' },
  'Sublabel / Imprint': { field: 'sublabel_name' },
  'Assigned Artist': { field: 'assigned_artist_name' },
  'Release Spotify URI': { field: 'spotify_uri' },
  'Release Apple URI': { field: 'apple_uri' },
  Producers: { field: 'producers', type: 'list' },
  Remixers: { field: 'remixers', type: 'list' },
  'Transfer Release': { field: 'is_transfer', type: 'boolean' },
  'Original Release Date': { field: 'original_release_date', type: 'date' },
  'Original UPC': { field: 'original_upc' },
  'Original ISRC': { field: 'original_isrc' },
  'P-Line': { field: 'p_line' },
  'C-Line': { field: 'c_line' },
  'Rights Certified': { field: 'rights_certified', type: 'boolean' },
  'Release Songwriters': { field: 'songwriter_names', type: 'list' },
  'Internal Notes': { field: 'internal_notes', type: 'textarea' },
};

function getInlineEditInitialValue(value, config) {
  if (config?.type === 'boolean') return String(value || '').toUpperCase().startsWith('YES') ? 'true' : 'false';
  return value === '—' || value === 'Not Assigned' ? '' : String(value || '');
}

function MetadataRow({ label, value, onCopy, onEdit }) {
  const editConfig = inlineMetadataEditConfig[label];
  const [isEditing, setIsEditing] = useState(false);
  const [draftValue, setDraftValue] = useState(() => getInlineEditInitialValue(value, editConfig));
  const [isSaving, setIsSaving] = useState(false);

  const startEditing = () => {
    setDraftValue(getInlineEditInitialValue(value, editConfig));
    setIsEditing(true);
  };

  const saveEdit = async () => {
    setIsSaving(true);
    try {
      const nextValue = editConfig.type === 'boolean' ? draftValue === 'true' : draftValue;
      await onEdit(label, editConfig, nextValue);
      setIsEditing(false);
    } catch {
      // The parent surfaces the API error while keeping this editor open for correction.
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="flex items-start justify-between gap-4 py-3 border-b border-white/5 last:border-b-0">
      <div className="min-w-0 flex-1">
        <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-1">{label}</p>
        {isEditing ? (
          <div className="space-y-2">
            {editConfig.type === 'boolean' ? (
              <select
                value={draftValue}
                onChange={(event) => setDraftValue(event.target.value)}
                className="h-10 w-full rounded-md border border-white/10 bg-surface px-3 text-sm text-white"
              >
                <option value="true">Yes</option>
                <option value="false">No</option>
              </select>
            ) : editConfig.type === 'textarea' ? (
              <Textarea
                value={draftValue}
                onChange={(event) => setDraftValue(event.target.value)}
                className="min-h-24 bg-surface border-white/10 text-white"
                autoFocus
              />
            ) : (
              <Input
                type={editConfig.type === 'date' || editConfig.type === 'time' ? editConfig.type : 'text'}
                value={draftValue}
                onChange={(event) => setDraftValue(event.target.value)}
                className="bg-surface border-white/10 text-white"
                placeholder={editConfig.type === 'list' ? 'Separate names with commas' : undefined}
                autoFocus
              />
            )}
            <div className="flex items-center gap-2">
              <Button type="button" size="sm" onClick={saveEdit} disabled={isSaving} className="bg-emerald-500 hover:bg-emerald-600 text-white">
                {isSaving ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Save className="w-4 h-4 mr-1" />}
                Save
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setIsEditing(false)} disabled={isSaving} className="text-gray-400 hover:text-white">
                <X className="w-4 h-4 mr-1" />
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <p className="text-white break-words whitespace-pre-wrap">{value || '—'}</p>
        )}
      </div>
      {!isEditing && (
        <div className="flex items-center shrink-0">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={onCopy}
            className="text-gray-400 hover:text-white hover:bg-white/5"
            title={`Copy ${label}`}
          >
            <Clipboard className="w-4 h-4" />
          </Button>
          {editConfig && onEdit && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={startEditing}
              className="text-[#66a8ff] hover:text-white hover:bg-white/5"
              title={`Edit ${label}`}
            >
              <Pencil className="w-4 h-4" />
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function MetadataSection({ title, rows, onCopy, onEdit }) {
  const visibleRows = rows.filter(([label, value]) => inlineMetadataEditConfig[label] || (value !== undefined && value !== null && value !== ''));
  if (visibleRows.length === 0) return null;

  return (
    <div className="rounded-xl border border-white/10 bg-surface-elevated overflow-hidden">
      <div className="px-4 py-3 border-b border-white/10">
        <h3 className="font-unbounded text-sm text-white">{title}</h3>
      </div>
      <div className="px-4">
        {visibleRows.map(([label, value]) => (
          <MetadataRow key={`${title}-${label}`} label={label} value={value} onCopy={() => onCopy(label, value)} onEdit={onEdit} />
        ))}
      </div>
    </div>
  );
}

const agreementReviewConfig = {
  appears_valid: { label: 'Looks usable', className: 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/30' },
  needs_manual_review: { label: 'Review needed', className: 'bg-amber-500/10 text-amber-200 border border-amber-500/30' },
  manual_review_required: { label: 'Manual review', className: 'bg-amber-500/10 text-amber-200 border border-amber-500/30' },
  insufficient: { label: 'Weak proof', className: 'bg-red-500/10 text-red-300 border border-red-500/30' },
};

const moderationConfig = {
  CLEARED: { label: 'Cleared', className: 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/30' },
  FLAGGED: { label: 'Flagged', className: 'bg-red-500/10 text-red-300 border border-red-500/30' },
  PROCESSING: { label: 'Scanning', className: 'bg-amber-500/10 text-amber-200 border border-amber-500/30' },
  PENDING: { label: 'Pending Scan', className: 'bg-surface-elevated text-gray-300 border border-white/10' },
};

export default function AdminExport() {
  const [releases, setReleases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [toolostExportLoading, setToolostExportLoading] = useState(false);
  const [toolostStatus, setToolostStatus] = useState(null);
  const [toolostStatusError, setToolostStatusError] = useState('');
  const [toolostAuthLoading, setToolostAuthLoading] = useState(false);
  const [toolostCredentialFeedback, setToolostCredentialFeedback] = useState(null);
  const [pendingCount, setPendingCount] = useState(null);
  const [selectedRelease, setSelectedRelease] = useState(null);
  const [formState, setFormState] = useState({});
  const [actionLoading, setActionLoading] = useState('');
  const [copiedField, setCopiedField] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [bulkFailureDetails, setBulkFailureDetails] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [rejectDialogRelease, setRejectDialogRelease] = useState(null);
  const [rejectReason, setRejectReason] = useState('');

  const loadPageData = useCallback(async () => {
    setLoading(true);
    try {
      const [countResult, releasesResult, toolostResult] = await Promise.allSettled([
        adminAPI.exportPendingCount(),
        adminAPI.getPendingSubmissions(),
        adminAPI.getTooLostStatus(),
      ]);
      if (countResult.status !== 'fulfilled' || releasesResult.status !== 'fulfilled') {
        throw countResult.status === 'rejected' ? countResult.reason : releasesResult.reason;
      }
      const { data: countData } = countResult.value;
      const { data: releasesData } = releasesResult.value;
      const normalizedReleases = Array.isArray(releasesData)
        ? releasesData.map(normalizeQueueRelease).filter(Boolean)
        : [];
      if (!Array.isArray(releasesData)) {
        throw new Error('The export queue returned an invalid response.');
      }
      setPendingCount(countData.pending_count);
      setReleases(normalizedReleases);
      if (toolostResult.status === 'fulfilled') {
        setToolostStatus(toolostResult.value.data);
        setToolostStatusError('');
      } else {
        const err = toolostResult.reason;
        setToolostStatus(null);
        setToolostStatusError(formatApiErrorMessage(err?.response?.data?.detail, err?.message || 'Delivery API status is temporarily unavailable.'));
      }
      setSelectedRelease((current) => {
        if (!current?.id) return null;
        const refreshed = normalizedReleases.find((release) => release.id === current.id);
        return refreshed ? { ...current, ...refreshed } : null;
      });
      setSelectedIds((current) => current.filter((id) => normalizedReleases.some((release) => release.id === id)));
      setFormState(
        Object.fromEntries(
          normalizedReleases.map((release) => [
            release.id,
            {
              upc: normalizeStoredUpc(release.upc),
              isrc: release.isrc && release.isrc !== 'Not Assigned' ? release.isrc : '',
              external_pre_save_url: release.external_pre_save_url || '',
            },
          ])
        )
      );
      setErrorMessage('');
    } catch (err) {
      console.error('Failed to load pending submissions:', err);
      setErrorMessage(formatApiErrorMessage(err.response?.data?.detail, err.message || 'Failed to load pending submissions.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const initialize = async () => {
      await loadPageData();
      const params = new URLSearchParams(window.location.search);
      const callbackStatus = params.get('toolost');
      if (callbackStatus === 'connected') {
        setSuccessMessage('Delivery API OAuth connected for the configured environment.');
        window.history.replaceState({}, document.title, window.location.pathname);
      } else if (callbackStatus === 'error') {
        setErrorMessage(params.get('message') || 'Delivery API OAuth failed for the configured environment.');
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    };
    initialize();
  }, [loadPageData]);

  const selectedForm = selectedRelease ? formState[selectedRelease.id] || { upc: '', isrc: '', external_pre_save_url: '', trackIsrcs: {} } : { upc: '', isrc: '', external_pre_save_url: '', trackIsrcs: {} };

  const updateReleaseInState = (updatedRelease) => {
    if (!updatedRelease?.id) return;
    setReleases((current) => current.map((release) => (release.id === updatedRelease.id ? { ...release, ...updatedRelease } : release)));
    setSelectedRelease((current) => (current?.id === updatedRelease.id ? { ...current, ...updatedRelease } : current));
  };

  const openReleaseDetail = (release) => {
    setSelectedRelease(release);
  };

  const formatJson = (value) => {
    if (!value) return '';
    try {
      return sanitizeProviderText(JSON.stringify(value, null, 2));
    } catch (err) {
      return sanitizeProviderText(value);
    }
  };

  const buildUploadUrl = (release, type) => {
    if (!release) return '';
    if (type === 'audio') {
      return release.audio_url || '';
    }
    if (type === 'agreement') {
      return release.agreement_document_url || '';
    }
    return release.artwork_url || '';
  };

  const buildCombinedSocials = (release) => {
    const handles = [];
    const collect = (artists = []) => {
      artists.forEach((artist) => {
        if (artist?.instagram) handles.push(artist.instagram);
        if (artist?.tiktok) handles.push(artist.tiktok);
      });
    };
    collect(release?.primary_artists_full);
    collect(release?.featured_artists_full);
    return [...new Set(handles.filter(Boolean))].join(', ');
  };

  const buildTrackUploadUrl = (track) => track?.audio_url || track?.download_audio_url || '';

  const renderAcoustIdInsight = (release, compact = false) => {
    const acoustIdInsight = getAcoustIdInsight(release);
    if (!acoustIdInsight) {
      return null;
    }

    if (compact) {
      if (acoustIdInsight.status === 'matched') {
        return (
          <p className="text-xs text-amber-200 mt-2">
            Match: {acoustIdInsight.title}
            {acoustIdInsight.artist_text ? ` by ${acoustIdInsight.artist_text}` : ''}
          </p>
        );
      }

      return (
        <p className="text-xs text-red-300 mt-2 line-clamp-3">
          {acoustIdInsight.source === 'pipeline'
            ? 'Pipeline error: '
            : acoustIdInsight.source === 'video_text_ai'
              ? 'Video visual AI error: '
            : acoustIdInsight.source === 'video_qc'
              ? 'Video QC error: '
              : 'Probe error: '}
          {acoustIdInsight.error || acoustIdInsight.reason || 'Unknown issue'}
        </p>
      );
    }

    return (
      <div className="rounded-xl border border-white/10 bg-surface-elevated p-4">
        <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">
          {acoustIdInsight.source === 'pipeline'
            ? 'Moderation Insight'
            : acoustIdInsight.source === 'chromaprint'
              ? 'Chromaprint Insight'
            : acoustIdInsight.source === 'metadata_match'
              ? 'Metadata Match Insight'
            : acoustIdInsight.source === 'video_text_ai'
              ? 'Video Visual AI Insight'
            : acoustIdInsight.source === 'video_qc'
              ? 'Video QC Insight'
              : 'Chromaprint Insight'}
        </p>
        {acoustIdInsight.status === 'matched' ? (
          <>
            <p className="text-sm text-white">
              Matched track: <span className="font-medium">{acoustIdInsight.title}</span>
              {acoustIdInsight.artist_text ? ` by ${acoustIdInsight.artist_text}` : ''}
            </p>
            {acoustIdInsight.release_title && (
              <p className="text-xs text-gray-400 mt-1">Release: {acoustIdInsight.release_title}</p>
            )}
            {acoustIdInsight.match_timeline && (
              <p className="text-xs text-gray-400 mt-1">Timeline: {acoustIdInsight.match_timeline}</p>
            )}
            {acoustIdInsight.provider && (
              <p className="text-xs text-gray-400 mt-1">
                Provider: {acoustIdInsight.provider === 'apple music'
                  ? 'Apple Music'
                  : acoustIdInsight.provider === 'spotify'
                    ? 'Spotify'
                    : acoustIdInsight.provider === 'internal approved catalog'
                      ? 'Internal Approved Catalog'
                      : acoustIdInsight.provider}
              </p>
            )}
            {formatAcoustIdScore(acoustIdInsight.score) && (
              <p className="text-xs text-gray-400 mt-1">Confidence score: {formatAcoustIdScore(acoustIdInsight.score)}</p>
            )}
            <p className="text-xs text-amber-200 mt-2">{acoustIdInsight.claimant_note}</p>
            {acoustIdInsight.matched_audio_url && (
              <audio
                controls
                preload="none"
                src={acoustIdInsight.matched_audio_url}
                className="mt-3 w-full"
              />
            )}
            {acoustIdInsight.link && (
              <a
                href={acoustIdInsight.link}
                target="_blank"
                rel="noreferrer"
                className="inline-flex text-xs text-[#66a8ff] hover:text-white mt-2"
              >
                {acoustIdInsight.source === 'metadata_match'
                  ? 'Open catalog result'
                  : acoustIdInsight.matched_audio_url
                    ? 'Open matched audio track'
                    : 'Open MusicBrainz recording'}
              </a>
            )}
          </>
        ) : (
          <>
            <p className="text-sm text-white">
              {acoustIdInsight.source === 'pipeline'
                ? 'The moderation pipeline found evidence that still needs review.'
                : acoustIdInsight.source === 'metadata_match'
                  ? 'Platform metadata found a possible catalog match.'
                : acoustIdInsight.source === 'video_text_ai'
                  ? getVideoScanHeadline(acoustIdInsight)
                : acoustIdInsight.source === 'video_qc'
                  ? 'Video inspection found a file issue to review.'
                : 'Probe failed before a match could be identified.'}
            </p>
            <p className={`text-xs mt-2 whitespace-pre-wrap break-words ${
              acoustIdInsight.source === 'video_text_ai' && acoustIdInsight.status === 'unavailable'
                ? 'text-gray-400'
                : acoustIdInsight.source === 'metadata_match' && acoustIdInsight.status === 'unavailable'
                  ? 'text-gray-400'
                : 'text-red-300'
            }`}>{acoustIdInsight.error || acoustIdInsight.reason}</p>
            {acoustIdInsight.source === 'metadata_match' && acoustIdInsight.status !== 'unavailable' && acoustIdInsight.provider && (
              <p className="text-xs text-gray-400 mt-2">
                Provider: {acoustIdInsight.provider === 'apple music'
                  ? 'Apple Music'
                  : acoustIdInsight.provider === 'spotify'
                    ? 'Spotify'
                    : acoustIdInsight.provider === 'internal approved catalog'
                      ? 'Internal Approved Catalog'
                      : acoustIdInsight.provider}
              </p>
            )}
            {acoustIdInsight.source === 'video_text_ai' && getVideoScanSupportNote(acoustIdInsight) && (
              <p className="text-xs text-gray-400 mt-2 whitespace-pre-wrap break-words">
                Admin note: {getVideoScanSupportNote(acoustIdInsight)}
              </p>
            )}
            {acoustIdInsight.source === 'metadata_match' && acoustIdInsight.status === 'unavailable' && acoustIdInsight.support_action && (
              <p className="text-xs text-gray-400 mt-2 whitespace-pre-wrap break-words">
                Admin note: {acoustIdInsight.support_action}
              </p>
            )}
          </>
        )}
      </div>
    );
  };

  const metadataRows = useMemo(() => {
    if (!selectedRelease) return [];

    return [
      ['Title', selectedRelease.title],
      ['Primary Artists', selectedRelease.primary_artists?.join(', ')],
      ['Featured Artists', selectedRelease.featured_artists?.join(', ')],
      ['Instagram / TikTok', buildCombinedSocials(selectedRelease)],
      ['Genre', selectedRelease.genre],
      ['Secondary Genre', selectedRelease.secondary_genre],
      ['Language', selectedRelease.language],
      ['Release Date', selectedRelease.release_date],
      ['Transfer Release', selectedRelease.is_transfer ? 'YES' : 'NO'],
      ['Original Release Date', selectedRelease.original_release_date],
      ['Original UPC', sanitizeDisplayCode(selectedRelease.original_upc)],
      ['Original ISRC', sanitizeDisplayCode(selectedRelease.original_isrc)],
      ['Label Name', selectedRelease.label_name],
      ['Parent Label', selectedRelease.parent_label_name],
      ['Sublabel / Imprint', selectedRelease.sublabel_name],
      ['P-Line', selectedRelease.p_line],
      ['C-Line', selectedRelease.c_line],
      ['Explicit', selectedRelease.is_explicit || selectedRelease.explicit ? 'YES' : 'NO'],
      ['Rights Certified', selectedRelease.rights_certified ? `YES${selectedRelease.rights_certified_at ? ` • ${selectedRelease.rights_certified_at}` : ''}` : 'NO'],
      ['Rights Certification IP', selectedRelease.rights_certified_ip],
      ['Delivery Target', selectedRelease.distribution_target],
      ['Delivery Store Mode', selectedRelease.delivery_store_mode],
      ['Selected Delivery Stores', formatDeliveryStores(selectedRelease)],
      ['Additional Delivery', formatAdditionalDeliveries(selectedRelease)],
      ['Collaborator Splits', buildSplitSummary(selectedRelease)],
      ['Audio URL', buildUploadUrl(selectedRelease, 'audio')],
      ['Artwork URL', buildUploadUrl(selectedRelease, 'artwork')],
      ['Apple Motion Artwork 1:1', selectedRelease.apple_motion_artwork?.['1x1']?.url],
      ['Apple Motion Artwork 3:4', selectedRelease.apple_motion_artwork?.['3x4']?.url],
      ['License Document URL', buildUploadUrl(selectedRelease, 'agreement')],
    ];
  }, [selectedRelease]);

  const detailSections = useMemo(() => {
    if (!selectedRelease) return [];

    const artists = extractArtistsForDisplay(selectedRelease);
    const releaseUrls = [
      selectedRelease.smart_link_url,
      selectedRelease.external_pre_save_url ? selectedRelease.pre_save_url : null,
      selectedRelease.spotify_release_url,
      selectedRelease.apple_music_url,
    ].filter(Boolean);

    return [
      {
        title: 'Release Details',
        rows: [
          ['Title', selectedRelease.title],
          ['Primary Artists', selectedRelease.primary_artists?.join(', ')],
          ['Featured Artists', selectedRelease.featured_artists?.join(', ')],
          ['Artist Display', artists],
          ['Genre', selectedRelease.genre],
          ['Secondary Genre', selectedRelease.secondary_genre],
          ['Language', selectedRelease.language],
          ['Release Date', selectedRelease.release_date],
          ['Release Time', selectedRelease.release_time],
          ['Status', selectedRelease.status],
          ['Workflow Status', selectedRelease.workflow_status],
          ['Explicit', selectedRelease.is_explicit || selectedRelease.explicit ? 'YES' : 'NO'],
          ['UPC', sanitizeDisplayCode(selectedRelease.upc)],
          ['Release-level ISRC', sanitizeDisplayCode(selectedRelease.isrc)],
          ['Label Name', selectedRelease.label_name],
          ['Parent Label', selectedRelease.parent_label_name],
          ['Sublabel / Imprint', selectedRelease.sublabel_name],
          ['Assigned Artist', selectedRelease.assigned_artist_name],
          ['Distribution Target', selectedRelease.distribution_target],
          ['Delivery Store Mode', selectedRelease.delivery_store_mode],
          ['Selected Delivery Stores', formatDeliveryStores(selectedRelease)],
          ['Additional Delivery', formatAdditionalDeliveries(selectedRelease)],
          ['Provider Status', selectedRelease.toolost_provider_status],
          ['Provider UPC', selectedRelease.toolost_provider_upc],
          ['Provider Catalog Number', selectedRelease.toolost_provider_catalog_number],
          ['Provider Last Synced', formatDateTime(selectedRelease.toolost_provider_last_synced_at)],
          ['Release URLs', releaseUrls.join('\n')],
        ],
      },
      {
        title: 'Artist Mapping',
        rows: [
          ['Primary Artist Mappings', formatArtistMappings(selectedRelease.primary_artists_full)],
          ['Featured Artist Mappings', formatArtistMappings(selectedRelease.featured_artists_full)],
          ['Release Spotify URI', selectedRelease.spotify_uri],
          ['Release Apple URI', selectedRelease.apple_uri],
          ['Instagram / TikTok', buildCombinedSocials(selectedRelease)],
          ['Producers', (selectedRelease.producers || []).join(', ')],
          ['Remixers', (selectedRelease.remixers || []).join(', ')],
          ['Is New Artist Release', selectedRelease.is_new_artist ? 'YES' : 'NO'],
        ],
      },
      {
        title: 'Transfer And Rights',
        rows: [
          ['Transfer Release', selectedRelease.is_transfer ? 'YES' : 'NO'],
          ['Original Release Date', selectedRelease.original_release_date],
          ['Original UPC', sanitizeDisplayCode(selectedRelease.original_upc)],
          ['Original ISRC', sanitizeDisplayCode(selectedRelease.original_isrc)],
          ['P-Line', selectedRelease.p_line],
          ['C-Line', selectedRelease.c_line],
          ['Rights Certified', selectedRelease.rights_certified ? `YES${selectedRelease.rights_certified_at ? ` • ${selectedRelease.rights_certified_at}` : ''}` : 'NO'],
          ['Rights Certification IP', selectedRelease.rights_certified_ip],
          ['Cover Song', selectedRelease.is_cover_song ? 'YES' : 'NO'],
          ['Cover Song License Requested', selectedRelease.cover_song_license_requested ? 'YES' : 'NO'],
          ['Cover Song License Payment', (selectedRelease.cover_song_license_payment_status || 'NOT PAID').replace(/_/g, ' ').toUpperCase()],
          ['Cover Song License Paid At', formatDateTime(selectedRelease.cover_song_license_paid_at)],
          ['Cover Song License Amount', selectedRelease.cover_song_license_amount_total ? `$${(Number(selectedRelease.cover_song_license_amount_total) / 100).toFixed(2)} ${(selectedRelease.cover_song_license_currency || 'usd').toUpperCase()}` : null],
          ['Cover Song Filing Status', (selectedRelease.cover_song_license_filing_status || '').replace(/_/g, ' ').toUpperCase()],
          ['Licensing Filing Requested At', formatDateTime(selectedRelease.cover_song_license_filing_requested_at)],
          ['Licensing Admin Alerted At', formatDateTime(selectedRelease.cover_song_license_admin_notified_at)],
          ['License Document', selectedRelease.agreement_document_original_filename],
          ['License AI Review', selectedRelease.agreement_document_review?.summary],
          ['License AI Status', selectedRelease.agreement_document_review?.status ? selectedRelease.agreement_document_review.status.replace(/_/g, ' ') : 'Not reviewed'],
          ['Created At', formatDateTime(selectedRelease.created_at)],
          ['Updated At', formatDateTime(selectedRelease.updated_at)],
        ],
      },
      {
        title: 'Splits And Notes',
        rows: [
          ['Collaborator Splits', buildSplitSummary(selectedRelease)],
          ['Owner Split Percent', selectedRelease.owner_split_percent !== undefined ? `${Number(selectedRelease.owner_split_percent || 0).toFixed(2)}%` : '100.00%'],
          ['Release Credits', formatCreditsList(selectedRelease.credits)],
          ['Release Songwriters', (selectedRelease.songwriter_names || []).join(', ')],
          ['Release Notes', selectedRelease.submitter_review_notes || selectedRelease.submission_notes],
          ['Internal Notes', selectedRelease.internal_notes],
        ],
      },
      {
        title: 'Assets And Delivery',
        rows: [
          ['Audio URL', buildUploadUrl(selectedRelease, 'audio')],
          ['Artwork URL', buildUploadUrl(selectedRelease, 'artwork')],
          ['Apple Motion Artwork 1:1', selectedRelease.apple_motion_artwork?.['1x1']?.url],
          ['Apple Motion Artwork 3:4', selectedRelease.apple_motion_artwork?.['3x4']?.url],
          ['License Document URL', buildUploadUrl(selectedRelease, 'agreement')],
          ['Artwork Path', selectedRelease.artwork_path],
          ['Exported', selectedRelease.is_exported ? 'YES' : 'NO'],
          ['Exported At', formatDateTime(selectedRelease.exported_at)],
          ['Moderation Status', selectedRelease.moderation_status],
          ['Moderation Reason', selectedRelease.moderation_reason],
        ],
      },
    ];
  }, [selectedRelease]);

  const trackRows = useMemo(() => {
    if (!selectedRelease) return [];
    const previewTracks = selectedRelease.toolost_payload_preview?.tracks || [];
    return (selectedRelease.tracks || []).map((track, index) => {
      const providerPreview = previewTracks[index];
      return {
        ...track,
        upc: selectedRelease.upc,
        artistsText: providerPreview
          ? formatCreditsList(providerPreview.artists)
          : [
            ...(track.primary_artists || []),
            ...(track.featured_artists || []).map((artist) => `feat. ${artist}`),
          ].filter(Boolean).join(', ') || '—',
        writersText: providerPreview
          ? formatCreditsList(providerPreview.writers)
          : (track.songwriter_names || []).join(', ') || '—',
        creditsText: providerPreview
          ? formatCreditsList(providerPreview.credits)
          : formatCreditsList(track.credits),
        hasTooLostPreview: Boolean(providerPreview),
        summaryText: formatTrackSummary(track, selectedRelease.upc),
        audioUrl: buildTrackUploadUrl(track),
      };
    });
  }, [selectedRelease]);

  const selectableReleaseIds = useMemo(
    () => releases.map((release) => release.id),
    [releases]
  );

  const handleCopy = async (label, value) => {
    try {
      await navigator.clipboard.writeText(value || '');
      setCopiedField(label);
      window.setTimeout(() => setCopiedField(''), 1500);
    } catch (err) {
      console.error(`Failed to copy ${label}:`, err);
    }
  };

  const handleInlineMetadataEdit = async (label, config, value) => {
    if (!selectedRelease?.id) return;
    setErrorMessage('');
    setSuccessMessage('');
    try {
      const { data } = await adminAPI.updateExportMetadata(selectedRelease.id, {
        field: config.field,
        value,
      });
      if (!data?.release) throw new Error('The saved release was not returned.');
      const updatedRelease = normalizeQueueRelease(data.release);
      updateReleaseInState(updatedRelease);
      if (config.field === 'upc' || config.field === 'isrc') {
        setFormState((current) => ({
          ...current,
          [selectedRelease.id]: {
            ...(current[selectedRelease.id] || {}),
            [config.field]: config.field === 'upc' ? normalizeStoredUpc(updatedRelease.upc) : (updatedRelease.isrc || ''),
          },
        }));
      }
      setSuccessMessage(`${label} saved. The release remains in the export queue.`);
    } catch (err) {
      const detail = err.response?.data?.detail;
      const message = formatApiErrorMessage(detail, err.message || `Failed to save ${label}.`);
      setErrorMessage(message);
      throw err;
    }
  };

  function extractArtistsForDisplay(release) {
    const primary = (release?.primary_artists_full || []).map((artist) => artist?.name).filter(Boolean);
    const featured = (release?.featured_artists_full || []).map((artist) => artist?.name).filter(Boolean);
    return [...new Set([...primary, ...featured])].join(', ');
  }

  const updateCode = (releaseId, field, value) => {
    const nextValue = field === 'upc' ? normalizeUpcInput(value) : value;
    setFormState((current) => ({
      ...current,
      [releaseId]: {
        ...(current[releaseId] || { upc: '', isrc: '', trackIsrcs: {} }),
        [field]: nextValue,
      },
    }));
  };

  const updateTooLostOAuthCredentials = async (event) => {
    event.preventDefault();
    if (toolostAuthLoading) return;
    const form = event.currentTarget;
    const credentials = new FormData(form);
    setToolostAuthLoading(true);
    setToolostCredentialFeedback(null);
    try {
      const { data } = await adminAPI.updateTooLostOAuthCredentials(
        credentials.get('client_id').trim(),
        credentials.get('client_secret'),
      );
      form.elements.client_secret.value = '';
      setToolostStatus((status) => {
        if (!status) return status;
        const sameClient = status.client_id === data.client_id;
        const connected = sameClient && status.connected;
        return {
          ...status,
          client_id: data.client_id,
          client_id_configured: true,
          client_secret_configured: true,
          configured: true,
          connected,
          needs_oauth: !connected,
          token: sameClient ? status.token : null,
        };
      });
      setToolostCredentialFeedback({
        saved: true,
        message: 'OAuth credentials saved. Connect or reconnect the Delivery API, then test the connection.',
      });
    } catch {
      setToolostCredentialFeedback({ saved: false, message: 'Could not save the OAuth credentials. Check your entries and try again.' });
    } finally {
      setToolostAuthLoading(false);
    }
  };

  const connectTooLost = async () => {
    if (toolostAuthLoading) return;
    setToolostAuthLoading(true);
    setErrorMessage('');
    try {
      const { data } = await adminAPI.getTooLostAuthorizeUrl();
      window.location.assign(data.authorize_url);
    } catch (err) {
      setErrorMessage(formatApiErrorMessage(err.response?.data?.detail, err.message || 'Failed to start Delivery API OAuth.'));
      setToolostAuthLoading(false);
    }
  };

  const refreshTooLost = async () => {
    if (toolostAuthLoading) return;
    setToolostAuthLoading(true);
    setErrorMessage('');
    try {
      await adminAPI.refreshTooLostToken();
      const { data } = await adminAPI.getTooLostStatus();
      setToolostStatus(data);
      setSuccessMessage(`Delivery API ${data?.environment || toolostStatus?.environment || ''} token refreshed.`.replace('  ', ' '));
    } catch (err) {
      setErrorMessage(formatApiErrorMessage(err.response?.data?.detail, err.message || 'Failed to refresh Delivery API OAuth.'));
    } finally {
      setToolostAuthLoading(false);
    }
  };

  const testTooLost = async () => {
    if (toolostAuthLoading) return;
    setToolostAuthLoading(true);
    setErrorMessage('');
    try {
      const { data } = await adminAPI.testTooLostMe();
      const refreshed = await adminAPI.getTooLostStatus();
      setToolostStatus(refreshed.data);
      setSuccessMessage(`Delivery API ${refreshed.data?.environment || ''} test returned ${data.response?.status_code || 200} ${data.response?.status_text || 'OK'}.`);
    } catch (err) {
      const detail = err.response?.data?.detail;
      setErrorMessage(formatApiErrorMessage(detail, err.message || 'Delivery API connection test failed.'));
    } finally {
      setToolostAuthLoading(false);
    }
  };

  const refreshProviderRelease = async (release) => {
    if (!release?.id || actionLoading || !toolostStatus?.connected) return;
    setActionLoading(`toolost-refresh-${release.id}`);
    setErrorMessage('');
    try {
      const { data } = await adminAPI.refreshTooLostRelease(release.id);
      const refreshedRelease = normalizeQueueRelease(data.release);
      updateReleaseInState(refreshedRelease);
      setSuccessMessage(`Provider data refreshed${data.provider?.upc ? ` — UPC ${data.provider.upc}` : ''}.`);
      await loadPageData();
    } catch (err) {
      setErrorMessage(formatApiErrorMessage(err.response?.data?.detail, err.message || 'Failed to refresh provider release data.'));
    } finally {
      setActionLoading('');
    }
  };

  const handleTooLostExport = async (release, { reprepareDraft = false } = {}) => {
    if (!release?.id || actionLoading) return;
    const draftReady = isTooLostDraftReady(release, toolostStatus?.is_sandbox);
    const publishPreparedDraft = draftReady && !reprepareDraft;
    if (reprepareDraft) {
      const confirmation = 'Reprepare this Delivery API draft? This refreshes its current metadata, delivery choices, and tracks without publishing it.';
      if (!window.confirm(confirmation)) return;
    } else if (publishPreparedDraft) {
      const confirmation = toolostStatus?.is_sandbox
        ? 'Submit this prepared draft to the Delivery API sandbox now?'
        : 'Publish this prepared Delivery API draft now? This sends it to Delivery API for distribution.';
      if (!window.confirm(confirmation)) return;
    }
    const form = formState[release.id] || { upc: '', isrc: '', trackIsrcs: {} };
    const tracks = (release.tracks || []).map((track, index) => {
      const trackNumber = getTrackNumber(track, index);
      return {
        track_number: trackNumber,
        isrc: (form.trackIsrcs || {})[trackNumber] || track.isrc || (release.tracks?.length === 1 ? form.isrc : '') || '',
      };
    });
    setActionLoading(reprepareDraft ? `toolost-reprepare-${release.id}` : `toolost-${release.id}`);
    setErrorMessage('');
    setSuccessMessage('');
    try {
      const { data } = await adminAPI.exportTooLostRelease(release.id, {
        upc: form.upc || normalizeStoredUpc(release.upc),
        isrc: form.isrc || release.isrc || (tracks.length === 1 ? tracks[0].isrc : '') || '',
        external_pre_save_url: form.external_pre_save_url || release.external_pre_save_url || '',
        tracks,
        submit_to_provider: publishPreparedDraft,
        reprepare_draft: reprepareDraft,
      });
      if (!data || typeof data !== 'object' || !data.environment || !data.release || !data.toolost_release_id || !data.message) {
        throw new Error('Delivery API returned an incomplete success response; the queue will be refreshed before retry is allowed.');
      }
      setSuccessMessage(data.message || (data.draft_ready
        ? `${release.title} is ready as an unpublished Delivery API draft.`
        : `${release.title} was submitted to Delivery API.`));
      if (data.usage) {
        setToolostStatus((current) => ({ ...(current || {}), usage: data.usage }));
      }
      if (data.provider_submitted) {
        setSelectedRelease(null);
        setSelectedIds((current) => current.filter((id) => id !== release.id));
      } else if (data.release) {
        setSelectedRelease(data.release);
      }
      await loadPageData();
    } catch (err) {
      const detail = err.response?.data?.detail;
      try {
        await loadPageData();
      } catch {
        // Preserve the original export error; loadPageData reports its own queue failure.
      }
      setErrorMessage(formatApiErrorMessage(detail, err.message || 'Delivery API export failed. The saved checkpoint can be retried safely.'));
    } finally {
      setActionLoading('');
    }
  };

  const handleMarkDistributed = async (release) => {
    if (!release?.id || actionLoading) return;
    if (toolostStatus?.is_sandbox && !window.confirm('This is a live queue action, not a sandbox test. It will move the original release out of the export queue. Continue?')) return;
    const form = formState[release.id] || { upc: '', isrc: '', trackIsrcs: {} };
    const tracks = (release.tracks || []).map((track, index) => {
      const trackNumber = getTrackNumber(track, index);
      return {
        track_number: trackNumber,
        isrc: (form.trackIsrcs || {})[trackNumber] || track.isrc || (release.tracks?.length === 1 ? form.isrc : '') || '',
      };
    });
    setActionLoading(release.id);
    setErrorMessage('');
    try {
      const { data } = await adminAPI.markDistributed(release.id, {
        upc: form.upc || normalizeStoredUpc(release.upc),
        isrc: form.isrc || release.isrc || (tracks.length === 1 ? tracks[0].isrc : '') || '',
        external_pre_save_url: form.external_pre_save_url || '',
        force: true,
        tracks,
      });
      setSuccessMessage(data.message || `${release.title} was marked Sent without API.`);
      setSelectedRelease(null);
      setSelectedIds((current) => current.filter((id) => id !== release.id));
      await loadPageData();
      window.setTimeout(() => setSuccessMessage(''), 3000);
    } catch (err) {
      console.error('Failed to mark release distributed:', err);
      const detail = err.response?.data?.detail;
      const fallbackMessage = err.message || 'Failed to move release to distribution.';
      setErrorMessage(formatApiErrorMessage(detail, fallbackMessage));
    } finally {
      setActionLoading('');
    }
  };

  const handleBulkSendToStores = async () => {
    if (selectedIds.length === 0 || actionLoading) return;
    if (toolostStatus?.is_sandbox && !window.confirm('Bulk Queue without API is a live action. It will move the selected original releases out of the export queue. Continue?')) return;
    const eligibleReleaseIds = selectedIds.filter((id) => {
      const release = releases.find((item) => item.id === id);
      return release && release.moderation_status === 'CLEARED' && !release.edit_pending_review;
    });
    if (eligibleReleaseIds.length === 0) {
      setErrorMessage('Select at least one cleared release before using bulk send.');
      return;
    }
    setActionLoading('bulk-distribute');
    setErrorMessage('');
    try {
      const results = await Promise.all(
        eligibleReleaseIds.map((releaseId) => {
          const release = releases.find((item) => item.id === releaseId);
          const form = formState[releaseId] || { upc: '', isrc: '', trackIsrcs: {} };
          const tracks = (release?.tracks || []).map((track, index) => {
            const trackNumber = getTrackNumber(track, index);
            return {
              track_number: trackNumber,
              isrc: (form.trackIsrcs || {})[trackNumber] || track.isrc || (release.tracks?.length === 1 ? form.isrc : '') || '',
            };
          });
          return adminAPI.markDistributed(releaseId, {
            upc: form.upc || normalizeStoredUpc(release?.upc),
            isrc: form.isrc || release?.isrc || (tracks.length === 1 ? tracks[0].isrc : '') || '',
            external_pre_save_url: form.external_pre_save_url || '',
            tracks,
          });
        })
      );
      results.forEach(({ data }) => {
        if (data?.release) updateReleaseInState(data.release);
      });
      setSuccessMessage(`${eligibleReleaseIds.length} release${eligibleReleaseIds.length === 1 ? '' : 's'} moved to pending distribution.`);
      setSelectedIds((current) => current.filter((id) => !eligibleReleaseIds.includes(id)));
      await loadPageData();
      window.setTimeout(() => setSuccessMessage(''), 3000);
    } catch (err) {
      console.error('Bulk send to distribution failed:', err);
      const detail = err.response?.data?.detail;
      const fallbackMessage = err.message || 'Bulk send to distribution failed.';
      setErrorMessage(formatApiErrorMessage(detail, fallbackMessage));
    } finally {
      setActionLoading('');
    }
  };

  const handleBulkApiExport = async () => {
    if (selectedIds.length === 0 || actionLoading || !toolostStatus?.connected) return;
    const selectedReleases = selectedIds.map((id) => releases.find((release) => release.id === id)).filter(Boolean);
    if (!selectedReleases.length) return;
    if (!window.confirm(`Prepare and publish ${selectedReleases.length} selected release${selectedReleases.length === 1 ? '' : 's'} through the Delivery API? TRB will prepare the drafts first, then publish every draft that passes validation.`)) return;
    setActionLoading('bulk-api-export');
    setErrorMessage('');
    setBulkFailureDetails([]);
    setSuccessMessage('Bulk Delivery API run started. Releases will be processed in order to protect the provider quota.');
    try {
      const items = selectedReleases.map((release) => {
        const form = formState[release.id] || { upc: '', isrc: '', external_pre_save_url: '', trackIsrcs: {} };
        const tracks = (release.tracks || []).map((track, index) => {
          const trackNumber = getTrackNumber(track, index);
          return {
            track_number: trackNumber,
            isrc: (form.trackIsrcs || {})[trackNumber] || track.isrc || (release.tracks?.length === 1 ? form.isrc : '') || '',
          };
        });
        return {
          release_id: release.id,
          upc: form.upc || normalizeStoredUpc(release.upc),
          isrc: form.isrc || release.isrc || (tracks.length === 1 ? tracks[0].isrc : '') || '',
          external_pre_save_url: form.external_pre_save_url || release.external_pre_save_url || '',
          tracks,
        };
      });
      const { data } = await adminAPI.bulkExportTooLostReleases(items);
      const failedItems = (data?.results || []).filter((item) => item.status === 'failed');
      const failureDetails = failedItems.map((item) => ({
        release_id: item.release_id,
        title: item.title || selectedReleases.find((release) => release.id === item.release_id)?.title || item.release_id,
        phase: item.phase || 'bulk request',
        message: item.message || 'The Delivery API did not return an error message for this release.',
      }));
      const publishedIds = (data?.results || [])
        .filter((item) => item.phase === 'publish' && item.status === 'succeeded')
        .map((item) => item.release_id);
      setSuccessMessage(data?.message || `Bulk Delivery API run finished: ${data?.prepared || 0} prepared, ${data?.published || 0} published.`);
      if (publishedIds.length) setSelectedIds((current) => current.filter((id) => !publishedIds.includes(id)));
      await loadPageData();
      setBulkFailureDetails(failureDetails);
      if (failureDetails.length) {
        setErrorMessage(`Bulk delivery returned ${failureDetails.length} release error${failureDetails.length === 1 ? '' : 's'}. See the details below.`);
      }
    } catch (err) {
      const message = formatApiErrorMessage(err.response?.data?.detail, err.message || 'Bulk Delivery API export failed.');
      await loadPageData();
      setBulkFailureDetails([{
        release_id: 'bulk-request',
        title: 'Bulk Delivery API request',
        phase: 'request',
        message,
      }]);
      setErrorMessage(message);
    } finally {
      setActionLoading('');
    }
  };

  const openRejectDialog = (release) => {
    setSelectedRelease(null);
    setRejectDialogRelease(release);
    setRejectReason(release?.moderation_reason || '');
  };

  const closeRejectDialog = (force = false) => {
    if (actionLoading && !force) return;
    setRejectDialogRelease(null);
    setRejectReason('');
  };

  const handleRejectRelease = async () => {
    if (!rejectDialogRelease || actionLoading) return;

    const reason = rejectReason.trim();
    if (!reason) return;

    setActionLoading(rejectDialogRelease.id);
    try {
      await adminAPI.rejectReleaseFromExport(rejectDialogRelease.id, { reason });
      setSuccessMessage(`${rejectDialogRelease.title} rejected and the owner was emailed.`);
      if (selectedRelease?.id === rejectDialogRelease.id) {
        setSelectedRelease(null);
      }
      closeRejectDialog(true);
      await loadPageData();
      window.setTimeout(() => setSuccessMessage(''), 2500);
    } catch (err) {
      console.error('Failed to reject release:', err);
      setErrorMessage(formatApiErrorMessage(err.response?.data?.detail, err.message || 'Failed to reject release.'));
    } finally {
      setActionLoading('');
    }
  };

  const handleDownloadTooLostTestExport = async () => {
    setToolostExportLoading(true);
    setErrorMessage('');
    try {
      const { data } = await adminAPI.getTooLostTestExport();
      const blob = data instanceof Blob ? data : new Blob([data], { type: 'text/csv;charset=utf-8' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `delivery-api-test-export-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      setSuccessMessage('Delivery API test export downloaded. This preview does not replace the current export flow.');
      window.setTimeout(() => setSuccessMessage(''), 3000);
    } catch (err) {
      console.error('Failed to download Delivery API test export:', err);
      setErrorMessage(formatApiErrorMessage(err.response?.data?.detail, err.message || 'Failed to download Delivery API test export.'));
    } finally {
      setToolostExportLoading(false);
    }
  };

  const toggleSelected = (releaseId, checked) => {
    setSelectedIds((current) => (
      checked ? [...new Set([...current, releaseId])] : current.filter((id) => id !== releaseId)
    ));
  };

  const toggleAll = (checked) => {
    setSelectedIds(checked ? selectableReleaseIds : []);
  };

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-500/20 flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
            </div>
            <div>
              <h1 className="font-unbounded text-2xl font-bold text-white" data-testid="admin-export-title">
                Pending Submissions Queue
              </h1>
              <p className="text-gray-400 text-sm">
                Review metadata, copy fields, and bridge approved releases into the distributor dashboard.
              </p>
            </div>
          </div>

          <div className="flex flex-col items-start gap-2 lg:items-end">
            <Button
              type="button"
              variant="outline"
              onClick={handleDownloadTooLostTestExport}
              disabled={toolostExportLoading}
              className="border-white/10 text-white hover:bg-white/5"
            >
              {toolostExportLoading ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-4 h-4 mr-2" />
              )}
              Download Delivery API Test CSV
            </Button>
            <p className="max-w-sm text-xs text-gray-500 lg:text-right">
              Pull every release in the system into a Delivery API-style CSV without changing the current export flow.
            </p>
          </div>
        </div>

        <div className="mb-6 rounded-xl border border-[#0070f3]/25 bg-[#0070f3]/[0.07] p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff]">
                Delivery API {toolostStatus ? (toolostStatus.is_sandbox ? 'Sandbox' : 'Production') : 'Connection'}
              </p>
              <h2 className="mt-1 font-unbounded text-lg text-white">
                {toolostStatusError
                  ? 'Status unavailable — export queue is still usable'
                  : !toolostStatus
                    ? 'Checking configuration…'
                    : toolostStatus.connected
                      ? 'Connected'
                      : toolostStatus.configured
                        ? 'Ready to connect'
                        : 'Credentials required'}
              </h2>
              <p className="mt-2 text-sm text-gray-400">
                {toolostStatus?.is_sandbox
                  ? 'Sandbox sends use a hidden copy and leave the real release waiting in this export queue.'
                  : `TRB stops at ${Number(toolostStatus?.usage?.local_budget || 4500).toLocaleString()} calls per month and preserves a ${Number(toolostStatus?.usage?.remote_reserve || 500).toLocaleString()}-call reserve.`}
              </p>
              {toolostStatusError && <p className="mt-2 text-xs text-amber-200">{toolostStatusError}</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={connectTooLost} disabled={toolostAuthLoading} className="bg-white text-black hover:bg-white/90">
                {toolostAuthLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                {toolostStatus?.connected ? 'Reconnect Delivery API' : 'Connect Delivery API'}
              </Button>
              {toolostStatus?.connected && (
                <>
                  <Button type="button" onClick={testTooLost} disabled={toolostAuthLoading} variant="outline" className="border-white/10 text-white hover:bg-white/5">
                    {toolostAuthLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
                    Test connection
                  </Button>
                  <Button type="button" onClick={refreshTooLost} disabled={toolostAuthLoading} variant="outline" className="border-white/10 text-white hover:bg-white/5">
                    <RefreshCw className="mr-2 h-4 w-4" />
                    Refresh token
                  </Button>
                </>
              )}
            </div>
          </div>
          {toolostStatus?.can_update_client_secret && (
            <form method="post" onSubmit={updateTooLostOAuthCredentials} className="mt-4 border-t border-white/10 pt-4">
              <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="toolost-client-id" className="block text-sm font-medium text-white">
                    Too Lost OAuth client ID
                  </label>
                  <Input
                    id="toolost-client-id"
                    name="client_id"
                    defaultValue={toolostStatus.client_id || ''}
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={512}
                    required
                    disabled={toolostAuthLoading}
                    className="mt-2 border-white/15 bg-black/20 text-white"
                  />
                </div>
                <div>
                  <label htmlFor="toolost-client-secret" className="block text-sm font-medium text-white">
                    Too Lost production client secret
                  </label>
                  <Input
                    id="toolost-client-secret"
                    name="client_secret"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Enter the client secret"
                    maxLength={4096}
                    pattern="[!-~]+"
                    required
                    disabled={toolostAuthLoading}
                    className="mt-2 border-white/15 bg-black/20 text-white"
                  />
                </div>
              </div>
              <Button type="submit" disabled={toolostAuthLoading} className="mt-3">
                Save OAuth credentials
              </Button>
              {toolostCredentialFeedback && (
                <p role={toolostCredentialFeedback.saved ? 'status' : 'alert'} className={`mt-2 text-sm ${toolostCredentialFeedback.saved ? 'text-green-300' : 'text-red-300'}`}>
                  {toolostCredentialFeedback.message}
                </p>
              )}
            </form>
          )}
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-white/10 bg-black/10 p-3">
              <p className="text-xs text-gray-500">TRB safety usage</p>
              <p className="mt-1 text-white">{Number(toolostStatus?.usage?.local_calls || 0).toLocaleString()} / {Number(toolostStatus?.usage?.local_budget || 4500).toLocaleString()}</p>
            </div>
            <div className="rounded-lg border border-white/10 bg-black/10 p-3">
              <p className="text-xs text-gray-500">Delivery API reported usage</p>
              <p className="mt-1 text-white">{toolostStatus?.usage?.remote_used == null ? 'Available after first call' : `${Number(toolostStatus.usage.remote_used).toLocaleString()} / ${Number(toolostStatus.usage.remote_limit || 5000).toLocaleString()}`}</p>
            </div>
            <div className="rounded-lg border border-white/10 bg-black/10 p-3">
              <p className="text-xs text-gray-500">Rate guard</p>
              <p className="mt-1 text-white">{toolostStatus?.usage?.requests_per_minute || 25} / minute</p>
            </div>
          </div>
        </div>

        {pendingCount !== null && (
          <div
            className={`p-4 rounded-lg border mb-6 flex items-center justify-between ${
              pendingCount > 0 ? 'bg-[#0070f3]/10 border-[#0070f3]/30' : 'bg-surface border-white/10'
            }`}
            data-testid="pending-export-counter"
          >
            <div className="flex items-center gap-3">
              {pendingCount > 0 ? (
                <AlertCircle className="w-5 h-5 text-[#0070f3]" />
              ) : (
                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
              )}
              <div>
                <p className="text-white font-semibold">
                  {pendingCount > 0 ? `${pendingCount} submission${pendingCount !== 1 ? 's' : ''} ready` : 'All caught up'}
                </p>
                <p className="text-sm text-gray-400">
                  {pendingCount > 0
                    ? `${pendingCount} approved release${pendingCount === 1 ? '' : 's'} waiting for distribution`
                    : 'No pending submissions in the bridge queue'}
                </p>
              </div>
            </div>
            {pendingCount > 0 && (
              <span className="text-2xl font-unbounded font-bold text-[#0070f3]">{pendingCount}</span>
            )}
          </div>
        )}

        {successMessage && (
          <div className="p-3 rounded bg-emerald-500/10 border border-emerald-500/40 text-emerald-300 text-sm mb-6">
            {successMessage}
          </div>
        )}

        {errorMessage && (
          <div className="p-3 rounded bg-red-500/10 border border-red-500/40 text-red-200 text-sm mb-6">
            {errorMessage}
          </div>
        )}

        {bulkFailureDetails.length > 0 && (
          <div className="p-4 rounded bg-red-500/10 border border-red-500/40 text-red-100 text-sm mb-6" role="alert">
            <p className="font-semibold text-red-200">Bulk delivery errors</p>
            <div className="mt-3 space-y-3">
              {bulkFailureDetails.map((item, index) => (
                <div key={`${item.release_id}-${item.phase}-${index}`} className="rounded border border-red-500/25 bg-black/20 p-3">
                  <p className="font-medium text-white">{item.title}</p>
                  <p className="mt-1 text-xs uppercase tracking-wide text-red-300">{item.phase}</p>
                  <p className="mt-1 whitespace-pre-wrap break-words text-red-100">{item.message}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {releases.length > 0 && (
          <div className="mb-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm text-gray-400">
                {selectedIds.length > 0 ? `${selectedIds.length} selected` : 'Select releases to apply bulk actions'}
              </p>
              <p className="mt-1 text-xs text-gray-500">
                Select cleared releases to bulk send, or open one to review details before moving it to distribution.
              </p>
            </div>
            <Button
              type="button"
              onClick={handleBulkSendToStores}
              disabled={selectedIds.length === 0 || Boolean(actionLoading)}
              className="bg-emerald-500 hover:bg-emerald-600 text-white"
            >
              {actionLoading === 'bulk-distribute' ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
              {toolostStatus?.is_sandbox ? 'Bulk Queue without API (live)' : 'Bulk Queue without API'}
            </Button>
            <Button
              type="button"
              onClick={handleBulkApiExport}
              disabled={selectedIds.length === 0 || Boolean(actionLoading) || !toolostStatus?.connected}
              className="bg-[#0070f3] hover:bg-[#0060d0] text-white"
            >
              {actionLoading === 'bulk-api-export' ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Send className="w-4 h-4 mr-2" />}
              Bulk Prepare + Publish API
            </Button>
          </div>
        )}

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-xl border border-white/10 bg-surface overflow-hidden"
        >
          <div className="grid grid-cols-[0.45fr_1.6fr_1.2fr_0.9fr_1fr_1.1fr_1.1fr_0.9fr] gap-4 px-6 py-4 border-b border-white/10 text-xs uppercase tracking-[0.2em] text-gray-500 items-center">
            <span>
              <Checkbox
                checked={selectableReleaseIds.length > 0 && selectedIds.length === selectableReleaseIds.length}
                onCheckedChange={(checked) => toggleAll(Boolean(checked))}
                disabled={Boolean(actionLoading)}
                aria-label="Select all submissions"
              />
            </span>
            <span>Title</span>
            <span>Artist</span>
            <span>Moderation</span>
            <span>Genre</span>
            <span>UPC</span>
            <span>ISRC</span>
            <span>Action</span>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
            </div>
          ) : releases.length === 0 ? (
            <div className="text-center py-20">
              <CheckCircle2 className="w-16 h-16 text-emerald-500/40 mx-auto mb-4" />
              <h3 className="text-xl font-semibold text-white mb-2">No pending submissions</h3>
              <p className="text-gray-400">Approved releases will appear here for manual distribution.</p>
            </div>
          ) : (
            releases.map((release, index) => (
              <motion.div
                key={release.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.03 }}
                className="grid grid-cols-[0.45fr_1.6fr_1.2fr_0.9fr_1fr_1.1fr_1.1fr_0.9fr] gap-4 px-6 py-5 border-b border-white/5 last:border-b-0 items-center"
                data-testid={`pending-submission-${release.id}`}
              >
                <div>
                  <Checkbox
                    checked={selectedIds.includes(release.id)}
                    onCheckedChange={(checked) => toggleSelected(release.id, Boolean(checked))}
                    disabled={Boolean(actionLoading) || release.toolost_export_locked}
                    aria-label={`Select ${release.title}`}
                  />
                </div>
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => openReleaseDetail(release)}
                    className="max-w-full truncate text-left font-medium text-white underline-offset-4 hover:text-[#66a8ff] hover:underline"
                  >
                    {release.title}
                  </button>
                  <p className="text-xs text-gray-500 truncate">{release.release_date}</p>
                  {(release.submitter_review_notes || release.submission_notes || release.internal_notes) && (
                    <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-[11px] text-amber-100/75" title={release.submitter_review_notes || release.submission_notes || release.internal_notes}>
                      Notes: {release.submitter_review_notes || release.submission_notes || release.internal_notes}
                    </p>
                  )}
                  {release.toolost_sandbox_test_passed && (
                    <span className="mt-1 inline-flex rounded-full border border-sky-400/30 bg-sky-500/10 px-2 py-0.5 text-[10px] font-medium text-sky-200">
                      Sandbox passed
                    </span>
                  )}
                  {isTooLostDraftReady(release, toolostStatus?.is_sandbox) && (
                    <span className="mt-1 ml-1 inline-flex rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-200">
                      Delivery API draft ready
                    </span>
                  )}
                  {release.toolost_export_locked && (
                    <span className="mt-1 ml-1 inline-flex rounded-full border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                      API export running
                    </span>
                  )}
                  {release.automated_delivery_status === 'needs_review' && (
                    <div className="mt-2 rounded border border-amber-400/30 bg-amber-500/10 px-2 py-1 text-[11px] text-amber-200">
                      <span className="font-medium">Automation held:</span>{' '}
                      {(release.automated_delivery_reasons || []).join(' ')}
                    </div>
                  )}
                  {release.automated_delivery_status === 'export_failed' && (
                    <div className="mt-2 rounded border border-red-400/30 bg-red-500/10 px-2 py-1 text-[11px] text-red-200">
                      <span className="font-medium">Automation failed:</span>{' '}
                      {release.automated_delivery_error || release.toolost_production_export_error || 'Delivery API export failed.'}
                    </div>
                  )}
                </div>
                <p className="text-gray-300 text-sm truncate">{release.primary_artists?.join(', ') || 'Unknown artist'}</p>
                <div>
                  <span className={`inline-flex px-3 py-1 rounded-full text-xs font-medium ${moderationConfig[release.moderation_status || 'PENDING']?.className || moderationConfig.PENDING.className}`}>
                    {moderationConfig[release.moderation_status || 'PENDING']?.label || release.moderation_status}
                  </span>
                  {release.moderation_reason && (
                    <p className="text-xs text-red-300 mt-2">{release.moderation_reason}</p>
                  )}
                  {renderAcoustIdInsight(release, true)}
                </div>
                <p className="text-gray-400 text-sm">{release.genre || '—'}</p>
                <Input
                  value={formState[release.id]?.upc || ''}
                  onChange={(e) => updateCode(release.id, 'upc', e.target.value)}
                  placeholder={sanitizeDisplayUpc(release.upc)}
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={14}
                  className="bg-surface-elevated border-white/10 text-white"
                  data-testid={`submission-upc-${release.id}`}
                />
                <Input
                  value={formState[release.id]?.isrc || ''}
                  onChange={(e) => updateCode(release.id, 'isrc', e.target.value)}
                  placeholder={sanitizeDisplayCode(release.isrc)}
                  className="bg-surface-elevated border-white/10 text-white"
                  data-testid={`submission-isrc-${release.id}`}
                />
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => openReleaseDetail(release)}
                    className="border-white/10 text-white hover:bg-white/5"
                    data-testid={`view-submission-${release.id}`}
                  >
                    <Eye className="w-4 h-4 mr-2" />
                    View Data
                  </Button>
                  <Button asChild type="button" variant="outline" className="border-[#0070f3]/30 text-[#9fc8ff] hover:bg-[#0070f3]/10">
                    <Link to={buildAdminReleaseEditUrl(release.id)}>
                      <Pencil className="w-4 h-4" />
                      <span className="sr-only">Edit full release</span>
                    </Link>
                  </Button>
                  {release.moderation_status === 'FLAGGED' && (
                    <span className="text-xs text-red-300" title="Send to distribution is blocked until this release is fixed or an admin override is used from View Data.">Blocked</span>
                  )}
                </div>
              </motion.div>
            ))
          )}
        </motion.div>

        <Dialog open={!!selectedRelease} onOpenChange={(open) => {
          if (!open && !actionLoading) {
            setSelectedRelease(null);
          }
        }}>
          <DialogContent className="bg-surface border-white/10 max-w-3xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-white font-unbounded">
                {selectedRelease?.title || 'Submission Data'}
              </DialogTitle>
              <DialogDescription className="sr-only">
                Review export metadata, download assets, and send or reject the selected release.
              </DialogDescription>
            </DialogHeader>

            {selectedRelease && (
              <div className="space-y-6">
                <div className="rounded-xl border border-white/10 bg-surface-elevated px-4 py-3 text-sm text-gray-400">
                  {copiedField ? `${copiedField} copied to clipboard.` : 'Copy any field below for fast manual entry.'}
                  {selectedRelease.toolost_sandbox_test_passed && (
                    <p className="mt-2 text-xs text-sky-200">
                      This exact queued version passed the Delivery API sandbox{selectedRelease.toolost_sandbox_tested_at ? ` on ${formatDateTime(selectedRelease.toolost_sandbox_tested_at)}` : ''}.
                    </p>
                  )}
                  {isTooLostDraftReady(selectedRelease, toolostStatus?.is_sandbox)
                    && !(selectedRelease.toolost_production_manual_completion_checklist || []).length && (
                    <p className="mt-2 text-xs text-emerald-200">
                      The complete Delivery API draft is ready with its metadata and audio. It has not been published; review it, then use the publish button below when ready.
                    </p>
                  )}
                  {(selectedRelease.toolost_production_manual_completion_checklist || []).length > 0 && (
                    <div className="mt-3 rounded-lg border border-amber-400/25 bg-amber-400/10 p-3 text-amber-100">
                      <p className="text-xs font-semibold uppercase tracking-[0.14em]">Before publishing Dolby Atmos</p>
                      <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs text-amber-100/85">
                        {selectedRelease.toolost_production_manual_completion_checklist.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ol>
                    </div>
                  )}
                </div>

                <Button asChild type="button" variant="outline" className="w-full border-[#0070f3]/30 text-[#b8d8ff] hover:bg-[#0070f3]/10 hover:text-white">
                  <Link to={buildAdminReleaseEditUrl(selectedRelease.id)}>
                    <Pencil className="w-4 h-4 mr-2" />
                    Edit Full Release Information
                  </Link>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => refreshProviderRelease(selectedRelease)}
                  disabled={Boolean(actionLoading) || !toolostStatus?.connected || (!selectedRelease.toolost_production_release_id && !selectedRelease.toolost_sandbox_release_id)}
                  className="w-full border-emerald-400/25 text-emerald-200 hover:bg-emerald-500/10"
                >
                  {actionLoading === `toolost-refresh-${selectedRelease.id}` ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <RefreshCw className="w-4 h-4 mr-2" />}
                  Pull Provider UPC, Status &amp; Catalog Data
                </Button>
                <p className="-mt-4 text-xs text-gray-500">
                  Edit metadata, dates, artists, credits, licensing, territories, and delivery choices. Saved changes return through review; submitted artwork and audio stay locked.
                </p>

                {renderAcoustIdInsight(selectedRelease)}

                <MetadataSection title="Quick Copy" rows={metadataRows} onCopy={handleCopy} onEdit={handleInlineMetadataEdit} />

                <div className="grid gap-4">
                  {detailSections.map((section) => (
                    <MetadataSection key={section.title} title={section.title} rows={section.rows} onCopy={handleCopy} onEdit={handleInlineMetadataEdit} />
                  ))}
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <a
                    href={adminAPI.downloadAssetsZipUrl(selectedRelease.id)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center rounded-md border border-white/10 px-4 py-2 text-sm font-medium text-white hover:bg-white/5"
                  >
                    <Download className="w-4 h-4 mr-2" />
                    Download All Assets Zip
                  </a>
                  <a
                    href={buildUploadUrl(selectedRelease, 'artwork')}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center rounded-md border border-white/10 px-4 py-2 text-sm font-medium text-white hover:bg-white/5"
                  >
                    <Download className="w-4 h-4 mr-2" />
                    Download Artwork
                  </a>
                  {selectedRelease.agreement_document_url ? (
                    <a
                      href={selectedRelease.agreement_document_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center justify-center rounded-md border border-white/10 px-4 py-2 text-sm font-medium text-white hover:bg-white/5"
                    >
                      <Download className="w-4 h-4 mr-2" />
                      Download License
                    </a>
                  ) : (
                    <div className="inline-flex items-center justify-center rounded-md border border-dashed border-white/10 px-4 py-2 text-sm text-gray-500">
                      No license uploaded
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-white/10 bg-surface-elevated p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-1">License / Beat Agreement</p>
                      <p className="text-white">
                        {selectedRelease.agreement_document_original_filename || (selectedRelease.agreement_document_url ? 'Uploaded agreement document' : 'No license uploaded')}
                      </p>
                      {selectedRelease.agreement_document_review?.summary && (
                        <p className="text-sm text-gray-300 mt-2 whitespace-pre-wrap">
                          {selectedRelease.agreement_document_review.summary}
                        </p>
                      )}
                      {selectedRelease.agreement_document_review?.status && (
                        <div className={`inline-flex mt-2 px-2.5 py-1 rounded-full text-[11px] uppercase tracking-[0.18em] ${
                          agreementReviewConfig[selectedRelease.agreement_document_review.status]?.className || 'bg-white/5 text-gray-300 border border-white/10'
                        }`}>
                          {agreementReviewConfig[selectedRelease.agreement_document_review.status]?.label || selectedRelease.agreement_document_review.status.replace(/_/g, ' ')}
                        </div>
                      )}
                      {Array.isArray(selectedRelease.agreement_document_review?.missing_items) && selectedRelease.agreement_document_review.missing_items.length > 0 && (
                        <p className="text-xs text-amber-200 mt-2">
                          Missing: {selectedRelease.agreement_document_review.missing_items.join(', ')}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-col gap-2 sm:items-end">
                      {selectedRelease.agreement_document_url ? (
                        <>
                          <a
                            href={selectedRelease.agreement_document_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center justify-center rounded-md border border-white/10 px-4 py-2 text-sm font-medium text-white hover:bg-white/5"
                          >
                            <Download className="w-4 h-4 mr-2" />
                            Download License
                          </a>
                          <a
                            href={selectedRelease.agreement_document_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center justify-center rounded-md border border-white/10 px-4 py-2 text-sm font-medium text-white hover:bg-white/5"
                          >
                            <Eye className="w-4 h-4 mr-2" />
                            Open License
                          </a>
                        </>
                      ) : (
                        <span className="text-sm text-gray-500">No document attached to this release.</span>
                      )}
                    </div>
                  </div>
                </div>

                {trackRows.length > 0 && (
                  <div className="rounded-xl border border-white/10 bg-surface-elevated overflow-hidden">
                    <div className="px-4 py-3 border-b border-white/10">
                      <h3 className="font-unbounded text-sm text-white">Track Details</h3>
                      {trackRows.some((track) => track.hasTooLostPreview) && (
                        <p className="mt-1 text-xs text-gray-500">Exact Delivery API artist, writer, and credit mapping generated locally. Viewing this preview uses no API calls.</p>
                      )}
                    </div>
                    <div className="divide-y divide-white/5">
                      {trackRows.map((track) => (
                        <div key={track.id || track.track_number} className="p-4 space-y-3">
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                            <div>
                              <p className="text-white font-medium">
                                {track.track_number}. {track.title}
                              </p>
                              <p className="text-sm text-gray-400">{track.summaryText}</p>
                            </div>
                            <div className="flex items-center gap-2">
                              <Button type="button" size="sm" variant="ghost" onClick={() => handleCopy(`Track ${track.track_number} Title`, track.title)} className="text-gray-300 hover:text-white">
                                <Clipboard className="w-4 h-4" />
                              </Button>
                              <Button type="button" size="sm" variant="ghost" onClick={() => handleCopy(`Track ${track.track_number} UPC`, sanitizeDisplayCode(track.upc))} className="text-gray-300 hover:text-white">
                                <Clipboard className="w-4 h-4" />
                              </Button>
                              <Button type="button" size="sm" variant="ghost" onClick={() => handleCopy(`Track ${track.track_number} ISRC`, sanitizeDisplayCode(track.isrc))} className="text-gray-300 hover:text-white">
                                <Clipboard className="w-4 h-4" />
                              </Button>
                            </div>
                          </div>

                          <div className="grid gap-3 sm:grid-cols-3">
                            <div className="rounded-lg border border-white/10 bg-black/10 p-3">
                              <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">{track.hasTooLostPreview ? 'Delivery API Artists' : 'Artists'}</p>
                              <p className="text-sm text-white whitespace-pre-wrap break-words">{track.artistsText}</p>
                            </div>
                            <div className="rounded-lg border border-white/10 bg-black/10 p-3">
                              <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">{track.hasTooLostPreview ? 'Delivery API Writers' : 'Writers'}</p>
                              <p className="text-sm text-white whitespace-pre-wrap break-words">{track.writersText}</p>
                            </div>
                            <div className="rounded-lg border border-white/10 bg-black/10 p-3">
                              <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">{track.hasTooLostPreview ? 'Delivery API Credits' : 'Credits'}</p>
                              <p className="text-sm text-white whitespace-pre-wrap break-words">{track.creditsText}</p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-3 text-sm">
                            {track.audioUrl ? (
                              <a href={track.audioUrl} target="_blank" rel="noreferrer" className="inline-flex items-center text-[#66a8ff] hover:text-white">
                                <Download className="w-4 h-4 mr-2" />
                                Download Audio
                              </a>
                            ) : (
                              <span className="text-gray-500">No audio file</span>
                            )}
                            <button
                              type="button"
                              onClick={() => handleCopy(`Track ${track.track_number} Credits`, track.creditsText)}
                              className="text-gray-400 hover:text-white"
                            >
                              Copy Credits
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopy(`Track ${track.track_number} Writers`, track.writersText)}
                              className="text-gray-400 hover:text-white"
                            >
                              Copy Writers
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">UPC</p>
                    <Input
                      value={selectedForm.upc}
                      onChange={(e) => updateCode(selectedRelease.id, 'upc', e.target.value)}
                      placeholder={sanitizeDisplayUpc(selectedRelease.upc)}
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={14}
                      className="bg-surface-elevated border-white/10 text-white"
                    />
                  </div>
                  <div>
                    <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">ISRC</p>
                    <Input
                      value={selectedForm.isrc}
                      onChange={(e) => updateCode(selectedRelease.id, 'isrc', e.target.value)}
                      placeholder={sanitizeDisplayCode(selectedRelease.isrc)}
                      className="bg-surface-elevated border-white/10 text-white"
                    />
                  </div>
                </div>

                <div>
                  <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">Pre-save Link</p>
                  <Input
                    value={selectedForm.external_pre_save_url || ''}
                    onChange={(e) => updateCode(selectedRelease.id, 'external_pre_save_url', e.target.value)}
                    placeholder="Paste external pre-save URL"
                    className="bg-surface-elevated border-white/10 text-white"
                  />
                  <p className="mt-2 text-xs text-gray-500">
                    This stays blank unless you paste a real pre-save link. TRB will not auto-generate one during export.
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row sm:flex-wrap gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => openRejectDialog(selectedRelease)}
                    disabled={Boolean(actionLoading)}
                    className="border-red-500/20 text-red-300 hover:bg-red-500/10"
                  >
                    {actionLoading === selectedRelease.id ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : null}
                    Needs Fixes
                  </Button>
                  {isTooLostDraftReady(selectedRelease, toolostStatus?.is_sandbox) && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handleTooLostExport(selectedRelease, { reprepareDraft: true })}
                      disabled={Boolean(actionLoading) || selectedRelease.toolost_export_locked || !toolostStatus?.connected || (selectedRelease.is_cover_song && selectedRelease.cover_song_license_payment_status !== 'paid') || selectedRelease.is_exported || selectedRelease.exported_at}
                      className="border-sky-400/25 text-sky-200 hover:bg-sky-500/10"
                      data-testid={`reprepare-toolost-draft-${selectedRelease.id}`}
                    >
                      {actionLoading === `toolost-reprepare-${selectedRelease.id}` ? (
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      ) : (
                        <RefreshCw className="w-4 h-4 mr-2" />
                      )}
                      Reprepare Draft
                    </Button>
                  )}
                  <Button
                    type="button"
                    onClick={() => handleTooLostExport(selectedRelease)}
                    disabled={Boolean(actionLoading) || selectedRelease.toolost_export_locked || !toolostStatus?.connected || (selectedRelease.is_cover_song && selectedRelease.cover_song_license_payment_status !== 'paid') || selectedRelease.is_exported || selectedRelease.exported_at}
                    className="bg-emerald-500 hover:bg-emerald-600 text-white"
                  >
                    {actionLoading === `toolost-${selectedRelease.id}` ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : isTooLostDraftReady(selectedRelease, toolostStatus?.is_sandbox) ? (
                      <Send className="w-4 h-4 mr-2" />
                    ) : (
                      <Save className="w-4 h-4 mr-2" />
                    )}
                    {toolostStatus?.is_sandbox
                      ? isTooLostDraftReady(selectedRelease, true) ? 'Submit Sandbox Draft' : 'Prepare Sandbox Draft'
                      : isTooLostDraftReady(selectedRelease, false) ? 'Publish Delivery API Draft' : 'Prepare Delivery API Draft'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleMarkDistributed(selectedRelease)}
                    disabled={Boolean(actionLoading) || selectedRelease.toolost_export_locked || selectedRelease.is_exported || selectedRelease.exported_at}
                    className="border-white/10 text-gray-300 hover:bg-white/5"
                  >
                    {actionLoading === selectedRelease.id ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
                    {toolostStatus?.is_sandbox ? 'Sent without API (live)' : 'Sent without API'}
                  </Button>
                </div>
                {selectedRelease.moderation_status !== 'CLEARED' && (
                  <p className="text-xs text-amber-200">
                    {toolostStatus?.is_sandbox
                      ? 'You can test this pending release in the sandbox. The hidden test copy will not move the original release out of this queue.'
                      : 'Admin override is available: prepare and explicitly publish it through the Delivery API, or mark it Sent without API before moderation clears.'}
                  </p>
                )}
              </div>
            )}
          </DialogContent>
        </Dialog>

        <Dialog
          open={!!rejectDialogRelease}
          onOpenChange={(open) => {
            if (!open && !actionLoading) closeRejectDialog();
          }}
        >
          <DialogContent className="bg-[#111111] border-white/10 text-white max-w-xl">
            <DialogHeader>
              <DialogTitle className="font-unbounded text-lg">Needs Fixes</DialogTitle>
              <DialogDescription className="text-gray-400">
                Explain what needs to be fixed. The owner will receive an email with your note.
              </DialogDescription>
            </DialogHeader>

            {rejectDialogRelease && (
              <div className="space-y-4">
                <div className="rounded-lg border border-white/10 bg-black/20 p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">Release</p>
                  <p className="text-white font-medium">{rejectDialogRelease.title}</p>
                </div>
                <div className="space-y-2">
                  <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Reason</p>
                  <Textarea
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    disabled={Boolean(actionLoading)}
                    placeholder="Explain what needs to be fixed before this can move forward..."
                    className="min-h-[140px] bg-surface-elevated border-white/10 text-white resize-y"
                  />
                </div>
              </div>
            )}

            <DialogFooter className="gap-3 sm:gap-3">
              <Button type="button" variant="ghost" onClick={closeRejectDialog} disabled={Boolean(actionLoading)} className="text-gray-300 hover:text-white">
                Cancel
              </Button>
              <Button
                type="button"
                onClick={handleRejectRelease}
                disabled={!rejectReason.trim() || Boolean(actionLoading)}
                className="bg-red-500 hover:bg-red-600 text-white"
              >
                {actionLoading === rejectDialogRelease?.id ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : null}
                Send Needs Fixes
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </Layout>
  );
}
