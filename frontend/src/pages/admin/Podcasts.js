import { useEffect, useMemo, useState } from 'react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Headphones, Loader2, RotateCcw, Search, Save } from 'lucide-react';

const getAccountName = (item) => item.label_name || item.artist_name || item.name || item.email || 'Unnamed account';

export default function AdminPodcasts() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState({});
  const [savingId, setSavingId] = useState('');
  const [provisioningId, setProvisioningId] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadPodcasts = async () => {
    setLoading(true);
    try {
      const { data } = await adminAPI.getPodcasts();
      setItems(data || []);
      const nextEditing = {};
      (data || []).forEach((item) => {
        nextEditing[item.id] = {
          podcast_title: item.podcast_title || '',
          podcast_description: item.podcast_description || '',
          rss_com_podcast_id: item.rss_com_podcast_id || '',
          rss_com_feed_url: item.rss_com_feed_url || '',
          rss_com_public_url: item.rss_com_public_url || '',
        };
      });
      setEditing(nextEditing);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load podcast accounts.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPodcasts();
  }, []);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return items;
    return items.filter((item) => [
      getAccountName(item),
      item.email,
      item.podcast_title,
      item.rss_com_podcast_id,
      item.rss_com_podcast_status,
      item.podcasting_addon_status,
    ].some((value) => String(value || '').toLowerCase().includes(query)));
  }, [items, search]);

  const updateDraft = (id, field, value) => {
    setEditing((current) => ({
      ...current,
      [id]: {
        ...(current[id] || {}),
        [field]: value,
      },
    }));
  };

  const saveAssignment = async (item) => {
    setSavingId(item.id);
    setMessage('');
    setError('');
    try {
      const { data } = await adminAPI.updatePodcastAssignment(item.id, editing[item.id] || {});
      setItems((current) => current.map((entry) => entry.id === item.id ? data.account : entry));
      setMessage('Podcast assignment updated.');
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not update podcast assignment.');
    } finally {
      setSavingId('');
    }
  };

  const provisionPodcast = async (item) => {
    setProvisioningId(item.id);
    setMessage('');
    setError('');
    try {
      const { data } = await adminAPI.provisionPodcast(item.id, editing[item.id] || {});
      setItems((current) => current.map((entry) => entry.id === item.id ? data.account : entry));
      setEditing((current) => ({
        ...current,
        [item.id]: {
          ...(current[item.id] || {}),
          podcast_title: data.account?.podcast_title || '',
          podcast_description: data.account?.podcast_description || '',
          rss_com_podcast_id: data.account?.rss_com_podcast_id || '',
          rss_com_feed_url: data.account?.rss_com_feed_url || '',
          rss_com_public_url: data.account?.rss_com_public_url || '',
        },
      }));
      setMessage('Podcast setup completed.');
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not create podcast setup.');
    } finally {
      setProvisioningId('');
    }
  };

  const readyCount = items.filter((item) => item.rss_com_podcast_id).length;
  const needsSetupCount = items.filter((item) => item.podcasting_addon_active && !item.rss_com_podcast_id).length;

  return (
    <Layout>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0070f3]/20">
              <Headphones className="h-5 w-5 text-[#0070f3]" />
            </div>
            <div>
              <h1 className="font-unbounded text-2xl font-bold text-white">Podcasts</h1>
              <p className="text-sm text-gray-400">Manage podcast setup and manual show assignments.</p>
            </div>
          </div>
          <Button onClick={loadPodcasts} disabled={loading} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Refresh
          </Button>
        </div>

        <div className="mb-6 grid gap-3 md:grid-cols-3">
          <div className="rounded-lg border border-white/10 bg-surface p-4">
            <p className="text-xs text-gray-500">Accounts</p>
            <p className="font-unbounded text-2xl text-white">{items.length}</p>
          </div>
          <div className="rounded-lg border border-white/10 bg-surface p-4">
            <p className="text-xs text-gray-500">Ready</p>
            <p className="font-unbounded text-2xl text-emerald-300">{readyCount}</p>
          </div>
          <div className="rounded-lg border border-white/10 bg-surface p-4">
            <p className="text-xs text-gray-500">Needs Setup</p>
            <p className="font-unbounded text-2xl text-amber-200">{needsSetupCount}</p>
          </div>
        </div>

        <div className="mb-6">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by account, email, podcast ID, or status..."
              className="border-white/10 bg-surface pl-10 text-white"
            />
          </div>
        </div>

        {message && <div className="mb-4 rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-100">{message}</div>}
        {error && <div className="mb-4 rounded-lg border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-100">{error}</div>}

        {loading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-[#0070f3]" />
          </div>
        ) : (
          <div className="space-y-4">
            {filtered.map((item) => {
              const draft = editing[item.id] || {};
              const ready = Boolean(item.rss_com_podcast_id);
              return (
                <div key={item.id} className="rounded-lg border border-white/10 bg-surface p-4">
                  <div className="grid gap-4 lg:grid-cols-[0.75fr_1.25fr_auto] lg:items-start">
                    <div>
                      <p className="font-semibold text-white">{getAccountName(item)}</p>
                      {item.podcast_title && <p className="text-sm text-gray-300">{item.podcast_title}</p>}
                      <p className="text-sm text-gray-500">{item.email}</p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <span className={`rounded-full border px-2 py-0.5 text-xs ${item.podcasting_addon_active ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-200' : 'border-white/10 bg-white/5 text-gray-300'}`}>
                          {item.podcasting_addon_status || 'inactive'}
                        </span>
                        <span className={`rounded-full border px-2 py-0.5 text-xs ${ready ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-200' : 'border-amber-500/20 bg-amber-500/10 text-amber-100'}`}>
                          {ready ? 'show ready' : 'needs show'}
                        </span>
                        {item.podcasting_addon_interval && (
                          <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-xs text-gray-300">
                            {item.podcasting_addon_interval}
                          </span>
                        )}
                      </div>
                      {item.rss_com_podcast_error && (
                        <p className="mt-3 rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-xs text-red-100">
                          {item.rss_com_podcast_error}
                        </p>
                      )}
                    </div>

                    <div className="grid gap-3 md:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs text-gray-500">Show Title</label>
                        <Input
                          value={draft.podcast_title || ''}
                          onChange={(event) => updateDraft(item.id, 'podcast_title', event.target.value)}
                          placeholder="Actual podcast name"
                          className="border-white/10 bg-surface-elevated text-white"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs text-gray-500">Show Description</label>
                        <Input
                          value={draft.podcast_description || ''}
                          onChange={(event) => updateDraft(item.id, 'podcast_description', event.target.value)}
                          placeholder="Optional show description"
                          className="border-white/10 bg-surface-elevated text-white"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs text-gray-500">Podcast ID</label>
                        <Input
                          value={draft.rss_com_podcast_id || ''}
                          onChange={(event) => updateDraft(item.id, 'rss_com_podcast_id', event.target.value)}
                          placeholder="Podcast/show ID"
                          className="border-white/10 bg-surface-elevated text-white"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs text-gray-500">Feed URL</label>
                        <Input
                          value={draft.rss_com_feed_url || ''}
                          onChange={(event) => updateDraft(item.id, 'rss_com_feed_url', event.target.value)}
                          placeholder="https://..."
                          className="border-white/10 bg-surface-elevated text-white"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs text-gray-500">Public URL</label>
                        <Input
                          value={draft.rss_com_public_url || ''}
                          onChange={(event) => updateDraft(item.id, 'rss_com_public_url', event.target.value)}
                          placeholder="https://..."
                          className="border-white/10 bg-surface-elevated text-white"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col gap-2">
                      <Button
                        onClick={() => saveAssignment(item)}
                        disabled={savingId === item.id || provisioningId === item.id}
                        className="bg-[#0070f3] text-white hover:bg-[#328bf6]"
                      >
                        {savingId === item.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                        Save
                      </Button>
                      <Button
                        onClick={() => provisionPodcast(item)}
                        disabled={savingId === item.id || provisioningId === item.id || Boolean(item.rss_com_podcast_id) || !String(draft.podcast_title || '').trim()}
                        className="border border-white/10 bg-white/5 text-white hover:bg-white/10"
                      >
                        {provisioningId === item.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RotateCcw className="mr-2 h-4 w-4" />}
                        Create Setup
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
            {filtered.length === 0 && (
              <div className="rounded-lg border border-dashed border-white/10 bg-surface p-10 text-center text-gray-500">
                No podcast accounts found.
              </div>
            )}
          </div>
        )}
      </div>
    </Layout>
  );
}
