import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, History, Loader2, Music2, Search, UploadCloud } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';

function formatConfidence(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return 'N/A';
  return `${Math.round(numeric * 100)}%`;
}

function getStatusClass(status) {
  if (status === 'matched') return 'border-amber-400/30 bg-amber-400/10 text-amber-200';
  if (status === 'passed') return 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200';
  return 'border-red-400/30 bg-red-400/10 text-red-200';
}

function externalIds(metadata = {}) {
  return [
    metadata?.youtube?.vid ? `YouTube ${metadata.youtube.vid}` : '',
    metadata?.spotify?.track?.id ? `Spotify ${metadata.spotify.track.id}` : '',
    metadata?.apple_music?.track?.id ? `Apple Music ${metadata.apple_music.track.id}` : '',
  ].filter(Boolean);
}

function ScanResult({ scan, compact = false }) {
  if (!scan) return null;
  const matched = scan.status === 'matched';
  const externalMetadata = scan.external_metadata || {};
  const youtubeId = externalMetadata?.youtube?.vid;
  const spotifyId = externalMetadata?.spotify?.track?.id;
  const appleId = externalMetadata?.apple_music?.track?.id;
  const relatedMatches = Array.isArray(scan.related_matches) ? scan.related_matches : [];

  return (
    <div className={`rounded-xl border border-white/10 bg-black/20 ${compact ? 'p-4' : 'p-5'}`}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className={`rounded-full border px-3 py-1 text-xs ${getStatusClass(scan.status)}`}>
              {matched ? 'Match found' : scan.status === 'passed' ? 'No match' : 'Unavailable'}
            </span>
            <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-gray-300">
              Confidence {formatConfidence(scan.confidence)}
            </span>
          </div>
          <h3 className="truncate text-lg font-semibold text-white">
            {scan.matched_title || scan.filename || 'ACRCloud scan'}
          </h3>
          {(scan.matched_artist || scan.matched_release) && (
            <p className="mt-1 text-sm text-gray-400">
              {[scan.matched_artist, scan.matched_release].filter(Boolean).join(' · ')}
            </p>
          )}
          <p className="mt-3 text-sm text-gray-300">{scan.reason || 'Scan completed.'}</p>
          {scan.notes && <p className="mt-2 text-xs text-gray-500">Note: {scan.notes}</p>}
        </div>
        <div className="shrink-0 text-xs text-gray-500">
          {scan.created_at ? new Date(scan.created_at).toLocaleString() : ''}
        </div>
      </div>

      {(scan.acrid || youtubeId || spotifyId || appleId) && (
        <div className="mt-4 grid gap-2 text-sm text-gray-300 sm:grid-cols-2">
          {scan.acrid && <p><span className="text-gray-500">ACR ID:</span> {scan.acrid}</p>}
          {youtubeId && <p><span className="text-gray-500">YouTube:</span> {youtubeId}</p>}
          {spotifyId && <p><span className="text-gray-500">Spotify:</span> {spotifyId}</p>}
          {appleId && <p><span className="text-gray-500">Apple Music:</span> {appleId}</p>}
        </div>
      )}

      {relatedMatches.length > 0 && (
        <div className="mt-4 rounded-lg border border-white/10 bg-surface/80 p-3">
          <p className="mb-2 text-xs uppercase tracking-[0.18em] text-gray-500">
            Related Songs
          </p>
          <div className="space-y-2">
            {relatedMatches.slice(0, compact ? 3 : 8).map((match, index) => {
              const ids = externalIds(match.external_metadata || {});
              return (
                <div key={`${match.id || match.title || 'match'}-${index}`} className="rounded-md border border-white/5 bg-black/20 px-3 py-2">
                  <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-white">
                        {match.title || 'Untitled match'}
                      </p>
                      <p className="truncate text-xs text-gray-400">
                        {[match.artist_text, match.release_title].filter(Boolean).join(' · ') || 'No artist metadata'}
                      </p>
                    </div>
                    <span className="shrink-0 text-xs text-gray-500">
                      {formatConfidence(match.score)}
                    </span>
                  </div>
                  {ids.length > 0 && (
                    <p className="mt-1 truncate text-xs text-gray-500">{ids.join(' · ')}</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {scan.shlabs && (
        <div className="mt-4 rounded-lg border border-white/10 bg-surface/80 p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs uppercase tracking-[0.18em] text-gray-500">SH Labs AI Detection</p>
            <span className={`rounded-full border px-3 py-1 text-xs ${scan.shlabs.status === 'ai_detected' ? 'border-amber-400/30 bg-amber-400/10 text-amber-200' : scan.shlabs.status === 'human_likely' ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200' : 'border-red-400/30 bg-red-400/10 text-red-200'}`}>
              {scan.shlabs.status === 'ai_detected' ? 'AI signal — review' : scan.shlabs.status === 'human_likely' ? 'Human-likely' : 'Unavailable'}
            </span>
          </div>
          <p className="text-sm text-gray-300">{scan.shlabs.reason || 'SH Labs detection completed.'}</p>
          <p className="mt-2 text-xs text-gray-500">
            AI probability {formatConfidence(scan.shlabs.probability_ai_generated)}{scan.shlabs.most_likely_ai_type ? ` · likely source ${scan.shlabs.most_likely_ai_type}` : ''}. Manual-review signal only; not a rights or infringement determination.
          </p>
        </div>
      )}

      {Array.isArray(scan.warnings) && scan.warnings.length > 0 && (
        <div className="mt-4 rounded-lg border border-amber-400/20 bg-amber-400/10 px-3 py-2 text-sm text-amber-200">
          {scan.warnings.join(' ')}
        </div>
      )}
    </div>
  );
}

export default function AdminAcrCloudScanner() {
  const [file, setFile] = useState(null);
  const [notes, setNotes] = useState('');
  const [history, setHistory] = useState([]);
  const [configured, setConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [latestScan, setLatestScan] = useState(null);

  const matchedCount = useMemo(() => history.filter((item) => item.status === 'matched').length, [history]);

  const loadScans = async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await adminAPI.getAcrCloudScans();
      setConfigured(Boolean(data?.configured));
      setHistory(Array.isArray(data?.items) ? data.items : []);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not load ACRCloud scanner.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadScans();
  }, []);

  const runScan = async () => {
    if (!file || scanning) return;
    setScanning(true);
    setProgress(0);
    setError('');
    setLatestScan(null);
    try {
      const { data } = await adminAPI.createAcrCloudScan(file, notes, setProgress);
      setLatestScan(data);
      setHistory((current) => [data, ...current.filter((item) => item.id !== data.id)].slice(0, 50));
      setFile(null);
      setNotes('');
      setProgress(0);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not scan that audio file.');
    } finally {
      setScanning(false);
    }
  };

  return (
    <Layout>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.25em] text-[#66a8ff]">ACRCloud</p>
            <h1 className="mt-2 font-unbounded text-2xl font-bold text-white sm:text-3xl">Audio Recognition Scanner</h1>
            <p className="mt-2 max-w-3xl text-sm text-gray-400">
              Upload an audio file and send a short sample to ACRCloud for a one-off recognition scan. Files are removed after the scan completes.
            </p>
          </div>
          <div className="rounded-lg border border-white/10 bg-surface px-4 py-3 text-sm text-gray-300">
            {history.length} recent scans · {matchedCount} matches
          </div>
        </div>

        {error && (
          <div className="mb-6 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {error}
          </div>
        )}

        {!configured && !loading && (
          <div className="mb-6 flex gap-3 rounded-xl border border-amber-400/25 bg-amber-400/10 p-4 text-amber-100">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="font-semibold">ACRCloud is not fully configured.</p>
              <p className="mt-1 text-sm text-amber-100/80">Set ACRCLOUD_HOST, ACRCLOUD_ACCESS_KEY, and ACRCLOUD_ACCESS_SECRET in the backend environment before relying on scans.</p>
            </div>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
          <section className="rounded-xl border border-white/10 bg-surface p-5">
            <div className="mb-5 flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-white/10">
                <UploadCloud className="h-5 w-5 text-white" />
              </div>
              <div>
                <h2 className="font-unbounded text-lg text-white">Scan Audio</h2>
                <p className="text-sm text-gray-400">Supports WAV, MP3, FLAC, M4A, AIFF, and AIF. The backend sends a 15-second sample.</p>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <Label className="text-gray-300">Audio File</Label>
                <Input
                  type="file"
                  accept=".wav,.mp3,.flac,.m4a,.aiff,.aif,audio/*"
                  onChange={(event) => setFile(event.target.files?.[0] || null)}
                  className="mt-1 bg-surface-elevated border-white/10 text-white"
                />
                {file && (
                  <p className="mt-2 text-xs text-gray-500">
                    {file.name} · {(file.size / (1024 * 1024)).toFixed(1)} MB
                  </p>
                )}
              </div>

              <div>
                <Label className="text-gray-300">Notes</Label>
                <Textarea
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Optional context for this scan."
                  className="mt-1 min-h-28 bg-surface-elevated border-white/10 text-white"
                />
              </div>

              {scanning && progress > 0 && (
                <div className="h-2 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full rounded-full bg-[#0070f3] transition-all" style={{ width: `${progress}%` }} />
                </div>
              )}

              <Button
                onClick={runScan}
                disabled={!file || scanning}
                className="w-full bg-[#0070f3] text-white hover:bg-[#328bf6]"
              >
                {scanning ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
                {scanning ? 'Scanning...' : 'Send To ACRCloud'}
              </Button>
            </div>
          </section>

          <section className="rounded-xl border border-white/10 bg-surface p-5">
            <div className="mb-5 flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-white/10">
                {latestScan?.status === 'matched' ? <Music2 className="h-5 w-5 text-amber-200" /> : <CheckCircle2 className="h-5 w-5 text-emerald-300" />}
              </div>
              <div>
                <h2 className="font-unbounded text-lg text-white">Latest Result</h2>
                <p className="text-sm text-gray-400">The newest scan result appears here.</p>
              </div>
            </div>
            {latestScan ? (
              <ScanResult scan={latestScan} />
            ) : (
              <div className="rounded-xl border border-dashed border-white/10 bg-black/20 p-8 text-center">
                <Music2 className="mx-auto mb-3 h-8 w-8 text-gray-500" />
                <p className="text-sm text-gray-400">Upload a song to see the ACRCloud match result.</p>
              </div>
            )}
          </section>
        </div>

        <section className="mt-6 rounded-xl border border-white/10 bg-surface p-5">
          <div className="mb-5 flex items-center gap-3">
            <History className="h-5 w-5 text-[#66a8ff]" />
            <div>
              <h2 className="font-unbounded text-lg text-white">Recent Scans</h2>
              <p className="text-sm text-gray-400">Last 50 ACRCloud checks from the admin scanner.</p>
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-7 w-7 animate-spin text-[#66a8ff]" />
            </div>
          ) : history.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/10 bg-black/20 p-8 text-center text-sm text-gray-400">
              No scans yet.
            </div>
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {history.map((scan) => (
                <ScanResult key={scan.id} scan={scan} compact />
              ))}
            </div>
          )}
        </section>
      </div>
    </Layout>
  );
}
