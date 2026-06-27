import { useEffect, useState } from "react";
import { api } from "@/b2b/lib/api";
import { PageHeader, StatTile } from "@/b2b/components/Layout/DashboardLayout";
import { useAutoRefresh } from "@/b2b/hooks/useAutoRefresh";
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip, PieChart, Pie, Cell, Legend } from "recharts";

const DSP_COLORS = ["#1DB954", "#FA243C", "#FF0000", "#0066FF", "#A238FF", "#000000", "#FF7700"];

export default function TenantAnalytics() {
  const [data, setData] = useState(null);
  const load = () => api.get("/analytics").then((r) => setData(r.data));
  useEffect(() => { load(); }, []);
  useAutoRefresh(load, 60000);

  if (!data) return <div className="p-8 text-zinc-500 text-sm">Loading analytics…</div>;

  const dspData = Object.entries(data.by_dsp || {}).map(([k, v]) => ({ name: k.replace("_", " "), value: v }));
  const top = (data.snapshots || []).slice(0, 8).map((s, i) => ({ name: `Rel ${i + 1}`, streams: s.streams }));

  return (
    <div>
      <PageHeader title="Analytics" subtitle="Streaming and audience signals across all releases." />
      <div className="p-8 space-y-8">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-px bg-zinc-900 border border-zinc-900">
          <StatTile label="Total Streams" value={data.total_streams?.toLocaleString() || 0} />
          <StatTile label="Top DSP" value={dspData[0]?.name || "—"} />
          <StatTile label="Active Releases" value={(data.snapshots || []).length} />
        </div>

        <div className="grid lg:grid-cols-2 gap-px bg-zinc-900 border border-zinc-900">
          <div className="bg-[#0A0A0A] p-6">
            <h3 className="font-display text-lg mb-1">Streams by DSP</h3>
            <p className="text-xs text-zinc-500 mb-6">Distribution of streams across digital service providers.</p>
            {dspData.length === 0 ? <div className="text-zinc-500 text-sm py-12 text-center">No data yet.</div> : (
              <ResponsiveContainer width="100%" height={280}>
                <PieChart>
                  <Pie data={dspData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={60} outerRadius={100} stroke="#0A0A0A">
                    {dspData.map((_, i) => <Cell key={i} fill={DSP_COLORS[i % DSP_COLORS.length]} />)}
                  </Pie>
                  <Tooltip contentStyle={{ background: "#0A0A0A", border: "1px solid #27272A" }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="bg-[#0A0A0A] p-6">
            <h3 className="font-display text-lg mb-1">Top Releases by Streams</h3>
            <p className="text-xs text-zinc-500 mb-6">Latest snapshot per release.</p>
            {top.length === 0 ? <div className="text-zinc-500 text-sm py-12 text-center">No data yet.</div> : (
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={top}>
                  <XAxis dataKey="name" stroke="#71717A" fontSize={11} />
                  <YAxis stroke="#71717A" fontSize={11} />
                  <Tooltip contentStyle={{ background: "#0A0A0A", border: "1px solid #27272A" }} />
                  <Bar dataKey="streams" fill="#FAFAFA" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
