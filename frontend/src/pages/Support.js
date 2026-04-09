import { useCallback, useState, useEffect } from 'react';
import { Layout } from '../components/Layout';
import { publicAPI, ticketsAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue
} from '../components/ui/select';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger
} from '../components/ui/dialog';
import {
  HelpCircle, Plus, Loader2, MessageSquare,
  Clock, CheckCircle2, AlertCircle, Send, BookOpen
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
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [threadOpen, setThreadOpen] = useState(false);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [category, setCategory] = useState('');
  const [replyMessage, setReplyMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [replying, setReplying] = useState(false);
  const [error, setError] = useState('');

  const loadTickets = useCallback(async () => {
    try {
      const { data } = await ticketsAPI.getAll();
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

  useEffect(() => {
    const loadArticles = async () => {
      try {
        const { data } = await publicAPI.getHelpArticles();
        setArticles(Array.isArray(data) ? data : []);
      } catch (err) {
        console.error('Failed to load help articles:', err);
      }
    };

    loadArticles();
  }, []);

  const openTicket = async (ticketId) => {
    try {
      const { data } = await ticketsAPI.getOne(ticketId);
      setSelectedTicket(data);
      setReplyMessage('');
      setThreadOpen(true);
    } catch (err) {
      console.error('Failed to open ticket:', err);
    }
  };

  const handleCreate = async () => {
    setError('');

    if (!subject.trim() || !message.trim() || !category) {
      setError('All fields are required');
      return;
    }

    setSubmitting(true);
    try {
      await ticketsAPI.create({
        subject,
        message,
        category
      });
      setCreateOpen(false);
      setSubject('');
      setMessage('');
      setCategory('');
      await loadTickets();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to create ticket');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReply = async () => {
    if (!selectedTicket || !replyMessage.trim()) return;
    setReplying(true);
    try {
      const { data } = await ticketsAPI.reply(selectedTicket.id, { message: replyMessage.trim() });
      setSelectedTicket(data);
      setReplyMessage('');
      await loadTickets();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to send reply');
    } finally {
      setReplying(false);
    }
  };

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
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="font-unbounded text-2xl sm:text-3xl font-bold text-white" data-testid="support-title">
              Support
            </h1>
            <p className="text-gray-400 mt-1">
              Get help with your account or releases
            </p>
          </div>

          <Dialog open={createOpen} onOpenChange={setCreateOpen}>
            <DialogTrigger asChild>
              <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white" data-testid="new-ticket-btn">
                <Plus className="w-4 h-4 mr-2" />
                New Ticket
              </Button>
            </DialogTrigger>
            <DialogContent className="bg-surface border-white/10 max-w-lg">
              <DialogHeader>
                <DialogTitle className="text-white">Create Support Ticket</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 mt-4">
                {error && (
                  <div className="p-3 rounded bg-red-500/10 border border-red-500/50 text-red-400 text-sm">
                    {error}
                  </div>
                )}

                <div>
                  <Label className="text-gray-300">Category</Label>
                  <Select value={category} onValueChange={setCategory}>
                    <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white">
                      <SelectValue placeholder="Select category" />
                    </SelectTrigger>
                    <SelectContent className="bg-surface border-white/10">
                      {categories.map((cat) => (
                        <SelectItem key={cat.value} value={cat.value} className="text-white">
                          {cat.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-gray-300">Subject</Label>
                  <Input
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Brief description of your issue"
                    className="mt-1 bg-surface-elevated border-white/10 text-white"
                  />
                </div>

                <div>
                  <Label className="text-gray-300">Message</Label>
                  <Textarea
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Describe your issue in detail..."
                    rows={5}
                    className="mt-1 bg-surface-elevated border-white/10 text-white resize-none"
                  />
                </div>

                <Button
                  onClick={handleCreate}
                  disabled={submitting}
                  className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Submitting...
                    </>
                  ) : (
                    'Submit Ticket'
                  )}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        {articles.length > 0 && (
          <div className="mb-8 rounded-xl border border-white/10 bg-surface p-6" data-testid="support-help-articles">
            <div className="flex items-center gap-3 mb-5">
              <div className="w-11 h-11 rounded-lg bg-[#0070f3]/15 flex items-center justify-center">
                <BookOpen className="w-5 h-5 text-[#66a8ff]" />
              </div>
              <div>
                <h2 className="font-unbounded text-lg text-white">Help Articles</h2>
                <p className="text-sm text-gray-400">Answers for delivery times, royalties, and release review before you open a ticket.</p>
              </div>
            </div>
            <div className="grid lg:grid-cols-3 gap-4">
              {articles.slice(0, 6).map((article) => (
                <div key={article.id} className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                  <p className="text-[11px] uppercase tracking-[0.2em] text-[#66a8ff] mb-2">
                    {(article.category || 'general').replace(/_/g, ' ')}
                  </p>
                  <h3 className="text-white font-semibold mb-2">{article.title}</h3>
                  <p className="text-sm text-gray-400 mb-4">{article.summary}</p>
                  <p className="text-sm text-gray-300 whitespace-pre-wrap line-clamp-4">{article.body}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
          </div>
        ) : tickets.length === 0 ? (
          <div className="text-center py-20">
            <HelpCircle className="w-16 h-16 text-gray-600 mx-auto mb-4" />
            <h3 className="text-xl font-semibold text-white mb-2">No support tickets</h3>
            <p className="text-gray-400 mb-6">
              Create a ticket if you need help with your account or releases
            </p>
            <Button onClick={() => setCreateOpen(true)} className="bg-[#0070f3] hover:bg-[#328bf6] text-white">
              <Plus className="w-4 h-4 mr-2" />
              Create Your First Ticket
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            {tickets.map((ticket, i) => {
              const status = statusConfig[ticket.status] || statusConfig.open;
              const StatusIcon = status.icon;
              const categoryLabel = categories.find(c => c.value === ticket.category)?.label || ticket.category;

              return (
                <motion.button
                  key={ticket.id}
                  type="button"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.05 }}
                  onClick={() => openTicket(ticket.id)}
                  className="w-full p-4 rounded-lg bg-surface border border-white/10 text-left hover:border-[#0070f3]/40 transition-colors"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-2">
                        <span className="px-2 py-0.5 rounded text-xs bg-white/10 text-gray-300">
                          {categoryLabel}
                        </span>
                        <span className={`flex items-center gap-1 text-xs ${status.color}`}>
                          <StatusIcon className="w-3 h-3" />
                          {status.label}
                        </span>
                      </div>
                      <h3 className="font-semibold text-white mb-1">{ticket.subject}</h3>
                      <p className="text-sm text-gray-400 line-clamp-2">{ticket.last_message || ticket.message}</p>
                    </div>
                    <div className="text-right text-xs text-gray-500">
                      {new Date(ticket.last_message_at || ticket.created_at).toLocaleString()}
                    </div>
                  </div>
                </motion.button>
              );
            })}
          </div>
        )}

        <Dialog open={threadOpen} onOpenChange={setThreadOpen}>
          <DialogContent className="bg-surface border-white/10 max-w-3xl">
            <DialogHeader>
              <DialogTitle className="text-white">
                {selectedTicket?.subject || 'Ticket Thread'}
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 mt-4">
              <div className="max-h-[420px] overflow-y-auto space-y-4 rounded-lg border border-white/10 bg-surface-elevated p-4">
                {(selectedTicket?.messages || []).map((entry) => {
                  const isUser = entry.sender_id === user?.id && !entry.is_admin_reply;
                  return (
                    <div key={entry.id} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[80%] rounded-2xl px-4 py-3 ${isUser ? 'bg-[#0070f3] text-white' : 'bg-white/5 text-gray-100 border border-white/10'}`}>
                        <p className="text-sm whitespace-pre-wrap">{entry.message}</p>
                        <p className={`text-[11px] mt-2 ${isUser ? 'text-white/70' : 'text-gray-500'}`}>
                          {entry.is_admin_reply ? 'Admin' : 'You'} • {new Date(entry.created_at).toLocaleString()}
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
                    placeholder="Send a reply..."
                    className="bg-surface-elevated border-white/10 text-white resize-none"
                  />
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
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </Layout>
  );
}
