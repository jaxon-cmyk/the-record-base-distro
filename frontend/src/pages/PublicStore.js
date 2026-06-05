import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Disc3, Loader2, Music2, Pause, Play, Search, Store, X } from 'lucide-react';
import { publicAPI } from '../lib/api';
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
                {release.artist_name || 'Unknown artist'} - {release.label_name || 'The Record Base'}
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
                  <p>Release date: <span className="text-white">{release.release_date || 'Not set'}</span></p>
                  <p className="mt-2">Streams: <span className="text-white">{Number(release.play_count || 0).toLocaleString()}</span></p>
                  <p className="mt-2">Monthly listeners: <span className="text-white">{Number(release.monthly_listener_count || 0).toLocaleString()}</span></p>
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
                          <p className="mt-1 text-xs text-white/45">{(track.artists || []).join(', ') || release.artist_name}</p>
                          {isPlaying && track.audio_url && (
                            <audio className="mt-3 w-full" src={track.audio_url} controls autoPlay />
                          )}
                        </div>
                        <Badge className="w-fit border-white/10 bg-white/[0.04] text-white/60">
                          {track.explicit ? 'Explicit' : 'Clean'}
                        </Badge>
                      </div>
                    );
                  })}
                  {tracks.length === 0 && (
                    <div className="px-4 py-10 text-center text-white/45">No playable tracks are available yet.</div>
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

export default function PublicStore() {
  const [data, setData] = useState({ summary: {}, releases: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [selectedRelease, setSelectedRelease] = useState(null);
  const [playingTrackKey, setPlayingTrackKey] = useState('');

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const { data: response } = await publicAPI.getStoreReleases();
        setData(response || { summary: {}, releases: [] });
      } catch (err) {
        console.error('Failed to load TRB Store:', err);
        setError(err.response?.data?.detail || 'Could not load the store right now.');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const releases = useMemo(() => {
    const query = search.trim().toLowerCase();
    const items = data.releases || [];
    if (!query) return items;
    return items.filter((release) => [
      release.title,
      release.artist_name,
      release.label_name,
    ].filter(Boolean).some((value) => String(value).toLowerCase().includes(query)));
  }, [data.releases, search]);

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
      setError('This track does not have playable audio yet.');
      return;
    }
    const key = `${release.id}:${track.id || track.track_number || track.title}`;
    setPlayingTrackKey((current) => (current === key ? '' : key));
    if (track.id) {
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

  return (
    <div className="min-h-screen bg-[#050505] text-white">
      <header className="border-b border-white/10 bg-black/90">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-4">
          <Link to="/" className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0070f3]">
              <Store className="h-5 w-5 text-white" />
            </div>
            <div>
              <p className="font-unbounded text-lg font-semibold">The Record Base Store</p>
              <p className="text-xs text-white/45">Music from TRB artists</p>
            </div>
          </Link>
          <Link to="/login">
            <Button variant="outline" className="border-white/10 text-white hover:bg-white/5">Artist Login</Button>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-5 py-8">
        <section className="mb-8 overflow-hidden rounded-[28px] border border-white/10 bg-[radial-gradient(circle_at_20%_10%,rgba(29,185,84,0.24),transparent_32%),linear-gradient(135deg,#111318,#050505_65%)] p-6 md:p-8">
          <Badge className="border-emerald-400/30 bg-emerald-400/10 text-emerald-200">therecordbase.com/store</Badge>
          <h1 className="mt-4 font-unbounded text-4xl font-bold md:text-5xl">The Record Base Store</h1>
          <p className="mt-4 max-w-3xl text-sm leading-6 text-white/65">
            Browse releases delivered through The Record Base. All store-synced releases appear here automatically.
          </p>
          <div className="mt-6 grid max-w-xl grid-cols-3 gap-3 text-center">
            <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
              <p className="text-2xl font-semibold">{data.summary?.total || 0}</p>
              <p className="text-xs text-white/45">Releases</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
              <p className="text-2xl font-semibold">{Number(data.summary?.plays || 0).toLocaleString()}</p>
              <p className="text-xs text-white/45">Streams</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
              <p className="text-2xl font-semibold">{Number(data.summary?.listeners || 0).toLocaleString()}</p>
              <p className="text-xs text-white/45">Listeners</p>
            </div>
          </div>
        </section>

        <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="font-unbounded text-2xl font-semibold">Releases</h2>
            <p className="mt-1 text-sm text-white/50">Listen, discover, and support TRB artists.</p>
          </div>
          <div className="relative w-full md:w-80">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search music..."
              className="h-11 w-full rounded-full border border-white/10 bg-white/[0.04] pl-10 pr-10 text-sm text-white outline-none transition focus:border-emerald-400/40"
            />
            {search && (
              <button type="button" onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-white/40 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {error && <div className="mb-6 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">{error}</div>}

        {loading ? (
          <div className="flex items-center justify-center px-6 py-16 text-white/60">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" />
            Loading store...
          </div>
        ) : releases.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.03] p-10 text-center text-white/50">
            <Disc3 className="mx-auto mb-4 h-10 w-10 text-white/25" />
            No releases are in the store yet.
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {releases.map((release) => {
              const artworkUrl = getArtworkUrl(release);
              return (
                <button
                  key={release.id}
                  type="button"
                  onClick={() => openRelease(release)}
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
                  </div>
                  <div className="p-4">
                    <div className="flex items-center gap-1">
                      <p className="truncate text-base font-semibold text-white">{release.title}</p>
                      {release.verified_by_trb && <VerifiedBadge />}
                    </div>
                    <p className="mt-1 truncate text-sm text-white/55">{release.artist_name}</p>
                    <p className="mt-3 text-xs text-white/35">{release.track_count || 0} tracks - {Number(release.play_count || 0).toLocaleString()} streams</p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </main>

      <StoreReleaseDialog
        release={selectedRelease}
        playingTrackKey={playingTrackKey}
        onToggleTrack={toggleTrack}
        onClose={() => setSelectedRelease(null)}
      />
    </div>
  );
}
