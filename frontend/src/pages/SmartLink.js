import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { releasesAPI } from '../lib/api';
import { ExternalLink, Loader2, Mail, Music, Pause, Play } from 'lucide-react';

function upsertMeta(property, content, isName = false) {
  const selector = isName ? `meta[name="${property}"]` : `meta[property="${property}"]`;
  let tag = document.head.querySelector(selector);
  if (!tag) {
    tag = document.createElement('meta');
    if (isName) {
      tag.setAttribute('name', property);
    } else {
      tag.setAttribute('property', property);
    }
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content || '');
}

export default function SmartLinkPage() {
  const { releaseId } = useParams();
  const [release, setRelease] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isPlaying, setIsPlaying] = useState(false);
  const audioRef = useRef(null);

  useEffect(() => {
    const loadRelease = async () => {
      setLoading(true);
      try {
        const { data } = await releasesAPI.getPublicOne(releaseId);
        setRelease(data);
      } catch (err) {
        setError(err.response?.data?.detail || 'Release not found');
      } finally {
        setLoading(false);
      }
    };

    loadRelease();
  }, [releaseId]);

  useEffect(() => {
    if (!release) return;
    const artistText = release.primary_artists?.join(', ') || 'The Record Base';
    const title = `${release.title} by ${artistText} | The Record Base`;
    const description = `Listen to ${release.title} by ${artistText}.`;
    document.title = title;
    upsertMeta('og:title', title);
    upsertMeta('og:description', description);
    upsertMeta('og:image', release.artwork_url || '');
    upsertMeta('og:type', 'music.song');
    upsertMeta('twitter:card', 'summary_large_image', true);
    upsertMeta('twitter:title', title, true);
    upsertMeta('twitter:description', description, true);
    upsertMeta('twitter:image', release.artwork_url || '', true);
  }, [release]);

  useEffect(() => {
    if (!release?.audio_url) {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      setIsPlaying(false);
    }

    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, [release?.audio_url]);

  const togglePlayback = async () => {
    if (!release?.audio_url || !release?.can_stream) return;

    if (!audioRef.current) {
      const audio = new Audio(release.audio_url);
      audio.preload = 'none';
      audio.addEventListener('ended', () => setIsPlaying(false));
      audio.addEventListener('pause', () => setIsPlaying(false));
      audio.addEventListener('play', () => setIsPlaying(true));
      audioRef.current = audio;
    }

    if (audioRef.current.paused) {
      try {
        await audioRef.current.play();
      } catch (_error) {
        setIsPlaying(false);
      }
      return;
    }

    audioRef.current.pause();
  };

  const marketing = release?.marketing_settings || {};
  const platformLinks = release?.platform_links || {};
  const platformRedirects = release?.platform_redirects || {};
  const getPlatformHref = (platform, fallbackUrl) => platformRedirects[platform] || fallbackUrl;
  const accentColor = marketing.accent_color || '#0070f3';
  const themeKey = marketing.theme_key || 'midnight';
  const backgroundClass = themeKey === 'sunset'
    ? 'from-[#1f0d05] via-[#0a0a0a] to-[#3b1d0f]'
    : themeKey === 'emerald'
    ? 'from-[#052018] via-[#0a0a0a] to-[#0d2a20]'
    : 'from-[#0f172a] via-[#0a0a0a] to-[#111827]';

  return (
    <div className={`min-h-screen bg-gradient-to-br ${backgroundClass} flex items-center justify-center px-4 py-12`}>
      {loading ? (
        <Loader2 className="w-8 h-8 animate-spin text-[#0070f3]" />
      ) : error ? (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-6 text-red-300">{error}</div>
      ) : (
        <div className="w-full max-w-xl rounded-3xl border border-white/10 bg-surface p-8 text-center shadow-2xl shadow-black/30">
          <Link to="/" className="inline-flex items-center gap-2 mb-6">
            <div className="w-8 h-8 rounded bg-[#0070f3] flex items-center justify-center">
              <Music className="w-5 h-5 text-white" />
            </div>
            <span className="font-unbounded font-bold text-white">The Record Base</span>
          </Link>

          {release.artwork_url ? (
            <img src={release.artwork_url} alt={release.title} className="w-64 h-64 rounded-2xl object-cover mx-auto mb-6 shadow-lg" />
          ) : (
            <div className="w-64 h-64 rounded-2xl bg-surface-elevated flex items-center justify-center mx-auto mb-6">
              <Music className="w-12 h-12 text-gray-500" />
            </div>
          )}

          <h1 className="font-unbounded text-3xl text-white mb-3">{marketing.headline || release.title}</h1>
          <p className="text-lg mb-2" style={{ color: accentColor }}>{release.primary_artists?.join(', ')}</p>
          <p className="text-gray-400 mb-8">Released via {release.label_name || 'The Record Base'}</p>
          {marketing.fan_message && (
            <p className="text-sm text-gray-300 max-w-md mx-auto mb-8">{marketing.fan_message}</p>
          )}

          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            {release.can_stream && release.audio_url && (
              <Button className="text-white" onClick={togglePlayback} style={{ backgroundColor: accentColor }}>
                {isPlaying ? <Pause className="w-4 h-4 mr-2" /> : <Play className="w-4 h-4 mr-2" />}
                {isPlaying ? 'Pause' : 'Listen Now'}
              </Button>
            )}
            {release.pre_save_eligible && release.external_pre_save_url && release.pre_save_url && (
              <a href={release.pre_save_url} rel="noreferrer">
                <Button className="text-white" style={{ backgroundColor: accentColor }}>
                  <Mail className="w-4 h-4 mr-2" />
                  Pre-Save
                </Button>
              </a>
            )}
            {release.spotify_release_url && (
              <a href={getPlatformHref('spotify', release.spotify_release_url)} target="_blank" rel="noreferrer">
                <Button variant="outline" className="border-white/10 text-white hover:bg-white/5">Spotify</Button>
              </a>
            )}
            {release.apple_music_release_url && (
              <a href={getPlatformHref('apple_music', release.apple_music_release_url)} target="_blank" rel="noreferrer">
                <Button variant="outline" className="border-white/10 text-white hover:bg-white/5">Apple Music</Button>
              </a>
            )}
            {!release.apple_music_release_url && !release.is_live && (
              <Button variant="outline" disabled className="border-white/10 text-gray-400">
                Apple Music Link On Release Day
              </Button>
            )}
          </div>

          {release.pre_save_eligible && (
            <p className="mt-4 text-sm text-gray-400">
              Join the pre-release list and we&apos;ll email fans when this song goes live.
            </p>
          )}

          {!release.can_stream && !release.pre_save_eligible && (
            <p className="mt-4 text-sm text-gray-500">
              Audio playback becomes available once this release has been distributed.
            </p>
          )}

          {Object.entries(platformLinks).length > 0 && (
            <div className="mt-8 text-left">
              <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-3 text-center">More Platforms</p>
              <div className="grid sm:grid-cols-2 gap-3">
                {Object.entries(platformLinks).map(([platform, url]) => (
                  <a
                    key={platform}
                    href={getPlatformHref(platform, url)}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-xl border border-white/10 bg-surface-elevated px-4 py-3 text-sm text-gray-200 hover:border-[#0070f3]/40 hover:text-white flex items-center justify-between"
                  >
                    <span>{platform.replace(/_/g, ' ')}</span>
                    <ExternalLink className="w-4 h-4" />
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
