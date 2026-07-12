import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { BadgePercent, CheckCircle2, Copy, Loader2, Sparkles, ArrowRight, Check, Music2, Wallet, Users } from 'lucide-react';
import { Button } from '../components/ui/button';
import { publicAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { toast } from '../components/ui/sonner';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { createBreadcrumbSchema } from '../lib/seo';

const planCards = {
  artist: {
    label: 'Artist',
    price: '$0',
    note: 'Good for solo creators getting started',
    bullets: ['1 artist', '90% royalties', 'TikTok, Instagram, Facebook, and YouTube Music'],
  },
  musician: {
    label: 'Musician',
    price: '$10.99/year',
    note: 'Best for solo artists who want all stores',
    bullets: ['1 artist', 'All stores', '100% royalties'],
  },
  musician_pro: {
    label: 'Musician Pro',
    price: '$25.99/year',
    note: 'Best for small rosters with label identity',
    bullets: ['5 artists', 'Custom label name', '100% royalties'],
  },
  label: {
    label: 'Label',
    price: '$30.99/year',
    note: 'Best value for labels',
    bullets: ['Unlimited artists', 'Custom branding', 'Split tools'],
  },
  api_portal: {
    label: 'API Portal',
    price: '$30.99/month',
    note: 'Best for API-driven release workflows',
    bullets: ['Direct API keys', 'Ingestion rails', '5 artists'],
  },
  enterprise: {
    label: 'Enterprise',
    price: '$100/month',
    note: 'Custom support for larger operations',
    bullets: ['Private portal', 'Dedicated queue', 'White-label matrix'],
  },
};

export default function AffiliateLanding() {
  const { affiliateSlug } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [page, setPage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    const loadPage = async () => {
      setLoading(true);
      setError('');
      try {
        const { data } = await publicAPI.getAffiliatePage(affiliateSlug);
        if (!active) return;
        setPage(data);
      } catch (err) {
        if (!active) return;
        setError(err.response?.data?.detail || 'Referral page not found.');
      } finally {
        if (active) setLoading(false);
      }
    };

    loadPage();
    return () => {
      active = false;
    };
  }, [affiliateSlug]);

  useDocumentMeta({
    title: page?.name ? `${page.name} | Offer | The Record Base` : 'Referral Offer | The Record Base',
    description: page?.headline || page?.description || 'Referral offer for The Record Base plans and pricing.',
    canonicalPath: `/${affiliateSlug}`,
    noindex: Boolean(error) || (!loading && !page),
    image: page?.image_url || undefined,
    structuredData: page ? createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: page.name, path: `/${affiliateSlug}` },
    ]) : undefined,
  });

  const handleClaim = async () => {
    if (!page?.slug) return;
    setClaiming(true);
    try {
      await publicAPI.trackAffiliateClick(page.slug);
    } catch (err) {
      console.error('Failed to track affiliate click:', err);
    }

    const nextPath = user ? `/pricing?ref=${encodeURIComponent(page.slug)}` : `/signup?ref=${encodeURIComponent(page.slug)}`;
    navigate(nextPath);
  };

  const handleCopyCode = async () => {
    if (!page?.promo_code) return;
    try {
      await navigator.clipboard.writeText(page.promo_code);
      setCopied(true);
      toast.success('Promo code copied.');
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy promo code:', err);
      toast.error('We could not copy the code.');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-[#0070f3]" />
      </div>
    );
  }

  if (error || !page) {
    return (
      <div className="min-h-screen bg-[#0a0a0a] px-4 py-16">
        <div className="mx-auto flex max-w-xl flex-col items-center text-center">
          <BadgePercent className="mb-4 h-14 w-14 text-[#66a8ff]" />
          <h1 className="font-unbounded text-3xl font-bold text-white">We could not find that offer</h1>
          <p className="mt-3 text-sm text-gray-400">
            This referral page may have been turned off or the link may be misspelled.
          </p>
          <Button asChild className="mt-8 bg-[#0070f3] text-white hover:bg-[#328bf6]">
            <Link to="/pricing">Go to Pricing</Link>
          </Button>
        </div>
      </div>
    );
  }

  const recommendation = page.recommended_plan_details || planCards[page.recommended_plan] || planCards.artist;
  const siteHighlights = [
    { icon: Music2, title: 'Distribution that stays clear', body: 'Release to 450+ platforms, keep your catalog organized, and track the result in one place.' },
    { icon: Users, title: 'Built for real teams', body: 'Musician Pro, Label, API Portal, and Enterprise access all stay readable as your roster grows.' },
    { icon: Wallet, title: 'Royalties and bank tools', body: 'Payouts, earnings, and split tools are designed for creators who want fewer spreadsheets.' },
  ];

  return (
    <div className="min-h-screen bg-[#050505] text-white">
      <div className="relative overflow-hidden border-b border-white/10">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(0,112,243,0.22),rgba(5,5,5,0.95)_55%)]" />
        <div className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-white/10 to-transparent opacity-40" />
        <div className="relative mx-auto grid min-h-[92vh] max-w-7xl gap-8 px-4 py-10 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="max-w-2xl"
          >
            <div className="inline-flex items-center gap-2 rounded-full border border-[#0070f3]/30 bg-[#0070f3]/10 px-4 py-2 text-xs font-semibold uppercase tracking-[0.22em] text-[#9cc7ff]">
              <Sparkles className="h-3.5 w-3.5" />
              {page.discount_percent}% off referral page
            </div>
            <h1 className="mt-6 font-unbounded text-4xl font-bold leading-tight sm:text-5xl">
              {page.name}
            </h1>
            {page.title && (
              <p className="mt-3 text-sm font-semibold uppercase tracking-[0.18em] text-[#9cc7ff]">
                {page.title}
              </p>
            )}
            <p className="mt-5 max-w-xl text-lg leading-8 text-gray-300">
              {page.headline}
            </p>
            {page.description && (
              <p className="mt-4 max-w-xl text-sm leading-7 text-gray-400">
                {page.description}
              </p>
            )}

            <div className="mt-8 flex flex-wrap gap-3">
              <Button onClick={handleClaim} disabled={claiming} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                {claiming ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ArrowRight className="mr-2 h-4 w-4" />}
                {page.button_label || 'Claim Offer'}
              </Button>
              <Button variant="outline" onClick={handleCopyCode} className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                {copied ? <CheckCircle2 className="mr-2 h-4 w-4 text-emerald-300" /> : <Copy className="mr-2 h-4 w-4" />}
                {page.promo_code || 'Copy code'}
              </Button>
            </div>

            <div className="mt-8 flex flex-wrap gap-2 text-xs text-gray-300">
              <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">Code: {page.promo_code}</span>
              <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">Offer: {page.discount_percent}% off</span>
              <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">Applies automatically at checkout</span>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, delay: 0.08 }}
            className="relative"
          >
            <div className="absolute -left-8 top-10 h-32 w-32 rounded-full bg-[#0070f3]/20 blur-3xl" />
            <div className="absolute -right-6 bottom-8 h-36 w-36 rounded-full bg-white/10 blur-3xl" />
            <div className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-black/30 shadow-[0_30px_120px_rgba(0,0,0,0.45)]">
              <div className="aspect-[4/5]">
                {page.image_url ? (
                  <img src={page.image_url} alt={`${page.name} offer`} className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-[radial-gradient(circle_at_top,rgba(0,112,243,0.24),rgba(6,6,6,0.95)_65%)]">
                    <div className="text-center">
                      <BadgePercent className="mx-auto h-16 w-16 text-[#66a8ff]" />
                      <p className="mt-4 text-sm text-gray-400">Add a portrait or brand image in the owner dashboard.</p>
                    </div>
                  </div>
                )}
              </div>
              <div className="border-t border-white/10 bg-black/40 p-5">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-full bg-[#0070f3]/20 flex items-center justify-center">
                    <BadgePercent className="h-5 w-5 text-[#66a8ff]" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-white">Offer ready</p>
                    <p className="text-xs text-gray-400">Share the link and Stripe handles the promo code.</p>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </div>

      <section className="border-b border-white/10 px-4 py-14">
        <div className="mx-auto grid max-w-7xl gap-6 lg:grid-cols-3">
          {siteHighlights.map((item, index) => {
            const Icon = item.icon;
            return (
              <motion.div
                key={item.title}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: index * 0.06 }}
                className="rounded-3xl border border-white/10 bg-white/[0.03] p-6"
              >
                <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#0070f3]/15">
                  <Icon className="h-5 w-5 text-[#66a8ff]" />
                </div>
                <h2 className="font-unbounded text-lg text-white">{item.title}</h2>
                <p className="mt-3 text-sm leading-7 text-gray-400">{item.body}</p>
              </motion.div>
            );
          })}
        </div>
      </section>

      <section className="border-b border-white/10 px-4 py-14">
        <div className="mx-auto max-w-7xl">
          <div className="mb-8 max-w-3xl">
            <p className="text-xs uppercase tracking-[0.24em] text-[#66a8ff]">Pricing snapshot</p>
            <h2 className="mt-2 font-unbounded text-3xl font-bold text-white">Pick the plan that fits you best</h2>
            <p className="mt-3 text-sm leading-7 text-gray-400">
              If you’re not sure where to start, use the recommended plan below. It’s the one the owner thinks fits this audience best.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
            {Object.entries(planCards).map(([key, plan]) => {
              const isRecommended = key === (page.recommended_plan || 'artist');
              return (
                <motion.div
                  key={key}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35 }}
                  className={`rounded-3xl border p-5 ${isRecommended ? 'border-[#0070f3]/50 bg-[#0070f3]/10' : 'border-white/10 bg-white/[0.03]'}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs uppercase tracking-[0.22em] text-[#9cc7ff]">{plan.label}</p>
                      <p className="mt-1 font-unbounded text-2xl font-bold text-white">{plan.price}</p>
                    </div>
                    {isRecommended && (
                      <span className="rounded-full bg-[#0070f3] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-white">
                        Recommended
                      </span>
                    )}
                  </div>
                  <p className="mt-3 text-sm text-gray-300">{plan.note}</p>
                  <div className="mt-4 space-y-2">
                    {plan.bullets.map((bullet) => (
                      <div key={bullet} className="flex items-start gap-2 text-sm text-gray-300">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
                        <span>{bullet}</span>
                      </div>
                    ))}
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="border-b border-white/10 px-4 py-14">
        <div className="mx-auto grid max-w-7xl gap-6 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="rounded-[2rem] border border-white/10 bg-white/[0.03] p-7">
            <p className="text-xs uppercase tracking-[0.24em] text-[#66a8ff]">About The Record Base</p>
            <h2 className="mt-2 font-unbounded text-3xl font-bold text-white">A better home for releases, royalties, and team tools.</h2>
            <p className="mt-4 text-sm leading-7 text-gray-400">
              The Record Base is built for artists, managers, and labels that want a calmer release process, clearer ownership, and fewer random handoffs.
              You get distribution tools, royalty tracking, team access, and an interface that keeps the important stuff easy to find.
            </p>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {[
                'Distribution across 450+ platforms',
                'Royalty and bank tools in one place',
                'Team, label, and roster workflows',
                'Priority handling on higher plans',
              ].map((item) => (
                <div key={item} className="flex items-start gap-2 rounded-2xl border border-white/10 bg-black/20 p-3 text-sm text-gray-200">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-[2rem] border border-[#0070f3]/40 bg-[#0070f3]/10 p-7">
            <p className="text-xs uppercase tracking-[0.24em] text-[#c7ddff]">Recommended plan</p>
            <h2 className="mt-2 font-unbounded text-3xl font-bold text-white">{recommendation.label}</h2>
            <p className="mt-2 text-sm text-[#c7ddff]">{recommendation.best_for}</p>
            <p className="mt-4 text-sm leading-7 text-gray-200">{recommendation.summary}</p>
            <div className="mt-5 space-y-2">
              {recommendation.highlights.map((item) => (
                <div key={item} className="flex items-start gap-2 text-sm text-gray-200">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-white" />
                  <span>{item}</span>
                </div>
              ))}
            </div>

            <div className="mt-6 flex items-center justify-between rounded-2xl border border-white/10 bg-black/20 px-4 py-3">
              <div>
                <p className="text-xs uppercase tracking-[0.22em] text-[#9cc7ff]">Price</p>
                <p className="font-unbounded text-2xl text-white">{recommendation.price}</p>
              </div>
              <Button onClick={handleClaim} disabled={claiming} className="bg-white text-[#050505] hover:bg-gray-200">
                {claiming ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ArrowRight className="mr-2 h-4 w-4" />}
                Start Here
              </Button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
