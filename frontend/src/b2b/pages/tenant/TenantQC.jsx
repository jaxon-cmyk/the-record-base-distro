import { useCallback, useEffect, useState } from "react";
import { api, errMsg, BACKEND_URL } from "@/b2b/lib/api";
import { useAuth } from "@/b2b/contexts/AuthContext";
import { PageHeader, StatTile } from "@/b2b/components/Layout/DashboardLayout";
import { StatusBadge } from "@/b2b/components/StatusBadge";
import { useAutoRefresh } from "@/b2b/hooks/useAutoRefresh";
import { Check, X, Send, Music, AlertTriangle, ShieldCheck, Image as ImageIcon } from "lucide-react";
import { toast } from "sonner";

/**
 * Tenant Super Admin QC Dashboard
 * Quality control queue for releases sitting at label_approved (or earlier)
 * before they're sent up to The Record Base for platform review.
 */
export default function TenantQC() {
  const { tenant } = useAuth();
  const [releases, setReleases] = useState([]);
  const [selected, setSelected] = useState(null);
  const [note, setNote] = useState("");

  const load = useCallback(() => api.get("/releases").then((r) => {
    const queue = r.data.releases.filter((x) =>
      ["submitted", "in_review", "label_approved"].includes(x.status)
    );
    setReleases(queue);
    setSelected((current) => current || queue[0] || null);
  }), []);
  useEffect(() => { load(); }, [load]);
  useAutoRefresh(load, 60000);

  const transition = async (to) => {
    if (!selected) return;
    try {
      await api.post(`/releases/${selected.id}/transition?to=${to}`, { note });
      toast.success(to === "pending_platform_review" ? "Sent to The Record Base." : `Moved to ${to.replace(/_/g, " ")}`);
      setNote("");
      const next = releases.filter((r) => r.id !== selected.id);
      setSelected(next[0] || null);
      load();
    } catch (e) { toast.error(errMsg(e)); }
  };

  const counts = {
    submitted: releases.filter((r) => r.status === "submitted").length,
    in_review: releases.filter((r) => r.status === "in_review").length,
    label_approved: releases.filter((r) => r.status === "label_approved").length,
  };

  return (
    <div>
      <PageHeader
        title="QC Dashboard"
        subtitle={`Quality-control releases before sending them to The Record Base${tenant?.name ? ` from ${tenant.name}` : ""}.`}
      />
      <div className="p-8 space-y-6">
        <div className="grid grid-cols-3 gap-px bg-zinc-900 border border-zinc-900">
          <StatTile label="Awaiting A&R" value={counts.submitted} hint="Submitted by artists" />
          <StatTile label="In A&R Review" value={counts.in_review} hint="With your team" />
          <StatTile label="Ready for QC" value={counts.label_approved} hint="Approved by A&R" />
        </div>

        <div className="grid lg:grid-cols-[360px_1fr] gap-px bg-zinc-900 border border-zinc-900 min-h-[500px]">
          {/* Queue */}
          <div className="bg-[#0A0A0A]">
            <div className="px-4 py-3 border-b border-zinc-900 text-xs uppercase tracking-[0.18em] text-zinc-500 flex items-center justify-between">
              <span>Queue</span><span className="font-mono">{releases.length}</span>
            </div>
            <div className="divide-y divide-zinc-900 max-h-[600px] overflow-y-auto" data-testid="qc-queue">
              {releases.length === 0 && (
                <div className="px-4 py-12 text-center text-zinc-500 text-sm">
                  Inbox zero. Nothing waiting for QC.
                </div>
              )}
              {releases.map((r) => (
                <button key={r.id} onClick={() => setSelected(r)} data-testid={`qc-item-${r.id.slice(0, 8)}`}
                  className={`w-full text-left px-4 py-3 hover:bg-zinc-900 transition-colors ${selected?.id === r.id ? "bg-zinc-900 border-l-2 border-white" : "border-l-2 border-transparent"}`}>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-medium text-white truncate">{r.title}</span>
                    <StatusBadge status={r.status} />
                  </div>
                  <div className="text-xs text-zinc-500 truncate">
                    {r.primary_artist} · {r.submitter?.email || "—"}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Detail */}
          <div className="bg-[#0A0A0A] p-8">
            {!selected ? (
              <div className="text-center py-24 text-zinc-500">
                <ShieldCheck className="w-12 h-12 mx-auto mb-4 opacity-30" />
                <p>Select a release on the left to begin QC.</p>
              </div>
            ) : (
              <div className="space-y-6" data-testid="qc-detail">
                <div className="flex items-start justify-between gap-4 border-b border-zinc-900 pb-6">
                  <div>
                    <div className="text-xs uppercase tracking-[0.18em] text-zinc-500 mb-2">{selected.release_type}</div>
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

                {/* Submitter card */}
                {selected.submitter && (
                  <div className="border border-zinc-900 bg-zinc-950 p-4">
                    <div className="text-[10px] uppercase tracking-[0.18em] text-zinc-500 mb-2">Submitted By</div>
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 bg-zinc-900 flex items-center justify-center text-sm font-medium">
                        {selected.submitter.name?.[0]?.toUpperCase()}
                      </div>
                      <div className="text-sm">
                        <div className="text-white">{selected.submitter.name}</div>
                        <div className="font-mono text-xs text-zinc-500">{selected.submitter.email}</div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Tracks */}
                <div>
                  <div className="text-xs uppercase tracking-[0.18em] text-zinc-500 mb-3 flex items-center justify-between">
                    <span>Tracks · {(selected.tracks || []).length}</span>
                  </div>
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
                          <audio controls src={`${BACKEND_URL}/api/b2b/files/${t.audio_file_id}`} className="h-8 max-w-[260px]" data-testid={`qc-audio-${i}`} />
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-amber-400">
                            <AlertTriangle className="w-3.5 h-3.5" /> No audio
                          </span>
                        )}
                      </div>
                    ))}
                    {(selected.tracks || []).length === 0 && (
                      <div className="px-4 py-6 text-zinc-500 text-sm">No tracks attached.</div>
                    )}
                  </div>
                </div>

                {/* Artwork */}
                <div>
                  <div className="text-xs uppercase tracking-[0.18em] text-zinc-500 mb-3">Cover Art</div>
                  {selected.cover_art_file_id ? (
                    <img src={`${BACKEND_URL}/api/b2b/files/${selected.cover_art_file_id}`} alt="cover"
                      className="w-32 h-32 object-cover border border-zinc-900" data-testid="qc-cover" />
                  ) : (
                    <div className="w-32 h-32 border border-dashed border-zinc-800 bg-zinc-950 flex flex-col items-center justify-center text-xs text-zinc-500 text-center px-3">
                      <ImageIcon className="w-6 h-6 mb-1" /> No cover
                    </div>
                  )}
                </div>

                {/* DSPs */}
                <div>
                  <div className="text-xs uppercase tracking-[0.18em] text-zinc-500 mb-2">Target DSPs</div>
                  <div className="flex flex-wrap gap-1">
                    {(selected.dsps || []).map((d) => (
                      <span key={d} className="bg-zinc-900 px-2 py-0.5 text-[11px] font-mono text-zinc-400 capitalize">{d.replace(/_/g, " ")}</span>
                    ))}
                  </div>
                </div>

                {/* Note + Actions */}
                <div className="border-t border-zinc-900 pt-6 space-y-3">
                  <div>
                    <div className="text-xs uppercase tracking-[0.18em] text-zinc-500 mb-2">QC Note (optional)</div>
                    <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} data-testid="qc-note"
                      placeholder="Reason for rejection, mastering feedback, metadata issues…"
                      className="w-full bg-zinc-900 border border-zinc-800 text-white px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-white" />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {selected.status === "submitted" && (
                      <button onClick={() => transition("in_review")} data-testid="qc-begin"
                        className="border border-zinc-700 text-white px-4 py-2 text-sm hover:bg-zinc-900">
                        Begin Review
                      </button>
                    )}
                    {selected.status === "in_review" && (
                      <button onClick={() => transition("label_approved")} data-testid="qc-label-approve"
                        className="bg-violet-500/20 border border-violet-500/40 text-violet-200 px-4 py-2 text-sm hover:bg-violet-500/30 inline-flex items-center gap-2">
                        <Check className="w-4 h-4" /> Approve as Label
                      </button>
                    )}
                    {selected.status === "label_approved" && (
                      <button onClick={() => transition("pending_platform_review")} data-testid="qc-send-platform"
                        className="bg-white text-black px-4 py-2 text-sm font-medium hover:bg-zinc-200 inline-flex items-center gap-2">
                        <Send className="w-4 h-4" /> Send to The Record Base
                      </button>
                    )}
                    <button onClick={() => transition("rejected")} data-testid="qc-reject"
                      className="border border-red-500/40 text-red-400 px-4 py-2 text-sm hover:bg-red-500/10 inline-flex items-center gap-2">
                      <X className="w-4 h-4" /> Reject
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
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
