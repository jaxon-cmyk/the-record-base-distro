import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { publicAPI } from '../lib/api';
import { normalizeExternalUrl } from '../lib/utils';
import {
  STORE_LIBRARY_EVENT,
  isArtistFollowed,
  readStoreLibrary,
  toggleArtistFollowed,
} from '../lib/storeLibrary';
import SocialPostCard from '../components/SocialPostCard';
import VerifiedBadge from '../components/VerifiedBadge';
import { useDocumentMeta } from '../components/useDocumentMeta';
import {
  Clock, ExternalLink, Globe, Heart, Loader2, Mail, MapPin, MoreHorizontal, Music, Pause, Play, Radio, Search, Send, Sparkles, UserPlus,
} from 'lucide-react';
import { createBreadcrumbSchema, createProfileSchema } from '../lib/seo';

const ARTIST_PROFILE_LISTENER_STORAGE_KEY = 'trb-store-listener-id';

function getArtistProfileListenerId() {
  try {
    const existing = window.localStorage.getItem(ARTIST_PROFILE_LISTENER_STORAGE_KEY);
    if (existing) return existing;
    const created = `listener-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    window.localStorage.setItem(ARTIST_PROFILE_LISTENER_STORAGE_KEY, created);
    return created;
  } catch {
    return `listener-${Date.now()}`;
  }
}

function formatNumber(value) {
  return Number(value || 0).toLocaleString();
}

function getTrackKey(release, track, index) {
  return `${release?.id || release?.release_id || 'release'}:${track?.id || track?.track_number || index}`;
}

function getReleaseYear(releaseDate) {
  if (!releaseDate) return 'TBA';
  return String(releaseDate).slice(0, 4);
}

function getAlbumPath(release) {
  return `/album/${encodeURIComponent(release?.id || release?.release_id || '')}`;
}

function ArtistBadgeName({ artist, className = '' }) {
  return (
    <span className={`inline-flex min-w-0 items-center gap-1 ${className}`}>
      <span className="truncate">{artist?.name || 'Unknown Artist'}</span>
      {artist?.verified && <VerifiedBadge type={artist.verification_type || 'blue'} />}
    </span>
  );
}

export default function PublicArtistProfilePage() {
  const { artistRef } = useParams();
  const [artist, setArtist] = useState(null);
  const [loading, setLoading] = useState(true);
  const [signupEmail, setSignupEmail] = useState('');
  const [signupName, setSignupName] = useState('');
  const [signupLoading, setSignupLoading] = useState(false);
  const [signupMessage, setSignupMessage] = useState('');
  const [signupError, setSignupError] = useState('');
  const [playingTrackKey, setPlayingTrackKey] = useState('');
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
      try {
        const { data } = await publicAPI.getArtistProfile(artistRef);
        setArtist(data);
      } catch (err) {
        console.error('Failed to load artist profile:', err);
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [artistRef]);

  const socialLinks = useMemo(() => ([
    ['Website', normalizeExternalUrl('website', artist?.website), Globe],
    ['Instagram', normalizeExternalUrl('instagram', artist?.instagram), ExternalLink],
    ['TikTok', normalizeExternalUrl('tiktok', artist?.tiktok), ExternalLink],
    ['YouTube', normalizeExternalUrl('youtube', artist?.youtube), ExternalLink],
  ].filter(([, value]) => value)), [artist]);

  const releases = useMemo(() => (Array.isArray(artist?.releases) ? artist.releases : []), [artist]);
  const featuredOn = useMemo(() => (Array.isArray(artist?.featured_on) ? artist.featured_on : []), [artist]);
  const musicReleases = useMemo(() => [...releases, ...featuredOn], [releases, featuredOn]);
  const artistImage = artist?.profile_image_url || artist?.image_url || artist?.photo_url || artist?.featured_release?.artwork_url || releases[0]?.artwork_url || '';
  const heroImage = artist?.banner_image_url || artistImage || artist?.featured_release?.artwork_url || releases[0]?.artwork_url || '';
  const artistBio = artist?.bio || artist?.biography || artist?.about || artist?.notes || artist?.headline || `${artist?.name || 'This artist'} on The Record Base.`;
  const followingArtist = isArtistFollowed(library, artist || {});
  const popularTracks = useMemo(() => musicReleases.flatMap((release) => (
    Array.isArray(release.tracks) ? release.tracks.map((track, index) => ({
      ...track,
      release,
      index,
      key: getTrackKey(release, track, index),
      artwork_url: release.artwork_url,
      release_title: release.title,
      sort_count: Number(track.play_count || 0),
    })) : []
  ))
    .filter((track) => track.title)
    .sort((a, b) => b.sort_count - a.sort_count)
    .slice(0, 8), [musicReleases]);

  const currentTrack = useMemo(() => popularTracks.find((track) => track.key === playingTrackKey)
    || musicReleases.flatMap((release) => (release.tracks || []).map((track, index) => ({
      ...track,
      release,
      index,
      key: getTrackKey(release, track, index),
      artwork_url: release.artwork_url,
      release_title: release.title,
    }))).find((track) => track.key === playingTrackKey), [playingTrackKey, popularTracks, musicReleases]);

  useDocumentMeta({
    title: artist?.name ? `${artist.name} | Artist Profile | The Record Base` : 'Artist Profile | The Record Base',
    description: artist?.headline || artist?.notes || 'Independent artist profile powered by The Record Base.',
    canonicalPath: artist?.public_slug ? `/artist/${artist.public_slug}` : `/artist/${artistRef}`,
    noindex: !loading && !artist,
    image: heroImage || undefined,
    structuredData: artist ? [
      createBreadcrumbSchema([
        { name: 'Home', path: '/' },
        { name: 'Artist Profile', path: `/artist/${artist.public_slug || artistRef}` },
      ]),
      createProfileSchema({
        name: artist.name,
        description: artist.headline || artist.notes,
        path: `/artist/${artist.public_slug || artistRef}`,
        image: heroImage || undefined,
        sameAs: socialLinks.map(([, href]) => href),
      }),
    ] : undefined,
  });

  const handleSignup = async (event) => {
    event.preventDefault();
    setSignupError('');
    setSignupMessage('');
    if (!signupEmail.trim()) {
      setSignupError('Email is required.');
      return;
    }
    setSignupLoading(true);
    try {
      const { data } = await publicAPI.subscribeToArtist(artistRef, {
        email: signupEmail.trim(),
        name: signupName.trim() || null,
        source: 'public_profile',
      });
      setSignupMessage(data?.already_subscribed ? 'You are already on the list.' : 'You are on the list for future drops.');
      setSignupEmail('');
      setSignupName('');
      setArtist((current) => current ? { ...current, signup_count: (current.signup_count || 0) + (data?.already_subscribed ? 0 : 1) } : current);
    } catch (err) {
      setSignupError(err.response?.data?.detail || 'Unable to join the mailing list.');
    } finally {
      setSignupLoading(false);
    }
  };

  const toggleTrack = async (release, track, index) => {
    if (!track?.audio_url) return;
    const key = `${release.id}:${track.id || track.track_number || index}`;
    const shouldPlay = playingTrackKey !== key;
    setPlayingTrackKey(shouldPlay ? key : '');
    if (shouldPlay && track.id) {
      try {
        await publicAPI.recordStoreStreamEvent(track.id, {
          played_seconds: 30,
          completed: false,
          listener_id: getArtistProfileListenerId(),
        });
      } catch (err) {
        console.error('Failed to record artist profile stream:', err);
      }
    }
  };

  return (
    <div className="min-h-screen bg-black text-white">
      {loading ? (
        <div className="flex min-h-screen items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-[#1ed760]" />
        </div>
      ) : !artist ? (
        <div className="mx-auto flex min-h-screen max-w-xl items-center justify-center px-5">
          <div className="w-full rounded-lg border border-red-500/30 bg-red-500/10 p-6 text-red-200">
            Artist profile not found.
          </div>
        </div>
      ) : (
        <>
          <div className="grid min-h-screen gap-2 p-2 pb-28 lg:grid-cols-[290px_minmax(0,1fr)_320px]">
            <aside className="hidden overflow-hidden rounded-lg bg-[#121212] lg:block">
              <div className="flex items-center justify-between border-b border-white/5 px-5 py-5">
                <Link to="/store" className="flex items-center gap-3 font-unbounded text-lg">
                  <Music className="h-6 w-6" />
                  TRB Store
                </Link>
                <Button size="icon" variant="ghost" className="rounded-full text-gray-300 hover:bg-white/10">
                  <Search className="h-5 w-5" />
                </Button>
              </div>
              <div className="space-y-2 p-3">
                <div className="px-3 py-2 text-sm font-semibold text-gray-300">Artist Library</div>
                {releases.slice(0, 9).map((release) => (
                  <a
                    key={release.id || release.title}
                    href={`#release-${release.id || release.title}`}
                    className="flex items-center gap-3 rounded-md px-3 py-2 hover:bg-white/10"
                  >
                    {release.artwork_url ? (
                      <img src={release.artwork_url} alt="" className="h-12 w-12 rounded object-cover" />
                    ) : (
                      <div className="flex h-12 w-12 items-center justify-center rounded bg-white/10">
                        <Music className="h-5 w-5 text-gray-500" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-white">{release.title}</p>
                      <p className="truncate text-xs text-gray-400">{getReleaseYear(release.release_date)} • Release</p>
                    </div>
                  </a>
                ))}
              </div>
            </aside>

            <main className="min-w-0 overflow-hidden rounded-lg bg-[#121212]">
              <div className="sticky top-0 z-20 flex items-center justify-between bg-black/80 px-4 py-3 backdrop-blur">
                <Link to="/store" className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm font-semibold hover:bg-white/15">
                  <Music className="h-4 w-4" />
                  Store
                </Link>
                <div className="hidden min-w-0 max-w-md flex-1 items-center gap-3 rounded-full bg-[#242424] px-4 py-2 text-gray-400 sm:mx-6 sm:flex">
                  <Search className="h-5 w-5 shrink-0" />
                  <span className="truncate">Search releases, songs, and artists</span>
                </div>
                <Link to="/" className="rounded-full bg-white px-4 py-2 text-sm font-bold text-black hover:bg-gray-200">
                  The Record Base
                </Link>
              </div>

              <section className="relative min-h-[390px] overflow-hidden">
                {heroImage ? (
                  <img src={heroImage} alt="" className="absolute inset-0 h-full w-full object-cover" />
                ) : (
                  <div className="absolute inset-0 bg-[linear-gradient(135deg,_#233142,_#111,_#172554)]" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#121212] via-black/35 to-black/15" />
                <div className="relative flex min-h-[390px] flex-col justify-end px-5 pb-8 sm:px-8">
                  <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
                    {artist.verified && <VerifiedBadge type={artist.verification_type || 'blue'} />}
                    <span>{artist.claimed_artist ? 'Claimed artist' : 'Artist'}</span>
                  </div>
                  <h1 className="max-w-full break-words font-unbounded text-5xl leading-none sm:text-7xl lg:text-8xl">
                    {artist.name}
                  </h1>
                  <div className="mt-5 flex flex-wrap items-center gap-4 text-sm text-gray-100">
                    <span>{formatNumber(artist.monthly_listener_count)} monthly listeners</span>
                    <span>{formatNumber(artist.store_stream_count)} streams</span>
                    {artist.hometown && (
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="h-4 w-4" />
                        {artist.hometown}
                      </span>
                    )}
                  </div>
                </div>
              </section>

              <section className="bg-gradient-to-b from-white/10 to-[#121212] px-4 py-6 sm:px-8">
                <div className="mb-8 flex items-center gap-5">
                  <button
                    type="button"
                    onClick={() => {
                      const firstPlayable = popularTracks.find((track) => track.audio_url);
                      if (firstPlayable) toggleTrack(firstPlayable.release, firstPlayable, firstPlayable.index);
                    }}
                    disabled={!popularTracks.some((track) => track.audio_url)}
                    className="flex h-16 w-16 items-center justify-center rounded-full bg-[#1ed760] text-black shadow-lg transition hover:scale-105 disabled:cursor-not-allowed disabled:bg-white/20 disabled:text-white/40"
                    aria-label="Play artist"
                  >
                    <Play className="ml-1 h-7 w-7 fill-current" />
                  </button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setLibrary(toggleArtistFollowed(artist))}
                    className={`rounded-full border-white/30 text-white hover:bg-white/10 ${followingArtist ? 'bg-white/10' : 'bg-transparent'}`}
                  >
                    {followingArtist ? <Heart className="mr-2 h-4 w-4 fill-current text-[#1ed760]" /> : <UserPlus className="mr-2 h-4 w-4" />}
                    {followingArtist ? 'Following' : 'Follow'}
                  </Button>
                  <Button size="icon" variant="ghost" className="rounded-full text-gray-300 hover:bg-white/10">
                    <MoreHorizontal className="h-6 w-6" />
                  </Button>
                </div>

                <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_300px]">
                  <div className="min-w-0 space-y-10">
                    <section>
                      <h2 className="mb-4 font-unbounded text-2xl">Popular</h2>
                      {popularTracks.length ? (
                        <div className="space-y-1">
                          {popularTracks.map((track, index) => {
                            const isPlaying = playingTrackKey === track.key;
                            return (
                              <div
                                key={track.key}
                                className="grid w-full grid-cols-[28px_44px_minmax(0,1fr)_86px_34px] items-center gap-3 rounded-md px-3 py-2 text-left hover:bg-white/10 disabled:cursor-default disabled:opacity-70 sm:grid-cols-[34px_48px_minmax(0,1fr)_120px_40px]"
                              >
                                <button type="button" onClick={() => toggleTrack(track.release, track, track.index)} disabled={!track.audio_url} className="text-center text-sm text-gray-400 disabled:text-gray-600" aria-label={isPlaying ? 'Pause song' : 'Play song'}>
                                  {isPlaying ? <Pause className="mx-auto h-4 w-4 fill-current text-[#1ed760]" /> : index + 1}
                                </button>
                                {track.artwork_url ? (
                                  <img src={track.artwork_url} alt="" className="h-11 w-11 rounded object-cover" />
                                ) : (
                                  <div className="flex h-11 w-11 items-center justify-center rounded bg-white/10">
                                    <Music className="h-4 w-4 text-gray-500" />
                                  </div>
                                )}
                                <Link to={getAlbumPath(track.release)} className="min-w-0 hover:text-[#9db8ff]">
                                  <span className="block truncate font-medium text-white">{track.title}</span>
                                  <ArtistBadgeName artist={artist} className="text-sm text-gray-400" />
                                </Link>
                                <span className="hidden text-right text-sm text-gray-400 sm:block">{formatNumber(track.play_count)} streams</span>
                                <button type="button" onClick={() => toggleTrack(track.release, track, track.index)} disabled={!track.audio_url} className="flex justify-end text-gray-400 disabled:text-gray-600" aria-label={isPlaying ? 'Pause song' : 'Play song'}>
                                  {track.audio_url ? <Play className="h-4 w-4 fill-current" /> : <Clock className="h-4 w-4" />}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="rounded-lg border border-dashed border-white/10 p-8 text-center text-gray-400">
                          No playable songs are public yet.
                        </div>
                      )}
                    </section>

                    <section>
                      <h2 className="mb-4 font-unbounded text-2xl">Discography</h2>
                      {releases.length ? (
                        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                          {releases.map((release) => (
                            <div id={`release-${release.id || release.title}`} key={release.id || release.title} className="rounded-md bg-[#181818] p-4 hover:bg-[#282828]">
                              <Link to={getAlbumPath(release)} className="block">
                                {release.artwork_url ? (
                                  <img src={release.artwork_url} alt={release.title} className="mb-4 aspect-square w-full rounded object-cover shadow-lg" />
                                ) : (
                                  <div className="mb-4 flex aspect-square w-full items-center justify-center rounded bg-white/10">
                                    <Music className="h-10 w-10 text-gray-500" />
                                  </div>
                                )}
                                <h3 className="truncate font-semibold text-white hover:text-[#9db8ff]">{release.title}</h3>
                                <p className="mt-1 truncate text-sm text-gray-400">{getReleaseYear(release.release_date)} • {release.tracks?.length || 0} songs</p>
                              </Link>
                              <div className="mt-4 flex flex-wrap gap-2">
                                {release.smart_link_url && (
                                  <a href={release.smart_link_url} target="_blank" rel="noreferrer" className="rounded-full bg-white px-3 py-1.5 text-xs font-bold text-black hover:bg-gray-200">
                                    Smart Link
                                  </a>
                                )}
                                {release.external_pre_save_url && release.pre_save_url && (
                                  <a href={release.pre_save_url} target="_blank" rel="noreferrer" className="rounded-full border border-white/20 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/10">
                                    Pre-Save
                                  </a>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="rounded-lg border border-dashed border-white/10 p-8 text-center text-gray-400">
                          This artist does not have public releases yet.
                        </div>
                      )}
                    </section>

                    {featuredOn.length > 0 && (
                      <section>
                        <h2 className="mb-4 font-unbounded text-2xl">Featured on</h2>
                        <div className="space-y-2">
                          {featuredOn.map((release) => (
                            <Link key={release.id || release.title} to={getAlbumPath(release)} className="block rounded-md bg-[#181818] p-3 hover:bg-[#282828]">
                              <div className="flex items-center gap-3">
                                {release.artwork_url ? (
                                  <img src={release.artwork_url} alt="" className="h-14 w-14 rounded object-cover" />
                                ) : (
                                  <div className="flex h-14 w-14 items-center justify-center rounded bg-white/10">
                                    <Music className="h-5 w-5 text-gray-500" />
                                  </div>
                                )}
                                <div className="min-w-0 flex-1">
                                  <p className="truncate font-semibold text-white">{release.title}</p>
                                  <p className="truncate text-sm text-gray-400">{(release.tracks || []).map((track) => track.title).filter(Boolean).join(', ') || 'Featured track'}</p>
                                </div>
                                <span className="hidden text-sm text-gray-500 sm:block">{getReleaseYear(release.release_date)}</span>
                              </div>
                            </Link>
                          ))}
                        </div>
                      </section>
                    )}

                    {artist.social_posts?.length > 0 && (
                      <section>
                        <div className="mb-4 flex items-center gap-3">
                          <Radio className="h-5 w-5 text-[#1ed760]" />
                          <h2 className="font-unbounded text-2xl">Updates</h2>
                        </div>
                        <div className="space-y-4">
                          {artist.social_posts.map((post) => (
                            <SocialPostCard key={post.id} post={post} compact />
                          ))}
                        </div>
                      </section>
                    )}
                  </div>

                  <aside className="space-y-4">
                    <div className="rounded-lg bg-[#181818] p-5">
                      <h2 className="mb-4 font-unbounded text-xl">About the artist</h2>
                      {artistImage ? (
                        <img src={artistImage} alt={artist.name} className="mb-4 aspect-square w-28 rounded-full object-cover" />
                      ) : (
                        <div className="mb-4 flex h-28 w-28 items-center justify-center rounded-full bg-white/10">
                          <Music className="h-8 w-8 text-gray-500" />
                        </div>
                      )}
                      <p className="text-sm leading-6 text-gray-300">
                        {artistBio}
                      </p>
                      <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
                        <div className="rounded bg-black/30 p-3">
                          <p className="text-gray-500">Listeners</p>
                          <p className="font-semibold">{formatNumber(artist.monthly_listener_count)}</p>
                        </div>
                        <div className="rounded bg-black/30 p-3">
                          <p className="text-gray-500">Releases</p>
                          <p className="font-semibold">{formatNumber(releases.length)}</p>
                        </div>
                      </div>
                      <div className="mt-5 flex flex-wrap gap-2">
                        {socialLinks.map(([label, href, Icon]) => (
                          <a key={label} href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full border border-white/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/10">
                            <Icon className="h-3.5 w-3.5" />
                            {label}
                          </a>
                        ))}
                        {artist.press_kit_url && (
                          <a href={artist.press_kit_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full border border-white/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/10">
                            <Sparkles className="h-3.5 w-3.5" />
                            Press Kit
                          </a>
                        )}
                      </div>
                    </div>

                    <div className="rounded-lg bg-[#181818] p-5">
                      <div className="mb-4 flex items-center gap-3">
                        <Mail className="h-5 w-5 text-[#1ed760]" />
                        <h2 className="font-unbounded text-lg">Stay updated</h2>
                      </div>
                      <p className="mb-4 text-sm text-gray-400">{artist.mailing_list_intro || 'Get new releases and artist updates.'}</p>
                      <form onSubmit={handleSignup} className="space-y-3">
                        <Input value={signupName} onChange={(e) => setSignupName(e.target.value)} placeholder="First name" className="border-white/10 bg-[#242424] text-white" />
                        <Input value={signupEmail} onChange={(e) => setSignupEmail(e.target.value)} placeholder="Email address" className="border-white/10 bg-[#242424] text-white" />
                        {signupError && <p className="text-sm text-red-300">{signupError}</p>}
                        {signupMessage && <p className="text-sm text-emerald-300">{signupMessage}</p>}
                        <Button type="submit" disabled={signupLoading} className="w-full rounded-full bg-[#1ed760] font-bold text-black hover:bg-[#3be477]">
                          {signupLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                          Join list
                        </Button>
                      </form>
                    </div>
                  </aside>
                </div>
              </section>
            </main>

            <aside className="hidden min-h-[calc(100vh-16px)] overflow-y-auto rounded-lg bg-[#121212] p-5 xl:block">
              <h2 className="mb-4 font-unbounded text-lg">About the artist</h2>
              {artistImage ? (
                <img src={artistImage} alt={artist.name} className="mb-5 aspect-square w-full rounded-md object-cover" />
              ) : (
                <div className="mb-5 flex aspect-square w-full items-center justify-center rounded-md bg-white/10">
                  <Music className="h-10 w-10 text-gray-500" />
                </div>
              )}
              <div className="flex min-w-0 items-center gap-2">
                <h3 className="truncate font-unbounded text-2xl">{artist.name}</h3>
                {artist.verified && <VerifiedBadge type={artist.verification_type || 'blue'} />}
              </div>
              <p className="mt-4 text-sm leading-6 text-gray-300">{artistBio}</p>
              {artist.hometown && (
                <p className="mt-4 inline-flex items-center gap-2 text-sm text-gray-400">
                  <MapPin className="h-4 w-4 text-[#1ed760]" />
                  {artist.hometown}
                </p>
              )}
              <div className="mt-6 rounded-lg bg-[#1f1f1f] p-4">
                <h4 className="mb-3 font-semibold">Artist stats</h4>
                <div className="space-y-3 text-sm text-gray-300">
                  <div className="flex justify-between gap-4"><span>Monthly listeners</span><span className="text-white">{formatNumber(artist.monthly_listener_count)}</span></div>
                  <div className="flex justify-between gap-4"><span>Streams</span><span className="text-white">{formatNumber(artist.store_stream_count)}</span></div>
                  <div className="flex justify-between gap-4"><span>Fans listed</span><span className="text-white">{formatNumber(artist.signup_count)}</span></div>
                </div>
              </div>
              <div className="mt-4 rounded-lg bg-[#1f1f1f] p-4">
                <h4 className="mb-3 font-semibold">Links</h4>
                <div className="flex flex-wrap gap-2">
                  {socialLinks.map(([label, href, Icon]) => (
                    <a key={label} href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full border border-white/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/10">
                      <Icon className="h-3.5 w-3.5" />
                      {label}
                    </a>
                  ))}
                  {artist.press_kit_url && (
                    <a href={artist.press_kit_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full border border-white/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/10">
                      <Sparkles className="h-3.5 w-3.5" />
                      Press Kit
                    </a>
                  )}
                  {!socialLinks.length && !artist.press_kit_url && (
                    <p className="text-sm text-gray-500">No public links yet.</p>
                  )}
                </div>
              </div>
            </aside>
          </div>

          {currentTrack?.audio_url && (
            <div className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-black px-4 py-3">
              <div className="mx-auto grid max-w-7xl items-center gap-4 md:grid-cols-[minmax(0,260px)_minmax(0,1fr)_160px]">
                <div className="flex min-w-0 items-center gap-3">
                  {currentTrack.artwork_url ? (
                    <img src={currentTrack.artwork_url} alt="" className="h-14 w-14 rounded object-cover" />
                  ) : (
                    <div className="flex h-14 w-14 items-center justify-center rounded bg-white/10">
                      <Music className="h-5 w-5 text-gray-500" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="truncate font-medium">{currentTrack.title}</p>
                    <ArtistBadgeName artist={artist} className="text-sm text-gray-400" />
                  </div>
                  <Heart className="hidden h-4 w-4 text-gray-400 sm:block" />
                </div>
                <audio className="w-full" src={currentTrack.audio_url} controls autoPlay />
                <div className="hidden justify-end text-sm text-gray-400 md:flex">{formatNumber(currentTrack.play_count)} streams</div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
