import { useCallback, useEffect, useState } from "react";
import { api, errMsg, BACKEND_URL } from "@/b2b/lib/api";
import { PageHeader, StatTile } from "@/b2b/components/Layout/DashboardLayout";
import { StatusBadge } from "@/b2b/components/StatusBadge";
import EditReleaseModal from "@/b2b/components/EditReleaseModal";
import { useAutoRefresh } from "@/b2b/hooks/useAutoRefresh";
import { Check, X, Send, Music, AlertTriangle, Image as ImageIcon, Globe, RefreshCw, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";

/**
 * Super Admin (TRB) Platform Review queue.
 * Final QC layer for releases that tenants have already QC'd & approved.
 */
export default function AdminPlatformReview() {
  const [releases, setReleases] = useState([]);
  const [selected, setSelected] = useState(null);
  const [note, setNote] = useState("");
  const [editing, setEditing] = useState(null);
  const [syncing, setSyncing] = useState(false);

  const load = useCallback(() => api.get("/releases?status=pending_platform_review").then((r) => {
    setReleases(r.data.releases);
    setSelected((current) => current || r.data.releases[0] || null);
  }), []);
  useEffect(() => { load(); }, [load]);
  useAutoRefresh(load, 60000);

  const reloadSelected = useCallback(async (releaseId) => {
    if (!releaseId) return;
    const { data } = await api.get(`/releases/${releaseId}`);
    setSelected(data.release || null);
  }, []);

  const transition = async (to) => {
    if (!selected) return;
    try {
      await api.post(`/releases/${selected.id}/transition?to=${to}`, { note });
      toast.success(to === "delivering" ? "Sent to DSPs. Will mark live when delivery confirms." :
        to === "live" ? "Marked live." : `Moved to ${to.replace(/_/g, " ")}`);
      setNote("");
      const next = releases.filter((r) => r.id !== selected.id);
      setSelected(next[0] || null);
      load();
    } catch (e) { toast.error(errMsg(e)); }
  };

  const resyncTrb = async () => {
    if (!selected) return;
    setSyncing(true);
    try {
      await api.post(`/trb/sync/${selected.id}`);
      toast.success("Release re-synced to TRB.");
      await Promise.all([load(), reloadSelected(selected.id)]);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSyncing(false);
    }
  };

  const deleteRelease = async () => {
    if (!selected) return;
    if (!window.confirm(`Delete "${selected.title}"? This cannot be undone.`)) return;
    try {
      await api.delete(`/releases/${selected.id}`);
      toast.success("Release deleted.");
      setSelected(null);
      await load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  return (
    <div>
      <PageHeader
        title="Platform Review"
        subtitle="Final QC queue. These releases have been approved by their label and are waiting on The Record Base."
      />
      <div className="p-8 space-y-6">
        <div className="grid grid-cols-3 gap-px bg-zinc-900 border border-zinc-900">
          <StatTile label="In Queue" value={releases.length} hint="Awaiting platform QC" />
          <StatTile label="Oldest" value={releases[releases.length - 1]?.updated_at?.slice(0, 10) || "—"} />
          <StatTile label="Avg. SLA" value="< 24h" hint="From label submission" />
        </div>

        <div className="grid lg:grid-cols-[360px_1fr] gap-px bg-zinc-900 border border-zinc-900 min-h-[500px]">
          <div className="bg-[#0A0A0A]">
            <div className="px-4 py-3 border-b border-zinc-900 text-xs uppercase tracking-[0.18em] text-zinc-500 flex items-center justify-between">
              <span>Queue</span><span className="font-mono">{releases.length}</span>
            </div>
            <div className="divide-y divide-zinc-900 max-h-[600px] overflow-y-auto" data-testid="pr-queue">
              {releases.length === 0 && (
                <div className="px-4 py-12 text-center text-zinc-500 text-sm">
                  Nothing waiting for platform review.
                </div>
              )}
              {releases.map((r) => (
                <button key={r.id} onClick={() => setSelected(r)} data-testid={`pr-item-${r.id.slice(0, 8)}`}
                  className={`w-full text-left px-4 py-3 hover:bg-zinc-900 transition-colors ${selected?.id === r.id ? "bg-zinc-900 border-l-2 border-white" : "border-l-2 border-transparent"}`}>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-medium text-white truncate">{r.title}</span>
                  </div>
                  <div className="text-xs text-zinc-500 truncate">
                    {r.primary_artist} · <span className="text-zinc-400">{r.tenant?.name || "—"}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="bg-[#0A0A0A] p-8">
            {!selected ? (
              <div className="text-center py-24 text-zinc-500">
                <Globe className="w-12 h-12 mx-auto mb-4 opacity-30" />
                <p>Nothing selected.</p>
              </div>
            ) : (
              <div className="space-y-6" data-testid="pr-detail">
                <div className="flex items-start justify-between gap-4 border-b border-zinc-900 pb-6">
                  <div>
                    <div className="text-xs uppercase tracking-[0.18em] text-zinc-500 mb-2">
                      {selected.release_type} · <span className="text-zinc-300">{selected.tenant?.name}</span>
                    </div>
                    <h2 className="font-display text-3xl tracking-tight font-light">{selected.title}</h2>
                    <div className="text-zinc-400 mt-1">{selected.primary_artist}</div>
                  </div>
                  <StatusBadge status={selected.status} />
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <Info label="Genre" value={selected.genre} />
                  <Info label="Language" value={selected.language} />
                  <Info label="Release Date" value={selected.release_date || "—"} />
                  <Info label="Explicit" value={selected.explicit ? "Yes" : "No"} />
                </div>

                {selected.submitter && (
                  <div className="border border-zinc-900 bg-zinc-950 p-4">
                    <div className="text-[10px] uppercase tracking-[0.18em] text-zinc-500 mb-2">Submitter</div>
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 bg-zinc-900 flex items-center justify-center text-sm font-medium">
                        {selected.submitter.name?.[0]?.toUpperCase()}
                      </div>
                      <div className="text-sm">
                        <div className="text-white">{selected.submitter.name}</div>
                        <div className="font-mono text-xs text-zinc-500">{selected.submitter.email} · {selected.submitter.role}</div>
                      </div>
                    </div>
                  </div>
                )}

                <div>
                  <div className="text-xs uppercase tracking-[0.18em] text-zinc-500 mb-3">Tracks · {(selected.tracks || []).length}</div>
                  <div className="border border-zinc-900 bg-zinc-950">
                    {(selected.tracks || []).map((t, i) => (
                      <div key={i} className="flex items-center justify-between px-4 py-3 border-b border-zinc-900 last:border-0">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="font-mono text-xs text-zinc-500 w-6">{String(i + 1).padStart(2, "0")}</span>
                          <Music className="w-4 h-4 text-zinc-500 flex-shrink-0" />
                          <div className="min-w-0">
                            <div className="text-zinc-200 truncate">{t.title}</div>
                            <div className="text-xs text-zinc-500">{t.duration_sec || 0}s · ISRC: {t.isrc || "—"}</div>
                          </div>
                        </div>
                        {t.audio_file_id ? (
                          <audio controls src={`${BACKEND_URL}/api/b2b/files/${t.audio_file_id}`} className="h-8 max-w-[260px]" />
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-amber-400"><AlertTriangle className="w-3.5 h-3.5" /> No audio</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-xs uppercase tracking-[0.18em] text-zinc-500 mb-3">Cover Art</div>
                  {selected.cover_art_file_id ? (
                    <img src={`${BACKEND_URL}/api/b2b/files/${selected.cover_art_file_id}`} alt="cover" className="w-32 h-32 object-cover border border-zinc-900" />
                  ) : (
                    <div className="w-32 h-32 border border-dashed border-zinc-800 bg-zinc-950 flex flex-col items-center justify-center text-xs text-zinc-500 text-center px-3">
                      <ImageIcon className="w-6 h-6 mb-1" /> No cover
                    </div>
                  )}
                </div>

                <div className="border-t border-zinc-900 pt-6 space-y-3">
                  <div>
                    <div className="text-xs uppercase tracking-[0.18em] text-zinc-500 mb-2">Platform Note</div>
                    <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} data-testid="pr-note"
                      placeholder="Optional reason for rejection or delivery instructions"
                      className="w-full bg-zinc-900 border border-zinc-800 text-white px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-white" />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => transition("delivering")} data-testid="pr-approve"
                      className="bg-white text-black px-4 py-2 text-sm font-medium hover:bg-zinc-200 inline-flex items-center gap-2">
                      <Send className="w-4 h-4" /> Approve & Send to TRB
                    </button>
                    <button onClick={() => transition("rejected")} data-testid="pr-reject"
                      className="border border-red-500/40 text-red-400 px-4 py-2 text-sm hover:bg-red-500/10 inline-flex items-center gap-2">
                      <X className="w-4 h-4" /> Reject Back to Label
                    </button>
                    <button onClick={() => transition("live")} data-testid="pr-live"
                      className="border border-zinc-700 text-zinc-300 px-4 py-2 text-sm hover:bg-zinc-900 inline-flex items-center gap-2">
                      <Check className="w-4 h-4" /> Skip → Mark Live
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-3 border-t border-zinc-900">
                    <button onClick={resyncTrb} disabled={syncing} data-testid="pr-resync"
                      className="border border-cyan-500/40 text-cyan-300 px-4 py-2 text-sm hover:bg-cyan-500/10 inline-flex items-center gap-2 disabled:opacity-60">
                      <RefreshCw className={`w-4 h-4 ${syncing ? "animate-spin" : ""}`} />
                      Re-sync to The Record Base
                    </button>
                    <button onClick={() => setEditing(selected)} data-testid="pr-edit"
                      className="border border-zinc-700 text-white px-4 py-2 text-sm hover:bg-zinc-900 inline-flex items-center gap-2">
                      <Pencil className="w-4 h-4" /> Edit
                    </button>
                    <button onClick={deleteRelease} data-testid="pr-delete"
                      className="border border-red-500/40 text-red-400 px-4 py-2 text-sm hover:bg-red-500/10 inline-flex items-center gap-2">
                      <Trash2 className="w-4 h-4" /> Delete
                    </button>
                  </div>

                  {/* TRB sync status display */}
                  {selected.trb_sync_status && (
                    <div className="mt-3 border border-zinc-900 bg-zinc-950 p-3 text-xs font-mono">
                      <div className="flex items-center gap-3 mb-2">
                        <span className="uppercase tracking-[0.15em] text-zinc-500">TRB sync:</span>
                        <TrbBadge status={selected.trb_sync_status} />
                        {selected.trb_release_id && (
                          <span className="text-zinc-400">id: <span className="text-zinc-200">{selected.trb_release_id.slice(0, 8)}…</span></span>
                        )}
                      </div>
                      {(selected.trb_last_response?.steps || []).map((s, i) => (
                        <div key={i} className="flex items-center gap-3 text-zinc-500">
                          <span className={s.code >= 200 && s.code < 300 ? "text-emerald-400" : "text-red-400"}>
                            {s.code >= 200 && s.code < 300 ? "✓" : "✗"}
                          </span>
                          <span className="text-zinc-300 w-32">{s.step}</span>
                          <span>HTTP {s.code}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      {editing && <EditReleaseModal release={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reloadSelected(selected.id); load(); }} />}
    </div>
  );
}

function Info({ label, value }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-[0.18em] text-zinc-500 mb-1">{label}</div>
      <div className="text-zinc-200 text-sm capitalize">{value}</div>
    </div>
  );
}

function TrbBadge({ status }) {
  const map = {
    sent: "bg-emerald-500/15 text-emerald-400",
    partial: "bg-amber-500/15 text-amber-400",
    error: "bg-red-500/15 text-red-400",
    mocked: "bg-zinc-800 text-zinc-400",
  };
  return <span className={`px-2 py-0.5 ${map[status] || "bg-zinc-800 text-zinc-300"}`}>{status}</span>;
}
