import React, { useState } from "react";
import { Plus, Minus, ArrowDown } from "lucide-react";
import { Link } from "react-router-dom";
import { BRAND, manifesto } from "../mock";

const Hero = () => {
  const [expanded, setExpanded] = useState(false);

  return (
    <section id="top" className="relative flex min-h-screen flex-col items-center justify-center px-5 py-32 text-center sm:px-8">
      {/* giant outlined wordmark */}
      <p className="font-display italic-mark text-outline select-none text-[26vw] leading-[0.8] sm:text-[22vw] md:text-[200px]">
        {BRAND.short}
      </p>

      <button
        onClick={() => setExpanded((v) => !v)}
        className="font-mono mt-8 inline-flex items-center gap-2.5 rounded-full border border-white/25 bg-white/[0.04] px-5 py-2.5 text-[11px] text-white/90 transition-colors hover:border-white/50"
      >
        Powering Independent Artists
        {expanded ? <Minus size={13} /> : <Plus size={13} />}
      </button>

      {/* expandable manifesto */}
      <div
        className="overflow-hidden transition-all duration-700 ease-out"
        style={{ maxHeight: expanded ? 900 : 0, opacity: expanded ? 1 : 0 }}
      >
        <div className="mx-auto mt-8 max-w-2xl space-y-5">
          {manifesto.map((p, i) => (
            <p
              key={i}
              className={`text-[15px] leading-relaxed ${
                p === "Not anymore." ? "font-display italic-mark text-2xl text-white" : "text-white/60"
              }`}
            >
              {p}
            </p>
          ))}
          <Link
            to="/trb-music-group/submit"
            className="font-mono mt-2 inline-flex rounded-full border border-white/70 px-6 py-3 text-[11px] text-white transition-colors hover:bg-white hover:text-black"
          >
            Join Us
          </Link>
        </div>
      </div>

      <div className="absolute bottom-8 left-1/2 -translate-x-1/2 animate-bounce text-white/40">
        <ArrowDown size={20} />
      </div>
    </section>
  );
};

export default Hero;
