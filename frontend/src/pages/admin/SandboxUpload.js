import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Loader2, Plus, Trash2, UploadCloud } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Textarea } from '../../components/ui/textarea';
import { adminAPI, releasesAPI } from '../../lib/api';

const today = new Date().toISOString().slice(0, 10);

const defaultTrack = () => ({
  title: 'Sandbox Track',
  isrc: '',
  explicit: false,
  audioFile: null,
});

const initialForm = {
  title: 'Too Lost Sandbox Test',
  artistName: 'TRB Sandbox Artist',
  genre: 'Pop',
  language: 'EN',
  releaseDate: today,
  releaseTime: '00:00',
  upc: '',
  pLine: `${new Date().getFullYear()} The Record Base`,
  cLine: `${new Date().getFullYear()} The Record Base`,
  notes: 'Too Lost sandbox API test release. Hidden from public catalog.',
  submitToQueue: true,
  tracks: [defaultTrack()],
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
  const [phase, setPhase] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [toolostMessage, setToolostMessage] = useState('');
  const [toolostStatus, setToolostStatus] = useState(null);
  const [toolostTestResult, setToolostTestResult] = useState(null);
  const [createdRelease, setCreatedRelease] = useState(null);

  const loadTooLostStatus = async () => {
    try {
      const { data } = await adminAPI.getTooLostSandboxStatus();
      setToolostStatus(data);
    } catch (error) {
      setToolostMessage(error.response?.data?.detail || error.message || 'Failed to load Too Lost sandbox status.');
    }
  };

  useEffect(() => {
    loadTooLostStatus();
    const params = new URLSearchParams(window.location.search);
    const callbackStatus = params.get('toolost');
    if (callbackStatus === 'connected') {
      setToolostMessage('Too Lost sandbox OAuth connected.');
      window.history.replaceState({}, document.title, window.location.pathname);
    }
    if (callbackStatus === 'error') {
      setToolostMessage(params.get('message') || 'Too Lost sandbox OAuth failed.');
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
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
      setPhase('');
    } catch (error) {
      setErrorMessage(error.response?.data?.detail || error.message || 'Sandbox upload failed.');
      setPhase('');
    } finally {
      setLoading(false);
    }
  };

  const connectTooLost = async () => {
    setToolostLoading(true);
    setToolostMessage('');
    setToolostTestResult(null);
    try {
      const { data } = await adminAPI.getTooLostSandboxAuthorizeUrl();
      window.location.assign(data.authorize_url);
    } catch (error) {
      setToolostMessage(error.response?.data?.detail || error.message || 'Failed to create Too Lost authorization URL.');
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
      setToolostMessage('Too Lost sandbox token refreshed.');
    } catch (error) {
      setToolostMessage(error.response?.data?.detail || error.message || 'Failed to refresh Too Lost sandbox token.');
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
      setToolostMessage('Too Lost sandbox /me test succeeded.');
    } catch (error) {
      setToolostMessage(error.response?.data?.detail || error.message || 'Too Lost sandbox /me test failed.');
    } finally {
      setToolostLoading(false);
    }
  };

  return (
    <Layout>
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-[0.22em] text-[#66a8ff]">Too Lost Sandbox</p>
            <h1 className="mt-2 font-unbounded text-3xl font-bold text-white">Sandbox Upload</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-white/60">
              Create hidden admin-only releases for Too Lost sandbox API testing.
            </p>
          </div>
          <Button asChild variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
            <Link to="/admin/sandbox-test-queue">Sandbox test queue</Link>
          </Button>
        </div>

        <div className="mb-6 rounded-lg border border-white/10 bg-white/[0.03] p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-[0.18em] text-white/45">Sandbox API Credentials</p>
              <h2 className="mt-2 font-unbounded text-xl font-semibold text-white">Too Lost OAuth</h2>
              <p className="mt-2 text-sm text-white/60">
                {toolostStatus?.connected
                  ? 'Connected to the Too Lost sandbox. Use the test button before delivery trials.'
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
            <div className="mt-4 rounded-lg border border-[#0070f3]/30 bg-[#0070f3]/10 p-3 text-sm text-blue-100">{toolostMessage}</div>
          )}
          {toolostTestResult && (
            <pre className="mt-4 max-h-64 overflow-auto rounded-lg border border-white/10 bg-black/30 p-3 text-xs text-white/70">
              {JSON.stringify(toolostTestResult, null, 2)}
            </pre>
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
            <Field label="UPC" helper="Optional. Leave blank to use the normal internal placeholder until Too Lost assigns one.">
              <Input value={form.upc} onChange={(event) => updateField('upc', event.target.value)} className="bg-surface border-white/10 text-white" />
            </Field>
            <Field label="Artwork">
              <Input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => setArtworkFile(event.target.files?.[0] || null)} required className="bg-surface border-white/10 text-white" />
            </Field>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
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
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">{errorMessage}</div>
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
