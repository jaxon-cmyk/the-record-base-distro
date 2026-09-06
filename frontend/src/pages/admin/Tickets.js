import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Textarea } from '../../components/ui/textarea';
import { DeskConversation } from '../../components/DeskConversation';
import '../../styles/supportDeskWorkspace.css';
import { ArrowLeft, ArrowUpRight, Bot, CheckCircle2, ChevronRight, Clock3, Disc3, Inbox, Loader2, LockKeyhole, MessageSquare, RefreshCw, Search, Send, SlidersHorizontal, Sparkles } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { getDeskStatus, getSupportCategory, supportCategories } from '../../lib/supportDesk';
import { fillSupportTemplate, supportReplyTemplates } from '../../lib/supportTemplates';

const queueFilters = [
  { key: 'all', label: 'All tickets' },
  { key: 'waiting_on_staff', label: 'Waiting on TRB' },
  { key: 'mine', label: 'Mine' },
  { key: 'unassigned', label: 'Unassigned' },
  { key: 'overdue', label: 'Aging' },
  { key: 'release_blocking', label: 'Release blockers' },
  { key: 'store_rejection', label: 'Store rejections' },
  { key: 'payouts', label: 'Payouts' },
  { key: 'escalated', label: 'Escalated' },
];

const statusOptions = [
  'triaged',
  'waiting_on_staff',
  'waiting_on_artist',
  'waiting_on_store',
  'engineering_needed',
  'finance_review',
  'trust_review',
  'escalated',
  'resolved',
  'closed',
];

const priorityStyles = {
  low: 'border-white/10 bg-white/5 text-gray-300',
  normal: 'border-[#66a8ff]/20 bg-[#0070f3]/10 text-[#c7ddff]',
  high: 'border-amber-500/25 bg-amber-500/10 text-amber-200',
  urgent: 'border-red-500/25 bg-red-500/10 text-red-200',
  release_blocking: 'border-red-500/30 bg-red-500/15 text-red-100',
};

function formatPriority(priority) {
  return (priority || 'normal').replace(/_/g, ' ');
}

function getTicketUpdatedAt(ticket) {
  return ticket.last_message_at || ticket.updated_at || ticket.created_at;
}

function getTicketAgeHours(ticket) {
  const value = getTicketUpdatedAt(ticket);
  const parsed = value ? new Date(value) : null;
  if (!parsed || Number.isNaN(parsed.getTime())) return 0;
  return Math.max(0, Math.round((Date.now() - parsed.getTime()) / 36e5));
}

function formatTicketAge(ticket) {
  const hours = getTicketAgeHours(ticket);
  if (hours < 1) return 'Just now';
  if (hours < 24) return `${hours}h old`;
  return `${Math.floor(hours / 24)}d old`;
}

function isTicketOverdue(ticket) {
  if (['resolved', 'closed'].includes(ticket?.status)) return false;
  const ageHours = getTicketAgeHours(ticket);
  if (ticket?.priority === 'release_blocking' || ticket?.priority === 'urgent') return ageHours >= 6;
  if (ticket?.priority === 'high') return ageHours >= 24;
  return ageHours >= 48;
}

export default function AdminTickets() {
  const { user } = useAuth();
  const [tickets, setTickets] = useState([]);
  const [staffOptions, setStaffOptions] = useState([]);
  const [senderOptions, setSenderOptions] = useState([]);
  const [defaultSender, setDefaultSender] = useState('');
  const [fromEmail, setFromEmail] = useState('');
  const [customEmail, setCustomEmail] = useState('');
  const [senderName, setSenderName] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [replyMessage, setReplyMessage] = useState('');
  const [internalNote, setInternalNote] = useState('');
  const [threadOpen, setThreadOpen] = useState(false);
  const [replying, setReplying] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [activeQueue, setActiveQueue] = useState('waiting_on_staff');
  const [query, setQuery] = useState('');
  const [aiAssist, setAiAssist] = useState(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [composerMode, setComposerMode] = useState('reply');
  const drafts = useRef({});
  const headingRef = useRef(null);
  const busy = replying || updatingStatus || aiLoading;

  useEffect(() => {
    if (threadOpen) headingRef.current?.focus({ preventScroll: true });
  }, [threadOpen, selectedTicket?.id]);

  const loadTickets = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await adminAPI.getTickets();
      const list = Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : [];
      setTickets(list);
      setSelectedTicket((current) => current ? list.find((item) => item.id === current.id) || current : null);
      setStaffOptions(Array.isArray(data?.staff) ? data.staff : []);
      setSenderOptions(Array.isArray(data?.sender_options) ? data.sender_options : []);
      setDefaultSender(data?.default_sender || '');
    } catch {
      setError('Could not refresh the inbox. Try again; your current conversation is still here.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const summary = useMemo(() => {
    return {
      total: tickets.length,
      waiting: tickets.filter((ticket) => ['new', 'triaged', 'waiting_on_staff', 'waiting_on_admin'].includes(ticket.status)).length,
      escalated: tickets.filter((ticket) => ticket.status === 'escalated').length,
      blockers: tickets.filter((ticket) => ticket.priority === 'release_blocking' || ticket.impact === 'Release day is blocked').length,
      unassigned: tickets.filter((ticket) => !ticket.assigned_to && !['resolved', 'closed'].includes(ticket.status)).length,
      overdue: tickets.filter(isTicketOverdue).length,
    };
  }, [tickets]);

  const filteredTickets = useMemo(() => {
    let nextTickets = tickets;
    if (activeQueue === 'all') {
      nextTickets = tickets;
    } else if (activeQueue === 'waiting_on_staff') {
      nextTickets = tickets.filter((ticket) => ['new', 'triaged', 'waiting_on_staff', 'waiting_on_admin'].includes(ticket.status));
    } else if (activeQueue === 'mine') {
      const userKey = String(user?._id || user?.id || user?.email || '').toLowerCase();
      nextTickets = tickets.filter((ticket) => [
        ticket.assigned_to,
        ticket.assigned_to_email,
      ].filter(Boolean).map((value) => String(value).toLowerCase()).includes(userKey));
    } else if (activeQueue === 'unassigned') {
      nextTickets = tickets.filter((ticket) => !ticket.assigned_to && !['resolved', 'closed'].includes(ticket.status));
    } else if (activeQueue === 'overdue') {
      nextTickets = tickets.filter(isTicketOverdue);
    } else if (activeQueue === 'release_blocking') {
      nextTickets = tickets.filter((ticket) => ticket.priority === 'release_blocking' || ticket.impact === 'Release day is blocked');
    } else if (activeQueue === 'escalated') {
      nextTickets = tickets.filter((ticket) => ticket.status === 'escalated');
    } else {
      nextTickets = tickets.filter((ticket) => ticket.category === activeQueue);
    }

    const needle = query.trim().toLowerCase();
    if (!needle) return nextTickets;
    return nextTickets.filter((ticket) => {
      const release = ticket.release_context || {};
      const haystack = [
        ticket.id,
        ticket.ticket_label,
        ticket.ticket_number,
        ticket.subject,
        ticket.user_name,
        ticket.user_email,
        ticket.category,
        ticket.department,
        ticket.store_name,
        ticket.impact,
        ticket.assigned_to_name,
        ticket.assigned_to_email,
        release.title,
        release.artist,
        release.upc,
      ].filter(Boolean).join(' ').toLowerCase();
      return haystack.includes(needle);
    });
  }, [activeQueue, query, tickets, user?._id, user?.email, user?.id]);

  const openTicket = (ticket) => {
    if (busy) return;
    if (selectedTicket) drafts.current[selectedTicket.id] = { reply: replyMessage, note: internalNote, fromEmail, customEmail, senderName };
    const saved = drafts.current[ticket.id] || {};
    setSelectedTicket(ticket);
    setReplyMessage(saved.reply || '');
    setFromEmail(saved.fromEmail || '');
    setCustomEmail(saved.customEmail || '');
    setSenderName(saved.senderName || '');
    setInternalNote(saved.note || '');
    setComposerMode('reply');
    setAiAssist(ticket.ai_assist || null);
    setError('');
    setNotice('');
    setThreadOpen(true);
  };

  const replaceTicket = (nextTicket) => {
    if (!nextTicket?.id) return;
    setSelectedTicket(nextTicket);
    setTickets((current) => current.map((ticket) => (ticket.id === nextTicket.id ? nextTicket : ticket)).sort((a, b) => new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at)));
  };

  const handleReply = async () => {
    if (!selectedTicket || !replyMessage.trim() || busy || senderUnavailable) return;
    setReplying(true);
    setError('');
    setNotice('');
    try {
      const { data } = await adminAPI.replyToTicket(selectedTicket.id, { message: replyMessage.trim(), from_name: effectiveSenderName, ...(effectiveFromEmail ? { from_email: effectiveFromEmail } : {}) });
      replaceTicket(data);
      setReplyMessage('');
      if (drafts.current[data.id]) drafts.current[data.id].reply = '';
      const delivery = data.reply_email_delivery;
      if (delivery?.status === 'failed') {
        setError('Reply saved to the ticket, but its email could not be sent. The artist can still read this reply in their ticket.');
      } else if (delivery?.status === 'accepted') {
        setNotice(`Reply saved. Email accepted for sending from ${delivery.from_email}.`);
      } else {
        setNotice('Reply saved to the conversation.');
      }
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? `${detail} Your draft is still here.` : 'Your reply could not be sent. Your draft is still here—please try again.');
    } finally {
      setReplying(false);
    }
  };

  const handleTicketUpdate = async (patch) => {
    if (!selectedTicket || busy) return false;
    setUpdatingStatus(true);
    setError('');
    setNotice('');
    try {
      const { data } = await adminAPI.updateTicket(selectedTicket.id, patch);
      replaceTicket(data);
      setNotice(patch.internal_note ? 'Private note saved for staff.' : 'Ticket details updated.');
      return true;
    } catch {
      setError('The ticket update could not be saved. Please try again.');
      return false;
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleStatusChange = (status) => handleTicketUpdate({ status });
  const handleAssigneeChange = (assignedTo) => handleTicketUpdate({ assigned_to: assignedTo === 'unassigned' ? '' : assignedTo });
  const handlePriorityChange = (priority) => handleTicketUpdate({ priority });
  const handleCategoryChange = (category) => handleTicketUpdate({ category });
  const handleDepartmentChange = (department) => handleTicketUpdate({ department });
  const handleInternalNote = async () => {
    if (!internalNote.trim()) return;
    if (await handleTicketUpdate({ internal_note: internalNote.trim() })) {
      setInternalNote('');
      if (drafts.current[selectedTicket.id]) drafts.current[selectedTicket.id].note = '';
    }
  };

  const handleAiAssist = async () => {
    if (!selectedTicket || busy) return;
    setAiLoading(true);
    try {
      const { data } = await adminAPI.generateTicketAiAssist(selectedTicket.id);
      setAiAssist(data);
    } catch (err) {
      console.error('Failed to generate AI ticket assist:', err);
      setAiAssist({
        summary: 'AI Assist could not generate a response right now.',
        recommended_actions: ['Use a reply template or write a manual response.'],
        draft_replies: [],
        provider: 'error',
      });
    } finally {
      setAiLoading(false);
    }
  };

  const matchingTemplates = useMemo(() => {
    if (!selectedTicket) return supportReplyTemplates;
    const categoryMatches = supportReplyTemplates.filter((template) => template.category === selectedTicket.category);
    const generalTemplates = supportReplyTemplates.filter((template) => template.category === 'general');
    const featuredTemplates = supportReplyTemplates.filter((template) => template.featured);

    return [...categoryMatches, ...generalTemplates, ...featuredTemplates].filter(
      (template, index, templates) => templates.findIndex((item) => item.key === template.key) === index
    );
  }, [selectedTicket]);

  const insertTemplate = (template) => {
    if (!selectedTicket || !template) return;
    setComposerMode('reply');
    const filled = fillSupportTemplate(template.body, selectedTicket);
    setReplyMessage((current) => {
      const existing = current.trim();
      return existing ? `${existing}\n\n${filled}` : filled;
    });
  };

  const insertDraftReply = (draft) => {
    if (!draft?.body) return;
    setComposerMode('reply');
    setReplyMessage((current) => {
      const existing = current.trim();
      return existing ? `${existing}\n\n${draft.body}` : draft.body;
    });
  };

  const effectiveFromEmail = fromEmail === '__custom__' ? customEmail.trim().toLowerCase() : fromEmail;
  const selectedSender = senderOptions.find((sender) => sender.address === effectiveFromEmail);
  const effectiveSenderName = senderName.trim() || selectedSender?.display_name || 'TRB Support';
  const customInvalid = fromEmail === '__custom__' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(effectiveFromEmail);
  const senderUnavailable = customInvalid || Boolean(fromEmail && fromEmail !== '__custom__' && !selectedSender);
  const activeQueueLabel = queueFilters.find((item) => item.key === activeQueue)?.label;
  const isInactive = ['resolved', 'closed'].includes(selectedTicket?.status);
  const statusLabel = (status) => ['waiting_on_artist', 'waiting_on_user'].includes(status) ? 'Waiting on artist' : getDeskStatus(status).label;
  const queueCounts = { all: summary.total, waiting_on_staff: summary.waiting, unassigned: summary.unassigned, overdue: summary.overdue, release_blocking: summary.blockers, escalated: summary.escalated };
  const field = (label, value, onChange, options) => (
    <label className="desk-field">
      <span>
        {label}
      </span>
      <select value={value} onChange={(event) => onChange(event.target.value)} disabled={busy}>
        {options.map(([key, text]) => <option key={key} value={key}>
          {text}
        </option>)}
      </select>
    </label>
  );

  return (
    <Layout>
      <div className="trb-desk">
        <header className="desk-heading">
          <div className="desk-brand">
            <span className="desk-mark">
              <MessageSquare size={21} />
            </span>
            <div>
              <p className="desk-eyebrow">THE RECORD BASE / SUPPORT</p>
              <h1 data-testid="admin-tickets-title">TRB Desk<span>Agent workspace</span>
              </h1>
            </div>
          </div>
          <Button variant="outline" onClick={loadTickets} disabled={loading || busy} className="desk-refresh">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh inbox</Button>
        </header>
        {error && <div className="desk-feedback desk-error" role="alert">
          {error}
        </div>}
        {notice && <div className="desk-feedback" role="status">
          {notice}
        </div>}
        <div className={`desk-workspace ${threadOpen ? 'desk-thread-open' : ''}`}>
          <nav className="desk-queues" aria-label="Ticket queues">
            <p className="desk-eyebrow">WORKSPACE</p>
            <div className="desk-queue-title">
              <Inbox size={17} /> Inbox</div>
            <p className="desk-section-label">Views</p>
            <div className="desk-queue-items">
              {queueFilters.map((filter) => <button key={filter.key} type="button" aria-pressed={activeQueue === filter.key} onClick={() => { setActiveQueue(filter.key); setThreadOpen(false); }} className={activeQueue === filter.key ? 'is-active' : ''}>
                <span>
                  {filter.label}
                </span>
                {queueCounts[filter.key] !== undefined && <span className="desk-count">
                  {queueCounts[filter.key]}
                </span>}
              </button>)}
            </div>
            <div className="desk-queue-footer">
              <Disc3 size={19} />
              <p>Every conversation.<br />
                <strong>A release behind it.</strong>
              </p>
            </div>
          </nav>

          <section className="desk-inbox" aria-label="Ticket inbox">
            <div className="desk-inbox-header">
              <div>
                <p className="desk-eyebrow">CURRENT VIEW</p>
                <h2>
                  {activeQueueLabel} <span>
                    {filteredTickets.length}
                  </span>
                </h2>
              </div>
              <SlidersHorizontal size={16} aria-hidden="true" />
            </div>
            <div className="desk-search">
              <Search size={15} />
              <Input aria-label="Search loaded tickets" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search artist, ticket, UPC…" />
            </div>
            <p className="desk-list-caption">Recent tickets · {query ? 'Matching your search' : 'Latest updates first'}
            </p>
            <div className="desk-ticket-list" aria-busy={loading}>
              {loading && tickets.length === 0 ? <div className="desk-empty">
                <Loader2 className="animate-spin" />
                <p>Loading your inbox…</p>
              </div> : filteredTickets.length === 0 ? <div className="desk-empty">
                <CheckCircle2 />
                <h3>
                  {query ? 'No matching tickets' : 'You’re clear here'}
                </h3>
                <p>
                  {query ? 'Try another name or ticket number.' : 'Tickets that match this view will appear here.'}
                </p>
                {query && <button onClick={() => setQuery('')}>Clear search</button>}
              </div> : filteredTickets.map((ticket) => (
                <button className={`desk-ticket-row ${selectedTicket?.id === ticket.id ? 'is-selected' : ''}`} key={ticket.id} type="button" disabled={busy} onClick={() => openTicket(ticket)} aria-current={selectedTicket?.id === ticket.id ? 'true' : undefined}>
                  <div className="desk-row-top">
                    <span className="desk-avatar">
                      {(ticket.user_name || ticket.user_email || 'A').slice(0, 2).toUpperCase()}
                    </span>
                    <strong>
                      {ticket.user_name || ticket.user_email || 'Artist'}
                    </strong>
                    <time title={new Date(getTicketUpdatedAt(ticket)).toLocaleString()}>
                      {formatTicketAge(ticket)}
                    </time>
                  </div>
                  <h3>
                    {ticket.subject}
                  </h3>
                  <p className="desk-row-preview">
                    {ticket.last_message || ticket.message || 'Open conversation'}
                  </p>
                  <div className="desk-row-tags">
                    <span className={`desk-pill ${getDeskStatus(ticket.status).pill}`}>
                      {statusLabel(ticket.status)}
                    </span>
                    {['high', 'urgent', 'release_blocking'].includes(ticket.priority) && <span className={`desk-pill ${priorityStyles[ticket.priority]}`}>
                      {formatPriority(ticket.priority)}
                    </span>}
                  </div>
                  <div className="desk-row-bottom">
                    <span>
                      {ticket.ticket_label || `#${ticket.ticket_number || 'Pending'}`}
                    </span>
                    <span>
                      {ticket.assigned_to_name || 'Unassigned'}{isTicketOverdue(ticket) ? ' · Aging' : ''}
                    </span>
                  </div>
                </button>
              ))}
            </div>
            <div className="desk-inbox-footer">Counts reflect the tickets loaded in this inbox.</div>
          </section>

          {selectedTicket ? <section className="desk-detail" aria-label="Selected ticket">
            <header className="desk-ticket-heading">
              <button className="desk-back" onClick={() => setThreadOpen(false)} aria-label="Back to ticket list">
                <ArrowLeft size={18} />
              </button>
              <div>
                <p className="desk-eyebrow">
                  {selectedTicket.ticket_label || 'TICKET'} <ChevronRight size={12} /> {getSupportCategory(selectedTicket.category).label}
                </p>
                <h2 ref={headingRef} tabIndex={-1}>
                  {selectedTicket.subject}
                </h2>
                <p className="desk-ticket-subtitle">
                  {selectedTicket.user_name || 'Artist'} <span>·</span> {selectedTicket.user_email}
                </p>
              </div>
              <span className={`desk-pill ${getDeskStatus(selectedTicket.status).pill}`}>
                {statusLabel(selectedTicket.status)}
              </span>
            </header>
            <div className="desk-detail-body">
              <div className="desk-conversation-column">
                <div className="desk-conversation-title">
                  <MessageSquare size={15} />
                  <h3>Conversation</h3>
                  <span>
                    {selectedTicket.messages?.length || 0} messages</span>
                </div>
                <DeskConversation ticket={selectedTicket} staffView />
                <div className={`desk-composer ${composerMode === 'note' ? 'is-private' : ''}`}>
                  <div className="desk-composer-tabs" role="group" aria-label="Message visibility">
                    <button aria-pressed={composerMode === 'reply'} onClick={() => setComposerMode('reply')}>
                      <MessageSquare size={14} /> Public reply</button>
                    <button aria-pressed={composerMode === 'note'} onClick={() => setComposerMode('note')}>
                      <LockKeyhole size={14} /> Internal note</button>
                  </div>
                  {composerMode === 'reply' && <div className="desk-sender-picker">
                    <label className="desk-field"><span>From</span>
                      <select aria-label="Send email from" value={fromEmail} onChange={(event) => setFromEmail(event.target.value)} disabled={busy}>
                        <option value="">Default TRB sender{defaultSender ? ` · ${defaultSender}` : ''}</option>
                        {senderUnavailable && fromEmail !== '__custom__' && <option value={fromEmail}>{fromEmail} · access unavailable</option>}
                        <option value="__custom__">Custom email address…</option>
                        {senderOptions.map((sender) => <option key={sender.address} value={sender.address}>{sender.display_name} · {sender.address}{sender.mailbox_type === 'private' ? ' (Personal)' : ''}</option>)}
                      </select>
                    </label>
                    <div className="desk-sender-fields">
                    {fromEmail === '__custom__' && <label className="desk-field"><span>Custom sender email</span><input type="email" aria-label="Custom sender email" placeholder="name@therecordbase.com" value={customEmail} onChange={(event) => setCustomEmail(event.target.value)} disabled={busy} /></label>}
                    <label className="desk-field"><span>Sender name</span><input type="text" aria-label="Sender name" placeholder={selectedSender?.display_name || 'TRB Support'} maxLength={120} value={senderName} onChange={(event) => setSenderName(event.target.value)} disabled={busy} /></label>
                    </div>
                    <div className="desk-sender-preview"><span>Recipient sees</span><strong>{effectiveSenderName}</strong><span>{effectiveFromEmail || defaultSender || 'support@therecordbase.com'}</span></div>
                    {fromEmail === '__custom__' ? <p>Use an @therecordbase.com address. Existing mailbox permissions still apply.</p> : senderUnavailable ? <p role="alert">This address is no longer available. Select an authorized sender.</p> : <p>Shared and personal staff addresses appear when you have send access.</p>}
                    {selectedSender?.signature && <details><summary>Signature added to this reply</summary><p className="desk-signature-preview">{selectedSender.signature}</p></details>}
                  </div>}
                  <p className="desk-composer-recipient">
                    {composerMode === 'note' ? 'Only visible to TRB staff. No email is sent.' : `To: ${selectedTicket.user_email || 'Artist'}`}
                  </p>
                  {composerMode === 'note' || !isInactive ? <>
                    <Textarea aria-label={composerMode === 'note' ? 'Internal note' : 'Public reply'} value={composerMode === 'note' ? internalNote : replyMessage} onChange={(event) => composerMode === 'note' ? setInternalNote(event.target.value) : setReplyMessage(event.target.value)} disabled={busy} rows={5} placeholder={composerMode === 'note' ? 'Leave context for the next teammate…' : 'Write a thoughtful reply to the artist…'} />
                    {composerMode === 'reply' && <details className="desk-templates">
                      <summary>
                        <Sparkles size={14} /> Insert a reply template <span>
                          {matchingTemplates.length}
                        </span>
                      </summary>
                      <div>
                        {matchingTemplates.map((template) => <button key={template.key} onClick={() => insertTemplate(template)} disabled={busy}>
                          {template.label}
                        </button>)}
                      </div>
                    </details>}
                    <div className="desk-composer-actions">
                      <span>
                        {composerMode === 'note' ? 'Private staff note' : 'Review before sending'}
                      </span>
                      <Button onClick={composerMode === 'note' ? handleInternalNote : handleReply} disabled={busy || (composerMode === 'reply' && senderUnavailable) || !(composerMode === 'note' ? internalNote : replyMessage).trim()} className={composerMode === 'note' ? 'desk-note-send' : 'desk-send'}>
                        {busy ? <Loader2 size={15} className="animate-spin" /> : composerMode === 'note' ? <LockKeyhole size={15} /> : <Send size={15} />}{composerMode === 'note' ? 'Save note' : 'Send reply'}
                      </Button>
                    </div>
                  </> : <p className="desk-resolved">
                    <CheckCircle2 size={17} /> This ticket is {selectedTicket.status}. Change its status to resume replies.</p>}
                </div>
                {!isInactive && <button className="desk-resolve" disabled={busy} onClick={() => handleStatusChange('resolved')}>
                  <CheckCircle2 size={15} /> Mark resolved</button>}
                <details className="desk-activity">
                  <summary>
                    <Clock3 size={15} /> Ticket activity <span>
                      {selectedTicket.status_history?.length || 0}
                    </span>
                  </summary>
                  <div>
                    {(selectedTicket.status_history || []).slice().reverse().map((event) => <article key={event.id}>
                      <strong>
                        {(event.type || 'update').replace(/_/g, ' ')}
                      </strong>
                      {event.note && <p>
                        {event.note}
                      </p>}<time>
                        {new Date(event.created_at).toLocaleString()}
                      </time>
                    </article>)}
                  </div>
                </details>
              </div>
              <aside className="desk-context" aria-label="Ticket details">
                <details open className="desk-context-section">
                  <summary>
                    <SlidersHorizontal size={15} /> Ticket details</summary>
                  <div className="desk-context-fields">
                    {field('Assignee', selectedTicket.assigned_to || 'unassigned', handleAssigneeChange, [['unassigned', 'Unassigned'], ...staffOptions.map((staff) => [staff.id, `${staff.name} / ${staff.role}`])])}
                    {selectedTicket.assigned_to_email && <p className="desk-context-note">
                      {selectedTicket.assigned_to_email}
                    </p>}
                    {field('Status', selectedTicket.status || 'waiting_on_staff', handleStatusChange, [...new Set([selectedTicket.status, ...statusOptions].filter(Boolean))].map((status) => [status, statusLabel(status)]))}
                    {field('Priority', selectedTicket.priority || 'normal', handlePriorityChange, Object.keys(priorityStyles).map((priority) => [priority, formatPriority(priority)]))}
                    {field('Category', selectedTicket.category || 'general', handleCategoryChange, supportCategories.map((category) => [category.key, category.label]))}
                    {field('Department', selectedTicket.department || getSupportCategory(selectedTicket.category).department, handleDepartmentChange, [...new Set(supportCategories.map((category) => category.department))].map((department) => [department, department]))}
                  </div>
                </details>
                <section className="desk-context-section">
                  <h3>
                    <Disc3 size={16} /> Release context</h3>
                  {selectedTicket.release_context ? <div className="desk-release-card">
                    <strong>
                      {selectedTicket.release_context.title}
                    </strong>
                    <p>
                      {selectedTicket.release_context.artist || 'Artist not set'}
                    </p>
                    <span>
                      {(selectedTicket.release_context.status || 'Status pending').replace(/_/g, ' ')}
                    </span>
                    {selectedTicket.release_context.upc && <p className="desk-upc">UPC {selectedTicket.release_context.upc}
                    </p>}{selectedTicket.release_context.id && <Link to={`/music/${selectedTicket.release_context.id}/command-center`}>Open release <ArrowUpRight size={13} />
                    </Link>}
                  </div> : <p className="desk-context-note">No release linked to this ticket.</p>}{selectedTicket.store_name && <p className="desk-context-note">Store: {selectedTicket.store_name}
                  </p>}{selectedTicket.impact && <p className="desk-impact">
                    {selectedTicket.impact}
                  </p>}
                </section>
                <details className="desk-context-section desk-ai">
                  <summary>
                    <Bot size={16} /> AI Assist</summary>
                  <div>
                    <p className="desk-context-note">Suggestions for staff to review.</p>
                    <Button variant="outline" disabled={busy} onClick={handleAiAssist}>
                      <Sparkles size={14} />
                      {aiLoading ? 'Reviewing…' : 'Review this ticket'}
                    </Button>
                    {aiAssist && <div className="desk-ai-result">
                      <p>
                        {aiAssist.summary}
                      </p>
                      {[['Category', aiAssist.suggested_category], ['Priority', aiAssist.suggested_priority], ['Department', aiAssist.suggested_department], ['Status', aiAssist.suggested_status]].filter(([, value]) => value).map(([label, value]) => <p key={label}>
                        <strong>
                          {label}:</strong> {value.replace(/_/g, ' ')}
                      </p>)}{(aiAssist.signal_notes || []).length > 0 && <>
                        <strong>Why AI suggests this</strong>
                        <ul>
                          {aiAssist.signal_notes.map((note) => <li key={note}>
                            {note}
                          </li>)}
                        </ul>
                      </>}{(aiAssist.missing_information || []).length > 0 && <>
                        <strong>Still needed</strong>
                        <ul>
                          {aiAssist.missing_information.map((item) => <li key={item}>
                            {item}
                          </li>)}
                        </ul>
                      </>}{(aiAssist.recommended_actions || []).map((action) => <p key={action}>
                        {action}
                      </p>)}{(aiAssist.draft_replies || []).map((draft, index) => <button className="desk-ai-draft" key={index} disabled={busy || isInactive} onClick={() => insertDraftReply(draft)}>
                        <strong>
                          {draft.label}
                        </strong>
                        <span>
                          {draft.body}
                        </span>
                        <em>Insert into public reply</em>
                      </button>)}<small>
                        {aiAssist.provider}{aiAssist.model ? ` / ${aiAssist.model}` : ''}
                      </small>
                    </div>}
                  </div>
                </details>
              </aside>
            </div>
          </section> : <div className="desk-welcome">
            <div className="desk-welcome-mark">
              <MessageSquare size={30} />
            </div>
            <p className="desk-eyebrow">A LITTLE CONTEXT GOES A LONG WAY</p>
            <h2>Good support starts here.</h2>
            <p>Select a ticket to see the conversation,<br />release details, and your next steps together.</p>
            <span>
              <LockKeyhole size={13} /> Private workspace for TRB staff</span>
          </div>}
        </div>
      </div>
    </Layout>
  );
}
