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
import { Music, Check, ArrowRight, Loader2, Sparkles, Building2, Users, X, Minus, Crown, BadgeCheck } from 'lucide-react';
import { motion } from 'framer-motion';
import { toast } from '../components/ui/sonner';
import { partnerAPI, paymentsAPI, planInquiryAPI, publicAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';

function ExecutivePlaceholder({ abbreviation }) {
  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_top,rgba(0,112,243,0.26),rgba(10,10,10,0.96)_60%)]">
      <div className="absolute inset-0 bg-[linear-gradient(135deg,rgba(255,255,255,0.08),transparent_35%,transparent_65%,rgba(0,112,243,0.16))]" />
      <div className="absolute -left-10 top-8 h-40 w-40 rounded-full bg-white/5 blur-3xl" />
      <div className="absolute -right-8 bottom-8 h-44 w-44 rounded-full bg-[#0070f3]/15 blur-3xl" />
      <div className="relative flex h-44 w-44 items-center justify-center rounded-full border border-white/15 bg-white/5 shadow-[0_0_70px_rgba(0,112,243,0.18)]">
        <span className="font-unbounded text-4xl font-black tracking-[0.18em] text-white">
          {abbreviation}
        </span>
      </div>
      <div className="absolute bottom-5 inline-flex items-center rounded-full border border-white/10 bg-black/40 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-gray-200">
        Vacant
      </div>
    </div>
  );
}

function ExecutiveCard({ member }) {
  const MemberIcon = member.icon || Crown;

  return (
    <div className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-black/30">
      <div className="absolute inset-0 bg-gradient-to-b from-white/[0.06] via-transparent to-black/40 pointer-events-none" />
      <div className="relative aspect-[4/5] shrink-0">
        {member.vacant ? (
          <ExecutivePlaceholder abbreviation={member.abbreviation} />
        ) : (member.image || member.image_url) ? (
          <img
            src={member.image || member.image_url}
            alt={`${member.name}, ${member.title} at The Record Base`}
            className="h-full w-full object-cover object-[center_15%] transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-[radial-gradient(circle_at_top,_rgba(0,112,243,0.34),_rgba(10,10,10,0.98)_65%)]" />
        )}
      </div>
      <div className="relative flex flex-1 flex-col gap-3 p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          {member.vacant ? (
            <span className="inline-flex items-center rounded-full border border-[#0070f3]/30 bg-[#0070f3]/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9cc7ff]">
              {member.title}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#0070f3]/30 bg-[#0070f3]/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9cc7ff]">
              <MemberIcon className="h-3.5 w-3.5" />
              {member.title}
            </span>
          )}
          {member.vacant && (
            <span className="inline-flex items-center rounded-full border border-white/10 bg-black/40 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-gray-200">
              Vacant Seat
            </span>
          )}
        </div>
        <h3 className="font-unbounded text-xl font-bold text-white leading-tight">{member.name}</h3>
        {member.supportRole && (
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#9cc7ff]">
            {member.supportRole}
          </p>
        )}
        <p className="text-sm font-semibold text-white leading-6">{member.message}</p>
        <p className="text-sm text-gray-400 leading-6">{member.description}</p>
      </div>
    </div>
  );
}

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

const distrokidComparison = [
  {
    area: 'Branding',
    recordBase: 'Custom label identity on higher plans, including your label name across release surfaces.',
    distrokid: 'Distributor-first experience with limited label-style presentation.',
  },
  {
    area: 'Team Workflow',
    recordBase: 'Manager, label, and roster collaboration built into the platform.',
    distrokid: 'More individual-artist oriented unless you build around separate accounts.',
  },
  {
    area: 'Support Model',
    recordBase: 'Hands-on support tiers, application plans, and enterprise onboarding.',
    distrokid: 'Fast self-serve setup, but less tailored operational support.',
  },
  {
    area: 'Label Growth',
    recordBase: 'Designed to grow from artist account to a branded roster operation.',
    distrokid: 'Strong distribution toolset, but less centered on custom-label operations.',
  },
];

const testimonials = [
  {
    name: 'Jaxon West',
    role: 'Founder, The Record Base',
    quote: 'We built The Record Base for artists and labels that want clean operations, strong branding, and real support instead of feeling like just another upload.',
  },
  {
    name: 'Holy House Records',
    role: 'Label Partner',
    quote: 'The team workflows, branded release presentation, and hands-on release support make this feel much closer to a real label home than a basic distributor dashboard.',
  },
];

const fallbackStaffMembers = [
  {
    name: 'Jaxon West',
    title: 'CEO',
    supportRole: 'Chairman Of The Board',
    image: '/staff/jaxon-west.jpg',
    icon: Crown,
    message: 'Directs The Record Base with the experience to lead the company forward.',
    description: 'CEO and creative lead behind the company vision.',
  },
  {
    name: 'Daniel Mennenga',
    title: 'COO',
    supportRole: 'Vice Chairman Of The Board',
    image: '/staff/danielphoto.jpg',
    icon: BadgeCheck,
    message: 'Leads operations and supports Jaxon across the business.',
    description: 'COO focused on execution, support, and internal coordination.',
  },
  {
    name: 'Chief Administrative Officer',
    title: 'CAO',
    image: null,
    icon: null,
    vacant: true,
    abbreviation: 'CAO',
    supportRole: 'Board Member',
    message: 'We keep the business organized and accountable.',
    description: 'Handles governance, contracts, and internal administration.',
  },
  {
    name: 'Chief Assistant Executive Officer',
    title: 'ACEO',
    image: null,
    icon: null,
    vacant: true,
    abbreviation: 'ACEO',
    supportRole: 'Board Member',
    message: 'We keep the leadership bench ready for growth.',
    description: 'Vacant seat reserved for assistant executive oversight and board participation.',
  },
  {
    name: 'Chief Assistant Chief Operating Officer',
    title: 'ACOO',
    image: null,
    icon: null,
    vacant: true,
    abbreviation: 'ACOO',
    supportRole: 'Board Member',
    message: 'We support operations with room to expand.',
    description: 'Vacant seat reserved for assistant operational leadership and board participation.',
  },
  {
    name: 'Chief Compliance Officer',
    title: 'CCO',
    image: null,
    icon: null,
    vacant: true,
    abbreviation: 'CCO',
    message: "We don't allow fake streams or stolen music.",
    description: 'Oversees metadata integrity, copyright protection, and anti-fraud compliance.',
  },
  {
    name: 'Chief Marketing Officer',
    title: 'CMO',
    image: null,
    icon: null,
    vacant: true,
    abbreviation: 'CMO',
    message: 'We help our artists get heard.',
    description: 'Leads brand development, discovery, playlisting, and social growth.',
  },
  {
    name: 'Chief Technology Officer',
    title: 'CTO',
    image: null,
    icon: null,
    vacant: true,
    abbreviation: 'CTO',
    message: 'Our software is the future.',
    description: 'Architects the distribution engine, APIs, infrastructure, and security.',
  },
  {
    name: 'Chief Financial Officer',
    title: 'CFO',
    image: null,
    icon: null,
    vacant: true,
    abbreviation: 'CFO',
    message: 'We keep the numbers clean.',
    description: 'Manages budgeting, reporting, and financial oversight.',
  },
  {
    name: 'Chief Revenue Officer',
    title: 'CRO',
    image: null,
    icon: null,
    vacant: true,
    abbreviation: 'CRO',
    message: 'We grow the company without losing the artist focus.',
    description: 'Guides partnerships, monetization, and long-term revenue strategy.',
  },
];

const trustSections = [
  {
    title: 'Delivery Timelines By Plan',
    body: 'Artist releases move through the standard queue. Partner releases get faster internal handling. Manager, Label, and Enterprise accounts get priority operational support so urgent calendars are easier to hit.',
  },
  {
    title: 'Royalties Explainer',
    body: 'Each plan has a clear royalty model, and Label plans unlock the strongest payout control. Splits, withdrawals, and reporting are built to stay readable as your catalog grows.',
  },
  {
    title: 'Release Review Standards',
    body: 'Before delivery, we look at metadata quality, rights confirmation, artwork readiness, artist profiles, and track details so fewer releases stall later in store review.',
  },
];

const proofStats = [
  { value: '150+', label: 'Platforms Reached' },
  { value: 'Fast', label: 'Distribution' },
  { value: '100%', label: 'Royalties On Label' },
  { value: 'Roles + Teams', label: 'Built For Real Collaboration' },
];

const pricingShowcasePlans = [
  {
    id: 'label',
    name: 'Label',
    price: '$10',
    period: '/year',
    badge: 'Best Value',
    badgeTone: 'border-[#3b82f6] text-[#1d4ed8] bg-white',
    surface: 'bg-white',
    buttonClass: 'bg-[#3b82f6] hover:bg-[#2f6fd1] text-white',
    description: 'Best for roster-driven teams and full label branding.',
    cta: 'Get Started',
  },
  {
    id: 'manager',
    name: 'Manager',
    price: '$5',
    period: '/year',
    badge: 'Most Popular',
    badgeTone: 'border-amber-300 text-amber-700 bg-amber-100',
    surface: 'bg-[#fff8e6]',
    buttonClass: 'bg-[#3b82f6] hover:bg-[#2f6fd1] text-white',
    description: 'Built for managers coordinating multiple artists.',
    cta: 'Get Started',
  },
  {
    id: 'artist',
    name: 'Artist',
    price: '$0',
    period: '/year',
    badge: 'Starter',
    badgeTone: 'border-emerald-200 text-emerald-700 bg-white',
    surface: 'bg-white',
    buttonClass: 'bg-[#3b82f6] hover:bg-[#2f6fd1] text-white',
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

const competitorColumns = [
  { key: 'trb', label: 'The Record Base' },
  { key: 'distrokid', label: 'DistroKid' },
  { key: 'tunecore', label: 'TuneCore' },
  { key: 'cdbaby', label: 'CD Baby' },
];

const competitorMatrix = [
  { feature: 'Custom label branding', values: { trb: 'yes', distrokid: 'partial', tunecore: 'partial', cdbaby: 'no' } },
  { feature: 'Team collaboration roles', values: { trb: 'yes', distrokid: 'partial', tunecore: 'partial', cdbaby: 'no' } },
  { feature: 'Manager workflow', values: { trb: 'yes', distrokid: 'no', tunecore: 'partial', cdbaby: 'no' } },
  { feature: 'Smart links and pre-save', values: { trb: 'yes', distrokid: 'yes', tunecore: 'partial', cdbaby: 'partial' } },
  { feature: 'Royalty split workflow', values: { trb: 'yes', distrokid: 'partial', tunecore: 'partial', cdbaby: 'no' } },
  { feature: 'Hands-on operational support', values: { trb: 'yes', distrokid: 'partial', tunecore: 'partial', cdbaby: 'partial' } },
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

const fitQuizQuestions = [
  {
    id: 'role',
    label: 'What best describes you?',
    helper: 'Start with the lane that fits your day-to-day.',
    options: [
      { value: 'solo', label: 'Solo creator', description: 'I release my own music.' },
      { value: 'growing_artist', label: 'Growing artist', description: 'I’m gaining traction and want more support.' },
      { value: 'manager', label: 'Manager or team', description: 'I handle multiple artists or collaborators.' },
      { value: 'label', label: 'Label or company', description: 'I run an operation with a roster or catalog.' },
    ],
  },
  {
    id: 'scope',
    label: 'How many artists are you managing?',
    helper: 'This helps us size the workflow you actually need.',
    options: [
      { value: 'one', label: 'Just me', description: 'One artist, one brand, one release pipeline.' },
      { value: 'few', label: '2 to 5 artists', description: 'A small roster that needs structure.' },
      { value: 'many', label: '6 or more artists', description: 'A larger catalog with more moving parts.' },
      { value: 'org', label: 'Agency or org', description: 'Multiple teams, clients, or custom needs.' },
    ],
  },
  {
    id: 'support',
    label: 'What kind of help do you want?',
    helper: 'We’ll point you to the plan level that matches your support style.',
    options: [
      { value: 'self', label: 'Self-serve', description: 'I want to move quickly and stay hands-on.' },
      { value: 'priority', label: 'Priority support', description: 'I want faster help when something matters.' },
      { value: 'workflow', label: 'Team workflow help', description: 'I need shared tools and collaboration.' },
      { value: 'custom', label: 'Custom onboarding', description: 'I want a tailored setup and dedicated support.' },
    ],
  },
];

const quizPlanOrder = ['artist', 'partner', 'manager', 'label', 'enterprise'];

function getPlanCtaAction(planId) {
  return {
    artist: 'signup',
    partner: 'partner',
    manager: 'manager_checkout',
    label: 'label',
    enterprise: 'enterprise',
  }[planId] || 'signup';
}

function getPlanById(planId) {
  return plans.find((plan) => plan.id === planId) || plans[0];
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
  const [promoCodeStatus, setPromoCodeStatus] = useState('idle');
  const [form, setForm] = useState(initialInquiryState);
  const [quizAnswers, setQuizAnswers] = useState({});
  const [staffMembers, setStaffMembers] = useState(fallbackStaffMembers);
  const referralSlug = (searchParams.get('ref') || '').trim().toLowerCase();
  const referralQuery = referralSlug ? `?ref=${encodeURIComponent(referralSlug)}` : '';
  const showAffiliateQuiz = Boolean(referralSlug);

  const inquiryMeta = useMemo(() => activeInquiry ? inquiryContent[activeInquiry] : null, [activeInquiry]);
  const InquiryIcon = inquiryMeta?.icon;

  const quizResult = useMemo(() => {
    const score = {
      artist: 0,
      partner: 0,
      manager: 0,
      label: 0,
      enterprise: 0,
    };

    const { role, scope, support } = quizAnswers;

    if (role === 'solo') {
      score.artist += 4;
      score.partner += 1;
    } else if (role === 'growing_artist') {
      score.partner += 4;
      score.artist += 1;
    } else if (role === 'manager') {
      score.manager += 4;
      score.label += 1;
    } else if (role === 'label') {
      score.label += 3;
      score.enterprise += 2;
    }

    if (scope === 'one') {
      score.artist += 3;
      score.partner += 1;
    } else if (scope === 'few') {
      score.manager += 3;
      score.label += 1;
    } else if (scope === 'many') {
      score.label += 3;
      score.enterprise += 1;
    } else if (scope === 'org') {
      score.enterprise += 4;
      score.label += 1;
    }

    if (support === 'self') {
      score.artist += 2;
      score.partner += 1;
    } else if (support === 'priority') {
      score.partner += 2;
      score.manager += 1;
    } else if (support === 'workflow') {
      score.manager += 2;
      score.label += 1;
    } else if (support === 'custom') {
      score.enterprise += 3;
      score.label += 1;
    }

    const ordered = quizPlanOrder
      .map((id) => ({ id, score: score[id] }))
      .sort((left, right) => right.score - left.score || quizPlanOrder.indexOf(left.id) - quizPlanOrder.indexOf(right.id));

    const recommendedId = ordered[0]?.id || 'artist';
    const recommendedPlan = getPlanById(recommendedId);
    const answeredCount = Object.values(quizAnswers).filter(Boolean).length;

    return {
      recommendedId,
      recommendedPlan,
      answeredCount,
      totalQuestions: fitQuizQuestions.length,
      isComplete: answeredCount === fitQuizQuestions.length,
    };
  }, [quizAnswers]);

  useEffect(() => {
    const loadReferral = async () => {
      if (!referralSlug) return;
      try {
        const { data } = await publicAPI.getAffiliatePage(referralSlug);
        if (data?.promo_code) {
          setPromoCodeInput((current) => current || data.promo_code);
          setPromoCodeStatus('active');
        }
      } catch (err) {
        console.error('Failed to load referral page:', err);
      }
    };

    const loadStaff = async () => {
      try {
        const { data } = await publicAPI.getSiteStaff();
        if (!Array.isArray(data) || data.length === 0) return;
        setStaffMembers(
          data.map((member) => ({
            ...member,
            image: member.image_url || member.image || null,
            supportRole: member.support_role || member.supportRole || null,
          })).sort((left, right) => (left.order_index || 0) - (right.order_index || 0)),
        );
      } catch (err) {
        console.error('Failed to load public staff cards:', err);
      }
    };

    loadReferral();
    loadStaff();
  }, [referralSlug]);

  useEffect(() => {
    if (!showAffiliateQuiz) {
      setQuizAnswers({});
    }
  }, [showAffiliateQuiz]);

  const updateForm = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const leadershipMembers = staffMembers.filter((member) => (member.section || '').toLowerCase() === 'leadership');
  const boardSeatMembers = staffMembers.filter((member) => (member.section || '').toLowerCase() === 'executive');
  const executiveSeatMembers = staffMembers.filter((member) => (member.section || '').toLowerCase() === 'department_head');
  const customSeatMembers = staffMembers.filter((member) => !['leadership', 'executive', 'department_head'].includes((member.section || '').toLowerCase()));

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

  const updateQuizAnswer = (questionId, value) => {
    setQuizAnswers((current) => ({ ...current, [questionId]: value }));
  };

  const handleQuizAction = () => {
    const plan = quizResult.recommendedPlan;
    const action = getPlanCtaAction(plan.id);
    handleCTA(action);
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

      <section className="pb-10">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="rounded-3xl border border-[#0070f3]/20 bg-[#0070f3]/8 p-5 sm:p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-xs uppercase tracking-[0.22em] text-[#66a8ff]">Have a code?</p>
                <h2 className="font-unbounded text-xl text-white">Enter a promo code before checkout</h2>
                <p className="mt-2 text-sm text-gray-400">
                  If you came from a referral page, we’ll try to load the code automatically. You can also type one here.
                </p>
              </div>
              <div className="w-full sm:w-[320px]">
                <Input
                  value={promoCodeInput}
                  onChange={(e) => {
                    setPromoCodeInput(e.target.value);
                    setPromoCodeStatus('manual');
                  }}
                  placeholder="Enter promo code"
                  className="bg-surface border-white/10 text-white uppercase tracking-[0.18em]"
                />
                <p className="mt-2 text-xs text-gray-500">
                  {promoCodeStatus === 'active' ? 'Loaded from your referral link.' : 'This code will be sent to Stripe at checkout.'}
                </p>
              </div>
            </div>
            <div className="mt-5 flex flex-wrap gap-3">
              <Button
                type="button"
                onClick={() => {
                  const quizEl = document.getElementById('affiliate-quiz');
                  quizEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className="bg-white/10 text-white hover:bg-white/20"
              >
                Take the quiz
              </Button>
            </div>
          </div>
        </div>
      </section>

      <section className="pb-16">
        <div className="bg-[#3773c9] py-6 sm:py-10">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="rounded-[2rem] border border-white/20 bg-white shadow-[0_20px_80px_rgba(3,18,58,0.2)] overflow-hidden">
              <div className="px-5 py-6 sm:px-8 sm:py-8 text-center">
                <p className="text-sm font-medium text-[#3773c9]">Select the plan that&apos;s best for you.</p>
                <h2 className="mt-2 font-unbounded text-2xl sm:text-3xl font-black text-slate-900">
                  Choose your lineup.
                </h2>
                <p className="mx-auto mt-3 max-w-2xl text-sm sm:text-base text-slate-600">
                  A clean, side-by-side view of the plans most artists and teams start with.
                </p>
              </div>

              <div className="grid gap-4 px-4 pb-4 sm:px-6 lg:grid-cols-3 lg:gap-0 lg:px-0">
                {pricingShowcasePlans.map((plan, index) => (
                  <motion.div
                    key={plan.id}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.35, delay: index * 0.08 }}
                    className={`relative rounded-2xl border border-slate-200 p-5 sm:p-6 ${plan.surface} ${
                      index === 1 ? 'lg:scale-[1.02] lg:z-10 lg:shadow-[0_18px_50px_rgba(8,15,40,0.12)]' : ''
                    } ${index !== pricingShowcasePlans.length - 1 ? 'lg:border-r-0' : ''}`}
                  >
                    <div className="flex items-center justify-center">
                      <span className={`inline-flex rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] ${plan.badgeTone}`}>
                        {plan.badge}
                      </span>
                    </div>
                    <div className="mt-4 text-center">
                      <h3 className="font-unbounded text-2xl font-black text-slate-900">{plan.name}</h3>
                      <p className="mt-4 text-sm text-slate-600">Starting at</p>
                      <div className="mt-1 flex items-baseline justify-center gap-1">
                        <span className="font-unbounded text-4xl font-black text-slate-900">{plan.price}</span>
                        <span className="text-sm text-slate-500">{plan.period}</span>
                      </div>
                      <p className="mt-2 text-sm text-slate-600">{plan.description}</p>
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

              <div className="border-t border-slate-200">
                <div className="grid grid-cols-[1.3fr_repeat(3,minmax(0,1fr))] bg-slate-50 text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
                  <div className="px-4 py-4 sm:px-6">Recommended for</div>
                  <div className="px-4 py-4 text-center sm:px-6">Label</div>
                  <div className="px-4 py-4 text-center sm:px-6 bg-[#fff8e6]">Manager</div>
                  <div className="px-4 py-4 text-center sm:px-6">Artist</div>
                </div>

                {pricingShowcaseFeatures.map((feature, index) => (
                  <div
                    key={feature.label}
                    className={`grid grid-cols-[1.3fr_repeat(3,minmax(0,1fr))] border-t border-slate-200 ${
                      index % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'
                    }`}
                  >
                    <div className="px-4 py-4 text-sm font-medium text-slate-900 sm:px-6">
                      {feature.label}
                    </div>
                    {['label', 'manager', 'artist'].map((planId) => (
                      <div
                        key={`${feature.label}-${planId}`}
                        className={`px-4 py-4 text-center sm:px-6 ${planId === 'manager' ? 'bg-[#fff8e6]' : ''}`}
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

              <div className="px-5 py-4 text-center text-sm text-slate-600 sm:px-8">
                Need Partner or Enterprise? Those options are still available below for application-based or custom setups.
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="affiliate-quiz" className="pb-12">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="rounded-3xl border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(0,112,243,0.18),rgba(10,10,10,0.96)_55%)] overflow-hidden">
              <div className="grid lg:grid-cols-[1.1fr_0.9fr]">
                <div className="p-6 sm:p-8 border-b lg:border-b-0 lg:border-r border-white/10">
                  <p className="text-xs uppercase tracking-[0.22em] text-[#66a8ff] mb-3">
                    {showAffiliateQuiz ? 'Affiliate fit quiz' : 'Plan fit quiz'}
                  </p>
                  <h2 className="font-unbounded text-2xl sm:text-3xl font-bold text-white">
                    Tell us what you do, and we’ll point you to the right plan
                  </h2>
                  <p className="mt-3 max-w-2xl text-sm sm:text-base text-gray-400">
                    {showAffiliateQuiz
                      ? 'If you came here through a partner link, answer a few quick questions about your role, roster, and support needs. We’ll use that to highlight the plan that fits your workflow best.'
                      : 'Answer a few quick questions about your role, roster, and support needs. We’ll use that to highlight the plan that fits your workflow best.'}
                  </p>
                  <div className="mt-6 grid gap-4 sm:grid-cols-3">
                    <div className="rounded-2xl border border-white/10 bg-black/30 p-4">
                      <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Step 1</p>
                      <p className="mt-1 text-sm text-white">Who are you?</p>
                    </div>
                    <div className="rounded-2xl border border-white/10 bg-black/30 p-4">
                      <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Step 2</p>
                      <p className="mt-1 text-sm text-white">How big is the operation?</p>
                    </div>
                    <div className="rounded-2xl border border-white/10 bg-black/30 p-4">
                      <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Step 3</p>
                      <p className="mt-1 text-sm text-white">How much support do you want?</p>
                    </div>
                  </div>
                </div>

                <div className="p-6 sm:p-8">
                  <div className="rounded-2xl border border-[#0070f3]/20 bg-[#0070f3]/8 p-5 sm:p-6">
                    <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff]">Recommended plan</p>
                    <div className="mt-2 flex flex-wrap items-baseline gap-3">
                      <h3 className="font-unbounded text-2xl text-white">{quizResult.recommendedPlan.name}</h3>
                      <span className="inline-flex items-center rounded-full border border-[#0070f3]/30 bg-[#0070f3]/15 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-[#9cc7ff]">
                        {quizResult.recommendedPlan.tag}
                      </span>
                    </div>
                    <p className="mt-3 text-sm text-gray-300">{quizResult.recommendedPlan.description}</p>
                    <div className="mt-5 flex flex-wrap gap-2">
                      {quizResult.recommendedPlan.features.slice(0, 3).map((feature) => (
                        <span key={feature} className="rounded-full border border-white/10 bg-black/30 px-3 py-1 text-xs text-gray-200">
                          {feature}
                        </span>
                      ))}
                    </div>
                    <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                      <Button
                        onClick={handleQuizAction}
                        className="bg-[#0070f3] hover:bg-[#328bf6] text-white"
                      >
                        Use this recommendation
                        <ArrowRight className="ml-2 h-4 w-4" />
                      </Button>
                      <div className="text-sm text-gray-400 sm:pt-2">
                        {quizResult.isComplete
                          ? 'Your answers are enough to make a strong recommendation.'
                          : `Answer ${quizResult.answeredCount}/${quizResult.totalQuestions} questions to refine the match.`}
                      </div>
                    </div>
                  </div>

                  <div className="mt-6 space-y-4">
                    {fitQuizQuestions.map((question) => (
                      <div key={question.id} className="rounded-2xl border border-white/10 bg-surface p-4 sm:p-5">
                        <div className="mb-4">
                          <p className="font-semibold text-white">{question.label}</p>
                          <p className="text-sm text-gray-400">{question.helper}</p>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                          {question.options.map((option) => {
                            const active = quizAnswers[question.id] === option.value;
                            return (
                              <button
                                key={option.value}
                                type="button"
                                onClick={() => updateQuizAnswer(question.id, option.value)}
                                className={`rounded-xl border p-4 text-left transition-all ${
                                  active
                                    ? 'border-[#0070f3] bg-[#0070f3]/15 shadow-[0_0_0_1px_rgba(0,112,243,0.2)]'
                                    : 'border-white/10 bg-black/20 hover:border-[#0070f3]/40 hover:bg-white/[0.04]'
                                }`}
                              >
                                <div className="text-sm font-semibold text-white">{option.label}</div>
                                <div className="mt-1 text-xs leading-5 text-gray-400">{option.description}</div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

      <section className="pb-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5 gap-8">
            {plans.map((plan, i) => (
              <motion.div
                key={plan.name}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: i * 0.08 }}
                className={`relative rounded-lg border p-8 pt-10 flex flex-col min-w-0 ${
                  quizResult.recommendedId === plan.id
                    ? 'border-[#0070f3] bg-[#0070f3]/8 shadow-[0_0_0_1px_rgba(0,112,243,0.2)]'
                    : plan.popular
                    ? 'border-[#0070f3] bg-surface-elevated'
                    : 'border-white/10 bg-surface'
                }`}
                data-testid={`plan-${plan.name.toLowerCase()}`}
              >
                {quizResult.recommendedId === plan.id && (
                  <div className="absolute -top-3 right-4">
                    <span className="rounded-full border border-[#0070f3]/30 bg-[#0070f3] px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-white shadow-[0_0_0_1px_rgba(10,10,10,0.45)]">
                      Quiz match
                    </span>
                  </div>
                )}
                {plan.popular && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                    <span className="bg-[#0070f3] text-white text-[11px] font-bold px-3 py-1 rounded-full whitespace-nowrap shadow-[0_0_0_1px_rgba(10,10,10,0.5)]">
                      MOST POPULAR
                    </span>
                  </div>
                )}

                <div className="mb-6">
                  <div className="flex items-start gap-2 mb-2 flex-wrap">
                    <h3 className="font-unbounded text-xl font-bold text-white break-words">
                      {plan.name}
                    </h3>
                    <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-[#0070f3]/15 text-[#0070f3] whitespace-nowrap">
                      {plan.tag}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-1 flex-wrap">
                    <span className="font-unbounded text-4xl font-black text-white break-words">
                      {plan.price}
                    </span>
                    {plan.period && <span className="text-gray-400">{plan.period}</span>}
                  </div>
                  <p className="text-gray-400 text-sm mt-2">{plan.description}</p>
                </div>

                <ul className="space-y-3 mb-8 flex-1">
                  {plan.features.map((feature, j) => (
                    <li key={j} className="flex items-start gap-3 text-gray-300 text-sm">
                      <Check className="w-5 h-5 text-[#0070f3] shrink-0 mt-0.5" />
                      {feature}
                    </li>
                  ))}
                </ul>

                <Button
                  onClick={() => handleCTA(plan.ctaAction)}
                  disabled={checkoutPlan === plan.id || (checkoutPlan && ['label', 'manager'].includes(plan.id))}
                  className={`w-full ${
                    plan.popular
                      ? 'bg-[#0070f3] hover:bg-[#328bf6] text-white'
                      : ['label', 'manager_checkout'].includes(plan.ctaAction)
                      ? 'bg-white/10 hover:bg-white/20 text-white border border-[#0070f3]/50'
                      : 'bg-white/10 hover:bg-white/20 text-white'
                  }`}
                  data-testid={`plan-${plan.name.toLowerCase()}-cta`}
                >
                  {checkoutPlan === plan.id ? (
                    <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Processing...</>
                  ) : (
                    <>{plan.cta}<ArrowRight className="w-4 h-4 ml-2" /></>
                  )}
                </Button>

                {plan.note && (
                  <p className="text-xs text-gray-500 text-center mt-3">{plan.note}</p>
                )}
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      <section className="pb-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="rounded-2xl border border-white/10 bg-surface overflow-hidden">
            <div className="px-6 py-5 border-b border-white/10">
              <h2 className="font-unbounded text-2xl font-bold text-white">Compare Plan Access</h2>
              <p className="text-sm text-gray-400 mt-1">Every plan includes core artist access tools, with higher tiers adding team workflows, branding, and support.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[880px]">
                <thead className="bg-white/5">
                  <tr className="text-left text-xs uppercase tracking-[0.18em] text-gray-500">
                    <th className="px-6 py-4">Feature</th>
                    {plans.map((plan) => (
                      <th key={plan.id} className="px-4 py-4 text-center">{plan.name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[
                    ['Unlimited releases', ['Included', 'Included', 'Included', 'Included', 'Included']],
                    ['Royalties', ['90%', '95%', 'Managed workflows', '100%', 'Custom']],
                    ['Team access', ['-', '-', 'Included', 'Included', 'Included']],
                    ['Artist roster workspace', ['-', '-', 'Included', 'Included', 'Included']],
                    ['Custom branding', ['-', 'Profile branding', '-', 'Included', 'Included']],
                    ['Bank withdrawals', ['Included', 'Included', 'Included', 'Included', 'Included']],
                    ['Release scheduling', ['Included', 'Included', 'Included', 'Included', 'Included']],
                    ['Spotify for Artists access', ['Included', 'Included', 'Included', 'Included', 'Included']],
                    ['Apple Music official artist access', ['Included', 'Included', 'Included', 'Included', 'Included']],
                    ['YouTube Official Artist Channel access', ['Included', 'Included', 'Included', 'Included', 'Included']],
                    ['Priority support', ['Email', 'Priority', 'Priority', 'Dedicated', 'White-glove']],
                    ['Onboarding help', ['Self-serve', 'Application', 'Manager-first', 'Self-serve', 'Tailored']],
                  ].map(([feature, values], index) => (
                    <tr key={feature} className={index % 2 === 0 ? 'bg-transparent' : 'bg-white/[0.03]'}>
                      <td className="px-6 py-4 text-sm text-white">{feature}</td>
                      {values.map((value, valueIndex) => (
                        <td key={`${feature}-${plans[valueIndex].id}`} className="px-4 py-4 text-center text-sm text-gray-300">
                          {value}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      <section className="pb-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-[0.95fr_1.05fr] gap-6">
            <div className="rounded-2xl border border-white/10 bg-surface p-6">
              <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff] mb-3">Why Teams Switch</p>
              <h2 className="font-unbounded text-2xl text-white mb-3">The Record Base vs Everyone Else</h2>
              <p className="text-sm text-gray-400 mb-6">
                Strong self-serve distributors do a lot well. The Record Base wins where teams care about branding, workflow clarity, and actual release operations.
              </p>
              <div className="rounded-xl border border-white/10 overflow-hidden">
                <div className="grid grid-cols-[1.4fr_repeat(4,minmax(120px,1fr))] bg-white/5 text-xs uppercase tracking-[0.18em] text-gray-500">
                  <div className="px-4 py-3">Capability</div>
                  {competitorColumns.map((column) => (
                    <div key={column.key} className="px-4 py-3 text-center">{column.label}</div>
                  ))}
                </div>
                {competitorMatrix.map((row, index) => (
                  <div key={row.feature} className={`grid grid-cols-[1.4fr_repeat(4,minmax(120px,1fr))] ${index % 2 === 0 ? 'bg-transparent' : 'bg-white/[0.03]'}`}>
                    <div className="px-4 py-4 text-sm text-white">{row.feature}</div>
                    {competitorColumns.map((column) => {
                      const value = row.values[column.key];
                      return (
                        <div key={column.key} className="px-4 py-4 flex justify-center">
                          {value === 'yes' ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs text-emerald-300">
                              <Check className="w-3 h-3" />
                              Yes
                            </span>
                          ) : value === 'partial' ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs text-amber-200">
                              <Minus className="w-3 h-3" />
                              Partial
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full border border-red-500/30 bg-red-500/10 px-3 py-1 text-xs text-red-300">
                              <X className="w-3 h-3" />
                              No
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
              <div className="grid sm:grid-cols-2 gap-3 mt-6">
                {distrokidComparison.map((item) => (
                  <div key={item.area} className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                    <p className="text-white font-medium mb-2">{item.area}</p>
                    <p className="text-sm text-blue-100 mb-1">The Record Base: {item.recordBase}</p>
                    <p className="text-sm text-gray-400">Typical competitor setup: {item.distrokid}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-surface p-6">
              <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff] mb-3">Proof And Policy</p>
              <div className="grid sm:grid-cols-2 gap-4 mb-6">
                {proofStats.map((stat) => (
                  <div key={stat.label} className="rounded-lg border border-[#0070f3]/20 bg-[#0070f3]/5 p-4">
                    <p className="font-unbounded text-2xl text-white">{stat.value}</p>
                    <p className="text-sm text-gray-400 mt-1">{stat.label}</p>
                  </div>
                ))}
              </div>
              <div className="grid gap-4 mb-6">
                {trustSections.map((section) => (
                  <div key={section.title} className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                    <h3 className="text-white font-semibold mb-2">{section.title}</h3>
                    <p className="text-sm text-gray-400">{section.body}</p>
                  </div>
                ))}
              </div>
              <div className="grid md:grid-cols-2 gap-4">
                {testimonials.map((testimonial) => (
                  <div key={testimonial.name} className="rounded-lg border border-[#0070f3]/20 bg-[#0070f3]/5 p-5">
                    <p className="text-sm text-white mb-4">"{testimonial.quote}"</p>
                    <p className="text-sm font-semibold text-white">{testimonial.name}</p>
                    <p className="text-xs text-gray-400">{testimonial.role}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="pb-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="rounded-3xl border border-white/10 bg-surface overflow-hidden">
            <div className="px-6 sm:px-8 py-7 border-b border-white/10 bg-white/[0.02]">
              <p className="text-xs uppercase tracking-[0.22em] text-[#66a8ff] mb-3">Leadership Team</p>
              <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
                <div>
                  <h2 className="font-unbounded text-2xl sm:text-3xl font-bold text-white">Meet Our Team</h2>
                  <p className="text-sm text-gray-400 mt-2 max-w-2xl">
                    Jaxon and Daniel lead the company today, and the CAO, ACEO, and ACOO seats sit with them because they cover business affairs, support, and operations.
                  </p>
                </div>
                <div className="text-sm text-gray-500">
                  Built to feel personal, not anonymous.
                </div>
              </div>
            </div>

            <div className="p-6 sm:p-8 space-y-10">
              <div>
                <div className="flex flex-col items-center text-center gap-2 mb-6">
                  <h3 className="font-unbounded text-lg sm:text-xl font-bold text-white">Leadership</h3>
                  <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Top of the org chart</p>
                </div>
                <div className="mx-auto grid max-w-5xl gap-6 md:grid-cols-2">
                  {leadershipMembers.map((member, index) => (
                    <motion.div
                      key={member.name}
                      initial={{ opacity: 0, y: 18 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.45, delay: 0.08 + index * 0.08 }}
                      className="h-full"
                    >
                      <ExecutiveCard member={member} />
                    </motion.div>
                  ))}
                </div>
              </div>

              <div className="border-t border-white/10 pt-8 space-y-8">
                <div>
                <div className="flex flex-col items-center text-center gap-2 mb-6">
                  <h3 className="font-unbounded text-lg sm:text-xl font-bold text-white">Leadership Team</h3>
                  <p className="text-xs uppercase tracking-[0.18em] text-gray-500">CAO, ACEO, and ACOO</p>
                </div>
                  <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-4 sm:p-5">
                    <div className="mx-auto grid max-w-6xl gap-6 md:grid-cols-3">
                      {boardSeatMembers.map((member, index) => (
                        <motion.div
                          key={member.name}
                          initial={{ opacity: 0, y: 18 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.45, delay: 0.18 + index * 0.06 }}
                          className="h-full"
                        >
                          <ExecutiveCard member={member} />
                        </motion.div>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="flex flex-col items-center text-center gap-2 mb-6">
                    <h3 className="font-unbounded text-lg sm:text-xl font-bold text-white">Department Leads</h3>
                    <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Ready for growth</p>
                  </div>
                  <div className="mx-auto grid max-w-7xl gap-6 md:grid-cols-2 xl:grid-cols-4">
                    {executiveSeatMembers.map((member, index) => (
                      <motion.div
                        key={member.name}
                        initial={{ opacity: 0, y: 18 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.45, delay: 0.3 + index * 0.06 }}
                        className="h-full"
                      >
                        <ExecutiveCard member={member} />
                      </motion.div>
                    ))}
                  </div>
                </div>

                {customSeatMembers.length > 0 && (
                  <div className="border-t border-white/10 pt-8">
                    <div className="flex flex-col items-center text-center gap-2 mb-6">
                      <h3 className="font-unbounded text-lg sm:text-xl font-bold text-white">Custom Seats</h3>
                      <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Owner-managed additions</p>
                    </div>
                    <div className="mx-auto grid max-w-7xl gap-6 md:grid-cols-2 xl:grid-cols-4">
                      {customSeatMembers.map((member, index) => (
                        <motion.div
                          key={member.id || member.slot_key || member.name}
                          initial={{ opacity: 0, y: 18 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.45, delay: 0.36 + index * 0.06 }}
                          className="h-full"
                        >
                          <ExecutiveCard member={member} />
                        </motion.div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="py-20 border-t border-white/10">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid md:grid-cols-3 gap-6">
            {[
              {
                title: 'For Artists',
                body: 'Start on Artist with release scheduling, Spotify for Artists access, Apple Music official artist access, and YouTube Official Artist Channel access already included.',
                icon: Music,
              },
              {
                title: 'For Managers',
                body: 'Manager is built for people coordinating releases across multiple artists and collaborators.',
                icon: Users,
              },
              {
                title: 'For Organizations',
                body: 'Enterprise gives agencies, labels, and catalog teams a high-touch setup with custom support.',
                icon: Building2,
              },
            ].map((item, i) => {
              const Icon = item.icon;
              return (
                <motion.div
                  key={item.title}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4, delay: 0.15 + i * 0.06 }}
                  className="rounded-lg border border-white/10 bg-surface p-6"
                >
                  <div className="w-10 h-10 rounded-lg bg-[#0070f3]/15 flex items-center justify-center mb-4">
                    <Icon className="w-5 h-5 text-[#0070f3]" />
                  </div>
                  <h3 className="text-white font-semibold mb-2">{item.title}</h3>
                  <p className="text-sm text-gray-400">{item.body}</p>
                </motion.div>
              );
            })}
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
