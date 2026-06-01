import { useEffect, useMemo, useState } from 'react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { toast } from '../../components/ui/sonner';
import { CalendarClock, CheckCircle2, Copy, ExternalLink, Loader2, Music2, RefreshCw, Save, Search, Users } from 'lucide-react';

const statusLabels = {
  draft: 'Draft',
  owner_review: 'Owner Review',
  pending: 'Pending',
  processing: 'Processing',
  approved: 'Approved',
  dummy_store_accepted: 'Dummy Store Accepted',
  pending_distribution: 'Pending Distribution',
  distributed: 'Distributed',
  live: 'Live',
  store_rejected: 'Store Rejected',
  rejected: 'Rejected',
  takedown_requested: 'Takedown Requested',
  takedown_completed: 'Taken Down',
};

function formatDate(value) {
  if (!value) return 'TBA';
  try {
    return new Date(`${value}T00:00:00`).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return value;
  }
}

function getArtistText(release) {
  const artists = release?.primary_artists || [];
  if (!artists.length) return 'Unknown artist';
  return artists.map((artist) => (typeof artist === 'string' ? artist : artist?.name)).filter(Boolean).join(', ');
}

function getOwnerText(release) {
  const owner = release?.owner || {};
  return owner.label_name || owner.artist_name || owner.name || owner.email || 'Unknown account';
}

export default function AdminPresaves() {
  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState({});
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('open');

  const loadPresaves = async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await adminAPI.getPresaves();
      const nextItems = data?.items || [];
      setItems(nextItems);
      setSummary(data?.summary || {});
      setDrafts(Object.fromEntries(nextItems.map((item) => [item.id, item.spotify_release_url || ''])));
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not load presaves.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPresaves();
  }, []);

  const filteredItems = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return items.filter((item) => {
      if (filter === 'open' && !item.pre_save_eligible) return false;
      if (filter === 'missing' && item.spotify_release_url) return false;
      if (filter === 'linked' && !item.spotify_release_url) return false;
      if (!needle) return true;
      return [
        item.title,
        getArtistText(item),
        getOwnerText(item),
        item.upc,
        item.isrc,
        item.status,
      ].some((value) => String(value || '').toLowerCase().includes(needle));
    });
  }, [filter, items, search]);

  const saveRelease = async (release) => {
    setSavingId(release.id);
    const hadSpotifyLink = Boolean((release.spotify_release_url || '').trim());
    try {
      const { data } = await adminAPI.updatePresaveLinks(release.id, {
        spotify_release_url: drafts[release.id] || '',
      });
      const hasSpotifyLink = Boolean((data.spotify_release_url || '').trim());
      setItems((current) => current.map((item) => (item.id === release.id ? { ...item, ...data } : item)));
      setDrafts((current) => ({ ...current, [release.id]: data.spotify_release_url || '' }));
      if (hadSpotifyLink !== hasSpotifyLink) {
        setSummary((current) => ({
          ...current,
          spotify_links: Math.max(0, Number(current.spotify_links || 0) + (hasSpotifyLink ? 1 : -1)),
        }));
      }
      toast.success('Spotify link saved.');
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Could not save the Spotify link.');
    } finally {
      setSavingId('');
    }
  };

  const copyText = async (value, label) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} copied.`);
    } catch {
      toast.error('Could not copy link.');
    }
  };

  return (
    <Layout>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-sm uppercase tracking-[0.22em] text-[#66a8ff]">Admin</p>
            <h1 className="mt-2 font-unbounded text-3xl font-black text-white">Presaves</h1>
            <p className="mt-3 max-w-2xl text-sm leading-7 text-gray-400">
              Manage every pre-save campaign and paste the Spotify release links as they become available.
            </p>
          </div>
          <Button
            type="button"
            onClick={loadPresaves}
            disabled={loading}
            variant="outline"
            className="border-white/10 bg-white/5 text-white hover:bg-white/10"
          >
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
            Refresh
          </Button>
        </div>

        <div className="mb-6 grid gap-4 md:grid-cols-4">
          {[
            { label: 'Open Campaigns', value: summary.open_campaigns || 0, icon: CalendarClock },
            { label: 'Total Releases', value: summary.total_releases || 0, icon: Music2 },
            { label: 'Pre-saves', value: summary.total_signups || 0, icon: Users },
            { label: 'Spotify Links', value: summary.spotify_links || 0, icon: CheckCircle2 },
          ].map((stat) => {
            const Icon = stat.icon;
            return (
              <div key={stat.label} className="rounded-2xl border border-white/10 bg-surface p-5">
                <div className="flex items-center justify-between">
                  <p className="text-xs uppercase tracking-[0.2em] text-gray-500">{stat.label}</p>
                  <Icon className="h-4 w-4 text-[#66a8ff]" />
                </div>
                <p className="mt-3 font-unbounded text-2xl text-white">{Number(stat.value || 0).toLocaleString()}</p>
              </div>
            );
          })}
        </div>

        <div className="mb-6 rounded-2xl border border-white/10 bg-surface p-4">
          <div className="grid gap-3 lg:grid-cols-[1fr_auto] lg:items-center">
            <label className="relative block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search title, artist, owner, UPC, ISRC, or status"
                className="border-white/10 bg-black/30 pl-10 text-white"
              />
            </label>
            <div className="flex flex-wrap gap-2">
              {[
                ['open', 'Open'],
                ['missing', 'Needs Spotify'],
                ['linked', 'Linked'],
                ['all', 'All'],
              ].map(([key, label]) => (
                <Button
                  key={key}
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setFilter(key)}
                  className={filter === key
                    ? 'border-[#0070f3] bg-[#0070f3] text-white hover:bg-[#328bf6]'
                    : 'border-white/10 bg-white/5 text-gray-200 hover:bg-white/10'}
                >
                  {label}
                </Button>
              ))}
            </div>
          </div>
        </div>

        {error && (
          <div className="mb-6 rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex min-h-[320px] items-center justify-center rounded-2xl border border-white/10 bg-surface">
            <Loader2 className="h-8 w-8 animate-spin text-[#0070f3]" />
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-surface p-10 text-center">
            <Music2 className="mx-auto h-8 w-8 text-gray-500" />
            <p className="mt-4 font-unbounded text-xl text-white">No matching presaves</p>
            <p className="mt-2 text-sm text-gray-400">Change the search or filter to see more releases.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredItems.map((release) => {
              const draftValue = drafts[release.id] || '';
              const isSaving = savingId === release.id;
              return (
                <div key={release.id} className="rounded-2xl border border-white/10 bg-surface p-5">
                  <div className="grid gap-5 lg:grid-cols-[72px_1fr]">
                    <div className="h-[72px] w-[72px] overflow-hidden rounded-xl border border-white/10 bg-black/30">
                      {release.download_artwork_url ? (
                        <img src={release.download_artwork_url} alt={release.title} className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          <Music2 className="h-6 w-6 text-gray-500" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="font-unbounded text-xl text-white">{release.title || 'Untitled Release'}</h2>
                            <span className="rounded-full border border-white/10 bg-white/5 px-2 py-1 text-xs text-gray-300">
                              {statusLabels[release.status] || release.status || 'Unknown'}
                            </span>
                            {release.pre_save_eligible ? (
                              <span className="rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2 py-1 text-xs text-emerald-300">Open</span>
                            ) : (
                              <span className="rounded-full border border-white/10 bg-white/5 px-2 py-1 text-xs text-gray-400">Closed</span>
                            )}
                          </div>
                          <p className="mt-2 text-sm text-gray-400">
                            {getArtistText(release)} • {getOwnerText(release)} • {formatDate(release.release_date)}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2 text-sm text-gray-300">
                          <span className="rounded-xl border border-white/10 bg-black/20 px-3 py-2">
                            {Number(release.pre_save_count || 0).toLocaleString()} pre-save{Number(release.pre_save_count || 0) === 1 ? '' : 's'}
                          </span>
                          {release.pre_save_url && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => copyText(release.pre_save_url, 'Pre-save link')}
                              className="border-white/10 bg-white/5 text-white hover:bg-white/10"
                            >
                              <Copy className="mr-2 h-4 w-4" />
                              Copy Page
                            </Button>
                          )}
                        </div>
                      </div>

                      <div className="mt-5 grid gap-3 xl:grid-cols-[1fr_auto_auto]">
                        <Input
                          value={draftValue}
                          onChange={(event) => setDrafts((current) => ({ ...current, [release.id]: event.target.value }))}
                          placeholder="Paste Spotify release link"
                          className="border-white/10 bg-black/30 text-white"
                        />
                        <Button
                          type="button"
                          onClick={() => saveRelease(release)}
                          disabled={isSaving}
                          className="bg-[#0070f3] text-white hover:bg-[#328bf6]"
                        >
                          {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                          Save
                        </Button>
                        {draftValue ? (
                          <a href={draftValue} target="_blank" rel="noreferrer">
                            <Button type="button" variant="outline" className="w-full border-white/10 bg-white/5 text-white hover:bg-white/10 xl:w-auto">
                              <ExternalLink className="mr-2 h-4 w-4" />
                              Open
                            </Button>
                          </a>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            disabled
                            className="border-white/10 bg-white/5 text-gray-500"
                          >
                            <ExternalLink className="mr-2 h-4 w-4" />
                            Open
                          </Button>
                        )}
                      </div>

                      <div className="mt-3 grid gap-2 text-xs text-gray-500 md:grid-cols-2">
                        <p className="truncate">UPC: {release.upc || 'Not assigned'}</p>
                        <p className="truncate">Pre-save URL: {release.pre_save_url || 'Not available'}</p>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Layout>
  );
}
