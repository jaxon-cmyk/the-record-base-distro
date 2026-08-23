import React from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { departments, studioImages } from "../mock";

const Departments = () => {
  return (
    <section className="border-t border-white/10 bg-[#0a0a0a]">
      <div className="mx-auto max-w-[1500px] px-5 py-20 sm:px-10 sm:py-28">
        <div className="grid grid-cols-1 gap-14 lg:grid-cols-2">
          <div>
            <h2 className="reveal font-display text-3xl leading-[1.02] text-white sm:text-5xl">
              We're built to break and support artists around the world
            </h2>
            <div className="reveal mt-10 flex flex-col">
              {departments.map((d, i) => (
                <div key={i} className="group flex items-center justify-between border-b border-white/12 py-4">
                  <span className="font-mono text-sm text-white/85 transition-colors group-hover:text-white">{d}</span>
                  <span className="font-mono text-[10px] text-white/30">{String(i + 1).padStart(2, "0")}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="reveal grid grid-cols-2 gap-3 self-start">
            {studioImages.map((src, i) => (
              <div key={i} className="artist-card relative overflow-hidden">
                <div className="relative aspect-[3/4] overflow-hidden">
                  <img src={src} alt="TRB studio" className="h-full w-full object-cover grayscale transition-all duration-500 hover:grayscale-0" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="reveal mt-16 flex flex-col items-start justify-between gap-6 border-t border-white/12 pt-12 sm:flex-row sm:items-center">
          <p className="font-display max-w-xl text-2xl leading-tight text-white sm:text-4xl">
            We only partner with a select group of artists.
          </p>
          <Link to="/trb-music-group/how-it-works" className="font-mono inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-white/70 px-6 py-3.5 text-[11px] text-white transition-colors hover:bg-white hover:text-black">
            Find Out More <ArrowUpRight size={14} />
          </Link>
        </div>
      </div>
    </section>
  );
};

export default Departments;
