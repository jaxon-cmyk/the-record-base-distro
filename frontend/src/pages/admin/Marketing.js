import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import { Checkbox } from '../../components/ui/checkbox';
import { Mail, Send, Loader2, Users, ShieldAlert } from 'lucide-react';

export default function AdminMarketing() {
  const [summary, setSummary] = useState(null);
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [confirmTyped, setConfirmTyped] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    loadSummary();
  }, []);

  const loadSummary = async () => {
    try {
      const { data } = await adminAPI.getMarketingAudienceSummary();
      setSummary(data);
    } catch (err) {
      console.error('Failed to load marketing audience summary:', err);
      setError(err.response?.data?.detail || 'Unable to load audience summary.');
    } finally {
      setLoadingSummary(false);
    }
  };

  const handleSend = async () => {
    setError('');
    setSuccess('');

    if (!subject.trim() || !body.trim()) {
      setError('Subject and message body are required.');
      return;
    }

    if (!acknowledged || confirmTyped.trim().toUpperCase() !== 'SEND') {
      setError('Please confirm this broadcast by checking the box and typing SEND.');
      return;
    }

    setSending(true);
    try {
      const { data } = await adminAPI.sendMarketingBroadcast({
        subject: subject.trim(),
        body: body.trim(),
        recipient_scope: 'all_users',
      });
      if (data.failed_count > 0) {
        const failedPreview = Array.isArray(data.failed_recipients) && data.failed_recipients.length
          ? ` Failed: ${data.failed_recipients.join(', ')}${data.failed_count > data.failed_recipients.length ? ', ...' : ''}`
          : '';
        setError(`Sent to ${data.sent_count} of ${data.recipient_count} recipients. ${data.failed_count} failed after retrying.${failedPreview}`);
      } else {
        setSuccess(`Sent to all ${data.recipient_count} recipients.`);
      }
      setSubject('');
      setBody('');
      setConfirmTyped('');
      setAcknowledged(false);
      await loadSummary();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to send marketing broadcast.');
    } finally {
      setSending(false);
    }
  };

  const recipientCount = summary?.recipient_count ?? 0;

  return (
    <Layout>
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#0070f3]/20 flex items-center justify-center">
              <Mail className="w-5 h-5 text-[#0070f3]" />
            </div>
            <div>
              <h1 className="font-unbounded text-2xl font-bold text-white" data-testid="admin-marketing-title">
                Marketing Broadcasts
              </h1>
              <p className="text-gray-400 text-sm">
                Send a message to registered users directly from the admin panel.
              </p>
            </div>
          </div>
        </motion.div>

        <div className="grid gap-4 md:grid-cols-3 mb-6">
          <div className="rounded-2xl border border-white/10 bg-surface-elevated p-5">
            <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">Audience</p>
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#0070f3]" />
              <p className="text-white font-medium">
                {loadingSummary ? 'Loading...' : `${recipientCount} eligible recipients`}
              </p>
            </div>
            <p className="text-xs text-gray-400 mt-2">
              Includes registered users with an email address, excluding bans, demo accounts, duplicates, and opt-outs.
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-surface-elevated p-5">
            <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">Scope</p>
            <p className="text-white font-medium">All users</p>
            <p className="text-xs text-gray-400 mt-2">
              Broadcasts go to the full eligible account list.
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-surface-elevated p-5">
            <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">Safety</p>
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-400" />
              <p className="text-white font-medium">Confirmation required</p>
            </div>
            <p className="text-xs text-gray-400 mt-2">
              Staff must check the box and type <span className="text-white font-semibold">SEND</span> before delivery starts.
            </p>
          </div>
        </div>

        <div className="rounded-3xl border border-white/10 bg-gradient-to-b from-[#111827] to-surface p-6 md:p-8 shadow-2xl shadow-black/20">
          <div className="grid gap-6">
            {(error || success) && (
              <div className={`rounded-xl border p-4 text-sm ${error ? 'border-red-500/40 bg-red-500/10 text-red-200' : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'}`}>
                {error || success}
              </div>
            )}

            <div>
              <Label htmlFor="marketing-subject" className="text-gray-300">Subject</Label>
              <Input
                id="marketing-subject"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="New release drop, event update, or campaign note"
                className="mt-1 bg-surface-elevated border-white/10 text-white"
                data-testid="marketing-subject"
              />
            </div>

            <div>
              <Label htmlFor="marketing-body" className="text-gray-300">Message</Label>
              <Textarea
                id="marketing-body"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Write the email copy here. Paragraph breaks are preserved."
                className="mt-1 min-h-[220px] bg-surface-elevated border-white/10 text-white"
                data-testid="marketing-body"
              />
              <p className="text-xs text-gray-500 mt-2">
                Plain text is converted into a clean HTML email automatically.
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-black/20 p-4 space-y-4">
              <div className="flex items-start gap-3">
                <Checkbox
                  aria-labelledby="marketing-confirm-label"
                  checked={acknowledged}
                  onCheckedChange={(checked) => setAcknowledged(Boolean(checked))}
                  className="mt-1 border-white/20 data-[state=checked]:bg-[#0070f3] data-[state=checked]:border-[#0070f3]"
                  data-testid="marketing-confirm-checkbox"
                />
                <div>
                  <p id="marketing-confirm-label" className="text-sm text-white font-medium">I understand this sends to the full eligible audience.</p>
                  <p className="text-xs text-gray-400 mt-1">
                    Use this for announcements, launches, or other approved marketing emails.
                  </p>
                </div>
              </div>

              <div>
                <Label htmlFor="marketing-confirm-text" className="text-gray-300">Type SEND to confirm</Label>
                <Input
                  id="marketing-confirm-text"
                  value={confirmTyped}
                  onChange={(e) => setConfirmTyped(e.target.value)}
                  placeholder="SEND"
                  className="mt-1 bg-surface-elevated border-white/10 text-white uppercase tracking-[0.3em]"
                  data-testid="marketing-confirm-text"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <p className="text-xs text-gray-500">
                Broadcasts are sent immediately after you click send.
              </p>
              <Button
                onClick={handleSend}
                disabled={sending || loadingSummary}
                className="bg-[#0070f3] hover:bg-[#328bf6] text-white"
                data-testid="marketing-send-btn"
              >
                {sending ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Sending...
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4 mr-2" />
                    Send Broadcast
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}
