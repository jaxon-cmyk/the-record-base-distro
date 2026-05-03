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
