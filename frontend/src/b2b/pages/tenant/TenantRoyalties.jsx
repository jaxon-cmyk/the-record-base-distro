import { useEffect, useState } from "react";
import { api } from "@/b2b/lib/api";
import { PageHeader, StatTile } from "@/b2b/components/Layout/DashboardLayout";
import { useAutoRefresh } from "@/b2b/hooks/useAutoRefresh";

export default function TenantRoyalties() {
  const [royalties, setRoyalties] = useState([]);
  const load = () => api.get("/royalties").then((r) => setRoyalties(r.data.royalties));
  useEffect(() => { load(); }, []);
  useAutoRefresh(load, 60000);

  const gross = royalties.reduce((s, r) => s + (r.gross || 0), 0);
  const net = royalties.reduce((s, r) => s + (r.net_payable || 0), 0);
  const fees = royalties.reduce((s, r) => s + (r.fees || 0), 0);

  return (
    <div>
      <PageHeader title="Royalties" subtitle="Earnings, fees, and payable amounts per release." />
      <div className="p-8 space-y-8">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-px bg-zinc-900 border border-zinc-900">
          <StatTile label="Gross Revenue" value={`$${gross.toLocaleString()}`} hint={`${royalties.length} statements`} />
          <StatTile label="Platform Fees" value={`$${fees.toLocaleString()}`} hint="20% standard rate" />
          <StatTile label="Net Payable" value={`$${net.toLocaleString()}`} hint="To artists & label" />
        </div>

        <div className="border border-zinc-900 bg-zinc-950">
          <table className="w-full text-sm" data-testid="royalties-table">
            <thead className="text-xs uppercase tracking-[0.15em] text-zinc-500 border-b border-zinc-900">
              <tr><Th>Release ID</Th><Th>Period</Th><Th>Gross</Th><Th>Fees</Th><Th>Net Payable</Th><Th>Status</Th></tr>
            </thead>
            <tbody>
              {royalties.map((r) => (
                <tr key={r.id} className="border-b border-zinc-900 hover:bg-zinc-900/40">
                  <Td><span className="font-mono text-xs text-zinc-400">{r.release_id?.slice(0, 8)}…</span></Td>
                  <Td><span className="font-mono text-zinc-300">{r.period}</span></Td>
                  <Td className="font-mono">${r.gross?.toFixed(2)}</Td>
                  <Td className="font-mono text-zinc-400">${r.fees?.toFixed(2)}</Td>
                  <Td className="font-mono text-emerald-400">${r.net_payable?.toFixed(2)}</Td>
                  <Td><span className="px-2 py-0.5 text-[11px] bg-zinc-900 text-zinc-300">{r.status}</span></Td>
                </tr>
              ))}
              {royalties.length === 0 && <tr><td colSpan={6} className="text-center text-zinc-500 py-12">No royalty statements yet. Releases generate royalties when they go live.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
const Th = ({ children }) => <th className="text-left px-6 py-3 font-medium">{children}</th>;
const Td = ({ children, className = "" }) => <td className={`px-6 py-3 ${className}`}>{children}</td>;
