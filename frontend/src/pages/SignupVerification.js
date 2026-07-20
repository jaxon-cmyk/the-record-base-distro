import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Music, ShieldCheck, AlertTriangle, ExternalLink, Mail } from 'lucide-react';
import { Button } from '../components/ui/button';
import { useAuth } from '../contexts/AuthContext';
import { authAPI, paymentsAPI, signupKycAPI } from '../lib/api';

const SIGNUP_POST_KYC_NEXT_PATH_KEY = 'trb_signup_post_kyc_next_path';
const SIGNUP_KYC_ATTEMPT_KEY = 'trb_signup_kyc_attempt';
const SUPPORT_EMAIL = 'support@therecordbase.zohodesk.com';

function readNextPath() {
  try {
    return window.sessionStorage.getItem(SIGNUP_POST_KYC_NEXT_PATH_KEY) || '/onboarding/plan';
  } catch {
    return '/onboarding/plan';
  }
}

function hasStoredNextPath() {
  try {
    return Boolean(window.sessionStorage.getItem(SIGNUP_POST_KYC_NEXT_PATH_KEY));
  } catch {
    return false;
  }
}

function readAttempt() {
  try {
    const parsed = JSON.parse(window.sessionStorage.getItem(SIGNUP_KYC_ATTEMPT_KEY) || '{}');
    if (!parsed?.attempt_id || !parsed?.attempt_token) return null;
    return {
      attempt_id: parsed.attempt_id,
      attempt_token: parsed.attempt_token,
      session_url: parsed.session_url || '',
    };
  } catch {
    return null;
  }
}

export default function SignupVerification() {
  const { user, refreshUser, logout } = useAuth();
  const [attempt] = useState(() => readAttempt());
  const [status, setStatus] = useState(user?.signup_kyc?.status || user?.signup_kyc_status || 'pending');
  const [sessionUrl, setSessionUrl] = useState(attempt?.session_url || user?.signup_kyc?.session_url || '');
  const [loading, setLoading] = useState(true);
  const [continuing, setContinuing] = useState(false);
  const [error, setError] = useState('');
  const nextPath = useMemo(() => readNextPath(), []);

  const continueAfterApproval = useCallback(async () => {
    setContinuing(true);
    setError('');
    try {
      if (attempt) {
        await authAPI.completeRegisterAgeCheck(attempt);
        await refreshUser();
        const { data } = await paymentsAPI.createSignupCardCheckCheckout(window.location.origin, nextPath);
        if (!data?.url) throw new Error('Card check did not return a redirect URL.');
        try {
          window.sessionStorage.removeItem(SIGNUP_POST_KYC_NEXT_PATH_KEY);
          window.sessionStorage.removeItem(SIGNUP_KYC_ATTEMPT_KEY);
        } catch {
          // Non-critical.
        }
        window.location.href = data.url;
        return;
      }
      await refreshUser();
      if (hasStoredNextPath()) {
        const { data } = await paymentsAPI.createSignupCardCheckCheckout(window.location.origin, nextPath);
        if (!data?.url) throw new Error('Card check did not return a redirect URL.');
        try {
          window.sessionStorage.removeItem(SIGNUP_POST_KYC_NEXT_PATH_KEY);
        } catch {
          // Non-critical.
        }
        window.location.href = data.url;
        return;
      }
      window.location.replace(user?.onboarding_complete ? '/dashboard' : '/onboarding/plan');
    } catch (err) {
      setError(err.response?.data?.detail || err.message || 'Unable to continue right now.');
      setContinuing(false);
    }
  }, [attempt, nextPath, refreshUser, user?.onboarding_complete]);

  const loadStatus = useCallback(async () => {
    try {
      const { data } = attempt
        ? await authAPI.registerAgeCheckStatus(attempt)
        : await signupKycAPI.status();
      const next = data?.signup_kyc || {};
      setStatus(next.status || 'pending');
      setSessionUrl(next.session_url || '');
      if (next.status === 'approved') {
        await continueAfterApproval();
      } else if (!next.required && !hasStoredNextPath()) {
        window.location.replace(user?.onboarding_complete ? '/dashboard' : '/onboarding/plan');
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Verification status is unavailable right now.');
    } finally {
      setLoading(false);
    }
  }, [attempt, continueAfterApproval, user?.onboarding_complete]);

  useEffect(() => {
    loadStatus();
    const timer = window.setInterval(loadStatus, 5000);
    return () => window.clearInterval(timer);
  }, [loadStatus]);

  const startOrContinue = async () => {
    setError('');
    if (attempt) {
      if (sessionUrl) {
        window.location.href = sessionUrl;
        return;
      }
      setError('Verification link is unavailable. Please start signup again.');
      return;
    }
    try {
      const { data } = await signupKycAPI.start();
      const url = data?.url || data?.signup_kyc?.session_url || sessionUrl;
      if (!url) throw new Error('Verification link is unavailable.');
      window.location.href = url;
    } catch (err) {
      setError(err.response?.data?.detail || err.message || 'Unable to open verification.');
    }
  };

  const expired = status === 'expired';
  const declined = ['declined', 'abandoned'].includes(status);
  const inReview = ['in_review', 'review', 'pending_review', 'manual_review'].includes(status);
  const missingAttempt = !attempt && !user;
  const supportSubject = encodeURIComponent('Age verification help');
  const supportBody = encodeURIComponent('Hi The Record Base Support,\n\nI need help with age verification for my account/signup.\n\nEmail used for signup:\n\nWhat happened:\n');
  const supportHref = `mailto:${SUPPORT_EMAIL}?subject=${supportSubject}&body=${supportBody}`;

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white">
      <div className="mx-auto flex min-h-screen w-full max-w-lg flex-col justify-center px-6 py-10">
        <Link to="/" className="mb-8 flex items-center gap-2">
          <div className="flex h-10 w-10 items-center justify-center rounded bg-[#0070f3]">
            <Music className="h-6 w-6 text-white" />
          </div>
          <span className="font-unbounded text-xl font-bold">The Record Base</span>
        </Link>

        <div className="rounded-lg border border-white/10 bg-[#111] p-6 shadow-2xl">
          <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-md bg-[#0070f3]/15 text-[#66a8ff]">
            {declined ? <AlertTriangle className="h-6 w-6" /> : <ShieldCheck className="h-6 w-6" />}
          </div>
          <h1 className="font-unbounded text-2xl font-bold">
            {expired ? 'Verification expired — access restored' : declined ? 'Verification needs attention' : inReview ? 'Verification under review' : 'Complete age verification'}
          </h1>
          <p className="mt-3 text-sm leading-6 text-gray-400">
            {expired
              ? 'This verification session expired, but it does not block your account. You can continue into The Record Base.'
              : inReview
              ? 'Your age check is being reviewed. You cannot access the portal until the review is approved.'
              : 'The Record Base is available to artists 13 and older. Complete this quick check to finish creating your account.'}
          </p>

          {missingAttempt && (
            <div className="mt-4 rounded-md border border-yellow-500/40 bg-yellow-500/10 p-3 text-sm text-yellow-100">
              This browser does not have an active signup verification. Start signup again to create a fresh verification link, or contact support if you need a manual path.
            </div>
          )}

          {!missingAttempt && !expired && (
            <div className="mt-4 rounded-md border border-white/10 bg-black/20 p-3 text-sm text-gray-300">
              If you cannot complete the age check, contact support. The team can review your case and help with an alternate path.
            </div>
          )}

          {!missingAttempt && !inReview && !declined && !expired && (
            <div className="mt-4 rounded-md border border-[#66a8ff]/30 bg-[#0070f3]/10 p-3 text-sm leading-6 text-blue-100">
              If you are a teenager, or a younger person helping a parent or guardian confirm eligibility, please talk with a parent or legal guardian before participating in the age check. A parent or legal guardian may complete the check with you or for you where appropriate. Users under 13 may not create an account.
            </div>
          )}

          <div className="mt-6 rounded-md border border-white/10 bg-black/30 px-4 py-3">
            <p className="text-xs uppercase tracking-wide text-gray-500">Status</p>
            <p className="mt-1 text-sm font-medium capitalize text-white">{String(status || 'pending').replace(/_/g, ' ')}</p>
          </div>

          {error && (
            <div className="mt-4 rounded-md border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">
              {error}
            </div>
          )}

          <div className="mt-6 flex flex-col gap-3">
            {status === 'approved' || expired ? (
              <Button onClick={continueAfterApproval} disabled={continuing} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                {continuing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Continue
              </Button>
            ) : inReview ? (
              <Button disabled className="bg-white/10 text-gray-300 hover:bg-white/10">
                Under review
              </Button>
            ) : (
              <Button onClick={missingAttempt ? () => window.location.assign('/signup') : startOrContinue} disabled={continuing} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ExternalLink className="mr-2 h-4 w-4" />}
                {missingAttempt ? 'Return to signup' : sessionUrl ? 'Continue verification' : 'Start verification'}
              </Button>
            )}
            <Button type="button" variant="outline" onClick={logout} className="border-white/10 bg-transparent text-white hover:bg-white/5">
              Use another account
            </Button>
            <Button type="button" variant="outline" asChild className="border-white/10 bg-transparent text-white hover:bg-white/5">
              <a href={supportHref}>
                <Mail className="mr-2 h-4 w-4" />
                Contact support
              </a>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
