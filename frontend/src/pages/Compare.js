import { Link } from 'react-router-dom';
import { ArrowRight, Check, Shield, Sparkles } from 'lucide-react';
import { Button } from '../components/ui/button';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { PublicPageShell } from '../components/PublicPageShell';
import { createBreadcrumbSchema, createFaqSchema } from '../lib/seo';

const rows = [
  {
    label: 'Distribution and delivery',
    typical: 'Usually handles uploads only',
    patchwork: 'Split across multiple tools',
    theRecordBase: 'Built into one release workflow',
  },
  {
    label: 'Artist page and fan capture',
    typical: 'Often a separate add-on',
    patchwork: 'Requires extra software',
    theRecordBase: 'Included in the same product flow',
  },
  {
    label: 'Team collaboration',
    typical: 'Limited or paid extra',
    patchwork: 'Manual coordination across apps',
    theRecordBase: 'Ready for artists, labels, and enterprise teams',
  },
  {
    label: 'Custom branding',
    typical: 'Usually reserved for higher tiers',
    patchwork: 'Managed manually by the team',
    theRecordBase: 'Available on label and enterprise plans',
  },
  {
    label: 'Analytics and control',
    typical: 'Basic reports only',
    patchwork: 'Limited visibility across apps',
    theRecordBase: 'Deeper workflow support on growth, label, and enterprise',
  },
  {
    label: 'Support path',
    typical: 'Self-serve first',
    patchwork: 'Depends on the stack',
    theRecordBase: 'Public support, enterprise inquiry, and clear escalation',
  },
];

const faqs = [
  {
    q: 'Is The Record Base still rights-friendly?',
    a: 'Yes. The platform is designed around you keeping your rights while the service handles the distribution workflow.',
  },
  {
    q: 'Why not just use a generic distributor?',
    a: 'Generic tools often handle only the upload itself. The Record Base adds the release workflow, public pages, fan capture, and team coordination in one product.',
  },
  {
    q: 'What if I only need help once in a while?',
    a: 'That is exactly why the pricing page keeps the artist path simple and the support center public. You can start light and grow into more structured workflows later.',
  },
  {
    q: 'How do labels and agencies fit in?',
    a: 'Label and enterprise paths are designed for roster teams that need branding, split tools, onboarding help, and a stronger operating view.',
  },
];

const navLinks = [
  { to: '/pricing', label: 'Pricing' },
  { to: '/support', label: 'Support' },
  { to: '/contact', label: 'Contact' },
];

export default function Compare() {
  useDocumentMeta({
    title: 'Compare Music Distribution Tools | The Record Base',
    description: 'Compare The Record Base to typical distributors and patchwork stacks with a simple feature matrix, FAQ, and clear plan guidance.',
    canonicalPath: '/compare',
    structuredData: [
      createBreadcrumbSchema([
        { name: 'Home', path: '/' },
        { name: 'Compare', path: '/compare' },
      ]),
      createFaqSchema(faqs),
    ],
  });

  return (
    <PublicPageShell
      eyebrow="Compare your options"
      title={<>Why teams move beyond a basic distributor.</>}
      description="This page is for people who want a clearer view of the tradeoffs. The short version: The Record Base folds distribution, public presentation, and team workflow into one product."
      primaryCta={{ to: '/pricing', label: 'View Pricing' }}
      secondaryCta={{ to: '/signup', label: 'Start Free', state: { plan: 'artist' } }}
      tertiaryLink={{ to: '/support', label: 'Read support articles' }}
      navLinks={navLinks}
      heroAside={(
        <div className="rounded-3xl border border-white/10 bg-surface p-6 shadow-[0_20px_80px_rgba(0,0,0,0.35)]">
          <div className="grid gap-3">
            <div className="rounded-2xl border border-white/10 bg-surface-elevated p-4">
              <p className="text-[11px] uppercase tracking-[0.18em] text-[#66a8ff]">Best for</p>
              <p className="mt-2 text-sm leading-6 text-gray-200">Artists, labels, managers, and agencies that want one workflow instead of a patchwork stack.</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-black/20 p-4">
              <p className="text-[11px] uppercase tracking-[0.18em] text-gray-500">What it adds</p>
              <div className="mt-3 space-y-2">
                {[
                  'Public artist pages and smart links',
                  'Team collaboration and roster support',
                  'Enterprise inquiry for larger operations',
                ].map((item) => (
                  <div key={item} className="flex items-start gap-2 text-sm text-gray-200">
                    <Sparkles className="mt-0.5 h-4 w-4 text-[#66a8ff]" />
                    <span>{item}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    >
      <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
        <div className="mb-8 flex items-end justify-between gap-4">
          <div>
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Feature matrix</p>
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">A simple side-by-side comparison.</h2>
          </div>
        </div>

        <div className="overflow-hidden rounded-3xl border border-white/10 bg-surface shadow-[0_20px_70px_rgba(0,0,0,0.28)]">
          <div className="grid grid-cols-[1.05fr_repeat(3,minmax(0,1fr))] border-b border-white/10 bg-black/20 text-[11px] font-semibold uppercase tracking-[0.22em] text-gray-400">
            <div className="px-4 py-4 sm:px-6">Capability</div>
            <div className="px-4 py-4 text-center sm:px-6">Typical competitor</div>
            <div className="px-4 py-4 text-center sm:px-6">Patchwork stack</div>
            <div className="px-4 py-4 text-center sm:px-6 bg-[#0070f3]/10 text-[#c7ddff]">The Record Base</div>
          </div>

          {rows.map((row, index) => (
            <div
              key={row.label}
              className={`grid grid-cols-[1.05fr_repeat(3,minmax(0,1fr))] border-t border-white/10 ${index % 2 === 0 ? 'bg-surface' : 'bg-surface-elevated/70'}`}
            >
              <div className="px-4 py-4 text-sm font-medium text-white sm:px-6">
                {row.label}
              </div>
              {[row.typical, row.patchwork, row.theRecordBase].map((value, valueIndex) => (
                <div
                  key={`${row.label}-${valueIndex}`}
                  className={`px-4 py-4 text-sm leading-6 text-gray-300 sm:px-6 ${valueIndex === 2 ? 'bg-[#0070f3]/10 text-white' : ''}`}
                >
                  {value}
                </div>
              ))}
            </div>
          ))}
        </div>
      </section>

      <section className="border-y border-white/10 bg-white/[0.02]">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-16 sm:px-6 lg:grid-cols-[0.92fr_1.08fr] lg:px-8">
          <div>
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Why it wins</p>
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">The workflow is the product, not just the upload.</h2>
            <p className="mt-4 max-w-xl text-sm leading-7 text-gray-400">
              Most distributors stop at delivery. The Record Base keeps the release, the label, and the public presentation in the same system so teams can move faster.
            </p>
            <div className="mt-6 space-y-3">
              {[
                'Artist pages, smart links, and pre-save pages live in the same product flow.',
                'Label and enterprise teams get a cleaner path for brand and roster management.',
                'Support, pricing, and inquiry paths stay public and easy to find.',
              ].map((point) => (
                <div key={point} className="rounded-2xl border border-white/10 bg-surface px-4 py-4 text-sm text-gray-200">
                  <Check className="mr-2 inline h-4 w-4 text-[#66a8ff]" />
                  {point}
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-4">
            {[
              {
                title: 'Rights stay with you',
                body: 'Built around the artist or label keeping ownership while the platform handles the distribution path.',
              },
              {
                title: 'Pricing stays transparent',
                body: 'The pricing page shows the free artist entry point, plan upgrades, and the white-label path without hiding the structure.',
              },
              {
                title: 'Support stays reachable',
                body: 'Public support, contact, and enterprise inquiry paths make it easy for first-time visitors to know what to do next.',
              },
            ].map((item) => (
              <div key={item.title} className="rounded-2xl border border-white/10 bg-surface p-6">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#0070f3]/15">
                  <Shield className="h-5 w-5 text-[#66a8ff]" />
                </div>
                <h3 className="mt-4 font-unbounded text-xl text-white">{item.title}</h3>
                <p className="mt-3 text-sm leading-6 text-gray-400">{item.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(0,112,243,0.2),rgba(10,10,10,0.96)_60%)] p-8 sm:p-10">
          <div className="grid gap-8 lg:grid-cols-[1fr_auto] lg:items-center">
            <div>
              <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Next step</p>
              <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Start free, or jump straight into pricing if you already know your fit.</h2>
              <p className="mt-4 max-w-2xl text-sm leading-7 text-gray-300">
                The comparison is here to help with the decision. The next click should be easy, whether that is signup, pricing, or support.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row lg:flex-col">
              <Link to="/pricing">
                <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                  View Pricing
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </Link>
              <Link to="/signup" state={{ plan: 'artist' }}>
                <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                  Start Free
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-4 pb-16 sm:px-6 lg:px-8">
        <h2 className="text-center font-unbounded text-2xl font-black text-white">Frequently Asked Questions</h2>
        <div className="mt-10 space-y-6">
          {faqs.map((faq) => (
            <div key={faq.q} className="border-b border-white/10 pb-6">
              <h3 className="font-semibold text-white">{faq.q}</h3>
              <p className="mt-2 text-sm leading-6 text-gray-400">{faq.a}</p>
            </div>
          ))}
        </div>
      </section>
    </PublicPageShell>
  );
}
