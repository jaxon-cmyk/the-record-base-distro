import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, CheckCircle2, ExternalLink, Loader2, Music, RefreshCw, Sparkles, AlertTriangle } from 'lucide-react';
import { AnnouncementBanner } from '../components/AnnouncementBanner';
import { SiteFooter } from '../components/SiteFooter';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { publicAPI } from '../lib/api';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { createBreadcrumbSchema } from '../lib/seo';

const checkStyles = {
  pass: {
    border: 'border-emerald-500/30',
    bg: 'bg-emerald-500/10',
    text: 'text-emerald-200',
    icon: CheckCircle2,
    label: 'Pass',
  },
  fail: {
    border: 'border-red-500/30',
    bg: 'bg-red-500/10',
    text: 'text-red-200',
    icon: AlertTriangle,
    label: 'Needs work',
  },
  skipped: {
    border: 'border-white/10',
    bg: 'bg-white/5',
    text: 'text-gray-300',
    icon: RefreshCw,
    label: 'Skipped',
  },
};

const starterExamples = [
  'https://www.youtube.com/@artistname',
  'https://www.youtube.com/channel/UC1234567890abcdef',
  'https://www.youtube.com/c/ArtistName',
];

export default function MusicNoteBadge() {
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useDocumentMeta({
    title: 'Music Note Badge Check | The Record Base',
    description: 'Check whether a YouTube artist presence looks ready for a Music Note badge review before you launch a campaign.',
    canonicalPath: '/music-note-badge',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Music Note Badge Check', path: '/music-note-badge' },
    ]),
  });

  const handleSubmit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    setResult(null);

    try {
      const { data } = await publicAPI.checkMusicNoteBadge(youtubeUrl);
      setResult(data);
    } catch (err) {
      setError(err.response?.data?.detail || 'We could not check that link right now.');
    } finally {
      setLoading(false);
    }
  };

  const tone = result?.eligible
    ? {
        border: 'border-emerald-500/30',
        bg: 'bg-emerald-500/10',
        text: 'text-emerald-200',
        title: 'Ready for review',
        icon: CheckCircle2,
      }
    : result
    ? {
        border: 'border-amber-500/30',
        bg: 'bg-amber-500/10',
        text: 'text-amber-100',
        title: 'Needs a cleanup',
        icon: AlertTriangle,
      }
    : {
        border: 'border-[#0070f3]/30',
        bg: 'bg-[#0070f3]/10',
        text: 'text-[#d8ecff]',
        title: 'Quick metadata check',
        icon: Sparkles,
      };

  const StatusIcon = tone.icon;
  const hasChecks = Array.isArray(result?.checks) && result.checks.length > 0;

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white">
      <div className="absolute inset-0 -z-10 bg-[radial-gradient(circle_at_top_left,rgba(0,112,243,0.22),transparent_35%),radial-gradient(circle_at_top_right,rgba(14,165,233,0.12),transparent_30%),linear-gradient(180deg,#0c1220_0%,#0a0a0a_55%)]" />
      <nav className="fixed top-0 left-0 right-0 z-50 border-b border-white/10 bg-black/50 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded bg-[#0070f3]">
              <Music className="h-5 w-5 text-white" />
            </div>
            <span className="font-unbounded text-sm font-bold sm:text-base">The Record Base</span>
          </Link>
          <Link to="/" className="text-sm text-gray-300 transition-colors hover:text-white">
            Back to home
          </Link>
        </div>
      </nav>

      <AnnouncementBanner />

      <main className="relative pt-28 pb-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-8 lg:grid-cols-[1.05fr_0.95fr] lg:items-start">
            <div className="pt-4">
              <span className={`inline-flex items-center gap-2 rounded-full border px-4 py-1 text-xs uppercase tracking-[0.24em] ${tone.border} ${tone.bg} ${tone.text}`}>
                <Sparkles className="h-3.5 w-3.5" />
                Music Note Badge
              </span>
              <h1 className="mt-6 max-w-3xl font-unbounded text-4xl font-black tracking-tight sm:text-5xl lg:text-6xl">
                Check your YouTube metadata before you ask for the badge.
              </h1>
              <p className="mt-5 max-w-2xl text-lg leading-8 text-gray-300">
                Paste your official YouTube channel link and we’ll run a quick metadata health check.
                If the channel looks clean, public, and official, we’ll tell you it’s ready for Music Note review.
              </p>

              <div className="mt-8 grid gap-4 sm:grid-cols-2">
                <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
                  <p className="text-xs uppercase tracking-[0.24em] text-gray-500">We check</p>
                  <ul className="mt-3 space-y-2 text-sm text-gray-300">
                    <li>• Public channel URL</li>
                    <li>• Official artist channel format</li>
                    <li>• Readable public metadata</li>
                    <li>• No Topic channel signals</li>
                  </ul>
                </div>
                <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
                  <p className="text-xs uppercase tracking-[0.24em] text-gray-500">Works best with</p>
                  <ul className="mt-3 space-y-2 text-sm text-gray-300">
                    <li>• <span className="text-white">@artist handles</span></li>
                    <li>• /channel/ URLs</li>
                    <li>• Public artist branding</li>
                    <li>• Clean naming and thumbnails</li>
                  </ul>
                </div>
              </div>

              <div className="mt-8 flex flex-wrap gap-3">
                <Link to="/pricing">
                  <Button variant="outline" className="border-white/10 text-white hover:bg-white/5">
                    View plans
                  </Button>
                </Link>
                <a href="#checker">
                  <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                    Check a link
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                </a>
              </div>
            </div>

            <motion.section
              id="checker"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="rounded-3xl border border-white/10 bg-surface p-6 shadow-2xl shadow-black/30"
            >
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0070f3]/15">
                  <Music className="h-5 w-5 text-[#66a8ff]" />
                </div>
                <div>
                  <h2 className="font-unbounded text-2xl text-white">Badge eligibility checker</h2>
                  <p className="mt-1 text-sm text-gray-400">
                    Paste one channel link. We’ll give you a plain-language answer right away.
                  </p>
                </div>
              </div>

              <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                <div>
                  <label className="mb-2 block text-sm text-gray-300" htmlFor="youtube-url">
                    YouTube channel link
                  </label>
                  <Input
                    id="youtube-url"
                    value={youtubeUrl}
                    onChange={(event) => setYoutubeUrl(event.target.value)}
                    placeholder="Paste your YouTube channel URL here"
                    className="h-12 bg-surface-elevated border-white/10 text-white placeholder:text-gray-500"
                  />
                </div>

                <div className="flex flex-col gap-3 sm:flex-row">
                  <Button
                    type="submit"
                    disabled={loading || !youtubeUrl.trim()}
                    className="bg-[#0070f3] text-white hover:bg-[#328bf6] sm:flex-1"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Checking...
                      </>
                    ) : (
                      <>
                        Check eligibility
                        <ArrowRight className="ml-2 h-4 w-4" />
                      </>
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setYoutubeUrl('');
                      setResult(null);
                      setError('');
                    }}
                    className="border-white/10 text-white hover:bg-white/5 sm:w-auto"
                  >
                    Clear
                  </Button>
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                  <p className="text-xs uppercase tracking-[0.24em] text-gray-500">Examples</p>
                  <div className="mt-3 space-y-2">
                    {starterExamples.map((example) => (
                      <button
                        key={example}
                        type="button"
                        onClick={() => setYoutubeUrl(example)}
                        className="block w-full rounded-xl border border-dashed border-white/10 px-3 py-2 text-left text-sm text-gray-300 transition-colors hover:border-[#0070f3]/40 hover:bg-[#0070f3]/10 hover:text-white"
                      >
                        {example}
                      </button>
                    ))}
                  </div>
                </div>

                {error && (
                  <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
                    {error}
                  </div>
                )}
              </form>
            </motion.section>
          </div>

          {result && (
            <motion.section
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="mt-8 grid gap-6 lg:grid-cols-[0.95fr_1.05fr]"
            >
              <div className="rounded-3xl border border-white/10 bg-surface p-6">
                <div className={`flex items-center gap-3 rounded-2xl border px-4 py-4 ${tone.border} ${tone.bg}`}>
                  <StatusIcon className={`h-5 w-5 ${tone.text}`} />
                  <div>
                    <p className={`text-sm font-semibold ${tone.text}`}>{result.headline || tone.title}</p>
                    <p className="text-sm text-gray-300">{result.summary}</p>
                  </div>
                </div>

                {result.channel && (
                  <div className="mt-5 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                    <p className="text-xs uppercase tracking-[0.24em] text-gray-500">Channel</p>
                    <div className="mt-3 flex items-center gap-3">
                      {result.channel.thumbnail_url ? (
                        <img
                          src={result.channel.thumbnail_url}
                          alt={result.channel.title || 'YouTube channel'}
                          className="h-14 w-14 rounded-xl object-cover"
                        />
                      ) : (
                        <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-[#0070f3]/15">
                          <Music className="h-6 w-6 text-[#66a8ff]" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-white">
                          {result.channel.title || 'Channel metadata not available yet'}
                        </p>
                        <p className="mt-1 text-sm text-gray-400">
                          {result.channel.handle ? `Handle: ${result.channel.handle}` : result.channel.channel_id ? `Channel ID: ${result.channel.channel_id}` : 'No handle detected'}
                        </p>
                      </div>
                    </div>
                    {result.normalized_url && (
                      <a
                        href={result.normalized_url}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-4 inline-flex items-center gap-2 text-sm text-[#9fc8ff] hover:text-white"
                      >
                        Open checked link
                        <ExternalLink className="h-4 w-4" />
                      </a>
                    )}
                  </div>
                )}

                {Array.isArray(result.recommendations) && result.recommendations.length > 0 && (
                  <div className="mt-5 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                    <p className="text-xs uppercase tracking-[0.24em] text-gray-500">Next steps</p>
                    <ul className="mt-3 space-y-2 text-sm text-gray-300">
                      {result.recommendations.map((item) => (
                        <li key={item} className="flex gap-2">
                          <span className="mt-1 h-1.5 w-1.5 rounded-full bg-[#0070f3]" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="rounded-3xl border border-white/10 bg-surface p-6">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs uppercase tracking-[0.24em] text-gray-500">Checklist</p>
                    <h3 className="mt-2 font-unbounded text-2xl text-white">What we found</h3>
                  </div>
                  <div className={`rounded-full border px-3 py-1 text-xs uppercase tracking-[0.24em] ${tone.border} ${tone.bg} ${tone.text}`}>
                    {result.eligible ? 'Eligible' : 'Not yet'}
                  </div>
                </div>

                {!hasChecks ? (
                  <div className="mt-6 rounded-2xl border border-dashed border-white/10 bg-white/[0.03] p-6 text-sm text-gray-400">
                    Run a check to see the badge requirements breakdown.
                  </div>
                ) : (
                  <div className="mt-6 space-y-3">
                    {result.checks.map((item) => {
                      const styles = checkStyles[item.status] || checkStyles.skipped;
                      const ItemIcon = styles.icon;
                      return (
                        <div key={item.key} className={`rounded-2xl border px-4 py-4 ${styles.border} ${styles.bg}`}>
                          <div className="flex items-start gap-3">
                            <div className={`flex h-9 w-9 items-center justify-center rounded-full ${styles.bg}`}>
                              <ItemIcon className={`h-4 w-4 ${styles.text}`} />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="font-medium text-white">{item.label}</p>
                                <span className={`text-xs uppercase tracking-[0.2em] ${styles.text}`}>
                                  {styles.label}
                                </span>
                              </div>
                              <p className="mt-1 text-sm text-gray-300">{item.reason}</p>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </motion.section>
          )}

          <section className="mt-8 grid gap-4 md:grid-cols-3">
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
              <p className="text-xs uppercase tracking-[0.24em] text-gray-500">Simple</p>
              <p className="mt-3 text-sm leading-6 text-gray-300">
                One link, one answer. This keeps the process fast and low-friction for artists.
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
              <p className="text-xs uppercase tracking-[0.24em] text-gray-500">Clear</p>
              <p className="mt-3 text-sm leading-6 text-gray-300">
                We explain what passed, what failed, and what to fix before the badge review.
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
              <p className="text-xs uppercase tracking-[0.24em] text-gray-500">Public</p>
              <p className="mt-3 text-sm leading-6 text-gray-300">
                This page is public, so artists can use it before they ever sign in.
              </p>
            </div>
          </section>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
