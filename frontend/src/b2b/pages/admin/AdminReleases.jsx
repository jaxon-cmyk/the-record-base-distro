import { useEffect, useState } from "react";
import { api } from "@/b2b/lib/api";
import { PageHeader } from "@/b2b/components/Layout/DashboardLayout";
import { StatusBadge } from "@/b2b/components/StatusBadge";
import { useAutoRefresh } from "@/b2b/hooks/useAutoRefresh";

const STATUS_FILTERS = ["all", "pending_platform_review", "in_review", "label_approved", "delivering", "live", "rejected"];

export default function AdminReleases() {
  const [releases, setReleases] = useState([]);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");

  const load = () => api.get("/releases").then((r) => setReleases(r.data.releases));
  useEffect(() => { load(); }, []);
  useAutoRefresh(load, 60000);

  const filtered = releases
    .filter((r) => filter === "all" || r.status === filter)
    .filter((r) => !search ||
      r.title?.toLowerCase().includes(search.toLowerCase()) ||
      r.primary_artist?.toLowerCase().includes(search.toLowerCase()) ||
      r.tenant?.name?.toLowerCase().includes(search.toLowerCase()) ||
      r.submitter?.email?.toLowerCase().includes(search.toLowerCase())
    );

  return (
    <div>
      <PageHeader
        title="All Releases"
        subtitle="Every release across every tenant — full audit visibility."
      />
      <div className="p-8 space-y-6">
        <div className="flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title, artist, label, or submitter email…"
            data-testid="ar-search"
            className="md:max-w-md w-full bg-zinc-900 border border-zinc-800 text-white px-3 py-2.5 text-sm outline-none focus:ring-1 focus:ring-white"
          />
          <div className="flex gap-px bg-zinc-900 border border-zinc-900 overflow-x-auto" data-testid="ar-filters">
            {STATUS_FILTERS.map((s) => (
              <button key={s} onClick={() => setFilter(s)} data-testid={`ar-filter-${s}`}
                className={`px-3 py-2 text-xs uppercase tracking-[0.12em] whitespace-nowrap ${filter === s ? "bg-zinc-950 text-white" : "bg-[#0A0A0A] text-zinc-500 hover:text-white"}`}>
                {s === "all" ? "All" : s.replace(/_/g, " ")}
                <span className="font-mono text-zinc-600 ml-2">{s === "all" ? releases.length : releases.filter((r) => r.status === s).length}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="border border-zinc-900 bg-zinc-950">
          <table className="w-full text-sm" data-testid="admin-releases-table">
            <thead className="text-xs uppercase tracking-[0.15em] text-zinc-500 border-b border-zinc-900">
              <tr>
                <Th>Title</Th><Th>Artist</Th><Th>Tenant</Th><Th>Submitted By</Th>
                <Th>Type</Th><Th>Status</Th><Th>Updated</Th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id} className="border-b border-zinc-900 hover:bg-zinc-900/40">
                  <Td><span className="font-medium text-white">{r.title}</span></Td>
                  <Td>{r.primary_artist}</Td>
                  <Td>
                    <div className="text-white">{r.tenant?.name || "—"}</div>
                    <div className="text-xs text-zinc-500 font-mono">{r.tenant?.slug}</div>
                  </Td>
                  <Td>
                    {r.submitter ? (
                      <>
                        <div className="text-zinc-300">{r.submitter.name}</div>
                        <div className="text-xs text-zinc-500 font-mono">{r.submitter.email}</div>
                      </>
                    ) : <span className="text-zinc-600">—</span>}
                  </Td>
                  <Td><span className="font-mono text-xs text-zinc-400">{r.release_type}</span></Td>
                  <Td><StatusBadge status={r.status} /></Td>
                  <Td className="text-xs text-zinc-500">{r.updated_at?.slice(0, 10)}</Td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={7} className="text-center text-zinc-500 py-12 text-sm">No releases match this filter.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
const Th = ({ children }) => <th className="text-left px-6 py-3 font-medium">{children}</th>;
const Td = ({ children, className = "" }) => <td className={`px-6 py-3 align-top ${className}`}>{children}</td>;
