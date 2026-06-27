import { Link } from "react-router-dom";
import { Disc3, ArrowRight, Activity, Globe, Layers, ShieldCheck, Zap, Workflow } from "lucide-react";

const DSPS = ["Spotify", "Apple Music", "YouTube Music", "Amazon Music", "TIDAL", "Deezer", "Beatport", "SoundCloud", "TikTok", "Pandora", "Audiomack", "Boomplay"];

const FEATURES = [
  { icon: Layers, title: "Catalog Management", body: "Centralized assets, metadata validation, DDEX-compliant ingestion. Built for millions of tracks." },
  { icon: Workflow, title: "Approval Workflow", body: "Artist → Tenant Admin → Tenant Owner. Every release tracked, every step audited." },
  { icon: Globe, title: "Delivery to 220+ DSPs", body: "Automated pipeline with territorial controls, scheduled releases, and real-time delivery status." },
  { icon: Activity, title: "Royalty Accounting", body: "Configurable splits, multi-currency support, statement generation for every rights holder." },
  { icon: ShieldCheck, title: "White-Label Tenants", body: "Custom logos, accent colors, subdomains. Your artists see your brand, never ours." },
  { icon: Zap, title: "REST API + Webhooks", body: "Same versioned endpoints power dashboards and integrations. Wire delivery into any pipeline." },
];

export default function Landing() {
  return (
    <div className="min-h-screen bg-[#0A0A0A] text-zinc-100 relative">
      <Header />

      {/* Hero */}
      <section className="relative overflow-hidden border-b border-zinc-900">
        <div className="absolute inset-0 bg-grid opacity-50" />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-[#0A0A0A]" />
        <div className="relative max-w-7xl mx-auto px-6 md:px-10 pt-24 pb-32">
          <div className="inline-flex items-center gap-2 border border-zinc-800 px-3 py-1 text-xs text-zinc-400 mb-8" data-testid="hero-pill">
            <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full" />
            B2B Distribution Infrastructure for The Record Base
          </div>
          <h1 className="font-display font-light text-5xl sm:text-6xl lg:text-7xl tracking-tighter leading-[1.05] max-w-4xl glow-text">
            Your label.<br />
            Your distribution.<br />
            <span className="text-zinc-500">Your rules.</span>
          </h1>
          <p className="mt-8 max-w-xl text-zinc-400 text-lg leading-relaxed">
            Enterprise-grade infrastructure for labels, distributors, and aggregators to run a fully white-label music distribution business under their own name — powered by The Record Base.
          </p>
          <div className="mt-10 flex flex-col sm:flex-row gap-3">
            <Link to="/login" data-testid="hero-cta-login" className="inline-flex items-center justify-center gap-2 bg-white text-black px-6 py-3 hover:bg-zinc-200 transition-colors font-medium">
              Sign In <ArrowRight className="w-4 h-4" />
            </Link>
            <Link to="/pricing" data-testid="hero-cta-pricing" className="inline-flex items-center justify-center gap-2 border border-zinc-700 text-white px-6 py-3 hover:bg-zinc-900 transition-colors">
              View Pricing
            </Link>
          </div>

          {/* Stat row */}
          <div className="mt-24 grid grid-cols-2 md:grid-cols-4 gap-px bg-zinc-900 border border-zinc-900">
            {[
              { k: "220+", v: "DSPs Worldwide" },
              { k: "50+", v: "Territories" },
              { k: "99.9%", v: "Uptime SLA" },
              { k: "24h", v: "Avg. Delivery" },
            ].map((s) => (
              <div key={s.v} className="bg-[#0A0A0A] px-6 py-8">
                <div className="font-display text-4xl font-light tracking-tight">{s.k}</div>
                <div className="text-xs uppercase tracking-[0.18em] text-zinc-500 mt-2">{s.v}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* DSP marquee */}
      <section className="border-b border-zinc-900 overflow-hidden">
        <div className="py-8 flex gap-12 whitespace-nowrap animate-[scroll_40s_linear_infinite]" style={{ animation: "marquee 60s linear infinite" }}>
          {[...DSPS, ...DSPS].map((d, i) => (
            <span key={i} className="font-mono text-sm text-zinc-500 tracking-wide">{d}</span>
          ))}
        </div>
        <style>{`@keyframes marquee { from { transform: translateX(0); } to { transform: translateX(-50%); } }`}</style>
      </section>

      {/* Features */}
      <section className="max-w-7xl mx-auto px-6 md:px-10 py-32">
        <div className="max-w-2xl mb-16">
          <div className="text-xs uppercase tracking-[0.2em] text-zinc-500 mb-4">Platform</div>
          <h2 className="font-display text-4xl md:text-5xl tracking-tight font-light">
            Everything needed to run<br />a distribution business.
          </h2>
        </div>
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-px bg-zinc-900 border border-zinc-900">
          {FEATURES.map((f) => (
            <div key={f.title} className="bg-[#0A0A0A] p-8 hover:bg-zinc-950 transition-colors group">
              <f.icon className="w-6 h-6 mb-6 text-zinc-300 group-hover:text-white transition-colors" />
              <h3 className="font-display text-xl mb-2 tracking-tight">{f.title}</h3>
              <p className="text-sm text-zinc-500 leading-relaxed">{f.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Role tiers */}
      <section className="border-y border-zinc-900 bg-zinc-950">
        <div className="max-w-7xl mx-auto px-6 md:px-10 py-32">
          <div className="text-xs uppercase tracking-[0.2em] text-zinc-500 mb-4">Architecture</div>
          <h2 className="font-display text-4xl md:text-5xl tracking-tight font-light mb-16 max-w-2xl">
            Four roles. One pipeline.
          </h2>
          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-px bg-zinc-900 border border-zinc-900">
            {[
              { tag: "01", title: "Super Admin", body: "The Record Base operators. Onboard tenants, set plans, oversee the platform." },
              { tag: "02", title: "Tenant Owner", body: "Label founders & directors. Manage staff, branding, billing, final release sign-off." },
              { tag: "03", title: "Tenant Admin", body: "A&R and label managers. QC artist releases, approve catalog, manage artists." },
              { tag: "04", title: "Artist", body: "Submit releases, watch approvals, see royalties & analytics on their own dashboard." },
            ].map((r) => (
              <div key={r.title} className="bg-[#0A0A0A] p-8">
                <div className="font-mono text-xs text-zinc-600 mb-6">{r.tag}</div>
                <h3 className="font-display text-2xl mb-3 tracking-tight">{r.title}</h3>
                <p className="text-sm text-zinc-500 leading-relaxed">{r.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="max-w-7xl mx-auto px-6 md:px-10 py-32">
        <div className="border border-zinc-900 p-12 md:p-20 bg-zinc-950">
          <h2 className="font-display text-4xl md:text-5xl tracking-tight font-light max-w-2xl mb-6">
            Ready to launch your distribution platform?
          </h2>
          <p className="text-zinc-500 max-w-xl mb-10">
            Get a tailored onboarding link from The Record Base team and have your label live in under 48 hours.
          </p>
          <div className="flex flex-col sm:flex-row gap-3">
            <Link to="/pricing" data-testid="cta-view-pricing" className="inline-flex items-center justify-center gap-2 bg-white text-black px-6 py-3 hover:bg-zinc-200 transition-colors font-medium">
              View Pricing <ArrowRight className="w-4 h-4" />
            </Link>
            <a href="mailto:owner@therecordbase.com" data-testid="cta-contact" className="inline-flex items-center justify-center gap-2 border border-zinc-700 text-white px-6 py-3 hover:bg-zinc-900 transition-colors">
              Contact Sales
            </a>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}

export function Header() {
  return (
    <header className="sticky top-0 z-50 backdrop-blur-xl bg-black/60 border-b border-white/10">
      <div className="max-w-7xl mx-auto px-6 md:px-10 h-16 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2" data-testid="header-brand">
          <Disc3 className="w-5 h-5" />
          <span className="font-display font-medium tracking-tight">The Record Base</span>
          <span className="text-xs text-zinc-500 font-mono ml-2 hidden sm:inline">/ b2b</span>
        </Link>
        <nav className="flex items-center gap-6 text-sm">
          <Link to="/pricing" className="text-zinc-400 hover:text-white" data-testid="header-pricing">Pricing</Link>
          <Link to="/login" className="hidden sm:inline text-zinc-400 hover:text-white" data-testid="header-login">Sign in</Link>
          <Link to="/login" className="bg-white text-black px-4 py-1.5 hover:bg-zinc-200" data-testid="header-cta">Get Started</Link>
        </nav>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="border-t border-zinc-900 py-12">
      <div className="max-w-7xl mx-auto px-6 md:px-10 flex flex-col md:flex-row gap-4 justify-between text-xs text-zinc-500">
        <div>© 2026 The Record Base — B2B Infrastructure</div>
        <div className="flex gap-6"><Link to="/pricing" className="hover:text-white">Pricing</Link><Link to="/login" className="hover:text-white">Sign In</Link></div>
      </div>
    </footer>
  );
}
