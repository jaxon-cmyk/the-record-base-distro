import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Check, Gift, Loader2, Music2, Sparkles, Ticket, Users } from 'lucide-react';
import { motion } from 'framer-motion';
import { Button } from '../components/ui/button';
import { PublicSiteNav } from '../components/PublicSiteNav';
import { SiteFooter } from '../components/SiteFooter';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { useAuth } from '../contexts/AuthContext';
import { paymentsAPI, publicAPI } from '../lib/api';
import { PLAN_CATALOG } from '../lib/entitlements';
import { toast } from '../components/ui/sonner';

const GIVEAWAY_CODE = 'GIVEAWAY';
const GIVEAWAY_SIGNUP_INTENT_KEY = 'trb_giveaway_signup_intent';
const giveawayPlans = [
  {
    id: 'musician',
    quantity: 5,
    title: 'Musician',
    original: PLAN_CATALOG.musician.price,
    description: 'One artist, 100% royalties, unlimited releases, and all-store delivery.',
    highlights: ['All-store delivery', '100% royalties', 'Unlimited releases'],
    accent: 'text-[#66a8ff]',
  },
  {
    id: 'musician_pro',
    quantity: 1,
    title: 'Musician Pro',
    original: PLAN_CATALOG.musician_pro.price,
    description: 'Five artist profiles, custom label name, and the same all-store delivery lane.',
    highlights: ['5 artist profiles', 'Custom label name', 'All-store delivery'],
    accent: 'text-violet-300',
  },
  {
    id: 'label',
    quantity: 1,
    title: 'Label',
    original: PLAN_CATALOG.label.price,
    description: 'Unlimited roster artists, label branding, team workflows, and split tools.',
    highlights: ['Unlimited artists', 'Team tools', 'Label branding'],
    accent: 'text-emerald-300',
  },
];

const emptyStatus = {
  code: GIVEAWAY_CODE,
  total: 7,
  claimed: 0,
  remaining: 7,
  pending: 0,
  plans: {
    musician: { limit: 5, claimed: 0, remaining: 5, pending: 0 },
    musician_pro: { limit: 1, claimed: 0, remaining: 1, pending: 0 },
    label: { limit: 1, claimed: 0, remaining: 1, pending: 0 },
  },
};

function clampPercent(value) {
  return Math.max(0, Math.min(100, value));
}

export default function Giveaway() {
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedCheckoutPlan = (searchParams.get('checkout_plan') || '').trim().toLowerCase();
  const [status, setStatus] = useState(emptyStatus);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [checkoutPlan, setCheckoutPlan] = useState('');
  const autoCheckoutStartedRef = useRef(false);
  const trackedPageViewRef = useRef(false);

  useDocumentMeta({
    title: 'The Record Base Giveaway',
    description: 'Claim one of seven free paid accounts from The Record Base: 5 Musician, 1 Musician Pro, and 1 Label account while the GIVEAWAY code is available.',
    canonicalPath: '/giveaway',
  });

  const claimedPercent = useMemo(
    () => clampPercent((Number(status.claimed || 0) / Number(status.total || 7)) * 100),
    [status],
  );

  const trackGiveawayEvent = useCallback((eventType, plan = '') => {
    publicAPI.trackGiveawayEvent({
      event_type: eventType,
      plan: plan || undefined,
      path: `${window.location.pathname}${window.location.search}`,
      source: 'giveaway_page',
    }).catch((err) => {
      console.error('Failed to track giveaway event:', err);
    });
  }, []);

  const loadStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const { data } = await publicAPI.getGiveawayStatus();
      setStatus({
        ...emptyStatus,
        ...(data || {}),
        plans: {
          ...emptyStatus.plans,
          ...(data?.plans || {}),
        },
      });
      trackGiveawayEvent('status_loaded');
    } catch (err) {
      console.error('Failed to load giveaway status:', err);
    } finally {
      setLoadingStatus(false);
    }
  }, [trackGiveawayEvent]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (trackedPageViewRef.current) return;
    trackedPageViewRef.current = true;
    trackGiveawayEvent('page_view');
  }, [trackGiveawayEvent]);

  const startCheckout = useCallback(async (planId) => {
    if (!planId) return;
    trackGiveawayEvent('claim_click', planId);
    if (!user) {
      const intent = {
        plan: planId,
        promo_code: GIVEAWAY_CODE,
        source: 'giveaway',
        path: `/giveaway?checkout_plan=${encodeURIComponent(planId)}`,
        created_at: new Date().toISOString(),
      };
      try {
        window.sessionStorage.setItem(GIVEAWAY_SIGNUP_INTENT_KEY, JSON.stringify(intent));
      } catch {
        // Session storage is best-effort; URL/state still carry the intent.
      }
      trackGiveawayEvent('signup_redirect', planId);
      navigate(`/signup?checkout_plan=${encodeURIComponent(planId)}&promo_code=${encodeURIComponent(GIVEAWAY_CODE)}&source=giveaway`, {
        state: {
          plan: planId,
          promoCode: GIVEAWAY_CODE,
          signupSource: 'giveaway',
          from: {
            pathname: '/giveaway',
            search: `?checkout_plan=${encodeURIComponent(planId)}`,
          },
        },
      });
      return;
    }

    setCheckoutPlan(planId);
    try {
      trackGiveawayEvent('checkout_start', planId);
      try {
        window.sessionStorage.removeItem(GIVEAWAY_SIGNUP_INTENT_KEY);
      } catch {
        // No-op if storage is unavailable.
      }
      const { data } = await paymentsAPI.createCheckout(window.location.origin, planId, '', GIVEAWAY_CODE);
      if (!data?.url) throw new Error('Stripe checkout did not return a redirect URL.');
      if (data.claimed || data.already_has_access || data.already_claimed) {
        await refreshUser();
      }
      trackGiveawayEvent('checkout_redirect', planId);
      window.location.href = data.url;
    } catch (err) {
      console.error('Giveaway checkout failed:', err);
      trackGiveawayEvent('checkout_error', planId);
      toast.error(err.response?.data?.detail || err.message || 'We could not start the giveaway checkout.');
      await loadStatus();
    } finally {
      setCheckoutPlan('');
    }
  }, [loadStatus, navigate, refreshUser, trackGiveawayEvent, user]);

  useEffect(() => {
    if (autoCheckoutStartedRef.current || !user || !requestedCheckoutPlan) return;
    if (!giveawayPlans.some((plan) => plan.id === requestedCheckoutPlan)) return;
    autoCheckoutStartedRef.current = true;
    startCheckout(requestedCheckoutPlan);
  }, [requestedCheckoutPlan, startCheckout, user]);

  return (
    <div className="min-h-screen bg-[#07080d] text-white">
      <PublicSiteNav />
      <main>
        <section className="relative overflow-hidden border-b border-white/10">
          <div
            className="absolute inset-0 bg-cover bg-center opacity-35"
            style={{ backgroundImage: 'url(https://images.unsplash.com/photo-1501386761578-eac5c94b800a?auto=format&fit=crop&w=2200&q=85)' }}
            aria-hidden="true"
          />
          <div className="absolute inset-0 bg-[linear-gradient(90deg,#07080d_0%,rgba(7,8,13,0.86)_42%,rgba(7,8,13,0.45)_100%)]" aria-hidden="true" />
          <div className="relative mx-auto grid min-h-[calc(100vh-72px)] max-w-7xl content-center gap-10 px-4 py-20 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:px-8">
            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }}>
              <div className="inline-flex items-center gap-2 rounded-full border border-[#66a8ff]/25 bg-[#0070f3]/10 px-4 py-2 text-sm font-medium text-[#b9d8ff]">
                <Gift className="h-4 w-4" />
                Seven paid accounts. Code {GIVEAWAY_CODE}.
              </div>
              <h1 className="mt-7 max-w-4xl font-unbounded text-4xl font-black leading-tight text-white sm:text-6xl">
                The Record Base Giveaway
              </h1>
              <p className="mt-6 max-w-2xl text-lg leading-8 text-gray-300">
                We are giving away 5 Musician accounts, 1 Musician Pro account, and 1 Label account. The Stripe promo code is already limited to 7 total redemptions, so claim yours while spots are open.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Button onClick={() => startCheckout('musician')} disabled={checkoutPlan !== '' || status.remaining <= 0} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                  {checkoutPlan === 'musician' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Ticket className="mr-2 h-4 w-4" />}
                  Claim Musician
                </Button>
                <Button asChild variant="outline" className="border-white/15 bg-white/5 text-white hover:bg-white/10">
                  <a href="#plans">See all prizes</a>
                </Button>
              </div>
            </motion.div>

            <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08, duration: 0.45 }} className="self-end">
              <div className="rounded-lg border border-white/10 bg-[#0d1018]/90 p-6 shadow-[0_24px_80px_rgba(0,0,0,0.38)] backdrop-blur">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs uppercase tracking-[0.24em] text-gray-500">Live claims</p>
                    <p className="mt-2 font-unbounded text-3xl text-white">
                      {loadingStatus ? '...' : `${status.claimed}/${status.total}`}
                    </p>
                  </div>
                  <div className="flex h-14 w-14 items-center justify-center rounded-lg border border-[#0070f3]/25 bg-[#0070f3]/10">
                    <Users className="h-6 w-6 text-[#66a8ff]" />
                  </div>
                </div>
                <div className="mt-6 h-3 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full rounded-full bg-[#0070f3]" style={{ width: `${claimedPercent}%` }} />
                </div>
                <div className="mt-4 grid grid-cols-3 gap-3 text-sm">
                  <div className="rounded-lg bg-white/5 p-3">
                    <p className="text-gray-500">Claimed</p>
                    <p className="mt-1 text-lg font-semibold text-white">{status.claimed}</p>
                  </div>
                  <div className="rounded-lg bg-white/5 p-3">
                    <p className="text-gray-500">Remaining</p>
                    <p className="mt-1 text-lg font-semibold text-white">{status.remaining}</p>
                  </div>
                  <div className="rounded-lg bg-white/5 p-3">
                    <p className="text-gray-500">Pending</p>
                    <p className="mt-1 text-lg font-semibold text-white">{status.pending}</p>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        <section id="plans" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="mb-8 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-xs uppercase tracking-[0.24em] text-[#66a8ff]">Giveaway prizes</p>
              <h2 className="mt-3 font-unbounded text-3xl font-bold">Pick the account you want to claim.</h2>
            </div>
            <div className="inline-flex w-fit items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-4 py-3 text-sm text-gray-300">
              <Sparkles className="h-4 w-4 text-[#66a8ff]" />
              Stripe applies code {GIVEAWAY_CODE} at checkout.
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            {giveawayPlans.map((plan) => {
              const planStatus = status.plans?.[plan.id] || {};
              const remaining = Number(planStatus.remaining ?? plan.quantity);
              const claimed = Number(planStatus.claimed ?? 0);
              const planPercent = clampPercent((claimed / plan.quantity) * 100);
              const soldOut = remaining <= 0 || status.remaining <= 0;
              return (
                <div key={plan.id} className="rounded-lg border border-white/10 bg-[#0d1018] p-6">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className={`text-xs font-semibold uppercase tracking-[0.22em] ${plan.accent}`}>{plan.quantity} available</p>
                      <h3 className="mt-3 font-unbounded text-2xl text-white">{plan.title}</h3>
                    </div>
                    <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-white/10 bg-white/5">
                      <Music2 className="h-5 w-5 text-white" />
                    </div>
                  </div>
                  <p className="mt-4 min-h-[72px] text-sm leading-6 text-gray-400">{plan.description}</p>
                  <div className="mt-5 h-2 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full rounded-full bg-white" style={{ width: `${planPercent}%` }} />
                  </div>
                  <div className="mt-3 flex items-center justify-between text-sm text-gray-400">
                    <span>{claimed}/{plan.quantity} claimed</span>
                    <span>{remaining} left</span>
                  </div>
                  <div className="mt-5 space-y-3">
                    {plan.highlights.map((highlight) => (
                      <div key={highlight} className="flex items-center gap-2 text-sm text-gray-300">
                        <Check className="h-4 w-4 text-emerald-300" />
                        {highlight}
                      </div>
                    ))}
                  </div>
                  <Button onClick={() => startCheckout(plan.id)} disabled={soldOut || checkoutPlan !== ''} className="mt-6 w-full bg-white text-black hover:bg-gray-200">
                    {checkoutPlan === plan.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ArrowRight className="mr-2 h-4 w-4" />}
                    {soldOut ? 'Claimed out' : `Claim ${plan.title}`}
                  </Button>
                </div>
              );
            })}
          </div>

          <div className="mt-10 rounded-lg border border-white/10 bg-white/[0.03] p-5 text-sm leading-7 text-gray-400">
            Giveaway accounts are claimed through Stripe using the promo code {GIVEAWAY_CODE}. Stripe enforces the overall 7-redemption limit; this page shows paid claims recorded by The Record Base.
            <Link to="/terms" className="ml-1 text-[#9fc8ff] hover:text-white">Distribution terms apply.</Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
