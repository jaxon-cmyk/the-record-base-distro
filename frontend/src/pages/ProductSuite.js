import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarClock,
  Headphones,
  LifeBuoy,
  ShieldCheck,
  Sparkles,
  Upload,
  Users2,
  Workflow,
} from 'lucide-react';
import { Button } from '../components/ui/button';
import { ProductVisualGallery, SuitePreviewMockup } from '../components/ProductMockups';
import { PublicPageShell } from '../components/PublicPageShell';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { productSuites } from '../lib/productSuites';
import { createBreadcrumbSchema } from '../lib/seo';

const navLinks = [
  { to: '/pricing', label: 'Pricing' },
  { to: '/compare', label: 'Compare' },
  { to: '/contact', label: 'Contact' },
];

const suiteGroups = [
  {
    title: 'Launch Layer',
    body: 'The release pages, links, and pre-save tools that help you get music out without making the launch feel scattered.',
    items: [
      { icon: Workflow, label: 'Release Operations Suite', to: '/features/release-command-center' },
      { icon: Sparkles, label: 'Marketing Suite', to: '/features/smart-links' },
      { icon: CalendarClock, label: 'Pre-Save Campaigns', to: '/features/smart-links' },
    ],
  },
  {
    title: 'Operator Layer',
    body: 'The part built for labels and managers who need approvals, branding, catalog tools, and a better view across the roster.',
    items: [
      { icon: Users2, label: 'Roster Suite', to: '/features/team-workflow' },
      { icon: ShieldCheck, label: 'Branding Suite', to: '/features/label-branding' },
      { icon: Upload, label: 'Catalog Suite', to: '/features/bulk-upload' },
    ],
  },
  {
    title: 'Trust Layer',
    body: 'The fan, support, and follow-up pieces that make the product feel dependable after the release is live.',
    items: [
      { icon: Headphones, label: 'Audience Suite', to: '/features/fan-crm' },
      { icon: LifeBuoy, label: 'Support Suite', to: '/features/support-status' },
      { icon: Sparkles, label: 'Suite Pricing Map', to: '/pricing' },
    ],
  },
];

const suiteHighlights = [
  {
    title: 'Command center instead of scattered tabs',
    body: 'You can check the release, the links, the approvals, and the launch notes without bouncing between tools.',
  },
  {
    title: 'Public marketing surfaces tied to the release',
    body: 'Smart links and pre-save pages come out of the same release instead of feeling like extra work you do somewhere else.',
  },
  {
    title: 'Team-ready from the start',
    body: 'Labels and managers can tell right away that the product was built for more than one artist account.',
  },
];

const roadmapPhases = [
  {
    phase: 'Phase 1',
    title: 'Product suite architecture',
    body: 'Hub page, navigation, and public product language that exposes what the platform already does.',
  },
  {
    phase: 'Phase 2',
    title: 'Flagship feature stories',
    body: 'Dedicated pages for release operations, link marketing, and team tools so the product feels real.',
  },
  {
    phase: 'Phase 3',
    title: 'Homepage and pricing alignment',
    body: 'Every major public entry point routes into the suite instead of describing the product as distribution alone.',
  },
];

export default function ProductSuite() {
  useDocumentMeta({
    title: 'Product Suite | The Record Base',
    description: 'Explore The Record Base product suite for release tools, smart links, pre-save, team features, branding, bulk upload, and support visibility.',
    canonicalPath: '/product-suite',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Product Suite', path: '/product-suite' },
    ]),
  });

  return (
    <PublicPageShell
      eyebrow="Product suite"
      title={<>A connected suite for release operations, fan growth, and label workflow.</>}
      description="The Record Base starts with distribution, but it does not stop there. It also gives you the release pages, team tools, branding, and support flow that usually end up split across other apps."
      primaryCta={{ to: '/pricing', label: 'See Plans' }}
      secondaryCta={{ to: '/features/release-command-center', label: 'Explore Flagship Features' }}
      tertiaryLink={{ to: '/compare', label: 'Compare the product story' }}
      navLinks={navLinks}
      heroAside={<SuitePreviewMockup />}
    >
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mb-10 max-w-3xl">
          <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Suite Directory</p>
          <h2 className="mt-2 font-unbounded text-3xl font-black text-white">A simple way to see what the product actually includes.</h2>
          <p className="mt-4 text-sm leading-7 text-gray-400">
            Most people are not looking for software architecture. They just want to know what they get, what it helps with, and whether it fits how they work.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          {productSuites.map((suite) => {
            const Icon = suite.icon;
            return (
              <Link
                key={suite.key}
                to={suite.to}
                className="rounded-3xl border border-white/10 bg-surface p-6 transition-colors hover:border-[#6f59ff]/35 hover:bg-surface-elevated"
              >
                <div className="flex items-start gap-5">
                  <div className="flex h-16 w-16 items-center justify-center rounded-3xl border border-[#6f59ff]/20 bg-[#6f59ff]/10">
                    <Icon className="h-6 w-6 text-[#8f79ff]" />
                  </div>
                  <div>
                    <h3 className="font-unbounded text-2xl text-white">{suite.title}</h3>
                    <p className="mt-3 max-w-xl text-base leading-8 text-gray-400">{suite.body}</p>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mb-10 max-w-3xl">
          <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Suite map</p>
          <h2 className="mt-2 font-unbounded text-3xl font-black text-white">The site now matches the product better.</h2>
          <p className="mt-4 text-sm leading-7 text-gray-400">
            Each part has its own page, but the bigger point is simple: this is not just an upload form with a pricing table around it.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          {suiteGroups.map((group) => (
            <div key={group.title} className="suite-card p-6">
              <h3 className="font-unbounded text-2xl text-white">{group.title}</h3>
              <p className="mt-3 text-sm leading-7 text-gray-400">{group.body}</p>
              <div className="mt-6 space-y-3">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.label}
                      to={item.to}
                      className="flex items-center justify-between rounded-2xl border border-white/10 bg-surface-elevated px-4 py-3 text-sm text-gray-200 transition-colors hover:border-[#0070f3]/40 hover:bg-white/[0.04] hover:text-white"
                    >
                      <span className="flex items-center gap-3">
                        <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#0070f3]/15">
                          <Icon className="h-4 w-4 text-[#66a8ff]" />
                        </span>
                        {item.label}
                      </span>
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="border-y border-white/10 bg-white/[0.02]">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="mb-10 max-w-3xl">
          <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Visual system</p>
          <h2 className="mt-2 font-unbounded text-3xl font-black text-white">A look at the product before anyone signs in.</h2>
          <p className="mt-4 text-sm leading-7 text-gray-400">
            These visuals are here to show the product more clearly, not just decorate the page.
          </p>
          </div>

          <ProductVisualGallery />
        </div>
      </section>

      <section className="border-y border-white/10 bg-white/[0.02]">
        <div className="mx-auto grid max-w-7xl gap-6 px-4 py-16 sm:px-6 lg:grid-cols-3 lg:px-8">
          {suiteHighlights.map((item) => (
            <div key={item.title} className="rounded-3xl border border-white/10 bg-surface p-6">
              <p className="text-sm uppercase tracking-[0.22em] text-[#66a8ff]">Why it matters</p>
              <h3 className="mt-3 font-unbounded text-xl text-white">{item.title}</h3>
              <p className="mt-3 text-sm leading-7 text-gray-400">{item.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(0,112,243,0.18),rgba(10,10,10,0.96)_58%)] p-8 sm:p-10">
          <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
            <div>
              <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Rollout phases</p>
              <h2 className="mt-2 font-unbounded text-3xl font-black text-white">The product story gets better when it stays grounded.</h2>
              <p className="mt-4 text-sm leading-7 text-gray-300">
                The goal is not to sound bigger than the product. The goal is to explain the product in a way people understand faster.
              </p>
            </div>
            <div className="grid gap-4">
              {roadmapPhases.map((item) => (
                <div key={item.phase} className="rounded-2xl border border-white/10 bg-black/20 p-5">
                  <div className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9fc8ff]">{item.phase}</div>
                  <h3 className="mt-2 font-unbounded text-xl text-white">{item.title}</h3>
                  <p className="mt-3 text-sm leading-7 text-gray-300">{item.body}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link to="/features/release-command-center">
              <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                Start with Release Command Center
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </Link>
            <Link to="/features/fan-crm">
              <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                Explore Fan CRM
              </Button>
            </Link>
            <Link to="/pricing">
              <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                Match Features To Plans
              </Button>
            </Link>
          </div>
        </div>
      </section>
    </PublicPageShell>
  );
}
