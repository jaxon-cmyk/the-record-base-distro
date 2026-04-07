import { Link } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { Music, Check, ArrowRight } from 'lucide-react';
import { motion } from 'framer-motion';

const plans = [
  {
    name: "Artist",
    price: "$19.99",
    period: "/year",
    description: "Perfect for independent artists releasing their first tracks.",
    features: [
      "Unlimited releases",
      "150+ streaming platforms",
      "Keep 100% royalties",
      "Basic analytics",
      "Standard support",
      "Auto-generated UPC/ISRC"
    ],
    cta: "Start as Artist",
    popular: false
  },
  {
    name: "Partner",
    price: "$49.99",
    period: "/year",
    description: "For established artists with growing audiences.",
    features: [
      "Everything in Artist",
      "Priority distribution",
      "Advanced analytics",
      "Spotify for Artists linking",
      "Apple Music for Artists",
      "Priority support",
      "Custom release scheduling"
    ],
    cta: "Apply for Partner",
    popular: true,
    note: "Requires application approval"
  },
  {
    name: "Label",
    price: "$99.99",
    period: "/year",
    description: "Run your own label with full team collaboration.",
    features: [
      "Everything in Partner",
      "Custom label branding",
      "Team management",
      "Royalty split tools",
      "Bank & withdrawal access",
      "Bulk release tools",
      "Dedicated support",
      "API access"
    ],
    cta: "Start Your Label",
    popular: false
  }
];

export default function Pricing() {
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
              Choose the plan that fits your music career. No hidden fees, ever.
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
                  <h3 className="font-unbounded text-xl font-bold text-white mb-2">
                    {plan.name}
                  </h3>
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

                <Link to="/signup" state={{ plan: plan.name.toLowerCase() }}>
                  <Button 
                    className={`w-full ${
                      plan.popular 
                        ? 'bg-[#0070f3] hover:bg-[#328bf6] text-white' 
                        : 'bg-white/10 hover:bg-white/20 text-white'
                    }`}
                    data-testid={`plan-${plan.name.toLowerCase()}-cta`}
                  >
                    {plan.cta}
                    <ArrowRight className="w-4 h-4 ml-2" />
                  </Button>
                </Link>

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
                q: "Do I keep 100% of my royalties?",
                a: "Yes! We never take a cut of your royalties. You keep 100% of what you earn from streaming platforms."
              },
              {
                q: "How fast can I release my music?",
                a: "Most releases go live within 24-48 hours on major platforms. Some platforms may take up to 1-2 weeks."
              },
              {
                q: "What's the difference between Artist and Partner?",
                a: "Partner plan includes priority distribution, advanced analytics, and direct linking to Spotify for Artists and Apple Music for Artists. It requires application approval."
              },
              {
                q: "Can I upgrade my plan later?",
                a: "Absolutely! You can upgrade your plan at any time. We'll prorate the difference."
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
              © 2026 The Record Base. All rights reserved.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
