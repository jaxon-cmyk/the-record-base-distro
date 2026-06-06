import { useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  BarChart3,
  CheckCircle2,
  Disc3,
  Headphones,
  Loader2,
  Music2,
  Pause,
  Play,
  RefreshCw,
  Search,
  Store,
  Users2,
  XCircle,
} from 'lucide-react';
import { adminAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import VerifiedBadge from '../components/VerifiedBadge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';

const statusStyles = {
  pending: 'border-amber-500/30 bg-amber-500/10 text-amber-200',
  approved: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  rejected: 'border-red-500/30 bg-red-500/10 text-red-300',
  claimed: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  unclaimed: 'border-white/10 bg-white/[0.04] text-white/60',
  live: 'border-blue-500/30 bg-blue-500/10 text-blue-200',
  pending_distribution: 'border-amber-500/30 bg-amber-500/10 text-amber-200',
};

function StatusBadge({ status }) {
  const normalized = status || 'pending';
  return (
    <Badge className={`${statusStyles[normalized] || statusStyles.unclaimed} capitalize`}>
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

function getArtworkUrl(release) {
  return release?.artwork_url || release?.artwork_external_url || '';
}

function StoreReleaseDialog({ release, playingTrackKey, onToggleTrack, onClose }) {
  const tracks = Array.isArray(release?.tracks) ? release.tracks : [];
  const artworkUrl = getArtworkUrl(release);

  return (
    <Dialog open={Boolean(release)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[88vh] max-w-5xl overflow-y-auto border-white/10 bg-[#111318] text-white">
        {release && (
          <>
            <DialogHeader>
              <DialogTitle className="font-unbounded text-2xl">{release.title || 'Untitled release'}</DialogTitle>
              <DialogDescription className="text-white/50">
                {release.artist_name || 'Unknown artist'} - {release.label_name || 'The Record Base'} - Internal TRB Store playback
              </DialogDescription>
            </DialogHeader>

            <div className="grid gap-6 md:grid-cols-[260px_1fr]">
              <div>
                <div className="aspect-square overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04]">
                  {artworkUrl ? (
                    <img src={artworkUrl} alt={`${release.title} artwork`} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <Music2 className="h-20 w-20 text-white/20" />
                    </div>
                  )}
                </div>
                <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm text-white/60">
                  <p>UPC: <span className="text-white">{release.upc || 'Not assigned'}</span></p>
                  <p className="mt-2">Claim: <span className="text-white capitalize">{(release.claimed_status || 'unclaimed').replace(/_/g, ' ')}</span></p>
                  <p className="mt-2">Plays: <span className="text-white">{Number(release.play_count || 0).toLocaleString()}</span></p>
                  <p className="mt-2">Listeners: <span className="text-white">{Number(release.monthly_listener_count || 0).toLocaleString()}</span></p>
                </div>
              </div>

              <div>
                <h3 className="font-unbounded text-lg text-white">Tracks</h3>
                <div className="mt-4 divide-y divide-white/5 overflow-hidden rounded-2xl border border-white/10 bg-black/20">
                  {tracks.map((track, index) => {
                    const key = `${release.id}:${track.id || track.track_number || track.title}`;
                    const isPlaying = playingTrackKey === key;
                    return (
                      <div key={key} className="grid gap-3 px-4 py-4 md:grid-cols-[44px_1fr_auto] md:items-center">
                        <button
                          type="button"
                          onClick={() => onToggleTrack(release, track)}
                          className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500 text-black hover:bg-emerald-400"
                        >
                          {isPlaying ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
                        </button>
                        <div>
                          <p className="font-medium text-white">{index + 1}. {track.title || 'Untitled track'}</p>
                          <p className="mt-1 text-xs text-white/45">{track.isrc || 'No ISRC'} - {(track.artists || []).join(', ') || release.artist_name}</p>
                          {isPlaying && track.audio_url && (
                            <audio className="mt-3 w-full" src={track.audio_url} controls autoPlay />
                          )}
                        </div>
                        <Badge className="w-fit border-white/10 bg-white/[0.04] text-white/60">
                          {Number(track.play_count || 0).toLocaleString()} plays
                        </Badge>
                      </div>
                    );
                  })}
                  {tracks.length === 0 && (
                    <div className="px-4 py-10 text-center text-white/45">No tracks are synced for this release yet.</div>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function TRBStoreDashboard() {
  const { user, logout } = useAuth();
  const [activeView, setActiveView] = useState('artists');
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [syncSkippedReleases, setSyncSkippedReleases] = useState([]);
  const [artistData, setArtistData] = useState({ summary: {}, artists: [], unclaimed_releases: [] });
  const [storeData, setStoreData] = useState({ summary: {}, releases: [] });
  const [claimData, setClaimData] = useState({ claims: [] });
  const [selectedStoreRelease, setSelectedStoreRelease] = useState(null);
  const [playingTrackKey, setPlayingTrackKey] = useState('');
  const [artistSearch, setArtistSearch] = useState('');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [badgeReason, setBadgeReason] = useState('');

  const loadData = async () => {
    setLoading(true);
    try {
      const [artistsResponse, storeResponse, claimsResponse] = await Promise.all([
        adminAPI.getStoreArtists(),
        adminAPI.getStoreReleases(),
        adminAPI.getStoreClaims(),
      ]);
      setArtistData(artistsResponse.data || { summary: {}, artists: [], unclaimed_releases: [] });
      setStoreData(storeResponse.data || { summary: {}, releases: [] });
      setClaimData(claimsResponse.data || { claims: [] });
      setErrorMessage('');
    } catch (err) {
      console.error('Failed to load TRB Store dashboard:', err);
      setErrorMessage(err.response?.data?.detail || err.message || 'Failed to load TRB Store dashboard.');
    } finally {
      setLoading(false);
    }
  };

  const updateArtistBadge = async (artist, verified) => {
    setActionLoading(`artist-badge-${artist.id}-${verified}`);
    setSuccessMessage('');
    setErrorMessage('');
    try {
      await adminAPI.updateStoreArtistBadge(artist.id, {
        verified,
        reason: badgeReason || (verified ? 'Badge granted from TRB Store dashboard.' : 'Badge removed from TRB Store dashboard.'),
      });
      await loadData();
      setSuccessMessage(`${artist.name || 'Artist'} badge ${verified ? 'granted' : 'removed'}.`);
    } catch (err) {
      console.error('Failed to update TRB Store artist badge:', err);
      setErrorMessage(err.response?.data?.detail || err.message || 'Failed to update artist badge.');
    } finally {
      setActionLoading('');
    }
  };

  const updateAccountVerification = async (artist, status) => {
    const owner = artist.owner;
    if (!owner?.id) {
      setErrorMessage('This artist does not have a linked owner account.');
      return;
    }
    setActionLoading(`account-verification-${owner.id}-${status}`);
    setSuccessMessage('');
    setErrorMessage('');
    try {
      await adminAPI.updateStoreAccountVerification(owner.id, {
        status,
        reason: badgeReason || `Account verification set to ${status} from TRB Store dashboard.`,
      });
      await loadData();
      setSuccessMessage(`${owner.email || owner.name || 'Account'} verification set to ${status}.`);
    } catch (err) {
      console.error('Failed to update TRB Store account verification:', err);
      setErrorMessage(err.response?.data?.detail || err.message || 'Failed to update account verification.');
    } finally {
      setActionLoading('');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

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
    setSyncSkippedReleases([]);
    try {
      const { data: response } = await adminAPI.backfillStoreReleases();
      const matched = Number(response.matched_releases || 0).toLocaleString();
      const synced = Number(response.synced_count || 0).toLocaleString();
      const skipped = Number(response.skipped_count || 0).toLocaleString();
      setSyncSkippedReleases(Array.isArray(response.skipped_releases) ? response.skipped_releases.slice(0, 8) : []);
      setSuccessMessage(`${synced} releases synced into TRB Store. ${matched} delivered/distributed releases matched, ${skipped} skipped.`);
      await loadData();
    } catch (err) {
      console.error('Failed to backfill TRB Store:', err);
      setSyncSkippedReleases([]);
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

  const catalogReleases = useMemo(() => {
    const query = catalogSearch.trim().toLowerCase();
    const releases = storeData.releases || [];
    if (!query) return releases;
    return releases.filter((release) => [
      release.title,
      release.artist_name,
      release.upc,
      release.label_name,
    ].filter(Boolean).some((value) => String(value).toLowerCase().includes(query)));
  }, [storeData.releases, catalogSearch]);

  const artistRows = useMemo(() => {
    const query = artistSearch.trim().toLowerCase();
    const artists = artistData.artists || [];
    if (!query) return artists;
    return artists.filter((artist) => [
      artist.name,
      artist.owner?.name,
      artist.owner?.email,
      artist.latest_release?.title,
      ...(artist.releases || []).map((release) => release.title),
    ].filter(Boolean).some((value) => String(value).toLowerCase().includes(query)));
  }, [artistData.artists, artistSearch]);

  const toggleTrack = async (release, track) => {
    if (!track?.audio_url) {
      setErrorMessage('This track does not have a streamable audio URL yet.');
      return;
    }
    const key = `${release.id}:${track.id || track.track_number || track.title}`;
    setPlayingTrackKey((current) => (current === key ? '' : key));
    if (track.id) {
      try {
        await adminAPI.recordStoreStreamEvent(track.id, { played_seconds: 30, completed: false });
        await loadData();
      } catch (err) {
        console.error('Failed to record TRB Store stream event:', err);
      }
    }
  };

  return (
    <div className="min-h-screen bg-[#050505] text-white">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-black/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-emerald-400/30 bg-emerald-500/15 text-emerald-200">
              <Store className="h-5 w-5" />
            </div>
            <div>
              <p className="font-unbounded text-lg font-semibold">TRB Store</p>
              <p className="text-xs text-white/45">Artist, streams, listeners, and badge dashboard</p>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] p-1">
            {[
              ['artists', 'Artists'],
              ['catalog', 'Releases'],
              ['claims', 'Claims'],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveView(key)}
                className={`rounded-full px-4 py-2 text-sm font-medium transition ${activeView === key ? 'bg-white text-black' : 'text-white/65 hover:bg-white/10 hover:text-white'}`}
              >
                {label}
              </button>
            ))}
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
            <p>{errorMessage || successMessage}</p>
            {syncSkippedReleases.length > 0 && (
              <div className="mt-3 rounded-lg border border-white/10 bg-black/20 p-3 text-xs text-white/70">
                <p className="font-semibold text-white">First skipped releases</p>
                <div className="mt-2 space-y-1.5">
                  {syncSkippedReleases.map((release) => (
                    <p key={release.release_id || release.title}>
                      {(release.title || release.release_id || 'Untitled release')} - {release.status || 'unknown status'} - {release.reason || 'No reason returned'}
                    </p>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {activeView === 'artists' ? (
          <>
            <section className="mb-6">
              <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
                <div>
                  <Badge className="border-emerald-400/30 bg-emerald-400/10 text-emerald-200">TRB Store Dashboard</Badge>
                  <h1 className="mt-4 font-unbounded text-3xl font-bold md:text-4xl">Artists on TRB Store</h1>
                  <p className="mt-3 max-w-3xl text-sm leading-6 text-white/60">
                    See who is in the store, which releases are attached, current internal streams, monthly listeners, claim status, and badge controls.
                  </p>
                </div>
                <Button onClick={backfillStore} disabled={actionLoading === 'backfill-store'} className="w-full bg-emerald-600 text-white hover:bg-emerald-500 sm:w-auto">
                  {actionLoading === 'backfill-store' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                  Sync Releases
                </Button>
              </div>
            </section>

            <section className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
              <StatCard label="Artists" value={Number(artistData.summary?.artists || 0).toLocaleString()} icon={Users2} tone="text-white" />
              <StatCard label="Releases" value={Number(artistData.summary?.releases || 0).toLocaleString()} icon={Disc3} tone="text-emerald-200" />
              <StatCard label="Streams" value={Number(artistData.summary?.streams || 0).toLocaleString()} icon={BarChart3} tone="text-blue-200" />
              <StatCard label="Listeners" value={Number(artistData.summary?.listeners || 0).toLocaleString()} icon={Headphones} tone="text-amber-200" />
              <StatCard label="Claimed" value={Number(artistData.summary?.claimed || 0).toLocaleString()} icon={CheckCircle2} tone="text-emerald-300" />
              <StatCard label="Badged" value={Number(artistData.summary?.verified || 0).toLocaleString()} icon={BadgeCheck} tone="text-[#66a8ff]" />
            </section>

            <section className="mb-6 grid gap-3 lg:grid-cols-[1fr_1.1fr]">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
                <input
                  value={artistSearch}
                  onChange={(event) => setArtistSearch(event.target.value)}
                  placeholder="Search artists, owners, or releases..."
                  className="h-11 w-full rounded-full border border-white/10 bg-white/[0.04] pl-10 pr-4 text-sm text-white outline-none transition focus:border-emerald-400/40"
                />
              </div>
              <input
                value={badgeReason}
                onChange={(event) => setBadgeReason(event.target.value)}
                placeholder="Optional audit note for badge grants/removals"
                className="h-11 w-full rounded-full border border-white/10 bg-white/[0.04] px-4 text-sm text-white outline-none transition focus:border-emerald-400/40"
              />
            </section>

            {loading ? (
              <div className="flex items-center justify-center px-6 py-16 text-white/60">
                <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                Loading artist dashboard...
              </div>
            ) : artistRows.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.03] p-10 text-center text-white/50">
                <Disc3 className="mx-auto mb-4 h-10 w-10 text-white/25" />
                No artists are synced yet. Use Sync Releases to pull delivered releases into the store dashboard.
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1100px] text-left">
                    <thead className="border-b border-white/10 text-xs uppercase tracking-[0.18em] text-white/40">
                      <tr>
                        <th className="px-5 py-4 font-medium">Artist</th>
                        <th className="px-5 py-4 font-medium">Owner</th>
                        <th className="px-5 py-4 font-medium">Releases</th>
                        <th className="px-5 py-4 font-medium">Streams</th>
                        <th className="px-5 py-4 font-medium">Listeners</th>
                        <th className="px-5 py-4 font-medium">Claim</th>
                        <th className="px-5 py-4 text-right font-medium">Badge</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {artistRows.map((artist) => {
                        const verified = Boolean(artist.verified);
                        const releases = artist.releases || [];
                        return (
                          <tr key={artist.id} className="align-top">
                            <td className="px-5 py-4">
                              <div className="flex items-center gap-2">
                                <p className="font-semibold text-white">{artist.name || 'Unknown artist'}</p>
                                {verified && <VerifiedBadge />}
                              </div>
                              <p className="mt-1 text-xs text-white/35">ID: {artist.id}</p>
                            </td>
                            <td className="px-5 py-4">
                              <p className="text-sm text-white/80">{artist.owner?.name || artist.owner?.email || 'No owner linked'}</p>
                              {artist.owner?.email && <p className="mt-1 text-xs text-white/40">{artist.owner.email}</p>}
                              {artist.owner?.id && (
                                <div className="mt-3 flex flex-wrap gap-2">
                                  <Badge className={`${artist.owner.verified ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300' : 'border-white/10 bg-white/[0.04] text-white/55'} capitalize`}>
                                    {artist.owner.verification_status || 'unverified'}
                                  </Badge>
                                  <Button
                                    size="sm"
                                    onClick={() => updateAccountVerification(artist, 'verified')}
                                    disabled={artist.owner.verified || actionLoading === `account-verification-${artist.owner.id}-verified`}
                                    className="h-7 bg-emerald-600 px-2 text-xs text-white hover:bg-emerald-500"
                                  >
                                    {actionLoading === `account-verification-${artist.owner.id}-verified` ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <BadgeCheck className="mr-1 h-3 w-3" />}
                                    Verify Account
                                  </Button>
                                  <Button
                                    size="sm"
                                    onClick={() => updateAccountVerification(artist, 'revoked')}
                                    disabled={!artist.owner.verified || actionLoading === `account-verification-${artist.owner.id}-revoked`}
                                    variant="outline"
                                    className="h-7 border-red-500/30 px-2 text-xs text-red-200 hover:bg-red-500/10"
                                  >
                                    Revoke
                                  </Button>
                                </div>
                              )}
                            </td>
                            <td className="px-5 py-4">
                              <p className="text-sm font-semibold text-white">{Number(artist.release_count || 0).toLocaleString()}</p>
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                {releases.slice(0, 3).map((release) => (
                                  <button
                                    key={release.id}
                                    type="button"
                                    onClick={() => openStoreRelease(release)}
                                    className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs text-white/65 hover:border-emerald-400/35 hover:text-white"
                                  >
                                    {release.title || 'Untitled'}
                                  </button>
                                ))}
                                {releases.length > 3 && <span className="rounded-full border border-white/10 px-2.5 py-1 text-xs text-white/35">+{releases.length - 3}</span>}
                              </div>
                            </td>
                            <td className="px-5 py-4 text-white">{Number(artist.stream_count || 0).toLocaleString()}</td>
                            <td className="px-5 py-4 text-white">{Number(artist.monthly_listener_count || 0).toLocaleString()}</td>
                            <td className="px-5 py-4"><StatusBadge status={artist.claimed_artist ? 'claimed' : 'unclaimed'} /></td>
                            <td className="px-5 py-4 text-right">
                              <div className="flex justify-end gap-2">
                                <Button
                                  size="sm"
                                  onClick={() => updateArtistBadge(artist, true)}
                                  disabled={verified || actionLoading === `artist-badge-${artist.id}-true`}
                                  className="bg-[#0070f3] text-white hover:bg-[#328bf6]"
                                >
                                  {actionLoading === `artist-badge-${artist.id}-true` ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <BadgeCheck className="mr-2 h-4 w-4" />}
                                  Grant
                                </Button>
                                <Button
                                  size="sm"
                                  onClick={() => updateArtistBadge(artist, false)}
                                  disabled={!verified || actionLoading === `artist-badge-${artist.id}-false`}
                                  variant="outline"
                                  className="border-red-500/30 text-red-200 hover:bg-red-500/10"
                                >
                                  {actionLoading === `artist-badge-${artist.id}-false` ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <XCircle className="mr-2 h-4 w-4" />}
                                  Remove
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        ) : activeView === 'catalog' ? (
          <>
            <section className="mb-8 overflow-hidden rounded-[28px] border border-white/10 bg-[radial-gradient(circle_at_20%_10%,rgba(29,185,84,0.24),transparent_32%),linear-gradient(135deg,#111318,#050505_65%)] p-6 md:p-8">
              <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
                <div>
                  <Badge className="border-emerald-400/30 bg-emerald-400/10 text-emerald-200">Instant Claim Store</Badge>
                  <h1 className="mt-4 font-unbounded text-4xl font-bold md:text-5xl">Internal catalog for delivered releases.</h1>
                  <p className="mt-4 max-w-3xl text-sm leading-6 text-white/65">
                    Releases marked Sent To Distribution are synced here automatically, claimed to their artist profile when possible, and measured for TRB Store listeners.
                  </p>
                </div>
                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
                    <p className="text-2xl font-semibold">{storeData.summary?.total || 0}</p>
                    <p className="text-xs text-white/45">Store releases</p>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
                    <p className="text-2xl font-semibold">{storeData.summary?.claimed || 0}</p>
                    <p className="text-xs text-white/45">Claimed</p>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
                    <p className="text-2xl font-semibold">{storeData.summary?.verified || 0}</p>
                    <p className="text-xs text-white/45">Verified</p>
                  </div>
                </div>
              </div>
            </section>

            <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div>
                <h2 className="font-unbounded text-2xl font-semibold">Store Catalog</h2>
                <p className="mt-1 text-sm text-white/50">Internal playback counts toward claimed artist monthly listeners.</p>
              </div>
              <div className="flex w-full flex-col gap-3 md:w-auto md:flex-row">
                <div className="relative w-full md:w-80">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
                  <input
                    value={catalogSearch}
                    onChange={(event) => setCatalogSearch(event.target.value)}
                    placeholder="Search releases..."
                    className="h-11 w-full rounded-full border border-white/10 bg-white/[0.04] pl-10 pr-4 text-sm text-white outline-none transition focus:border-emerald-400/40"
                  />
                </div>
                <Button onClick={backfillStore} disabled={actionLoading === 'backfill-store'} className="bg-emerald-600 text-white hover:bg-emerald-500">
                  {actionLoading === 'backfill-store' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                  Backfill
                </Button>
              </div>
            </div>

            {loading ? (
              <div className="flex items-center justify-center px-6 py-16 text-white/60">
                <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                Loading store catalog...
              </div>
            ) : catalogReleases.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.03] p-10 text-center text-white/50">
                <Disc3 className="mx-auto mb-4 h-10 w-10 text-white/25" />
                Mark a release Sent To Distribution or run Backfill to populate the TRB Store catalog.
              </div>
            ) : (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {catalogReleases.map((release) => {
                  const artworkUrl = getArtworkUrl(release);
                  return (
                    <button
                      key={release.id}
                      type="button"
                      onClick={() => openStoreRelease(release)}
                      className="group overflow-hidden rounded-2xl border border-white/10 bg-white/[0.035] text-left transition hover:-translate-y-0.5 hover:border-emerald-400/35 hover:bg-white/[0.06]"
                    >
                      <div className="relative aspect-square bg-white/[0.04]">
                        {artworkUrl ? (
                          <img src={artworkUrl} alt={`${release.title} artwork`} className="h-full w-full object-cover" />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center">
                            <Music2 className="h-16 w-16 text-white/20" />
                          </div>
                        )}
                        <span className="absolute left-4 top-4 rounded-full border border-black/20 bg-black/70 px-3 py-1 text-xs text-white">
                          {(release.claimed_status || 'unclaimed').replace(/_/g, ' ')}
                        </span>
                      </div>
                      <div className="p-4">
                        <div className="flex items-center gap-1">
                          <p className="truncate text-base font-semibold text-white">{release.title}</p>
                          {release.verified_by_trb && <VerifiedBadge />}
                        </div>
                        <p className="mt-1 truncate text-sm text-white/55">{release.artist_name}</p>
                        <p className="mt-3 text-xs text-white/35">{release.track_count || 0} tracks - {Number(release.play_count || 0).toLocaleString()} plays - {Number(release.monthly_listener_count || 0).toLocaleString()} listeners</p>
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
        ) : null}
      </main>

      <StoreReleaseDialog
        release={selectedStoreRelease}
        playingTrackKey={playingTrackKey}
        onToggleTrack={toggleTrack}
        onClose={() => setSelectedStoreRelease(null)}
      />
    </div>
  );
}
