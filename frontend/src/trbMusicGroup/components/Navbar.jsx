import React, { useEffect, useState } from "react";
import { Menu, X } from "lucide-react";
import { Link } from "react-router-dom";
import { BRAND } from "../mock";
import { useAuth } from "../../contexts/AuthContext";

const links = [
  { label: "How It Works", href: "/how-it-works", type: "route" },
  { label: "News", href: "/#news", type: "hash" },
];

const Navbar = () => {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const { user } = useAuth();
  const isAuthed = Boolean(user);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    window.addEventListener("scroll", onScroll);
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className="fixed top-0 left-0 right-0 z-50 transition-all duration-300"
      style={{
        background: scrolled ? "rgba(0,0,0,0.8)" : "transparent",
        backdropFilter: scrolled ? "blur(12px)" : "none",
        borderBottom: scrolled ? "1px solid rgba(255,255,255,0.1)" : "1px solid transparent",
      }}
    >
      <div className="mx-auto flex max-w-[1500px] items-center justify-between px-5 py-5 sm:px-10">
        <Link to="/trb-music-group" className="font-display italic-mark text-2xl leading-none text-white">
          {BRAND.short}
        </Link>

        <nav className="hidden items-center gap-9 md:flex">
          {links.map((l) =>
            l.type === "route" ? (
              <Link
                key={l.label}
                to="/trb-music-group/how-it-works"
                className="font-mono link-underline text-[11px] text-white/90 transition-colors hover:text-white"
              >
                {l.label}
              </Link>
            ) : (
              <a
                key={l.label}
                href={l.href}
                className="font-mono link-underline text-[11px] text-white/90 transition-colors hover:text-white"
              >
                {l.label}
              </a>
            )
          )}
        </nav>

        <div className="hidden items-center gap-6 md:flex">
          {isAuthed ? (
            <Link to="/trb-music-group/dashboard" className="font-mono link-underline text-[11px] text-white/90 hover:text-white">
              Dashboard
            </Link>
          ) : (
            <Link to="/login" className="font-mono link-underline text-[11px] text-white/90 hover:text-white">
              Log In
            </Link>
          )}
          <Link
            to="/trb-music-group/submit"
            className="font-mono rounded-full border border-white/70 px-5 py-2.5 text-[11px] text-white transition-colors hover:bg-white hover:text-black"
          >
            Submit Your Music
          </Link>
        </div>

        <button
          className="flex h-10 w-10 items-center justify-center rounded-md border border-white/30 text-white md:hidden"
          onClick={() => setOpen((v) => !v)}
          aria-label="Toggle menu"
        >
          {open ? <X size={18} /> : <Menu size={18} />}
        </button>
      </div>

      {open && (
        <div className="border-t border-white/10 bg-black px-5 py-4 md:hidden">
          <div className="flex flex-col gap-1">
            <Link to="/trb-music-group/how-it-works" onClick={() => setOpen(false)} className="font-mono rounded-md px-2 py-3 text-xs text-white/90 hover:bg-white/5">
              How It Works
            </Link>
            <a href="/#news" onClick={() => setOpen(false)} className="font-mono rounded-md px-2 py-3 text-xs text-white/90 hover:bg-white/5">
              News
            </a>
            {isAuthed ? (
              <Link to="/trb-music-group/dashboard" onClick={() => setOpen(false)} className="font-mono rounded-md px-2 py-3 text-xs text-white/90 hover:bg-white/5">
                Dashboard
              </Link>
            ) : (
              <Link to="/login" onClick={() => setOpen(false)} className="font-mono rounded-md px-2 py-3 text-xs text-white/90 hover:bg-white/5">
                Log In
              </Link>
            )}
            <Link
              to="/trb-music-group/submit"
              onClick={() => setOpen(false)}
              className="font-mono mt-2 rounded-full border border-white/70 px-5 py-3 text-center text-[11px] text-white"
            >
              Submit Your Music
            </Link>
          </div>
        </div>
      )}
    </header>
  );
};

export default Navbar;
