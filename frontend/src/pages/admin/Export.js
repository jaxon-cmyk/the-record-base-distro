import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  CheckCircle2,
  Clipboard,
  Download,
  Eye,
  FileSpreadsheet,
  Loader2,
  Save,
} from 'lucide-react';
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

function formatDeliveryStores(release) {
  const mode = (release?.delivery_store_mode || '').toLowerCase();
  if (mode === 'limited' || release?.distribution_target === 'limited') {
    return 'Spotify, Apple Music, YouTube/YouTube Music';
  }
  if (mode === 'manual') {
    const stores = Array.isArray(release?.selected_delivery_stores) ? release.selected_delivery_stores : [];
    return stores.map((storeId) => deliveryStoreLabels[storeId] || storeId).join(', ') || 'Manual selection - no stores saved';
  }
  return 'All eligible stores';
}

function sanitizeDisplayCode(value) {
  if (!value || String(value).startsWith('TRB')) return 'Not Assigned';
  return value;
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
    .filter((credit) => credit?.name && credit?.role)
    .map((credit) => `${credit.name} (${credit.role})`)
    .join(', ');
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

function isManualOverrideQueued(release) {
  return release?.status === 'manual_override_queue';
}

function MetadataRow({ label, value, onCopy }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3 border-b border-white/5 last:border-b-0">
      <div className="min-w-0">
        <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-1">{label}</p>
        <p className="text-white break-words whitespace-pre-wrap">{value || '—'}</p>
      </div>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        onClick={onCopy}
        className="text-gray-400 hover:text-white hover:bg-white/5 shrink-0"
      >
        <Clipboard className="w-4 h-4" />
      </Button>
    </div>
  );
}

function MetadataSection({ title, rows, onCopy }) {
  const visibleRows = rows.filter(([, value]) => value !== undefined && value !== null && value !== '');
  if (visibleRows.length === 0) return null;

  return (
    <div className="rounded-xl border border-white/10 bg-surface-elevated overflow-hidden">
      <div className="px-4 py-3 border-b border-white/10">
        <h3 className="font-unbounded text-sm text-white">{title}</h3>
      </div>
      <div className="px-4">
        {visibleRows.map(([label, value]) => (
          <MetadataRow key={`${title}-${label}`} label={label} value={value} onCopy={() => onCopy(label, value)} />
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
  const [pendingCount, setPendingCount] = useState(null);
  const [manualOverrideCount, setManualOverrideCount] = useState(0);
  const [selectedRelease, setSelectedRelease] = useState(null);
  const [formState, setFormState] = useState({});
  const [actionLoading, setActionLoading] = useState('');
  const [copiedField, setCopiedField] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [rejectDialogRelease, setRejectDialogRelease] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [tonegridStatus, setTonegridStatus] = useState(null);
  const [tonegridPanel, setTonegridPanel] = useState({ type: '', data: null });

  const loadPageData = async () => {
    setLoading(true);
    try {
      const [{ data: countData }, { data: releasesData }] = await Promise.all([
        adminAPI.exportPendingCount(),
        adminAPI.getPendingSubmissions(),
      ]);
      setPendingCount(countData.pending_count);
      setManualOverrideCount(countData.manual_override_count || 0);
      setReleases(releasesData);
      try {
        const { data: tonegridStatusData } = await adminAPI.getToneGridStatus();
        setTonegridStatus(tonegridStatusData);
      } catch (statusErr) {
        console.warn('ToneGrid distribution status unavailable:', statusErr);
        setTonegridStatus({ configured: false, error: statusErr.response?.data?.detail || statusErr.message });
      }
      setSelectedIds((current) => current.filter((id) => releasesData.some((release) => release.id === id)));
      setFormState(
        Object.fromEntries(
          releasesData.map((release) => [
            release.id,
            {
              upc: release.upc && release.upc !== 'Not Assigned' ? release.upc : '',
              isrc: release.isrc && release.isrc !== 'Not Assigned' ? release.isrc : '',
            },
          ])
        )
      );
      setErrorMessage('');
    } catch (err) {
      console.error('Failed to load pending submissions:', err);
      setErrorMessage(err.response?.data?.detail || err.message || 'Failed to load pending submissions.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPageData();
  }, []);

  const selectedForm = selectedRelease ? formState[selectedRelease.id] || { upc: '', isrc: '', trackIsrcs: {} } : { upc: '', isrc: '', trackIsrcs: {} };

  const selectedTonegridBusy = selectedRelease && String(actionLoading).startsWith(`${selectedRelease.id}:tonegrid`);

  const updateReleaseInState = (updatedRelease) => {
    if (!updatedRelease?.id) return;
    setReleases((current) => current.map((release) => (release.id === updatedRelease.id ? { ...release, ...updatedRelease } : release)));
    setSelectedRelease((current) => (current?.id === updatedRelease.id ? { ...current, ...updatedRelease } : current));
  };

  const openReleaseDetail = (release) => {
    setSelectedRelease(release);
    setTonegridPanel({ type: '', data: null });
  };

  const formatJson = (value) => {
    if (!value) return '';
    try {
      return JSON.stringify(value, null, 2);
    } catch (err) {
      return String(value);
    }
  };

  const formatApiErrorMessage = (detail, fallback) => {
    if (!detail) return fallback;
    if (typeof detail === 'string') return detail;
    if (typeof detail?.message === 'string' && detail.message.trim()) {
      if (Array.isArray(detail.missing_codes) && detail.missing_codes.length > 0) {
        return `${detail.message}: ${detail.missing_codes.join(', ')}`;
      }
      const upstreamBody = detail.body;
      if (typeof upstreamBody === 'string' && upstreamBody.trim()) {
        return `${detail.message}: ${upstreamBody}`;
      }
      if (Array.isArray(upstreamBody?.errors) && upstreamBody.errors.length > 0) {
        return `${detail.message}: ${upstreamBody.errors.join(', ')}`;
      }
      if (typeof upstreamBody?.error === 'string' && upstreamBody.error.trim()) {
        return `${detail.message}: ${upstreamBody.error}`;
      }
      return detail.message;
    }
    return fallback;
  };

  const summarizeDistributionResult = (type, data) => {
    if (!data) return null;
    const release = data.release || {};
    const body = data.response?.body || data.data || {};
    const releaseBody = body?.data?.release || body?.release || {};
    const baseSummary = {
      message: data.message,
      status: release.tonegrid_status || body?.status || body?.state,
      tonegrid_release_id: release.tonegrid_release_uuid || releaseBody.uuid || releaseBody.id || body?.release_id,
      tonegrid_job_id: release.tonegrid_ingestion_job_id || body?.data?.ingestion_job_id || body?.ingestion_job_id,
      error: release.tonegrid_last_error || data.detail || body?.error || body?.errors,
    };
    const clean = (value) => Object.fromEntries(
      Object.entries(value).filter(([, entry]) => entry !== undefined && entry !== null && entry !== '')
    );
    if (type === 'payload') {
      return clean({
        mode: data.mode,
        release_title: data.payload?.title,
        release_type: data.payload?.type,
        release_date: data.payload?.release_date,
        track_count: Array.isArray(data.payload?.tracks) ? data.payload.tracks.length : undefined,
        mapped: data.mapping?.mapped,
        missing: data.mapping?.missing,
        unsupported: data.mapping?.unsupported,
        trb_only: data.mapping?.trb_only,
        payload_hash: data.mapping?.payload_hash,
      });
    }
    if (type === 'ddex-preview' || type === 'ddex-validate') {
      return clean({
        dsp: data.dsp,
        status: body?.status || body?.state || body?.valid,
        errors: body?.errors,
        warnings: body?.warnings,
        result: body,
      });
    }
    if (type === 'deliver') {
      return clean({
        ...baseSummary,
        delivery: body?.data || body,
      });
    }
    if (type === 'bulk-send') {
      return clean({
        message: data.message,
        status: data.status,
        queued_count: data.queued?.length || 0,
        review_submitted_count: data.review_submitted?.length || 0,
        failed_count: data.failed?.length || 0,
        skipped_count: data.skipped?.length || 0,
        queued: data.queued,
        review_submitted: data.review_submitted,
        failed: data.failed,
        skipped: data.skipped,
      });
    }
    if (type === 'sync' || type === 'redeliver' || type === 'status' || type === 'purge-preview' || type === 'purge-validate' || type === 'purge') {
      return clean({
        ...baseSummary,
        sync_steps: release.tonegrid_sync_steps,
        effective_config: release.tonegrid_effective_config,
        delivery_plan: release.tonegrid_delivery_plan,
        delivery_statuses: release.tonegrid_delivery_statuses || data.data,
        companion_sync: data.companion_sync,
        result: body?.data || body || data.data,
      });
    }
    return clean({
      ...baseSummary,
      result: body,
    });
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
      ['Collaborator Splits', buildSplitSummary(selectedRelease)],
      ['Audio URL', buildUploadUrl(selectedRelease, 'audio')],
      ['Artwork URL', buildUploadUrl(selectedRelease, 'artwork')],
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
          ['Internal Notes', selectedRelease.internal_notes],
        ],
      },
      {
        title: 'Assets And Delivery',
        rows: [
          ['Audio URL', buildUploadUrl(selectedRelease, 'audio')],
          ['Artwork URL', buildUploadUrl(selectedRelease, 'artwork')],
          ['License Document URL', buildUploadUrl(selectedRelease, 'agreement')],
          ['Artwork Path', selectedRelease.artwork_path],
          ['Exported', selectedRelease.is_exported ? 'YES' : 'NO'],
          ['Exported At', formatDateTime(selectedRelease.exported_at)],
          ['ToneGrid Status', selectedRelease.tonegrid_status],
          ['ToneGrid Release ID', selectedRelease.tonegrid_release_uuid],
          ['ToneGrid Job ID', selectedRelease.tonegrid_ingestion_job_id],
          ['Last Payload Hash', selectedRelease.tonegrid_last_synced_payload_hash],
          ['Last Synced Edit Revision', selectedRelease.tonegrid_last_synced_edit_revision],
          ['ToneGrid Last Error', selectedRelease.tonegrid_last_error ? formatJson(selectedRelease.tonegrid_last_error) : ''],
          ['Moderation Status', selectedRelease.moderation_status],
          ['Moderation Reason', selectedRelease.moderation_reason],
        ],
      },
    ];
  }, [selectedRelease]);

  const trackRows = useMemo(() => {
    if (!selectedRelease) return [];
    return (selectedRelease.tracks || []).map((track) => ({
      ...track,
      upc: selectedRelease.upc,
      artistsText: [
        ...(track.primary_artists || []),
        ...(track.featured_artists || []).map((artist) => `feat. ${artist}`),
      ].filter(Boolean).join(', ') || '—',
      creditsText: formatCreditsList(track.credits),
      songwritersText: (track.songwriter_names || []).join(', ') || '—',
      summaryText: formatTrackSummary(track, selectedRelease.upc),
      audioUrl: buildTrackUploadUrl(track),
    }));
  }, [selectedRelease]);

  const selectableReleaseIds = useMemo(
    () => releases.filter((release) => !isManualOverrideQueued(release)).map((release) => release.id),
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

  function extractArtistsForDisplay(release) {
    const primary = (release?.primary_artists_full || []).map((artist) => artist?.name).filter(Boolean);
    const featured = (release?.featured_artists_full || []).map((artist) => artist?.name).filter(Boolean);
    return [...new Set([...primary, ...featured])].join(', ');
  }

  const updateCode = (releaseId, field, value) => {
    setFormState((current) => ({
      ...current,
      [releaseId]: {
        ...(current[releaseId] || { upc: '', isrc: '', trackIsrcs: {} }),
        [field]: value,
      },
    }));
  };

  const updateTrackIsrc = (releaseId, trackNumber, value) => {
    setFormState((current) => {
      const existing = current[releaseId] || { upc: '', isrc: '', trackIsrcs: {} };
      return {
        ...current,
        [releaseId]: {
          ...existing,
          trackIsrcs: {
            ...(existing.trackIsrcs || {}),
            [trackNumber]: value,
          },
        },
      };
    });
  };

  const runToneGridAction = async (release, actionKey, requestFn, successText, resultType) => {
    if (!release?.id) return;
    setActionLoading(`${release.id}:tonegrid:${actionKey}`);
    setErrorMessage('');
    try {
      const { data } = await requestFn();
      if (data?.release) {
        updateReleaseInState(data.release);
      }
      const panelType = resultType || actionKey;
      setTonegridPanel({ type: panelType, data: summarizeDistributionResult(panelType, data) });
      setSuccessMessage(data?.message || successText);
      if (actionKey === 'deliver' || actionKey === 'send-to-stores') {
        await loadPageData();
      }
      window.setTimeout(() => setSuccessMessage(''), 3000);
    } catch (err) {
      console.error(`ToneGrid distribution ${actionKey} failed:`, err);
      const detail = err.response?.data?.detail;
      const fallbackMessage = err.message || `ToneGrid distribution ${actionKey} failed.`;
      setErrorMessage(formatApiErrorMessage(detail, fallbackMessage));
      if (detail) {
        setTonegridPanel({
          type: 'error',
          data: summarizeDistributionResult('error', {
            detail,
            message: formatApiErrorMessage(detail, fallbackMessage),
            response: { body: typeof detail === 'object' ? detail.body : detail },
          }) || detail,
        });
      }
    } finally {
      setActionLoading('');
    }
  };

  const handleSendToStores = (release) => runToneGridAction(
    release,
    'send-to-stores',
    () => adminAPI.sendToneGridReleaseToStores(release.id),
    `${release.title} sent to stores.`,
    'deliver'
  );

  const buildManualOverridePayload = (release) => {
    const form = formState[release.id] || { upc: '', isrc: '', trackIsrcs: {} };
    const tracks = (release.tracks || []).map((track, index) => {
      const trackNumber = getTrackNumber(track, index);
      return {
        track_number: trackNumber,
        isrc: (form.trackIsrcs || {})[trackNumber] || track.isrc || (release.tracks?.length === 1 ? form.isrc : '') || '',
      };
    });
    return {
      upc: form.upc || release.upc || '',
      isrc: form.isrc || release.isrc || (tracks.length === 1 ? tracks[0].isrc : '') || '',
      force: true,
      manual_override: true,
      tracks,
    };
  };

  const getManualOverrideMissingCodes = (release) => {
    const payload = buildManualOverridePayload(release);
    const missing = [];
    if (!String(payload.upc || '').trim()) missing.push('UPC');
    if (payload.tracks.length > 0) {
      payload.tracks.forEach((track) => {
        if (!String(track.isrc || '').trim()) {
          missing.push(`Track ${track.track_number} ISRC`);
        }
      });
    } else if (!String(payload.isrc || '').trim()) {
      missing.push('ISRC');
    }
    return missing;
  };

  const handleQueueManualOverride = async (release) => {
    if (!release?.id) return;
    setActionLoading(`${release.id}:manual-override`);
    setErrorMessage('');
    try {
      const { data } = await adminAPI.queueManualOverride(release.id);
      if (data?.release) updateReleaseInState(data.release);
      setSelectedIds((current) => current.filter((id) => id !== release.id));
      setSuccessMessage(data.message || `${release.title} moved to Manual Override Queue.`);
      await loadPageData();
      window.setTimeout(() => setSuccessMessage(''), 3000);
    } catch (err) {
      console.error('Failed to queue manual override:', err);
      setErrorMessage(formatApiErrorMessage(err.response?.data?.detail, err.message || 'Failed to queue manual override.'));
    } finally {
      setActionLoading('');
    }
  };

  const handleCompleteManualOverride = async (release) => {
    if (!release?.id) return;
    const missing = getManualOverrideMissingCodes(release);
    if (missing.length > 0) {
      setErrorMessage(`Enter these codes before completing manual override: ${missing.join(', ')}`);
      return;
    }
    setActionLoading(`${release.id}:manual-override-complete`);
    setErrorMessage('');
    try {
      const { data } = await adminAPI.markDistributed(release.id, buildManualOverridePayload(release));
      if (data?.release) updateReleaseInState(data.release);
      setSuccessMessage(data.message || `${release.title} marked distributed.`);
      setSelectedRelease(null);
      await loadPageData();
      window.setTimeout(() => setSuccessMessage(''), 3000);
    } catch (err) {
      console.error('Failed to complete manual override:', err);
      setErrorMessage(formatApiErrorMessage(err.response?.data?.detail, err.message || 'Failed to complete manual override.'));
    } finally {
      setActionLoading('');
    }
  };

  const handleBulkSendToStores = async () => {
    if (selectedIds.length === 0) return;
    setActionLoading('bulk:tonegrid:send-to-stores');
    setErrorMessage('');
    setTonegridPanel({ type: '', data: null });
    try {
      const { data } = await adminAPI.bulkSendToneGridReleasesToStores(selectedIds);
      (data.releases || []).forEach(updateReleaseInState);
      setTonegridPanel({ type: 'bulk-send', data: summarizeDistributionResult('bulk-send', data) });
      setSuccessMessage(data.message || `${data.queued?.length || 0} release${data.queued?.length === 1 ? '' : 's'} queued for stores.`);
      setSelectedIds((current) => current.filter((id) => !(data.releases || []).some((release) => release.id === id)));
      await loadPageData();
      window.setTimeout(() => setSuccessMessage(''), 4000);
    } catch (err) {
      console.error('ToneGrid bulk send-to-stores failed:', err);
      const detail = err.response?.data?.detail;
      const fallbackMessage = err.message || 'ToneGrid bulk send failed.';
      setErrorMessage(formatApiErrorMessage(detail, fallbackMessage));
      if (detail) {
        setTonegridPanel({ type: 'error', data: detail });
      }
    } finally {
      setActionLoading('');
    }
  };

  const openRejectDialog = (release) => {
    setSelectedRelease(null);
    setRejectDialogRelease(release);
    setRejectReason(release?.moderation_reason || '');
  };

  const closeRejectDialog = () => {
    setRejectDialogRelease(null);
    setRejectReason('');
  };

  const handleRejectRelease = async () => {
    if (!rejectDialogRelease) return;

    const reason = rejectReason.trim();
    if (!reason) return;

    setActionLoading(rejectDialogRelease.id);
    try {
      await adminAPI.rejectReleaseFromExport(rejectDialogRelease.id, { reason });
      setSuccessMessage(`${rejectDialogRelease.title} rejected and the owner was emailed.`);
      if (selectedRelease?.id === rejectDialogRelease.id) {
        setSelectedRelease(null);
      }
      closeRejectDialog();
      await loadPageData();
      window.setTimeout(() => setSuccessMessage(''), 2500);
    } catch (err) {
      console.error('Failed to reject release:', err);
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
      link.download = `toolost-test-export-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      setSuccessMessage('Too Lost test export downloaded. This preview does not replace the current export flow.');
      window.setTimeout(() => setSuccessMessage(''), 3000);
    } catch (err) {
      console.error('Failed to download Too Lost test export:', err);
      setErrorMessage(err.response?.data?.detail || err.message || 'Failed to download Too Lost test export.');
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
              Download Too Lost Test CSV
            </Button>
            <p className="max-w-sm text-xs text-gray-500 lg:text-right">
              Pull every release in the system into a Too Lost-style CSV without changing the current export flow.
            </p>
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
                    ? `${Math.max(0, pendingCount - manualOverrideCount)} approved release${pendingCount - manualOverrideCount === 1 ? '' : 's'} waiting, ${manualOverrideCount} in Manual Override Queue`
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

        {tonegridPanel.data && ['bulk-send', 'error'].includes(tonegridPanel.type) && !selectedRelease && (
          <div className="mb-6 rounded-xl border border-white/10 bg-surface-elevated p-4">
            <p className="mb-2 text-xs uppercase tracking-[0.2em] text-gray-500">
              Distribution {tonegridPanel.type.replace(/-/g, ' ')} result
            </p>
            <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words text-xs text-gray-200">
              {formatJson(tonegridPanel.data)}
            </pre>
          </div>
        )}

        {releases.length > 0 && (
          <div className="mb-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm text-gray-400">
                {selectedIds.length > 0 ? `${selectedIds.length} selected` : 'Select releases to apply bulk actions'}
              </p>
              <p className="mt-1 text-xs text-gray-500">
                Select releases to bulk send, or open one to review details and track delivery status.
              </p>
            </div>
            <Button
              type="button"
              onClick={handleBulkSendToStores}
              disabled={selectedIds.length === 0 || !tonegridStatus?.configured || actionLoading === 'bulk:tonegrid:send-to-stores'}
              className="bg-emerald-500 hover:bg-emerald-600 text-white"
            >
              {actionLoading === 'bulk:tonegrid:send-to-stores' ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
              Send Selected to Stores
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
                    disabled={isManualOverrideQueued(release)}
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
                  {isManualOverrideQueued(release) && (
                    <p className="mt-1 inline-flex rounded-full border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 text-[10px] uppercase tracking-[0.16em] text-amber-200">
                      Manual Override Queue
                    </p>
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
                  placeholder={sanitizeDisplayCode(release.upc)}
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
                  {release.moderation_status === 'FLAGGED' && (
                    <span className="text-xs text-red-300" title="Send to distribution is blocked until this release is fixed or an admin override is used from View Data.">Blocked</span>
                  )}
                </div>
              </motion.div>
            ))
          )}
        </motion.div>

        <Dialog open={!!selectedRelease} onOpenChange={(open) => {
          if (!open) {
            setSelectedRelease(null);
            setTonegridPanel({ type: '', data: null });
          }
        }}>
          <DialogContent className="bg-surface border-white/10 max-w-3xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-white font-unbounded">
                {selectedRelease?.title || 'Submission Data'}
              </DialogTitle>
              <DialogDescription className="sr-only">
                Review export metadata, download assets, and run ToneGrid distribution actions for the selected release.
              </DialogDescription>
            </DialogHeader>

            {selectedRelease && (
              <div className="space-y-6">
                <div className="rounded-xl border border-white/10 bg-surface-elevated px-4 py-3 text-sm text-gray-400">
                  {copiedField ? `${copiedField} copied to clipboard.` : 'Copy any field below for fast manual entry.'}
                </div>

                {renderAcoustIdInsight(selectedRelease)}

                <MetadataSection title="Quick Copy" rows={metadataRows} onCopy={handleCopy} />

                <div className="grid gap-4">
                  {detailSections.map((section) => (
                    <MetadataSection key={section.title} title={section.title} rows={section.rows} onCopy={handleCopy} />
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
                              <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">Artists</p>
                              <p className="text-sm text-white whitespace-pre-wrap break-words">{track.artistsText}</p>
                            </div>
                            <div className="rounded-lg border border-white/10 bg-black/10 p-3">
                              <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">Songwriters</p>
                              <p className="text-sm text-white whitespace-pre-wrap break-words">{track.songwritersText}</p>
                            </div>
                            <div className="rounded-lg border border-white/10 bg-black/10 p-3">
                              <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">Credits</p>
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
                              onClick={() => handleCopy(`Track ${track.track_number} Songwriters`, track.songwritersText)}
                              className="text-gray-400 hover:text-white"
                            >
                              Copy Songwriters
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
                      placeholder={sanitizeDisplayCode(selectedRelease.upc)}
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

                {isManualOverrideQueued(selectedRelease) && (
                  <div className="rounded-xl border border-amber-400/20 bg-amber-500/5 p-4">
                    <div className="mb-4">
                      <p className="text-xs uppercase tracking-[0.2em] text-amber-200">Manual Override Queue</p>
                      <p className="mt-1 text-sm text-gray-300">
                        Enter the UPC and every track ISRC, then complete the override to mark this release distributed.
                      </p>
                    </div>
                    <div className="space-y-3">
                      {trackRows.length > 0 ? trackRows.map((track, index) => {
                        const trackNumber = getTrackNumber(track, index);
                        return (
                          <div key={`manual-isrc-${track.id || trackNumber}`} className="grid gap-2 sm:grid-cols-[1fr_1.2fr] sm:items-center">
                            <div>
                              <p className="text-sm font-medium text-white">Track {trackNumber}: {track.title}</p>
                              <p className="text-xs text-gray-500">Manual ISRC required</p>
                            </div>
                            <Input
                              value={(selectedForm.trackIsrcs || {})[trackNumber] || ''}
                              onChange={(e) => updateTrackIsrc(selectedRelease.id, trackNumber, e.target.value)}
                              placeholder={sanitizeDisplayCode(track.isrc)}
                              className="bg-surface-elevated border-white/10 text-white"
                            />
                          </div>
                        );
                      }) : (
                        <p className="text-sm text-amber-100">No track rows were found, so the release ISRC above will be required.</p>
                      )}
                    </div>
                  </div>
                )}

                <div className="rounded-xl border border-[#0070f3]/20 bg-[#0070f3]/5 p-4">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div>
                      <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff] mb-1">TRB Distribution</p>
                      <p className="text-sm text-gray-300">
                        {tonegridStatus?.configured
                          ? `${tonegridStatus?.env || 'live'} distribution is configured. Send approved releases to ToneGrid, then ship them to stores.`
                          : 'ToneGrid export is not configured yet. Ask ops to add the API key before sending.'}
                      </p>
                      <div className="mt-3 grid gap-2 text-xs text-gray-400 sm:grid-cols-2">
                        <span>Status: <span className="text-white">{selectedRelease.tonegrid_status || 'not sent'}</span></span>
                        <span>Env: <span className="text-white">{selectedRelease.tonegrid_env || tonegridStatus?.env || 'live'}</span></span>
                        <span>ToneGrid Release ID: <span className="text-white break-all">{selectedRelease.tonegrid_release_uuid || '—'}</span></span>
                        <span>ToneGrid Job ID: <span className="text-white break-all">{selectedRelease.tonegrid_ingestion_job_id || '—'}</span></span>
                      </div>
                      {(selectedRelease.edit_pending_review || selectedRelease.edit_change_summary?.length > 0 || selectedRelease.tonegrid_release_uuid) && (
                        <div className="mt-3 rounded-lg border border-white/10 bg-black/20 p-3 text-xs text-gray-300">
                          <p className="mb-2 uppercase tracking-[0.18em] text-gray-500">Sync Status</p>
                          <div className="grid gap-2 sm:grid-cols-2">
                            <span>Edit Review: <span className="text-white">{selectedRelease.edit_pending_review ? 'pending TRB review' : 'cleared'}</span></span>
                            <span>Revision: <span className="text-white">{selectedRelease.edit_revision_count || 0}</span></span>
                            <span>Last Synced Revision: <span className="text-white">{selectedRelease.tonegrid_last_synced_edit_revision ?? '—'}</span></span>
                            <span>Delivery Plan: <span className="text-white">{selectedRelease.tonegrid_delivery_plan ? 'available' : 'not loaded'}</span></span>
                          </div>
                          {selectedRelease.edit_change_summary?.length > 0 && (
                            <p className="mt-2 text-gray-400">
                              Approved edits: {selectedRelease.edit_change_summary.map((item) => item.label || item.field || item.key).filter(Boolean).join(', ')}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {tonegridPanel.data && (
                    <div className="mt-4 rounded-lg border border-white/10 bg-black/30 p-3">
                      <p className="mb-2 text-xs uppercase tracking-[0.2em] text-gray-500">
                        Distribution {tonegridPanel.type.replace(/-/g, ' ')} result
                      </p>
                      <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words text-xs text-gray-200">
                        {formatJson(tonegridPanel.data)}
                      </pre>
                    </div>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => openRejectDialog(selectedRelease)}
                    disabled={selectedTonegridBusy || actionLoading === selectedRelease.id}
                    className="border-red-500/20 text-red-300 hover:bg-red-500/10"
                  >
                    {actionLoading === selectedRelease.id ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : null}
                    Needs Fixes
                  </Button>
                  {!isManualOverrideQueued(selectedRelease) && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handleQueueManualOverride(selectedRelease)}
                      disabled={selectedTonegridBusy || actionLoading === `${selectedRelease.id}:manual-override` || selectedRelease.tonegrid_delivered_at}
                      className="border-amber-400/30 text-amber-200 hover:bg-amber-500/10"
                    >
                      {actionLoading === `${selectedRelease.id}:manual-override` ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                      Entered Manually
                    </Button>
                  )}
                  {isManualOverrideQueued(selectedRelease) && (
                    <Button
                      type="button"
                      onClick={() => handleCompleteManualOverride(selectedRelease)}
                      disabled={selectedTonegridBusy || actionLoading === `${selectedRelease.id}:manual-override-complete`}
                      className="bg-amber-500 hover:bg-amber-600 text-white"
                    >
                      {actionLoading === `${selectedRelease.id}:manual-override-complete` ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <CheckCircle2 className="w-4 h-4 mr-2" />}
                      Complete Manual Override
                    </Button>
                  )}
                  <Button
                    type="button"
                    onClick={() => handleSendToStores(selectedRelease)}
                    disabled={selectedTonegridBusy || isManualOverrideQueued(selectedRelease) || selectedRelease.moderation_status !== 'CLEARED' || selectedRelease.edit_pending_review || !tonegridStatus?.configured || selectedRelease.tonegrid_delivered_at}
                    className="bg-emerald-500 hover:bg-emerald-600 text-white"
                  >
                    {actionLoading === `${selectedRelease.id}:tonegrid:send-to-stores` ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
                    Send to Stores
                  </Button>
                </div>
                {selectedRelease.moderation_status !== 'CLEARED' && (
                  <p className="text-xs text-amber-200">
                    This release is not fully cleared. Store delivery is blocked until moderation clears.
                  </p>
                )}
              </div>
            )}
          </DialogContent>
        </Dialog>

        <Dialog
          open={!!rejectDialogRelease}
          onOpenChange={(open) => {
            if (!open) closeRejectDialog();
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
                    placeholder="Explain what needs to be fixed before this can move forward..."
                    className="min-h-[140px] bg-surface-elevated border-white/10 text-white resize-y"
                  />
                </div>
              </div>
            )}

            <DialogFooter className="gap-3 sm:gap-3">
              <Button type="button" variant="ghost" onClick={closeRejectDialog} className="text-gray-300 hover:text-white">
                Cancel
              </Button>
              <Button
                type="button"
                onClick={handleRejectRelease}
                disabled={!rejectReason.trim() || actionLoading === rejectDialogRelease?.id}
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
