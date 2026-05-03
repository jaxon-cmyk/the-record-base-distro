import { Link } from 'react-router-dom';
import { ArrowRight, Check, ClipboardCheck, Rocket, Repeat, Shield, Users } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { useDocumentMeta } from '../../components/useDocumentMeta';
import { PublicPageShell } from '../../components/PublicPageShell';
import { createBreadcrumbSchema } from '../../lib/seo';

const features = [
  {
    icon: Users,
    title: 'Multi-artist oversight',
    body: 'Track more than one artist without jumping between disconnected accounts or spreadsheets.',
  },
  {
    icon: Repeat,
    title: 'Reusable templates',
    body: 'Save common workflows so recurring releases move faster every time you launch.',
  },
  {
    icon: ClipboardCheck,
    title: 'Release readiness',
    body: 'See what is missing before launch day so the team can fix it early.',
  },
  {
    icon: Rocket,
    title: 'Faster operations',
    body: 'Use one workflow for campaign prep, distribution, and follow-up instead of repeated handoffs.',
  },
];

const steps = [
  'Organize the roster and decide which releases need manager oversight.',
  'Reuse the same templates for metadata, links, and launch-day prep.',
  'Use pricing to choose the right plan, or open enterprise if the roster needs more support.',
  'Keep the workflow moving as the number of artists grows.',
];

const navLinks = [
  { to: '/pricing', label: 'Pricing' },
  { to: '/compare', label: 'Compare' },
  { to: '/support', label: 'Support' },
];

export default function ManagerSolutions() {
  useDocumentMeta({
    title: 'Manager Workflow Tools | The Record Base',
    description: 'Manage multiple artists with reusable templates, release readiness tracking, and a workflow designed for managers and agencies.',
    canonicalPath: '/managers',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Managers', path: '/managers' },
    ]),
  });

  return (
    <PublicPageShell
      eyebrow="For managers and agencies"
      title={<>Keep every artist moving without rebuilding the workflow each time.</>}
      description="The manager path is for people who need visibility across multiple artists, recurring launch steps, and a cleaner system for moving releases from planning into distribution."
      primaryCta={{ to: '/pricing', label: 'Talk Manager', state: { openInquiry: 'manager' } }}
      secondaryCta={{ to: '/pricing', label: 'See Pricing', state: { focusPlan: 'manager' } }}
      tertiaryLink={{ to: '/support', label: 'Open support center' }}
      navLinks={navLinks}
      heroAside={(
        <div className="rounded-3xl border border-white/10 bg-surface p-6 shadow-[0_20px_80px_rgba(0,0,0,0.35)]">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0070f3]/15">
              <Shield className="h-6 w-6 text-[#66a8ff]" />
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-[0.2em] text-[#66a8ff]">Manager view</p>
              <h2 className="font-unbounded text-xl text-white">Built for busy rosters</h2>
            </div>
          </div>

          <div className="mt-6 space-y-3">
            {[
              'One place to see release progress for multiple artists.',
              'Reusable process blocks so launch prep is not rebuilt each time.',
              'A cleaner path for follow-up and handoff across the team.',
            ].map((point) => (
              <div key={point} className="flex items-start gap-3 rounded-2xl border border-white/10 bg-surface-elevated px-4 py-3 text-sm text-gray-200">
                <Check className="mt-0.5 h-4 w-4 flex-shrink-0 text-[#66a8ff]" />
                <span>{point}</span>
              </div>
            ))}
          </div>

          <div className="mt-6 rounded-2xl border border-white/10 bg-black/20 p-4">
            <p className="text-[11px] uppercase tracking-[0.18em] text-gray-500">Best for</p>
            <p className="mt-2 text-sm leading-6 text-gray-200">
              Managers, agencies, and teams that oversee more than one artist and need a repeatable release process.
            </p>
          </div>
        </div>
      )}
    >
      <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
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
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">How managers move</p>
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">One playbook, applied across the roster.</h2>
            <p className="mt-4 max-w-xl text-sm leading-7 text-gray-400">
              The manager workflow is built to reduce repeat work and keep launch activity consistent from artist to artist.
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
              <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Open the manager conversation, then decide whether pricing or enterprise fits best.</h2>
              <p className="mt-4 max-w-2xl text-sm leading-7 text-gray-300">
                If your team needs a simple manager workflow, the pricing page is the fastest path. If the roster needs a private portal, custom onboarding, or migration help, enterprise is the next step.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row lg:flex-col">
              <Link to="/pricing" state={{ openInquiry: 'manager' }}>
                <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                  Talk Manager
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </Link>
              <Link to="/pricing" state={{ focusPlan: 'manager' }}>
                <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                  See Pricing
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
