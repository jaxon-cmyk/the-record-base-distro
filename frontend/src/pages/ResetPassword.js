import { useState } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Music, Loader2, Check, Eye, EyeOff } from 'lucide-react';
import { motion } from 'framer-motion';
import { authAPI } from '../lib/api';
import { AnnouncementBanner } from '../components/AnnouncementBanner';

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get('token');

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!token) { setError('Invalid reset link. Please request a new one.'); return; }
    if (password.length < 8) { setError('Password must be at least 8 characters'); return; }
    if (password !== confirmPassword) { setError('Passwords do not match'); return; }

    setLoading(true);
    try {
      await authAPI.resetPassword(token, password);
      setSuccess(true);
      setTimeout(() => navigate('/login'), 3000);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to reset password. The link may have expired.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a]">
      <AnnouncementBanner />
      <div className="min-h-[calc(100vh-0px)] flex items-center justify-center px-4">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md"
        >
          <Link to="/" className="flex items-center gap-2 mb-8" data-testid="reset-logo">
            <div className="w-10 h-10 rounded bg-[#0070f3] flex items-center justify-center">
              <Music className="w-6 h-6 text-white" />
            </div>
            <span className="font-unbounded font-bold text-white text-xl">The Record Base</span>
          </Link>

          {success ? (
            <div data-testid="reset-success">
              <div className="w-16 h-16 rounded-full bg-emerald-500/20 flex items-center justify-center mx-auto mb-6">
                <Check className="w-8 h-8 text-emerald-400" />
              </div>
              <h1 className="font-unbounded text-2xl font-bold text-white mb-2 text-center">Password Reset</h1>
              <p className="text-gray-400 text-center mb-6">
                Your password has been updated. Redirecting to login...
              </p>
              <Link to="/login">
                <Button className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white">
                  Go to Login
                </Button>
              </Link>
            </div>
          ) : !token ? (
            <div data-testid="reset-invalid">
              <h1 className="font-unbounded text-2xl font-bold text-white mb-2">Invalid Link</h1>
              <p className="text-gray-400 mb-6">
                This password reset link is invalid or has expired. Please request a new one.
              </p>
              <Link to="/forgot-password">
                <Button className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white">
                  Request New Link
                </Button>
              </Link>
            </div>
          ) : (
            <>
              <h1 className="font-unbounded text-2xl font-bold text-white mb-2" data-testid="reset-title">
                Set New Password
              </h1>
              <p className="text-gray-400 mb-6">
                Enter your new password below.
              </p>

              {error && (
                <div className="p-3 rounded bg-red-500/10 border border-red-500/50 text-red-400 text-sm mb-4" data-testid="reset-error">
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <Label htmlFor="password" className="text-gray-300">New Password</Label>
                  <div className="relative mt-1">
                    <Input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 8 characters"
                      className="bg-surface border-white/10 text-white pr-10"
                      data-testid="reset-password-input"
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

                <div>
                  <Label htmlFor="confirmPassword" className="text-gray-300">Confirm Password</Label>
                  <Input
                    id="confirmPassword"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    className="mt-1 bg-surface border-white/10 text-white"
                    data-testid="reset-confirm-input"
                  />
                </div>

                <Button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white"
                  data-testid="reset-submit-btn"
                >
                  {loading ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Resetting...</> : 'Reset Password'}
                </Button>
              </form>
            </>
          )}
        </motion.div>
      </div>
    </div>
  );
}
