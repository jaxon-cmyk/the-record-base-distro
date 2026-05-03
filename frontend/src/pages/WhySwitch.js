import { Link } from 'react-router-dom';
import { ArrowRight, Check, Shuffle, Wallet, Workflow } from 'lucide-react';
import { Button } from '../components/ui/button';
import { PublicPageShell } from '../components/PublicPageShell';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { createBreadcrumbSchema } from '../lib/seo';
import { publicTestimonials } from '../lib/publicProof';

const switchReasons = [
  {
    icon: Workflow,
    title: 'You outgrew upload-only distribution',
    body: 'The Record Base is designed around the release workflow itself: readiness, delivery, public launch surfaces, and follow-through.',
  },
  {
    icon: Shuffle,
    title: 'You want to leave a patchwork stack behind',
    body: 'Instead of juggling extra tools for links, public pages, team coordination, and approvals, you can keep the release story more connected.',
  },
  {
    icon: Wallet,
    title: 'You want a better migration and cost conversation',
    body: 'For larger teams, migration help and a clearer operating model can matter as much as the base distribution feature list.',
  },
];

const comparisonRows = [
  ['Release workflow', 'Usually ends at upload and delivery', 'Shows the full operating path around the release'],
  ['Public launch surfaces', 'Often separate or secondary', 'Smart links, pre-save, and artist-facing surfaces connect to the workflow'],
  ['Team support', 'Limited until higher tiers', 'Label and Enterprise are built to handle shared roster work'],
  ['Migration story', 'Often left vague', 'Enterprise demo path is built to discuss transfer and onboarding clearly'],
];

const navLinks = [
  { to: '/compare', label: 'Compare' },
  { to: '/book-demo', label: 'Enterprise Demo' },
  { to: '/case-studies', label: 'Case Studies' },
];

export default function WhySwitch() {
  useDocumentMeta({
    title: 'Why Switch Distributors | The Record Base',
    description: 'Learn why artists, labels, and enterprise teams switch distributors for cleaner release workflow, migration support, and a more connected product.',
    canonicalPath: '/why-switch',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Why Switch', path: '/why-switch' },
    ]),
  });

  return (
    <PublicPageShell
      eyebrow="Why switch"
      title={<>Why artists and teams move beyond a basic distributor.</>}
      description="The main reason is not just price or platform count. It is that the release workflow eventually needs more structure, more visibility, and a better public-facing system around it."
      primaryCta={{ to: '/book-demo', label: 'Book Enterprise Demo' }}
      secondaryCta={{ to: '/pricing', label: 'See Pricing' }}
      tertiaryLink={{ to: '/case-studies', label: 'Read Case Studies' }}
      navLinks={navLinks}
      heroAside={(
        <div className="rounded-3xl border border-white/10 bg-surface p-6 shadow-[0_20px_80px_rgba(0,0,0,0.35)]">
          <p className="text-[11px] uppercase tracking-[0.2em] text-[#66a8ff]">Enterprise proof</p>
          <p className="mt-4 text-lg leading-8 text-white">&ldquo;{publicTestimonials[2].quote}&rdquo;</p>
          <div className="mt-5 rounded-2xl border border-white/10 bg-surface-elevated p-4 text-sm text-gray-300">
            <span className="font-semibold text-white">{publicTestimonials[2].name}</span>
            <span className="text-gray-500"> • </span>
            <span>{publicTestimonials[2].company}</span>
          </div>
        </div>
      )}
    >
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid gap-5 md:grid-cols-3">
          {switchReasons.map((item) => {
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
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="mb-10 max-w-3xl">
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Simple comparison</p>
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">What people usually mean when they say they have outgrown their distributor.</h2>
          </div>

          <div className="overflow-hidden rounded-3xl border border-white/10 bg-surface shadow-[0_20px_70px_rgba(0,0,0,0.28)]">
            <div className="grid grid-cols-[1.05fr_repeat(2,minmax(0,1fr))] bg-black/20 text-[11px] font-semibold uppercase tracking-[0.22em] text-gray-400">
              <div className="px-4 py-4 sm:px-6">Category</div>
              <div className="px-4 py-4 text-center sm:px-6">Basic distributor</div>
              <div className="px-4 py-4 text-center sm:px-6 bg-[#0070f3]/10 text-[#c7ddff]">The Record Base</div>
            </div>
            {comparisonRows.map(([label, left, right], index) => (
              <div key={label} className={`grid grid-cols-[1.05fr_repeat(2,minmax(0,1fr))] border-t border-white/10 ${index % 2 === 0 ? 'bg-surface' : 'bg-surface-elevated/70'}`}>
                <div className="px-4 py-4 text-sm font-medium text-white sm:px-6">{label}</div>
                <div className="px-4 py-4 text-sm leading-7 text-gray-300 sm:px-6">{left}</div>
                <div className="bg-[#0070f3]/10 px-4 py-4 text-sm leading-7 text-white sm:px-6">{right}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl gap-6 px-4 py-16 sm:px-6 lg:grid-cols-[0.95fr_1.05fr] lg:px-8">
        <div>
          <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Common triggers</p>
          <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Switching usually starts when the workflow gets bigger than the tool.</h2>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {[
            'A label needs shared visibility across active releases.',
            'A manager wants more than separate artist logins and manual reminders.',
            'An enterprise team wants migration help and clearer brand control.',
            'The public launch story needs smarter pages, not just delivery.',
          ].map((item) => (
            <div key={item} className="rounded-2xl border border-white/10 bg-surface p-5 text-sm leading-7 text-gray-200">
              <Check className="mr-2 inline h-4 w-4 text-[#66a8ff]" />
              {item}
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(0,112,243,0.18),rgba(10,10,10,0.96)_62%)] p-8 sm:p-10">
          <div className="grid gap-8 lg:grid-cols-[1fr_auto] lg:items-center">
            <div>
              <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Next step</p>
              <h2 className="mt-2 font-unbounded text-3xl font-black text-white">If your team is already asking these questions, an enterprise demo is the right next move.</h2>
              <p className="mt-4 max-w-2xl text-sm leading-7 text-gray-300">
                We can walk through the enterprise path, talk through migration from DistroKid or another provider, and show how the release workflow fits your roster.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row lg:flex-col">
              <Link to="/book-demo">
                <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                  Book Enterprise Demo
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </Link>
              <Link to="/how-distribution-works">
                <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                  See How Distribution Works
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </PublicPageShell>
  );
}
