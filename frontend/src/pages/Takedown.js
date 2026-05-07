import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Music, ShieldAlert } from 'lucide-react';
import { motion } from 'framer-motion';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import { publicAPI } from '../lib/api';
import { SiteFooter } from '../components/SiteFooter';
import { AnnouncementBanner } from '../components/AnnouncementBanner';
import { useDocumentMeta } from '../components/useDocumentMeta';

export default function TakedownPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [infringingLink, setInfringingLink] = useState('');
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');

  useDocumentMeta({
    title: 'Takedown Policy & Request | The Record Base',
    description: 'Submit a copyright or infringement takedown request for content distributed through The Record Base.',
    canonicalPath: '/takedown',
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);
    try {
      await publicAPI.submitTakedownRequest({
        name,
        email,
        infringing_link: infringingLink,
        reason,
      });
      setSuccess('Your takedown request has been submitted. Our team will review it and follow up by email.');
      setName('');
      setEmail('');
      setInfringingLink('');
      setReason('');
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to submit takedown request.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a]">
      <nav className="fixed top-0 left-0 right-0 z-50 glass border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <Link to="/" className="flex items-center gap-2">
              <div className="w-8 h-8 rounded bg-[#0070f3] flex items-center justify-center">
                <Music className="w-5 h-5 text-white" />
              </div>
              <span className="font-unbounded font-bold text-white text-lg">The Record Base</span>
            </Link>
            <Link to="/login">
              <Button variant="ghost" className="text-gray-300 hover:text-white">Login</Button>
            </Link>
          </div>
        </div>
      </nav>

      <AnnouncementBanner />

      <div className="pt-28 pb-20 px-4">
        <div className="max-w-5xl mx-auto grid lg:grid-cols-[1.1fr_0.9fr] gap-10">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
          >
            <div className="flex items-center gap-3 mb-6">
              <div className="w-12 h-12 rounded-2xl bg-red-500/15 flex items-center justify-center">
                <ShieldAlert className="w-6 h-6 text-red-300" />
              </div>
              <div>
                <h1 className="font-unbounded text-3xl text-white">Takedown Policy & Request</h1>
                <p className="text-gray-400 mt-1">Report infringing content or request formal removal review.</p>
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-surface p-6 space-y-4">
              <p className="text-gray-300">
                The Record Base respects copyright ownership and processes valid takedown requests as quickly as possible.
                If you believe content distributed through our platform infringes your rights, submit the form with enough detail
                for our team to investigate.
              </p>
              <p className="text-gray-400 text-sm">
                Please include the specific link to the allegedly infringing content, the basis for your claim, and any supporting
                information that helps us verify ownership. Logged-in artists should use the takedown request option inside their
                Music tab for releases already in their account.
              </p>
              <div className="rounded-xl border border-white/10 bg-surface-elevated p-4">
                <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">Processing Note</p>
                <p className="text-sm text-white">
                  Store-level takedowns can take 2-5 business days after review and submission to distribution partners.
                </p>
              </div>
            </div>
          </motion.div>

          <motion.form
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.05 }}
            onSubmit={handleSubmit}
            className="rounded-2xl border border-white/10 bg-surface p-6 space-y-4"
          >
            <h2 className="font-unbounded text-xl text-white">Submit A Request</h2>

            {success && (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-300">
                {success}
              </div>
            )}
            {error && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
                {error}
              </div>
            )}

            <div>
              <Label className="text-gray-300">Name</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" required />
            </div>
            <div>
              <Label className="text-gray-300">Email</Label>
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" required />
            </div>
            <div>
              <Label className="text-gray-300">Link To Infringing Content</Label>
              <Input value={infringingLink} onChange={(e) => setInfringingLink(e.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" required />
            </div>
            <div>
              <Label className="text-gray-300">Reason</Label>
              <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={6} className="mt-1 bg-surface-elevated border-white/10 text-white resize-none" required />
            </div>

            <Button type="submit" disabled={loading} className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white">
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Sending...
                </>
              ) : (
                'Submit Takedown Request'
              )}
            </Button>
          </motion.form>
        </div>
      </div>

      <SiteFooter />
    </div>
  );
}
