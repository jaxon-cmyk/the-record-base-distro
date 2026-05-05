import { Link } from 'react-router-dom';
import { ArrowRight, Check, Shuffle, Workflow } from 'lucide-react';
import { Button } from '../components/ui/button';
import { PublicPageShell } from '../components/PublicPageShell';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { createBreadcrumbSchema, createFaqSchema } from '../lib/seo';
import { publicTestimonials } from '../lib/publicProof';

const faqs = [
  {
    q: 'Is The Record Base a DistroKid alternative?',
    a: 'Yes. It is a better fit for artists and teams who want distribution plus stronger release workflow, public launch pages, and a clearer label path.',
  },
  {
    q: 'Can you help with migration?',
    a: 'Yes. Migration support is part of the conversation for larger catalogs and more serious team setups.',
  },
  {
    q: 'Do I keep my rights?',
    a: 'Yes. Your rights stay with you while the platform handles distribution and release operations.',
  },
];

export default function DistroKidAlternative() {
  useDocumentMeta({
    title: 'DistroKid Alternative | The Record Base',
    description: 'Looking for a DistroKid alternative? Compare The Record Base for artists, labels, and teams that need stronger workflow, better launch pages, and migration support.',
    canonicalPath: '/distrokid-alternative',
    structuredData: [
      createBreadcrumbSchema([
        { name: 'Home', path: '/' },
        { name: 'DistroKid Alternative', path: '/distrokid-alternative' },
      ]),
      createFaqSchema(faqs),
    ],
  });

  return (
    <PublicPageShell
      eyebrow="DistroKid alternative"
      title={<>A stronger setup when upload-only distribution stops being enough.</>}
      description="If DistroKid still covers what you need, that is fine. The Record Base is for the point where you also want better release workflow, cleaner public pages, team visibility, and a clearer migration path."
      primaryCta={{ to: '/pricing', label: 'See Pricing' }}
      secondaryCta={{ to: '/signup', label: 'Start Free', state: { plan: 'artist' } }}
      tertiaryLink={{ to: '/why-switch', label: 'See why teams switch' }}
      navLinks={[
        { to: '/compare', label: 'Compare' },
        { to: '/why-switch', label: 'Why Switch' },
        { to: '/pricing', label: 'Pricing' },
      ]}
      heroAside={(
        <div className="rounded-3xl border border-white/10 bg-surface p-6">
          <p className="text-[11px] uppercase tracking-[0.2em] text-[#66a8ff]">Switch proof</p>
          <p className="mt-4 text-lg leading-8 text-white">&ldquo;{publicTestimonials[2].quote}&rdquo;</p>
          <p className="mt-4 text-xs uppercase tracking-[0.18em] text-gray-500">
            {publicTestimonials[2].name} • {publicTestimonials[2].company}
          </p>
        </div>
      )}
    >
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid gap-5 md:grid-cols-3">
          {[
            {
              title: 'Better launch workflow',
              body: 'Release prep, smart links, approvals, and public pages are treated like part of the same job.',
              icon: Workflow,
            },
            {
              title: 'Less patchwork',
              body: 'You do not need as many extra tools just to make the public side of a release feel organized.',
              icon: Shuffle,
            },
            {
              title: 'Stronger team path',
              body: 'Labels and managers have a more direct route into branding, roster operations, and support.',
              icon: Check,
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="rounded-3xl border border-white/10 bg-surface p-6">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0070f3]/15">
                  <Icon className="h-5 w-5 text-[#66a8ff]" />
                </div>
                <h2 className="mt-5 font-unbounded text-2xl text-white">{item.title}</h2>
                <p className="mt-3 text-sm leading-7 text-gray-400">{item.body}</p>
              </div>
            );
          })}
        </div>
      </section>

      <section className="border-y border-white/10 bg-white/[0.02]">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-16 sm:px-6 lg:grid-cols-[0.95fr_1.05fr] lg:px-8">
          <div>
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">What changes</p>
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">The problem usually is not delivery. It is everything around delivery.</h2>
            <div className="mt-6 space-y-3">
              {[
                'Public artist pages and smart links feel closer to the release instead of bolted on.',
                'Teams get a clearer path into branding, permissions, and shared release visibility.',
                'Migration support is easier to surface when a larger catalog needs help moving.',
              ].map((point) => (
                <div key={point} className="rounded-2xl border border-white/10 bg-surface px-4 py-4 text-sm text-gray-200">
                  <Check className="mr-2 inline h-4 w-4 text-[#66a8ff]" />
                  {point}
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-3xl border border-white/10 bg-surface p-6">
            <p className="text-[11px] uppercase tracking-[0.22em] text-[#66a8ff]">Best next step</p>
            <h3 className="mt-4 font-unbounded text-3xl text-white">Start free if you are still solo. Use pricing if the workflow is the real issue.</h3>
            <p className="mt-4 text-sm leading-7 text-gray-400">
              The right choice depends on whether you are still testing a first release or already managing team complexity. The Record Base works best when the release process itself needs to improve.
            </p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <Link to="/pricing">
                <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                  View Pricing
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </Link>
              <Link to="/compare">
                <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                  Compare Tools
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8">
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
