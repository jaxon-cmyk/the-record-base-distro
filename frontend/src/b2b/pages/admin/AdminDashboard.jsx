import { useEffect, useState } from "react";
import { api, errMsg } from "@/b2b/lib/api";
import { PageHeader, StatTile } from "@/b2b/components/Layout/DashboardLayout";
import { useAutoRefresh } from "@/b2b/hooks/useAutoRefresh";
import { Building2, Music2, Users, DollarSign, Activity, TrendingUp, RefreshCw, CloudDownload } from "lucide-react";
import { toast } from "sonner";

export default function AdminDashboard() {
  const [stats, setStats] = useState(null);
  const [tenants, setTenants] = useState([]);
  const [syncing, setSyncing] = useState(false);
  const [lastSync, setLastSync] = useState(null);

  const load = () => {
    api.get("/admin/stats").then((r) => setStats(r.data));
    api.get("/admin/tenants").then((r) => setTenants(r.data.tenants));
    setLastSync(new Date());
  };
  useEffect(() => { load(); }, []);
  useAutoRefresh(load, 60000);

  const pullFromTrb = async () => {
    setSyncing(true);
    try {
      const { data } = await api.post("/admin/sync-from-trb");
      toast.success(`Imported ${data.imported}, updated ${data.updated} from TRB`);
      load();
    } catch (e) { toast.error(errMsg(e)); }
    finally { setSyncing(false); }
  };

  return (
    <div>
      <PageHeader
        title="Platform Overview"
        subtitle="Auto-refreshes every 60 seconds. Real-time across all tenants."
        action={
          <div className="flex items-center gap-3">
            <span className="text-xs text-zinc-500 font-mono hidden md:inline" data-testid="last-sync-label">
              {lastSync ? `↻ ${lastSync.toLocaleTimeString()}` : "—"}
            </span>
            <button onClick={pullFromTrb} disabled={syncing} data-testid="pull-from-trb"
              className="inline-flex items-center gap-2 border border-zinc-700 px-3 py-2 text-sm hover:bg-zinc-900 disabled:opacity-60">
              <CloudDownload className={`w-4 h-4 ${syncing ? "animate-pulse" : ""}`} />
              {syncing ? "Pulling…" : "Pull from TRB"}
            </button>
          </div>
        }
      />
      <div className="p-8 space-y-8">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-zinc-900 border border-zinc-900">
          <StatTile label="Active Tenants" value={stats?.active_tenants ?? "—"} hint={`${stats?.tenants || 0} total`} />
          <StatTile label="Users" value={stats?.users ?? "—"} hint={`${stats?.artists || 0} artists`} />
          <StatTile label="Live Releases" value={stats?.live_releases ?? "—"} hint={`${stats?.pending_releases || 0} pending review`} />
          <StatTile label="MRR" value={`$${(stats?.mrr ?? 0).toLocaleString()}`} hint="Estimated monthly recurring" />
        </div>

        <div className="border border-zinc-900 bg-zinc-950">
          <div className="px-6 py-4 border-b border-zinc-900 flex items-center justify-between">
            <h2 className="font-display text-lg">Recent Tenants</h2>
            <span className="text-xs text-zinc-500 font-mono">{tenants.length} total</span>
          </div>
          <table className="w-full text-sm" data-testid="admin-tenants-table">
            <thead className="text-xs uppercase tracking-[0.15em] text-zinc-500">
              <tr className="border-b border-zinc-900">
                <Th>Tenant</Th><Th>Slug</Th><Th>Plan</Th><Th>Users</Th><Th>Releases</Th><Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {tenants.slice(0, 8).map((t) => (
                <tr key={t.id} className="border-b border-zinc-900 hover:bg-zinc-900/40">
                  <Td><div className="font-medium text-white">{t.name}</div></Td>
                  <Td><span className="font-mono text-zinc-400">{t.slug}</span></Td>
                  <Td><span className="font-mono text-zinc-400">{t.plan}</span></Td>
                  <Td>{t.users_count}</Td>
                  <Td>{t.releases_count}</Td>
                  <Td>
                    <span className={`inline-flex items-center px-2 py-0.5 text-[11px] ${t.status === "active" ? "bg-emerald-500/15 text-emerald-400" : "bg-zinc-800 text-zinc-400"}`}>
                      {t.status}
                    </span>
                  </Td>
                </tr>
              ))}
              {tenants.length === 0 && (
                <tr><td colSpan={6} className="text-center text-zinc-500 py-12 text-sm">No tenants yet — send an onboarding invite from <span className="font-mono">/app/admin/onboarding</span></td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
const Th = ({ children }) => <th className="text-left px-6 py-3 font-medium">{children}</th>;
const Td = ({ children }) => <td className="px-6 py-3">{children}</td>;
