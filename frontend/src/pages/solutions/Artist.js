import { Link } from 'react-router-dom';
import { ArrowRight, BadgeCheck, Check, Music, Radio, Sparkles, Workflow } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { useDocumentMeta } from '../../components/useDocumentMeta';
import { PublicPageShell } from '../../components/PublicPageShell';
import { createBreadcrumbSchema } from '../../lib/seo';

const features = [
  {
    icon: Workflow,
    title: 'Release workflow',
    body: 'Launch with a clear sequence for metadata, artwork, delivery, and release-day follow-up.',
  },
  {
    icon: Radio,
    title: 'Smart links',
    body: 'Send fans to a single page that works across streaming, pre-save, and promotional channels.',
  },
  {
    icon: BadgeCheck,
    title: 'Badge eligibility',
    body: 'Check Music Note badge eligibility before you spend time building a campaign around it.',
  },
  {
    icon: Sparkles,
    title: 'Fan capture',
    body: 'Turn interest into a usable audience list for launch-day reminders and future releases.',
  },
];

const steps = [
  'Create your account and choose the free artist path.',
  'Prepare artwork, metadata, and release timing in one place.',
  'Publish smart links and pre-save pages to capture demand.',
  'Track launch activity and bring listeners back for the next drop.',
];

const proofPoints = [
  'Unlimited releases without a complicated starter stack.',
  'You keep your rights while the platform handles distribution.',
  'Built for solo artists who want a clean launch path, not admin overhead.',
];

const navLinks = [
  { to: '/pricing', label: 'Pricing' },
  { to: '/compare', label: 'Compare' },
  { to: '/support', label: 'Support' },
];

export default function ArtistSolutions() {
  useDocumentMeta({
    title: 'Artist Release Tools | The Record Base',
    description: 'Launch music with smart links, badge eligibility checks, fan capture, and a simple release workflow built for independent artists.',
    canonicalPath: '/artists',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Artists', path: '/artists' },
    ]),
  });

  return (
    <PublicPageShell
      eyebrow="For independent artists"
      title={<>Release music with a cleaner launch path.</>}
      description="Move from signup to distribution with fewer moving parts. The artist flow keeps the process light while still giving you smart links, fan capture, and the tools needed to grow."
      primaryCta={{ to: '/signup', label: 'Start Free', state: { plan: 'artist' } }}
      secondaryCta={{ to: '/pricing', label: 'See Pricing' }}
      tertiaryLink={{ to: '/music-note-badge', label: 'Check badge eligibility' }}
      navLinks={navLinks}
      heroAside={(
        <div className="rounded-3xl border border-white/10 bg-surface p-6 shadow-[0_20px_80px_rgba(0,0,0,0.35)]">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0070f3]/15">
              <Music className="h-6 w-6 text-[#66a8ff]" />
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-[0.2em] text-[#66a8ff]">Artist path</p>
              <h2 className="font-unbounded text-xl text-white">Built for solo releases</h2>
            </div>
          </div>

          <div className="mt-6 space-y-3">
            {proofPoints.map((point) => (
              <div key={point} className="flex items-start gap-3 rounded-2xl border border-white/10 bg-surface-elevated px-4 py-3 text-sm text-gray-200">
                <Check className="mt-0.5 h-4 w-4 flex-shrink-0 text-[#66a8ff]" />
                <span>{point}</span>
              </div>
            ))}
          </div>

          <div className="mt-6 grid grid-cols-3 gap-3">
            {[
              ['Free', 'to start'],
              ['150+', 'platforms'],
              ['100%', 'rights'],
            ].map(([value, label]) => (
              <div key={value} className="rounded-2xl border border-white/10 bg-black/20 px-3 py-4 text-center">
                <div className="font-unbounded text-lg font-black text-white">{value}</div>
                <div className="text-[11px] uppercase tracking-[0.18em] text-gray-500">{label}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    >
      <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
        <div className="mb-8 flex items-end justify-between gap-4">
          <div>
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">What you get</p>
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">A better artist launch kit.</h2>
          </div>
        </div>

        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
          {features.map((feature) => {
            const Icon = feature.icon;
            return (
              <div key={feature.title} className="rounded-3xl border border-white/10 bg-surface p-6">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0070f3]/15">
                  <Icon className="h-5 w-5 text-[#66a8ff]" />
                </div>
                <h3 className="mt-5 font-unbounded text-xl text-white">{feature.title}</h3>
                <p className="mt-3 text-sm leading-6 text-gray-400">{feature.body}</p>
              </div>
            );
          })}
        </div>
      </section>

      <section className="border-y border-white/10 bg-white/[0.02]">
        <div className="mx-auto grid max-w-7xl gap-6 px-4 py-16 sm:px-6 lg:grid-cols-[0.95fr_1.05fr] lg:px-8">
          <div>
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">How it works</p>
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Four steps from signup to release day.</h2>
            <p className="mt-4 max-w-xl text-sm leading-7 text-gray-400">
              The artist path keeps the process simple: create the account, prepare the release, publish your fan touchpoints, and keep momentum after launch.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {steps.map((step, index) => (
              <div key={step} className="rounded-2xl border border-white/10 bg-surface p-5">
                <div className="text-xs font-semibold uppercase tracking-[0.18em] text-[#66a8ff]">0{index + 1}</div>
                <p className="mt-3 text-sm leading-6 text-gray-200">{step}</p>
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
              <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Launch free, then layer on the extras you actually need.</h2>
              <p className="mt-4 max-w-2xl text-sm leading-7 text-gray-300">
                Start on the artist plan, then move into pricing, support, or the badge eligibility flow if you want to understand what comes next.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row lg:flex-col">
              <Link to="/signup" state={{ plan: 'artist' }}>
                <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                  Start Free
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </Link>
              <Link to="/pricing">
                <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                  View Pricing
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </PublicPageShell>
  );
}
