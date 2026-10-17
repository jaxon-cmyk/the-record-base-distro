import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Clock, Disc3, Home, Library, Loader2, MoreHorizontal, Music2, Pause, Play, Search } from 'lucide-react';
import { publicAPI } from '../lib/api';
import { Button } from '../components/ui/button';
import VerifiedBadge from '../components/VerifiedBadge';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { createBreadcrumbSchema, createMusicReleaseSchema } from '../lib/seo';
import {
  Dialog,
  DialogContent,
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

function formatNumber(value) {
  return Number(value || 0).toLocaleString();
}

function releaseYear(releaseDate) {
  return releaseDate ? String(releaseDate).slice(0, 4) : 'TBA';
}

function getTrackArtists(track, fallback) {
  if (Array.isArray(track?.artists) && track.artists.length) return track.artists.join(', ');
  return fallback || 'Unknown Artist';
}

function normalizeArtistName(value) {
  return String(value || '').trim().toLowerCase();
}

function getReleaseDisplayArtistName(release, tracks) {
  const trackArtistNames = (tracks || [])
    .map((track) => getTrackArtists(track, '').trim())
    .filter(Boolean);
  const uniqueTrackArtists = Array.from(new Set(trackArtistNames.map((name) => normalizeArtistName(name))))
    .map((normalized) => trackArtistNames.find((name) => normalizeArtistName(name) === normalized))
    .filter(Boolean);
  if (uniqueTrackArtists.length === 1) return uniqueTrackArtists[0];
  return release?.artist_name || 'Unknown Artist';
}

function releaseProfileMatchesArtist(release, artistName) {
  const display = normalizeArtistName(artistName);
  if (!display) return false;
  return [release?.artist_name, release?.artist?.name]
    .map(normalizeArtistName)
    .filter(Boolean)
    .includes(display);
}

function getTrackKey(release, track, index) {
  return `${release?.id || release?.release_id}:${track?.id || track?.track_number || index}`;
}

function normalizeList(value) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item || '').trim()).filter(Boolean);
}

function roleMatches(role, patterns) {
  const normalized = String(role || '').trim().toLowerCase();
  return patterns.some((pattern) => normalized.includes(pattern));
}

function groupCredits(track, release) {
  const credits = Array.isArray(track?.credits) ? track.credits : [];
  const producers = normalizeList(track?.producers);
  const songwriters = normalizeList(track?.songwriter_names);
  const primary = Array.isArray(track?.primary_artists) && track.primary_artists.length
    ? track.primary_artists
    : getTrackArtists(track, release?.artist_name).split(',').map((name) => name.trim()).filter(Boolean);
  const featured = Array.isArray(track?.featured_artists) ? track.featured_artists : [];
  const groups = {
    performers: [],
    composition: [],
    production: [],
    other: [],
  };

  const add = (group, name, role) => {
    const cleanedName = String(name || '').trim();
    const cleanedRole = String(role || '').trim();
    if (!cleanedName) return;
    const exists = groups[group].some((item) => item.name === cleanedName && item.role === cleanedRole);
    if (!exists) groups[group].push({ name: cleanedName, role: cleanedRole });
  };

  primary.forEach((name) => add('performers', name, 'Primary Artist'));
  featured.forEach((name) => add('performers', name, 'Featured Artist'));
  songwriters.forEach((name) => add('composition', name, 'Songwriter'));
  producers.forEach((name) => add('production', name, 'Producer'));

  credits.forEach((credit) => {
    const name = credit?.name;
    const role = credit?.role || 'Credit';
    if (roleMatches(role, ['composer', 'lyricist', 'writer', 'songwriter'])) {
      add('composition', name, role);
    } else if (roleMatches(role, ['producer', 'mixer', 'master', 'engineer', 'recording', 'arranger'])) {
      add('production', name, role);
    } else if (roleMatches(role, ['vocal', 'instrument', 'perform', 'artist'])) {
      add('performers', name, role);
    } else {
      add('other', name, role);
    }
  });

  return groups;
}

function CreditSection({ title, items }) {
  if (!items.length) return null;
  return (
    <section>
      <h3 className="mb-4 font-unbounded text-xl">{title}</h3>
      <div className="space-y-4">
        {items.map((item) => (
          <div key={`${title}-${item.name}-${item.role}`}>
            <p className="text-lg text-white">{item.name}</p>
            <p className="text-gray-400">{item.role}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function CreditsDialog({ track, release, onClose }) {
  const groups = groupCredits(track, release);

  return (
    <Dialog open={Boolean(track)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[78vh] max-w-2xl overflow-y-auto border-white/10 bg-[#121212] text-white">
        {track && (
          <>
            <DialogHeader>
              <DialogTitle className="font-unbounded text-3xl">Credits</DialogTitle>
              <p className="text-lg font-semibold text-white">{track.title || release?.title}</p>
            </DialogHeader>
            <div className="space-y-8 border-t border-white/10 pt-6">
              <CreditSection title="Performers" items={groups.performers} />
              <CreditSection title="Composition & Lyrics" items={groups.composition} />
              <CreditSection title="Production & Engineering" items={groups.production} />
              <CreditSection title="Additional Credits" items={groups.other} />
              <section>
                <h3 className="mb-4 font-unbounded text-xl">Recording</h3>
                <div>
                  <p className="text-lg text-white">{release?.label_name || 'The Record Base'}</p>
                  <p className="text-gray-400">Label</p>
                </div>
              </section>
              <section>
                <h3 className="mb-4 font-unbounded text-xl">Source</h3>
                <div>
                  <p className="text-lg text-white">{track.isrc || release?.isrc || 'Not listed'}</p>
                  <p className="text-gray-400">ISRC</p>
                </div>
              </section>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function PublicAlbumPage() {
  const { releaseId } = useParams();
  const [release, setRelease] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [playingTrackKey, setPlayingTrackKey] = useState('');
  const [selectedCreditsTrack, setSelectedCreditsTrack] = useState(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const { data } = await publicAPI.getStoreRelease(releaseId);
        if (active) setRelease(data);
      } catch (err) {
        if (active) setError(err.response?.data?.detail || 'Album not found.');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [releaseId]);

  const tracks = useMemo(() => (Array.isArray(release?.tracks) ? release.tracks : []), [release]);
  const currentTrack = useMemo(() => tracks.map((track, index) => ({ ...track, key: getTrackKey(release, track, index) })).find((track) => track.key === playingTrackKey), [playingTrackKey, release, tracks]);
  const displayArtistName = useMemo(() => getReleaseDisplayArtistName(release, tracks), [release, tracks]);
  const releaseProfileMatchesDisplay = releaseProfileMatchesArtist(release, displayArtistName);
  const artistSlug = releaseProfileMatchesDisplay ? (release?.artist_public_slug || release?.artist?.public_slug || release?.artist_id || release?.artist_name) : '';
  const artistImage = releaseProfileMatchesDisplay ? (release?.artist?.profile_image_url || release?.artist?.image_url || release?.artwork_url || '') : (release?.artwork_url || '');
  const releaseType = tracks.length > 1 ? 'Album' : 'Single';

  useDocumentMeta({
    title: release?.title ? `${release.title} by ${displayArtistName} | The Record Base` : 'Release | The Record Base',
    description: release?.title ? `Listen to ${release.title}, a ${releaseType.toLowerCase()} by ${displayArtistName}, on The Record Base.` : 'Listen to music releases on The Record Base.',
    canonicalPath: `/album/${releaseId}`,
    noindex: !loading && Boolean(error),
    image: release?.artwork_url || undefined,
    imageAlt: release?.title ? `${release.title} by ${displayArtistName}` : 'The Record Base',
    ogType: 'music.album',
    structuredData: release ? [
      createBreadcrumbSchema([
        { name: 'Home', path: '/' },
        { name: displayArtistName, path: artistSlug ? `/artist/${artistSlug}` : `/store` },
        { name: release.title, path: `/album/${releaseId}` },
      ]),
      createMusicReleaseSchema({
        title: release.title,
        artist: displayArtistName,
        path: `/album/${releaseId}`,
        image: release.artwork_url,
        releaseDate: release.release_date,
        type: releaseType === 'Album' ? 'MusicAlbum' : 'MusicRecording',
      }),
    ] : undefined,
  });

  const toggleTrack = async (track, index) => {
    if (!track?.audio_url) return;
    const key = getTrackKey(release, track, index);
    const shouldPlay = playingTrackKey !== key;
    setPlayingTrackKey(shouldPlay ? key : '');
    if (shouldPlay && track.id) {
      try {
        await publicAPI.recordStoreStreamEvent(track.id, {
          played_seconds: 30,
          completed: false,
          listener_id: getListenerId(),
        });
      } catch (err) {
        console.error('Failed to record album stream:', err);
      }
    }
  };

  return (
    <div className="min-h-screen bg-black text-white">
      {loading ? (
        <div className="flex min-h-screen items-center justify-center text-gray-300">
          <Loader2 className="mr-2 h-6 w-6 animate-spin text-[#1ed760]" />
          Loading album...
        </div>
      ) : error ? (
        <div className="mx-auto flex min-h-screen max-w-xl items-center justify-center px-5">
          <div className="w-full rounded-lg border border-red-500/30 bg-red-500/10 p-6 text-red-200">{error}</div>
        </div>
      ) : (
        <>
          <div className="grid min-h-screen gap-2 p-2 pb-28 lg:grid-cols-[290px_minmax(0,1fr)_320px]">
            <aside className="hidden rounded-lg bg-[#121212] p-4 lg:block">
              <Link to="/store" className="mb-5 flex items-center gap-3 font-unbounded text-lg">
                <Music2 className="h-6 w-6" />
                TRB Store
              </Link>
              <div className="rounded-lg bg-black/25 p-3">
                <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-300">
                  <Library className="h-4 w-4" />
                  Release tracks
                </div>
                <div className="space-y-1">
                  {tracks.map((track, index) => (
                    <button key={track.id || index} type="button" onClick={() => toggleTrack(track, index)} className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left hover:bg-white/10">
                      <span className="w-5 text-center text-sm text-gray-500">{index + 1}</span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm text-white">{track.title || `Track ${index + 1}`}</span>
                        <span className="block truncate text-xs text-gray-500">{getTrackArtists(track, displayArtistName)}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </aside>

            <main className="min-w-0 overflow-hidden rounded-lg bg-[#121212]">
              <header className="sticky top-0 z-20 flex items-center gap-3 bg-black/80 px-4 py-3 backdrop-blur">
                <Link to="/store" className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 hover:bg-white/15">
                  <Home className="h-5 w-5" />
                </Link>
                <div className="hidden min-w-0 max-w-md flex-1 items-center gap-3 rounded-full bg-[#242424] px-4 py-2 text-gray-400 sm:flex">
                  <Search className="h-5 w-5 shrink-0" />
                  <span className="truncate">Search releases, songs, and artists</span>
                </div>
              </header>

              <section className="bg-gradient-to-b from-[#71809d] to-[#1b1b1b] px-5 pb-8 pt-16 sm:px-8">
                <div className="grid gap-6 md:grid-cols-[230px_minmax(0,1fr)] md:items-end">
                  {release.artwork_url ? (
                    <img src={release.artwork_url} alt={release.title} className="aspect-square w-56 max-w-full rounded object-cover shadow-2xl" />
                  ) : (
                    <div className="flex aspect-square w-56 max-w-full items-center justify-center rounded bg-white/10 shadow-2xl">
                      <Disc3 className="h-16 w-16 text-white/30" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{releaseType}</p>
                    <h1 className="mt-3 break-words font-unbounded text-5xl leading-none sm:text-7xl lg:text-8xl">{release.title}</h1>
                    <div className="mt-5 flex flex-wrap items-center gap-2 text-sm text-gray-100">
                      {artistSlug ? (
                        <Link to={`/artist/${encodeURIComponent(artistSlug)}`} className="font-semibold hover:underline">
                          {displayArtistName}
                        </Link>
                      ) : (
                        <span className="font-semibold">{displayArtistName}</span>
                      )}
                      {releaseProfileMatchesDisplay && release.verified_by_trb && <VerifiedBadge />}
                      <span>•</span>
                      <span>{releaseYear(release.release_date)}</span>
                      <span>•</span>
                      <span>{tracks.length} {tracks.length === 1 ? 'song' : 'songs'}</span>
                    </div>
                  </div>
                </div>
              </section>

              <section className="bg-gradient-to-b from-white/10 to-[#121212] px-5 py-6 sm:px-8">
                <div className="mb-8 flex items-center gap-5">
                  <button
                    type="button"
                    onClick={() => {
                      const index = tracks.findIndex((track) => track.audio_url);
                      if (index >= 0) toggleTrack(tracks[index], index);
                    }}
                    disabled={!tracks.some((track) => track.audio_url)}
                    className="flex h-16 w-16 items-center justify-center rounded-full bg-[#1ed760] text-black shadow-lg transition hover:scale-105 disabled:bg-white/20 disabled:text-white/40"
                    aria-label="Play album"
                  >
                    <Play className="ml-1 h-7 w-7 fill-current" />
                  </button>
                  <Button size="icon" variant="ghost" className="rounded-full text-gray-300 hover:bg-white/10">
                    <MoreHorizontal className="h-6 w-6" />
                  </Button>
                </div>

                <div className="grid grid-cols-[36px_minmax(0,1fr)_110px_48px] border-b border-white/10 px-3 pb-3 text-sm text-gray-400">
                  <span>#</span>
                  <span>Title</span>
                  <span className="text-right">Streams</span>
                  <Clock className="ml-auto h-4 w-4" />
                </div>
                <div className="mt-2 space-y-1">
                  {tracks.map((track, index) => {
                    const key = getTrackKey(release, track, index);
                    const isPlaying = playingTrackKey === key;
                    return (
                      <div key={key} className="grid grid-cols-[36px_minmax(0,1fr)_110px_48px] items-center gap-3 rounded-md px-3 py-2 hover:bg-white/10">
                        <button type="button" onClick={() => toggleTrack(track, index)} disabled={!track.audio_url} className="flex h-8 w-8 items-center justify-center text-gray-300 disabled:text-gray-600" aria-label={isPlaying ? 'Pause song' : 'Play song'}>
                          {isPlaying ? <Pause className="h-4 w-4 fill-current text-[#1ed760]" /> : <Play className="h-4 w-4 fill-current" />}
                        </button>
                        <button type="button" onClick={() => setSelectedCreditsTrack(track)} className="min-w-0 text-left">
                          <span className="block truncate font-medium text-white">{track.title || `Track ${index + 1}`}</span>
                          <span className="block truncate text-sm text-gray-400">{getTrackArtists(track, displayArtistName)}</span>
                        </button>
                        <span className="text-right text-sm text-gray-400">{formatNumber(track.play_count)} streams</span>
                        <button type="button" onClick={() => setSelectedCreditsTrack(track)} className="ml-auto flex h-8 w-8 items-center justify-center rounded-full text-gray-400 hover:bg-white/10 hover:text-white" aria-label="View credits">
                          <MoreHorizontal className="h-5 w-5" />
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-10 text-sm text-gray-400">
                  <p>{release.release_date || 'Release date TBA'}</p>
                  <p className="mt-2">© {releaseYear(release.release_date)} {release.label_name || 'The Record Base'}</p>
                  <p>℗ {releaseYear(release.release_date)} {release.label_name || 'The Record Base'}</p>
                </div>
              </section>
            </main>

            <aside className="hidden overflow-y-auto rounded-lg bg-[#121212] p-5 xl:block">
              <h2 className="mb-4 font-unbounded text-lg">{currentTrack?.title || release.title}</h2>
              {(currentTrack?.artwork_url || release.artwork_url) ? (
                <img src={currentTrack?.artwork_url || release.artwork_url} alt="" className="mb-5 aspect-square w-full rounded-md object-cover" />
              ) : (
                <div className="mb-5 flex aspect-square w-full items-center justify-center rounded-md bg-white/10">
                  <Disc3 className="h-10 w-10 text-gray-500" />
                </div>
              )}
              <h3 className="font-unbounded text-2xl">{currentTrack?.title || release.title}</h3>
              <p className="mt-1 text-gray-400">{currentTrack ? getTrackArtists(currentTrack, displayArtistName) : displayArtistName}</p>
              <div className="mt-6 rounded-lg bg-[#1f1f1f] p-4">
                <h4 className="mb-3 font-semibold">About the artist</h4>
                {artistImage && <img src={artistImage} alt="" className="mb-3 h-20 w-20 rounded-full object-cover" />}
                <p className="text-sm leading-6 text-gray-300">
                  {releaseProfileMatchesDisplay && release.artist?.bio ? release.artist.bio : `${displayArtistName || 'This artist'} on The Record Base.`}
                </p>
              </div>
              <div className="mt-4 rounded-lg bg-[#1f1f1f] p-4 text-sm text-gray-300">
                <div className="flex justify-between gap-4"><span>Streams</span><span className="text-white">{formatNumber(release.play_count)}</span></div>
                <div className="mt-3 flex justify-between gap-4"><span>Listeners</span><span className="text-white">{formatNumber(release.monthly_listener_count)}</span></div>
              </div>
            </aside>
          </div>

          {currentTrack?.audio_url && (
            <div className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-black px-4 py-3">
              <div className="mx-auto grid max-w-7xl items-center gap-4 md:grid-cols-[minmax(0,260px)_minmax(0,1fr)_160px]">
                <div className="flex min-w-0 items-center gap-3">
                  {release.artwork_url ? <img src={release.artwork_url} alt="" className="h-14 w-14 rounded object-cover" /> : <div className="h-14 w-14 rounded bg-white/10" />}
                  <div className="min-w-0">
                    <p className="truncate font-medium">{currentTrack.title}</p>
                    <p className="truncate text-sm text-gray-400">{getTrackArtists(currentTrack, displayArtistName)}</p>
                  </div>
                </div>
                <audio className="w-full" src={currentTrack.audio_url} controls autoPlay />
              </div>
            </div>
          )}

          <CreditsDialog track={selectedCreditsTrack} release={release} onClose={() => setSelectedCreditsTrack(null)} />
        </>
      )}
    </div>
  );
}
