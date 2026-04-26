import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { publicAPI, ticketsAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '../components/ui/button';
import {
  AlertCircle, BookOpen, CheckCircle2, Clock, HelpCircle, MessageSquare, Plus, Sparkles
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
  const [tickets, setTickets] = useState([]);
  const [articles, setArticles] = useState([]);
  const [loading, setLoading] = useState(true);
  const ticketCounts = tickets.reduce((acc, ticket) => {
    acc[ticket.status || 'open'] = (acc[ticket.status || 'open'] || 0) + 1;
    return acc;
  }, {});

  const loadSupportData = useCallback(async () => {
    try {
      const [{ data: ticketData }, { data: articleData }] = await Promise.all([
        ticketsAPI.getAll(),
        publicAPI.getHelpArticles(),
      ]);
      setTickets(Array.isArray(ticketData) ? ticketData : []);
      setArticles(Array.isArray(articleData) ? articleData : []);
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
              Open tickets in their own workspace and read help articles in dedicated views.
            </p>
          </div>
          <Link to="/support/new">
            <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white" data-testid="new-ticket-btn">
              <Plus className="w-4 h-4 mr-2" />
              Open New Ticket
            </Button>
          </Link>
        </div>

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
                  <h2 className="font-unbounded text-lg text-white">Your Tickets</h2>
                  <p className="text-sm text-gray-400">Each ticket opens in its own full thread view.</p>
                </div>
              </div>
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
                <p className="text-sm text-gray-400 mb-4">Open a dedicated ticket window for account, release, or payout help.</p>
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
          </section>
        </div>
      </div>
    </Layout>
  );
}
