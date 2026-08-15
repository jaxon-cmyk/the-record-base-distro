import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Loader2, Plus, Send, Trash2, UploadCloud } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Textarea } from '../../components/ui/textarea';
import { adminAPI, releasesAPI } from '../../lib/api';

const today = new Date().toISOString().slice(0, 10);

function sanitizeProviderText(value) {
  return String(value || '')
    .replace(/api-sandbox\.toolost\.com/gi, 'sandbox.delivery-api.internal')
    .replace(/api\.toolost\.com/gi, 'delivery-api.internal')
    .replace(/too\s*lost/gi, 'Delivery API')
    .replace(/toolost/gi, 'provider');
}

function formatProviderJson(value) {
  return sanitizeProviderText(JSON.stringify(value, null, 2));
}

const defaultTrack = () => ({
  title: 'Sandbox Track',
  isrc: '',
  explicit: false,
  audioFile: null,
});

const initialForm = {
  title: 'Delivery API Sandbox Test',
  artistName: 'TRB Sandbox Artist',
  genre: 'Pop',
  language: 'EN',
  releaseDate: today,
  releaseTime: '00:00',
  upc: '',
  pLine: `${new Date().getFullYear()} The Record Base`,
  cLine: `${new Date().getFullYear()} The Record Base`,
  relationshipPreset: 'the_record_base',
  notes: 'Delivery API sandbox API test release. Hidden from public catalog.',
  submitToQueue: true,
  tracks: [defaultTrack()],
};

const relationshipPresets = {
  the_record_base: {
    label: 'The Record Base — distribution platform',
    provider: 'The Record Base',
    pLine: (year) => `${year} [Artist or Artist Label]`,
    cLine: (year) => `${year} [Artist or Artist Label]`,
    helper: 'Distribution-only relationship. The artist or label retains release ownership identity.',
  },
  trb_select: {
    label: 'TRB Select — partnership program',
    provider: 'TRB Select',
    pLine: (year) => `${year} [Artist or Artist Label]`,
    cLine: (year) => `${year} [Artist or Artist Label]`,
    helper: 'Higher-touch partnership. This does not represent an automatic record-label signing.',
  },
  trb_music_group: {
    label: 'TRB Music Group — record label',
    provider: 'TRB Music Group',
    pLine: (year) => `${year} TRB Music Group`,
    cLine: (year) => `${year} TRB Music Group`,
    helper: 'Use only for an artist with an actual TRB Music Group label agreement.',
  },
};

function Field({ label, children, helper }) {
  return (
    <label className="block">
      <span className="text-xs uppercase tracking-[0.18em] text-white/45">{label}</span>
      <div className="mt-2">{children}</div>
      {helper && <p className="mt-2 text-xs text-white/45">{helper}</p>}
    </label>
  );
}

export default function AdminSandboxUpload() {
  const [form, setForm] = useState(initialForm);
  const [artworkFile, setArtworkFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [toolostLoading, setToolostLoading] = useState(false);
  const [exportLoading, setExportLoading] = useState('');
  const [phase, setPhase] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [toolostMessage, setToolostMessage] = useState('');
  const [toolostStatus, setToolostStatus] = useState(null);
  const [toolostTestResult, setToolostTestResult] = useState(null);
  const [sandboxExports, setSandboxExports] = useState({ releases: [], logs: [] });
  const [selectedExportReleaseId, setSelectedExportReleaseId] = useState('');
  const [exportResult, setExportResult] = useState(null);
  const [createdRelease, setCreatedRelease] = useState(null);

  const loadTooLostStatus = async () => {
    try {
      const { data } = await adminAPI.getTooLostSandboxStatus();
      setToolostStatus(data);
    } catch (error) {
      setToolostMessage(error.response?.data?.detail || error.message || 'Failed to load Delivery API sandbox status.');
    }
  };

  const loadSandboxExports = async () => {
    try {
      const { data } = await adminAPI.getTooLostSandboxExports();
      setSandboxExports(data || { releases: [], logs: [] });
      setSelectedExportReleaseId((current) => (
        current && data?.releases?.some((release) => release.id === current)
          ? current
          : data?.releases?.[0]?.id || ''
      ));
    } catch (error) {
      setToolostMessage(error.response?.data?.detail || error.message || 'Failed to load sandbox export releases.');
    }
  };

  useEffect(() => {
    loadTooLostStatus();
    loadSandboxExports();
    const params = new URLSearchParams(window.location.search);
    const callbackStatus = params.get('toolost');
    if (callbackStatus === 'connected') {
      setToolostMessage('Delivery API sandbox OAuth connected.');
      window.history.replaceState({}, document.title, window.location.pathname);
    }
    if (callbackStatus === 'error') {
      setToolostMessage(params.get('message') || 'Delivery API sandbox OAuth failed.');
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const applyRelationshipPreset = (preset) => {
    const nextPreset = relationshipPresets[preset] || relationshipPresets.the_record_base;
    const year = new Date().getFullYear();
    setForm((current) => ({
      ...current,
      relationshipPreset: preset,
      pLine: nextPreset.pLine(year),
      cLine: nextPreset.cLine(year),
    }));
  };

  const updateTrack = (index, field, value) => {
    setForm((current) => ({
      ...current,
      tracks: current.tracks.map((track, trackIndex) => (
        trackIndex === index ? { ...track, [field]: value } : track
      )),
    }));
  };

  const addTrack = () => {
    setForm((current) => ({
      ...current,
      tracks: [
        ...current.tracks,
        { ...defaultTrack(), title: `Sandbox Track ${current.tracks.length + 1}` },
      ],
    }));
  };

  const removeTrack = (index) => {
    setForm((current) => ({
      ...current,
      tracks: current.tracks.filter((_, trackIndex) => trackIndex !== index),
    }));
  };

  const submit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setPhase('Creating hidden sandbox release...');
    setErrorMessage('');
    setCreatedRelease(null);

    try {
      if (!artworkFile) {
        throw new Error('Artwork is required for sandbox queue submission.');
      }
      const missingAudio = form.tracks.findIndex((track) => !track.audioFile);
      if (missingAudio >= 0) {
        throw new Error(`Track ${missingAudio + 1} needs an audio file.`);
      }

      const releasePayload = {
        title: form.title,
        distribution_mode: 'music',
        genre: form.genre,
        language: form.language,
        release_date: form.releaseDate,
        release_time: form.releaseTime,
        primary_artists: [{ name: form.artistName, isNewArtist: true }],
        featured_artists: [],
        producers: [],
        remixers: [],
        upc: form.upc || null,
        p_line: form.pLine,
        c_line: form.cLine,
        rights_certified: true,
        delivery_store_mode: 'all_stores',
        selected_delivery_stores: [],
        tracks: form.tracks.map((track) => ({
          title: track.title,
          isrc: track.isrc || null,
          explicit: Boolean(track.explicit),
          primary_artists: [{ name: form.artistName, isNewArtist: true }],
          featured_artists: [],
          genre: form.genre,
          language: form.language,
          ai_usage: 'none',
        })),
      };

      const { data } = await adminAPI.createSandboxRelease({
        release: releasePayload,
        notes: form.notes,
        relationship_preset: form.relationshipPreset,
      });
      const releaseId = data.id;

      setPhase('Uploading artwork...');
      await releasesAPI.uploadArtwork(releaseId, artworkFile);

      for (let index = 0; index < form.tracks.length; index += 1) {
        setPhase(`Uploading track ${index + 1} audio...`);
        await releasesAPI.uploadTrackAudio(releaseId, index + 1, form.tracks[index].audioFile);
      }

      if (form.submitToQueue) {
        setPhase('Submitting to sandbox test queue...');
        await releasesAPI.submit(releaseId);
      }

      setCreatedRelease({ id: releaseId, submitted: form.submitToQueue });
      await loadSandboxExports();
      setPhase('');
    } catch (error) {
      setErrorMessage(error.response?.data?.detail || error.message || 'Sandbox upload failed.');
      setPhase('');
    } finally {
      setLoading(false);
    }
  };

  const exportSelectedRelease = async () => {
    if (!selectedExportReleaseId) return;
    setExportLoading(selectedExportReleaseId);
    setToolostMessage('');
    setExportResult(null);
    try {
      const { data } = await adminAPI.exportTooLostSandboxRelease(selectedExportReleaseId);
      setExportResult(data);
      setToolostMessage('Sandbox release sent to Delivery API.');
      await loadSandboxExports();
    } catch (error) {
      const detail = error.response?.data?.detail;
      setToolostMessage(
        typeof detail === 'string'
          ? detail
          : detail?.message || error.message || 'Delivery API sandbox export failed.'
      );
      if (detail?.response) {
        setExportResult({ response_payload: detail.response });
      }
    } finally {
      setExportLoading('');
    }
  };

  const selectedExportRelease = sandboxExports.releases.find((release) => release.id === selectedExportReleaseId);

  const connectTooLost = async (mode = 'authorize') => {
    setToolostLoading(true);
    setToolostMessage('');
    setToolostTestResult(null);
    try {
      const { data } = await adminAPI.getTooLostSandboxAuthorizeUrl(mode);
      window.location.assign(data.authorize_url);
    } catch (error) {
      setToolostMessage(error.response?.data?.detail || error.message || 'Failed to create Delivery API authorization URL.');
      setToolostLoading(false);
    }
  };

  const refreshTooLost = async () => {
    setToolostLoading(true);
    setToolostMessage('');
    setToolostTestResult(null);
    try {
      await adminAPI.refreshTooLostSandboxToken();
      await loadTooLostStatus();
      setToolostMessage('Delivery API sandbox token refreshed.');
    } catch (error) {
      setToolostMessage(error.response?.data?.detail || error.message || 'Failed to refresh Delivery API sandbox token.');
    } finally {
      setToolostLoading(false);
    }
  };

  const testTooLost = async () => {
    setToolostLoading(true);
    setToolostMessage('');
    setToolostTestResult(null);
    try {
      const { data } = await adminAPI.testTooLostSandboxMe();
      setToolostTestResult(data.data);
      await loadTooLostStatus();
      setToolostMessage('Delivery API sandbox /me test succeeded.');
    } catch (error) {
      setToolostMessage(error.response?.data?.detail || error.message || 'Delivery API sandbox /me test failed.');
    } finally {
      setToolostLoading(false);
    }
  };

  return (
    <Layout>
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-[0.22em] text-[#66a8ff]">Delivery API Sandbox</p>
            <h1 className="mt-2 font-unbounded text-3xl font-bold text-white">Sandbox Upload</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-white/60">
              Create hidden admin-only releases for Delivery API sandbox API testing.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
              <Link to="/admin/export">Sandbox test queue</Link>
            </Button>
            <Button asChild variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
              <Link to="/admin/export">Sandbox export</Link>
            </Button>
          </div>
        </div>

        <div className="mb-6 rounded-lg border border-white/10 bg-white/[0.03] p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-[0.18em] text-white/45">Sandbox API Credentials</p>
              <h2 className="mt-2 font-unbounded text-xl font-semibold text-white">Delivery API OAuth</h2>
              <p className="mt-2 text-sm text-white/60">
                {toolostStatus?.connected
                  ? 'Connected to the Delivery API sandbox. Use the test button before delivery trials.'
                  : 'Add the client secret to backend.env, restart the API, then connect OAuth.'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={connectTooLost} disabled={toolostLoading || !toolostStatus?.client_id_configured} className="bg-white text-black hover:bg-white/90">
                {toolostLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Connect
              </Button>
              <Button type="button" onClick={testTooLost} disabled={toolostLoading || !toolostStatus?.connected} variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
                Test /me
              </Button>
              <Button type="button" onClick={refreshTooLost} disabled={toolostLoading || !toolostStatus?.connected} variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
                Refresh
              </Button>
            </div>
          </div>

          <div className="mt-4 grid gap-3 text-sm md:grid-cols-2">
            <div className="rounded-lg border border-white/10 bg-black/20 p-3">
              <p className="text-white/45">Client ID</p>
              <p className="mt-1 break-all font-mono text-white">{toolostStatus?.client_id_configured ? 'Configured' : 'Missing'}</p>
            </div>
            <div className="rounded-lg border border-white/10 bg-black/20 p-3">
              <p className="text-white/45">Client Secret</p>
              <p className="mt-1 font-mono text-white">{toolostStatus?.client_secret_configured ? 'Configured' : 'Missing'}</p>
            </div>
            <div className="rounded-lg border border-white/10 bg-black/20 p-3">
              <p className="text-white/45">API Base URL</p>
              <p className="mt-1 break-all font-mono text-white">{toolostStatus?.api_base_url || 'Not loaded'}</p>
            </div>
            <div className="rounded-lg border border-white/10 bg-black/20 p-3">
              <p className="text-white/45">Redirect URI</p>
              <p className="mt-1 break-all font-mono text-white">{toolostStatus?.redirect_uri || 'Not loaded'}</p>
            </div>
          </div>

          {toolostStatus?.token?.expires_at && (
            <p className="mt-3 text-xs text-white/45">Token expires: {toolostStatus.token.expires_at}</p>
          )}
          {toolostMessage && (
            <div className="mt-4 rounded-lg border border-[#0070f3]/30 bg-[#0070f3]/10 p-3 text-sm text-blue-100">{sanitizeProviderText(toolostMessage)}</div>
          )}
          {toolostTestResult && (
            <pre className="mt-4 max-h-64 overflow-auto rounded-lg border border-white/10 bg-black/30 p-3 text-xs text-white/70">
              {formatProviderJson(toolostTestResult)}
            </pre>
          )}
        </div>

        <div className="mb-6 rounded-lg border border-white/10 bg-white/[0.03] p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-[0.18em] text-white/45">Sandbox Export</p>
              <h2 className="mt-2 font-unbounded text-xl font-semibold text-white">Send to Delivery API Sandbox</h2>
              <p className="mt-2 max-w-2xl text-sm text-white/60">
                Test the live Delivery API sandbox API using hidden sandbox releases. This does not mark production releases exported.
              </p>
            </div>
            <Button
              type="button"
              onClick={exportSelectedRelease}
              disabled={!selectedExportReleaseId || !toolostStatus?.connected || Boolean(exportLoading)}
              className="bg-emerald-500 text-black hover:bg-emerald-400"
            >
              {exportLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
              Send export
            </Button>
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,360px)_1fr]">
            <div className="space-y-3">
              {sandboxExports.releases.length === 0 ? (
                <div className="rounded-lg border border-white/10 bg-black/20 p-4 text-sm text-white/60">
                  No hidden sandbox releases are ready yet.
                </div>
              ) : sandboxExports.releases.map((release) => (
                <button
                  key={release.id}
                  type="button"
                  onClick={() => {
                    setSelectedExportReleaseId(release.id);
                    setExportResult(null);
                  }}
                  className={`w-full rounded-lg border p-4 text-left transition ${
                    release.id === selectedExportReleaseId
                      ? 'border-emerald-400/40 bg-emerald-400/10'
                      : 'border-white/10 bg-black/20 hover:bg-white/[0.04]'
                  }`}
                >
                  <p className="font-semibold text-white">{release.title}</p>
                  <p className="mt-1 text-xs text-white/50">{release.primary_artists?.join(', ') || 'No artist'} • {release.status}</p>
                  {release.toolost_sandbox_release_id && (
                    <p className="mt-2 break-all text-xs text-emerald-200">Delivery API ID: {release.toolost_sandbox_release_id}</p>
                  )}
                  {release.toolost_latest_export?.status && (
                    <p className="mt-2 text-xs text-white/45">Last export: {release.toolost_latest_export.status}</p>
                  )}
                </button>
              ))}
            </div>

            <div className="min-w-0 rounded-lg border border-white/10 bg-black/20 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-unbounded text-sm font-semibold text-white">Outgoing payload</h3>
                {selectedExportRelease?.toolost_export_payload && (
                  <span className="text-xs text-white/45">{selectedExportRelease.toolost_export_payload.tracks?.length || 0} track(s)</span>
                )}
              </div>
              <pre className="mt-3 max-h-80 overflow-auto rounded-lg border border-white/10 bg-black/30 p-3 text-xs text-white/70">
                {selectedExportRelease?.toolost_export_payload
                  ? formatProviderJson(selectedExportRelease.toolost_export_payload)
                  : 'Select a sandbox release to preview the Delivery API request.'}
              </pre>
            </div>
          </div>

          {exportResult && (
            <div className="mt-4 rounded-lg border border-white/10 bg-black/20 p-4">
              <h3 className="font-unbounded text-sm font-semibold text-white">Delivery API response</h3>
              <pre className="mt-3 max-h-72 overflow-auto rounded-lg border border-white/10 bg-black/30 p-3 text-xs text-white/70">
                {formatProviderJson(exportResult.response_payload || exportResult)}
              </pre>
            </div>
          )}

          {sandboxExports.logs?.length > 0 && (
            <div className="mt-4 rounded-lg border border-white/10 bg-black/20 p-4">
              <h3 className="font-unbounded text-sm font-semibold text-white">Recent sandbox export attempts</h3>
              <div className="mt-3 space-y-2">
                {sandboxExports.logs.slice(0, 5).map((log) => (
                  <div key={log.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm">
                    <span className="text-white">{log.release_title || log.release_id}</span>
                    <span className={log.status === 'succeeded' ? 'text-emerald-300' : 'text-red-300'}>{log.status}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <form onSubmit={submit} className="space-y-6 rounded-lg border border-white/10 bg-white/[0.03] p-5">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Release title">
              <Input value={form.title} onChange={(event) => updateField('title', event.target.value)} required className="bg-surface border-white/10 text-white" />
            </Field>
            <Field label="Primary artist">
              <Input value={form.artistName} onChange={(event) => updateField('artistName', event.target.value)} required className="bg-surface border-white/10 text-white" />
            </Field>
            <Field label="Genre">
              <Input value={form.genre} onChange={(event) => updateField('genre', event.target.value)} required className="bg-surface border-white/10 text-white" />
            </Field>
            <Field label="Language">
              <Input value={form.language} onChange={(event) => updateField('language', event.target.value)} required className="bg-surface border-white/10 text-white" />
            </Field>
            <Field label="Release date">
              <Input type="date" value={form.releaseDate} onChange={(event) => updateField('releaseDate', event.target.value)} required className="bg-surface border-white/10 text-white" />
            </Field>
            <Field label="Release time UTC">
              <Input type="time" value={form.releaseTime} onChange={(event) => updateField('releaseTime', event.target.value)} className="bg-surface border-white/10 text-white" />
            </Field>
            <Field label="UPC" helper="Optional. Leave blank to use the normal internal placeholder until Delivery API assigns one.">
              <Input value={form.upc} onChange={(event) => updateField('upc', event.target.value)} className="bg-surface border-white/10 text-white" />
            </Field>
            <Field label="Artwork">
              <Input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => setArtworkFile(event.target.files?.[0] || null)} required className="bg-surface border-white/10 text-white" />
            </Field>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Relationship preset" helper={relationshipPresets[form.relationshipPreset]?.helper}>
              <select value={form.relationshipPreset} onChange={(event) => applyRelationshipPreset(event.target.value)} className="flex h-10 w-full rounded-md border border-white/10 bg-surface px-3 py-2 text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#0070f3]">
                {Object.entries(relationshipPresets).map(([value, preset]) => <option key={value} value={value}>{preset.label}</option>)}
              </select>
            </Field>
            <Field label="Provided to YouTube by">
              <Input value={relationshipPresets[form.relationshipPreset]?.provider || 'The Record Base'} readOnly className="bg-surface border-white/10 text-white/70" />
            </Field>
            <Field label="P line">
              <Input value={form.pLine} onChange={(event) => updateField('pLine', event.target.value)} className="bg-surface border-white/10 text-white" />
            </Field>
            <Field label="C line">
              <Input value={form.cLine} onChange={(event) => updateField('cLine', event.target.value)} className="bg-surface border-white/10 text-white" />
            </Field>
          </div>

          <Field label="Internal notes">
            <Textarea value={form.notes} onChange={(event) => updateField('notes', event.target.value)} rows={3} className="bg-surface border-white/10 text-white" />
          </Field>

          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-unbounded text-lg font-semibold text-white">Tracks</h2>
              <Button type="button" onClick={addTrack} variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
                <Plus className="mr-2 h-4 w-4" />
                Add track
              </Button>
            </div>

            {form.tracks.map((track, index) => (
              <div key={index} className="rounded-lg border border-white/10 bg-black/20 p-4">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <p className="text-sm font-semibold text-white">Track {index + 1}</p>
                  {form.tracks.length > 1 && (
                    <Button type="button" size="sm" variant="ghost" onClick={() => removeTrack(index)} className="text-red-300 hover:bg-red-500/10 hover:text-red-200">
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
                <div className="grid gap-4 md:grid-cols-3">
                  <Field label="Title">
                    <Input value={track.title} onChange={(event) => updateTrack(index, 'title', event.target.value)} required className="bg-surface border-white/10 text-white" />
                  </Field>
                  <Field label="ISRC">
                    <Input value={track.isrc} onChange={(event) => updateTrack(index, 'isrc', event.target.value)} className="bg-surface border-white/10 text-white" />
                  </Field>
                  <Field label="Audio">
                    <Input type="file" accept="audio/wav,audio/mpeg,audio/flac,audio/mp4" onChange={(event) => updateTrack(index, 'audioFile', event.target.files?.[0] || null)} required className="bg-surface border-white/10 text-white" />
                  </Field>
                </div>
                <label className="mt-4 flex items-center gap-2 text-sm text-white/70">
                  <input type="checkbox" checked={track.explicit} onChange={(event) => updateTrack(index, 'explicit', event.target.checked)} />
                  Explicit track
                </label>
              </div>
            ))}
          </div>

          <label className="flex items-center gap-2 text-sm text-white/70">
            <input type="checkbox" checked={form.submitToQueue} onChange={(event) => updateField('submitToQueue', event.target.checked)} />
            Submit to Sandbox Test Queue after upload
          </label>

          {errorMessage && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">{sanitizeProviderText(errorMessage)}</div>
          )}

          {createdRelease && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-200">
              <CheckCircle2 className="mr-2 inline h-4 w-4" />
              Sandbox release created: {createdRelease.id}
              {createdRelease.submitted ? ' and submitted to the sandbox queue.' : ' as a hidden draft.'}
            </div>
          )}

          <Button type="submit" disabled={loading} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <UploadCloud className="mr-2 h-4 w-4" />}
            {phase || 'Create sandbox upload'}
          </Button>
        </form>
      </div>
    </Layout>
  );
}
