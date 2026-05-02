import { Link } from 'react-router-dom';
import { ArrowRight, Check, ClipboardList, Layers3, ShieldCheck, SplitSquareHorizontal, Users2 } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { useDocumentMeta } from '../../components/useDocumentMeta';
import { PublicPageShell } from '../../components/PublicPageShell';
import { createBreadcrumbSchema } from '../../lib/seo';

const features = [
  {
    icon: Users2,
    title: 'Roster management',
    body: 'Keep artists, releases, and role access organized around the same operating view.',
  },
  {
    icon: Layers3,
    title: 'Branding control',
    body: 'Put your label name and identity in front of the catalog instead of a generic distributor look.',
  },
  {
    icon: SplitSquareHorizontal,
    title: 'Split tools',
    body: 'Handle royalty splits with a workflow built for label releases and partner collaborations.',
  },
  {
    icon: ClipboardList,
    title: 'Team collaboration',
    body: 'Give staff and artists the right level of access without stitching together separate systems.',
  },
];

const steps = [
  'Map the roster and decide who needs access to each release.',
  'Set your branding and split preferences before launch.',
  'Use the pricing page to confirm the Label plan or talk through enterprise needs.',
  'Scale the same workflow across more artists without rebuilding the stack.',
];

const navLinks = [
  { to: '/pricing', label: 'Pricing' },
  { to: '/compare', label: 'Compare' },
  { to: '/contact', label: 'Contact' },
];

export default function LabelSolutions() {
  useDocumentMeta({
    title: 'Label Release Workflow | The Record Base',
    description: 'Run a label with roster management, branding, split tools, and team collaboration built into one public-facing workflow.',
    canonicalPath: '/labels',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Labels', path: '/labels' },
    ]),
  });

  return (
    <PublicPageShell
      eyebrow="For labels and agencies"
      title={<>Keep the roster, brand, and release workflow in one place.</>}
      description="The label path is built for teams that need more than uploads. It centers on shared visibility, brand presentation, and the tools that make multi-artist operations easier to run."
      primaryCta={{ to: '/pricing', label: 'View Label Pricing', state: { focusPlan: 'label' } }}
      secondaryCta={{ to: '/pricing', label: 'Talk Enterprise', state: { openInquiry: 'enterprise' } }}
      tertiaryLink={{ to: '/contact', label: 'Contact the team' }}
      navLinks={navLinks}
      heroAside={(
        <div className="rounded-3xl border border-white/10 bg-surface p-6 shadow-[0_20px_80px_rgba(0,0,0,0.35)]">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15">
              <ShieldCheck className="h-6 w-6 text-emerald-300" />
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-[0.2em] text-emerald-300">Label operations</p>
              <h2 className="font-unbounded text-xl text-white">Built for roster teams</h2>
            </div>
          </div>

          <div className="mt-6 space-y-3">
            {[
              'Shared release visibility for staff and artists.',
              'Custom branding that keeps the label front and center.',
              'Fewer handoffs across email, docs, and chat threads.',
            ].map((point) => (
              <div key={point} className="flex items-start gap-3 rounded-2xl border border-white/10 bg-surface-elevated px-4 py-3 text-sm text-gray-200">
                <Check className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-300" />
                <span>{point}</span>
              </div>
            ))}
          </div>

          <div className="mt-6 rounded-2xl border border-white/10 bg-black/20 p-4">
            <p className="text-[11px] uppercase tracking-[0.18em] text-gray-500">Good fit for</p>
            <p className="mt-2 text-sm leading-6 text-gray-200">
              Labels, boutique distributors, and agencies that want a cleaner path for roster management and release oversight.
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
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">How labels move</p>
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">A workflow that scales with the roster.</h2>
            <p className="mt-4 max-w-xl text-sm leading-7 text-gray-400">
              Keep the label in control without creating extra coordination overhead for every artist.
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
              <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Open the label plan, then decide whether enterprise support fits.</h2>
              <p className="mt-4 max-w-2xl text-sm leading-7 text-gray-300">
                If you want the team workflow without the white-label layer, the label plan is the cleanest entry point. If you need migration, onboarding, or a private portal, enterprise is ready too.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row lg:flex-col">
              <Link to="/pricing" state={{ focusPlan: 'label' }}>
                <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                  View Label Pricing
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </Link>
              <Link to="/pricing" state={{ openInquiry: 'enterprise' }}>
                <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                  Talk Enterprise
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </PublicPageShell>
  );
}
