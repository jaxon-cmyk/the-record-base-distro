import { Link } from 'react-router-dom';
import { ArrowRight, Building2, Headphones, Shield, Upload, Users2 } from 'lucide-react';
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

const columns = [
  {
    icon: Users2,
    title: 'Team management',
    body: 'Invite owners, managers, artists, and viewers into a clearer shared workflow.',
  },
  {
    icon: Building2,
    title: 'Label branding',
    body: 'Keep your label identity visible across releases instead of disappearing behind a distributor logo.',
  },
  {
    icon: Upload,
    title: 'Bulk upload',
    body: 'Scale the catalog with less repetitive work once the roster and operations start to grow.',
  },
  {
    icon: Headphones,
    title: 'Fan CRM direction',
    body: 'Turn launch activity into a better audience list and cleaner release-day communication loop.',
  },
];

const roleMatrix = [
  {
    role: 'Owner',
    access: 'Full visibility across releases, branding, approvals, and team administration.',
  },
  {
    role: 'Manager',
    access: 'Release review, launch coordination, collaborator oversight, and day-to-day workflow control.',
  },
  {
    role: 'Artist',
    access: 'Release-level visibility, campaign context, and status without exposing admin controls.',
  },
  {
    role: 'Viewer',
    access: 'Read-only access for stakeholders who need clarity without changing release operations.',
  },
];

const workflowStages = [
  'Assign role access before the release enters production.',
  'Review metadata, assets, and approval checkpoints in one shared workspace.',
  'Launch public surfaces and internal coordination from the same roster system.',
  'Use the same permissions model for post-release support, updates, and future drops.',
];

export default function TeamWorkflowFeature() {
  const suite = getProductSuite('roster');

  useDocumentMeta({
    title: 'Roster Suite | The Record Base',
    description: 'Run team management, branding, bulk upload, and release workflow from one label-ready system.',
    canonicalPath: '/features/team-workflow',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Product Suite', path: '/product-suite' },
      { name: 'Team Workflow', path: '/features/team-workflow' },
    ]),
  });

  return (
    <PublicPageShell
      eyebrow={suite?.title || 'Roster Suite'}
      title={<>Roster Suite makes The Record Base feel like a real operating system for labels.</>}
      description="When the work grows beyond one artist, the product needs shared visibility, branding control, scalable upload flow, and cleaner permissions. The Roster Suite gives the label story a more serious operating layer."
      primaryCta={{ to: '/pricing', label: 'View Label Pricing', state: { focusPlan: 'label' } }}
      secondaryCta={{ to: '/pricing', label: 'Talk Enterprise', state: { openInquiry: 'enterprise' } }}
      tertiaryLink={{ to: '/product-suite', label: 'Return to suite overview' }}
      navLinks={navLinks}
      heroAside={<TeamWorkflowMockup />}
    >
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
          {columns.map((column) => {
            const Icon = column.icon;
            return (
              <div key={column.title} className="rounded-3xl border border-white/10 bg-surface p-6">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0070f3]/15">
                  <Icon className="h-5 w-5 text-[#66a8ff]" />
                </div>
                <h3 className="mt-5 font-unbounded text-xl text-white">{column.title}</h3>
                <p className="mt-3 text-sm leading-7 text-gray-400">{column.body}</p>
              </div>
            );
          })}
        </div>
      </section>

      <section className="border-y border-white/10 bg-white/[0.02]">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-16 sm:px-6 lg:grid-cols-[0.92fr_1.08fr] lg:px-8">
          <div>
            <p className="suite-kicker">Role coverage</p>
            <h2 className="mt-3 font-unbounded text-3xl font-black text-white">Show every role clearly so the product feels enterprise-ready.</h2>
            <p className="mt-4 suite-prose">
              Buyers need to understand exactly how the roster operates. Clear role definitions make the suite feel safer, more organized, and more professional.
            </p>
          </div>
          <div className="grid gap-4">
            {roleMatrix.map((item) => (
              <div key={item.role} className="suite-card p-5">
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

      <section className="border-y border-white/10 bg-white/[0.02]">
        <div className="mx-auto grid max-w-7xl gap-6 px-4 py-16 sm:px-6 lg:grid-cols-[1fr_1fr] lg:px-8">
          <div>
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Why it matters</p>
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">This is the edge that most distributor sites never explain well.</h2>
            <p className="mt-4 text-sm leading-7 text-gray-400">
              Labels and managers do not just need delivery. They need shared operations. Making that visible changes how large the product feels.
            </p>
          </div>
          <div className="grid gap-4">
            {[
              'Rosters get structure without turning into a patchwork stack.',
              'Branding and permissions become part of the same release system.',
              'Support, uploads, and fan operations feel connected instead of hidden.',
            ].map((item) => (
              <div key={item} className="rounded-2xl border border-white/10 bg-surface p-5 text-sm leading-7 text-gray-200">
                <Shield className="mb-3 h-4 w-4 text-[#66a8ff]" />
                {item}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="suite-panel suite-grid-line p-8 sm:p-10">
          <div className="grid gap-8 lg:grid-cols-[0.92fr_1.08fr]">
            <div>
              <p className="suite-kicker">Release workflow</p>
              <h2 className="mt-3 font-unbounded text-3xl font-black text-white">How releases move through the Roster Suite.</h2>
              <p className="mt-4 suite-prose">
                Teams need more than permission labels. They need a visible operating model that explains who works where, when approvals happen, and how launches stay coordinated.
              </p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              {workflowStages.map((item, index) => (
                <div key={item} className="suite-card-soft p-5">
                  <div className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9fc8ff]">0{index + 1}</div>
                  <p className="mt-3 text-sm leading-7 text-gray-200">{item}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(0,112,243,0.2),rgba(10,10,10,0.96)_60%)] p-8 sm:p-10">
          <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Plan alignment</p>
          <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Map the suite to the plans clearly.</h2>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-gray-300">
            Artist and Growth open the campaign layer. Label adds branding and team workflow. Enterprise adds a higher-touch operating model.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link to="/features/label-branding">
              <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                Explore Label Branding
              </Button>
            </Link>
            <Link to="/features/bulk-upload">
              <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                Explore Bulk Upload
              </Button>
            </Link>
            <Link to="/pricing" state={{ focusPlan: 'label' }}>
              <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                View Label Plan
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
