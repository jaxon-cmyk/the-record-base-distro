import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, FileCode2, ImageIcon, Loader2, Music2, Plus, Trash2, UploadCloud } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Textarea } from '../../components/ui/textarea';

const defaultTrack = {
  title: 'DDEX Test Track',
  isrc: 'QZTB32668768',
  audio_url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3',
  explicit: false,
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

const initialForm = {
  title: 'DDEX Test Release',
  artist_name: 'TRB Test Artist',
  featured_artist_name: '',
  genre: 'Christian',
  language: 'EN',
  release_date: new Date().toISOString().slice(0, 10),
  upc: '123456789012',
  artwork_url: 'https://picsum.photos/seed/trb-ddex-test/3000/3000',
  relationship_preset: 'the_record_base',
  label_name: 'The Record Base',
  p_line: `${new Date().getFullYear()} The Record Base`,
  c_line: `${new Date().getFullYear()} The Record Base`,
  explicit: false,
  tracks: [{ ...defaultTrack }],
};

function Field({ label, children, helper }) {
  return (
    <label className="block">
      <span className="text-xs uppercase tracking-[0.18em] text-white/45">{label}</span>
      <div className="mt-2">{children}</div>
      {helper && <p className="mt-2 text-xs text-white/40">{helper}</p>}
    </label>
  );
}

function ReadinessList({ title, items }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
      <p className="text-xs uppercase tracking-[0.18em] text-white/45">{title}</p>
      <div className="mt-3 space-y-2 text-sm text-white/70">
        {items?.length ? items.map((item) => <p key={item}>{item}</p>) : <p>None</p>}
      </div>
    </div>
  );
}

export default function AdminDDEXTestCreator() {
  const [form, setForm] = useState(initialForm);
  const [artworkFile, setArtworkFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [errorMessage, setErrorMessage] = useState('');
  const [createdRelease, setCreatedRelease] = useState(null);
  const [readiness, setReadiness] = useState(null);

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const applyRelationshipPreset = (preset) => {
    const nextPreset = relationshipPresets[preset] || relationshipPresets.the_record_base;
    const year = new Date().getFullYear();
    setForm((current) => ({
      ...current,
      relationship_preset: preset,
      label_name: nextPreset.provider,
      p_line: nextPreset.pLine(year),
      c_line: nextPreset.cLine(year),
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

  const updateTrackFile = (index, file) => {
    updateTrack(index, 'audioFile', file || null);
  };

  const addTrack = () => {
    setForm((current) => ({
      ...current,
      tracks: [
        ...current.tracks,
        {
          ...defaultTrack,
          title: `DDEX Test Track ${current.tracks.length + 1}`,
          isrc: '',
          audioFile: null,
        },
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
    setErrorMessage('');
    setCreatedRelease(null);
    setReadiness(null);
    setUploadProgress(0);
    try {
      const payload = {
        ...form,
        explicit: Boolean(form.explicit),
        tracks: form.tracks.map((track) => ({
          title: track.title,
          isrc: track.isrc,
          audio_url: track.audio_url,
          genre: track.genre,
          language: track.language,
          explicit: Boolean(track.explicit),
        })),
      };
      const trackAudioFiles = form.tracks.map((track) => track.audioFile || null);
      const { data } = await adminAPI.createFullDdexTestRelease(payload, artworkFile, trackAudioFiles, setUploadProgress);
      setCreatedRelease(data.release);
      setReadiness(data.readiness);
    } catch (err) {
      console.error('Failed to create DDEX test release:', err);
      const detail = err.response?.data?.detail;
      setErrorMessage(typeof detail === 'string' ? detail : detail?.message || err.message || 'Failed to create DDEX test release.');
      if (detail?.readiness) setReadiness(detail.readiness);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Layout>
      <div className="space-y-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Badge className="border-blue-400/30 bg-blue-400/10 text-blue-200">Internal DDEX sandbox</Badge>
            <h1 className="mt-4 font-unbounded text-3xl font-bold text-white">DDEX Test Creator</h1>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-white/60">
              Create a fake approved release that only exists to test DDEX readiness and the dummy store. These releases are excluded from the real export queue.
            </p>
          </div>
          <Button asChild variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
            <Link to="/admin/ddex">Open DDEX Dashboard</Link>
          </Button>
        </div>

        {errorMessage && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            {errorMessage}
          </div>
        )}

        {createdRelease && (
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5 text-emerald-100">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-5 w-5 text-emerald-300" />
                <div>
                  <p className="font-semibold">DDEX test release created.</p>
                  <p className="mt-1 text-sm text-emerald-100/75">{createdRelease.title} is ready in the DDEX dashboard.</p>
                </div>
              </div>
              <Button asChild className="bg-white text-black hover:bg-white/90">
                <Link to="/admin/ddex">Send to Dummy Store</Link>
              </Button>
            </div>
          </div>
        )}

        <form onSubmit={submit} className="grid gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(360px,0.8fr)]">
          <div className="space-y-6">
            <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
              <div className="mb-5 flex items-center gap-3">
                <FileCode2 className="h-5 w-5 text-blue-200" />
                <h2 className="font-unbounded text-lg font-semibold text-white">Release Details</h2>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Release title">
                  <Input value={form.title} onChange={(event) => updateField('title', event.target.value)} className="border-white/10 bg-black/30 text-white" required />
                </Field>
                <Field label="Primary artist">
                  <Input value={form.artist_name} onChange={(event) => updateField('artist_name', event.target.value)} className="border-white/10 bg-black/30 text-white" required />
                </Field>
                <Field label="Featured artist">
                  <Input value={form.featured_artist_name} onChange={(event) => updateField('featured_artist_name', event.target.value)} className="border-white/10 bg-black/30 text-white" />
                </Field>
                <Field label="Label">
                  <Input value={form.label_name} onChange={(event) => updateField('label_name', event.target.value)} className="border-white/10 bg-black/30 text-white" required />
                </Field>
                <Field label="Genre">
                  <Input value={form.genre} onChange={(event) => updateField('genre', event.target.value)} className="border-white/10 bg-black/30 text-white" required />
                </Field>
                <Field label="Language">
                  <Input value={form.language} onChange={(event) => updateField('language', event.target.value)} className="border-white/10 bg-black/30 text-white" required />
                </Field>
                <Field label="Release date">
                  <Input type="date" value={form.release_date} onChange={(event) => updateField('release_date', event.target.value)} className="border-white/10 bg-black/30 text-white" required />
                </Field>
                <Field label="UPC">
                  <Input value={form.upc} onChange={(event) => updateField('upc', event.target.value)} className="border-white/10 bg-black/30 text-white" required />
                </Field>
              </div>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <Field label="Artwork file" helper="Upload JPG, PNG, or WEBP artwork. URL fallback is still available below.">
                  <div className="rounded-xl border border-dashed border-white/15 bg-black/20 p-4">
                    <div className="flex items-center gap-3">
                      <ImageIcon className="h-5 w-5 text-blue-200" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-white">{artworkFile?.name || 'No artwork file selected'}</p>
                        <p className="text-xs text-white/40">Recommended: 3000x3000 JPG or PNG</p>
                      </div>
                    </div>
                    <Input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(event) => setArtworkFile(event.target.files?.[0] || null)}
                      className="mt-3 border-white/10 bg-black/30 text-white"
                    />
                  </div>
                </Field>
                <Field label="Artwork URL fallback" helper="Used only when no artwork file is attached.">
                  <Input value={form.artwork_url} onChange={(event) => updateField('artwork_url', event.target.value)} className="border-white/10 bg-black/30 text-white" />
                </Field>
              </div>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <Field label="Explicit">
                  <select
                    value={form.explicit ? 'yes' : 'no'}
                    onChange={(event) => updateField('explicit', event.target.value === 'yes')}
                    className="h-10 w-full rounded-md border border-white/10 bg-black/30 px-3 text-sm text-white"
                  >
                    <option value="no">Not explicit</option>
                    <option value="yes">Explicit</option>
                  </select>
                </Field>
              </div>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <Field label="Relationship preset" helper={relationshipPresets[form.relationship_preset]?.helper}>
                  <select value={form.relationship_preset} onChange={(event) => applyRelationshipPreset(event.target.value)} className="h-10 w-full rounded-md border border-white/10 bg-black/30 px-3 text-sm text-white">
                    {Object.entries(relationshipPresets).map(([value, preset]) => <option key={value} value={value}>{preset.label}</option>)}
                  </select>
                </Field>
                <Field label="Provided to YouTube by">
                  <Input value={relationshipPresets[form.relationship_preset]?.provider || form.label_name} readOnly className="border-white/10 bg-black/30 text-white/70" />
                </Field>
                <Field label="P-line">
                  <Input value={form.p_line} onChange={(event) => updateField('p_line', event.target.value)} className="border-white/10 bg-black/30 text-white" required />
                </Field>
                <Field label="C-line">
                  <Input value={form.c_line} onChange={(event) => updateField('c_line', event.target.value)} className="border-white/10 bg-black/30 text-white" required />
                </Field>
              </div>
            </section>

            <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-unbounded text-lg font-semibold text-white">Tracks</h2>
                  <p className="mt-1 text-sm text-white/50">Attach audio files for a real DDEX test package, or use public test URLs for quick sandbox runs.</p>
                </div>
                <Button type="button" onClick={addTrack} variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
                  <Plus className="mr-2 h-4 w-4" />
                  Add Track
                </Button>
              </div>
              <div className="space-y-4">
                {form.tracks.map((track, index) => (
                  <div key={index} className="rounded-xl border border-white/10 bg-black/20 p-4">
                    <div className="mb-4 flex items-center justify-between gap-3">
                      <p className="font-semibold text-white">Track {index + 1}</p>
                      {form.tracks.length > 1 && (
                        <Button type="button" size="sm" variant="ghost" onClick={() => removeTrack(index)} className="text-red-200 hover:bg-red-500/10 hover:text-red-100">
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                    <div className="grid gap-4 md:grid-cols-2">
                      <Field label="Track title">
                        <Input value={track.title} onChange={(event) => updateTrack(index, 'title', event.target.value)} className="border-white/10 bg-black/30 text-white" required />
                      </Field>
                      <Field label="ISRC">
                        <Input value={track.isrc} onChange={(event) => updateTrack(index, 'isrc', event.target.value)} className="border-white/10 bg-black/30 text-white" required />
                      </Field>
                    </div>
                    <div className="mt-4">
                      <Field label="Audio file" helper="Upload WAV, MP3, FLAC, or M4A. This is what the DDEX ZIP will package.">
                        <div className="rounded-xl border border-dashed border-white/15 bg-black/20 p-4">
                          <div className="flex items-center gap-3">
                            <Music2 className="h-5 w-5 text-blue-200" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium text-white">{track.audioFile?.name || `No audio file selected for track ${index + 1}`}</p>
                              <p className="text-xs text-white/40">Max 1GB per track</p>
                            </div>
                          </div>
                          <Input
                            type="file"
                            accept="audio/wav,audio/x-wav,audio/mpeg,audio/flac,audio/mp4,.wav,.mp3,.flac,.m4a"
                            onChange={(event) => updateTrackFile(index, event.target.files?.[0] || null)}
                            className="mt-3 border-white/10 bg-black/30 text-white"
                          />
                        </div>
                      </Field>
                    </div>
                    <div className="mt-4">
                      <Field label="Audio URL fallback">
                        <Textarea value={track.audio_url} onChange={(event) => updateTrack(index, 'audio_url', event.target.value)} className="min-h-[76px] border-white/10 bg-black/30 text-white" />
                      </Field>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          <aside className="space-y-4">
            <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
              <h2 className="font-unbounded text-lg font-semibold text-white">DDEX-only Rules</h2>
              <div className="mt-4 space-y-3 text-sm leading-6 text-white/65">
                <p>This creates a release with status Approved and moderation Cleared so it appears in DDEX Readiness immediately.</p>
                <p>It is marked as a DDEX test release and excluded from the real export queue.</p>
                <p>After creating it, open DDEX and send it to TRB Dummy Store.</p>
              </div>
              <Button type="submit" disabled={loading} className="mt-5 w-full bg-blue-600 text-white hover:bg-blue-500">
                {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <UploadCloud className="mr-2 h-4 w-4" />}
                Create DDEX Test Release
              </Button>
              {loading && (
                <div className="mt-4">
                  <div className="h-2 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full rounded-full bg-blue-400 transition-all" style={{ width: `${uploadProgress}%` }} />
                  </div>
                  <p className="mt-2 text-xs text-white/45">{uploadProgress}% uploaded</p>
                </div>
              )}
            </section>

            {readiness && (
              <section className="space-y-4">
                <div className={`rounded-xl border p-4 ${readiness.package_eligible ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-100' : 'border-amber-500/30 bg-amber-500/10 text-amber-100'}`}>
                  <div className="flex items-center gap-2">
                    {readiness.package_eligible ? <CheckCircle2 className="h-5 w-5" /> : <AlertTriangle className="h-5 w-5" />}
                    <p className="font-semibold capitalize">{(readiness.status || 'unknown').replace(/_/g, ' ')}</p>
                  </div>
                </div>
                <ReadinessList title="Missing metadata" items={readiness.missing_metadata} />
                <ReadinessList title="Missing assets" items={readiness.missing_assets} />
                <ReadinessList title="Missing codes" items={readiness.missing_codes} />
              </section>
            )}
          </aside>
        </form>
      </div>
    </Layout>
  );
}
