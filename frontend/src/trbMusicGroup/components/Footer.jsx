import React from "react";
import { Link } from "react-router-dom";
import { Instagram, Twitter, Youtube } from "lucide-react";
import { BRAND } from "../mock";

const cols = [
  { title: "Company", links: ["How It Works", "Artists", "News", "Careers", "Contact"] },
  { title: "Product", links: ["Distribution", "Release Links", "Analytics", "Royalties", "Developer API"] },
  { title: "Legal", links: ["Privacy", "Terms", "Cookies"] },
];

const Footer = () => {
  return (
    <footer className="border-t border-white/10 bg-black">
      <div className="mx-auto max-w-[1500px] px-5 py-16 sm:px-10">
        {/* big submit banner */}
        <div className="mb-16 flex flex-col items-start justify-between gap-8 border-b border-white/12 pb-16 lg:flex-row lg:items-end">
          <h2 className="font-display text-5xl leading-[0.9] text-white sm:text-7xl md:text-8xl">
            Ready when the<br /> release is.
          </h2>
          <Link
            to="/trb-music-group/submit"
            className="font-display whitespace-nowrap rounded-full bg-white px-10 py-5 text-2xl text-black transition-transform hover:-translate-y-1 sm:text-3xl"
          >
            Submit Your Music
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-10 md:grid-cols-5">
          <div className="col-span-2">
            <p className="font-display italic-mark text-3xl text-white">{BRAND.name}</p>
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-white/50">{BRAND.tagline}</p>
            <div className="mt-6 flex items-center gap-3">
              {[Instagram, Twitter, Youtube].map((Icon, i) => (
                <a key={i} href="#social" className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 text-white/80 transition-colors hover:border-white hover:text-white">
                  <Icon size={16} />
                </a>
              ))}
            </div>
          </div>
          {cols.map((c) => (
            <div key={c.title}>
              <p className="font-mono text-[10px] text-white/40">{c.title}</p>
              <ul className="mt-5 space-y-3">
                {c.links.map((l) => (
                  <li key={l}>
                    <a href="#link" className="link-underline text-sm text-white/75 transition-colors hover:text-white">{l}</a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <p className="font-mono mt-14 border-t border-white/12 pt-8 text-[10px] text-white/40">
          © {new Date().getFullYear()} {BRAND.name}. All rights reserved.
        </p>
      </div>
    </footer>
  );
};

export default Footer;
