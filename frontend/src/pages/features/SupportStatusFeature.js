import { Link } from 'react-router-dom';
import { ArrowRight, BellRing, Building2, CheckCircle2, LifeBuoy, TimerReset } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { PublicPageShell } from '../../components/PublicPageShell';
import { SupportStatusMockup } from '../../components/ProductMockups';
import { useDocumentMeta } from '../../components/useDocumentMeta';
import { getProductSuite } from '../../lib/productSuites';
import { createBreadcrumbSchema } from '../../lib/seo';

const navLinks = [
  { to: '/product-suite', label: 'Product Suite' },
  { to: '/support', label: 'Support' },
  { to: '/status', label: 'Status' },
];

const cards = [
  {
    icon: LifeBuoy,
    title: 'Visible support paths',
    body: 'A stronger public support story makes the platform feel more mature before the first issue ever happens.',
  },
  {
    icon: CheckCircle2,
    title: 'Public status visibility',
    body: 'Operational transparency adds trust, especially for labels and teams evaluating a higher-stakes workflow.',
  },
  {
    icon: TimerReset,
    title: 'Launch-day confidence',
    body: 'Support and status matter most when a release is live and teams need clarity quickly.',
  },
  {
    icon: Building2,
    title: 'Enterprise routing',
    body: 'Larger operators expect clear escalation and service health, not generic contact forms.',
  },
];

const supportRoles = [
  {
    role: 'Artist',
    access: 'Gets a clear help path and better confidence during live release moments when anxiety is highest.',
  },
  {
    role: 'Manager',
    access: 'Can monitor support routes and service health without chasing scattered updates across channels.',
  },
  {
    role: 'Label',
    access: 'Sees a more mature operating model that supports multiple launches and roster needs at once.',
  },
  {
    role: 'Enterprise',
    access: 'Evaluates escalation readiness, visibility, and trust signals expected from a serious platform partner.',
  },
];

const supportFlow = [
  {
    stage: '01',
    title: 'Launch stays visible',
    body: 'Teams can see whether the release is healthy, active, and on track without guessing what is happening behind the scenes.',
  },
  {
    stage: '02',
    title: 'Issues route clearly',
    body: 'Support entry points feel intentional, which lowers panic and keeps teams from improvising on release day.',
  },
  {
    stage: '03',
    title: 'Status remains public',
    body: 'Operational health is visible in a way that makes the rest of the suite feel safer to adopt.',
  },
  {
    stage: '04',
    title: 'Trust compounds over time',
    body: 'Every well-handled release reinforces that the platform is dependable, not only feature-rich.',
  },
];

export default function SupportStatusFeature() {
  const suite = getProductSuite('support');

  useDocumentMeta({
    title: 'Support Suite | The Record Base',
    description: 'Build trust with visible support paths, public status visibility, and clearer service communication for artists, labels, and enterprise teams.',
    canonicalPath: '/features/support-status',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Product Suite', path: '/product-suite' },
      { name: 'Support & Status', path: '/features/support-status' },
    ]),
  });

  return (
    <PublicPageShell
      eyebrow={suite?.title || 'Support Suite'}
      title={<>Support Suite makes the platform feel dependable, not just feature-rich.</>}
      description="A serious product does not only show what it can do on a good day. The Support Suite shows how teams get help, how service health stays visible, and how release operations stay accountable when something matters."
      primaryCta={{ to: '/support', label: 'Visit Support' }}
      secondaryCta={{ to: '/status', label: 'View Status' }}
      tertiaryLink={{ to: '/product-suite', label: 'Return to product suite' }}
      navLinks={navLinks}
      heroAside={<SupportStatusMockup />}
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
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Trust is part of the product architecture.</h2>
            <p className="mt-4 text-sm leading-7 text-gray-400">
              When support and status are presented clearly, the rest of the suite feels safer to adopt for serious launches and larger teams.
            </p>
          </div>
          <div className="grid gap-4">
            {[
              'Operational clarity lowers anxiety for artists and labels during live releases.',
              'Visible status and support routes raise confidence without adding net-new product.',
              'This page strengthens comparisons because it shows maturity, not just features.',
            ].map((item) => (
              <div key={item} className="rounded-2xl border border-white/10 bg-surface p-5 text-sm leading-7 text-gray-200">
                <BellRing className="mb-3 h-4 w-4 text-[#66a8ff]" />
                {item}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mb-10 max-w-3xl">
          <p className="suite-kicker">Support workflow</p>
          <h2 className="mt-3 font-unbounded text-3xl font-black text-white">How trust shows up around a live release.</h2>
          <p className="mt-4 suite-prose">
            Support is not a footer link. It is part of the release experience, especially when the platform is serving labels, managers, and higher-stakes launches.
          </p>
        </div>

        <div className="suite-matrix">
          {supportFlow.map((item) => (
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
            <h2 className="mt-3 font-unbounded text-3xl font-black text-white">Show the support path for every customer type.</h2>
            <p className="mt-4 suite-prose">
              Trust becomes easier to believe when the page explains who this layer is for and why that support story matters to each role.
            </p>
          </div>
          <div className="grid gap-4">
            {supportRoles.map((item) => (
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
          <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Complete the suite</p>
          <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Phase 2 gives the product more depth and more proof.</h2>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-gray-300">
            With support and status now visible alongside release operations, public campaign tools, team workflow, and fan capture, the site reads like a full product suite.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link to="/product-suite">
              <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                Back To Product Suite
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </Link>
            <Link to="/pricing">
              <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                Revisit Pricing
              </Button>
            </Link>
          </div>
        </div>
      </section>
    </PublicPageShell>
  );
}
