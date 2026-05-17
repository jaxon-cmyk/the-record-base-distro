import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Disc3,
  ExternalLink,
  FileAudio,
  Loader2,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { Layout } from '../components/Layout';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Checkbox } from '../components/ui/checkbox';
import { Badge } from '../components/ui/badge';
import { migrationAPI, releasesAPI } from '../lib/api';

const fallbackGenre = 'Other';
const fallbackLanguage = 'English';

function formatDate(value) {
  if (!value) return 'Missing';
  try {
    return new Date(value).toLocaleDateString();
  } catch {
    return value;
  }
}

function releaseKey(release) {
  return release.source_release_id || `${release.title}-${release.upc}`;
}

function getApiErrorMessage(err) {
  const detail = err.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (err.response?.status === 502) {
    return 'The API gateway could not complete the Spotify scan. Try a single Spotify album link first. If that still fails, the backend service logs will show whether Spotify auth or outbound network is failing.';
  }
  if (err.response?.status === 503) {
    return 'Spotify scanning is not configured on the server yet. Add SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET.';
  }
  return 'Could not scan Spotify right now.';
}

function buildReleasePayload(release) {
  const primaryArtists = (release.primary_artists || [])
    .filter((artist) => artist.name)
    .map((artist) => ({
      name: artist.name,
      isNewArtist: false,
      spotifyUri: artist.spotifyUri || artist.spotifyUrl || '',
      appleId: '',
    }));
  const firstArtist = primaryArtists[0] || { name: '', isNewArtist: false, spotifyUri: '', appleId: '' };
  const tracks = (release.tracks || []).map((track, index) => ({
    title: track.title || `Track ${index + 1}`,
    isrc: track.isrc || '',
    ai_usage: 'none',
    lyrics_origin: 'unknown',
    credits: [],
    songwriter_names: [],
  }));

  return {
    title: release.title,
    distribution_mode: 'music',
    genre: fallbackGenre,
    language: fallbackLanguage,
    release_date: release.release_date || release.original_release_date,
    release_time: '00:00',
    primary_artists: primaryArtists.length ? primaryArtists : [firstArtist],
    featured_artists: [],
    spotify_uri: firstArtist.spotifyUri || '',
    is_transfer: true,
    original_release_date: release.original_release_date || release.release_date,
    original_upc: release.upc || release.ean || '',
    original_isrc: release.first_isrc || tracks[0]?.isrc || '',
    upc: release.upc || release.ean || '',
    isrc: release.first_isrc || tracks[0]?.isrc || '',
    tracks,
    rights_certified: true,
    internal_notes: `Transfer draft imported from Spotify. Source release: ${release.spotify_url || release.source_release_id || 'Spotify'}`,
  };
}

export default function TransferUpload() {
  const navigate = useNavigate();
  const [spotifyInput, setSpotifyInput] = useState('');
  const [includeAppearsOn, setIncludeAppearsOn] = useState(false);
  const [scanResult, setScanResult] = useState(null);
  const [selected, setSelected] = useState({});
  const [createdDrafts, setCreatedDrafts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  const releases = scanResult?.releases || [];
  const selectedReleases = useMemo(
    () => releases.filter((release) => selected[releaseKey(release)] && release.ready_for_draft),
    [releases, selected],
  );

  const runScan = async () => {
    setError('');
    setCreatedDrafts([]);
    setLoading(true);
    try {
      const { data } = await migrationAPI.scanSpotify({
        spotify_url: spotifyInput,
        query: spotifyInput,
        include_appears_on: includeAppearsOn,
        max_releases: 8,
      });
      setScanResult(data);
      const nextSelected = {};
      (data.releases || []).forEach((release) => {
        if (release.ready_for_draft) {
          nextSelected[releaseKey(release)] = true;
        }
      });
      setSelected(nextSelected);
    } catch (err) {
      setScanResult(null);
      setSelected({});
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const createDrafts = async () => {
    if (!selectedReleases.length) return;
    setCreating(true);
    setError('');
    const created = [];
    try {
      for (const release of selectedReleases) {
        const { data } = await releasesAPI.create(buildReleasePayload(release));
        created.push({ id: data.id, title: data.title || release.title });
      }
      setCreatedDrafts(created);
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError((typeof detail === 'string' && detail.trim()) || 'One of the transfer drafts could not be created.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <Layout>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 grid gap-6 lg:grid-cols-[1fr_0.8fr] lg:items-end">
          <div>
            <Badge className="mb-4 border-[#66a8ff]/30 bg-[#0070f3]/10 text-[#9fc8ff]">Catalog transfer</Badge>
            <h1 className="font-unbounded text-3xl font-bold text-white">Transfer releases from Spotify metadata.</h1>
            <p className="mt-3 max-w-3xl text-sm leading-7 text-gray-400">
              Paste a Spotify artist, album, or track link. The scanner pulls release titles, UPC/EAN codes, track ISRCs,
              release dates, artwork references, and tracklists, then turns selected items into normal upload drafts.
            </p>
            <p className="mt-3 text-sm text-gray-500">
              Artist scans pull the first 8 album and single results to keep the transfer fast. Use a specific album link for one release.
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-surface p-5">
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-1 h-5 w-5 text-emerald-300" />
              <div>
                <p className="font-semibold text-white">Rights still need review</p>
                <p className="mt-1 text-sm leading-6 text-gray-400">
                  Spotify helps fill metadata. It does not prove ownership or move audio, so every transfer draft still
                  goes through the regular upload and rights checks.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-surface p-5">
          <div className="grid gap-4 lg:grid-cols-[1fr_auto] lg:items-center">
            <div>
              <label className="text-sm font-medium text-white" htmlFor="spotify-migration-input">
                Spotify artist, album, or track link
              </label>
              <Input
                id="spotify-migration-input"
                value={spotifyInput}
                onChange={(event) => setSpotifyInput(event.target.value)}
                placeholder="https://open.spotify.com/artist/..."
                className="mt-2 border-white/10 bg-surface-elevated text-white"
              />
            </div>
            <Button
              type="button"
              onClick={runScan}
              disabled={loading || !spotifyInput.trim()}
              className="bg-[#0070f3] text-white hover:bg-[#328bf6] lg:mt-7"
            >
              {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
              Scan Spotify
            </Button>
          </div>
          <label className="mt-4 flex items-center gap-3 text-sm text-gray-300">
            <Checkbox checked={includeAppearsOn} onCheckedChange={(value) => setIncludeAppearsOn(Boolean(value))} />
            Include appears-on and compilation releases
          </label>
        </div>

        {error && (
          <div className="mt-6 rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">
            <AlertCircle className="mr-2 inline h-4 w-4" />
            {error}
          </div>
        )}

        {scanResult && (
          <div className="mt-8">
            <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff]">Scan results</p>
                <h2 className="mt-1 font-unbounded text-2xl text-white">
                  {scanResult.summary.release_count} releases, {scanResult.summary.track_count} tracks found
                </h2>
                {scanResult.summary.has_more && (
                  <p className="mt-2 text-sm text-amber-200">
                    Showing the first {scanResult.summary.limited_to} releases. Paste a specific Spotify album link for anything missing.
                  </p>
                )}
              </div>
              <Button
                type="button"
                onClick={createDrafts}
                disabled={creating || selectedReleases.length === 0}
                className="bg-emerald-500 text-black hover:bg-emerald-400"
              >
                {creating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Disc3 className="mr-2 h-4 w-4" />}
                Create {selectedReleases.length} Transfer Draft{selectedReleases.length === 1 ? '' : 's'}
              </Button>
            </div>

            <div className="grid gap-4">
              {releases.map((release) => {
                const key = releaseKey(release);
                const checked = Boolean(selected[key]);
                return (
                  <article key={key} className="rounded-2xl border border-white/10 bg-surface p-5">
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="flex gap-4">
                        <Checkbox
                          checked={checked}
                          disabled={!release.ready_for_draft}
                          onCheckedChange={(value) => setSelected((current) => ({ ...current, [key]: Boolean(value) }))}
                          className="mt-1"
                        />
                        {release.artwork_url ? (
                          <img src={release.artwork_url} alt="" className="h-20 w-20 rounded-lg object-cover" />
                        ) : (
                          <div className="flex h-20 w-20 items-center justify-center rounded-lg bg-surface-elevated">
                            <FileAudio className="h-7 w-7 text-gray-500" />
                          </div>
                        )}
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-unbounded text-xl text-white">{release.title}</h3>
                            <Badge className={release.ready_for_draft ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200' : 'border-amber-500/30 bg-amber-500/10 text-amber-200'}>
                              {release.ready_for_draft ? 'Ready' : 'Needs metadata'}
                            </Badge>
                          </div>
                          <p className="mt-2 text-sm text-gray-400">
                            {(release.primary_artists || []).map((artist) => artist.name).filter(Boolean).join(', ') || 'Unknown artist'}
                          </p>
                          <div className="mt-3 flex flex-wrap gap-2 text-xs text-gray-300">
                            <span className="rounded-full border border-white/10 bg-black/20 px-3 py-1">UPC: {release.upc || 'Missing'}</span>
                            <span className="rounded-full border border-white/10 bg-black/20 px-3 py-1">First ISRC: {release.first_isrc || 'Missing'}</span>
                            <span className="rounded-full border border-white/10 bg-black/20 px-3 py-1">Date: {formatDate(release.release_date)}</span>
                            <span className="rounded-full border border-white/10 bg-black/20 px-3 py-1">{release.tracks.length} tracks</span>
                          </div>
                          {release.missing?.length > 0 && (
                            <p className="mt-3 text-sm text-amber-200">Missing: {release.missing.join(', ')}</p>
                          )}
                        </div>
                      </div>
                      {release.spotify_url && (
                        <a href={release.spotify_url} target="_blank" rel="noreferrer" className="inline-flex items-center text-sm text-[#9fc8ff] hover:text-white">
                          Open Spotify
                          <ExternalLink className="ml-2 h-4 w-4" />
                        </a>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}

        {createdDrafts.length > 0 && (
          <div className="mt-8 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-1 h-5 w-5 text-emerald-300" />
              <div className="flex-1">
                <h2 className="font-unbounded text-xl text-white">Transfer drafts created</h2>
                <p className="mt-2 text-sm leading-6 text-emerald-100/80">
                  Finish each draft in the regular upload flow by adding audio, artwork, credits, splits, and final rights confirmation.
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {createdDrafts.map((draft) => (
                    <Button
                      key={draft.id}
                      type="button"
                      variant="outline"
                      onClick={() => navigate(`/upload?releaseId=${encodeURIComponent(draft.id)}`)}
                      className="border-emerald-400/30 text-emerald-100 hover:bg-emerald-500/10"
                    >
                      Continue {draft.title}
                      <ArrowRight className="ml-2 h-4 w-4" />
                    </Button>
                  ))}
                  <Link to="/music">
                    <Button variant="outline" className="border-white/10 text-white hover:bg-white/5">
                      Back to Music Catalog
                    </Button>
                  </Link>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
