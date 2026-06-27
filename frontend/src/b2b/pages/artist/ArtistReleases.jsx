import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, errMsg } from "@/b2b/lib/api";
import { PageHeader } from "@/b2b/components/Layout/DashboardLayout";
import { StatusBadge } from "@/b2b/components/StatusBadge";
import { Modal } from "@/b2b/pages/admin/AdminTenants";
import EditReleaseModal from "@/b2b/components/EditReleaseModal";
import { useAutoRefresh } from "@/b2b/hooks/useAutoRefresh";
import { Plus, Eye, Send, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";

export default function ArtistReleases() {
  const [releases, setReleases] = useState([]);
  const [open, setOpen] = useState(null);
  const [editing, setEditing] = useState(null);

  const load = () => api.get("/releases").then((r) => setReleases(r.data.releases));
  useEffect(() => { load(); }, []);
  useAutoRefresh(load, 60000);

  const submit = async (rid) => {
    try {
      await api.post(`/releases/${rid}/transition?to=submitted`, { note: "Submitted for label review" });
      toast.success("Submitted for review.");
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

  const canEdit = (r) => ["draft", "rejected"].includes(r.status);
  const canDelete = (r) => ["draft", "rejected"].includes(r.status);

  return (
    <div>
      <PageHeader
        title="My Releases"
        action={
          <Link to="/app/artist/submit" data-testid="ar-new-release"
            className="inline-flex items-center gap-2 bg-white text-black px-4 py-2 hover:bg-zinc-200 font-medium text-sm">
            <Plus className="w-4 h-4" /> New Release
          </Link>
        }
      />
      <div className="p-8">
        <div className="border border-zinc-900 bg-zinc-950">
          <table className="w-full text-sm" data-testid="ar-releases-table">
            <thead className="text-xs uppercase tracking-[0.15em] text-zinc-500 border-b border-zinc-900">
              <tr><Th>Title</Th><Th>Type</Th><Th>Genre</Th><Th>Status</Th><Th>Updated</Th><Th></Th></tr>
            </thead>
            <tbody>
              {releases.map((r) => (
                <tr key={r.id} className="border-b border-zinc-900 hover:bg-zinc-900/40">
                  <Td><span className="font-medium text-white">{r.title}</span></Td>
                  <Td><span className="font-mono text-xs text-zinc-400">{r.release_type}</span></Td>
                  <Td className="text-zinc-400">{r.genre}</Td>
                  <Td><StatusBadge status={r.status} /></Td>
                  <Td className="text-xs text-zinc-500">{r.updated_at?.slice(0, 10)}</Td>
                  <Td>
                    <button onClick={() => setOpen(r)} data-testid={`ar-open-${r.id.slice(0, 8)}`}
                      className="inline-flex items-center gap-1 text-zinc-300 hover:text-white text-xs">
                      <Eye className="w-3.5 h-3.5" /> Open
                    </button>
                  </Td>
                </tr>
              ))}
              {releases.length === 0 && <tr><td colSpan={6} className="text-center text-zinc-500 py-12">No releases yet.</td></tr>}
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
              <Info label="Status" value={<StatusBadge status={open.status} />} />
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
              </div>
            </div>
            <div>
              <div className="text-xs uppercase tracking-[0.15em] text-zinc-500 mb-2">History</div>
              <div className="space-y-1 max-h-32 overflow-y-auto">
                {(open.history || []).slice().reverse().map((h, i) => (
                  <div key={i} className="text-xs text-zinc-500 font-mono">
                    {h.at?.slice(0, 16).replace("T", " ")} · {h.action}
                  </div>
                ))}
              </div>
            </div>
            {(open.status === "draft" || open.status === "rejected") && (
              <div className="border-t border-zinc-900 pt-4 flex flex-wrap gap-2">
                <button onClick={() => submit(open.id)} data-testid="ar-submit-release"
                  className="bg-white text-black px-4 py-2 text-sm font-medium hover:bg-zinc-200 inline-flex items-center gap-2">
                  <Send className="w-4 h-4" /> Submit for Review
                </button>
                {canEdit(open) && (
                  <button onClick={() => { setEditing(open); setOpen(null); }} data-testid="ar-edit"
                    className="border border-zinc-700 text-white px-4 py-2 text-sm hover:bg-zinc-900 inline-flex items-center gap-2">
                    <Pencil className="w-4 h-4" /> Edit
                  </button>
                )}
                {canDelete(open) && (
                  <button onClick={() => deleteRelease(open)} data-testid="ar-delete"
                    className="border border-red-500/40 text-red-400 px-4 py-2 text-sm hover:bg-red-500/10 inline-flex items-center gap-2">
                    <Trash2 className="w-4 h-4" /> Delete
                  </button>
                )}
              </div>
            )}
          </div>
        </Modal>
      )}

      {editing && <EditReleaseModal release={editing} onClose={() => setEditing(null)} onSaved={load} />}
    </div>
  );
}
function Info({ label, value }) {
  return <div><div className="text-[10px] uppercase tracking-[0.15em] text-zinc-500 mb-1">{label}</div><div className="text-zinc-300">{value}</div></div>;
}
const Th = ({ children }) => <th className="text-left px-6 py-3 font-medium">{children}</th>;
const Td = ({ children, className = "" }) => <td className={`px-6 py-3 ${className}`}>{children}</td>;
