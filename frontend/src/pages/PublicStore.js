import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  ChevronRight,
  Disc3,
  Headphones,
  Heart,
  Library,
  Loader2,
  Music2,
  Pause,
  Play,
  Search,
  Store,
  UserPlus,
  UserRound,
  X,
} from 'lucide-react';
import { publicAPI } from '../lib/api';
import { buildPublicSiteUrl } from '../lib/backendUrl';
import {
  STORE_LIBRARY_EVENT,
  getReleaseLibraryId,
  isArtistFollowed,
  isReleaseSaved,
  readStoreLibrary,
  toggleArtistFollowed,
  toggleReleaseSaved,
} from '../lib/storeLibrary';
import VerifiedBadge from '../components/VerifiedBadge';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';

const LISTENER_STORAGE_KEY = 'trb-store-listener-id';

function getListenerId() {
  try {
    const existing = window.localStorage.getItem(LISTENER_STORAGE_KEY);
    if (existing) return existing;
    const created = `listener-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    window.localStorage.setItem(LISTENER_STORAGE_KEY, created);
    return created;
  } catch {
    return `listener-${Date.now()}`;
  }
}

function getArtworkUrl(release) {
  return release?.artwork_url || release?.artwork_external_url || '';
}

function getArtistKey(name) {
  return String(name || 'Unknown Artist').trim().toLowerCase();
}

function getArtistRef(group) {
  return group.artistRef || encodeURIComponent(group.name || group.key || 'unknown-artist');
}

function getReleaseArtistRef(release) {
  return release?.artist_public_slug || release?.artist?.public_slug || release?.artist_id || release?.artist_name || '';
}

function getAlbumPath(release) {
  return `/album/${encodeURIComponent(release?.id || release?.release_id || '')}`;
}

function normalizeArtistCredit(value) {
  return String(value || '').trim().toLowerCase();
}

function artistCreditMatchesReleaseArtist(release, artistName = '') {
  const creditedArtist = normalizeArtistCredit(artistName);
  const releaseArtist = normalizeArtistCredit(release?.artist_name || release?.artist?.name);
  if (!creditedArtist || !releaseArtist) return false;
  return creditedArtist.split(',').map((name) => name.trim()).includes(releaseArtist);
}

function releaseHasArtistBadge(release, artistName = '') {
  if (!release?.verified_by_trb && !release?.artist?.verified) return false;
  return artistCreditMatchesReleaseArtist(release, artistName);
}

function getTrackArtists(track, fallback) {
  if (Array.isArray(track?.artists) && track.artists.length) {
    return track.artists.join(', ');
  }
  return fallback || 'Unknown Artist';
}

function getReleaseTracks(release) {
  return Array.isArray(release?.tracks_preview) && release.tracks_preview.length
    ? release.tracks_preview
    : (Array.isArray(release?.tracks) ? release.tracks : []);
}

function getReleaseDisplayArtistName(release) {
  const trackArtistNames = getReleaseTracks(release)
    .map((track) => getTrackArtists(track, '').trim())
    .filter(Boolean);
  const uniqueTrackArtists = Array.from(new Set(trackArtistNames.map((name) => normalizeArtistCredit(name))))
    .map((normalized) => trackArtistNames.find((name) => normalizeArtistCredit(name) === normalized))
    .filter(Boolean);
  if (uniqueTrackArtists.length === 1) return uniqueTrackArtists[0];
  return release?.artist_name || 'Unknown Artist';
}

function ArtistProfileLabel({ release, track, className = '', linked = true }) {
  const artistName = track ? getTrackArtists(track, release?.artist_name) : getReleaseDisplayArtistName(release);
  const artistRef = getReleaseArtistRef(release);
  const content = (
    <>
      <span className="truncate">{artistName}</span>
      {releaseHasArtistBadge(release, artistName) && <VerifiedBadge />}
    </>
  );

  if (linked && artistRef && artistCreditMatchesReleaseArtist(release, artistName)) {
    return (
      <Link to={`/artist/${encodeURIComponent(artistRef)}`} className={`inline-flex min-w-0 items-center gap-1 hover:text-[#9db8ff] ${className}`}>
        {content}
      </Link>
    );
  }

  return (
    <span className={`inline-flex min-w-0 items-center gap-1 ${className}`}>
      {content}
    </span>
  );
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
              <DialogTitle className="flex items-center gap-2 font-unbounded text-2xl">
                {release.title || 'Untitled release'}
                {release.verified_by_trb && <VerifiedBadge />}
              </DialogTitle>
              <DialogDescription className="text-white/50">
                {release.artist_name || 'Unknown artist'} | {release.label_name || 'The Record Base'}
              </DialogDescription>
            </DialogHeader>

            <div className="grid gap-6 md:grid-cols-[260px_1fr]">
              <div>
                <div className="aspect-square overflow-hidden rounded-lg border border-white/10 bg-white/[0.04]">
                  {artworkUrl ? (
                    <img src={artworkUrl} alt={`${release.title} artwork`} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <Music2 className="h-20 w-20 text-white/20" />
                    </div>
                  )}
                </div>
                <div className="mt-4 rounded-lg border border-white/10 bg-white/[0.03] p-4 text-sm text-white/60">
                  <p>Release date: <span className="text-white">{release.release_date || 'Not set'}</span></p>
                  <p className="mt-2">Streams: <span className="text-white">{Number(release.play_count || 0).toLocaleString()}</span></p>
                  <p className="mt-2">Monthly listeners: <span className="text-white">{Number(release.monthly_listener_count || 0).toLocaleString()}</span></p>
                </div>
              </div>

              <div>
                <h3 className="font-unbounded text-lg text-white">Songs</h3>
                <div className="mt-4 overflow-hidden rounded-lg border border-white/10 bg-black/20">
                  {tracks.map((track, index) => {
                    const key = `${release.id}:${track.id || track.track_number || track.title}`;
                    const isPlaying = playingTrackKey === key;
                    return (
                      <div key={key} className="grid gap-3 border-b border-white/5 px-4 py-3 last:border-b-0 md:grid-cols-[38px_1fr_auto] md:items-center">
                        <button
                          type="button"
                          onClick={() => onToggleTrack(release, track)}
                          className="flex h-9 w-9 items-center justify-center rounded-full bg-[#2f6df6] text-white transition hover:bg-[#5d8cff]"
                          aria-label={isPlaying ? 'Pause song' : 'Play song'}
                        >
                          {isPlaying ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
                        </button>
                        <div className="min-w-0">
                          <p className="truncate font-medium text-white">{index + 1}. {track.title || 'Untitled song'}</p>
                          <ArtistProfileLabel release={release} track={track} className="mt-1 max-w-full text-xs text-white/45" />
                        </div>
                        <Badge className="w-fit border-white/10 bg-white/[0.04] text-white/60">
                          {track.explicit ? 'Explicit' : 'Clean'}
                        </Badge>
                      </div>
                    );
                  })}
                  {tracks.length === 0 && (
                    <div className="px-4 py-10 text-center text-white/45">No songs are available yet.</div>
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

function ReleaseArtwork({ release, className = '' }) {
  const artworkUrl = getArtworkUrl(release);
  return (
    <div className={`overflow-hidden bg-white/[0.04] ${className}`}>
      {artworkUrl ? (
        <img src={artworkUrl} alt={`${release.title || 'Release'} artwork`} className="h-full w-full object-cover" />
      ) : (
        <div className="flex h-full w-full items-center justify-center">
          <Music2 className="h-10 w-10 text-white/22" />
        </div>
      )}
    </div>
  );
}

function TrackRow({ release, track, index, playingTrackKey, onToggleTrack }) {
  const key = `${release.id}:${track.id || track.track_number || track.title}`;
  const isPlaying = playingTrackKey === key;
  return (
    <div className="grid w-full grid-cols-[28px_1fr_auto] items-center gap-3 rounded-md px-2 py-2 text-left transition hover:bg-white/[0.06]">
      <button type="button" onClick={() => onToggleTrack(release, track)} className="flex h-7 w-7 items-center justify-center rounded-full bg-white/[0.06] text-white" aria-label={isPlaying ? 'Pause song' : 'Play song'}>
        {isPlaying ? <Pause className="h-3.5 w-3.5 fill-current" /> : <Play className="h-3.5 w-3.5 fill-current" />}
      </button>
      <Link to={getAlbumPath(release)} className="min-w-0 hover:text-[#9db8ff]">
        <span className="block truncate text-sm font-medium text-white">{track.title || `Song ${index + 1}`}</span>
        <ArtistProfileLabel release={release} track={track} linked={false} className="max-w-full text-xs text-white/40" />
      </Link>
      <span className="text-xs text-white/30">#{track.track_number || index + 1}</span>
    </div>
  );
}

function ReleaseCard({ release, playingTrackKey, onOpen, onToggleTrack, saved, onToggleSave }) {
  const tracks = Array.isArray(release.tracks_preview) ? release.tracks_preview : [];
  return (
    <article className="relative overflow-hidden rounded-lg border border-white/10 bg-[#151515] transition hover:border-white/20 hover:bg-[#1b1b1b]">
      <button
        type="button"
        onClick={() => onToggleSave(release)}
        className={`absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full border shadow-lg backdrop-blur transition ${saved ? 'border-[#1ed760]/40 bg-[#1ed760] text-black' : 'border-white/10 bg-black/65 text-white hover:bg-white hover:text-black'}`}
        aria-label={saved ? 'Remove from your library' : 'Add to your library'}
      >
        {saved ? <Check className="h-4 w-4" /> : <Heart className="h-4 w-4" />}
      </button>
      <Link to={getAlbumPath(release)} className="block w-full text-left">
        <ReleaseArtwork release={release} className="aspect-square w-full" />
        <div className="p-4">
          <div className="flex min-w-0 items-center gap-1.5">
            <p className="truncate font-semibold text-white">{release.title || 'Untitled release'}</p>
            {release.verified_by_trb && <VerifiedBadge />}
          </div>
          <ArtistProfileLabel release={release} linked={false} className="mt-1 max-w-full text-sm text-white/50" />
        </div>
      </Link>
      <div className="border-t border-white/5 px-2 pb-2">
        {tracks.slice(0, 3).map((track, index) => (
          <TrackRow
            key={track.id || `${release.id}-${index}`}
            release={release}
            track={track}
            index={index}
            playingTrackKey={playingTrackKey}
            onToggleTrack={onToggleTrack}
          />
        ))}
        {tracks.length === 0 && (
          <button type="button" onClick={() => onOpen(release)} className="flex w-full items-center justify-between rounded-md px-2 py-3 text-sm text-white/45 hover:bg-white/[0.06]">
            <span>{release.track_count || 0} songs</span>
            <ChevronRight className="h-4 w-4" />
          </button>
        )}
      </div>
    </article>
  );
}

export default function PublicStore() {
  const [data, setData] = useState({ summary: {}, releases: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [selectedRelease, setSelectedRelease] = useState(null);
  const [selectedArtistKey, setSelectedArtistKey] = useState('all');
  const [playingTrackKey, setPlayingTrackKey] = useState('');
  const [nowPlaying, setNowPlaying] = useState(null);
  const [library, setLibrary] = useState(() => readStoreLibrary());

  useEffect(() => {
    const syncLibrary = () => setLibrary(readStoreLibrary());
    window.addEventListener(STORE_LIBRARY_EVENT, syncLibrary);
    window.addEventListener('storage', syncLibrary);
    return () => {
      window.removeEventListener(STORE_LIBRARY_EVENT, syncLibrary);
      window.removeEventListener('storage', syncLibrary);
    };
  }, []);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const { data: response } = await publicAPI.getStoreReleases();
        const nextResponse = response && typeof response === 'object' ? response : {};
        setData({
          ...nextResponse,
          summary: nextResponse.summary && typeof nextResponse.summary === 'object' ? nextResponse.summary : {},
          releases: Array.isArray(nextResponse.releases) ? nextResponse.releases : [],
        });
      } catch (err) {
        console.error('Failed to load TRB Store:', err);
        setError(err.response?.data?.detail || 'Could not load the store right now.');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const artistGroups = useMemo(() => {
    const query = search.trim().toLowerCase();
    const groups = new Map();
    (data.releases || []).forEach((release) => {
      const artistName = getReleaseDisplayArtistName(release);
      const tracks = Array.isArray(release.tracks_preview) ? release.tracks_preview : [];
      const haystack = [
        release.title,
        artistName,
        release.label_name,
        ...tracks.map((track) => track.title),
      ].filter(Boolean).join(' ').toLowerCase();
      if (query && !haystack.includes(query)) return;
      const key = getArtistKey(artistName);
      if (!groups.has(key)) {
        groups.set(key, {
          key,
          name: artistName,
          artistRef: release.artist_public_slug || release.artist?.public_slug || release.artist_id || '',
          releases: [],
          plays: 0,
          listeners: 0,
          verified: false,
          claimed: false,
          artwork: '',
        });
      }
      const group = groups.get(key);
      group.artistRef = group.artistRef || release.artist_public_slug || release.artist?.public_slug || release.artist_id || '';
      group.releases.push(release);
      group.plays += Number(release.play_count || 0);
      group.listeners = Math.max(group.listeners, Number(release.monthly_listener_count || 0));
      group.verified = group.verified || Boolean(release.verified_by_trb);
      group.claimed = group.claimed || release.claimed_status === 'claimed';
      group.artwork = group.artwork || getArtworkUrl(release);
    });
    return Array.from(groups.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [data.releases, search]);

  const visibleGroups = useMemo(() => {
    if (selectedArtistKey === 'all') return artistGroups;
    return artistGroups.filter((group) => group.key === selectedArtistKey);
  }, [artistGroups, selectedArtistKey]);

  const savedReleases = useMemo(() => (
    (data.releases || []).filter((release) => isReleaseSaved(library, release))
  ), [data.releases, library]);

  const followedArtistGroups = useMemo(() => (
    artistGroups.filter((group) => isArtistFollowed(library, {
      id: group.artistRef || group.key,
      public_slug: group.artistRef,
      name: group.name,
    }))
  ), [artistGroups, library]);

  const featuredReleases = useMemo(() => {
    return visibleGroups.flatMap((group) => group.releases).slice(0, 8);
  }, [visibleGroups]);

  useEffect(() => {
    if (selectedArtistKey !== 'all' && !artistGroups.some((group) => group.key === selectedArtistKey)) {
      setSelectedArtistKey('all');
    }
  }, [artistGroups, selectedArtistKey]);

  const openRelease = async (release) => {
    try {
      const { data: response } = await publicAPI.getStoreRelease(release.id || release.release_id);
      setSelectedRelease(response);
      setError('');
    } catch (err) {
      console.error('Failed to open store release:', err);
      setError(err.response?.data?.detail || 'Could not open this release.');
    }
  };

  const toggleTrack = async (release, track) => {
    if (!track?.audio_url) {
      setError('This song does not have playable audio yet.');
      return;
    }
    const key = `${release.id}:${track.id || track.track_number || track.title}`;
    const nextPlaying = playingTrackKey === key ? '' : key;
    setPlayingTrackKey(nextPlaying);
    setNowPlaying(nextPlaying ? { release, track, key } : null);
    if (nextPlaying && track.id) {
      try {
        await publicAPI.recordStoreStreamEvent(track.id, {
          played_seconds: 30,
          completed: false,
          listener_id: getListenerId(),
        });
      } catch (err) {
        console.error('Failed to record store stream:', err);
      }
    }
  };

  const toggleReleaseInLibrary = (release) => {
    setLibrary(toggleReleaseSaved(release));
  };

  const toggleArtistInLibrary = (artistOrRelease) => {
    setLibrary(toggleArtistFollowed(artistOrRelease));
  };

  return (
    <div className="min-h-screen bg-black text-white">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-black/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1500px] items-center gap-4 px-4 py-3">
          <Link to="/" className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#2f6df6]">
              <Store className="h-5 w-5 text-white" />
            </div>
            <div className="min-w-0">
              <p className="truncate font-unbounded text-base font-semibold">The Record Base Store</p>
              <p className="truncate text-xs text-white/45">therecordbase.com/store</p>
            </div>
          </Link>

          <div className="relative ml-auto hidden w-full max-w-xl md:block">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search music, artists, songs"
              className="h-11 w-full rounded-full border border-white/10 bg-[#1c1c1c] pl-11 pr-11 text-sm text-white outline-none transition focus:border-[#2f6df6]"
            />
            {search && (
              <button type="button" onClick={() => setSearch('')} className="absolute right-4 top-1/2 -translate-y-1/2 text-white/40 hover:text-white" aria-label="Clear search">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <a href={buildPublicSiteUrl('/artist-profile')} className="shrink-0">
            <Button variant="outline" className="h-10 border-white/10 px-4 text-white hover:bg-white/5">Artist Login</Button>
          </a>
        </div>
      </header>

      <main className="mx-auto grid max-w-[1500px] gap-4 px-4 py-4 lg:grid-cols-[290px_1fr_320px]">
        <aside className="hidden min-h-[calc(100vh-96px)] rounded-lg border border-white/10 bg-[#121212] p-3 lg:block">
          <div className="flex items-center justify-between px-2 py-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Library className="h-4 w-4 text-white/60" />
              Your Library
            </div>
            <Badge className="border-white/10 bg-white/[0.06] text-white/50">{savedReleases.length + followedArtistGroups.length}</Badge>
          </div>

          <div className="mt-2 space-y-1">
            {savedReleases.map((release) => (
              <Link
                key={`release-${getReleaseLibraryId(release)}`}
                to={getAlbumPath(release)}
                className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-white/70 transition hover:bg-white/[0.06] hover:text-white"
              >
                <ReleaseArtwork release={release} className="h-11 w-11 shrink-0 rounded-md" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{release.title}</span>
                  <span className="block truncate text-xs text-white/40">{getReleaseDisplayArtistName(release)} | Saved release</span>
                </span>
              </Link>
            ))}
            {followedArtistGroups.map((group) => (
              <Link
                key={`artist-${group.key}`}
                to={`/artist/${getArtistRef(group)}`}
                className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-white/70 transition hover:bg-white/[0.06] hover:text-white"
              >
                <ReleaseArtwork release={{ artwork_url: group.artwork, title: group.name }} className="h-11 w-11 shrink-0 rounded-full" />
                <span className="min-w-0">
                  <span className="flex min-w-0 items-center gap-1">
                    <span className="truncate text-sm font-medium">{group.name}</span>
                    {group.verified && <VerifiedBadge />}
                  </span>
                  <span className="block text-xs text-white/40">Followed artist</span>
                </span>
              </Link>
            ))}
            {!savedReleases.length && !followedArtistGroups.length && (
              <div className="rounded-lg border border-dashed border-white/10 bg-white/[0.03] px-3 py-8 text-center text-sm text-white/40">
                <Headphones className="mx-auto mb-3 h-8 w-8 text-white/20" />
                Save releases or follow artists to build your library.
              </div>
            )}
          </div>
        </aside>

        <section className="min-w-0 rounded-lg border border-white/10 bg-[#121212] p-4 pb-24 lg:pb-4">
          <div className="relative mb-4 md:hidden">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search music, artists, songs"
              className="h-11 w-full rounded-full border border-white/10 bg-[#1c1c1c] pl-11 pr-11 text-sm text-white outline-none transition focus:border-[#2f6df6]"
            />
          </div>

          <div className="rounded-lg border border-white/10 bg-[linear-gradient(135deg,#243b72,#121212_58%)] p-5">
            <Badge className="border-white/15 bg-white/10 text-white/70">therecordbase.com/store</Badge>
            <h1 className="mt-4 font-unbounded text-3xl font-bold md:text-5xl">The Record Base Store</h1>
            <div className="mt-5 grid max-w-2xl grid-cols-3 gap-2">
              <div className="rounded-lg border border-white/10 bg-black/25 p-3">
                <p className="text-xl font-semibold">{data.summary?.total || 0}</p>
                <p className="text-xs text-white/45">Releases</p>
              </div>
              <div className="rounded-lg border border-white/10 bg-black/25 p-3">
                <p className="text-xl font-semibold">{Number(data.summary?.plays || 0).toLocaleString()}</p>
                <p className="text-xs text-white/45">Streams</p>
              </div>
              <div className="rounded-lg border border-white/10 bg-black/25 p-3">
                <p className="text-xl font-semibold">{Number(data.summary?.listeners || 0).toLocaleString()}</p>
                <p className="text-xs text-white/45">Listeners</p>
              </div>
            </div>
          </div>

          {error && <div className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">{error}</div>}

          {loading ? (
            <div className="flex items-center justify-center px-6 py-16 text-white/60">
              <Loader2 className="mr-2 h-5 w-5 animate-spin" />
              Loading store...
            </div>
          ) : featuredReleases.length === 0 ? (
            <div className="mt-4 rounded-lg border border-dashed border-white/10 bg-white/[0.03] p-10 text-center text-white/50">
              <Disc3 className="mx-auto mb-4 h-10 w-10 text-white/25" />
              No releases are in the store yet.
            </div>
          ) : (
            <>
              <div className="mt-6">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="font-unbounded text-xl font-semibold">Featured Releases</h2>
                  <p className="text-sm text-white/40">{featuredReleases.length} showing</p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  {featuredReleases.map((release) => (
                    <ReleaseCard
                      key={release.id}
                      release={release}
                      playingTrackKey={playingTrackKey}
                      onOpen={openRelease}
                      onToggleTrack={toggleTrack}
                      saved={isReleaseSaved(library, release)}
                      onToggleSave={toggleReleaseInLibrary}
                    />
                  ))}
                </div>
              </div>

              <div className="mt-8 space-y-8">
                {visibleGroups.map((group) => (
                  <section key={group.key}>
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex min-w-0 items-center gap-2">
                          {group.artistRef ? (
                            <Link to={`/artist/${getArtistRef(group)}`} className="truncate font-unbounded text-xl font-semibold hover:text-[#9db8ff]">
                              {group.name}
                            </Link>
                          ) : (
                            <h2 className="truncate font-unbounded text-xl font-semibold">{group.name}</h2>
                          )}
                          {group.claimed && <Badge className="border-[#2f6df6]/30 bg-[#2f6df6]/15 text-[#9db8ff]">Claimed Artist</Badge>}
                          {group.verified && <VerifiedBadge />}
                        </div>
                        <p className="mt-1 text-sm text-white/45">{group.releases.length} releases | {Number(group.plays || 0).toLocaleString()} streams</p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        className={`shrink-0 rounded-full border-white/15 text-white hover:bg-white/10 ${isArtistFollowed(library, { id: group.artistRef || group.key, public_slug: group.artistRef, name: group.name }) ? 'bg-white text-black hover:bg-white/90' : 'bg-transparent'}`}
                        onClick={() => toggleArtistInLibrary({ id: group.artistRef || group.key, public_slug: group.artistRef, name: group.name })}
                      >
                        {isArtistFollowed(library, { id: group.artistRef || group.key, public_slug: group.artistRef, name: group.name }) ? <Check className="mr-2 h-4 w-4" /> : <UserPlus className="mr-2 h-4 w-4" />}
                        {isArtistFollowed(library, { id: group.artistRef || group.key, public_slug: group.artistRef, name: group.name }) ? 'Following' : 'Follow'}
                      </Button>
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                      {group.releases.map((release) => (
                        <ReleaseCard
                          key={release.id}
                          release={release}
                          playingTrackKey={playingTrackKey}
                          onOpen={openRelease}
                          onToggleTrack={toggleTrack}
                          saved={isReleaseSaved(library, release)}
                          onToggleSave={toggleReleaseInLibrary}
                        />
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            </>
          )}
        </section>

        <aside className="hidden min-h-[calc(100vh-96px)] rounded-lg border border-white/10 bg-[#121212] p-4 xl:block">
          {featuredReleases[0] ? (
            <div>
              <ReleaseArtwork release={featuredReleases[0]} className="aspect-square rounded-lg" />
              <div className="mt-4 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-unbounded text-xl font-semibold">{featuredReleases[0].title}</p>
                  <ArtistProfileLabel release={featuredReleases[0]} className="mt-1 max-w-full text-white/55" />
                </div>
                <button
                  type="button"
                  onClick={() => toggleReleaseInLibrary(featuredReleases[0])}
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition ${isReleaseSaved(library, featuredReleases[0]) ? 'bg-[#1ed760] text-black' : 'bg-white text-black hover:bg-white/80'}`}
                  aria-label={isReleaseSaved(library, featuredReleases[0]) ? 'Remove from your library' : 'Add to your library'}
                >
                  {isReleaseSaved(library, featuredReleases[0]) ? <Check className="h-5 w-5" /> : <Heart className="h-5 w-5" />}
                </button>
              </div>
              <div className="mt-5 rounded-lg border border-white/10 bg-black/25 p-4">
                <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
                  <UserRound className="h-4 w-4 text-white/55" />
                  About the artist
                </div>
                <Link
                  to={`/artist/${featuredReleases[0].artist_public_slug || featuredReleases[0].artist?.public_slug || featuredReleases[0].artist_id || featuredReleases[0].artist_name}`}
                  className="text-sm leading-6 text-white/70 hover:text-[#9db8ff]"
                >
                  {getReleaseDisplayArtistName(featuredReleases[0])}
                  {featuredReleases[0].claimed_status === 'claimed' ? ' is a claimed artist on The Record Base Store.' : ' releases are available on The Record Base Store.'}
                </Link>
              </div>
              <div className="mt-4 rounded-lg border border-white/10 bg-black/25 p-4">
                <p className="text-xs uppercase text-white/35">Monthly listeners</p>
                <p className="mt-1 text-2xl font-semibold">{Number(featuredReleases[0].monthly_listener_count || 0).toLocaleString()}</p>
              </div>
            </div>
          ) : (
            <div className="flex h-full items-center justify-center text-center text-white/40">
              <div>
                <Disc3 className="mx-auto mb-3 h-10 w-10 text-white/20" />
                <p>No release selected</p>
              </div>
            </div>
          )}
        </aside>
      </main>

      {nowPlaying?.track?.audio_url && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-black/95 px-4 py-3 backdrop-blur">
          <div className="mx-auto grid max-w-[1500px] gap-3 md:grid-cols-[minmax(0,1fr)_minmax(280px,640px)_minmax(0,1fr)] md:items-center">
            <div className="flex min-w-0 items-center gap-3">
              <ReleaseArtwork release={nowPlaying.release} className="h-12 w-12 shrink-0 rounded-md" />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{nowPlaying.track.title || 'Untitled song'}</p>
                <ArtistProfileLabel release={nowPlaying.release} track={nowPlaying.track} className="max-w-full text-xs text-white/45" />
              </div>
            </div>
            <audio key={nowPlaying.key} className="w-full" src={nowPlaying.track.audio_url} controls autoPlay />
            <div className="hidden justify-end md:flex">
              <Button variant="outline" className="border-white/10 text-white hover:bg-white/5" onClick={() => openRelease(nowPlaying.release)}>
                Open Release
              </Button>
            </div>
          </div>
        </div>
      )}

      <StoreReleaseDialog
        release={selectedRelease}
        playingTrackKey={playingTrackKey}
        onToggleTrack={toggleTrack}
        onClose={() => setSelectedRelease(null)}
      />
    </div>
  );
}
