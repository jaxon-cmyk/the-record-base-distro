import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Music, Loader2, Check } from 'lucide-react';
import { motion } from 'framer-motion';
import { useAuth } from '../contexts/AuthContext';
import { AnnouncementBanner } from '../components/AnnouncementBanner';
import { getAdminLandingPath, hasAdminHostAccess } from '../components/ProtectedRoute';

export default function ChangePassword() {
  const navigate = useNavigate();
  const { user, changePassword, logout } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (newPassword.length < 12) return setError('Your new password must be at least 12 characters.');
    if (newPassword !== confirmPassword) return setError('Passwords do not match.');
    setLoading(true);
    try {
      await changePassword(currentPassword, newPassword);
      setSuccess(true);
      window.setTimeout(() => {
        const nextPath = window.location.hostname.toLowerCase().startsWith('admin.') && hasAdminHostAccess(user)
          ? getAdminLandingPath(user)
          : '/dashboard';
        navigate(nextPath, { replace: true });
      }, 1200);
    } catch (err) {
      setError(err.response?.data?.detail || err.message || 'Could not change your password.');
    } finally {
      setLoading(false);
    }
  };

  if (!user || user === false) {
    return <div className="min-h-screen bg-[#0a0a0a] p-8 text-white"><Link to="/login">Return to sign in</Link></div>;
  }

  return (
    <div className="min-h-screen bg-[#0a0a0a]">
      <AnnouncementBanner />
      <div className="flex min-h-screen items-center justify-center px-4">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md">
          <Link to="/" className="mb-8 flex items-center gap-2">
            <div className="flex h-10 w-10 items-center justify-center rounded bg-[#0070f3]"><Music className="h-6 w-6 text-white" /></div>
            <span className="font-unbounded text-xl font-bold text-white">The Record Base</span>
          </Link>
          {success ? (
            <div className="text-center"><Check className="mx-auto mb-4 h-12 w-12 text-emerald-400" /><h1 className="font-unbounded text-2xl font-bold text-white">Password updated</h1><p className="mt-3 text-gray-400">Your account is ready. Opening the dashboard…</p></div>
          ) : (
            <>
              <h1 className="font-unbounded mb-2 text-2xl font-bold text-white">Change your password</h1>
              <p className="mb-6 text-gray-400">For security, set a new password before continuing.</p>
              {error && <div className="mb-4 rounded border border-red-500/50 bg-red-500/10 p-3 text-sm text-red-400">{error}</div>}
              <form onSubmit={submit} className="space-y-4">
                <div><Label htmlFor="current-password" className="text-gray-300">Current password</Label><Input id="current-password" type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required className="mt-1 border-white/10 bg-black text-white" /></div>
                <div><Label htmlFor="new-password" className="text-gray-300">New password</Label><Input id="new-password" type="password" autoComplete="new-password" minLength={12} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required className="mt-1 border-white/10 bg-black text-white" /></div>
                <div><Label htmlFor="confirm-password" className="text-gray-300">Confirm new password</Label><Input id="confirm-password" type="password" autoComplete="new-password" minLength={12} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required className="mt-1 border-white/10 bg-black text-white" /></div>
                <Button type="submit" disabled={loading} className="w-full bg-[#0070f3] text-white hover:bg-[#328bf6]">{loading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Updating…</> : 'Update password'}</Button>
              </form>
              <button type="button" onClick={logout} className="mt-5 w-full text-center text-sm text-gray-500 hover:text-white">Sign out</button>
            </>
          )}
        </motion.div>
      </div>
    </div>
  );
}
