import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  BadgeCheck,
  Building2,
  CalendarDays,
  Check,
  Clock3,
  Crown,
  ExternalLink,
  FileCheck2,
  Loader2,
  Music2,
  ShieldCheck,
  Sparkles,
  UserRound,
  WalletCards,
} from 'lucide-react';
import { SOCIAL_PRODUCT_NAME, SocialBrandLockup } from '../components/SocialBrand';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import { useAuth } from '../contexts/AuthContext';
import { paymentsAPI, verificationAPI } from '../lib/api';

const FALLBACK_PLANS = [
  {
    id: 'basic',
    display_name: 'Basic',
    monthly_amount_cents: 149,
    yearly_amount_cents: 1499,
    badge_types: [],
    requires_manual_review: false,
  },
  {
    id: 'verified',
    display_name: 'Verified',
    monthly_amount_cents: 299,
    yearly_amount_cents: 2999,
    badge_types: ['blue'],
    requires_manual_review: true,
  },
  {
    id: 'verified_plus',
    display_name: 'Verified+',
    monthly_amount_cents: 599,
    yearly_amount_cents: 5999,
    badge_types: ['blue', 'gold'],
    requires_manual_review: true,
  },
];

const PLAN_DETAILS = {
  basic: {
    icon: Music2,
    eyebrow: 'For listeners and emerging voices',
    description: 'An entry TRB Today membership without identity verification.',
    features: ['Main posts up to 1,000 characters', 'Monthly or annual option', 'Cancel renewal from this page', 'No badge or identity review'],
    accent: 'border-white/10 bg-[#111111]',
  },
  verified: {
    icon: BadgeCheck,
    eyebrow: 'For artists and creators',
    description: 'A blue badge after a Record Base owner review.',
    features: ['Main posts up to 1,000 characters', 'Blue badge after owner approval', 'Public-evidence review', 'No charge before approval'],
    accent: 'border-[#525252]/45 bg-gradient-to-b from-[#191919] to-[#101010]',
  },
  verified_plus: {
    icon: Crown,
    eyebrow: 'For established creators',
    description: 'Our highest individual TRB Today tier, with blue verification after review.',
    features: ['Main posts up to 1,000 characters', 'Blue individual badge after approval', 'Priority creator review', 'No charge before approval'],
    accent: 'border-amber-400/45 bg-gradient-to-b from-[#2b210e] to-[#111111]',
  },
};

const EVIDENCE_LABELS = {
  official_website: 'Official website',
  controlled_social_profile: 'Controlled social profile',
  trb_catalog_ownership: 'TRB catalog or roster ownership',
  trb_account_history: 'Record Base account history',
  industry_article: 'Industry article or profile',
  written_explanation: 'Written explanation',
  other: 'Other supporting evidence',
};

const STATUS_COPY = {
  awaiting_payment_method: {
    label: 'Payment method needed',
    body: 'Save a payment method to enter owner review. You will not be charged unless the application is approved.',
    tone: 'border-amber-400/30 bg-amber-400/10 text-amber-100',
  },
  pending: {
    label: 'Pending owner review',
    body: 'Your evidence is in the verification queue. No charge is made while the application is pending.',
    tone: 'border-blue-400/30 bg-blue-400/10 text-blue-100',
  },
  pending_review: {
    label: 'Pending owner review',
    body: 'Your evidence is in the verification queue. No charge is made while the application is pending.',
    tone: 'border-blue-400/30 bg-blue-400/10 text-blue-100',
  },
  approval_processing: {
    label: 'Owner approval is processing',
    body: 'Your approval and billing activation are being finalized. Application and membership controls stay locked so the action cannot be duplicated.',
    tone: 'border-violet-400/30 bg-violet-400/10 text-violet-100',
  },
  approved_pending_activation: {
    label: 'Approved — activating',
    body: 'The owner approved your application. Your badge appears after the first subscription charge succeeds.',
    tone: 'border-violet-400/30 bg-violet-400/10 text-violet-100',
  },
  approved: {
    label: 'Approved',
    body: 'Your verification review is approved.',
    tone: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-100',
  },
  revocation_processing: {
    label: 'Badge revoked — stopping billing',
    body: 'The badge is no longer active. The Record Base is finishing the related subscription update.',
    tone: 'border-amber-400/30 bg-amber-400/10 text-amber-100',
  },
  revocation_pending_cancellation: {
    label: 'Badge revoked — billing follow-up needed',
    body: 'The badge is no longer active, but the Record Base must retry the subscription cancellation before another application can start.',
    tone: 'border-red-400/30 bg-red-400/10 text-red-100',
  },
  rejected: {
    label: 'Not approved',
    body: 'This application was not approved and no verification subscription was activated.',
    tone: 'border-red-400/30 bg-red-400/10 text-red-100',
  },
  revoked: {
    label: 'Badge revoked',
    body: 'This verification badge is no longer active.',
    tone: 'border-red-400/30 bg-red-400/10 text-red-100',
  },
};

const BILLING_LABELS = {
  none: 'No subscription',
  checkout_pending: 'Checkout pending',
  awaiting_payment_method: 'Payment method needed',
  pending_review: 'Pending review',
  approved_pending_activation: 'Activating after approval',
  active: 'Active',
  trialing: 'Trialing',
  canceling: 'Ends after paid period',
  cancellation_failed: 'Cancellation retry needed',
  past_due: 'Payment needs attention',
  unpaid: 'Unpaid',
  incomplete: 'Payment incomplete',
  canceled: 'Canceled',
};

const PERIOD_END_CANCELLATION_STATUSES = new Set(['active', 'trialing']);
const IMMEDIATE_CANCELLATION_STATUSES = new Set(['past_due', 'unpaid', 'incomplete']);
const SELF_SERVICE_CANCELLATION_STATUSES = new Set([...PERIOD_END_CANCELLATION_STATUSES, ...IMMEDIATE_CANCELLATION_STATUSES]);
const MEMBERSHIP_CHANGE_LOCK_STATUSES = new Set(['active', 'trialing', 'canceling', 'past_due', 'unpaid', 'incomplete', 'cancellation_failed']);
const TIER_SELECTION_LOCK_STATUSES = new Set([...MEMBERSHIP_CHANGE_LOCK_STATUSES, 'checkout_pending', 'awaiting_payment_method', 'pending_review', 'approval_processing', 'approved_pending_activation', 'cancellation_failed']);
const OPEN_APPLICATION_STATUSES = new Set(['awaiting_payment_method', 'pending', 'pending_review', 'approval_processing', 'approved_pending_activation', 'revocation_processing', 'revocation_pending_cancellation']);

function formatPrice(cents) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(cents || 0) / 100);
}

function planName(value) {
  if (value === 'verified_plus') return 'Verified+';
  if (value === 'verified') return 'Verified';
  if (value === 'basic') return 'Basic';
  return value ? value.replace(/_/g, ' ') : 'No plan';
}

function safeExternalUrl(value) {
  if (!value) return '';
  try {
    const parsed = new URL(value);
    return ['http:', 'https:'].includes(parsed.protocol) ? parsed.toString() : '';
  } catch {
    return '';
  }
}

function normalizeEvidence(application) {
  const items = Array.isArray(application?.evidence_items) ? application.evidence_items : [];
  if (items.length) return items;
  if (!application?.evidence_url && !application?.evidence_summary) return [];
  return [{
    type: 'other',
    url: application.evidence_url,
    description: application.evidence_summary,
  }];
}

export default function SocialVerification() {
  const { user } = useAuth();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [plans, setPlans] = useState(FALLBACK_PLANS);
  const [accountStatus, setAccountStatus] = useState(null);
  const [selectedPlan, setSelectedPlan] = useState('verified');
  const [billingInterval, setBillingInterval] = useState('month');
  const [accountType, setAccountType] = useState('individual');
  const [displayName, setDisplayName] = useState(user?.name || user?.artist_name || user?.label_name || '');
  const [evidence, setEvidence] = useState({
    officialWebsite: '',
    controlledSocial: '',
    catalogOwnership: '',
    accountHistory: '',
    industryArticle: '',
    industryArticleNote: '',
    writtenExplanation: '',
    otherUrl: '',
    otherDescription: '',
  });
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [resumingSetup, setResumingSetup] = useState(false);
  const [canceling, setCanceling] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(location.state?.successMessage || '');

  const load = async () => {
    setLoading(true);
    setError('');
    const setupSessionId = searchParams.get('session_id');
    if (searchParams.get('verification_setup') === 'complete' && setupSessionId) {
      try {
        const { data } = await paymentsAPI.checkStatus(setupSessionId);
        const paymentMethodReady = ['ready', 'verified'].includes(data?.verification_payment_method_status || data?.payment_status);
        setSuccess(paymentMethodReady
          ? 'Payment method saved. Your application is now waiting for owner review, and no charge has been made.'
          : 'Payment setup returned successfully. Stripe confirmation is still syncing; refresh this page to check the review status.');
        window.history.replaceState({}, '', '/social/verification');
      } catch (err) {
        setError(err.response?.data?.detail || 'We could not confirm the saved payment method yet. Refresh to check again.');
      }
    } else if (searchParams.get('membership') === 'active') {
      setSuccess(location.state?.successMessage || `${SOCIAL_PRODUCT_NAME} Basic is active.`);
      window.history.replaceState({}, '', '/social/verification');
    }
    const [plansResult, statusResult] = await Promise.allSettled([
      verificationAPI.getPlans(),
      verificationAPI.getMine(),
    ]);
    if (plansResult.status === 'fulfilled' && Array.isArray(plansResult.value.data?.plans) && plansResult.value.data.plans.length) {
      setPlans(plansResult.value.data.plans);
    }
    if (statusResult.status === 'fulfilled') {
      const statusData = statusResult.value.data || null;
      setAccountStatus(statusData);
      const currentSubscription = statusData?.subscription || {};
      const currentApplication = statusData?.latest_application || {};
      const applicationLocked = OPEN_APPLICATION_STATUSES.has(currentApplication.status);
      const currentBillingStatus = currentSubscription.billing_status || currentSubscription.status;
      const removedBadgeCanReplaceCheckout = Boolean(statusData?.badge_removed) && currentBillingStatus === 'checkout_pending';
      const subscriptionLocked = TIER_SELECTION_LOCK_STATUSES.has(currentBillingStatus) && !removedBadgeCanReplaceCheckout;
      const currentPlan = applicationLocked
        ? currentApplication.plan_tier || currentApplication.plan || currentSubscription.plan_tier || currentSubscription.plan
        : currentSubscription.plan_tier || currentSubscription.plan || currentApplication.plan_tier || currentApplication.plan;
      const currentInterval = applicationLocked
        ? currentApplication.billing_interval || currentSubscription.billing_interval
        : currentSubscription.billing_interval || currentApplication.billing_interval;
      const selectionLocked = applicationLocked || subscriptionLocked;
      if (currentPlan && selectionLocked) setSelectedPlan(currentPlan);
      else if (statusData?.badge_removed) setSelectedPlan('verified');
      else if (statusData?.verified) setSelectedPlan('basic');
      if (selectionLocked && ['month', 'year'].includes(currentInterval)) setBillingInterval(currentInterval);
    } else {
      setError(statusResult.reason?.response?.data?.detail || 'Could not load your verification status.');
    }
    setLoading(false);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!displayName && user) setDisplayName(user.name || user.artist_name || user.label_name || '');
  }, [displayName, user]);

  const selectedPlanData = useMemo(
    () => plans.find((plan) => plan.id === selectedPlan) || FALLBACK_PLANS.find((plan) => plan.id === selectedPlan),
    [plans, selectedPlan],
  );
  const latestApplication = accountStatus?.latest_application;
  const applicationStatus = latestApplication?.status;
  const subscription = accountStatus?.subscription || {};
  const subscriptionStatus = subscription.billing_status || subscription.status || accountStatus?.billing_status || 'none';
  const hasActiveBadge = Boolean(accountStatus?.verified);
  const badgeRemoved = Boolean(accountStatus?.badge_removed) && !hasActiveBadge;
  const displayedApplicationStatus = badgeRemoved && applicationStatus === 'approved' ? 'revoked' : applicationStatus;
  const applicationCopy = STATUS_COPY[displayedApplicationStatus];
  const hasOpenApplication = OPEN_APPLICATION_STATUSES.has(applicationStatus);
  const hasSubscriptionRecord = Boolean(subscription.plan_tier || subscription.plan);
  const activeMembership = ['active', 'trialing'].includes(subscriptionStatus);
  const membershipChangeLocked = MEMBERSHIP_CHANGE_LOCK_STATUSES.has(subscriptionStatus) && !activeMembership;
  const replaceablePendingCheckout = badgeRemoved && subscriptionStatus === 'checkout_pending';
  const tierSelectionLocked = (TIER_SELECTION_LOCK_STATUSES.has(subscriptionStatus) && !replaceablePendingCheckout && !activeMembership) || hasOpenApplication;
  const currentEvidence = normalizeEvidence(latestApplication);
  const postCharacterLimit = Number(accountStatus?.post_character_limit || 280);
  const canRequestGold = Boolean(accountStatus?.can_request_gold);
  const requestedBadge = selectedPlan === 'verified_plus' && accountType === 'organization' ? 'gold' : 'blue';
  const organizationPlan = plans.find((plan) => plan.id === 'verified_plus') || FALLBACK_PLANS.find((plan) => plan.id === 'verified_plus');
  const canReapplyAfterRevocation = badgeRemoved && !membershipChangeLocked && !hasOpenApplication;

  const updateEvidence = (key, value) => setEvidence((current) => ({ ...current, [key]: value }));

  const buildEvidenceItems = () => [
    { type: 'official_website', url: evidence.officialWebsite.trim() },
    { type: 'controlled_social_profile', url: evidence.controlledSocial.trim() },
    { type: 'trb_catalog_ownership', description: evidence.catalogOwnership.trim() },
    { type: 'trb_account_history', description: evidence.accountHistory.trim() },
    { type: 'industry_article', url: evidence.industryArticle.trim(), description: evidence.industryArticleNote.trim() },
    { type: 'written_explanation', description: evidence.writtenExplanation.trim() },
    { type: 'other', url: evidence.otherUrl.trim(), description: evidence.otherDescription.trim() },
  ].filter((item) => item.url || item.description);

  const handlePlanSubmit = async (event) => {
    event.preventDefault();
    if (submitting || hasOpenApplication) return;
    setError('');
    setSuccess('');

    if (membershipChangeLocked) {
      setError('This membership cannot be changed while its current billing state is active. Contact support if you need help changing tiers.');
      return;
    }

    const badgePlan = selectedPlan !== 'basic';
    const currentPlan = subscription.plan_tier || subscription.plan;
    const directMembershipChange = activeMembership && (selectedPlan !== currentPlan || billingInterval !== subscription.billing_interval) && (selectedPlan === 'basic' || (hasActiveBadge && requestedBadge === 'blue'));
    if (directMembershipChange) {
      if (selectedPlan === 'basic' && hasActiveBadge && !window.confirm('Downgrade to Basic? Your paid verification badge will be removed immediately.')) return;
      setSubmitting(true);
      try {
        const { data } = await verificationAPI.changeSubscription({ plan_tier: selectedPlan, billing_interval: billingInterval });
        setSuccess(data?.message || 'Membership updated.');
        await load();
      } catch (err) {
        setError(err.response?.data?.detail?.message || err.response?.data?.detail || 'Could not change this membership.');
      } finally { setSubmitting(false); }
      return;
    }
    const evidenceItems = buildEvidenceItems();
    if (badgePlan) {
      if (hasActiveBadge) {
        setError('This account already has an active badge. A second paid badge application cannot be started.');
        return;
      }
      if (requestedBadge === 'gold' && !canRequestGold) {
        setError('Gold verification requires an eligible label or organization account.');
        return;
      }
      if (!displayName.trim()) {
        setError('Enter the public name that should be reviewed.');
        return;
      }
      if (evidence.writtenExplanation.trim().length < 20) {
        setError('Add a written explanation of at least 20 characters.');
        return;
      }
      if (!evidenceItems.some((item) => item.type !== 'written_explanation')) {
        setError('Add at least one supporting evidence item in addition to your written explanation. A link is optional.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const originUrl = window.location.origin;
      const response = badgePlan
        ? await verificationAPI.apply({
          plan: selectedPlan,
          billing_interval: billingInterval,
          verification_type: requestedBadge,
          display_name: displayName.trim(),
          evidence_url: [evidence.officialWebsite, evidence.controlledSocial, evidence.industryArticle, evidence.otherUrl]
            .map((value) => safeExternalUrl(value.trim()))
            .find(Boolean) || undefined,
          evidence_summary: evidenceItems
            .map((item) => `${EVIDENCE_LABELS[item.type] || item.type}: ${item.description || item.url}`)
            .join('\n')
            .slice(0, 2500),
          evidence_items: evidenceItems,
          origin_url: originUrl,
        })
        : await verificationAPI.subscribe({
          plan: 'basic',
          billing_interval: billingInterval,
          origin_url: originUrl,
        });
      const checkoutUrl = safeExternalUrl(response.data?.url || response.data?.checkout_url);
      if (checkoutUrl) {
        window.location.assign(checkoutUrl);
        return;
      }
      setSuccess(response.data?.message || (badgePlan ? 'Application submitted for owner review.' : 'Basic subscription started.'));
      await load();
    } catch (err) {
      setError(err.response?.data?.detail || err.message || 'Could not continue with this plan.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async () => {
    const cancelImmediately = IMMEDIATE_CANCELLATION_STATUSES.has(subscriptionStatus);
    const confirmation = cancelImmediately
      ? 'Stop this billing attempt now? The membership and any subscription badge will end immediately.'
      : 'Turn off renewal? Your access and badge will remain until the paid period ends.';
    if (canceling || !SELF_SERVICE_CANCELLATION_STATUSES.has(subscriptionStatus) || !window.confirm(confirmation)) return;
    setCanceling(true);
    setError('');
    setSuccess('');
    try {
      const { data } = await verificationAPI.cancelSubscription({ reason: `Canceled by subscriber from ${SOCIAL_PRODUCT_NAME} verification.` });
      setSuccess(data?.message || (cancelImmediately ? 'Billing stopped and the membership was canceled.' : 'Renewal canceled. Access remains through the paid period.'));
      await load();
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not cancel renewal.');
    } finally {
      setCanceling(false);
    }
  };

  const handleResumeSetup = async () => {
    if (resumingSetup || !latestApplication?.id) return;
    setResumingSetup(true);
    setError('');
    setSuccess('');
    try {
      const { data } = await verificationAPI.resumePaymentSetup(latestApplication.id, { origin_url: window.location.origin });
      const checkoutUrl = safeExternalUrl(data?.url || data?.checkout_url);
      if (data?.reconciled && !checkoutUrl) {
        setSuccess('Payment method confirmed. Your application is now waiting for owner review, and no charge has been made.');
        await load();
        setResumingSetup(false);
        return;
      }
      if (!checkoutUrl) throw new Error('Stripe did not return a secure setup link.');
      window.location.assign(checkoutUrl);
    } catch (err) {
      setError(err.response?.data?.detail || err.message || 'Could not resume payment-method setup.');
      setResumingSetup(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#050505] text-white">
      <header className="sticky top-0 z-50 border-b border-white/10 bg-[#080808]/95 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link to="/social" className="min-w-0 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#a3a3a3] focus:ring-offset-2 focus:ring-offset-[#080808]" aria-label={`${SOCIAL_PRODUCT_NAME} timeline`}>
            <SocialBrandLockup compact />
          </Link>
          <nav className="flex shrink-0 items-center gap-2" aria-label={`${SOCIAL_PRODUCT_NAME} membership navigation`}>
            <Link to="/social" className="rounded-full border border-white/10 px-3 py-2 text-sm font-bold text-slate-200 transition hover:border-[#a3a3a3]/50 hover:bg-[#a3a3a3]/10 hover:text-white">
              Timeline
            </Link>
            <Link to="/dashboard" className="hidden rounded-full border border-white/10 px-3 py-2 text-sm font-bold text-slate-200 transition hover:border-[#a3a3a3]/50 hover:bg-[#a3a3a3]/10 hover:text-white sm:inline-flex">
              TRB Dashboard
            </Link>
            <span className="hidden max-w-[180px] truncate rounded-full bg-white/[0.06] px-3 py-2 text-sm text-slate-300 md:inline-block">
              {user?.name || user?.artist_name || user?.label_name || 'Account'}
            </span>
          </nav>
        </div>
      </header>

      <main className="min-h-[calc(100vh-4rem)] bg-[#050505] text-white">
        <div className="border-b border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(255,255,255,0.09),transparent_34%),linear-gradient(135deg,#050505,#141414_55%,#090909)]">
          <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
            <Link to="/social" className="inline-flex items-center gap-2 text-sm font-semibold text-[#b3b3b3] transition hover:text-white">
              <ArrowLeft className="h-4 w-4" /> Back to {SOCIAL_PRODUCT_NAME}
            </Link>
            <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-end">
              <div>
                <SocialBrandLockup className="mb-5" />
                <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-extrabold uppercase tracking-[0.18em] text-[#d4d4d4]">
                  <Sparkles className="h-3.5 w-3.5" /> {SOCIAL_PRODUCT_NAME} memberships
                </div>
                <h1 className="mt-5 max-w-3xl font-unbounded text-3xl leading-tight sm:text-5xl">Build trust around the music—not around a payment.</h1>
                <p className="mt-4 max-w-2xl text-base leading-7 text-slate-300 sm:text-lg">
                  Choose your {SOCIAL_PRODUCT_NAME} tools, submit public evidence, and let The Record Base review every badge. Paying never guarantees verification.
                </p>
              </div>
              <div className="rounded-2xl border border-emerald-400/25 bg-emerald-400/[0.07] p-5">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-300" />
                  <div>
                    <p className="font-bold text-emerald-100">Review first, charge second</p>
                    <p className="mt-1 text-sm leading-6 text-emerald-100/70">Badge applicants save a payment method, but the first charge happens only after owner approval. No government ID verification is requested.</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          {loading ? (
            <div className="flex min-h-[420px] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-[#a3a3a3]" /><span className="sr-only">Loading verification plans</span></div>
          ) : (
            <>
              {(error || success) && (
                <div className={`mb-6 rounded-2xl border p-4 text-sm ${error ? 'border-red-400/30 bg-red-400/10 text-red-100' : 'border-emerald-400/30 bg-emerald-400/10 text-emerald-100'}`} role={error ? 'alert' : 'status'}>
                  {error || success}
                </div>
              )}

              {(latestApplication || hasSubscriptionRecord || hasActiveBadge) && (
                <CurrentStatus
                  application={latestApplication}
                  applicationCopy={applicationCopy}
                  subscription={subscription}
                  subscriptionStatus={subscriptionStatus}
                  postCharacterLimit={postCharacterLimit}
                  verified={hasActiveBadge}
                  badgeRemoved={badgeRemoved}
                  verificationType={accountStatus?.verification_type}
                  evidence={currentEvidence}
                  canceling={canceling}
                  onCancel={handleCancel}
                  resumingSetup={resumingSetup}
                  onResumeSetup={handleResumeSetup}
                />
              )}

              {canReapplyAfterRevocation && (
                <div className="mb-8 rounded-2xl border border-white/15 bg-white/[0.04] p-5">
                  <p className="font-extrabold text-white">Your previous badge was removed</p>
                  <p className="mt-1 text-sm leading-6 text-slate-400">You can purchase a completely new badge application below. It will return to owner review, and the new payment method is charged only if the owner approves it.{replaceablePendingCheckout ? ' Your unfinished Basic checkout will be closed automatically when the new badge application starts.' : ''}</p>
                </div>
              )}

              <section aria-labelledby="membership-heading">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#b3b3b3]">Individual memberships</p>
                    <h2 id="membership-heading" className="mt-2 text-2xl font-black sm:text-3xl">Choose an individual plan</h2>
                  </div>
                  <div className="inline-flex w-fit rounded-full border border-white/10 bg-black/25 p-1" aria-label="Billing interval">
                    {['month', 'year'].map((interval) => (
                      <button
                        key={interval}
                        type="button"
                        disabled={tierSelectionLocked}
                        onClick={() => setBillingInterval(interval)}
                        className={`rounded-full px-4 py-2 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-60 ${billingInterval === interval ? 'bg-[#d4d4d4] text-black' : 'text-slate-400 hover:bg-white/[0.06] hover:text-white'}`}
                        aria-pressed={billingInterval === interval}
                      >
                        {interval === 'month' ? 'Monthly' : 'Annual'}{interval === 'year' && <span className="ml-1 text-emerald-600">Save</span>}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-6 grid gap-4 lg:grid-cols-3">
                  {plans.map((plan) => <PlanCard key={plan.id} plan={plan} interval={billingInterval} selected={selectedPlan === plan.id && accountType === 'individual'} disabled={tierSelectionLocked} onSelect={() => {
                    setSelectedPlan(plan.id);
                    setAccountType('individual');
                  }} />)}
                </div>

                <div className="mt-8">
                  <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-amber-300">Organization payment</p>
                  <h3 className="mt-2 text-2xl font-black">Gold verification for organizations</h3>
                  <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">Labels, management companies, publishers, and other eligible music organizations apply and pay through this separate area.</p>
                  <OrganizationPlanCard
                    plan={organizationPlan}
                    interval={billingInterval}
                    selected={selectedPlan === 'verified_plus' && accountType === 'organization'}
                    disabled={tierSelectionLocked || hasActiveBadge || !canRequestGold}
                    eligible={canRequestGold}
                    onSelect={() => {
                      setSelectedPlan('verified_plus');
                      setAccountType('organization');
                    }}
                  />
                </div>
                {hasActiveBadge && !hasSubscriptionRecord && <div className="mt-4 rounded-2xl border border-emerald-400/25 bg-emerald-400/[0.07] p-4 text-sm leading-6 text-emerald-100">Your existing {accountStatus?.verification_type === 'gray' ? 'Official Record Base' : accountStatus?.verification_type || 'verified'} badge is active. Verified and Verified+ applications are disabled to protect that badge; Basic remains available for the 1,000-character posting benefit.</div>}
              </section>

              <form onSubmit={handlePlanSubmit} className="mt-8 overflow-hidden rounded-3xl border border-white/10 bg-[#0d0d0d] shadow-2xl shadow-black/30">
                <div className="border-b border-white/10 bg-gradient-to-r from-[#171717] to-[#101010] p-5 sm:p-7">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#b3b3b3]">Selected membership</p>
                      <h2 className="mt-2 text-2xl font-black">{accountType === 'organization' ? 'Organization Verified' : planName(selectedPlan)}</h2>
                      <p className="mt-1 text-sm text-slate-400">{selectedPlan === 'basic' ? 'No badge or identity review is included.' : accountType === 'organization' ? 'Your organization evidence will be reviewed for a gold badge.' : 'Your evidence and account will be reviewed by the Record Base owner.'}</p>
                    </div>
                    <div className="rounded-2xl border border-white/10 bg-black/25 px-4 py-3 text-right">
                      <p className="text-2xl font-black">{formatPrice(billingInterval === 'year' ? selectedPlanData?.yearly_amount_cents : selectedPlanData?.monthly_amount_cents)}</p>
                      <p className="text-xs text-slate-400">per {billingInterval}</p>
                    </div>
                  </div>
                </div>

                {membershipChangeLocked ? (
                  <div className="grid gap-5 p-5 sm:grid-cols-[minmax(0,1fr)_280px] sm:p-7">
                    <div>
                      <h3 className="text-xl font-extrabold">Your {planName(subscription.plan_tier || subscription.plan)} membership is {['past_due', 'unpaid', 'incomplete'].includes(subscriptionStatus) ? 'waiting on payment' : subscriptionStatus === 'canceling' ? 'scheduled to end' : subscriptionStatus === 'cancellation_failed' ? 'waiting for billing cleanup' : 'active'}</h3>
                      <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">Tier changes are not available in self-service yet. Your current membership remains selected so a second subscription cannot be started.</p>
                    </div>
                    <div className="rounded-2xl border border-white/10 bg-black/25 p-4 text-sm text-slate-300">
                      <p className="flex items-center gap-2 font-bold text-white"><ShieldCheck className="h-4 w-4 text-[#d4d4d4]" /> Need a plan change?</p>
                      <Link to="/support/new" className="mt-3 inline-flex items-center gap-1 text-sm font-bold text-[#b3b3b3] hover:underline">Contact Record Base support <ExternalLink className="h-3.5 w-3.5" /></Link>
                    </div>
                  </div>
                ) : selectedPlan !== 'basic' ? (
                  <div className="grid gap-8 p-5 sm:p-7 lg:grid-cols-[minmax(0,1fr)_320px]">
                    <div className="min-w-0 space-y-7">
                      <section>
                        <h3 className="flex items-center gap-2 text-lg font-extrabold"><UserRound className="h-5 w-5 text-[#d4d4d4]" /> Account being reviewed</h3>
                        <div className="mt-4 grid gap-4 sm:grid-cols-2">
                          <div className="sm:col-span-2">
                            <Label htmlFor="verification-display-name" className="text-slate-200">Public artist, creator, or organization name</Label>
                            <Input id="verification-display-name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={160} className="mt-2 border-white/10 bg-black/25 text-white" required />
                          </div>
                          {accountType === 'organization' && <div className="sm:col-span-2 rounded-2xl border border-amber-400/30 bg-amber-400/[0.07] p-4 text-sm text-amber-100"><span className="font-extrabold">Organization application:</span> this review is for a gold organization badge and uses the separate organization price shown above.</div>}
                        </div>
                      </section>

                      <section>
                        <h3 className="flex items-center gap-2 text-lg font-extrabold"><FileCheck2 className="h-5 w-5 text-[#d4d4d4]" /> Public evidence</h3>
                        <p className="mt-1 text-sm leading-6 text-slate-400">Provide everything that applies. We use public proof and your Record Base history—not a government ID.</p>
                        <div className="mt-4 grid gap-4 sm:grid-cols-2">
                          <EvidenceUrl id="official-website" label="Official website" value={evidence.officialWebsite} onChange={(value) => updateEvidence('officialWebsite', value)} placeholder="https://your-official-site.com" />
                          <EvidenceUrl id="controlled-social" label="Controlled social profile" value={evidence.controlledSocial} onChange={(value) => updateEvidence('controlledSocial', value)} placeholder="https://instagram.com/yourprofile" />
                          <EvidenceText id="catalog-ownership" label="TRB catalog, artist, or label ownership" value={evidence.catalogOwnership} onChange={(value) => updateEvidence('catalogOwnership', value)} placeholder="Name the releases, artist profile, or label roster you control." />
                          <EvidenceText id="account-history" label="Record Base account history" value={evidence.accountHistory} onChange={(value) => updateEvidence('accountHistory', value)} placeholder="Describe your account history, deliveries, or team relationship." />
                          <EvidenceUrl id="industry-article" label="Supporting article or industry profile" value={evidence.industryArticle} onChange={(value) => updateEvidence('industryArticle', value)} placeholder="https://publication.com/profile" />
                          <EvidenceText id="industry-note" label="Article context" value={evidence.industryArticleNote} onChange={(value) => updateEvidence('industryArticleNote', value)} placeholder="Explain how the article supports this identity." compact />
                          <div className="sm:col-span-2">
                            <EvidenceText id="written-explanation" label="Written explanation" value={evidence.writtenExplanation} onChange={(value) => updateEvidence('writtenExplanation', value)} placeholder="Explain who you are, why this identity is notable, and how you control the account." required />
                          </div>
                          <EvidenceUrl id="other-evidence-url" label="Other supporting link" value={evidence.otherUrl} onChange={(value) => updateEvidence('otherUrl', value)} placeholder="https://..." />
                          <EvidenceText id="other-evidence-description" label="Other evidence details" value={evidence.otherDescription} onChange={(value) => updateEvidence('otherDescription', value)} placeholder="Add any other useful context." compact />
                        </div>
                      </section>
                    </div>

                    <aside className="h-fit rounded-2xl border border-white/10 bg-black/25 p-5 lg:sticky lg:top-24">
                      <div className="flex items-center gap-3">
                        <div className={`flex h-11 w-11 items-center justify-center rounded-full ${requestedBadge === 'gold' ? 'bg-amber-400/15 text-amber-300' : 'bg-blue-400/15 text-blue-300'}`}>
                          {requestedBadge === 'gold' ? <Building2 className="h-5 w-5" /> : <BadgeCheck className="h-5 w-5" />}
                        </div>
                        <div>
                          <p className="font-extrabold">{requestedBadge === 'gold' ? 'Gold organization badge' : 'Blue verification badge'}</p>
                          <p className="text-xs text-slate-400">Requested—not guaranteed</p>
                        </div>
                      </div>
                      <ol className="mt-5 space-y-4 text-sm text-slate-300">
                        <ReviewStep number="1" text="Submit evidence and save a payment method securely." />
                        <ReviewStep number="2" text="The Record Base owner reviews the identity and evidence." />
                        <ReviewStep number="3" text="Only approval triggers the first charge and badge activation." />
                      </ol>
                      <div className="mt-5 border-t border-white/10 pt-5 text-xs leading-5 text-slate-500">
                        A paid application can still be rejected. Rejected applications are not activated or charged.
                      </div>
                    </aside>
                  </div>
                ) : (
                  <div className="grid gap-5 p-5 sm:grid-cols-[minmax(0,1fr)_280px] sm:p-7">
                    <div>
                      <h3 className="text-xl font-extrabold">{SOCIAL_PRODUCT_NAME} tools without a badge</h3>
                      <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">Basic does not enter identity review and never adds a checkmark. Stripe checkout starts the subscription immediately after payment.</p>
                    </div>
                    <div className="rounded-2xl border border-white/10 bg-black/25 p-4 text-sm text-slate-300">
                      <p className="flex items-center gap-2 font-bold text-white"><WalletCards className="h-4 w-4 text-[#d4d4d4]" /> Standard checkout</p>
                      <p className="mt-2 text-xs leading-5 text-slate-500">Badge review and delayed charging apply only to Verified and Verified+.</p>
                    </div>
                  </div>
                )}

                <div className="flex flex-col gap-3 border-t border-white/10 bg-black/20 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-7">
                  <p className="max-w-2xl text-xs leading-5 text-slate-500">By continuing, you agree to recurring billing for the selected interval and the <Link to="/verification-policy" className="text-[#b3b3b3] hover:underline">Verification Policy</Link>. Canceling turns off renewal; access remains through the paid period.</p>
                  <Button type="submit" disabled={submitting || hasOpenApplication || membershipChangeLocked} className="min-w-[190px] rounded-full bg-[#3a3a3a] px-6 font-extrabold text-white hover:bg-[#525252] disabled:opacity-50">
                    {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : selectedPlan === 'basic' ? <WalletCards className="mr-2 h-4 w-4" /> : <ShieldCheck className="mr-2 h-4 w-4" />}
                    {submitting ? 'Updating membership…' : membershipChangeLocked ? 'Membership change unavailable' : hasOpenApplication ? 'Application action in progress' : activeMembership && selectedPlan !== (subscription.plan_tier || subscription.plan) ? (selectedPlan === 'basic' || hasActiveBadge ? 'Change membership' : 'Apply for badge upgrade') : selectedPlan === 'basic' ? 'Continue to checkout' : accountType === 'organization' ? 'Submit organization review and save payment method' : 'Submit and save payment method'}
                  </Button>
                </div>
              </form>
            </>
          )}
        </div>
      </main>
    </div>
  );
}

function PlanCard({ plan, interval, selected, disabled, onSelect }) {
  const detail = PLAN_DETAILS[plan.id] || PLAN_DETAILS.basic;
  const Icon = detail.icon;
  const cents = interval === 'year' ? plan.yearly_amount_cents : plan.monthly_amount_cents;
  return (
    <button type="button" onClick={onSelect} disabled={disabled} className={`relative flex h-full flex-col rounded-3xl border p-5 text-left transition focus:outline-none focus:ring-2 focus:ring-[#a3a3a3] disabled:cursor-not-allowed disabled:opacity-60 ${detail.accent} ${selected ? 'ring-2 ring-[#a3a3a3] shadow-xl shadow-[#3a3a3a]/10' : 'hover:-translate-y-0.5 hover:border-white/30'}`} aria-pressed={selected}>
      {plan.id === 'verified' && <span className="absolute right-4 top-4 rounded-full bg-[#3a3a3a] px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-white">Popular</span>}
      <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/[0.07]"><Icon className="h-5 w-5 text-white" /></div>
      <p className="mt-4 text-xs font-bold uppercase tracking-[0.14em] text-slate-400">{detail.eyebrow}</p>
      <div className="mt-2 flex items-baseline gap-2"><h3 className="text-2xl font-black">{plan.display_name || planName(plan.id)}</h3><span className="text-sm text-slate-400">{formatPrice(cents)}/{interval === 'year' ? 'yr' : 'mo'}</span></div>
      <p className="mt-2 text-sm leading-6 text-slate-300">{detail.description}</p>
      <ul className="mt-4 space-y-2 text-sm text-slate-300">
        {detail.features.map((feature) => <li key={feature} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />{feature}</li>)}
      </ul>
      <span className={`mt-5 inline-flex w-fit rounded-full px-3 py-1.5 text-xs font-extrabold ${selected ? 'bg-[#d4d4d4] text-black' : 'bg-white/[0.07] text-slate-300'}`}>{selected ? 'Selected' : 'Choose plan'}</span>
    </button>
  );
}

function CurrentStatus({ application, applicationCopy, subscription, subscriptionStatus, postCharacterLimit, verified, badgeRemoved, verificationType, evidence, canceling, onCancel, resumingSetup, onResumeSetup }) {
  const applicationPlan = application?.plan_tier || application?.plan;
  const subscriptionPlan = subscription?.plan_tier || subscription?.plan;
  const statusTitle = badgeRemoved
    ? 'Badge removed'
    : subscriptionPlan || applicationPlan
    ? planName(subscriptionPlan || applicationPlan)
    : verificationType === 'gray'
      ? 'Official Record Base badge'
      : `${verificationType || 'Verified'} badge`;
  const activationPaymentUrl = safeExternalUrl(application?.activation_payment_url);
  const cancelImmediately = IMMEDIATE_CANCELLATION_STATUSES.has(subscriptionStatus);
  return (
    <section className="mb-10 overflow-hidden rounded-3xl border border-white/10 bg-[#0d0d0d]" aria-labelledby="current-membership-heading">
      <div className="flex flex-col gap-4 border-b border-white/10 p-5 sm:flex-row sm:items-start sm:justify-between sm:p-6">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#b3b3b3]">Your current status</p>
          <h2 id="current-membership-heading" className="mt-2 text-2xl font-black capitalize">{statusTitle}</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <StatusChip icon={WalletCards} label={badgeRemoved && subscriptionStatus === 'checkout_pending' ? 'Ready to replace' : BILLING_LABELS[subscriptionStatus] || subscriptionStatus.replace(/_/g, ' ')} />
          {(subscription?.billing_interval || application?.billing_interval) && <StatusChip icon={CalendarDays} label={(subscription?.billing_interval || application?.billing_interval) === 'year' ? 'Annual' : 'Monthly'} />}
          {postCharacterLimit > 280 && <StatusChip icon={FileCheck2} label={`${postCharacterLimit.toLocaleString()} character posts`} />}
          {verified && <StatusChip icon={BadgeCheck} label="Badge active" />}
        </div>
      </div>
      {applicationCopy && (
        <div className={`m-5 rounded-2xl border p-4 sm:m-6 ${applicationCopy.tone}`}>
          <div className="flex items-start gap-3">
            <Clock3 className="mt-0.5 h-5 w-5 shrink-0" />
            <div className="min-w-0 flex-1"><p className="font-extrabold">{applicationCopy.label}</p><p className="mt-1 text-sm leading-6 opacity-75">{applicationCopy.body}</p>{application?.decision_reason && <p className="mt-3 border-t border-current/20 pt-3 text-sm">Review note: {application.decision_reason}</p>}{application?.status === 'awaiting_payment_method' && application?.payment_setup_resume_available !== false && <Button type="button" onClick={onResumeSetup} disabled={resumingSetup} className="mt-4 rounded-full bg-amber-100 font-extrabold text-amber-950 hover:bg-white">{resumingSetup && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Continue payment setup</Button>}{application?.status === 'approved_pending_activation' && activationPaymentUrl && <a href={activationPaymentUrl} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-2 rounded-full bg-violet-100 px-4 py-2 text-sm font-extrabold text-violet-950 transition hover:bg-white">Complete approved payment <ExternalLink className="h-4 w-4" /></a>}{application?.status === 'approved_pending_activation' && activationPaymentUrl && <p className="mt-2 text-xs opacity-70">Your badge remains unavailable until Stripe confirms the subscription is active.</p>}</div>
          </div>
        </div>
      )}
      {evidence.length > 0 && (
        <div className="border-t border-white/10 px-5 py-5 sm:px-6">
          <p className="text-sm font-extrabold">Evidence on file</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {evidence.map((item, index) => {
              const url = safeExternalUrl(item.url);
              return <div key={`${item.type}-${index}`} className="rounded-xl border border-white/10 bg-black/20 p-3"><p className="text-xs font-bold uppercase tracking-wide text-[#b3b3b3]">{EVIDENCE_LABELS[item.type] || item.type?.replace(/_/g, ' ') || 'Evidence'}</p>{(item.description || item.summary) && <p className="mt-1 whitespace-pre-wrap text-sm leading-5 text-slate-300">{item.description || item.summary}</p>}{url && <a href={url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 break-all text-xs font-bold text-[#b3b3b3] hover:underline">Open evidence <ExternalLink className="h-3 w-3 shrink-0" /></a>}</div>;
            })}
          </div>
        </div>
      )}
      {SELF_SERVICE_CANCELLATION_STATUSES.has(subscriptionStatus) && (
        <div className="flex flex-col gap-3 border-t border-white/10 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="text-xs text-slate-500">{cancelImmediately ? 'This membership is not in a paid active state. Stopping billing cancels it immediately.' : <>Canceling keeps membership and badge access through {subscription?.current_period_end ? new Date(subscription.current_period_end).toLocaleDateString() : 'the paid period'}.</>}</p>
          <Button type="button" variant="outline" onClick={onCancel} disabled={canceling} className="rounded-full border-white/15 text-white hover:bg-white/5">{canceling && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{cancelImmediately ? 'Stop billing' : 'Cancel renewal'}</Button>
        </div>
      )}
    </section>
  );
}

function StatusChip({ icon: Icon, label }) {
  return <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/25 px-3 py-1.5 text-xs font-bold capitalize text-slate-300"><Icon className="h-3.5 w-3.5 text-[#b3b3b3]" />{label}</span>;
}

function OrganizationPlanCard({ plan, interval, selected, disabled, eligible, onSelect }) {
  const cents = interval === 'year' ? plan?.yearly_amount_cents : plan?.monthly_amount_cents;
  return (
    <button type="button" onClick={onSelect} disabled={disabled} aria-pressed={selected} className={`mt-4 flex w-full flex-col gap-5 rounded-3xl border p-5 text-left transition focus:outline-none focus:ring-2 focus:ring-amber-300/60 disabled:cursor-not-allowed disabled:opacity-55 sm:flex-row sm:items-center sm:justify-between ${selected ? 'border-amber-300/60 bg-amber-300/10 ring-2 ring-amber-300/25' : 'border-amber-300/25 bg-[#111111] hover:border-amber-300/45 hover:bg-[#171717]'}`}>
      <span className="flex min-w-0 items-start gap-4">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-300/15 text-amber-300"><Building2 className="h-6 w-6" /></span>
        <span className="min-w-0"><span className="block text-xl font-black text-white">Organization Verified</span><span className="mt-1 block text-sm leading-6 text-slate-400">Gold badge application, organization evidence review, and 1,000-character posts.</span><span className="mt-2 block text-xs font-bold text-amber-200">{eligible ? 'Eligible organization account' : 'Requires an eligible label or organization account'}</span></span>
      </span>
      <span className="shrink-0 text-left sm:text-right"><span className="block text-2xl font-black text-white">{formatPrice(cents)}</span><span className="text-xs text-slate-400">per {interval}</span><span className={`mt-2 block w-fit rounded-full px-3 py-1.5 text-xs font-extrabold sm:ml-auto ${selected ? 'bg-amber-200 text-amber-950' : 'bg-white/[0.07] text-slate-300'}`}>{selected ? 'Selected' : eligible ? 'Choose organization' : 'Not eligible'}</span></span>
    </button>
  );
}

function EvidenceUrl({ id, label, value, onChange, placeholder }) {
  return <div><Label htmlFor={id} className="text-slate-200">{label}</Label><Input id={id} type="url" value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className="mt-2 border-white/10 bg-black/25 text-white placeholder:text-slate-600" /></div>;
}

function EvidenceText({ id, label, value, onChange, placeholder, required = false, compact = false }) {
  return <div><Label htmlFor={id} className="text-slate-200">{label}{required && <span className="ml-1 text-blue-300">Required</span>}</Label><Textarea id={id} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} maxLength={1500} rows={compact ? 3 : 4} className="mt-2 resize-y border-white/10 bg-black/25 text-white placeholder:text-slate-600" required={required} /></div>;
}

function ReviewStep({ number, text }) {
  return <li className="flex gap-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#3a3a3a]/20 text-xs font-black text-[#d4d4d4]">{number}</span><span className="leading-6">{text}</span></li>;
}
