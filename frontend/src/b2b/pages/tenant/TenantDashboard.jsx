import { useEffect, useState } from "react";
import { api, errMsg } from "@/b2b/lib/api";
import { useAuth } from "@/b2b/contexts/AuthContext";
import { PageHeader, StatTile } from "@/b2b/components/Layout/DashboardLayout";
import { StatusBadge } from "@/b2b/components/StatusBadge";
import { useAutoRefresh } from "@/b2b/hooks/useAutoRefresh";

export default function TenantDashboard() {
  const { tenant } = useAuth();
  const [stats, setStats] = useState(null);
  const [recent, setRecent] = useState([]);
  const accent = tenant?.branding?.accent_color || "#FAFAFA";

  const load = () => {
    api.get("/tenant/stats").then((r) => setStats(r.data));
    api.get("/releases").then((r) => setRecent(r.data.releases.slice(0, 6)));
  };
  useEffect(() => { load(); }, []);
  useAutoRefresh(load, 60000);

  return (
    <div>
      <PageHeader
        title={tenant?.name ? `Hello, ${tenant.name}.` : "Overview"}
        subtitle="A snapshot of your catalog, releases & revenue."
      />
      <div className="p-8 space-y-8">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-zinc-900 border border-zinc-900">
          <StatTile label="Total Streams" value={(stats?.total_streams ?? 0).toLocaleString()} hint="All time" accent={accent} />
          <StatTile label="Net Royalties" value={`$${(stats?.net_revenue ?? 0).toLocaleString()}`} hint="Open period" />
          <StatTile label="Live Releases" value={stats?.live ?? "—"} hint={`${stats?.pending || 0} in pipeline`} />
          <StatTile label="Artists" value={stats?.artists ?? "—"} hint="On roster" />
        </div>

        <div className="border border-zinc-900 bg-zinc-950">
          <div className="px-6 py-4 border-b border-zinc-900 flex items-center justify-between">
            <h2 className="font-display text-lg">Recent Releases</h2>
            <span className="text-xs text-zinc-500 font-mono">{recent.length} shown</span>
          </div>
          <table className="w-full text-sm" data-testid="tenant-recent-releases">
            <thead className="text-xs uppercase tracking-[0.15em] text-zinc-500 border-b border-zinc-900">
              <tr><Th>Title</Th><Th>Artist</Th><Th>Type</Th><Th>Status</Th><Th>Updated</Th></tr>
            </thead>
            <tbody>
              {recent.map((r) => (
                <tr key={r.id} className="border-b border-zinc-900 hover:bg-zinc-900/40">
                  <Td><span className="font-medium text-white">{r.title}</span></Td>
                  <Td>{r.primary_artist}</Td>
                  <Td><span className="font-mono text-xs text-zinc-400">{r.release_type}</span></Td>
                  <Td><StatusBadge status={r.status} /></Td>
                  <Td className="text-xs text-zinc-500">{r.updated_at?.slice(0, 10)}</Td>
                </tr>
              ))}
              {recent.length === 0 && <tr><td colSpan={5} className="text-center text-zinc-500 py-12 text-sm">No releases yet. Invite artists and approve their submissions.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
const Th = ({ children }) => <th className="text-left px-6 py-3 font-medium">{children}</th>;
const Td = ({ children, className = "" }) => <td className={`px-6 py-3 ${className}`}>{children}</td>;
