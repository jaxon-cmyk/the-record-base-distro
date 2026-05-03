import { Link } from 'react-router-dom';
import { ArrowRight, BadgeCheck, Building2, Layers3, Shield, Tag } from 'lucide-react';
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
    icon: Building2,
    title: 'Put the label front and center',
    body: 'Replace a generic distributor feel with your label identity across releases and public presentation.',
  },
  {
    icon: Tag,
    title: 'Control P-line and C-line presentation',
    body: 'Make branding part of the workflow instead of an afterthought handled manually at the end.',
  },
  {
    icon: Layers3,
    title: 'Keep branding tied to roster operations',
    body: 'The public look works better when it comes from the same system managing releases and staff roles.',
  },
  {
    icon: Shield,
    title: 'Look more established immediately',
    body: 'Branding is one of the fastest ways to increase trust without building entirely new product.',
  },
];

export default function LabelBrandingFeature() {
  const suite = getProductSuite('branding');

  useDocumentMeta({
    title: 'Branding Suite | The Record Base',
    description: 'Keep your label visible with branded release presentation, custom metadata identity, and a workflow built for roster operators.',
    canonicalPath: '/features/label-branding',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Product Suite', path: '/product-suite' },
      { name: 'Label Branding', path: '/features/label-branding' },
    ]),
  });

  return (
    <PublicPageShell
      eyebrow={suite?.title || 'Branding Suite'}
      title={<>Branding Suite makes the product feel like it belongs to the roster, not just the distributor.</>}
      description="Branding should not stop at a logo. The Branding Suite carries identity through release presentation, label naming, and the way the roster appears publicly across launch surfaces."
      primaryCta={{ to: '/pricing', label: 'View Label Pricing', state: { focusPlan: 'label' } }}
      secondaryCta={{ to: '/product-suite', label: 'Back To Product Suite' }}
      tertiaryLink={{ to: '/features/bulk-upload', label: 'See Bulk Upload next' }}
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
          <div className="rounded-3xl border border-white/10 bg-surface p-6">
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Perception shift</p>
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Branding changes how complete the platform looks.</h2>
            <p className="mt-4 text-sm leading-7 text-gray-400">
              A public product that clearly supports label identity feels more premium, more roster-ready, and more credible to artists evaluating the stack.
            </p>
          </div>
          <div className="grid gap-4">
            {[
              'Artists see the label identity reinforced across the release workflow.',
              'Managers and owners get a public-facing system that reflects the roster structure.',
              'The site can sell branding as a feature page instead of burying it inside pricing copy.',
            ].map((item) => (
              <div key={item} className="rounded-2xl border border-white/10 bg-surface p-5 text-sm leading-7 text-gray-200">
                <BadgeCheck className="mb-3 h-4 w-4 text-[#66a8ff]" />
                {item}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(0,112,243,0.2),rgba(10,10,10,0.96)_60%)] p-8 sm:p-10">
          <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Next in the suite</p>
          <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Scale the roster with Bulk Upload.</h2>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-gray-300">
            Once branding and team structure are visible, the next clear story is operational scale across larger catalogs.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link to="/features/bulk-upload">
              <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                Explore Bulk Upload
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
