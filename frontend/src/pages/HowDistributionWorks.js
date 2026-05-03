import { Link } from 'react-router-dom';
import { ArrowRight, CalendarClock, CheckCircle2, Link2, Music4, Upload } from 'lucide-react';
import { Button } from '../components/ui/button';
import { PublicPageShell } from '../components/PublicPageShell';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { createBreadcrumbSchema } from '../lib/seo';

const steps = [
  {
    icon: Upload,
    title: 'Upload the release',
    body: 'Start with the music, artwork, credits, and release details in one place instead of scattered forms.',
  },
  {
    icon: Music4,
    title: 'Lock the metadata',
    body: 'Review artist names, contributors, timing, and store-facing details before anything goes live.',
  },
  {
    icon: CheckCircle2,
    title: 'Review and approve',
    body: 'Catch missing items, coordinate with the team, and make launch-day approval feel less chaotic.',
  },
  {
    icon: CalendarClock,
    title: 'Deliver to platforms',
    body: 'Send the release to major streaming services while keeping the release status easy to follow.',
  },
  {
    icon: Link2,
    title: 'Launch smart links and pre-save',
    body: 'Turn the release into a fan-facing campaign with one clean destination for listeners.',
  },
];

const navLinks = [
  { to: '/artists', label: 'Artists' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/book-demo', label: 'Enterprise Demo' },
];

export default function HowDistributionWorks() {
  useDocumentMeta({
    title: 'How Distribution Works | The Record Base',
    description: 'Learn how music distribution works inside The Record Base, from upload and metadata review to platform delivery, smart links, and post-launch follow-through.',
    canonicalPath: '/how-distribution-works',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'How Distribution Works', path: '/how-distribution-works' },
    ]),
  });

  return (
    <PublicPageShell
      eyebrow="How distribution works"
      title={<>A simple view of how a release moves from upload to launch day.</>}
      description="This page is for artists, labels, and first-time visitors who want to understand the path clearly. The Record Base turns distribution into a workflow, not just a file handoff."
      primaryCta={{ to: '/signup', label: 'Start Free', state: { plan: 'artist' } }}
      secondaryCta={{ to: '/book-demo', label: 'Book Enterprise Demo' }}
      tertiaryLink={{ to: '/why-switch', label: 'See why teams switch' }}
      navLinks={navLinks}
      heroAside={(
        <div className="rounded-3xl border border-white/10 bg-surface p-6 shadow-[0_20px_80px_rgba(0,0,0,0.35)]">
          <p className="text-[11px] uppercase tracking-[0.2em] text-[#66a8ff]">What changes here</p>
          <div className="mt-5 space-y-3">
            {[
              'Distribution is connected to release readiness, not isolated from it.',
              'Smart links and pre-save live next to the release instead of in another tool.',
              'Teams can understand what is happening without chasing status across chat and docs.',
            ].map((item) => (
              <div key={item} className="rounded-2xl border border-white/10 bg-surface-elevated px-4 py-4 text-sm text-gray-200">
                {item}
              </div>
            ))}
          </div>
        </div>
      )}
    >
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-5">
          {steps.map((step, index) => {
            const Icon = step.icon;
            return (
              <div key={step.title} className="rounded-3xl border border-white/10 bg-surface p-6">
                <div className="text-xs font-semibold uppercase tracking-[0.18em] text-[#66a8ff]">0{index + 1}</div>
                <div className="mt-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0070f3]/15">
                  <Icon className="h-5 w-5 text-[#66a8ff]" />
                </div>
                <h2 className="mt-5 font-unbounded text-xl text-white">{step.title}</h2>
                <p className="mt-3 text-sm leading-7 text-gray-400">{step.body}</p>
              </div>
            );
          })}
        </div>
      </section>

      <section className="border-y border-white/10 bg-white/[0.02]">
        <div className="mx-auto grid max-w-7xl gap-6 px-4 py-16 sm:px-6 lg:grid-cols-[0.95fr_1.05fr] lg:px-8">
          <div>
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Why this matters</p>
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Most confusion comes from not seeing the whole release path.</h2>
            <p className="mt-4 max-w-xl text-sm leading-7 text-gray-400">
              A lot of music websites say “distribution” without explaining what happens around it. The stronger explanation is that releases need preparation, approval, delivery, public rollout, and follow-through.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {[
              'Artists understand what they need before launch day.',
              'Labels can align staff and artist responsibilities earlier.',
              'Enterprise teams can evaluate migration and workflow fit faster.',
              'The product feels more trustworthy when the process is visible.',
            ].map((item) => (
              <div key={item} className="rounded-2xl border border-white/10 bg-surface p-5 text-sm leading-7 text-gray-200">
                {item}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(0,112,243,0.18),rgba(10,10,10,0.96)_62%)] p-8 sm:p-10">
          <div className="grid gap-8 lg:grid-cols-[1fr_auto] lg:items-center">
            <div>
              <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Next step</p>
              <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Want the workflow explained around your own catalog?</h2>
              <p className="mt-4 max-w-2xl text-sm leading-7 text-gray-300">
                Start free if you are an artist, or book an enterprise demo if you want to talk through team workflow, migration, or large-roster fit.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row lg:flex-col">
              <Link to="/signup" state={{ plan: 'artist' }}>
                <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                  Start Free
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </Link>
              <Link to="/book-demo">
                <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                  Book Enterprise Demo
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </PublicPageShell>
  );
}
