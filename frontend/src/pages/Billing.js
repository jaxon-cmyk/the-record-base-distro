import { useEffect, useState } from 'react';
import { Layout } from '../components/Layout';
import { billingAPI, paymentsAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '../components/ui/button';
import { Loader2, CreditCard, Receipt, Sparkles, ArrowRight } from 'lucide-react';
import { toast } from '../components/ui/sonner';
import TrialOfferBanner from '../components/TrialOfferBanner';

export default function Billing() {
  const { user, refreshUser } = useAuth();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [checkoutPlan, setCheckoutPlan] = useState('');
  const displayPlan = summary?.current_plan || summary?.active_paid_plan || user?.active_paid_plan || user?.plan || 'artist';
  const planStatus = (summary?.billing_status || summary?.subscription_status || (summary?.has_paid_subscription ? 'active' : 'free')).toLowerCase();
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

  useEffect(() => {
    const load = async () => {
      try {
        const { data } = await billingAPI.getSummary();
        setSummary(data);
      } catch (err) {
        console.error('Failed to load billing summary:', err);
      } finally {
        setLoading(false);
      }
    };

    load();
  }, []);

  useEffect(() => {
    refreshUser().catch((err) => {
      console.error('Failed to refresh billing user:', err);
    });
  }, [refreshUser]);

  const startCheckout = async (plan) => {
    setCheckoutPlan(plan);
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
    }
  };

  return (
    <Layout>
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8">
          <h1 className="font-unbounded text-2xl sm:text-3xl font-bold text-white">Billing Center</h1>
          <p className="text-gray-400 mt-1">Track your plan, payment activity, and upgrade options in one place.</p>
        </div>

        <TrialOfferBanner
          trialOffer={summary?.trial_offer || (user?.trial_offer_visible ? {
            plan: user.trial_offer_plan,
            expires_at: user.trial_offer_expires_at,
            visible: user.trial_offer_visible,
          } : null)}
          onStartTrial={() => startCheckout((summary?.trial_offer?.plan || user?.trial_offer_plan || 'manager').toLowerCase())}
          isStartingTrial={checkoutPlan === (summary?.trial_offer?.plan || user?.trial_offer_plan || '').toLowerCase()}
          onDismiss={async () => {
            try {
              await billingAPI.dismissTrialOffer();
              await refreshUser();
              const { data } = await billingAPI.getSummary();
              setSummary(data);
            } catch (err) {
              toast.error(err.response?.data?.detail || 'Could not dismiss the trial offer.');
            }
          }}
          className="mb-6"
        />

        {loading ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="w-8 h-8 animate-spin text-[#0070f3]" />
          </div>
        ) : (
          <div className="grid xl:grid-cols-[0.95fr_1.05fr] gap-6">
            <section className="rounded-xl border border-white/10 bg-surface p-6">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-11 h-11 rounded-lg bg-[#0070f3]/15 flex items-center justify-center">
                  <CreditCard className="w-5 h-5 text-[#66a8ff]" />
                </div>
                <div>
                  <h2 className="font-unbounded text-lg text-white">Current Plan</h2>
                  <p className="text-sm text-gray-400">Your active account tier and next best upgrade path.</p>
                </div>
              </div>

              <div className="rounded-xl border border-[#0070f3]/25 bg-[#0070f3]/10 p-5 mb-6">
                <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff] mb-2">{planStatusLabel}</p>
                <h3 className="font-unbounded text-3xl text-white capitalize">{displayPlan}</h3>
                <p className="text-sm text-blue-100 mt-3">
                  {planStatus === 'active' && displayPlan === 'label'
                    ? 'You already have the full branded label workflow.'
                    : planStatus === 'active' && displayPlan === 'manager'
                    ? 'You have team-friendly oversight and roster workflow support.'
                    : planStatus === 'canceling' && displayPlan === 'label'
                    ? 'Your Stripe cancellation is scheduled. You keep label access until the billing period ends.'
                    : planStatus === 'canceling' && displayPlan === 'manager'
                    ? 'Your Stripe cancellation is scheduled. You keep manager access until the billing period ends.'
                    : planStatus === 'selected' && displayPlan === 'label'
                    ? 'Label is selected for this account. Complete payment to activate team management and branding tools.'
                    : planStatus === 'selected' && displayPlan === 'manager'
                    ? 'Manager is selected for this account. Complete payment to activate roster workflow and team access.'
                    : 'You can upgrade here when you are ready for stronger collaboration and branding tools.'}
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

              <div className="space-y-4">
                {(summary?.recommended_upgrades || []).length === 0 ? (
                  <div className="rounded-lg border border-white/10 bg-surface-elevated p-4 text-sm text-gray-300">
                    No paid upgrade is being recommended right now. If you need enterprise support, use the pricing page contact flow.
                  </div>
                ) : (
                  summary.recommended_upgrades.map((upgrade) => {
                    const upgradeCtaLabel = summary?.trial_offer?.plan === upgrade.plan && summary?.trial_offer?.visible
                      ? 'Start 7-Day Free Trial'
                      : 'Upgrade';
                    return (
                      <div key={upgrade.plan} className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                        <div className="flex items-start justify-between gap-4">
                          <div>
                            <div className="flex items-center gap-2 mb-2">
                              <Sparkles className="w-4 h-4 text-[#66a8ff]" />
                              <p className="text-white font-semibold">{upgrade.label}</p>
                            </div>
                            <p className="text-sm text-gray-400 mb-2">{upgrade.description}</p>
                            {summary?.trial_offer?.plan === upgrade.plan && summary?.trial_offer?.visible && (
                              <p className="text-xs text-cyan-200 mb-2">
                                You have a preselected 7-day free trial available for this plan.
                              </p>
                            )}
                            {summary?.active_paid_plan === 'manager' && upgrade.plan === 'label' && (
                              <p className="text-xs text-emerald-300 mb-2">
                                Upgrading from Manager to Label automatically refunds the unused portion of your Manager plan.
                              </p>
                            )}
                            <p className="text-sm text-[#66a8ff]">{upgrade.price}</p>
                          </div>
                          <Button onClick={() => startCheckout(upgrade.plan)} disabled={checkoutPlan === upgrade.plan} className="bg-[#0070f3] hover:bg-[#328bf6] text-white">
                            {checkoutPlan === upgrade.plan ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Starting...</> : <>{upgradeCtaLabel}<ArrowRight className="w-4 h-4 ml-2" /></>}
                          </Button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>

            <section className="rounded-xl border border-white/10 bg-surface p-6">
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
                      <p className="text-white font-medium capitalize">{summary.latest_paid_transaction.plan} subscription</p>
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
