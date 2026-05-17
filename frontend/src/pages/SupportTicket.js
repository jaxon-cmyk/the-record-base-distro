import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Clock3, Loader2, Send, ShieldCheck } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Textarea } from '../components/ui/textarea';
import { SiteFooter } from '../components/SiteFooter';
import { ticketsAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { toast } from '../components/ui/sonner';
import { buildSupportMailto } from '../lib/support';
import { getDeskStatus, getSupportCategory } from '../lib/supportDesk';

export default function SupportTicket() {
  const { ticketId } = useParams();
  const { user } = useAuth();
  const [ticket, setTicket] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [replyMessage, setReplyMessage] = useState('');
  const [replying, setReplying] = useState(false);

  const loadTicket = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const { data } = await ticketsAPI.getOne(ticketId);
      setTicket(data);
    } catch (err) {
      const detail = err.response?.data?.detail || err.message || 'We could not load this support thread.';
      setLoadError(detail);
      setTicket(null);
    } finally {
      setLoading(false);
    }
  }, [ticketId]);

  useEffect(() => {
    loadTicket();
  }, [loadTicket]);

  const activeStatus = useMemo(
    () => getDeskStatus(ticket?.status),
    [ticket?.status],
  );
  const activeCategory = useMemo(
    () => getSupportCategory(ticket?.category),
    [ticket?.category],
  );

  const handleReply = async () => {
    const nextMessage = replyMessage.trim();
    if (!nextMessage) return;
    setReplying(true);
    try {
      const { data } = await ticketsAPI.reply(ticketId, { message: nextMessage });
      setTicket(data);
      setReplyMessage('');
      toast.success('Reply sent.');
    } catch (err) {
      const detail = err.response?.data?.detail || err.message || 'We could not send your reply.';
      toast.error(detail);
    } finally {
      setReplying(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(0,112,243,0.18),rgba(10,10,10,0.96)_52%)]" />
      <div className="relative">
        <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0a0a0a]/95 backdrop-blur-xl">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
            <a href="/support" className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0070f3]">
                <ShieldCheck className="h-5 w-5 text-white" />
              </div>
              <div>
                <span className="font-unbounded text-base font-bold text-white">TRB Desk</span>
                <p className="text-[11px] uppercase tracking-[0.22em] text-gray-500">Ticket</p>
              </div>
            </a>
            <a href="/support">
              <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                <ArrowLeft className="mr-2 h-4 w-4" />
                Back to Support
              </Button>
            </a>
          </div>
        </header>

        <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
          <div className="rounded-3xl border border-white/10 bg-surface p-8 shadow-[0_20px_80px_rgba(0,0,0,0.35)]">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#66a8ff]/20 bg-[#0070f3]/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-[#9cc7ff]">
              <ShieldCheck className="h-3.5 w-3.5" />
              Private ticket thread
            </div>
            <h1 className="font-unbounded text-3xl text-white mb-3">Ticket {ticket?.ticket_label || '...'}</h1>
            <p className="text-gray-300 leading-7">
              Stay in one secure thread with the support team. Replies here stay attached to your account and release history.
            </p>

            {loading ? (
              <div className="mt-8 flex items-center justify-center rounded-2xl border border-white/10 bg-surface-elevated px-4 py-12 text-gray-300">
                <Loader2 className="mr-3 h-5 w-5 animate-spin text-[#66a8ff]" />
                Loading ticket thread...
              </div>
            ) : loadError ? (
              <div className="mt-8 space-y-4">
                <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
                  {loadError}
                </div>
                <div className="flex flex-wrap gap-3">
                  <Button type="button" onClick={loadTicket} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                    Try Again
                  </Button>
                  <a href={buildSupportMailto()}>
                    <Button type="button" variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                      Email Support
                    </Button>
                  </a>
                </div>
              </div>
            ) : ticket ? (
              <div className="mt-8 space-y-5">
                <div className="rounded-2xl border border-white/10 bg-surface-elevated p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <p className="text-[11px] uppercase tracking-[0.18em] text-gray-500">
                        {ticket.ticket_label} / {activeCategory.label} / {ticket.department || activeCategory.department}
                      </p>
                      <h2 className="mt-2 text-xl font-semibold text-white">{ticket.subject}</h2>
                      <p className="mt-2 text-sm text-gray-400">
                        Opened by {ticket.user_name || user?.name || 'you'} on {new Date(ticket.created_at).toLocaleString()}
                      </p>
                    </div>
                    <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${activeStatus.pill}`}>
                      {activeStatus.label}
                    </span>
                  </div>
                </div>

                {(ticket.release_context || ticket.store_name || ticket.impact) && (
                  <div className="grid gap-3 sm:grid-cols-3">
                    {ticket.release_context && (
                      <div className="rounded-2xl border border-white/10 bg-surface-elevated p-4">
                        <p className="text-[11px] uppercase tracking-[0.18em] text-[#66a8ff]">Release</p>
                        <p className="mt-2 text-sm font-semibold text-white">{ticket.release_context.title}</p>
                        <p className="mt-1 text-xs text-gray-400">{ticket.release_context.artist || 'Artist not set'}</p>
                        <p className="mt-2 text-xs text-gray-500">{ticket.release_context.status || 'Status pending'}</p>
                      </div>
                    )}
                    {ticket.store_name && (
                      <div className="rounded-2xl border border-white/10 bg-surface-elevated p-4">
                        <p className="text-[11px] uppercase tracking-[0.18em] text-[#66a8ff]">Store</p>
                        <p className="mt-2 text-sm font-semibold text-white">{ticket.store_name}</p>
                      </div>
                    )}
                    {ticket.impact && (
                      <div className="rounded-2xl border border-white/10 bg-surface-elevated p-4">
                        <p className="text-[11px] uppercase tracking-[0.18em] text-[#66a8ff]">Impact</p>
                        <p className="mt-2 text-sm font-semibold text-white">{ticket.impact}</p>
                      </div>
                    )}
                  </div>
                )}

                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <p className="mb-3 text-sm font-semibold text-white">Ticket timeline</p>
                  <div className="space-y-3">
                    {(ticket.status_history || []).map((event) => {
                      const status = getDeskStatus(event.status);
                      return (
                        <div key={event.id} className="flex items-start gap-3">
                          {event.status === 'resolved' ? (
                            <CheckCircle2 className="mt-0.5 h-4 w-4 text-emerald-300" />
                          ) : (
                            <Clock3 className="mt-0.5 h-4 w-4 text-[#66a8ff]" />
                          )}
                          <div>
                            <p className="text-sm text-gray-200">{status.label}</p>
                            <p className="text-xs text-gray-500">
                              {event.note || 'Status updated'} • {new Date(event.created_at).toLocaleString()}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="max-h-[460px] space-y-4 overflow-y-auto rounded-2xl border border-white/10 bg-surface-elevated p-4">
                  {(ticket.messages || []).map((entry) => {
                    const isAdmin = Boolean(entry.is_admin_reply);
                    return (
                      <div key={entry.id} className={`flex ${isAdmin ? 'justify-start' : 'justify-end'}`}>
                        <div className={`max-w-[85%] rounded-2xl px-4 py-3 ${isAdmin ? 'border border-white/10 bg-white/5 text-gray-100' : 'bg-[#0070f3] text-white'}`}>
                          <p className="whitespace-pre-wrap text-sm">{entry.message}</p>
                          <p className={`mt-2 text-[11px] ${isAdmin ? 'text-gray-500' : 'text-white/70'}`}>
                            {isAdmin ? 'Support team' : 'You'} • {new Date(entry.created_at).toLocaleString()}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {ticket.status !== 'resolved' ? (
                  <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                    <p className="text-sm font-semibold text-white">Reply to support</p>
                    <Textarea
                      value={replyMessage}
                      onChange={(event) => setReplyMessage(event.target.value)}
                      rows={5}
                      placeholder="Add more detail, upload steps, error messages, or anything else that will help us unblock this faster."
                      className="resize-none border-white/10 bg-surface-elevated text-white placeholder:text-gray-500"
                      disabled={replying}
                    />
                    <div className="flex flex-wrap gap-3">
                      <Button
                        type="button"
                        onClick={handleReply}
                        disabled={replying || !replyMessage.trim()}
                        className="bg-[#0070f3] text-white hover:bg-[#328bf6]"
                      >
                        {replying ? (
                          <>
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            Sending...
                          </>
                        ) : (
                          <>
                            <Send className="mr-2 h-4 w-4" />
                            Send Reply
                          </>
                        )}
                      </Button>
                      <a href="/support">
                        <Button type="button" variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                          Back to Support
                        </Button>
                      </a>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
                    This ticket has been marked resolved. If the issue comes back, open a new ticket so we can track it cleanly.
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </main>
      </div>

      <SiteFooter />
    </div>
  );
}
