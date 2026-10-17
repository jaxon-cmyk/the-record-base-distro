import { useEffect, useMemo, useState } from 'react';
import { Layout } from '../../components/Layout';
import { api, adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Textarea } from '../../components/ui/textarea';
import { toast } from '../../components/ui/sonner';
import { CalendarClock, Copy, ExternalLink, FileInput, Loader2, Music2, RefreshCw, Save, Search, Users } from 'lucide-react';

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

function normalizeMatchText(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function extractExternalUrl(value) {
  const match = String(value || '').match(/https?:\/\/[^\s,;]+/i);
  return match ? match[0].replace(/[)\].,;]+$/, '') : '';
}

function getSavedPresaveUrl(release) {
  return (release?.external_pre_save_url || '').trim();
}

function getReleaseIdentifiers(release) {
  return [
    release.id,
    release.promo_slug,
    release.upc,
    release.isrc,
  ].map((value) => String(value || '').trim().toLowerCase()).filter(Boolean);
}

export default function AdminPresaves() {
  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState({});
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [bulkImportText, setBulkImportText] = useState('');
  const [bulkImporting, setBulkImporting] = useState(false);
  const [bulkImportResult, setBulkImportResult] = useState(null);
  const [storeSync, setStoreSync] = useState(null);
  const [queueingSync, setQueueingSync] = useState(false);
  const syncingStores = ['preparing', 'queued', 'running'].includes(storeSync?.status);

  const loadStoreSync = async () => {
    const { data } = await api.get('/admin/presaves/store-sync');
    setStoreSync(data);
  };

  const syncStores = async () => {
    setQueueingSync(true);
    try {
      const { data } = await api.post('/admin/presaves/store-sync');
      setStoreSync(data);
      toast.success(data.total ? `Store sync queued for ${data.total} released campaigns that still need store links.` : 'No released campaigns need store sync. Upcoming releases wait until release day. Checks stop at four store links, or three after seven days.');
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Could not start store sync.');
    } finally {
      setQueueingSync(false);
    }
  };

  useEffect(() => { loadStoreSync().catch(() => {}); }, []);
  useEffect(() => {
    if (!syncingStores) return;
    const timer = setInterval(() => { loadStoreSync().catch(() => {}); }, 10000);
    return () => clearInterval(timer);
  }, [syncingStores]);

  const loadPresaves = async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await adminAPI.getPresaves();
      const nextItems = data?.items || [];
      setItems(nextItems);
      setSummary(data?.summary || {});
      setDrafts(Object.fromEntries(nextItems.map((item) => [item.id, getSavedPresaveUrl(item)])));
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
  }, [items, search]);

  const saveRelease = async (release) => {
    setSavingId(release.id);
    const hadPresaveLink = Boolean(getSavedPresaveUrl(release));
    try {
      const { data } = await adminAPI.updatePresaveLinks(release.id, {
        external_pre_save_url: drafts[release.id] || '',
      });
      const hasPresaveLink = Boolean(getSavedPresaveUrl(data));
      setItems((current) => current.map((item) => (item.id === release.id ? { ...item, ...data } : item)));
      setDrafts((current) => ({ ...current, [release.id]: getSavedPresaveUrl(data) }));
      if (hadPresaveLink !== hasPresaveLink) {
        setSummary((current) => ({
          ...current,
          presave_links: Math.max(0, Number(current.presave_links || 0) + (hasPresaveLink ? 1 : -1)),
        }));
      }
      toast.success('Pre-save link saved.');
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Could not save the pre-save link.');
    } finally {
      setSavingId('');
    }
  };

  const matchBulkImportRow = (row, usedReleaseIds, urlOnlyIndexRef) => {
    const descriptor = row.descriptor.trim();
    const availableItems = filteredItems.filter((item) => !usedReleaseIds.has(item.id));

    if (!descriptor) {
      const missingTargets = availableItems.filter((item) => !getSavedPresaveUrl(item) && !(drafts[item.id] || '').trim());
      const target = missingTargets[urlOnlyIndexRef.current];
      urlOnlyIndexRef.current += 1;
      return target ? { release: target } : { error: 'No missing release left in the current filtered list for this URL-only row.' };
    }

    const descriptorLower = descriptor.toLowerCase();
    const descriptorNormalized = normalizeMatchText(descriptor);
    let matches = availableItems.filter((item) => (
      getReleaseIdentifiers(item).some((identifier) => descriptorLower.includes(identifier))
    ));

    if (!matches.length) {
      matches = availableItems.filter((item) => {
        const title = normalizeMatchText(item.title);
        const artist = normalizeMatchText(getArtistText(item));
        return Boolean(title && descriptorNormalized.includes(title))
          || Boolean(title && title.includes(descriptorNormalized))
          || Boolean(artist && descriptorNormalized.includes(artist) && descriptorNormalized.includes(title));
      });
    }

    if (matches.length === 1) return { release: matches[0] };
    if (matches.length > 1) return { error: 'Matched more than one release. Add the UPC or release ID on this line.' };
    return { error: 'No release matched. Include the release ID, UPC, ISRC, or exact title with the link.' };
  };

  const importBulkPresaveLinks = async () => {
    const rows = bulkImportText
      .split('\n')
      .map((line, index) => {
        const presaveUrl = extractExternalUrl(line);
        return {
          lineNumber: index + 1,
          raw: line.trim(),
          presaveUrl,
          descriptor: presaveUrl ? line.replace(presaveUrl, '').replace(/[,\t|]+/g, ' ').trim() : line.trim(),
        };
      })
      .filter((row) => row.raw);

    if (!rows.length) {
      toast.error('Paste at least one pre-save URL to import.');
      return;
    }

    setBulkImporting(true);
    const usedReleaseIds = new Set();
    const urlOnlyIndexRef = { current: 0 };
    const matchedRows = [];
    const failures = [];

    rows.forEach((row) => {
      if (!row.presaveUrl) {
        failures.push({ ...row, reason: 'No URL found.' });
        return;
      }
      const match = matchBulkImportRow(row, usedReleaseIds, urlOnlyIndexRef);
      if (match.error) {
        failures.push({ ...row, reason: match.error });
        return;
      }
      usedReleaseIds.add(match.release.id);
      matchedRows.push({ ...row, release: match.release });
    });

    const saved = [];
    for (const row of matchedRows) {
      try {
        const { data } = await adminAPI.updatePresaveLinks(row.release.id, {
          external_pre_save_url: row.presaveUrl,
        });
        saved.push({ ...row, release: data || row.release });
        setItems((current) => current.map((item) => (item.id === row.release.id ? { ...item, ...data } : item)));
        setDrafts((current) => ({ ...current, [row.release.id]: getSavedPresaveUrl(data) || row.presaveUrl }));
      } catch (err) {
        failures.push({ ...row, reason: err.response?.data?.detail || 'Could not save this link.' });
      }
    }

    setBulkImportResult({ saved, failures });
    if (saved.length) {
      await loadPresaves();
      toast.success(`Imported ${saved.length} pre-save link${saved.length === 1 ? '' : 's'}.`);
    }
    if (failures.length) {
      toast.error(`${failures.length} line${failures.length === 1 ? '' : 's'} need review.`);
    }
    if (saved.length && !failures.length) {
      setBulkImportText('');
    }
    setBulkImporting(false);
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
              Manage release links and sync store destinations for everyone’s published TRB pre-save campaigns.
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="button" onClick={syncStores} disabled={queueingSync || syncingStores} className="bg-[#66a8ff] text-black hover:bg-[#8abbff]">
              {queueingSync || syncingStores ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
              {syncingStores ? 'Syncing stores…' : 'Sync stores'}
            </Button>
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
        </div>

        {storeSync && storeSync.status !== 'idle' && <div className="mb-6 rounded-xl border border-white/10 bg-white/5 p-4 text-sm text-gray-300" role="status" aria-live="polite">
          {storeSync.status === 'completed' ? 'Store sync complete.' : storeSync.status === 'failed' ? 'Store sync could not finish. Try again.' : 'Syncing missing store destinations. Services fans are waiting for keep being checked.'}
          {' '}{storeSync.processed} / {storeSync.total} checked.
          {storeSync.failed > 0 && ` ${storeSync.failed} failed; select Sync stores to retry.`}
          {storeSync.skipped > 0 && ` ${storeSync.skipped} skipped because their requested links are ready or no music identifier is available.`}
          {syncingStores && <p className="mt-1 text-xs text-gray-400">You can leave this page. The sync continues in the background.</p>}
        </div>}

        <div className="mb-6 grid gap-4 md:grid-cols-4">
          {[
            { label: 'Needs Link', value: summary.missing_presave_links || summary.total_releases || 0, icon: CalendarClock },
            { label: 'Upcoming Releases', value: summary.total_releases || 0, icon: Music2 },
            { label: 'Pre-saves', value: summary.total_signups || 0, icon: Users },
            { label: 'From Date', value: summary.date_floor || 'Today', icon: CalendarClock },
          ].map((stat) => {
            const Icon = stat.icon;
            return (
              <div key={stat.label} className="rounded-2xl border border-white/10 bg-surface p-5">
                <div className="flex items-center justify-between">
                  <p className="text-xs uppercase tracking-[0.2em] text-gray-500">{stat.label}</p>
                  <Icon className="h-4 w-4 text-[#66a8ff]" />
                </div>
                <p className="mt-3 font-unbounded text-2xl text-white">
                  {typeof stat.value === 'number' ? Number(stat.value || 0).toLocaleString() : stat.value}
                </p>
              </div>
            );
          })}
        </div>

        <div className="mb-6 rounded-2xl border border-[#0070f3]/20 bg-[#0070f3]/10 p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-[#9cc7ff]">Import pre-save links</p>
              <h2 className="mt-2 font-unbounded text-xl text-white">Paste external pre-save links in bulk</h2>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-gray-300">
                Use one line per release. Include a release ID, UPC, ISRC, or title next to each FFM/pre-save URL. If you paste only links, they attach top-to-bottom to the current missing-release list.
              </p>
            </div>
            <Button
              type="button"
              onClick={importBulkPresaveLinks}
              disabled={bulkImporting || loading}
              className="bg-[#0070f3] text-white hover:bg-[#328bf6]"
            >
              {bulkImporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileInput className="mr-2 h-4 w-4" />}
              Import Links
            </Button>
          </div>
          <Textarea
            value={bulkImportText}
            onChange={(event) => setBulkImportText(event.target.value)}
            placeholder={'TRB123456789012 https://therecordbase.ffm.to/demonshavenoholdonme\nRelease Title https://therecordbase.ffm.to/...'}
            className="mt-4 min-h-[120px] border-white/10 bg-black/30 font-mono text-sm text-white placeholder:text-gray-600"
          />
          {bulkImportResult && (
            <div className="mt-4 grid gap-3 lg:grid-cols-2">
              <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-4">
                <p className="text-sm font-semibold text-emerald-200">
                  Imported {bulkImportResult.saved.length} link{bulkImportResult.saved.length === 1 ? '' : 's'}
                </p>
                {!!bulkImportResult.saved.length && (
                  <div className="mt-3 max-h-36 space-y-2 overflow-auto text-xs text-emerald-100/80">
                    {bulkImportResult.saved.map((row) => (
                      <p key={`saved-${row.lineNumber}`} className="truncate">
                        Line {row.lineNumber}: {row.release.title || row.release.id}
                      </p>
                    ))}
                  </div>
                )}
              </div>
              <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 p-4">
                <p className="text-sm font-semibold text-amber-200">
                  Needs review: {bulkImportResult.failures.length}
                </p>
                {!!bulkImportResult.failures.length && (
                  <div className="mt-3 max-h-36 space-y-2 overflow-auto text-xs text-amber-100/80">
                    {bulkImportResult.failures.map((row) => (
                      <p key={`failed-${row.lineNumber}`}>
                        Line {row.lineNumber}: {row.reason}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="mb-6 rounded-2xl border border-white/10 bg-surface p-4">
          <div className="grid gap-3 lg:items-center">
            <label className="relative block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search title, artist, owner, UPC, ISRC, or status"
                className="border-white/10 bg-black/30 pl-10 text-white"
              />
            </label>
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
            <p className="mt-2 text-sm text-gray-400">Automatic checks start on release day and stop at four store links, or at three once the release is more than seven days old. Completed campaigns are removed from this queue.</p>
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
                          {release.external_pre_save_url && release.pre_save_url && (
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
                          placeholder="Paste external pre-save URL"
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
