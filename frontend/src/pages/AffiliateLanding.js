import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { BadgePercent, CheckCircle2, Copy, Loader2, Sparkles, ArrowRight } from 'lucide-react';
import { Button } from '../components/ui/button';
import { publicAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { toast } from '../components/ui/sonner';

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
    </div>
  );
}
