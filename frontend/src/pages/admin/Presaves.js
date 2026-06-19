import { useEffect, useMemo, useState } from 'react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Textarea } from '../../components/ui/textarea';
import { toast } from '../../components/ui/sonner';
import { CalendarClock, CheckCircle2, Copy, ExternalLink, FileInput, Loader2, Music2, RefreshCw, Save, Search, Sparkles, Users } from 'lucide-react';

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
  const [autoFinding, setAutoFinding] = useState(false);
  const [autoFindingId, setAutoFindingId] = useState('');
  const [autoFindProgress, setAutoFindProgress] = useState(null);
  const [autoFindResult, setAutoFindResult] = useState(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('open');
  const [bulkImportText, setBulkImportText] = useState('');
  const [bulkImporting, setBulkImporting] = useState(false);
  const [bulkImportResult, setBulkImportResult] = useState(null);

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
      const savedPresaveUrl = getSavedPresaveUrl(item);
      if (filter === 'open' && !item.pre_save_eligible) return false;
      if (filter === 'missing' && savedPresaveUrl) return false;
      if (filter === 'linked' && !savedPresaveUrl) return false;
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

  const applyAutoFindResult = (data) => {
    const foundResults = (data?.results || []).filter((result) => result.status === 'found' && result.spotify_release_url);
    if (!foundResults.length) return;
    setItems((current) => current.map((item) => {
      const result = foundResults.find((candidate) => candidate.release_id === item.id);
      return result ? { ...item, spotify_release_url: result.spotify_release_url } : item;
    }));
    setDrafts((current) => ({
      ...current,
      ...Object.fromEntries(foundResults.map((result) => [result.release_id, result.spotify_release_url])),
    }));
    setSummary((current) => ({
      ...current,
      spotify_links: Number(current.spotify_links || 0) + foundResults.length,
    }));
  };

  const autoFindOneRelease = async (release, { quiet = false } = {}) => {
    if (!release?.id) return null;
    setAutoFindingId(release.id);
    try {
      const { data } = await adminAPI.autoFindPresaveSpotifyLinks({ releaseId: release.id });
      applyAutoFindResult(data);
      const found = Number(data?.summary?.found || 0);
      if (!quiet) {
        toast.success(found ? 'Spotify link found and saved.' : 'No Spotify link found for that song.');
      }
      return data;
    } catch (err) {
      const message = err.response?.data?.detail || 'Could not auto-find that song.';
      if (!quiet) toast.error(message);
      return {
        summary: { scanned: 1, found: 0, not_found: 0, no_upc: 0, errors: 1 },
        results: [{
          release_id: release.id,
          title: release.title || 'Untitled Release',
          artist_text: getArtistText(release),
          upc: release.upc,
          status: 'error',
          message,
        }],
      };
    } finally {
      setAutoFindingId('');
    }
  };

  const autoFindSpotifyLinks = async () => {
    const targets = filteredItems.filter((item) => item.pre_save_eligible && !item.spotify_release_url);
    if (!targets.length) {
      toast.success('No songs need Spotify helper links in this view.');
      return;
    }

    setAutoFinding(true);
    setAutoFindResult(null);
    setAutoFindProgress({ current: 0, total: targets.length, title: '' });

    const combined = {
      summary: { scanned: 0, found: 0, not_found: 0, no_upc: 0, errors: 0 },
      results: [],
    };

    for (let index = 0; index < targets.length; index += 1) {
      const release = targets[index];
      setAutoFindProgress({ current: index + 1, total: targets.length, title: release.title || 'Untitled Release' });
      const data = await autoFindOneRelease(release, { quiet: true });
      if (data) {
        combined.results.push(...(data.results || []));
        Object.keys(combined.summary).forEach((key) => {
          combined.summary[key] += Number(data.summary?.[key] || 0);
        });
        setAutoFindResult({ ...combined, results: [...combined.results] });
      }
    }

    await loadPresaves();
    const found = Number(combined.summary.found || 0);
    toast.success(found ? `Found and saved ${found} Spotify link${found === 1 ? '' : 's'}.` : 'Auto-find finished. No new Spotify links found yet.');
    setAutoFinding(false);
    setAutoFindProgress(null);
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
              Manage every pre-save campaign and paste the external FFM links as they become available.
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              onClick={autoFindSpotifyLinks}
              disabled={autoFinding || loading}
              className="bg-[#0070f3] text-white hover:bg-[#328bf6]"
            >
              {autoFinding ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
              {autoFindProgress ? `Scanning ${autoFindProgress.current}/${autoFindProgress.total}` : 'Auto-Find One By One'}
            </Button>
            <Button
              type="button"
              onClick={loadPresaves}
              disabled={loading || autoFinding}
              variant="outline"
              className="border-white/10 bg-white/5 text-white hover:bg-white/10"
            >
              {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
              Refresh
            </Button>
          </div>
        </div>

        <div className="mb-6 grid gap-4 md:grid-cols-4">
          {[
            { label: 'Open Campaigns', value: summary.open_campaigns || 0, icon: CalendarClock },
            { label: 'Total Releases', value: summary.total_releases || 0, icon: Music2 },
            { label: 'Pre-saves', value: summary.total_signups || 0, icon: Users },
            { label: 'External Links', value: summary.presave_links || 0, icon: CheckCircle2 },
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

        <div className="mb-6 rounded-2xl border border-[#0070f3]/20 bg-[#0070f3]/10 p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-[#9cc7ff]">Import pre-save links</p>
              <h2 className="mt-2 font-unbounded text-xl text-white">Paste external pre-save links in bulk</h2>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-gray-300">
                Use one line per release. Include a release ID, UPC, ISRC, or title next to each FFM/pre-save URL. If you paste only links, they attach top-to-bottom to the currently filtered missing releases.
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
                ['missing', 'Needs Link'],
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

        {autoFindResult && (
          <div className="mb-6 rounded-2xl border border-[#0070f3]/20 bg-[#0070f3]/10 p-5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-[#9cc7ff]">Spotify auto-find results</p>
                <p className="mt-2 text-sm text-gray-300">
                  Scanned {Number(autoFindResult.summary?.scanned || 0).toLocaleString()} release{Number(autoFindResult.summary?.scanned || 0) === 1 ? '' : 's'}:
                  {' '}{Number(autoFindResult.summary?.found || 0).toLocaleString()} found,
                  {' '}{Number(autoFindResult.summary?.not_found || 0).toLocaleString()} not found,
                  {' '}{Number(autoFindResult.summary?.no_upc || 0).toLocaleString()} missing UPC,
                  {' '}{Number(autoFindResult.summary?.errors || 0).toLocaleString()} errors.
                </p>
                {autoFindProgress?.title && (
                  <p className="mt-1 text-xs text-gray-400">Now scanning: {autoFindProgress.title}</p>
                )}
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setAutoFindResult(null)}
                className="border-white/10 bg-white/5 text-white hover:bg-white/10"
              >
                Dismiss
              </Button>
            </div>
            {!!autoFindResult.results?.length && (
              <div className="mt-4 max-h-72 overflow-auto rounded-xl border border-white/10 bg-black/20">
                {autoFindResult.results.slice(0, 30).map((result) => (
                  <div key={`${result.release_id}-${result.status}`} className="grid gap-2 border-b border-white/10 px-4 py-3 text-sm last:border-b-0 md:grid-cols-[140px_1fr]">
                    <span className={result.status === 'found' ? 'text-emerald-300' : result.status === 'error' ? 'text-red-300' : 'text-gray-300'}>
                      {result.status.replace('_', ' ')}
                    </span>
                    <span className="text-gray-300">
                      {result.title} {result.artist_text ? `by ${result.artist_text}` : ''} {result.upc ? `• UPC ${result.upc}` : ''}
                      {result.source ? ` • ${result.source === 'acrcloud' ? 'ACRCloud' : 'Spotify UPC'}` : ''}
                      {result.spotify_release_url && (
                        <>
                          {' '}•{' '}
                          <a href={result.spotify_release_url} target="_blank" rel="noreferrer" className="text-[#9cc7ff] underline decoration-[#9cc7ff]/30 underline-offset-4">
                            Open Spotify
                          </a>
                        </>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            )}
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

                      <div className="mt-5 grid gap-3 xl:grid-cols-[1fr_auto_auto_auto]">
                        <Input
                          value={draftValue}
                          onChange={(event) => setDrafts((current) => ({ ...current, [release.id]: event.target.value }))}
                          placeholder="Paste external pre-save URL"
                          className="border-white/10 bg-black/30 text-white"
                        />
                        <Button
                          type="button"
                          onClick={async () => {
                            const data = await autoFindOneRelease(release);
                            if (data) setAutoFindResult(data);
                          }}
                          disabled={autoFinding || autoFindingId === release.id || !release.pre_save_eligible}
                          variant="outline"
                          className="border-white/10 bg-white/5 text-white hover:bg-white/10"
                        >
                          {autoFindingId === release.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
                          Find
                        </Button>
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
