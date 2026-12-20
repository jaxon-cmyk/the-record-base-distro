import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Layout } from '../../components/Layout';
import { ReleaseAutoReviewControls, ReleaseAutoReviewDecision } from '../../components/ReleaseAutoReview';
import { adminAPI } from '../../lib/api';
import { getPlanSortRank } from '../../lib/entitlements';
import { formatAcoustIdScore, getAcoustIdInsight, getModerationChecks, getVideoScanHeadline, getVideoScanSupportNote } from '../../lib/moderation';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Textarea } from '../../components/ui/textarea';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle
} from '../../components/ui/dialog';
import {
  ClipboardList, Search, Loader2, CheckCircle2, XCircle,
  Music, Trash2, Flag, Play, Sparkles, RefreshCw, FileText, ExternalLink, Send
} from 'lucide-react';
import { motion } from 'framer-motion';
import { getCurrentHostname } from '../../lib/portalHost';
import { QueueReviewNavigator, matchesQueueView } from './AdminReleaseWorkspace';
import { ApprovalDecisionPanel, ApprovalReviewHeader, ReviewProgress, reviewSectionIds } from './ApprovalReviewDashboard';

const sanitizeDisplayCode = (value) => {
  if (!value || String(value).startsWith('TRB')) return 'Not Assigned';
  return value;
};

const formatPlanLabel = (plan) => (plan || 'unknown').replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
const isPartnerOwner = (owner) => (owner?.plan || '').toLowerCase() === 'partner';
const hasPartnerReviewLane = (owner) => isPartnerOwner(owner) && owner?.partner_review_lane_enabled !== false;
const getAccountPriorityRank = (owner) => ({ vip: 0, priority: 1, default: 2 }[(owner?.account_priority_level || 'default').toLowerCase()] ?? 2);
const getQueueStartTime = (release) => release?.edit_submitted_at || release?.submitted_at || release?.created_at;
const formatQueueAge = (release, now = Date.now()) => {
  const startedAt = new Date(getQueueStartTime(release) || 0).getTime();
  if (!startedAt || Number.isNaN(startedAt) || startedAt > now) return 'Queue time unavailable';
  const totalMinutes = Math.floor((now - startedAt) / 60000);
  if (totalMinutes < 60) return `${totalMinutes} min${totalMinutes === 1 ? '' : 's'} in queue`;
  const totalHours = Math.floor(totalMinutes / 60);
  if (totalHours < 24) return `${totalHours} hr${totalHours === 1 ? '' : 's'} in queue`;
  const totalDays = Math.floor(totalHours / 24);
  return `${totalDays} day${totalDays === 1 ? '' : 's'} in queue`;
};
const hasDetectorAudioExtension = (value) => {
  if (!value) return false;
  try {
    return /\.(mp3|wav|m4a|mp4|flac|ogg|opus|x-wav)$/i.test(new URL(value, window.location.origin).pathname);
  } catch (error) {
    return /\.(mp3|wav|m4a|mp4|flac|ogg|opus|x-wav)$/i.test(String(value).split(/[?#]/)[0]);
  }
};
const AccountPriorityBadge = ({ level }) => {
  if (level === 'vip') {
    return (
      <span className="px-2 py-0.5 rounded-full text-[11px] uppercase tracking-[0.18em] bg-amber-500/15 text-amber-200 border border-amber-400/20">
        Priority VIP
      </span>
    );
  }
  if (level === 'priority') {
    return (
      <span className="px-2 py-0.5 rounded-full text-[11px] uppercase tracking-[0.18em] bg-[#0070f3]/15 text-[#8fc2ff] border border-[#0070f3]/20">
        Priority Account
      </span>
    );
  }
  return null;
};

const truncateReason = (value, maxLength = 140) => {
  const text = (value || '').toString().replace(/\s+/g, ' ').trim();
  if (!text) return '';
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength - 1).trimEnd()}…`;
};

const formatScanDecisionStatus = (status) => {
  const normalized = (status || '').toLowerCase();
  if (normalized === 'auto_cleared') return 'Auto-cleared';
  if (normalized === 'needs_review') return 'Needs review';
  if (normalized === 'provider_unavailable') return 'Provider unavailable';
  if (normalized === 'source_mismatch') return 'Source mismatch';
  return normalized ? normalized.replace(/_/g, ' ') : 'Unknown';
};

const getShLabsQueueSignal = (release) => {
  const tracks = Array.isArray(release?.moderation_details?.tracks) && release.moderation_details.tracks.length > 0
    ? release.moderation_details.tracks
    : [{ audio_source_scan: release?.moderation_details?.audio_source_scan || release?.moderation_details?.metadata_match }];
  for (const track of tracks) {
    const sources = track?.audio_source_scan?.raw?.sources_checked || track?.metadata_match?.raw?.sources_checked;
    const result = Array.isArray(sources) ? sources.find((item) => item?.provider === 'shlabs') : null;
    if (result) return result;
  }
  return null;
};

const getQueueRejectTracks = (release) => {
  const moderationTracks = Array.isArray(release?.moderation_details?.tracks) ? release.moderation_details.tracks : [];
  const releaseTracks = Array.isArray(release?.tracks) ? release.tracks : [];
  const sourceTracks = moderationTracks.length > 0 ? moderationTracks : releaseTracks;
  if (sourceTracks.length > 0) {
    return sourceTracks.map((track, index) => ({
      ...track,
      track_number: track?.track_number || index + 1,
    }));
  }
  return [{
    track_number: 1,
    title: release?.title || 'Track 1',
    free_ai: release?.moderation_details?.free_ai,
    audio_qc: release?.moderation_details?.audio_qc,
    metadata_match: release?.moderation_details?.metadata_match,
    acoustid: release?.moderation_details?.chromaprint || release?.moderation_details?.acoustid,
  }];
};

const hasTrackIssue = (track) => Boolean(
  track?.free_ai?.passed === false
  || track?.audio_qc?.passed === false
  || track?.metadata_match?.passed === false
  || track?.acoustid?.passed === false
  || track?.free_ai?.available === false
  || track?.audio_qc?.available === false
  || track?.metadata_match?.available === false
  || track?.acoustid?.available === false
);

const getRejectTrackIndex = (release) => {
  const tracks = getQueueRejectTracks(release);
  const flaggedIndex = tracks.findIndex((track) => hasTrackIssue(track));
  return flaggedIndex >= 0 ? flaggedIndex : 0;
};

const NEEDS_FIXES_TEMPLATES = [
  'AI policy: Suno-generated or Suno-assisted music is no longer accepted, regardless of plan. Remove the Suno material before resubmitting. Google Flow is the only permitted exception under the current TRB Terms.',
  'AI disclosure: An AI-related signal was found, but the tool used was not identified. Confirm the tool and applicable rights before resubmitting.',
  'Rights review: Provide complete ownership or license information for the flagged recording, composition, beat, sample, or other material.',
  'Metadata: Correct the release title, artist, contributor, copyright, label, language, or other metadata before resubmitting.',
  'Artwork: Replace the artwork with a compliant, high-quality image that meets the store requirements.',
  'Audio QC: Replace or correct the audio file so it meets playback, formatting, and quality requirements.',
  'Store readiness: Update the release details to meet the selected store and distribution requirements.',
];

const getQueueRejectReasonPresets = (release, track) => {
  const trackNumber = track?.track_number || 1;
  const trackTitle = track?.title || `Track ${trackNumber}`;
  const releaseTitle = release?.title || 'this release';
  const aiSummary = truncateReason(release?.admin_ai_summary, 120);
  const presets = [];

  if (track?.audio_qc?.passed === false) {
    presets.push(`Track ${trackNumber} ("${trackTitle}") needs audio cleanup before approval. ${truncateReason(track.audio_qc.reason || 'Audio QC found a playback or mastering issue.', 100)}`.trim());
  }

  if (track?.metadata_match?.passed === false) {
    presets.push(`Track ${trackNumber} ("${trackTitle}") needs source review before approval. ${truncateReason(track.metadata_match.reason || 'Audio source verification found a catalog or recognition match that needs review.', 100)}`.trim());
  }

  if (track?.acoustid?.passed === false) {
    presets.push(`Track ${trackNumber} ("${trackTitle}") appears to match an existing fingerprint and needs rights review. ${truncateReason(track.acoustid.reason || 'Fingerprint review is required before this release can move forward.', 100)}`.trim());
  }

  if (track?.free_ai?.passed === false) {
    presets.push(`Track ${trackNumber} ("${trackTitle}") needs more complete metadata or rights detail before approval. ${truncateReason(track.free_ai.reason || 'The automated review found missing or risky release details.', 100)}`.trim());
  }

  const disclosedAiTool = String(track?.ai_tool || track?.aiTool || '').trim().toLowerCase();
  const hasAiSignal = (track?.ai_usage && track.ai_usage !== 'none') || track?.ai_generated_vocals || track?.ai_generated_instrumental;
  if (hasAiSignal && !disclosedAiTool.includes('google flow')) {
    presets.push(NEEDS_FIXES_TEMPLATES[0]);
  }

  if (release?.moderation_reason) {
    presets.push(truncateReason(release.moderation_reason));
  }

  const crossTrack = Array.isArray(release?.moderation_details?.cross_track_findings) ? release.moderation_details.cross_track_findings[0] : '';
  if (crossTrack) {
    presets.push(`Cross-track review needs attention on "${releaseTitle}": ${truncateReason(crossTrack, 100)}`);
  }

  if (aiSummary) {
    presets.push(`AI review summary for "${releaseTitle}": ${aiSummary}`);
  }

  if (presets.length === 0) {
    presets.push(`"${releaseTitle}" needs additional review before approval.`);
    presets.push(`Track ${trackNumber} ("${trackTitle}") is not ready for release yet.`);
  }

  for (const template of NEEDS_FIXES_TEMPLATES) {
    if (presets.length >= 4) break;
    if (!presets.includes(template)) presets.push(template);
  }

  const unique = [];
  const seen = new Set();
  for (const preset of presets) {
    const text = (preset || '').trim();
    if (!text || seen.has(text)) continue;
    seen.add(text);
    unique.push(text);
  }
  return unique.slice(0, 4);
};

const parseTrackSummaryText = (value) => {
  const text = String(value || '').trim();
  if (!text || text === 'No tracks') return [];

  return text
    .split(/\s*;\s*/)
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry, index) => {
      const parts = entry.split('|').map((part) => part.trim());
      const lead = parts[0] || `Track ${index + 1}`;
      const match = lead.match(/^(\d+)\.\s*(.+)$/);
      const trackNumber = match?.[1] || String(index + 1);
      const title = match?.[2] || lead;
      const isrcPart = parts.find((part) => part.toLowerCase().startsWith('isrc:'));
      const audioPart = parts.find((part) => part.toLowerCase().startsWith('audio:'));
      return {
        key: `${trackNumber}-${title}-${index}`,
        trackNumber,
        title,
        isrc: isrcPart ? isrcPart.replace(/^isrc:\s*/i, '').trim() : 'Not set',
        audio: audioPart ? audioPart.replace(/^audio:\s*/i, '').trim() : 'No audio',
      };
    });
};

function EditChangeValue({ value, tone = 'after' }) {
  const trackRows = parseTrackSummaryText(value);
  if (trackRows.length > 0) {
    return (
      <div className="mt-2 space-y-2">
        {trackRows.map((track) => (
          <div
            key={track.key}
            className={`rounded-lg border px-3 py-2 ${
              tone === 'before'
                ? 'border-white/8 bg-white/[0.03]'
                : 'border-[#0070f3]/20 bg-[#0070f3]/[0.06]'
            }`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex min-w-7 items-center justify-center rounded-full bg-black/30 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-gray-300">
                {track.trackNumber}
              </span>
              <span className="text-sm font-medium text-white">{track.title}</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <span className="rounded-full border border-white/10 bg-black/25 px-2.5 py-1 text-[11px] text-gray-300">
                ISRC: <span className="text-white">{track.isrc}</span>
              </span>
              <span className="rounded-full border border-white/10 bg-black/25 px-2.5 py-1 text-[11px] text-gray-300">
                Audio: <span className="text-white">{track.audio}</span>
              </span>
            </div>
          </div>
        ))}
      </div>
    );
  }

  return <span className={`${tone === 'before' ? 'text-gray-300' : 'text-white'} whitespace-pre-wrap`}>{value}</span>;
}

const moderationConfig = {
  CLEARED: { label: 'Cleared', className: 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/30' },
  FLAGGED: { label: 'Flagged', className: 'bg-red-500/10 text-red-300 border border-red-500/30' },
  UNAVAILABLE: { label: 'Unavailable', className: 'bg-amber-500/10 text-amber-200 border border-amber-500/30' },
  PROCESSING: { label: 'Scanning', className: 'bg-amber-500/10 text-amber-200 border border-amber-500/30' },
  PENDING: { label: 'Pending Scan', className: 'bg-surface-elevated text-gray-300 border border-white/10' },
};

const agreementReviewConfig = {
  appears_valid: { label: 'AI license check: looks usable', className: 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/30' },
  needs_manual_review: { label: 'AI license check: review needed', className: 'bg-amber-500/10 text-amber-200 border border-amber-500/30' },
  manual_review_required: { label: 'AI license check: manual review', className: 'bg-amber-500/10 text-amber-200 border border-amber-500/30' },
  insufficient: { label: 'AI license check: weak proof', className: 'bg-red-500/10 text-red-300 border border-red-500/30' },
};

const approvalChecklistGroups = [
  {
    title: 'ACRCloud Results',
    items: [
      ['acrcloud_reviewed', 'Reviewed the ACRCloud match results.'],
      ['acrcloud_outcome_confirmed', 'Confirmed any match is expected, or escalated the uncertain/suspicious result to a higher up.'],
    ],
  },
  {
    title: 'Beat License',
    items: [['beat_license_reviewed', 'Confirmed no third-party beat is used, or verified a valid beat license is attached.']],
  },
  {
    title: 'Metadata',
    items: [
      ['artist_names_reviewed', 'Artist name(s) are correct.'],
      ['titles_reviewed', 'Release and track titles are accurate.'],
      ['featured_artists_reviewed', 'Featured artists are listed correctly.'],
      ['explicit_content_reviewed', 'Explicit content is labeled correctly.'],
    ],
  },
  {
    title: 'Artwork',
    items: [
      ['artwork_reviewed', 'Artwork meets TRB guidelines.'],
      ['artwork_rights_reviewed', 'Artwork is not copyrighted, misleading, or low quality.'],
    ],
  },
  {
    title: 'General + Risk Review',
    items: [
      ['suspicious_activity_reviewed', 'Reviewed for suspicious activity.'],
      ['impersonation_reviewed', 'Reviewed for artist impersonation.'],
      ['artist_information_reviewed', 'Artist information makes sense.'],
      ['required_files_reviewed', 'All required files and information are included.'],
      ['risk_score_reviewed', 'Reviewed the account risk score and escalated high risk when needed.'],
    ],
  },
  {
    title: 'Final Decision',
    items: [
      ['approval_decision_confirmed', 'Confirmed this release complies with TRB policy and can be approved.'],
      ['internal_note_recorded', 'Recorded an internal note explaining the approval decision.'],
    ],
  },
];

const approvalChecklistKeys = approvalChecklistGroups.flatMap((group) => group.items.map(([key]) => key));
const approvalNeedsOverride = release => release.moderation_status !== 'CLEARED'
  || ['requested', 'responded'].includes((release.verification_status || '').toLowerCase());

export default function AdminQueue({ sandboxMode = false }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [releases, setReleases] = useState([]);
  const [vevoSignups, setVevoSignups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [vevoLoading, setVevoLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [queueView, setQueueView] = useState('all');
  const [activeReviewId, setActiveReviewId] = useState(null);
  const reviewPanelRef = useRef(null);
  const reviewInboxRef = useRef(null);
  const isAdminWorkspace = getCurrentHostname().startsWith('admin.');
  const [selectedRelease, setSelectedRelease] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectTrackIndex, setRejectTrackIndex] = useState(0);
  const [actionLoading, setActionLoading] = useState(false);
  const [approvalErrors, setApprovalErrors] = useState({});
  const [bulkRescanLoading, setBulkRescanLoading] = useState(false);
  const [vevoActionLoading, setVevoActionLoading] = useState('');
  const [queueDrafts, setQueueDrafts] = useState({});
  const [approvalChecklists, setApprovalChecklists] = useState({});
  const [assistantChats, setAssistantChats] = useState({});
  const [aiSummaryLoading, setAiSummaryLoading] = useState({});
  const [copiedAudioUrl, setCopiedAudioUrl] = useState('');
  const [queueAgeNow, setQueueAgeNow] = useState(() => Date.now());
  const aiSummaryRequestedRef = useRef(new Set());
  const queueType = searchParams.get('type') === 'video' ? 'video' : 'music';
  const isVideoQueue = queueType === 'video';

  const loadQueue = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await adminAPI.getQueue(queueType, { sandbox: sandboxMode });
      setReleases(data);
      // Start the reviewer-facing AI pre-review as soon as an item enters the
      // queue. It summarizes evidence for staff; it never approves a release.
      const summaryCandidates = (Array.isArray(data) ? data : [])
        .filter((release) => !isVideoQueue && !release.admin_ai_summary && !aiSummaryRequestedRef.current.has(release.id))
        .slice(0, 50);
      summaryCandidates.forEach((release) => aiSummaryRequestedRef.current.add(release.id));
      if (summaryCandidates.length > 0) {
        Promise.allSettled(summaryCandidates.map(async (release) => {
          const { data: summary } = await adminAPI.generateQueueAiSummary(release.id, false);
          setReleases((current) => current.map((item) => (
            item.id === release.id ? { ...item, ...summary } : item
          )));
        }));
      }
    } catch (err) {
      console.error('Failed to load queue:', err);
    } finally {
      setLoading(false);
    }
  }, [queueType, sandboxMode]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  useEffect(() => {
    const timer = window.setInterval(() => setQueueAgeNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!isVideoQueue) {
      setVevoSignups([]);
      setVevoLoading(false);
      return;
    }

    const loadVevoSignups = async () => {
      setVevoLoading(true);
      try {
        const { data } = await adminAPI.getVevoSignups();
        setVevoSignups(data || []);
      } catch (err) {
        console.error('Failed to load TRB channel requests:', err);
      } finally {
        setVevoLoading(false);
      }
    };

    loadVevoSignups();
  }, [isVideoQueue]);

  const setQueueType = (nextType) => {
    if (isAdminWorkspace) { setQueueView('all'); setActiveReviewId(null); }
    const nextParams = new URLSearchParams(searchParams);
    if (nextType === 'video') {
      nextParams.set('type', 'video');
    } else {
      nextParams.delete('type');
    }
    setSearchParams(nextParams, { replace: true });
  };

  const handleApprove = async (release) => {
    const releaseId = release.id;
    const force = approvalNeedsOverride(release);
    const completedChecklist = approvalChecklists[releaseId] || [];
    const internalNotes = queueDrafts[releaseId]?.admin_internal_notes ?? release.admin_internal_notes ?? '';
    setApprovalErrors((current) => ({ ...current, [releaseId]: '' }));
    if (completedChecklist.length !== approvalChecklistKeys.length) {
      window.alert('Complete every release review checklist item before approving.');
      return;
    }
    if (force && !window.confirm('Override the verification/moderation warning and approve this release?')) return;
    setActionLoading(true);
    try {
      await adminAPI.approveRelease(releaseId, { checklist: completedChecklist, internal_notes: internalNotes }, force);
      loadQueue();
    } catch (err) {
      console.error('Failed to approve:', err);
      setApprovalErrors((current) => ({
        ...current,
        [releaseId]: err?.response?.data?.detail || 'Approval could not be completed. Please try again.',
      }));
    } finally {
      setActionLoading(false);
    }
  };

  const openRejectDialog = (release) => {
    setSelectedRelease(release);
    setRejectTrackIndex(getRejectTrackIndex(release));
    setRejectReason('');
  };

  const handleReject = async () => {
    if (!rejectReason.trim() || !selectedRelease) return;
    
    setActionLoading(true);
    try {
      await adminAPI.rejectRelease(selectedRelease.id, rejectReason);
      setSelectedRelease(null);
      setRejectReason('');
      setRejectTrackIndex(0);
      loadQueue();
    } catch (err) {
      console.error('Failed to reject:', err);
    } finally {
      setActionLoading(false);
    }
  };

  const handleCopyAudioUrl = async (audioUrl) => {
    if (!audioUrl || typeof navigator === 'undefined' || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(audioUrl);
      setCopiedAudioUrl(audioUrl);
      window.setTimeout(() => setCopiedAudioUrl((current) => (current === audioUrl ? '' : current)), 1800);
    } catch (err) {
      console.error('Failed to copy audio URL:', err);
    }
  };

  const handleRequestVerification = async (releaseId) => {
    setActionLoading(true);
    try {
      await adminAPI.requestVerification(releaseId);
      loadQueue();
    } catch (err) {
      console.error('Failed to request verification:', err);
    } finally {
      setActionLoading(false);
    }
  };

  const handleEscalateToHigherUp = async (release) => {
    const savedNotes = queueDrafts[release.id]?.admin_internal_notes ?? release.admin_internal_notes ?? '';
    const notes = window.prompt('Why does this release need higher-up review?', savedNotes);
    if (notes === null) return;
    if (!notes.trim()) {
      window.alert('Add an internal note explaining why this release needs higher-up review.');
      return;
    }
    setActionLoading(true);
    try {
      await adminAPI.escalateRelease(release.id, { notes });
      loadQueue();
    } catch (err) {
      console.error('Failed to escalate release:', err);
    } finally {
      setActionLoading(false);
    }
  };

  const handleAcceptVerification = async (releaseId) => {
    setActionLoading(true);
    try {
      await adminAPI.acceptVerification(releaseId);
      loadQueue();
    } catch (err) {
      console.error('Failed to accept verification:', err);
    } finally {
      setActionLoading(false);
    }
  };

  const handleUpdateVevoChannel = async (releaseId, status) => {
    setVevoActionLoading(releaseId);
    try {
      await adminAPI.updateVevoSignup(releaseId, { status });
      const { data } = await adminAPI.getVevoSignups();
      setVevoSignups(data || []);
      loadQueue();
    } catch (err) {
      console.error('Failed to update TRB channel review:', err);
    } finally {
      setVevoActionLoading('');
    }
  };

  const handleDelete = async (releaseId, title) => {
    if (!window.confirm(`Mark "${title}" as taken down? The release record will stay in the user's catalog history.`)) return;
    setActionLoading(true);
    try {
      await adminAPI.purgeRelease(releaseId);
      loadQueue();
    } catch (err) {
      console.error('Failed to mark release as taken down:', err);
    } finally {
      setActionLoading(false);
    }
  };

  const handleGenerateAiSummary = async (releaseId, forceRefresh = false) => {
    setAiSummaryLoading((current) => ({ ...current, [releaseId]: true }));
    try {
      const { data } = await adminAPI.generateQueueAiSummary(releaseId, forceRefresh);
      setReleases((current) =>
        current.map((release) =>
          release.id === releaseId
            ? {
                ...release,
                admin_ai_summary: data.admin_ai_summary,
                admin_ai_summary_provider: data.admin_ai_summary_provider,
                admin_ai_summary_model: data.admin_ai_summary_model,
                admin_ai_summary_updated_at: data.admin_ai_summary_updated_at,
                admin_ai_summary_source_version: data.admin_ai_summary_source_version,
              }
            : release
        )
      );
    } catch (err) {
      console.error('Failed to generate AI summary:', err);
    } finally {
      setAiSummaryLoading((current) => ({ ...current, [releaseId]: false }));
    }
  };

  const handleRescanModeration = async (releaseId) => {
    setActionLoading(true);
    try {
      await adminAPI.rescanReleaseModeration(releaseId);
      await loadQueue();
    } catch (err) {
      console.error('Failed to rescan moderation:', err);
    } finally {
      setActionLoading(false);
    }
  };

  const handleManualChromaprintScan = async (releaseId) => {
    setActionLoading(true);
    try {
      await adminAPI.runReleaseChromaprintScan(releaseId);
      await loadQueue();
    } catch (err) {
      console.error('Failed to run Chromaprint scan:', err);
    } finally {
      setActionLoading(false);
    }
  };

  const handleRescanAllInQueue = async () => {
    const queueLabel = sandboxMode ? 'sandbox queue' : isVideoQueue ? 'TRB video queue' : 'release queue';
    if (!window.confirm(`Queue a moderation rescan for every item in the current ${queueLabel}?`)) return;
    setBulkRescanLoading(true);
    try {
      await adminAPI.rescanAllQueueModeration(queueType, { sandbox: sandboxMode });
      await loadQueue();
    } catch (err) {
      const status = err?.response?.status;
      if (status === 404 && releases.length > 0) {
        console.warn('Bulk moderation rescan endpoint is unavailable; falling back to per-release rescans.');
        await Promise.allSettled(releases.map((release) => adminAPI.rescanReleaseModeration(release.id)));
        await loadQueue();
      } else {
        console.error('Failed to queue a bulk moderation rescan:', err);
      }
    } finally {
      setBulkRescanLoading(false);
    }
  };

  const updateQueueDraft = (releaseId, field, value) => {
    setQueueDrafts((current) => ({
      ...current,
      [releaseId]: {
        priority: current[releaseId]?.priority ?? releases.find((item) => item.id === releaseId)?.admin_priority ?? 'normal',
        admin_internal_notes: current[releaseId]?.admin_internal_notes ?? releases.find((item) => item.id === releaseId)?.admin_internal_notes ?? '',
        ...current[releaseId],
        [field]: value,
      },
    }));
  };

  const toggleApprovalChecklistItem = (releaseId, itemKey) => {
    setApprovalChecklists((current) => {
      const selected = new Set(current[releaseId] || []);
      if (selected.has(itemKey)) selected.delete(itemKey);
      else selected.add(itemKey);
      return { ...current, [releaseId]: [...selected] };
    });
  };

  const updateAssistantChat = (releaseId, update) => {
    setAssistantChats((current) => ({
      ...current,
      [releaseId]: {
        draft: '',
        messages: [],
        loading: false,
        ...current[releaseId],
        ...update,
      },
    }));
  };

  const handleAskReviewAssistant = async (releaseId) => {
    const chat = assistantChats[releaseId] || { draft: '', messages: [] };
    const question = chat.draft.trim();
    if (!question || chat.loading) return;
    const history = chat.messages.map(({ role, content }) => ({ role, content }));
    const nextMessages = [...chat.messages, { role: 'user', content: question }];
    updateAssistantChat(releaseId, { draft: '', messages: nextMessages, loading: true });
    try {
      const { data } = await adminAPI.askReleaseReviewAssistant(releaseId, { question, history });
      updateAssistantChat(releaseId, {
        messages: [...nextMessages, { role: 'assistant', content: data.answer || 'No answer returned.' }],
        loading: false,
      });
    } catch (err) {
      console.error('Failed to ask review assistant:', err);
      updateAssistantChat(releaseId, {
        messages: [...nextMessages, { role: 'assistant', content: 'The review assistant is unavailable. Use the visible evidence and escalate to a higher up if you are unsure.' }],
        loading: false,
      });
    }
  };

  const saveQueueSettings = async (release) => {
    const draft = queueDrafts[release.id] || {
      priority: release.admin_priority || 'normal',
      admin_internal_notes: release.admin_internal_notes || '',
    };
    setActionLoading(true);
    try {
      await adminAPI.updateQueueSettings(release.id, {
        priority: draft.priority,
        admin_internal_notes: draft.admin_internal_notes,
      });
      await loadQueue();
    } catch (err) {
      console.error('Failed to update queue settings:', err);
    } finally {
      setActionLoading(false);
    }
  };

  const filteredReleases = useMemo(() => {
    const query = search.trim().toLowerCase();
    const priorityRank = { urgent: 0, high: 1, normal: 2, low: 3 };

    return [...releases]
      .filter((release) => {
        if (!query) return true;
        return String(release.title || '').toLowerCase().includes(query) ||
          String(release.upc || '').toLowerCase().includes(query) ||
          String(release.isrc || '').toLowerCase().includes(query) ||
          release.tracks?.some(track => String(track.isrc || '').toLowerCase().includes(query)) ||
          release.primary_artists?.some((artist) => artist.toLowerCase().includes(query)) ||
          release.owner?.plan?.toLowerCase().includes(query) ||
          release.label_name?.toLowerCase().includes(query);
      })
      .sort((left, right) => {
        const leftAccountPriority = getAccountPriorityRank(left.owner);
        const rightAccountPriority = getAccountPriorityRank(right.owner);
        if (leftAccountPriority !== rightAccountPriority) return leftAccountPriority - rightAccountPriority;

        const leftPriority = priorityRank[(left.admin_priority || 'normal').toLowerCase()] ?? 2;
        const rightPriority = priorityRank[(right.admin_priority || 'normal').toLowerCase()] ?? 2;
        if (leftPriority !== rightPriority) return leftPriority - rightPriority;

        const leftRank = getPlanSortRank(left.owner?.plan);
        const rightRank = getPlanSortRank(right.owner?.plan);
        if (leftRank !== rightRank) return leftRank - rightRank;

        const leftReleaseDate = left.release_date || '9999-12-31';
        const rightReleaseDate = right.release_date || '9999-12-31';
        if (leftReleaseDate !== rightReleaseDate) return leftReleaseDate.localeCompare(rightReleaseDate);

        return (left.created_at || '').localeCompare(right.created_at || '');
      });
  }, [releases, search]);

  const visibleQueue = isAdminWorkspace ? filteredReleases.filter(release => matchesQueueView(release, queueView)) : filteredReleases;
  const activeReview = visibleQueue.find(release => release.id === activeReviewId) || visibleQueue[0];
  const reviewCards = isAdminWorkspace ? (activeReview ? [activeReview] : []) : filteredReleases;
  const selectQueueReview = (releaseId) => {
    setActiveReviewId(releaseId);
    requestAnimationFrame(() => reviewPanelRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  };

  const buildSplitSummary = (release) => {
    const collaboratorSplits = Array.isArray(release?.collaborator_splits) ? release.collaborator_splits : [];
    if (collaboratorSplits.length === 0) {
      return 'Owner keeps 100%';
    }

    const ownerShare = release?.owner_split_percent ?? Math.max(0, 100 - collaboratorSplits.reduce((sum, split) => sum + Number(split.share_percent || 0), 0));
    return [`Owner ${Number(ownerShare || 0).toFixed(2)}%`]
      .concat(collaboratorSplits.map((split) => `${split.email} ${Number(split.share_percent || 0).toFixed(2)}%`))
      .join(' • ');
  };

  const renderAcoustIdInsight = (release) => {
    const acoustIdInsight = getAcoustIdInsight(release);
    if (!acoustIdInsight) {
      return null;
    }

    return (
      <div className="mb-4 rounded-lg border border-white/10 bg-surface-elevated p-3">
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
                : acoustIdInsight.source === 'free_ai'
                  ? 'Free AI Check'
                  : acoustIdInsight.source === 'audio_qc'
                    ? 'Audio QC Insight'
                    : acoustIdInsight.source === 'similarity'
                      ? 'Similarity Insight'
                      : 'Chromaprint Insight'}
        </p>
        {acoustIdInsight.track_number && (
          <p className="text-xs text-gray-400 mb-2">
            Track {acoustIdInsight.track_number}{acoustIdInsight.track_title ? ` • ${acoustIdInsight.track_title}` : ''}
          </p>
        )}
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
        ) : acoustIdInsight.source === 'chromaprint' && acoustIdInsight.status === 'unavailable' ? (
          <>
            <p className="text-sm text-white">Chromaprint catalog is unavailable until it is reconfigured.</p>
            <p className="text-xs text-amber-200 mt-2 whitespace-pre-wrap break-words">{acoustIdInsight.reason}</p>
            {acoustIdInsight.support_action && (
              <p className="text-xs text-gray-400 mt-2">{acoustIdInsight.support_action}</p>
            )}
          </>
        ) : acoustIdInsight.source === 'metadata_match' && acoustIdInsight.status === 'unavailable' ? (
          <>
            <p className="text-sm text-white">Metadata lookups are unavailable until catalog credentials are configured.</p>
            <p className="text-xs text-amber-200 mt-2 whitespace-pre-wrap break-words">{acoustIdInsight.reason}</p>
            {acoustIdInsight.support_action && (
              <p className="text-xs text-gray-400 mt-2">{acoustIdInsight.support_action}</p>
            )}
          </>
        ) : acoustIdInsight.source === 'metadata_match' ? (
          <>
            <p className="text-sm text-white">Platform metadata found a possible catalog match.</p>
            <p className="text-xs text-red-300 mt-2 whitespace-pre-wrap break-words">{acoustIdInsight.reason}</p>
            {acoustIdInsight.provider && (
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
          </>
        ) : acoustIdInsight.source === 'chromaprint' ? (
          <>
            <p className="text-sm text-white">Chromaprint found a possible fingerprint match.</p>
            <p className="text-xs text-red-300 mt-2 whitespace-pre-wrap break-words">{acoustIdInsight.reason}</p>
          </>
        ) : acoustIdInsight.source === 'free_ai' ? (
          <>
            <p className="text-sm text-white">The free metadata checker found a release risk to review.</p>
            <p className="text-xs text-amber-200 mt-2 whitespace-pre-wrap break-words">{acoustIdInsight.reason}</p>
            {Array.isArray(acoustIdInsight.findings) && acoustIdInsight.findings.length > 1 && (
              <ul className="mt-2 space-y-1 text-xs text-gray-300">
                {acoustIdInsight.findings.slice(1).map((finding) => (
                  <li key={finding}>• {finding}</li>
                ))}
              </ul>
            )}
          </>
        ) : acoustIdInsight.source === 'video_text_ai' ? (
          <>
            <p className="text-sm text-white">{getVideoScanHeadline(acoustIdInsight)}</p>
            <p className={`text-xs mt-2 whitespace-pre-wrap break-words ${
              acoustIdInsight.status === 'passed'
                ? 'text-emerald-300'
                : acoustIdInsight.status === 'unavailable'
                  ? 'text-gray-400'
                  : 'text-amber-200'
            }`}>
              {acoustIdInsight.reason || acoustIdInsight.error || 'Sampled frame scan completed.'}
            </p>
            {(acoustIdInsight.provider || acoustIdInsight.model) && (
              <p className="text-xs text-gray-400 mt-2">
                {acoustIdInsight.provider ? `Provider: ${acoustIdInsight.provider}` : null}
                {acoustIdInsight.provider && acoustIdInsight.model ? ' · ' : null}
                {acoustIdInsight.model ? `Model: ${acoustIdInsight.model}` : null}
              </p>
            )}
            {getVideoScanSupportNote(acoustIdInsight) && (
              <p className="text-xs text-gray-400 mt-2 whitespace-pre-wrap break-words">
                Admin note: {getVideoScanSupportNote(acoustIdInsight)}
              </p>
            )}
            {acoustIdInsight.status !== 'unavailable' && Array.isArray(acoustIdInsight.visible_text_samples) && acoustIdInsight.visible_text_samples.length > 0 && (
              <p className="text-xs text-gray-400 mt-2 whitespace-pre-wrap break-words">
                Text samples: {acoustIdInsight.visible_text_samples.join(' • ')}
              </p>
            )}
          </>
        ) : acoustIdInsight.source === 'audio_qc' ? (
          <>
            <p className="text-sm text-white">Audio QC found a playback or mastering issue to review.</p>
            <p className="text-xs text-amber-200 mt-2 whitespace-pre-wrap break-words">{acoustIdInsight.reason}</p>
            {Array.isArray(acoustIdInsight.findings) && acoustIdInsight.findings.length > 1 && (
              <ul className="mt-2 space-y-1 text-xs text-gray-300">
                {acoustIdInsight.findings.slice(1).map((finding) => (
                  <li key={finding}>• {finding}</li>
                ))}
              </ul>
            )}
          </>
        ) : acoustIdInsight.source === 'similarity' ? (
          <>
            <p className="text-sm text-white">Cross-track duplicate or similarity risk was detected.</p>
            <p className="text-xs text-red-300 mt-2 whitespace-pre-wrap break-words">{acoustIdInsight.reason}</p>
          </>
        ) : acoustIdInsight.source === 'video_qc' ? (
          <>
            <p className="text-sm text-white">
              {acoustIdInsight.status === 'passed'
                ? 'Video inspection passed.'
                : 'Video inspection found a file issue to review.'}
            </p>
            <p className={`text-xs mt-2 whitespace-pre-wrap break-words ${acoustIdInsight.status === 'passed' ? 'text-emerald-300' : 'text-red-300'}`}>
              {acoustIdInsight.reason || acoustIdInsight.error || 'Video file inspection completed.'}
            </p>
          </>
        ) : acoustIdInsight.source === 'pipeline' ? (
          <>
            <p className="text-sm text-white">The moderation pipeline found evidence that still needs review.</p>
            <p className="text-xs text-amber-200 mt-2 whitespace-pre-wrap break-words">
              {acoustIdInsight.reason || acoustIdInsight.error || 'Audio verification completed.'}
            </p>
          </>
        ) : (
          <>
            <p className="text-sm text-white">
              Probe failed before a match could be identified.
            </p>
            <p className={`text-xs mt-2 whitespace-pre-wrap break-words ${
              acoustIdInsight.source === 'pipeline' && acoustIdInsight.status !== 'source_mismatch'
                ? 'text-amber-200'
                : 'text-red-300'
            }`}>
              {acoustIdInsight.reason || acoustIdInsight.error || 'Audio verification completed.'}
            </p>
          </>
        )}
      </div>
    );
  };

  const renderModerationChecks = (release) => {
    const checks = getModerationChecks(release);
    const scanDecision = release?.moderation_details?.scan_decision;
    if (checks.length === 0) {
      return null;
    }

    return (
      <div className="mt-3 rounded bg-surface-elevated border border-white/5 p-3">
        <p className="text-xs text-gray-500 mb-2 uppercase tracking-[0.2em]">Moderation Checks</p>
        {scanDecision && (
          <div className="mb-3 rounded border border-[#0070f3]/20 bg-[#0070f3]/5 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs uppercase tracking-[0.18em] text-[#66a8ff]">Audio Source Decision</p>
              <span className="text-[11px] uppercase tracking-[0.18em] text-gray-300">
                {formatScanDecisionStatus(scanDecision.scan_status)}
              </span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => handleRescanModeration(release.id)}
                disabled={actionLoading}
                className="h-7 px-2 text-xs text-gray-300 hover:text-white hover:bg-white/5"
                title="Refresh moderation evidence"
              >
                <RefreshCw className="w-3.5 h-3.5 mr-1" />
                Rescan
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => handleManualChromaprintScan(release.id)}
                disabled={actionLoading}
                className="h-7 px-2 text-xs text-gray-300 hover:text-white hover:bg-white/5"
                title="Run a manual 20-second Chromaprint scan"
              >
                <Search className="w-3.5 h-3.5 mr-1" />
                Chromaprint
              </Button>
            </div>
            <p className="text-sm text-white mt-2">{scanDecision.reason || 'Audio verification completed.'}</p>
            <p className="text-xs text-gray-400 mt-1">
              {typeof scanDecision.confidence === 'number' ? `Confidence score ${Math.max(0.1, Math.min(1, scanDecision.confidence)).toFixed(2)} / 1.00` : 'Confidence unavailable'}
              {Array.isArray(scanDecision.sources_checked) && scanDecision.sources_checked.length > 0 ? ` • Sources: ${scanDecision.sources_checked.join(', ')}` : ''}
            </p>
          </div>
        )}
        <div className="space-y-2">
          {checks.map((check) => (
            <div key={check.key} className="rounded border border-white/5 bg-black/10 px-3 py-2">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm text-white">{check.label}</p>
                <span className={`text-[11px] uppercase tracking-[0.18em] ${
                  check.status === 'flagged'
                    ? 'text-red-300'
                    : check.status === 'unavailable'
                      ? 'text-amber-200'
                    : check.status === 'pending'
                      ? 'text-amber-200'
                      : 'text-emerald-300'
                }`}>
                  {check.status === 'flagged'
                    ? 'Flagged'
                    : check.status === 'unavailable'
                      ? 'Unavailable'
                      : check.status === 'pending'
                        ? 'Pending'
                        : 'Passed'}
                </span>
              </div>
              <p className="text-xs text-gray-400 mt-1">{check.summary}</p>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderAutomatedReviewSummary = (release) => {
    const checks = getModerationChecks(release);
    const issues = checks.filter((check) => check.status !== 'passed');
    const passedCount = checks.filter((check) => check.status === 'passed').length;
    const scanDecision = release?.moderation_details?.scan_decision;
    if (checks.length === 0 && !scanDecision) return null;

    return (
      <div className={`mb-4 rounded-lg border p-4 ${issues.length > 0 ? 'border-amber-400/25 bg-amber-400/5' : 'border-emerald-400/25 bg-emerald-400/5'}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className={`h-4 w-4 ${issues.length > 0 ? 'text-amber-300' : 'text-emerald-300'}`} />
            <p className="text-xs uppercase tracking-[0.2em] text-gray-300">Automated pre-review</p>
          </div>
          <span className={`text-xs font-semibold ${issues.length > 0 ? 'text-amber-200' : 'text-emerald-300'}`}>
            {issues.length > 0 ? `${issues.length} item${issues.length === 1 ? '' : 's'} need attention` : `${passedCount} checks passed`}
          </span>
        </div>
        {issues.length > 0 ? (
          <div className="mt-3 space-y-2">
            {issues.map((issue) => (
              <div key={issue.key} className="rounded border border-amber-300/15 bg-black/20 px-3 py-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium text-white">{issue.label}</p>
                  <span className={`text-[10px] uppercase tracking-[0.16em] ${issue.status === 'flagged' ? 'text-red-300' : 'text-amber-200'}`}>
                    {issue.status === 'flagged' ? 'Flagged' : issue.status === 'unavailable' ? 'Unavailable' : 'Pending'}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-5 text-gray-300">{issue.summary}</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-2 text-sm text-emerald-100">Audio, source-match, metadata, and file checks passed. An authorized staff member must still approve this release manually.</p>
        )}
      </div>
    );
  };

  const selectedRejectTracks = useMemo(() => getQueueRejectTracks(selectedRelease), [selectedRelease]);
  const activeRejectTrack = selectedRejectTracks[rejectTrackIndex] || selectedRejectTracks[0] || null;
  const rejectReasonPresets = useMemo(
    () => getQueueRejectReasonPresets(selectedRelease, activeRejectTrack),
    [selectedRelease, activeRejectTrack],
  );

  const renderVevoChannelReview = (release) => {
    const reviewStatus = (release.review_status || 'pending').toUpperCase();
    const isApproved = reviewStatus === 'APPROVED';
    const isRejected = reviewStatus === 'REJECTED';
    return (
      <div key={release.id} className="rounded-lg border border-white/10 bg-surface p-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <h4 className="text-white font-semibold">{release.title}</h4>
              <span className={`px-3 py-1 rounded-full text-xs font-medium ${
                isApproved
                  ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/30'
                  : isRejected
                    ? 'bg-red-500/10 text-red-300 border border-red-500/30'
                    : 'bg-amber-500/10 text-amber-200 border border-amber-500/30'
              }`}>
                {reviewStatus}
              </span>
            </div>
            <p className="text-sm text-gray-400">{release.artist_name || release.contact_name || release.user_email || 'Unknown artist'}</p>
            <p className="text-xs text-gray-500 mt-1">
              {release.review_notes || 'No review notes yet.'}
            </p>
            {release.vevo_channel_name && (
              <p className="text-xs text-gray-400 mt-2 break-all">
                TRB channel name: {release.vevo_channel_name}
              </p>
            )}
            <p className="text-xs text-gray-500 mt-2">
              {release.reviewed_at
                ? `Reviewed: ${new Date(release.reviewed_at).toLocaleString()}`
                : 'Waiting on admin review'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => handleUpdateVevoChannel(release.id, 'pending')}
              disabled={vevoActionLoading === release.id}
              className="border-white/10 text-gray-200 hover:bg-white/5"
            >
              Pending
            </Button>
            <Button
              size="sm"
              onClick={() => handleUpdateVevoChannel(release.id, 'approved')}
              disabled={vevoActionLoading === release.id}
              className="bg-emerald-500 hover:bg-emerald-400 text-black"
            >
              Approve
            </Button>
            <Button
              size="sm"
              onClick={() => handleUpdateVevoChannel(release.id, 'rejected')}
              disabled={vevoActionLoading === release.id}
              className="bg-red-500 hover:bg-red-400 text-white"
            >
              Reject
            </Button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <Layout>
      <div className={isAdminWorkspace ? "trb-release-workspace" : "max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8"}>
        {/* Header */}
        <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#0070f3]/20 flex items-center justify-center">
              <ClipboardList className="w-5 h-5 text-[#0070f3]" />
            </div>
            <div>
              <h1 className="font-unbounded text-2xl font-bold text-white" data-testid="admin-queue-title">
                {sandboxMode ? 'Sandbox Test Queue' : isVideoQueue ? 'TRB Video Queue' : 'Release Queue'}
              </h1>
              <p className="text-gray-400 text-sm">
                {sandboxMode
                  ? 'Review hidden Delivery API sandbox test releases before API delivery testing.'
                  : isVideoQueue
                  ? 'Review pending TRB video releases, preview the master, and clear the queue.'
                  : 'Review and approve pending releases'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            {isAdminWorkspace && <Button type="button" variant="outline" onClick={loadQueue} disabled={loading} className="border-white/10 text-white hover:bg-white/5"><RefreshCw className="w-4 h-4 mr-2"/> Refresh queue</Button>}
            <Button
              type="button"
              onClick={handleRescanAllInQueue}
              disabled={bulkRescanLoading || loading}
              variant="outline"
              className="border-white/10 text-white hover:bg-white/5"
            >
              {bulkRescanLoading ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4 mr-2" />
              )}
              Rescan All In Queue
            </Button>
          </div>
        </div>

        {!sandboxMode && !isVideoQueue && (isAdminWorkspace ? (
          <details className="trb-release-settings"><summary>Auto Review settings <span>Configure review rules and automated delivery</span></summary><div className="trb-release-settings-content"><ReleaseAutoReviewControls onChange={loadQueue} /></div></details>
        ) : <ReleaseAutoReviewControls onChange={loadQueue} />)}

        {!sandboxMode && <div className="mb-6 inline-flex rounded-lg border border-white/10 bg-surface p-1">
          <Button
            type="button"
            variant="ghost"
            onClick={() => setQueueType('music')}
            className={!isVideoQueue ? 'bg-[#0070f3] text-white hover:bg-[#328bf6]' : 'text-gray-400 hover:text-white'}
          >
            Music
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => setQueueType('video')}
            className={isVideoQueue ? 'bg-amber-500 text-black hover:bg-amber-400' : 'text-gray-400 hover:text-white'}
          >
            TRB Video
          </Button>
        </div>}

        {!sandboxMode && !isVideoQueue && (
          <div className="mb-6 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-300">Automated music review</p>
                <p className="mt-1 text-sm text-gray-300">Complete, validated live API uploads enter review automatically. Auto Review follows the settings above; anything needing additional review stays here for staff.</p>
              </div>
              <span className="mt-2 w-fit rounded-full border border-white/10 bg-black/30 px-3 py-1 text-xs text-gray-300 sm:mt-0">Staff handles additional review</span>
            </div>
          </div>
        )}

        {isVideoQueue && (
          <div className="mb-6 rounded-xl border border-amber-500/20 bg-amber-500/5 p-5">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-amber-300">TRB Channel Review</p>
                <h3 className="text-xl font-semibold text-white">Approve, reject, or return to pending</h3>
              </div>
              <span className="text-sm text-gray-400">{vevoSignups.length} request{vevoSignups.length === 1 ? '' : 's'}</span>
            </div>
            {vevoLoading ? (
              <div className="flex items-center justify-center py-10">
                <Loader2 className="w-7 h-7 animate-spin text-amber-300" />
              </div>
            ) : vevoSignups.length === 0 ? (
              <p className="text-sm text-gray-400">No TRB Managed Channel requests found.</p>
            ) : (
              <div className="space-y-3">
                {vevoSignups.map((release) => renderVevoChannelReview(release))}
              </div>
            )}
          </div>
        )}

        {/* Search */}
        <div className="relative mb-6">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search releases, artists, UPC or ISRC..."
            className="pl-10 bg-surface border-white/10 text-white max-w-md"
            data-testid="queue-search"
          />
        </div>

        {isAdminWorkspace && <div ref={reviewInboxRef} className="trb-approval-anchor"><QueueReviewNavigator releases={releases} visible={visibleQueue} view={queueView} setView={setQueueView} selected={activeReview} onSelect={selectQueueReview} formatAge={formatQueueAge} moderationConfig={moderationConfig} loading={loading} now={queueAgeNow} /></div>}

        {/* Queue */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
          </div>
        ) : visibleQueue.length === 0 ? (
          <div className="text-center py-20">
            <CheckCircle2 className="w-16 h-16 text-emerald-500/50 mx-auto mb-4" />
            <h3 className="text-xl font-semibold text-white mb-2">{isAdminWorkspace && releases.length ? "No matching submissions" : "Queue is empty"}</h3>
            <p className="text-gray-400">
              {isAdminWorkspace && releases.length ? 'Try another review category or search to see pending releases.' : sandboxMode ? 'No Delivery API sandbox test releases are pending approval at this time' : isVideoQueue ? 'No video releases pending approval at this time' : 'No releases pending approval at this time'}
            </p>
          </div>
        ) : (
          <div ref={reviewPanelRef} className={isAdminWorkspace ? "trb-release-review-panel space-y-4" : "space-y-4"}>
            {reviewCards.map((release, i) => {
              const artworkUrl = release.download_artwork_url || release.artwork_url || release.artwork_external_url;
              const isVideoRelease = (release.distribution_mode || '').toLowerCase() === 'video';
              const videoPreviewUrl = release.video_preview_url || release.download_video_url;
              const scanDecision = release?.moderation_details?.scan_decision;
              const shLabsSignal = getShLabsQueueSignal(release);
              const completedApprovalChecklist = approvalChecklists[release.id] || [];
              const isApprovalChecklistComplete = completedApprovalChecklist.length === approvalChecklistKeys.length;
              const isApprovalReady = isApprovalChecklistComplete;
              const editChangeSummary = Array.isArray(release.edit_change_summary) ? release.edit_change_summary : [];
              const hasEditChangeSummary = editChangeSummary.length > 0;
              const coverBlocked = release.is_cover_song && release.cover_song_license_payment_status !== 'paid';
              const decisionActions = (
                <div className="flex lg:flex-col gap-3">
                  <Button
                    onClick={() => handleApprove(release)}
                    disabled={actionLoading || coverBlocked || !isApprovalReady}
                    className={`flex-1 lg:flex-none text-white ${isApprovalReady ? 'bg-emerald-500 hover:bg-emerald-600' : 'bg-white/10 text-gray-400 hover:bg-white/10'}`}
                    data-testid={`approve-${release.id}`}
                  >
                    <CheckCircle2 className="w-4 h-4 mr-2" />
                    Approve
                  </Button>
                  {approvalErrors[release.id] && (
                    <p className="basis-full text-sm text-red-300" role="alert">{approvalErrors[release.id]}</p>
                  )}
                  {release.moderation_status === 'FLAGGED' ? (
                    <>
                      <Button
                        onClick={() => openRejectDialog(release)}
                        disabled={actionLoading}
                        variant="outline"
                        className="flex-1 lg:flex-none border-red-500/50 text-red-400 hover:bg-red-500/10"
                        data-testid={`reject-${release.id}`}
                      >
                        <XCircle className="w-4 h-4 mr-2" />
                        Needs Fixes
                      </Button>
                      {['requested', 'responded'].includes(release.verification_status) ? (
                        <Button
                          onClick={() => handleAcceptVerification(release.id)}
                          disabled={actionLoading}
                          variant="outline"
                          className="flex-1 lg:flex-none border-[#0070f3]/50 text-[#0070f3] hover:bg-[#0070f3]/10"
                          data-testid={`accept-verification-${release.id}`}
                        >
                          <CheckCircle2 className="w-4 h-4 mr-2" />
                          Accept Verification
                        </Button>
                      ) : (
                        <Button
                          onClick={() => handleRequestVerification(release.id)}
                          disabled={actionLoading}
                          variant="outline"
                          className="flex-1 lg:flex-none border-amber-500/50 text-amber-300 hover:bg-amber-500/10"
                          data-testid={`request-verification-${release.id}`}
                        >
                          <XCircle className="w-4 h-4 mr-2" />
                          Verification Required
                        </Button>
                      )}
                      <Button
                        onClick={() => handleEscalateToHigherUp(release)}
                        disabled={actionLoading}
                        variant="outline"
                        className="flex-1 lg:flex-none border-amber-400/50 text-amber-200 hover:bg-amber-500/10"
                        data-testid={`escalate-${release.id}`}
                      >
                        <Flag className="w-4 h-4 mr-2" />
                        Escalate to a Higher Up
                      </Button>
                    </>
                  ) : (
                    <Button
                      onClick={() => openRejectDialog(release)}
                      disabled={actionLoading}
                      variant="outline"
                      className="flex-1 lg:flex-none border-red-500/50 text-red-400 hover:bg-red-500/10"
                      data-testid={`reject-${release.id}`}
                    >
                      <XCircle className="w-4 h-4 mr-2" />
                      Needs Fixes
                    </Button>
                  )}
                  <Button
                    onClick={() => handleDelete(release.id, release.title)}
                    disabled={actionLoading}
                    variant="ghost"
                    className="flex-1 lg:flex-none text-gray-500 hover:text-red-400 hover:bg-red-500/10"
                    data-testid={`delete-${release.id}`}
                  >
                    <Trash2 className="w-4 h-4 mr-2" />
                    Mark Taken Down
                  </Button>
                </div>
              );

              return (
              <motion.div
                key={release.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: isAdminWorkspace ? 0 : i * 0.05 }}
                className={isAdminWorkspace ? "trb-approval-dashboard" : "p-6 rounded-lg bg-surface border border-white/10"}
                data-testid={`queue-item-${release.id}`}
              >
                {isAdminWorkspace && (
                  <ApprovalReviewHeader release={release} queue={visibleQueue} selectReview={selectQueueReview}
                    returnToQueue={() => reviewInboxRef.current?.scrollIntoView({ block: 'start' })}
                    status={moderationConfig[release.moderation_status]?.label || release.moderation_status || 'Pending Scan'}
                    age={formatQueueAge(release, queueAgeNow)} />
                )}
                <div className={isAdminWorkspace ? "trb-approval-grid" : undefined}>
                <div className={isAdminWorkspace ? "trb-approval-main" : undefined}>
                <div id={isAdminWorkspace ? reviewSectionIds.evidence : undefined}
                  tabIndex={isAdminWorkspace ? -1 : undefined}
                  className={isAdminWorkspace ? "trb-approval-section trb-approval-anchor" : undefined}>
                {isAdminWorkspace && <h3>Moderation and evidence</h3>}
                {release.moderation_status && (
                  <div className="mb-4 flex flex-wrap items-center gap-2">
                    <span className={`px-3 py-1 rounded-full text-xs font-medium ${moderationConfig[release.moderation_status]?.className || moderationConfig.PENDING.className}`}>
                      {moderationConfig[release.moderation_status]?.label || release.moderation_status}
                    </span>
                    {(release.edit_pending_review || hasEditChangeSummary) && (
                      <span className="px-3 py-1 rounded-full text-xs font-medium bg-[#0070f3]/10 text-[#66a8ff] border border-[#0070f3]/30">
                        Edited Release
                      </span>
                    )}
                    {release.moderation_reason && (
                      <span className="text-xs text-red-300">{release.moderation_reason}</span>
                    )}
                    {release.verification_status === 'requested' && (
                      <span className="text-xs text-amber-300">Verification required email sent</span>
                    )}
                    {release.verification_status === 'responded' && (
                      <span className="text-xs text-emerald-300">Verification response received</span>
                    )}
                    {release.senior_review_status === 'escalated' && (
                      <span className="text-xs text-amber-200">Escalated to higher-up review</span>
                    )}
                    {shLabsSignal && (
                      <span className={`px-3 py-1 rounded-full text-xs font-medium border ${shLabsSignal.status === 'ai_detected' ? 'border-amber-400/30 bg-amber-400/10 text-amber-200' : 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'}`}>
                        SH Labs: {shLabsSignal.status === 'ai_detected' ? 'AI signal — review' : shLabsSignal.status === 'human_likely' ? 'Human-likely' : 'Scanning'}
                      </span>
                    )}
                  </div>
                )}
                {!isVideoQueue && (
                  <div className="mb-4 rounded-lg border border-[#0070f3]/20 bg-[#0070f3]/5 px-3 py-2 text-sm text-[#9fc8ff]" data-testid={`queue-age-${release.id}`}>
                    <span className="font-semibold">Queue age:</span> {formatQueueAge(release, queueAgeNow)}
                    {release.edit_submitted_at && <span className="ml-2 text-xs text-gray-400">(based on latest resubmission)</span>}
                  </div>
                )}
                {!sandboxMode && !isVideoQueue && <ReleaseAutoReviewDecision release={release} onChange={loadQueue} />}
                {renderAutomatedReviewSummary(release)}
                {renderAcoustIdInsight(release)}
                {release.verification_status === 'responded' && release.verification_response_message && (
                  <div className="mb-4 rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3">
                    <p className="text-xs uppercase tracking-[0.2em] text-emerald-300/80 mb-2">Verification Response</p>
                    <p className="text-sm text-emerald-100 whitespace-pre-wrap">
                      {release.verification_response_message}
                    </p>
                  </div>
                )}
                {release.is_cover_song && release.cover_song_license_payment_status === 'paid' && (
                  <div className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-4">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-300">Cover Licensing Paid</p>
                        <p className="mt-1 text-sm font-semibold text-white">Start filing the mechanical license for this release.</p>
                        <p className="mt-1 text-xs text-amber-100/70">
                          Filing status: {(release.cover_song_license_filing_status || 'filing_required').replace(/_/g, ' ')}
                        </p>
                      </div>
                      <div className="text-left text-xs text-amber-100/80 sm:text-right">
                        <p>{release.cover_song_license_amount_total ? `$${(Number(release.cover_song_license_amount_total) / 100).toFixed(2)} paid` : 'Payment confirmed'}</p>
                        {release.cover_song_license_paid_at && <p className="mt-1">{new Date(release.cover_song_license_paid_at).toLocaleString()}</p>}
                      </div>
                    </div>
                  </div>
                )}
                {hasEditChangeSummary && (
                  <div className="mb-4 rounded-lg border border-[#0070f3]/20 bg-[#0070f3]/5 p-3">
                    <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff] mb-2">Resubmitted Edit Changes</p>
                    <div className="space-y-2">
                      {editChangeSummary.map((change) => (
                        <div key={`${release.id}-${change.field}`} className="rounded border border-white/5 bg-black/20 p-2">
                          <p className="text-sm font-medium text-white">{change.label}</p>
                          <div className="mt-2 grid gap-3 lg:grid-cols-2">
                            <div className="rounded-lg border border-white/6 bg-black/20 p-3">
                              <p className="text-[11px] uppercase tracking-[0.18em] text-gray-500">Before</p>
                              <EditChangeValue value={change.before} tone="before" />
                            </div>
                            <div className="rounded-lg border border-[#0070f3]/15 bg-[#0070f3]/[0.04] p-3">
                              <p className="text-[11px] uppercase tracking-[0.18em] text-[#66a8ff]">After</p>
                              <EditChangeValue value={change.after} tone="after" />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {isAdminWorkspace && renderModerationChecks(release)}
                </div>
                <div className={isAdminWorkspace ? undefined : "flex flex-col lg:flex-row lg:items-center gap-6"}>
                  <div id={isAdminWorkspace ? reviewSectionIds.release : undefined}
                    tabIndex={isAdminWorkspace ? -1 : undefined}
                    className={isAdminWorkspace ? "trb-approval-section trb-approval-anchor trb-approval-assets" : "contents"}>
                  {isAdminWorkspace && <h3>Release and assets</h3>}
                  {/* Artwork */}
                  <div className="w-24 h-24 rounded bg-surface-elevated flex items-center justify-center shrink-0 overflow-hidden border border-white/10">
                    {artworkUrl ? (
                      <a href={artworkUrl} target="_blank" rel="noreferrer" className="block h-full w-full" title="Open full artwork">
                        <img src={artworkUrl} alt={`Artwork for ${release.title}`} className="h-full w-full object-cover" />
                      </a>
                    ) : (
                      <Music className="w-10 h-10 text-gray-500" />
                    )}
                  </div>

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <h3 className="font-unbounded font-semibold text-white text-lg mb-1">
                      {release.title}
                    </h3>
                    <div className="flex flex-wrap items-center gap-2 mb-3">
                      {hasPartnerReviewLane(release.owner) && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] uppercase tracking-[0.18em] bg-purple-500/15 text-purple-200 border border-purple-400/20">
                          Priority Pending
                        </span>
                      )}
                      <AccountPriorityBadge level={(release.owner?.account_priority_level || 'default').toLowerCase()} />
                      {release.distrogrid_tenant_id ? (
                        <span
                          className="px-2 py-0.5 rounded-full text-[11px] uppercase tracking-[0.18em] bg-[#0070f3]/10 text-[#66a8ff] border border-[#0070f3]/20"
                          title="Submitted through a DistroGrid portal and approved by that label"
                        >
                          DistroGrid · {release.distrogrid_tenant_name || 'Label'} · Label approved
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[11px] uppercase tracking-[0.18em] bg-[#0070f3]/10 text-[#66a8ff] border border-[#0070f3]/20">
                          {formatPlanLabel(release.owner?.plan)}
                        </span>
                      )}
                      {release.is_cover_song && (
                        <span className={`px-2 py-0.5 rounded-full text-[11px] uppercase tracking-[0.18em] border ${
                          release.cover_song_license_payment_status === 'paid'
                            ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-300'
                            : 'border-red-400/30 bg-red-500/10 text-red-300'
                        }`}>
                          {release.cover_song_license_payment_status === 'paid' ? 'Cover License Paid' : 'Cover Payment Missing'}
                        </span>
                      )}
                      {release.apple_motion_artwork_enabled && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] uppercase tracking-[0.18em] bg-white/10 text-gray-200 border border-white/15">
                          Apple Motion Art
                        </span>
                      )}
                      {isPartnerOwner(release.owner) && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] uppercase tracking-[0.18em] bg-purple-500/15 text-purple-200 border border-purple-400/20">
                          Partner
                        </span>
                      )}
                      {release.owner?.role && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] uppercase tracking-[0.18em] bg-white/5 text-gray-400 border border-white/10">
                          {release.owner.role.replace(/_/g, ' ')}
                        </span>
                      )}
                    </div>
                    <p className="text-[#0070f3] mb-2">
                      {release.primary_artists?.join(', ')}
                    </p>
                    
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                      <div>
                        <span className="text-gray-500">Genre</span>
                        <p className="text-white">{release.genre}{release.secondary_genre ? ` / ${release.secondary_genre}` : ''}</p>
                      </div>
                      <div>
                        <span className="text-gray-500">Language</span>
                        <p className="text-white">{release.language || '—'}</p>
                      </div>
                      <div>
                        <span className="text-gray-500">Release Date</span>
                        <p className="text-white">{release.release_date}</p>
                      </div>
                      <div>
                        <span className="text-gray-500">Label</span>
                        <p className="text-white">{release.label_name}</p>
                      </div>
                      <div>
                        <span className="text-gray-500">UPC</span>
                        <p className="text-white font-mono text-xs">{sanitizeDisplayCode(release.upc)}</p>
                      </div>
                    </div>

                    <div className="mt-3 grid md:grid-cols-2 gap-3 text-xs">
                      <div className="rounded bg-surface-elevated border border-white/5 p-3">
                        <p className="text-gray-500 uppercase tracking-[0.2em] mb-1">Compliance</p>
                        <p className="text-white">Explicit: {(release.is_explicit || release.explicit) ? 'YES' : 'NO'}</p>
                        <p className="text-white">Rights Certified: {release.rights_certified ? 'YES' : 'NO'}</p>
                        {release.is_cover_song && (
                          <p className={release.cover_song_license_payment_status === 'paid' ? 'text-emerald-300' : 'text-red-300'}>
                            Cover License Payment: {(release.cover_song_license_payment_status || 'unpaid').toUpperCase()}
                          </p>
                        )}
                        {release.rights_certified_at && (
                          <p className="text-gray-400 mt-1">Signed: {new Date(release.rights_certified_at).toLocaleString()}</p>
                        )}
                        {release.rights_certified_ip && (
                          <p className="text-gray-400">IP: {release.rights_certified_ip}</p>
                        )}
                      </div>
                      <div className="rounded bg-surface-elevated border border-white/5 p-3">
                        <p className="text-gray-500 uppercase tracking-[0.2em] mb-1">Branding & Splits</p>
                        <p className="text-white">Parent Label: {release.parent_label_name || 'The Record Base'}</p>
                        <p className="text-white">Sublabel: {release.sublabel_name || 'None'}</p>
                        <p className="text-gray-400 mt-1">{buildSplitSummary(release)}</p>
                      </div>
                      <div className="rounded bg-surface-elevated border border-white/5 p-3">
                        <p className="text-gray-500 uppercase tracking-[0.2em] mb-1">Account Risk</p>
                        <p className={`font-medium ${release.owner?.risk_profile?.tier === 'high' ? 'text-red-300' : release.owner?.risk_profile?.tier === 'medium' ? 'text-amber-200' : 'text-emerald-300'}`}>
                          {release.owner?.risk_profile ? `${release.owner.risk_profile.label}: ${release.owner.risk_profile.score}/100` : 'Risk profile unavailable'}
                        </p>
                        {release.owner?.risk_profile?.reasons?.slice(0, 2).map((reason) => (
                          <p key={reason} className="mt-1 text-gray-400">{reason}</p>
                        ))}
                      </div>
                    </div>

                    {release.is_transfer && (
                      <div className="mt-3 rounded bg-surface-elevated border border-white/5 p-3 text-xs">
                        <p className="text-gray-500 uppercase tracking-[0.2em] mb-1">Migration Metadata</p>
                        <p className="text-white">Original Release Date: {release.original_release_date || '—'}</p>
                        <p className="text-white">Original UPC: {sanitizeDisplayCode(release.original_upc)}</p>
                        <p className="text-white">Original ISRC: {sanitizeDisplayCode(release.original_isrc)}</p>
                      </div>
                    )}

                    {/* Branding */}
                    <div className="mt-3 p-3 rounded bg-surface-elevated border border-white/5">
                      <p className="text-xs text-gray-500 mb-1">YouTube Branding</p>
                      <p className="text-sm text-white font-mono">
                        Provided to YouTube by {release.label_name}
                      </p>
                      {release.relationship_display_name && (
                        <p className="mt-1 text-xs text-teal-200">Relationship preset: {release.relationship_display_name}</p>
                      )}
                      <p className="text-xs text-gray-400 mt-1">
                        {release.p_line} • {release.c_line}
                      </p>
                    </div>

                    {release.apple_motion_artwork_enabled && (
                      <div className="mt-3 rounded bg-surface-elevated border border-white/5 p-3">
                        <div className="flex items-center gap-2 mb-3">
                          <Play className="w-4 h-4 text-gray-200" />
                          <p className="text-xs text-gray-500 uppercase tracking-[0.2em]">Apple Motion Artwork QC</p>
                        </div>
                        <div className="grid gap-3 lg:grid-cols-2">
                          {[
                            { aspect: '1x1', label: '1:1 Desktop / TV' },
                            { aspect: '3x4', label: '3:4 Mobile' },
                          ].map((item) => {
                            const asset = release.apple_motion_artwork?.[item.aspect];
                            return (
                              <div key={item.aspect} className="rounded-lg border border-white/10 bg-black/20 p-3">
                                <div className="flex items-center justify-between gap-3">
                                  <p className="text-sm font-medium text-white">{item.label}</p>
                                  <span className={`text-[11px] uppercase tracking-[0.16em] ${asset?.qc_status === 'passed' ? 'text-emerald-300' : 'text-red-300'}`}>
                                    {asset?.qc_status || 'Missing'}
                                  </span>
                                </div>
                                {asset?.url ? (
                                  <>
                                    <video controls muted loop playsInline preload="metadata" src={asset.url} className={`mt-3 w-full rounded border border-white/10 bg-black ${item.aspect === '1x1' ? 'aspect-square' : 'aspect-[3/4] max-h-80'}`} />
                                    <p className="mt-2 truncate text-xs text-gray-400">{asset.original_filename}</p>
                                  </>
                                ) : (
                                  <p className="mt-3 text-xs text-red-300">Required file is not attached.</p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {isVideoRelease && videoPreviewUrl ? (
                      <div className="mt-3 p-3 rounded bg-surface-elevated border border-white/5">
                        <div className="flex items-center gap-2 mb-2">
                          <Play className="w-4 h-4 text-amber-300" />
                          <p className="text-xs text-gray-500 uppercase tracking-[0.2em]">Video Preview</p>
                        </div>
                        <p className="text-xs text-gray-400 mb-2">
                          {release.video_original_filename || 'Uploaded video'}
                        </p>
                        <video
                          controls
                          preload="auto"
                          playsInline
                          src={videoPreviewUrl}
                          className="w-full max-w-3xl rounded-lg border border-white/10 bg-black"
                        />
                        {release.download_video_url && release.download_video_url !== videoPreviewUrl && (
                          <a
                            href={release.download_video_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex mt-2 text-xs text-[#66a8ff] hover:text-white"
                          >
                            Open original file
                          </a>
                        )}
                      </div>
                    ) : (release.tracks || []).some((track) => track.detector_audio_url || track.audio_url) && (
                      <div className="mt-3 p-3 rounded bg-surface-elevated border border-white/5">
                        <div className="flex items-center gap-2 mb-2">
                          <Play className="w-4 h-4 text-[#66a8ff]" />
                          <p className="text-xs text-gray-500 uppercase tracking-[0.2em]">Audio &amp; AI detector links</p>
                        </div>
                        <p className="text-xs text-gray-400 mb-3">Open or copy any track link in a browser or paste it into the AI music detector.</p>
                        <div className="space-y-3">
                          {(release.tracks || []).filter((track) => track.detector_audio_url || track.audio_url).map((track, trackIndex) => {
                            const detectorAudioUrl = track.detector_audio_url || '';
                            const previewAudioUrl = detectorAudioUrl || track.audio_url;
                            const detectorUrlReady = hasDetectorAudioExtension(detectorAudioUrl);
                            return (
                            <div key={track.id || `${release.id}-audio-${trackIndex}`} className="rounded-lg border border-white/10 bg-black/20 p-3">
                              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                                <p className="text-sm font-medium text-white">
                                  Track {track.track_number || trackIndex + 1}{track.title ? ` • ${track.title}` : ''}
                                </p>
                                <div className="flex flex-wrap gap-2">
                                  {detectorUrlReady ? (
                                    <>
                                      <a href={detectorAudioUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-[#66a8ff] hover:text-white">
                                        <ExternalLink className="h-3.5 w-3.5" /> Open detector link
                                      </a>
                                      <button type="button" onClick={() => handleCopyAudioUrl(detectorAudioUrl)} className="text-xs text-gray-300 hover:text-white">
                                        {copiedAudioUrl === detectorAudioUrl ? 'Copied' : 'Copy detector URL'}
                                      </button>
                                    </>
                                  ) : (
                                    <span className="text-xs text-amber-300">Detector URL unavailable: supported file extension required</span>
                                  )}
                                </div>
                              </div>
                              <audio controls preload="none" src={previewAudioUrl} className="mt-2 w-full h-10" />
                              <p className="mt-2 truncate font-mono text-[11px] text-gray-500" title={detectorAudioUrl || previewAudioUrl}>{detectorAudioUrl || previewAudioUrl}</p>
                            </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {(release.agreement_document_original_filename || release.agreement_document_url) && (
                      <div className="mt-3 p-3 rounded bg-surface-elevated border border-white/5">
                        <div className="flex items-center gap-2 mb-2">
                          <FileText className="w-4 h-4 text-emerald-300" />
                          <p className="text-xs text-gray-500 uppercase tracking-[0.2em]">License / Beat Agreement</p>
                        </div>
                        <p className="text-sm text-white">
                          {release.agreement_document_original_filename || 'Beat / license agreement'}
                        </p>
                        {release.agreement_document_uploaded_at && (
                          <p className="text-xs text-gray-400 mt-1">
                            Uploaded {new Date(release.agreement_document_uploaded_at).toLocaleString()}
                          </p>
                        )}
                        {release.agreement_document_review?.status && (
                          <>
                            <div className={`inline-flex mt-2 px-2.5 py-1 rounded-full text-[11px] uppercase tracking-[0.18em] ${
                              agreementReviewConfig[release.agreement_document_review.status]?.className || 'bg-white/5 text-gray-300 border border-white/10'
                            }`}>
                              {agreementReviewConfig[release.agreement_document_review.status]?.label || `AI license check: ${release.agreement_document_review.status.replace(/_/g, ' ')}`}
                            </div>
                            {release.agreement_document_review.summary && (
                              <p className="text-xs text-gray-300 mt-2 whitespace-pre-wrap">
                                {release.agreement_document_review.summary}
                              </p>
                            )}
                            {Array.isArray(release.agreement_document_review.missing_items) && release.agreement_document_review.missing_items.length > 0 && (
                              <p className="text-xs text-amber-200 mt-2">
                                Missing: {release.agreement_document_review.missing_items.join(', ')}
                              </p>
                            )}
                            {release.agreement_document_review.reviewed_at && (
                              <p className="text-xs text-gray-500 mt-1">
                                Reviewed {new Date(release.agreement_document_review.reviewed_at).toLocaleString()}
                              </p>
                            )}
                          </>
                        )}
                        {release.agreement_document_url && (
                          <div className="flex flex-wrap items-center gap-3 mt-2">
                            <a
                              href={release.agreement_document_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-[#66a8ff] hover:text-white"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              Open document
                            </a>
                            <a
                              href={release.agreement_document_url}
                              className="inline-flex items-center gap-1 text-xs text-[#66a8ff] hover:text-white"
                              download
                            >
                              <FileText className="w-3.5 h-3.5" />
                              Download document
                            </a>
                          </div>
                        )}
                      </div>
                    )}

                    {!isAdminWorkspace && renderModerationChecks(release)}
                  </div>
                  </div>
                  <div className={isAdminWorkspace ? undefined : "flex-1 min-w-0"}>
                    <div id={isAdminWorkspace ? reviewSectionIds.checklist : undefined}
                      tabIndex={isAdminWorkspace ? -1 : undefined}
                      className={isAdminWorkspace ? "trb-approval-section trb-approval-anchor" : `mt-3 rounded border p-4 ${isApprovalChecklistComplete ? 'border-emerald-400/30 bg-emerald-500/10' : 'border-amber-400/20 bg-surface-elevated'}`}>
                      {isAdminWorkspace && <h3>Approval checklist</h3>}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className={`text-xs uppercase tracking-[0.2em] ${isApprovalChecklistComplete ? 'text-emerald-200' : 'text-amber-200'}`}>{isApprovalChecklistComplete ? 'Approval Review Complete' : 'Required Approval Review'}</p>
                          <p className="mt-1 text-sm text-white">{isApprovalChecklistComplete ? 'Ready for approval.' : 'Check every item before approval. When unsure, escalate to a higher up.'}</p>
                        </div>
                        <span className={`text-xs ${isApprovalChecklistComplete ? 'text-emerald-100' : 'text-amber-100'}`}>
                          {completedApprovalChecklist.length}/{approvalChecklistKeys.length} complete
                        </span>
                      </div>
                      {isAdminWorkspace && <ReviewProgress completed={completedApprovalChecklist.length} total={approvalChecklistKeys.length} />}
                      <div className={isAdminWorkspace ? "trb-approval-checklist" : "mt-4 grid gap-4 xl:grid-cols-2"}>
                        {approvalChecklistGroups.map((group) => (
                          <fieldset key={group.title} className="min-w-0">
                            <legend className="text-xs font-semibold uppercase tracking-[0.16em] text-gray-400">
                              {group.title}
                              {isAdminWorkspace && <span>{group.items.filter(([key]) => completedApprovalChecklist.includes(key)).length}/{group.items.length}</span>}
                            </legend>
                            <div className="mt-2 space-y-2">
                              {group.items.map(([itemKey, label]) => (
                                <label key={itemKey} className="flex cursor-pointer items-start gap-2 text-sm text-gray-200">
                                  <input
                                    type="checkbox"
                                    checked={(approvalChecklists[release.id] || []).includes(itemKey)}
                                    onChange={() => toggleApprovalChecklistItem(release.id, itemKey)}
                                    className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-500"
                                  />
                                  <span>{label}</span>
                                </label>
                              ))}
                            </div>
                          </fieldset>
                        ))}
                      </div>
                    </div>

                    <div className="mt-3 rounded bg-surface-elevated border border-white/5 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                        <div className="flex items-center gap-2">
                          <Sparkles className="w-4 h-4 text-[#66a8ff]" />
                          <p className="text-xs uppercase tracking-[0.2em] text-gray-500">AI Summary</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={!!aiSummaryLoading[release.id]}
                            onClick={() => handleGenerateAiSummary(release.id, false)}
                            className="border-white/10 text-white hover:bg-white/5"
                          >
                            {aiSummaryLoading[release.id] ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Generate'}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={!!aiSummaryLoading[release.id]}
                            onClick={() => handleGenerateAiSummary(release.id, true)}
                            className="text-gray-400 hover:text-white hover:bg-white/5"
                            title="Refresh summary"
                          >
                            <RefreshCw className="w-4 h-4" />
                          </Button>
                        </div>
                      </div>

                      {release.admin_ai_summary ? (
                        <>
                          <p className="text-sm text-white whitespace-pre-wrap break-words">{release.admin_ai_summary}</p>
                          <p className="text-[11px] text-gray-500 mt-3">
                            {release.admin_ai_summary_provider ? `Provider: ${release.admin_ai_summary_provider}` : null}
                            {release.admin_ai_summary_updated_at ? ` • Updated: ${new Date(release.admin_ai_summary_updated_at).toLocaleString()}` : null}
                          </p>
                          <p className="text-[11px] text-gray-500 mt-1">
                            Summaries avoid lyrics and long verbatim excerpts.
                          </p>
                        </>
                      ) : (
                        <p className="text-sm text-gray-400">No summary yet.</p>
                      )}
                    </div>

                    <div className="mt-3 border-t border-white/10 pt-4">
                      <div className="flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-[#66a8ff]" />
                        <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Gemini Review Assistant</p>
                      </div>
                      <p className="mt-1 text-sm text-gray-300">Ask about the evidence, risks, ACRCloud result, license, or missing information.</p>
                      {(assistantChats[release.id]?.messages || []).length > 0 && (
                        <div className="mt-3 max-h-64 space-y-2 overflow-y-auto pr-1">
                          {assistantChats[release.id].messages.map((message, index) => (
                            <div key={`${message.role}-${index}`} className={message.role === 'assistant' ? 'border-l-2 border-[#0070f3]/50 pl-3 text-sm text-white whitespace-pre-wrap' : 'text-sm text-gray-400'}>
                              {message.content}
                            </div>
                          ))}
                          {assistantChats[release.id]?.loading && (
                            <div className="flex items-center gap-2 text-sm text-gray-400"><Loader2 className="h-4 w-4 animate-spin" /> Thinking</div>
                          )}
                        </div>
                      )}
                      <div className="mt-3 flex gap-2">
                        <Input
                          value={assistantChats[release.id]?.draft || ''}
                          onChange={(event) => updateAssistantChat(release.id, { draft: event.target.value })}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' && !event.shiftKey) {
                              event.preventDefault();
                              handleAskReviewAssistant(release.id);
                            }
                          }}
                          placeholder="Ask Gemini about this release..."
                          className="border-white/10 bg-black/20 text-white"
                        />
                        <Button
                          type="button"
                          size="icon"
                          onClick={() => handleAskReviewAssistant(release.id)}
                          disabled={!assistantChats[release.id]?.draft?.trim() || !!assistantChats[release.id]?.loading}
                          className="shrink-0 bg-[#0070f3] hover:bg-[#0060d3]"
                          title="Ask Gemini"
                        >
                          <Send className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>

                    <div id={isAdminWorkspace ? reviewSectionIds.notes : undefined} tabIndex={isAdminWorkspace ? -1 : undefined}
                      className={isAdminWorkspace ? "trb-approval-section trb-approval-anchor" : "mt-3 rounded bg-surface-elevated border border-white/5 p-4"}>
                      {isAdminWorkspace && <h3>Internal notes</h3>}
                      <div className="flex items-center gap-2 mb-3">
                        <Flag className="w-4 h-4 text-[#66a8ff]" />
                        <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Priority Queue</p>
                      </div>
                      <div className="flex flex-wrap gap-2 mb-3">
                        {['low', 'normal', 'high', 'urgent'].map((priority) => {
                          const selectedPriority = queueDrafts[release.id]?.priority ?? release.admin_priority ?? 'normal';
                          return (
                            <button
                              key={priority}
                              type="button"
                              onClick={() => updateQueueDraft(release.id, 'priority', priority)}
                              className={`px-3 py-1 rounded-full text-xs border capitalize ${
                                selectedPriority === priority
                                  ? 'border-[#0070f3]/40 bg-[#0070f3]/10 text-[#66a8ff]'
                                  : 'border-white/10 bg-white/5 text-gray-300'
                              }`}
                            >
                              {priority}
                            </button>
                          );
                        })}
                      </div>
                      <Textarea
                        value={queueDrafts[release.id]?.admin_internal_notes ?? release.admin_internal_notes ?? ''}
                        onChange={(event) => updateQueueDraft(release.id, 'admin_internal_notes', event.target.value)}
                        placeholder="Internal admin-only notes, urgency context, delivery blockers, or handoff details..."
                        className="bg-[#0d0d0d] border-white/10 text-white min-h-24 resize-none"
                      />
                      <div className="mt-3 flex justify-end">
                        <Button
                          type="button"
                          onClick={() => saveQueueSettings(release)}
                          disabled={actionLoading}
                          variant="outline"
                          className="border-white/10 text-white hover:bg-white/5"
                        >
                          Save Queue Settings
                        </Button>
                      </div>
                    </div>
                  </div>

                  {!isAdminWorkspace && decisionActions}
                </div>
                </div>
                {isAdminWorkspace && (
                  <ApprovalDecisionPanel completed={completedApprovalChecklist.length} total={approvalChecklistKeys.length}
                    coverBlocked={coverBlocked} overrideRequired={approvalNeedsOverride(release)}>
                    {decisionActions}
                  </ApprovalDecisionPanel>
                )}
                </div>
              </motion.div>
              );
            })}
          </div>
        )}

        {/* Needs Fixes Dialog */}
        <Dialog
          open={!!selectedRelease}
          onOpenChange={(open) => {
            if (!open) {
              setSelectedRelease(null);
              setRejectReason('');
              setRejectTrackIndex(0);
            }
          }}
        >
          <DialogContent className="bg-surface border-white/10">
            <DialogHeader>
              <DialogTitle className="text-white">Needs Fixes</DialogTitle>
            </DialogHeader>
            <div className="mt-4">
              <p className="text-gray-400 mb-4">
                Tell the artist what needs to be fixed before "{selectedRelease?.title}" can move forward.
              </p>
              <div className="mb-3 rounded-lg border border-white/10 bg-black/20 p-3">
                <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">Needs Fixes templates</p>
                {selectedRejectTracks.length > 1 && (
                  <div className="mb-3 flex flex-wrap gap-2">
                    {selectedRejectTracks.map((track, index) => (
                      <button
                        key={track.id || `${track.track_number || index + 1}-${track.title || 'track'}`}
                        type="button"
                        onClick={() => setRejectTrackIndex(index)}
                        className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                          rejectTrackIndex === index
                            ? 'border-[#0070f3]/40 bg-[#0070f3]/10 text-[#66a8ff]'
                            : 'border-white/10 bg-white/5 text-gray-300 hover:bg-white/10'
                        }`}
                      >
                        Track {track.track_number || index + 1}{track.title ? ` • ${track.title}` : ''}
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  {rejectReasonPresets.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setRejectReason(preset)}
                      className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-left text-xs text-gray-300 transition-colors hover:border-[#0070f3]/30 hover:bg-[#0070f3]/10 hover:text-white"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                {activeRejectTrack && (
                  <p className="mt-3 text-xs text-gray-500">
                    Suggestions are based on Track {activeRejectTrack.track_number || 1}
                    {activeRejectTrack.title ? ` • ${activeRejectTrack.title}` : ''}
                    {selectedRelease?.admin_ai_summary ? ' and the admin AI summary.' : ' and moderation checks.'}
                  </p>
                )}
              </div>
              <Textarea
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="What needs to be fixed?"
                className="bg-surface-elevated border-white/10 text-white min-h-28"
                data-testid="reject-reason"
              />
              <div className="flex gap-3 mt-4">
                <Button
                  onClick={() => {
                    setSelectedRelease(null);
                    setRejectReason('');
                    setRejectTrackIndex(0);
                  }}
                  variant="ghost"
                  className="flex-1 text-gray-400"
                >
                  Cancel
                </Button>
                <Button
                  onClick={handleReject}
                  disabled={!rejectReason.trim() || actionLoading}
                  className="flex-1 bg-red-500 hover:bg-red-600 text-white"
                  data-testid="confirm-reject"
                >
                  {actionLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    'Send Needs Fixes'
                  )}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </Layout>
  );
}
