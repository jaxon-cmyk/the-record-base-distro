import { useState, useEffect } from "react";
import { api, errMsg } from "@/b2b/lib/api";
import { Modal, Field, Input, Row } from "@/b2b/pages/admin/AdminTenants";
import { Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";

const GENRES = ["Afrobeats", "Pop", "Hip-Hop", "R&B", "Electronic", "Rock", "Indie", "Country", "Latin", "Classical", "Jazz", "Reggae", "Dance"];

export default function EditReleaseModal({ release, onClose, onSaved }) {
  const [form, setForm] = useState({
    title: "", primary_artist: "", release_type: "single", genre: "Pop",
    release_date: "", upc: "", explicit: false, language: "en",
    territories: ["worldwide"], dsps: [], tracks: [], notes: "",
    cover_art_file_id: null,
  });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (release) {
      setForm({
        title: release.title || "",
        primary_artist: release.primary_artist || "",
        release_type: release.release_type || "single",
        genre: release.genre || "Pop",
        release_date: release.release_date || "",
        upc: release.upc || "",
        explicit: !!release.explicit,
        language: release.language || "en",
        territories: release.territories || ["worldwide"],
        dsps: release.dsps || [],
        tracks: release.tracks || [],
        notes: release.notes || "",
        cover_art_file_id: release.cover_art_file_id || null,
      });
    }
  }, [release]);

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.patch(`/releases/${release.id}`, form);
      toast.success("Release updated.");
      onSaved?.();
      onClose();
    } catch (ex) { toast.error(errMsg(ex)); }
    finally { setBusy(false); }
  };

  const updateTrack = (i, patch) => {
    const next = [...form.tracks]; next[i] = { ...next[i], ...patch };
    setForm({ ...form, tracks: next });
  };
  const removeTrack = (i) => setForm({ ...form, tracks: form.tracks.filter((_, j) => j !== i) });
  const addTrack = () => setForm({ ...form, tracks: [...form.tracks, { title: "", duration_sec: 0, isrc: "" }] });

  if (!release) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-start justify-center p-4 overflow-y-auto" onClick={onClose}>
      <div className="bg-zinc-950 border border-zinc-800 max-w-2xl w-full my-8" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-900">
          <div>
            <div className="text-xs uppercase tracking-[0.2em] text-zinc-500 mb-1">Edit Release</div>
            <h2 className="font-display text-xl tracking-tight">{release.title}</h2>
          </div>
          <button onClick={onClose} className="text-zinc-500 hover:text-white" data-testid="edit-close"><X className="w-5 h-5" /></button>
        </div>
        <form onSubmit={save} className="p-6 space-y-4">
          <Row>
            <Field label="Title"><Input value={form.title} onChange={(v) => setForm({ ...form, title: v })} data-testid="er-title" required /></Field>
            <Field label="Primary Artist"><Input value={form.primary_artist} onChange={(v) => setForm({ ...form, primary_artist: v })} data-testid="er-artist" required /></Field>
          </Row>
          <Row>
            <Field label="Type">
              <select value={form.release_type} onChange={(e) => setForm({ ...form, release_type: e.target.value })} data-testid="er-type"
                className="w-full bg-zinc-900 border border-zinc-800 text-white px-3 py-2.5 text-sm outline-none">
                <option value="single">Single</option><option value="ep">EP</option><option value="album">Album</option>
              </select>
            </Field>
            <Field label="Genre">
              <select value={form.genre} onChange={(e) => setForm({ ...form, genre: e.target.value })} data-testid="er-genre"
                className="w-full bg-zinc-900 border border-zinc-800 text-white px-3 py-2.5 text-sm outline-none">
                {GENRES.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </Field>
          </Row>
          <Row>
            <Field label="Release Date"><Input type="date" value={form.release_date} onChange={(v) => setForm({ ...form, release_date: v })} data-testid="er-date" /></Field>
            <Field label="UPC (optional)"><Input value={form.upc} onChange={(v) => setForm({ ...form, upc: v })} data-testid="er-upc" /></Field>
          </Row>
          <Row>
            <Field label="Language"><Input value={form.language} onChange={(v) => setForm({ ...form, language: v })} data-testid="er-lang" /></Field>
            <Field label="Explicit">
              <label className="flex items-center gap-2 mt-3">
                <input type="checkbox" checked={form.explicit} onChange={(e) => setForm({ ...form, explicit: e.target.checked })} className="accent-white" data-testid="er-explicit" />
                <span className="text-sm text-zinc-300">Contains explicit content</span>
              </label>
            </Field>
          </Row>

          <div>
            <div className="text-sm font-medium text-zinc-300 mb-2 flex items-center justify-between">
              <span>Tracks · {form.tracks.length}</span>
              <button type="button" onClick={addTrack} data-testid="er-add-track" className="text-xs text-zinc-400 hover:text-white inline-flex items-center gap-1">
                <Plus className="w-3.5 h-3.5" /> Add track
              </button>
            </div>
            <div className="space-y-2">
              {form.tracks.map((t, i) => (
                <div key={i} className="border border-zinc-900 bg-[#0A0A0A] p-3 space-y-2" data-testid={`er-track-${i}`}>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono text-zinc-500">Track {i + 1}</span>
                    <button type="button" onClick={() => removeTrack(i)} className="text-zinc-500 hover:text-red-400" data-testid={`er-remove-${i}`}><X className="w-4 h-4" /></button>
                  </div>
                  <Input value={t.title} onChange={(v) => updateTrack(i, { title: v })} placeholder="Track title" data-testid={`er-track-title-${i}`} />
                  <div className="grid grid-cols-2 gap-2">
                    <Input type="number" value={t.duration_sec || 0} onChange={(v) => updateTrack(i, { duration_sec: parseInt(v) || 0 })} placeholder="Duration (s)" />
                    <Input value={t.isrc || ""} onChange={(v) => updateTrack(i, { isrc: v })} placeholder="ISRC" />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <Field label="Notes">
            <textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} data-testid="er-notes"
              className="w-full bg-zinc-900 border border-zinc-800 text-white px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-white" />
          </Field>

          <div className="flex gap-2 pt-2 border-t border-zinc-900">
            <button type="submit" disabled={busy} data-testid="er-save"
              className="bg-white text-black px-6 py-2.5 hover:bg-zinc-200 font-medium inline-flex items-center gap-2">
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              Save Changes
            </button>
            <button type="button" onClick={onClose} className="border border-zinc-700 px-4 py-2.5 text-zinc-300 hover:bg-zinc-900">Cancel</button>
          </div>
        </form>
      </div>
    </div>
  );
}
