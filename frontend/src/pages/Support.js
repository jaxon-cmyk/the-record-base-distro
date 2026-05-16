import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  BookOpen,
  LifeBuoy,
  MessageSquare,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Button } from '../components/ui/button';
import { publicAPI, statusAPI } from '../lib/api';
import { SiteFooter } from '../components/SiteFooter';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { useAuth } from '../contexts/AuthContext';
import { createBreadcrumbSchema } from '../lib/seo';
import { SUPPORT_CENTER_URL, buildSupportMailto, SUPPORT_EMAIL } from '../lib/support';

const SUPPORT_DESK_ROLES = new Set(['owner', 'admin', 'support_agent', 'qc_officer']);

export default function Support() {
  const { user } = useAuth();
  const [articles, setArticles] = useState([]);
  const [statusData, setStatusData] = useState(null);
  const [loading, setLoading] = useState(true);
  useDocumentMeta({
    title: 'Support Center | The Record Base',
    description: 'Browse public support articles, check live status, and contact the right team without logging in.',
    canonicalPath: '/support',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Support', path: '/support' },
    ]),
  });

  useEffect(() => {
    let active = true;

    const loadSupportData = async () => {
      try {
        const [articleResult, statusResult] = await Promise.allSettled([
          publicAPI.getHelpArticles(),
          statusAPI.getSiteStatus(),
        ]);

        if (!active) return;

        if (articleResult.status === 'fulfilled') {
          setArticles(Array.isArray(articleResult.value.data) ? articleResult.value.data : []);
        } else {
          setArticles([]);
        }

        if (statusResult.status === 'fulfilled') {
          setStatusData(statusResult.value.data || null);
        } else {
          setStatusData(null);
        }
      } catch (err) {
        console.error('Failed to load support center:', err);
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    loadSupportData();
    const timer = window.setInterval(loadSupportData, 60000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const overview = statusData?.overview || {};
  const components = Array.isArray(overview.components) ? overview.components : [];
  const hasPrivateTicketAccess = Boolean(user && user !== false && user.role !== 'viewer');
  const hasSupportDeskAccess = SUPPORT_DESK_ROLES.has(user?.role);
  const ticketButtonLabel = hasSupportDeskAccess ? 'Open Zoho Desk' : 'Submit a Ticket';
  const ticketTitle = hasSupportDeskAccess ? 'Zoho ticket desk' : 'Support tickets';
  const ticketBody = hasSupportDeskAccess
    ? 'Open the Zoho-hosted support desk that now owns ticket intake.'
    : 'Submit account-specific or release-specific issues through the hosted support center.';

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(0,112,243,0.22),rgba(10,10,10,0.96)_48%)]" />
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
                <p className="text-[11px] uppercase tracking-[0.22em] text-gray-500">Support</p>
              </div>
            </Link>
            <div className="flex items-center gap-3">
              <Link to="/status" className="text-sm text-gray-400 transition-colors hover:text-white">
                Status
              </Link>
              <Link to="/contact" className="text-sm text-gray-400 transition-colors hover:text-white">
                Contact
              </Link>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
          <section className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
            <div className="rounded-3xl border border-white/10 bg-surface p-8 shadow-[0_20px_80px_rgba(0,0,0,0.35)]">
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.2em] text-emerald-200">
                <LifeBuoy className="h-3.5 w-3.5" />
                Public support
              </div>
              <h1 className="font-unbounded text-3xl font-black tracking-tight sm:text-5xl">
                Support Center
              </h1>
              <p className="mt-4 max-w-3xl text-base leading-7 text-gray-300 sm:text-lg">
                Browse help articles, check live service status, and reach the support team without logging in.
              </p>

              <div className="mt-8 flex flex-wrap gap-3">
                <a href={SUPPORT_CENTER_URL}>
                  <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                    <MessageSquare className="mr-2 h-4 w-4" />
                    Submit a Ticket
                  </Button>
                </a>
                <Link to="/status">
                  <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                    View Status
                  </Button>
                </Link>
              </div>
            </div>

            <div className="rounded-3xl border border-white/10 bg-surface p-8">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0070f3]/15">
                  <Sparkles className="h-5 w-5 text-[#66a8ff]" />
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-[0.2em] text-[#66a8ff]">Status overview</p>
                  <h2 className="font-unbounded text-xl text-white">What looks good right now</h2>
                </div>
              </div>

              <div className="mt-5 rounded-2xl border border-white/10 bg-surface-elevated p-5">
                <p className="text-sm text-gray-400">Quick summary</p>
                <p className="mt-2 text-base leading-7 text-gray-200">
                  {overview.summary || 'We are pulling the latest status details now.'}
                </p>
              </div>

              <div className="mt-5">
                <p className="text-sm font-semibold text-white">Working now</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {(overview.working || []).map((item) => (
                    <span key={item} className="rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-xs text-emerald-200">
                      {item}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-5 rounded-2xl border border-white/10 bg-[#0070f3]/10 p-4 text-sm text-gray-200">
                <p className="flex items-center gap-2 font-semibold text-white">
                  <ShieldCheck className="h-4 w-4 text-[#9cc7ff]" />
                  Secure by default
                </p>
                <p className="mt-2 leading-6 text-gray-300">
                  Support articles are public, and ticket intake now runs through the hosted Zoho support center.
                </p>
              </div>
            </div>
          </section>

          <section className="mt-8 grid gap-6 lg:grid-cols-[0.95fr_1.05fr]">
            <div className="rounded-3xl border border-white/10 bg-surface p-8">
              <div className="flex items-center gap-3 mb-5">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0070f3]/15">
                  <BookOpen className="h-5 w-5 text-[#66a8ff]" />
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-[0.2em] text-[#66a8ff]">Help center</p>
                  <h2 className="font-unbounded text-xl text-white">Support Articles</h2>
                </div>
              </div>

              {loading ? (
                <div className="rounded-2xl border border-white/10 bg-surface-elevated p-6 text-gray-400">Loading articles...</div>
              ) : articles.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/10 bg-surface-elevated p-6 text-gray-400">
                  No help articles are published yet.
                </div>
              ) : (
                <div className="space-y-4">
                  {articles.map((article, index) => (
                    <motion.div
                      key={article.id}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.3, delay: index * 0.05 }}
                    >
                      <Link
                        to={`/support/articles/${article.slug}`}
                        className="block rounded-2xl border border-white/10 bg-surface-elevated p-5 transition-colors hover:border-[#0070f3]/40"
                      >
                        <p className="text-[11px] uppercase tracking-[0.2em] text-[#66a8ff] mb-2">
                          {(article.category || 'general').replace(/_/g, ' ')}
                        </p>
                        <h3 className="text-xl font-semibold text-white">{article.title}</h3>
                        <p className="mt-3 text-sm leading-6 text-gray-400">{article.summary}</p>
                        <div className="mt-4 flex items-center gap-1 text-sm font-medium text-[#66a8ff]">
                          Read article
                          <ArrowRight className="h-4 w-4" />
                        </div>
                      </Link>
                    </motion.div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-3xl border border-white/10 bg-surface p-8">
              <div className="flex items-center gap-3 mb-5">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/15">
                  <MessageSquare className="h-5 w-5 text-emerald-300" />
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-[0.2em] text-emerald-300">Need help fast?</p>
                  <h2 className="font-unbounded text-xl text-white">Contact options</h2>
                </div>
              </div>

              <div className="space-y-3">
                <a href={SUPPORT_CENTER_URL} className="block rounded-2xl border border-white/10 bg-surface-elevated p-4 hover:border-[#0070f3]/40">
                  <p className="text-sm font-semibold text-white">Support Center</p>
                  <p className="mt-1 text-sm text-gray-400">Best for account help, release questions, product support, and ticket tracking.</p>
                </a>
                {hasPrivateTicketAccess && (
                  <a href={SUPPORT_CENTER_URL} className="block rounded-2xl border border-white/10 bg-surface-elevated p-4 hover:border-[#0070f3]/40">
                    <p className="text-sm font-semibold text-white">{ticketTitle}</p>
                    <p className="mt-1 text-sm text-gray-400">{ticketBody}</p>
                    <div className="mt-4 flex items-center gap-1 text-sm font-medium text-[#66a8ff]">
                      {ticketButtonLabel}
                      <ArrowRight className="h-4 w-4" />
                    </div>
                  </a>
                )}
                <a href={buildSupportMailto()} className="block rounded-2xl border border-white/10 bg-surface-elevated p-4 hover:border-[#0070f3]/40">
                  <p className="text-sm font-semibold text-white">Email Support</p>
                  <p className="mt-1 text-sm text-gray-400">{SUPPORT_EMAIL}</p>
                </a>
                <a href="mailto:corporate@therecordbase.com" className="block rounded-2xl border border-white/10 bg-surface-elevated p-4 hover:border-[#0070f3]/40">
                  <p className="text-sm font-semibold text-white">Corporate Inquiries</p>
                  <p className="mt-1 text-sm text-gray-400">Best for business development, enterprise setups, and partnerships.</p>
                </a>
              </div>

              <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
                <p className="text-sm font-semibold text-white">Service surfaces</p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {components.length > 0 ? (
                    components.map((component) => (
                      <div key={component.key} className="rounded-xl border border-white/10 bg-black/20 px-3 py-2">
                        <p className="text-[11px] uppercase tracking-[0.18em] text-gray-500">{component.label}</p>
                        <p className="text-sm text-gray-200 mt-1">{component.status?.replace(/_/g, ' ')}</p>
                      </div>
                    ))
                  ) : (
                    <div className="rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm text-gray-300">
                      Status details are loading.
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>
        </main>
      </div>

      <SiteFooter />
    </div>
  );
}
