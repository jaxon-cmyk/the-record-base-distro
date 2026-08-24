import "../trbMusicGroup/App.css";
import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import { LogOut, Loader2, Disc3, TrendingUp, Wallet, Music4 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../contexts/AuthContext";
import { BRAND } from "../trbMusicGroup/mock";

const displayName = (user) =>
  user?.name || user?.full_name || user?.display_name || user?.artist_name ||
  user?.email?.split("@")[0] || "Artist";

const Dashboard = () => {
  const navigate = useNavigate();
  const { auth, user, isAuthed, logout, refreshProfile, API } = useAuth();
  const [loading, setLoading] = useState(true);
  const [releases, setReleases] = useState([]);
  const [releasesError, setReleasesError] = useState(null);
  const [analytics, setAnalytics] = useState(null);

  useEffect(() => {
    if (!isAuthed) {
      navigate("/login");
      return;
    }
    (async () => {
      setLoading(true);
      await refreshProfile();
      // Real releases from the signed-in user's session
      try {
        const { data } = await axios.get(`${API}/releases`, {
          headers: { Authorization: `Bearer ${auth.access_token}` },
        });
        const list = Array.isArray(data) ? data : data?.releases || data?.items || [];
        setReleases(list);
      } catch (e) {
        setReleasesError(e?.response?.data?.detail || "Couldn't load your releases right now.");
      }
      // Real analytics from the live TRB API
      try {
        const { data } = await axios.get(`${API}/analytics`);
        setAnalytics(data);
      } catch (e) {
        /* analytics optional */
      }
      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const doLogout = async () => {
    await logout();
    toast.success("Signed out");
    navigate("/trb-music-group");
  };

  const fmtNum = (n) => {
    const num = Number(n) || 0;
    if (num >= 1e9) return (num / 1e9).toFixed(1).replace(/\.0$/, "") + "B";
    if (num >= 1e6) return (num / 1e6).toFixed(1).replace(/\.0$/, "") + "M";
    if (num >= 1e3) return (num / 1e3).toFixed(1).replace(/\.0$/, "") + "K";
    return String(num);
  };

  const stats = [
    { icon: Disc3, label: "Releases", value: releases.length || "0" },
    {
      icon: TrendingUp,
      label: "Total streams",
      value: analytics ? fmtNum(analytics.total_streams ?? analytics.estimated_streams ?? 0) : "—",
    },
    {
      icon: Wallet,
      label: "Earnings",
      value: analytics ? "$" + (Number(analytics.total_earnings ?? analytics.total_revenue ?? 0)).toFixed(2) : "—",
    },
    { icon: Music4, label: "Plan", value: user?.plan || user?.active_paid_plan || "Core" },
  ];

  return (
    <div className="min-h-screen">
      {/* top bar */}
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-5 sm:px-10">
        <Link to="/trb-music-group" className="font-display italic-mark text-2xl text-white">{BRAND.short}</Link>
        <div className="flex items-center gap-5">
          <span className="font-mono hidden text-[11px] text-white/50 sm:inline">
            {user?.email || ""}
          </span>
          <button
            onClick={doLogout}
            className="font-mono inline-flex items-center gap-2 rounded-full border border-white/25 px-5 py-2.5 text-[11px] text-white transition-colors hover:bg-white hover:text-black"
          >
            <LogOut size={13} /> Log Out
          </button>
        </div>
      </div>

      <div className="mx-auto max-w-[1500px] px-5 py-14 sm:px-10">
        <p className="font-mono text-[11px] text-white/40">Dashboard</p>
        <h1 className="font-display mt-4 text-5xl leading-[0.9] text-white sm:text-7xl">
          Hey, {displayName(user)}.
        </h1>
        <p className="mt-5 max-w-xl text-[15px] text-white/55">
          Signed in to your The Record Base account via the live TRB API.
        </p>

        {/* stats */}
        <div className="mt-12 grid grid-cols-2 border-y border-white/12 sm:grid-cols-4">
          {stats.map((s, i) => (
            <div key={s.label} className={`px-5 py-8 ${i !== 0 ? "sm:border-l border-white/12" : ""} ${i % 2 === 1 ? "border-l border-white/12 sm:border-l" : ""}`}>
              <s.icon size={18} className="text-white/50" />
              <p className="font-display mt-5 text-4xl text-white">{s.value}</p>
              <p className="font-mono mt-2 text-[10px] text-white/45">{s.label}</p>
            </div>
          ))}
        </div>

        {/* releases */}
        <div className="mt-16">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-3xl text-white sm:text-4xl">Your Library</h2>
            <Link to="/trb-music-group/submit" className="font-mono rounded-full border border-white/25 px-5 py-2.5 text-[11px] text-white transition-colors hover:bg-white hover:text-black">
              New Release
            </Link>
          </div>

          {loading ? (
            <div className="mt-10 flex items-center gap-3 text-white/50">
              <Loader2 size={18} className="animate-spin" /> <span className="font-mono text-[11px]">Loading your library…</span>
            </div>
          ) : releasesError ? (
            <div className="mt-8 rounded-xl border border-white/12 bg-[#0a0a0a] p-8">
              <p className="text-sm text-white/60">{releasesError}</p>
            </div>
          ) : releases.length === 0 ? (
            <div className="mt-8 rounded-xl border border-white/12 bg-[#0a0a0a] p-10 text-center">
              <Disc3 size={28} className="mx-auto text-white/40" />
              <p className="font-display mt-5 text-2xl text-white">No releases yet.</p>
              <p className="mt-2 text-sm text-white/50">When you upload music to your TRB library, it'll show up here.</p>
            </div>
          ) : (
            <div className="mt-8 divide-y divide-white/12 border-y border-white/12">
              {releases.map((r, i) => (
                <div key={r.id || r.release_id || i} className="flex items-center justify-between gap-4 py-5">
                  <div className="flex items-center gap-4">
                    <span className="font-mono text-[10px] text-white/40">{String(i + 1).padStart(2, "0")}</span>
                    <div>
                      <p className="font-display text-xl text-white">{r.title || "Untitled"}</p>
                      <p className="font-mono mt-1 text-[10px] text-white/45">
                        {(r.primary_artists && r.primary_artists.join(", ")) || r.artist || "—"}
                        {r.genre ? ` · ${r.genre}` : ""}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono rounded-full border border-white/20 px-3 py-1 text-[10px] text-white/60">
                    {r.status || r.state || "Draft"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
