import { useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { api, errMsg } from "@/b2b/lib/api";
import { PageHeader } from "@/b2b/components/Layout/DashboardLayout";
import { Field, Input } from "@/b2b/pages/admin/AdminTenants";
import { ArrowRight, ArrowLeft, Loader2, Upload, X, Check, Plus, AlertTriangle, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

const DSPS = ["spotify", "apple_music", "youtube_music", "amazon_music", "tidal", "deezer", "tiktok", "soundcloud", "pandora", "audiomack", "boomplay", "beatport"];
const GENRES = ["Afrobeats", "Pop", "Hip-Hop", "R&B", "Electronic", "Rock", "Indie", "Country", "Latin", "Classical", "Jazz", "Reggae"];
const STEPS = ["Basics", "Tracks", "Artwork", "Distribution", "Review"];
const MAX_AUDIO_BYTES = 1 * 1024 * 1024 * 1024;
const MAX_ARTWORK_BYTES = 25 * 1024 * 1024;
const AUDIO_EXTENSIONS = ["wav", "mp3", "flac", "m4a"];
const ARTWORK_EXTENSIONS = ["jpg", "jpeg", "png", "webp"];

function getExtension(file) {
  return (file?.name || "").split(".").pop()?.toLowerCase() || "";
}

function validateAudioFile(file) {
  if (!file) return "Choose an audio file.";
  if (!AUDIO_EXTENSIONS.includes(getExtension(file))) return "Audio must be WAV, MP3, FLAC, or M4A.";
  if (file.size > MAX_AUDIO_BYTES) return "Audio file exceeds the 1GB upload limit.";
  return "";
}

function validateArtworkFile(file) {
  if (!file) return "Choose artwork.";
  if (!ARTWORK_EXTENSIONS.includes(getExtension(file))) return "Artwork must be JPG, PNG, or WEBP.";
  if (file.size > MAX_ARTWORK_BYTES) return "Artwork exceeds the 25MB upload limit.";
  return "";
}

function getReadiness(form) {
  const tracksReady = form.tracks.length > 0 && form.tracks.every((t) => t.title.trim() && t.audio_file_id);
  const checks = [
    { label: "Release title and primary artist", pass: Boolean(form.title.trim() && form.primary_artist.trim()) },
    { label: "At least one track with uploaded audio", pass: tracksReady },
    { label: "Cover artwork attached", pass: Boolean(form.cover_art_file_id) },
    { label: "DSPs and territories selected", pass: form.dsps.length > 0 && form.territories.length > 0 },
    { label: "Rights and AI disclosure certified", pass: Boolean(form.rights_certified && form.ai_disclosure_certified) },
  ];
  return { checks, ready: checks.every((check) => check.pass) };
}

export default function ArtistSubmit() {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingTrack, setUploadingTrack] = useState(null);
  const [form, setForm] = useState({
    title: "", primary_artist: "", release_type: "single", genre: "Pop",
    release_date: new Date().toISOString().slice(0, 10), upc: "", explicit: false, language: "en",
    territories: ["worldwide"],
    dsps: ["spotify", "apple_music", "youtube_music", "amazon_music", "tidal", "deezer"],
    cover_art_file_id: null, cover_art_url: null, cover_art_size: null,
    tracks: [{ title: "", duration_sec: 0, isrc: "", explicit: false, audio_file_id: null, audio_filename: null, audio_size: null }],
    notes: "",
    rights_certified: false,
    ai_disclosure_certified: false,
    contains_ai: false,
    ai_notes: "",
  });

  const uploadCover = async (file) => {
    if (!file) return;
    const validationError = validateArtworkFile(file);
    if (validationError) { toast.error(validationError); return; }
    const fd = new FormData(); fd.append("file", file); fd.append("kind", "cover_art");
    setUploadingCover(true);
    try {
      const { data } = await api.post("/upload", fd, { headers: { "Content-Type": "multipart/form-data" } });
      setForm((current) => ({ ...current, cover_art_file_id: data.file.id, cover_art_url: data.file.original_filename, cover_art_size: file.size }));
      toast.success("Cover art uploaded");
    } catch (e) { toast.error(errMsg(e)); }
    finally { setUploadingCover(false); }
  };

  const uploadAudio = async (idx, file) => {
    if (!file) return;
    const validationError = validateAudioFile(file);
    if (validationError) { toast.error(validationError); return; }
    const fd = new FormData(); fd.append("file", file); fd.append("kind", "audio");
    setUploadingTrack(idx);
    try {
      const { data } = await api.post("/upload", fd, { headers: { "Content-Type": "multipart/form-data" } });
      setForm((current) => {
        const next = [...current.tracks];
        next[idx] = { ...next[idx], audio_file_id: data.file.id, audio_filename: data.file.original_filename, audio_size: file.size };
        return { ...current, tracks: next };
      });
      toast.success(`Audio uploaded: ${data.file.original_filename}`);
    } catch (e) { toast.error(errMsg(e)); }
    finally { setUploadingTrack(null); }
  };

  const submit = async () => {
    const readiness = getReadiness(form);
    if (!readiness.ready) {
      toast.error("Finish the release readiness checklist before submitting.");
      return;
    }
    setBusy(true);
    try {
      const { data } = await api.post("/releases", form);
      // Immediately submit for review
      await api.post(`/releases/${data.release.id}/transition?to=submitted`, { note: "Submitted by artist via wizard" });
      toast.success("Release submitted to your label for review.");
      navigate("/app/artist/releases");
    } catch (e) { toast.error(errMsg(e)); }
    finally { setBusy(false); }
  };

  const canNext = () => {
    if (step === 0) return form.title.trim() && form.primary_artist.trim();
    if (step === 1) return form.tracks.length > 0 && form.tracks.every((t) => t.title.trim() && t.audio_file_id);
    if (step === 2) return Boolean(form.cover_art_file_id);
    if (step === 3) return form.dsps.length > 0 && form.territories.length > 0;
    return true;
  };

  return (
    <div>
      <PageHeader title="Submit New Release" subtitle="Send your music through the label approval pipeline." />
      <div className="p-8 max-w-4xl">
        <Stepper step={step} />

        <ReadinessCard form={form} />

        <div className="mt-8">
          {step === 0 && <StepBasics form={form} setForm={setForm} />}
          {step === 1 && <StepTracks form={form} setForm={setForm} uploadAudio={uploadAudio} uploadingTrack={uploadingTrack} />}
          {step === 2 && <StepArtwork form={form} setForm={setForm} uploadCover={uploadCover} uploadingCover={uploadingCover} />}
          {step === 3 && <StepDist form={form} setForm={setForm} />}
          {step === 4 && <StepReview form={form} />}
        </div>

        <div className="mt-10 flex items-center justify-between border-t border-zinc-900 pt-6">
          <button onClick={() => setStep(Math.max(0, step - 1))} disabled={step === 0} data-testid="w-back"
            className="inline-flex items-center gap-2 text-zinc-400 hover:text-white px-4 py-2 disabled:opacity-30">
            <ArrowLeft className="w-4 h-4" /> Back
          </button>
          {step < STEPS.length - 1 ? (
            <button onClick={() => setStep(step + 1)} disabled={!canNext()} data-testid="w-next"
              className="bg-white text-black px-6 py-2.5 hover:bg-zinc-200 font-medium inline-flex items-center gap-2 disabled:opacity-40">
              Continue <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button onClick={submit} disabled={busy || !getReadiness(form).ready} data-testid="w-submit"
              className="bg-white text-black px-6 py-2.5 hover:bg-zinc-200 font-medium inline-flex items-center gap-2">
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              Submit for Review
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function ReadinessCard({ form }) {
  const { checks, ready } = getReadiness(form);
  return (
    <div className="mt-6 rounded border border-zinc-900 bg-zinc-950/70 p-4" data-testid="b2b-upload-readiness-card">
      <div className="flex items-start gap-3">
        <ShieldCheck className={`mt-0.5 h-5 w-5 ${ready ? "text-emerald-400" : "text-amber-300"}`} />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium text-white">Release readiness</div>
          <p className="mt-1 text-xs text-zinc-500">Matches the TRB upload review gates: metadata, files, rights, and store delivery selections.</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {checks.map((check) => (
              <div key={check.label} className={`flex items-center gap-2 text-xs ${check.pass ? "text-emerald-300" : "text-zinc-500"}`}>
                {check.pass ? <Check className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
                {check.label}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function Stepper({ step }) {
  return (
    <div className="flex items-center gap-4" data-testid="wizard-stepper">
      {STEPS.map((s, i) => (
        <div key={s} className="flex items-center gap-3 flex-1">
          <div className={`w-7 h-7 flex items-center justify-center text-xs font-mono ${i < step ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30" : i === step ? "bg-white text-black" : "bg-zinc-900 text-zinc-500 border border-zinc-800"}`}>
            {i < step ? <Check className="w-3.5 h-3.5" /> : i + 1}
          </div>
          <div className={`text-xs uppercase tracking-[0.15em] ${i === step ? "text-white" : "text-zinc-500"}`}>{s}</div>
          {i < STEPS.length - 1 && <div className="flex-1 h-px bg-zinc-900" />}
        </div>
      ))}
    </div>
  );
}

function StepBasics({ form, setForm }) {
  return (
    <div className="space-y-5">
      <Field label="Release Title"><Input value={form.title} onChange={(v) => setForm({ ...form, title: v })} data-testid="w-title" required /></Field>
      <Field label="Primary Artist"><Input value={form.primary_artist} onChange={(v) => setForm({ ...form, primary_artist: v })} data-testid="w-artist" required /></Field>
      <div className="grid md:grid-cols-3 gap-4">
        <Field label="Type">
          <select value={form.release_type} onChange={(e) => setForm({ ...form, release_type: e.target.value })} data-testid="w-type"
            className="w-full bg-zinc-900 border border-zinc-800 text-white px-3 py-2.5 text-sm outline-none">
            <option value="single">Single</option><option value="ep">EP</option><option value="album">Album</option>
          </select>
        </Field>
        <Field label="Genre">
          <select value={form.genre} onChange={(e) => setForm({ ...form, genre: e.target.value })} data-testid="w-genre"
            className="w-full bg-zinc-900 border border-zinc-800 text-white px-3 py-2.5 text-sm outline-none">
            {GENRES.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </Field>
        <Field label="Release Date">
          <Input type="date" value={form.release_date} onChange={(v) => setForm({ ...form, release_date: v })} data-testid="w-date" />
        </Field>
      </div>
      <div className="flex items-center gap-3">
        <input id="explicit" type="checkbox" checked={form.explicit} onChange={(e) => setForm({ ...form, explicit: e.target.checked })} className="accent-white" data-testid="w-explicit" />
        <label htmlFor="explicit" className="text-sm text-zinc-300">Explicit content</label>
      </div>
    </div>
  );
}

function StepTracks({ form, setForm, uploadAudio, uploadingTrack }) {
  const addTrack = () => setForm({ ...form, tracks: [...form.tracks, { title: "", duration_sec: 0, isrc: "", explicit: false, audio_file_id: null, audio_filename: null, audio_size: null }] });
  const removeTrack = (i) => setForm({ ...form, tracks: form.tracks.filter((_, j) => j !== i) });
  const updateTrack = (i, patch) => {
    const next = [...form.tracks]; next[i] = { ...next[i], ...patch }; setForm({ ...form, tracks: next });
  };
  return (
    <div className="space-y-4">
      {form.tracks.map((t, i) => (
        <div key={i} className="border border-zinc-900 bg-zinc-950 p-5 space-y-3" data-testid={`track-${i}`}>
          <div className="flex items-center justify-between">
            <div className="text-xs uppercase tracking-[0.15em] text-zinc-500 font-mono">Track {i + 1}</div>
            {form.tracks.length > 1 && (
              <button onClick={() => removeTrack(i)} className="text-zinc-500 hover:text-red-400" data-testid={`remove-track-${i}`}><X className="w-4 h-4" /></button>
            )}
          </div>
          <Field label="Title"><Input value={t.title} onChange={(v) => updateTrack(i, { title: v })} data-testid={`track-title-${i}`} required /></Field>
          <div className="grid md:grid-cols-2 gap-4">
            <Field label="Duration (sec)"><Input type="number" value={t.duration_sec} onChange={(v) => updateTrack(i, { duration_sec: parseInt(v) || 0 })} data-testid={`track-dur-${i}`} /></Field>
            <Field label="ISRC (optional)"><Input value={t.isrc} onChange={(v) => updateTrack(i, { isrc: v })} data-testid={`track-isrc-${i}`} /></Field>
          </div>
          <label className="inline-flex items-center gap-2 text-sm text-zinc-300">
            <input type="checkbox" checked={!!t.explicit} onChange={(e) => updateTrack(i, { explicit: e.target.checked })} className="accent-white" data-testid={`track-explicit-${i}`} />
            Track contains explicit lyrics
          </label>
          <div>
            <div className="text-sm font-medium text-zinc-300 mb-1.5">Audio File</div>
            <label className="inline-flex items-center gap-2 border border-zinc-800 bg-zinc-900 px-3 py-2 cursor-pointer hover:border-zinc-700">
              {uploadingTrack === i ? <Loader2 className="w-4 h-4 animate-spin text-zinc-400" /> : t.audio_file_id ? <Check className="w-4 h-4 text-emerald-400" /> : <Upload className="w-4 h-4 text-zinc-400" />}
              <span className="text-sm text-zinc-300">{uploadingTrack === i ? "Uploading audio..." : t.audio_filename || "Choose WAV / MP3 / FLAC / M4A"}</span>
              <input type="file" accept="audio/*" className="hidden" data-testid={`track-audio-${i}`}
                onChange={(e) => uploadAudio(i, e.target.files?.[0])} />
            </label>
          </div>
        </div>
      ))}
      <button onClick={addTrack} data-testid="add-track" className="inline-flex items-center gap-2 border border-zinc-800 px-4 py-2 text-sm text-zinc-300 hover:bg-zinc-900">
        <Plus className="w-4 h-4" /> Add another track
      </button>
    </div>
  );
}

function StepArtwork({ form, setForm, uploadCover, uploadingCover }) {
  return (
    <div className="max-w-md">
      <Field label="Cover Art" hint="3000x3000 recommended. JPG or PNG.">
        <label className="border border-dashed border-zinc-800 hover:border-zinc-600 bg-zinc-950 aspect-square flex flex-col items-center justify-center cursor-pointer transition-colors">
          {uploadingCover ? (
            <div className="text-center px-6">
              <Loader2 className="w-10 h-10 text-zinc-400 mx-auto mb-3 animate-spin" />
              <div className="text-sm text-zinc-300">Uploading artwork...</div>
            </div>
          ) : form.cover_art_file_id ? (
            <div className="text-center px-6">
              <Check className="w-10 h-10 text-emerald-400 mx-auto mb-3" />
              <div className="text-sm text-zinc-300">{form.cover_art_url}</div>
              <div className="text-xs text-zinc-500 mt-2">Click to replace</div>
            </div>
          ) : (
            <>
              <Upload className="w-10 h-10 text-zinc-500 mb-3" />
              <div className="text-sm text-zinc-400">Upload cover art</div>
              <div className="text-xs text-zinc-600 mt-1">JPG, PNG, WEBP up to 25MB · 3000x3000 recommended</div>
            </>
          )}
          <input type="file" accept="image/*" className="hidden" data-testid="w-cover-upload"
            onChange={(e) => uploadCover(e.target.files?.[0])} />
        </label>
      </Field>
    </div>
  );
}

function StepDist({ form, setForm }) {
  const toggle = (dsp) => {
    const has = form.dsps.includes(dsp);
    setForm({ ...form, dsps: has ? form.dsps.filter((d) => d !== dsp) : [...form.dsps, dsp] });
  };
  return (
    <div className="space-y-6">
      <Field label="Territories">
        <div className="flex gap-2 flex-wrap">
          {["worldwide", "US", "EU", "UK", "LATAM", "Africa", "Asia"].map((t) => (
            <button key={t} onClick={() => setForm({ ...form, territories: [t] })} data-testid={`terr-${t}`}
              className={`px-3 py-1.5 text-xs ${form.territories.includes(t) ? "bg-white text-black" : "border border-zinc-800 text-zinc-300 hover:bg-zinc-900"}`}>
              {t}
            </button>
          ))}
        </div>
      </Field>
      <Field label="Digital Service Providers (DSPs)">
        <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
          {DSPS.map((d) => (
            <button key={d} onClick={() => toggle(d)} type="button" data-testid={`dsp-${d}`}
              className={`flex items-center justify-between px-3 py-2.5 text-sm ${form.dsps.includes(d) ? "bg-zinc-900 border border-white text-white" : "border border-zinc-800 text-zinc-400 hover:bg-zinc-900"}`}>
              <span className="capitalize">{d.replace("_", " ")}</span>
              {form.dsps.includes(d) && <Check className="w-4 h-4" />}
            </button>
          ))}
        </div>
      </Field>
      <div className="border border-zinc-900 bg-zinc-950 p-4 space-y-3">
        <div className="text-xs uppercase tracking-[0.15em] text-zinc-500">TRB release certification</div>
        <label className="flex gap-3 text-sm text-zinc-300">
          <input type="checkbox" checked={form.rights_certified} onChange={(e) => setForm({ ...form, rights_certified: e.target.checked })} className="mt-1 accent-white" data-testid="w-rights-certified" />
          <span>I certify this label/artist controls the rights to the audio, artwork, metadata, samples, beats, loops, and visuals being submitted.</span>
        </label>
        <label className="flex gap-3 text-sm text-zinc-300">
          <input type="checkbox" checked={form.ai_disclosure_certified} onChange={(e) => setForm({ ...form, ai_disclosure_certified: e.target.checked })} className="mt-1 accent-white" data-testid="w-ai-certified" />
          <span>I have disclosed AI-generated or AI-assisted content and understand it may need extra review.</span>
        </label>
        <label className="inline-flex items-center gap-2 text-sm text-zinc-300">
          <input type="checkbox" checked={form.contains_ai} onChange={(e) => setForm({ ...form, contains_ai: e.target.checked })} className="accent-white" data-testid="w-contains-ai" />
          This release contains AI-assisted content
        </label>
        {form.contains_ai && (
          <textarea value={form.ai_notes} onChange={(e) => setForm({ ...form, ai_notes: e.target.value })} data-testid="w-ai-notes"
            rows={3} placeholder="Describe the AI tool/license and what it was used for." className="w-full bg-zinc-900 border border-zinc-800 text-white px-3 py-2.5 text-sm outline-none focus:ring-1 focus:ring-white" />
        )}
      </div>
      <Field label="Notes for label (optional)">
        <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} data-testid="w-notes"
          rows={4} className="w-full bg-zinc-900 border border-zinc-800 text-white px-3 py-2.5 text-sm outline-none focus:ring-1 focus:ring-white" />
      </Field>
    </div>
  );
}

function StepReview({ form }) {
  return (
    <div className="space-y-6">
      <div className="border border-zinc-900 bg-zinc-950 p-6">
        <h3 className="font-display text-xl mb-4">{form.title || <span className="text-zinc-600">Untitled</span>}</h3>
        <div className="grid md:grid-cols-2 gap-4 text-sm">
          <Info label="Artist" value={form.primary_artist} />
          <Info label="Type" value={form.release_type} />
          <Info label="Genre" value={form.genre} />
          <Info label="Release Date" value={form.release_date} />
          <Info label="Explicit" value={form.explicit ? "Yes" : "No"} />
          <Info label="Artwork" value={form.cover_art_file_id ? form.cover_art_url || "Attached" : "Missing"} />
          <Info label="Territories" value={form.territories.join(", ")} />
          <Info label="Rights certified" value={form.rights_certified ? "Yes" : "No"} />
          <Info label="AI disclosure" value={form.contains_ai ? (form.ai_notes || "AI-assisted") : "No AI declared"} />
        </div>
      </div>
      <div className="border border-zinc-900 bg-zinc-950 p-6">
        <div className="text-xs uppercase tracking-[0.15em] text-zinc-500 mb-3">Tracks ({form.tracks.length})</div>
        {form.tracks.map((t, i) => (
          <div key={i} className="flex justify-between text-sm py-1.5 border-b border-zinc-900 last:border-0">
            <span className="text-zinc-300">{i + 1}. {t.title || <span className="text-zinc-600">Untitled</span>}</span>
            <span className="font-mono text-xs text-zinc-500">
              {t.audio_file_id ? "✓ audio" : "no audio"} · {t.explicit ? "explicit" : "clean"} · {t.duration_sec}s
            </span>
          </div>
        ))}
      </div>
      <div className="border border-zinc-900 bg-zinc-950 p-6">
        <div className="text-xs uppercase tracking-[0.15em] text-zinc-500 mb-3">Distribution</div>
        <div className="flex flex-wrap gap-1">
          {form.dsps.map((d) => <span key={d} className="bg-zinc-900 px-2 py-0.5 text-[11px] font-mono text-zinc-400 capitalize">{d.replace("_", " ")}</span>)}
        </div>
      </div>
    </div>
  );
}
function Info({ label, value }) {
  return <div><div className="text-[10px] uppercase tracking-[0.15em] text-zinc-500 mb-1">{label}</div><div className="text-zinc-300 capitalize">{value || "—"}</div></div>;
}
