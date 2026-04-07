import { useState, useEffect } from 'react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { 
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue 
} from '../../components/ui/select';
import { 
  MessageSquare, Loader2, Clock, CheckCircle2, 
  AlertCircle, Mail, User
} from 'lucide-react';
import { motion } from 'framer-motion';

const statusOptions = [
  { value: 'open', label: 'Open', color: 'text-[#0070f3]' },
  { value: 'in_progress', label: 'In Progress', color: 'text-amber-400' },
  { value: 'resolved', label: 'Resolved', color: 'text-emerald-400' },
  { value: 'closed', label: 'Closed', color: 'text-gray-400' }
];

export default function AdminTickets() {
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(null);

  useEffect(() => {
    loadTickets();
  }, []);

  const loadTickets = async () => {
    try {
      const { data } = await adminAPI.getTickets();
      setTickets(data);
    } catch (err) {
      console.error('Failed to load tickets:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleStatusChange = async (ticketId, status) => {
    setUpdating(ticketId);
    try {
      await adminAPI.updateTicket(ticketId, status);
      loadTickets();
    } catch (err) {
      console.error('Failed to update ticket:', err);
    } finally {
      setUpdating(null);
    }
  };

  const getStatusIcon = (status) => {
    switch (status) {
      case 'open': return MessageSquare;
      case 'in_progress': return Clock;
      case 'resolved': return CheckCircle2;
      default: return AlertCircle;
    }
  };

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-amber-500/20 flex items-center justify-center">
              <MessageSquare className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <h1 className="font-unbounded text-2xl font-bold text-white" data-testid="admin-tickets-title">
                Support Tickets
              </h1>
              <p className="text-gray-400 text-sm">
                Manage user support requests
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
            <p className="text-gray-400">
              Support tickets will appear here
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {tickets.map((ticket, i) => {
              const StatusIcon = getStatusIcon(ticket.status);
              const statusConfig = statusOptions.find(s => s.value === ticket.status) || statusOptions[0];

              return (
                <motion.div
                  key={ticket.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.03 }}
                  className="p-6 rounded-lg bg-surface border border-white/10"
                  data-testid={`ticket-${ticket.id}`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-start gap-4">
                    {/* User Info */}
                    <div className="flex items-center gap-3 lg:w-48 shrink-0">
                      <div className="w-10 h-10 rounded-full bg-[#0070f3]/20 flex items-center justify-center">
                        <User className="w-5 h-5 text-[#0070f3]" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium text-white truncate">{ticket.user_name}</p>
                        <p className="text-xs text-gray-400 truncate flex items-center gap-1">
                          <Mail className="w-3 h-3" />
                          {ticket.user_email}
                        </p>
                      </div>
                    </div>

                    {/* Ticket Content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-2">
                        <span className="px-2 py-0.5 rounded text-xs bg-white/10 text-gray-300">
                          {ticket.category}
                        </span>
                        <span className={`flex items-center gap-1 text-xs ${statusConfig.color}`}>
                          <StatusIcon className="w-3 h-3" />
                          {statusConfig.label}
                        </span>
                      </div>
                      <h3 className="font-semibold text-white mb-1">{ticket.subject}</h3>
                      <p className="text-sm text-gray-400">{ticket.message}</p>
                      <p className="text-xs text-gray-500 mt-2">
                        {new Date(ticket.created_at).toLocaleString()}
                      </p>
                    </div>

                    {/* Status Update */}
                    <div className="lg:w-40 shrink-0">
                      <Select 
                        value={ticket.status} 
                        onValueChange={(value) => handleStatusChange(ticket.id, value)}
                        disabled={updating === ticket.id}
                      >
                        <SelectTrigger className="bg-surface-elevated border-white/10 text-white" data-testid={`status-select-${ticket.id}`}>
                          {updating === ticket.id ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <SelectValue />
                          )}
                        </SelectTrigger>
                        <SelectContent className="bg-surface border-white/10">
                          {statusOptions.map((opt) => (
                            <SelectItem key={opt.value} value={opt.value} className="text-white">
                              <span className={opt.color}>{opt.label}</span>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>
    </Layout>
  );
}
