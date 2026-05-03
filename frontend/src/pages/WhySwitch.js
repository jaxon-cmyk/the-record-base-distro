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
    body: 'Getting music to stores is only part of the job. The harder part is keeping the release organized before and after it goes live.',
  },
  {
    icon: Shuffle,
    title: 'You want to leave a patchwork stack behind',
    body: 'If links, pages, approvals, and team updates all live in different places, even a simple release starts feeling messy.',
  },
  {
    icon: Wallet,
    title: 'You want a better migration and cost conversation',
    body: 'For bigger teams, moving a catalog cleanly and not overspending matters just as much as the feature list.',
  },
];

const comparisonRows = [
  ['Release workflow', 'Usually ends at upload and delivery', 'Covers release prep, links, approvals, and follow-through'],
  ['Public launch surfaces', 'Often separate or secondary', 'Keeps smart links, pre-save, and artist pages closer to the release itself'],
  ['Team support', 'Limited until higher tiers', 'Gives labels and enterprise teams a better setup for shared release work'],
  ['Migration story', 'Often left vague', 'Makes migration part of the enterprise conversation instead of an afterthought'],
];

const navLinks = [
  { to: '/compare', label: 'Compare' },
  { to: '/book-demo', label: 'Enterprise Demo' },
  { to: '/case-studies', label: 'Case Studies' },
];

export default function WhySwitch() {
  useDocumentMeta({
    title: 'Why Switch Distributors | The Record Base',
    description: 'Learn why artists, labels, and enterprise teams switch distributors when they need better release tools, migration support, and less operational mess.',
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
      description="Most people do not switch because of one feature. They switch because the release starts touching too many people, too many tools, and too many loose ends."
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
          <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Usually, the tool did not change. The workload did.</h2>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {[
            'A label needs everyone looking at the same release status.',
            'A manager is tired of separate artist logins and repeated checklists.',
            'An enterprise team wants help moving a bigger catalog over.',
            'The public side of the release needs better pages, not just delivery.',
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
                We can show you the enterprise path, talk through migration from DistroKid or another provider, and help you decide whether Enterprise is actually the right fit.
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
