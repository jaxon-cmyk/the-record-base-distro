import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ShieldCheck, Activity, CircleCheckBig, Clock3, LifeBuoy, Lock, Sparkles, ArrowRight } from 'lucide-react';
import { Button } from '../components/ui/button';
import { statusAPI } from '../lib/api';
import { SiteFooter } from '../components/SiteFooter';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { SUPPORT_CENTER_URL } from '../lib/support';

const toneStyles = {
  success: 'border-emerald-500/20 bg-emerald-500/10 text-emerald-200',
  warning: 'border-amber-500/20 bg-amber-500/10 text-amber-200',
  neutral: 'border-white/10 bg-white/[0.05] text-gray-300',
};

const componentToneStyles = {
  operational: 'border-emerald-500/20 bg-emerald-500/10 text-emerald-200',
  degraded: 'border-amber-500/20 bg-amber-500/10 text-amber-200',
  outage: 'border-red-500/25 bg-red-500/10 text-red-200',
  not_configured: 'border-white/10 bg-white/[0.05] text-gray-300',
  not_monitored: 'border-white/10 bg-white/[0.05] text-gray-300',
};

function formatStatusLabel(status) {
  return (status || 'unknown').replace(/_/g, ' ');
}

export default function Status() {
  const [statusData, setStatusData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  useDocumentMeta({
    title: 'Platform Status | The Record Base',
    description: 'Check current platform status, maintenance state, support availability, and operational updates for The Record Base.',
    canonicalPath: '/status',
  });

  useEffect(() => {
    let active = true;
    const loadStatus = async () => {
      try {
        const { data } = await statusAPI.getSiteStatus();
        if (!active) return;
        if (!data?.overview || typeof data.overview !== 'object') {
          throw new Error('The status API returned an invalid response.');
        }
        setStatusData(data);
        setLoadError('');
      } catch (err) {
        console.error('Failed to load status data:', err);
        if (active) {
          setLoadError('Status data could not be refreshed. No service health claims are being made until the check succeeds.');
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    loadStatus();
    const timer = window.setInterval(loadStatus, 60 * 60 * 1000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const overview = statusData?.overview || {};
  const statusUnavailable = !loading && Boolean(loadError || !statusData?.overview);
  const overallTone = loading
    ? toneStyles.neutral
    : statusUnavailable
      ? toneStyles.warning
      : (toneStyles[overview.tone] || toneStyles.neutral);
  const components = statusUnavailable ? [] : (Array.isArray(overview.components) ? overview.components : []);
  const workingItems = statusUnavailable ? [] : (Array.isArray(overview.working) ? overview.working : []);
  const watchoutItems = statusUnavailable
    ? [loadError || 'Current status is unavailable.']
    : (Array.isArray(overview.watchouts) ? overview.watchouts : []);

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(0,112,243,0.22),rgba(10,10,10,0.96)_50%)]" />
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#66a8ff]/60 to-transparent" />
      <div className="relative">
        <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0a0a0a]/95 backdrop-blur-xl">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
            <Link to="/" className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0070f3] shadow-[0_0_30px_rgba(0,112,243,0.35)]">
                <ShieldCheck className="h-5 w-5 text-white" />
              </div>
              <div>
                <span className="font-unbounded text-base font-bold text-white">The Record Base</span>
                <p className="text-[11px] uppercase tracking-[0.22em] text-gray-500">Public status</p>
              </div>
            </Link>
            <div className="flex items-center gap-3">
              <a href={SUPPORT_CENTER_URL} className="text-sm text-gray-400 transition-colors hover:text-white">
                Support
              </a>
              <Link to="/contact" className="text-sm text-gray-400 transition-colors hover:text-white">
                Contact
              </Link>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
          <section className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
            <div className="rounded-3xl border border-white/10 bg-surface p-8 shadow-[0_20px_80px_rgba(0,0,0,0.35)]">
              <div className={`mb-5 inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.2em] ${overallTone}`}>
                <Activity className="h-3.5 w-3.5" />
                {loading ? 'Checking status' : statusUnavailable ? 'Status unavailable' : formatStatusLabel(overview.tone)}
              </div>
              <h1 className="font-unbounded text-3xl font-black tracking-tight sm:text-5xl">
                Service status for The Record Base
              </h1>
              <p className="mt-4 max-w-3xl text-base leading-7 text-gray-300 sm:text-lg">
                {statusUnavailable
                  ? loadError
                  : (overview.summary || 'Current platform status, the latest overview, and the quickest path into support.')}
              </p>

              <div className="mt-8 grid gap-4 sm:grid-cols-3">
                {[
                  {
                    label: 'Platform',
                    value: loading ? 'Checking' : statusUnavailable ? 'Unknown' : statusData?.maintenance_mode ? 'Maintenance' : 'Live',
                    icon: statusUnavailable || statusData?.maintenance_mode ? Clock3 : CircleCheckBig,
                  },
                  {
                    label: 'Support docs',
                    value: loading ? 'Checking' : statusUnavailable ? 'Unknown' : `${statusData?.help_articles_count ?? 0}`,
                    icon: LifeBuoy,
                  },
                  {
                    label: 'Version',
                    value: loading ? 'Checking' : statusUnavailable ? 'Unknown' : (statusData?.version || 'Unknown'),
                    icon: Sparkles,
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.label} className="rounded-2xl border border-white/10 bg-surface-elevated p-4">
                      <div className="flex items-center gap-2 text-gray-400">
                        <Icon className="h-4 w-4 text-[#66a8ff]" />
                        <span className="text-xs uppercase tracking-[0.18em]">{item.label}</span>
                      </div>
                      <p className="mt-2 font-unbounded text-lg text-white">{item.value}</p>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-3xl border border-white/10 bg-surface p-8">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0070f3]/15">
                  <Sparkles className="h-5 w-5 text-[#66a8ff]" />
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-[0.2em] text-[#66a8ff]">Status overview</p>
                  <h2 className="font-unbounded text-xl text-white">Latest status details</h2>
                </div>
              </div>

              <div className="mt-5 rounded-2xl border border-white/10 bg-surface-elevated p-5">
                <p className="text-sm text-gray-400">Quick summary</p>
                <p className="mt-2 text-base leading-7 text-gray-200">
                  {statusUnavailable ? loadError : (overview.summary || 'We are pulling the latest status details now.')}
                </p>
              </div>

              <div className="mt-5">
                <p className="text-sm font-semibold text-white">Working now</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {workingItems.map((item) => (
                    <span key={item} className="rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-xs text-emerald-200">
                      {item}
                    </span>
                  ))}
                  {!loading && workingItems.length === 0 ? (
                    <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-gray-300">
                      No current confirmation available
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="mt-5">
                <p className="text-sm font-semibold text-white">What to watch</p>
                <ul className="mt-3 space-y-2 text-sm text-gray-300">
                  {watchoutItems.map((item) => (
                    <li key={item} className="rounded-xl border border-white/10 bg-white/5 px-3 py-2">
                      {item}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-6 rounded-2xl border border-white/10 bg-[#0070f3]/10 p-4 text-sm text-gray-200">
                <p className="flex items-center gap-2 font-semibold text-white">
                  <Lock className="h-4 w-4 text-[#9cc7ff]" />
                  Security note
                </p>
                <p className="mt-2 leading-6 text-gray-300">
                  Public status is sanitized. Private ticket threads, compliance files, and owner-only areas stay behind authenticated portals.
                </p>
              </div>
            </div>
          </section>

          <section className="mt-8">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] uppercase tracking-[0.2em] text-[#66a8ff]">Component map</p>
                <h2 className="font-unbounded text-xl text-white">Service surfaces</h2>
              </div>
              <p className="text-sm text-gray-400">
                Updated {statusUnavailable
                  ? 'unavailable'
                  : statusData?.overview?.generated_at
                    ? new Date(statusData.overview.generated_at).toLocaleString()
                    : 'checking'}
              </p>
            </div>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {components.map((component, index) => (
                <motion.div
                  key={component.key}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: index * 0.05 }}
                  className="rounded-2xl border border-white/10 bg-surface p-5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[11px] uppercase tracking-[0.18em] text-gray-500">{component.key}</p>
                      <h3 className="mt-1 font-unbounded text-lg text-white">{component.label}</h3>
                    </div>
                    <span className={`rounded-full border px-3 py-1 text-xs font-medium ${componentToneStyles[component.status] || componentToneStyles.not_monitored}`}>
                      {formatStatusLabel(component.status)}
                    </span>
                  </div>
                  <p className="mt-3 text-sm leading-6 text-gray-300">{component.description}</p>
                  <div className="mt-4 flex items-center justify-between text-[11px] text-gray-500">
                    <span>{Number.isFinite(component.latency_ms) ? `${component.latency_ms} ms` : 'Latency unavailable'}</span>
                    <span>{component.checked_at ? `Checked ${new Date(component.checked_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ''}</span>
                  </div>
                </motion.div>
              ))}
              {!loading && components.length === 0 ? (
                <div className="rounded-2xl border border-amber-500/20 bg-amber-500/10 p-5 text-sm text-amber-100">
                  Component status is unavailable. Refresh this page before relying on any service-health indication.
                </div>
              ) : null}
            </div>
          </section>

          <section className="mt-8 grid gap-6 lg:grid-cols-[0.95fr_1.05fr]">
            <div className="rounded-3xl border border-white/10 bg-surface p-8">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/15">
                  <LifeBuoy className="h-5 w-5 text-emerald-300" />
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-[0.2em] text-emerald-300">Need help?</p>
                  <h2 className="font-unbounded text-xl text-white">Support portal</h2>
                </div>
              </div>
              <p className="mt-4 text-sm leading-7 text-gray-300">
                Open the hosted support portal for tickets, articles, and account-specific help.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <a href={SUPPORT_CENTER_URL}>
                  <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                    Open Support
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                </a>
                <Link to="/contact">
                  <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                    Contact Us
                  </Button>
                </Link>
              </div>
            </div>

            <div className="rounded-3xl border border-white/10 bg-surface p-8">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0070f3]/15">
                  <Lock className="h-5 w-5 text-[#66a8ff]" />
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-[0.2em] text-[#66a8ff]">Secure by default</p>
                  <h2 className="font-unbounded text-xl text-white">Protected operations</h2>
                </div>
              </div>
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                {[
                  'Compliance files are encrypted and access-controlled.',
                  'Owner-only tools stay behind authenticated admin routes.',
                  'Status output is sanitized for public viewing.',
                  'Support ticket intake runs through the hosted support center.',
                ].map((item) => (
                  <div key={item} className="rounded-2xl border border-white/10 bg-surface-elevated p-4 text-sm text-gray-300">
                    {item}
                  </div>
                ))}
              </div>
            </div>
          </section>
        </main>
      </div>

      <SiteFooter />
    </div>
  );
}
