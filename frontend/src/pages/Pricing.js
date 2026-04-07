import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle
} from '../components/ui/dialog';
import { Music, Check, ArrowRight, Loader2, Sparkles } from 'lucide-react';
import { motion } from 'framer-motion';
import { partnerAPI, paymentsAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';

const plans = [
  {
    name: "Artist",
    price: "$0",
    period: "/year",
    tag: "Free Forever",
    description: "Perfect for independent artists releasing their first tracks.",
    features: [
      "Unlimited releases",
      "150+ streaming platforms",
      "90% royalties",
      "Auto-generated UPC & ISRC",
      "Standard store delivery",
      "Email support"
    ],
    cta: "Get Started",
    ctaAction: "signup",
    popular: false
  },
  {
    name: "Partner",
    price: "$0",
    period: "/year",
    tag: "Free via Application",
    description: "For established artists with a proven catalog and growing audiences.",
    features: [
      "Everything in Artist",
      "95% royalties",
      "Priority store delivery",
      "Spotify for Artists mapping",
      "Apple Music mapping",
      "Priority support",
      "Release scheduling"
    ],
    cta: "Apply Now",
    ctaAction: "apply",
    popular: true,
    note: "Requires application approval"
  },
  {
    name: "Label",
    price: "$10",
    period: "/year",
    tag: "Best Value",
    description: "Run your own label with full team collaboration and custom branding.",
    features: [
      "Everything in Partner",
      "100% royalties",
      "Custom label branding (℗ & ©)",
      "Team management (Staff & Artists)",
      "The Bank (Withdrawals)",
      "Royalty split tools",
      "Dedicated support"
    ],
    cta: "Go Pro",
    ctaAction: "onboarding",
    popular: false
  }
];

export default function Pricing() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [applyOpen, setApplyOpen] = useState(false);
  const [applyLoading, setApplyLoading] = useState(false);
  const [applySuccess, setApplySuccess] = useState(false);
  const [applyError, setApplyError] = useState('');
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [instagram, setInstagram] = useState('');
  const [spotify, setSpotify] = useState('');
  const [youtube, setYoutube] = useState('');
  const [listeners, setListeners] = useState('');
  const [description, setDescription] = useState('');

  const handleCTA = async (action) => {
    switch (action) {
      case 'signup':
        navigate('/signup', { state: { plan: 'artist' } });
        break;
      case 'apply':
        setApplyOpen(true);
        break;
      case 'onboarding':
        if (!user) {
          navigate('/signup', { state: { plan: 'label' } });
          return;
        }
        // Trigger Stripe checkout for authenticated users
        setCheckoutLoading(true);
        try {
          const origin = window.location.origin;
          const { data } = await paymentsAPI.createCheckout(origin);
          window.location.href = data.url;
        } catch (err) {
          console.error('Checkout error:', err);
          // If not logged in, redirect to signup
          if (err.response?.status === 401) {
            navigate('/signup', { state: { plan: 'label' } });
          }
        } finally {
          setCheckoutLoading(false);
        }
        break;
      default:
        navigate('/signup');
    }
  };

  const handleApply = async () => {
    if (!description.trim()) {
      setApplyError('Please describe your music career');
      return;
    }
    setApplyLoading(true);
    setApplyError('');
    try {
      await partnerAPI.apply({
        instagram: instagram || null,
        spotify: spotify || null,
        youtube: youtube || null,
        monthly_listeners: listeners ? parseInt(listeners) : null,
        description
      });
      setApplySuccess(true);
    } catch (err) {
      setApplyError(err.response?.data?.detail || 'Failed to submit application. Please sign up first, then apply.');
    } finally {
      setApplyLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a]">
      {/* Navigation */}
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
              <Link to="/login">
                <Button variant="ghost" className="text-gray-300 hover:text-white" data-testid="pricing-nav-login">
                  Login
                </Button>
              </Link>
              <Link to="/signup">
                <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white" data-testid="pricing-nav-signup">
                  Get Started
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </nav>

      {/* Hero */}
      <section className="pt-32 pb-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >
            <h1 className="font-unbounded text-4xl sm:text-5xl font-black text-white tracking-tight mb-4" data-testid="pricing-title">
              Simple, Transparent Pricing
            </h1>
            <p className="text-lg text-gray-400 max-w-2xl mx-auto">
              Start distributing for free. Upgrade when you're ready.
            </p>
          </motion.div>
        </div>
      </section>

      {/* Pricing Cards */}
      <section className="pb-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid md:grid-cols-3 gap-8">
            {plans.map((plan, i) => (
              <motion.div
                key={plan.name}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: i * 0.1 }}
                className={`relative rounded-lg border p-8 ${
                  plan.popular 
                    ? 'border-[#0070f3] bg-surface-elevated' 
                    : 'border-white/10 bg-surface'
                }`}
                data-testid={`plan-${plan.name.toLowerCase()}`}
              >
                {plan.popular && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                    <span className="bg-[#0070f3] text-white text-xs font-bold px-3 py-1 rounded-full">
                      MOST POPULAR
                    </span>
                  </div>
                )}

                <div className="mb-6">
                  <div className="flex items-center gap-2 mb-2">
                    <h3 className="font-unbounded text-xl font-bold text-white">
                      {plan.name}
                    </h3>
                    <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-[#0070f3]/15 text-[#0070f3]">
                      {plan.tag}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-1">
                    <span className="font-unbounded text-4xl font-black text-white">
                      {plan.price}
                    </span>
                    <span className="text-gray-400">{plan.period}</span>
                  </div>
                  <p className="text-gray-400 text-sm mt-2">{plan.description}</p>
                </div>

                <ul className="space-y-3 mb-8">
                  {plan.features.map((feature, j) => (
                    <li key={j} className="flex items-start gap-3 text-gray-300 text-sm">
                      <Check className="w-5 h-5 text-[#0070f3] shrink-0 mt-0.5" />
                      {feature}
                    </li>
                  ))}
                </ul>

                <Button 
                  onClick={() => handleCTA(plan.ctaAction)}
                  disabled={checkoutLoading && plan.ctaAction === 'onboarding'}
                  className={`w-full ${
                    plan.popular 
                      ? 'bg-[#0070f3] hover:bg-[#328bf6] text-white' 
                      : plan.ctaAction === 'onboarding'
                      ? 'bg-white/10 hover:bg-white/20 text-white border border-[#0070f3]/50'
                      : 'bg-white/10 hover:bg-white/20 text-white'
                  }`}
                  data-testid={`plan-${plan.name.toLowerCase()}-cta`}
                >
                  {checkoutLoading && plan.ctaAction === 'onboarding' ? (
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

      {/* FAQ */}
      <section className="py-20 border-t border-white/10">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="font-unbounded text-2xl font-bold text-white text-center mb-12" data-testid="faq-title">
            Frequently Asked Questions
          </h2>
          
          <div className="space-y-6">
            {[
              {
                q: "Is the Artist plan really free?",
                a: "Yes! The Artist plan is completely free. You keep 90% of your royalties and get unlimited releases to 150+ streaming platforms with no annual fee."
              },
              {
                q: "What's the difference between Artist and Partner?",
                a: "Partner plan is also free but requires application approval. You get 95% royalties (vs 90%), priority store delivery, and direct Spotify/Apple Music profile mapping. It's designed for artists with an established catalog."
              },
              {
                q: "What does the Label plan include?",
                a: "For just $10/year, you get 100% royalties, custom label branding (your own ℗ and © lines), team management to invite staff and artists, and full access to The Bank for withdrawals and royalty splits."
              },
              {
                q: "Can I upgrade my plan later?",
                a: "Absolutely! You can upgrade your plan at any time from your dashboard settings."
              },
              {
                q: "How fast can I release my music?",
                a: "Most releases go live within 24-48 hours on major platforms. Partner and Label plans get priority delivery."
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

      {/* Footer */}
      <footer className="py-12 border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded bg-[#0070f3] flex items-center justify-center">
                <Music className="w-4 h-4 text-white" />
              </div>
              <span className="font-unbounded font-bold text-white text-sm">
                The Record Base
              </span>
            </div>
            <p className="text-gray-500 text-sm">
              &copy; 2026 The Record Base. All rights reserved.
            </p>
          </div>
        </div>
      </footer>

      {/* Partner Application Modal */}
      <Dialog open={applyOpen} onOpenChange={(open) => { setApplyOpen(open); if (!open) { setApplySuccess(false); setApplyError(''); } }}>
        <DialogContent className="bg-surface border-white/10 max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 rounded-lg bg-[#0070f3]/20 flex items-center justify-center">
                <Sparkles className="w-5 h-5 text-[#0070f3]" />
              </div>
              <DialogTitle className="text-white font-unbounded">
                Apply for Partner
              </DialogTitle>
            </div>
          </DialogHeader>

          {applySuccess ? (
            <div className="text-center py-6">
              <div className="w-16 h-16 rounded-full bg-emerald-500/20 flex items-center justify-center mx-auto mb-4">
                <Check className="w-8 h-8 text-emerald-400" />
              </div>
              <h3 className="text-white font-semibold text-lg mb-2">Application Submitted</h3>
              <p className="text-gray-400 text-sm">We'll review your application and get back to you via email.</p>
              <Button onClick={() => setApplyOpen(false)} className="mt-4 bg-[#0070f3] text-white">
                Close
              </Button>
            </div>
          ) : (
            <div className="space-y-4 mt-2">
              {applyError && (
                <div className="p-3 rounded bg-red-500/10 border border-red-500/50 text-red-400 text-sm" data-testid="apply-error">
                  {applyError}
                </div>
              )}

              <p className="text-gray-400 text-sm">
                Tell us about your music career. Partner plan gives you 95% royalties, priority delivery, and store profile mapping — all for free.
              </p>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-gray-400 text-xs">Instagram</Label>
                  <Input value={instagram} onChange={(e) => setInstagram(e.target.value)} placeholder="@username" className="mt-1 bg-surface-elevated border-white/10 text-white text-sm" data-testid="apply-instagram" />
                </div>
                <div>
                  <Label className="text-gray-400 text-xs">Spotify Profile</Label>
                  <Input value={spotify} onChange={(e) => setSpotify(e.target.value)} placeholder="spotify:artist:..." className="mt-1 bg-surface-elevated border-white/10 text-white text-sm" data-testid="apply-spotify" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-gray-400 text-xs">YouTube Channel</Label>
                  <Input value={youtube} onChange={(e) => setYoutube(e.target.value)} placeholder="Channel URL" className="mt-1 bg-surface-elevated border-white/10 text-white text-sm" data-testid="apply-youtube" />
                </div>
                <div>
                  <Label className="text-gray-400 text-xs">Monthly Listeners</Label>
                  <Input type="number" value={listeners} onChange={(e) => setListeners(e.target.value)} placeholder="e.g. 5000" className="mt-1 bg-surface-elevated border-white/10 text-white text-sm" data-testid="apply-listeners" />
                </div>
              </div>

              <div>
                <Label className="text-gray-400 text-xs">Tell us about yourself *</Label>
                <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe your music career, releases, and goals..." className="mt-1 bg-surface-elevated border-white/10 text-white text-sm h-24 resize-none" data-testid="apply-description" />
              </div>

              <Button onClick={handleApply} disabled={applyLoading} className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white" data-testid="apply-submit-btn">
                {applyLoading ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Submitting...</> : 'Submit Application'}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
