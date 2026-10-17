import { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { SOCIAL_PRODUCT_NAME } from '../components/SocialBrand';
import { Music, CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { motion } from 'framer-motion';
import { paymentsAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { formatPlanName } from '../lib/entitlements';

export default function PaymentSuccess() {
  const [searchParams] = useSearchParams();
  const sessionId = searchParams.get('session_id');
  const [status, setStatus] = useState('polling');
  const [attempts, setAttempts] = useState(0);
  const [plan, setPlan] = useState('label');
  const [releaseId, setReleaseId] = useState('');
  const [distributionMode, setDistributionMode] = useState('music');
  const [flow, setFlow] = useState('');
  const [selectedAddons, setSelectedAddons] = useState([]);
  const [releaseSubmissionStatus, setReleaseSubmissionStatus] = useState('');
  const navigate = useNavigate();
  const { refreshUser } = useAuth();
  const rawSignupNextPath = searchParams.get('next') || '/onboarding/plan';
  const signupNextPath = rawSignupNextPath.startsWith('/') && !rawSignupNextPath.startsWith('//')
    ? rawSignupNextPath
    : '/onboarding/plan';

  useEffect(() => {
    if (!sessionId) { setStatus('error'); return; }
    const requestedFlow = searchParams.get('flow') || '';
    setFlow(requestedFlow === 'basewire_basic' ? 'trb_today_basic' : requestedFlow);

    const poll = async () => {
      try {
        const { data } = await paymentsAPI.checkStatus(sessionId);
        const currentFlow = searchParams.get('flow') || '';
        const isCustomerCase = data.purpose === 'customer_case_fee';
        if (isCustomerCase) setFlow('customer_case_fee');
        const caseFulfilled = !isCustomerCase || data.fulfillment_status === 'processed';
        const isSignupCardCheck = currentFlow === 'signup_card_check' || data.purpose === 'signup_card_check';
        const isReleaseAddons = currentFlow === 'release_addons' || data.purpose === 'release_addons';
        const isTrbTodayBasic = currentFlow === 'trb_today_basic'
          || currentFlow === 'basewire_basic'
          || (data.purpose === 'verification_subscription' && data.plan === 'basic');
        const releaseAddonsFulfilled = !isReleaseAddons || data.fulfillment_status === 'processed';
        const signupCardCheckVerified = isSignupCardCheck && (data.card_check_status === 'verified' || data.payment_status === 'verified' || data.status === 'complete');
        if ((data.payment_status === 'paid' && releaseAddonsFulfilled && caseFulfilled) || signupCardCheckVerified) {
          setPlan(data.plan || 'label');
          setReleaseId(data.release_id || '');
          setDistributionMode(data.distribution_mode || 'music');
          setSelectedAddons(Array.isArray(data.selected_addons) ? data.selected_addons : []);
          setReleaseSubmissionStatus(data.release_submission_status || '');
          await refreshUser();
          setStatus('success');
          if (isCustomerCase) {
            setTimeout(() => navigate('/billing', { replace: true }), 2500);
            return;
          }
          if (isSignupCardCheck) {
            setTimeout(() => {
              navigate(signupNextPath, {
                replace: true,
                state: {
                  successMessage: 'Card check complete. No charge was created.',
                },
              });
            }, 1200);
            return;
          }
          if (isTrbTodayBasic) {
            setTimeout(() => {
              navigate('/social/verification?membership=active', {
                replace: true,
                state: {
                  successMessage: `${SOCIAL_PRODUCT_NAME} Basic is active.`,
                },
              });
            }, 1200);
            return;
          }
          if ((searchParams.get('flow') || '') === 'artist_site' || data.purpose === 'artist_site_purchase') {
            setTimeout(() => {
              navigate('/artist-site', {
                replace: true,
                state: {
                  successMessage: 'Artist website payment complete. Your public site is unlocked.',
                },
              });
            }, 1200);
            return;
          }
          if ((searchParams.get('flow') || '') === 'video' && data.release_id) {
            setTimeout(() => {
                navigate(`/upload?mode=video&releaseId=${encodeURIComponent(data.release_id)}`, {
                  replace: true,
                  state: {
                    successMessage: 'Video payment complete. Your upload is unlocked and ready for the final file attachment.',
                  },
                });
            }, 1200);
          } else if ((searchParams.get('flow') || '') === 'vevo_channel_signup' || (searchParams.get('flow') || '') === 'vevo_channel') {
            setTimeout(() => {
              navigate(`/videos/channel/create?session_id=${encodeURIComponent(sessionId || '')}`, {
                replace: true,
                state: {
                  successMessage: 'TRB Managed Channel setup payment is complete. Finish the request form below.',
                },
              });
            }, 1200);
            return;
          }
          if ((searchParams.get('flow') || '') === 'priority_release' || data.purpose === 'priority_release') {
            setTimeout(() => {
              navigate(data.distribution_mode === 'video' ? '/videos' : '/music', {
                replace: true,
                state: {
                  successMessage: 'Priority release payment complete. Your submission is now flagged urgent and awaiting review.',
                },
              });
            }, 1200);
          } else if ((searchParams.get('flow') || '') === 'release_addons' || data.purpose === 'release_addons') {
            const coverLicensePaid = Array.isArray(data.selected_addons) && data.selected_addons.includes('cover_song_license');
            setTimeout(() => {
              navigate(data.distribution_mode === 'video' ? '/videos' : '/music', {
                replace: true,
                state: {
                  successMessage: coverLicensePaid
                    ? 'Cover song licensing paid. The release moved back into review and the licensing team was alerted to start filing.'
                    : 'Release add-on payment complete.',
                },
              });
            }, 1200);
          }
          return;
        }
        if (data.status === 'expired') {
          setStatus('expired');
          return;
        }
        if (attempts < 5) {
          setTimeout(() => setAttempts(a => a + 1), 2000);
        } else {
          setStatus('timeout');
        }
      } catch {
        setStatus('error');
      }
    };

    poll();
  }, [sessionId, attempts, refreshUser, navigate, searchParams, signupNextPath]);

  return (
    <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center px-4">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md text-center"
      >
        <Link to="/" className="inline-flex items-center gap-2 mb-10" data-testid="payment-logo">
          <div className="w-10 h-10 rounded bg-[#0070f3] flex items-center justify-center">
            <Music className="w-6 h-6 text-white" />
          </div>
          <span className="font-unbounded font-bold text-white text-xl">The Record Base</span>
        </Link>

        {status === 'polling' && (
          <div data-testid="payment-polling">
            <Loader2 className="w-16 h-16 text-[#0070f3] animate-spin mx-auto mb-6" />
            <h1 className="font-unbounded text-2xl font-bold text-white mb-2">Processing Payment</h1>
            <p className="text-gray-400">Confirming your payment with Stripe...</p>
          </div>
        )}

        {status === 'success' && (
          <div data-testid="payment-success">
            <div className="w-20 h-20 rounded-full bg-emerald-500/20 flex items-center justify-center mx-auto mb-6">
              <CheckCircle2 className="w-10 h-10 text-emerald-400" />
            </div>
            {flow === 'customer_case_fee' ? (
              <>
                <h1 className="font-unbounded text-2xl font-bold text-white mb-2">Case Payment Complete</h1>
                <p className="text-gray-400 mb-8">
                  Your payment is confirmed and the case is closed. Returning to your Billing Center.
                </p>
                <Link to="/billing">
                  <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white px-8" data-testid="payment-go-billing">
                    Return to Billing
                  </Button>
                </Link>
              </>
            ) : flow === 'trb_today_basic' ? (
              <>
                <h1 className="font-unbounded text-2xl font-bold text-white mb-2">{SOCIAL_PRODUCT_NAME} Basic Is Active</h1>
                <p className="text-gray-400 mb-8">
                  Your membership is confirmed. We’re sending you back to your {SOCIAL_PRODUCT_NAME} membership center.
                </p>
                <Link to="/social/verification?membership=active">
                  <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white px-8" data-testid="payment-go-trb-today">
                    Open Membership Center
                  </Button>
                </Link>
              </>
            ) : flow === 'video' ? (
              <>
                <h1 className="font-unbounded text-2xl font-bold text-white mb-2">Video Payment Complete</h1>
                <p className="text-gray-400 mb-8">
                  Your $40 video checkout for this upload is confirmed. We’re sending you back to the upload flow so you can attach the video file and finish the release.
                </p>
                <Link
                  to={releaseId ? `/upload?mode=video&releaseId=${encodeURIComponent(releaseId)}` : '/upload?mode=video'}
                  state={{
                    successMessage: 'Video payment complete. Your upload is unlocked and ready for the final file attachment.',
                  }}
                >
                  <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white px-8" data-testid="payment-go-upload">
                    Continue to Video Upload
                  </Button>
                </Link>
              </>
            ) : flow === 'vevo_channel_signup' || flow === 'vevo_channel' ? (
              <>
                <h1 className="font-unbounded text-2xl font-bold text-white mb-2">TRB Channel Payment Complete</h1>
                <p className="text-gray-400 mb-8">
                  Your $30 TRB Managed Channel setup checkout is confirmed. We’re sending you back to the channel dashboard so you can finish the request.
                </p>
                <Link
                  to={sessionId ? `/videos/channel/create?session_id=${encodeURIComponent(sessionId)}` : '/videos/channel/create'}
                  state={{
                    successMessage: 'TRB Managed Channel setup payment complete.',
                  }}
                >
                  <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white px-8" data-testid="payment-go-vevo-dashboard">
                    Open TRB Channel Dashboard
                  </Button>
                </Link>
              </>
            ) : flow === 'artist_site' ? (
              <>
                <h1 className="font-unbounded text-2xl font-bold text-white mb-2">Artist Website Unlocked</h1>
                <p className="text-gray-400 mb-8">
                  Your one-time $1 artist website purchase is confirmed. We’re sending you back to the artist site dashboard so you can finish publishing your page.
                </p>
                <Link
                  to="/artist-site"
                  state={{
                    successMessage: 'Artist website payment complete.',
                  }}
                >
                  <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white px-8" data-testid="payment-go-artist-site">
                    Open Artist Site
                  </Button>
                </Link>
              </>
            ) : flow === 'signup_card_check' ? (
              <>
                <h1 className="font-unbounded text-2xl font-bold text-white mb-2">Card Check Complete</h1>
                <p className="text-gray-400 mb-8">
                  Your card was verified without a charge. We’re sending you into onboarding now.
                </p>
                <Link
                  to={signupNextPath}
                  state={{
                    successMessage: 'Card check complete. No charge was created.',
                  }}
                >
                  <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white px-8" data-testid="payment-go-onboarding">
                    Continue
                  </Button>
                </Link>
              </>
            ) : flow === 'priority_release' ? (
              <>
                <h1 className="font-unbounded text-2xl font-bold text-white mb-2">Priority Release Activated</h1>
                <p className="text-gray-400 mb-8">
                  Your $1 priority add-on is confirmed. We marked the release urgent and sent the approval alert to Jaxon.
                </p>
                <Link
                  to={distributionMode === 'video' ? '/videos' : '/music'}
                  state={{
                    successMessage: 'Priority release payment complete.',
                  }}
                >
                  <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white px-8" data-testid="payment-go-priority-queue">
                    Open Queue
                  </Button>
                </Link>
              </>
            ) : flow === 'release_addons' ? (
              <>
                <h1 className="font-unbounded text-2xl font-bold text-white mb-2">
                  {selectedAddons.includes('cover_song_license') ? 'Cover Song Licensing Paid' : 'Release Add-ons Activated'}
                </h1>
                <p className="text-gray-400 mb-8">
                  {selectedAddons.includes('cover_song_license')
                    ? `Payment is confirmed. ${releaseSubmissionStatus === 'owner_review' ? 'The release is waiting for owner review.' : 'The release is now in the admin review queue.'} The licensing team was alerted to start filing the mechanical license.`
                    : 'Your release add-on checkout is confirmed. We saved the selected extras to this submission and sent any required priority alerts.'}
                </p>
                <Link
                  to={distributionMode === 'video' ? '/videos' : '/music'}
                  state={{
                    successMessage: selectedAddons.includes('cover_song_license')
                      ? 'Cover song licensing paid. The release moved back into review and the licensing team was alerted.'
                      : 'Release add-on payment complete.',
                  }}
                >
                  <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white px-8" data-testid="payment-go-release-addons">
                    {selectedAddons.includes('cover_song_license') ? 'Open Release Queue' : 'Return to Releases'}
                  </Button>
                </Link>
              </>
            ) : (
              <>
                <h1 className="font-unbounded text-2xl font-bold text-white mb-2">Welcome to {formatPlanName(plan)} Plan</h1>
                <p className="text-gray-400 mb-8">
                  {plan === 'musician'
                    ? 'Your account has been upgraded. You now have all-store distribution and 100% royalties for one artist.'
                    : plan === 'musician_pro'
                    ? 'Your account has been upgraded. You now have five artist profiles, custom label branding, all-store distribution, and 100% royalties.'
                    : plan === 'api_portal'
                    ? 'Your account has been upgraded. You now have API keys, ingestion rails, one primary label node, and five artist profiles.'
                    : plan === 'label'
                    ? 'Your account has been upgraded. You now have unlimited roster artists, custom branding, team tools, and 100% royalties.'
                    : 'Your account has been upgraded. Your new plan access is active.'}
                </p>
                <Link to="/dashboard">
                  <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white px-8" data-testid="payment-go-dashboard">
                    Go to Dashboard
                  </Button>
                </Link>
              </>
            )}
          </div>
        )}

        {(status === 'error' || status === 'expired' || status === 'timeout') && (
          <div data-testid="payment-error">
            <div className="w-20 h-20 rounded-full bg-red-500/20 flex items-center justify-center mx-auto mb-6">
              <XCircle className="w-10 h-10 text-red-400" />
            </div>
            <h1 className="font-unbounded text-2xl font-bold text-white mb-2">
              {status === 'expired' ? 'Session Expired' : 'Payment Issue'}
            </h1>
            <p className="text-gray-400 mb-8">
              {status === 'expired'
                ? 'Your checkout session has expired. Please try again.'
                : 'We could not confirm your payment. If you were charged, please contact support.'}
            </p>
            <Link to={flow === 'customer_case_fee' ? '/billing' : flow === 'trb_today_basic' ? '/social/verification' : '/pricing'}>
              <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white px-8">
                {flow === 'customer_case_fee' ? 'Back to Billing' : flow === 'trb_today_basic' ? `Back to ${SOCIAL_PRODUCT_NAME}` : 'Back to Pricing'}
              </Button>
            </Link>
          </div>
        )}
      </motion.div>
    </div>
  );
}
