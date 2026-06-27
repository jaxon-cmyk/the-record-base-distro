import { useEffect, useState } from "react";
import { useAuth } from "@/b2b/contexts/AuthContext";
import { useAutoRefresh } from "@/b2b/hooks/useAutoRefresh";
import { CheckCircle2, AlertTriangle, XCircle, Loader2 } from "lucide-react";

/**
 * TRB Health pill — visible to super_admin only.
 * Pings /api/admin/trb-health every 60s. Two dots:
 *   - Account (auth + reads)
 *   - Uploads (artwork/audio endpoints)
 */
export function TrbHealthPill({ compact = false }) {
  const { user } = useAuth();
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    try {
      const res = await fetch("/api/public/site-status", { credentials: "include" });
      if (!res.ok) throw new Error(`site-status ${res.status}`);
      const data = await res.json();
      setHealth(data);
    } catch {}
    finally { setLoading(false); }
  };

  useEffect(() => {
    if (user?.role !== "super_admin") return;
    load();
  }, [user]);
  useAutoRefresh(() => { if (user?.role === "super_admin") load(); }, 60000);

  if (user?.role !== "super_admin") return null;
  if (loading) {
    return (
      <div className="inline-flex items-center gap-2 px-3 py-1.5 border border-zinc-900 text-xs text-zinc-500" data-testid="trb-health-pill-loading">
        <Loader2 className="w-3.5 h-3.5 animate-spin" /> TRB
      </div>
    );
  }
  if (!health) return null;

  const healthy = health?.overview?.tone === "success" && !health?.stale && !health?.maintenance_mode;

  return (
    <div
      className={`inline-flex items-center gap-2.5 px-3 py-1.5 border ${
        healthy ? "border-emerald-500/30 bg-emerald-500/5" : "border-red-500/30 bg-red-500/5"
      } text-xs font-mono`}
      data-testid="trb-health-pill"
      title={health?.overview?.summary || health?.overview?.headline || "Site status"}
    >
      <span className="uppercase tracking-[0.18em] text-[10px] text-zinc-400">TRB</span>
      <Dot ok={healthy} label="site" />
      <Dot ok={healthy} label="up" />
      {!compact && (
        <span className="text-[10px] text-zinc-500">
          {healthy ? (health?.overview?.summary || "site healthy") : (health?.overview?.headline || "site issue detected")}
        </span>
      )}
    </div>
  );
}

function Dot({ ok, label }) {
  const dotClass = ok
    ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)]"
    : "bg-red-400";
  const textClass = ok ? "text-emerald-300" : "text-red-300";
  return (
    <span className="inline-flex items-center gap-1">
      <span className={`w-1.5 h-1.5 rounded-full ${dotClass}`} />
      <span className={`text-[10px] uppercase tracking-[0.1em] ${textClass}`}>{label}</span>
    </span>
  );
}

