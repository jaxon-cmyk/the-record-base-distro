import { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { Button } from '../../components/ui/button';
import { Music, Mic2, Users, Building2, ArrowRight, Check } from 'lucide-react';
import { motion } from 'framer-motion';
import { onboardingAPI } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';

const plans = [
  {
    id: 'artist',
    name: 'Artist',
    icon: Mic2,
    price: 'Free',
    description: 'Perfect for independent artists',
    features: ['Unlimited releases', 'Release scheduling', 'Spotify + Apple artist access', 'YouTube OAC access'],
    ctaLabel: 'Select Artist',
  },
  {
    id: 'partner',
    name: 'Partner',
    icon: Users,
    price: 'Free',
    description: 'For established artists',
    features: ['95% royalties', 'Priority store delivery', 'Priority support', 'Everything in Artist'],
    disabled: true,
    disabledMessage: 'Apply from the Pricing page',
    ctaLabel: 'Apply for Partner',
    ctaHref: '/pricing',
  },
  {
    id: 'label',
    name: 'Label',
    icon: Building2,
    price: '$10/year',
    description: 'Run your own label',
    features: ['100% royalties', 'Custom branding (℗ & ©)', 'Team management', 'Royalty split tools'],
    ctaLabel: 'Select Label',
    ctaHref: '/pricing',
  },
  {
    id: 'manager',
    name: 'Artist+',
    icon: Users,
    price: '$5/year',
    description: 'A light annual upgrade for artists who want extra convenience',
    features: ['Saved upload defaults', 'Reusable templates', 'Basic priority support', 'Everything in Artist'],
    disabled: true,
    disabledMessage: 'Buy from the Pricing page',
    ctaLabel: 'Buy Artist+ Plan',
    ctaHref: '/pricing',
  },
  {
    id: 'growth',
    name: 'Growth',
    icon: Users,
    price: '$7/year',
    description: 'A creator upgrade for deeper stats and more release control',
    features: ['Enhanced analytics', 'Daily streaming stats', 'Saved release templates', 'Everything in Artist+'],
    disabled: true,
    disabledMessage: 'Buy from the Pricing page',
    ctaLabel: 'Buy Growth Plan',
    ctaHref: '/pricing',
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    icon: Building2,
    price: '$100/month',
    description: 'White-label service for agencies and labels at scale',
    features: ['Everything in Label', 'YouTube OAC access', 'White-label portal', 'Dedicated onboarding'],
    disabledMessage: 'Start the enterprise application to continue',
    ctaLabel: 'Start Enterprise',
    ctaHref: '/onboarding/enterprise',
  }
];

export default function OnboardingPlan() {
  const location = useLocation();
  const initialPlan = location.state?.selectedPlan || '';
  const [selectedPlan, setSelectedPlan] = useState(initialPlan);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const { user, refreshUser } = useAuth();
  const hasPaidAccess = (planId) => user?.has_paid_subscription && user?.active_paid_plan === planId;

  const handleContinue = async () => {
    if (!selectedPlan) {
      setError('Please select a plan');
      return;
    }
    if (['label', 'manager', 'growth', 'enterprise'].includes(selectedPlan) && !hasPaidAccess(selectedPlan)) {
      setError('Please complete payment from the Pricing page before selecting this plan.');
      return;
    }
    
    setLoading(true);
    setError('');
    
    try {
      await onboardingAPI.setPlan(selectedPlan);
      await refreshUser();
      navigate('/onboarding/profile');
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to save plan');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] py-12 px-4">
      <div className="max-w-4xl mx-auto">
        <Link to="/" className="flex items-center gap-2 mb-12" data-testid="onboarding-logo">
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
              <div className="w-8 h-8 rounded-full bg-[#0070f3] flex items-center justify-center text-white text-sm font-bold">1</div>
              <span className="text-white font-medium">Choose Plan</span>
            </div>
            <div className="flex-1 h-px bg-white/20 mx-4" />
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-gray-400 text-sm font-bold">2</div>
              <span className="text-gray-400">Profile</span>
            </div>
          </div>

          <h1 className="font-unbounded text-3xl font-bold text-white mb-2" data-testid="onboarding-plan-title">
            Choose Your Plan
          </h1>
          <p className="text-gray-400 mb-8">
            Select the plan that best fits your music career
          </p>

          {error && (
            <div className="p-3 rounded bg-red-500/10 border border-red-500/50 text-red-400 text-sm mb-6" data-testid="onboarding-error">
              {error}
            </div>
          )}

          <div className="grid md:grid-cols-2 xl:grid-cols-6 gap-6 mb-8">
            {plans.map((plan) => {
              const Icon = plan.icon;
              const isSelected = selectedPlan === plan.id;
              const requiresPaidAccess = ['label', 'manager', 'growth', 'enterprise'].includes(plan.id) && !hasPaidAccess(plan.id);
              const isDisabled = requiresPaidAccess;
              
              return (
                <div
                  key={plan.id}
                  className={`relative p-6 rounded-lg border text-left transition-all flex flex-col ${
                    isDisabled
                      ? 'border-white/10 bg-surface/95'
                      : isSelected
                      ? 'border-[#0070f3] bg-[#0070f3]/10'
                      : 'border-white/10 bg-surface hover:border-white/30'
                  }`}
                  data-testid={`plan-option-${plan.id}`}
                >
                  {isSelected && !isDisabled && (
                    <div className="absolute top-4 right-4">
                      <div className="w-6 h-6 rounded-full bg-[#0070f3] flex items-center justify-center">
                        <Check className="w-4 h-4 text-white" />
                      </div>
                    </div>
                  )}

                  <div className="w-12 h-12 rounded-lg bg-[#0070f3]/20 flex items-center justify-center mb-4">
                    <Icon className="w-6 h-6 text-[#0070f3]" />
                  </div>

                  <h3 className="font-unbounded font-bold text-white text-lg mb-1">
                    {plan.name}
                  </h3>
                  <p className="text-[#0070f3] font-semibold text-sm mb-2">{plan.price}</p>
                  <p className="text-gray-400 text-sm mb-4">{plan.description}</p>

                  <ul className="space-y-2 flex-1">
                    {plan.features.map((feature, i) => (
                      <li key={i} className="flex items-center gap-2 text-gray-300 text-sm">
                        <Check className="w-4 h-4 text-[#0070f3]" />
                        {feature}
                      </li>
                    ))}
                  </ul>

                  {isDisabled && (
                    <div className="mt-4 p-2 rounded bg-amber-500/10 border border-amber-500/30">
                      <p className="text-xs text-amber-400">{plan.disabledMessage}</p>
                    </div>
                  )}

                  <div className="mt-5 space-y-3">
                    {isDisabled ? (
                      <Link to={plan.ctaHref || '/pricing'} className="block">
                        <Button
                          type="button"
                          className="w-full bg-amber-500 text-black hover:bg-amber-400 font-semibold"
                        >
                          {plan.id === 'enterprise' ? 'Start Enterprise' : requiresPaidAccess ? 'Go to Pricing' : plan.ctaLabel}
                        </Button>
                      </Link>
                    ) : (
                      <Button
                        type="button"
                        onClick={() => setSelectedPlan(plan.id)}
                        className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white"
                      >
                        {plan.ctaLabel || 'Select Plan'}
                      </Button>
                    )}

                    {isDisabled && (
                      <p className="text-xs text-gray-400">
                        This plan is available from the pricing page.
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <Button
            onClick={handleContinue}
            disabled={loading || !selectedPlan}
            className="w-full sm:w-auto bg-[#0070f3] hover:bg-[#328bf6] text-white px-8"
            data-testid="onboarding-plan-continue"
          >
            {loading ? 'Saving...' : 'Continue'}
            <ArrowRight className="w-4 h-4 ml-2" />
          </Button>
        </motion.div>
      </div>
    </div>
  );
}
