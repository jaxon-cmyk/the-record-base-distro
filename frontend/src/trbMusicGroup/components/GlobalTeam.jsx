import React from "react";
import { Link } from "react-router-dom";
import { principles } from "../mock";

const GlobalTeam = () => {
  return (
    <section id="how" className="border-t border-white/10">
      <div className="mx-auto max-w-[1500px] px-5 py-20 sm:px-10 sm:py-28">
        <h2 className="reveal font-display max-w-5xl text-4xl leading-[0.95] text-white sm:text-6xl md:text-7xl">
          Global Team.<br className="hidden sm:block" /> Major Resources.<br className="hidden sm:block" /> No Compromise.
        </h2>

        <div className="mt-14 grid grid-cols-1 gap-x-16 gap-y-0 border-t border-white/12 sm:grid-cols-2">
          {principles.map((p, i) => (
            <div key={i} className="reveal flex items-baseline gap-6 border-b border-white/12 py-6">
              <span className="font-mono text-xs text-white/40">{String(i + 1).padStart(2, "0")}</span>
              <span className="font-display text-2xl text-white sm:text-3xl">{p}</span>
            </div>
          ))}
        </div>

        <div className="reveal mt-14">
          <Link
            to="/trb-music-group/submit"
            className="font-display inline-flex items-center rounded-full bg-white px-10 py-5 text-2xl text-black transition-transform hover:-translate-y-1 sm:text-3xl"
          >
            Join Us.
          </Link>
        </div>
      </div>
    </section>
  );
};

export default GlobalTeam;
