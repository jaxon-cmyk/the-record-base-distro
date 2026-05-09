import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { toolsAPI, releasesAPI, billingAPI } from '../lib/api';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import { Checkbox } from '../components/ui/checkbox';
import { motion } from 'framer-motion';
import { useAuth } from '../contexts/AuthContext';
import { getEffectivePlan, hasBrandingAccess, hasTeamAccess } from '../lib/entitlements';
import {
  Archive, Captions, CheckCircle2, Copy, Download, ExternalLink, FileSearch, Globe, Loader2,
  Mail, Music, Search, Sparkles, Wrench, Youtube
} from 'lucide-react';

const specialAccessOptions = [
  { value: 'youtube_oac', label: 'YouTube OAC' },
  { value: 'spotify_verification', label: 'Spotify Verification' },
  { value: 'spotify_promo', label: 'Spotify Free Campaign' },
  { value: 'playlist_pitch', label: 'Spotify Playlist Prioritizing' },
];

const fixerPlatforms = ['spotify', 'apple_music', 'youtube_music', 'amazon_music', 'deezer', 'tidal', 'other'];
const fixerIssueTypes = ['remove_from_platform', 'metadata_issue', 'artwork_issue', 'audio_issue', 'other'];
const activeContentIdStatuses = ['CLEARING', 'CONTENT_ID_ACCEPTED', 'SOURCEAUDIO_SUBMITTED'];
const approvedContentIdStatuses = ['CONTENT_ID_ACCEPTED', 'SOURCEAUDIO_SUBMITTED'];

const getContentIdStatusLabel = (status) => ({
  CLEARING: 'Application pending',
  CONTENT_ID_ACCEPTED: 'Dashboard unlocked',
  SOURCEAUDIO_SUBMITTED: 'Submitted to The Record Base',
  REJECTED: 'Rejected',
}[status] || status || 'Pending');

const getContentIdStatusClass = (status) => ({
  CLEARING: 'border-amber-400/30 bg-amber-400/10 text-amber-200',
  CONTENT_ID_ACCEPTED: 'border-sky-400/30 bg-sky-400/10 text-sky-200',
  SOURCEAUDIO_SUBMITTED: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200',
  REJECTED: 'border-red-400/30 bg-red-400/10 text-red-200',
}[status] || 'border-white/10 bg-white/5 text-gray-300');

const buildPromoCopy = (release) => {
  if (!release) return null;
  const artistText = release.primary_artists?.join(', ') || 'This artist';
  return {
    headline: `Stream ${release.title} by ${artistText}`,
    shortCaption: `${artistText} just dropped ${release.title}. Tap in and pre-save or stream it here.`,
    cta: `Open ${release.title}`,
    playlistPitch: `${artistText} is pushing ${release.title} with a clear story, genre identity, and campaign angle ready for playlist pitching.`,
  };
};

const marketingThemePresets = [
  { key: 'midnight', label: 'Midnight Blue', accent: '#0070f3', panel: 'from-[#0f172a] via-[#0a0a0a] to-[#111827]' },
  { key: 'sunset', label: 'Sunset Glow', accent: '#f97316', panel: 'from-[#1f0d05] via-[#0a0a0a] to-[#3b1d0f]' },
  { key: 'emerald', label: 'Emerald Pulse', accent: '#10b981', panel: 'from-[#052018] via-[#0a0a0a] to-[#0d2a20]' },
];

const buildCampaignKit = (release) => {
  if (!release) return null;
  const artistText = release.primary_artists?.join(', ') || 'This artist';
  return {
    instagramCaption: `${artistText} just dropped ${release.title}. Hit the smart link, run it up, and send it to someone who needs this today.`,
    tiktokHook: `Use this sound from ${artistText} and tag your best moment with ${release.title}.`,
    youtubeDescription: `Listen to ${release.title} by ${artistText}. Stream, pre-save, and open every platform from the smart link.`,
    fanEmailSubject: `${artistText} - ${release.title} is here`,
    releaseDayChecklist: 'Post smart link, update bio, share pre-save or stream link, send to collaborators, and follow up with support if any store links are missing.',
  };
};

export default function Tools() {
  const { user } = useAuth();
  const isViewer = user?.role === 'viewer';
  const [activeTab, setActiveTab] = useState('special-access');
  const [releases, setReleases] = useState([]);
  const [billingSummary, setBillingSummary] = useState(null);
  const [vault, setVault] = useState([]);
  const [lyricsSubmissions, setLyricsSubmissions] = useState([]);
  const [loadingVault, setLoadingVault] = useState(false);

  const [requestType, setRequestType] = useState('youtube_oac');
  const [specialRelease, setSpecialRelease] = useState('');
  const [specialDetails, setSpecialDetails] = useState('');
  const [ytChannelId, setYtChannelId] = useState('');
  const [ytTopicLink, setYtTopicLink] = useState('');
  const [spotifyUri, setSpotifyUri] = useState('');
  const [specialSubmitting, setSpecialSubmitting] = useState(false);
  const [specialSuccess, setSpecialSuccess] = useState('');

  const [fixerRelease, setFixerRelease] = useState('');
  const [fixerPlatform, setFixerPlatform] = useState('');
  const [fixerType, setFixerType] = useState('');
  const [fixerDetails, setFixerDetails] = useState('');
  const [fixerSubmitting, setFixerSubmitting] = useState(false);
  const [fixerSuccess, setFixerSuccess] = useState('');

  const [lyricsRelease, setLyricsRelease] = useState('');
  const [lyricsTrackNumber, setLyricsTrackNumber] = useState('release');
  const [lyricsText, setLyricsText] = useState('');
  const [lyricsSubmitting, setLyricsSubmitting] = useState(false);
  const [lyricsSuccess, setLyricsSuccess] = useState('');
  const [contentIdRelease, setContentIdRelease] = useState('');
  const [contentIdRightsOwnerName, setContentIdRightsOwnerName] = useState(user?.legal_name || user?.name || '');
  const [contentIdRightsOwnerEmail, setContentIdRightsOwnerEmail] = useState(user?.email || '');
  const [contentIdRightsAttestation, setContentIdRightsAttestation] = useState(false);
  const [contentIdEvidenceNotes, setContentIdEvidenceNotes] = useState('');
  const [contentIdAudioSource, setContentIdAudioSource] = useState('existing');
  const [contentIdAudioFile, setContentIdAudioFile] = useState(null);
  const [contentIdSubmitting, setContentIdSubmitting] = useState(false);
  const [contentIdSuccess, setContentIdSuccess] = useState('');
  const [contentIdApplications, setContentIdApplications] = useState([]);
  const [contentIdDashboardApplication, setContentIdDashboardApplication] = useState('');
  const [contentIdClaimFilters, setContentIdClaimFilters] = useState({ claim_id: '', video_id: '', channel_id: '', track_id: '' });
  const [contentIdClaimsResult, setContentIdClaimsResult] = useState(null);
  const [contentIdReleaseType, setContentIdReleaseType] = useState('claim');
  const [contentIdReleaseId, setContentIdReleaseId] = useState('');
  const [contentIdReleaseResult, setContentIdReleaseResult] = useState(null);
  const [contentIdDashboardLoading, setContentIdDashboardLoading] = useState(false);

  const [promoRelease, setPromoRelease] = useState('');
  const [promoThemeKey, setPromoThemeKey] = useState('midnight');
  const [promoHeadline, setPromoHeadline] = useState('');
  const [promoFanMessage, setPromoFanMessage] = useState('');
  const [savingMarketing, setSavingMarketing] = useState(false);
  const [copiedValue, setCopiedValue] = useState('');

  useEffect(() => {
    const load = async () => {
      try {
        const [{ data: releaseData }, { data: lyricData }, { data: contentIdData }] = await Promise.all([
          releasesAPI.getAll(undefined, true),
          toolsAPI.getLyrics(),
          toolsAPI.getContentIdApplications(),
        ]);
        setReleases(Array.isArray(releaseData) ? releaseData : []);
        setLyricsSubmissions(Array.isArray(lyricData) ? lyricData : []);
        setContentIdApplications(Array.isArray(contentIdData?.items) ? contentIdData.items : []);
        try {
          const { data: billingData } = await billingAPI.getSummary();
          setBillingSummary(billingData || null);
        } catch (billingErr) {
          console.error('Failed to load billing summary:', billingErr);
        }
      } catch (err) {
        console.error('Failed to load tools data:', err);
      }
    };

    load();
  }, []);

  useEffect(() => {
    if (!contentIdRightsOwnerName && (user?.legal_name || user?.name)) {
      setContentIdRightsOwnerName(user.legal_name || user.name);
    }
    if (!contentIdRightsOwnerEmail && user?.email) {
      setContentIdRightsOwnerEmail(user.email);
    }
  }, [contentIdRightsOwnerEmail, contentIdRightsOwnerName, user]);

  useEffect(() => {
    const loadVault = async () => {
      if (activeTab !== 'vault') return;
      setLoadingVault(true);
      try {
        const { data } = await toolsAPI.getVault();
        setVault(Array.isArray(data) ? data : []);
      } catch (err) {
        console.error('Failed to load vault:', err);
      } finally {
        setLoadingVault(false);
      }
    };

    loadVault();
  }, [activeTab]);

  const releaseOptions = useMemo(() => releases.filter((release) => release.status !== 'deleted'), [releases]);
  const selectedPromoRelease = useMemo(
    () => releaseOptions.find((release) => release.id === promoRelease) || null,
    [promoRelease, releaseOptions],
  );
  const promoCopy = useMemo(() => buildPromoCopy(selectedPromoRelease), [selectedPromoRelease]);
  const campaignKit = useMemo(() => buildCampaignKit(selectedPromoRelease), [selectedPromoRelease]);
  const lyricsReleaseRecord = useMemo(
    () => releaseOptions.find((release) => release.id === lyricsRelease) || null,
    [lyricsRelease, releaseOptions],
  );
  const approvedContentIdApplications = useMemo(
    () => contentIdApplications.filter((item) => approvedContentIdStatuses.includes(item.status)),
    [contentIdApplications],
  );
  const pendingContentIdApplications = useMemo(
    () => contentIdApplications.filter((item) => !approvedContentIdStatuses.includes(item.status) && item.status !== 'REJECTED'),
    [contentIdApplications],
  );
  const activeContentIdReleaseIds = useMemo(
    () => new Set(contentIdApplications
      .filter((item) => activeContentIdStatuses.includes(item.status))
      .map((item) => item.release_id)
      .filter(Boolean)),
    [contentIdApplications],
  );
  const contentIdReleaseOptions = useMemo(
    () => releaseOptions.filter((release) => !activeContentIdReleaseIds.has(release.id)),
    [activeContentIdReleaseIds, releaseOptions],
  );
  const hasContentIdDashboardAccess = approvedContentIdApplications.length > 0;
  const visibleContentIdApplications = useMemo(
    () => contentIdApplications.filter((item) => item.status !== 'REJECTED'),
    [contentIdApplications],
  );
  const selectedContentIdDashboardApplication = useMemo(
    () => approvedContentIdApplications.find((item) => item.id === contentIdDashboardApplication) || approvedContentIdApplications[0] || null,
    [approvedContentIdApplications, contentIdDashboardApplication],
  );
  const accountPlan = getEffectivePlan(user);
  const serverPlan = getEffectivePlan({
    active_paid_plan: billingSummary?.active_paid_plan,
    plan: billingSummary?.current_plan,
    current_plan: billingSummary?.current_plan,
  });
  const effectivePlan = serverPlan || accountPlan;
  const canManageReleaseBranding = hasBrandingAccess({
    ...user,
    plan: effectivePlan,
    active_paid_plan: billingSummary?.active_paid_plan || user?.active_paid_plan,
    has_paid_subscription: billingSummary?.has_paid_subscription ?? user?.has_paid_subscription,
  });
  const canAccessLabelWebsite = hasTeamAccess(user);
  const selectedTheme = marketingThemePresets.find((theme) => theme.key === promoThemeKey) || marketingThemePresets[0];
  const websiteTools = [
    {
      path: '/website',
      label: 'Website',
      description: 'Open the label website builder and manage your public website.',
      icon: Globe,
      locked: !canAccessLabelWebsite,
      lockLabel: 'Label access required',
    },
    {
      path: '/artist-site',
      label: 'Artist Website',
      description: 'Open the artist website builder and finish your public artist page.',
      icon: Music,
      locked: false,
      lockLabel: '',
    },
  ];

  useEffect(() => {
    if (!selectedPromoRelease) return;
    const settings = selectedPromoRelease.marketing_settings || {};
    setPromoThemeKey(settings.theme_key || 'midnight');
    setPromoHeadline(settings.headline || '');
    setPromoFanMessage(settings.fan_message || '');
  }, [selectedPromoRelease]);

  useEffect(() => {
    if (!approvedContentIdApplications.length) return;
    if (!contentIdDashboardApplication || !approvedContentIdApplications.some((item) => item.id === contentIdDashboardApplication)) {
      setContentIdDashboardApplication(approvedContentIdApplications[0].id);
    }
  }, [approvedContentIdApplications, contentIdDashboardApplication]);

  const copyToClipboard = async (value) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedValue(value);
      window.setTimeout(() => setCopiedValue(''), 2000);
    } catch (err) {
      console.error('Failed to copy:', err);
    }
  };

  const resetSpecialState = () => {
    setSpecialRelease('');
    setSpecialDetails('');
    setYtChannelId('');
    setYtTopicLink('');
    setSpotifyUri('');
  };

  const handleSpecialAccessSubmit = async () => {
    if (!specialRelease) return;
    setSpecialSubmitting(true);
    setSpecialSuccess('');
    try {
      if (requestType === 'youtube_oac') {
        await toolsAPI.youtubeOacRequest(ytChannelId, ytTopicLink, specialRelease);
      } else if (requestType === 'spotify_verification') {
        await toolsAPI.spotifyVerificationRequest(spotifyUri, specialRelease);
      } else {
        await toolsAPI.createSpecialAccessRequest({
          request_type: requestType,
          release_id: specialRelease,
          details: specialDetails,
        });
      }
      setSpecialSuccess('Request submitted successfully.');
      resetSpecialState();
    } catch (err) {
      console.error('Failed to submit request:', err);
    } finally {
      setSpecialSubmitting(false);
    }
  };

  const handleFixerSubmit = async () => {
    if (!fixerRelease || !fixerPlatform || !fixerType || !fixerDetails.trim()) return;
    setFixerSubmitting(true);
    setFixerSuccess('');
    try {
      await toolsAPI.fixerRequest({
        release_id: fixerRelease,
        platform: fixerPlatform,
        issue_type: fixerType,
        details: fixerDetails.trim(),
      });
      setFixerSuccess('Fixer request submitted.');
      setFixerRelease('');
      setFixerPlatform('');
      setFixerType('');
      setFixerDetails('');
    } catch (err) {
      console.error('Failed to submit fixer request:', err);
    } finally {
      setFixerSubmitting(false);
    }
  };

  const handleLyricsSubmit = async () => {
    if (!lyricsRelease || !lyricsText.trim()) return;
    setLyricsSubmitting(true);
    setLyricsSuccess('');
    try {
      await toolsAPI.submitLyrics({
        release_id: lyricsRelease,
        track_number: lyricsTrackNumber === 'release' ? null : Number(lyricsTrackNumber),
        lyrics: lyricsText.trim(),
      });
      const { data } = await toolsAPI.getLyrics();
      setLyricsSubmissions(Array.isArray(data) ? data : []);
      setLyricsSuccess('Lyrics submitted for admin review.');
      setLyricsText('');
      setLyricsTrackNumber('release');
    } catch (err) {
      console.error('Failed to submit lyrics:', err);
    } finally {
      setLyricsSubmitting(false);
    }
  };

  const handleContentIdSubmit = async () => {
    if (!contentIdRelease || !contentIdRightsOwnerName.trim() || !contentIdRightsAttestation) return;
    if (contentIdAudioSource === 'upload' && !contentIdAudioFile) return;
    setContentIdSubmitting(true);
    setContentIdSuccess('');
    try {
      if (contentIdAudioSource === 'upload') {
        const payload = new FormData();
        payload.append('release_id', contentIdRelease);
        payload.append('rights_owner_name', contentIdRightsOwnerName.trim());
        payload.append('rights_owner_email', contentIdRightsOwnerEmail.trim() || '');
        payload.append('rights_attestation', String(contentIdRightsAttestation));
        payload.append('notes', contentIdEvidenceNotes.trim() || '');
        payload.append('audio_source', 'upload');
        payload.append('file', contentIdAudioFile);
        await toolsAPI.createContentIdApplicationWithAudio(payload);
      } else {
        await toolsAPI.createContentIdApplication({
          release_id: contentIdRelease,
          rights_owner_name: contentIdRightsOwnerName.trim(),
          rights_owner_email: contentIdRightsOwnerEmail.trim() || undefined,
          rights_attestation: contentIdRightsAttestation,
          notes: contentIdEvidenceNotes.trim() || undefined,
          audio_source: 'existing',
        });
      }
      const { data } = await toolsAPI.getContentIdApplications();
      setContentIdApplications(Array.isArray(data?.items) ? data.items : []);
      setContentIdSuccess('Content ID application submitted to the acceptance queue.');
      setContentIdRelease('');
      setContentIdRightsAttestation(false);
      setContentIdEvidenceNotes('');
      setContentIdAudioSource('existing');
      setContentIdAudioFile(null);
    } catch (err) {
      console.error('Failed to submit Content ID application:', err);
    } finally {
      setContentIdSubmitting(false);
    }
  };

  const handleContentIdClaimsQuery = async () => {
    if (!selectedContentIdDashboardApplication) return;
    setContentIdDashboardLoading(true);
    setContentIdClaimsResult(null);
    try {
      const payload = { application_id: selectedContentIdDashboardApplication.id };
      Object.entries(contentIdClaimFilters).forEach(([key, value]) => {
        const trimmed = String(value || '').trim();
        if (trimmed) payload[key] = key === 'track_id' ? Number(trimmed) : trimmed;
      });
      const { data } = await toolsAPI.queryContentIdClaims(payload);
      setContentIdClaimsResult(data);
    } catch (err) {
      console.error('Failed to query Content ID claims:', err);
      setContentIdClaimsResult({ error: err.response?.data?.detail || 'Could not load claims.' });
    } finally {
      setContentIdDashboardLoading(false);
    }
  };

  const handleContentIdClaimRelease = async () => {
    if (!selectedContentIdDashboardApplication || !contentIdReleaseId.trim()) return;
    setContentIdDashboardLoading(true);
    setContentIdReleaseResult(null);
    try {
      const { data } = await toolsAPI.releaseContentIdClaim({
        application_id: selectedContentIdDashboardApplication.id,
        type: contentIdReleaseType,
        id: contentIdReleaseType === 'track' ? Number(contentIdReleaseId) : contentIdReleaseId.trim(),
      });
      setContentIdReleaseResult(data);
      setContentIdReleaseId('');
    } catch (err) {
      console.error('Failed to release Content ID claim:', err);
      setContentIdReleaseResult([{ success: 0, error: { error: err.response?.data?.detail || 'Could not release claim.' } }]);
    } finally {
      setContentIdDashboardLoading(false);
    }
  };

  const handleSaveMarketingSettings = async () => {
    if (!selectedPromoRelease || !canManageReleaseBranding) return;
    setSavingMarketing(true);
    try {
      const theme = marketingThemePresets.find((item) => item.key === promoThemeKey) || marketingThemePresets[0];
      await releasesAPI.update(selectedPromoRelease.id, {
        marketing_settings: {
          theme_key: theme.key,
          accent_color: theme.accent,
          headline: promoHeadline.trim() || null,
          fan_message: promoFanMessage.trim() || null,
          enable_email_capture: true,
        },
      });
      setReleases((current) => current.map((release) => (
        release.id === selectedPromoRelease.id
          ? {
              ...release,
              marketing_settings: {
                theme_key: theme.key,
                accent_color: theme.accent,
                headline: promoHeadline.trim() || null,
                fan_message: promoFanMessage.trim() || null,
                enable_email_capture: true,
              },
            }
          : release
      )));
    } catch (err) {
      console.error('Failed to save marketing settings:', err);
    } finally {
      setSavingMarketing(false);
    }
  };

  if (isViewer) {
    return (
      <Layout>
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
          <div className="max-w-lg mx-auto rounded-xl border border-white/10 bg-surface p-8 text-center">
            <h1 className="font-unbounded text-2xl text-white mb-3">Read-Only Access</h1>
            <p className="text-gray-400">
              Viewer accounts cannot use tools, special requests, lyrics submissions, or the vault.
            </p>
          </div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8">
          <h1 className="font-unbounded text-2xl sm:text-3xl font-bold text-white" data-testid="tools-title">
            Tools
          </h1>
          <p className="text-gray-400 mt-1">
            Manage fixes, promo links, lyrics, campaigns, website builders, and special access requests.
          </p>
        </div>

        <div className="mb-6 rounded-2xl border border-white/10 bg-[linear-gradient(135deg,rgba(0,112,243,0.12),rgba(255,255,255,0.03))] p-5">
          <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs uppercase tracking-[0.25em] text-[#66a8ff]">Website Tools</p>
              <h2 className="mt-1 font-unbounded text-lg text-white">Quickly launch your public sites</h2>
            </div>
            <p className="text-sm text-gray-400">Jump straight to the website builders from the tools hub.</p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {websiteTools.map((tool) => {
              const Icon = tool.icon;
              const content = (
                <div className="h-full rounded-xl border border-white/10 bg-surface-elevated p-4 transition-colors hover:border-[#0070f3]/40 hover:bg-white/[0.03]">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#0070f3]/15">
                        <Icon className="h-5 w-5 text-[#66a8ff]" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium text-white">{tool.label}</p>
                        <p className="text-sm text-gray-400">{tool.description}</p>
                      </div>
                    </div>
                    {tool.locked && (
                      <span className="rounded-full border border-white/10 bg-black/20 px-2.5 py-1 text-[10px] uppercase tracking-[0.2em] text-gray-400">
                        {tool.lockLabel}
                      </span>
                    )}
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-3">
                    <span className="text-xs text-gray-500">
                      {tool.locked ? 'Not available on your current plan.' : 'Available now.'}
                    </span>
                    <span className={`inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium ${tool.locked ? 'border border-white/10 bg-white/[0.03] text-gray-500' : 'bg-[#0070f3] text-white'}`}>
                      {tool.locked ? 'Locked' : `Open ${tool.label}`}
                      {!tool.locked && <ExternalLink className="h-3.5 w-3.5" />}
                    </span>
                  </div>
                </div>
              );

              return tool.locked ? (
                <div key={tool.path}>
                  {content}
                </div>
              ) : (
                <Link key={tool.path} to={tool.path} className="block">
                  {content}
                </Link>
              );
            })}
          </div>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
          <TabsList className="bg-surface border border-white/10 p-1 flex flex-wrap h-auto">
            <TabsTrigger value="special-access" className="data-[state=active]:bg-[#0070f3] data-[state=active]:text-white text-gray-400">
              <Sparkles className="w-4 h-4 mr-2" />
              Special Access
            </TabsTrigger>
            <TabsTrigger value="promo" className="data-[state=active]:bg-[#0070f3] data-[state=active]:text-white text-gray-400">
              <Music className="w-4 h-4 mr-2" />
              Promo Links
            </TabsTrigger>
            <TabsTrigger value="fixer" className="data-[state=active]:bg-[#0070f3] data-[state=active]:text-white text-gray-400">
              <FileSearch className="w-4 h-4 mr-2" />
              Fixer Tool
            </TabsTrigger>
            <TabsTrigger value="lyrics" className="data-[state=active]:bg-[#0070f3] data-[state=active]:text-white text-gray-400">
              <Captions className="w-4 h-4 mr-2" />
              Lyrics
            </TabsTrigger>
            <TabsTrigger value="vault" className="data-[state=active]:bg-[#0070f3] data-[state=active]:text-white text-gray-400">
              <Archive className="w-4 h-4 mr-2" />
              Vault
            </TabsTrigger>
            <TabsTrigger value="content-id" className="data-[state=active]:bg-[#0070f3] data-[state=active]:text-white text-gray-400">
              <Youtube className="w-4 h-4 mr-2" />
              {hasContentIdDashboardAccess ? 'Content ID Dashboard' : 'Content ID Application'}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="special-access">
            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="rounded-lg bg-surface border border-white/10 p-6">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-12 h-12 rounded-lg bg-[#0070f3]/15 flex items-center justify-center">
                  <Sparkles className="w-6 h-6 text-[#66a8ff]" />
                </div>
                <div>
                  <h2 className="font-unbounded font-semibold text-white">Extra Perks And Spotify Support</h2>
                  <p className="text-sm text-gray-400">Request OAC, Spotify promo help, or playlist prioritizing support.</p>
                </div>
              </div>

              {specialSuccess && (
                <div className="mb-6 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
                  {specialSuccess}
                </div>
              )}

              <div className="grid lg:grid-cols-2 gap-6">
                <div className="space-y-4">
                  <div>
                    <Label className="text-gray-300">Request Type</Label>
                    <Select value={requestType} onValueChange={setRequestType}>
                      <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white">
                        <SelectValue placeholder="Choose request type" />
                      </SelectTrigger>
                      <SelectContent className="bg-surface border-white/10">
                        {specialAccessOptions.map((option) => (
                          <SelectItem key={option.value} value={option.value} className="text-white">{option.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-gray-300">Select Release</Label>
                    <Select value={specialRelease} onValueChange={setSpecialRelease}>
                      <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white">
                        <SelectValue placeholder="Choose a release" />
                      </SelectTrigger>
                      <SelectContent className="bg-surface border-white/10">
                        {releaseOptions.map((release) => (
                          <SelectItem key={release.id} value={release.id} className="text-white">{release.title}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {requestType === 'youtube_oac' && (
                    <>
                      <div>
                        <Label className="text-gray-300">YouTube Channel ID</Label>
                        <Input value={ytChannelId} onChange={(event) => setYtChannelId(event.target.value)} placeholder="UC..." className="mt-1 bg-surface-elevated border-white/10 text-white" />
                      </div>
                      <div>
                        <Label className="text-gray-300">Topic Channel Link</Label>
                        <Input value={ytTopicLink} onChange={(event) => setYtTopicLink(event.target.value)} placeholder="https://youtube.com/..." className="mt-1 bg-surface-elevated border-white/10 text-white" />
                      </div>
                    </>
                  )}

                  {requestType === 'spotify_verification' && (
                    <div>
                      <Label className="text-gray-300">Spotify Artist URI</Label>
                      <Input value={spotifyUri} onChange={(event) => setSpotifyUri(event.target.value)} placeholder="spotify:artist:..." className="mt-1 bg-surface-elevated border-white/10 text-white" />
                    </div>
                  )}

                  {!['youtube_oac', 'spotify_verification'].includes(requestType) && (
                    <div>
                      <Label className="text-gray-300">Request Details</Label>
                      <Textarea value={specialDetails} onChange={(event) => setSpecialDetails(event.target.value)} placeholder="Tell us what you need for this release." className="mt-1 min-h-32 bg-surface-elevated border-white/10 text-white" />
                    </div>
                  )}

                  <Button
                    onClick={handleSpecialAccessSubmit}
                    disabled={
                      specialSubmitting ||
                      !specialRelease ||
                      (requestType === 'youtube_oac' && !ytChannelId.trim()) ||
                      (requestType === 'spotify_verification' && !spotifyUri.trim()) ||
                      (!['youtube_oac', 'spotify_verification'].includes(requestType) && !specialDetails.trim())
                    }
                    className="bg-[#0070f3] hover:bg-[#328bf6] text-white"
                  >
                    {specialSubmitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Sparkles className="w-4 h-4 mr-2" />}
                    Submit Request
                  </Button>
                </div>

                <div className="rounded-lg border border-white/10 bg-surface-elevated p-5">
                  <h3 className="font-unbounded text-lg text-white mb-3">Included Here</h3>
                  <div className="space-y-3 text-sm text-gray-300">
                    <p>YouTube OAC requests for official artist channels.</p>
                    <p>Spotify verification support for artist profile claims.</p>
                    <p>Spotify free campaign requests that pair with your promo link page.</p>
                    <p>Playlist prioritizing and editorial-style pitch prep support.</p>
                  </div>
                </div>
              </div>
            </motion.div>
          </TabsContent>

          <TabsContent value="promo">
            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="rounded-lg bg-surface border border-white/10 p-6">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-12 h-12 rounded-lg bg-emerald-500/20 flex items-center justify-center">
                  <Music className="w-6 h-6 text-emerald-400" />
                </div>
                <div>
                  <h2 className="font-unbounded font-semibold text-white">Promo Hyperlinks And Free Spotify Campaign</h2>
                  <p className="text-sm text-gray-400">Generate share-ready links, copy, and multi-platform pre-save destinations.</p>
                </div>
              </div>

              <div className="max-w-xl">
                <Label className="text-gray-300">Choose Release</Label>
                <Select value={promoRelease} onValueChange={setPromoRelease}>
                  <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white">
                    <SelectValue placeholder="Choose a release" />
                  </SelectTrigger>
                  <SelectContent className="bg-surface border-white/10">
                    {releaseOptions.map((release) => (
                      <SelectItem key={release.id} value={release.id} className="text-white">{release.title}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {selectedPromoRelease && (
                <div className="grid xl:grid-cols-3 gap-6 mt-6">
                  <div className="rounded-lg border border-white/10 bg-surface-elevated p-5 space-y-4">
                    <div>
                      <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">Share Links</p>
                      <div className="space-y-3">
                        {[
                          ['Smart Link', selectedPromoRelease.smart_link_url],
                          ['Pre-save Link', selectedPromoRelease.pre_save_url],
                        ].map(([label, value]) => (
                          <div key={label} className="rounded-lg border border-white/10 bg-surface px-3 py-3">
                            <p className="text-xs text-gray-500 mb-1">{label}</p>
                            <p className="text-sm text-white break-all">{value}</p>
                            <div className="flex gap-2 mt-3">
                              <Button type="button" size="sm" variant="outline" className="border-white/10 text-white hover:bg-white/5" onClick={() => copyToClipboard(value)}>
                                <Copy className="w-3 h-3 mr-2" />
                                {copiedValue === value ? 'Copied' : 'Copy'}
                              </Button>
                              <a href={value} target="_blank" rel="noreferrer">
                                <Button type="button" size="sm" variant="ghost" className="text-[#66a8ff] hover:bg-[#0070f3]/10">
                                  <ExternalLink className="w-3 h-3 mr-2" />
                                  Open
                                </Button>
                              </a>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div>
                      <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">Multi-Platform Pre-Save / Listen Links</p>
                      <div className="grid sm:grid-cols-2 gap-2">
                        {Object.entries(selectedPromoRelease.platform_links || {}).map(([platform, value]) => (
                          <a
                            key={platform}
                            href={value}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded-lg border border-white/10 bg-surface px-3 py-3 text-sm text-gray-200 hover:border-[#0070f3]/40 hover:text-white"
                          >
                            {platform.replace(/_/g, ' ')}
                          </a>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-lg border border-white/10 bg-surface-elevated p-5 space-y-4">
                    <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Free Campaign Copy</p>
                    <div className="rounded-lg border border-white/10 bg-surface px-4 py-3">
                      <p className="text-xs text-gray-500">Headline</p>
                      <p className="text-white">{promoCopy?.headline}</p>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-surface px-4 py-3">
                      <p className="text-xs text-gray-500">Short Caption</p>
                      <p className="text-white">{promoCopy?.shortCaption}</p>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-surface px-4 py-3">
                      <p className="text-xs text-gray-500">CTA</p>
                      <p className="text-white">{promoCopy?.cta}</p>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-surface px-4 py-3">
                      <p className="text-xs text-gray-500">Playlist Prioritizing Angle</p>
                      <p className="text-white">{promoCopy?.playlistPitch}</p>
                    </div>
                    <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-4 py-3">
                      <p className="text-xs text-emerald-300 mb-1">AI Assist Ready</p>
                      <p className="text-sm text-gray-300">
                        This first pass uses built-in campaign templates. We can wire a free model next once you pick the provider you want to run.
                      </p>
                    </div>
                  </div>

                  <div className="rounded-lg border border-white/10 bg-surface-elevated p-5 space-y-4">
                    <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Campaign Kit</p>
                    {[
                      ['Instagram Caption', campaignKit?.instagramCaption],
                      ['TikTok Hook', campaignKit?.tiktokHook],
                      ['YouTube Description', campaignKit?.youtubeDescription],
                      ['Fan Email Subject', campaignKit?.fanEmailSubject],
                      ['Release-Day Checklist', campaignKit?.releaseDayChecklist],
                    ].map(([label, value]) => (
                      <div key={label} className="rounded-lg border border-white/10 bg-surface px-4 py-3">
                        <div className="flex items-center justify-between gap-3 mb-2">
                          <p className="text-xs text-gray-500">{label}</p>
                          <Button type="button" size="sm" variant="ghost" className="text-[#66a8ff] hover:bg-[#0070f3]/10" onClick={() => copyToClipboard(value)}>
                            <Copy className="w-3 h-3 mr-2" />
                            {copiedValue === value ? 'Copied' : 'Copy'}
                          </Button>
                        </div>
                        <p className="text-white text-sm">{value}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selectedPromoRelease && (
                <div className="grid lg:grid-cols-2 gap-6 mt-6">
                  <div className={`rounded-lg border border-white/10 bg-gradient-to-br ${selectedTheme.panel} p-5`}>
                    <p className="text-xs uppercase tracking-[0.2em] text-white/60 mb-3">Smart Link Preview Theme</p>
                    <div className="rounded-2xl border border-white/10 bg-black/20 p-5">
                      <div className="w-14 h-14 rounded-2xl mb-4" style={{ backgroundColor: selectedTheme.accent }} />
                      <h3 className="font-unbounded text-xl text-white mb-2">{promoHeadline || promoCopy?.headline}</h3>
                      <p className="text-sm text-white/75 mb-4">{promoFanMessage || promoCopy?.shortCaption}</p>
                      <div className="inline-flex rounded-full px-3 py-1 text-xs font-medium text-white" style={{ backgroundColor: `${selectedTheme.accent}33`, border: `1px solid ${selectedTheme.accent}` }}>
                        {promoCopy?.cta}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-lg border border-white/10 bg-surface-elevated p-5 space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Brand Identity</p>
                        <h3 className="font-unbounded text-lg text-white">Per-release presentation</h3>
                      </div>
                      {!canManageReleaseBranding && (
                        <span className="text-xs text-amber-300">Label or Enterprise only</span>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                      {marketingThemePresets.map((theme) => (
                        <button
                          key={theme.key}
                          type="button"
                          disabled={!canManageReleaseBranding}
                          onClick={() => setPromoThemeKey(theme.key)}
                          className={`rounded-lg border p-3 text-left ${promoThemeKey === theme.key ? 'border-[#0070f3] bg-[#0070f3]/10' : 'border-white/10 bg-surface'} ${!canManageReleaseBranding ? 'opacity-50 cursor-not-allowed' : ''}`}
                        >
                          <div className="w-full h-10 rounded mb-2" style={{ background: `linear-gradient(135deg, ${theme.accent}, #0a0a0a)` }} />
                          <p className="text-sm text-white">{theme.label}</p>
                        </button>
                      ))}
                    </div>
                    <div>
                      <Label className="text-gray-300">Headline Override</Label>
                      <Input value={promoHeadline} onChange={(event) => setPromoHeadline(event.target.value)} disabled={!canManageReleaseBranding} className="mt-1 bg-surface border-white/10 text-white" />
                    </div>
                    <div>
                      <Label className="text-gray-300">Fan Message</Label>
                      <Textarea value={promoFanMessage} onChange={(event) => setPromoFanMessage(event.target.value)} disabled={!canManageReleaseBranding} className="mt-1 bg-surface border-white/10 text-white min-h-28" />
                    </div>
                    <Button onClick={handleSaveMarketingSettings} disabled={!canManageReleaseBranding || savingMarketing} className="bg-[#0070f3] hover:bg-[#328bf6] text-white">
                      {savingMarketing ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <CheckCircle2 className="w-4 h-4 mr-2" />}
                      Save Smart Link Styling
                    </Button>
                  </div>
                </div>
              )}
            </motion.div>
          </TabsContent>

          <TabsContent value="fixer">
            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="rounded-lg bg-surface border border-white/10 p-6">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-12 h-12 rounded-lg bg-amber-500/20 flex items-center justify-center">
                  <Wrench className="w-6 h-6 text-amber-400" />
                </div>
                <div>
                  <h2 className="font-unbounded font-semibold text-white">Fixer Tool</h2>
                  <p className="text-sm text-gray-400">Use this only for one-platform fixes. General metadata changes should use Edit Release.</p>
                </div>
              </div>

              {fixerSuccess && (
                <div className="mb-6 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
                  {fixerSuccess}
                </div>
              )}

              <div className="grid lg:grid-cols-2 gap-6">
                <div className="space-y-4">
                  <div>
                    <Label className="text-gray-300">Release</Label>
                    <Select value={fixerRelease} onValueChange={setFixerRelease}>
                      <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white">
                        <SelectValue placeholder="Choose a release" />
                      </SelectTrigger>
                      <SelectContent className="bg-surface border-white/10">
                        {releaseOptions.map((release) => (
                          <SelectItem key={release.id} value={release.id} className="text-white">{release.title}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-gray-300">Platform</Label>
                    <Select value={fixerPlatform} onValueChange={setFixerPlatform}>
                      <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white">
                        <SelectValue placeholder="Choose a platform" />
                      </SelectTrigger>
                      <SelectContent className="bg-surface border-white/10">
                        {fixerPlatforms.map((platform) => (
                          <SelectItem key={platform} value={platform} className="text-white">{platform.replace(/_/g, ' ')}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-gray-300">Issue Type</Label>
                    <Select value={fixerType} onValueChange={setFixerType}>
                      <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white">
                        <SelectValue placeholder="What needs fixing?" />
                      </SelectTrigger>
                      <SelectContent className="bg-surface border-white/10">
                        {fixerIssueTypes.map((issue) => (
                          <SelectItem key={issue} value={issue} className="text-white">{issue.replace(/_/g, ' ')}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-gray-300">Details</Label>
                    <Textarea value={fixerDetails} onChange={(event) => setFixerDetails(event.target.value)} placeholder="Tell us exactly what should change on that specific platform." className="mt-1 min-h-32 bg-surface-elevated border-white/10 text-white" />
                  </div>
                  <Button onClick={handleFixerSubmit} disabled={fixerSubmitting || !fixerRelease || !fixerPlatform || !fixerType || !fixerDetails.trim()} className="bg-amber-500 hover:bg-amber-600 text-white">
                    {fixerSubmitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Wrench className="w-4 h-4 mr-2" />}
                    Submit Fix Request
                  </Button>
                </div>

                <div className="rounded-lg border border-white/10 bg-surface-elevated p-5">
                  <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-3">When To Use This</p>
                  <div className="space-y-3 text-sm text-gray-300">
                    <p>Remove a release from one platform only.</p>
                    <p>Fix store-specific metadata issues that do not affect every DSP.</p>
                    <p>Request an artwork or audio correction on a single service.</p>
                    <p>For normal release edits, use the new Edit button in Music.</p>
                  </div>
                </div>
              </div>
            </motion.div>
          </TabsContent>

          <TabsContent value="lyrics">
            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="rounded-lg bg-surface border border-white/10 p-6">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-12 h-12 rounded-lg bg-purple-500/20 flex items-center justify-center">
                  <Captions className="w-6 h-6 text-purple-300" />
                </div>
                <div>
                  <h2 className="font-unbounded font-semibold text-white">Lyrics Submission</h2>
                  <p className="text-sm text-gray-400">Submit release or track lyrics for admin approval.</p>
                </div>
              </div>

              {lyricsSuccess && (
                <div className="mb-6 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
                  {lyricsSuccess}
                </div>
              )}

              <div className="grid lg:grid-cols-2 gap-6">
                <div className="space-y-4">
                  <div>
                    <Label className="text-gray-300">Release</Label>
                    <Select value={lyricsRelease} onValueChange={setLyricsRelease}>
                      <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white">
                        <SelectValue placeholder="Choose a release" />
                      </SelectTrigger>
                      <SelectContent className="bg-surface border-white/10">
                        {releaseOptions.map((release) => (
                          <SelectItem key={release.id} value={release.id} className="text-white">{release.title}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-gray-300">Track</Label>
                    <Select value={lyricsTrackNumber} onValueChange={setLyricsTrackNumber}>
                      <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white">
                        <SelectValue placeholder="Choose track" />
                      </SelectTrigger>
                      <SelectContent className="bg-surface border-white/10">
                        <SelectItem value="release" className="text-white">Release-level lyrics</SelectItem>
                        {(lyricsReleaseRecord?.tracks || []).map((track) => (
                          <SelectItem key={track.track_number} value={String(track.track_number)} className="text-white">
                            Track {track.track_number}: {track.title}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-gray-300">Lyrics</Label>
                    <Textarea value={lyricsText} onChange={(event) => setLyricsText(event.target.value)} placeholder="Paste the final lyrics here." className="mt-1 min-h-48 bg-surface-elevated border-white/10 text-white" />
                  </div>
                  <Button onClick={handleLyricsSubmit} disabled={lyricsSubmitting || !lyricsRelease || !lyricsText.trim()} className="bg-purple-500 hover:bg-purple-600 text-white">
                    {lyricsSubmitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Captions className="w-4 h-4 mr-2" />}
                    Submit Lyrics
                  </Button>
                </div>

                <div className="rounded-lg border border-white/10 bg-surface-elevated p-5">
                  <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-3">Recent Submissions</p>
                  {lyricsSubmissions.length === 0 ? (
                    <p className="text-sm text-gray-400">No lyrics submissions yet.</p>
                  ) : (
                    <div className="space-y-3">
                      {lyricsSubmissions.slice(0, 6).map((submission) => (
                        <div key={submission.id} className="rounded-lg border border-white/10 bg-surface px-4 py-3">
                          <p className="text-white text-sm font-medium">{submission.release_title}</p>
                          <p className="text-xs text-gray-500 mt-1">
                            {submission.track_title ? `Track ${submission.track_number}: ${submission.track_title}` : 'Release-level lyrics'}
                          </p>
                          <p className={`text-xs mt-2 ${
                            submission.status === 'approved'
                              ? 'text-emerald-300'
                              : submission.status === 'rejected'
                              ? 'text-red-300'
                              : 'text-amber-300'
                          }`}>
                            {submission.status}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          </TabsContent>

          <TabsContent value="vault">
            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="rounded-lg bg-surface border border-white/10 p-6">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-12 h-12 rounded-lg bg-purple-500/20 flex items-center justify-center">
                  <Archive className="w-6 h-6 text-purple-400" />
                </div>
                <div>
                  <h2 className="font-unbounded font-semibold text-white">Vault</h2>
                  <p className="text-sm text-gray-400">Download every release, song, and artwork file your account can access from one place.</p>
                </div>
              </div>

              {loadingVault ? (
                <div className="flex items-center justify-center py-16">
                  <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
                </div>
              ) : vault.length === 0 ? (
                <div className="text-center py-16 text-gray-400">No release assets are ready in Vault yet.</div>
              ) : (
                <div className="grid gap-4">
                  {vault.map((item) => (
                    <div key={item.id} className="p-4 rounded-lg bg-surface-elevated border border-white/10">
                      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-12 h-12 rounded bg-gradient-to-br from-[#0070f3]/30 to-purple-500/30 flex items-center justify-center shrink-0">
                            <Music className="w-6 h-6 text-white" />
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium text-white truncate">{item.title}</p>
                            <p className="text-xs text-gray-500 mt-1">
                              {item.primary_artists?.length ? item.primary_artists.join(', ') : 'Release asset'}
                            </p>
                          </div>
                        </div>
                        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                          {item.download_audio_url ? (
                            <a
                              href={item.download_audio_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/10 bg-surface px-3 py-2 text-sm text-white hover:bg-white/5"
                            >
                              <Download className="w-4 h-4" />
                              Download Release Audio
                            </a>
                          ) : (
                            <div className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-gray-500">
                              No release audio file
                            </div>
                          )}
                          {item.download_artwork_url ? (
                            <a
                              href={item.download_artwork_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/10 bg-surface px-3 py-2 text-sm text-white hover:bg-white/5"
                            >
                              <Download className="w-4 h-4" />
                              Download Artwork
                            </a>
                          ) : (
                            <div className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-gray-500">
                              No artwork file
                            </div>
                          )}
                          <a
                            href={`/music?release=${encodeURIComponent(item.id)}`}
                            className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#0070f3]/30 bg-[#0070f3]/10 px-3 py-2 text-sm text-[#c7ddff] hover:bg-[#0070f3]/20"
                          >
                            <ExternalLink className="w-4 h-4" />
                            Open in Music
                          </a>
                        </div>
                      </div>

                      {Array.isArray(item.tracks) && item.tracks.some((track) => track.audio_url) && (
                        <div className="mt-4 rounded-xl border border-white/10 bg-black/20 p-3">
                          <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-3">Track Downloads</p>
                          <div className="space-y-2">
                            {item.tracks.map((track) => (
                              <div key={track.track_number || track.title} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-lg border border-white/5 bg-surface px-3 py-2">
                                <div>
                                  <p className="text-sm text-white">
                                    {track.track_number ? `${track.track_number}. ` : ''}
                                    {track.title || 'Untitled Track'}
                                  </p>
                                  <p className="text-xs text-gray-500">
                                    {track.audio_url ? 'Audio file ready' : 'No audio file available'}
                                  </p>
                                </div>
                                {track.audio_url ? (
                                  <a
                                    href={track.audio_url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/10 bg-surface-elevated px-3 py-2 text-xs text-white hover:bg-white/5"
                                  >
                                    <Download className="w-4 h-4" />
                                    Download Track
                                  </a>
                                ) : null}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
          </TabsContent>

          <TabsContent value="content-id">
            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="rounded-lg bg-surface border border-white/10 p-6">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-12 h-12 rounded-lg bg-white/10 flex items-center justify-center">
                  <Youtube className="w-6 h-6 text-white" />
                </div>
                <div>
                  <h2 className="font-unbounded font-semibold text-white">
                    {hasContentIdDashboardAccess ? 'Content ID Dashboard' : 'Content ID Application'}
                  </h2>
                  <p className="text-sm text-gray-400">
                    {hasContentIdDashboardAccess
                      ? 'Manage approved Content ID access and track SourceAudio handoffs.'
                      : 'Apply to unlock the Content ID dashboard. You must own 100% of the rights.'}
                  </p>
                </div>
              </div>

              {contentIdSuccess && (
                <div className="mb-6 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
                  {contentIdSuccess}
                </div>
              )}

              {hasContentIdDashboardAccess ? (
                <div className="space-y-6">
                  <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-5">
                  <div className="mb-4 flex items-center gap-3">
                    <CheckCircle2 className="h-5 w-5 text-emerald-300" />
                    <div>
                      <h3 className="font-unbounded text-base text-white">Dashboard Access Active</h3>
                      <p className="text-sm text-gray-300">Approved songs can look up and release SourceAudio Content ID claims.</p>
                    </div>
                  </div>
                  <div className="grid gap-3 md:grid-cols-2">
                    {approvedContentIdApplications.map((item) => (
                      <div key={item.id} className="rounded-lg border border-white/10 bg-black/20 p-4">
                        <div className="mb-3 flex flex-wrap items-center gap-2">
                          <span className={`rounded-full border px-3 py-1 text-xs ${getContentIdStatusClass(item.status)}`}>
                            {getContentIdStatusLabel(item.status)}
                          </span>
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
                        </div>
                        <p className="font-medium text-white">{item.release_title || item.release?.title || 'Untitled release'}</p>
                        <p className="mt-1 text-sm text-gray-400">Rights owner: {item.rights_owner_name || 'N/A'}</p>
                        <p className="mt-1 text-xs text-gray-500">
                          Audio: {item.content_id_audio_source === 'upload' ? item.content_id_audio_original_filename || 'Uploaded for Content ID' : 'Using release audio'}
                        </p>
                        {Array.isArray(item.sourceaudio_import_uploads) && item.sourceaudio_import_uploads.length > 0 && (
                          <p className="mt-1 text-sm text-gray-400">
                            {item.sourceaudio_import_uploads.length} track{item.sourceaudio_import_uploads.length === 1 ? '' : 's'} submitted to The Record Base
                          </p>
                        )}
                        <p className="mt-1 text-xs text-gray-500">Submitted {item.created_at ? new Date(item.created_at).toLocaleDateString() : 'recently'}</p>
                      </div>
                    ))}
                  </div>
                  {pendingContentIdApplications.length > 0 && (
                    <div className="mt-4 rounded-lg border border-amber-500/20 bg-amber-500/10 p-4">
                      <p className="text-xs uppercase tracking-[0.2em] text-amber-200">Waiting For Review</p>
                      <div className="mt-3 space-y-2">
                        {pendingContentIdApplications.map((item) => (
                          <div key={item.id} className="flex flex-col gap-2 rounded-lg border border-white/10 bg-black/20 p-3 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                              <p className="font-medium text-white">{item.release_title || item.release?.title || 'Untitled release'}</p>
                              <p className="text-sm text-gray-400">Rights owner: {item.rights_owner_name || 'N/A'}</p>
                              <p className="text-xs text-gray-500">
                                Audio: {item.content_id_audio_source === 'upload' ? item.content_id_audio_original_filename || 'Uploaded for Content ID' : 'Using release audio'}
                              </p>
                            </div>
                            <span className={`w-fit rounded-full border px-3 py-1 text-xs ${getContentIdStatusClass(item.status)}`}>
                              {getContentIdStatusLabel(item.status)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                  <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
                    <div className="rounded-lg border border-white/10 bg-surface-elevated p-5">
                      <h3 className="font-unbounded text-lg text-white">Claim Lookup</h3>
                      <p className="mt-1 text-sm text-gray-400">Select an approved song, then search by claim, video, channel, or SourceAudio track ID.</p>
                      <div className="mt-4 space-y-4">
                        <div>
                          <Label className="text-gray-300">Approved Song</Label>
                          <Select value={contentIdDashboardApplication} onValueChange={setContentIdDashboardApplication}>
                            <SelectTrigger className="mt-1 bg-surface border-white/10 text-white">
                              <SelectValue placeholder="Choose approved song" />
                            </SelectTrigger>
                            <SelectContent className="bg-surface border-white/10">
                              {approvedContentIdApplications.map((item) => (
                                <SelectItem key={item.id} value={item.id} className="text-white">{item.release_title || item.release?.title || 'Untitled release'}</SelectItem>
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
                                value={contentIdClaimFilters[key]}
                                onChange={(event) => setContentIdClaimFilters((current) => ({ ...current, [key]: event.target.value }))}
                                placeholder={key === 'track_id' ? selectedContentIdDashboardApplication?.sourceaudio_track_id || 'Optional' : 'Optional'}
                                className="mt-1 bg-surface border-white/10 text-white"
                              />
                            </div>
                          ))}
                        </div>
                        <Button onClick={handleContentIdClaimsQuery} disabled={contentIdDashboardLoading || !selectedContentIdDashboardApplication} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                          {contentIdDashboardLoading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Search className="w-4 h-4 mr-2" />}
                          Look Up Claims
                        </Button>
                        {contentIdClaimsResult && (
                          <div className="rounded-lg border border-white/10 bg-black/20 p-4">
                            {contentIdClaimsResult.error ? (
                              <p className="text-sm text-red-300">{contentIdClaimsResult.error}</p>
                            ) : (contentIdClaimsResult.claim || []).length === 0 ? (
                              <p className="text-sm text-gray-400">No claims found for that search.</p>
                            ) : (
                              <div className="space-y-2">
                                {(contentIdClaimsResult.claim || []).map((claim) => (
                                  <div key={claim.claim_id || claim.video_id} className="rounded-md border border-white/5 bg-surface px-3 py-2">
                                    <p className="text-sm font-medium text-white">{claim.video_title || 'Untitled video'}</p>
                                    <p className="mt-1 text-xs text-gray-400">Claim {claim.claim_id || 'N/A'} · Video {claim.video_id || 'N/A'}</p>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="rounded-lg border border-white/10 bg-surface-elevated p-5">
                      <h3 className="font-unbounded text-lg text-white">Release A Claim</h3>
                      <p className="mt-1 text-sm text-gray-400">Use the claim, video, channel, or track ID from SourceAudio to release the claim.</p>
                      <div className="mt-4 space-y-4">
                        <div>
                          <Label className="text-gray-300">Release by</Label>
                          <Select value={contentIdReleaseType} onValueChange={setContentIdReleaseType}>
                            <SelectTrigger className="mt-1 bg-surface border-white/10 text-white">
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
                            value={contentIdReleaseId}
                            onChange={(event) => setContentIdReleaseId(event.target.value)}
                            placeholder={contentIdReleaseType === 'track' ? selectedContentIdDashboardApplication?.sourceaudio_track_id || 'Track ID' : 'Paste ID'}
                            className="mt-1 bg-surface border-white/10 text-white"
                          />
                        </div>
                        <Button onClick={handleContentIdClaimRelease} disabled={contentIdDashboardLoading || !selectedContentIdDashboardApplication || !contentIdReleaseId.trim()} className="bg-emerald-600 text-white hover:bg-emerald-500">
                          {contentIdDashboardLoading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <CheckCircle2 className="w-4 h-4 mr-2" />}
                          Release Claim
                        </Button>
                        {contentIdReleaseResult && (
                          <div className="rounded-lg border border-white/10 bg-black/20 p-4">
                            {(Array.isArray(contentIdReleaseResult) ? contentIdReleaseResult : []).map((row) => (
                              <div key={`${row.type || 'claim'}-${row.id || row.error?.error}`} className="rounded-md border border-white/5 bg-surface px-3 py-2">
                                <p className={row.success ? 'text-sm text-emerald-300' : 'text-sm text-red-300'}>
                                  {row.success ? 'Claim release sent successfully.' : row.error?.error || row.error?.msg || 'Claim release failed.'}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ) : visibleContentIdApplications.length > 0 ? (
                <div className="mb-6 rounded-lg border border-amber-500/20 bg-amber-500/10 p-5">
                  <h3 className="font-unbounded text-base text-white">Application Status</h3>
                  <div className="mt-4 space-y-3">
                    {visibleContentIdApplications.map((item) => (
                      <div key={item.id} className="flex flex-col gap-2 rounded-lg border border-white/10 bg-black/20 p-4 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <p className="font-medium text-white">{item.release_title || item.release?.title || 'Untitled release'}</p>
                          <p className="text-sm text-gray-400">Rights owner: {item.rights_owner_name || 'N/A'}</p>
                        </div>
                        <span className={`w-fit rounded-full border px-3 py-1 text-xs ${getContentIdStatusClass(item.status)}`}>
                          {getContentIdStatusLabel(item.status)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="grid lg:grid-cols-2 gap-6">
                <div className="space-y-4">
                  {hasContentIdDashboardAccess && (
                    <div>
                      <h3 className="font-unbounded text-lg text-white">Submit Another Release</h3>
                      <p className="mt-1 text-sm text-gray-400">Send another approved song into the Content ID review flow.</p>
                    </div>
                  )}
                  <div>
                    <Label className="text-gray-300">Song</Label>
                    <Select value={contentIdRelease} onValueChange={setContentIdRelease}>
                      <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white">
                        <SelectValue placeholder="Choose the song to submit" />
                      </SelectTrigger>
                      <SelectContent className="bg-surface border-white/10">
                        {contentIdReleaseOptions.map((release) => (
                          <SelectItem key={release.id} value={release.id} className="text-white">{release.title}</SelectItem>
                        ))}
                        {contentIdReleaseOptions.length === 0 && (
                          <SelectItem value="none" disabled className="text-gray-400">No available songs</SelectItem>
                        )}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                    <Label className="text-gray-300">Audio Source</Label>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => {
                          setContentIdAudioSource('existing');
                          setContentIdAudioFile(null);
                        }}
                        className={`rounded-lg border px-4 py-3 text-left text-sm transition ${contentIdAudioSource === 'existing' ? 'border-[#0070f3]/50 bg-[#0070f3]/10 text-white' : 'border-white/10 bg-black/20 text-gray-300 hover:bg-white/5'}`}
                      >
                        <span className="font-medium">Use song audio</span>
                        <span className="mt-1 block text-xs text-gray-500">Use the audio already uploaded on this release.</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setContentIdAudioSource('upload')}
                        className={`rounded-lg border px-4 py-3 text-left text-sm transition ${contentIdAudioSource === 'upload' ? 'border-[#0070f3]/50 bg-[#0070f3]/10 text-white' : 'border-white/10 bg-black/20 text-gray-300 hover:bg-white/5'}`}
                      >
                        <span className="font-medium">Upload audio</span>
                        <span className="mt-1 block text-xs text-gray-500">Attach a Content ID-specific WAV, MP3, AIFF, FLAC, or M4A.</span>
                      </button>
                    </div>
                    {contentIdAudioSource === 'upload' && (
                      <div className="mt-4">
                        <Input
                          type="file"
                          accept=".wav,.mp3,.aiff,.aif,.flac,.m4a,audio/*"
                          onChange={(event) => setContentIdAudioFile(event.target.files?.[0] || null)}
                          className="bg-surface border-white/10 text-white"
                        />
                        {contentIdAudioFile && (
                          <p className="mt-2 text-xs text-gray-400">{contentIdAudioFile.name}</p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <Label className="text-gray-300">Rights Owner Name</Label>
                      <Input
                        value={contentIdRightsOwnerName}
                        onChange={(event) => setContentIdRightsOwnerName(event.target.value)}
                        placeholder="Legal name or company"
                        className="mt-1 bg-surface-elevated border-white/10 text-white"
                      />
                    </div>
                    <div>
                      <Label className="text-gray-300">Rights Owner Email</Label>
                      <Input
                        type="email"
                        value={contentIdRightsOwnerEmail}
                        onChange={(event) => setContentIdRightsOwnerEmail(event.target.value)}
                        placeholder="rights@example.com"
                        className="mt-1 bg-surface-elevated border-white/10 text-white"
                      />
                    </div>
                  </div>

                  <div>
                    <Label className="text-gray-300">Notes</Label>
                    <Textarea
                      value={contentIdEvidenceNotes}
                      onChange={(event) => setContentIdEvidenceNotes(event.target.value)}
                      placeholder="Anything we should know before submitting this to SourceAudio."
                      className="mt-1 min-h-32 bg-surface-elevated border-white/10 text-white"
                    />
                  </div>

                  <label className="flex items-start gap-3 rounded-lg border border-white/10 bg-surface-elevated p-4">
                    <Checkbox
                      checked={contentIdRightsAttestation}
                      onCheckedChange={(checked) => setContentIdRightsAttestation(Boolean(checked))}
                      className="mt-1"
                    />
                    <span className="text-sm text-gray-300">
                      I confirm that I own 100% of the rights to this song and that it does not contain uncleared samples, beats, loops, covers, remixes, or third-party content.
                    </span>
                  </label>

                  <Button
                    onClick={handleContentIdSubmit}
                    disabled={contentIdSubmitting || !contentIdRelease || contentIdReleaseOptions.length === 0 || !contentIdRightsOwnerName.trim() || !contentIdRightsAttestation || (contentIdAudioSource === 'upload' && !contentIdAudioFile)}
                    className="bg-white text-black hover:bg-white/90"
                  >
                    {contentIdSubmitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Mail className="w-4 h-4 mr-2" />}
                    Submit Application
                  </Button>
                </div>

                <div className="rounded-lg border border-white/10 bg-surface-elevated p-5">
                  <h3 className="font-unbounded text-lg text-white mb-3">What We Need</h3>
                  <div className="space-y-3 text-sm text-gray-300">
                    <p>Pick the exact song you want reviewed for Content ID.</p>
                    <p>You must own 100% of the master and composition rights.</p>
                    <p>Do not submit songs with uncleared samples, leased beats that prohibit Content ID, remixes, covers, or third-party loops.</p>
                    <p>The application goes to the admin Content ID acceptance queue before anything is submitted to SourceAudio.</p>
                  </div>
                </div>
              </div>
            </motion.div>
          </TabsContent>
        </Tabs>
      </div>
    </Layout>
  );
}
