import { useEffect, useMemo, useState } from 'react';
import { Layout } from '../components/Layout';
import { toolsAPI, releasesAPI } from '../lib/api';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select';
import { Checkbox } from '../components/ui/checkbox';
import { useAuth } from '../contexts/AuthContext';
import { CheckCircle2, ExternalLink, Loader2, Mail, RefreshCw, Search, ShieldCheck, Trash2, UploadCloud, Youtube } from 'lucide-react';
import ManualReviewNotice from '../components/ManualReviewNotice';
import { isManualReviewActive } from '../lib/manualReview';

const activeContentIdStatuses = ['CLEARING', 'CONTENT_ID_ACCEPTED', 'SOURCEAUDIO_SUBMITTED'];
const approvedContentIdStatuses = ['CONTENT_ID_ACCEPTED', 'SOURCEAUDIO_SUBMITTED'];

const getContentIdStatusLabel = (status) => ({
  CLEARING: 'Application pending',
  CONTENT_ID_ACCEPTED: 'Dashboard unlocked',
  SOURCEAUDIO_SUBMITTED: 'Submitted',
  REJECTED: 'Rejected',
}[status] || status || 'Pending');

const getContentIdStatusClass = (status) => ({
  CLEARING: 'border-amber-400/30 bg-amber-400/10 text-amber-200',
  CONTENT_ID_ACCEPTED: 'border-sky-400/30 bg-sky-400/10 text-sky-200',
  SOURCEAUDIO_SUBMITTED: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200',
  REJECTED: 'border-red-400/30 bg-red-400/10 text-red-200',
}[status] || 'border-white/10 bg-white/5 text-gray-300');

const contentIdStages = [
  { key: 'submitted', label: 'Submitted' },
  { key: 'audio_scanned', label: 'Audio Scanned' },
  { key: 'admin_review', label: 'Review' },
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
    <div className="mt-3 grid gap-2 sm:grid-cols-4">
      {contentIdStages.map((stage) => {
        const state = getContentIdStageState(item, stage.key);
        const stateClass = state === 'done'
          ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200'
          : state === 'current'
            ? 'border-amber-400/30 bg-amber-500/10 text-amber-200'
            : 'border-white/10 bg-white/5 text-gray-500';
        return (
          <div key={stage.key} className={`rounded-lg border px-2 py-2 text-xs ${stateClass}`}>
            {stage.label}
          </div>
        );
      })}
    </div>
  );
}

function normalizeTrackTitle(value) {
  return String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function normalizeArtistKey(value) {
  return String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function getReleaseArtistName(release) {
  const explicitName = String(release?.assigned_artist_name || release?.artist_name || '').trim();
  if (explicitName) return explicitName;

  const artistFields = [release?.primary_artists_full, release?.primary_artists, release?.artists_full, release?.artists];
  for (const field of artistFields) {
    if (!Array.isArray(field)) continue;
    const names = field
      .map((artist) => (typeof artist === 'string' ? artist : artist?.name))
      .map((name) => String(name || '').trim())
      .filter(Boolean);
    if (names.length) return names.join(', ');
  }

  return 'Unknown Artist';
}

function getReleaseArtistNames(release) {
  const assignedName = String(release?.assigned_artist_name || release?.artist_name || '').trim();
  if (assignedName) return [assignedName];

  const artistFields = [release?.primary_artists_full, release?.primary_artists, release?.artists_full, release?.artists];
  const names = [];
  artistFields.forEach((field) => {
    if (!Array.isArray(field)) return;
    field.forEach((artist) => {
      const name = String((typeof artist === 'string' ? artist : artist?.name) || '').trim();
      if (name && !names.some((existing) => normalizeArtistKey(existing) === normalizeArtistKey(name))) {
        names.push(name);
      }
    });
  });

  return names.length ? names : [getReleaseArtistName(release)];
}

function youtubeVideoUrl(videoId) {
  const id = String(videoId || '').trim();
  return id ? `https://www.youtube.com/watch?v=${encodeURIComponent(id)}` : '';
}

function youtubeChannelUrl(channelId) {
  const id = String(channelId || '').trim();
  return id ? `https://www.youtube.com/channel/${encodeURIComponent(id)}` : '';
}

function sourceAudioErrorMessage(error) {
  if (!error) return '';
  if (typeof error === 'string') return error;
  return error.error || error.msg || error.reason || 'SourceAudio returned an error.';
}

function ReleaseResultSummary({ result }) {
  if (!result) return null;
  const rows = Array.isArray(result) ? result : [];
  return (
    <div className="rounded-lg border border-white/10 bg-black/20 p-4">
      {rows.length === 0 ? (
        <p className="rounded-md border border-white/5 bg-surface px-3 py-2 text-sm text-gray-400">No unreleased claims were found.</p>
      ) : (
        <div className="space-y-3">
          {rows.map((row) => (
            <div key={`${row.type || 'claim'}-${row.id || row.error?.error}`} className="rounded-md border border-white/5 bg-surface px-3 py-2">
              <div className="flex items-center justify-between gap-3">
                <p className="break-all text-sm text-white">{row.type || 'claim'}: {row.id || 'N/A'}</p>
                <span className={`rounded-full border px-2 py-0.5 text-xs ${row.success ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200' : 'border-red-400/30 bg-red-400/10 text-red-200'}`}>
                  {row.success ? 'Released' : 'Failed'}
                </span>
              </div>
              <p className="mt-1 text-xs text-gray-500">{row.claim_total ?? 0} claim{row.claim_total === 1 ? '' : 's'} matched</p>
              {Array.isArray(row.released_videos) && row.released_videos.length > 0 && (
                <div className="mt-3 space-y-2">
                  {row.released_videos.map((video) => (
                    <div key={video.video_id || video.claim_id} className="rounded-md border border-emerald-400/15 bg-emerald-500/10 px-3 py-2">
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
                      {video.error && <p className="mt-2 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">{sourceAudioErrorMessage(video.error)}</p>}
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
                      {claim.error && <p className="mt-2 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">{sourceAudioErrorMessage(claim.error)}</p>}
                    </div>
                  ))}
                </div>
              )}
              {row.error && <p className="mt-2 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">{sourceAudioErrorMessage(row.error)}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function AcrCloudSummary({ item }) {
  const status = item?.content_id_acrcloud_status;
  if (!status) return null;
  const matches = Array.isArray(item.content_id_acrcloud_matches) ? item.content_id_acrcloud_matches : [];
  const statusClass = status === 'matched'
    ? 'border-amber-400/30 bg-amber-400/10 text-amber-200'
    : status === 'passed'
      ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'
      : status === 'scanning'
        ? 'border-sky-400/30 bg-sky-400/10 text-sky-200'
        : 'border-white/10 bg-white/5 text-gray-300';

  return (
    <div className="mt-3 rounded-lg border border-white/10 bg-black/20 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs uppercase tracking-[0.2em] text-gray-500">ACRCloud Scan</p>
        <span className={`rounded-full border px-2.5 py-1 text-xs ${statusClass}`}>
          {status === 'matched' ? 'Detected' : status === 'passed' ? 'No match' : status}
        </span>
      </div>
      {item.content_id_acrcloud_reason && (
        <p className="text-xs text-gray-400">{item.content_id_acrcloud_reason}</p>
      )}
      {matches.length > 0 && (
        <div className="mt-2 space-y-2">
          {matches.slice(0, 3).map((match, index) => (
            <div key={`${match.id || match.title || 'match'}-${index}`} className="rounded-md border border-white/5 bg-surface-elevated px-3 py-2">
              <p className="text-sm font-medium text-white">{match.title || 'Unknown song'}</p>
              <p className="text-xs text-gray-400">
                {match.artist_text || 'Unknown artist'}{match.release_title ? ` · ${match.release_title}` : ''} · {Math.round((Number(match.score) || 0) * 100)}%
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function ContentIDDashboard() {
  const { user } = useAuth();
  const isViewer = user?.role === 'viewer';
  const manualReviewLocked = isManualReviewActive(user);
  const [releases, setReleases] = useState([]);
  const [applications, setApplications] = useState([]);
  const [libraryIsrcs, setLibraryIsrcs] = useState([]);
  const [libraryTrackTitles, setLibraryTrackTitles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [selectedApplicationId, setSelectedApplicationId] = useState('');
  const [claimFilters, setClaimFilters] = useState({ claim_id: '', video_id: '', channel_id: '', track_id: '' });
  const [claimsResult, setClaimsResult] = useState(null);
  const [releaseType, setReleaseType] = useState('claim');
  const [releaseId, setReleaseId] = useState('');
  const [releaseResult, setReleaseResult] = useState(null);
  const [dashboardWorking, setDashboardWorking] = useState(false);
  const [deletingId, setDeletingId] = useState('');
  const [rescanningId, setRescanningId] = useState('');
  const [form, setForm] = useState({
    entry_mode: 'catalog',
    submission_scope: 'track',
    artist_key: '',
    release_id: '',
    track_number: '',
    rights_owner_name: user?.legal_name || user?.name || '',
    rights_owner_email: user?.email || '',
    notes: '',
    audio_source: 'existing',
    file: null,
    artwork_file: null,
    song_title: '',
    artist_name: '',
    featured_artist: '',
    album_title: '',
    isrc: '',
    release_date: '',
    record_label: '',
    rights_attestation: false,
    content_id_terms_accepted: false,
    ai_usage: 'none',
    ai_tool: '',
    ai_plan: 'none',
    ai_paid_plan_active_at_creation: false,
    ai_generated_vocals: false,
    ai_generated_instrumental: false,
    lyrics_origin: 'unknown',
    ai_rights_attestation: false,
  });
  const [submitting, setSubmitting] = useState(false);

  const loadContentId = async () => {
    setLoading(true);
    setError('');
    try {
      const [{ data: releaseData }, { data: contentIdData }] = await Promise.all([
        releasesAPI.getAll(undefined, true, 5000),
        toolsAPI.getContentIdApplications(),
      ]);
      setReleases(Array.isArray(releaseData) ? releaseData : []);
      setApplications(Array.isArray(contentIdData?.items) ? contentIdData.items : []);
      setLibraryIsrcs(Array.isArray(contentIdData?.active_isrcs) ? contentIdData.active_isrcs : []);
      setLibraryTrackTitles(Array.isArray(contentIdData?.active_track_titles) ? contentIdData.active_track_titles : []);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not load Content ID dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadContentId();
  }, []);

  useEffect(() => {
    setForm((current) => ({
      ...current,
      rights_owner_name: current.rights_owner_name || user?.legal_name || user?.name || '',
      rights_owner_email: current.rights_owner_email || user?.email || '',
    }));
  }, [user]);

  const releaseOptions = useMemo(() => releases.filter((release) => release.status !== 'deleted'), [releases]);
  const approvedApplications = useMemo(
    () => applications.filter((item) => approvedContentIdStatuses.includes(item.status)),
    [applications],
  );
  const pendingApplications = useMemo(
    () => applications.filter((item) => !approvedContentIdStatuses.includes(item.status) && item.status !== 'REJECTED'),
    [applications],
  );
  const visibleApplications = useMemo(
    () => applications.filter((item) => item.status !== 'REJECTED'),
    [applications],
  );
  const activeTrackKeys = useMemo(
    () => new Set(applications
      .filter((item) => activeContentIdStatuses.includes(item.status))
      .map((item) => `${item.release_id}:${item.content_id_track_number || 1}`)
      .filter(Boolean)),
    [applications],
  );
  const activeIsrcs = useMemo(
    () => new Set([
      ...applications
        .filter((item) => activeContentIdStatuses.includes(item.status))
        .map((item) => String(item.content_id_track_isrc || '').trim().toUpperCase())
        .filter(Boolean),
      ...libraryIsrcs.map((isrc) => String(isrc || '').trim().toUpperCase()).filter(Boolean),
    ]),
    [applications, libraryIsrcs],
  );
  const activeTrackTitles = useMemo(
    () => new Set([
      ...applications
        .filter((item) => activeContentIdStatuses.includes(item.status))
        .map((item) => normalizeTrackTitle(item.content_id_track_title || item.release_title || item.release?.title))
        .filter(Boolean),
      ...libraryTrackTitles.map(normalizeTrackTitle).filter(Boolean),
    ]),
    [applications, libraryTrackTitles],
  );
  const songOptions = useMemo(
    () => releaseOptions.flatMap((release) => {
      const artistNames = getReleaseArtistNames(release);
      const tracks = Array.isArray(release.tracks) && release.tracks.length
        ? release.tracks
        : [{ track_number: 1, title: release.title, isrc: release.isrc }];
      return artistNames.flatMap((artistName) => {
        const artistKey = normalizeArtistKey(artistName);
        return tracks.map((track) => {
          const trackNumber = track.track_number || 1;
          const isrc = String(track.isrc || release.isrc || '').trim().toUpperCase();
          const title = track.title || release.title || 'Untitled Track';
          return {
            artist_name: artistName,
            artist_key: artistKey,
            release_id: release.id,
            release_title: release.title,
            track_number: trackNumber,
            title,
            normalized_title: normalizeTrackTitle(title),
            isrc,
            value: `${release.id}:${trackNumber}`,
          };
        });
      })
        .filter((track) => !activeTrackKeys.has(`${track.release_id}:${track.track_number}`))
        .filter((track) => !track.isrc || !activeIsrcs.has(track.isrc))
        .filter((track) => !track.normalized_title || !activeTrackTitles.has(track.normalized_title));
    }),
    [activeIsrcs, activeTrackKeys, activeTrackTitles, releaseOptions],
  );
  const artistOptions = useMemo(() => {
    const artists = new Map();
    songOptions.forEach((song) => {
      if (!artists.has(song.artist_key)) {
        artists.set(song.artist_key, {
          key: song.artist_key,
          name: song.artist_name || 'Unknown Artist',
          count: 0,
        });
      }
      artists.get(song.artist_key).count += 1;
    });
    return Array.from(artists.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [songOptions]);
  const filteredSongOptions = useMemo(
    () => (form.artist_key ? songOptions.filter((song) => song.artist_key === form.artist_key) : []),
    [form.artist_key, songOptions],
  );
  const albumOptions = useMemo(() => {
    if (!form.artist_key) return [];
    return releaseOptions.flatMap((release) => {
      const tracks = Array.isArray(release.tracks) ? release.tracks.filter(Boolean) : [];
      if (tracks.length < 2) return [];
      const artistKeys = getReleaseArtistNames(release).map(normalizeArtistKey);
      if (!artistKeys.includes(form.artist_key)) return [];
      const availableTracks = songOptions.filter((song) => song.release_id === release.id && song.artist_key === form.artist_key);
      if (availableTracks.length !== tracks.length) return [];
      return [{
        release_id: release.id,
        title: release.title || 'Untitled Album',
        track_count: tracks.length,
      }];
    });
  }, [form.artist_key, releaseOptions, songOptions]);
  const selectedAlbumOption = useMemo(
    () => albumOptions.find((album) => album.release_id === form.release_id) || null,
    [albumOptions, form.release_id],
  );
  const selectedSongValue = form.release_id ? `${form.release_id}:${form.track_number || 1}` : '';
  const selectedSongOption = useMemo(
    () => filteredSongOptions.find((song) => song.value === selectedSongValue) || songOptions.find((song) => song.value === selectedSongValue) || null,
    [filteredSongOptions, selectedSongValue, songOptions],
  );
  const selectedApplication = useMemo(
    () => approvedApplications.find((item) => item.id === selectedApplicationId) || approvedApplications[0] || null,
    [approvedApplications, selectedApplicationId],
  );
  const hasDashboardAccess = approvedApplications.length > 0;
  const aiDisclosureComplete = form.ai_usage === 'none'
    || (
      form.ai_tool.trim()
      && !['none', 'unknown', 'suno_free_basic', 'other_free'].includes(form.ai_plan)
      && form.ai_paid_plan_active_at_creation
      && form.ai_rights_attestation
    );
  const standaloneMetadataComplete = Boolean(
    form.song_title.trim()
    && form.artist_name.trim()
    && form.album_title.trim()
    && form.isrc.replace(/[^a-z0-9]/gi, '').length === 12
    && form.release_date
    && form.record_label.trim()
    && form.file
    && form.artwork_file
  );
  const canSubmitApplication = Boolean(!manualReviewLocked
    && !submitting
    && (form.entry_mode === 'standalone'
      ? standaloneMetadataComplete
      : form.artist_key
        && form.release_id
        && (form.submission_scope === 'album' ? selectedAlbumOption : filteredSongOptions.length > 0))
    && form.rights_owner_name.trim()
    && form.rights_attestation
    && form.content_id_terms_accepted
    && aiDisclosureComplete
    && (form.entry_mode === 'standalone' || form.submission_scope === 'album' || form.audio_source !== 'upload' || form.file));

  useEffect(() => {
    if (!approvedApplications.length) return;
    if (!selectedApplicationId || !approvedApplications.some((item) => item.id === selectedApplicationId)) {
      setSelectedApplicationId(approvedApplications[0].id);
    }
  }, [approvedApplications, selectedApplicationId]);

  const submitApplication = async () => {
    if (manualReviewLocked) {
      setError('Your account is under review. Content ID changes are locked for now.');
      return;
    }
    if (form.entry_mode === 'catalog' && !form.release_id) return;
    if (!form.rights_owner_name.trim() || !form.rights_attestation || !form.content_id_terms_accepted) return;
    if (form.entry_mode === 'standalone' && !standaloneMetadataComplete) return;
    if (form.entry_mode === 'catalog' && form.submission_scope === 'track' && form.audio_source === 'upload' && !form.file) return;
    if (form.ai_usage !== 'none') {
      if (!form.ai_tool.trim() || ['none', 'unknown', 'suno_free_basic', 'other_free'].includes(form.ai_plan) || !form.ai_paid_plan_active_at_creation || !form.ai_rights_attestation) return;
    }
    setSubmitting(true);
    setSuccess('');
    setError('');
    try {
      if (form.entry_mode === 'standalone') {
        const payload = new FormData();
        ['song_title', 'artist_name', 'featured_artist', 'album_title', 'isrc', 'release_date', 'record_label'].forEach((key) => payload.append(key, form[key] || ''));
        payload.append('rights_owner_name', form.rights_owner_name.trim());
        payload.append('rights_owner_email', form.rights_owner_email.trim() || '');
        payload.append('rights_attestation', String(form.rights_attestation));
        payload.append('content_id_terms_accepted', String(form.content_id_terms_accepted));
        payload.append('ai_usage', form.ai_usage);
        payload.append('ai_tool', form.ai_tool.trim());
        payload.append('ai_plan', form.ai_plan);
        payload.append('ai_paid_plan_active_at_creation', String(form.ai_paid_plan_active_at_creation));
        payload.append('ai_generated_vocals', String(form.ai_generated_vocals));
        payload.append('ai_generated_instrumental', String(form.ai_generated_instrumental));
        payload.append('lyrics_origin', form.lyrics_origin);
        payload.append('ai_rights_attestation', String(form.ai_rights_attestation));
        payload.append('notes', form.notes.trim() || '');
        payload.append('audio_file', form.file);
        payload.append('artwork_file', form.artwork_file);
        const { data } = await toolsAPI.createStandaloneContentIdApplication(payload);
        setSuccess(data?.message || 'Song uploaded to the Content ID acceptance queue.');
      } else if (form.submission_scope === 'album') {
        const { data } = await toolsAPI.createContentIdAlbumApplication({
          release_id: form.release_id,
          rights_owner_name: form.rights_owner_name.trim(),
          rights_owner_email: form.rights_owner_email.trim() || undefined,
          rights_attestation: form.rights_attestation,
          content_id_terms_accepted: form.content_id_terms_accepted,
          ai_usage: form.ai_usage,
          ai_tool: form.ai_tool.trim() || undefined,
          ai_plan: form.ai_plan,
          ai_paid_plan_active_at_creation: form.ai_paid_plan_active_at_creation,
          ai_generated_vocals: form.ai_generated_vocals,
          ai_generated_instrumental: form.ai_generated_instrumental,
          lyrics_origin: form.lyrics_origin,
          ai_rights_attestation: form.ai_rights_attestation,
          notes: form.notes.trim() || undefined,
        });
        setSuccess(data?.message || 'Entire album submitted to the Content ID acceptance queue.');
      } else if (form.audio_source === 'upload') {
        const payload = new FormData();
        payload.append('release_id', form.release_id);
        payload.append('track_number', form.track_number || '1');
        payload.append('rights_owner_name', form.rights_owner_name.trim());
        payload.append('rights_owner_email', form.rights_owner_email.trim() || '');
        payload.append('rights_attestation', String(form.rights_attestation));
        payload.append('content_id_terms_accepted', String(form.content_id_terms_accepted));
        payload.append('ai_usage', form.ai_usage);
        payload.append('ai_tool', form.ai_tool.trim());
        payload.append('ai_plan', form.ai_plan);
        payload.append('ai_paid_plan_active_at_creation', String(form.ai_paid_plan_active_at_creation));
        payload.append('ai_generated_vocals', String(form.ai_generated_vocals));
        payload.append('ai_generated_instrumental', String(form.ai_generated_instrumental));
        payload.append('lyrics_origin', form.lyrics_origin);
        payload.append('ai_rights_attestation', String(form.ai_rights_attestation));
        payload.append('notes', form.notes.trim() || '');
        payload.append('audio_source', 'upload');
        payload.append('file', form.file);
        await toolsAPI.createContentIdApplicationWithAudio(payload);
      } else {
        await toolsAPI.createContentIdApplication({
          release_id: form.release_id,
          track_number: Number(form.track_number || 1),
          rights_owner_name: form.rights_owner_name.trim(),
          rights_owner_email: form.rights_owner_email.trim() || undefined,
          rights_attestation: form.rights_attestation,
          content_id_terms_accepted: form.content_id_terms_accepted,
          ai_usage: form.ai_usage,
          ai_tool: form.ai_tool.trim() || undefined,
          ai_plan: form.ai_plan,
          ai_paid_plan_active_at_creation: form.ai_paid_plan_active_at_creation,
          ai_generated_vocals: form.ai_generated_vocals,
          ai_generated_instrumental: form.ai_generated_instrumental,
          lyrics_origin: form.lyrics_origin,
          ai_rights_attestation: form.ai_rights_attestation,
          notes: form.notes.trim() || undefined,
          audio_source: 'existing',
        });
      }
      if (form.entry_mode === 'catalog' && form.submission_scope !== 'album') {
        setSuccess('Content ID application submitted to the acceptance queue.');
      }
      setForm((current) => ({
        ...current,
        submission_scope: 'track',
        artist_key: '',
        release_id: '',
        track_number: '',
        notes: '',
        audio_source: 'existing',
        file: null,
        artwork_file: null,
        song_title: '',
        artist_name: '',
        featured_artist: '',
        album_title: '',
        isrc: '',
        release_date: '',
        record_label: '',
        rights_attestation: false,
        content_id_terms_accepted: false,
        ai_usage: 'none',
        ai_tool: '',
        ai_plan: 'none',
        ai_paid_plan_active_at_creation: false,
        ai_generated_vocals: false,
        ai_generated_instrumental: false,
        lyrics_origin: 'unknown',
        ai_rights_attestation: false,
      }));
      await loadContentId();
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not submit Content ID application.');
    } finally {
      setSubmitting(false);
    }
  };

  const queryClaims = async () => {
    if (!selectedApplication) return;
    setDashboardWorking(true);
    setClaimsResult(null);
    try {
      const payload = { application_id: selectedApplication.id, show: 100 };
      Object.entries(claimFilters).forEach(([key, value]) => {
        const trimmed = String(value || '').trim();
        if (trimmed) payload[key] = key === 'track_id' ? Number(trimmed) : trimmed;
      });
      if (Number.isNaN(payload.track_id)) {
        setClaimsResult({ error: 'Track ID must be a number.' });
        return;
      }
      const { data } = await toolsAPI.queryContentIdClaims(payload);
      setClaimsResult(data);
    } catch (err) {
      setClaimsResult({ error: err.response?.data?.detail || 'Could not load claims.' });
    } finally {
      setDashboardWorking(false);
    }
  };

  const queryClaimsForApplication = async (item) => {
    if (!item) return;
    const trackId = Number(String(item.sourceaudio_track_id || '').trim());
    setSelectedApplicationId(item.id);
    setClaimFilters({ claim_id: '', video_id: '', channel_id: '', track_id: String(item.sourceaudio_track_id || '') });
    setClaimsResult(null);
    if (!trackId || Number.isNaN(trackId)) {
      setClaimsResult({ error: 'No published SourceAudio Track ID is saved for this song yet.' });
      return;
    }
    setDashboardWorking(true);
    try {
      const { data } = await toolsAPI.queryContentIdClaims({
        application_id: item.id,
        track_id: trackId,
        show: 100,
      });
      setClaimsResult(data);
    } catch (err) {
      setClaimsResult({ error: err.response?.data?.detail || 'Could not load claims.' });
    } finally {
      setDashboardWorking(false);
    }
  };

  const releaseClaim = async () => {
    if (manualReviewLocked) {
      setReleaseResult([{ success: 0, error: { error: 'Your account is under review. Claim releases are locked for now.' } }]);
      return;
    }
    if (!selectedApplication || !releaseId.trim()) return;
    setDashboardWorking(true);
    setReleaseResult(null);
    try {
      const targetId = releaseType === 'track' ? Number(releaseId) : releaseId.trim();
      if (Number.isNaN(targetId)) {
        setReleaseResult([{ success: 0, error: { error: 'Track ID must be a number.' } }]);
        return;
      }
      const { data } = await toolsAPI.releaseContentIdClaim({
        application_id: selectedApplication.id,
        type: releaseType,
        id: targetId,
      });
      setReleaseResult(data);
      setReleaseId('');
    } catch (err) {
      setReleaseResult([{ success: 0, error: { error: err.response?.data?.detail || 'Could not release claim.' } }]);
    } finally {
      setDashboardWorking(false);
    }
  };

  const rescanApplication = async (item) => {
    if (manualReviewLocked) {
      setError('Your account is under review. Content ID changes are locked for now.');
      return;
    }
    if (!item?.id || ['queued', 'scanning'].includes(String(item.content_id_acrcloud_status || '').toLowerCase())) return;
    setRescanningId(item.id);
    setError('');
    setSuccess('');
    try {
      const { data } = await toolsAPI.rescanContentIdApplication(item.id);
      setSuccess(data?.message || 'Content ID rescan queued.');
      await loadContentId();
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not rescan the Content ID song.');
    } finally {
      setRescanningId('');
    }
  };

  const deleteApplication = async (item) => {
    if (manualReviewLocked) {
      setError('Your account is under review. Content ID changes are locked for now.');
      return;
    }
    const title = item.content_id_track_title || item.release_title || item.release?.title || 'this Content ID song';
    if (!window.confirm(`Delete "${title}" from your Content ID dashboard? This removes the local Content ID record, but it does not remove anything already processed inside SourceAudio.`)) return;
    setDeletingId(item.id);
    setError('');
    setSuccess('');
    try {
      await toolsAPI.deleteContentIdApplication(item.id);
      setSuccess('Content ID song deleted.');
      if (selectedApplicationId === item.id) {
        setSelectedApplicationId('');
      }
      await loadContentId();
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not delete the Content ID song.');
    } finally {
      setDeletingId('');
    }
  };

  if (isViewer) {
    return (
      <Layout>
        <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-lg rounded-xl border border-white/10 bg-surface p-8 text-center">
            <h1 className="mb-3 font-unbounded text-2xl text-white">Read-Only Access</h1>
            <p className="text-gray-400">Viewer accounts cannot submit or manage Content ID applications.</p>
          </div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.25em] text-[#66a8ff]">Content ID</p>
            <h1 className="mt-2 font-unbounded text-2xl font-bold text-white sm:text-3xl">
              {hasDashboardAccess ? 'Content ID Dashboard' : 'Content ID Application'}
            </h1>
            <p className="mt-2 max-w-3xl text-sm text-gray-400">
              {hasDashboardAccess
                ? 'Manage approved Content ID songs, look up claims, release claims, and submit more releases for review.'
                : 'Apply to unlock the Content ID dashboard. You must own 100% of the rights before submitting.'}
            </p>
          </div>
          <div className="rounded-lg border border-white/10 bg-surface px-4 py-3 text-sm text-gray-300">
            {approvedApplications.length} approved · {pendingApplications.length} pending
          </div>
        </div>

        {manualReviewLocked && <ManualReviewNotice user={user} className="mb-6" />}

        {loading ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="h-8 w-8 animate-spin text-[#66a8ff]" />
          </div>
        ) : (
          <div className="space-y-8">
            {error && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                {error}
              </div>
            )}
            {success && (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
                {success}
              </div>
            )}

            {hasDashboardAccess && (
              <section className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-5">
                <div className="mb-4 flex items-center gap-3">
                  <CheckCircle2 className="h-5 w-5 text-emerald-300" />
                  <div>
                    <h2 className="font-unbounded text-base text-white">Dashboard Access Active</h2>
                    <p className="text-sm text-gray-300">Approved songs can look up and release SourceAudio Content ID claims.</p>
                  </div>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  {approvedApplications.map((item) => (
                    <div key={item.id} className="rounded-lg border border-white/10 bg-black/20 p-4">
                      <div className="mb-3 flex flex-wrap items-center gap-2">
                        <span className={`rounded-full border px-3 py-1 text-xs ${getContentIdStatusClass(item.status)}`}>
                          {getContentIdStatusLabel(item.status)}
                        </span>
                        {item.content_id_album_batch_id && (
                          <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-gray-300">
                            Album · {item.content_id_album_track_count || '?'} tracks
                          </span>
                        )}
                        {item.sourceaudio_track_id && (
                          <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-gray-300">
                            Track {item.sourceaudio_track_id}
                          </span>
                        )}
                        {item.sourceaudio_import_job_id && (
                          <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-gray-300">
                            Job {item.sourceaudio_import_job_id}
                          </span>
                        )}
                        {Array.isArray(item.sourceaudio_claim_ids) && item.sourceaudio_claim_ids.length > 0 && (
                          <span className="rounded-full border border-emerald-400/20 bg-emerald-500/10 px-3 py-1 text-xs text-emerald-200">
                            Claim {item.sourceaudio_claim_ids[0]}
                          </span>
                        )}
                      </div>
                      <p className="font-medium text-white">{item.content_id_track_title || item.release_title || item.release?.title || 'Untitled track'}</p>
                      <p className="mt-1 text-sm text-gray-400">Rights owner: {item.rights_owner_name || 'N/A'}</p>
                      <ContentIdStages item={item} />
                      <p className="mt-1 text-xs text-gray-500">
                        Audio: {item.content_id_audio_source === 'upload' ? item.content_id_audio_original_filename || 'Uploaded for Content ID' : 'Using release audio'}
                      </p>
                      {Array.isArray(item.sourceaudio_import_uploads) && item.sourceaudio_import_uploads.length > 0 && (
                        <p className="mt-1 text-sm text-gray-400">
                          {item.sourceaudio_import_uploads.length} track{item.sourceaudio_import_uploads.length === 1 ? '' : 's'} submitted for review
                        </p>
                      )}
                      <AcrCloudSummary item={item} />
	                      <p className="mt-1 text-xs text-gray-500">Submitted {item.created_at ? new Date(item.created_at).toLocaleDateString() : 'recently'}</p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => queryClaimsForApplication(item)}
                          disabled={dashboardWorking || !item.sourceaudio_track_id}
                          className="border-white/10 text-gray-200 hover:bg-white/10"
                        >
                          {dashboardWorking && selectedApplicationId === item.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
                          Grab Claims
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => rescanApplication(item)}
                          disabled={manualReviewLocked || rescanningId === item.id || ['queued', 'scanning'].includes(String(item.content_id_acrcloud_status || '').toLowerCase())}
                          className="border-sky-400/30 text-sky-200 hover:bg-sky-500/10"
                        >
                          {rescanningId === item.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                          Rescan
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => deleteApplication(item)}
                          disabled={manualReviewLocked || deletingId === item.id}
                          className="border-red-500/30 text-red-300 hover:bg-red-500/10"
                        >
                          {deletingId === item.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
                          Delete Song
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {pendingApplications.length > 0 && (
              <section className="rounded-xl border border-amber-500/20 bg-amber-500/10 p-5">
                <p className="text-xs uppercase tracking-[0.2em] text-amber-200">Waiting For Review</p>
                <div className="mt-3 space-y-2">
                  {pendingApplications.map((item) => (
                    <div key={item.id} className="flex flex-col gap-2 rounded-lg border border-white/10 bg-black/20 p-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-medium text-white">{item.content_id_track_title || item.release_title || item.release?.title || 'Untitled track'}</p>
                          {item.content_id_album_batch_id && (
                            <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-gray-300">
                              Album · {item.content_id_album_track_count || '?'} tracks
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-gray-400">Rights owner: {item.rights_owner_name || 'N/A'}</p>
                        <ContentIdStages item={item} />
                        <AcrCloudSummary item={item} />
                      </div>
	                      <span className={`w-fit rounded-full border px-3 py-1 text-xs ${getContentIdStatusClass(item.status)}`}>
	                        {getContentIdStatusLabel(item.status)}
	                      </span>
	                      <Button
	                        type="button"
	                        size="sm"
	                        variant="outline"
	                        onClick={() => rescanApplication(item)}
	                        disabled={manualReviewLocked || rescanningId === item.id || ['queued', 'scanning'].includes(String(item.content_id_acrcloud_status || '').toLowerCase())}
	                        className="w-fit border-sky-400/30 text-sky-200 hover:bg-sky-500/10"
	                      >
	                        {rescanningId === item.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
	                        Rescan
	                      </Button>
	                      <Button
	                        type="button"
	                        size="sm"
	                        variant="outline"
	                        onClick={() => deleteApplication(item)}
	                        disabled={manualReviewLocked || deletingId === item.id}
	                        className="w-fit border-red-500/30 text-red-300 hover:bg-red-500/10"
	                      >
	                        {deletingId === item.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
	                        Delete
	                      </Button>
	                    </div>
	                  ))}
                </div>
              </section>
            )}

            {hasDashboardAccess && (
              <section className="grid gap-6 lg:grid-cols-2">
                <div className="rounded-xl border border-white/10 bg-surface p-5">
                  <h2 className="font-unbounded text-lg text-white">Claim Lookup</h2>
                  <p className="mt-1 text-sm text-gray-400">Select an approved song, then search by claim, video, channel, or published SourceAudio track ID.</p>
                  <div className="mt-4 space-y-4">
                    <div>
                      <Label className="text-gray-300">Approved Song</Label>
                      <Select value={selectedApplicationId} onValueChange={setSelectedApplicationId}>
                        <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white">
                          <SelectValue placeholder="Choose approved song" />
                        </SelectTrigger>
                        <SelectContent className="bg-surface border-white/10">
                          {approvedApplications.map((item) => (
                            <SelectItem key={item.id} value={item.id} className="text-white">{item.content_id_track_title || item.release_title || item.release?.title || 'Untitled track'}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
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
                            placeholder={key === 'track_id' ? selectedApplication?.sourceaudio_track_id || 'Published track ID' : key === 'claim_id' ? selectedApplication?.sourceaudio_claim_ids?.[0] || 'Actual claim ID' : 'Optional'}
                            className="mt-1 bg-surface-elevated border-white/10 text-white"
                          />
                        </div>
                      ))}
                    </div>
                    <Button onClick={queryClaims} disabled={dashboardWorking || !selectedApplication} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                      {dashboardWorking ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
                      Look Up Claims
                    </Button>
                    {claimsResult && (
                      <div className="rounded-lg border border-white/10 bg-black/20 p-4">
                        {claimsResult.error ? (
                          <p className="text-sm text-red-300">{sourceAudioErrorMessage(claimsResult.error) || claimsResult.error}</p>
                        ) : ((claimsResult.claim || claimsResult.claims || []).length === 0) ? (
                          <p className="text-sm text-gray-400">No claims found for that search.</p>
                        ) : (
                          <div className="space-y-2">
                            {(claimsResult.claim || claimsResult.claims || []).map((claim) => (
                              <div key={claim.claim_id || claim.video_id} className="rounded-md border border-white/5 bg-surface px-3 py-2">
                                {claim.video_id ? (
                                  <a
                                    href={youtubeVideoUrl(claim.video_id)}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex max-w-full items-center gap-1.5 text-sm font-medium text-white hover:text-[#66a8ff]"
                                  >
                                    <span className="truncate">{claim.video_title || claim.video_id}</span>
                                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                                  </a>
                                ) : (
                                  <p className="text-sm font-medium text-white">{claim.video_title || 'Untitled video'}</p>
                                )}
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
                      </div>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-surface p-5">
                  <h2 className="font-unbounded text-lg text-white">Release A Claim</h2>
                  <p className="mt-1 text-sm text-gray-400">Use the actual claim ID, video ID, channel ID, or published SourceAudio track ID to release the claim.</p>
                  <div className="mt-4 space-y-4">
                    <div>
                      <Label className="text-gray-300">Release by</Label>
                      <Select value={releaseType} onValueChange={setReleaseType}>
                        <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="bg-surface border-white/10">
                          <SelectItem value="claim" className="text-white">Claim ID</SelectItem>
                          <SelectItem value="video" className="text-white">Video ID</SelectItem>
                          <SelectItem value="channel" className="text-white">Channel ID</SelectItem>
                          <SelectItem value="track" className="text-white">Track ID</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label className="text-gray-300">ID</Label>
                      <Input
                        value={releaseId}
                        onChange={(event) => setReleaseId(event.target.value)}
                        placeholder={releaseType === 'track' ? selectedApplication?.sourceaudio_track_id || 'Published track ID' : releaseType === 'claim' ? selectedApplication?.sourceaudio_claim_ids?.[0] || 'Actual claim ID' : 'Paste ID'}
                        className="mt-1 bg-surface-elevated border-white/10 text-white"
                      />
                    </div>
                    <Button onClick={releaseClaim} disabled={manualReviewLocked || dashboardWorking || !selectedApplication || !releaseId.trim()} className="bg-emerald-600 text-white hover:bg-emerald-500">
                      {dashboardWorking ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
                      Release Claim
                    </Button>
                    <ReleaseResultSummary result={releaseResult} />
                  </div>
                </div>
              </section>
            )}

            <section className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
              <div className="rounded-xl border border-white/10 bg-surface p-5">
                <div className="mb-5 flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-white/10">
                    {hasDashboardAccess ? <UploadCloud className="h-5 w-5 text-white" /> : <Youtube className="h-5 w-5 text-white" />}
                  </div>
                  <div>
                    <h2 className="font-unbounded text-lg text-white">{hasDashboardAccess ? 'Submit Another Release' : 'Apply For Content ID'}</h2>
                    <p className="text-sm text-gray-400">Send one song or an entire album into the Content ID review flow.</p>
                  </div>
                </div>
                <div className="space-y-4">
                  <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                    <Label className="text-gray-300">Where is the song?</Label>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => setForm((current) => ({ ...current, entry_mode: 'catalog', release_id: '', track_number: '', file: null, artwork_file: null }))}
                        className={`rounded-lg border px-4 py-3 text-left text-sm transition ${form.entry_mode === 'catalog' ? 'border-[#0070f3]/50 bg-[#0070f3]/10 text-white' : 'border-white/10 bg-black/20 text-gray-300 hover:bg-white/5'}`}
                      >
                        <span className="font-medium">Already in my TRB catalog</span>
                        <span className="mt-1 block text-xs text-gray-500">Use a release and metadata you already uploaded.</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setForm((current) => ({ ...current, entry_mode: 'standalone', submission_scope: 'track', artist_key: '', release_id: '', track_number: '', audio_source: 'upload', file: null }))}
                        className={`rounded-lg border px-4 py-3 text-left text-sm transition ${form.entry_mode === 'standalone' ? 'border-[#0070f3]/50 bg-[#0070f3]/10 text-white' : 'border-white/10 bg-black/20 text-gray-300 hover:bg-white/5'}`}
                      >
                        <span className="font-medium">Upload a new song</span>
                        <span className="mt-1 block text-xs text-gray-500">No TRB release required. Add SourceAudio metadata, cover art, and audio here.</span>
                      </button>
                    </div>
                  </div>

                  {form.entry_mode === 'standalone' && (
                    <div className="space-y-4 rounded-lg border border-[#0070f3]/30 bg-[#0070f3]/5 p-4">
                      <div>
                        <h3 className="font-medium text-white">SourceAudio song details</h3>
                        <p className="mt-1 text-xs text-gray-400">All fields marked required travel with the song into the existing Content ID review queue.</p>
                      </div>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div><Label className="text-gray-300">Song Title *</Label><Input value={form.song_title} onChange={(event) => setForm((current) => ({ ...current, song_title: event.target.value }))} className="mt-1 bg-surface border-white/10 text-white" /></div>
                        <div><Label className="text-gray-300">Primary Artist *</Label><Input value={form.artist_name} onChange={(event) => setForm((current) => ({ ...current, artist_name: event.target.value }))} className="mt-1 bg-surface border-white/10 text-white" /></div>
                        <div><Label className="text-gray-300">Featured Artist</Label><Input value={form.featured_artist} onChange={(event) => setForm((current) => ({ ...current, featured_artist: event.target.value }))} placeholder="Optional" className="mt-1 bg-surface border-white/10 text-white" /></div>
                        <div><Label className="text-gray-300">Album / Single Title *</Label><Input value={form.album_title} onChange={(event) => setForm((current) => ({ ...current, album_title: event.target.value }))} className="mt-1 bg-surface border-white/10 text-white" /></div>
                        <div><Label className="text-gray-300">ISRC *</Label><Input value={form.isrc} onChange={(event) => setForm((current) => ({ ...current, isrc: event.target.value.toUpperCase() }))} placeholder="USABC2600001" maxLength={15} className="mt-1 bg-surface border-white/10 text-white" /><p className="mt-1 text-xs text-gray-500">Exactly 12 letters and numbers; hyphens are okay.</p></div>
                        <div><Label className="text-gray-300">Release Date *</Label><Input type="date" value={form.release_date} onChange={(event) => setForm((current) => ({ ...current, release_date: event.target.value }))} className="mt-1 bg-surface border-white/10 text-white" /></div>
                        <div className="sm:col-span-2"><Label className="text-gray-300">Record Label *</Label><Input value={form.record_label} onChange={(event) => setForm((current) => ({ ...current, record_label: event.target.value }))} placeholder="Your label or self-released name" className="mt-1 bg-surface border-white/10 text-white" /></div>
                        <div><Label className="text-gray-300">Cover Artwork *</Label><Input type="file" accept=".jpg,.jpeg,.png,image/jpeg,image/png" onChange={(event) => setForm((current) => ({ ...current, artwork_file: event.target.files?.[0] || null }))} className="mt-1 bg-surface border-white/10 text-white" /><p className="mt-1 text-xs text-gray-500">JPG or PNG, up to 15MB.</p></div>
                        <div><Label className="text-gray-300">Song Audio *</Label><Input type="file" accept=".wav,.mp3,.aiff,.aif,.flac,.m4a,audio/*" onChange={(event) => setForm((current) => ({ ...current, file: event.target.files?.[0] || null }))} className="mt-1 bg-surface border-white/10 text-white" /><p className="mt-1 text-xs text-gray-500">WAV, MP3, AIFF, FLAC, or M4A, up to 200MB.</p></div>
                      </div>
                    </div>
                  )}

                  <div className={form.entry_mode === 'catalog' ? '' : 'hidden'}>
                    <Label className="text-gray-300">Artist</Label>
                    <Select
                      value={form.artist_key}
                      onValueChange={(value) => {
                        setForm((current) => ({
                          ...current,
                          artist_key: value,
                          release_id: '',
                          track_number: '',
                        }));
                      }}
                    >
                      <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white">
                        <SelectValue placeholder="Choose the artist" />
                      </SelectTrigger>
                      <SelectContent className="bg-surface border-white/10">
                        {artistOptions.map((artist) => (
                          <SelectItem key={artist.key} value={artist.key} className="text-white">
                            {artist.name} ({artist.count})
                          </SelectItem>
                        ))}
                        {artistOptions.length === 0 && (
                          <SelectItem value="none" disabled className="text-gray-400">No artists with available songs</SelectItem>
                        )}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className={`${form.entry_mode === 'catalog' ? '' : 'hidden'} rounded-lg border border-white/10 bg-surface-elevated p-4`}>
                    <Label className="text-gray-300">Submission Type</Label>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => setForm((current) => ({ ...current, submission_scope: 'track', release_id: '', track_number: '' }))}
                        className={`rounded-lg border px-4 py-3 text-left text-sm transition ${form.submission_scope === 'track' ? 'border-white/30 bg-white/10 text-white' : 'border-white/10 bg-black/20 text-gray-300 hover:bg-white/5'}`}
                      >
                        <span className="font-medium">One Song</span>
                        <span className="mt-1 block text-xs text-gray-500">Submit one track from a release.</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setForm((current) => ({ ...current, submission_scope: 'album', release_id: '', track_number: '', audio_source: 'existing', file: null }))}
                        className={`rounded-lg border px-4 py-3 text-left text-sm transition ${form.submission_scope === 'album' ? 'border-white/30 bg-white/10 text-white' : 'border-white/10 bg-black/20 text-gray-300 hover:bg-white/5'}`}
                      >
                        <span className="font-medium">Entire Album</span>
                        <span className="mt-1 block text-xs text-gray-500">Submit every eligible track together.</span>
                      </button>
                    </div>
                  </div>

                  <div className={form.entry_mode === 'catalog' ? '' : 'hidden'}>
                    <Label className="text-gray-300">{form.submission_scope === 'album' ? 'Album or EP' : 'Song'}</Label>
                    <Select
                      value={form.submission_scope === 'album' ? form.release_id : selectedSongValue}
                      disabled={!form.artist_key}
                      onValueChange={(value) => {
                        if (form.submission_scope === 'album') {
                          setForm((current) => ({ ...current, release_id: value, track_number: '' }));
                        } else {
                          const [releaseId, trackNumber] = value.split(':');
                          setForm((current) => ({ ...current, release_id: releaseId, track_number: trackNumber || '1' }));
                        }
                      }}
                    >
                      <SelectTrigger className="mt-1 h-auto min-h-10 bg-surface-elevated border-white/10 py-2 text-white">
                        {form.submission_scope === 'album' && selectedAlbumOption ? (
                          <span className="flex min-w-0 flex-col items-start text-left">
                            <span className="max-w-full truncate">{selectedAlbumOption.title}</span>
                            <span className="max-w-full truncate text-xs text-gray-500">{selectedAlbumOption.track_count} tracks</span>
                          </span>
                        ) : form.submission_scope === 'track' && selectedSongOption ? (
                          <span className="flex min-w-0 flex-col items-start text-left">
                            <span className="max-w-full truncate">{selectedSongOption.title}</span>
                            <span className="max-w-full truncate text-xs text-gray-500">
                              {selectedSongOption.release_title || 'Single'}{selectedSongOption.isrc ? ` · ${selectedSongOption.isrc}` : ''}
                            </span>
                          </span>
                        ) : (
                          <SelectValue placeholder={form.artist_key ? form.submission_scope === 'album' ? 'Choose the album or EP' : 'Choose the song to submit' : 'Choose an artist first'} />
                        )}
                      </SelectTrigger>
                      <SelectContent className="bg-surface border-white/10">
                        {form.submission_scope === 'track' && filteredSongOptions.map((song) => (
                          <SelectItem key={song.value} value={song.value} className="py-2 text-white">
                            <span className="flex min-w-0 flex-col">
                              <span className="truncate">{song.title}</span>
                              <span className="truncate text-xs text-gray-500">
                                {song.release_title || 'Single'}{song.isrc ? ` · ${song.isrc}` : ''}
                              </span>
                            </span>
                          </SelectItem>
                        ))}
                        {form.submission_scope === 'album' && albumOptions.map((album) => (
                          <SelectItem key={album.release_id} value={album.release_id} className="py-2 text-white">
                            <span className="flex min-w-0 flex-col">
                              <span className="truncate">{album.title}</span>
                              <span className="truncate text-xs text-gray-500">{album.track_count} tracks</span>
                            </span>
                          </SelectItem>
                        ))}
                        {!form.artist_key && (
                          <SelectItem value="choose-artist" disabled className="text-gray-400">Choose an artist first</SelectItem>
                        )}
                        {form.artist_key && form.submission_scope === 'track' && filteredSongOptions.length === 0 && (
                          <SelectItem value="none" disabled className="text-gray-400">No available songs for this artist</SelectItem>
                        )}
                        {form.artist_key && form.submission_scope === 'album' && albumOptions.length === 0 && (
                          <SelectItem value="none" disabled className="text-gray-400">No complete albums available for this artist</SelectItem>
                        )}
                      </SelectContent>
                    </Select>
                    {form.submission_scope === 'album' && (
                      <p className="mt-2 text-xs text-gray-500">Every track is preflighted before any application is created. Duplicate ISRCs, titles, audio, active Content ID songs, and prior moderation matches are rejected.</p>
                    )}
                  </div>

                  {form.entry_mode === 'catalog' && form.submission_scope === 'track' && <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                    <Label className="text-gray-300">Audio Source</Label>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => setForm((current) => ({ ...current, audio_source: 'existing', file: null }))}
                        className={`rounded-lg border px-4 py-3 text-left text-sm transition ${form.audio_source === 'existing' ? 'border-[#0070f3]/50 bg-[#0070f3]/10 text-white' : 'border-white/10 bg-black/20 text-gray-300 hover:bg-white/5'}`}
                      >
                        <span className="font-medium">Use song audio</span>
                        <span className="mt-1 block text-xs text-gray-500">Use the audio already uploaded on this release.</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setForm((current) => ({ ...current, audio_source: 'upload' }))}
                        className={`rounded-lg border px-4 py-3 text-left text-sm transition ${form.audio_source === 'upload' ? 'border-[#0070f3]/50 bg-[#0070f3]/10 text-white' : 'border-white/10 bg-black/20 text-gray-300 hover:bg-white/5'}`}
                      >
                        <span className="font-medium">Upload audio</span>
                        <span className="mt-1 block text-xs text-gray-500">Attach a Content ID-specific WAV, MP3, AIFF, FLAC, or M4A.</span>
                      </button>
                    </div>
                    {form.audio_source === 'upload' && (
                      <div className="mt-4">
                        <Input
                          type="file"
                          accept=".wav,.mp3,.aiff,.aif,.flac,.m4a,audio/*"
                          onChange={(event) => setForm((current) => ({ ...current, file: event.target.files?.[0] || null }))}
                          className="bg-surface border-white/10 text-white"
                        />
                        {form.file && <p className="mt-2 text-xs text-gray-400">{form.file.name}</p>}
                      </div>
                    )}
                  </div>}

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <Label className="text-gray-300">Rights Owner Name</Label>
                      <Input
                        value={form.rights_owner_name}
                        onChange={(event) => setForm((current) => ({ ...current, rights_owner_name: event.target.value }))}
                        placeholder="Legal name or company"
                        className="mt-1 bg-surface-elevated border-white/10 text-white"
                      />
                    </div>
                    <div>
                      <Label className="text-gray-300">Rights Owner Email</Label>
                      <Input
                        type="email"
                        value={form.rights_owner_email}
                        onChange={(event) => setForm((current) => ({ ...current, rights_owner_email: event.target.value }))}
                        placeholder="rights@example.com"
                        className="mt-1 bg-surface-elevated border-white/10 text-white"
                      />
                    </div>
                  </div>

                  <div>
                    <Label className="text-gray-300">Notes</Label>
                    <Textarea
                      value={form.notes}
                      onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))}
                      placeholder="Anything we should know before submitting this to SourceAudio."
                      className="mt-1 min-h-32 bg-surface-elevated border-white/10 text-white"
                    />
                  </div>

                  <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                    <Label className="text-gray-300">AI Disclosure</Label>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <div>
                        <Label className="text-xs text-gray-500">AI Use</Label>
                        <Select
                          value={form.ai_usage}
                          onValueChange={(value) => setForm((current) => ({
                            ...current,
                            ai_usage: value,
                            ai_tool: value === 'none' ? '' : current.ai_tool,
                            ai_plan: value === 'none' ? 'none' : current.ai_plan,
                            ai_paid_plan_active_at_creation: value === 'none' ? false : current.ai_paid_plan_active_at_creation,
                            ai_generated_vocals: value === 'none' ? false : current.ai_generated_vocals,
                            ai_generated_instrumental: value === 'none' ? false : current.ai_generated_instrumental,
                            ai_rights_attestation: value === 'none' ? false : current.ai_rights_attestation,
                          }))}
                        >
                          <SelectTrigger className="mt-1 bg-surface border-white/10 text-white">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="bg-surface border-white/10">
                            <SelectItem value="none" className="text-white">No AI used</SelectItem>
                            <SelectItem value="ai_assisted" className="text-white">AI-assisted</SelectItem>
                            <SelectItem value="ai_generated" className="text-white">AI-generated music</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label className="text-xs text-gray-500">Lyrics</Label>
                        <Select value={form.lyrics_origin} onValueChange={(value) => setForm((current) => ({ ...current, lyrics_origin: value }))}>
                          <SelectTrigger className="mt-1 bg-surface border-white/10 text-white">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="bg-surface border-white/10">
                            <SelectItem value="human" className="text-white">Human-written</SelectItem>
                            <SelectItem value="human_ai_assisted" className="text-white">Human + AI-assisted</SelectItem>
                            <SelectItem value="ai" className="text-white">AI-generated</SelectItem>
                            <SelectItem value="instrumental" className="text-white">Instrumental</SelectItem>
                            <SelectItem value="third_party" className="text-white">Third-party licensed</SelectItem>
                            <SelectItem value="unknown" className="text-white">Unknown</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    {form.ai_usage !== 'none' && (
                      <div className="mt-4 space-y-3">
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <Label className="text-xs text-gray-500">AI Tool</Label>
                            <Input
                              value={form.ai_tool}
                              onChange={(event) => setForm((current) => ({ ...current, ai_tool: event.target.value }))}
                              placeholder="Suno, Udio, etc."
                              className="mt-1 bg-surface border-white/10 text-white"
                            />
                          </div>
                          <div>
                            <Label className="text-xs text-gray-500">Plan / License</Label>
                            <Select value={form.ai_plan} onValueChange={(value) => setForm((current) => ({ ...current, ai_plan: value }))}>
                              <SelectTrigger className="mt-1 bg-surface border-white/10 text-white">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent className="bg-surface border-white/10">
                                <SelectItem value="suno_premier" className="text-white">Suno Premier</SelectItem>
                                <SelectItem value="suno_pro" className="text-white">Suno Pro</SelectItem>
                                <SelectItem value="other_paid" className="text-white">Other paid commercial plan</SelectItem>
                                <SelectItem value="suno_free_basic" className="text-white">Suno Free/Basic</SelectItem>
                                <SelectItem value="other_free" className="text-white">Other free/non-commercial</SelectItem>
                                <SelectItem value="unknown" className="text-white">Unknown</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                        {['suno_free_basic', 'other_free'].includes(form.ai_plan) && (
                          <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
                            Free or non-commercial AI plans are not eligible for Content ID monetization.
                          </p>
                        )}
                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className="flex items-start gap-3 rounded-lg border border-white/10 bg-black/20 p-3">
                            <Checkbox
                              checked={form.ai_generated_vocals}
                              onCheckedChange={(checked) => setForm((current) => ({ ...current, ai_generated_vocals: Boolean(checked) }))}
                              className="mt-0.5"
                            />
                            <span className="text-sm text-gray-300">AI generated vocals</span>
                          </label>
                          <label className="flex items-start gap-3 rounded-lg border border-white/10 bg-black/20 p-3">
                            <Checkbox
                              checked={form.ai_generated_instrumental}
                              onCheckedChange={(checked) => setForm((current) => ({ ...current, ai_generated_instrumental: Boolean(checked) }))}
                              className="mt-0.5"
                            />
                            <span className="text-sm text-gray-300">AI generated beat or instrumental</span>
                          </label>
                        </div>
                        <label className="flex items-start gap-3 rounded-lg border border-white/10 bg-black/20 p-3">
                          <Checkbox
                            checked={form.ai_paid_plan_active_at_creation}
                            onCheckedChange={(checked) => setForm((current) => ({ ...current, ai_paid_plan_active_at_creation: Boolean(checked) }))}
                            className="mt-0.5"
                          />
                          <span className="text-sm text-gray-300">The paid commercial-use plan was active when this song was created.</span>
                        </label>
                        <label className="flex items-start gap-3 rounded-lg border border-white/10 bg-black/20 p-3">
                          <Checkbox
                            checked={form.ai_rights_attestation}
                            onCheckedChange={(checked) => setForm((current) => ({ ...current, ai_rights_attestation: Boolean(checked) }))}
                            className="mt-0.5"
                          />
                          <span className="text-sm text-gray-300">I have commercial rights for the AI-generated or AI-assisted material and understand Content ID approval is not guaranteed.</span>
                        </label>
                      </div>
                    )}
                  </div>

                  <label className="flex items-start gap-3 rounded-lg border border-white/10 bg-surface-elevated p-4">
                    <Checkbox
                      checked={form.rights_attestation}
                      onCheckedChange={(checked) => setForm((current) => ({ ...current, rights_attestation: Boolean(checked) }))}
                      className="mt-1"
                    />
                    <span className="text-sm text-gray-300">
                      I confirm that I own 100% of the rights to {form.submission_scope === 'album' ? 'every song in this album' : 'this song'} and that the submission does not contain uncleared samples, beats, loops, covers, remixes, or third-party content.
                    </span>
                  </label>

                  <label className="flex items-start gap-3 rounded-lg border border-white/10 bg-surface-elevated p-4">
                    <Checkbox
                      checked={form.content_id_terms_accepted}
                      onCheckedChange={(checked) => setForm((current) => ({ ...current, content_id_terms_accepted: Boolean(checked) }))}
                      className="mt-1"
                    />
                    <span className="text-sm text-gray-300">
                      I accept the YouTube Content ID terms. I understand I will receive 70% of net Content ID earnings actually received for {form.submission_scope === 'album' ? 'these tracks' : 'this track'} after platform, provider, processing, tax, refund, chargeback, and third-party deductions, and that I am responsible for any rights issues, claims, disputes, or penalties caused by my submission.
                    </span>
                  </label>

                  <Button
                    onClick={submitApplication}
                    disabled={!canSubmitApplication}
                    className="bg-white text-black hover:bg-white/90"
                  >
                    {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Mail className="mr-2 h-4 w-4" />}
                    {form.entry_mode === 'standalone' ? 'Upload Song For Review' : form.submission_scope === 'album' ? 'Submit Entire Album' : 'Submit Application'}
                  </Button>
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-surface p-5">
                <div className="mb-4 flex items-center gap-3">
                  <ShieldCheck className="h-5 w-5 text-[#66a8ff]" />
                  <h2 className="font-unbounded text-lg text-white">What We Need</h2>
                </div>
                <div className="space-y-3 text-sm text-gray-300">
                  <p>{form.entry_mode === 'standalone' ? 'Enter the SourceAudio metadata and attach the cover art and final song audio.' : 'Pick the exact song you want reviewed for Content ID.'}</p>
                  <p>You must own 100% of the master and composition rights.</p>
                  <p>Do not submit songs with uncleared samples, leased beats that prohibit Content ID, remixes, covers, or third-party loops.</p>
                  <p>The application goes to the Content ID review queue before anything is submitted to SourceAudio.</p>
                </div>
                {visibleApplications.length > 0 && !hasDashboardAccess && (
                  <div className="mt-6 rounded-lg border border-white/10 bg-black/20 p-4">
                    <p className="mb-3 text-xs uppercase tracking-[0.2em] text-gray-500">Application Status</p>
                    <div className="space-y-2">
                      {visibleApplications.map((item) => (
                        <div key={item.id} className="flex items-center justify-between gap-3">
                          <span className="text-sm text-white">{item.content_id_track_title || item.release_title || item.release?.title || 'Untitled track'}</span>
                          <span className={`rounded-full border px-2.5 py-1 text-xs ${getContentIdStatusClass(item.status)}`}>
                            {getContentIdStatusLabel(item.status)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </section>
          </div>
        )}
      </div>
    </Layout>
  );
}
