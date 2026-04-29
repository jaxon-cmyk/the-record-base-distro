import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Loader2, Mail, MessageSquarePlus, ShieldCheck } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Textarea } from '../components/ui/textarea';
import { SiteFooter } from '../components/SiteFooter';
import { ticketsAPI } from '../lib/api';
import { toast } from '../components/ui/sonner';

const TICKET_CATEGORIES = [
  { value: 'general', label: 'General Support' },
  { value: 'release', label: 'Release Issue' },
  { value: 'billing', label: 'Billing' },
  { value: 'royalties', label: 'Royalties' },
  { value: 'technical', label: 'Technical Bug' },
  { value: 'verification', label: 'Verification' },
];

export default function SupportNewTicket() {
  const navigate = useNavigate();
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('general');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const selectedCategoryLabel = useMemo(
    () => TICKET_CATEGORIES.find((option) => option.value === category)?.label || 'General Support',
    [category],
  );

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextSubject = subject.trim();
    const nextMessage = message.trim();

    if (!nextSubject || !nextMessage) {
      setFormError('Please add a subject and describe what is going wrong before sending the ticket.');
      return;
    }

    setSubmitting(true);
    setFormError('');
    try {
      const { data } = await ticketsAPI.create({
        subject: nextSubject,
        category,
        message: nextMessage,
      });
      toast.success('Support ticket created.');
      navigate(`/support/tickets/${data.id}`);
    } catch (err) {
      const detail = err.response?.data?.detail || err.message || 'We could not open the ticket right now.';
      setFormError(detail);
      toast.error(detail);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(0,112,243,0.18),rgba(10,10,10,0.96)_52%)]" />
      <div className="relative">
        <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0a0a0a]/95 backdrop-blur-xl">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
            <Link to="/support" className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0070f3]">
                <ShieldCheck className="h-5 w-5 text-white" />
              </div>
              <div>
                <span className="font-unbounded text-base font-bold text-white">Support Center</span>
                <p className="text-[11px] uppercase tracking-[0.22em] text-gray-500">Contact</p>
              </div>
            </Link>
            <Link to="/support">
              <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                <ArrowLeft className="mr-2 h-4 w-4" />
                Back to Support
              </Button>
            </Link>
          </div>
        </header>

        <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
          <div className="rounded-3xl border border-white/10 bg-surface p-8 shadow-[0_20px_80px_rgba(0,0,0,0.35)]">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-emerald-200">
              <MessageSquarePlus className="h-3.5 w-3.5" />
              Private support workflow
            </div>
            <h1 className="font-unbounded text-3xl text-white mb-3">Open a New Ticket</h1>
            <p className="text-gray-300 leading-7">
              Route account-specific and release-specific issues straight into the private support queue. We will keep the thread attached to your signed-in account.
            </p>

            <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
              <div className="grid gap-5 sm:grid-cols-[1.1fr_0.9fr]">
                <div className="space-y-2">
                  <label className="text-sm font-medium text-white" htmlFor="support-ticket-subject">
                    Subject
                  </label>
                  <Input
                    id="support-ticket-subject"
                    value={subject}
                    onChange={(event) => setSubject(event.target.value)}
                    placeholder="Example: Artwork upload keeps failing"
                    className="border-white/10 bg-surface-elevated text-white placeholder:text-gray-500"
                    disabled={submitting}
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium text-white" htmlFor="support-ticket-category">
                    Category
                  </label>
                  <select
                    id="support-ticket-category"
                    value={category}
                    onChange={(event) => setCategory(event.target.value)}
                    className="h-10 w-full rounded-md border border-white/10 bg-surface-elevated px-3 text-sm text-white outline-none transition-colors focus:border-[#66a8ff]"
                    disabled={submitting}
                  >
                    {TICKET_CATEGORIES.map((option) => (
                      <option key={option.value} value={option.value} className="bg-[#121212] text-white">
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-white" htmlFor="support-ticket-message">
                  What is happening?
                </label>
                <Textarea
                  id="support-ticket-message"
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  rows={8}
                  placeholder="Tell us what you were trying to do, what you expected, what happened instead, and any release IDs or screenshots that might help."
                  className="resize-none border-white/10 bg-surface-elevated text-white placeholder:text-gray-500"
                  disabled={submitting}
                />
              </div>

              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <p className="text-sm font-semibold text-white">Ticket routing</p>
                <p className="mt-2 text-sm leading-6 text-gray-300">
                  This ticket will be filed as <span className="text-white">{selectedCategoryLabel}</span> and kept private to your account.
                </p>
              </div>

              {formError && (
                <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
                  {formError}
                </div>
              )}

              <div className="flex flex-wrap gap-3">
                <Button type="submit" className="bg-[#0070f3] text-white hover:bg-[#328bf6]" disabled={submitting}>
                  {submitting ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Opening Ticket...
                    </>
                  ) : (
                    'Send Ticket'
                  )}
                </Button>
                <a href="mailto:support@therecordbase.com">
                  <Button type="button" variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                    <Mail className="mr-2 h-4 w-4" />
                    Email Instead
                  </Button>
                </a>
              </div>
            </form>

            <div className="mt-8 flex flex-wrap gap-3">
              <a href="mailto:support@therecordbase.com">
                <Button type="button" variant="ghost" className="text-gray-300 hover:bg-white/5 hover:text-white">
                  Email Support
                </Button>
              </a>
              <Link to="/support">
                <Button type="button" variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                  Browse Articles
                </Button>
              </Link>
            </div>
          </div>
        </main>
      </div>

      <SiteFooter />
    </div>
  );
}
