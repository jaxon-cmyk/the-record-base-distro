import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Music, ArrowRight, Loader2 } from 'lucide-react';
import { motion } from 'framer-motion';
import { onboardingAPI } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { hasBrandingAccess } from '../../lib/entitlements';

export default function OnboardingProfile() {
  const [legalName, setLegalName] = useState('');
  const [artistName, setArtistName] = useState('');
  const [labelName, setLabelName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const { user, refreshUser } = useAuth();

  const canSetLabelBranding = hasBrandingAccess(user);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    
    try {
      await onboardingAPI.setProfile({
        legal_name: legalName,
        artist_name: artistName,
        label_name: canSetLabelBranding ? labelName : artistName
      });
      await refreshUser();
      navigate('/dashboard');
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to save profile');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] py-12 px-4">
      <div className="max-w-xl mx-auto">
        <Link to="/" className="flex items-center gap-2 mb-12" data-testid="profile-logo">
          <div className="w-10 h-10 rounded bg-[#0070f3] flex items-center justify-center">
            <Music className="w-6 h-6 text-white" />
          </div>
          <span className="font-unbounded font-bold text-white text-xl">
            The Record Base
          </span>
        </Link>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
        >
          {/* Progress */}
          <div className="flex items-center gap-2 mb-8">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-[#0070f3]/30 flex items-center justify-center text-[#0070f3] text-sm font-bold">✓</div>
              <span className="text-gray-400">Choose Plan</span>
            </div>
            <div className="flex-1 h-px bg-[#0070f3] mx-4" />
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-[#0070f3] flex items-center justify-center text-white text-sm font-bold">2</div>
              <span className="text-white font-medium">Profile</span>
            </div>
          </div>

          <h1 className="font-unbounded text-3xl font-bold text-white mb-2" data-testid="onboarding-profile-title">
            Complete Your Profile
          </h1>
          <p className="text-gray-400 mb-8">
            Tell us about yourself and your music
          </p>

          {error && (
            <div className="p-3 rounded bg-red-500/10 border border-red-500/50 text-red-400 text-sm mb-6" data-testid="profile-error">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
            <div>
              <Label htmlFor="legalName" className="text-gray-300">Legal Name</Label>
              <Input
                id="legalName"
                type="text"
                value={legalName}
                onChange={(e) => setLegalName(e.target.value)}
                placeholder="Your full legal name"
                required
                className="mt-1 bg-surface border-white/10 text-white placeholder:text-gray-500 focus:border-[#0070f3] focus:ring-[#0070f3]"
                data-testid="profile-legal-name"
              />
              <p className="text-xs text-gray-500 mt-1">Used for royalty payments and legal documents</p>
            </div>

            <div>
              <Label htmlFor="artistName" className="text-gray-300">Artist / Stage Name</Label>
              <Input
                id="artistName"
                type="text"
                value={artistName}
                onChange={(e) => setArtistName(e.target.value)}
                placeholder="Your artist name"
                required
                className="mt-1 bg-surface border-white/10 text-white placeholder:text-gray-500 focus:border-[#0070f3] focus:ring-[#0070f3]"
                data-testid="profile-artist-name"
              />
              <p className="text-xs text-gray-500 mt-1">This will appear on streaming platforms</p>
            </div>

            {canSetLabelBranding && (
              <div>
                <Label htmlFor="labelName" className="text-gray-300">Label Name</Label>
                <Input
                  id="labelName"
                  type="text"
                  value={labelName}
                  onChange={(e) => setLabelName(e.target.value)}
                  placeholder="Your record label name"
                  required
                  className="mt-1 bg-surface border-white/10 text-white placeholder:text-gray-500 focus:border-[#0070f3] focus:ring-[#0070f3]"
                  data-testid="profile-label-name"
                />
                <p className="text-xs text-gray-500 mt-1">
                  Your releases will show "Provided to YouTube by {labelName || '[Your Label]'}"
                </p>
              </div>
            )}

            <div className="pt-4">
              <Button
                type="submit"
                disabled={loading}
                className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white"
                data-testid="profile-submit"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    Complete Setup
                    <ArrowRight className="w-4 h-4 ml-2" />
                  </>
                )}
              </Button>
            </div>
          </form>
        </motion.div>
      </div>
    </div>
  );
}
