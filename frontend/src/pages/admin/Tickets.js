import { useCallback, useState, useEffect } from 'react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Textarea } from '../../components/ui/textarea';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle
} from '../../components/ui/dialog';
import {
  MessageSquare, Loader2, Clock, CheckCircle2,
  AlertCircle, Mail, User, Send
} from 'lucide-react';
import { motion } from 'framer-motion';

const statusConfig = {
  open: { label: 'Open', color: 'text-[#0070f3]' },
  waiting_on_admin: { label: 'Waiting on Admin', color: 'text-red-400' },
  waiting_on_user: { label: 'Waiting on User', color: 'text-amber-400' },
  resolved: { label: 'Resolved', color: 'text-emerald-400' }
};

export default function AdminTickets() {
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [replyMessage, setReplyMessage] = useState('');
  const [threadOpen, setThreadOpen] = useState(false);
  const [replying, setReplying] = useState(false);
  const [resolving, setResolving] = useState(false);

  const loadTickets = useCallback(async () => {
    try {
      const { data } = await adminAPI.getTickets();
      setTickets(data);
      if (selectedTicket) {
        const refreshed = data.find((ticket) => ticket.id === selectedTicket.id);
        if (refreshed) setSelectedTicket(refreshed);
      }
    } catch (err) {
      console.error('Failed to load tickets:', err);
    } finally {
      setLoading(false);
    }
  }, [selectedTicket]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const openTicket = (ticket) => {
    setSelectedTicket(ticket);
    setReplyMessage('');
    setThreadOpen(true);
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

  const handleResolve = async () => {
    if (!selectedTicket) return;
    setResolving(true);
    try {
      await adminAPI.updateTicket(selectedTicket.id, 'resolved');
      await loadTickets();
      setSelectedTicket((current) => current ? { ...current, status: 'resolved' } : current);
    } catch (err) {
      console.error('Failed to resolve ticket:', err);
    } finally {
      setResolving(false);
    }
  };

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-amber-500/20 flex items-center justify-center">
              <MessageSquare className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <h1 className="font-unbounded text-2xl font-bold text-white" data-testid="admin-tickets-title">
                Support Desk
              </h1>
              <p className="text-gray-400 text-sm">
                Manage support threads, reply to users, and resolve conversations.
              </p>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
          </div>
        ) : tickets.length === 0 ? (
          <div className="text-center py-20">
            <MessageSquare className="w-16 h-16 text-gray-600 mx-auto mb-4" />
            <h3 className="text-xl font-semibold text-white mb-2">No tickets</h3>
            <p className="text-gray-400">Support tickets will appear here</p>
          </div>
        ) : (
          <div className="space-y-4">
            {tickets.map((ticket, i) => {
              const status = statusConfig[ticket.status] || statusConfig.open;
              const waitingOnAdmin = ticket.status === 'waiting_on_admin';

              return (
                <motion.button
                  key={ticket.id}
                  type="button"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.03 }}
                  onClick={() => openTicket(ticket)}
                  className={`w-full p-6 rounded-lg bg-surface border text-left transition-colors ${
                    waitingOnAdmin ? 'border-red-500/40' : 'border-white/10 hover:border-[#0070f3]/40'
                  }`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-start gap-4">
                    <div className="flex items-center gap-3 lg:w-56 shrink-0">
                      <div className={`w-10 h-10 rounded-full flex items-center justify-center ${waitingOnAdmin ? 'bg-red-500/10' : 'bg-[#0070f3]/20'}`}>
                        <User className={`w-5 h-5 ${waitingOnAdmin ? 'text-red-400' : 'text-[#0070f3]'}`} />
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium text-white truncate">{ticket.user_name}</p>
                        <p className="text-xs text-gray-400 truncate flex items-center gap-1">
                          <Mail className="w-3 h-3" />
                          {ticket.user_email}
                        </p>
                      </div>
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-2">
                        <span className="px-2 py-0.5 rounded text-xs bg-white/10 text-gray-300">
                          {ticket.category}
                        </span>
                        <span className={`text-xs font-medium ${status.color}`}>
                          {status.label}
                        </span>
                      </div>
                      <h3 className="font-semibold text-white mb-1">{ticket.subject}</h3>
                      <p className="text-sm text-gray-400 line-clamp-2">{ticket.last_message || ticket.message}</p>
                      <p className="text-xs text-gray-500 mt-2">
                        {new Date(ticket.last_message_at || ticket.created_at).toLocaleString()}
                      </p>
                    </div>

                    {waitingOnAdmin && (
                      <div className="lg:w-20 shrink-0 flex justify-end">
                        <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-red-500 text-white font-bold">
                          !
                        </span>
                      </div>
                    )}
                  </div>
                </motion.button>
              );
            })}
          </div>
        )}

        <Dialog open={threadOpen} onOpenChange={setThreadOpen}>
          <DialogContent className="bg-surface border-white/10 max-w-4xl">
            <DialogHeader>
              <DialogTitle className="text-white">
                {selectedTicket?.subject || 'Support Thread'}
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-4 mt-4">
              <div className="flex items-center justify-between rounded-lg border border-white/10 bg-surface-elevated px-4 py-3">
                <div>
                  <p className="text-sm text-gray-400">Ticket #{selectedTicket?.id}</p>
                  <p className="text-white">{selectedTicket?.user_name} • {selectedTicket?.user_email}</p>
                </div>
                <span className={`text-sm font-medium ${(statusConfig[selectedTicket?.status] || statusConfig.open).color}`}>
                  {(statusConfig[selectedTicket?.status] || statusConfig.open).label}
                </span>
              </div>

              <div className="max-h-[420px] overflow-y-auto space-y-4 rounded-lg border border-white/10 bg-surface-elevated p-4">
                {(selectedTicket?.messages || []).map((entry) => {
                  const isAdmin = entry.is_admin_reply;
                  return (
                    <div key={entry.id} className={`flex ${isAdmin ? 'justify-start' : 'justify-end'}`}>
                      <div className={`max-w-[80%] rounded-2xl px-4 py-3 ${isAdmin ? 'bg-white/5 text-gray-100 border border-white/10' : 'bg-[#0070f3] text-white'}`}>
                        <p className="text-sm whitespace-pre-wrap">{entry.message}</p>
                        <p className={`text-[11px] mt-2 ${isAdmin ? 'text-gray-500' : 'text-white/70'}`}>
                          {isAdmin ? 'Admin' : selectedTicket?.user_name} • {new Date(entry.created_at).toLocaleString()}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>

              {selectedTicket?.status !== 'resolved' && (
                <div className="space-y-3">
                  <Textarea
                    value={replyMessage}
                    onChange={(e) => setReplyMessage(e.target.value)}
                    rows={4}
                    placeholder="Reply to this ticket..."
                    className="bg-surface-elevated border-white/10 text-white resize-none"
                  />
                  <div className="flex flex-col sm:flex-row gap-3">
                    <Button
                      type="button"
                      onClick={handleReply}
                      disabled={replying || !replyMessage.trim()}
                      className="bg-[#0070f3] hover:bg-[#328bf6] text-white"
                    >
                      {replying ? (
                        <>
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                          Sending...
                        </>
                      ) : (
                        <>
                          <Send className="w-4 h-4 mr-2" />
                          Send Reply
                        </>
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleResolve}
                      disabled={resolving}
                      className="border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10"
                    >
                      {resolving ? (
                        <>
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                          Resolving...
                        </>
                      ) : (
                        'Mark as Resolved'
                      )}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </Layout>
  );
}
