import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { SiteFooter } from '../components/SiteFooter';
import { AnnouncementBanner } from '../components/AnnouncementBanner';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle
} from '../components/ui/dialog';
import { Music, Check, Loader2, Sparkles, Building2, Minus } from 'lucide-react';
import { motion } from 'framer-motion';
import { toast } from '../components/ui/sonner';
import { partnerAPI, paymentsAPI, planInquiryAPI, publicAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';

const plans = [
  {
    id: 'artist',
    name: 'Artist',
    price: '$0',
    period: '/year',
    tag: 'Free Forever',
    description: 'Perfect for independent artists releasing their first tracks.',
    features: [
      'Unlimited releases',
      '150+ streaming platforms',
      '90% royalties',
      'Bank withdrawals',
      'Release scheduling',
      'Spotify for Artists registered artist account access',
      'Apple Music official artist account access',
      'YouTube Official Artist Channel access',
      'Auto-generated UPC & ISRC',
      'Standard store delivery',
      'Email support'
    ],
    cta: 'Get Started',
    ctaAction: 'signup',
    popular: false
  },
  {
    id: 'partner',
    name: 'Partner',
    price: '$0',
    period: '/year',
    tag: 'Free via Application',
    description: 'For established artists with a proven catalog and growing audiences.',
    features: [
      'Everything in Artist',
      '95% royalties',
      'Priority store delivery',
      'Priority support',
      'Faster release handling'
    ],
    cta: 'Apply Now',
    ctaAction: 'partner',
    popular: true,
    note: 'Requires application approval'
  },
  {
    id: 'manager',
    name: 'Manager',
    price: '$5',
    period: '/year',
    tag: 'Roster Ready',
    description: 'Built for managers handling multiple artists, releases, and team coordination.',
    features: [
      'Multi-artist oversight',
      'Bank withdrawals',
      'Team collaboration tools',
      'Shared release workflow',
      'Priority support',
      'Centralized catalog visibility',
      'Manager-first onboarding'
    ],
    cta: 'Start Manager',
    ctaAction: 'manager_checkout',
    popular: false,
    note: 'Paid yearly plan for artist managers and boutique teams'
  },
  {
    id: 'label',
    name: 'Label',
    price: '$10',
    period: '/year',
    tag: 'Best Value',
    description: 'Run your own label with full team collaboration and custom branding.',
    features: [
      'Everything in Partner',
      '100% royalties',
      'Custom label branding (℗ & ©)',
      'Team management (Staff & Artists)',
      'Royalty split tools',
      'Dedicated support'
    ],
    cta: 'Go Pro',
    ctaAction: 'label',
    popular: false
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    price: 'Custom',
    period: '',
    tag: 'Contact Sales',
    description: 'For labels, agencies, and organizations that need custom support and scale.',
    features: [
      'Everything in Label',
      'Bank withdrawals',
      'Large roster and team support',
      'Priority release operations',
      'Dedicated account help',
      'Custom onboarding and migration',
      'Tailored workflow support'
    ],
    cta: 'Contact Sales',
    ctaAction: 'enterprise',
    popular: false,
    note: 'Custom setup for scaling catalogs and teams'
  }
];

const inquiryContent = {
  partner: {
    title: 'Apply for Partner',
    intro: 'Tell us about your music career. Partner gives you 95% royalties, faster release handling, and priority support on top of the artist tools included with every plan.',
    icon: Sparkles,
    submitLabel: 'Submit Application',
    successTitle: 'Application Submitted',
    successText: "We'll review your Partner application and follow up by email.",
  },
  enterprise: {
    title: 'Contact Sales',
    intro: 'Tell us about your organization, roster, and workflow needs. We’ll shape an Enterprise setup around your operation.',
    icon: Building2,
    submitLabel: 'Send Enterprise Inquiry',
    successTitle: 'Enterprise Inquiry Sent',
    successText: "Our team will review your needs and follow up with a tailored plan.",
  }
};

const pricingShowcasePlans = [
  {
    id: 'label',
    name: 'Label',
    price: '$10',
    period: '/year',
    badge: 'Best Value',
    badgeTone: 'border-[#0070f3]/30 text-[#9fc8ff] bg-[#0070f3]/10',
    surface: 'bg-surface-elevated',
    buttonClass: 'bg-[#0070f3] hover:bg-[#328bf6] text-white',
    description: 'Best for roster-driven teams and full label branding.',
    cta: 'Get Started',
  },
  {
    id: 'manager',
    name: 'Manager',
    price: '$5',
    period: '/year',
    badge: 'Most Popular',
    badgeTone: 'border-[#66a8ff]/30 text-[#c7ddff] bg-[#0070f3]/15',
    surface: 'bg-[#0e1626]',
    buttonClass: 'bg-[#0070f3] hover:bg-[#328bf6] text-white',
    description: 'Built for managers coordinating multiple artists.',
    cta: 'Get Started',
  },
  {
    id: 'artist',
    name: 'Artist',
    price: '$0',
    period: '/year',
    badge: 'Starter',
    badgeTone: 'border-emerald-500/30 text-emerald-300 bg-emerald-500/10',
    surface: 'bg-surface-elevated',
    buttonClass: 'bg-[#0070f3] hover:bg-[#328bf6] text-white',
    description: 'Simple distribution for solo artists and first releases.',
    cta: 'Get Started',
  },
];

const pricingShowcaseFeatures = [
  {
    label: 'Unlimited releases',
    values: {
      label: true,
      manager: true,
      artist: true,
    },
  },
  {
    label: 'Unlimited lyrics',
    values: {
      label: true,
      manager: true,
      artist: true,
    },
  },
  {
    label: 'Spotify registered artist checkmark',
    values: {
      label: true,
      manager: true,
      artist: true,
    },
  },
  {
    label: 'Create royalty splits',
    values: {
      label: true,
      manager: true,
      artist: false,
    },
  },
  {
    label: 'Access to free promotional tools',
    values: {
      label: true,
      manager: true,
      artist: true,
    },
  },
  {
    label: 'Team access and collaboration',
    values: {
      label: true,
      manager: true,
      artist: false,
    },
  },
];

const initialInquiryState = {
  instagram: '',
  spotify: '',
  youtube: '',
  listeners: '',
  companyName: '',
  website: '',
  teamSize: '',
  rosterSize: '',
  description: '',
};

function getPlanCtaAction(planId) {
  return {
    artist: 'signup',
    partner: 'partner',
    manager: 'manager_checkout',
    label: 'label',
    enterprise: 'enterprise',
  }[planId] || 'signup';
}

export default function Pricing() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, logout } = useAuth();
  const [activeInquiry, setActiveInquiry] = useState(null);
  const [inquiryLoading, setInquiryLoading] = useState(false);
  const [inquirySuccess, setInquirySuccess] = useState(false);
  const [inquiryError, setInquiryError] = useState('');
  const [checkoutPlan, setCheckoutPlan] = useState('');
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [form, setForm] = useState(initialInquiryState);
  const referralSlug = (searchParams.get('ref') || '').trim().toLowerCase();
  const referralQuery = referralSlug ? `?ref=${encodeURIComponent(referralSlug)}` : '';

  const inquiryMeta = useMemo(() => activeInquiry ? inquiryContent[activeInquiry] : null, [activeInquiry]);
  const InquiryIcon = inquiryMeta?.icon;

  useEffect(() => {
    const loadReferral = async () => {
      if (!referralSlug) return;
      try {
        const { data } = await publicAPI.getAffiliatePage(referralSlug);
        if (data?.promo_code) {
          setPromoCodeInput((current) => current || data.promo_code);
        }
      } catch (err) {
        console.error('Failed to load referral page:', err);
      }
    };

    loadReferral();
  }, [referralSlug]);

  const updateForm = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const resetInquiryState = () => {
    setInquirySuccess(false);
    setInquiryError('');
    setInquiryLoading(false);
    setForm(initialInquiryState);
  };

  const openInquiry = (planType) => {
    setActiveInquiry(planType);
    resetInquiryState();
  };

  const closeInquiry = (open) => {
    if (!open) {
      setActiveInquiry(null);
      resetInquiryState();
    }
  };

  const handleCTA = async (action) => {
    switch (action) {
      case 'signup':
        navigate(`/signup${referralQuery}`, { state: { plan: 'artist' } });
        break;
      case 'partner':
      case 'enterprise':
        openInquiry(action);
        break;
      case 'manager_checkout':
      case 'label':
        if (!user) {
          navigate(`/signup${referralQuery}`, { state: action === 'label' ? { plan: 'label' } : { from: { pathname: '/pricing', search: referralQuery } } });
          return;
        }
        setCheckoutPlan(action === 'label' ? 'label' : 'manager');
        try {
          const origin = window.location.origin;
          const plan = action === 'label' ? 'label' : 'manager';
          const { data } = await paymentsAPI.createCheckout(origin, plan, referralSlug, promoCodeInput.trim());
          if (!data?.url) {
            throw new Error('Stripe checkout did not return a redirect URL.');
          }
          window.location.href = data.url;
        } catch (err) {
          console.error('Checkout error:', err);
          if (err.response?.status === 401) {
            navigate(`/signup${referralQuery}`, { state: action === 'label' ? { plan: 'label' } : { from: { pathname: '/pricing', search: referralQuery } } });
            return;
          }
          toast.error(err.response?.data?.detail || err.message || 'We could not start Stripe checkout. Please try again.');
        } finally {
          setCheckoutPlan('');
        }
        break;
      default:
        navigate('/signup');
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const handleInquirySubmit = async () => {
    if (!activeInquiry) return;
    if (!form.description.trim()) {
      setInquiryError('Please tell us about your goals and workflow.');
      return;
    }

    setInquiryLoading(true);
    setInquiryError('');
    try {
      if (activeInquiry === 'partner') {
        await partnerAPI.apply({
          instagram: form.instagram || null,
          spotify: form.spotify || null,
          youtube: form.youtube || null,
          monthly_listeners: form.listeners ? parseInt(form.listeners, 10) : null,
          description: form.description,
        });
      } else {
        await planInquiryAPI.create({
          plan_type: activeInquiry,
          company_name: form.companyName || null,
          website: form.website || null,
          team_size: form.teamSize ? parseInt(form.teamSize, 10) : null,
          roster_size: form.rosterSize ? parseInt(form.rosterSize, 10) : null,
          monthly_listeners: form.listeners ? parseInt(form.listeners, 10) : null,
          instagram: form.instagram || null,
          spotify: form.spotify || null,
          youtube: form.youtube || null,
          description: form.description,
        });
      }
      setInquirySuccess(true);
    } catch (err) {
      setInquiryError(err.response?.data?.detail || 'Failed to submit inquiry. Please try again.');
    } finally {
      setInquiryLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a]">
      <nav className="fixed top-0 left-0 right-0 z-50 glass border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <Link to="/" className="flex items-center gap-2" data-testid="pricing-logo">
              <div className="w-8 h-8 rounded bg-[#0070f3] flex items-center justify-center">
                <Music className="w-5 h-5 text-white" />
              </div>
              <span className="font-unbounded font-bold text-white text-lg">
                The Record Base
              </span>
            </Link>
            <div className="flex items-center gap-4">
              <Link to="/news">
                <Button variant="ghost" className="text-gray-300 hover:text-white" data-testid="pricing-nav-news">
                  News
                </Button>
              </Link>
              {user ? (
                <>
                  <Link to="/dashboard">
                    <Button variant="ghost" className="text-gray-300 hover:text-white" data-testid="pricing-nav-dashboard">
                      Dashboard
                    </Button>
                  </Link>
                  <Button
                    variant="ghost"
                    className="text-gray-300 hover:text-white"
                    onClick={handleLogout}
                    data-testid="pricing-nav-logout"
                  >
                    Logout
                  </Button>
                </>
              ) : (
                <>
                  <Link to="/login">
                    <Button variant="ghost" className="text-gray-300 hover:text-white" data-testid="pricing-nav-login">
                      Login
                    </Button>
                  </Link>
                  <Link to={`/signup${referralQuery}`}>
                    <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white" data-testid="pricing-nav-signup">
                      Get Started
                    </Button>
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      </nav>

      <AnnouncementBanner />

      {referralSlug && (
        <div className="border-b border-[#0070f3]/20 bg-[#0070f3]/10 px-4 py-3 text-center text-sm text-[#c7ddff]">
          Referral code <span className="font-semibold text-white">{referralSlug.toUpperCase()}</span> will be applied automatically at checkout.
        </div>
      )}

      <section className="pt-32 pb-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >
            <h1 className="font-unbounded text-4xl sm:text-5xl font-black text-white tracking-tight mb-4" data-testid="pricing-title">
              Pricing For Every Stage Of Growth
            </h1>
            <p className="text-lg text-gray-400 max-w-3xl mx-auto">
              Start free, upgrade into structured team workflows, and scale into custom support when your roster demands it.
            </p>
          </motion.div>
        </div>
      </section>

      <section className="pb-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-surface shadow-[0_20px_70px_rgba(0,0,0,0.35)]">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(0,112,243,0.18),transparent_34%),radial-gradient(circle_at_top_right,rgba(102,168,255,0.08),transparent_28%)]" />
            <div className="relative px-5 py-8 sm:px-8 sm:py-10 text-center">
              <p className="text-sm font-medium text-[#66a8ff]">Select the plan that&apos;s best for you.</p>
              <h2 className="mt-2 font-unbounded text-2xl sm:text-4xl font-black text-white tracking-tight">
                Choose your lineup.
              </h2>
              <p className="mx-auto mt-3 max-w-2xl text-sm sm:text-base text-gray-400">
                A clean view of the plans most artists and teams start with, styled to feel like The Record Base.
              </p>
            </div>

            <div className="grid gap-4 px-4 pb-4 sm:px-6 lg:grid-cols-3 lg:gap-0 lg:px-0">
                {pricingShowcasePlans.map((plan, index) => (
                  <motion.div
                    key={plan.id}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.35, delay: index * 0.08 }}
                    className={`relative rounded-2xl border border-white/10 p-5 sm:p-6 ${plan.surface} ${
                      index === 1 ? 'lg:scale-[1.02] lg:z-10 lg:shadow-[0_18px_50px_rgba(0,0,0,0.28)]' : ''
                    } ${index !== pricingShowcasePlans.length - 1 ? 'lg:border-r-0' : ''}`}
                  >
                    <div className="flex items-center justify-center">
                      <span className={`inline-flex rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] ${plan.badgeTone}`}>
                        {plan.badge}
                      </span>
                    </div>
                    <div className="mt-4 text-center">
                      <h3 className="font-unbounded text-2xl font-black text-white">{plan.name}</h3>
                      <p className="mt-4 text-sm text-gray-400">Starting at</p>
                      <div className="mt-1 flex items-baseline justify-center gap-1">
                        <span className="font-unbounded text-4xl font-black text-white">{plan.price}</span>
                        <span className="text-sm text-gray-400">{plan.period}</span>
                      </div>
                      <p className="mt-2 text-sm text-gray-400">{plan.description}</p>
                    </div>
                    <div className="mt-5">
                      <Button
                        onClick={() => handleCTA(getPlanCtaAction(plan.id))}
                        className={`w-full rounded-xl py-6 text-sm font-semibold shadow-none ${plan.buttonClass}`}
                        data-testid={`showcase-${plan.id}-cta`}
                      >
                        {plan.cta}
                      </Button>
                    </div>
                  </motion.div>
                ))}
              </div>

              <div className="border-t border-white/10">
                <div className="grid grid-cols-[1.3fr_repeat(3,minmax(0,1fr))] bg-black/20 text-xs font-semibold uppercase tracking-[0.18em] text-gray-400">
                  <div className="px-4 py-4 sm:px-6">Recommended for</div>
                  <div className="px-4 py-4 text-center sm:px-6">Label</div>
                  <div className="px-4 py-4 text-center sm:px-6 bg-[#0070f3]/10 text-[#c7ddff]">Manager</div>
                  <div className="px-4 py-4 text-center sm:px-6">Artist</div>
                </div>

                {pricingShowcaseFeatures.map((feature, index) => (
                  <div
                    key={feature.label}
                    className={`grid grid-cols-[1.3fr_repeat(3,minmax(0,1fr))] border-t border-white/10 ${
                      index % 2 === 0 ? 'bg-surface' : 'bg-surface-elevated/70'
                    }`}
                  >
                    <div className="px-4 py-4 text-sm font-medium text-white sm:px-6">
                      {feature.label}
                    </div>
                    {['label', 'manager', 'artist'].map((planId) => (
                      <div
                        key={`${feature.label}-${planId}`}
                        className={`px-4 py-4 text-center sm:px-6 ${planId === 'manager' ? 'bg-[#0070f3]/10' : ''}`}
                      >
                        {feature.values[planId] ? (
                          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white">
                            <Check className="h-3.5 w-3.5" />
                          </span>
                        ) : (
                          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-200 text-slate-500">
                            <Minus className="h-3.5 w-3.5" />
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="py-20 border-t border-white/10">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="font-unbounded text-2xl font-bold text-white text-center mb-12" data-testid="faq-title">
            Frequently Asked Questions
          </h2>

          <div className="space-y-6">
            {[
              {
                q: 'Is the Artist plan really free?',
                a: 'Yes. Artist is completely free and gives independent artists unlimited releases, standard delivery, 90% royalties, bank withdrawals, release scheduling, Spotify for Artists access, Apple Music official artist access, and YouTube Official Artist Channel access.',
              },
              {
                q: "What's the difference between Partner and Manager?",
                a: 'Partner is for established artists who want better royalties and faster release support. Manager is for people overseeing multiple artists and team workflows. Release scheduling, Spotify for Artists access, Apple Music official artist access, and YouTube Official Artist Channel access are included on every plan.',
              },
              {
                q: 'What does the Label plan include?',
                a: 'Label gives you 100% royalties, custom branding, team management, and royalty split tools for a yearly Stripe subscription.',
              },
              {
                q: 'How does Enterprise work?',
                a: 'Enterprise is a tailored setup for labels, agencies, and roster-heavy operations that need custom support, onboarding, and workflow help.',
              },
              {
                q: 'Can I upgrade later?',
                a: 'Yes. You can start on a lower tier and move into Label, Manager, or Enterprise as your operation grows.',
              }
            ].map((faq, i) => (
              <div key={i} className="border-b border-white/10 pb-6" data-testid={`faq-${i}`}>
                <h3 className="font-semibold text-white mb-2">{faq.q}</h3>
                <p className="text-gray-400 text-sm">{faq.a}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <SiteFooter />

      <Dialog open={!!activeInquiry} onOpenChange={closeInquiry}>
        <DialogContent className="bg-surface border-white/10 max-w-md">
          {inquiryMeta && (
            <>
              <DialogHeader>
                <div className="flex items-center gap-3 mb-2">
                  <div className="w-10 h-10 rounded-lg bg-[#0070f3]/20 flex items-center justify-center">
                    {InquiryIcon && <InquiryIcon className="w-5 h-5 text-[#0070f3]" />}
                  </div>
                  <DialogTitle className="text-white font-unbounded">
                    {inquiryMeta.title}
                  </DialogTitle>
                </div>
              </DialogHeader>

              {inquirySuccess ? (
                <div className="text-center py-6">
                  <div className="w-16 h-16 rounded-full bg-emerald-500/20 flex items-center justify-center mx-auto mb-4">
                    <Check className="w-8 h-8 text-emerald-400" />
                  </div>
                  <h3 className="text-white font-semibold text-lg mb-2">{inquiryMeta.successTitle}</h3>
                  <p className="text-gray-400 text-sm">{inquiryMeta.successText}</p>
                  <Button onClick={() => closeInquiry(false)} className="mt-4 bg-[#0070f3] text-white">
                    Close
                  </Button>
                </div>
              ) : (
                <div className="space-y-4 mt-2">
                  {inquiryError && (
                    <div className="p-3 rounded bg-red-500/10 border border-red-500/50 text-red-400 text-sm" data-testid="plan-inquiry-error">
                      {inquiryError}
                    </div>
                  )}

                  <p className="text-gray-400 text-sm">
                    {inquiryMeta.intro}
                  </p>

                  {(activeInquiry === 'partner' || activeInquiry === 'manager' || activeInquiry === 'enterprise') && (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <Label className="text-gray-400 text-xs">Instagram</Label>
                        <Input value={form.instagram} onChange={(e) => updateForm('instagram', e.target.value)} placeholder="@username" className="mt-1 bg-surface-elevated border-white/10 text-white text-sm" />
                      </div>
                      <div>
                        <Label className="text-gray-400 text-xs">Spotify Profile</Label>
                        <Input value={form.spotify} onChange={(e) => updateForm('spotify', e.target.value)} placeholder="spotify:artist:..." className="mt-1 bg-surface-elevated border-white/10 text-white text-sm" />
                      </div>
                    </div>
                  )}

                  {(activeInquiry === 'partner' || activeInquiry === 'manager' || activeInquiry === 'enterprise') && (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <Label className="text-gray-400 text-xs">YouTube Channel</Label>
                        <Input value={form.youtube} onChange={(e) => updateForm('youtube', e.target.value)} placeholder="Channel URL" className="mt-1 bg-surface-elevated border-white/10 text-white text-sm" />
                      </div>
                      <div>
                        <Label className="text-gray-400 text-xs">Monthly Listeners</Label>
                        <Input type="number" value={form.listeners} onChange={(e) => updateForm('listeners', e.target.value)} placeholder="e.g. 5000" className="mt-1 bg-surface-elevated border-white/10 text-white text-sm" />
                      </div>
                    </div>
                  )}

                  {(activeInquiry === 'manager' || activeInquiry === 'enterprise') && (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <Label className="text-gray-400 text-xs">Company / Brand</Label>
                        <Input value={form.companyName} onChange={(e) => updateForm('companyName', e.target.value)} placeholder="Your company name" className="mt-1 bg-surface-elevated border-white/10 text-white text-sm" />
                      </div>
                      <div>
                        <Label className="text-gray-400 text-xs">Website</Label>
                        <Input value={form.website} onChange={(e) => updateForm('website', e.target.value)} placeholder="https://..." className="mt-1 bg-surface-elevated border-white/10 text-white text-sm" />
                      </div>
                    </div>
                  )}

                  {(activeInquiry === 'manager' || activeInquiry === 'enterprise') && (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <Label className="text-gray-400 text-xs">Team Size</Label>
                        <Input type="number" value={form.teamSize} onChange={(e) => updateForm('teamSize', e.target.value)} placeholder="e.g. 4" className="mt-1 bg-surface-elevated border-white/10 text-white text-sm" />
                      </div>
                      <div>
                        <Label className="text-gray-400 text-xs">Roster Size</Label>
                        <Input type="number" value={form.rosterSize} onChange={(e) => updateForm('rosterSize', e.target.value)} placeholder="e.g. 12" className="mt-1 bg-surface-elevated border-white/10 text-white text-sm" />
                      </div>
                    </div>
                  )}

                  <div>
                    <Label className="text-gray-400 text-xs">Tell us about your goals *</Label>
                    <Textarea value={form.description} onChange={(e) => updateForm('description', e.target.value)} placeholder="Describe your catalog, team, workflow, and what you need from The Record Base..." className="mt-1 bg-surface-elevated border-white/10 text-white text-sm h-24 resize-none" />
                  </div>

                  <Button onClick={handleInquirySubmit} disabled={inquiryLoading} className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white" data-testid="plan-inquiry-submit-btn">
                    {inquiryLoading ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Submitting...</> : inquiryMeta.submitLabel}
                  </Button>
                </div>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
