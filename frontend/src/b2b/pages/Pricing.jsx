import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, errMsg } from "@/b2b/lib/api";
import { Header, Footer } from "@/b2b/pages/Landing";
import { Check, ArrowRight, X, Loader2, MessageSquare } from "lucide-react";
import { toast } from "sonner";

export default function Pricing() {
  const [plans, setPlans] = useState([]);
  const [contact, setContact] = useState(null); // selected plan id or "general"

  useEffect(() => {
    api.get("/plans").then((r) => setPlans(r.data.plans));
  }, []);

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-zinc-100">
      <Header />

      {/* Hero */}
      <section className="relative border-b border-zinc-900 overflow-hidden">
        <div className="absolute inset-0 bg-grid opacity-40" />
        <div className="relative max-w-7xl mx-auto px-6 md:px-10 pt-24 pb-16">
          <div className="text-xs uppercase tracking-[0.2em] text-zinc-500 mb-4">Pricing</div>
          <h1 className="font-display text-5xl md:text-6xl tracking-tighter font-light max-w-3xl mb-6 leading-[1.05] glow-text">
            Built for every<br />stage of growth.
          </h1>
          <p className="text-zinc-400 max-w-xl text-lg">
            Pay monthly. Cancel anytime. Every plan ships with the full platform — limits scale with your roster.
          </p>
        </div>
      </section>

      {/* Plans grid */}
      <section className="max-w-7xl mx-auto px-6 md:px-10 py-16">
        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-px bg-zinc-900 border border-zinc-900">
          {plans.map((p) => (
            <PlanCard key={p.id} p={p} onTalk={() => setContact(p.id)} />
          ))}
        </div>

        {/* Comparison table */}
        <div className="mt-20 border border-zinc-900 bg-zinc-950 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-900">
                <th className="text-left px-6 py-4 font-display text-base">Compare plans</th>
                {plans.map((p) => (
                  <th key={p.id} className="text-left px-6 py-4 font-display font-medium">{p.name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              <CompareRow label="Monthly price" values={plans.map((p) => p.price ? `$${p.price}` : "Custom")} />
              <CompareRow label="Artists" values={plans.map((p) => p.max_artists ? p.max_artists.toLocaleString() : "Unlimited")} />
              <CompareRow label="Releases / year" values={plans.map((p) => p.max_releases_per_year ? p.max_releases_per_year.toLocaleString() : "Unlimited")} />
              <CompareRow label="Admin seats" values={plans.map((p) => p.max_admins ? p.max_admins : "Unlimited")} />
              <CompareRow label="DSP delivery" values={["Standard", "Priority", "Priority", "White-glove"]} />
              <CompareRow label="White-label branding" values={["—", "✓", "✓", "✓"]} />
              <CompareRow label="REST API + webhooks" values={["—", "—", "✓", "✓"]} />
              <CompareRow label="Dedicated account manager" values={["—", "—", "—", "✓"]} />
              <CompareRow label="24/7 SLA support" values={["—", "—", "—", "✓"]} last />
            </tbody>
          </table>
        </div>

        {/* Sales CTA */}
        <div className="mt-20 border border-zinc-900 bg-zinc-950 p-10 md:p-14 grid md:grid-cols-2 gap-10 items-center">
          <div>
            <div className="text-xs uppercase tracking-[0.2em] text-zinc-500 mb-3">Not sure which plan?</div>
            <h2 className="font-display text-3xl md:text-4xl tracking-tight font-light mb-4 leading-tight">
              Talk to The Record Base team.
            </h2>
            <p className="text-zinc-500 text-sm leading-relaxed">
              Send us a few details about your label and we'll get back within one business day with a tailored recommendation, onboarding link, and pricing.
            </p>
          </div>
          <div className="flex md:justify-end">
            <button onClick={() => setContact("general")} data-testid="pricing-talk-sales"
              className="inline-flex items-center gap-2 bg-white text-black px-6 py-3 hover:bg-zinc-200 font-medium">
              <MessageSquare className="w-4 h-4" /> Talk to Sales
            </button>
          </div>
        </div>
      </section>

      <Footer />

      {contact && <ContactSalesModal initialPlan={contact === "general" ? null : contact} plans={plans} onClose={() => setContact(null)} />}
    </div>
  );
}

function PlanCard({ p, onTalk }) {
  const isEnt = p.price == null;
  return (
    <div className={`bg-[#0A0A0A] p-8 flex flex-col relative ${p.popular ? "bg-zinc-950" : ""}`} data-testid={`plan-${p.id}`}>
      {p.popular && (
        <div className="absolute top-0 right-0 bg-white text-black text-[10px] font-medium tracking-[0.2em] uppercase px-3 py-1">
          Most Popular
        </div>
      )}
      <div className="text-xs uppercase tracking-[0.2em] text-zinc-500 mb-2">{p.name}</div>
      <div className="flex items-baseline gap-1.5 mb-2">
        {isEnt ? (
          <span className="font-display text-4xl font-light tracking-tight">Custom</span>
        ) : (
          <>
            <span className="font-display text-5xl font-light tracking-tight">${p.price}</span>
            <span className="text-zinc-500 text-sm">/{p.interval}</span>
          </>
        )}
      </div>
      <div className="text-sm text-zinc-500 mb-6 min-h-[36px]">{p.tagline}</div>

      <div className="space-y-2 text-xs font-mono text-zinc-500 mb-6 border-y border-zinc-900 py-4">
        <Line>{p.max_artists ? `${p.max_artists.toLocaleString()} artists` : "Unlimited artists"}</Line>
        <Line>{p.max_releases_per_year ? `${p.max_releases_per_year.toLocaleString()} releases / yr` : "Unlimited releases"}</Line>
        <Line>{p.max_admins ? `${p.max_admins} admin seat${p.max_admins > 1 ? "s" : ""}` : "Unlimited admins"}</Line>
      </div>

      <ul className="space-y-2.5 mb-8 text-sm flex-1">
        {p.features.map((f) => (
          <li key={f} className="flex gap-3 text-zinc-300 leading-snug">
            <Check className="w-4 h-4 mt-0.5 flex-shrink-0 text-zinc-500" /> {f}
          </li>
        ))}
      </ul>

      <button
        onClick={onTalk}
        data-testid={`plan-cta-${p.id}`}
        className={`inline-flex items-center justify-center gap-2 px-6 py-3 transition-colors ${
          p.popular
            ? "bg-white text-black hover:bg-zinc-200 font-medium"
            : "border border-zinc-700 text-white hover:bg-zinc-900"
        }`}
      >
        {isEnt ? "Contact Sales" : "Talk to Sales"} <ArrowRight className="w-4 h-4" />
      </button>
    </div>
  );
}

function Line({ children }) {
  return <div className="flex items-center gap-2"><span className="w-1 h-1 bg-zinc-700" />{children}</div>;
}

function CompareRow({ label, values, last }) {
  return (
    <tr className={last ? "" : "border-b border-zinc-900"}>
      <td className="px-6 py-3 text-zinc-400">{label}</td>
      {values.map((v, i) => (
        <td key={i} className="px-6 py-3 text-zinc-200 font-mono text-xs">{v}</td>
      ))}
    </tr>
  );
}

function ContactSalesModal({ initialPlan, plans, onClose }) {
  const [form, setForm] = useState({
    name: "", email: "", company: "",
    plan: initialPlan || "",
    monthly_releases: "", roster_size: "", message: "",
  });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post("/contact/sales", form);
      setDone(true);
    } catch (ex) { toast.error(errMsg(ex)); }
    finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto" onClick={onClose}>
      <div className="bg-zinc-950 border border-zinc-800 max-w-lg w-full my-8" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-900">
          <h2 className="font-display text-xl tracking-tight">Talk to Sales</h2>
          <button onClick={onClose} className="text-zinc-500 hover:text-white" data-testid="contact-close"><X className="w-5 h-5" /></button>
        </div>

        {done ? (
          <div className="p-10 text-center" data-testid="contact-success">
            <div className="w-14 h-14 mx-auto mb-5 border border-emerald-500/30 bg-emerald-500/10 flex items-center justify-center">
              <Check className="w-7 h-7 text-emerald-400" />
            </div>
            <h3 className="font-display text-2xl mb-2">Thanks — we'll be in touch.</h3>
            <p className="text-sm text-zinc-500 mb-6">Your message landed in The Record Base team's inbox. Expect a reply within one business day.</p>
            <button onClick={onClose} className="border border-zinc-700 px-6 py-2.5 hover:bg-zinc-900" data-testid="contact-done-close">Close</button>
          </div>
        ) : (
          <form onSubmit={submit} className="p-6 space-y-4">
            <p className="text-sm text-zinc-500 mb-4">
              Tell us about your label. We'll send you a tailored onboarding link.
            </p>
            <Row>
              <F label="Your Name"><I value={form.name} onChange={(v) => setForm({ ...form, name: v })} required data-testid="cs-name" /></F>
              <F label="Email"><I type="email" value={form.email} onChange={(v) => setForm({ ...form, email: v })} required data-testid="cs-email" /></F>
            </Row>
            <F label="Company / Label">
              <I value={form.company} onChange={(v) => setForm({ ...form, company: v })} required data-testid="cs-company" />
            </F>
            <F label="Plan of interest">
              <select className="w-full bg-zinc-900 border border-zinc-800 text-white px-3 py-2.5 text-sm outline-none" data-testid="cs-plan"
                value={form.plan} onChange={(e) => setForm({ ...form, plan: e.target.value })}>
                <option value="">Not sure / general inquiry</option>
                {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </F>
            <Row>
              <F label="Roster size">
                <select className="w-full bg-zinc-900 border border-zinc-800 text-white px-3 py-2.5 text-sm outline-none" data-testid="cs-roster"
                  value={form.roster_size} onChange={(e) => setForm({ ...form, roster_size: e.target.value })}>
                  <option value="">—</option>
                  <option>1–10 artists</option>
                  <option>11–50 artists</option>
                  <option>51–200 artists</option>
                  <option>200+ artists</option>
                </select>
              </F>
              <F label="Monthly releases">
                <select className="w-full bg-zinc-900 border border-zinc-800 text-white px-3 py-2.5 text-sm outline-none" data-testid="cs-releases"
                  value={form.monthly_releases} onChange={(e) => setForm({ ...form, monthly_releases: e.target.value })}>
                  <option value="">—</option>
                  <option>&lt; 10</option>
                  <option>10–50</option>
                  <option>50–200</option>
                  <option>200+</option>
                </select>
              </F>
            </Row>
            <F label="Anything else?">
              <textarea rows={3} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} data-testid="cs-message"
                className="w-full bg-zinc-900 border border-zinc-800 text-white px-3 py-2.5 text-sm outline-none focus:ring-1 focus:ring-white" />
            </F>
            <button type="submit" disabled={busy} data-testid="cs-submit"
              className="w-full bg-white text-black px-6 py-3 hover:bg-zinc-200 font-medium inline-flex items-center justify-center gap-2 disabled:opacity-60">
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              Send to Sales <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

const Row = ({ children }) => <div className="grid md:grid-cols-2 gap-3">{children}</div>;
const F = ({ label, children }) => (
  <label className="block">
    <span className="text-sm font-medium text-zinc-300 mb-1.5 block">{label}</span>
    {children}
  </label>
);
const I = ({ value, onChange, type = "text", ...rest }) => (
  <input type={type} value={value} onChange={(e) => onChange(e.target.value)}
    className="w-full bg-zinc-900 border border-zinc-800 rounded-none focus:ring-1 focus:ring-white focus:border-white text-white px-3 py-2.5 text-sm outline-none" {...rest} />
);
