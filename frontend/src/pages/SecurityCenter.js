import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { Copy, KeyRound, Laptop, Loader2, LogOut, ShieldCheck } from 'lucide-react';
import { Layout } from '../components/Layout';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { securityAPI } from '../lib/api';

const detail = (error, fallback) => error?.response?.data?.detail?.message || error?.response?.data?.detail || fallback;

export default function SecurityCenter() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [setup, setSetup] = useState(null);
  const [recoveryCodes, setRecoveryCodes] = useState([]);

  const load = useCallback(async () => {
    try {
      const { data: next } = await securityAPI.getCenter();
      setData(next);
      setError('');
    } catch (err) {
      setError(detail(err, 'Security settings could not be loaded.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const run = async (key, action, success) => {
    setBusy(key); setError(''); setMessage('');
    try {
      const result = await action();
      setMessage(success || result?.data?.message || 'Security settings updated.');
      await load();
      return result;
    } catch (err) {
      setError(detail(err, 'That security change could not be completed.'));
      return null;
    } finally { setBusy(''); }
  };

  const startMfa = async () => {
    const result = await run('setup', () => securityAPI.setupMfa(password));
    if (result) { setSetup(result.data); setPassword(''); }
  };

  const enableMfa = async () => {
    const result = await run('enable', () => securityAPI.enableMfa(code));
    if (result) { setRecoveryCodes(result.data.recovery_codes || []); setSetup(null); setCode(''); }
  };

  const disableMfa = async () => {
    const result = await run('disable', () => securityAPI.disableMfa(password, code));
    if (result) { setPassword(''); setCode(''); }
  };

  if (loading) return <Layout><div className="flex min-h-[60vh] items-center justify-center text-gray-400"><Loader2 className="mr-2 h-5 w-5 animate-spin" />Loading Security Center</div></Layout>;

  return (
    <Layout>
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div><p className="text-xs uppercase tracking-[0.24em] text-gray-500">Account protection</p><h1 className="mt-2 font-unbounded text-3xl font-bold text-white">Security Center</h1><p className="mt-2 text-gray-400">Control sign-in protection, login alerts, and active devices.</p></div>
          <Link to="/privacy-center" className="text-sm text-gray-300 hover:text-white">Open Privacy Center →</Link>
        </div>
        {error && <div className="mb-5 rounded-xl border border-red-500/25 bg-red-500/10 p-4 text-sm text-red-200">{String(error)}</div>}
        {message && <div className="mb-5 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-4 text-sm text-emerald-200">{message}</div>}

        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-white/10 bg-surface p-6">
            <div className="flex items-center gap-3"><span className="rounded-xl bg-white/5 p-3"><ShieldCheck className="h-5 w-5 text-gray-200" /></span><div><h2 className="font-unbounded text-lg text-white">Two-step verification</h2><p className="text-sm text-gray-500">{data?.mfa_enabled ? 'Enabled' : 'Not enabled'}</p></div></div>
            {!data?.mfa_enabled && !setup && !recoveryCodes.length && <div className="mt-5 space-y-3"><p className="text-sm leading-6 text-gray-400">Use an authenticator app at sign-in. Confirm your password to begin.</p><Label className="text-gray-300">Current password</Label><Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="border-white/10 bg-black text-white" /><Button onClick={startMfa} disabled={!password || busy === 'setup'} className="bg-gray-200 text-black hover:bg-white">{busy === 'setup' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Set up authenticator</Button></div>}
            {setup && <div className="mt-5 space-y-3"><p className="text-sm text-gray-300">Scan this QR code with Google Authenticator, Microsoft Authenticator, Apple Passwords, 1Password, Authy, or another TOTP app.</p>{setup.otpauth_uri && <div className="mx-auto w-fit rounded-2xl bg-white p-4 shadow-lg shadow-black/30" data-testid="mfa-setup-qr-code"><QRCodeSVG value={setup.otpauth_uri} size={220} level="M" marginSize={1} bgColor="#ffffff" fgColor="#000000" title="The Record Base authenticator setup QR code" /></div>}<p className="text-center text-xs text-gray-500">Cannot scan it? Enter this setup key manually.</p><div className="flex items-center gap-2 rounded-xl border border-white/10 bg-black p-3 font-mono text-sm text-white"><span className="min-w-0 flex-1 break-all">{setup.secret}</span><button type="button" onClick={() => navigator.clipboard.writeText(setup.secret)} aria-label="Copy authenticator setup key"><Copy className="h-4 w-4" /></button></div><Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="6-digit code" inputMode="numeric" autoComplete="one-time-code" className="border-white/10 bg-black text-white" /><Button onClick={enableMfa} disabled={!code || busy === 'enable'} className="bg-gray-200 text-black hover:bg-white">Verify and enable</Button></div>}
            {recoveryCodes.length > 0 && <div className="mt-5"><p className="text-sm font-semibold text-white">Save these recovery codes now</p><p className="mt-1 text-sm text-amber-200">They are shown only once. Each code works one time.</p><pre className="mt-3 whitespace-pre-wrap rounded-xl border border-white/10 bg-black p-4 text-sm text-gray-200">{recoveryCodes.join('\n')}</pre><Button variant="outline" onClick={() => navigator.clipboard.writeText(recoveryCodes.join('\n'))} className="mt-3 border-white/10 bg-white/5 text-white">Copy codes</Button></div>}
            {data?.mfa_enabled && <div className="mt-5 space-y-3"><p className="text-sm text-gray-400">{data.recovery_codes_remaining} recovery codes remain. Enter your password and an authenticator or recovery code to disable.</p><Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Current password" className="border-white/10 bg-black text-white" /><Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Authenticator or recovery code" className="border-white/10 bg-black text-white" /><Button variant="outline" onClick={disableMfa} disabled={!password || !code || busy === 'disable'} className="border-red-500/30 bg-red-500/10 text-red-200">Disable two-step verification</Button></div>}
          </section>

          <section className="rounded-2xl border border-white/10 bg-surface p-6">
            <div className="flex items-center gap-3"><span className="rounded-xl bg-white/5 p-3"><KeyRound className="h-5 w-5 text-gray-200" /></span><div><h2 className="font-unbounded text-lg text-white">Security alerts</h2><p className="text-sm text-gray-500">Know when your account is accessed</p></div></div>
            <label className="mt-6 flex cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-black/40 p-4"><div><p className="text-sm font-medium text-white">Email me after a sign-in</p><p className="mt-1 text-xs text-gray-500">Includes device, approximate IP, and time.</p></div><input type="checkbox" checked={Boolean(data?.login_alerts_enabled)} onChange={(e) => run('alerts', () => securityAPI.updateLoginAlerts(e.target.checked))} className="h-5 w-5 accent-gray-200" /></label>
            <div className="mt-4 rounded-xl border border-white/10 p-4 text-sm text-gray-400">Last sign-in: {data?.last_login_at ? new Date(data.last_login_at).toLocaleString() : 'Not recorded yet'}</div>
            <button onClick={() => navigate('/forgot-password')} className="mt-5 text-sm text-gray-300 underline-offset-4 hover:text-white hover:underline">Reset my password</button>
          </section>
        </div>

        <section className="mt-6 rounded-2xl border border-white/10 bg-surface p-6">
          <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-unbounded text-lg text-white">Active sessions</h2><p className="mt-1 text-sm text-gray-500">Review devices signed in to this account.</p></div><Button variant="outline" onClick={() => run('others', () => securityAPI.signOutOtherSessions())} className="border-white/10 bg-white/5 text-white"><LogOut className="mr-2 h-4 w-4" />Sign out other sessions</Button></div>
          <div className="mt-5 divide-y divide-white/10 rounded-xl border border-white/10">
            {(data?.sessions || []).map((session) => <div key={session.id} className="flex flex-wrap items-center gap-4 p-4"><Laptop className="h-5 w-5 text-gray-500" /><div className="min-w-0 flex-1"><p className="text-sm font-medium text-white">{session.device_label || 'Unknown device'} {session.current && <span className="ml-2 rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs text-emerald-200">This device</span>}</p><p className="mt-1 text-xs text-gray-500">{session.ip_display || 'IP unavailable'} · Last active {session.last_seen_at ? new Date(session.last_seen_at).toLocaleString() : 'unknown'}</p></div><Button variant="outline" onClick={async () => { const result = await run(session.id, () => securityAPI.revokeSession(session.id)); if (result?.data?.current_session) window.location.assign('/login'); }} className="border-white/10 bg-black text-gray-200">Sign out</Button></div>)}
            {!(data?.sessions || []).length && <p className="p-5 text-sm text-gray-500">Sessions will appear after your next sign-in.</p>}
          </div>
        </section>
      </div>
    </Layout>
  );
}
