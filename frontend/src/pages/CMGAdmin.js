import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AlertTriangle, ArrowUpRight, BadgeCheck, CheckCircle2, Copyright, Disc3, Edit3, Eye, EyeOff, FileAudio, GripVertical, Loader2, Lock, Plus, RefreshCw, Save, Search, Shield, Trash2, Upload, Users } from 'lucide-react';
import { cmgAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';

const tabs = [
  { key: 'overview', label: 'Overview' },
  { key: 'site', label: 'Site Editor' },
  { key: 'labels', label: 'Labels' },
  { key: 'artists', label: 'Artists' },
  { key: 'releases', label: 'Releases' },
  { key: 'music-library', label: 'Music Library' },
  { key: 'content-id', label: 'Copyright & Content ID' },
  { key: 'team', label: 'Team' },
];

const roleLabels = {
  cmg_owner: 'Owner',
  cmg_admin: 'Admin',
  cmg_manager: 'Manager',
  cmg_viewer: 'Viewer',
};

const blankLabel = { name: '', description: '', city: '', image_url: '', active: true, featured: false };
const blankArtist = { name: '', label_id: '', bio: '', genre: '', city: '', image_url: '', active: true, featured: false };
const blankInvite = { name: '', email: '', role: 'cmg_viewer' };

function Field({ label, value, onChange, textarea = false, disabled = false, type = 'text' }) {
  const Component = textarea ? 'textarea' : 'input';
  return (
    <label className="block">
      <span className="text-sm font-semibold text-white/70">{label}</span>
      <Component
        type={textarea ? undefined : type}
        value={value || ''}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        className={`mt-2 w-full rounded-lg border border-white/10 bg-white/[0.04] px-4 py-3 text-white outline-none transition focus:border-[#f4a100] ${textarea ? 'min-h-28 resize-y' : ''} ${disabled ? 'opacity-60' : ''}`}
      />
    </label>
  );
}

function Toggle({ label, checked, onChange, disabled = false }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`inline-flex min-h-11 items-center gap-3 rounded-lg border px-4 text-sm font-bold transition ${checked ? 'border-[#f4a100] bg-[#f4a100]/15 text-[#f8c766]' : 'border-white/10 bg-white/[0.04] text-white/70'} ${disabled ? 'opacity-60' : ''}`}
    >
      <CheckCircle2 className="h-4 w-4" />
      {label}
    </button>
  );
}

function ImageUploadField({ label, imageUrl, disabled, onUploaded }) {
  const [uploading, setUploading] = useState(false);

  const handleFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || disabled) return;
    setUploading(true);
    try {
      const { data } = await cmgAPI.uploadImage(file);
      onUploaded(data.image_url);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div>
      <span className="text-sm font-semibold text-white/70">{label}</span>
      <div className="mt-2 flex items-center gap-4">
        <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-white/[0.04] text-white/40">
          {imageUrl ? <img src={imageUrl} alt="" className="h-full w-full object-cover" /> : <Upload className="h-5 w-5" />}
        </div>
        <label className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-white/10 px-4 text-sm font-bold text-white transition hover:bg-white/5 ${disabled ? 'pointer-events-none opacity-50' : ''}`}>
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
          Upload Image
          <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" disabled={disabled || uploading} onChange={handleFile} />
        </label>
      </div>
    </div>
  );
}

function CMGPanel({ title, icon: Icon = Edit3, children, action }) {
  return (
    <section className="rounded-lg border border-white/10 bg-[#07111f]">
      <div className="flex flex-col gap-4 border-b border-white/10 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Icon className="h-5 w-5 text-[#f4a100]" />
          <h2 className="text-xl font-black text-white">{title}</h2>
        </div>
        {action}
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

function canEditSite(role) {
  return role === 'cmg_owner' || role === 'cmg_admin';
}

function canEditRoster(role) {
  return role === 'cmg_owner' || role === 'cmg_admin' || role === 'cmg_manager';
}

function moveListItem(items, fromIndex, toIndex) {
  if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return items;
  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

function formatDate(value) {
  if (!value) return 'Not recorded';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Not recorded' : date.toLocaleString();
}

function statusBadgeClass(status) {
  const normalized = String(status || '').toLowerCase();
  if (['distributed', 'approved', 'cleared', 'sourceaudio_submitted', 'whitelisted', 'dispute_resolved'].includes(normalized)) {
    return 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200';
  }
  if (['pending', 'pending_distribution', 'clearing', 'content_id_accepted', 'processing'].includes(normalized)) {
    return 'border-amber-400/30 bg-amber-500/10 text-amber-200';
  }
  if (['flagged', 'failed', 'rejected', 'store_rejected'].includes(normalized)) {
    return 'border-red-400/30 bg-red-500/10 text-red-200';
  }
  return 'border-white/10 bg-white/5 text-white/60';
}

function AssetPill({ ok, label, detail }) {
  return (
    <span className={`inline-flex min-h-8 items-center gap-2 rounded-lg border px-3 text-xs font-bold ${ok ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200' : 'border-amber-400/30 bg-amber-500/10 text-amber-200'}`}>
      {ok ? <BadgeCheck className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
      {label}{detail ? ` / ${detail}` : ''}
    </span>
  );
}

export default function CMGAdmin() {
  const location = useLocation();
  const { user, loading: authLoading, login } = useAuth();
  const [activeTab, setActiveTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState(location.state?.successMessage || '');
  const [summary, setSummary] = useState(null);
  const [site, setSite] = useState(null);
  const [labels, setLabels] = useState([]);
  const [artists, setArtists] = useState([]);
  const [releaseData, setReleaseData] = useState({ releases: [], candidates: [], labels: [], artists: [] });
  const [contentIdData, setContentIdData] = useState({ items: [], releases: [], count: 0 });
  const [team, setTeam] = useState({ members: [], invites: [] });
  const [labelDraft, setLabelDraft] = useState(blankLabel);
  const [artistDraft, setArtistDraft] = useState(blankArtist);
  const [inviteDraft, setInviteDraft] = useState(blankInvite);
  const [releaseDraft, setReleaseDraft] = useState({ release_id: '', label_id: '', artist_id: '', public: true, featured: false, include_related_label_releases: true });
  const [labelSearch, setLabelSearch] = useState('');
  const [artistSearch, setArtistSearch] = useState('');
  const [platformArtistSearch, setPlatformArtistSearch] = useState('');
  const [platformArtists, setPlatformArtists] = useState([]);
  const [platformArtistLoading, setPlatformArtistLoading] = useState(false);
  const [releaseSearch, setReleaseSearch] = useState('');
  const [releaseListSearch, setReleaseListSearch] = useState('');
  const [musicLibrarySearch, setMusicLibrarySearch] = useState('');
  const [musicLibraryFilter, setMusicLibraryFilter] = useState('all');
  const [contentIdSearch, setContentIdSearch] = useState('');
  const [releaseLoading, setReleaseLoading] = useState(false);
  const [dragState, setDragState] = useState(null);
  const [cmgEmail, setCmgEmail] = useState('');
  const [cmgPassword, setCmgPassword] = useState('');
  const [showCmgPassword, setShowCmgPassword] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');

  const viewerRole = summary?.viewer?.role;
  const siteEditable = canEditSite(viewerRole);
  const rosterEditable = canEditRoster(viewerRole);

  const loadAll = async () => {
    setError('');
    setLoading(true);
    const requests = await Promise.allSettled([
      cmgAPI.getSummary(),
      cmgAPI.getSite(),
      cmgAPI.getLabels(),
      cmgAPI.getArtists(),
      cmgAPI.getReleases(),
      cmgAPI.getContentIdSummary(),
      cmgAPI.getTeam(),
    ]);

    const [summaryRes, siteRes, labelsRes, artistsRes, releasesRes, contentIdRes, teamRes] = requests;
    const firstRejected = requests.find((result) => result.status === 'rejected');

    if (summaryRes.status === 'fulfilled') {
      setSummary(summaryRes.value.data);
    }
    if (siteRes.status === 'fulfilled') setSite(siteRes.value.data);
    if (labelsRes.status === 'fulfilled') setLabels(labelsRes.value.data || []);
    if (artistsRes.status === 'fulfilled') setArtists(artistsRes.value.data || []);
    if (releasesRes.status === 'fulfilled') setReleaseData(releasesRes.value.data || { releases: [], candidates: [], labels: [], artists: [] });
    if (contentIdRes.status === 'fulfilled') setContentIdData(contentIdRes.value.data || { items: [], releases: [], count: 0 });
    if (teamRes.status === 'fulfilled') setTeam(teamRes.value.data || { members: [], invites: [] });

    if (summaryRes.status === 'rejected') {
      const status = summaryRes.reason?.response?.status;
      setError(status === 401 ? 'Please log in to open CMG admin.' : (summaryRes.reason?.response?.data?.detail || 'Unable to load CMG admin.'));
    } else if (firstRejected) {
      setError(firstRejected.reason?.response?.data?.detail || 'Some CMG admin sections could not be loaded.');
    }
    setLoading(false);
  };

  useEffect(() => {
    if (authLoading) return;
    if (!user || user === false) {
      setLoading(false);
      setSummary(null);
      setError('Please log in to open CMG admin.');
      return;
    }
    loadAll();
  }, [authLoading, user]);

  const handleCMGLogin = async (event) => {
    event.preventDefault();
    setLoginError('');
    setError('');
    setLoginLoading(true);
    try {
      await login(cmgEmail, cmgPassword);
      setCmgEmail('');
      setCmgPassword('');
      await loadAll();
    } catch (err) {
      setLoginError(err.message || 'Unable to sign in to CMG admin.');
    } finally {
      setLoginLoading(false);
    }
  };

  const counts = summary?.counts || {};
  const recentActivity = summary?.recent_activity || [];

  const candidateOptions = useMemo(() => releaseData.candidates || [], [releaseData]);
  const selectedCandidate = useMemo(() => (
    candidateOptions.find((release) => release.id === releaseDraft.release_id) || null
  ), [candidateOptions, releaseDraft.release_id]);
  const filteredLabels = useMemo(() => {
    const query = labelSearch.trim().toLowerCase();
    if (!query) return labels;
    return labels.filter((label) => [label.name, label.city, label.description].some((value) => String(value || '').toLowerCase().includes(query)));
  }, [labels, labelSearch]);
  const filteredArtists = useMemo(() => {
    const query = artistSearch.trim().toLowerCase();
    if (!query) return artists;
    return artists.filter((artist) => [artist.name, artist.genre, artist.city, artist.bio].some((value) => String(value || '').toLowerCase().includes(query)));
  }, [artists, artistSearch]);
  const cmgArtistNames = useMemo(() => (
    new Set(artists.map((artist) => String(artist.name || '').trim().toLowerCase()).filter(Boolean))
  ), [artists]);
  const filteredCMGReleases = useMemo(() => {
    const query = releaseListSearch.trim().toLowerCase();
    const rows = releaseData.releases || [];
    if (!query) return rows;
    return rows.filter((release) => [release.title, release.artist, release.status, release.upc, release.label_name, release.artist_roster_name, release.source_label].some((value) => String(value || '').toLowerCase().includes(query)));
  }, [releaseData.releases, releaseListSearch]);
  const filteredMusicLibrary = useMemo(() => {
    const query = musicLibrarySearch.trim().toLowerCase();
    return (releaseData.releases || []).filter((release) => {
      const assets = release.assets || {};
      const copyright = release.copyright || {};
      const contentId = release.content_id || {};
      const matchesFilter =
        musicLibraryFilter === 'all' ||
        (musicLibraryFilter === 'missing-assets' && (assets.missing || []).length > 0) ||
        (musicLibraryFilter === 'copyright' && copyright.flagged) ||
        (musicLibraryFilter === 'content-id' && contentId.total > 0) ||
        (musicLibraryFilter === 'public' && release.public) ||
        (musicLibraryFilter === 'private' && !release.public);
      if (!matchesFilter) return false;
      if (!query) return true;
      return [
        release.title,
        release.artist,
        release.status,
        release.upc,
        release.isrc,
        release.label_name,
        release.artist_roster_name,
        release.cmg_uploaded_by_email,
        ...(release.tracks || []).map((track) => `${track.title} ${track.isrc} ${track.audio_original_filename}`),
      ].some((value) => String(value || '').toLowerCase().includes(query));
    });
  }, [releaseData.releases, musicLibrarySearch, musicLibraryFilter]);
  const filteredContentIdItems = useMemo(() => {
    const query = contentIdSearch.trim().toLowerCase();
    const rows = contentIdData.items || [];
    if (!query) return rows;
    return rows.filter((item) => [
      item.release_title,
      item.content_id_track_title,
      item.content_id_track_isrc,
      item.rights_owner_name,
      item.rights_owner_email,
      item.label_name,
      item.status,
      item.type_label,
      item.claim_id,
    ].some((value) => String(value || '').toLowerCase().includes(query)));
  }, [contentIdData.items, contentIdSearch]);

  const getReleaseArtistText = (release) => {
    const primary = release?.primary_artists;
    if (Array.isArray(primary)) return primary.filter(Boolean).join(', ');
    return primary || release?.artist || release?.artist_name || release?.assigned_artist_name || 'Unknown artist';
  };

  const loadReleaseSearch = async (query = releaseSearch) => {
    setReleaseLoading(true);
    setError('');
    try {
      const { data } = await cmgAPI.getReleases(query.trim());
      setReleaseData(data || { releases: [], candidates: [], labels: [], artists: [] });
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to search releases.');
    } finally {
      setReleaseLoading(false);
    }
  };

  const searchPlatformArtists = async () => {
    const query = platformArtistSearch.trim();
    if (query.length < 2) {
      setPlatformArtists([]);
      return;
    }
    setPlatformArtistLoading(true);
    setError('');
    try {
      const { data } = await cmgAPI.searchPlatformArtists(query);
      setPlatformArtists(data || []);
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to search platform artists.');
    } finally {
      setPlatformArtistLoading(false);
    }
  };

  const addPlatformArtistToCMG = async (artist) => {
    if (!rosterEditable || !artist?.name) return;
    setSaving(true);
    setError('');
    try {
      await cmgAPI.createArtist({
        name: artist.name,
        label_id: '',
        bio: artist.bio || '',
        genre: artist.genre || '',
        city: artist.city || '',
        image_url: artist.image_url || '',
        active: true,
        featured: false,
      });
      setMessage(`${artist.name} added to CMG artists.`);
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to add platform artist.');
    } finally {
      setSaving(false);
    }
  };

  const saveSite = async () => {
    if (!siteEditable) return;
    setSaving(true);
    setError('');
    try {
      const { data } = await cmgAPI.saveSite(site);
      setSite(data);
      setMessage('CMG site updated.');
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to save CMG site.');
    } finally {
      setSaving(false);
    }
  };

  const createLabel = async () => {
    if (!siteEditable || !labelDraft.name.trim()) return;
    setSaving(true);
    try {
      await cmgAPI.createLabel(labelDraft);
      setLabelDraft(blankLabel);
      setMessage('Label created.');
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to create label.');
    } finally {
      setSaving(false);
    }
  };

  const updateLabel = async (label, patch) => {
    if (!siteEditable) return;
    try {
      await cmgAPI.updateLabel(label.id, { ...label, ...patch });
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to update label.');
    }
  };

  const createArtist = async () => {
    if (!rosterEditable || !artistDraft.name.trim()) return;
    setSaving(true);
    try {
      await cmgAPI.createArtist({ ...artistDraft, label_id: artistDraft.label_id || null });
      setArtistDraft(blankArtist);
      setMessage('Artist created.');
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to create artist.');
    } finally {
      setSaving(false);
    }
  };

  const updateArtist = async (artist, patch) => {
    if (!rosterEditable) return;
    try {
      await cmgAPI.updateArtist(artist.id, { ...artist, ...patch });
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to update artist.');
    }
  };

  const saveReleaseAssociation = async () => {
    if (!rosterEditable || !releaseDraft.release_id) return;
    setSaving(true);
    try {
      const { data } = await cmgAPI.updateRelease({
        ...releaseDraft,
        label_id: releaseDraft.label_id || null,
        artist_id: releaseDraft.artist_id || null,
      });
      setReleaseDraft({ release_id: '', label_id: '', artist_id: '', public: true, featured: false, include_related_label_releases: true });
      setMessage(data?.count > 1 ? `${data.count} matching releases merged into CMG.` : 'Release added to CMG.');
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to update release.');
    } finally {
      setSaving(false);
    }
  };

  const inviteMember = async () => {
    if (!siteEditable || !inviteDraft.email.trim() || !inviteDraft.name.trim()) return;
    setSaving(true);
    try {
      await cmgAPI.inviteTeamMember(inviteDraft);
      setInviteDraft(blankInvite);
      setMessage('CMG team access granted and invite email sent.');
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to invite team member.');
    } finally {
      setSaving(false);
    }
  };

  const updateMember = async (member, patch) => {
    if (!siteEditable || member.id === 'cmg-owner') return;
    await cmgAPI.updateTeamMember(member.id, patch);
    await loadAll();
  };

  const reorderItems = async (type, orderedItems) => {
    const payload = orderedItems.map((item, index) => ({
      id: type === 'releases' ? item.release_id : item.id,
      sort_order: index,
    }));
    if (type === 'labels') {
      setLabels(orderedItems);
      await cmgAPI.reorderLabels(payload);
    } else if (type === 'artists') {
      setArtists(orderedItems);
      await cmgAPI.reorderArtists(payload);
    } else if (type === 'releases') {
      setReleaseData((current) => ({ ...current, releases: orderedItems }));
      await cmgAPI.reorderReleases(payload);
    }
  };

  const handleDragStart = (type, index) => {
    setDragState({ type, index });
  };

  const handleDragOver = (event) => {
    event.preventDefault();
  };

  const handleDrop = async (type, toIndex, sourceItems) => {
    if (!dragState || dragState.type !== type) return;
    setDragState(null);
    const ordered = moveListItem(sourceItems, dragState.index, toIndex);
    if (ordered === sourceItems) return;
    try {
      await reorderItems(type, ordered);
      setMessage(`${type[0].toUpperCase()}${type.slice(1)} reordered.`);
    } catch (err) {
      setError(err.response?.data?.detail || `Unable to reorder ${type}.`);
      await loadAll();
    }
  };

  const updateCMGRelease = async (release, patch) => {
    if (!rosterEditable) return;
    setError('');
    try {
      await cmgAPI.updateRelease({
        release_id: release.release_id,
        label_id: patch.label_id !== undefined ? patch.label_id : release.label_id,
        artist_id: patch.artist_id !== undefined ? patch.artist_id : release.artist_id,
        public: patch.public !== undefined ? patch.public : release.public,
        featured: patch.featured !== undefined ? patch.featured : release.featured,
      });
      await loadReleaseSearch(releaseSearch);
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to update CMG release.');
    }
  };

  const removeCMGRelease = async (release) => {
    if (!rosterEditable || !release?.release_id) return;
    setError('');
    try {
      await cmgAPI.deleteRelease(release.release_id);
      setMessage(`${release.title} removed from the CMG site.`);
      await loadReleaseSearch(releaseSearch);
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to remove CMG release.');
    }
  };

  if (authLoading || loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#050914] text-white">
        <Loader2 className="h-8 w-8 animate-spin text-[#f4a100]" />
      </div>
    );
  }

  if (error && !summary) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#050914] px-5 text-white">
        <div className="w-full max-w-lg rounded-lg border border-white/10 bg-[#07111f] p-8">
          <Lock className="mx-auto h-10 w-10 text-[#f4a100]" />
          <div className="text-center">
            <h1 className="mt-5 text-3xl font-black">CMG Admin</h1>
            <p className="mt-3 text-white/70">{loginError || error}</p>
          </div>
          <form onSubmit={handleCMGLogin} className="mt-7 space-y-4">
            <label className="block">
              <span className="text-sm font-semibold text-white/70">Email</span>
              <input
                type="email"
                value={cmgEmail}
                onChange={(event) => setCmgEmail(event.target.value)}
                placeholder="you@example.com"
                required
                autoComplete="email"
                className="mt-2 w-full rounded-lg border border-white/10 bg-white/[0.04] px-4 py-3 text-white outline-none transition focus:border-[#f4a100]"
              />
            </label>
            <label className="block">
              <span className="text-sm font-semibold text-white/70">Password</span>
              <div className="relative mt-2">
                <input
                  type={showCmgPassword ? 'text' : 'password'}
                  value={cmgPassword}
                  onChange={(event) => setCmgPassword(event.target.value)}
                  required
                  autoComplete="current-password"
                  className="w-full rounded-lg border border-white/10 bg-white/[0.04] px-4 py-3 pr-11 text-white outline-none transition focus:border-[#f4a100]"
                />
                <button
                  type="button"
                  onClick={() => setShowCmgPassword((current) => !current)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-white/50 hover:text-white"
                  aria-label={showCmgPassword ? 'Hide password' : 'Show password'}
                >
                  {showCmgPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </label>
            <button
              type="submit"
              disabled={loginLoading}
              className="inline-flex min-h-12 w-full items-center justify-center rounded-lg bg-[#348cff] px-5 font-bold text-white hover:bg-[#5da2ff] disabled:cursor-not-allowed disabled:opacity-70"
            >
              {loginLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Sign in to CMG Admin
            </button>
          </form>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#050914] text-white">
      <header className="border-b border-white/10 bg-[#091222]">
        <div className="mx-auto flex max-w-7xl flex-col gap-5 px-5 py-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <Link to="/cmg" className="text-4xl font-black tracking-[-0.02em]">
              CMG<span className="text-[#f4a100]">.</span>
            </Link>
            <p className="mt-2 text-sm font-semibold uppercase tracking-[0.22em] text-white/50">Admin Portal</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex min-h-10 items-center rounded-lg border border-[#8a641d] px-4 text-sm font-bold text-[#f8c766]">
              {roleLabels[viewerRole] || 'CMG User'}
            </span>
            <Link to="/cmg" className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/10 px-4 text-sm font-bold text-white hover:bg-white/5">
              View Site
              <ArrowUpRight className="h-4 w-4" />
            </Link>
            {rosterEditable ? (
              <Link to="/cmgadmin/upload" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#348cff] px-4 text-sm font-bold text-white hover:bg-[#5da2ff]">
                <Upload className="h-4 w-4" />
                Upload Release
              </Link>
            ) : null}
          </div>
        </div>
        <nav className="mx-auto flex max-w-7xl gap-2 overflow-x-auto px-5 pb-5">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`min-h-11 shrink-0 rounded-lg px-4 text-sm font-bold transition ${activeTab === tab.key ? 'bg-[#f4a100] text-[#07111f]' : 'bg-white/[0.04] text-white/70 hover:bg-white/10'}`}
            >
              {tab.label}
            </button>
          ))}
        </nav>
      </header>

      <div className="mx-auto max-w-7xl space-y-6 px-5 py-8">
        {error ? <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-red-200">{error}</div> : null}
        {message ? <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 text-emerald-200">{message}</div> : null}

        {activeTab === 'overview' ? (
          <div className="space-y-6">
            <div className="grid gap-4 md:grid-cols-3 xl:grid-cols-6">
              {[
                ['Labels', counts.labels || 0],
                ['Artists', counts.artists || 0],
                ['Releases', counts.releases || 0],
                ['Missing Audio', counts.missing_audio || 0],
                ['Copyright Flags', counts.copyright_flagged || 0],
                ['Content ID Pending', counts.content_id_pending || 0],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg border border-white/10 bg-[#07111f] p-5">
                  <p className="text-sm text-white/50">{label}</p>
                  <p className="mt-3 text-4xl font-black">{value}</p>
                </div>
              ))}
            </div>
            <CMGPanel title="Recent Activity" icon={Shield}>
              {recentActivity.length ? (
                <div className="space-y-3">
                  {recentActivity.map((item) => (
                    <div key={item.id} className="rounded-lg border border-white/10 bg-white/[0.03] p-4">
                      <p className="font-bold text-white">{item.message}</p>
                      <p className="mt-1 text-sm text-white/50">{item.actor_email} / {item.created_at}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-white/60">No CMG admin activity yet.</p>
              )}
            </CMGPanel>
          </div>
        ) : null}

        {activeTab === 'site' && site ? (
          <CMGPanel
            title="Site Editor"
            action={
              <button disabled={!siteEditable || saving} onClick={saveSite} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#348cff] px-4 font-bold text-white disabled:opacity-50">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Save Site
              </button>
            }
          >
            <div className="grid gap-5 lg:grid-cols-2">
              <Field label="Hero Badge" value={site.badge} disabled={!siteEditable} onChange={(value) => setSite({ ...site, badge: value })} />
              <Field label="Contact Email" value={site.contact_email} disabled={!siteEditable} onChange={(value) => setSite({ ...site, contact_email: value })} />
              <Field label="Headline First Line" value={site.headline_prefix} disabled={!siteEditable} onChange={(value) => setSite({ ...site, headline_prefix: value })} />
              <Field label="Headline Accent" value={site.headline_accent} disabled={!siteEditable} onChange={(value) => setSite({ ...site, headline_accent: value })} />
              <Field label="Hero Copy" value={site.description} textarea disabled={!siteEditable} onChange={(value) => setSite({ ...site, description: value })} />
              <Field label="About Copy" value={site.about_body} textarea disabled={!siteEditable} onChange={(value) => setSite({ ...site, about_body: value })} />
              <Field label="Streams Value" value={site.streams_value} disabled={!siteEditable} onChange={(value) => setSite({ ...site, streams_value: value })} />
              <div className="rounded-lg border border-white/10 bg-white/[0.03] p-4 text-white/70">
                <p className="font-bold text-white">Live Stats</p>
                <p className="mt-2 text-sm leading-relaxed">Active labels and releases update from CMG data automatically. Streams stays manual so you can control the public number.</p>
              </div>
            </div>
          </CMGPanel>
        ) : null}

        {activeTab === 'labels' ? (
          <div className="space-y-6">
            <CMGPanel title="Create Label" icon={Plus}>
              <div className="grid gap-4 lg:grid-cols-3">
                <Field label="Name" value={labelDraft.name} disabled={!siteEditable} onChange={(value) => setLabelDraft({ ...labelDraft, name: value })} />
                <Field label="City" value={labelDraft.city} disabled={!siteEditable} onChange={(value) => setLabelDraft({ ...labelDraft, city: value })} />
                <div className="flex items-end gap-3">
                  <Toggle label="Featured" checked={labelDraft.featured} disabled={!siteEditable} onChange={(value) => setLabelDraft({ ...labelDraft, featured: value })} />
                  <button onClick={createLabel} disabled={!siteEditable || saving} className="min-h-11 rounded-lg bg-[#348cff] px-4 font-bold text-white disabled:opacity-50">Create</button>
                </div>
                <div className="lg:col-span-3">
                  <Field label="Description" value={labelDraft.description} disabled={!siteEditable} onChange={(value) => setLabelDraft({ ...labelDraft, description: value })} />
                </div>
                <div className="lg:col-span-3">
                  <ImageUploadField label="Label Image" imageUrl={labelDraft.image_url} disabled={!siteEditable} onUploaded={(imageUrl) => setLabelDraft({ ...labelDraft, image_url: imageUrl })} />
                </div>
              </div>
            </CMGPanel>
            <div className="flex flex-col gap-3 rounded-lg border border-white/10 bg-white/[0.03] p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-bold text-white">Organize Labels</p>
                <p className="text-sm text-white/50">{filteredLabels.length} of {labels.length} labels showing</p>
              </div>
              <label className="relative block sm:w-80">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
                <input
                  value={labelSearch}
                  onChange={(event) => setLabelSearch(event.target.value)}
                  placeholder="Search labels..."
                  className="w-full rounded-lg border border-white/10 bg-black/30 py-3 pl-10 pr-4 text-white outline-none focus:border-[#f4a100]"
                />
              </label>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              {filteredLabels.map((label, index) => (
                <div
                  key={label.id}
                  draggable={siteEditable && !labelSearch.trim()}
                  onDragStart={() => handleDragStart('labels', labels.findIndex((item) => item.id === label.id))}
                  onDragOver={handleDragOver}
                  onDrop={() => handleDrop('labels', labels.findIndex((item) => item.id === label.id), labels)}
                  className="rounded-lg border border-white/10 bg-[#07111f] p-5"
                >
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs font-bold uppercase tracking-[0.16em] text-white/50">
                      <GripVertical className="h-4 w-4" />
                      Drag
                    </span>
                    <span className="text-sm text-white/40">#{index + 1}</span>
                  </div>
                  {label.image_url ? <img src={label.image_url} alt="" className="mb-4 h-40 w-full rounded-lg object-cover" /> : null}
                  <p className="text-xl font-bold">{label.name}</p>
                  <p className="mt-2 text-white/60">{label.description || 'No description yet.'}</p>
                  <div className="mt-5">
                    <ImageUploadField label="Replace Image" imageUrl={label.image_url} disabled={!siteEditable} onUploaded={(imageUrl) => updateLabel(label, { image_url: imageUrl })} />
                  </div>
                  <div className="mt-5 flex flex-wrap gap-2">
                    <Toggle label={label.featured ? 'Featured' : 'Feature'} checked={label.featured} disabled={!siteEditable} onChange={(value) => updateLabel(label, { featured: value })} />
                    <Toggle label={label.active ? 'Active' : 'Inactive'} checked={label.active} disabled={!siteEditable} onChange={(value) => updateLabel(label, { active: value })} />
                  </div>
                </div>
              ))}
              {filteredLabels.length === 0 ? <p className="text-white/60">No labels match that search.</p> : null}
            </div>
          </div>
        ) : null}

        {activeTab === 'artists' ? (
          <div className="space-y-6">
            <CMGPanel title="Create Artist" icon={Plus}>
              <div className="grid gap-4 lg:grid-cols-3">
                <Field label="Name" value={artistDraft.name} disabled={!rosterEditable} onChange={(value) => setArtistDraft({ ...artistDraft, name: value })} />
                <Field label="Genre" value={artistDraft.genre} disabled={!rosterEditable} onChange={(value) => setArtistDraft({ ...artistDraft, genre: value })} />
                <label className="block">
                  <span className="text-sm font-semibold text-white/70">Label</span>
                  <select value={artistDraft.label_id} disabled={!rosterEditable} onChange={(event) => setArtistDraft({ ...artistDraft, label_id: event.target.value })} className="mt-2 w-full rounded-lg border border-white/10 bg-white/[0.04] px-4 py-3 text-white">
                    <option value="">Unassigned</option>
                    {labels.map((label) => <option key={label.id} value={label.id}>{label.name}</option>)}
                  </select>
                </label>
                <div className="lg:col-span-3">
                  <Field label="Bio" value={artistDraft.bio} disabled={!rosterEditable} onChange={(value) => setArtistDraft({ ...artistDraft, bio: value })} />
                </div>
                <div className="lg:col-span-3">
                  <ImageUploadField label="Artist Image" imageUrl={artistDraft.image_url} disabled={!rosterEditable} onUploaded={(imageUrl) => setArtistDraft({ ...artistDraft, image_url: imageUrl })} />
                </div>
                <div className="flex items-end gap-3">
                  <Toggle label="Featured" checked={artistDraft.featured} disabled={!rosterEditable} onChange={(value) => setArtistDraft({ ...artistDraft, featured: value })} />
                  <button onClick={createArtist} disabled={!rosterEditable || saving} className="min-h-11 rounded-lg bg-[#348cff] px-4 font-bold text-white disabled:opacity-50">Create</button>
                </div>
              </div>
            </CMGPanel>
            <CMGPanel title="Search Platform Artists" icon={Search}>
              <div className="space-y-4">
                <div className="flex flex-col gap-3 lg:flex-row">
                  <label className="relative block flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
                    <input
                      value={platformArtistSearch}
                      onChange={(event) => setPlatformArtistSearch(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') searchPlatformArtists();
                      }}
                      placeholder="Search every artist/person on the platform..."
                      className="w-full rounded-lg border border-white/10 bg-black/30 py-3 pl-10 pr-4 text-white outline-none focus:border-[#f4a100]"
                    />
                  </label>
                  <button onClick={searchPlatformArtists} disabled={!rosterEditable || platformArtistLoading} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-[#348cff] px-5 font-bold text-white disabled:opacity-50">
                    {platformArtistLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                    Search Artists
                  </button>
                </div>
                <div className="grid gap-3 lg:grid-cols-2">
                  {platformArtists.map((artist) => {
                    const alreadyAdded = cmgArtistNames.has(String(artist.name || '').trim().toLowerCase());
                    return (
                      <div key={artist.id} className="flex flex-col gap-4 rounded-lg border border-white/10 bg-white/[0.03] p-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-center gap-4">
                          <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white/[0.06] text-[#f4a100]">
                            {artist.image_url ? <img src={artist.image_url} alt="" className="h-full w-full object-cover" /> : <Users className="h-6 w-6" />}
                          </div>
                          <div>
                            <p className="font-bold text-white">{artist.name}</p>
                            <p className="text-sm text-white/60">{artist.email || artist.bio || artist.source}</p>
                            <p className="mt-1 text-xs uppercase tracking-[0.18em] text-[#f4a100]">{artist.source?.replace('_', ' ') || 'platform'}</p>
                          </div>
                        </div>
                        <button
                          onClick={() => addPlatformArtistToCMG(artist)}
                          disabled={!rosterEditable || saving || alreadyAdded}
                          className="min-h-10 rounded-lg border border-white/10 px-4 text-sm font-bold text-white hover:bg-white/5 disabled:opacity-50"
                        >
                          {alreadyAdded ? 'Already Added' : 'Add To CMG'}
                        </button>
                      </div>
                    );
                  })}
                  {platformArtists.length === 0 ? (
                    <p className="text-white/60">Search by artist name, user name, email, label, or release artist.</p>
                  ) : null}
                </div>
              </div>
            </CMGPanel>
            <div className="flex flex-col gap-3 rounded-lg border border-white/10 bg-white/[0.03] p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-bold text-white">Organize Artists</p>
                <p className="text-sm text-white/50">{filteredArtists.length} of {artists.length} artists showing</p>
              </div>
              <label className="relative block sm:w-80">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
                <input
                  value={artistSearch}
                  onChange={(event) => setArtistSearch(event.target.value)}
                  placeholder="Search artists..."
                  className="w-full rounded-lg border border-white/10 bg-black/30 py-3 pl-10 pr-4 text-white outline-none focus:border-[#f4a100]"
                />
              </label>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              {filteredArtists.map((artist, index) => (
                <div
                  key={artist.id}
                  draggable={rosterEditable && !artistSearch.trim()}
                  onDragStart={() => handleDragStart('artists', artists.findIndex((item) => item.id === artist.id))}
                  onDragOver={handleDragOver}
                  onDrop={() => handleDrop('artists', artists.findIndex((item) => item.id === artist.id), artists)}
                  className="rounded-lg border border-white/10 bg-[#07111f] p-5"
                >
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs font-bold uppercase tracking-[0.16em] text-white/50">
                      <GripVertical className="h-4 w-4" />
                      Drag
                    </span>
                    <span className="text-sm text-white/40">#{index + 1}</span>
                  </div>
                  {artist.image_url ? <img src={artist.image_url} alt="" className="mb-4 h-48 w-full rounded-lg object-cover" /> : null}
                  <p className="text-xl font-bold">{artist.name}</p>
                  <p className="mt-2 text-white/60">{artist.bio || artist.genre || 'No artist bio yet.'}</p>
                  <div className="mt-5">
                    <ImageUploadField label="Replace Image" imageUrl={artist.image_url} disabled={!rosterEditable} onUploaded={(imageUrl) => updateArtist(artist, { image_url: imageUrl })} />
                  </div>
                  <div className="mt-5 flex flex-wrap gap-2">
                    <Toggle label={artist.featured ? 'Featured' : 'Feature'} checked={artist.featured} disabled={!rosterEditable} onChange={(value) => updateArtist(artist, { featured: value })} />
                    <Toggle label={artist.active ? 'Active' : 'Inactive'} checked={artist.active} disabled={!rosterEditable} onChange={(value) => updateArtist(artist, { active: value })} />
                  </div>
                </div>
              ))}
              {filteredArtists.length === 0 ? <p className="text-white/60">No artists match that search.</p> : null}
            </div>
          </div>
        ) : null}

        {activeTab === 'releases' ? (
          <div className="space-y-6">
            <CMGPanel
              title="Pull Music Into CMG"
              icon={Search}
              action={
                <button onClick={() => loadReleaseSearch('')} disabled={releaseLoading} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-white/10 px-4 text-sm font-bold text-white hover:bg-white/5 disabled:opacity-50">
                  <RefreshCw className={`h-4 w-4 ${releaseLoading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              }
            >
              <div className="space-y-5">
                <div className="flex flex-col gap-3 lg:flex-row">
                  <label className="relative block flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
                    <input
                      value={releaseSearch}
                      onChange={(event) => setReleaseSearch(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') loadReleaseSearch();
                      }}
                      placeholder="Search any release by title, artist, UPC, ISRC, or track..."
                      className="w-full rounded-lg border border-white/10 bg-black/30 py-3 pl-10 pr-4 text-white outline-none focus:border-[#f4a100]"
                    />
                  </label>
                  <button onClick={() => loadReleaseSearch()} disabled={!rosterEditable || releaseLoading} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-[#348cff] px-5 font-bold text-white disabled:opacity-50">
                    {releaseLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                    Search Music
                  </button>
                </div>

                <div className="grid gap-5 xl:grid-cols-[1.05fr_0.95fr]">
                  <div className="max-h-[460px] space-y-3 overflow-y-auto rounded-lg border border-white/10 bg-black/20 p-3">
                    {candidateOptions.map((release) => {
                      const selected = releaseDraft.release_id === release.id;
                      return (
                        <button
                          key={release.id}
                          type="button"
	                          onClick={() => setReleaseDraft({ ...releaseDraft, release_id: release.id })}
                          className={`w-full rounded-lg border p-4 text-left transition ${selected ? 'border-[#f4a100] bg-[#f4a100]/10' : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]'}`}
                        >
                          <div className="flex items-start justify-between gap-4">
                            <div>
                              <p className="text-lg font-bold text-white">{release.title || 'Untitled Release'}</p>
                              <p className="mt-1 text-sm text-white/60">{getReleaseArtistText(release)} / {release.status || 'status unknown'}</p>
                              <p className="mt-2 text-xs uppercase tracking-[0.18em] text-[#f4a100]">{release.upc || release.upc_code || 'UPC not assigned'}</p>
                            </div>
                            <span className={`shrink-0 rounded-lg px-3 py-2 text-xs font-bold ${selected ? 'bg-[#f4a100] text-[#07111f]' : 'bg-white/10 text-white/70'}`}>
                              {selected ? 'Selected' : 'Use'}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                    {candidateOptions.length === 0 ? (
                      <div className="rounded-lg border border-white/10 bg-white/[0.03] p-6 text-white/60">
                        Search for a song, artist, UPC, ISRC, or track title to pull music into CMG.
                      </div>
                    ) : null}
                  </div>

                  <div className="rounded-lg border border-white/10 bg-white/[0.03] p-5">
                    <p className="text-sm font-bold uppercase tracking-[0.2em] text-[#f4a100]">Selected Release</p>
                    <h3 className="mt-3 text-2xl font-black text-white">{selectedCandidate?.title || 'Choose a release'}</h3>
                    <p className="mt-2 text-white/60">{selectedCandidate ? getReleaseArtistText(selectedCandidate) : 'Search and select a release first.'}</p>
                    <div className="mt-6 grid gap-4">
                      <label className="block">
                        <span className="text-sm font-semibold text-white/70">CMG Label</span>
                        <select value={releaseDraft.label_id} disabled={!rosterEditable} onChange={(event) => setReleaseDraft({ ...releaseDraft, label_id: event.target.value })} className="mt-2 w-full rounded-lg border border-white/10 bg-black/30 px-4 py-3 text-white">
                          <option value="">Unassigned</option>
                          {labels.map((label) => <option key={label.id} value={label.id}>{label.name}</option>)}
                        </select>
                      </label>
                      <label className="block">
                        <span className="text-sm font-semibold text-white/70">Roster Artist</span>
                        <select value={releaseDraft.artist_id} disabled={!rosterEditable} onChange={(event) => setReleaseDraft({ ...releaseDraft, artist_id: event.target.value })} className="mt-2 w-full rounded-lg border border-white/10 bg-black/30 px-4 py-3 text-white">
                          <option value="">Unassigned</option>
                          {artists.map((artist) => <option key={artist.id} value={artist.id}>{artist.name}</option>)}
                        </select>
                      </label>
	                      <div className="flex flex-wrap gap-3">
	                        <Toggle label="Public" checked={releaseDraft.public} disabled={!rosterEditable} onChange={(value) => setReleaseDraft({ ...releaseDraft, public: value })} />
	                        <Toggle label="Featured" checked={releaseDraft.featured} disabled={!rosterEditable} onChange={(value) => setReleaseDraft({ ...releaseDraft, featured: value })} />
	                      </div>
	                      <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-white/10 bg-black/20 p-4 text-sm text-white/70">
	                        <input
	                          type="checkbox"
	                          checked={releaseDraft.include_related_label_releases}
	                          disabled={!rosterEditable}
	                          onChange={(event) => setReleaseDraft({ ...releaseDraft, include_related_label_releases: event.target.checked })}
	                          className="mt-1 h-4 w-4 accent-[#f4a100]"
	                        />
	                        <span>
	                          <span className="block font-bold text-white">Merge matching label catalog</span>
	                          <span className="mt-1 block leading-6">Same owner, label, or roster artist.</span>
	                        </span>
	                      </label>
	                      <button onClick={saveReleaseAssociation} disabled={!rosterEditable || saving || !releaseDraft.release_id} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-[#348cff] px-5 font-bold text-white disabled:opacity-50">
	                        {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
	                        {releaseDraft.include_related_label_releases ? 'Merge Into CMG' : 'Add To CMG'}
	                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </CMGPanel>
            <CMGPanel
              title="CMG Releases"
              icon={Eye}
              action={
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  {rosterEditable ? (
                    <Link to="/cmgadmin/upload" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#348cff] px-4 text-sm font-bold text-white hover:bg-[#5da2ff]">
                      <Upload className="h-4 w-4" />
                      Upload Release
                    </Link>
                  ) : null}
                  <label className="relative block sm:w-80">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
                    <input
                      value={releaseListSearch}
                      onChange={(event) => setReleaseListSearch(event.target.value)}
                      placeholder="Filter CMG releases..."
                      className="w-full rounded-lg border border-white/10 bg-black/30 py-3 pl-10 pr-4 text-white outline-none focus:border-[#f4a100]"
                    />
                  </label>
                </div>
              }
            >
              <div className="space-y-3">
                {filteredCMGReleases.map((release, index) => (
                  <div
                    key={release.release_id}
                    draggable={rosterEditable && !releaseListSearch.trim()}
                    onDragStart={() => handleDragStart('releases', (releaseData.releases || []).findIndex((item) => item.release_id === release.release_id))}
                    onDragOver={handleDragOver}
                    onDrop={() => handleDrop('releases', (releaseData.releases || []).findIndex((item) => item.release_id === release.release_id), releaseData.releases || [])}
                    className="grid gap-4 rounded-lg border border-white/10 bg-white/[0.03] p-4 xl:grid-cols-[auto_1fr_0.9fr_auto] xl:items-center"
                  >
                    <div className="flex items-center gap-2 text-white/45">
                      <GripVertical className="h-5 w-5" />
                      <span className="text-sm font-bold">#{index + 1}</span>
                    </div>
                    <div className="min-w-0">
                      <p className="text-lg font-bold">{release.title}</p>
                      <p className="text-white/60">{release.artist} / {release.status || 'status unknown'}</p>
                      <p className="mt-1 text-sm text-white/40">
                        {release.label_name || 'No CMG label'} / {release.artist_roster_name || 'No roster artist'}
                      </p>
                      <p className="mt-2 inline-flex rounded-full border border-white/10 px-2.5 py-1 text-xs font-bold uppercase tracking-[0.12em] text-white/45">
                        {release.source_label || 'Manual pull'}
                      </p>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block">
                        <span className="text-xs font-semibold uppercase tracking-[0.16em] text-white/40">Label</span>
                        <select
                          value={release.label_id || ''}
                          disabled={!rosterEditable}
                          onChange={(event) => updateCMGRelease(release, { label_id: event.target.value || null })}
                          className="mt-2 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white"
                        >
                          <option value="">Unassigned</option>
                          {labels.map((label) => <option key={label.id} value={label.id}>{label.name}</option>)}
                        </select>
                      </label>
                      <label className="block">
                        <span className="text-xs font-semibold uppercase tracking-[0.16em] text-white/40">Artist</span>
                        <select
                          value={release.artist_id || ''}
                          disabled={!rosterEditable}
                          onChange={(event) => updateCMGRelease(release, { artist_id: event.target.value || null })}
                          className="mt-2 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white"
                        >
                          <option value="">Unassigned</option>
                          {artists.map((artist) => <option key={artist.id} value={artist.id}>{artist.name}</option>)}
                        </select>
                      </label>
                    </div>
                    <div className="flex flex-wrap gap-2 xl:justify-end">
                      <Toggle label={release.public ? 'Public' : 'Private'} checked={release.public} disabled={!rosterEditable} onChange={(value) => updateCMGRelease(release, { public: value })} />
                      <Toggle label={release.featured ? 'Featured' : 'Feature'} checked={release.featured} disabled={!rosterEditable} onChange={(value) => updateCMGRelease(release, { featured: value })} />
                      <button
                        onClick={() => removeCMGRelease(release)}
                        disabled={!rosterEditable}
                        className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-red-500/30 px-4 text-sm font-bold text-red-200 hover:bg-red-500/10 disabled:opacity-50"
                      >
                        <Trash2 className="h-4 w-4" />
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
                {filteredCMGReleases.length === 0 ? <p className="text-white/60">No CMG releases match that filter.</p> : null}
              </div>
            </CMGPanel>
          </div>
        ) : null}

        {activeTab === 'music-library' ? (
          <div className="space-y-6">
            <CMGPanel
              title="Uploaded Music Library"
              icon={Disc3}
              action={
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                  <select
                    value={musicLibraryFilter}
                    onChange={(event) => setMusicLibraryFilter(event.target.value)}
                    className="min-h-11 rounded-lg border border-white/10 bg-black/30 px-3 text-sm font-bold text-white outline-none focus:border-[#f4a100]"
                  >
                    <option value="all">All music</option>
                    <option value="missing-assets">Missing assets</option>
                    <option value="copyright">Copyright flags</option>
                    <option value="content-id">Has Content ID</option>
                    <option value="public">Public</option>
                    <option value="private">Private</option>
                  </select>
                  <label className="relative block sm:w-80">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
                    <input
                      value={musicLibrarySearch}
                      onChange={(event) => setMusicLibrarySearch(event.target.value)}
                      placeholder="Search uploaded music..."
                      className="w-full rounded-lg border border-white/10 bg-black/30 py-3 pl-10 pr-4 text-white outline-none focus:border-[#f4a100]"
                    />
                  </label>
                </div>
              }
            >
              <div className="mb-5 grid gap-3 md:grid-cols-4">
                {[
                  ['Showing', filteredMusicLibrary.length],
                  ['Missing Audio', filteredMusicLibrary.filter((release) => (release.assets?.missing || []).includes('audio')).length],
                  ['Copyright Flags', filteredMusicLibrary.filter((release) => release.copyright?.flagged).length],
                  ['Content ID Cases', filteredMusicLibrary.reduce((sum, release) => sum + Number(release.content_id?.total || 0), 0)],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-lg border border-white/10 bg-black/20 p-4">
                    <p className="text-xs uppercase tracking-[0.18em] text-white/40">{label}</p>
                    <p className="mt-2 text-2xl font-black text-white">{value}</p>
                  </div>
                ))}
              </div>

              <div className="space-y-4">
                {filteredMusicLibrary.map((release) => {
                  const assets = release.assets || {};
                  const copyright = release.copyright || {};
                  const contentId = release.content_id || {};
                  return (
                    <article key={release.release_id} className="rounded-lg border border-white/10 bg-white/[0.03] p-5">
                      <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-xl font-black text-white">{release.title}</h3>
                            <span className={`rounded-full border px-2.5 py-1 text-xs font-bold uppercase tracking-[0.12em] ${statusBadgeClass(release.status)}`}>
                              {release.status || 'unknown'}
                            </span>
                            {copyright.flagged ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-red-400/30 bg-red-500/10 px-2.5 py-1 text-xs font-bold text-red-200">
                                <AlertTriangle className="h-3.5 w-3.5" />
                                Copyright review
                              </span>
                            ) : null}
                          </div>
                          <p className="mt-1 text-white/60">{release.artist} / {release.label_name || 'No CMG label'} / {release.artist_roster_name || 'No roster artist'}</p>
                          <p className="mt-2 text-sm text-white/40">
                            UPC {release.upc || 'not assigned'} / ISRC {release.isrc || 'track level'} / Uploaded {formatDate(release.created_at)}
                          </p>
                          {release.cmg_uploaded_by_email ? (
                            <p className="mt-1 text-xs uppercase tracking-[0.16em] text-[#f4a100]">CMG upload by {release.cmg_uploaded_by_email}</p>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap gap-2 xl:justify-end">
                          <AssetPill ok={assets.artwork_uploaded} label="Artwork" />
                          <AssetPill ok={assets.audio_uploaded} label="Audio" detail={`${assets.audio_uploaded_count || 0}/${assets.track_count || 1}`} />
                          <AssetPill ok={assets.agreement_uploaded} label="Rights Doc" />
                          <span className={`inline-flex min-h-8 items-center gap-2 rounded-lg border px-3 text-xs font-bold ${contentId.pending ? 'border-amber-400/30 bg-amber-500/10 text-amber-200' : contentId.total ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200' : 'border-white/10 bg-white/5 text-white/50'}`}>
                            <Copyright className="h-3.5 w-3.5" />
                            Content ID {contentId.total || 0}
                          </span>
                        </div>
                      </div>

                      <div className="mt-4 grid gap-3 lg:grid-cols-2">
                        {(release.tracks || []).map((track) => (
                          <div key={`${release.release_id}-${track.track_number}`} className="rounded-lg border border-white/10 bg-black/20 p-3">
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <p className="font-bold text-white">{track.track_number}. {track.title}</p>
                                <p className="mt-1 text-xs text-white/45">ISRC {track.isrc || 'not assigned'}</p>
                                <p className="mt-1 text-xs text-white/45">{track.audio_original_filename || 'No audio filename recorded'}</p>
                              </div>
                              <span className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold ${track.audio_uploaded ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200' : 'border-amber-400/30 bg-amber-500/10 text-amber-200'}`}>
                                <FileAudio className="h-3.5 w-3.5" />
                                {track.audio_uploaded ? 'Uploaded' : 'Missing'}
                              </span>
                            </div>
                            {track.chromaprint_status ? (
                              <p className="mt-2 text-xs text-white/45">Chromaprint: {track.chromaprint_status}{track.chromaprint_reason ? ` / ${track.chromaprint_reason}` : ''}</p>
                            ) : null}
                          </div>
                        ))}
                      </div>

                      {assets.missing?.length ? (
                        <p className="mt-4 rounded-lg border border-amber-400/20 bg-amber-500/10 p-3 text-sm text-amber-100">
                          Missing: {assets.missing.join(', ')}
                        </p>
                      ) : null}
                      {copyright.moderation_reason ? (
                        <p className="mt-3 rounded-lg border border-white/10 bg-black/20 p-3 text-sm text-white/65">
                          Copyright note: {copyright.moderation_reason}
                        </p>
                      ) : null}
                    </article>
                  );
                })}
                {filteredMusicLibrary.length === 0 ? <p className="text-white/60">No CMG music matches those filters.</p> : null}
              </div>
            </CMGPanel>
          </div>
        ) : null}

        {activeTab === 'content-id' ? (
          <div className="space-y-6">
            <CMGPanel
              title="Copyright & Content ID"
              icon={Copyright}
              action={
                <label className="relative block sm:w-96">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
                  <input
                    value={contentIdSearch}
                    onChange={(event) => setContentIdSearch(event.target.value)}
                    placeholder="Search cases, owners, claims..."
                    className="w-full rounded-lg border border-white/10 bg-black/30 py-3 pl-10 pr-4 text-white outline-none focus:border-[#f4a100]"
                  />
                </label>
              }
            >
              <div className="mb-5 grid gap-3 md:grid-cols-5">
                {[
                  ['Total Cases', contentIdData.count || 0],
                  ['Applications', contentIdData.application_count || 0],
                  ['Pending', contentIdData.pending_count || 0],
                  ['Submitted', contentIdData.submitted_count || 0],
                  ['Copyright Flags', contentIdData.copyright_flagged_count || 0],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-lg border border-white/10 bg-black/20 p-4">
                    <p className="text-xs uppercase tracking-[0.18em] text-white/40">{label}</p>
                    <p className="mt-2 text-2xl font-black text-white">{value}</p>
                  </div>
                ))}
              </div>

              <div className="space-y-3">
                {filteredContentIdItems.map((item) => (
                  <article key={item.id} className="rounded-lg border border-white/10 bg-white/[0.03] p-5">
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-lg font-black text-white">{item.content_id_track_title || item.release_title || 'Content ID Case'}</h3>
                          <span className={`rounded-full border px-2.5 py-1 text-xs font-bold uppercase tracking-[0.12em] ${statusBadgeClass(item.status)}`}>
                            {item.status_label || item.status || 'Clearing'}
                          </span>
                          <span className="rounded-full border border-white/10 bg-black/20 px-2.5 py-1 text-xs font-bold text-white/60">
                            {item.type_label || item.type}
                          </span>
                        </div>
                        <p className="mt-1 text-white/60">{item.release_title || 'No release title'} / ISRC {item.content_id_track_isrc || 'not assigned'}</p>
                        <p className="mt-2 text-sm text-white/45">Rights owner: {item.rights_owner_name || 'Not recorded'} / {item.rights_owner_email || item.label_email || 'no email'}</p>
                        <p className="mt-1 text-sm text-white/45">Created {formatDate(item.created_at)} / Updated {formatDate(item.updated_at)}</p>
                      </div>
                      <div className="flex flex-wrap gap-2 lg:justify-end">
                        <AssetPill ok={item.rights_attestation} label="Rights" />
                        <AssetPill ok={item.content_id_terms_accepted || item.type !== 'application'} label="Terms" />
                        <AssetPill ok={(item.content_id_acrcloud_status || '') === 'passed'} label="ACRCloud" detail={item.content_id_acrcloud_status || 'not scanned'} />
                      </div>
                    </div>

                    <div className="mt-4 grid gap-3 lg:grid-cols-3">
                      <div className="rounded-lg border border-white/10 bg-black/20 p-3">
                        <p className="text-xs uppercase tracking-[0.18em] text-white/40">AI Disclosure</p>
                        <p className="mt-2 text-sm text-white/70">{item.ai_usage || 'none'}{item.ai_tool ? ` / ${item.ai_tool}` : ''}</p>
                      </div>
                      <div className="rounded-lg border border-white/10 bg-black/20 p-3">
                        <p className="text-xs uppercase tracking-[0.18em] text-white/40">SourceAudio</p>
                        <p className="mt-2 text-sm text-white/70">{item.sourceaudio_track_id || item.sourceaudio_import_job_id || 'Not submitted yet'}</p>
                      </div>
                      <div className="rounded-lg border border-white/10 bg-black/20 p-3">
                        <p className="text-xs uppercase tracking-[0.18em] text-white/40">Claim / Channel</p>
                        <p className="mt-2 break-all text-sm text-white/70">{item.claim_id || item.channel_url || item.video_url || 'No claim target'}</p>
                      </div>
                    </div>

                    {item.content_id_acrcloud_reason || item.resolution_notes || item.notes ? (
                      <p className="mt-4 rounded-lg border border-white/10 bg-black/20 p-3 text-sm text-white/65">
                        {item.content_id_acrcloud_reason || item.resolution_notes || item.notes}
                      </p>
                    ) : null}
                  </article>
                ))}
                {filteredContentIdItems.length === 0 ? (
                  <div className="rounded-lg border border-white/10 bg-white/[0.03] p-6 text-white/60">
                    No CMG Content ID cases match that search. New applications and disputes will appear here once they are tied to CMG releases.
                  </div>
                ) : null}
              </div>
            </CMGPanel>
          </div>
        ) : null}

        {activeTab === 'team' ? (
          <div className="space-y-6">
            <CMGPanel title="Invite Team Member" icon={Users}>
              <div className="grid gap-4 lg:grid-cols-4">
                <Field label="Name" value={inviteDraft.name} disabled={!siteEditable} onChange={(value) => setInviteDraft({ ...inviteDraft, name: value })} />
                <Field label="Email" value={inviteDraft.email} disabled={!siteEditable} onChange={(value) => setInviteDraft({ ...inviteDraft, email: value })} />
                <label className="block">
                  <span className="text-sm font-semibold text-white/70">Role</span>
                  <select value={inviteDraft.role} disabled={!siteEditable} onChange={(event) => setInviteDraft({ ...inviteDraft, role: event.target.value })} className="mt-2 w-full rounded-lg border border-white/10 bg-white/[0.04] px-4 py-3 text-white">
                    <option value="cmg_admin">Admin</option>
                    <option value="cmg_manager">Manager</option>
                    <option value="cmg_viewer">Viewer</option>
                  </select>
                </label>
                <div className="flex items-end">
                  <button onClick={inviteMember} disabled={!siteEditable || saving} className="min-h-11 rounded-lg bg-[#348cff] px-4 font-bold text-white disabled:opacity-50">Grant Access</button>
                </div>
              </div>
            </CMGPanel>
            <CMGPanel title="Team Access" icon={Shield}>
              <div className="space-y-3">
                {(team.members || []).map((member) => (
                  <div key={member.id || member.email} className="flex flex-col gap-4 rounded-lg border border-white/10 bg-white/[0.03] p-4 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                      <p className="font-bold">{member.name || member.email}</p>
                      <p className="text-sm text-white/60">{member.email}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <span className="inline-flex min-h-10 items-center rounded-lg border border-[#8a641d] px-3 text-sm font-bold text-[#f8c766]">{roleLabels[member.role] || member.role}</span>
                      {member.id !== 'cmg-owner' ? (
                        <button onClick={() => updateMember(member, { status: member.status === 'active' ? 'disabled' : 'active' })} disabled={!siteEditable} className="min-h-10 rounded-lg border border-white/10 px-3 text-sm font-bold text-white disabled:opacity-50">
                          {member.status === 'active' ? 'Disable' : 'Enable'}
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </CMGPanel>
          </div>
        ) : null}
      </div>
    </main>
  );
}
