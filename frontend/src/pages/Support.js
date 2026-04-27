import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { publicAPI, statusAPI, ticketsAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '../components/ui/button';
import {
  AlertCircle, BookOpen, CheckCircle2, Clock, HelpCircle, MessageSquare, Plus, ShieldCheck, Sparkles, ArrowRight
} from 'lucide-react';
import { motion } from 'framer-motion';

const categories = [
  { value: 'general', label: 'General Question' },
  { value: 'distribution', label: 'Distribution Issue' },
  { value: 'payment', label: 'Payment/Royalties' },
  { value: 'technical', label: 'Technical Problem' },
  { value: 'account', label: 'Account Issue' }
];

const statusConfig = {
  open: { label: 'Open', color: 'text-[#0070f3]', icon: MessageSquare },
  waiting_on_admin: { label: 'Waiting on Admin', color: 'text-red-400', icon: AlertCircle },
  waiting_on_user: { label: 'Waiting on You', color: 'text-amber-400', icon: Clock },
  resolved: { label: 'Resolved', color: 'text-emerald-400', icon: CheckCircle2 },
};

export default function Support() {
  const { user } = useAuth();
  const isViewer = user?.role === 'viewer';
  const canViewPrivateTickets = Boolean(user) && !isViewer;
  const [tickets, setTickets] = useState([]);
  const [articles, setArticles] = useState([]);
  const [statusData, setStatusData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [ticketLoadError, setTicketLoadError] = useState('');
  const ticketCounts = tickets.reduce((acc, ticket) => {
    acc[ticket.status || 'open'] = (acc[ticket.status || 'open'] || 0) + 1;
    return acc;
  }, {});

  const loadSupportData = useCallback(async () => {
    try {
      const requests = [publicAPI.getHelpArticles(), statusAPI.getSiteStatus()];
      if (canViewPrivateTickets) {
        requests.unshift(ticketsAPI.getAll());
      }

      const results = await Promise.allSettled(requests);
      const ticketResult = canViewPrivateTickets ? results[0] : null;
      const articleResult = results[canViewPrivateTickets ? 1 : 0];
      const statusResult = results[canViewPrivateTickets ? 2 : 1];

      if (canViewPrivateTickets) {
        if (ticketResult.status === 'fulfilled') {
          setTickets(Array.isArray(ticketResult.value.data) ? ticketResult.value.data : []);
          setTicketLoadError('');
        } else {
          setTickets([]);
          setTicketLoadError(ticketResult.reason?.response?.data?.detail || 'Ticket access is temporarily unavailable.');
        }
      } else {
        setArticles([]);
        setTickets([]);
        setTicketLoadError('');
      }

      if (articleResult.status === 'fulfilled') {
        setArticles(Array.isArray(articleResult.value.data) ? articleResult.value.data : []);
      } else {
        setArticles([]);
      }

      if (statusResult.status === 'fulfilled') {
        setStatusData(statusResult.value.data || null);
      }
    } catch (err) {
      console.error('Failed to load support center:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSupportData();
  }, [loadSupportData]);

  if (isViewer) {
    return (
      <Layout>
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
          <div className="max-w-lg mx-auto rounded-xl border border-white/10 bg-surface p-8 text-center">
            <h1 className="font-unbounded text-2xl text-white mb-3">Read-Only Access</h1>
            <p className="text-gray-400">
              Viewer accounts cannot create support tickets or contact support from this workspace.
            </p>
          </div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4 mb-8">
          <div>
            <h1 className="font-unbounded text-2xl sm:text-3xl font-bold text-white" data-testid="support-title">
              Support Center
            </h1>
            <p className="text-gray-400 mt-1">
              Read help articles, check live service status, and view private tickets if you are signed in.
            </p>
          </div>
          <Link to="/support/new">
            <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white" data-testid="new-ticket-btn">
              <Plus className="w-4 h-4 mr-2" />
              Open New Ticket
            </Button>
          </Link>
        </div>

        <section className="rounded-xl border border-white/10 bg-surface p-6 mb-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-emerald-200">
                <ShieldCheck className="w-3.5 h-3.5" />
                Secure support
              </div>
              <h2 className="font-unbounded text-xl text-white mt-3">Public help docs and private tickets</h2>
              <p className="text-sm text-gray-400 mt-2 max-w-3xl">
                This portal keeps the help center and status page public, while signed-in users can still access their own ticket history.
              </p>
            </div>
            <div className="grid grid-cols-3 gap-3">
              {[
                { label: 'Articles', value: articles.length },
                { label: 'Open', value: canViewPrivateTickets ? (ticketCounts.open || 0) : 'Public' },
                { label: 'Resolved', value: canViewPrivateTickets ? (ticketCounts.resolved || 0) : 'Open' },
              ].map((item) => (
                <div key={item.label} className="rounded-lg border border-white/10 bg-surface-elevated p-3 min-w-0">
                  <p className="text-[11px] uppercase tracking-[0.18em] text-gray-500 mb-1">{item.label}</p>
                  <p className="font-unbounded text-xl text-white">{item.value}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-white/10 bg-surface p-6 mb-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-11 h-11 rounded-lg bg-[#0070f3]/15 flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-[#66a8ff]" />
            </div>
            <div>
              <h2 className="font-unbounded text-lg text-white">Current service snapshot</h2>
              <p className="text-sm text-gray-400">Pulled from the live status feed.</p>
            </div>
          </div>
          <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
            <div className="rounded-xl border border-white/10 bg-surface-elevated p-5">
              <p className="text-[11px] uppercase tracking-[0.2em] text-[#66a8ff] mb-2">AI overview</p>
              <h3 className="font-unbounded text-2xl text-white">{statusData?.overview?.headline || 'Checking status'}</h3>
              <p className="mt-3 text-sm leading-7 text-gray-300">
                {statusData?.overview?.summary || 'We are gathering live service details.'}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {(statusData?.overview?.working || []).slice(0, 4).map((item) => (
                  <span key={item} className="rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-xs text-emerald-200">
                    {item}
                  </span>
                ))}
              </div>
            </div>
            <div className="rounded-xl border border-white/10 bg-surface-elevated p-5">
              <p className="text-sm font-semibold text-white">Security posture</p>
              <div className="mt-3 space-y-3 text-sm text-gray-300">
                {[
                  'Support threads stay private to the signed-in account.',
                  'Compliance docs remain encrypted and access-controlled.',
                  'Status output is sanitized for public viewing.',
                ].map((item) => (
                  <div key={item} className="rounded-lg border border-white/10 bg-white/5 px-3 py-2">
                    {item}
                  </div>
                ))}
              </div>
              <Link to="/status" className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-[#66a8ff] hover:text-white">
                Open public status page
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </section>

        <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr] mb-6">
          <section className="rounded-xl border border-white/10 bg-surface p-6">
            <div className="flex items-center gap-3 mb-5">
              <div className="w-11 h-11 rounded-lg bg-[#0070f3]/15 flex items-center justify-center">
                <Sparkles className="w-5 h-5 text-[#66a8ff]" />
              </div>
              <div>
                <h2 className="font-unbounded text-lg text-white">Getting Started</h2>
                <p className="text-sm text-gray-400">A short path from first question to live support.</p>
              </div>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {[
                { title: 'Read the basics', text: 'Open a help article first for setup, billing, or release workflow answers.' },
                { title: 'Open a ticket', text: 'Create a ticket with a clear subject and the category that matches your issue.' },
                { title: 'Track the timeline', text: 'Watch the status move from waiting on admin to waiting on you or resolved.' },
                { title: 'Reply in thread', text: 'Keep everything in the ticket thread so your history stays in one place.' },
              ].map((item, index) => (
                <div key={item.title} className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                  <div className="flex items-center gap-3 mb-2">
                    <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-sm text-white font-semibold">
                      {index + 1}
                    </div>
                    <h3 className="text-white font-semibold">{item.title}</h3>
                  </div>
                  <p className="text-sm text-gray-400">{item.text}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-white/10 bg-surface p-6">
            <div className="flex items-center gap-3 mb-5">
              <div className="w-11 h-11 rounded-lg bg-emerald-500/15 flex items-center justify-center">
                <MessageSquare className="w-5 h-5 text-emerald-300" />
              </div>
              <div>
                <h2 className="font-unbounded text-lg text-white">Ticket Status Guide</h2>
                <p className="text-sm text-gray-400">See what each status means at a glance.</p>
              </div>
            </div>
            <div className="space-y-3">
              {[
                { key: 'waiting_on_admin', label: 'Waiting on Admin', text: 'The support team is reviewing your ticket.', tone: 'text-red-300 bg-red-500/10 border-red-500/20' },
                { key: 'waiting_on_user', label: 'Waiting on You', text: 'We need a reply, screenshot, or more detail.', tone: 'text-amber-300 bg-amber-500/10 border-amber-500/20' },
                { key: 'resolved', label: 'Resolved', text: 'The issue has been closed and the thread is archived.', tone: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/20' },
              ].map((item) => (
                <div key={item.key} className={`rounded-lg border p-4 ${item.tone}`}>
                  <p className="font-semibold">{item.label}</p>
                  <p className="text-sm opacity-80 mt-1">{item.text}</p>
                </div>
              ))}
            </div>
          </section>
        </div>

        <div className="grid xl:grid-cols-[0.95fr_1.05fr] gap-6">
          <section className="rounded-xl border border-white/10 bg-surface p-6">
            <div className="flex items-center gap-3 mb-5">
              <div className="w-11 h-11 rounded-lg bg-[#0070f3]/15 flex items-center justify-center">
                <BookOpen className="w-5 h-5 text-[#66a8ff]" />
              </div>
              <div>
                <h2 className="font-unbounded text-lg text-white">Help Articles</h2>
                <p className="text-sm text-gray-400">Click any article to open the full reading view.</p>
              </div>
            </div>

            <div className="space-y-4">
              {articles.map((article, index) => (
                <motion.div
                  key={article.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.04 }}
                >
                  <Link
                    to={`/support/articles/${article.slug}`}
                    className="block rounded-lg border border-white/10 bg-surface-elevated p-5 hover:border-[#0070f3]/40"
                  >
                    <p className="text-[11px] uppercase tracking-[0.2em] text-[#66a8ff] mb-2">
                      {(article.category || 'general').replace(/_/g, ' ')}
                    </p>
                    <h3 className="text-white font-semibold text-xl mb-2">{article.title}</h3>
                    <p className="text-sm text-gray-400 mb-4">{article.summary}</p>
                    <p className="text-sm text-gray-300 line-clamp-3">{article.body}</p>
                  </Link>
                </motion.div>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-white/10 bg-surface p-6">
            <div className="flex items-center gap-3 mb-5">
              <div className="w-11 h-11 rounded-lg bg-emerald-500/15 flex items-center justify-center">
                <HelpCircle className="w-5 h-5 text-emerald-300" />
              </div>
              <div>
                <h2 className="font-unbounded text-lg text-white">{canViewPrivateTickets ? 'Your Tickets' : 'Need Private Help?'}</h2>
                <p className="text-sm text-gray-400">
                  {canViewPrivateTickets ? 'Each ticket opens in its own full thread view.' : 'You can use the public support center without logging in. Private ticket history appears after sign-in.'}
                </p>
              </div>
            </div>

            {canViewPrivateTickets ? (
              <>
                <div className="grid grid-cols-3 gap-3 mb-5">
                  {[
                    { label: 'Open', value: ticketCounts.open || 0 },
                    { label: 'Waiting', value: (ticketCounts.waiting_on_admin || 0) + (ticketCounts.waiting_on_user || 0) },
                    { label: 'Resolved', value: ticketCounts.resolved || 0 },
                  ].map((item) => (
                    <div key={item.label} className="rounded-lg border border-white/10 bg-surface-elevated p-3">
                      <p className="text-[11px] uppercase tracking-[0.18em] text-gray-500 mb-1">{item.label}</p>
                      <p className="font-unbounded text-xl text-white">{item.value}</p>
                    </div>
                  ))}
                </div>

                {loading ? (
                  <div className="py-16 text-center text-gray-400">Loading support tickets...</div>
                ) : tickets.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-white/10 bg-surface-elevated p-6 text-center">
                    <h3 className="text-white font-semibold mb-2">No support tickets yet</h3>
                    <p className="text-sm text-gray-400 mb-4">
                      {ticketLoadError || 'Open a dedicated ticket window for account, release, or payout help.'}
                    </p>
                    <Link to="/support/new">
                      <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white">
                        <Plus className="w-4 h-4 mr-2" />
                        Start a Ticket
                      </Button>
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {tickets.map((ticket, index) => {
                      const status = statusConfig[ticket.status] || statusConfig.open;
                      const StatusIcon = status.icon;
                      const categoryLabel = categories.find((item) => item.value === ticket.category)?.label || ticket.category;

                      return (
                        <motion.div
                          key={ticket.id}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: index * 0.04 }}
                        >
                          <Link
                            to={`/support/tickets/${ticket.id}`}
                            className="block rounded-lg border border-white/10 bg-surface-elevated p-4 hover:border-[#0070f3]/40"
                          >
                            <div className="flex items-start justify-between gap-4 mb-2">
                              <div>
                                <div className="flex items-center gap-2 mb-2">
                                  <span className="px-2 py-0.5 rounded text-xs bg-white/10 text-gray-300">{categoryLabel}</span>
                                  <span className={`flex items-center gap-1 text-xs ${status.color}`}>
                                    <StatusIcon className="w-3 h-3" />
                                    {status.label}
                                  </span>
                                </div>
                                <h3 className="text-white font-semibold">{ticket.subject}</h3>
                              </div>
                              <span className="text-xs text-gray-500">
                                {new Date(ticket.last_message_at || ticket.created_at).toLocaleDateString()}
                              </span>
                            </div>
                            <p className="text-sm text-gray-400 line-clamp-2">{ticket.last_message || ticket.message}</p>
                          </Link>
                        </motion.div>
                      );
                    })}
                  </div>
                )}
              </>
            ) : (
              <div className="rounded-lg border border-dashed border-white/10 bg-surface-elevated p-6 text-center">
                <h3 className="text-white font-semibold mb-2">Public support is open</h3>
                <p className="text-sm text-gray-400 mb-4">
                  Browse the help articles and status page without signing in. If you need account-specific help, email support or sign in for a private ticket thread.
                </p>
                <div className="flex flex-wrap justify-center gap-3">
                  <a href="mailto:support@therecordbase.com">
                    <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white">
                      <Plus className="w-4 h-4 mr-2" />
                      Email Support
                    </Button>
                  </a>
                  <a href="mailto:support@therecordbase.com">
                    <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                      Contact Support
                    </Button>
                  </a>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </Layout>
  );
}
