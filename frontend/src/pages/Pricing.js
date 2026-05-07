import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { SiteFooter } from '../components/SiteFooter';
import { AnnouncementBanner } from '../components/AnnouncementBanner';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle
} from '../components/ui/dialog';
import { Check, Loader2, Sparkles, Building2, Minus, ArrowRight, Workflow } from 'lucide-react';
import { motion } from 'framer-motion';
import { toast } from '../components/ui/sonner';
import { partnerAPI, paymentsAPI, planInquiryAPI, publicAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { PublicSiteNav } from '../components/PublicSiteNav';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { createBreadcrumbSchema } from '../lib/seo';
import { publicTestimonials, trustStats } from '../lib/publicProof';

const planComparisonOrder = ['artist', 'partner', 'manager', 'growth', 'label', 'enterprise'];
const suiteLayerOrder = ['launch', 'operations', 'team'];

const planDisplayNames = {
  manager: 'Artist+',
  growth: 'Growth',
};

function formatPlanName(planId) {
  return planDisplayNames[planId] || planId.charAt(0).toUpperCase() + planId.slice(1);
}

const audienceGuides = [
  {
    eyebrow: 'Artists',
    title: 'Start free',
    body: 'Use Artist when you want broad distribution and the core release tools without committing to a paid stack first.',
    planId: 'artist',
    cta: 'Jump to Artist',
  },
  {
    eyebrow: 'Growing creators',
    title: 'Add more control',
    body: 'Use Artist+ or Growth when your launches need templates, reminders, analytics, and stronger release visibility.',
    planId: 'growth',
    cta: 'Jump to Growth',
  },
  {
    eyebrow: 'Labels and teams',
    title: 'Run a roster',
    body: 'Use Label or Enterprise when branding, splits, permissions, migration, and shared workflow matter.',
    planId: 'label',
    cta: 'Jump to Label',
  },
];

const planPerks = {
  artist: [
    'Unlimited releases',
    'Unlimited lyrics',
    '450+ streaming platforms',
    '90% royalties',
    'Bank withdrawals',
    'Release scheduling',
    'Spotify for Artists access',
    'Apple Music artist access',
    'YouTube Official Artist Channel access',
    'Auto-generated UPC & ISRC',
    'Standard store delivery',
    'Smart links and pre-save pages',
    'Fan capture tools',
    'Email support',
  ],
  partner: [
    'Everything in Artist',
    '95% royalties',
    'Priority store delivery',
    'Priority support',
    'Faster release handling',
    'Application review priority',
    'Release troubleshooting help',
    'Smart links and pre-save pages',
    'Fan capture tools',
    'Spotify for Artists access',
    'Apple Music artist access',
    'YouTube Official Artist Channel access',
    'Bank withdrawals',
    'Standard store delivery',
    'Email support',
  ],
  manager: [
    'Everything in Artist',
    'Custom artist page styling',
    'Saved upload defaults',
    'Reusable release templates',
    'Metadata reuse',
    'Release reminders',
    'Basic priority support',
    'Smart links and pre-save pages',
    'Fan capture tools',
    'Spotify for Artists access',
    'Apple Music artist access',
    'YouTube Official Artist Channel access',
    'Bank withdrawals',
    'Email support',
  ],
  growth: [
    'Everything in Artist+',
    'Enhanced analytics',
    'Daily streaming stats',
    'Saved release templates',
    'Metadata reuse',
    'Release reminders',
    'Priority support',
    'Priority store delivery',
    'Smart links and pre-save pages',
    'Fan capture tools',
    'Profile customization',
    'Spotify for Artists access',
    'Apple Music artist access',
    'YouTube Official Artist Channel access',
    'Bank withdrawals',
    'Email support',
  ],
  label: [
    'Everything in Artist+',
    '100% royalties',
    'Custom label branding (℗ & ©)',
    'Team management for staff and artists',
    'Royalty split tools',
    'Custom P-Line and C-Line',
    'Label name on storefronts',
    'Dedicated support',
    'Label onboarding and setup',
    'Priority release handling',
    'Smart links and pre-save pages',
    'Fan capture tools',
    'Spotify for Artists access',
    'Apple Music artist access',
    'YouTube Official Artist Channel access',
    'Bank withdrawals',
    'Release scheduling',
    'Centralized catalog visibility',
    'Shared release workflow',
  ],
  enterprise: [
    'Everything in Label',
    'Dedicated account help',
    'Custom onboarding and migration',
    'Tailored workflow support',
    'Large roster support',
    'Priority release operations',
    'Custom implementation planning',
    'Enterprise support path',
    'Roster-level team management',
    'Royalty split tools',
    'Custom label branding (℗ & ©)',
    'Custom P-Line and C-Line',
    'Label name on storefronts',
    'Smart links and pre-save pages',
    'Fan capture tools',
    'Spotify for Artists access',
    'Apple Music artist access',
    'YouTube Official Artist Channel access',
    'Bank withdrawals',
    'Release scheduling',
    'Centralized catalog visibility',
    'Shared release workflow',
    'Priority support',
    'Email support',
  ],
};

const pricingShowcasePlans = [
  {
    id: 'artist',
    name: 'Artist',
    price: '$0',
    period: '/year',
    badge: 'Starter',
    badgeTone: 'border-emerald-500/30 text-emerald-300 bg-emerald-500/10',
    surface: 'bg-surface-elevated',
    buttonClass: 'bg-[#0070f3] hover:bg-[#328bf6] text-white',
    description: 'Perfect for independent artists releasing their first tracks.',
    cta: 'Get Started',
    ctaAction: 'signup',
    layer: 'launch',
    bestFor: 'First releases and simple distribution',
    solves: 'Get music out fast with smart links and pre-save included.',
    features: planPerks.artist,
  },
  {
    id: 'partner',
    name: 'Partner',
    price: '$0',
    period: '/year',
    badge: 'Application',
    badgeTone: 'border-[#66a8ff]/30 text-[#c7ddff] bg-[#0070f3]/15',
    surface: 'bg-[#0e1626]',
    buttonClass: 'bg-[#0070f3] hover:bg-[#328bf6] text-white',
    description: 'For established artists with a proven catalog and growing audiences.',
    cta: 'Apply Now',
    ctaAction: 'partner',
    layer: 'launch',
    bestFor: 'Artists who need better royalties and faster release help',
    solves: 'Add priority handling without moving into a full team stack.',
    features: planPerks.partner,
  },
  {
    id: 'manager',
    name: 'Artist+',
    price: '$5',
    period: '/year',
    badge: 'Light Upgrade',
    badgeTone: 'border-sky-500/30 text-sky-200 bg-sky-500/10',
    surface: 'bg-surface-elevated',
    buttonClass: 'bg-[#0070f3] hover:bg-[#328bf6] text-white',
    description: 'A light annual upgrade for artists who want a few extra conveniences.',
    cta: 'Start Artist+',
    ctaAction: 'manager_checkout',
    layer: 'operations',
    bestFor: 'Artists who want more release control',
    solves: 'Add templates, reminders, and reusable workflow without overcomplicating the stack.',
    features: planPerks.manager,
  },
  {
    id: 'growth',
    name: 'Growth',
    price: '$7',
    period: '/year',
    badge: 'Creator',
    badgeTone: 'border-violet-500/30 text-violet-200 bg-violet-500/10',
    surface: 'bg-[#0f1522]',
    buttonClass: 'bg-violet-500 hover:bg-violet-400 text-black',
    description: 'A step up for creators who want analytics, release control, and stronger support.',
    cta: 'Start Growth',
    ctaAction: 'growth_checkout',
    layer: 'operations',
    bestFor: 'Creators who want release visibility and stronger analytics',
    solves: 'Move from simple distribution into a more operational launch workflow.',
    features: planPerks.growth,
  },
  {
    id: 'label',
    name: 'Label',
    price: '$10',
    period: '/year',
    badge: 'Best Value',
    badgeTone: 'border-[#0070f3]/30 text-[#9fc8ff] bg-[#0070f3]/10',
    surface: 'bg-[#0f1726]',
    buttonClass: 'bg-[#0070f3] hover:bg-[#328bf6] text-white',
    description: 'Run your own label with full team collaboration and custom branding.',
    cta: 'Go Pro',
    ctaAction: 'label',
    layer: 'team',
    bestFor: 'Labels, managers, and roster operators',
    solves: 'Unlock branding, splits, staff access, and a roster-ready release system.',
    features: planPerks.label,
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    price: '$100',
    period: '/month',
    badge: 'White-Label',
    badgeTone: 'border-amber-500/30 text-amber-200 bg-amber-500/10',
    surface: 'bg-surface-elevated',
    buttonClass: 'bg-amber-500 hover:bg-amber-400 text-black',
    description: 'For labels and agencies that want a white-label portal, migration support, and a private branded experience.',
    cta: 'Book Enterprise Demo',
    ctaAction: 'book_demo',
    layer: 'team',
    bestFor: 'Larger rosters, migrations, and white-label operations',
    solves: 'Add private support, custom onboarding, and a more hands-on setup.',
    features: planPerks.enterprise,
  },
];

const suiteLayerMeta = {
  launch: {
    label: 'Launch Layer',
    description: 'Smart links, pre-save, public release pages, and the fastest way to get music moving.',
    route: '/features/smart-links',
  },
  operations: {
    label: 'Operations Layer',
    description: 'Release command center, approvals, campaign kits, and the visibility needed for more serious launches.',
    route: '/features/release-command-center',
  },
  team: {
    label: 'Team Layer',
    description: 'Branding, team management, bulk upload, and more hands-on support for roster teams.',
    route: '/features/team-workflow',
  },
};

const inquiryContent = {
  partner: {
    title: 'Apply for Partner',
    intro: 'Tell us about your music career. Partner gives you 95% royalties, faster release handling, and priority support on top of the artist tools included with every plan.',
    icon: Sparkles,
    submitLabel: 'Submit Application',
    successTitle: 'Application Submitted',
    successText: "We'll review your Partner application and follow up by email.",
  },
  manager: {
    title: 'Talk About Manager',
    intro: 'Share your roster setup and release process. We’ll review how the manager path fits your team structure and launch cadence.',
    icon: Workflow,
    submitLabel: 'Send Inquiry',
    successTitle: 'Inquiry Submitted',
    successText: "We'll review your manager inquiry and follow up by email.",
  },
  enterprise: {
    title: 'Book an Enterprise Demo',
    intro: 'Tell us about your roster size, migration needs, and white-label goals so we can route you to the right enterprise walkthrough.',
    icon: Building2,
    submitLabel: 'Send Request',
    successTitle: 'Demo Request Submitted',
    successText: "We'll review your enterprise demo request and follow up by email.",
  },
};

const pricingShowcaseFeatures = [
  {
    label: 'Unlimited releases',
    values: { artist: true, partner: true, manager: true, growth: true, label: true, enterprise: true },
  },
  {
    label: 'Unlimited lyrics',
    values: { artist: true, partner: true, manager: true, growth: true, label: true, enterprise: true },
  },
  {
    label: '450+ streaming platforms',
    values: { artist: true, partner: true, manager: true, growth: true, label: true, enterprise: true },
  },
  {
    label: 'Spotify, Apple Music, and YouTube artist access',
    values: { artist: true, partner: true, manager: true, growth: true, label: true, enterprise: true },
  },
  {
    label: 'Bank withdrawals',
    values: { artist: true, partner: true, manager: true, growth: true, label: true, enterprise: true },
  },
  {
    label: 'Priority store delivery',
    values: { artist: false, partner: true, manager: false, growth: true, label: true, enterprise: true },
  },
  {
    label: 'Priority support',
    values: { artist: false, partner: true, manager: true, growth: true, label: true, enterprise: true },
  },
  {
    label: 'Multi-artist oversight',
    values: { artist: false, partner: false, manager: true, growth: false, label: true, enterprise: true },
  },
  {
    label: 'Team collaboration tools',
    values: { artist: false, partner: false, manager: true, growth: false, label: true, enterprise: true },
  },
  {
    label: 'Custom branding',
    values: { artist: false, partner: false, manager: false, growth: false, label: true, enterprise: true },
  },
  {
    label: 'Royalty split tools',
    values: { artist: false, partner: false, manager: false, growth: false, label: true, enterprise: true },
  },
  {
    label: 'Custom onboarding and migration',
    values: { artist: false, partner: false, manager: false, growth: false, label: false, enterprise: true },
  },
  {
    label: 'Daily streaming stats',
    values: { artist: false, partner: false, manager: false, growth: true, label: true, enterprise: true },
  },
  {
    label: 'Saved release templates',
    values: { artist: false, partner: false, manager: true, growth: true, label: true, enterprise: true },
  },
  {
    label: 'Release reminders',
    values: { artist: false, partner: false, manager: true, growth: true, label: true, enterprise: true },
  },
  {
    label: 'Profile customization',
    values: { artist: false, partner: false, manager: true, growth: true, label: true, enterprise: true },
  },
];

const competitorComparisonRows = [
  {
    label: 'Distribution and delivery',
    typicalCompetitor: 'Usually handles uploads only',
    patchworkStack: 'Split across multiple tools',
    theRecordBase: 'Built into one release workflow',
  },
  {
    label: 'Artist page and fan capture',
    typicalCompetitor: 'Often a separate add-on',
    patchworkStack: 'Requires extra software',
    theRecordBase: 'Included in the same product flow',
  },
  {
    label: 'Team collaboration',
    typicalCompetitor: 'Limited or paid extra',
    patchworkStack: 'Manual coordination across apps',
    theRecordBase: 'Artist+, Label, and Enterprise ready',
  },
  {
    label: 'Custom branding',
    typicalCompetitor: 'Usually reserved for higher tiers',
    patchworkStack: 'Managed manually by the team',
    theRecordBase: 'Available on Label and Enterprise',
  },
  {
    label: 'Analytics and release control',
    typicalCompetitor: 'Basic reports only',
    patchworkStack: 'Limited visibility across apps',
    theRecordBase: 'Growth, Label, and Enterprise ready',
  },
  {
    label: 'Royalty split tools',
    typicalCompetitor: 'Add-on or external process',
    patchworkStack: 'Built outside the distributor',
    theRecordBase: 'Included on Label and Enterprise',
  },
  {
    label: 'Enterprise support',
    typicalCompetitor: 'Dedicated help is rare',
    patchworkStack: 'Requires a custom services contract',
    theRecordBase: 'Dedicated onboarding, migration, and account help',
  },
];

const initialInquiryState = {
  contactName: '',
  contactEmail: '',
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
    growth: 'growth_checkout',
    label: 'label',
    enterprise: 'book_demo',
  }[planId] || 'signup';
}

function getApiErrorMessage(err, fallback) {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((item) => item?.msg || item?.message || JSON.stringify(item))
      .filter(Boolean)
      .join(' ');
  }
  if (detail && typeof detail === 'object') {
    return detail.msg || detail.message || JSON.stringify(detail);
  }
  return err?.message || fallback;
}

export default function Pricing() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { user, logout } = useAuth();
  const [activeInquiry, setActiveInquiry] = useState(null);
  const [inquiryLoading, setInquiryLoading] = useState(false);
  const [inquirySuccess, setInquirySuccess] = useState(false);
  const [inquiryError, setInquiryError] = useState('');
  const [checkoutPlan, setCheckoutPlan] = useState('');
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [form, setForm] = useState(initialInquiryState);
  const planRefs = useRef({});
  const referralSlug = (searchParams.get('ref') || '').trim().toLowerCase();
  const referralQuery = referralSlug ? `?ref=${encodeURIComponent(referralSlug)}` : '';

  const inquiryMeta = useMemo(() => activeInquiry ? inquiryContent[activeInquiry] : null, [activeInquiry]);
  const InquiryIcon = inquiryMeta?.icon;
  const locationState = location.state || {};

  useDocumentMeta({
    title: 'Pricing | The Record Base',
    description: 'Choose pricing by what you actually need: release tools, more control, or full team features. Compare plans for fan growth, branding, and roster management.',
    canonicalPath: '/pricing',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Pricing', path: '/pricing' },
    ]),
  });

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

  const openInquiry = useCallback((planType) => {
    setActiveInquiry(planType);
    resetInquiryState();
  }, []);

  useEffect(() => {
    if (locationState.openInquiry && inquiryContent[locationState.openInquiry]) {
      openInquiry(locationState.openInquiry);
    }
  }, [locationState.openInquiry, openInquiry]);

  useEffect(() => {
    if (!locationState.focusPlan) return;
    const el = planRefs.current[locationState.focusPlan];
    if (!el) return;
    const timer = window.setTimeout(() => {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [locationState.focusPlan]);

  const closeInquiry = (open) => {
    if (!open) {
      setActiveInquiry(null);
      resetInquiryState();
    }
  };

  const focusPlan = (planId) => {
    const el = planRefs.current[planId];
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleCTA = async (action) => {
    switch (action) {
      case 'signup':
        navigate(`/signup${referralQuery}`, { state: { plan: 'artist' } });
        break;
      case 'partner':
        openInquiry(action);
        break;
      case 'enterprise_checkout':
        if (!user) {
          navigate(`/signup${referralQuery}`, { state: { plan: 'enterprise' } });
          return;
        }
        navigate(`/onboarding/enterprise${referralQuery}`);
        break;
      case 'book_demo':
        navigate('/book-demo');
        break;
      case 'manager_checkout':
      case 'growth_checkout':
      case 'label':
        if (!user) {
          navigate(`/signup${referralQuery}`, {
            state: action === 'label'
              ? { plan: 'label' }
              : action === 'growth_checkout'
                ? { plan: 'growth' }
                : { from: { pathname: '/pricing', search: referralQuery } },
          });
          return;
        }
        setCheckoutPlan(action === 'label' ? 'label' : action === 'growth_checkout' ? 'growth' : 'manager');
        try {
          const origin = window.location.origin;
          const plan = action === 'label' ? 'label' : action === 'growth_checkout' ? 'growth' : 'manager';
          const { data } = await paymentsAPI.createCheckout(origin, plan, referralSlug, promoCodeInput.trim());
          if (!data?.url) {
            throw new Error('Stripe checkout did not return a redirect URL.');
          }
          window.location.href = data.url;
        } catch (err) {
          console.error('Checkout error:', err);
          if (err.response?.status === 401) {
            navigate(`/signup${referralQuery}`, {
              state: action === 'label'
                ? { plan: 'label' }
                : action === 'growth_checkout'
                  ? { plan: 'growth' }
                  : { from: { pathname: '/pricing', search: referralQuery } },
            });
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
    if (activeInquiry === 'partner' && !user && (!form.contactName.trim() || !form.contactEmail.trim())) {
      setInquiryError('Please add your name and email so we can follow up.');
      return;
    }

    setInquiryLoading(true);
    setInquiryError('');
    try {
      if (activeInquiry === 'partner') {
        await partnerAPI.apply({
          contact_name: form.contactName || null,
          contact_email: form.contactEmail || null,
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
      setInquiryError(getApiErrorMessage(err, 'Failed to submit inquiry. Please try again.'));
    } finally {
      setInquiryLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a]">
      <PublicSiteNav
        logoTestId="pricing-logo"
        extraLinks={[
          { to: '/artists', label: 'For Artists', testId: 'pricing-nav-artists' },
          { to: '/labels', label: 'For Labels', testId: 'pricing-nav-labels' },
          { to: '/compare', label: 'Compare', testId: 'pricing-nav-compare' },
          { to: '/why-switch', label: 'Why Switch', testId: 'pricing-nav-why-switch' },
          { to: '/pricing', label: 'Pricing', testId: 'pricing-nav-pricing' },
        ]}
        trailing={user ? (
          <div className="hidden items-center gap-2 md:flex">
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
          </div>
        ) : (
          <div className="hidden items-center gap-2 md:flex">
            <Link to="/login">
              <Button variant="ghost" className="text-gray-300 hover:text-white" data-testid="pricing-nav-login">
                Login
              </Button>
            </Link>
            <Link to={`/signup${referralQuery}`} state={{ plan: 'artist' }}>
              <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white" data-testid="pricing-nav-signup">
                Get Started
              </Button>
            </Link>
          </div>
        )}
        mobileFooter={user ? (
          <div className="grid gap-3">
            <Link to="/dashboard">
              <Button variant="outline" className="w-full border-white/10 bg-white/5 text-white hover:bg-white/10">
                Dashboard
              </Button>
            </Link>
            <Button
              variant="outline"
              className="w-full border-white/10 bg-white/5 text-white hover:bg-white/10"
              onClick={handleLogout}
            >
              Logout
            </Button>
          </div>
        ) : (
          <div className="grid gap-3">
            <Link to="/login">
              <Button variant="outline" className="w-full border-white/10 bg-white/5 text-white hover:bg-white/10">
                Login
              </Button>
            </Link>
            <Link to={`/signup${referralQuery}`} state={{ plan: 'artist' }}>
              <Button className="w-full bg-[#0070f3] text-white hover:bg-[#328bf6]">
                Start Free
              </Button>
            </Link>
          </div>
        )}
      />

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
            <p className="mb-4 text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Pricing by release stage</p>
            <h1 className="font-unbounded text-4xl sm:text-5xl font-black text-white tracking-tight mb-4" data-testid="pricing-title">
              Pick the plan that matches your workload.
            </h1>
            <p className="text-lg text-gray-400 max-w-3xl mx-auto">
              Start free when you just need distribution. Move up when releases need more control. Choose Label or Enterprise when the work starts looking like a real roster operation.
            </p>
          </motion.div>
        </div>
      </section>

      <section className="pb-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-5 md:grid-cols-3">
            {audienceGuides.map((guide) => (
              <button
                key={guide.title}
                type="button"
                onClick={() => focusPlan(guide.planId)}
                className="rounded-3xl border border-white/10 bg-surface p-6 text-left transition-colors hover:border-[#0070f3]/40"
              >
                <p className="text-[11px] uppercase tracking-[0.24em] text-[#66a8ff]">{guide.eyebrow}</p>
                <h2 className="mt-4 font-unbounded text-2xl text-white">{guide.title}</h2>
                <p className="mt-3 text-sm leading-7 text-gray-400">{guide.body}</p>
                <div className="mt-5 inline-flex items-center gap-2 text-sm font-medium text-[#9fc8ff]">
                  {guide.cta}
                  <ArrowRight className="h-4 w-4" />
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="pb-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-5 lg:grid-cols-[0.95fr_1.05fr]">
            <div className="rounded-3xl border border-white/10 bg-surface p-6">
              <p className="text-xs uppercase tracking-[0.24em] text-[#66a8ff]">Plan logic</p>
              <h2 className="mt-2 font-unbounded text-3xl font-bold text-white">Each upgrade should solve a more serious release problem.</h2>
              <p className="mt-4 text-sm leading-7 text-gray-400">
                Artist and Partner cover the basics. Artist+ and Growth add control and visibility. Label adds branding and staff tools. Enterprise adds migration, onboarding, and a private setup.
              </p>
              <div className="mt-6">
                <Link to="/product-suite">
                  <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                    Explore Product Suite
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                </Link>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              {[
                {
                  title: 'Launch Layer',
                  body: 'Smart links, pre-save, and public release marketing surfaces.',
                  to: '/features/smart-links',
                },
                {
                  title: 'Operations Layer',
                  body: 'Release command center, campaign kits, approvals, and launch visibility.',
                  to: '/features/release-command-center',
                },
                {
                  title: 'Team Layer',
                  body: 'Branding, staff access, bulk upload, and roster workflow.',
                  to: '/features/team-workflow',
                },
              ].map((card) => (
                <Link key={card.title} to={card.to} className="rounded-3xl border border-white/10 bg-surface-elevated p-5 transition-colors hover:border-[#0070f3]/35">
                  <p className="text-xs uppercase tracking-[0.22em] text-[#66a8ff]">{card.title}</p>
                  <p className="mt-3 text-sm leading-7 text-gray-300">{card.body}</p>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="pb-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-5 lg:grid-cols-3">
            {suiteLayerOrder.map((key) => (
              <Link key={key} to={suiteLayerMeta[key].route} className="rounded-3xl border border-white/10 bg-surface p-6 transition-colors hover:border-[#0070f3]/35">
                <p className="text-xs uppercase tracking-[0.22em] text-[#66a8ff]">{suiteLayerMeta[key].label}</p>
                <p className="mt-3 text-sm leading-7 text-gray-300">{suiteLayerMeta[key].description}</p>
              </Link>
            ))}
          </div>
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
                Start with the audience card above if you want the faster answer. The full lineup is here when you want to compare the details.
              </p>
            </div>

            <div className="grid gap-4 px-4 pb-4 sm:px-6 lg:grid-cols-6 lg:gap-0 lg:px-0">
                {pricingShowcasePlans.map((plan, index) => (
                  <motion.div
                    key={plan.id}
                    ref={(el) => {
                      planRefs.current[plan.id] = el;
                    }}
                    id={`plan-${plan.id}`}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.35, delay: index * 0.08 }}
                    className={`relative rounded-2xl border border-white/10 p-5 sm:p-6 ${plan.surface} ${
                      plan.id === 'label' ? 'lg:scale-[1.03] lg:z-10 lg:shadow-[0_18px_50px_rgba(0,0,0,0.28)]' : ''
                    } ${index !== pricingShowcasePlans.length - 1 ? 'lg:border-r-0' : ''}`}
                  >
                    <div className="flex items-center justify-center">
                      <span className={`inline-flex rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] ${plan.badgeTone}`}>
                        {plan.badge}
                      </span>
                    </div>
                    <div className="mt-4 text-center">
                      <h3 className="font-unbounded text-2xl font-black text-white">{plan.name}</h3>
                      <p className="mt-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#66a8ff]">
                        {suiteLayerMeta[plan.layer].label}
                      </p>
                      <p className="mt-4 text-sm text-gray-400">Starting at</p>
                      <div className="mt-1 flex items-baseline justify-center gap-1">
                        <span className="font-unbounded text-4xl font-black text-white">{plan.price}</span>
                        <span className="text-sm text-gray-400">{plan.period}</span>
                      </div>
                      <p className="mt-2 text-sm text-gray-400">{plan.description}</p>
                    </div>
                    <div className="mt-5 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9fc8ff]">Best for</p>
                      <p className="mt-2 text-sm text-gray-200">{plan.bestFor}</p>
                      <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9fc8ff]">Why upgrade</p>
                      <p className="mt-2 text-sm text-gray-300">{plan.solves}</p>
                    </div>
                    <div className="mt-5 rounded-2xl border border-white/10 bg-black/20 p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-gray-400">
                        {plan.features.length} perks included
                      </p>
                      <ul className="mt-3 max-h-60 space-y-2 overflow-y-auto pr-1 text-sm text-gray-200">
                        {plan.features.map((feature) => (
                          <li key={feature} className="flex items-start gap-2">
                            <Check className="mt-0.5 h-4 w-4 flex-shrink-0 text-[#66a8ff]" />
                            <span>{feature}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="mt-5">
                      <Button
                        onClick={() => handleCTA(getPlanCtaAction(plan.id))}
                        className={`w-full rounded-xl py-6 text-sm font-semibold shadow-none ${plan.buttonClass}`}
                        data-testid={`showcase-${plan.id}-cta`}
                      >
                        {plan.cta}
                      </Button>
                      {plan.id === 'enterprise' && (
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => navigate('/book-demo')}
                          className="mt-3 w-full rounded-xl border-white/10 bg-white/5 py-6 text-sm font-semibold text-white hover:bg-white/10"
                        >
                          View Enterprise Demo
                        </Button>
                      )}
                    </div>
                  </motion.div>
                ))}
              </div>

              <div className="border-t border-white/10">
                <div className="grid grid-cols-[1.4fr_repeat(6,minmax(0,1fr))] bg-black/20 text-xs font-semibold uppercase tracking-[0.18em] text-gray-400">
                  <div className="px-4 py-4 sm:px-6">Recommended for</div>
                  {planComparisonOrder.map((planId) => (
                    <div
                      key={planId}
                      className={`px-4 py-4 text-center sm:px-6 ${planId === 'label' ? 'bg-[#0070f3]/10 text-[#c7ddff]' : ''} ${planId === 'enterprise' ? 'text-amber-200' : ''}`}
                    >
                      {formatPlanName(planId)}
                    </div>
                  ))}
                </div>

                {pricingShowcaseFeatures.map((feature, index) => (
                  <div
                    key={feature.label}
                    className={`grid grid-cols-[1.4fr_repeat(6,minmax(0,1fr))] border-t border-white/10 ${
                      index % 2 === 0 ? 'bg-surface' : 'bg-surface-elevated/70'
                    }`}
                  >
                    <div className="px-4 py-4 text-sm font-medium text-white sm:px-6">
                      {feature.label}
                    </div>
                    {planComparisonOrder.map((planId) => (
                      <div
                        key={`${feature.label}-${planId}`}
                        className={`px-4 py-4 text-center sm:px-6 ${planId === 'label' ? 'bg-[#0070f3]/10' : ''} ${planId === 'enterprise' ? 'bg-amber-500/10' : ''}`}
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
            </section>

      <section className="px-4 py-20">
        <div className="mx-auto max-w-7xl">
          <div className="mb-10 max-w-3xl">
            <p className="text-xs uppercase tracking-[0.24em] text-[#66a8ff]">Against the competition</p>
            <h2 className="mt-2 font-unbounded text-3xl font-bold text-white">Why teams move beyond a basic distributor</h2>
            <p className="mt-3 text-sm leading-7 text-gray-400">
              We keep the comparison broad on purpose: most competitors focus on delivery, while The Record Base also covers the release, the roster, and the label side of the work.
            </p>
          </div>

          <div className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
            <div className="overflow-hidden rounded-3xl border border-white/10 bg-surface shadow-[0_20px_70px_rgba(0,0,0,0.28)]">
              <div className="grid grid-cols-[1.15fr_repeat(3,minmax(0,1fr))] bg-black/20 text-[11px] font-semibold uppercase tracking-[0.22em] text-gray-400">
                <div className="px-4 py-4 sm:px-6">Capability</div>
                <div className="px-4 py-4 text-center sm:px-6">Typical competitor</div>
                <div className="px-4 py-4 text-center sm:px-6">Patchwork stack</div>
                <div className="px-4 py-4 text-center sm:px-6 bg-[#0070f3]/10 text-[#c7ddff]">The Record Base</div>
              </div>

              {competitorComparisonRows.map((row, index) => (
                <div
                  key={row.label}
                  className={`grid grid-cols-[1.15fr_repeat(3,minmax(0,1fr))] border-t border-white/10 ${
                    index % 2 === 0 ? 'bg-surface' : 'bg-surface-elevated/70'
                  }`}
                >
                  <div className="px-4 py-4 text-sm font-medium text-white sm:px-6">
                    {row.label}
                  </div>
                  {[
                    row.typicalCompetitor,
                    row.patchworkStack,
                    row.theRecordBase,
                  ].map((value, valueIndex) => (
                    <div
                      key={`${row.label}-${valueIndex}`}
                      className={`px-4 py-4 text-sm leading-6 text-gray-300 sm:px-6 ${
                        valueIndex === 2 ? 'bg-[#0070f3]/10 text-white' : ''
                      }`}
                    >
                      {value}
                    </div>
                  ))}
                </div>
              ))}
            </div>

            <div className="rounded-3xl border border-white/10 bg-[radial-gradient(circle_at_top,rgba(0,112,243,0.14),rgba(10,10,10,0.95)_60%)] p-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#0070f3]/30 bg-[#0070f3]/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.2em] text-[#9cc7ff]">
                <ArrowRight className="h-3.5 w-3.5" />
                Built for growth
              </div>
              <h3 className="mt-5 font-unbounded text-2xl font-bold text-white">
                Label and Enterprise carry more of the load, so lower tiers stay simple.
              </h3>
              <p className="mt-4 text-sm leading-7 text-gray-400">
                Artist and Partner stay light, Artist+ adds convenience, Growth adds analytics and release control, Label adds branding and split tools, and Enterprise adds migration help, custom setup, and more support.
              </p>
              <div className="mt-6 space-y-3">
                {[
                  'Launch layer keeps the first step simple and low-risk.',
                  'Operations layer adds control once releases need more coordination.',
                  'Team layer adds branding, permissions, and roster scale when the workflow grows.',
                  'Each upgrade should feel like it solves a real problem, not just adds more checkmarks.',
                ].map((item) => (
                  <div key={item} className="flex items-start gap-2 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-gray-200">
                    <Check className="mt-0.5 h-4 w-4 flex-shrink-0 text-[#66a8ff]" />
                    <span>{item}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="pb-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-5 lg:grid-cols-[0.95fr_1.05fr]">
            <div className="rounded-3xl border border-white/10 bg-surface p-6">
              <p className="text-xs uppercase tracking-[0.24em] text-[#66a8ff]">Social proof</p>
              <h2 className="mt-2 font-unbounded text-3xl font-bold text-white">Proof that supports the plan story.</h2>
              <p className="mt-4 text-sm leading-7 text-gray-400">
                The pricing page now carries the same trust layer as the rest of the site: artist confidence, label consistency, and an enterprise migration story.
              </p>
              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                {trustStats.map((item) => (
                  <div key={item.label} className="rounded-2xl border border-white/10 bg-surface-elevated px-4 py-4">
                    <div className="font-unbounded text-2xl text-white">{item.value}</div>
                    <div className="mt-1 text-xs uppercase tracking-[0.18em] text-gray-500">{item.label}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              {publicTestimonials.map((item) => (
                <div key={item.name} className="rounded-3xl border border-white/10 bg-surface p-5">
                  <p className="text-[11px] uppercase tracking-[0.2em] text-[#66a8ff]">{item.segment}</p>
                  <p className="mt-4 text-sm leading-7 text-white">&ldquo;{item.quote}&rdquo;</p>
                  <div className="mt-4 text-xs uppercase tracking-[0.18em] text-gray-500">{item.name}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="py-20 border-t border-white/10 bg-white/[0.01]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between mb-10">
            <div>
              <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff] mb-3">Need a faster fit?</p>
              <h2 className="font-unbounded text-3xl sm:text-4xl text-white">Pick the workflow that matches your team.</h2>
            </div>
            <Link to="/compare">
              <Button variant="outline" className="border-white/10 text-white hover:bg-white/10">
                Compare again
              </Button>
            </Link>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            <Link to="/artists" className="rounded-2xl border border-white/10 bg-surface p-6 transition-colors hover:border-[#0070f3]/40">
              <p className="text-[11px] uppercase tracking-[0.24em] text-[#66a8ff] mb-3">Artists</p>
              <h3 className="font-unbounded text-xl text-white mb-2">Free launch path</h3>
              <p className="text-sm leading-6 text-gray-400">Start simple with distribution, smart links, and badge eligibility.</p>
            </Link>
            <Link to="/labels" className="rounded-2xl border border-white/10 bg-surface p-6 transition-colors hover:border-[#0070f3]/40">
              <p className="text-[11px] uppercase tracking-[0.24em] text-[#66a8ff] mb-3">Labels</p>
              <h3 className="font-unbounded text-xl text-white mb-2">Roster workflow</h3>
              <p className="text-sm leading-6 text-gray-400">See how branding, splits, and collaboration work together for labels.</p>
            </Link>
            <Link to="/managers" className="rounded-2xl border border-white/10 bg-surface p-6 transition-colors hover:border-[#0070f3]/40">
              <p className="text-[11px] uppercase tracking-[0.24em] text-[#66a8ff] mb-3">Managers</p>
              <h3 className="font-unbounded text-xl text-white mb-2">Multi-artist oversight</h3>
              <p className="text-sm leading-6 text-gray-400">Use reusable templates and clearer release visibility across the roster.</p>
            </Link>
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
                q: "What's the difference between Partner, Artist+, and Growth?",
                a: 'Partner is for established artists who want better royalties and faster release support. Artist+ is a light annual upgrade with convenience tools and profile extras. Growth adds more analytics, release control, and priority support without jumping into full team tools. Higher tiers add branding, split tools, and custom support, while core artist access stays included on every plan.',
              },
              {
                q: 'What does the Label plan include?',
                a: 'Label gives you 100% royalties, custom branding, team management, royalty split tools, and the strongest day-to-day release setup for a yearly Stripe subscription.',
              },
              {
                q: 'How does Enterprise work?',
                a: 'Enterprise is a white-label subscription for labels, agencies, and roster-heavy operations that need a branded portal, onboarding, migration help, and workflow planning.',
              },
              {
                q: 'Can I upgrade later?',
                a: 'Yes. You can start on a lower tier and move into Artist+, Growth, Label, or Enterprise as your operation grows.',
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
                <DialogDescription className="sr-only">
                  {inquiryMeta.intro}
                </DialogDescription>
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

                  {activeInquiry === 'partner' && !user && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <Label className="text-gray-400 text-xs">Name *</Label>
                        <Input value={form.contactName} onChange={(e) => updateForm('contactName', e.target.value)} placeholder="Your name" className="mt-1 bg-surface-elevated border-white/10 text-white text-sm" />
                      </div>
                      <div>
                        <Label className="text-gray-400 text-xs">Email *</Label>
                        <Input type="email" value={form.contactEmail} onChange={(e) => updateForm('contactEmail', e.target.value)} placeholder="you@example.com" className="mt-1 bg-surface-elevated border-white/10 text-white text-sm" />
                      </div>
                    </div>
                  )}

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
