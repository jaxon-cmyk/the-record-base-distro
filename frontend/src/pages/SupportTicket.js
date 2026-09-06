import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, CheckCircle2, Clock3, Disc3, Loader2, LockKeyhole, MessageSquare, Send, ShieldCheck } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Textarea } from '../components/ui/textarea';
import { DeskConversation } from '../components/DeskConversation';
import '../styles/supportDeskWorkspace.css';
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
      <header className="border-b border-white/10 bg-[#101214]">
        <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link to="/support" className="flex items-center gap-3">
            <span className="desk-mark">
              <MessageSquare size={20} />
            </span>
            <span className="font-unbounded text-base font-semibold">TRB Desk</span>
          </Link>
          <Link to="/support" className="flex items-center gap-2 text-xs text-gray-400 hover:text-white">
            <ArrowLeft size={14} /> Back to support</Link>
        </div>
      </header>
      <main className="trb-desk desk-customer">
        <div className="desk-customer-breadcrumb">
          <Link to="/support">Support</Link>
          <span>/</span>
          <span>
            {ticket?.ticket_label || 'Your ticket'}
          </span>
          <span className="desk-private-label">
            <LockKeyhole size={12} /> Private conversation</span>
        </div>
        {loading ? <div className="desk-empty">
          <Loader2 className="animate-spin" />
          <p>Loading your conversation…</p>
        </div> : loadError ? <div className="desk-customer-error">
          <div className="desk-feedback desk-error" role="alert">
            {loadError}
          </div>
          <Button onClick={loadTicket} className="desk-send">Try again</Button>
          <a href={buildSupportMailto()}>Email support</a>
        </div> : ticket ? <>
          <header className="desk-customer-title">
            <div>
              <p className="desk-eyebrow">
                {ticket.ticket_label} · {activeCategory.label}
              </p>
              <h1>
                {ticket.subject}
              </h1>
              <p>Opened {new Date(ticket.created_at).toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' })} by {ticket.user_name || user?.name || 'you'}
              </p>
            </div>
            <span className={`desk-pill ${activeStatus.pill}`}>
              {activeStatus.label}
            </span>
          </header>
          <div className="desk-customer-grid">
            <section className="desk-customer-thread" aria-label="Support conversation">
              <div className="desk-conversation-title">
                <MessageSquare size={16} />
                <h2>Conversation</h2>
                <span>
                  {ticket.messages?.length || 0} messages</span>
              </div>
              <DeskConversation ticket={ticket} />
              {ticket.status !== 'resolved' ? <div className="desk-composer">
                <div className="desk-customer-composer-heading">
                  <MessageSquare size={14} />
                  <h2>Reply to TRB support</h2>
                </div>
                <Textarea aria-label="Reply to support" value={replyMessage} onChange={(event) => setReplyMessage(event.target.value)} rows={5} placeholder="Add any details that will help us understand the issue…" disabled={replying} />
                <div className="desk-composer-actions">
                  <span>Your reply stays with this ticket.</span>
                  <Button onClick={handleReply} disabled={replying || !replyMessage.trim()} className="desk-send">
                    {replying ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}{replying ? 'Sending…' : 'Send reply'}
                  </Button>
                </div>
              </div> : <div className="desk-composer">
                <p className="desk-resolved">
                  <CheckCircle2 size={18} />This ticket is resolved. If the issue comes back, open a new ticket so we can track it cleanly.</p>
                <Link to="/support/new" className="desk-new-ticket">Open a new ticket <ArrowUpRight size={14} />
                </Link>
              </div>}
            </section>
            <aside className="desk-customer-sidebar" aria-label="About this ticket">
              <section className="desk-context-section">
                <h2>
                  <ShieldCheck size={16} /> About this ticket</h2>
                <dl>
                  <div>
                    <dt>Ticket</dt>
                    <dd>
                      {ticket.ticket_label}
                    </dd>
                  </div>
                  <div>
                    <dt>Category</dt>
                    <dd>
                      {activeCategory.label}
                    </dd>
                  </div>
                  <div>
                    <dt>Team</dt>
                    <dd>
                      {ticket.department || activeCategory.department}
                    </dd>
                  </div>
                  <div>
                    <dt>Status</dt>
                    <dd>
                      {activeStatus.label}
                    </dd>
                  </div>
                </dl>
              </section>
              {(ticket.release_context || ticket.store_name || ticket.impact) && <section className="desk-context-section">
                <h2>
                  <Disc3 size={16} /> Release context</h2>
                {ticket.release_context && <div className="desk-release-card">
                  <strong>
                    {ticket.release_context.title}
                  </strong>
                  <p>
                    {ticket.release_context.artist || 'Artist not set'}
                  </p>
                  <span>
                    {(ticket.release_context.status || 'Status pending').replace(/_/g, ' ')}
                  </span>
                </div>}{ticket.store_name && <p className="desk-context-note">Store: {ticket.store_name}
                </p>}{ticket.impact && <p className="desk-impact">
                  {ticket.impact}
                </p>}
              </section>}
              <details className="desk-context-section desk-activity" open>
                <summary>
                  <Clock3 size={15} /> Ticket timeline</summary>
                <div>
                  {(ticket.status_history || []).map((event) => <article key={event.id}>
                    <strong>
                      {getDeskStatus(event.status).label}
                    </strong>
                    <p>
                      {event.note || 'Status updated'}
                    </p>
                    <time>
                      {new Date(event.created_at).toLocaleString()}
                    </time>
                  </article>)}
                </div>
              </details>
              <p className="desk-customer-help">
                <LockKeyhole size={14} /> Keep updates in this conversation so your support team has the full picture.</p>
            </aside>
          </div>
        </> : null}
      </main>
      <SiteFooter />
    </div>
  );
}
