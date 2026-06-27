import { useEffect, useState } from "react";
import { api, errMsg } from "@/b2b/lib/api";
import { PageHeader } from "@/b2b/components/Layout/DashboardLayout";
import { Mail, ExternalLink, Loader2 } from "lucide-react";
import { useAutoRefresh } from "@/b2b/hooks/useAutoRefresh";
import { toast } from "sonner";

const STATUS_TABS = [
  { id: "all", label: "All" },
  { id: "new", label: "New" },
  { id: "contacted", label: "Contacted" },
  { id: "won", label: "Won" },
  { id: "lost", label: "Lost" },
];

const STATUS_STYLES = {
  new: "bg-blue-500/15 text-blue-400",
  contacted: "bg-amber-500/15 text-amber-400",
  won: "bg-emerald-500/15 text-emerald-400",
  lost: "bg-zinc-800 text-zinc-400",
};

export default function AdminLeads() {
  const [leads, setLeads] = useState([]);
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState(null);

  const load = () => api.get("/admin/leads").then((r) => setLeads(r.data.leads));
  useEffect(() => { load(); }, []);
  useAutoRefresh(load, 60000);

  const setStatus = async (id, status) => {
    try {
      await api.patch(`/admin/leads/${id}`, { status });
      toast.success(`Marked ${status}`);
      load();
      setOpen(null);
    } catch (e) { toast.error(errMsg(e)); }
  };

  const filtered = filter === "all" ? leads : leads.filter((l) => (l.status || "new") === filter);
  const counts = STATUS_TABS.map((t) => ({ ...t, count: t.id === "all" ? leads.length : leads.filter((l) => (l.status || "new") === t.id).length }));

  return (
    <div>
      <PageHeader title="Sales Leads" subtitle="Inbound 'Talk to Sales' inquiries from the public pricing page." />
      <div className="p-8 space-y-6">
        <div className="flex gap-px bg-zinc-900 border border-zinc-900 w-fit" data-testid="lead-filters">
          {counts.map((t) => (
            <button key={t.id} onClick={() => setFilter(t.id)} data-testid={`lead-filter-${t.id}`}
              className={`px-4 py-3 text-xs uppercase tracking-[0.12em] flex items-center gap-2 ${filter === t.id ? "bg-zinc-950 text-white" : "bg-[#0A0A0A] text-zinc-500 hover:text-white"}`}>
              {t.label} <span className="font-mono text-zinc-600">{t.count}</span>
            </button>
          ))}
        </div>

        <div className="border border-zinc-900 bg-zinc-950">
          <table className="w-full text-sm" data-testid="leads-table">
            <thead className="text-xs uppercase tracking-[0.15em] text-zinc-500 border-b border-zinc-900">
              <tr><Th>Company</Th><Th>Contact</Th><Th>Email</Th><Th>Plan</Th><Th>Roster</Th><Th>Status</Th><Th>Received</Th><Th></Th></tr>
            </thead>
            <tbody>
              {filtered.map((l) => (
                <tr key={l.id} className="border-b border-zinc-900 hover:bg-zinc-900/40 cursor-pointer" onClick={() => setOpen(l)} data-testid={`lead-row-${l.id.slice(0, 8)}`}>
                  <Td><span className="font-medium text-white">{l.company}</span></Td>
                  <Td>{l.name}</Td>
                  <Td className="font-mono text-xs text-zinc-400">{l.email}</Td>
                  <Td><span className="font-mono text-xs text-zinc-400">{l.plan || "—"}</span></Td>
                  <Td className="text-zinc-400 text-xs">{l.roster_size || "—"}</Td>
                  <Td><span className={`px-2 py-0.5 text-[11px] ${STATUS_STYLES[l.status] || STATUS_STYLES.new}`}>{l.status || "new"}</span></Td>
                  <Td className="text-xs text-zinc-500">{l.created_at?.slice(0, 10)}</Td>
                  <Td><ExternalLink className="w-3.5 h-3.5 text-zinc-500" /></Td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={8} className="text-center text-zinc-500 py-16 text-sm">
                  No leads in this view. They'll appear here when prospects submit the Talk to Sales form on /pricing.
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {open && <LeadModal lead={open} onClose={() => setOpen(null)} onSetStatus={setStatus} />}
    </div>
  );
}

function LeadModal({ lead, onClose, onSetStatus }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-zinc-950 border border-zinc-800 max-w-lg w-full" onClick={(e) => e.stopPropagation()}>
        <div className="px-6 py-4 border-b border-zinc-900">
          <div className="text-xs uppercase tracking-[0.2em] text-zinc-500 mb-1">Lead</div>
          <h2 className="font-display text-2xl tracking-tight">{lead.company}</h2>
        </div>
        <div className="p-6 space-y-4 text-sm">
          <div className="grid grid-cols-2 gap-4">
            <Info label="Contact" value={lead.name} />
            <Info label="Email"
              value={<a href={`mailto:${lead.email}`} className="text-white hover:underline inline-flex items-center gap-1"><Mail className="w-3 h-3" />{lead.email}</a>} />
            <Info label="Plan" value={lead.plan || "Not specified"} />
            <Info label="Status" value={lead.status || "new"} />
            <Info label="Roster size" value={lead.roster_size || "—"} />
            <Info label="Monthly releases" value={lead.monthly_releases || "—"} />
          </div>
          {lead.message && (
            <div>
              <div className="text-[10px] uppercase tracking-[0.15em] text-zinc-500 mb-2">Message</div>
              <div className="border border-zinc-900 bg-[#0A0A0A] p-3 text-zinc-300 whitespace-pre-wrap">{lead.message}</div>
            </div>
          )}
          <div className="border-t border-zinc-900 pt-4">
            <div className="text-[10px] uppercase tracking-[0.15em] text-zinc-500 mb-2">Update Status</div>
            <div className="flex gap-2 flex-wrap">
              {["new", "contacted", "won", "lost"].map((s) => (
                <button key={s} onClick={() => onSetStatus(lead.id, s)} data-testid={`set-status-${s}`}
                  className={`px-3 py-1.5 text-xs ${lead.status === s ? "bg-white text-black" : "border border-zinc-800 text-zinc-300 hover:bg-zinc-900"}`}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
function Info({ label, value }) {
  return <div><div className="text-[10px] uppercase tracking-[0.15em] text-zinc-500 mb-1">{label}</div><div className="text-zinc-300">{value}</div></div>;
}
const Th = ({ children }) => <th className="text-left px-6 py-3 font-medium">{children}</th>;
const Td = ({ children, className = "" }) => <td className={`px-6 py-3 ${className}`}>{children}</td>;
