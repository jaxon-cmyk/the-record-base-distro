import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, BookOpen, Clock3, LifeBuoy, MessageSquare, Search, ShieldCheck, Sparkles } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { publicAPI, statusAPI, ticketsAPI } from '../lib/api';
import { SiteFooter } from '../components/SiteFooter';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { useAuth } from '../contexts/AuthContext';
import { createBreadcrumbSchema } from '../lib/seo';
import { getDeskStatus, getSupportCategory, supportCategories } from '../lib/supportDesk';
import { hasPrioritySupportAccess } from '../lib/entitlements';
import { FAST_SUPPORT_SLACK_URL, PRIORITY_SUPPORT_SLACK_URL, TRB_DESK_AI_URL } from '../lib/support';

const SUPPORT_DESK_ROLES = new Set(['owner', 'coo', 'cao', 'aceo', 'acoo', 'admin', 'support_agent']);

export default function Support() {
  const { user } = useAuth();
  const [articles, setArticles] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [statusData, setStatusData] = useState(null);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const hasTicketAccess = Boolean(user && user !== false && user.role !== 'viewer');
  const hasDeskManagementAccess = SUPPORT_DESK_ROLES.has(user?.role);
  const hasPrioritySupport = hasPrioritySupportAccess(user);
  const slackSupportUrl = hasPrioritySupport ? PRIORITY_SUPPORT_SLACK_URL : FAST_SUPPORT_SLACK_URL;
  const slackSupportTitle = hasPrioritySupport ? 'Priority support' : 'Fast support replies';
  const slackSupportCopy = hasPrioritySupport
    ? 'Your API+ account includes priority support in The Record Base Slack.'
    : 'Want super fast replies? Join the regular Record Base support Slack for quicker help.';
  const slackSupportDisplayUrl = hasPrioritySupport ? 'therecordbase.slack.com' : 'Join the support Slack';

  useDocumentMeta({
    title: 'TRB Desk | The Record Base Support',
    description: 'Get music distribution support for releases, store rejections, payouts, Content ID, migration, labels, and account issues.',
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
        const requests = [
          publicAPI.getHelpArticles(),
          statusAPI.getSiteStatus(),
        ];
        if (hasTicketAccess) requests.push(ticketsAPI.getAll());
        const [articleResult, statusResult, ticketResult] = await Promise.allSettled(requests);
        if (!active) return;
        setArticles(articleResult.status === 'fulfilled' && Array.isArray(articleResult.value.data) ? articleResult.value.data : []);
        setStatusData(statusResult.status === 'fulfilled' ? statusResult.value.data || null : null);
        setTickets(ticketResult?.status === 'fulfilled' && Array.isArray(ticketResult.value.data) ? ticketResult.value.data : []);
      } catch (err) {
        console.error('Failed to load support center:', err);
      } finally {
        if (active) setLoading(false);
      }
    };
    loadSupportData();
    const timer = window.setInterval(loadSupportData, 60000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [hasTicketAccess]);

  const filteredArticles = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return articles;
    return articles.filter((article) => {
      const haystack = `${article.title || ''} ${article.summary || ''} ${article.category || ''}`.toLowerCase();
      return haystack.includes(needle);
    });
  }, [articles, query]);

  const openTickets = tickets.filter((ticket) => !['resolved', 'closed'].includes(ticket.status));
  const overview = statusData?.overview || {};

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
                <span className="font-unbounded text-base font-bold text-white">TRB Desk</span>
                <p className="text-[11px] uppercase tracking-[0.22em] text-gray-500">Support</p>
              </div>
            </Link>
            <div className="flex items-center gap-3">
              <Link to="/status" className="text-sm text-gray-400 transition-colors hover:text-white">Status</Link>
              {hasTicketAccess && (
                <Link to="/support/new">
                  <Button size="sm" className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                    New Ticket
                  </Button>
                </Link>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
          <section className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
            <div className="rounded-3xl border border-white/10 bg-surface p-8 shadow-[0_20px_80px_rgba(0,0,0,0.35)]">
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#66a8ff]/20 bg-[#0070f3]/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.2em] text-[#c7ddff]">
                <LifeBuoy className="h-3.5 w-3.5" />
                Music distribution support
              </div>
              <h1 className="font-unbounded text-3xl font-black tracking-tight sm:text-5xl">
                Support that understands the release.
              </h1>
              <p className="mt-4 max-w-3xl text-base leading-7 text-gray-300 sm:text-lg">
                Open guided tickets for store rejections, release review, payouts, Content ID, migration, and account issues. TRB Desk keeps ticket context tied to your account and releases.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                {hasDeskManagementAccess && (
                  <Link to="/admin/tickets">
                    <Button className="bg-amber-500 text-black hover:bg-amber-400">
                      Open Management Desk
                    </Button>
                  </Link>
                )}
                {hasTicketAccess ? (
                  <Link to="/support/new">
                    <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                      <MessageSquare className="mr-2 h-4 w-4" />
                      Start a Ticket
                    </Button>
                  </Link>
                ) : (
                  <Link to="/login">
                    <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                      Log In for Ticket Support
                    </Button>
                  </Link>
                )}
                <Link to="/status">
                  <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                    View Status
                  </Button>
                </Link>
              </div>
            </div>

            <div className="rounded-3xl border border-white/10 bg-surface p-8">
              <a
                href={TRB_DESK_AI_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="mb-6 flex items-start gap-4 rounded-2xl border border-[#66a8ff]/30 bg-[#0070f3]/10 p-5 transition-colors hover:border-[#66a8ff]/55 hover:bg-[#0070f3]/15"
              >
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0070f3] text-white">
                  <Sparkles className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9cc7ff]">Questions right now?</p>
                  <h2 className="mt-1 font-unbounded text-lg text-white">Ask TRB Desk AI</h2>
                  <p className="mt-2 text-sm leading-6 text-gray-300">
                    Get quick answers about releases, plans, delivery, Content ID, payouts, and TRB tools. Use a private ticket for account-specific review.
                  </p>
                </div>
                <ArrowRight className="mt-1 h-5 w-5 shrink-0 text-[#66a8ff]" />
              </a>

              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0070f3]/15">
                  <Sparkles className="h-5 w-5 text-[#66a8ff]" />
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-[0.2em] text-[#66a8ff]">Desk overview</p>
                  <h2 className="font-unbounded text-xl text-white">What gets routed where</h2>
                </div>
              </div>
              <div className="mt-5 grid gap-3">
                {[
                  ['Release blockers', 'Reviewed first when release day is affected.'],
                  ['Store issues', 'Routed with platform, rejection, and release context.'],
                  ['Payouts', 'Sent to finance-aware support with account context.'],
                ].map(([title, body]) => (
                  <div key={title} className="rounded-2xl border border-white/10 bg-surface-elevated p-4">
                    <p className="text-sm font-semibold text-white">{title}</p>
                    <p className="mt-1 text-sm leading-6 text-gray-400">{body}</p>
                  </div>
                ))}
              </div>
              <div className="mt-5 rounded-2xl border border-white/10 bg-[#0070f3]/10 p-4 text-sm leading-6 text-gray-300">
                {overview.summary || 'Public status and help center data are checked regularly.'}
              </div>
              <a
                href={slackSupportUrl}
                target="_blank"
                rel="noreferrer"
                className={`mt-4 block rounded-2xl border p-4 transition-colors ${
                  hasPrioritySupport
                    ? 'border-amber-400/25 bg-amber-500/10 hover:border-amber-300/45'
                    : 'border-[#66a8ff]/25 bg-[#0070f3]/10 hover:border-[#66a8ff]/45'
                }`}
              >
                <p className={`text-[11px] font-semibold uppercase tracking-[0.2em] ${hasPrioritySupport ? 'text-amber-200' : 'text-[#9cc7ff]'}`}>
                  {slackSupportTitle}
                </p>
                <p className="mt-2 text-sm leading-6 text-gray-200">{slackSupportCopy}</p>
                <p className={`mt-2 text-sm font-semibold ${hasPrioritySupport ? 'text-amber-100' : 'text-[#c7ddff]'}`}>{slackSupportDisplayUrl}</p>
              </a>
            </div>
          </section>

          <section className="mt-8 grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
            <div className="rounded-3xl border border-white/10 bg-surface p-6">
              <div className="mb-5 flex items-center justify-between gap-4">
                <div>
                  <p className="text-[11px] uppercase tracking-[0.2em] text-[#66a8ff]">Ticket paths</p>
                  <h2 className="font-unbounded text-xl text-white">Start with the right queue.</h2>
                </div>
              </div>
              <div className="grid gap-3">
                {supportCategories.slice(0, 10).map((category) => (
                  <Link
                    key={category.key}
                    to={hasTicketAccess ? `/support/new?category=${category.key}` : '/login'}
                    className="rounded-2xl border border-white/10 bg-surface-elevated p-4 transition-colors hover:border-[#66a8ff]/35"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-white">{category.label}</p>
                        <p className="mt-1 text-sm leading-6 text-gray-400">{category.description}</p>
                      </div>
                      <ArrowRight className="mt-1 h-4 w-4 text-[#66a8ff]" />
                    </div>
                  </Link>
                ))}
              </div>
            </div>

            <div className="space-y-6">
              {hasTicketAccess && (
                <div className="rounded-3xl border border-white/10 bg-surface p-6">
                  <div className="mb-5 flex items-center justify-between">
                    <div>
                      <p className="text-[11px] uppercase tracking-[0.2em] text-emerald-300">My tickets</p>
                      <h2 className="font-unbounded text-xl text-white">Current support threads</h2>
                    </div>
                    <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-gray-300">
                      {openTickets.length} open
                    </span>
                  </div>

                  {loading ? (
                    <div className="rounded-2xl border border-white/10 bg-surface-elevated p-5 text-sm text-gray-400">Loading tickets...</div>
                  ) : tickets.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-white/10 bg-surface-elevated p-5 text-sm text-gray-400">
                      No tickets yet. Start one from a support path and TRB Desk will keep the thread here.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {tickets.slice(0, 5).map((ticket) => {
                        const status = getDeskStatus(ticket.status);
                        const category = getSupportCategory(ticket.category);
                        return (
                          <Link key={ticket.id} to={`/support/tickets/${ticket.id}`} className="block rounded-2xl border border-white/10 bg-surface-elevated p-4 transition-colors hover:border-[#66a8ff]/35">
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <p className="text-xs uppercase tracking-[0.18em] text-[#66a8ff]">{category.label}</p>
                                <h3 className="mt-1 font-semibold text-white">{ticket.ticket_label} / {ticket.subject}</h3>
                                <p className="mt-2 line-clamp-1 text-sm text-gray-400">{ticket.last_message}</p>
                              </div>
                              <span className={`shrink-0 rounded-full border px-2 py-1 text-[11px] font-semibold ${status.pill}`}>
                                {status.label}
                              </span>
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <div className="rounded-3xl border border-white/10 bg-surface p-6">
                <div className="mb-5 flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0070f3]/15">
                    <BookOpen className="h-5 w-5 text-[#66a8ff]" />
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.2em] text-[#66a8ff]">Help center</p>
                    <h2 className="font-unbounded text-xl text-white">Search articles</h2>
                  </div>
                </div>

                <div className="relative mb-5">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
                  <Input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search release, payout, Content ID, OAC..."
                    className="border-white/10 bg-surface-elevated pl-10 text-white"
                  />
                </div>

                {loading ? (
                  <div className="rounded-2xl border border-white/10 bg-surface-elevated p-5 text-sm text-gray-400">Loading articles...</div>
                ) : filteredArticles.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-white/10 bg-surface-elevated p-5 text-sm text-gray-400">
                    No matching articles yet.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredArticles.slice(0, 6).map((article, index) => (
                      <motion.div key={article.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, delay: index * 0.03 }}>
                        <Link to={`/support/articles/${article.slug}`} className="block rounded-2xl border border-white/10 bg-surface-elevated p-4 transition-colors hover:border-[#66a8ff]/35">
                          <p className="text-xs uppercase tracking-[0.18em] text-[#66a8ff]">{(article.category || 'general').replace(/_/g, ' ')}</p>
                          <h3 className="mt-1 font-semibold text-white">{article.title}</h3>
                          <p className="mt-2 line-clamp-2 text-sm leading-6 text-gray-400">{article.summary}</p>
                        </Link>
                      </motion.div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>

          <section className="mt-8 rounded-3xl border border-white/10 bg-white/[0.03] p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <Clock3 className="h-5 w-5 text-[#66a8ff]" />
                <p className="text-sm leading-6 text-gray-300">
                  Tickets with release-day blockers, store rejections, payout issues, or active claims are routed with higher urgency.
                </p>
              </div>
              <Link to="/status" className="text-sm font-medium text-[#9cc7ff] hover:text-white">View platform status</Link>
            </div>
          </section>
        </main>
      </div>

      <SiteFooter />
    </div>
  );
}
