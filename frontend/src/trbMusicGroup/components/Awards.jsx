import React from "react";
import { ArrowUpRight, Disc3, Loader2 } from "lucide-react";
import useOverview from "../hooks/useOverview";

const statusLabel = (s) => {
  if (!s) return "Draft";
  const map = {
    dummy_store_accepted: "Live",
    live: "Live",
    distributed: "Distributed",
    processing: "Processing",
    in_review: "In Review",
    draft: "Draft",
  };
  return map[s] || s.replace(/_/g, " ");
};

const Awards = () => {
  const { data, loading } = useOverview();
  const releases = data?.releases || [];

  return (
    <section id="news" className="border-t border-white/10">
      <div className="mx-auto max-w-[1500px] px-5 py-20 sm:px-10 sm:py-28">
        <div className="reveal mb-4 flex items-end justify-between">
          <h2 className="font-display text-4xl leading-none text-white sm:text-6xl">
            Latest Releases
          </h2>
          {data?.label?.label_name && (
            <span className="font-mono hidden text-[11px] text-white/40 sm:inline">
              Live from {data.label.label_name}
            </span>
          )}
        </div>
        <p className="reveal mb-12 max-w-xl text-sm text-white/45">
          Pulled live from the TRB catalog via the API — real titles, artwork, and status.
        </p>

        {loading ? (
          <div className="flex items-center gap-3 text-white/50">
            <Loader2 size={18} className="animate-spin" />
            <span className="font-mono text-[11px]">Loading live catalog…</span>
          </div>
        ) : releases.length === 0 ? (
          <div className="rounded-2xl border border-white/12 bg-[#0a0a0a] p-12 text-center">
            <Disc3 size={30} className="mx-auto text-white/40" />
            <p className="font-display mt-5 text-2xl text-white">No releases yet.</p>
            <p className="mt-2 text-sm text-white/50">New music will appear here as it goes live.</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {releases.map((r) => (
              <a
                key={r.id}
                href={r.smart_link_url || "#news"}
                target={r.smart_link_url ? "_blank" : undefined}
                rel="noopener noreferrer"
                className="artist-card group relative block overflow-hidden rounded-xl border border-white/10"
              >
                <div className="relative aspect-square overflow-hidden bg-white/5">
                  {r.artwork_url ? (
                    <img src={r.artwork_url} alt={r.title} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <Disc3 size={36} className="text-white/25" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-transparent" />
                  <span className="font-mono absolute right-3 top-3 rounded-full border border-white/30 bg-black/40 px-3 py-1 text-[9px] text-white backdrop-blur">
                    {statusLabel(r.status)}
                  </span>
                </div>
                <div className="absolute inset-x-0 bottom-0 p-4">
                  <p className="font-display text-lg leading-tight text-white">{r.title}</p>
                  <p className="font-mono mt-1.5 flex items-center gap-1 text-[10px] text-white/60">
                    {r.label_name || r.genre || "TRB"} <ArrowUpRight size={11} className="transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                  </p>
                </div>
              </a>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};

export default Awards;
