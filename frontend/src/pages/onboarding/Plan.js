import { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { Button } from '../../components/ui/button';
import { Music, Mic2, Users, Building2, ArrowRight, Check, KeyRound } from 'lucide-react';
import { motion } from 'framer-motion';
import { onboardingAPI } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { PLAN_CATALOG, PUBLIC_PAID_PLANS } from '../../lib/entitlements';
import ManualReviewNotice from '../../components/ManualReviewNotice';
import { isManualReviewActive } from '../../lib/manualReview';

const SELECTIVE_PLAN_IDS = new Set(['trb_core', 'trb_grow', 'trb_select']);

const plans = [
  {
    id: 'artist',
    name: PLAN_CATALOG.artist.label,
    icon: Mic2,
    price: PLAN_CATALOG.artist.price,
    description: 'Free launch path for one artist',
    features: ['1 artist', 'Spotify, Apple Music, and YouTube only', '90% royalties', 'Forced TRB label'],
    ctaLabel: 'Select Artist',
  },
  {
    id: 'musician',
    name: PLAN_CATALOG.musician.label,
    icon: Mic2,
    price: PLAN_CATALOG.musician.price,
    description: 'One artist with all-store distribution',
    features: ['1 artist', 'All stores', '100% royalties', 'Forced TRB label'],
    disabledMessage: 'Complete checkout from the Pricing page',
    ctaLabel: 'Buy Musician',
    ctaHref: '/pricing',
  },
  {
    id: 'trb_core',
    name: PLAN_CATALOG.trb_core.label,
    icon: Music,
    price: PLAN_CATALOG.trb_core.price,
    description: 'Selective TRB Select imprint access',
    features: ['Unlimited artists', 'All stores', '100% royalties', 'Provided to YouTube by TRB Select'],
    selectiveOnly: true,
    disabledMessage: 'Request more info from the Pricing page',
    ctaLabel: 'Learn More',
    ctaHref: '/pricing',
  },
  {
    id: 'trb_grow',
    name: PLAN_CATALOG.trb_grow.label,
    icon: Music,
    price: PLAN_CATALOG.trb_grow.price,
    description: 'Selective TRB Select imprint with growth support',
    features: ['Unlimited artists', 'All stores', 'Priority handling', 'Growth prep'],
    selectiveOnly: true,
    disabledMessage: 'Request more info from the Pricing page',
    ctaLabel: 'Learn More',
    ctaHref: '/pricing',
  },
  {
    id: 'trb_select',
    name: PLAN_CATALOG.trb_select.label,
    icon: Users,
    price: PLAN_CATALOG.trb_select.price,
    description: 'Select roster support under TRB Select',
    features: ['Unlimited artists', 'All stores', 'Priority handling', 'Select roster support'],
    selectiveOnly: true,
    disabledMessage: 'Request more info from the Pricing page',
    ctaLabel: 'Learn More',
    ctaHref: '/pricing',
  },
  {
    id: 'musician_pro',
    name: PLAN_CATALOG.musician_pro.label,
    icon: Users,
    price: PLAN_CATALOG.musician_pro.price,
    description: 'Small roster with custom label identity',
    features: ['5 artists', 'All stores', '100% royalties', 'Custom label name'],
    disabledMessage: 'Complete checkout from the Pricing page',
    ctaLabel: 'Buy Musician Pro',
    ctaHref: '/pricing',
  },
  {
    id: 'label',
    name: PLAN_CATALOG.label.label,
    icon: Building2,
    price: PLAN_CATALOG.label.price,
    description: 'Run an unlimited label roster',
    features: ['Unlimited artists', 'All stores', '100% royalties', 'Custom branding'],
    disabledMessage: 'Complete checkout from the Pricing page',
    ctaLabel: 'Buy Label',
    ctaHref: '/pricing',
  },
  {
    id: 'api_portal',
    name: PLAN_CATALOG.api_portal.label,
    icon: KeyRound,
    price: PLAN_CATALOG.api_portal.price,
    description: 'Technical release workflows with API access',
    features: ['5 artists', '1 primary label node', 'Direct API keys', 'Ingestion rails'],
    disabledMessage: 'Complete checkout from the Pricing page',
    ctaLabel: 'Buy API Portal',
    ctaHref: '/pricing',
  },
  {
    id: 'enterprise',
    name: PLAN_CATALOG.enterprise.label,
    icon: Building2,
    price: PLAN_CATALOG.enterprise.price,
    description: 'White-label service for agencies and labels at scale',
    features: ['Unlimited artists', 'White-label matrix', 'Private portal', 'Dedicated queue'],
    disabledMessage: 'Start the enterprise application to continue',
    ctaLabel: 'Start Enterprise',
    ctaHref: '/onboarding/enterprise',
  }
];

export default function OnboardingPlan() {
  const location = useLocation();
  const requestedInitialPlan = location.state?.selectedPlan || '';
  const initialPlan = SELECTIVE_PLAN_IDS.has(requestedInitialPlan) ? '' : requestedInitialPlan;
  const [selectedPlan, setSelectedPlan] = useState(initialPlan);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const { user, refreshUser } = useAuth();
  const manualReviewLocked = isManualReviewActive(user);
  const hasPaidAccess = (planId) => user?.has_paid_subscription && user?.active_paid_plan === planId;
  const paidPlans = [...PUBLIC_PAID_PLANS, 'enterprise'];

  const handleContinue = async () => {
    if (!selectedPlan) {
      setError('Please select a plan');
      return;
    }
    if (manualReviewLocked) {
      setError('Your account is under review. Plan selection is locked for now.');
      return;
    }
    if (paidPlans.includes(selectedPlan) && !hasPaidAccess(selectedPlan)) {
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
            Select the plan that best fits your release workflow
          </p>

          {error && (
            <div className="p-3 rounded bg-red-500/10 border border-red-500/50 text-red-400 text-sm mb-6" data-testid="onboarding-error">
              {error}
            </div>
          )}
          {manualReviewLocked && <ManualReviewNotice user={user} className="mb-6" />}

          <div className="grid md:grid-cols-2 xl:grid-cols-6 gap-6 mb-8">
            {plans.map((plan) => {
              const Icon = plan.icon;
              const isSelected = selectedPlan === plan.id;
              const requiresPaidAccess = paidPlans.includes(plan.id) && !hasPaidAccess(plan.id);
              const isSelectiveOnly = Boolean(plan.selectiveOnly);
              const isDisabled = manualReviewLocked || requiresPaidAccess || isSelectiveOnly;
              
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
                      <Link to={manualReviewLocked ? '#' : (plan.ctaHref || '/pricing')} className="block">
                        <Button
                          type="button"
                          disabled={manualReviewLocked}
                          className="w-full bg-amber-500 text-black hover:bg-amber-400 font-semibold"
                        >
                          {manualReviewLocked ? 'Locked' : plan.id === 'enterprise' ? 'Start Enterprise' : requiresPaidAccess ? 'Go to Pricing' : plan.ctaLabel}
                        </Button>
                      </Link>
                    ) : (
                      <Button
                        type="button"
                        onClick={() => setSelectedPlan(plan.id)}
                        disabled={manualReviewLocked}
                        className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white"
                      >
                        {plan.ctaLabel || 'Select Plan'}
                      </Button>
                    )}

                    {isDisabled && (
                      <p className="text-xs text-gray-400">
                        {isSelectiveOnly ? 'This plan is selective and opens from the pricing page.' : 'This plan is available from the pricing page.'}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <Button
            onClick={handleContinue}
            disabled={manualReviewLocked || loading || !selectedPlan}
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
