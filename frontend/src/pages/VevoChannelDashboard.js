import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select';
import { paymentsAPI, vevoAPI } from '../lib/api';
import { CheckCircle2, CreditCard, Loader2, Music4, ShieldCheck, Sparkles } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import ManualReviewNotice from '../components/ManualReviewNotice';
import { isManualReviewActive } from '../lib/manualReview';

const statusStyles = {
  draft: 'bg-slate-500/10 text-slate-200 border border-slate-500/30',
  pending: 'bg-amber-500/10 text-amber-200 border border-amber-500/30',
  approved: 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/30',
  rejected: 'bg-red-500/10 text-red-300 border border-red-500/30',
};

export default function VevoChannelDashboard() {
  const { user } = useAuth();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [currentSignup, setCurrentSignup] = useState(null);
  const [artistOptions, setArtistOptions] = useState([]);
  const [hasApprovedChannel, setHasApprovedChannel] = useState(false);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [submitLoading, setSubmitLoading] = useState(false);
  const [paymentVerified, setPaymentVerified] = useState(false);
  const [message, setMessage] = useState(location.state?.successMessage || '');
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    artist_name: '',
    vevo_channel_name: '',
    pr_photo_url: '',
    youtube_oac_link: '',
    label_name: '',
    contact_name: '',
    contact_email: '',
    notes: '',
  });

  const sessionId = searchParams.get('session_id');
  const manualReviewLocked = isManualReviewActive(user);

  const loadCurrentSignup = useCallback(async () => {
    setLoading(true);
    try {
      const [{ data: signupData }, { data: artistData }] = await Promise.all([
        vevoAPI.getCurrentSignup(),
        vevoAPI.getArtistOptions(),
      ]);
      const signup = signupData?.signup || null;
      setArtistOptions(artistData?.items || []);
      setCurrentSignup(signup);
      setHasApprovedChannel(Boolean(signupData?.has_approved_channel));
      if (signup) {
        setPaymentVerified((signup.payment_status || '').toLowerCase() === 'paid');
        setForm((current) => ({
          ...current,
          artist_name: signup.artist_name || current.artist_name,
          vevo_channel_name: signup.vevo_channel_name || current.vevo_channel_name,
          pr_photo_url: signup.pr_photo_url || current.pr_photo_url,
          youtube_oac_link: signup.youtube_oac_link || current.youtube_oac_link,
          label_name: signup.label_name || current.label_name,
          contact_name: signup.contact_name || current.contact_name,
          contact_email: signup.contact_email || current.contact_email,
          notes: signup.notes || current.notes,
        }));
      }
    } catch (err) {
      console.error('Failed to load TRB channel request:', err);
      setError('Unable to load the TRB Managed Channel dashboard right now.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCurrentSignup();
  }, [loadCurrentSignup]);

  useEffect(() => {
    if (!sessionId) return;
    const verifyPayment = async () => {
      try {
        const { data } = await paymentsAPI.checkStatus(sessionId);
        if (data?.payment_status === 'paid' && (data?.purpose || '').toLowerCase() === 'vevo_channel_signup') {
          setPaymentVerified(true);
          setMessage('Payment confirmed. Finish the TRB Managed Channel request below.');
          await loadCurrentSignup();
        }
      } catch (err) {
        console.error('Failed to verify TRB channel payment:', err);
      }
    };
    verifyPayment();
  }, [loadCurrentSignup, sessionId]);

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

  const reviewStatus = (currentSignup?.review_status || 'draft').toLowerCase();
  const paymentStatus = (currentSignup?.payment_status || (paymentVerified ? 'paid' : 'unpaid')).toLowerCase();
  const channelReady = hasApprovedChannel || reviewStatus === 'approved';
  const selectedArtistName = form.artist_name.trim();
  const canSubmitSignup = paymentStatus === 'paid' && artistOptions.some((artist) => artist.name === selectedArtistName);

  const handleCheckout = async () => {
    if (manualReviewLocked) {
      setError('Your account is under review. Channel purchases are locked for now.');
      return;
    }
    setCheckoutLoading(true);
    setError('');
    try {
      const { data } = await paymentsAPI.createVevoChannelSignupCheckout(window.location.origin);
      if (data?.url) {
        window.location.href = data.url;
      }
    } catch (err) {
      console.error('Failed to start TRB channel checkout:', err);
      setError(err.response?.data?.detail || 'Unable to start the TRB channel setup payment right now.');
    } finally {
      setCheckoutLoading(false);
    }
  };

  const handleChange = (field) => (event) => {
    const value = event.target.value;
    setForm((current) => ({ ...current, [field]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    if (manualReviewLocked) {
      setError('Your account is under review. Channel requests are locked for now.');
      return;
    }
    if ((paymentStatus || '').toLowerCase() !== 'paid') {
      setError('Please complete the $30 payment before submitting the channel request.');
      return;
    }
    if (!form.artist_name.trim() || !form.vevo_channel_name.trim()) {
      setError('Artist name and TRB channel name are required.');
      return;
    }
    if (!canSubmitSignup) {
      setError('Choose a TRB Channel-eligible artist from the dropdown before submitting.');
      return;
    }
    if (form.vevo_channel_name.trim().length > 20) {
      setError('The TRB channel name must be 20 characters or fewer.');
      return;
    }

    setSubmitLoading(true);
    try {
      const { data } = await vevoAPI.submitSignup(form);
      setMessage(data?.message || 'TRB Managed Channel request submitted for review.');
      await loadCurrentSignup();
    } catch (err) {
      console.error('Failed to submit TRB channel request:', err);
      setError(err.response?.data?.detail || 'Unable to submit the TRB channel request right now.');
    } finally {
      setSubmitLoading(false);
    }
  };

  const statusLabel = useMemo(() => {
    if (channelReady) return 'Approved';
    if (paymentStatus === 'paid' && reviewStatus === 'pending' && currentSignup?.submitted_at) return 'Pending Review';
    if (paymentStatus === 'paid') return 'Ready for Signup';
    return 'Payment Required';
  }, [channelReady, currentSignup?.submitted_at, paymentStatus, reviewStatus]);

  return (
    <Layout>
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {manualReviewLocked && <ManualReviewNotice user={user} className="mb-6" />}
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
              <p className="text-xs uppercase tracking-[0.24em] text-amber-300">TRB Managed Channel</p>
              <h1 className="mt-2 font-unbounded text-3xl sm:text-4xl font-bold text-white">
                Create a TRB-managed video channel.
              </h1>
              <p className="mt-4 text-sm sm:text-base text-gray-300 leading-7">
                Start the $30 TRB channel setup here. Once checkout is complete, send us the artist details so TRB can create and manage the channel, then grant the artist viewer access after approval.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link to="/videos?tab=vevo">
                <Button variant="outline" className="border-white/10 text-gray-200 hover:bg-white/5">
                  Back to TRB Video Dashboard
                </Button>
              </Link>
            </div>
          </div>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-white/10 bg-surface p-5">
            <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Step 1</p>
            <p className="mt-2 text-xl font-semibold text-white">Pay the setup fee</p>
            <p className="mt-1 text-sm text-gray-400">$30 starts the TRB Managed Channel flow.</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-surface p-5">
            <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Step 2</p>
            <p className="mt-2 text-xl font-semibold text-white">Complete channel request</p>
            <p className="mt-1 text-sm text-gray-400">Artist name, desired TRB channel name, assets, and viewer-access email.</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-surface p-5">
            <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Status</p>
            <p className="mt-2 text-xl font-semibold text-white">{statusLabel}</p>
            <p className="mt-1 text-sm text-gray-400">Admin approval is required before TRB creates and shares the channel.</p>
          </div>
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
          <div className="rounded-2xl border border-white/10 bg-black/20 p-5">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div>
                <p className="text-xs uppercase tracking-[0.18em] text-amber-300">Signup Flow</p>
                <h2 className="text-2xl font-semibold text-white">Create the TRB Managed Channel</h2>
              </div>
              <span className={`px-3 py-1 rounded-full text-xs font-medium ${statusStyles[reviewStatus] || statusStyles.draft}`}>
                {reviewStatus}
              </span>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="w-8 h-8 animate-spin text-amber-300" />
              </div>
            ) : paymentStatus !== 'paid' ? (
              <div className="rounded-xl border border-dashed border-white/10 bg-surface p-8 text-center">
                <CreditCard className="w-10 h-10 mx-auto text-gray-500" />
                <p className="mt-3 text-white font-medium">Start with the $30 checkout</p>
                <p className="mt-1 text-sm text-gray-400">
                  After payment, we’ll unlock the request form here so you can finish the TRB Managed Channel setup.
                </p>
                <Button
                  type="button"
                  onClick={handleCheckout}
                  disabled={manualReviewLocked || checkoutLoading}
                  className="mt-5 bg-amber-500 hover:bg-amber-400 text-black"
                >
                  {checkoutLoading ? 'Starting...' : 'Pay $30 to Continue'}
                </Button>
              </div>
            ) : channelReady ? (
              <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-6 text-sm text-emerald-100">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
                  <div>
                    <p className="font-medium">Your TRB Managed Channel is approved.</p>
                    <p className="mt-1 text-emerald-50/80">
                      TRB can create/manage the channel and grant viewer access to the artist. You can move back to the video dashboard or continue uploading releases.
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link to="/videos?tab=vevo">
                    <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white">
                      Open TRB Video Dashboard
                    </Button>
                  </Link>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="rounded-xl border border-white/10 bg-surface p-4">
                  <p className="text-sm text-gray-200">
                    Payment confirmed. Finish the request below so our team can create the TRB-managed channel and add viewer access.
                  </p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-sm font-medium text-gray-200 mb-1">Artist name</label>
                    <Select value={form.artist_name} onValueChange={(value) => setForm((current) => ({ ...current, artist_name: value }))} disabled={manualReviewLocked || !artistOptions.length}>
                      <SelectTrigger className="bg-surface border-white/10 text-white">
                        <SelectValue placeholder={artistOptions.length ? 'Choose a TRB Channel-eligible artist' : 'No TRB Channel-eligible artists available'} />
                      </SelectTrigger>
                      <SelectContent className="bg-surface border-white/10">
                        {artistOptions.map((artist) => (
                          <SelectItem key={`${artist.source}:${artist.name}`} value={artist.name} className="text-white">
                            {artist.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="mt-1 text-xs text-gray-500">
                      {artistOptions.length
                        ? 'Only artists tied to your TRB channel access appear here.'
                        : 'No TRB Channel-eligible artists are available yet.'}
                    </p>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-200 mb-1">TRB channel name</label>
                    <Input disabled={manualReviewLocked} value={form.vevo_channel_name} onChange={handleChange('vevo_channel_name')} placeholder="ArtistNameTRB" className="bg-surface border-white/10 text-white" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-200 mb-1">PR photo URL</label>
                    <Input disabled={manualReviewLocked} value={form.pr_photo_url} onChange={handleChange('pr_photo_url')} placeholder="https://..." className="bg-surface border-white/10 text-white" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-200 mb-1">YouTube/OAC link</label>
                    <Input disabled={manualReviewLocked} value={form.youtube_oac_link} onChange={handleChange('youtube_oac_link')} placeholder="Existing YouTube or OAC link, if any" className="bg-surface border-white/10 text-white" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-200 mb-1">Label name</label>
                    <Input disabled={manualReviewLocked} value={form.label_name} onChange={handleChange('label_name')} placeholder="The Record Base" className="bg-surface border-white/10 text-white" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-200 mb-1">Contact name</label>
                    <Input disabled={manualReviewLocked} value={form.contact_name} onChange={handleChange('contact_name')} placeholder="Primary contact" className="bg-surface border-white/10 text-white" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-200 mb-1">Contact email</label>
                    <Input disabled={manualReviewLocked} value={form.contact_email} onChange={handleChange('contact_email')} placeholder="name@example.com" className="bg-surface border-white/10 text-white" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-200 mb-1">Notes</label>
                    <Input disabled={manualReviewLocked} value={form.notes} onChange={handleChange('notes')} placeholder="Anything we should know?" className="bg-surface border-white/10 text-white" />
                  </div>
                </div>
                <Button
                  type="submit"
                  disabled={manualReviewLocked || submitLoading}
                  className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white"
                >
                  {submitLoading ? 'Submitting...' : 'Submit TRB Channel Request'}
                </Button>
              </form>
            )}
          </div>

          <div className="rounded-2xl border border-white/10 bg-black/20 p-5">
            <p className="text-xs uppercase tracking-[0.18em] text-amber-300">Checklist</p>
            <h3 className="mt-2 text-2xl font-semibold text-white">What happens next</h3>
            <div className="mt-5 space-y-4">
              <div className="rounded-xl border border-white/10 bg-surface p-4">
                <div className="flex items-center gap-3">
                  <div className="h-9 w-9 rounded-full bg-amber-500/15 flex items-center justify-center">
                    <Sparkles className="h-4 w-4 text-amber-300" />
                  </div>
                  <div>
                    <p className="text-white font-medium">Payment first</p>
                    <p className="text-sm text-gray-400">The $30 checkout starts the TRB Managed Channel process.</p>
                  </div>
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-surface p-4">
                <div className="flex items-center gap-3">
                  <div className="h-9 w-9 rounded-full bg-[#0070f3]/15 flex items-center justify-center">
                    <Music4 className="h-4 w-4 text-[#66a8ff]" />
                  </div>
                  <div>
                    <p className="text-white font-medium">Channel details</p>
                    <p className="text-sm text-gray-400">Fill in the TRB channel name, assets, YouTube reference, and viewer-access contact after checkout.</p>
                  </div>
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-surface p-4">
                <div className="flex items-center gap-3">
                  <div className="h-9 w-9 rounded-full bg-emerald-500/15 flex items-center justify-center">
                    <ShieldCheck className="h-4 w-4 text-emerald-300" />
                  </div>
                  <div>
                    <p className="text-white font-medium">Admin review</p>
                    <p className="text-sm text-gray-400">Your TRB Managed Channel request goes into the admin queue for approval, rejection, or pending status.</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}
