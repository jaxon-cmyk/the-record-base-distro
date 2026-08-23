import React from "react";
import { services } from "../mock";
import useOverview, { fmt, money } from "../hooks/useOverview";

const HowItWorks = () => {
  const { data } = useOverview();
  const s = data?.stats;
  const stats = [
    { value: s ? String(s.releases) : "—", label: "Releases live" },
    { value: s ? fmt(s.total_streams) : "—", label: "Total streams" },
    { value: s ? money(s.total_earnings) : "—", label: "Earnings to date" },
    { value: "450+", label: "Platforms & stores" },
  ];
  return (
    <section className="border-t border-white/10">
      <div className="mx-auto max-w-[1500px] px-5 py-20 sm:px-10 sm:py-28">
        {/* stats band */}
        <div className="reveal grid grid-cols-2 border-y border-white/12 sm:grid-cols-4">
          {stats.map((s, i) => (
            <div
              key={s.label}
              className={`px-4 py-8 ${i !== 0 ? "border-l border-white/12" : ""} ${i === 2 ? "border-l-0 sm:border-l" : ""}`}
            >
              <p className="font-display text-4xl text-white sm:text-5xl">{s.value}</p>
              <p className="font-mono mt-2 text-[10px] text-white/45">{s.label}</p>
            </div>
          ))}
        </div>

        <h2 className="reveal font-display mt-20 max-w-4xl text-4xl leading-[0.95] text-white sm:text-6xl">
          Everything a global label offers. None of the compromise.
        </h2>
        <p className="reveal mt-6 max-w-xl text-[15px] leading-relaxed text-white/55">
          Deliver music, run launches, build smart links, and keep the entire catalog
          organized from one clean operating layer.
        </p>

        <div className="mt-14 grid grid-cols-1 border-t border-white/12 sm:grid-cols-2 lg:grid-cols-3">
          {services.map((s) => (
            <div
              key={s.no}
              className="reveal group border-b border-white/12 py-8 pr-6 transition-colors sm:[&:nth-child(odd)]:border-r sm:[&:nth-child(odd)]:pr-8 lg:[&:nth-child(3n+1)]:border-r lg:[&:nth-child(3n+2)]:border-r"
            >
              <span className="font-mono text-[11px] text-white/40">{s.no}</span>
              <h3 className="font-display mt-5 text-3xl text-white transition-transform group-hover:translate-x-1">{s.title}</h3>
              <p className="mt-3 max-w-sm text-sm leading-relaxed text-white/55">{s.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default HowItWorks;
