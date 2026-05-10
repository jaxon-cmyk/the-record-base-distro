import { useEffect, useState } from 'react';
import { Layout } from '../components/Layout';
import { billingAPI, paymentsAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '../components/ui/button';
import { Loader2, CreditCard, Receipt, Sparkles, ArrowRight } from 'lucide-react';
import { toast } from '../components/ui/sonner';

const formatPlanName = (plan) => ((plan || '').toLowerCase() === 'manager'
  ? 'Artist+'
  : (plan || '').charAt(0).toUpperCase() + (plan || '').slice(1));

const PAID_PLAN_ORDER = ['manager', 'growth', 'label'];
const PLAN_CATALOG = [
  {
    plan: 'manager',
    label: 'Artist+',
    price: '$5/year',
    description: 'Light convenience tools, saved defaults, and reusable templates.',
  },
  {
    plan: 'growth',
    label: 'Growth',
    price: '$7/year',
    description: 'More analytics, daily stats, and stronger release control.',
  },
  {
    plan: 'label',
    label: 'Label',
    price: '$10/year',
    description: '100% royalties, custom branding, team management, and split tools.',
  },
];

const getPlanRank = (plan) => PAID_PLAN_ORDER.indexOf((plan || '').toLowerCase());

export default function Billing() {
  const { user, refreshUser } = useAuth();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [checkoutPlan, setCheckoutPlan] = useState('');
  const [podcastingCheckoutInterval, setPodcastingCheckoutInterval] = useState('');
  const [podcastingPromoCode, setPodcastingPromoCode] = useState('');
  const [changingPlan, setChangingPlan] = useState('');
  const [cancelingSubscription, setCancelingSubscription] = useState(false);
  const [cancelConfirmationArmed, setCancelConfirmationArmed] = useState(false);
  const [billingActionMessage, setBillingActionMessage] = useState('');
  const [billingActionError, setBillingActionError] = useState('');
  const displayPlanSlug = (summary?.current_plan || summary?.active_paid_plan || user?.active_paid_plan || user?.plan || 'artist').toLowerCase();
  const displayPlan = formatPlanName(displayPlanSlug);
  const planStatus = (summary?.billing_status || summary?.subscription_status || (summary?.has_paid_subscription ? 'active' : 'free')).toLowerCase();
  const currentPaidPlan = (summary?.active_paid_plan || displayPlanSlug || '').toLowerCase();
  const currentRank = getPlanRank(currentPaidPlan);
  const hasActivePaidSubscription = Boolean(summary?.has_paid_subscription);
  const hasBillingActionInFlight = Boolean(checkoutPlan || changingPlan || cancelingSubscription || podcastingCheckoutInterval);
  const podcastingAddon = summary?.podcasting_addon || {};
  const statusLabels = {
    active: 'Active',
    trialing: 'Trialing',
    canceling: 'Canceling',
    past_due: 'Past Due',
    unpaid: 'Unpaid',
    incomplete: 'Incomplete',
    incomplete_expired: 'Expired',
    paused: 'Paused',
    selected: 'Selected',
    free: 'Free',
  };
  const planStatusLabel = statusLabels[planStatus] || planStatus.toUpperCase();
  const planActionLabels = {
    upgrade: 'Upgrade',
    downgrade: 'Downgrade',
    trial: 'Start 7-Day Free Trial',
    subscribe: 'Start Subscription',
    current: 'Current Plan',
  };

  const loadSummary = async () => {
    const loadingTimer = window.setTimeout(() => setLoading(false), 2500);
    try {
      const { data } = await billingAPI.getSummary();
      setSummary(data);
    } catch (err) {
      console.error('Failed to load billing summary:', err);
    } finally {
      window.clearTimeout(loadingTimer);
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSummary();
  }, []);

  useEffect(() => {
    refreshUser().catch((err) => {
      console.error('Failed to refresh billing user:', err);
    });
  }, [refreshUser]);

  const startCheckout = async (plan) => {
    setCheckoutPlan(plan);
    setBillingActionMessage(`Starting ${formatPlanName(plan)} checkout...`);
    setBillingActionError('');
    try {
      const { data } = await paymentsAPI.createCheckout(window.location.origin, plan);
      if (!data?.url) {
        throw new Error('Stripe checkout did not return a redirect URL.');
      }
      window.location.href = data.url;
    } catch (err) {
      toast.error(err.response?.data?.detail || err.message || 'Could not start checkout.');
    } finally {
      setCheckoutPlan('');
      setBillingActionMessage('');
    }
  };

  const startPodcastingCheckout = async (interval) => {
    setPodcastingCheckoutInterval(interval);
    setBillingActionMessage(`Starting podcasting ${interval} checkout...`);
    setBillingActionError('');
    try {
      const { data } = await paymentsAPI.createPodcastingCheckout(window.location.origin, interval, podcastingPromoCode.trim());
      if (!data?.url) {
        throw new Error('Stripe checkout did not return a redirect URL.');
      }
      window.location.href = data.url;
    } catch (err) {
      const detail = err.response?.data?.detail || err.message || 'Could not start podcasting checkout.';
      setBillingActionError(detail);
      toast.error(detail);
    } finally {
      setPodcastingCheckoutInterval('');
      setBillingActionMessage('');
    }
  };

  const changePlan = async (plan) => {
    setChangingPlan(plan);
    setBillingActionMessage(`Updating your plan to ${formatPlanName(plan)}...`);
    setBillingActionError('');
    try {
      const { data } = await billingAPI.changeMySubscription(plan);
      setSummary((current) => current ? ({
        ...current,
        current_plan: data?.plan || plan,
        active_paid_plan: data?.plan || plan,
        subscription_status: data?.subscription_status || current.subscription_status || 'active',
        billing_status: data?.subscription_status || current.billing_status || 'active',
        subscription_cancel_at_period_end: false,
      }) : current);
      toast.success(data?.message || 'Subscription plan updated.');
      await Promise.all([loadSummary(), refreshUser()]);
    } catch (err) {
      const detail = err.response?.data?.detail || err.message || 'Could not change plan.';
      setBillingActionError(detail);
      toast.error(detail);
    } finally {
      setChangingPlan('');
      setBillingActionMessage('');
    }
  };

  const cancelSubscription = async () => {
    if (!cancelConfirmationArmed) {
      setCancelConfirmationArmed(true);
      setBillingActionError('');
      return;
    }

    setCancelingSubscription(true);
    setBillingActionMessage('Canceling your subscription and refreshing billing status...');
    setBillingActionError('');
    try {
      const { data } = await billingAPI.cancelMySubscription();
      setSummary((current) => current ? ({
        ...current,
        subscription_status: 'canceling',
        billing_status: 'canceling',
        subscription_cancel_at_period_end: true,
        subscription_current_period_end: data?.current_period_end || current.subscription_current_period_end,
      }) : current);
      setCancelConfirmationArmed(false);
      toast.success(data?.message || 'Subscription set to cancel at period end.');
      await Promise.all([loadSummary(), refreshUser()]);
    } catch (err) {
      const detail = err.response?.data?.detail || err.message || 'Could not cancel subscription.';
      setBillingActionError(detail);
      toast.error(detail);
    } finally {
      setCancelingSubscription(false);
      setBillingActionMessage('');
    }
  };

  const handlePlanAction = async (plan) => {
    const targetRank = getPlanRank(plan);
    if (hasActivePaidSubscription) {
      if (targetRank === currentRank) {
        return;
      }
      await changePlan(plan);
      return;
    }
    await startCheckout(plan);
  };

  const getPlanActionLabel = (plan) => {
    const targetRank = getPlanRank(plan);
    if (hasActivePaidSubscription) {
      if (targetRank === currentRank) {
        return planActionLabels.current;
      }
      return targetRank > currentRank ? planActionLabels.upgrade : planActionLabels.downgrade;
    }

    return summary?.trial_offer?.plan === plan && summary?.trial_offer?.visible
      ? planActionLabels.trial
      : planActionLabels.subscribe;
  };

  return (
    <Layout>
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8">
          <h1 className="font-unbounded text-2xl sm:text-3xl font-bold text-white">Billing Center</h1>
          <p className="text-gray-400 mt-1">Track your plan, payment activity, and subscription controls in one place.</p>
        </div>

        {loading && !summary ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="w-8 h-8 animate-spin text-[#0070f3]" />
          </div>
        ) : (
          <div className="grid xl:grid-cols-[0.95fr_1.05fr] gap-6">
            <section className="rounded-xl border border-white/10 bg-surface p-6">
              {hasBillingActionInFlight && (
                <div className="mb-6 flex items-center gap-3 rounded-xl border border-[#0070f3]/20 bg-[#0070f3]/10 px-4 py-3 text-sm text-blue-100">
                  <Loader2 className="h-4 w-4 animate-spin text-[#66a8ff]" />
                  <span>{billingActionMessage || 'Updating billing...'}</span>
                </div>
              )}

              {billingActionError && (
                <div className="mb-6 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-100">
                  {billingActionError}
                </div>
              )}

              <div className="flex items-center gap-3 mb-6">
                <div className="w-11 h-11 rounded-lg bg-[#0070f3]/15 flex items-center justify-center">
                  <CreditCard className="w-5 h-5 text-[#66a8ff]" />
                </div>
                <div>
                  <h2 className="font-unbounded text-lg text-white">Current Plan</h2>
                  <p className="text-sm text-gray-400">Your active account tier, billing status, and plan switch options.</p>
                </div>
              </div>

              <div className="rounded-xl border border-[#0070f3]/25 bg-[#0070f3]/10 p-5 mb-6">
                <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff] mb-2">{planStatusLabel}</p>
                <h3 className="font-unbounded text-3xl text-white capitalize">{displayPlan}</h3>
                <p className="text-sm text-blue-100 mt-3">
                  {planStatus === 'active' && displayPlanSlug === 'label'
                    ? 'You already have the full branded label workflow.'
                    : planStatus === 'active' && displayPlanSlug === 'manager'
                    ? 'You have a light annual upgrade with extra convenience tools.'
                    : planStatus === 'active' && displayPlanSlug === 'growth'
                    ? 'You have a creator growth plan with stronger analytics and release control.'
                    : planStatus === 'canceling' && displayPlanSlug === 'label'
                    ? 'Your Stripe cancellation is scheduled. You keep label access until the billing period ends.'
                    : planStatus === 'canceling' && displayPlanSlug === 'manager'
                    ? 'Your Stripe cancellation is scheduled. You keep Artist+ access until the billing period ends.'
                    : planStatus === 'canceling' && displayPlanSlug === 'growth'
                    ? 'Your Stripe cancellation is scheduled. You keep Growth access until the billing period ends.'
                    : planStatus === 'selected' && displayPlanSlug === 'label'
                    ? 'Label is selected for this account. Complete payment to activate team management and branding tools.'
                    : planStatus === 'selected' && displayPlanSlug === 'manager'
                    ? 'Artist+ is selected for this account. Complete payment to activate the light annual upgrade and convenience tools.'
                    : planStatus === 'selected' && displayPlanSlug === 'growth'
                    ? 'Growth is selected for this account. Complete payment to activate analytics, release control, and priority support.'
                    : 'You can upgrade, downgrade, or cancel here when you are ready to change your billing setup.'}
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-4 mb-6">
                <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-gray-500 mb-2">Billing Status</p>
                  <p className="text-white font-semibold capitalize">{planStatusLabel}</p>
                  <p className="text-xs text-gray-400 mt-2">
                    {planStatus === 'canceling'
                      ? `The Stripe subscription is set to end on ${summary?.subscription_current_period_end ? new Date(summary.subscription_current_period_end).toLocaleDateString() : 'the billing period end'}.`
                      : ['past_due', 'unpaid', 'incomplete', 'incomplete_expired', 'paused'].includes(planStatus)
                      ? 'Stripe needs attention on this account. Open the admin billing page to review the subscription state.'
                      : planStatus === 'trialing'
                      ? 'This account is in a Stripe trial period and will activate fully when billing completes.'
                      : summary?.has_paid_subscription
                      ? 'Paid subscription data is being tracked on this account.'
                      : planStatus === 'selected'
                      ? `The ${displayPlan} plan is selected, but payment has not been activated yet.`
                      : 'This account is currently operating without an active paid subscription.'}
                  </p>
                </div>
                <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-gray-500 mb-2">Renewal Estimate</p>
                  <p className="text-white font-semibold">{summary?.renewal_date ? new Date(summary.renewal_date).toLocaleDateString() : 'Not available yet'}</p>
                  <p className="text-xs text-gray-400 mt-2">{summary?.payment_method_hint || 'Renewal timing appears after your first paid checkout succeeds.'}</p>
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-4 mb-6">
                <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                  <p className="text-xs text-gray-500 mb-1">Paid Invoices</p>
                  <p className="font-unbounded text-2xl text-white">{summary?.invoice_count || 0}</p>
                </div>
                <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                  <p className="text-xs text-gray-500 mb-1">Billing Activity</p>
                  <p className="font-unbounded text-2xl text-white">{summary?.has_paid_subscription ? 'Live' : 'None Yet'}</p>
                </div>
                <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                  <p className="text-xs text-gray-500 mb-1">Payment Rail</p>
                  <p className="text-sm text-white">{summary?.payment_method_hint || 'No paid activity yet'}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 mb-6">
                <Button
                  type="button"
                  onClick={cancelSubscription}
                  disabled={!hasActivePaidSubscription || planStatus === 'canceling' || hasBillingActionInFlight}
                  className={planStatus === 'canceling'
                    ? 'border border-white/10 bg-white/5 text-white'
                    : cancelConfirmationArmed
                    ? 'bg-amber-500 hover:bg-amber-400 text-black'
                    : 'bg-[#0070f3] hover:bg-[#328bf6] text-white'}
                >
                  {cancelingSubscription
                    ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Working...</>
                    : planStatus === 'canceling'
                    ? 'Cancellation Scheduled'
                    : cancelConfirmationArmed
                    ? 'Confirm Cancel'
                    : 'Cancel Subscription'}
                </Button>
                <p className="text-sm text-gray-400">
                  {hasActivePaidSubscription
                    ? cancelConfirmationArmed
                      ? 'Click again to confirm cancellation at the end of the current billing period.'
                      : 'You can cancel now, or switch to another plan below. Plan changes update the existing Stripe subscription.'
                    : 'Choose a plan below to start billing.'}
                </p>
              </div>

              <div className="space-y-4">
                {PLAN_CATALOG.map((planOption) => {
                  const targetRank = getPlanRank(planOption.plan);
                  const isCurrentPlan = hasActivePaidSubscription && targetRank === currentRank;
                  const isDowngrade = hasActivePaidSubscription && currentRank > -1 && targetRank < currentRank;
                  const isUpgrade = hasActivePaidSubscription && currentRank > -1 && targetRank > currentRank;
                  const isTrialPlan = summary?.trial_offer?.plan === planOption.plan && summary?.trial_offer?.visible && !hasActivePaidSubscription;
                  const actionLabel = getPlanActionLabel(planOption.plan);
                  const isBusy = checkoutPlan === planOption.plan || changingPlan === planOption.plan;

                  return (
                    <div
                      key={planOption.plan}
                      className={`rounded-lg border p-4 ${isCurrentPlan ? 'border-[#0070f3]/40 bg-[#0070f3]/10' : 'border-white/10 bg-surface-elevated'}`}
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <div className="flex items-center gap-2 mb-2">
                            <Sparkles className="w-4 h-4 text-[#66a8ff]" />
                            <p className="text-white font-semibold">{planOption.label}</p>
                            {isCurrentPlan && (
                              <span className="rounded-full border border-[#66a8ff]/30 bg-[#66a8ff]/10 px-2 py-0.5 text-[11px] uppercase tracking-[0.16em] text-[#8ec0ff]">
                                Current
                              </span>
                            )}
                          </div>
                          <p className="text-sm text-gray-400 mb-2">{planOption.description}</p>
                          {isTrialPlan && (
                            <p className="text-xs text-cyan-200 mb-2">
                              You have a preselected 7-day free trial available for this plan.
                            </p>
                          )}
                          {isDowngrade && (
                            <p className="text-xs text-amber-200 mb-2">
                              Downgrades update the active Stripe subscription right away and keep prorations handled by Stripe.
                            </p>
                          )}
                          {isUpgrade && (
                            <p className="text-xs text-emerald-300 mb-2">
                              Upgrades update the active Stripe subscription right away and keep prorations handled by Stripe.
                            </p>
                          )}
                          <p className="text-sm text-[#66a8ff]">{planOption.price}</p>
                        </div>
                        <Button
                          onClick={() => handlePlanAction(planOption.plan)}
                          disabled={isBusy || isCurrentPlan || hasBillingActionInFlight || podcastingCheckoutInterval}
                          className={isCurrentPlan ? 'border border-white/10 bg-white/5 text-white' : 'bg-[#0070f3] hover:bg-[#328bf6] text-white'}
                        >
                          {isBusy
                            ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Working...</>
                            : isCurrentPlan
                            ? planActionLabels.current
                            : <>{actionLabel}<ArrowRight className="w-4 h-4 ml-2" /></>}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="rounded-xl border border-white/10 bg-surface p-6">
              <div className="mb-6 rounded-xl border border-white/10 bg-surface-elevated p-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-[#66a8ff]">Add-on</p>
                    <h2 className="mt-2 font-unbounded text-lg text-white">Podcasting</h2>
                    <p className="mt-2 text-sm text-gray-400">
                      Upload and publish podcast episodes. Access stays locked unless this add-on is active.
                    </p>
                    <p className="mt-3 text-sm text-white">
                      {podcastingAddon.has_access
                        ? `Active${podcastingAddon.interval ? ` on ${podcastingAddon.interval} billing` : ''}`
                        : 'Inactive'}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-unbounded text-2xl text-white">$5</p>
                    <p className="text-xs text-gray-400">monthly</p>
                    <p className="mt-2 font-unbounded text-xl text-white">$50</p>
                    <p className="text-xs text-gray-400">yearly</p>
                  </div>
                </div>
                <div className="mt-5">
                  <label className="mb-2 block text-xs uppercase tracking-[0.18em] text-gray-500" htmlFor="podcasting-promo-code">
                    Promo Code
                  </label>
                  <input
                    id="podcasting-promo-code"
                    value={podcastingPromoCode}
                    onChange={(event) => setPodcastingPromoCode(event.target.value)}
                    placeholder="Optional"
                    className="w-full rounded-lg border border-white/10 bg-surface px-3 py-2 text-sm text-white placeholder:text-gray-600 focus:border-[#0070f3] focus:outline-none"
                    disabled={podcastingAddon.has_access || hasBillingActionInFlight || Boolean(podcastingCheckoutInterval)}
                  />
                  <p className="mt-2 text-xs text-gray-500">You can also enter eligible promo codes in Stripe checkout.</p>
                </div>
                <div className="mt-5 flex flex-wrap gap-3">
                  <Button
                    type="button"
                    onClick={() => startPodcastingCheckout('monthly')}
                    disabled={podcastingAddon.has_access || hasBillingActionInFlight || Boolean(podcastingCheckoutInterval)}
                    className="bg-[#0070f3] text-white hover:bg-[#328bf6]"
                  >
                    {podcastingCheckoutInterval === 'monthly' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                    Start Monthly
                  </Button>
                  <Button
                    type="button"
                    onClick={() => startPodcastingCheckout('yearly')}
                    disabled={podcastingAddon.has_access || hasBillingActionInFlight || Boolean(podcastingCheckoutInterval)}
                    className="border border-white/10 bg-white/5 text-white hover:bg-white/10"
                  >
                    {podcastingCheckoutInterval === 'yearly' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                    Start Yearly
                  </Button>
                </div>
              </div>

              <div className="flex items-center gap-3 mb-6">
                <div className="w-11 h-11 rounded-lg bg-white/10 flex items-center justify-center">
                  <Receipt className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h2 className="font-unbounded text-lg text-white">Payment Activity</h2>
                  <p className="text-sm text-gray-400">Recent Stripe sessions and recorded billing events.</p>
                </div>
              </div>

              {summary?.latest_paid_transaction && (
                <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-4 mb-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-emerald-300/80 mb-2">Latest Paid Invoice</p>
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-white font-medium capitalize">{formatPlanName(summary.latest_paid_transaction.plan)} subscription</p>
                      <p className="text-sm text-gray-400">{summary.latest_paid_transaction.created_at ? new Date(summary.latest_paid_transaction.created_at).toLocaleString() : 'Paid recently'}</p>
                    </div>
                    <p className="font-unbounded text-2xl text-white">
                      {typeof summary.latest_paid_transaction.amount_total === 'number'
                        ? `$${(summary.latest_paid_transaction.amount_total / 100).toFixed(2)}`
                        : 'Paid'}
                    </p>
                  </div>
                </div>
              )}

              {(summary?.recent_transactions || []).length === 0 ? (
                <div className="rounded-lg border border-dashed border-white/10 bg-surface-elevated p-6 text-center">
                  <p className="text-white font-medium mb-2">No billing activity yet</p>
                  <p className="text-sm text-gray-400">Once you start a paid subscription, your recent checkout activity will appear here.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {summary.recent_transactions.map((txn) => (
                    <div key={txn.id || txn.session_id} className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <p className="text-white font-medium capitalize">{txn.plan || 'plan'} subscription</p>
                          <p className="text-sm text-gray-400 capitalize">{txn.payment_status || txn.status || 'pending'}</p>
                          <p className="text-xs text-gray-500 mt-2">{txn.created_at ? new Date(txn.created_at).toLocaleString() : 'Pending timestamp'}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-white font-semibold">
                            {typeof txn.amount_total === 'number'
                              ? `$${(txn.amount_total / 100).toFixed(2)}`
                              : 'Pending'}
                          </p>
                          <p className="text-xs text-gray-500 uppercase">{txn.currency || 'usd'}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </Layout>
  );
}
