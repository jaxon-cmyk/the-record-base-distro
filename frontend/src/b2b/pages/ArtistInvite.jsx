import { useEffect, useState } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { api, errMsg } from "@/b2b/lib/api";
import { useAuth } from "@/b2b/contexts/AuthContext";
import { Disc3, Loader2, ArrowRight } from "lucide-react";

export default function ArtistInvite() {
  const { token } = useParams();
  const { refresh } = useAuth();
  const navigate = useNavigate();
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", password: "" });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      await api.post("/auth/register", { ...form, invite_token: token });
      await refresh();
      navigate("/app/artist");
    } catch (ex) {
      setErr(errMsg(ex));
    } finally {
      setBusy(false);
    }
  };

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
      <div className="max-w-md mx-auto px-6 py-24">
        <div className="text-xs uppercase tracking-[0.2em] text-zinc-500 mb-3">Artist Signup</div>
        <h1 className="font-display text-4xl tracking-tighter font-light mb-3">Join your label.</h1>
        <p className="text-zinc-500 mb-10 text-sm">
          You've been invited to release music through your label's RecordBase distribution platform.
        </p>

        <form onSubmit={submit} className="space-y-4" data-testid="artist-invite-form">
          <Field label="Full Name">
            <Input value={form.name} onChange={(v) => setForm({ ...form, name: v })} data-testid="ai-name" required />
          </Field>
          <Field label="Email">
            <Input type="email" value={form.email} onChange={(v) => setForm({ ...form, email: v })} data-testid="ai-email" required />
          </Field>
          <Field label="Password" hint="Minimum 8 characters">
            <Input type="password" minLength={8} value={form.password} onChange={(v) => setForm({ ...form, password: v })} data-testid="ai-password" required />
          </Field>
          {err && <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-3 py-2 text-sm" data-testid="ai-error">{err}</div>}
          <button type="submit" disabled={busy} data-testid="ai-submit"
            className="bg-white text-black px-6 py-3 hover:bg-zinc-200 transition-colors font-medium disabled:opacity-60 inline-flex items-center gap-2 w-full justify-center">
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            Create Account <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}

function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-zinc-300 mb-1.5 block">{label}</span>
      {children}
      {hint && <span className="text-xs text-zinc-500 mt-1 block">{hint}</span>}
    </label>
  );
}
function Input({ type = "text", value, onChange, ...rest }) {
  return (
    <input
      type={type} value={value} onChange={(e) => onChange(e.target.value)}
      className="w-full bg-zinc-900 border border-zinc-800 rounded-none focus:ring-1 focus:ring-white focus:border-white text-white px-3 py-2.5 text-sm outline-none"
      {...rest}
    />
  );
}
