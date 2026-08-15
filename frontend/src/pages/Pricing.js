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
import { Check, Loader2, Building2, Minus, ArrowRight, CalendarDays, Music } from 'lucide-react';
import { motion } from 'framer-motion';
import { toast } from '../components/ui/sonner';
import { paymentsAPI, planInquiryAPI, publicAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { PublicSiteNav } from '../components/PublicSiteNav';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { createBreadcrumbSchema } from '../lib/seo';
import { publicTestimonials, trustStats } from '../lib/publicProof';
import { PLAN_CATALOG, PUBLIC_PAID_PLANS, formatPlanName } from '../lib/entitlements';

const planComparisonOrder = ['artist', 'musician', 'musician_pro', 'label', 'trb_select'];
const publicPlanOrder = ['artist', 'musician', 'musician_pro', 'label', 'trb_select'];
const suiteLayerOrder = ['launch', 'operations', 'team'];
const trbSelectLevelLabels = {
  trb_core: 'TRB Core',
  trb_grow: 'TRB Grow',
};

function getPlanPriceParts(planId) {
  const price = PLAN_CATALOG[planId]?.price || '$0/year';
  const [amount, period] = price.split('/');
  return {
    price: amount,
    period: period ? `/${period}` : '',
  };
}

function getComparisonPlanLabel(planId) {
  return trbSelectLevelLabels[planId] || formatPlanName(planId);
}

const audienceGuides = [
  {
    eyebrow: 'Artists',
    title: 'Start free',
    body: 'Use Artist when one artist needs social-first delivery to TikTok, Instagram, Facebook, and YouTube Music without committing to a paid plan.',
    planId: 'artist',
    cta: 'Jump to Artist',
  },
  {
    eyebrow: 'Growing creators',
    title: 'Apply to TRB Select',
    body: 'Apply to TRB Select when you want a higher-touch partnership while keeping your independent artist or label identity. The accepted level depends on listeners, roster activity, release momentum, and support needs.',
    planId: 'trb_select',
    cta: 'Jump to TRB Select',
  },
  {
    eyebrow: 'Labels and teams',
    title: 'Run a roster',
    body: 'Use Label when branding, roster operations, team access, royalty splits, and API ingestion matter.',
    planId: 'label',
    cta: 'Jump to Label',
  },
];

const planPerks = {
  artist: [
    '1 artist',
    'TikTok, Instagram, Facebook, and YouTube Music delivery',
    '90% royalties',
    'Forced label: The Record Base',
    'Unlimited releases',
    'Unlimited lyrics',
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
  musician: [
    '1 artist',
    'All-store distribution',
    '100% royalties',
    'Forced label: The Record Base',
    'Unlimited releases',
    'Unlimited lyrics',
    'Smart links and pre-save pages',
    'Fan capture tools',
    'Spotify for Artists access',
    'Apple Music artist access',
    'YouTube Official Artist Channel access',
    'Bank withdrawals',
    'Email support',
  ],
  trb_core: [
    'Unlimited artists',
    'All-store distribution',
    '100% royalties',
    'Independent artist/label release identity',
    'Distributed by The Record Base',
    'Selective partnership support',
    'Paid program access',
    'Unlimited releases',
    'Unlimited lyrics',
    'Smart links and pre-save pages',
    'Fan capture tools',
    'Spotify for Artists access',
    'Apple Music artist access',
    'YouTube Official Artist Channel access',
    'Bank withdrawals',
    'Email support',
  ],
  trb_grow: [
    'Core level included',
    'Unlimited artists',
    'All-store distribution',
    '100% royalties',
    'Independent artist/label release identity',
    'Distributed by The Record Base',
    'Paid program access',
    'Priority release handling',
    'Growth checklist and campaign prep',
    'Smart links and pre-save pages',
    'Fan capture tools',
    'Spotify for Artists access',
    'Apple Music artist access',
    'YouTube Official Artist Channel access',
    'Bank withdrawals',
    'Email support',
  ],
  trb_select: [
    'Grow level included',
    'Unlimited artists',
    'All-store distribution',
    '100% royalties',
    'Independent artist/label release identity',
    'Distributed by The Record Base',
    'Paid program access',
    'Select roster support',
    'Priority release handling',
    'Team management for staff and artists',
    'Release scheduling',
    'Centralized catalog visibility',
    'Shared release workflow',
    'Smart links and pre-save pages',
    'Fan capture tools',
    'Spotify for Artists access',
    'Apple Music artist access',
    'YouTube Official Artist Channel access',
    'Bank withdrawals',
    'Email support',
  ],
  musician_pro: [
    '5 roster artists',
    'All-store distribution',
    '100% royalties',
    'Custom label name',
    'Custom P-Line and C-Line',
    'Saved release templates',
    'Smart links and pre-save pages',
    'Fan capture tools',
    'Spotify for Artists access',
    'Apple Music artist access',
    'YouTube Official Artist Channel access',
    'Bank withdrawals',
    'Email support',
  ],
  label: [
    'Unlimited roster artists',
    'All-store distribution',
    '100% royalties',
    'Custom label name',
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
    'API keys and ingestion access',
    'Enterprise white-label and QC add-on available',
  ],
  api_portal: [
    '5 roster artists',
    '1 primary label node',
    'Direct API keys',
    'Ingestion rails',
    '100% royalties',
    'Custom label name',
    'All-store delivery through API workflows',
    'Developer dashboard',
    'Smart links and pre-save pages',
    'Bank withdrawals',
    'Priority technical support',
  ],
  enterprise: [
    'Everything in Label',
    'Unlimited roster artists',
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

const allPricingShowcasePlans = [
  {
    id: 'artist',
    name: PLAN_CATALOG.artist.label,
    ...getPlanPriceParts('artist'),
    badge: 'Starter',
    badgeTone: 'border-emerald-500/30 text-emerald-300 bg-emerald-500/10',
    surface: 'bg-surface-elevated',
    buttonClass: 'bg-[#0070f3] hover:bg-[#328bf6] text-white',
    description: 'Free social-first distribution for one artist to TikTok, Instagram, Facebook, and YouTube Music.',
    cta: 'Get Started',
    ctaAction: 'signup',
    layer: 'launch',
    bestFor: 'First releases and simple platform coverage',
    solves: 'Get music out fast while keeping the label line under The Record Base.',
    features: planPerks.artist,
  },
  {
    id: 'musician',
    name: PLAN_CATALOG.musician.label,
    ...getPlanPriceParts('musician'),
    badge: 'All Stores',
    badgeTone: 'border-sky-500/30 text-sky-200 bg-sky-500/10',
    surface: 'bg-surface-elevated',
    buttonClass: 'bg-[#0070f3] hover:bg-[#328bf6] text-white',
    description: 'One artist, all stores, 100% royalties, with The Record Base as the label.',
    cta: 'Start Musician',
    ctaAction: 'musician_checkout',
    layer: 'launch',
    bestFor: 'Solo artists who want every store',
    solves: 'Upgrade from limited delivery to full distribution without label branding.',
    features: planPerks.musician,
  },
  {
    id: 'trb_select',
    name: 'TRB Select',
    ...getPlanPriceParts('trb_select'),
    badge: 'Paid Program',
    badgeTone: 'border-teal-400/30 text-teal-200 bg-teal-400/10',
    surface: 'bg-[#0b1b1a]',
    buttonClass: 'bg-teal-400 hover:bg-teal-300 text-black',
    description: 'A selective partnership program operated by TRB Music Group for independent artists and labels. Artists keep their identity unless they separately sign a TRB Music Group label agreement.',
    cta: 'Apply to TRB Select',
    ctaAction: 'trb_select',
    layer: 'team',
    bestFor: 'Artists, managers, labels, and rosters ready for higher-touch partnership support',
    solves: 'Provides enhanced distribution, campaign support, release strategy, and priority handling without automatically making the artist a signed label artist.',
    levels: [
      { name: 'TRB Core', text: 'Entry partnership with all-store delivery and independent release identity.' },
      { name: 'TRB Grow', text: 'Core plus priority release handling and growth prep.' },
      { name: 'TRB Music Group', text: 'Separate record-label relationship for artists who receive an actual signing agreement.' },
    ],
    features: planPerks.trb_select,
  },
  {
    id: 'musician_pro',
    name: PLAN_CATALOG.musician_pro.label,
    ...getPlanPriceParts('musician_pro'),
    badge: 'Creator',
    badgeTone: 'border-violet-500/30 text-violet-200 bg-violet-500/10',
    surface: 'bg-[#0f1522]',
    buttonClass: 'bg-[#0070f3] hover:bg-[#328bf6] text-white',
    description: 'Five roster artists with custom label branding and all-store distribution.',
    cta: 'Start Musician Pro',
    ctaAction: 'musician_pro_checkout',
    layer: 'operations',
    bestFor: 'Creators managing a small roster',
    solves: 'Add artist slots and your own label identity without jumping into unlimited label operations.',
    features: planPerks.musician_pro,
  },
  {
    id: 'label',
    name: PLAN_CATALOG.label.label,
    ...getPlanPriceParts('label'),
    badge: 'Best Value',
    badgeTone: 'border-[#0070f3]/30 text-[#9fc8ff] bg-[#0070f3]/10',
    surface: 'bg-[#0f1726]',
    buttonClass: 'bg-[#0070f3] hover:bg-[#328bf6] text-white',
    description: 'Run an unlimited roster with custom branding, all-store distribution, and API access.',
    cta: 'Start Label',
    ctaAction: 'label',
    layer: 'team',
    bestFor: 'Labels, managers, and unlimited roster operators',
    solves: 'Unlock branding, splits, staff access, API ingestion, and a roster-ready release system. Enterprise white-label and QC can be added later.',
    features: planPerks.label,
  },
  {
    id: 'api_portal',
    name: PLAN_CATALOG.api_portal.label,
    ...getPlanPriceParts('api_portal'),
    badge: 'API',
    badgeTone: 'border-cyan-500/30 text-cyan-200 bg-cyan-500/10',
    surface: 'bg-surface-elevated',
    buttonClass: 'bg-cyan-500 hover:bg-cyan-400 text-black',
    description: 'Direct API keys and ingestion rails for technical release workflows.',
    cta: 'Start API Portal',
    ctaAction: 'api_portal_checkout',
    layer: 'operations',
    bestFor: 'Developers and technical catalog operators',
    solves: 'Add API access with five artist profiles and one primary label node.',
    features: planPerks.api_portal,
  },
  {
    id: 'enterprise',
    name: PLAN_CATALOG.enterprise.label,
    ...getPlanPriceParts('enterprise'),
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

const pricingShowcasePlans = publicPlanOrder
  .map((planId) => allPricingShowcasePlans.find((plan) => plan.id === planId))
  .filter(Boolean);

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
  trb_core: {
    title: 'Apply to Paid TRB Select',
    intro: 'TRB Core is the entry level of the TRB Select partnership. Fit and pricing are confirmed after review.',
    icon: Music,
    submitLabel: 'Apply to TRB Select',
    successTitle: 'TRB Select Application Sent',
    successText: "We'll review your paid-program application and follow up with fit, level, and pricing.",
  },
  trb_grow: {
    title: 'Apply to Paid TRB Select',
    intro: 'TRB Grow is the campaign-support level of the TRB Select partnership. Fit and pricing are confirmed after review.',
    icon: ArrowRight,
    submitLabel: 'Apply to TRB Select',
    successTitle: 'TRB Select Application Sent',
    successText: "We'll review your paid-program application and follow up with fit, level, and pricing.",
  },
  trb_select: {
    title: 'Apply to Paid TRB Select',
    intro: 'TRB Select is a selective partnership with Core, Grow, and deeper roster-support levels. TRB Music Group is a separate record-label relationship, not an automatic result of applying or distributing.',
    icon: Building2,
    submitLabel: 'Apply to TRB Select',
    successTitle: 'TRB Select Application Sent',
    successText: "We'll review your paid-program application and follow up with fit, level, and pricing.",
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
    values: { artist: true, musician: true, trb_core: true, trb_grow: true, trb_select: true, musician_pro: true, label: true, api_portal: true, enterprise: true },
  },
  {
    label: 'Unlimited lyrics',
    values: { artist: true, musician: true, trb_core: true, trb_grow: true, trb_select: true, musician_pro: true, label: true, api_portal: true, enterprise: true },
  },
  {
    label: 'All-store distribution',
    values: { artist: false, musician: true, trb_core: true, trb_grow: true, trb_select: true, musician_pro: true, label: true, api_portal: true, enterprise: true },
  },
  {
    label: 'TikTok, Instagram, Facebook, and YouTube Music delivery',
    values: { artist: true, musician: true, trb_core: true, trb_grow: true, trb_select: true, musician_pro: true, label: true, api_portal: true, enterprise: true },
  },
  {
    label: 'Bank withdrawals',
    values: { artist: true, musician: true, trb_core: true, trb_grow: true, trb_select: true, musician_pro: true, label: true, api_portal: true, enterprise: true },
  },
  {
    label: 'Forced TRB label',
    values: { artist: true, musician: true, trb_core: false, trb_grow: false, trb_select: false, musician_pro: false, label: false, api_portal: false, enterprise: false },
  },
  {
    label: 'Independent release identity under TRB Select',
    values: { artist: false, musician: false, trb_core: true, trb_grow: true, trb_select: true, musician_pro: false, label: false, api_portal: false, enterprise: false },
  },
  {
    label: 'Custom label name',
    values: { artist: false, musician: false, trb_core: false, trb_grow: false, trb_select: false, musician_pro: true, label: true, api_portal: true, enterprise: true },
  },
  {
    label: 'Unlimited artists',
    values: { artist: false, musician: false, trb_core: true, trb_grow: true, trb_select: true, musician_pro: false, label: true, api_portal: false, enterprise: true },
  },
  {
    label: 'Team collaboration tools',
    values: { artist: false, musician: false, trb_core: false, trb_grow: false, trb_select: true, musician_pro: false, label: true, api_portal: false, enterprise: true },
  },
  {
    label: 'API keys',
    values: { artist: false, musician: false, trb_core: false, trb_grow: false, trb_select: false, musician_pro: false, label: true, api_portal: true, enterprise: true },
  },
  {
    label: 'Royalty split tools',
    values: { artist: false, musician: false, trb_core: false, trb_grow: false, trb_select: false, musician_pro: false, label: true, api_portal: false, enterprise: true },
  },
  {
    label: 'Custom onboarding and migration',
    values: { artist: false, musician: false, trb_core: false, trb_grow: false, trb_select: false, musician_pro: false, label: false, api_portal: false, enterprise: true },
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
    theRecordBase: 'Included with Label',
  },
  {
    label: 'Custom branding',
    typicalCompetitor: 'Usually reserved for higher tiers',
    patchworkStack: 'Managed manually by the team',
    theRecordBase: 'Musician Pro and Label',
  },
  {
    label: 'Analytics and release control',
    typicalCompetitor: 'Basic reports only',
    patchworkStack: 'Limited visibility across apps',
    theRecordBase: 'Musician Pro and Label ready',
  },
  {
    label: 'Royalty split tools',
    typicalCompetitor: 'Add-on or external process',
    patchworkStack: 'Built outside the distributor',
    theRecordBase: 'Included with Label',
  },
  {
    label: 'White-label and QC operations',
    typicalCompetitor: 'Dedicated help is rare',
    patchworkStack: 'Requires a custom services contract',
    theRecordBase: 'Available as an Enterprise add-on to Label',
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
    musician: 'musician_checkout',
    trb_core: 'trb_core',
    trb_grow: 'trb_grow',
    trb_select: 'trb_select',
    musician_pro: 'musician_pro_checkout',
    label: 'label',
    api_portal: 'api_portal_checkout',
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
  const autoCheckoutStartedRef = useRef(false);
  const referralSlug = (searchParams.get('ref') || '').trim().toLowerCase();
  const promoCodeFromQuery = (searchParams.get('promo') || '').trim();
  const requestedCheckoutPlan = (searchParams.get('checkout_plan') || '').trim().toLowerCase();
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
    if (!promoCodeFromQuery) return;
    setPromoCodeInput((current) => current || promoCodeFromQuery);
  }, [promoCodeFromQuery]);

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

  const handleCTA = useCallback(async (action) => {
    switch (action) {
      case 'signup':
        navigate(`/signup${referralQuery}`, { state: { plan: 'artist' } });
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
      case 'trb_core':
      case 'trb_grow':
      case 'trb_select':
        navigate('/trb-select', { state: { selectedLevel: action } });
        break;
      case 'musician_checkout':
      case 'musician_pro_checkout':
      case 'label':
      case 'api_portal_checkout': {
        const selectedPlan = action === 'label' ? 'label' : action.replace('_checkout', '');
        if (!user) {
          navigate(`/signup${referralQuery}`, {
            state: { plan: selectedPlan },
          });
          return;
        }
        setCheckoutPlan(selectedPlan);
        try {
          const origin = window.location.origin;
          const { data } = await paymentsAPI.createCheckout(origin, selectedPlan, referralSlug, promoCodeInput.trim());
          if (!data?.url) {
            throw new Error('Stripe checkout did not return a redirect URL.');
          }
          window.location.href = data.url;
        } catch (err) {
          console.error('Checkout error:', err);
          if (err.response?.status === 401) {
            navigate(`/signup${referralQuery}`, {
              state: { plan: selectedPlan },
            });
            return;
          }
          toast.error(err.response?.data?.detail || err.message || 'We could not start Stripe checkout. Please try again.');
        } finally {
          setCheckoutPlan('');
        }
        break;
      }
      default:
        navigate('/signup');
    }
  }, [navigate, promoCodeInput, referralQuery, referralSlug, user]);

  useEffect(() => {
    if (autoCheckoutStartedRef.current || !requestedCheckoutPlan) return;
    if (!PUBLIC_PAID_PLANS.includes(requestedCheckoutPlan)) return;
    if (!user) return;

    autoCheckoutStartedRef.current = true;
    handleCTA(getPlanCtaAction(requestedCheckoutPlan));
  }, [handleCTA, requestedCheckoutPlan, user]);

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
                Start with The Record Base for distribution, apply to TRB Select for selective artist services, or pursue a separate TRB Music Group label agreement if invited. These are different relationships, not automatic steps.
            </p>
            <div className="mx-auto mt-8 flex max-w-3xl flex-col items-center justify-between gap-4 rounded-lg border border-[#0070f3]/25 bg-[#0070f3]/10 px-5 py-4 text-left sm:flex-row">
              <div>
                <p className="text-sm font-semibold text-white">Looking at the plans and need help choosing?</p>
                <p className="mt-1 text-sm leading-6 text-[#c7ddff]">Schedule a quick plan call and we will help you choose the right fit.</p>
              </div>
              <a href="https://calendar.app.google/Da61rzKqDPgJPr3a6" target="_blank" rel="noreferrer" className="shrink-0">
                <Button className="bg-white text-black hover:bg-white/90">
                  <CalendarDays className="mr-2 h-4 w-4" />
                  Schedule help
                </Button>
              </a>
            </div>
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
                Artist keeps free releases limited. Musician opens all stores. Musician Pro adds a small roster and custom label identity. Label adds unlimited artists, team tools, splits, and API access. TRB Select is a separate selective artist-services program, while TRB Music Group is the separate record label.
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
        <div className="mx-auto max-w-[100rem] px-4 sm:px-6 lg:px-8">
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

            <div className="grid gap-4 px-4 pb-4 sm:px-6 xl:grid-cols-5 2xl:gap-0 2xl:px-0">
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
                      plan.id === 'label' ? '2xl:scale-[1.03] 2xl:z-10 2xl:shadow-[0_18px_50px_rgba(0,0,0,0.28)]' : ''
                    } ${index !== pricingShowcasePlans.length - 1 ? '2xl:border-r-0' : ''}`}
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
                      <p className="mt-4 text-sm text-gray-400">{plan.price === 'Paid program' ? 'Application-based' : 'Starting at'}</p>
                      <div className="mt-1 flex min-w-0 flex-wrap items-baseline justify-center gap-x-1 gap-y-0.5">
                        <span className="min-w-0 font-unbounded text-[clamp(2.15rem,3vw,2.75rem)] font-black leading-none text-white">{plan.price}</span>
                        <span className="shrink-0 text-sm text-gray-400">{plan.period}</span>
                      </div>
                      <p className="mt-2 text-sm text-gray-400">{plan.description}</p>
                    </div>
                    <div className="mt-5 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9fc8ff]">Best for</p>
                      <p className="mt-2 text-sm text-gray-200">{plan.bestFor}</p>
                      <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9fc8ff]">Why upgrade</p>
                      <p className="mt-2 text-sm text-gray-300">{plan.solves}</p>
                    </div>
                    {plan.levels && (
                      <div className="mt-5 rounded-2xl border border-teal-300/20 bg-teal-300/5 p-4">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-teal-100">Levels</p>
                        <div className="mt-3 grid gap-3">
                          {plan.levels.map((level) => (
                            <div key={level.name} className="rounded-lg border border-white/10 bg-black/20 p-3">
                              <p className="text-sm font-semibold text-white">{level.name}</p>
                              <p className="mt-1 text-xs leading-5 text-gray-300">{level.text}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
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
                    </div>
                  </motion.div>
                ))}
              </div>

              <div className="border-t border-white/10">
                <div className="grid grid-cols-[1.4fr_repeat(5,minmax(0,1fr))] bg-black/20 text-xs font-semibold uppercase tracking-[0.18em] text-gray-400">
                  <div className="px-4 py-4 sm:px-6">Recommended for</div>
                  {planComparisonOrder.map((planId) => (
                    <div
                      key={planId}
                      className={`px-4 py-4 text-center sm:px-6 ${planId === 'label' ? 'bg-[#0070f3]/10 text-[#c7ddff]' : ''} ${planId === 'enterprise' ? 'text-amber-200' : ''}`}
                    >
                      {trbSelectLevelLabels[planId] ? (
                        <span className="inline-flex flex-col gap-1">
                          <span className="text-[10px] text-teal-200">TRB Select</span>
                          <span>{getComparisonPlanLabel(planId)}</span>
                        </span>
                      ) : getComparisonPlanLabel(planId)}
                    </div>
                  ))}
                </div>

                {pricingShowcaseFeatures.map((feature, index) => (
                  <div
                    key={feature.label}
                    className={`grid grid-cols-[1.4fr_repeat(5,minmax(0,1fr))] border-t border-white/10 ${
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
                Label carries the operational load, TRB Select adds selective partnership support, and TRB Music Group is the separate record-label relationship.
              </h3>
              <p className="mt-4 text-sm leading-7 text-gray-400">
                Artist stays free and limited, Musician opens all stores, Musician Pro adds custom label control, and Label adds unlimited artists, team workflow, splits, and API ingestion. Enterprise white-label and QC access can be added to a Label account, while TRB Select is a separate paid partnership program and TRB Music Group handles actual label signings.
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
                The pricing page carries the same trust layer as the rest of the site: artist confidence, label consistency, and a clear paid TRB Select path.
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
            <Link to="/developer" className="rounded-2xl border border-white/10 bg-surface p-6 transition-colors hover:border-[#0070f3]/40">
              <p className="text-[11px] uppercase tracking-[0.24em] text-[#66a8ff] mb-3">Label API</p>
              <h3 className="font-unbounded text-xl text-white mb-2">API access included</h3>
              <p className="text-sm leading-6 text-gray-400">Label customers can use API keys and technical ingestion workflows without buying a separate public plan.</p>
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
                a: 'Yes. Artist is completely free for one artist, pays 90% royalties, and routes new releases to TikTok, Instagram, Facebook, and YouTube/YouTube Music with The Record Base as the label.',
              },
              {
                q: 'Does distributing with The Record Base mean I\'m signed to TRB?',
                a: 'No. The Record Base is an independent music distribution service. Using our Free or paid distribution plans does not constitute a recording or label agreement. TRB Select and TRB Music Group are separate, selective programs.',
              },
              {
                q: "What's the difference between Musician, Musician Pro, Label, and TRB Select?",
                a: 'Musician keeps one artist but unlocks all stores and 100% royalties. Musician Pro adds five artist profiles with custom label branding. Label adds unlimited artists, team workflow, royalty splits, and API access. TRB Select is a separate paid partnership with Core, Grow, and deeper roster-support levels. TRB Music Group is the separate record label for artists who receive a signing agreement.',
              },
              {
                q: 'What does the Label plan include?',
                a: 'Label gives you unlimited roster artists, 100% royalties, custom branding, team management, royalty split tools, API access, and all-store distribution for a yearly Stripe subscription.',
              },
              {
                q: 'How does the Enterprise add-on work?',
                a: 'Eligible Label customers can request the Enterprise add-on when they need a white-label portal, migration help, and the QC Queue. It is not a separate public pricing tier.',
              },
              {
                q: 'Can I upgrade later?',
                a: 'Yes. You can start on Artist, move into Musician or Musician Pro, upgrade to Label, apply to the paid TRB Select program, or request the Enterprise add-on from a Label account.',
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

                  {activeInquiry === 'enterprise' && (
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

                  {activeInquiry === 'enterprise' && (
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

                  {activeInquiry === 'enterprise' && (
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

                  {activeInquiry === 'enterprise' && (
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
