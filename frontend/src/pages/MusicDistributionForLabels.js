import { Link } from 'react-router-dom';
import { ArrowRight, Check, ShieldCheck, Users2, Workflow } from 'lucide-react';
import { Button } from '../components/ui/button';
import { PublicPageShell } from '../components/PublicPageShell';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { createBreadcrumbSchema } from '../lib/seo';
import { publicTestimonials } from '../lib/publicProof';

export default function MusicDistributionForLabels() {
  useDocumentMeta({
    title: 'Music Distribution for Labels | The Record Base',
    description: 'Music distribution for labels that need branding, splits, team permissions, launch workflow, and a clearer roster operating system.',
    canonicalPath: '/music-distribution-for-labels',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Music Distribution for Labels', path: '/music-distribution-for-labels' },
    ]),
  });

  return (
    <PublicPageShell
      eyebrow="Music distribution for labels"
      title={<>Run releases like a roster, not a pile of separate uploads.</>}
      description="The Record Base is built for labels that need wide distribution plus branding, approvals, splits, team access, and a cleaner release workflow across multiple artists."
      primaryCta={{ to: '/pricing', label: 'View Label Pricing' }}
      secondaryCta={{ to: '/book-demo', label: 'Book a Demo' }}
      tertiaryLink={{ to: '/labels', label: 'Explore the label solution' }}
      navLinks={[
        { to: '/labels', label: 'For Labels' },
        { to: '/pricing', label: 'Pricing' },
        { to: '/compare', label: 'Compare' },
      ]}
      heroAside={(
        <div className="rounded-3xl border border-white/10 bg-surface p-6">
          <p className="text-[11px] uppercase tracking-[0.2em] text-[#66a8ff]">Label proof</p>
          <p className="mt-4 text-lg leading-8 text-white">&ldquo;{publicTestimonials[1].quote}&rdquo;</p>
          <p className="mt-4 text-xs uppercase tracking-[0.18em] text-gray-500">
            {publicTestimonials[1].name} • {publicTestimonials[1].company}
          </p>
        </div>
      )}
    >
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid gap-5 md:grid-cols-3">
          {[
            {
              title: 'Brand the roster',
              body: 'Keep your label name, rights lines, and public presentation in front instead of a generic distributor identity.',
              icon: ShieldCheck,
            },
            {
              title: 'Share the workflow',
              body: 'Give staff, managers, and artists the same release visibility instead of bouncing status updates across apps.',
              icon: Users2,
            },
            {
              title: 'Launch with structure',
              body: 'Use one operating flow for release prep, public launch pages, approvals, and release-day coordination.',
              icon: Workflow,
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="rounded-3xl border border-white/10 bg-surface p-6">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0070f3]/15">
                  <Icon className="h-5 w-5 text-[#66a8ff]" />
                </div>
                <h2 className="mt-5 font-unbounded text-2xl text-white">{item.title}</h2>
                <p className="mt-3 text-sm leading-7 text-gray-400">{item.body}</p>
              </div>
            );
          })}
        </div>
      </section>

      <section className="border-y border-white/10 bg-white/[0.02]">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-16 sm:px-6 lg:grid-cols-[0.95fr_1.05fr] lg:px-8">
          <div>
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">What labels need</p>
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Distribution is table stakes. Operating the roster is the harder part.</h2>
            <div className="mt-6 space-y-3">
              {[
                'Custom label branding and rights lines',
                'Royalty split tools and centralized catalog visibility',
                'A more natural path into migration and enterprise support',
              ].map((point) => (
                <div key={point} className="rounded-2xl border border-white/10 bg-surface px-4 py-4 text-sm text-gray-200">
                  <Check className="mr-2 inline h-4 w-4 text-[#66a8ff]" />
                  {point}
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-3xl border border-white/10 bg-surface p-6">
            <p className="text-[11px] uppercase tracking-[0.2em] text-[#66a8ff]">Best next step</p>
            <h3 className="mt-4 font-unbounded text-3xl text-white">Go straight to Label pricing if you already know the roster needs structure.</h3>
            <p className="mt-4 text-sm leading-7 text-gray-400">
              The Label plan includes branding, splits, staff access, shared release workflow, and API access. White-label portals, migration help, and the QC Queue are available later through the Enterprise add-on.
            </p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <Link to="/pricing">
                <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                  View Pricing
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </Link>
              <Link to="/book-demo">
                <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                  Book Demo
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </PublicPageShell>
  );
}
