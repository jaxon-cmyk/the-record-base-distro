import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Loader2, Mail, Music, ShieldCheck, UserPlus } from 'lucide-react';
import { motion } from 'framer-motion';
import { Button } from '../components/ui/button';
import { useAuth } from '../contexts/AuthContext';
import { teamAPI } from '../lib/api';

const roleLabels = {
  label_manager: 'Manager',
  artist: 'Artist',
  viewer: 'Viewer',
};

export default function InvitePage() {
  const { inviteId: inviteIdParam } = useParams();
  const [searchParams] = useSearchParams();
  const inviteId = inviteIdParam || searchParams.get('token');
  const navigate = useNavigate();
  const { user, loading: authLoading, refreshUser, logout } = useAuth();
  const [invite, setInvite] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    const loadInvite = async () => {
      setLoading(true);
      setError('');
      try {
        const { data } = await teamAPI.getInvite(inviteId);
        setInvite(data);
      } catch (err) {
        setError(err.response?.data?.detail || 'Invite not found');
      } finally {
        setLoading(false);
      }
    };

    loadInvite();
  }, [inviteId]);

  const emailMismatch = useMemo(() => {
    if (!user || !invite?.email) return false;
    return user.email?.toLowerCase() !== invite.email.toLowerCase();
  }, [user, invite]);

  const handleAccept = async () => {
    setSubmitting(true);
    setError('');
    try {
      await teamAPI.acceptInvite(inviteId);
      await refreshUser();
      setSuccess(`You're now part of ${invite?.label_name}.`);
      navigate('/dashboard');
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to accept invite');
    } finally {
      setSubmitting(false);
    }
  };

  const loginLink = `/login?invite=${encodeURIComponent(inviteId)}`;
  const signupLink = `/signup?invite=${encodeURIComponent(inviteId)}`;

  return (
    <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center px-4 py-12">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="w-full max-w-2xl rounded-2xl border border-white/10 bg-surface p-8 shadow-2xl shadow-black/30"
      >
        <Link to="/" className="flex items-center gap-2 mb-8" data-testid="invite-logo">
          <div className="w-10 h-10 rounded bg-[#0070f3] flex items-center justify-center">
            <Music className="w-6 h-6 text-white" />
          </div>
          <span className="font-unbounded font-bold text-white text-xl">The Record Base</span>
        </Link>

        {loading || authLoading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
          </div>
        ) : error && !invite ? (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-5 text-red-300" data-testid="invite-error">
            {error}
          </div>
        ) : (
          <>
            <div className="flex items-center gap-3 mb-6">
              <div className="w-14 h-14 rounded-2xl bg-[#0070f3]/15 flex items-center justify-center">
                <UserPlus className="w-7 h-7 text-[#0070f3]" />
              </div>
              <div>
                <h1 className="font-unbounded text-2xl text-white" data-testid="invite-title">
                  Join {invite?.label_name}
                </h1>
                <p className="text-gray-400">
                  You&apos;ve been invited to collaborate on The Record Base as a {roleLabels[invite?.role] || 'team member'}.
                </p>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 mb-6">
              <div className="rounded-xl border border-white/10 bg-surface-elevated p-4">
                <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">Invited Email</p>
                <p className="text-white flex items-center gap-2">
                  <Mail className="w-4 h-4 text-[#0070f3]" />
                  {invite?.email}
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-surface-elevated p-4">
                <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">Access Level</p>
                <p className="text-white flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  {roleLabels[invite?.role] || invite?.role}
                </p>
                {invite?.grants_enterprise_access ? (
                  <p className="mt-2 text-sm text-emerald-300">
                    Includes enterprise portal access for this label.
                  </p>
                ) : null}
              </div>
            </div>

            {!user && (
              <div className="rounded-xl border border-white/10 bg-surface-elevated p-5">
                <p className="text-white mb-2">Would you like to join {invite?.label_name}?</p>
                <p className="text-gray-400 mb-5">
                  Create an account or log in with <span className="text-white">{invite?.email}</span> and we&apos;ll keep this invite ready for you.
                </p>
                <div className="flex flex-col sm:flex-row gap-3">
                  <Link to={signupLink} className="flex-1">
                    <Button className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white" data-testid="invite-signup">
                      Create Account
                    </Button>
                  </Link>
                  <Link to={loginLink} className="flex-1">
                    <Button variant="outline" className="w-full border-white/15 text-white hover:bg-white/5" data-testid="invite-login">
                      Log In
                    </Button>
                  </Link>
                </div>
              </div>
            )}

            {user && (
              <div className="rounded-xl border border-white/10 bg-surface-elevated p-5">
                <p className="text-gray-400 mb-4">
                  Signed in as <span className="text-white">{user.email}</span>
                </p>

                {emailMismatch ? (
                  <>
                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-amber-200 mb-4">
                      This invite was sent to <span className="text-white">{invite?.email}</span>. Please log in with that account to accept it.
                    </div>
                    <div className="flex flex-col sm:flex-row gap-3">
                      <Button
                        onClick={async () => {
                          await logout();
                          navigate(loginLink);
                        }}
                        className="bg-[#0070f3] hover:bg-[#328bf6] text-white"
                        data-testid="invite-switch-account"
                      >
                        Switch Account
                      </Button>
                      <Link to="/dashboard">
                        <Button variant="ghost" className="text-gray-300 hover:text-white">
                          Return to Dashboard
                        </Button>
                      </Link>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="text-white mb-2">Would you like to join {invite?.label_name}?</p>
                    <p className="text-gray-400 mb-5">
                      Accepting will add this account to the label workspace and grant {roleLabels[invite?.role] || invite?.role} access
                      {invite?.grants_enterprise_access ? ' plus enterprise portal access.' : '.'}
                    </p>
                    {error && (
                      <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-red-300 mb-4">
                        {error}
                      </div>
                    )}
                    {success && (
                      <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 text-emerald-300 mb-4">
                        {success}
                      </div>
                    )}
                    <div className="flex flex-col sm:flex-row gap-3">
                      <Button
                        onClick={handleAccept}
                        disabled={submitting}
                        className="bg-[#0070f3] hover:bg-[#328bf6] text-white"
                        data-testid="invite-accept"
                      >
                        {submitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                        Accept Invite
                      </Button>
                      <Link to="/dashboard">
                        <Button variant="ghost" className="text-gray-300 hover:text-white">
                          Maybe Later
                        </Button>
                      </Link>
                    </div>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </motion.div>
    </div>
  );
}
