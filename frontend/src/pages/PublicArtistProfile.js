import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { publicAPI } from '../lib/api';
import { normalizeExternalUrl } from '../lib/utils';
import TrackList from '../components/TrackList';
import SocialPostCard from '../components/SocialPostCard';
import VerifiedBadge from '../components/VerifiedBadge';
import { useDocumentMeta } from '../components/useDocumentMeta';
import {
  ExternalLink, Globe, Loader2, Mail, MapPin, Music, Pause, Play, Radio, Send, Sparkles,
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

  useDocumentMeta({
    title: artist?.name ? `${artist.name} | Artist Profile | The Record Base` : 'Artist Profile | The Record Base',
    description: artist?.headline || artist?.notes || 'Independent artist profile powered by The Record Base.',
    canonicalPath: artist?.public_slug ? `/artist/${artist.public_slug}` : `/artist/${artistRef}`,
    noindex: !loading && !artist,
    image: artist?.featured_release?.artwork_url || undefined,
    structuredData: artist ? [
      createBreadcrumbSchema([
        { name: 'Home', path: '/' },
        { name: 'Artist Profile', path: `/artist/${artist.public_slug || artistRef}` },
      ]),
      createProfileSchema({
        name: artist.name,
        description: artist.headline || artist.notes,
        path: `/artist/${artist.public_slug || artistRef}`,
        image: artist.featured_release?.artwork_url || undefined,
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
    <div className="min-h-screen bg-[#0a0a0a] text-white">
      <section className="relative overflow-hidden border-b border-white/10 bg-[radial-gradient(circle_at_top_left,_rgba(0,112,243,0.24),_transparent_34%),linear-gradient(180deg,_#0f172a_0%,_#0a0a0a_48%,_#050505_100%)]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20">
          {loading ? (
            <div className="flex items-center justify-center py-24">
              <Loader2 className="w-8 h-8 animate-spin text-[#66a8ff]" />
            </div>
          ) : !artist ? (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-6 text-red-300">
              Artist profile not found.
            </div>
          ) : (
            <>
              <Link to="/" className="inline-flex items-center gap-2 mb-8">
                <div className="w-8 h-8 rounded bg-[#0070f3] flex items-center justify-center">
                  <Music className="w-5 h-5 text-white" />
                </div>
                <span className="font-unbounded text-white">The Record Base</span>
              </Link>

              <div className="grid lg:grid-cols-[1.08fr_0.92fr] gap-10 items-start">
                <div>
                  <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff] mb-4">Artist Profile</p>
                  <div className="mb-4 flex flex-wrap items-center gap-3">
                    <h1 className="font-unbounded text-4xl sm:text-5xl">{artist.name}</h1>
                    {artist.verified && <VerifiedBadge className="mt-1" />}
                    {artist.claimed_artist && (
                      <span className="mt-1 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-emerald-200">
                        Claimed Artist
                      </span>
                    )}
                  </div>
                  <p className="text-xl text-gray-200 max-w-2xl mb-4">
                    {artist.headline || artist.notes || 'Independent artist profile powered by The Record Base.'}
                  </p>
                  <div className="flex flex-wrap gap-4 text-sm text-gray-300 mb-6">
                    {artist.hometown && (
                      <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5">
                        <MapPin className="w-4 h-4 text-[#66a8ff]" />
                        {artist.hometown}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5">
                      <Mail className="w-4 h-4 text-[#66a8ff]" />
                      {artist.signup_count || 0} fans on the list
                    </span>
                  </div>
                  {artist.notes && (
                    <p className="text-base text-gray-300 max-w-2xl mb-6">{artist.notes}</p>
                  )}
                  <div className="flex flex-wrap gap-3 mb-8">
                    {(artist.tags || []).map((tag) => (
                      <span key={tag} className="px-3 py-1 rounded-full border border-white/10 bg-white/5 text-sm text-gray-200">{tag}</span>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-3">
                    {socialLinks.map(([label, href, Icon]) => (
                      <a key={label} href={href} target="_blank" rel="noreferrer">
                        <Button variant="outline" className="border-white/10 text-white hover:bg-white/5">
                          <Icon className="w-4 h-4 mr-2" />
                          {label}
                        </Button>
                      </a>
                    ))}
                    {artist.press_kit_url && (
                      <a href={artist.press_kit_url} target="_blank" rel="noreferrer">
                        <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white">
                          <Sparkles className="w-4 h-4 mr-2" />
                          Press Kit
                        </Button>
                      </a>
                    )}
                  </div>
                </div>

                <div className="space-y-5">
                  <div className="rounded-3xl border border-white/10 bg-white/5 p-6">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="rounded-xl border border-white/10 bg-black/20 p-4">
                        <p className="text-xs text-gray-500 mb-2">Public Releases</p>
                        <p className="font-unbounded text-3xl">{artist.releases?.length || 0}</p>
                      </div>
                      <div className="rounded-xl border border-white/10 bg-black/20 p-4">
                        <p className="text-xs text-gray-500 mb-2">Profile Status</p>
                        <p className="text-lg capitalize text-[#66a8ff]">{(artist.status || 'active').replace(/_/g, ' ')}</p>
                      </div>
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-4">
                      <div className="rounded-xl border border-white/10 bg-black/20 p-4">
                        <p className="text-xs text-gray-500 mb-2">Claim Status</p>
                        <p className="text-lg capitalize text-emerald-200">{artist.claimed_artist ? 'Claimed Artist' : 'Unclaimed'}</p>
                      </div>
                      <div className="rounded-xl border border-white/10 bg-black/20 p-4">
                        <p className="text-xs text-gray-500 mb-2">TRB Store Listeners</p>
                        <p className="font-unbounded text-2xl">{Number(artist.monthly_listener_count || 0).toLocaleString()}</p>
                      </div>
                    </div>
                    <div className="mt-4 rounded-xl border border-white/10 bg-black/20 p-4">
                      <p className="text-xs text-gray-500 mb-2">TRB Store Streams</p>
                      <p className="font-unbounded text-2xl">{Number(artist.store_stream_count || 0).toLocaleString()}</p>
                    </div>
                    <div className="mt-5 rounded-xl border border-white/10 bg-black/20 p-4 text-sm text-gray-300">
                      Share this page to route fans, managers, and press to one place with music, links, and contact capture.
                    </div>
                  </div>

                  <div className="rounded-3xl border border-white/10 bg-surface p-6">
                    <div className="flex items-center gap-3 mb-4">
                      <div className="w-10 h-10 rounded-lg bg-[#0070f3]/15 flex items-center justify-center">
                        <Mail className="w-5 h-5 text-[#66a8ff]" />
                      </div>
                      <div>
                        <h2 className="font-unbounded text-lg text-white">Join The Mailing List</h2>
                        <p className="text-sm text-gray-400">{artist.mailing_list_intro || 'Get new music, release dates, and artist updates first.'}</p>
                      </div>
                    </div>
                    <form onSubmit={handleSignup} className="space-y-3">
                      <Input value={signupName} onChange={(e) => setSignupName(e.target.value)} placeholder="First name (optional)" className="bg-surface-elevated border-white/10 text-white" />
                      <Input value={signupEmail} onChange={(e) => setSignupEmail(e.target.value)} placeholder="Email address" className="bg-surface-elevated border-white/10 text-white" />
                      {signupError && <p className="text-sm text-red-300">{signupError}</p>}
                      {signupMessage && <p className="text-sm text-emerald-300">{signupMessage}</p>}
                      <Button type="submit" disabled={signupLoading} className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white">
                        {signupLoading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Send className="w-4 h-4 mr-2" />}
                        Stay Updated
                      </Button>
                    </form>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </section>

      {!loading && artist && (
        <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
          {artist.featured_release && (
            <div className="rounded-3xl border border-white/10 bg-surface p-6">
              <div className="flex items-center gap-3 mb-5">
                <Sparkles className="w-5 h-5 text-[#66a8ff]" />
                <h2 className="font-unbounded text-2xl">Featured Release</h2>
              </div>
              <div className="grid md:grid-cols-[160px_minmax(0,1fr)] gap-5 items-center">
                {artist.featured_release.artwork_url ? (
                  <img src={artist.featured_release.artwork_url} alt={artist.featured_release.title} className="w-40 h-40 object-cover rounded-2xl" />
                ) : (
                  <div className="w-40 h-40 rounded-2xl bg-surface-elevated flex items-center justify-center">
                    <Music className="w-10 h-10 text-gray-500" />
                  </div>
                )}
                <div>
                  <p className="text-sm uppercase tracking-[0.2em] text-gray-500 mb-2">Latest focus</p>
                  <h3 className="font-unbounded text-2xl text-white mb-2">{artist.featured_release.title}</h3>
                  <p className="text-gray-400 mb-4">{artist.featured_release.release_date || 'Release date TBA'}</p>
                  {artist.featured_release.tracks?.length > 0 && (
                    <div className="mb-4 max-w-xl">
                      <TrackList tracks={artist.featured_release.tracks} title="Songs on this release" />
                    </div>
                  )}
                  <div className="flex flex-wrap gap-3">
                    {artist.featured_release.smart_link_url && (
                      <a href={artist.featured_release.smart_link_url} target="_blank" rel="noreferrer">
                        <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white">Open Smart Link</Button>
                      </a>
                    )}
                    {artist.featured_release.pre_save_url && (
                      <a href={artist.featured_release.pre_save_url} target="_blank" rel="noreferrer">
                        <Button variant="outline" className="border-white/10 text-white hover:bg-white/5">Pre-Save</Button>
                      </a>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {artist.social_posts?.length > 0 && (
            <div>
              <div className="flex items-center gap-3 mb-6">
                <Radio className="w-5 h-5 text-[#66a8ff]" />
                <h2 className="font-unbounded text-2xl">Updates</h2>
              </div>
              <div className="space-y-4">
                {artist.social_posts.map((post) => (
                  <SocialPostCard key={post.id} post={post} compact />
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center gap-3 mb-6">
            <Radio className="w-5 h-5 text-[#66a8ff]" />
            <h2 className="font-unbounded text-2xl">Releases</h2>
          </div>
          {artist.releases?.length ? (
            <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-5">
              {artist.releases.map((release) => (
                <div key={release.id} className="rounded-2xl border border-white/10 bg-surface p-5">
                  {release.artwork_url ? (
                    <img src={release.artwork_url} alt={release.title} className="w-full aspect-square object-cover rounded-xl mb-4" />
                  ) : (
                    <div className="w-full aspect-square rounded-xl bg-surface-elevated flex items-center justify-center mb-4">
                      <Music className="w-10 h-10 text-gray-500" />
                    </div>
                  )}
                  <h3 className="font-semibold text-white text-lg mb-1">{release.title}</h3>
                  <p className="text-sm text-gray-400 mb-1">{release.release_date || 'Release date TBA'}</p>
                  {release.label_name && <p className="text-xs text-gray-500 mb-4">Released via {release.label_name}</p>}
                  {release.tracks?.length > 0 && (
                    <div className="mb-4 space-y-2">
                      <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Songs</p>
                      {release.tracks.map((track, index) => {
                        const key = `${release.id}:${track.id || track.track_number || index}`;
                        const isPlaying = playingTrackKey === key;
                        return (
                          <div key={key} className="rounded-lg border border-white/10 bg-black/20 px-3 py-2">
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => toggleTrack(release, track, index)}
                                disabled={!track.audio_url}
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-black disabled:bg-white/10 disabled:text-white/30"
                              >
                                {isPlaying ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
                              </button>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-medium text-white">{track.title || `Track ${track.track_number || index + 1}`}</p>
                                <p className="text-xs text-gray-500">
                                  {track.audio_url ? 'Playable on TRB Store' : 'Audio unavailable'}
                                  {track.play_count ? ` | ${Number(track.play_count).toLocaleString()} streams` : ''}
                                </p>
                              </div>
                            </div>
                            {isPlaying && track.audio_url && (
                              <audio className="mt-3 w-full" src={track.audio_url} controls autoPlay />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-3">
                    {release.smart_link_url && (
                      <a href={release.smart_link_url} target="_blank" rel="noreferrer">
                        <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white">Open Smart Link</Button>
                      </a>
                    )}
                    {release.pre_save_url && (
                      <a href={release.pre_save_url} target="_blank" rel="noreferrer">
                        <Button variant="outline" className="border-white/10 text-white hover:bg-white/5">Pre-Save</Button>
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-white/10 bg-surface p-8 text-center text-gray-400">
              This artist does not have public releases yet.
            </div>
          )}
        </section>
      )}
    </div>
  );
}
