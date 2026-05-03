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
    body: 'Public campaign surfaces and internal release operations that keep assets, timing, and readiness connected.',
    items: [
      { icon: Workflow, label: 'Release Operations Suite', to: '/features/release-command-center' },
      { icon: Sparkles, label: 'Marketing Suite', to: '/features/smart-links' },
      { icon: CalendarClock, label: 'Pre-Save Campaigns', to: '/features/smart-links' },
    ],
  },
  {
    title: 'Operator Layer',
    body: 'The system for rosters, approvals, branding, catalog scale, and shared visibility across release teams.',
    items: [
      { icon: Users2, label: 'Roster Suite', to: '/features/team-workflow' },
      { icon: ShieldCheck, label: 'Branding Suite', to: '/features/label-branding' },
      { icon: Upload, label: 'Catalog Suite', to: '/features/bulk-upload' },
    ],
  },
  {
    title: 'Trust Layer',
    body: 'The suite surfaces that turn launches into fan capture, support clarity, and stronger operational trust.',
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
    body: 'Release readiness, fan capture, links, campaign copy, and activity all live under the same operating view.',
  },
  {
    title: 'Public marketing surfaces tied to the release',
    body: 'Smart links and pre-save pages are not side projects. They are connected outputs of the same release workflow.',
  },
  {
    title: 'Team-ready from the start',
    body: 'The label, manager, and enterprise paths make branding, staff access, and multi-artist coordination visible on the public site.',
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
    body: 'Dedicated pages for release operations, link marketing, and team workflow so the suite feels concrete.',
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
    description: 'Explore The Record Base product suite for release operations, smart links, pre-save, team workflow, branding, bulk upload, and support visibility.',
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
      description="The Record Base is more than distribution. It is a system for launches, smart public surfaces, team collaboration, branding, and support visibility that work together instead of feeling bolted on."
      primaryCta={{ to: '/pricing', label: 'See Plans' }}
      secondaryCta={{ to: '/features/release-command-center', label: 'Explore Flagship Features' }}
      tertiaryLink={{ to: '/compare', label: 'Compare the product story' }}
      navLinks={navLinks}
      heroAside={<SuitePreviewMockup />}
    >
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mb-10 max-w-3xl">
          <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Suite Directory</p>
          <h2 className="mt-2 font-unbounded text-3xl font-black text-white">A professional suite map for every part of the workflow.</h2>
          <p className="mt-4 text-sm leading-7 text-gray-400">
            Each surface now reads like part of a larger software system. The suite names make the product easier to understand, easier to trust, and easier to compare.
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
          <h2 className="mt-2 font-unbounded text-3xl font-black text-white">The public architecture now matches the real product.</h2>
          <p className="mt-4 text-sm leading-7 text-gray-400">
            Each part of the platform gets its own story, but the suite stays coherent. That makes the product look more complete because it is more complete.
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
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Product visuals that make the suite feel real before anyone signs in.</h2>
            <p className="mt-4 text-sm leading-7 text-gray-400">
              These mockups are meant to behave like reusable website assets, not one-off decorations. They give every major capability a visible surface.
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
              <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Built in phases so the suite gets clearer with each pass.</h2>
              <p className="mt-4 text-sm leading-7 text-gray-300">
                This keeps the work focused on perception and conversion first, then deeper product storytelling and visuals next.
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
