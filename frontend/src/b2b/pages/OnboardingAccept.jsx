import { useEffect, useState } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { api, errMsg } from "@/b2b/lib/api";
import { Disc3, ArrowRight, Loader2, CheckCircle2 } from "lucide-react";

export default function OnboardingAccept() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [invite, setInvite] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const [form, setForm] = useState({
    tenant_name: "", tenant_slug: "", owner_email: "", owner_name: "",
    owner_password: "", accent_color: "#F59E0B", primary_domain: "",
  });

  useEffect(() => {
    api.get(`/onboarding/${token}`)
      .then((r) => {
        setInvite(r.data.invite);
        setForm((f) => ({
          ...f,
          tenant_name: r.data.invite.label_name,
          tenant_slug: r.data.invite.label_name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
          owner_email: r.data.invite.contact_email,
        }));
      })
      .catch((e) => setErr(errMsg(e)));
  }, [token]);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      await api.post(`/onboarding/${token}/accept`, form);
      setDone(true);
      setTimeout(() => navigate("/app/tenant"), 1500);
    } catch (ex) {
      setErr(errMsg(ex));
    } finally {
      setBusy(false);
    }
  };

  if (err && !invite) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0A0A0A] text-zinc-100 px-6">
        <div className="max-w-md w-full border border-zinc-900 p-10 text-center" data-testid="onboarding-error">
          <h1 className="font-display text-2xl mb-2">Invite Invalid</h1>
          <p className="text-zinc-500 text-sm mb-6">{err}</p>
          <Link to="/" className="text-white underline text-sm">← Back home</Link>
        </div>
      </div>
    );
  }
  if (!invite) {
    return <div className="min-h-screen flex items-center justify-center text-zinc-500">Loading invite…</div>;
  }

  if (done) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0A0A0A] text-zinc-100 px-6" data-testid="onboarding-success">
        <div className="text-center">
          <CheckCircle2 className="w-12 h-12 mx-auto text-emerald-400 mb-4" />
          <h1 className="font-display text-3xl">Welcome aboard.</h1>
          <p className="text-zinc-500 mt-2">Redirecting you to your dashboard…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-zinc-100">
      <header className="border-b border-zinc-900">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center">
          <Link to="/" className="flex items-center gap-2">
            <Disc3 className="w-5 h-5" />
            <span className="font-display font-medium tracking-tight">The Record Base</span>
          </Link>
        </div>
      </header>
      <div className="max-w-2xl mx-auto px-6 py-16">
        <div className="text-xs uppercase tracking-[0.2em] text-zinc-500 mb-3">Onboarding</div>
        <h1 className="font-display text-4xl tracking-tighter font-light mb-3">
          Welcome, {invite.label_name}.
        </h1>
        <p className="text-zinc-500 mb-10">
          You've been invited by The Record Base. Set up your tenant and admin account below — your <span className="font-mono text-zinc-300">{invite.plan}</span> plan is locked in.
        </p>

        <form onSubmit={submit} className="space-y-5">
          <Row>
            <Field label="Label / Tenant Name" required>
              <Input value={form.tenant_name} onChange={(v) => setForm({ ...form, tenant_name: v })} data-testid="onb-tenant-name" />
            </Field>
            <Field label="Tenant Slug" required hint="Used for your subdomain">
              <Input value={form.tenant_slug} onChange={(v) => setForm({ ...form, tenant_slug: v.toLowerCase().replace(/[^a-z0-9-]/g, "") })} data-testid="onb-tenant-slug" />
            </Field>
          </Row>
          <Row>
            <Field label="Owner Name" required>
              <Input value={form.owner_name} onChange={(v) => setForm({ ...form, owner_name: v })} data-testid="onb-owner-name" />
            </Field>
            <Field label="Owner Email" required>
              <Input type="email" value={form.owner_email} onChange={(v) => setForm({ ...form, owner_email: v })} data-testid="onb-owner-email" />
            </Field>
          </Row>
          <Row>
            <Field label="Password" required hint="At least 8 chars">
              <Input type="password" minLength={8} value={form.owner_password} onChange={(v) => setForm({ ...form, owner_password: v })} data-testid="onb-owner-password" />
            </Field>
            <Field label="Primary Domain" hint="Optional, e.g. label.com">
              <Input value={form.primary_domain} onChange={(v) => setForm({ ...form, primary_domain: v })} data-testid="onb-domain" />
            </Field>
          </Row>
          <Field label="Brand Accent Color" hint="Hex color for sidebar & buttons">
            <div className="flex gap-3 items-center">
              <input type="color" value={form.accent_color} onChange={(e) => setForm({ ...form, accent_color: e.target.value })} className="w-12 h-10 bg-transparent border border-zinc-800" data-testid="onb-color" />
              <Input value={form.accent_color} onChange={(v) => setForm({ ...form, accent_color: v })} />
            </div>
          </Field>

          {err && <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-3 py-2 text-sm" data-testid="onb-error">{err}</div>}

          <button type="submit" disabled={busy} data-testid="onb-submit"
            className="bg-white text-black px-6 py-3 hover:bg-zinc-200 transition-colors font-medium disabled:opacity-60 inline-flex items-center gap-2">
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            Create Tenant <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}

function Row({ children }) { return <div className="grid md:grid-cols-2 gap-4">{children}</div>; }
function Field({ label, hint, required, children }) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-zinc-300 mb-1.5 block">
        {label} {required && <span className="text-red-400">*</span>}
      </span>
      {children}
      {hint && <span className="text-xs text-zinc-500 mt-1 block">{hint}</span>}
    </label>
  );
}
function Input({ type = "text", value, onChange, ...rest }) {
  return (
    <input
      type={type} value={value} onChange={(e) => onChange(e.target.value)}
      className="w-full bg-zinc-900 border border-zinc-800 rounded-none focus:ring-1 focus:ring-white focus:border-white text-white px-3 py-2.5 text-sm outline-none transition-colors"
      {...rest}
    />
  );
}
