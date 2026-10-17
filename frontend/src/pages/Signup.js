import { useEffect, useState } from 'react';
import { AGREEMENT_TERMS_KEY, AGREEMENT_SHA256 } from '../lib/currentAgreement';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Calendar } from '../components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover';
import { Music, Loader2, Eye, EyeOff } from 'lucide-react';
import { motion } from 'framer-motion';
import { AnnouncementBanner } from '../components/AnnouncementBanner';
import { CalendarIcon } from 'lucide-react';
import { format } from 'date-fns';
import { paymentsAPI, publicAPI } from '../lib/api';
import { PUBLIC_PAID_PLANS } from '../lib/entitlements';
import { getCurrentHostname, isPortalSubdomain, shouldLookupWhiteLabelPortalByHost } from '../lib/portalHost';

const GIVEAWAY_SIGNUP_INTENT_KEY = 'trb_giveaway_signup_intent';
const GIVEAWAY_CODE = 'GIVEAWAY';
const GIVEAWAY_INTENT_MAX_AGE_MS = 2 * 60 * 60 * 1000;
const SIGNUP_POST_KYC_NEXT_PATH_KEY = 'trb_signup_post_kyc_next_path';
const SIGNUP_KYC_ATTEMPT_KEY = 'trb_signup_kyc_attempt';

function readStoredGiveawayIntent() {
  try {
    const raw = window.sessionStorage.getItem(GIVEAWAY_SIGNUP_INTENT_KEY);
    if (!raw) return null;
    const intent = JSON.parse(raw);
    const createdAt = intent?.created_at ? new Date(intent.created_at).getTime() : 0;
    if (!createdAt || Date.now() - createdAt > GIVEAWAY_INTENT_MAX_AGE_MS) {
      window.sessionStorage.removeItem(GIVEAWAY_SIGNUP_INTENT_KEY);
      return null;
    }
    return intent;
  } catch {
    return null;
  }
}

export default function Signup() {
  const location = useLocation();
  const searchParams = new URLSearchParams(location.search);
  const inviteId = searchParams.get('invite');
  const referralSlug = (searchParams.get('ref') || '').trim().toLowerCase();
  const storedGiveawayIntent = readStoredGiveawayIntent();
  const queryCheckoutPlan = (searchParams.get('checkout_plan') || '').trim().toLowerCase();
  const queryPromoCode = (searchParams.get('promo_code') || '').trim().toUpperCase();
  const querySource = (searchParams.get('source') || '').trim().toLowerCase();
  const statePromoCode = (location.state?.promoCode || '').trim().toUpperCase();
  const stateSignupSource = (location.state?.signupSource || '').trim().toLowerCase();
  const isGiveawaySignup = (
    querySource === 'giveaway' ||
    queryPromoCode === GIVEAWAY_CODE ||
    stateSignupSource === 'giveaway' ||
    statePromoCode === GIVEAWAY_CODE ||
    storedGiveawayIntent?.source === 'giveaway' ||
    (storedGiveawayIntent?.promo_code || '').toUpperCase() === GIVEAWAY_CODE
  );
  const giveawayPlan = (
    isGiveawaySignup
      ? (queryCheckoutPlan || location.state?.plan || storedGiveawayIntent?.plan || '')
      : ''
  ).trim().toLowerCase();
  const initialPlan = (location.state?.plan || queryCheckoutPlan || storedGiveawayIntent?.plan || '').trim().toLowerCase();
  const redirectFrom = location.state?.from;
  const redirectPath = redirectFrom?.pathname;
  const paidPlans = new Set(PUBLIC_PAID_PLANS);
  const hostname = getCurrentHostname();
  const isPortalHost = isPortalSubdomain(hostname);
  const shouldLoadPortalSite = shouldLookupWhiteLabelPortalByHost(hostname);
  
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [dob, setDob] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [guardianAgreement, setGuardianAgreement] = useState(false);
  const [acceptedAgreement, setAcceptedAgreement] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [portalSite, setPortalSite] = useState(null);
  const [portalLoading, setPortalLoading] = useState(shouldLoadPortalSite);
  const { register } = useAuth();
  const age = dob ? (() => {
    const birthDate = new Date(`${dob}T00:00:00`);
    if (Number.isNaN(birthDate.getTime())) return null;
    const today = new Date();
    let years = today.getFullYear() - birthDate.getFullYear();
    const monthDiff = today.getMonth() - birthDate.getMonth();
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) years -= 1;
    return years;
  })() : null;
  const needsGuardian = age !== null && age >= 13 && age < 18;
  const dobDate = dob ? new Date(`${dob}T00:00:00`) : null;
  const handleDobSelect = (date) => {
    if (!date) {
      setDob('');
      return;
    }
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    setDob(`${year}-${month}-${day}`);
  };

  useEffect(() => {
    if (!shouldLoadPortalSite || !hostname) {
      setPortalLoading(false);
      setPortalSite(null);
      return undefined;
    }
    let active = true;
    setPortalLoading(true);
    publicAPI.getLabelSiteByHost(hostname)
      .then(({ data }) => {
        if (active) setPortalSite(data || null);
      })
      .catch(() => {
        if (active) setPortalSite(null);
      })
      .finally(() => {
        if (active) setPortalLoading(false);
      });
    return () => {
      active = false;
    };
  }, [hostname, shouldLoadPortalSite]);

  const isPortalSignup = isPortalHost || Boolean(portalSite);
  const portalDisplayActive = isPortalSignup || (shouldLoadPortalSite && portalLoading);
  const portalSignupDomain = portalSite?.custom_portal_domain || (isPortalSignup ? hostname : '');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (password.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    }
    if (!dob) {
      setError('Date of birth is required');
      return;
    }
    if (age === null) {
      setError('Please enter a valid date of birth');
      return;
    }
    if (age < 13) {
      setError('You must be at least 13 years old to register');
      return;
    }
    if (needsGuardian) {
      if (!guardianName.trim()) {
        setError('Parent or guardian name is required for artists under 18');
        return;
      }
      if (!guardianAgreement) {
        setError('Guardian agreement is required for artists under 18');
        return;
      }
    }
    if (!acceptedAgreement) {
      setError('You must accept the Master Distribution Agreement to continue');
      return;
    }
    if (shouldLoadPortalSite && portalLoading) {
      setError('Portal settings are still loading. Please try again in a moment.');
      return;
    }
    if (isPortalHost && !portalSite) {
      setError('This portal is not configured for signups yet.');
      return;
    }
    if (isPortalSignup && portalSite?.white_label_signups_enabled === false) {
      setError(`Signups are currently closed for ${portalSite.label_name || 'this portal'}.`);
      return;
    }

    setLoading(true);

    try {
      const registeredUser = await register({
        email,
        password,
        name,
        dob,
        guardian_name: needsGuardian ? guardianName.trim() : null,
        guardian_agreement: needsGuardian ? guardianAgreement : false,
        agreement_version: AGREEMENT_TERMS_KEY,
        agreement_sha256: AGREEMENT_SHA256,
        signup_intent_source: isGiveawaySignup ? 'giveaway' : undefined,
        signup_intent_plan: isGiveawaySignup ? giveawayPlan : undefined,
        signup_intent_promo_code: isGiveawaySignup ? GIVEAWAY_CODE : undefined,
        white_label_portal_domain: portalSignupDomain || undefined,
      });
      let nextPath = isPortalSignup ? '/dashboard' : `/onboarding/plan${referralSlug ? `?ref=${encodeURIComponent(referralSlug)}` : ''}`;
      if (!isPortalSignup && inviteId) {
        nextPath = `/invite/${encodeURIComponent(inviteId)}`;
      } else if (!isPortalSignup && isGiveawaySignup && paidPlans.has(giveawayPlan)) {
        nextPath = `/giveaway?checkout_plan=${encodeURIComponent(giveawayPlan)}`;
      } else if (!isPortalSignup && initialPlan === 'enterprise') {
        nextPath = `/onboarding/enterprise${referralSlug ? `?ref=${encodeURIComponent(referralSlug)}` : ''}`;
      } else if (!isPortalSignup && redirectPath) {
        nextPath = `${redirectPath}${redirectFrom?.search || ''}`;
      } else if (!isPortalSignup && paidPlans.has(initialPlan)) {
        const paidPlanParams = new URLSearchParams({ checkout_plan: initialPlan });
        if (referralSlug) paidPlanParams.set('ref', referralSlug);
        nextPath = `/pricing?${paidPlanParams.toString()}`;
      } else if (!isPortalSignup) {
        nextPath = `/onboarding/plan${referralSlug ? `?ref=${encodeURIComponent(referralSlug)}` : ''}`;
      }
      if (registeredUser?.signup_kyc_required) {
        try {
          window.sessionStorage.setItem(SIGNUP_POST_KYC_NEXT_PATH_KEY, nextPath);
          const attemptId = registeredUser.signup_attempt_id || registeredUser.signup_kyc?.attempt_id;
          const attemptToken = registeredUser.signup_attempt_token;
          if (attemptId && attemptToken) {
            window.sessionStorage.setItem(SIGNUP_KYC_ATTEMPT_KEY, JSON.stringify({
              attempt_id: attemptId,
              attempt_token: attemptToken,
              session_url: registeredUser.signup_kyc_url || registeredUser.signup_kyc?.session_url,
            }));
          } else {
            window.sessionStorage.removeItem(SIGNUP_KYC_ATTEMPT_KEY);
          }
        } catch {
          // The verification page falls back to onboarding.
        }
        window.location.href = '/signup/verify';
        return;
      }
      const { data } = await paymentsAPI.createSignupCardCheckCheckout(window.location.origin, nextPath);
      if (!data?.url) {
        throw new Error('Stripe checkout did not return a redirect URL.');
      }
      if (isGiveawaySignup) {
        try {
          window.sessionStorage.setItem(GIVEAWAY_SIGNUP_INTENT_KEY, JSON.stringify({
            plan: giveawayPlan,
            promo_code: GIVEAWAY_CODE,
            source: 'giveaway',
            path: nextPath,
            created_at: storedGiveawayIntent?.created_at || new Date().toISOString(),
          }));
        } catch {
          // The next URL still carries checkout_plan.
        }
      }
      window.location.href = data.url;
    } catch (err) {
      setError(err.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a]">
      {!portalDisplayActive && <AnnouncementBanner />}
      <div className="flex min-h-[calc(100vh-0px)]">
        {/* Left side - Image */}
        <div className="hidden lg:block lg:w-1/2 relative">
          <div
            className="absolute inset-0 bg-cover bg-center"
            style={{
              backgroundImage: 'url(https://images.unsplash.com/photo-1733547535220-7a9f4241d635?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA1NTJ8MHwxfHNlYXJjaHwxfHxjb25jZXJ0JTIwc3RhZ2UlMjBibHVlfGVufDB8fHx8MTc3NTU2ODg3Mnww&ixlib=rb-4.1.0&q=85)'
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-l from-[#0a0a0a] to-transparent" />
        </div>

        {/* Right side - Form */}
        <div className="flex-1 flex items-center justify-center px-4 sm:px-6 lg:px-8">
          <motion.div
            className="w-full max-w-md"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
          >
            <Link to={portalDisplayActive ? '/login' : '/'} className="flex items-center gap-2 mb-8" data-testid="signup-logo">
              {portalSite?.logo_url ? (
                <img src={portalSite.logo_url} alt={portalSite.label_name || 'Portal'} className="h-10 w-10 rounded bg-white object-contain p-1" />
              ) : (
                <div className="w-10 h-10 rounded bg-[#0070f3] flex items-center justify-center">
                  <Music className="w-6 h-6 text-white" />
                </div>
              )}
              <span className="font-unbounded font-bold text-white text-xl">
                {portalSite?.label_name || (portalDisplayActive ? 'Enterprise Portal' : 'The Record Base')}
              </span>
            </Link>

            <h1 className="font-unbounded text-2xl font-bold text-white mb-2" data-testid="signup-title">
              {portalDisplayActive ? `Create your ${portalSite?.label_name || 'portal'} account` : 'Create your account'}
            </h1>
            <p className="text-gray-400 mb-8">
              {portalDisplayActive
                ? (portalSite?.white_label_signups_enabled === false
                  ? 'This workspace is invite-only right now.'
                  : `Join ${portalSite?.label_name || 'this workspace'} to submit music and manage releases.`)
                : 'Start distributing your music today'}
            </p>

            <form onSubmit={handleSubmit} className="space-y-6">
              {error && (
                <div className="p-3 rounded bg-red-500/10 border border-red-500/50 text-red-400 text-sm" data-testid="signup-error">
                  {error}
                </div>
              )}

              <div>
                <Label htmlFor="name" className="text-gray-300">Full Name</Label>
                <Input
                  id="name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="John Doe"
                  required
                  className="mt-1 bg-surface border-white/10 text-white placeholder:text-gray-500 focus:border-[#0070f3] focus:ring-[#0070f3]"
                  data-testid="signup-name-input"
                />
              </div>

              <div>
                <Label htmlFor="email" className="text-gray-300">Email</Label>
                <Input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  required
                  className="mt-1 bg-surface border-white/10 text-white placeholder:text-gray-500 focus:border-[#0070f3] focus:ring-[#0070f3]"
                  data-testid="signup-email-input"
                />
              </div>

              <div>
                <Label htmlFor="password" className="text-gray-300">Password</Label>
                <div className="relative mt-1">
                  <Input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    required
                    minLength={6}
                    className="bg-surface border-white/10 text-white placeholder:text-gray-500 focus:border-[#0070f3] focus:ring-[#0070f3] pr-10"
                    data-testid="signup-password-input"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-xs text-gray-500 mt-1">Must be at least 6 characters</p>
              </div>

              <div>
                <Label htmlFor="dob" className="text-gray-300">Date of Birth</Label>
                <div className="mt-1 flex gap-2">
                  <Input
                    id="dob"
                    type="text"
                    value={dob}
                    onChange={(e) => setDob(e.target.value)}
                    placeholder="YYYY-MM-DD"
                    inputMode="numeric"
                    autoComplete="bday"
                    required
                    className="flex-1 bg-surface border-white/10 text-white placeholder:text-gray-500 focus:border-[#0070f3] focus:ring-[#0070f3]"
                    data-testid="signup-dob-input"
                  />
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        className="shrink-0 bg-surface border-white/10 text-white hover:bg-white/5"
                        aria-label="Open date picker"
                      >
                        <CalendarIcon className="w-4 h-4" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0 bg-surface border-white/10">
                      <Calendar
                        mode="single"
                        selected={dobDate}
                        onSelect={handleDobSelect}
                        disabled={(date) => date > new Date() || date < new Date('1900-01-01')}
                        initialFocus
                      />
                    </PopoverContent>
                  </Popover>
                </div>
                {age !== null && (
                  <p className="text-xs text-gray-500 mt-1">
                    {age < 18 ? 'Guardian approval is required for artists under 18.' : 'You can register independently.'}
                  </p>
                )}
              </div>

              {needsGuardian && (
                <>
                  <div>
                    <Label htmlFor="guardianName" className="text-gray-300">Parent / Guardian Name</Label>
                    <Input
                      id="guardianName"
                      type="text"
                      value={guardianName}
                      onChange={(e) => setGuardianName(e.target.value)}
                      placeholder="Guardian full name"
                      className="mt-1 bg-surface border-white/10 text-white placeholder:text-gray-500 focus:border-[#0070f3] focus:ring-[#0070f3]"
                      data-testid="signup-guardian-name-input"
                    />
                  </div>
                  <label className="flex items-start gap-3 rounded-lg border border-white/10 bg-surface p-4 text-sm text-gray-300">
                    <input
                      type="checkbox"
                      checked={guardianAgreement}
                      onChange={(e) => setGuardianAgreement(e.target.checked)}
                      className="mt-1 h-4 w-4 rounded border-white/20 bg-transparent text-[#0070f3] focus:ring-[#0070f3]"
                      data-testid="signup-guardian-agreement"
                    />
                    <span>
                      I am the parent/guardian of this artist and agree to the Master Distribution Agreement on their behalf.
                    </span>
                  </label>
                </>
              )}

              <label className="flex items-start gap-3 rounded-lg border border-white/10 bg-surface p-4 text-sm text-gray-300">
                <input
                  type="checkbox"
                  checked={acceptedAgreement}
                  onChange={(e) => setAcceptedAgreement(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-white/20 bg-transparent text-[#0070f3] focus:ring-[#0070f3]"
                  data-testid="signup-agreement"
                />
                <span className="space-y-2">
                  <span>
                    I accept the{' '}
                    <Link to="/terms" className="text-[#66a8ff] hover:text-white underline underline-offset-4">
                      Master Distribution Agreement
                    </Link>{' '}
                    and{' '}
                    <Link to="/privacy" className="text-[#66a8ff] hover:text-white underline underline-offset-4">
                      Privacy Policy
                    </Link>.
                  </span>
                  <span className="block text-xs text-gray-500">
                    Review the full legal terms before continuing.
                  </span>
                </span>
              </label>

              <Button
                type="submit"
                disabled={loading || portalLoading || (isPortalSignup && (!portalSite || portalSite.white_label_signups_enabled === false))}
                className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white"
                data-testid="signup-submit-btn"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Creating account...
                  </>
                ) : (
                  portalLoading ? 'Loading portal...' : 'Accept & Create Account'
                )}
              </Button>
            </form>

            <p className="mt-6 text-center text-gray-400">
              Already have an account?{' '}
              <Link to={inviteId ? `/login?invite=${encodeURIComponent(inviteId)}` : "/login"} className="text-[#0070f3] hover:text-[#328bf6]" data-testid="signup-login-link">
                Sign in
              </Link>
            </p>

            <p className="mt-4 text-center text-xs text-gray-500">
              By creating an account, you agree to our Terms of Service and Privacy Policy.
            </p>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
