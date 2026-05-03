import { Link } from 'react-router-dom';
import { ArrowRight, CopyPlus, Database, FileStack, Upload, Workflow } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { TeamWorkflowMockup } from '../../components/ProductMockups';
import { PublicPageShell } from '../../components/PublicPageShell';
import { useDocumentMeta } from '../../components/useDocumentMeta';
import { getProductSuite } from '../../lib/productSuites';
import { createBreadcrumbSchema } from '../../lib/seo';

const navLinks = [
  { to: '/product-suite', label: 'Product Suite' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/contact', label: 'Contact' },
];

const cards = [
  {
    icon: Upload,
    title: 'Scale catalog operations',
    body: 'Bulk Upload reduces repetitive work when releases start arriving at a roster or enterprise pace.',
  },
  {
    icon: Database,
    title: 'Keep metadata organized',
    body: 'Move larger release sets through one system instead of managing uploads as disconnected one-offs.',
  },
  {
    icon: CopyPlus,
    title: 'Reuse workflow patterns',
    body: 'The more releases you manage, the more valuable repeatable structure becomes.',
  },
  {
    icon: Workflow,
    title: 'Pair scale with visibility',
    body: 'Operational speed matters most when it still feeds the same command center, branding, and support stack.',
  },
];

const catalogFlow = [
  {
    stage: '01',
    title: 'Collect release batches',
    body: 'Teams bring multiple projects into one workflow instead of treating every upload like an isolated manual task.',
  },
  {
    stage: '02',
    title: 'Standardize metadata and structure',
    body: 'Catalog operations benefit from repeatable naming, packaging, and release patterns that reduce mistakes at scale.',
  },
  {
    stage: '03',
    title: 'Push into shared release operations',
    body: 'Volume should still feed approvals, branding, support, and launch visibility rather than bypassing the rest of the suite.',
  },
  {
    stage: '04',
    title: 'Keep roster growth manageable',
    body: 'As more artists and releases enter the system, the product remains understandable for managers and labels.',
  },
];

const catalogRoles = [
  {
    role: 'Operations Lead',
    access: 'Moves larger batches into the system with repeatable structure and fewer manual upload loops.',
  },
  {
    role: 'Label Manager',
    access: 'Keeps multiple artists organized while still connecting catalog scale to readiness and launch visibility.',
  },
  {
    role: 'Artist Team',
    access: 'Sees a cleaner release path without needing to manage every operational detail personally.',
  },
  {
    role: 'Enterprise Partner',
    access: 'Gets clearer evidence that the product can handle volume without looking improvised.',
  },
];

export default function BulkUploadFeature() {
  const suite = getProductSuite('catalog');

  useDocumentMeta({
    title: 'Catalog Suite | The Record Base',
    description: 'Scale catalog operations with bulk upload, reusable release structure, and a workflow built for larger rosters.',
    canonicalPath: '/features/bulk-upload',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Product Suite', path: '/product-suite' },
      { name: 'Bulk Upload', path: '/features/bulk-upload' },
    ]),
  });

  return (
    <PublicPageShell
      eyebrow={suite?.title || 'Catalog Suite'}
      title={<>Catalog Suite helps larger rosters move faster without making the product feel messy.</>}
      description="As more releases enter the system, speed and structure need to grow together. The Catalog Suite turns scale into a stronger product story instead of a backend-only capability."
      primaryCta={{ to: '/pricing', label: 'See Label And Enterprise', state: { focusPlan: 'label' } }}
      secondaryCta={{ to: '/product-suite', label: 'Back To Product Suite' }}
      tertiaryLink={{ to: '/features/fan-crm', label: 'See Fan CRM next' }}
      navLinks={navLinks}
      heroAside={<TeamWorkflowMockup />}
    >
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
          {cards.map((card) => {
            const Icon = card.icon;
            return (
              <div key={card.title} className="rounded-3xl border border-white/10 bg-surface p-6">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0070f3]/15">
                  <Icon className="h-5 w-5 text-[#66a8ff]" />
                </div>
                <h3 className="mt-5 font-unbounded text-xl text-white">{card.title}</h3>
                <p className="mt-3 text-sm leading-7 text-gray-400">{card.body}</p>
              </div>
            );
          })}
        </div>
      </section>

      <section className="border-y border-white/10 bg-white/[0.02]">
        <div className="mx-auto grid max-w-7xl gap-6 px-4 py-16 sm:px-6 lg:grid-cols-[1fr_1fr] lg:px-8">
          <div>
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Why it matters</p>
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Scale belongs in the public story too.</h2>
            <p className="mt-4 text-sm leading-7 text-gray-400">
              If bigger teams can feel catalog scale on the site, the product reads as more serious before they ever book a call.
            </p>
          </div>
          <div className="grid gap-4">
            {[
              'Enterprise and label buyers want evidence that the workflow can handle volume.',
              'Bulk Upload pairs naturally with branding, permissions, and release oversight.',
              'Showing scale publicly makes the suite feel more complete and less hobby-tier.',
            ].map((item) => (
              <div key={item} className="rounded-2xl border border-white/10 bg-surface p-5 text-sm leading-7 text-gray-200">
                <FileStack className="mb-3 h-4 w-4 text-[#66a8ff]" />
                {item}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mb-10 max-w-3xl">
          <p className="suite-kicker">Catalog workflow</p>
          <h2 className="mt-3 font-unbounded text-3xl font-black text-white">How large release volume still moves through one professional system.</h2>
          <p className="mt-4 suite-prose">
            Catalog scale should not look like a hidden backend utility. This page now shows how bigger release operations still connect to the same suite architecture.
          </p>
        </div>

        <div className="suite-matrix">
          {catalogFlow.map((item) => (
            <div key={item.title} className="suite-card p-6">
              <div className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9fc8ff]">{item.stage}</div>
              <h3 className="mt-3 font-unbounded text-xl text-white">{item.title}</h3>
              <p className="mt-3 text-sm leading-7 text-gray-300">{item.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="border-y border-white/10 bg-white/[0.02]">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-16 sm:px-6 lg:grid-cols-[0.92fr_1.08fr] lg:px-8">
          <div>
            <p className="suite-kicker">Role coverage</p>
            <h2 className="mt-3 font-unbounded text-3xl font-black text-white">Show who owns scale as the roster grows.</h2>
            <p className="mt-4 suite-prose">
              Catalog capability feels more believable when the page explains who uses it and how it supports the larger release operation.
            </p>
          </div>
          <div className="grid gap-4">
            {catalogRoles.map((item) => (
              <div key={item.role} className="suite-card-soft p-5">
                <div className="flex items-center justify-between gap-4">
                  <h3 className="font-unbounded text-xl text-white">{item.role}</h3>
                  <span className="rounded-full border border-[#0070f3]/20 bg-[#0070f3]/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-[#9fc8ff]">
                    Role
                  </span>
                </div>
                <p className="mt-3 text-sm leading-7 text-gray-300">{item.access}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(0,112,243,0.2),rgba(10,10,10,0.96)_60%)] p-8 sm:p-10">
          <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Next in the suite</p>
          <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Turn operational scale into audience value with Fan CRM.</h2>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-gray-300">
            Once the catalog moves faster, the next visible story is how those launches translate into fan capture and release-day communication.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link to="/features/fan-crm">
              <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                Explore Fan CRM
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
      </section>
    </PublicPageShell>
  );
}
