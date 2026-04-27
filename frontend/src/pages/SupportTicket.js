import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { ticketsAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '../components/ui/button';
import { Textarea } from '../components/ui/textarea';
import { ArrowLeft, CheckCircle2, Clock3, Loader2, MessageSquare, Send, ShieldAlert } from 'lucide-react';

function timelineMeta(event) {
  const status = (event?.status || '').toLowerCase();
  if (event?.type === 'created') {
    return {
      label: 'Ticket opened',
      tone: 'text-[#66a8ff] bg-[#0070f3]/10 border-[#0070f3]/20',
      Icon: MessageSquare,
    };
  }
  if (status === 'resolved') {
    return {
      label: 'Resolved',
      tone: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/20',
      Icon: CheckCircle2,
    };
  }
  if (status === 'waiting_on_user') {
    return {
      label: 'Waiting on You',
      tone: 'text-amber-300 bg-amber-500/10 border-amber-500/20',
      Icon: Clock3,
    };
  }
  if (status === 'waiting_on_admin') {
    return {
      label: 'Waiting on Admin',
      tone: 'text-red-300 bg-red-500/10 border-red-500/20',
      Icon: ShieldAlert,
    };
  }
  return {
    label: status.replace(/_/g, ' ') || 'Update',
    tone: 'text-gray-300 bg-white/5 border-white/10',
    Icon: Clock3,
  };
}

export default function SupportTicket() {
  const { ticketId } = useParams();
  const { user, loading: authLoading } = useAuth();
  const [ticket, setTicket] = useState(null);
  const [loading, setLoading] = useState(true);
  const [replyMessage, setReplyMessage] = useState('');
  const [replying, setReplying] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return undefined;
    }
    const loadTicket = async () => {
      try {
        const { data } = await ticketsAPI.getOne(ticketId);
        setTicket(data);
      } catch (err) {
        console.error('Failed to load ticket:', err);
        setError(err.response?.data?.detail || 'Failed to load ticket');
      } finally {
        setLoading(false);
      }
    };

    loadTicket();
  }, [ticketId, user]);

  const handleReply = async () => {
    if (!ticket || !replyMessage.trim()) return;
    setReplying(true);
    setError('');
    try {
      const { data } = await ticketsAPI.reply(ticket.id, { message: replyMessage.trim() });
      setTicket(data);
      setReplyMessage('');
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to send reply');
    } finally {
      setReplying(false);
    }
  };

  return (
    <Layout>
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Link to="/support">
          <Button variant="ghost" className="text-gray-400 hover:text-white mb-6">
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back To Support
          </Button>
        </Link>

        {authLoading ? (
          <div className="rounded-xl border border-white/10 bg-surface p-8 text-gray-400">Loading ticket...</div>
        ) : !user ? (
          <div className="rounded-xl border border-white/10 bg-surface p-8">
            <h1 className="font-unbounded text-2xl text-white mb-2">Private Ticket Thread</h1>
            <p className="text-gray-400 mb-4">
              This thread is private. Public support is available without logging in, but account-specific ticket history requires sign-in.
            </p>
            <div className="flex flex-wrap gap-3">
              <a href="mailto:support@therecordbase.com">
                <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white">
                  Email Support
                </Button>
              </a>
              <Link to="/login">
                <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                  Sign In
                </Button>
              </Link>
            </div>
          </div>
        ) : loading ? (
          <div className="rounded-xl border border-white/10 bg-surface p-8 text-gray-400">Loading ticket...</div>
        ) : !ticket ? (
          <div className="rounded-xl border border-white/10 bg-surface p-8">
            <h1 className="font-unbounded text-2xl text-white mb-2">Ticket Not Found</h1>
            <p className="text-gray-400">{error || 'This support ticket could not be found.'}</p>
          </div>
        ) : (
          <div className="rounded-xl border border-white/10 bg-surface p-8">
            <div className="mb-6">
              <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff] mb-2">Support Thread</p>
              <h1 className="font-unbounded text-3xl text-white mb-2">{ticket.subject}</h1>
              <p className="text-sm text-gray-400">
                Status: <span className="text-white">{ticket.status?.replace(/_/g, ' ')}</span>
              </p>
            </div>

            <div className="mb-6 rounded-lg border border-white/10 bg-surface-elevated p-4">
              <div className="flex items-center gap-2 mb-4">
                <Clock3 className="w-4 h-4 text-[#66a8ff]" />
                <h2 className="text-white font-semibold">Status Timeline</h2>
              </div>
              <div className="space-y-4">
                {(ticket.status_history || []).map((event, index) => {
                  const meta = timelineMeta(event);
                  const Icon = meta.Icon;
                  return (
                    <div key={event.id || `${event.type}-${index}`} className="flex gap-3">
                      <div className="relative flex flex-col items-center">
                        <div className={`w-10 h-10 rounded-full border flex items-center justify-center ${meta.tone}`}>
                          <Icon className="w-4 h-4" />
                        </div>
                        {index < (ticket.status_history || []).length - 1 && (
                          <div className="w-px flex-1 bg-white/10 mt-2" />
                        )}
                      </div>
                      <div className="flex-1 rounded-lg border border-white/10 bg-surface p-4">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                          <div>
                            <p className="text-white font-semibold">{meta.label}</p>
                            <p className="text-xs text-gray-400 mt-1">
                              {event.actor_name || (event.actor_role ? event.actor_role.replace(/_/g, ' ') : 'System')}
                            </p>
                          </div>
                          <p className="text-xs text-gray-500">
                            {event.created_at ? new Date(event.created_at).toLocaleString() : ''}
                          </p>
                        </div>
                        {event.note && <p className="text-sm text-gray-300 mt-3">{event.note}</p>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="max-h-[460px] overflow-y-auto space-y-4 rounded-lg border border-white/10 bg-surface-elevated p-4 mb-6">
              {(ticket.messages || []).map((entry) => (
                <div key={entry.id} className={`flex ${entry.is_admin_reply ? 'justify-start' : 'justify-end'}`}>
                  <div className={`max-w-[80%] rounded-2xl px-4 py-3 ${entry.is_admin_reply ? 'bg-white/5 text-gray-100 border border-white/10' : 'bg-[#0070f3] text-white'}`}>
                    <p className="text-sm whitespace-pre-wrap">{entry.message}</p>
                    <p className={`text-[11px] mt-2 ${entry.is_admin_reply ? 'text-gray-500' : 'text-white/70'}`}>
                      {entry.is_admin_reply ? 'Admin' : 'You'} • {new Date(entry.created_at).toLocaleString()}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            {error && (
              <div className="p-3 rounded bg-red-500/10 border border-red-500/50 text-red-400 text-sm mb-4">
                {error}
              </div>
            )}

            {ticket.status !== 'resolved' && (
              <div className="space-y-3">
                <Textarea
                  value={replyMessage}
                  onChange={(e) => setReplyMessage(e.target.value)}
                  rows={5}
                  placeholder="Send a reply..."
                  className="bg-surface-elevated border-white/10 text-white resize-none"
                />
                <Button onClick={handleReply} disabled={replying || !replyMessage.trim()} className="bg-[#0070f3] hover:bg-[#328bf6] text-white">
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
        )}
      </div>
    </Layout>
  );
}
