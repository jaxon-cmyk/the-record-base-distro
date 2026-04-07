import { useState, useEffect } from 'react';
import { Layout } from '../components/Layout';
import { ticketsAPI } from '../lib/api';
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
  Clock, CheckCircle2, AlertCircle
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
  in_progress: { label: 'In Progress', color: 'text-amber-400', icon: Clock },
  resolved: { label: 'Resolved', color: 'text-emerald-400', icon: CheckCircle2 },
  closed: { label: 'Closed', color: 'text-gray-400', icon: AlertCircle }
};

export default function Support() {
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [category, setCategory] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    loadTickets();
  }, []);

  const loadTickets = async () => {
    try {
      const { data } = await ticketsAPI.getAll();
      setTickets(data);
    } catch (err) {
      console.error('Failed to load tickets:', err);
    } finally {
      setLoading(false);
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
      loadTickets();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to create ticket');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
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
                    <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white" data-testid="ticket-category">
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
                    data-testid="ticket-subject"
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
                    data-testid="ticket-message"
                  />
                </div>

                <Button
                  onClick={handleCreate}
                  disabled={submitting}
                  className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white"
                  data-testid="submit-ticket"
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
            <Button
              onClick={() => setCreateOpen(true)}
              className="bg-[#0070f3] hover:bg-[#328bf6] text-white"
            >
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
                <motion.div
                  key={ticket.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.05 }}
                  className="p-4 rounded-lg bg-surface border border-white/10"
                  data-testid={`ticket-${ticket.id}`}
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
                      <p className="text-sm text-gray-400 line-clamp-2">{ticket.message}</p>
                    </div>
                    <div className="text-right text-xs text-gray-500">
                      {new Date(ticket.created_at).toLocaleDateString()}
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}

        {/* FAQ Section */}
        <div className="mt-12">
          <h2 className="font-unbounded font-semibold text-white mb-6">Frequently Asked Questions</h2>
          <div className="grid md:grid-cols-2 gap-4">
            {[
              { q: 'How long does distribution take?', a: 'Most releases go live within 24-48 hours on major platforms.' },
              { q: 'When do I get paid?', a: 'Royalties are paid monthly, typically 2-3 months after streams.' },
              { q: 'Can I update my release after submission?', a: 'Use the Fixer Tool for corrections after approval.' },
              { q: 'How do I claim my Spotify for Artists?', a: 'Submit an OAC request in the Tools section.' }
            ].map((faq, i) => (
              <div key={i} className="p-4 rounded-lg bg-surface border border-white/10">
                <h4 className="font-medium text-white mb-2">{faq.q}</h4>
                <p className="text-sm text-gray-400">{faq.a}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Layout>
  );
}
