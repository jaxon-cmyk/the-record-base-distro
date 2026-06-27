import { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { useAuth, roleHome } from "@/b2b/contexts/AuthContext";
import { errMsg } from "@/b2b/lib/api";
import { Disc3, Loader2 } from "lucide-react";

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const loc = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      const user = await login(email.trim(), password);
      const dest = loc.state?.from?.pathname || roleHome(user.role);
      navigate(dest, { replace: true });
    } catch (ex) {
      setErr(errMsg(ex));
    } finally {
      setBusy(false);
    }
  };


  return (
    <div className="min-h-screen bg-[#0A0A0A] text-zinc-100 grid lg:grid-cols-2">
      {/* Left visual */}
      <div className="hidden lg:flex relative border-r border-zinc-900 bg-grid">
        <div className="absolute inset-0 bg-gradient-to-br from-transparent via-zinc-950/40 to-[#0A0A0A]" />
        <div className="relative p-16 flex flex-col justify-between w-full">
          <Link to="/" className="flex items-center gap-2 w-fit" data-testid="login-brand">
            <Disc3 className="w-5 h-5" />
            <span className="font-display font-medium tracking-tight">The Record Base</span>
            <span className="text-xs text-zinc-500 font-mono ml-2">/ b2b</span>
          </Link>
          <div>
            <div className="text-xs uppercase tracking-[0.2em] text-zinc-500 mb-3">Operator Portal</div>
            <h2 className="font-display text-4xl font-light tracking-tighter leading-tight max-w-md">
              Sign in to your<br />distribution platform.
            </h2>
            <p className="text-zinc-500 mt-6 max-w-sm text-sm leading-relaxed">
              Four roles, one workflow. Super Admins oversee the platform, Tenants run their labels, Artists ship music.
            </p>
          </div>
          <div className="font-mono text-[11px] text-zinc-600">v1.0 · The Record Base</div>
        </div>
      </div>

      {/* Right form */}
      <div className="flex items-center justify-center p-6 md:p-16">
        <form onSubmit={submit} className="w-full max-w-sm space-y-6">
          <Link to="/" className="lg:hidden flex items-center gap-2 mb-8" data-testid="login-brand-mobile">
            <Disc3 className="w-5 h-5" />
            <span className="font-display font-medium tracking-tight">The Record Base</span>
          </Link>
          <div>
            <h1 className="font-display text-3xl font-medium tracking-tight">Welcome back.</h1>
            <p className="text-sm text-zinc-500 mt-2">Sign in to manage your releases.</p>
          </div>

          <div className="space-y-4">
            <Field label="Email" testid="login-email">
              <input
                type="email" required value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@label.com"
                className="w-full bg-zinc-900 border border-zinc-800 rounded-none focus:ring-1 focus:ring-white focus:border-white text-white px-4 py-2.5 text-sm outline-none transition-colors"
                data-testid="login-email-input"
              />
            </Field>
            <Field label="Password" testid="login-password">
              <input
                type="password" required value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-zinc-900 border border-zinc-800 rounded-none focus:ring-1 focus:ring-white focus:border-white text-white px-4 py-2.5 text-sm outline-none transition-colors"
                data-testid="login-password-input"
              />
            </Field>
          </div>

          {err && (
            <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-3 py-2 text-sm" data-testid="login-error">
              {err}
            </div>
          )}

          <button
            type="submit" disabled={busy}
            data-testid="login-submit"
            className="w-full bg-white text-black px-6 py-3 hover:bg-zinc-200 transition-colors font-medium disabled:opacity-60 inline-flex items-center justify-center gap-2"
          >
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            Sign In
          </button>

        </form>
      </div>
    </div>
  );
}

function Field({ label, testid, children }) {
  return (
    <label className="block" data-testid={testid}>
      <span className="text-sm font-medium text-zinc-300 mb-1.5 block">{label}</span>
      {children}
    </label>
  );
}
