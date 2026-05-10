import { useEffect, useState } from 'react';
import { Layout } from '../components/Layout';
import { podcastingAPI } from '../lib/api';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Textarea } from '../components/ui/textarea';
import { Switch } from '../components/ui/switch';
import { Headphones, Loader2, UploadCloud } from 'lucide-react';
import { toast } from '../components/ui/sonner';

export default function Podcasts() {
  const [access, setAccess] = useState(null);
  const [audio, setAudio] = useState(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [seasonNumber, setSeasonNumber] = useState('');
  const [episodeNumber, setEpisodeNumber] = useState('');
  const [explicit, setExplicit] = useState(false);
  const [publish, setPublish] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [lastEpisode, setLastEpisode] = useState(null);
  const podcastReady = Boolean(access?.podcast_ready || access?.rss_podcast_id);

  useEffect(() => {
    podcastingAPI.getAccess()
      .then(({ data }) => setAccess(data))
      .catch((err) => {
        console.error('Failed to load podcasting access:', err);
        setAccess({ has_access: false, rss_configured: false });
      });
  }, []);

  const submitEpisode = async (event) => {
    event.preventDefault();
    if (!audio) {
      toast.error('Choose an audio file first.');
      return;
    }

    setSubmitting(true);
    setProgress(0);
    setLastEpisode(null);
    try {
      const { data } = await podcastingAPI.createEpisode({
        audio,
        title,
        description,
        season_number: seasonNumber,
        episode_number: episodeNumber,
        episode_type: 'full',
        explicit,
        publish,
      }, setProgress);
      setLastEpisode(data?.episode || null);
      toast.success(data?.message || 'Podcast episode submitted.');
      setAudio(null);
      setTitle('');
      setDescription('');
      setSeasonNumber('');
      setEpisodeNumber('');
      setExplicit(false);
      setPublish(false);
      const fileInput = document.getElementById('podcast-audio-upload');
      if (fileInput) fileInput.value = '';
    } catch (err) {
      toast.error(err.response?.data?.detail || err.message || 'Could not submit this episode.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Layout>
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#0070f3]/15">
            <Headphones className="h-5 w-5 text-[#66a8ff]" />
          </div>
          <div>
            <h1 className="font-unbounded text-2xl font-bold text-white sm:text-3xl">Podcasts</h1>
            <p className="mt-1 text-sm text-gray-400">Upload audio and publish podcast episodes.</p>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[0.7fr_0.3fr]">
          <form onSubmit={submitEpisode} className="rounded-xl border border-white/10 bg-surface p-6">
            <div className="mb-6">
              <h2 className="font-unbounded text-lg text-white">New Episode</h2>
              <p className="mt-1 text-sm text-gray-400">Paid podcasting add-on access is checked before publishing.</p>
            </div>

            <div className="space-y-5">
              <div>
                <label className="mb-2 block text-sm font-medium text-white" htmlFor="podcast-title">Title</label>
                <Input
                  id="podcast-title"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="Episode title"
                  required
                  className="border-white/10 bg-surface-elevated text-white"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-white" htmlFor="podcast-description">Show Notes</label>
                <Textarea
                  id="podcast-description"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="Episode description"
                  rows={7}
                  className="border-white/10 bg-surface-elevated text-white"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-2 block text-sm font-medium text-white" htmlFor="podcast-season">Season</label>
                  <Input
                    id="podcast-season"
                    type="number"
                    min="1"
                    value={seasonNumber}
                    onChange={(event) => setSeasonNumber(event.target.value)}
                    className="border-white/10 bg-surface-elevated text-white"
                  />
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-white" htmlFor="podcast-episode">Episode</label>
                  <Input
                    id="podcast-episode"
                    type="number"
                    min="1"
                    value={episodeNumber}
                    onChange={(event) => setEpisodeNumber(event.target.value)}
                    className="border-white/10 bg-surface-elevated text-white"
                  />
                </div>
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-white" htmlFor="podcast-audio-upload">Audio</label>
                <Input
                  id="podcast-audio-upload"
                  type="file"
                  accept="audio/*"
                  onChange={(event) => setAudio(event.target.files?.[0] || null)}
                  required
                  className="border-white/10 bg-surface-elevated text-white"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex items-center justify-between rounded-lg border border-white/10 bg-surface-elevated p-4">
                  <span className="text-sm font-medium text-white">Explicit</span>
                  <Switch checked={explicit} onCheckedChange={setExplicit} />
                </label>
                <label className="flex items-center justify-between rounded-lg border border-white/10 bg-surface-elevated p-4">
                  <span className="text-sm font-medium text-white">Publish Now</span>
                  <Switch checked={publish} onCheckedChange={setPublish} />
                </label>
              </div>

              {submitting && (
                <div className="rounded-lg border border-[#0070f3]/20 bg-[#0070f3]/10 px-4 py-3 text-sm text-blue-100">
                  Uploading {progress ? `${progress}%` : 'episode'}...
                </div>
              )}

              {lastEpisode && (
                <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-100">
                  {lastEpisode.title} was submitted.
                </div>
              )}

              <Button type="submit" disabled={submitting || !access?.has_access || !podcastReady} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <UploadCloud className="mr-2 h-4 w-4" />}
                Send Episode
              </Button>
            </div>
          </form>

          <aside className="rounded-xl border border-white/10 bg-surface p-6">
            <p className="text-xs uppercase tracking-[0.18em] text-[#66a8ff]">Add-on</p>
            <h2 className="mt-2 font-unbounded text-xl text-white">
              {access?.has_access ? 'Podcasting Active' : 'Podcasting Locked'}
            </h2>
            <p className="mt-3 text-sm text-gray-400">
              {podcastReady
                ? 'Your account can upload podcast episodes.'
                : access?.has_access
                ? 'Your podcast is being set up. Episode uploads will unlock once setup is complete.'
                : 'Start the podcasting add-on in Billing to unlock this page.'}
            </p>
            <div className="mt-5 space-y-3 text-sm">
              <div className="flex justify-between gap-3 border-b border-white/10 pb-3">
                <span className="text-gray-400">Status</span>
                <span className="capitalize text-white">{access?.status || 'checking'}</span>
              </div>
              <div className="flex justify-between gap-3 border-b border-white/10 pb-3">
                <span className="text-gray-400">Billing</span>
                <span className="capitalize text-white">{access?.interval || 'none'}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-gray-400">Publishing</span>
                <span className={access?.rss_configured ? 'text-emerald-300' : 'text-amber-200'}>
                  {access?.rss_configured ? 'Ready' : 'Needs setup'}
                </span>
              </div>
              <div className="flex justify-between gap-3 border-t border-white/10 pt-3">
                <span className="text-gray-400">Show</span>
                <span className={access?.rss_podcast_id ? 'text-emerald-300' : 'text-amber-200'}>
                  {access?.rss_podcast_id ? 'Created' : 'Pending'}
                </span>
              </div>
              {access?.rss_feed_url && (
                <a className="block truncate text-[#66a8ff] hover:text-white" href={access.rss_feed_url} target="_blank" rel="noreferrer">
                  Podcast feed
                </a>
              )}
              {access?.rss_public_url && (
                <a className="block truncate text-[#66a8ff] hover:text-white" href={access.rss_public_url} target="_blank" rel="noreferrer">
                  Public page
                </a>
              )}
              {access?.has_access && !podcastReady && (
                <p className="rounded-lg border border-amber-500/20 bg-amber-500/10 p-3 text-xs text-amber-100">
                  Podcast setup is not complete yet. Episode uploads are locked until setup finishes.
                </p>
              )}
            </div>
          </aside>
        </div>
      </div>
    </Layout>
  );
}
