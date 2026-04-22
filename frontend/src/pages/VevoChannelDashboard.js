import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { paymentsAPI, releasesAPI } from '../lib/api';
import { Button } from '../components/ui/button';
import { Loader2, Video } from 'lucide-react';
import { motion } from 'framer-motion';

const reviewBadgeClass = {
  pending: 'bg-amber-500/10 text-amber-200 border border-amber-500/30',
  approved: 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/30',
  rejected: 'bg-red-500/10 text-red-300 border border-red-500/30',
};

export default function VevoChannelDashboard() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [releases, setReleases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [checkoutLoadingId, setCheckoutLoadingId] = useState('');
  const [message, setMessage] = useState(location.state?.successMessage || '');
  const [error, setError] = useState('');

  const releaseId = searchParams.get('releaseId');

  const loadReleases = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await releasesAPI.getAll(undefined, true);
      setReleases((data || []).filter((release) => (release.distribution_mode || '').toLowerCase() === 'video' && (release.vevo_channel_action || '').toLowerCase() === 'create'));
    } catch (err) {
      console.error('Failed to load VEVO channel dashboard:', err);
      setError('Unable to load VEVO channel requests right now.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReleases();
  }, [loadReleases]);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(''), 5000);
    return () => window.clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    if (!error) return;
    const timer = window.setTimeout(() => setError(''), 5000);
    return () => window.clearTimeout(timer);
  }, [error]);

  const items = useMemo(() => {
    return [...releases].sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
  }, [releases]);

  const startCheckout = async (release) => {
    if (!release?.id) return;
    setCheckoutLoadingId(release.id);
    setError('');
    try {
      const { data } = await paymentsAPI.createVevoChannelCheckout(window.location.origin, release.id);
      if (data?.url) {
        window.location.href = data.url;
      }
    } catch (err) {
      console.error('Failed to start VEVO channel checkout:', err);
      setError(err.response?.data?.detail || 'Unable to start VEVO channel checkout right now.');
    } finally {
      setCheckoutLoadingId('');
    }
  };

  const focusRelease = items.find((release) => release.id === releaseId);

  return (
    <Layout>
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {message && (
          <div className="mb-6 rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-100">
            {message}
          </div>
        )}
        {error && (
          <div className="mb-6 rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-100">
            {error}
          </div>
        )}

        <div className="rounded-3xl border border-amber-500/20 bg-[radial-gradient(circle_at_top_left,rgba(245,158,11,0.18),rgba(10,10,10,0.97)_56%)] p-6 sm:p-8">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
            <div className="max-w-3xl">
              <p className="text-xs uppercase tracking-[0.24em] text-amber-300">VEVO Channel Creation</p>
              <h1 className="mt-2 font-unbounded text-3xl sm:text-4xl font-bold text-white">
                Create a VEVO channel, then pay the setup fee.
              </h1>
              <p className="mt-4 text-sm sm:text-base text-gray-300 leading-7">
                This is the dedicated VEVO channel dashboard. Use it to review channel requests, confirm the release that needs a new channel, and start the $100 checkout from here.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => navigate('/videos?tab=vevo')}
                className="border-white/10 text-gray-200 hover:bg-white/5"
              >
                Back to VEVO Dashboard
              </Button>
            </div>
          </div>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-white/10 bg-surface p-5">
            <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Requests</p>
            <p className="mt-2 text-3xl font-semibold text-white">{items.length}</p>
            <p className="mt-1 text-sm text-gray-400">Video releases requesting a new VEVO channel.</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-surface p-5">
            <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Ready to pay</p>
            <p className="mt-2 text-3xl font-semibold text-white">
              {items.filter((release) => (release.vevo_channel_review_status || '').toLowerCase() === 'approved' && (release.vevo_channel_payment_status || '').toLowerCase() !== 'paid').length}
            </p>
            <p className="mt-1 text-sm text-gray-400">Approved requests waiting on the $100 checkout.</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-surface p-5">
            <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Pending review</p>
            <p className="mt-2 text-3xl font-semibold text-white">
              {items.filter((release) => (release.vevo_channel_review_status || 'pending').toLowerCase() === 'pending').length}
            </p>
            <p className="mt-1 text-sm text-gray-400">Waiting for the admin VEVO review queue.</p>
          </div>
        </div>

        <div className="mt-6 rounded-2xl border border-white/10 bg-black/20 p-5">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <p className="text-xs uppercase tracking-[0.18em] text-amber-300">Creation Queue</p>
              <h2 className="text-2xl font-semibold text-white">Choose a request to create</h2>
            </div>
            <span className="text-xs text-gray-500">{items.length} item{items.length === 1 ? '' : 's'}</span>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="w-8 h-8 animate-spin text-amber-300" />
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/10 bg-surface p-8 text-center">
              <Video className="w-10 h-10 mx-auto text-gray-500" />
              <p className="mt-3 text-white font-medium">No VEVO channel requests yet</p>
              <p className="mt-1 text-sm text-gray-400">
                Create a video release first, then come back here to set up the channel and pay the fee.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((release) => {
                const reviewStatus = (release.vevo_channel_review_status || 'pending').toLowerCase();
                const needsPayment = reviewStatus === 'approved' && (release.vevo_channel_payment_status || '').toLowerCase() !== 'paid';
                return (
                  <motion.div
                    key={release.id}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`rounded-2xl border bg-surface p-5 ${focusRelease?.id === release.id ? 'border-amber-400/40' : 'border-white/10'}`}
                  >
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-lg font-semibold text-white">{release.title}</h3>
                          <span className={`px-3 py-1 rounded-full text-xs font-medium ${reviewBadgeClass[reviewStatus] || reviewBadgeClass.pending}`}>
                            {reviewStatus}
                          </span>
                        </div>
                        <p className="mt-1 text-sm text-gray-400">{release.primary_artists?.join(', ') || 'Unknown artist'}</p>
                        <p className="mt-2 text-sm text-gray-300">
                          {reviewStatus === 'approved'
                            ? needsPayment
                              ? 'Admin approved this request. Pay the $100 setup fee to create the VEVO channel.'
                              : 'This VEVO channel has already been paid for.'
                            : reviewStatus === 'rejected'
                              ? 'This request was rejected by admin. Update the request and try again.'
                              : 'This request is waiting on admin review before payment can begin.'}
                        </p>
                        {release.vevo_channel_reference && (
                          <p className="mt-2 text-xs text-gray-500 break-all">
                            Channel ref: {release.vevo_channel_reference}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-col items-start lg:items-end gap-2">
                        {reviewStatus === 'approved' && needsPayment ? (
                          <Button
                            onClick={() => startCheckout(release)}
                            disabled={checkoutLoadingId === release.id}
                            className="bg-amber-500 hover:bg-amber-400 text-black"
                          >
                            {checkoutLoadingId === release.id ? 'Starting...' : 'Pay $100 & Create'}
                          </Button>
                        ) : reviewStatus === 'approved' ? (
                          <Button
                            onClick={() => navigate(`/music?type=video&tab=vevo&releaseId=${encodeURIComponent(release.id)}`)}
                            className="bg-[#0070f3] hover:bg-[#328bf6] text-white"
                          >
                            Open VEVO Dashboard
                          </Button>
                        ) : (
                          <Button
                            onClick={() => navigate('/videos?tab=vevo')}
                            variant="outline"
                            className="border-white/10 text-gray-200 hover:bg-white/5"
                          >
                            Back to VEVO Dashboard
                          </Button>
                        )}
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
}
