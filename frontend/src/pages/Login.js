import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Music, Loader2, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { motion } from 'framer-motion';
import { AnnouncementBanner } from '../components/AnnouncementBanner';
import { getAdminLandingPath, hasAdminHostAccess } from '../components/ProtectedRoute';
import { hasEnterprisePortalAccess, isPortalSuperAdmin, isWhiteLabelArtistPortalUser } from '../lib/entitlements';
import { publicAPI } from '../lib/api';
import { getCurrentHostname, isPortalSubdomain, shouldLookupWhiteLabelPortalByHost } from '../lib/portalHost';

const SIGNUP_KYC_ATTEMPT_KEY = 'trb_signup_kyc_attempt';

function hasPendingSignupAgeCheck() {
  try {
    const parsed = JSON.parse(window.sessionStorage.getItem(SIGNUP_KYC_ATTEMPT_KEY) || '{}');
    return Boolean(parsed?.attempt_id && parsed?.attempt_token);
  } catch {
    return false;
  }
}

export default function Login() {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const inviteId = searchParams.get('invite');
  const redirectFrom = location.state?.from;
  const redirectPath = redirectFrom?.pathname;
  const redirectSearch = redirectFrom?.search || '';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaRequired, setMfaRequired] = useState(false);
  const [pendingSignupAgeCheck] = useState(() => hasPendingSignupAgeCheck());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const { user: currentUser, login, logout } = useAuth();
  const navigate = useNavigate();
  const hostname = getCurrentHostname();
  const isAdminHost = hostname.startsWith('admin.');
  const isPortalHost = isPortalSubdomain(hostname);
  const shouldLoadPortalSite = shouldLookupWhiteLabelPortalByHost(hostname);
  const [customPortalSite, setCustomPortalSite] = useState(null);
  const [portalLoading, setPortalLoading] = useState(shouldLoadPortalSite);

  useEffect(() => {
    if (!shouldLoadPortalSite || !hostname) {
      setPortalLoading(false);
      setCustomPortalSite(null);
      return undefined;
    }
    let active = true;
    setPortalLoading(true);
    publicAPI.getLabelSiteByHost(hostname)
      .then(({ data }) => {
        if (active) setCustomPortalSite(data || null);
      })
      .catch(() => {
        if (active) setCustomPortalSite(null);
      })
      .finally(() => {
        if (active) setPortalLoading(false);
      });
    return () => {
      active = false;
    };
  }, [hostname, shouldLoadPortalSite]);

  const portalDisplayActive = isPortalHost || Boolean(customPortalSite) || (shouldLoadPortalSite && portalLoading);
  const portalAuthActive = isPortalHost || Boolean(customPortalSite);

  const isAllowedForCustomPortal = (nextUser) => {
    if (isPortalSuperAdmin(nextUser)) return true;
    if (!customPortalSite) return isWhiteLabelArtistPortalUser(nextUser) || hasEnterprisePortalAccess(nextUser);
    const siteTeamId = String(customPortalSite.owner_team_id || '').trim();
    const siteOwnerId = String(customPortalSite.owner_user_id || '').trim();
    const userTeamId = String(nextUser?.team_id || '').trim();
    const userId = String(nextUser?.id || nextUser?._id || '').trim();
    return (
      (siteTeamId && userTeamId && siteTeamId === userTeamId)
      || (siteOwnerId && userId && siteOwnerId === userId)
      || ['owner', 'admin', 'qc_officer'].includes(nextUser?.role)
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (shouldLoadPortalSite && portalLoading) {
      setError('Portal settings are still loading. Please try again in a moment.');
      return;
    }
    setLoading(true);

    try {
      const user = await login(email, password, mfaCode);
      if (user.must_change_password) {
        navigate('/change-password', { replace: true });
        return;
      }
      if (isAdminHost && !hasAdminHostAccess(user)) {
        await logout();
        setError('Admin access required. Please sign in with an admin account.');
        return;
      }
      if (portalAuthActive && !isAllowedForCustomPortal(user)) {
        await logout();
        setError(customPortalSite
          ? `That account is not enabled for ${customPortalSite.label_name}.`
          : 'Portal access required.');
        return;
      }
      if (user.signup_kyc_required) {
        navigate('/signup/verify');
      } else if (inviteId) {
        navigate(`/invite/${inviteId}`);
      } else if (location.state?.enterpriseAccess) {
        navigate(hasEnterprisePortalAccess(user) ? '/dashboard' : '/enterprise/access-denied');
      } else if (location.state?.plan === 'enterprise' || location.state?.autoStartPlan === 'enterprise') {
        navigate('/onboarding/enterprise');
      } else if (isAdminHost) {
        if (redirectPath?.startsWith('/admin')) {
          navigate(`${redirectPath}${redirectSearch}`);
        } else {
          navigate(getAdminLandingPath(user));
        }
      } else if (portalAuthActive) {
        navigate('/dashboard');
      } else if (redirectPath) {
        navigate(`${redirectPath}${redirectSearch}`);
      } else if (user.role === 'support_agent') {
        navigate('/admin/tickets');
      } else if (Number(user.power_level || 0) >= 8) {
        navigate('/admin/boardroom');
      } else if (user.role === 'owner' || user.role === 'admin' || user.role === 'qc_officer') {
        navigate('/admin/queue');
      } else if (user.is_demo_account) {
        navigate('/demo');
      } else if (!user.onboarding_complete) {
        navigate('/onboarding/plan');
      } else {
        navigate('/dashboard');
      }
    } catch (err) {
      if (err.code === 'mfa_required' || err.code === 'mfa_invalid') {
        setMfaRequired(true);
        setError(err.message || 'Enter a valid verification code.');
        return;
      }
      if (err.code === 'account_banned') {
        const banStatus = {
          ...(err.banStatus || {}),
          email: email.trim().toLowerCase(),
          login_blocked_at: new Date().toISOString(),
        };
        try {
          window.sessionStorage.setItem('account-ban-status', JSON.stringify(banStatus));
        } catch {
          // Ignore storage failures; route state still carries the status.
        }
        navigate('/account-ban-status', { replace: true, state: { banStatus, fromLogin: true } });
        return;
      }
      setError(err.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const signupState = location.state?.plan === 'enterprise' || location.state?.autoStartPlan === 'enterprise'
    ? { plan: 'enterprise' }
    : undefined;
  const logoTarget = isAdminHost || portalDisplayActive ? '/login' : '/';
  const loginBrandName = isAdminHost
    ? 'The Record Base Admin'
    : customPortalSite?.label_name || (portalDisplayActive ? 'Enterprise Portal' : 'The Record Base');
  const loginSubtitle = isAdminHost
    ? 'Sign in with an admin account to access the boardroom.'
    : portalDisplayActive
      ? `Sign in to access ${customPortalSite?.label_name || 'this portal'}.`
      : 'Sign in to your account to continue';

  return (
    <div className="min-h-screen bg-[#0a0a0a]">
      {!portalDisplayActive && <AnnouncementBanner />}
      <div className="flex min-h-[calc(100vh-0px)]">
        {/* Left side - Form */}
        <div className="flex-1 flex items-center justify-center px-4 sm:px-6 lg:px-8">
          <motion.div
            className="w-full max-w-md"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
          >
            <Link to={logoTarget} className="flex items-center gap-2 mb-8" data-testid="login-logo">
              {customPortalSite?.logo_url ? (
                <img src={customPortalSite.logo_url} alt={customPortalSite.label_name} className="h-10 w-10 rounded bg-white object-contain p-1" />
              ) : (
                <div className="w-10 h-10 rounded bg-[#0070f3] flex items-center justify-center">
                  <Music className="w-6 h-6 text-white" />
                </div>
              )}
              <span className="font-unbounded font-bold text-white text-xl">
                {loginBrandName}
              </span>
            </Link>

            <h1 className="font-unbounded text-2xl font-bold text-white mb-2" data-testid="login-title">
              {isAdminHost ? 'Admin sign in' : portalDisplayActive ? 'Workspace sign in' : 'Welcome back'}
            </h1>
            <p className="text-gray-400 mb-8">
              {loginSubtitle}
            </p>

            {currentUser && currentUser !== false && !isAdminHost && (
              <div className="mb-6 rounded border border-[#0070f3]/30 bg-[#0070f3]/10 p-4" data-testid="already-signed-in-panel">
                <p className="text-sm font-medium text-white">You are already signed in.</p>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <Link to="/dashboard" className="flex-1">
                    <Button className="w-full bg-[#0070f3] text-white hover:bg-[#328bf6]" data-testid="login-dashboard-link">
                      {portalAuthActive ? 'Open Workspace' : 'Open Dashboard'}
                    </Button>
                  </Link>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={logout}
                    className="flex-1 border-white/10 bg-white/5 text-white hover:bg-white/10"
                    data-testid="login-switch-account"
                  >
                    Switch Account
                  </Button>
                </div>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-6">
              {error && (
                <div className="p-3 rounded bg-red-500/10 border border-red-500/50 text-red-400 text-sm" data-testid="login-error">
                  {error}
                </div>
              )}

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
                  data-testid="login-email-input"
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
                    className="bg-surface border-white/10 text-white placeholder:text-gray-500 focus:border-[#0070f3] focus:ring-[#0070f3] pr-10"
                    data-testid="login-password-input"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {mfaRequired && (
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                  <div className="mb-3 flex items-center gap-2 text-sm text-gray-300">
                    <ShieldCheck className="h-4 w-4 text-[#66a8ff]" />
                    Two-step verification
                  </div>
                  <Label htmlFor="mfa-code" className="text-gray-300">Authenticator or recovery code</Label>
                  <Input
                    id="mfa-code"
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    placeholder="000000"
                    autoComplete="one-time-code"
                    autoFocus
                    required
                    className="mt-1 bg-surface border-white/10 text-white placeholder:text-gray-500 focus:border-[#0070f3]"
                    data-testid="login-mfa-code-input"
                  />
                </div>
              )}

              <Button
                type="submit"
                disabled={loading || portalLoading}
                className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white"
                data-testid="login-submit-btn"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    {mfaRequired ? 'Verifying...' : 'Signing in...'}
                  </>
                ) : portalLoading ? (
                  'Loading portal...'
                ) : (
                  mfaRequired ? 'Verify and sign in' : 'Sign In'
                )}
              </Button>
            </form>

            <div className="flex items-center justify-between mt-4">
              <Link to="/forgot-password" className="text-sm text-gray-500 hover:text-[#0070f3] transition-colors" data-testid="forgot-password-link">
                Forgot password?
              </Link>
              {pendingSignupAgeCheck && !isAdminHost && (
                <Link to="/signup/verify" className="text-sm text-[#66a8ff] hover:text-white transition-colors">
                  Continue age verification
                </Link>
              )}
            </div>

            {!isAdminHost && (
              <p className="mt-6 text-center text-gray-400">
                Don't have an account?{' '}
                <Link
                  to={inviteId ? `/signup?invite=${encodeURIComponent(inviteId)}` : "/signup"}
                  state={signupState}
                  className="text-[#0070f3] hover:text-[#328bf6]"
                  data-testid="login-signup-link"
                >
                  Sign up
                </Link>
              </p>
            )}
          </motion.div>
        </div>

        {/* Right side - Image */}
        <div className="hidden lg:block lg:w-1/2 relative">
          <div
            className="absolute inset-0 bg-cover bg-center"
            style={{
              backgroundImage: 'url(https://images.unsplash.com/photo-1655931546470-7b2e167b5fef?crop=entropy&cs=srgb&fm=jpg&ixid=M3w3NTY2NzF8MHwxfHNlYXJjaHwzfHxtdXNpYyUyMHByb2R1Y2VyJTIwZGFya3xlbnwwfHx8fDE3NzU1Njg4NzJ8MA&ixlib=rb-4.1.0&q=85)'
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0a0a0a] to-transparent" />
        </div>
      </div>
    </div>
  );
}
