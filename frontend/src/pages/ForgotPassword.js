import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Music, ArrowLeft, Loader2, Check, Mail } from 'lucide-react';
import { motion } from 'framer-motion';
import { authAPI } from '../lib/api';
import { AnnouncementBanner } from '../components/AnnouncementBanner';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email.trim()) { setError('Email is required'); return; }
    
    setLoading(true);
    setError('');
    try {
      await authAPI.forgotPassword(email);
      setSent(true);
    } catch (err) {
      setError(err.response?.data?.detail || 'Something went wrong. Please try again.');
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
          <Link to="/" className="flex items-center gap-2 mb-8" data-testid="forgot-logo">
            <div className="w-10 h-10 rounded bg-[#0070f3] flex items-center justify-center">
              <Music className="w-6 h-6 text-white" />
            </div>
            <span className="font-unbounded font-bold text-white text-xl">The Record Base</span>
          </Link>

          {sent ? (
            <div data-testid="forgot-success">
              <div className="w-16 h-16 rounded-full bg-emerald-500/20 flex items-center justify-center mx-auto mb-6">
                <Mail className="w-8 h-8 text-emerald-400" />
              </div>
              <h1 className="font-unbounded text-2xl font-bold text-white mb-2 text-center">Check Your Email</h1>
              <p className="text-gray-400 text-center mb-8">
                If an account exists for <span className="text-white">{email}</span>, we've sent a password reset link. Check your inbox (and spam folder).
              </p>
              <Link to="/login">
                <Button variant="ghost" className="text-[#0070f3] hover:text-[#328bf6] w-full">
                  <ArrowLeft className="w-4 h-4 mr-2" />
                  Back to Login
                </Button>
              </Link>
            </div>
          ) : (
            <>
              <h1 className="font-unbounded text-2xl font-bold text-white mb-2" data-testid="forgot-title">
                Forgot Password
              </h1>
              <p className="text-gray-400 mb-6">
                Enter your email and we'll send you a link to reset your password.
              </p>

              {error && (
                <div className="p-3 rounded bg-red-500/10 border border-red-500/50 text-red-400 text-sm mb-4" data-testid="forgot-error">
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <Label htmlFor="email" className="text-gray-300">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="mt-1 bg-surface border-white/10 text-white"
                    data-testid="forgot-email-input"
                  />
                </div>

                <Button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white"
                  data-testid="forgot-submit-btn"
                >
                  {loading ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Sending...</> : 'Send Reset Link'}
                </Button>
              </form>

              <p className="text-sm text-gray-400 mt-6 text-center">
                Remember your password?{' '}
                <Link to="/login" className="text-[#0070f3] hover:text-[#328bf6]">
                  Sign in
                </Link>
              </p>
            </>
          )}
        </motion.div>
      </div>
    </div>
  );
}
