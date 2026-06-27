import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "@/b2b/lib/api";
import { useAuth } from "@/b2b/contexts/AuthContext";
import { PageHeader, StatTile } from "@/b2b/components/Layout/DashboardLayout";
import { StatusBadge } from "@/b2b/components/StatusBadge";
import { useAutoRefresh } from "@/b2b/hooks/useAutoRefresh";
import { Plus } from "lucide-react";

export default function ArtistDashboard() {
  const { user, tenant } = useAuth();
  const [releases, setReleases] = useState([]);
  const [royalties, setRoyalties] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const accent = tenant?.branding?.accent_color || "#FAFAFA";

  const load = () => {
    api.get("/releases").then((r) => setReleases(r.data.releases));
    api.get("/royalties").then((r) => setRoyalties(r.data.royalties));
    api.get("/analytics").then((r) => setAnalytics(r.data));
  };
  useEffect(() => { load(); }, []);
  useAutoRefresh(load, 60000);

  const net = royalties.reduce((s, r) => s + (r.net_payable || 0), 0);
  const live = releases.filter((r) => r.status === "live").length;
  const inProgress = releases.filter((r) => ["draft", "submitted", "in_review", "label_approved", "delivering"].includes(r.status)).length;

  return (
    <div>
      <PageHeader
        title={`Welcome, ${user?.name?.split(" ")[0] || "Artist"}.`}
        subtitle={`Releasing under ${tenant?.name}. Track your music, earnings & growth.`}
        action={
          <Link to="/app/artist/submit" data-testid="artist-new-release"
            className="inline-flex items-center gap-2 bg-white text-black px-4 py-2 hover:bg-zinc-200 transition-colors font-medium text-sm">
            <Plus className="w-4 h-4" /> New Release
          </Link>
        }
      />
      <div className="p-8 space-y-8">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-zinc-900 border border-zinc-900">
          <StatTile label="Total Streams" value={(analytics?.total_streams ?? 0).toLocaleString()} accent={accent} />
          <StatTile label="Net Earnings" value={`$${net.toFixed(2)}`} hint="Across statements" />
          <StatTile label="Live Releases" value={live} />
          <StatTile label="In Pipeline" value={inProgress} hint="Awaiting approvals" />
        </div>

        <div className="border border-zinc-900 bg-zinc-950">
          <div className="px-6 py-4 border-b border-zinc-900 flex items-center justify-between">
            <h2 className="font-display text-lg">Your Releases</h2>
            <Link to="/app/artist/releases" className="text-xs text-zinc-400 hover:text-white" data-testid="see-all-releases">See all →</Link>
          </div>
          <table className="w-full text-sm" data-testid="artist-releases-mini">
            <thead className="text-xs uppercase tracking-[0.15em] text-zinc-500 border-b border-zinc-900">
              <tr><Th>Title</Th><Th>Type</Th><Th>Status</Th><Th>Updated</Th></tr>
            </thead>
            <tbody>
              {releases.slice(0, 5).map((r) => (
                <tr key={r.id} className="border-b border-zinc-900 hover:bg-zinc-900/40">
                  <Td><span className="font-medium text-white">{r.title}</span></Td>
                  <Td><span className="font-mono text-xs text-zinc-400">{r.release_type}</span></Td>
                  <Td><StatusBadge status={r.status} /></Td>
                  <Td className="text-xs text-zinc-500">{r.updated_at?.slice(0, 10)}</Td>
                </tr>
              ))}
              {releases.length === 0 && (
                <tr><td colSpan={4} className="text-center text-zinc-500 py-12 text-sm">
                  No releases yet. <Link to="/app/artist/submit" className="text-white underline">Submit your first one →</Link>
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
const Th = ({ children }) => <th className="text-left px-6 py-3 font-medium">{children}</th>;
const Td = ({ children, className = "" }) => <td className={`px-6 py-3 ${className}`}>{children}</td>;
