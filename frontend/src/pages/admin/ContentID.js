import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { BadgeCheck, Download, ExternalLink, Loader2, RefreshCw, Search, ShieldCheck, Trash2, UploadCloud, XCircle } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { toast } from '../../components/ui/sonner';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import { Checkbox } from '../../components/ui/checkbox';

const statusStyles = {
  CLEARING: 'border-amber-400/30 bg-amber-400/10 text-amber-200',
  CONTENT_ID_ACCEPTED: 'border-sky-400/30 bg-sky-400/10 text-sky-200',
  SOURCEAUDIO_SUBMITTED: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200',
  REJECTED: 'border-red-400/30 bg-red-400/10 text-red-200',
  WHITELISTED: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200',
  DISPUTE_RESOLVED: 'border-sky-400/30 bg-sky-400/10 text-sky-200',
};

function formatDate(value) {
  if (!value) return 'N/A';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'N/A' : date.toLocaleString();
}

function isApplication(item) {
  return (item?.type || '').toLowerCase() === 'application';
}

function extractErrorDetail(err, fallback = 'Something went wrong.') {
  const data = err?.response?.data;
  if (typeof data === 'string') {
    if (data.includes('<html') || data.includes('<!doctype')) {
      return 'The server returned an HTML error page. Check nginx/upstream logs for the real backend error.';
    }
    return data;
  }
  const detail = data?.detail || data?.error || data?.message;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail.map((item) => item?.msg || item?.message || String(item)).join(', ');
  }
  if (detail && typeof detail === 'object') {
    return detail.error || detail.msg || detail.reason || JSON.stringify(detail);
  }
  return err?.message || fallback;
}

function ResultShell({ title, children }) {
  return (
    <div className="rounded-lg border border-white/10 bg-black/20 p-3">
      <p className="mb-2 text-xs uppercase tracking-[0.2em] text-gray-500">{title}</p>
      {children}
    </div>
  );
}

function EmptyResult({ children }) {
  return <p className="rounded-md border border-white/5 bg-surface-elevated px-3 py-2 text-sm text-gray-400">{children}</p>;
}

function SourceAudioError({ error }) {
  if (!error) return null;
  const message = error.error || error.msg || error.reason || 'SourceAudio returned an error.';
  return <p className="mt-2 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">{message}</p>;
}

function youtubeVideoUrl(videoId) {
  const id = String(videoId || '').trim();
  return id ? `https://www.youtube.com/watch?v=${encodeURIComponent(id)}` : '';
}

function youtubeChannelUrl(channelId) {
  const id = String(channelId || '').trim();
  return id ? `https://www.youtube.com/channel/${encodeURIComponent(id)}` : '';
}

function getSourceAudioImportItems(result) {
  if (Array.isArray(result)) return result.filter((item) => item && typeof item === 'object');
  if (!result || typeof result !== 'object') return [];
  const key = ['uploads', 'upload', 'tracks', 'track', 'items', 'results'].find((name) => result[name]);
  const value = key ? result[key] : null;
  if (Array.isArray(value)) return value.filter((item) => item && typeof item === 'object');
  if (value && typeof value === 'object') return [value];
  return [];
}

function getSourceAudioQueueSummary(item) {
  const items = getSourceAudioImportItems(item?.sourceaudio_import_list_after_publish || item?.sourceaudio_import_list_before_publish);
  if (!items.length) return '';
  const statuses = items.reduce((counts, upload) => {
    const status = upload.status || upload.Status || 'queued';
    counts[status] = (counts[status] || 0) + 1;
    return counts;
  }, {});
  const statusText = Object.entries(statuses).map(([status, count]) => `${count} ${status}`).join(' · ');
  return `${items.length} queued item${items.length === 1 ? '' : 's'}${statusText ? ` (${statusText})` : ''}`;
}

function formatClaimIds(value) {
  if (Array.isArray(value)) return value.filter(Boolean).join(', ');
  return String(value || '').trim();
}

function parseClaimIds(value) {
  return String(value || '')
    .split(/[\s,;]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function AcrCloudSummary({ item }) {
  const status = item?.content_id_acrcloud_status;
  if (!status) return null;
  const matches = Array.isArray(item.content_id_acrcloud_matches) ? item.content_id_acrcloud_matches : [];
  const warnings = Array.isArray(item.content_id_acrcloud_warnings) ? item.content_id_acrcloud_warnings : [];
  const statusClass = status === 'matched'
    ? 'border-amber-400/30 bg-amber-400/10 text-amber-200'
    : status === 'passed'
      ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'
      : status === 'scanning'
        ? 'border-sky-400/30 bg-sky-400/10 text-sky-200'
        : 'border-white/10 bg-white/5 text-gray-300';

  return (
    <div className="mt-4 rounded-lg border border-white/10 bg-black/20 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs uppercase tracking-[0.2em] text-gray-500">ACRCloud Scan</p>
        <span className={`rounded-full border px-2.5 py-1 text-xs ${statusClass}`}>
          {status === 'matched' ? 'Detected' : status === 'passed' ? 'No match' : status}
        </span>
      </div>
      {item.content_id_acrcloud_reason && (
        <p className="text-sm text-gray-300">{item.content_id_acrcloud_reason}</p>
      )}
      {matches.length > 0 && (
        <div className="mt-3 space-y-2">
          {matches.map((match, index) => (
            <div key={`${match.id || match.title || 'match'}-${index}`} className="rounded-md border border-white/5 bg-surface-elevated px-3 py-2">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-medium text-white">{match.title || 'Unknown song'}</p>
                  <p className="text-xs text-gray-400">{match.artist_text || 'Unknown artist'}{match.release_title ? ` · ${match.release_title}` : ''}</p>
                </div>
                <span className="text-xs text-gray-500">
                  {Math.round((Number(match.score) || 0) * 100)}%
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
      {warnings.length > 0 && (
        <p className="mt-2 text-xs text-amber-200">{warnings.join(' ')}</p>
      )}
      {item.content_id_acrcloud_scanned_at && (
        <p className="mt-2 text-xs text-gray-500">Scanned {formatDate(item.content_id_acrcloud_scanned_at)}</p>
      )}
    </div>
  );
}

function ShLabsSummary({ item }) {
  const status = item?.content_id_shlabs_status;
  if (!status || status === 'unavailable') return null;
  const isRunning = ['queued', 'scanning'].includes(status);
  const isAi = status === 'ai_detected';
  const probability = Math.round((Number(item.content_id_shlabs_probability) || 0) * 100);
  return (
    <div className="mt-4 rounded-lg border border-white/10 bg-black/20 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs uppercase tracking-[0.2em] text-gray-500">SH Labs AI Detection</p>
        <span className={`rounded-full border px-2.5 py-1 text-xs ${isAi ? 'border-amber-400/30 bg-amber-400/10 text-amber-200' : 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'}`}>
          {isRunning ? 'Scanning' : isAi ? 'Manual review signal' : 'Human-likely'}
        </span>
      </div>
      <p className="text-sm text-gray-300">{item.content_id_shlabs_reason || 'SH Labs completed.'}</p>
      {!isRunning && <p className="mt-2 text-xs text-gray-500">
        AI probability {probability}%{item.content_id_shlabs_ai_type ? ` · likely source ${item.content_id_shlabs_ai_type}` : ''}. This is not a rights or infringement determination.
      </p>}
      {item.content_id_shlabs_scanned_at && <p className="mt-2 text-xs text-gray-500">Scanned {formatDate(item.content_id_shlabs_scanned_at)}</p>}
    </div>
  );
}

const contentIdStages = [
  { key: 'submitted', label: 'Submitted' },
  { key: 'audio_scanned', label: 'Audio Scanned' },
  { key: 'admin_review', label: 'Admin Review' },
  { key: 'sent', label: 'Sent To Content ID' },
];

function getContentIdStageState(item, key) {
  const status = item?.status;
  const acrStatus = item?.content_id_acrcloud_status;
  if (key === 'submitted') return 'done';
  if (key === 'audio_scanned') {
    if (['passed', 'matched', 'unavailable'].includes(acrStatus)) return 'done';
    if (['queued', 'scanning'].includes(acrStatus)) return 'current';
    return 'pending';
  }
  if (key === 'admin_review') {
    if (status === 'SOURCEAUDIO_SUBMITTED') return 'done';
    return status === 'CLEARING' || status === 'CONTENT_ID_ACCEPTED' ? 'current' : 'pending';
  }
  if (key === 'sent') return status === 'SOURCEAUDIO_SUBMITTED' ? 'done' : 'pending';
  return 'pending';
}

function ContentIdStages({ item }) {
  return (
    <div className="mt-4 grid gap-2 sm:grid-cols-4">
      {contentIdStages.map((stage) => {
        const state = getContentIdStageState(item, stage.key);
        const stateClass = state === 'done'
          ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200'
          : state === 'current'
            ? 'border-amber-400/30 bg-amber-500/10 text-amber-200'
            : 'border-white/10 bg-white/5 text-gray-500';
        return (
          <div key={stage.key} className={`rounded-lg border px-3 py-2 text-xs ${stateClass}`}>
            <p className="font-medium">{stage.label}</p>
          </div>
        );
      })}
    </div>
  );
}

function ContentIdAudioPreview({ item }) {
  if (!item?.content_id_audio_url) return null;
  const downloadUrl = item.content_id_audio_download_url || `${item.content_id_audio_url}${item.content_id_audio_url.includes('?') ? '&' : '?'}download=1`;
  const filename = item.content_id_audio_original_filename || item.content_id_track_title || item.release_title || 'Content ID audio';

  return (
    <div className="mt-4 rounded-lg border border-white/10 bg-black/20 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Audio Preview</p>
        <Button
          asChild
          type="button"
          variant="outline"
          size="sm"
          className="h-8 border-white/10 text-gray-200 hover:bg-white/10"
        >
          <a href={downloadUrl} download={filename}>
            <Download className="mr-2 h-3.5 w-3.5" />
            Download
          </a>
        </Button>
      </div>
      <audio controls preload="metadata" src={item.content_id_audio_url} className="w-full">
        <a href={item.content_id_audio_url}>Open audio</a>
      </audio>
    </div>
  );
}

function ContentIdArtworkPreview({ item }) {
  if (!item?.content_id_artwork_url) return null;
  return (
    <div className="mt-4 flex items-center gap-3 rounded-lg border border-white/10 bg-black/20 p-3">
      <img src={item.content_id_artwork_url} alt="Content ID cover artwork" className="h-20 w-20 rounded-md object-cover" />
      <div className="min-w-0">
        <p className="text-xs uppercase tracking-[0.16em] text-gray-500">Cover artwork</p>
        <p className="mt-1 truncate text-sm text-gray-300">{item.content_id_artwork_original_filename || 'Uploaded artwork'}</p>
      </div>
    </div>
  );
}

function WhitelistSummary({ result }) {
  if (!result) return null;
  const listed = Array.isArray(result.whitelist) ? result.whitelist : null;
  const changed = Array.isArray(result.channel) ? result.channel : null;

  if (listed) {
    return (
      <ResultShell title="Whitelist Result">
        {listed.length === 0 ? (
          <EmptyResult>No whitelisted channels found.</EmptyResult>
        ) : (
          <div className="space-y-2">
            {listed.map((channel) => (
              <div key={channel.white_id || channel.channel_id} className="rounded-md border border-white/5 bg-surface-elevated px-3 py-2">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-medium text-white">{channel.channel_name || 'Unnamed channel'}</p>
                  <span className="text-xs text-gray-500">{channel.date || 'Listed'}</span>
                </div>
                <p className="mt-1 break-all text-xs text-gray-400">{channel.channel_id}</p>
                {channel.data?.note && <p className="mt-1 text-xs text-gray-500">{channel.data.note}</p>}
              </div>
            ))}
          </div>
        )}
        <p className="mt-2 text-xs text-gray-500">Total: {result.total ?? listed.length}</p>
      </ResultShell>
    );
  }

  if (changed) {
    return (
      <ResultShell title="Whitelist Update">
        <div className="space-y-2">
          {changed.map((channel) => (
            <div key={channel.channel_id} className="rounded-md border border-white/5 bg-surface-elevated px-3 py-2">
              <div className="flex items-center justify-between gap-3">
                <p className="break-all text-sm text-white">{channel.channel_name || channel.channel_id}</p>
                <span className={`rounded-full border px-2 py-0.5 text-xs ${channel.added || channel.removed ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200' : 'border-red-400/30 bg-red-400/10 text-red-200'}`}>
                  {channel.added ? 'Added' : channel.removed ? 'Removed' : 'Failed'}
                </span>
              </div>
              <SourceAudioError error={channel.error} />
            </div>
          ))}
        </div>
      </ResultShell>
    );
  }

  return null;
}

function ClaimsSummary({ result }) {
  if (!result) return null;
  const claims = Array.isArray(result.claim) ? result.claim : Array.isArray(result.claims) ? result.claims : [];
  const errorMessage = result.error?.error || result.error?.msg || result.error?.reason || (typeof result.error === 'string' ? result.error : '');
  return (
    <ResultShell title="Claims Result">
      {errorMessage ? (
        <EmptyResult>{errorMessage}</EmptyResult>
      ) : claims.length === 0 ? (
        <EmptyResult>No SourceAudio claims found.</EmptyResult>
      ) : (
        <div className="space-y-2">
          {claims.map((claim) => (
            <div key={claim.claim_id || `${claim.video_id}-${claim.track_id}`} className="rounded-md border border-white/5 bg-surface-elevated px-3 py-2">
              <div className="flex items-center justify-between gap-3">
                {claim.video_id ? (
                  <a
                    href={youtubeVideoUrl(claim.video_id)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-w-0 items-center gap-1.5 text-sm font-medium text-white hover:text-[#66a8ff]"
                  >
                    <span className="truncate">{claim.video_title || claim.video_id}</span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  </a>
                ) : (
                  <p className="text-sm font-medium text-white">{claim.video_title || 'Untitled video'}</p>
                )}
                <span className={`rounded-full border px-2 py-0.5 text-xs ${claim.released ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200' : 'border-amber-400/30 bg-amber-400/10 text-amber-200'}`}>
                  {claim.released ? 'Released' : 'Active'}
                </span>
              </div>
              <p className="mt-1 text-xs text-gray-400">Claim {claim.claim_id || 'N/A'} · Track {claim.track_id || 'N/A'}</p>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-500">
                {claim.video_id ? (
                  <a href={youtubeVideoUrl(claim.video_id)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 break-all hover:text-[#66a8ff]">
                    Video {claim.video_id}
                    <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>
                ) : (
                  <span>Video N/A</span>
                )}
                {claim.channel_id ? (
                  <a href={youtubeChannelUrl(claim.channel_id)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 break-all hover:text-[#66a8ff]">
                    Channel {claim.channel_id}
                    <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>
                ) : (
                  <span>Channel N/A</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      <p className="mt-2 text-xs text-gray-500">Count: {result.res?.count ?? claims.length}</p>
    </ResultShell>
  );
}

function ReleaseSummary({ result }) {
  if (!result) return null;
  const rows = Array.isArray(result) ? result : [];
  return (
    <ResultShell title="Release Result">
      {rows.length === 0 ? (
        <EmptyResult>No unreleased claims were found.</EmptyResult>
      ) : (
        <div className="space-y-2">
          {rows.map((row) => (
            <div key={`${row.type}-${row.id}`} className="rounded-md border border-white/5 bg-surface-elevated px-3 py-2">
              <div className="flex items-center justify-between gap-3">
                <p className="break-all text-sm text-white">{row.type}: {row.id}</p>
                <span className={`rounded-full border px-2 py-0.5 text-xs ${row.success ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200' : 'border-red-400/30 bg-red-400/10 text-red-200'}`}>
                  {row.success ? 'Released' : 'Failed'}
                </span>
              </div>
              <p className="mt-1 text-xs text-gray-500">{row.claim_total ?? 0} claim{row.claim_total === 1 ? '' : 's'} matched</p>
              {Array.isArray(row.released_videos) && row.released_videos.length > 0 && (
                <div className="mt-3 space-y-2">
                  {row.released_videos.map((video) => (
                    <div key={`${video.video_id || video.claim_id}`} className="rounded-md border border-emerald-400/15 bg-emerald-500/10 px-3 py-2">
                      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                        {video.video_id ? (
                          <a
                            href={youtubeVideoUrl(video.video_id)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex min-w-0 items-center gap-1.5 text-sm font-medium text-emerald-100 hover:text-[#66a8ff]"
                          >
                            <span className="truncate">{video.video_title || video.video_id}</span>
                            <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                          </a>
                        ) : (
                          <p className="text-sm font-medium text-emerald-100">{video.video_title || 'Released claim'}</p>
                        )}
                        <span className={`w-fit rounded-full border px-2 py-0.5 text-xs ${video.success === 0 ? 'border-red-400/30 bg-red-500/10 text-red-200' : 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200'}`}>
                          {video.success === 0 ? 'Release failed' : 'Released'}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-400">
                        <span>Claim {video.claim_id || 'N/A'}</span>
                        {video.channel_id ? (
                          <a href={youtubeChannelUrl(video.channel_id)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 break-all hover:text-[#66a8ff]">
                            Channel {video.channel_id}
                            <ExternalLink className="h-3 w-3 shrink-0" />
                          </a>
                        ) : (
                          <span>Channel N/A</span>
                        )}
                      </div>
                      <SourceAudioError error={video.error} />
                    </div>
                  ))}
                </div>
              )}
              {Array.isArray(row.result) && row.result.length > 0 && (!row.released_videos || row.released_videos.length === 0) && (
                <div className="mt-3 space-y-2">
                  {row.result.map((claim) => (
                    <div key={claim.claim_id || claim.error?.error || claim.error?.msg} className="rounded-md border border-white/5 bg-black/20 px-3 py-2">
                      <p className={claim.success ? 'text-sm text-emerald-200' : 'text-sm text-red-200'}>
                        Claim {claim.claim_id || 'N/A'} {claim.success ? 'released' : 'failed'}
                      </p>
                      <SourceAudioError error={claim.error} />
                    </div>
                  ))}
                </div>
              )}
              <SourceAudioError error={row.error} />
            </div>
          ))}
        </div>
      )}
    </ResultShell>
  );
}

export default function AdminContentID() {
  const [items, setItems] = useState([]);
  const [releaseOptions, setReleaseOptions] = useState([]);
  const [auditLog, setAuditLog] = useState([]);
  const [loading, setLoading] = useState(true);
  const [workingId, setWorkingId] = useState('');
  const [deletingId, setDeletingId] = useState('');
  const [rescanningId, setRescanningId] = useState('');
  const [search, setSearch] = useState('');
  const [logSearch, setLogSearch] = useState('');
  const [notesById, setNotesById] = useState({});
  const [sourceAudioById, setSourceAudioById] = useState({});
  const [sourceAudioClaimsById, setSourceAudioClaimsById] = useState({});
  const [claimSyncWorkingId, setClaimSyncWorkingId] = useState('');
  const [sourceAudioPreviewById, setSourceAudioPreviewById] = useState({});
  const [sourceAudioMetaEditsById, setSourceAudioMetaEditsById] = useState({});
  const [sourceAudioEditOpenById, setSourceAudioEditOpenById] = useState({});
  const [sourceAudioDebugOpenById, setSourceAudioDebugOpenById] = useState({});
  const [previewWorkingId, setPreviewWorkingId] = useState('');
  const [error, setError] = useState('');
  const [sourceAudioWorking, setSourceAudioWorking] = useState('');
  const [whitelistChannelId, setWhitelistChannelId] = useState('');
  const [whitelistNote, setWhitelistNote] = useState('');
  const [whitelistReleaseClaims, setWhitelistReleaseClaims] = useState(true);
  const [whitelistLookupChannel, setWhitelistLookupChannel] = useState('');
  const [whitelistRemoveChannel, setWhitelistRemoveChannel] = useState('');
  const [whitelistResult, setWhitelistResult] = useState(null);
  const [claimFilters, setClaimFilters] = useState({
    claim_id: '',
    video_id: '',
    channel_id: '',
    track_id: '',
  });
  const [claimsResult, setClaimsResult] = useState(null);
  const [releaseTarget, setReleaseTarget] = useState({ type: 'claim', id: '' });
  const [releaseResult, setReleaseResult] = useState(null);
  const [manualImport, setManualImport] = useState({
    release_id: '',
    track_number: '',
    account_email: '',
    sourceaudio_track_id: '',
    sourceaudio_import_job_id: '',
    sourceaudio_claim_ids: '',
    rights_owner_name: '',
    rights_owner_email: '',
    notes: '',
  });
  const [manualImportWorking, setManualImportWorking] = useState(false);
  const [bulkSelectedIds, setBulkSelectedIds] = useState([]);
  const [bulkWorking, setBulkWorking] = useState(false);
  const [bulkRescanWorking, setBulkRescanWorking] = useState(false);
  const [bulkRejectWorking, setBulkRejectWorking] = useState(false);

  const loadCenter = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [{ data }, { data: releaseData }] = await Promise.all([
        adminAPI.getYoutubeResolutionCenter(),
        adminAPI.getYoutubeReleaseOptions(),
      ]);
      const releases = Array.isArray(releaseData?.items) ? releaseData.items : [];
      setItems((data?.items || []).filter((item) => isApplication(item) && item.status !== 'REJECTED'));
      setReleaseOptions(releases);
      setAuditLog(Array.isArray(data?.audit_log) ? data.audit_log : []);
    } catch (err) {
      setError(extractErrorDetail(err, 'Failed to load Content ID applications.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCenter();
  }, [loadCenter]);

  const stats = useMemo(() => ({
    pending: items.filter((item) => item.status === 'CLEARING').length,
    accepted: items.filter((item) => item.status === 'CONTENT_ID_ACCEPTED').length,
    submitted: items.filter((item) => item.status === 'SOURCEAUDIO_SUBMITTED').length,
    rejected: items.filter((item) => item.status === 'REJECTED').length,
  }), [items]);

  const filteredItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return items;
    return items.filter((item) => [
      item.release_title,
      item.release?.title,
      item.release?.owner_name,
      item.release?.owner_email,
      item.created_by_email,
      item.rights_owner_name,
      item.rights_owner_email,
      item.sourceaudio_track_id,
      item.notes,
    ].filter(Boolean).join(' ').toLowerCase().includes(query));
  }, [items, search]);
  const acceptanceQueueItems = useMemo(
    () => filteredItems.filter((item) => item.status !== 'SOURCEAUDIO_SUBMITTED'),
    [filteredItems]
  );
  const sourceAudioDashboardItems = useMemo(
    () => filteredItems.filter((item) => item.status === 'SOURCEAUDIO_SUBMITTED'),
    [filteredItems]
  );
  const filteredAuditLog = useMemo(() => {
    const query = logSearch.trim().toLowerCase();
    if (!query) return auditLog;
    return auditLog.filter((log) => [
      log.log_line,
      log.action,
      log.subject,
      log.note,
      log.actor_name,
      log.department,
    ].filter(Boolean).join(' ').toLowerCase().includes(query));
  }, [auditLog, logSearch]);
  const selectedManualRelease = useMemo(
    () => releaseOptions.find((release) => release.id === manualImport.release_id) || null,
    [manualImport.release_id, releaseOptions]
  );
  const selectedManualTrack = useMemo(
    () => (selectedManualRelease?.tracks || []).find((track) => String(track.track_number || 1) === String(manualImport.track_number || '1')) || null,
    [manualImport.track_number, selectedManualRelease]
  );
  const selectedBulkItems = useMemo(
    () => acceptanceQueueItems.filter((item) => bulkSelectedIds.includes(item.id)),
    [acceptanceQueueItems, bulkSelectedIds]
  );

  useEffect(() => {
    setBulkSelectedIds((current) => current.filter((id) => acceptanceQueueItems.some((item) => item.id === id)));
  }, [acceptanceQueueItems]);

  const updateApplication = async (item, status) => {
    setWorkingId(`${item.id}:${status}`);
    try {
      const metadataOverrides = sourceAudioMetaEditsById[item.id];
      await adminAPI.resolveYoutubeResolutionCase(item.id, {
        status,
        notes: notesById[item.id] || undefined,
        sourceaudio_track_id: sourceAudioById[item.id] || item.sourceaudio_track_id || undefined,
        sourceaudio_claim_ids: parseClaimIds(sourceAudioClaimsById[item.id] || formatClaimIds(item.sourceaudio_claim_ids)),
        sourceaudio_metadata_overrides: status === 'SOURCEAUDIO_SUBMITTED' && metadataOverrides ? metadataOverrides : undefined,
      });
      toast.success(
        status === 'SOURCEAUDIO_SUBMITTED'
          ? 'Accepted and sent to SourceAudio.'
          : status === 'CONTENT_ID_ACCEPTED'
            ? 'Application accepted.'
            : 'Application rejected.'
      );
      await loadCenter();
    } catch (err) {
      console.error('Failed to update Content ID application:', err.response?.data || err);
      toast.error(extractErrorDetail(err, 'Could not update the application.'));
    } finally {
      setWorkingId('');
    }
  };

  const deleteContentIdCase = async (item) => {
    const title = item.content_id_track_title || item.release_title || item.release?.title || item.channel_url || 'this Content ID case';
    if (!window.confirm(`Delete "${title}" from the Content ID area? This removes the local record, but it does not remove anything already processed inside SourceAudio.`)) return;
    setDeletingId(item.id);
    try {
      await adminAPI.deleteYoutubeResolutionCase(item.id);
      toast.success('Content ID record deleted.');
      setBulkSelectedIds((current) => current.filter((id) => id !== item.id));
      await loadCenter();
    } catch (err) {
      toast.error(extractErrorDetail(err, 'Could not delete the Content ID record.'));
    } finally {
      setDeletingId('');
    }
  };

  const rescanContentIdCase = async (item) => {
    if (!item?.id || ['queued', 'scanning'].includes(String(item.content_id_acrcloud_status || '').toLowerCase())) return;
    setRescanningId(item.id);
    try {
      const { data } = await adminAPI.rescanYoutubeResolutionCase(item.id);
      toast.success(data?.message || 'Content ID rescan queued.');
      await loadCenter();
    } catch (err) {
      toast.error(extractErrorDetail(err, 'Could not rescan the Content ID song.'));
    } finally {
      setRescanningId('');
    }
  };

  const toggleBulkSelection = (itemId, checked) => {
    setBulkSelectedIds((current) => {
      if (checked) return current.includes(itemId) ? current : [...current, itemId];
      return current.filter((id) => id !== itemId);
    });
  };

  const toggleAllBulkSelection = (checked) => {
    setBulkSelectedIds(checked ? acceptanceQueueItems.map((item) => item.id) : []);
  };

  const runBulkSourceAudioImport = async () => {
    if (!bulkSelectedIds.length) {
      toast.error('Choose at least one application to bulk upload.');
      return;
    }
    setBulkWorking(true);
    try {
      const { data } = await adminAPI.bulkSourceAudioImport({
        case_ids: bulkSelectedIds,
        notes: `Bulk SourceAudio import from admin portal (${bulkSelectedIds.length} application${bulkSelectedIds.length === 1 ? '' : 's'}).`,
      });
      const failed = Number(data?.failure_count || 0);
      if (failed > 0) {
        toast.error(`Bulk import finished with ${failed} failed application${failed === 1 ? '' : 's'}.`);
      } else {
        toast.success(`Bulk import sent ${data?.success_count || bulkSelectedIds.length} application${bulkSelectedIds.length === 1 ? '' : 's'} to SourceAudio.`);
      }
      setBulkSelectedIds([]);
      await loadCenter();
    } catch (err) {
      toast.error(extractErrorDetail(err, 'Could not run the bulk SourceAudio import.'));
    } finally {
      setBulkWorking(false);
    }
  };

  const runBulkContentIdRescan = async () => {
    if (!bulkSelectedIds.length) {
      toast.error('Choose at least one Content ID song to rescan.');
      return;
    }
    setBulkRescanWorking(true);
    try {
      const { data } = await adminAPI.bulkRescanYoutubeResolutionCases(bulkSelectedIds);
      const queued = Number(data?.queued_count || 0);
      const skipped = Number(data?.skipped_count || 0);
      if (queued > 0) {
        toast.success(`Queued ${queued} Content ID song${queued === 1 ? '' : 's'} for rescanning${skipped ? `; ${skipped} already queued or scanning` : ''}.`);
      } else {
        toast.error('Every selected song is already queued or scanning.');
      }
      setBulkSelectedIds([]);
      await loadCenter();
    } catch (err) {
      toast.error(extractErrorDetail(err, 'Could not queue the bulk Content ID rescan.'));
    } finally {
      setBulkRescanWorking(false);
    }
  };

  const runBulkContentIdReject = async () => {
    if (!bulkSelectedIds.length) {
      toast.error('Choose at least one Content ID application to reject.');
      return;
    }
    if (bulkSelectedIds.length > 50) {
      toast.error('Bulk Reject supports up to 50 applications at a time.');
      return;
    }
    const reason = window.prompt(
      `Why are you rejecting ${bulkSelectedIds.length} selected Content ID application${bulkSelectedIds.length === 1 ? '' : 's'}? This reason will be shown on each application.`
    );
    if (reason === null) return;
    const cleanReason = reason.trim();
    if (!cleanReason) {
      toast.error('Enter a rejection reason before continuing.');
      return;
    }
    if (cleanReason.length > 1500) {
      toast.error('The rejection reason must be 1,500 characters or fewer.');
      return;
    }
    if (!window.confirm(`Reject ${bulkSelectedIds.length} selected Content ID application${bulkSelectedIds.length === 1 ? '' : 's'}?`)) return;

    setBulkRejectWorking(true);
    try {
      const { data } = await adminAPI.bulkRejectYoutubeResolutionCases(bulkSelectedIds, cleanReason);
      const rejected = Number(data?.rejected_count || 0);
      const skipped = Number(data?.skipped_count || 0);
      toast.success(`Rejected ${rejected} Content ID application${rejected === 1 ? '' : 's'}${skipped ? `; ${skipped} already processed or unavailable` : ''}.`);
      setBulkSelectedIds([]);
      await loadCenter();
    } catch (err) {
      toast.error(extractErrorDetail(err, 'Could not reject the selected Content ID applications.'));
    } finally {
      setBulkRejectWorking(false);
    }
  };

  const previewSourceAudioImport = async (item) => {
    setPreviewWorkingId(item.id);
    try {
      const { data } = await adminAPI.previewSourceAudioImport(item.id);
      setSourceAudioPreviewById((current) => ({ ...current, [item.id]: data }));
      const meta = data?.uploads?.[0]?.payload?.meta || {};
      setSourceAudioMetaEditsById((current) => ({ ...current, [item.id]: { ...meta } }));
      setSourceAudioEditOpenById((current) => ({ ...current, [item.id]: true }));
      toast.success('SourceAudio payload preview loaded.');
    } catch (err) {
      toast.error(extractErrorDetail(err, 'Could not preview the SourceAudio payload.'));
    } finally {
      setPreviewWorkingId('');
    }
  };

  const updateSourceAudioMetaEdit = (itemId, key, value) => {
    setSourceAudioMetaEditsById((current) => ({
      ...current,
      [itemId]: {
        ...(current[itemId] || {}),
        [key]: value,
      },
    }));
  };

  const renameSourceAudioMetaEdit = (itemId, oldKey, nextKey) => {
    const cleanKey = nextKey.trim();
    if (!cleanKey || cleanKey === oldKey) return;
    setSourceAudioMetaEditsById((current) => {
      const existing = current[itemId] || {};
      const next = {};
      Object.entries(existing).forEach(([key, value]) => {
        next[key === oldKey ? cleanKey : key] = value;
      });
      return { ...current, [itemId]: next };
    });
  };

  const removeSourceAudioMetaEdit = (itemId, key) => {
    if (['Label', 'Catalog', 'Custom: Record Label'].includes(key)) return;
    setSourceAudioMetaEditsById((current) => {
      const next = { ...(current[itemId] || {}) };
      delete next[key];
      return { ...current, [itemId]: next };
    });
  };

  const addSourceAudioCustomField = (itemId) => {
    setSourceAudioMetaEditsById((current) => {
      const existing = current[itemId] || {};
      let index = 1;
      let key = 'Custom: New Field';
      while (Object.prototype.hasOwnProperty.call(existing, key)) {
        index += 1;
        key = `Custom: New Field ${index}`;
      }
      return {
        ...current,
        [itemId]: {
          ...existing,
          [key]: '',
        },
      };
    });
    setSourceAudioEditOpenById((current) => ({ ...current, [itemId]: true }));
  };

  const saveManualImport = async () => {
    if (!manualImport.release_id) {
      toast.error('Choose a release first.');
      return;
    }
    setManualImportWorking(true);
    try {
      await adminAPI.createManualContentIdImport({
        release_id: manualImport.release_id,
        track_number: Number(manualImport.track_number || 1),
        account_email: manualImport.account_email.trim() || undefined,
        sourceaudio_track_id: manualImport.sourceaudio_track_id.trim() || undefined,
        sourceaudio_import_job_id: manualImport.sourceaudio_import_job_id.trim() || undefined,
        sourceaudio_claim_ids: parseClaimIds(manualImport.sourceaudio_claim_ids),
        rights_owner_name: manualImport.rights_owner_name.trim() || selectedManualRelease?.owner_name || undefined,
        rights_owner_email: manualImport.rights_owner_email.trim() || selectedManualRelease?.owner_email || undefined,
        notes: manualImport.notes.trim() || undefined,
      });
      toast.success('Manual Content ID record saved.');
      setManualImport({
        release_id: '',
        track_number: '',
        account_email: '',
        sourceaudio_track_id: '',
        sourceaudio_import_job_id: '',
        sourceaudio_claim_ids: '',
        rights_owner_name: '',
        rights_owner_email: '',
        notes: '',
      });
      await loadCenter();
    } catch (err) {
      toast.error(extractErrorDetail(err, 'Could not save manual Content ID record.'));
    } finally {
      setManualImportWorking(false);
    }
  };

  const lookupWhitelist = async () => {
    setSourceAudioWorking('whitelist-lookup');
    try {
      const payload = { show: 25 };
      if (whitelistLookupChannel.trim()) {
        payload.channel = [whitelistLookupChannel.trim()];
      }
      const { data } = await adminAPI.querySourceAudioWhitelist(payload);
      setWhitelistResult(data);
      toast.success('Whitelist loaded from SourceAudio.');
    } catch (err) {
      toast.error(extractErrorDetail(err, 'Could not load SourceAudio whitelist.'));
    } finally {
      setSourceAudioWorking('');
    }
  };

  const addWhitelistChannel = async () => {
    if (!whitelistChannelId.trim()) {
      toast.error('Channel ID is required.');
      return;
    }
    setSourceAudioWorking('whitelist-add');
    try {
      const { data } = await adminAPI.addSourceAudioWhitelist({
        channel: [{
          channel_id: whitelistChannelId.trim(),
          release_claims: whitelistReleaseClaims ? 1 : 0,
          note: whitelistNote.trim() || undefined,
        }],
      });
      setWhitelistResult(data);
      setWhitelistChannelId('');
      setWhitelistNote('');
      toast.success('Channel sent to SourceAudio whitelist.');
    } catch (err) {
      toast.error(extractErrorDetail(err, 'Could not add SourceAudio whitelist channel.'));
    } finally {
      setSourceAudioWorking('');
    }
  };

  const removeWhitelistChannel = async () => {
    if (!whitelistRemoveChannel.trim()) {
      toast.error('Channel ID is required.');
      return;
    }
    setSourceAudioWorking('whitelist-remove');
    try {
      const { data } = await adminAPI.removeSourceAudioWhitelist({
        channel: [whitelistRemoveChannel.trim()],
      });
      setWhitelistResult(data);
      setWhitelistRemoveChannel('');
      toast.success('Channel removal sent to SourceAudio.');
    } catch (err) {
      toast.error(extractErrorDetail(err, 'Could not remove SourceAudio whitelist channel.'));
    } finally {
      setSourceAudioWorking('');
    }
  };

  const queryClaims = async () => {
    setSourceAudioWorking('claims-query');
    try {
      const payload = { show: 25 };
      Object.entries(claimFilters).forEach(([key, value]) => {
        const trimmed = String(value || '').trim();
        if (trimmed) payload[key] = key === 'track_id' ? Number(trimmed) : trimmed;
      });
      if (Number.isNaN(payload.track_id)) {
        toast.error('Track ID must be a number.');
        return;
      }
      const { data } = await adminAPI.querySourceAudioClaims(payload);
      setClaimsResult(data);
      toast.success('Claims loaded from SourceAudio.');
    } catch (err) {
      toast.error(extractErrorDetail(err, 'Could not load SourceAudio claims.'));
    } finally {
      setSourceAudioWorking('');
    }
  };

  const syncCaseClaims = async (item) => {
    const manualClaimIds = parseClaimIds(sourceAudioClaimsById[item.id] || formatClaimIds(item.sourceaudio_claim_ids));
    const trackIdValue = String(sourceAudioById[item.id] || item.sourceaudio_track_id || '').trim();
    setClaimSyncWorkingId(item.id);
    try {
      const payload = {};
      if (manualClaimIds.length) payload.claim_ids = manualClaimIds;
      if (trackIdValue) {
        const trackId = Number(trackIdValue);
        if (!trackId || Number.isNaN(trackId)) {
          toast.error('SourceAudio Track ID must be a number.');
          return;
        }
        payload.track_id = trackId;
      }
      const { data } = await adminAPI.syncSourceAudioClaimsForCase(item.id, payload);
      const count = data?.claim_ids?.length || data?.item?.sourceaudio_claim_ids?.length || 0;
      if (data?.sync_error && !count) {
        toast.error(data.sync_error);
      } else if (count) {
        toast.success(`${count} SourceAudio claim ID${count === 1 ? '' : 's'} saved.`);
      } else {
        toast.success('No SourceAudio claims found yet.');
      }
      await loadCenter();
    } catch (err) {
      toast.error(extractErrorDetail(err, 'Could not sync SourceAudio claims.'));
    } finally {
      setClaimSyncWorkingId('');
    }
  };

  const releaseClaim = async () => {
    if (!String(releaseTarget.id || '').trim()) {
      toast.error('Release target ID is required.');
      return;
    }
    setSourceAudioWorking('claims-release');
    try {
      const targetId = releaseTarget.type === 'track' ? Number(releaseTarget.id) : String(releaseTarget.id).trim();
      if (Number.isNaN(targetId)) {
        toast.error('Track ID must be a number.');
        return;
      }
      const { data } = await adminAPI.releaseSourceAudioClaims({
        release: [{
          type: releaseTarget.type,
          id: targetId,
        }],
      });
      setReleaseResult(data);
      toast.success('Claim release sent to SourceAudio.');
    } catch (err) {
      toast.error(extractErrorDetail(err, 'Could not release SourceAudio claim.'));
    } finally {
      setSourceAudioWorking('');
    }
  };

  return (
    <Layout>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.25em] text-[#66a8ff]">SourceAudio</p>
            <h1 className="mt-2 font-unbounded text-2xl font-bold text-white">Content ID Acceptance Portal</h1>
            <p className="mt-2 max-w-3xl text-sm text-gray-400">
              Review artist applications, confirm 100% rights ownership, and track the handoff into SourceAudio.
            </p>
          </div>
          <div className="relative w-full lg:w-80">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search applications..."
              className="bg-surface border-white/10 pl-10 text-white"
            />
          </div>
        </div>

        <div className="mb-6 grid gap-4 sm:grid-cols-4">
          {[
            ['Admin Review', stats.pending, 'text-amber-300'],
            ['Accepted', stats.accepted, 'text-sky-300'],
            ['Sent To Content ID', stats.submitted, 'text-emerald-300'],
            ['Rejected', stats.rejected, 'text-red-300'],
          ].map(([label, value, tone]) => (
            <div key={label} className="rounded-xl border border-white/10 bg-surface p-4">
              <p className="text-xs uppercase tracking-[0.2em] text-gray-500">{label}</p>
              <p className={`mt-2 font-unbounded text-2xl ${tone}`}>{value}</p>
            </div>
          ))}
        </div>

        {error && (
          <div className="mb-6 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {error}
          </div>
        )}

        <div className="mb-8 rounded-xl border border-white/10 bg-surface p-5">
          <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-emerald-300">Manual Record</p>
              <h2 className="mt-1 font-unbounded text-base text-white">Record Existing Content ID Import</h2>
              <p className="mt-1 text-sm text-gray-400">Use this when a song was already imported outside The Record Base. This saves notes only and does not call SourceAudio.</p>
            </div>
            <Button
              type="button"
              onClick={saveManualImport}
              disabled={manualImportWorking || !manualImport.release_id}
              className="bg-emerald-600 text-white hover:bg-emerald-500"
            >
              {manualImportWorking ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <BadgeCheck className="mr-2 h-4 w-4" />}
              Save Manual Record
            </Button>
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <div>
              <Label className="text-gray-300">Release</Label>
              <select
                value={manualImport.release_id}
                onChange={(event) => {
                  const release = releaseOptions.find((item) => item.id === event.target.value);
                  setManualImport((current) => ({
                    ...current,
                    release_id: event.target.value,
                    track_number: String((release?.tracks || [])[0]?.track_number || 1),
                    account_email: current.account_email || release?.owner_email || '',
                    rights_owner_name: current.rights_owner_name || release?.owner_name || '',
                    rights_owner_email: current.rights_owner_email || release?.owner_email || '',
                  }));
                }}
                className="mt-1 h-10 w-full rounded-md border border-white/10 bg-surface-elevated px-3 text-sm text-white outline-none focus:border-[#0070f3]"
              >
                <option value="">Choose release</option>
                {releaseOptions.map((release) => (
                  <option key={release.id} value={release.id}>
                    {release.title || 'Untitled release'}{release.owner_email ? ` - ${release.owner_email}` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label className="text-gray-300">Track</Label>
              <select
                value={manualImport.track_number}
                onChange={(event) => setManualImport((current) => ({ ...current, track_number: event.target.value }))}
                className="mt-1 h-10 w-full rounded-md border border-white/10 bg-surface-elevated px-3 text-sm text-white outline-none focus:border-[#0070f3]"
                disabled={!selectedManualRelease}
              >
                {(selectedManualRelease?.tracks || []).map((track) => (
                  <option key={track.track_number || track.title} value={track.track_number || 1}>
                    {track.track_number || 1}. {track.title || selectedManualRelease?.title || 'Untitled track'}{track.isrc ? ` (${track.isrc})` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label className="text-gray-300">Artist Account Email</Label>
              <Input
                type="email"
                value={manualImport.account_email}
                onChange={(event) => setManualImport((current) => ({ ...current, account_email: event.target.value }))}
                placeholder={selectedManualRelease?.owner_email || 'artist@example.com'}
                className="mt-1 bg-surface-elevated border-white/10 text-white"
              />
            </div>
            <div>
              <Label className="text-gray-300">SourceAudio Track ID</Label>
              <Input
                value={manualImport.sourceaudio_track_id}
                onChange={(event) => setManualImport((current) => ({ ...current, sourceaudio_track_id: event.target.value }))}
                placeholder="Published track id, not import id"
                className="mt-1 bg-surface-elevated border-white/10 text-white"
              />
              <p className="mt-1 text-xs text-gray-500">Use the published SourceAudio track ID. Import/upload IDs are different.</p>
            </div>
            <div>
              <Label className="text-gray-300">Import Job ID</Label>
              <Input
                value={manualImport.sourceaudio_import_job_id}
                onChange={(event) => setManualImport((current) => ({ ...current, sourceaudio_import_job_id: event.target.value }))}
                placeholder="Optional job id"
                className="mt-1 bg-surface-elevated border-white/10 text-white"
              />
            </div>
            <div>
              <Label className="text-gray-300">Claim IDs</Label>
              <Input
                value={manualImport.sourceaudio_claim_ids}
                onChange={(event) => setManualImport((current) => ({ ...current, sourceaudio_claim_ids: event.target.value }))}
                placeholder="Actual claim IDs, comma separated"
                className="mt-1 bg-surface-elevated border-white/10 text-white"
              />
            </div>
            <div>
              <Label className="text-gray-300">Rights Owner Name</Label>
              <Input
                value={manualImport.rights_owner_name}
                onChange={(event) => setManualImport((current) => ({ ...current, rights_owner_name: event.target.value }))}
                placeholder={selectedManualRelease?.owner_name || 'Optional'}
                className="mt-1 bg-surface-elevated border-white/10 text-white"
              />
            </div>
            <div>
              <Label className="text-gray-300">Rights Owner Email</Label>
              <Input
                type="email"
                value={manualImport.rights_owner_email}
                onChange={(event) => setManualImport((current) => ({ ...current, rights_owner_email: event.target.value }))}
                placeholder={selectedManualRelease?.owner_email || 'Optional'}
                className="mt-1 bg-surface-elevated border-white/10 text-white"
              />
            </div>
            {selectedManualTrack && (
              <div className="rounded-md border border-white/10 bg-black/20 px-3 py-2 text-sm text-gray-300 lg:col-span-3">
                Saving manual Content ID record for track {selectedManualTrack.track_number || 1}: {selectedManualTrack.title || 'Untitled track'}{selectedManualTrack.isrc ? ` · ISRC ${selectedManualTrack.isrc}` : ''}
              </div>
            )}
            <div>
              <Label className="text-gray-300">Notes</Label>
              <Input
                value={manualImport.notes}
                onChange={(event) => setManualImport((current) => ({ ...current, notes: event.target.value }))}
                placeholder="Imported directly in SourceAudio"
                className="mt-1 bg-surface-elevated border-white/10 text-white"
              />
            </div>
          </div>
        </div>

        <div className="mb-8 grid gap-4 xl:grid-cols-3">
          <div className="rounded-xl border border-white/10 bg-surface p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Whitelist</p>
                <h2 className="mt-1 font-unbounded text-base text-white">SourceAudio Channels</h2>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={lookupWhitelist}
                disabled={Boolean(sourceAudioWorking)}
                className="border-white/10 text-gray-200 hover:bg-white/5"
              >
                {sourceAudioWorking === 'whitelist-lookup' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
                Lookup
              </Button>
            </div>
            <div className="space-y-3">
              <div>
                <Label className="text-gray-300">Lookup channel ID</Label>
                <Input
                  value={whitelistLookupChannel}
                  onChange={(event) => setWhitelistLookupChannel(event.target.value)}
                  placeholder="UC..."
                  className="mt-1 bg-surface-elevated border-white/10 text-white"
                />
              </div>
              <div>
                <Label className="text-gray-300">Add channel ID</Label>
                <Input
                  value={whitelistChannelId}
                  onChange={(event) => setWhitelistChannelId(event.target.value)}
                  placeholder="UC..."
                  className="mt-1 bg-surface-elevated border-white/10 text-white"
                />
              </div>
              <div>
                <Label className="text-gray-300">Note</Label>
                <Input
                  value={whitelistNote}
                  onChange={(event) => setWhitelistNote(event.target.value)}
                  placeholder="Approved Content ID application"
                  className="mt-1 bg-surface-elevated border-white/10 text-white"
                />
              </div>
              <label className="flex items-center gap-2 text-sm text-gray-300">
                <input
                  type="checkbox"
                  checked={whitelistReleaseClaims}
                  onChange={(event) => setWhitelistReleaseClaims(event.target.checked)}
                  className="h-4 w-4 rounded border-white/10 bg-surface-elevated accent-[#0070f3]"
                />
                Release existing claims for this channel
              </label>
              <Button
                type="button"
                onClick={addWhitelistChannel}
                disabled={Boolean(sourceAudioWorking)}
                className="w-full bg-[#0070f3] text-white hover:bg-[#328bf6]"
              >
                {sourceAudioWorking === 'whitelist-add' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <BadgeCheck className="mr-2 h-4 w-4" />}
                Add to Whitelist
              </Button>
              <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
                <Input
                  value={whitelistRemoveChannel}
                  onChange={(event) => setWhitelistRemoveChannel(event.target.value)}
                  placeholder="Remove channel ID"
                  className="bg-surface-elevated border-white/10 text-white"
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={removeWhitelistChannel}
                  disabled={Boolean(sourceAudioWorking)}
                  className="border-red-500/30 text-red-300 hover:bg-red-500/10"
                >
                  {sourceAudioWorking === 'whitelist-remove' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <XCircle className="mr-2 h-4 w-4" />}
                  Remove
                </Button>
              </div>
              <WhitelistSummary result={whitelistResult} />
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-surface p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Claims</p>
                <h2 className="mt-1 font-unbounded text-base text-white">SourceAudio Lookup</h2>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={queryClaims}
                disabled={Boolean(sourceAudioWorking)}
                className="border-white/10 text-gray-200 hover:bg-white/5"
              >
                {sourceAudioWorking === 'claims-query' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
                Query
              </Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                ['claim_id', 'Claim ID'],
                ['video_id', 'Video ID'],
                ['channel_id', 'Channel ID'],
                ['track_id', 'Track ID'],
              ].map(([key, label]) => (
                <div key={key}>
                  <Label className="text-gray-300">{label}</Label>
                  <Input
                    value={claimFilters[key]}
                    onChange={(event) => setClaimFilters((current) => ({ ...current, [key]: event.target.value }))}
                    placeholder={key === 'track_id' ? '123456' : 'Optional'}
                    className="mt-1 bg-surface-elevated border-white/10 text-white"
                  />
                </div>
              ))}
            </div>
            <div className="mt-4">
              <ClaimsSummary result={claimsResult} />
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-surface p-5">
            <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Release</p>
            <h2 className="mt-1 font-unbounded text-base text-white">Claim Release</h2>
            <div className="mt-4 space-y-3">
              <div>
                <Label className="text-gray-300">Release by</Label>
                <select
                  value={releaseTarget.type}
                  onChange={(event) => setReleaseTarget((current) => ({ ...current, type: event.target.value }))}
                  className="mt-1 h-10 w-full rounded-md border border-white/10 bg-surface-elevated px-3 text-sm text-white outline-none focus:border-[#0070f3]"
                >
                  <option value="claim">Claim ID</option>
                  <option value="video">Video ID</option>
                  <option value="channel">Channel ID</option>
                  <option value="track">Track ID</option>
                </select>
              </div>
              <div>
                <Label className="text-gray-300">Target ID</Label>
                <Input
                  value={releaseTarget.id}
                  onChange={(event) => setReleaseTarget((current) => ({ ...current, id: event.target.value }))}
                  placeholder={releaseTarget.type === 'channel' ? 'UC...' : 'ID'}
                  className="mt-1 bg-surface-elevated border-white/10 text-white"
                />
              </div>
              <Button
                type="button"
                onClick={releaseClaim}
                disabled={Boolean(sourceAudioWorking)}
                className="w-full bg-emerald-600 text-white hover:bg-emerald-500"
              >
                {sourceAudioWorking === 'claims-release' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <UploadCloud className="mr-2 h-4 w-4" />}
                Release Claim
              </Button>
              <ReleaseSummary result={releaseResult} />
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="h-8 w-8 animate-spin text-[#66a8ff]" />
          </div>
        ) : acceptanceQueueItems.length === 0 ? (
          <div className="rounded-xl border border-white/10 bg-surface py-20 text-center">
            <ShieldCheck className="mx-auto mb-4 h-12 w-12 text-gray-600" />
            <p className="text-white">No applications waiting for review.</p>
            <p className="mt-1 text-sm text-gray-500">New artist submissions will appear in this acceptance queue.</p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-col gap-4 rounded-xl border border-white/10 bg-surface p-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Acceptance Queue</p>
                <h2 className="mt-1 font-unbounded text-lg text-white">Applications To Review</h2>
                <p className="mt-1 text-sm text-gray-500">
                  Select up to 50 applications to rescan, reject with one shared reason, or upload to SourceAudio.
                </p>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                <label className="flex items-center gap-2 rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-gray-300">
                  <Checkbox
                    checked={acceptanceQueueItems.length > 0 && selectedBulkItems.length === acceptanceQueueItems.length}
                    onCheckedChange={(checked) => toggleAllBulkSelection(Boolean(checked))}
                  />
                  Select all
                </label>
                <Button
                  onClick={runBulkContentIdRescan}
                  disabled={bulkRescanWorking || bulkRejectWorking || bulkWorking || selectedBulkItems.length === 0 || Boolean(workingId)}
                  variant="outline"
                  className="border-sky-400/30 text-sky-200 hover:bg-sky-500/10"
                >
                  {bulkRescanWorking ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                  Bulk Rescan {selectedBulkItems.length > 0 ? `(${selectedBulkItems.length})` : ''}
                </Button>
                <Button
                  onClick={runBulkContentIdReject}
                  disabled={bulkRejectWorking || bulkRescanWorking || bulkWorking || selectedBulkItems.length === 0 || Boolean(workingId)}
                  variant="outline"
                  className="border-red-500/30 text-red-300 hover:bg-red-500/10"
                >
                  {bulkRejectWorking ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <XCircle className="mr-2 h-4 w-4" />}
                  Bulk Reject {selectedBulkItems.length > 0 ? `(${selectedBulkItems.length})` : ''}
                </Button>
                <Button
                  onClick={runBulkSourceAudioImport}
                  disabled={bulkWorking || bulkRescanWorking || bulkRejectWorking || selectedBulkItems.length === 0 || Boolean(workingId)}
                  className="bg-emerald-600 text-white hover:bg-emerald-500"
                >
                  {bulkWorking ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <UploadCloud className="mr-2 h-4 w-4" />}
                  Bulk Upload {selectedBulkItems.length > 0 ? `(${selectedBulkItems.length})` : ''}
                </Button>
              </div>
            </div>
            {acceptanceQueueItems.map((item, index) => (
              <motion.div
                key={item.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18, delay: index * 0.03 }}
                className="rounded-xl border border-white/10 bg-surface p-5"
              >
                <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="mb-3 flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/20 px-3 py-1 text-xs text-gray-300">
                        <Checkbox
                          checked={bulkSelectedIds.includes(item.id)}
                          onCheckedChange={(checked) => toggleBulkSelection(item.id, Boolean(checked))}
                        />
                        Bulk
                      </label>
                      <span className={`rounded-full border px-3 py-1 text-xs font-medium ${statusStyles[item.status] || statusStyles.CLEARING}`}>
                        {item.status_label || item.status}
                      </span>
                      {item.rights_attestation && (
                        <span className="inline-flex items-center rounded-full border border-emerald-400/20 bg-emerald-500/10 px-3 py-1 text-xs text-emerald-200">
                          <BadgeCheck className="mr-1 h-3 w-3" />
                          100% rights confirmed
                        </span>
                      )}
                    </div>
                    <h2 className="font-unbounded text-xl text-white">{item.content_id_track_title || item.release_title || item.release?.title || 'Untitled track'}</h2>
                    {item.content_id_track_isrc && (
                      <p className="mt-1 text-sm text-gray-300">ISRC {item.content_id_track_isrc}</p>
                    )}
                    <ContentIdStages item={item} />
                    <div className="mt-3 grid gap-3 text-sm text-gray-300 md:grid-cols-2 xl:grid-cols-3">
                      <p><span className="text-gray-500">Applicant:</span> {item.created_by_name || item.created_by_email || 'Unknown'}</p>
                      <p><span className="text-gray-500">Rights owner:</span> {item.rights_owner_name || 'N/A'}</p>
                      <p><span className="text-gray-500">Rights email:</span> {item.rights_owner_email || item.label_email || 'N/A'}</p>
                      <p><span className="text-gray-500">Submitted:</span> {formatDate(item.created_at)}</p>
                      <p><span className="text-gray-500">Attested:</span> {formatDate(item.rights_attested_at)}</p>
                      <p><span className="text-gray-500">Audio:</span> {item.content_id_audio_source === 'upload' ? item.content_id_audio_original_filename || 'Uploaded for Content ID' : 'Release audio'}</p>
                      <p><span className="text-gray-500">Content ID terms:</span> {item.content_id_terms_accepted ? `Accepted (${item.content_id_revenue_share_percent || 70}% net)` : 'Not accepted'}</p>
                      <p><span className="text-gray-500">AI use:</span> {(item.ai_usage || 'none').replace(/_/g, ' ')}{item.ai_tool ? ` · ${item.ai_tool}` : ''}</p>
                      <p><span className="text-gray-500">AI plan:</span> {item.ai_plan ? item.ai_plan.replace(/_/g, ' ') : 'N/A'}</p>
                      <p><span className="text-gray-500">SourceAudio track:</span> {item.sourceaudio_track_id || 'Not submitted yet'}</p>
                      <p><span className="text-gray-500">Claim IDs:</span> {formatClaimIds(item.sourceaudio_claim_ids) || 'Not synced yet'}</p>
                      <p><span className="text-gray-500">Import job:</span> {item.sourceaudio_import_job_id || 'Not uploaded yet'}</p>
                    </div>
                    {Array.isArray(item.sourceaudio_import_uploads) && item.sourceaudio_import_uploads.length > 0 && (
                      <div className="mt-4 rounded-lg border border-white/10 bg-black/20 p-3">
                        <p className="mb-2 text-xs uppercase tracking-[0.2em] text-gray-500">SourceAudio Uploads</p>
                        <div className="space-y-2">
                          {item.sourceaudio_import_uploads.map((upload) => (
                            <div key={`${upload.track_number || ''}-${upload.upload_id || upload.track_title}`} className="rounded-md border border-white/5 bg-surface-elevated px-3 py-2 text-sm">
                              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                                <span className="text-gray-200">{upload.track_title || `Track ${upload.track_number || ''}`}</span>
                                <span className="text-xs text-gray-500">Upload ID {upload.upload_id || 'pending'}</span>
                              </div>
                              {upload.upload_warning && (
                                <p className="mt-2 text-xs text-amber-200">SourceAudio note: {upload.upload_warning}</p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {item.sourceaudio_import_error && (
                      <p className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
                        SourceAudio import error: {item.sourceaudio_import_error}
                      </p>
                    )}
                    {item.sourceaudio_import_publish_error && (
                      <p className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
                        SourceAudio publish status: {item.sourceaudio_import_publish_error}
                      </p>
                    )}
                    {item.sourceaudio_import_job_status && (
                      <p className="mt-4 rounded-lg border border-white/10 bg-black/20 p-3 text-sm text-gray-300">
                        Job status: {Object.entries(item.sourceaudio_import_job_status).map(([key, value]) => `${key}: ${value}`).join(' · ')}
                      </p>
                    )}
                    {getSourceAudioQueueSummary(item) && (
                      <p className="mt-4 rounded-lg border border-white/10 bg-black/20 p-3 text-sm text-gray-300">
                        SourceAudio queue: {getSourceAudioQueueSummary(item)}
                      </p>
                    )}
                    {item.sourceaudio_import_list_error && (
                      <p className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
                        SourceAudio queue check: {item.sourceaudio_import_list_error}
                      </p>
                    )}
                    {item.notes && (
                      <p className="mt-4 rounded-lg border border-white/10 bg-black/20 p-3 text-sm text-gray-300">{item.notes}</p>
                    )}
                  <ContentIdArtworkPreview item={item} />
                  <ContentIdAudioPreview item={item} />
                  <AcrCloudSummary item={item} />
                  <ShLabsSummary item={item} />
                  </div>

                  <div className="w-full space-y-3 xl:w-[360px]">
                    <div>
                      <Label className="text-gray-300">Admin notes</Label>
                      <Textarea
                        value={notesById[item.id] || ''}
                        onChange={(event) => setNotesById((current) => ({ ...current, [item.id]: event.target.value }))}
                        placeholder="Review notes, rejection reason, or handoff context"
                        className="mt-1 min-h-24 bg-surface-elevated border-white/10 text-white"
                      />
                    </div>
                    <div>
                      <Label className="text-gray-300">SourceAudio Track ID</Label>
                      <Input
                        value={sourceAudioById[item.id] || item.sourceaudio_track_id || ''}
                        onChange={(event) => setSourceAudioById((current) => ({ ...current, [item.id]: event.target.value }))}
                        placeholder="Published SourceAudio track id"
                        className="mt-1 bg-surface-elevated border-white/10 text-white"
                      />
                      <p className="mt-1 text-xs text-gray-500">Do not paste the import job or upload ID here.</p>
                    </div>
                    <div>
                      <Label className="text-gray-300">Actual Claim IDs</Label>
                      <div className="mt-1 flex gap-2">
                        <Input
                          value={sourceAudioClaimsById[item.id] || formatClaimIds(item.sourceaudio_claim_ids)}
                          onChange={(event) => setSourceAudioClaimsById((current) => ({ ...current, [item.id]: event.target.value }))}
                          placeholder="Comma separated claim IDs"
                          className="bg-surface-elevated border-white/10 text-white"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => syncCaseClaims(item)}
                          disabled={claimSyncWorkingId === item.id || Boolean(workingId) || bulkWorking}
                          className="shrink-0 border-white/10 text-gray-200 hover:bg-white/10"
                        >
                          {claimSyncWorkingId === item.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
                          Grab Claims
                        </Button>
                      </div>
                      <p className="mt-1 text-xs text-gray-500">This searches SourceAudio by the published Track ID above, like 65116930, and saves any actual claim IDs it finds.</p>
                      {item.sourceaudio_claim_sync_error && (
                        <p className="mt-1 text-xs text-amber-200">{item.sourceaudio_claim_sync_error}</p>
                      )}
                    </div>
                    <div className="rounded-lg border border-white/10 bg-black/20 p-3">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Payload Preview</p>
                          <p className="mt-1 text-xs text-gray-400">
                            {sourceAudioPreviewById[item.id]?.auto_publish
                              ? 'Auto-publish is on. Uploads will be published by SourceAudio.'
                              : 'Auto-publish is off. Uploads stay queued for SourceAudio approval.'}
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => previewSourceAudioImport(item)}
                          disabled={previewWorkingId === item.id || Boolean(workingId) || bulkWorking}
                          className="border-white/10 text-gray-200 hover:bg-white/10"
                        >
                          {previewWorkingId === item.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
                          Preview
                        </Button>
                      </div>
                      {sourceAudioPreviewById[item.id] && (
                        <div className="mt-3 space-y-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setSourceAudioEditOpenById((current) => ({ ...current, [item.id]: !current[item.id] }))}
                              className="border-white/10 text-gray-200 hover:bg-white/10"
                            >
                              {sourceAudioEditOpenById[item.id] ? 'Close Edit' : 'Edit Metadata'}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => addSourceAudioCustomField(item.id)}
                              className="border-white/10 text-gray-200 hover:bg-white/10"
                            >
                              Add Custom Field
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setSourceAudioDebugOpenById((current) => ({ ...current, [item.id]: !current[item.id] }))}
                              className="border-white/10 text-gray-400 hover:bg-white/10"
                            >
                              {sourceAudioDebugOpenById[item.id] ? 'Hide Debug' : 'Show Debug'}
                            </Button>
                          </div>
                          <div className="rounded-md border border-white/10 bg-surface-elevated p-3 text-sm text-gray-300">
                            <div className="grid gap-3 md:grid-cols-2">
                              <p><span className="text-gray-500">SourceAudio:</span> {sourceAudioPreviewById[item.id]?.sourceaudio_base_url || 'N/A'}</p>
                              <p><span className="text-gray-500">Auto-publish:</span> {sourceAudioPreviewById[item.id]?.auto_publish ? 'On' : 'Off'}</p>
                              <p><span className="text-gray-500">Job:</span> {sourceAudioPreviewById[item.id]?.create_job?.payload?.name || 'N/A'}</p>
                              <p><span className="text-gray-500">Contact:</span> {sourceAudioPreviewById[item.id]?.create_job?.payload?.email || 'N/A'}</p>
                              <p><span className="text-gray-500">Track:</span> {sourceAudioPreviewById[item.id]?.uploads?.[0]?.track_title || 'N/A'}</p>
                              <p><span className="text-gray-500">Formats:</span> {sourceAudioPreviewById[item.id]?.uploads?.[0]?.payload?.formats || 'Default'}</p>
                            </div>
                            {sourceAudioPreviewById[item.id]?.uploads?.[0]?.audio_url && (
                              <p className="mt-3 break-all"><span className="text-gray-500">Audio URL:</span> {sourceAudioPreviewById[item.id].uploads[0].audio_url}</p>
                            )}
                          </div>
                          {sourceAudioEditOpenById[item.id] && (
                            <div className="space-y-2 rounded-md border border-white/10 bg-surface-elevated p-3">
                              {Object.entries(sourceAudioMetaEditsById[item.id] || {}).map(([key, value]) => {
                                const locked = key === 'Label' || key === 'Catalog';
                                const protectedField = locked || key === 'Custom: Record Label';
                                return (
                                  <div key={key} className="grid gap-2 sm:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)_auto]">
                                    <Input
                                      defaultValue={key}
                                      disabled={protectedField}
                                      onBlur={(event) => renameSourceAudioMetaEdit(item.id, key, event.target.value)}
                                      className="bg-black/20 border-white/10 text-white disabled:opacity-70"
                                    />
                                    <Input
                                      value={String(value || '')}
                                      disabled={locked}
                                      onChange={(event) => updateSourceAudioMetaEdit(item.id, key, event.target.value)}
                                      className="bg-black/20 border-white/10 text-white disabled:opacity-70"
                                    />
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      disabled={protectedField}
                                      onClick={() => removeSourceAudioMetaEdit(item.id, key)}
                                      className="border-white/10 text-gray-200 hover:bg-white/10 disabled:opacity-30"
                                    >
                                      Remove
                                    </Button>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                          {sourceAudioDebugOpenById[item.id] && (
                            <pre className="max-h-72 overflow-auto rounded-md border border-white/10 bg-surface-elevated p-3 text-xs leading-relaxed text-gray-200">
                              {JSON.stringify({
                                ...sourceAudioPreviewById[item.id],
                                uploads: (sourceAudioPreviewById[item.id]?.uploads || []).map((upload, uploadIndex) => uploadIndex === 0 ? {
                                  ...upload,
                                  payload: {
                                    ...(upload.payload || {}),
                                    meta: sourceAudioMetaEditsById[item.id] || upload.payload?.meta || {},
                                  },
                                  metadata_payload: {
                                    ...(upload.metadata_payload || {}),
                                    meta: sourceAudioMetaEditsById[item.id] || upload.metadata_payload?.meta || {},
                                  },
                                } : upload),
                              }, null, 2)}
                            </pre>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
                      <Button
                        onClick={() => rescanContentIdCase(item)}
                        disabled={Boolean(workingId) || bulkWorking || rescanningId === item.id || ['queued', 'scanning'].includes(String(item.content_id_acrcloud_status || '').toLowerCase())}
                        variant="outline"
                        className="border-sky-400/30 text-sky-200 hover:bg-sky-500/10"
                      >
                        {rescanningId === item.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                        Rescan
                      </Button>
                      <Button
                        onClick={() => updateApplication(item, 'SOURCEAUDIO_SUBMITTED')}
                        disabled={Boolean(workingId) || bulkWorking}
                        className="bg-[#0070f3] text-white hover:bg-[#328bf6]"
                      >
                        {workingId === `${item.id}:SOURCEAUDIO_SUBMITTED` ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <UploadCloud className="mr-2 h-4 w-4" />}
                        Accept & Upload
                      </Button>
	                      <Button
	                        onClick={() => updateApplication(item, 'REJECTED')}
	                        disabled={Boolean(workingId) || bulkWorking}
	                        variant="outline"
	                        className="border-red-500/30 text-red-300 hover:bg-red-500/10"
                      >
                        {workingId === `${item.id}:REJECTED` ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <XCircle className="mr-2 h-4 w-4" />}
	                        Reject
	                      </Button>
	                      <Button
	                        onClick={() => deleteContentIdCase(item)}
	                        disabled={Boolean(workingId) || bulkWorking || deletingId === item.id}
	                        variant="outline"
	                        className="border-red-500/30 text-red-300 hover:bg-red-500/10"
	                      >
	                        {deletingId === item.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
	                        Delete
	                      </Button>
	                    </div>
	                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        )}

        {!loading && sourceAudioDashboardItems.length > 0 && (
          <div className="mt-10 space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-emerald-300">SourceAudio Dashboard</p>
                <h2 className="mt-1 font-unbounded text-lg text-white">Submitted Tracks</h2>
                <p className="mt-1 text-sm text-gray-500">Approved Content ID songs live here after they leave the review queue.</p>
              </div>
              <span className="rounded-full border border-emerald-400/20 bg-emerald-500/10 px-3 py-1 text-sm text-emerald-200">
                {sourceAudioDashboardItems.length} active
              </span>
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              {sourceAudioDashboardItems.map((item) => (
                <div key={item.id} className="rounded-xl border border-emerald-400/15 bg-surface p-5">
                  <div className="mb-3 flex flex-wrap items-center gap-2">
                    <span className={`rounded-full border px-3 py-1 text-xs font-medium ${statusStyles[item.status] || statusStyles.SOURCEAUDIO_SUBMITTED}`}>
                      {item.status_label || 'Submitted to The Record Base'}
                    </span>
                    {item.rights_attestation && (
                      <span className="inline-flex items-center rounded-full border border-emerald-400/20 bg-emerald-500/10 px-3 py-1 text-xs text-emerald-200">
                        <BadgeCheck className="mr-1 h-3 w-3" />
                        100% rights confirmed
                      </span>
                    )}
                  </div>
                  <h3 className="font-unbounded text-lg text-white">{item.content_id_track_title || item.release_title || item.release?.title || 'Untitled track'}</h3>
                  {item.content_id_track_isrc && (
                    <p className="mt-1 text-sm text-gray-300">ISRC {item.content_id_track_isrc}</p>
                  )}
                  <ContentIdStages item={item} />
                  <div className="mt-3 grid gap-2 text-sm text-gray-300 sm:grid-cols-2">
                    <p><span className="text-gray-500">Applicant:</span> {item.created_by_name || item.created_by_email || 'Unknown'}</p>
                    <p><span className="text-gray-500">Rights owner:</span> {item.rights_owner_name || 'N/A'}</p>
                    <p><span className="text-gray-500">Audio:</span> {item.content_id_audio_source === 'upload' ? item.content_id_audio_original_filename || 'Uploaded for Content ID' : 'Release audio'}</p>
                    <p><span className="text-gray-500">Content ID terms:</span> {item.content_id_terms_accepted ? `Accepted (${item.content_id_revenue_share_percent || 70}% net)` : 'Not accepted'}</p>
                    <p><span className="text-gray-500">AI use:</span> {(item.ai_usage || 'none').replace(/_/g, ' ')}{item.ai_tool ? ` · ${item.ai_tool}` : ''}</p>
                    <p><span className="text-gray-500">SourceAudio track:</span> {item.sourceaudio_track_id || 'Pending'}</p>
                    <p><span className="text-gray-500">Claim IDs:</span> {formatClaimIds(item.sourceaudio_claim_ids) || 'Not synced yet'}</p>
                    <p><span className="text-gray-500">Import job:</span> {item.sourceaudio_import_job_id || 'Pending'}</p>
                  </div>
                  <div className="mt-4 rounded-lg border border-white/10 bg-black/20 p-3">
                    <div className="mb-3">
                      <Label className="text-gray-300">SourceAudio Track ID</Label>
                      <Input
                        value={sourceAudioById[item.id] || item.sourceaudio_track_id || ''}
                        onChange={(event) => setSourceAudioById((current) => ({ ...current, [item.id]: event.target.value }))}
                        placeholder="Published track id, like 65116930"
                        className="mt-1 bg-surface-elevated border-white/10 text-white"
                      />
                    </div>
                    <Label className="text-gray-300">Actual Claim IDs</Label>
                    <div className="mt-2 flex gap-2">
                      <Input
                        value={sourceAudioClaimsById[item.id] || formatClaimIds(item.sourceaudio_claim_ids)}
                        onChange={(event) => setSourceAudioClaimsById((current) => ({ ...current, [item.id]: event.target.value }))}
                        placeholder="Comma separated claim IDs"
                        className="bg-surface-elevated border-white/10 text-white"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => syncCaseClaims(item)}
                        disabled={claimSyncWorkingId === item.id}
                        className="shrink-0 border-white/10 text-gray-200 hover:bg-white/10"
                      >
                        {claimSyncWorkingId === item.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
                        Grab Claims
                      </Button>
                    </div>
                    <p className="mt-2 text-xs text-gray-500">This searches SourceAudio by the published Track ID, like 65116930. If this record only has an import/upload ID, paste the real claim IDs here.</p>
                    {item.sourceaudio_claim_sync_error && (
                      <p className="mt-2 text-xs text-amber-200">{item.sourceaudio_claim_sync_error}</p>
                    )}
                  </div>
                  {Array.isArray(item.sourceaudio_import_uploads) && item.sourceaudio_import_uploads.length > 0 && (
                    <div className="mt-4 rounded-lg border border-white/10 bg-black/20 p-3">
                      <p className="mb-2 text-xs uppercase tracking-[0.2em] text-gray-500">Uploads</p>
                      <div className="space-y-2">
                        {item.sourceaudio_import_uploads.map((upload) => (
                          <div key={`${item.id}-${upload.track_number || ''}-${upload.upload_id || upload.track_title}`} className="rounded-md border border-white/5 bg-surface-elevated px-3 py-2 text-sm">
                            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                              <span className="text-gray-200">{upload.track_title || `Track ${upload.track_number || ''}`}</span>
                              <span className="text-xs text-gray-500">Upload ID {upload.upload_id || 'pending'}</span>
                            </div>
                            {upload.upload_warning && (
                              <p className="mt-2 text-xs text-amber-200">SourceAudio note: {upload.upload_warning}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {item.sourceaudio_import_job_status && (
                    <p className="mt-4 rounded-lg border border-white/10 bg-black/20 p-3 text-sm text-gray-300">
                      Job status: {Object.entries(item.sourceaudio_import_job_status).map(([key, value]) => `${key}: ${value}`).join(' · ')}
                    </p>
                  )}
                  {getSourceAudioQueueSummary(item) && (
                    <p className="mt-4 rounded-lg border border-white/10 bg-black/20 p-3 text-sm text-gray-300">
                      SourceAudio queue: {getSourceAudioQueueSummary(item)}
                    </p>
                  )}
                  {item.sourceaudio_import_publish_error && (
                    <p className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
                      SourceAudio publish status: {item.sourceaudio_import_publish_error}
                    </p>
                  )}
	                  <ContentIdArtworkPreview item={item} />
	                  <ContentIdAudioPreview item={item} />
	                  <AcrCloudSummary item={item} />
	                  <Button
	                    onClick={() => rescanContentIdCase(item)}
	                    disabled={rescanningId === item.id || ['queued', 'scanning'].includes(String(item.content_id_acrcloud_status || '').toLowerCase())}
	                    variant="outline"
	                    className="mt-4 mr-2 border-sky-400/30 text-sky-200 hover:bg-sky-500/10"
	                  >
	                    {rescanningId === item.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
	                    Rescan
	                  </Button>
	                  <Button
	                    onClick={() => deleteContentIdCase(item)}
	                    disabled={deletingId === item.id}
	                    variant="outline"
	                    className="mt-4 border-red-500/30 text-red-300 hover:bg-red-500/10"
	                  >
	                    {deletingId === item.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
	                    Delete
	                  </Button>
	                </div>
	              ))}
            </div>
          </div>
        )}

        {auditLog.length > 0 && (
          <div className="mt-8 rounded-xl border border-white/10 bg-surface p-5">
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Content ID Activity Log</p>
                <h2 className="mt-1 font-unbounded text-lg text-white">Search Admin Review Actions</h2>
              </div>
              <div className="relative w-full sm:w-80">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
                <Input
                  value={logSearch}
                  onChange={(event) => setLogSearch(event.target.value)}
                  placeholder="Search logs..."
                  className="bg-surface-elevated border-white/10 pl-10 text-white"
                />
              </div>
            </div>
            <div className="space-y-3">
              {filteredAuditLog.slice(0, 30).map((log) => (
                <div key={log.id} className="rounded-lg border border-white/5 bg-black/20 p-3">
                  <p className="text-sm text-white">{log.log_line || log.subject}</p>
                  <p className="mt-1 text-xs text-gray-500">{formatDate(log.occurred_at || log.created_at)}</p>
                </div>
              ))}
              {filteredAuditLog.length === 0 && (
                <p className="rounded-lg border border-white/5 bg-black/20 p-4 text-sm text-gray-400">No logs match that search.</p>
              )}
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
