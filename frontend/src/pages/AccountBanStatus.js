import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AlertTriangle, Clock3, Mail, Music, ShieldAlert } from 'lucide-react';
import { Button } from '../components/ui/button';
import { AnnouncementBanner } from '../components/AnnouncementBanner';

function readStoredBanStatus() {
  try {
    const raw = window.sessionStorage.getItem('account-ban-status');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function formatDateTime(value) {
  if (!value) return 'Not recorded';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
}

function formatCountdown(ms) {
  if (ms == null) return 'Permanent';
  if (ms <= 0) return 'Ban window ended. Try signing in again.';
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
  return `${minutes}m ${seconds}s`;
}

export default function AccountBanStatus() {
  const location = useLocation();
  const [now, setNow] = useState(() => Date.now());
  const banStatus = location.state?.banStatus || readStoredBanStatus() || {};
  const bannedUntilMs = useMemo(() => {
    if (!banStatus?.banned_until) return null;
    const time = new Date(banStatus.banned_until).getTime();
    return Number.isNaN(time) ? null : time;
  }, [banStatus?.banned_until]);
  const remainingMs = bannedUntilMs == null ? null : bannedUntilMs - now;
  const isPermanent = Boolean(banStatus?.permanent || !banStatus?.banned_until);
  const banWindowEnded = !isPermanent && remainingMs != null && remainingMs <= 0;
  const hasBanDetails = Boolean(banStatus?.active || banStatus?.reason || banStatus?.message || banStatus?.banned_at);
  const reason = banStatus.reason || banStatus.message || 'No reason was provided. Contact support if you need more information.';

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="min-h-screen bg-[#07080d] text-white">
      <AnnouncementBanner />
      <div className="mx-auto flex min-h-screen max-w-5xl flex-col px-4 py-8 sm:px-6 lg:px-8">
        <Link to="/" className="inline-flex items-center gap-2 self-start">
          <div className="flex h-10 w-10 items-center justify-center rounded bg-[#0070f3]">
            <Music className="h-6 w-6 text-white" />
          </div>
          <span className="font-unbounded text-xl font-bold">The Record Base</span>
        </Link>

        <main className="flex flex-1 items-center py-12">
          <div className="grid w-full gap-6 lg:grid-cols-[0.95fr_1.05fr]">
            <section className="rounded-3xl border border-red-500/20 bg-[radial-gradient(circle_at_top_left,rgba(239,68,68,0.18),transparent_34%),linear-gradient(180deg,rgba(255,255,255,0.05),rgba(255,255,255,0.02))] p-6 sm:p-8">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-red-400/30 bg-red-500/15">
                <ShieldAlert className="h-7 w-7 text-red-200" />
              </div>
              <p className="mt-6 text-xs font-semibold uppercase tracking-[0.24em] text-red-200">{banWindowEnded ? 'Ban period ended' : 'Login Blocked'}</p>
              <h1 className="mt-3 font-unbounded text-3xl font-bold leading-tight text-white sm:text-4xl">
                {banWindowEnded ? 'Your scheduled ban period has ended.' : 'Your account is banned right now.'}
              </h1>
              <p className="mt-4 text-sm leading-7 text-white/70">
                {banWindowEnded
                  ? 'Sign in again to check your current account status. Any separate restrictions or a newer ban still apply.'
                  : 'We stopped the sign-in attempt and brought you here so you can see the ban details. You will not be able to use account tools while this restriction is active.'}
              </p>

              <div className="mt-8 rounded-2xl border border-white/10 bg-black/25 p-5">
                <div className="flex items-center gap-3">
                  <Clock3 className="h-5 w-5 text-[#66a8ff]" />
                  <p className="text-sm font-medium text-white">{isPermanent ? 'Permanent ban' : 'Time remaining'}</p>
                </div>
                <p className="mt-3 font-unbounded text-3xl font-bold text-white">
                  {isPermanent ? 'Permanent' : bannedUntilMs == null ? 'End time unavailable' : formatCountdown(remainingMs)}
                </p>
              </div>
            </section>

            <section className="space-y-4">
              <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6">
                <div className="flex items-center gap-3">
                  <AlertTriangle className="h-5 w-5 text-red-300" />
                  <h2 className="font-unbounded text-xl font-semibold">Why You Are Banned</h2>
                </div>
                {!hasBanDetails && (
                  <div className="mt-5 rounded-2xl border border-amber-400/20 bg-amber-500/10 p-4 text-sm leading-7 text-amber-100">
                    We do not have ban details in this browser session. Try signing in again, or contact support with the email on the account.
                  </div>
                )}
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  <Detail label="Email" value={banStatus.email} />
                  <Detail label="Banned At" value={formatDateTime(banStatus.banned_at)} />
                  <Detail label="Ban Ends" value={isPermanent ? 'Permanent' : formatDateTime(banStatus.banned_until)} />
                  <Detail label="Email Notice" value={banStatus.email_status || 'Queued by admin action'} />
                </div>
                <div className="mt-3 rounded-2xl border border-white/10 bg-black/25 p-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-white/40">Reason given</p>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-white/80">{reason}</p>
                </div>
                <div className="mt-3 rounded-2xl border border-white/10 bg-black/25 p-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-white/40">What this means</p>
                  <p className="mt-2 text-sm leading-7 text-white/75">
                    Login, dashboard access, uploads, bank tools, and authenticated API access stay blocked until the ban is removed or the timer ends.
                  </p>
                </div>
              </div>

              <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6">
                <div className="flex items-center gap-3">
                  <Mail className="h-5 w-5 text-[#66a8ff]" />
                  <h2 className="font-unbounded text-xl font-semibold">Need Help?</h2>
                </div>
                <p className="mt-3 text-sm leading-7 text-white/65">
                  If this restriction looks wrong, contact support with the email on the account and any context that helps the review.
                </p>
                <div className="mt-5 flex flex-wrap gap-3">
                  <Button asChild className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                    <a href="mailto:support@therecordbase.zohodesk.com">Contact Support</a>
                  </Button>
                  <Button asChild variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
                    <Link to="/login">Back to Login</Link>
                  </Button>
                </div>
              </div>
            </section>
          </div>
        </main>
      </div>
    </div>
  );
}

function Detail({ label, value }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
      <p className="text-xs uppercase tracking-[0.18em] text-white/40">{label}</p>
      <p className="mt-2 break-words text-sm text-white/85">{value || 'Not recorded'}</p>
    </div>
  );
}
