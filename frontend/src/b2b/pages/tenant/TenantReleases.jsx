import { useEffect, useState } from "react";
import { api, errMsg } from "@/b2b/lib/api";
import { useAuth } from "@/b2b/contexts/AuthContext";
import { PageHeader } from "@/b2b/components/Layout/DashboardLayout";
import { StatusBadge } from "@/b2b/components/StatusBadge";
import { Modal } from "@/b2b/pages/admin/AdminTenants";
import EditReleaseModal from "@/b2b/components/EditReleaseModal";
import { useAutoRefresh } from "@/b2b/hooks/useAutoRefresh";
import { Check, X, Loader2, ExternalLink, Eye, Pencil, Trash2, RefreshCw } from "lucide-react";
import { toast } from "sonner";

const TENANT_ACTIONS = {
  tenant_admin: {
    submitted: [["in_review", "Begin Review", "default"], ["rejected", "Reject", "danger"]],
    in_review: [["label_approved", "Approve as A&R", "primary"], ["rejected", "Reject", "danger"]],
  },
  tenant_super_admin: {
    submitted: [["in_review", "Begin Review", "default"], ["rejected", "Reject", "danger"]],
    in_review: [["label_approved", "Approve", "primary"], ["rejected", "Reject", "danger"]],
    label_approved: [["pending_platform_review", "Send to The Record Base", "primary"], ["rejected", "Reject", "danger"]],
  },
};

export default function TenantReleases() {
  const { user } = useAuth();
  const [releases, setReleases] = useState([]);
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState(null);
  const [editing, setEditing] = useState(null);

  const load = () => api.get("/releases").then((r) => setReleases(r.data.releases));
  useEffect(() => { load(); }, []);
  useAutoRefresh(load, 60000);

  const filtered = filter === "all" ? releases : releases.filter((r) => r.status === filter);
  const actions = TENANT_ACTIONS[user.role] || {};

  const doTransition = async (rid, to) => {
    try {
      await api.post(`/releases/${rid}/transition?to=${to}`, { note: "" });
      toast.success(`Moved to ${to.replace(/_/g, " ")}`);
      load();
      setOpen(null);
    } catch (e) { toast.error(errMsg(e)); }
  };

  const deleteRelease = async (r) => {
    if (!window.confirm(`Delete "${r.title}"? This cannot be undone.`)) return;
    try {
      await api.delete(`/releases/${r.id}`);
      toast.success("Release deleted.");
      load();
      setOpen(null);
    } catch (e) { toast.error(errMsg(e)); }
  };

  const canDelete = (r) => {
    if (user.role === "tenant_super_admin") return true;
    if (user.role === "tenant_admin") return ["draft", "submitted", "rejected"].includes(r.status);
    return false;
  };

  const counts = ["submitted", "in_review", "label_approved", "pending_platform_review", "delivering", "live", "rejected"]
    .map((s) => [s, releases.filter((r) => r.status === s).length]);

  return (
    <div>
      <PageHeader title="Releases" subtitle="Review, approve, and distribute catalog." />
      <div className="p-8 space-y-6">
        <div className="flex gap-px bg-zinc-900 border border-zinc-900 overflow-x-auto" data-testid="release-filters">
          <FilterTab active={filter === "all"} onClick={() => setFilter("all")} label="All" count={releases.length} />
          {counts.map(([s, c]) => (
            <FilterTab key={s} active={filter === s} onClick={() => setFilter(s)} label={s.replace("_", " ")} count={c} />
          ))}
        </div>

        <div className="border border-zinc-900 bg-zinc-950">
          <table className="w-full text-sm" data-testid="tenant-releases-table">
            <thead className="text-xs uppercase tracking-[0.15em] text-zinc-500 border-b border-zinc-900">
              <tr><Th>Title</Th><Th>Artist</Th><Th>Type</Th><Th>Genre</Th><Th>Status</Th><Th>Updated</Th><Th></Th></tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id} className="border-b border-zinc-900 hover:bg-zinc-900/40">
                  <Td><span className="font-medium text-white">{r.title}</span></Td>
                  <Td>{r.primary_artist}</Td>
                  <Td><span className="font-mono text-xs text-zinc-400">{r.release_type}</span></Td>
                  <Td className="text-zinc-400">{r.genre}</Td>
                  <Td><StatusBadge status={r.status} /></Td>
                  <Td className="text-xs text-zinc-500">{r.updated_at?.slice(0, 10)}</Td>
                  <Td>
                    <button onClick={() => setOpen(r)} data-testid={`open-release-${r.id.slice(0, 8)}`}
                      className="inline-flex items-center gap-1 text-zinc-300 hover:text-white text-xs">
                      <Eye className="w-3.5 h-3.5" /> Open
                    </button>
                  </Td>
                </tr>
              ))}
              {filtered.length === 0 && <tr><td colSpan={7} className="text-center text-zinc-500 py-12">No releases match this filter.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {open && (
        <Modal title={open.title} onClose={() => setOpen(null)}>
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-4">
              <Info label="Artist" value={open.primary_artist} />
              <Info label="Type" value={open.release_type} />
              <Info label="Genre" value={open.genre} />
              <Info label="Language" value={open.language} />
              <Info label="Release Date" value={open.release_date || "—"} />
              <Info label="Explicit" value={open.explicit ? "Yes" : "No"} />
            </div>
            <div>
              <div className="text-xs uppercase tracking-[0.15em] text-zinc-500 mb-2">Tracks</div>
              <div className="border border-zinc-900">
                {(open.tracks || []).map((t, i) => (
                  <div key={i} className="flex justify-between px-3 py-2 border-b border-zinc-900 last:border-0">
                    <span className="text-zinc-300">{i + 1}. {t.title}</span>
                    <span className="font-mono text-zinc-500 text-xs">{t.duration_sec || 0}s</span>
                  </div>
                ))}
                {(open.tracks || []).length === 0 && <div className="px-3 py-3 text-zinc-500 text-xs">No tracks defined</div>}
              </div>
            </div>
            <div>
              <div className="text-xs uppercase tracking-[0.15em] text-zinc-500 mb-2">DSPs</div>
              <div className="flex flex-wrap gap-1">
                {(open.dsps || []).map((d) => <span key={d} className="bg-zinc-900 px-2 py-0.5 text-[11px] font-mono text-zinc-400">{d}</span>)}
              </div>
            </div>
            <div>
              <div className="text-xs uppercase tracking-[0.15em] text-zinc-500 mb-2">Status & History</div>
              <div className="flex items-center gap-3 mb-3"><StatusBadge status={open.status} /></div>
              <div className="space-y-1 max-h-32 overflow-y-auto">
                {(open.history || []).slice().reverse().map((h, i) => (
                  <div key={i} className="text-xs text-zinc-500 font-mono">
                    {h.at?.slice(0, 16).replace("T", " ")} · <span className="text-zinc-300">{h.by_name}</span> · {h.action}
                  </div>
                ))}
              </div>
            </div>
            {(actions[open.status] || []).length > 0 && (
              <div className="border-t border-zinc-900 pt-4 flex flex-wrap gap-2">
                {actions[open.status].map(([to, label, kind]) => (
                  <button key={to} onClick={() => doTransition(open.id, to)} data-testid={`action-${to}`}
                    className={kind === "danger"
                      ? "border border-red-500/40 text-red-400 px-4 py-2 text-sm hover:bg-red-500/10"
                      : kind === "primary"
                      ? "bg-white text-black px-4 py-2 text-sm font-medium hover:bg-zinc-200"
                      : "border border-zinc-700 text-white px-4 py-2 text-sm hover:bg-zinc-900"}>
                    {label}
                  </button>
                ))}
              </div>
            )}
            <div className="border-t border-zinc-900 pt-4 flex flex-wrap gap-2">
              <button onClick={() => { setEditing(open); setOpen(null); }} data-testid="action-edit"
                className="inline-flex items-center gap-2 border border-zinc-700 text-white px-4 py-2 text-sm hover:bg-zinc-900">
                <Pencil className="w-4 h-4" /> Edit on Artist's Behalf
              </button>
              {canDelete(open) && (
                <button onClick={() => deleteRelease(open)} data-testid="action-delete"
                  className="inline-flex items-center gap-2 border border-red-500/40 text-red-400 px-4 py-2 text-sm hover:bg-red-500/10">
                  <Trash2 className="w-4 h-4" /> Delete Release
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}

      {editing && <EditReleaseModal release={editing} onClose={() => setEditing(null)} onSaved={load} />}
    </div>
  );
}

function FilterTab({ active, onClick, label, count }) {
  return (
    <button onClick={onClick} data-testid={`filter-${label.toLowerCase().replace(/\s+/g, "-")}`}
      className={`px-4 py-3 text-xs uppercase tracking-[0.12em] flex items-center gap-2 ${active ? "bg-zinc-950 text-white" : "bg-[#0A0A0A] text-zinc-500 hover:text-white"}`}>
      {label} <span className="font-mono text-zinc-600">{count}</span>
    </button>
  );
}
function Info({ label, value }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-[0.15em] text-zinc-500 mb-1">{label}</div>
      <div className="text-zinc-300">{value}</div>
    </div>
  );
}
const Th = ({ children }) => <th className="text-left px-6 py-3 font-medium">{children}</th>;
const Td = ({ children, className = "" }) => <td className={`px-6 py-3 ${className}`}>{children}</td>;
