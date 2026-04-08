import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CheckCircle2, FileText, Loader2, Music, ShieldAlert } from 'lucide-react';
import { Layout } from '../components/Layout';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import { releasesAPI } from '../lib/api';

export default function VerificationPortal() {
  const { releaseId } = useParams();
  const [release, setRelease] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [evidenceLink, setEvidenceLink] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const loadVerificationRequest = async () => {
      setLoading(true);
      setError('');
      try {
        const { data } = await releasesAPI.getVerificationRequest(releaseId);
        setRelease(data);
        setMessage(
          `Hello The Record Base team,\n\nFor "${data.title}", here is the verification information you requested:\n\n- `
        );
      } catch (err) {
        setError(err.response?.data?.detail || 'Unable to load verification request.');
      } finally {
        setLoading(false);
      }
    };

    loadVerificationRequest();
  }, [releaseId]);

  const statusLabel = useMemo(() => {
    if (release?.verification_status === 'responded') return 'Response received';
    if (release?.verification_status === 'verified') return 'Verified';
    return 'Verification requested';
  }, [release?.verification_status]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!message.trim()) {
      setError('Please include your verification details.');
      return;
    }

    setSubmitting(true);
    setError('');
    setSuccess('');
    try {
      await releasesAPI.submitVerificationResponse(releaseId, {
        message: message.trim(),
        evidence_link: evidenceLink.trim() || null,
      });
      setSuccess('Verification details submitted. Our team will review them and follow up by email.');
      setRelease((current) => current ? { ...current, verification_status: 'responded' } : current);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to submit verification details.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Layout>
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {loading ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="w-8 h-8 animate-spin text-[#0070f3]" />
          </div>
        ) : error && !release ? (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-5 text-red-300">
            {error}
          </div>
        ) : (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
            className="rounded-2xl border border-white/10 bg-surface p-6 sm:p-8"
          >
            <div className="flex items-start gap-4 mb-8">
              <div className="w-14 h-14 rounded-2xl bg-[#0070f3]/15 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-7 h-7 text-[#0070f3]" />
              </div>
              <div>
                <h1 className="font-unbounded text-2xl text-white">Verification Portal</h1>
                <p className="text-gray-400 mt-1">
                  Send the proof or supporting details we need to review your release.
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 mb-8">
              <div className="rounded-xl border border-white/10 bg-surface-elevated p-4">
                <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">Release</p>
                <p className="text-white flex items-center gap-2">
                  <Music className="w-4 h-4 text-[#0070f3]" />
                  {release?.title}
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-surface-elevated p-4">
                <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">Status</p>
                <p className="text-white flex items-center gap-2">
                  <FileText className="w-4 h-4 text-amber-300" />
                  {statusLabel}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-surface-elevated p-5 mb-8">
              <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">Review Note</p>
              <p className="text-white whitespace-pre-wrap">{release?.verification_notes || release?.moderation_reason}</p>
            </div>

            {success && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-emerald-300 mb-6 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" />
                {success}
              </div>
            )}

            {error && release && (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-red-300 mb-6">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <Label htmlFor="evidence-link" className="text-gray-300">Evidence Link</Label>
                <Input
                  id="evidence-link"
                  value={evidenceLink}
                  onChange={(e) => setEvidenceLink(e.target.value)}
                  placeholder="Optional link to supporting proof"
                  className="mt-1 bg-surface-elevated border-white/10 text-white"
                />
              </div>

              <div>
                <Label htmlFor="verification-message" className="text-gray-300">Verification Details</Label>
                <Textarea
                  id="verification-message"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  rows={8}
                  className="mt-1 bg-surface-elevated border-white/10 text-white resize-none"
                  placeholder="Explain ownership, provide links, or add any other verification details..."
                />
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <Button
                  type="submit"
                  disabled={submitting}
                  className="bg-[#0070f3] hover:bg-[#328bf6] text-white"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Submitting...
                    </>
                  ) : (
                    'Submit Verification'
                  )}
                </Button>
                <Link to="/music">
                  <Button variant="outline" className="border-white/10 text-white hover:bg-white/5">
                    Back to Music
                  </Button>
                </Link>
              </div>
            </form>
          </motion.div>
        )}
      </div>
    </Layout>
  );
}
