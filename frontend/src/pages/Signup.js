import { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Music, Loader2, Eye, EyeOff } from 'lucide-react';
import { motion } from 'framer-motion';
import { AnnouncementBanner } from '../components/AnnouncementBanner';

export default function Signup() {
  const location = useLocation();
  const searchParams = new URLSearchParams(location.search);
  const inviteId = searchParams.get('invite');
  const initialPlan = location.state?.plan || '';
  const redirectPath = location.state?.from?.pathname;
  const paidPlans = new Set(['label', 'manager']);
  
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const { register } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (password.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    }

    setLoading(true);

    try {
      await register(email, password, name);
      if (inviteId) {
        navigate(`/invite/${inviteId}`);
      } else if (redirectPath) {
        navigate(redirectPath);
      } else if (paidPlans.has(initialPlan)) {
        navigate('/pricing');
      } else {
        navigate('/onboarding/plan', { state: { selectedPlan: initialPlan } });
      }
    } catch (err) {
      setError(err.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a]">
      <AnnouncementBanner />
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
            <Link to="/" className="flex items-center gap-2 mb-8" data-testid="signup-logo">
              <div className="w-10 h-10 rounded bg-[#0070f3] flex items-center justify-center">
                <Music className="w-6 h-6 text-white" />
              </div>
              <span className="font-unbounded font-bold text-white text-xl">
                The Record Base
              </span>
            </Link>

            <h1 className="font-unbounded text-2xl font-bold text-white mb-2" data-testid="signup-title">
              Create your account
            </h1>
            <p className="text-gray-400 mb-8">
              Start distributing your music today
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

              <Button
                type="submit"
                disabled={loading}
                className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white"
                data-testid="signup-submit-btn"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Creating account...
                  </>
                ) : (
                  'Create Account'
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
