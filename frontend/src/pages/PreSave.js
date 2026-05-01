import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { publicAPI } from '../lib/api';
import { CalendarClock, Loader2, Mail, Music } from 'lucide-react';

export default function PreSavePage() {
  const { releaseId } = useParams();
  const [release, setRelease] = useState(null);
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('spotify') === 'connected') {
      setSuccess('Spotify connected. We emailed your pre-save link and saved this campaign.');
      window.history.replaceState({}, '', window.location.pathname);
    } else if (params.get('spotify_error')) {
      setError(params.get('spotify_error'));
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  useEffect(() => {
    const loadRelease = async () => {
      setLoading(true);
      try {
        const { data } = await publicAPI.getPreSaveRelease(releaseId);
        setRelease(data);
      } catch (err) {
        setError(err.response?.data?.detail || 'Release not found');
      } finally {
        setLoading(false);
      }
    };

    loadRelease();
  }, [releaseId]);

  const handleSubmit = async () => {
    setError('');
    setSuccess('');
    if (!email.trim()) {
      setError('Email is required to join the pre-save list.');
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await publicAPI.preSave(releaseId, { email: email.trim() });
      setSuccess(data.message || 'You are on the pre-save list.');
      setEmail('');
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to save your email.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSpotifyPreSave = async () => {
    setError('');
    setSuccess('');
    if (!email.trim()) {
      setError('Email is required before connecting Spotify.');
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await publicAPI.startSpotifyPreSave(releaseId, { email: email.trim() });
      if (data?.auth_url) {
        window.location.href = data.auth_url;
        return;
      }
      setError('Spotify pre-save could not be started.');
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to start Spotify pre-save.');
    } finally {
      setSubmitting(false);
    }
  };

  const marketing = release?.marketing_settings || {};
  const preSaveUrl = release?.pre_save_url || (releaseId && typeof window !== 'undefined' ? `${window.location.origin}/pre-save/${releaseId}` : '');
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
      ) : error && !release ? (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-6 text-red-300">{error}</div>
      ) : (
        <div className="w-full max-w-xl rounded-3xl border border-white/10 bg-surface p-8 shadow-2xl shadow-black/30">
          <Link to="/" className="inline-flex items-center gap-2 mb-6">
            <div className="w-8 h-8 rounded bg-[#0070f3] flex items-center justify-center">
              <Music className="w-5 h-5 text-white" />
            </div>
            <span className="font-unbounded font-bold text-white">The Record Base</span>
          </Link>

          <div className="flex flex-col items-center text-center">
            {release?.artwork_url ? (
              <img src={release.artwork_url} alt={release.title} className="w-56 h-56 rounded-2xl object-cover mb-6 shadow-lg" />
            ) : (
              <div className="w-56 h-56 rounded-2xl bg-surface-elevated flex items-center justify-center mb-6">
                <Music className="w-10 h-10 text-gray-500" />
              </div>
            )}

            <p className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs uppercase tracking-[0.2em]" style={{ border: `1px solid ${accentColor}55`, backgroundColor: `${accentColor}1A`, color: accentColor }}>
              <CalendarClock className="w-3 h-3" />
              Upcoming Release
            </p>
            <h1 className="font-unbounded text-3xl text-white mt-5 mb-3">{marketing.headline || release?.title}</h1>
            <p className="text-lg mb-2" style={{ color: accentColor }}>{release?.primary_artists?.join(', ')}</p>
            <p className="text-gray-400 mb-8">
              Release date: {release?.release_date || 'TBA'}
            </p>
            {marketing.fan_message && (
              <p className="text-sm text-gray-300 mb-8 max-w-md">{marketing.fan_message}</p>
            )}
          </div>

          {!release?.pre_save_eligible ? (
            <div className="rounded-2xl border border-white/10 bg-surface-elevated p-5 text-center text-gray-300">
              Pre-save is only available for approved releases that have not gone live yet.
            </div>
          ) : (
            <div className="space-y-4 rounded-2xl border border-white/10 bg-surface-elevated p-5">
              <div>
                <h2 className="font-unbounded text-xl text-white mb-2">Pre-save And Follow Across Platforms</h2>
                <p className="text-sm text-gray-400">
                  Join the pre-release list for this song. We&apos;ll email you on release day as soon as it goes live.
                </p>
              </div>

              {error && (
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                  {error}
                </div>
              )}
              {success && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
                  {success}
                </div>
              )}
              {preSaveUrl && (
                <div className="rounded-lg border border-white/10 bg-black/20 px-4 py-3">
                  <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">Pre-save link</p>
                  <a
                    href={preSaveUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-sm text-white break-all underline decoration-white/30 underline-offset-4 hover:decoration-white"
                  >
                    {preSaveUrl}
                  </a>
                </div>
              )}

              <div>
                <label className="text-sm text-gray-300 flex items-center gap-2 mb-2">
                  <Mail className="w-4 h-4" />
                  Email
                </label>
                <Input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  className="bg-surface border-white/10 text-white"
                />
              </div>

              <Button
                type="button"
                onClick={handleSubmit}
                disabled={submitting}
                className="w-full text-white"
                style={{ backgroundColor: accentColor }}
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Saving your pre-save...
                  </>
                ) : (
                  'Join Pre-save Campaign'
                )}
              </Button>

              <Button
                type="button"
                onClick={handleSpotifyPreSave}
                disabled={submitting}
                variant="outline"
                className="w-full text-white hover:bg-white/5"
                style={{ borderColor: `${accentColor}55` }}
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Connecting Spotify...
                  </>
                ) : (
                  'Connect Spotify For Pre-Save'
                )}
              </Button>

              <div className="pt-4 border-t border-white/10">
                <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-3">Platform Status</p>
                <div className="grid sm:grid-cols-2 gap-2">
                  <div className="rounded-lg border border-white/10 bg-surface px-3 py-3 text-sm text-gray-200">
                    Spotify pre-save available
                  </div>
                  <div className="rounded-lg border border-white/10 bg-surface px-3 py-3 text-sm text-gray-200">
                    {release?.apple_music_release_url ? 'Apple Music link available' : 'Apple Music link appears after stores publish'}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
