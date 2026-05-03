import { Link } from 'react-router-dom';
import { ArrowRight, Workflow } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { ReleaseCommandCenterMockup } from '../../components/ProductMockups';
import { PublicPageShell } from '../../components/PublicPageShell';
import { useDocumentMeta } from '../../components/useDocumentMeta';
import { getProductSuite } from '../../lib/productSuites';
import { createBreadcrumbSchema } from '../../lib/seo';

const navLinks = [
  { to: '/product-suite', label: 'Product Suite' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/compare', label: 'Compare' },
];

const featurePoints = [
  'Release readiness scoring and launch visibility',
  'Campaign kit export for captions, email, and release-day assets',
  'Approvals, comments, and team activity in one workspace',
  'Fan summary and release links tied to the same operating view',
];

const workflowSteps = [
  'Prepare the release and open one shared command center view.',
  'Review launch readiness, links, splits, and outstanding approvals.',
  'Export campaign materials and keep the team aligned without separate docs.',
];

const releaseLifecycle = [
  {
    stage: '01',
    title: 'Intake',
    body: 'Metadata, artwork, contributors, and timing enter one release workspace instead of scattered forms and docs.',
  },
  {
    stage: '02',
    title: 'Readiness',
    body: 'Checklist coverage, approvals, split visibility, and campaign assets get reviewed before launch day.',
  },
  {
    stage: '03',
    title: 'Launch',
    body: 'Smart links, pre-save, and public release surfaces publish alongside the same operating workflow.',
  },
  {
    stage: '04',
    title: 'Follow-through',
    body: 'Teams monitor fan response, support needs, and post-launch activity without leaving the product.',
  },
];

export default function ReleaseCommandCenterFeature() {
  const suite = getProductSuite('release_operations');

  useDocumentMeta({
    title: 'Release Operations Suite | The Record Base',
    description: 'Run launches from one command center with readiness, approvals, campaign assets, fan capture, and release visibility in one place.',
    canonicalPath: '/features/release-command-center',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Product Suite', path: '/product-suite' },
      { name: 'Release Command Center', path: '/features/release-command-center' },
    ]),
  });

  return (
    <PublicPageShell
      eyebrow={suite?.title || 'Release Operations Suite'}
      title={<>Release Operations Suite gives every launch one clear operating workflow.</>}
      description="Instead of juggling docs, chat threads, and one-off status updates, the Release Operations Suite gives teams one place to check readiness, package campaign outputs, manage approvals, and keep release work moving."
      primaryCta={{ to: '/pricing', label: 'Find The Right Plan', state: { focusPlan: 'label' } }}
      secondaryCta={{ to: '/product-suite', label: 'Back To Product Suite' }}
      tertiaryLink={{ to: '/features/smart-links', label: 'See Smart Links next' }}
      navLinks={navLinks}
      heroAside={<ReleaseCommandCenterMockup />}
    >
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
          {featurePoints.map((point) => (
            <div key={point} className="rounded-3xl border border-white/10 bg-surface p-6 text-sm leading-7 text-gray-300">
              <Workflow className="mb-4 h-5 w-5 text-[#66a8ff]" />
              {point}
            </div>
          ))}
        </div>
      </section>

      <section className="border-y border-white/10 bg-white/[0.02]">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="mb-10 max-w-3xl">
            <p className="suite-kicker">Release lifecycle</p>
            <h2 className="mt-3 font-unbounded text-3xl font-black text-white">How a professional release moves through the suite.</h2>
            <p className="mt-4 suite-prose">
              This is the part prospects need to see. The workflow is not just “upload and wait.” It is intake, readiness, launch, and follow-through in one professional system.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {releaseLifecycle.map((item) => (
              <div key={item.title} className="suite-card p-6">
                <div className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9fc8ff]">{item.stage}</div>
                <h3 className="mt-3 font-unbounded text-xl text-white">{item.title}</h3>
                <p className="mt-3 text-sm leading-7 text-gray-300">{item.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="border-y border-white/10 bg-white/[0.02]">
        <div className="mx-auto grid max-w-7xl gap-6 px-4 py-16 sm:px-6 lg:grid-cols-[0.9fr_1.1fr] lg:px-8">
          <div>
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">How it works</p>
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">A public story built around one strong workflow.</h2>
            <p className="mt-4 text-sm leading-7 text-gray-400">
              This is one of the clearest pages to lead with because it makes the platform feel deeper than basic distribution on first glance.
            </p>
          </div>
          <div className="grid gap-4">
            {workflowSteps.map((step, index) => (
              <div key={step} className="rounded-2xl border border-white/10 bg-surface p-5">
                <div className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9fc8ff]">0{index + 1}</div>
                <p className="mt-3 text-sm leading-7 text-gray-200">{step}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(0,112,243,0.2),rgba(10,10,10,0.96)_60%)] p-8 sm:p-10">
          <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Next in the suite</p>
          <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Pair it with Smart Links and Pre-Save.</h2>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-gray-300">
            The strongest public story is operational control plus public campaign surfaces. That is what makes the suite feel complete.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link to="/features/smart-links">
              <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                Explore Smart Links
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </Link>
            <Link to="/pricing" state={{ focusPlan: 'growth' }}>
              <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                View Growth And Label Plans
              </Button>
            </Link>
          </div>
        </div>
      </section>
    </PublicPageShell>
  );
}
