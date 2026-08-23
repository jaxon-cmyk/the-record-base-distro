import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Textarea } from '../../components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { AlertCircle, Bot, CheckCircle2, Clock3, Loader2, Mail, MessageSquare, RefreshCw, Search, Send, ShieldAlert, Sparkles, User, UserCheck, UserPlus } from 'lucide-react';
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

  const loadTickets = useCallback(async () => {
    try {
      const { data } = await adminAPI.getTickets();
      const list = Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : [];
      setTickets(list);
      setStaffOptions(Array.isArray(data?.staff) ? data.staff : []);
    } catch (err) {
      console.error('Failed to load tickets:', err);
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
    setSelectedTicket(ticket);
    setReplyMessage('');
    setInternalNote('');
    setAiAssist(ticket.ai_assist || null);
    setThreadOpen(true);
  };

  const replaceTicket = (nextTicket) => {
    if (!nextTicket?.id) return;
    setSelectedTicket(nextTicket);
    setTickets((current) => current.map((ticket) => (ticket.id === nextTicket.id ? nextTicket : ticket)));
  };

  const handleReply = async () => {
    if (!selectedTicket || !replyMessage.trim()) return;
    setReplying(true);
    try {
      const { data } = await adminAPI.replyToTicket(selectedTicket.id, { message: replyMessage.trim() });
      setSelectedTicket(data);
      setReplyMessage('');
      await loadTickets();
    } catch (err) {
      console.error('Failed to reply to ticket:', err);
    } finally {
      setReplying(false);
    }
  };

  const handleTicketUpdate = async (patch) => {
    if (!selectedTicket) return;
    setUpdatingStatus(true);
    try {
      const { data } = await adminAPI.updateTicket(selectedTicket.id, patch);
      replaceTicket(data);
      await loadTickets();
    } catch (err) {
      console.error('Failed to update ticket:', err);
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleStatusChange = async (status) => {
    await handleTicketUpdate({
      status,
      internal_note: internalNote.trim() || undefined,
    });
    setInternalNote('');
  };

  const handleAssigneeChange = async (assignedTo) => {
    await handleTicketUpdate({
      assigned_to: assignedTo === 'unassigned' ? '' : assignedTo,
      internal_note: internalNote.trim() || undefined,
    });
    setInternalNote('');
  };

  const handlePriorityChange = async (priority) => {
    await handleTicketUpdate({
      priority,
      internal_note: internalNote.trim() || undefined,
    });
    setInternalNote('');
  };

  const handleCategoryChange = async (category) => {
    await handleTicketUpdate({
      category,
      internal_note: internalNote.trim() || undefined,
    });
    setInternalNote('');
  };

  const handleDepartmentChange = async (department) => {
    await handleTicketUpdate({
      department,
      internal_note: internalNote.trim() || undefined,
    });
    setInternalNote('');
  };

  const handleInternalNote = async () => {
    if (!internalNote.trim()) return;
    await handleTicketUpdate({ internal_note: internalNote.trim() });
    setInternalNote('');
  };

  const handleAiAssist = async () => {
    if (!selectedTicket) return;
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
    const filled = fillSupportTemplate(template.body, selectedTicket);
    setReplyMessage((current) => {
      const existing = current.trim();
      return existing ? `${existing}\n\n${filled}` : filled;
    });
  };

  const insertDraftReply = (draft) => {
    if (!draft?.body) return;
    setReplyMessage((current) => {
      const existing = current.trim();
      return existing ? `${existing}\n\n${draft.body}` : draft.body;
    });
  };

  return (
    <Layout>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-500/20">
              <MessageSquare className="h-5 w-5 text-amber-400" />
            </div>
            <div>
              <h1 className="font-unbounded text-2xl font-bold text-white" data-testid="admin-tickets-title">
                TRB Desk
              </h1>
              <p className="text-sm text-gray-400">
                Music-specific support queues with release, store, payout, and account context.
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={loadTickets}
            className="border-white/10 bg-white/5 text-white hover:bg-white/10"
          >
            <RefreshCw className="mr-2 h-4 w-4" />
            Refresh
          </Button>
        </div>

        <div className="mb-6 grid gap-4 md:grid-cols-3 xl:grid-cols-6">
          {[
            ['Total', summary.total, MessageSquare],
            ['Waiting on TRB', summary.waiting, Clock3],
            ['Release blockers', summary.blockers, ShieldAlert],
            ['Escalated', summary.escalated, AlertCircle],
            ['Unassigned', summary.unassigned, UserPlus],
            ['Aging', summary.overdue, Clock3],
          ].map(([label, value, Icon]) => (
            <div key={label} className="rounded-2xl border border-white/10 bg-surface-elevated p-4">
              <div className="flex items-center gap-2 text-gray-400">
                <Icon className="h-4 w-4 text-[#66a8ff]" />
                <span className="text-xs uppercase tracking-[0.18em]">{label}</span>
              </div>
              <p className="mt-2 font-unbounded text-2xl text-white">{value}</p>
            </div>
          ))}
        </div>

        <div className="mb-5 grid gap-3 xl:grid-cols-[1fr_320px] xl:items-center">
          <div className="flex flex-wrap gap-2">
            {queueFilters.map((filter) => (
              <button
                key={filter.key}
                type="button"
                onClick={() => setActiveQueue(filter.key)}
                className={`rounded-full border px-4 py-2 text-sm transition-colors ${activeQueue === filter.key ? 'border-[#66a8ff]/40 bg-[#0070f3]/15 text-white' : 'border-white/10 bg-white/5 text-gray-300 hover:text-white'}`}
              >
                {filter.label}
              </button>
            ))}
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search tickets, artist, UPC..."
              className="border-white/10 bg-surface-elevated pl-10 text-white"
            />
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-[#0070f3]" />
          </div>
        ) : filteredTickets.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-white/10 bg-surface p-12 text-center">
            <MessageSquare className="mx-auto mb-4 h-14 w-14 text-gray-600" />
            <h3 className="mb-2 text-xl font-semibold text-white">No tickets in this queue</h3>
            <p className="text-gray-400">New TRB Desk tickets will appear here when they match this queue.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredTickets.map((ticket, index) => {
              const status = getDeskStatus(ticket.status);
              const category = getSupportCategory(ticket.category);
              const priorityClass = priorityStyles[ticket.priority] || priorityStyles.normal;
              const needsStaff = ['new', 'triaged', 'waiting_on_staff', 'waiting_on_admin'].includes(ticket.status);

              return (
                <motion.button
                  key={ticket.id}
                  type="button"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.03 }}
                  onClick={() => openTicket(ticket)}
                  className={`w-full rounded-2xl border bg-surface p-5 text-left transition-colors ${needsStaff ? 'border-amber-500/35' : 'border-white/10 hover:border-[#66a8ff]/35'}`}
                >
                  <div className="grid gap-4 lg:grid-cols-[240px_1fr_220px] lg:items-start">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${needsStaff ? 'bg-amber-500/10' : 'bg-[#0070f3]/20'}`}>
                        <User className={`h-5 w-5 ${needsStaff ? 'text-amber-300' : 'text-[#66a8ff]'}`} />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate font-medium text-white">{ticket.user_name}</p>
                        <p className="flex items-center gap-1 truncate text-xs text-gray-400">
                          <Mail className="h-3 w-3" />
                          {ticket.user_email}
                        </p>
                      </div>
                    </div>

                    <div className="min-w-0">
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        <span className="rounded-full border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-gray-300">{category.label}</span>
                        <span className={`rounded-full border px-2 py-1 text-[11px] font-semibold ${status.pill}`}>{status.label}</span>
                        <span className={`rounded-full border px-2 py-1 text-[11px] font-semibold capitalize ${priorityClass}`}>{formatPriority(ticket.priority)}</span>
                      </div>
                      <h3 className="font-semibold text-white">{ticket.ticket_label} / {ticket.subject}</h3>
                      <p className="mt-1 line-clamp-2 text-sm text-gray-400">{ticket.last_message || ticket.message}</p>
                      {ticket.release_context && (
                        <p className="mt-2 text-xs text-[#9cc7ff]">
                          {ticket.release_context.title} / {ticket.release_context.status || 'status pending'}
                        </p>
                      )}
                      <div className="mt-3 flex flex-wrap gap-2 text-xs text-gray-400">
                        <span className={`rounded-full border px-2 py-1 ${ticket.assigned_to ? 'border-emerald-400/20 bg-emerald-500/10 text-emerald-200' : 'border-white/10 bg-white/5'}`}>
                          {ticket.assigned_to_name ? `Assigned to ${ticket.assigned_to_name}` : 'Unassigned'}
                        </span>
                        {isTicketOverdue(ticket) && (
                          <span className="rounded-full border border-red-400/25 bg-red-500/10 px-2 py-1 text-red-200">
                            Aging
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="text-left lg:text-right">
                      <p className="text-xs text-gray-500">
                        Updated {new Date(getTicketUpdatedAt(ticket)).toLocaleString()}
                      </p>
                      <p className={`mt-2 text-xs ${isTicketOverdue(ticket) ? 'text-red-300' : 'text-gray-400'}`}>{formatTicketAge(ticket)}</p>
                      {ticket.store_name && <p className="mt-2 text-xs text-gray-400">Store: {ticket.store_name}</p>}
                      {ticket.impact && <p className="mt-1 text-xs text-gray-400">{ticket.impact}</p>}
                    </div>
                  </div>
                </motion.button>
              );
            })}
          </div>
        )}

        <Dialog open={threadOpen} onOpenChange={setThreadOpen}>
          <DialogContent className="max-w-5xl border-white/10 bg-surface">
            <DialogHeader>
              <DialogTitle className="text-white">{selectedTicket?.subject || 'Support Thread'}</DialogTitle>
            </DialogHeader>

            <div className="mt-4 grid gap-4 lg:grid-cols-[0.85fr_1.15fr]">
              <aside className="space-y-4">
                <div className="rounded-2xl border border-white/10 bg-surface-elevated p-4">
                  <p className="text-sm text-gray-400">Ticket {selectedTicket?.ticket_label || '#pending'}</p>
                  <p className="mt-1 text-white">{selectedTicket?.user_name}</p>
                  <p className="text-sm text-gray-400">{selectedTicket?.user_email}</p>
                </div>

                {selectedTicket && (
                  <div className="rounded-2xl border border-white/10 bg-surface-elevated p-4">
                    <p className="mb-3 text-sm font-semibold text-white">Routing</p>
                    <div className="space-y-2 text-sm text-gray-300">
                      <p>Department: {selectedTicket.department || getSupportCategory(selectedTicket.category).department}</p>
                      <p>Category: {getSupportCategory(selectedTicket.category).label}</p>
                      <p>Priority: {formatPriority(selectedTicket.priority)}</p>
                      {selectedTicket.store_name && <p>Store: {selectedTicket.store_name}</p>}
                    </div>
                  </div>
                )}

                {selectedTicket?.release_context && (
                  <div className="rounded-2xl border border-white/10 bg-surface-elevated p-4">
                    <p className="mb-3 text-sm font-semibold text-white">Release context</p>
                    <p className="text-sm font-medium text-white">{selectedTicket.release_context.title}</p>
                    <p className="mt-1 text-xs text-gray-400">{selectedTicket.release_context.artist || 'Artist not set'}</p>
                    <p className="mt-2 text-xs text-[#9cc7ff]">{selectedTicket.release_context.status || 'Status pending'}</p>
                    {selectedTicket.release_context.upc && <p className="mt-2 text-xs text-gray-500">UPC {selectedTicket.release_context.upc}</p>}
                  </div>
                )}

                <div className="rounded-2xl border border-white/10 bg-surface-elevated p-4">
                  <p className="mb-2 text-sm font-semibold text-white">Category</p>
                  <select
                    value={selectedTicket?.category || 'general'}
                    onChange={(event) => handleCategoryChange(event.target.value)}
                    disabled={updatingStatus || !selectedTicket}
                    className="h-10 w-full rounded-md border border-white/10 bg-surface px-3 text-sm text-white"
                  >
                    {supportCategories.map((category) => (
                      <option key={category.key} value={category.key}>{category.label}</option>
                    ))}
                  </select>
                </div>

                <div className="rounded-2xl border border-white/10 bg-surface-elevated p-4">
                  <p className="mb-2 text-sm font-semibold text-white">Department</p>
                  <select
                    value={selectedTicket?.department || getSupportCategory(selectedTicket?.category).department}
                    onChange={(event) => handleDepartmentChange(event.target.value)}
                    disabled={updatingStatus || !selectedTicket}
                    className="h-10 w-full rounded-md border border-white/10 bg-surface px-3 text-sm text-white"
                  >
                    {[...new Set(supportCategories.map((category) => category.department))].map((department) => (
                      <option key={department} value={department}>{department}</option>
                    ))}
                  </select>
                </div>

                <div className="rounded-2xl border border-white/10 bg-surface-elevated p-4">
                  <p className="mb-2 text-sm font-semibold text-white">Status</p>
                  <select
                    value={selectedTicket?.status || 'waiting_on_staff'}
                    onChange={(event) => handleStatusChange(event.target.value)}
                    disabled={updatingStatus || !selectedTicket}
                    className="h-10 w-full rounded-md border border-white/10 bg-surface px-3 text-sm text-white"
                  >
                    {statusOptions.map((status) => (
                      <option key={status} value={status}>{getDeskStatus(status).label}</option>
                    ))}
                  </select>
                </div>

                <div className="rounded-2xl border border-white/10 bg-surface-elevated p-4">
                  <p className="mb-2 text-sm font-semibold text-white">Owner</p>
                  <select
                    value={selectedTicket?.assigned_to || 'unassigned'}
                    onChange={(event) => handleAssigneeChange(event.target.value)}
                    disabled={updatingStatus || !selectedTicket}
                    className="h-10 w-full rounded-md border border-white/10 bg-surface px-3 text-sm text-white"
                  >
                    <option value="unassigned">Unassigned</option>
                    {staffOptions.map((staff) => (
                      <option key={staff.id} value={staff.id}>{staff.name} / {staff.role}</option>
                    ))}
                  </select>
                  {selectedTicket?.assigned_to_email && (
                    <p className="mt-2 flex items-center gap-1 text-xs text-gray-500">
                      <UserCheck className="h-3 w-3" />
                      {selectedTicket.assigned_to_email}
                    </p>
                  )}
                </div>

                <div className="rounded-2xl border border-white/10 bg-surface-elevated p-4">
                  <p className="mb-2 text-sm font-semibold text-white">Priority</p>
                  <select
                    value={selectedTicket?.priority || 'normal'}
                    onChange={(event) => handlePriorityChange(event.target.value)}
                    disabled={updatingStatus || !selectedTicket}
                    className="h-10 w-full rounded-md border border-white/10 bg-surface px-3 text-sm text-white"
                  >
                    {Object.keys(priorityStyles).map((priority) => (
                      <option key={priority} value={priority}>{formatPriority(priority)}</option>
                    ))}
                  </select>
                </div>

                <div className="rounded-2xl border border-white/10 bg-surface-elevated p-4">
                  <p className="mb-2 text-sm font-semibold text-white">Internal note</p>
                  <Textarea
                    value={internalNote}
                    onChange={(event) => setInternalNote(event.target.value)}
                    rows={3}
                    placeholder="Add context for staff only..."
                    className="resize-none border-white/10 bg-surface text-white"
                  />
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleInternalNote}
                    disabled={updatingStatus || !internalNote.trim()}
                    className="mt-3 bg-white text-black hover:bg-white/90"
                  >
                    Save Note
                  </Button>
                </div>

                {(selectedTicket?.status_history || []).length > 0 && (
                  <div className="rounded-2xl border border-white/10 bg-surface-elevated p-4">
                    <p className="mb-3 text-sm font-semibold text-white">Timeline</p>
                    <div className="max-h-56 space-y-3 overflow-y-auto">
                      {(selectedTicket.status_history || []).slice().reverse().map((event) => (
                        <div key={event.id} className="border-l border-white/10 pl-3">
                          <p className="text-xs font-medium text-gray-200">{(event.type || 'update').replace(/_/g, ' ')}</p>
                          {event.note && <p className="mt-1 text-xs leading-5 text-gray-400">{event.note}</p>}
                          <p className="mt-1 text-[11px] text-gray-500">
                            {event.actor_name || event.actor_role || 'System'} / {event.created_at ? new Date(event.created_at).toLocaleString() : 'N/A'}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="rounded-2xl border border-[#66a8ff]/20 bg-[#0070f3]/10 p-4">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Bot className="h-4 w-4 text-[#9cc7ff]" />
                      <p className="text-sm font-semibold text-white">AI Assist</p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleAiAssist}
                      disabled={aiLoading || !selectedTicket}
                      className="bg-[#0070f3] text-white hover:bg-[#328bf6]"
                    >
                      {aiLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
                      Draft reply
                    </Button>
                  </div>
                  {aiAssist ? (
                    <div className="space-y-3">
                      <p className="text-sm leading-6 text-gray-200">{aiAssist.summary}</p>
                      <div className="grid gap-2 text-xs text-gray-300">
                        {aiAssist.suggested_category && <p>Category: {getSupportCategory(aiAssist.suggested_category).label}</p>}
                        {aiAssist.suggested_department && <p>Department: {aiAssist.suggested_department}</p>}
                        {aiAssist.suggested_priority && <p>Priority: {formatPriority(aiAssist.suggested_priority)}</p>}
                        {aiAssist.suggested_status && <p>Status: {getDeskStatus(aiAssist.suggested_status).label}</p>}
                      </div>
                      {(aiAssist.signal_notes || []).length > 0 && (
                        <div className="rounded-xl border border-white/10 bg-black/15 p-3">
                          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#9cc7ff]">Why AI thinks this</p>
                          <div className="space-y-1">
                            {(aiAssist.signal_notes || []).map((note) => (
                              <p key={note} className="text-xs leading-5 text-gray-300">- {note}</p>
                            ))}
                          </div>
                        </div>
                      )}
                      {(aiAssist.missing_information || []).length > 0 && (
                        <div className="rounded-xl border border-amber-400/20 bg-amber-400/10 p-3">
                          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-200">Still needed</p>
                          <div className="space-y-1">
                            {(aiAssist.missing_information || []).map((item) => (
                              <p key={item} className="text-xs leading-5 text-amber-100/80">- {item}</p>
                            ))}
                          </div>
                        </div>
                      )}
                      {(aiAssist.recommended_actions || []).length > 0 && (
                        <div className="space-y-1">
                          {(aiAssist.recommended_actions || []).map((action) => (
                            <p key={action} className="text-xs leading-5 text-gray-400">- {action}</p>
                          ))}
                        </div>
                      )}
                      <p className="text-[11px] uppercase tracking-[0.18em] text-gray-500">
                        {aiAssist.provider || 'ai'}{aiAssist.model ? ` / ${aiAssist.model}` : ''}
                      </p>
                    </div>
                  ) : (
                    <p className="text-sm leading-6 text-gray-300">
                      Review the thread for routing guidance and ready-to-edit reply drafts.
                    </p>
                  )}
                </div>
              </aside>

              <section className="space-y-4">
                <div className="max-h-[420px] space-y-4 overflow-y-auto rounded-2xl border border-white/10 bg-surface-elevated p-4">
                  {(selectedTicket?.messages || []).map((entry) => {
                    const isAdmin = entry.is_admin_reply;
                    return (
                      <div key={entry.id} className={`flex ${isAdmin ? 'justify-start' : 'justify-end'}`}>
                        <div className={`max-w-[82%] rounded-2xl px-4 py-3 ${isAdmin ? 'border border-white/10 bg-white/5 text-gray-100' : 'bg-[#0070f3] text-white'}`}>
                          <p className="whitespace-pre-wrap text-sm">{entry.message}</p>
                          <p className={`mt-2 text-[11px] ${isAdmin ? 'text-gray-500' : 'text-white/70'}`}>
                            {isAdmin ? 'TRB Desk' : selectedTicket?.user_name} / {new Date(entry.created_at).toLocaleString()}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {!['resolved', 'closed'].includes(selectedTicket?.status) ? (
                  <div className="space-y-3">
                    {aiAssist?.draft_replies?.length > 0 && (
                      <div className="rounded-2xl border border-[#66a8ff]/20 bg-[#0070f3]/10 p-3">
                        <div className="mb-3 flex items-center justify-between gap-3">
                          <p className="text-sm font-semibold text-white">AI draft replies</p>
                          <span className="text-xs text-gray-400">Review before sending</span>
                        </div>
                        <div className="grid gap-2">
                          {aiAssist.draft_replies.map((draft, index) => (
                            <button
                              key={`${draft.label}-${index}`}
                              type="button"
                              onClick={() => insertDraftReply(draft)}
                              className="rounded-xl border border-white/10 bg-surface-elevated px-3 py-2 text-left text-sm text-gray-200 transition-colors hover:border-[#66a8ff]/35 hover:text-white"
                            >
                              <span className="font-semibold">{draft.label}</span>
                              <span className="mt-1 block line-clamp-2 text-xs leading-5 text-gray-400">{draft.body}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
                      <div className="mb-3 flex items-center justify-between gap-3">
                        <p className="text-sm font-semibold text-white">Reply templates</p>
                        <span className="text-xs text-gray-500">{matchingTemplates.length} available</span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {matchingTemplates.map((template) => (
                          <button
                            key={template.key}
                            type="button"
                            onClick={() => insertTemplate(template)}
                            className="rounded-full border border-white/10 bg-surface-elevated px-3 py-1.5 text-xs text-gray-300 transition-colors hover:border-[#66a8ff]/35 hover:text-white"
                          >
                            {template.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <Textarea
                      value={replyMessage}
                      onChange={(event) => setReplyMessage(event.target.value)}
                      rows={4}
                      placeholder="Reply to the artist..."
                      className="resize-none border-white/10 bg-surface-elevated text-white"
                    />
                    <div className="flex flex-col gap-3 sm:flex-row">
                      <Button type="button" onClick={handleReply} disabled={replying || !replyMessage.trim()} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                        {replying ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                        Send Reply
                      </Button>
                      <Button type="button" variant="outline" onClick={() => handleStatusChange('resolved')} disabled={updatingStatus} className="border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10">
                        <CheckCircle2 className="mr-2 h-4 w-4" />
                        Mark Resolved
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
                    This ticket is no longer active.
                  </div>
                )}
              </section>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </Layout>
  );
}
