import { Link } from 'react-router-dom';
import { ArrowRight, Check, Shield, Workflow } from 'lucide-react';
import { Button } from '../components/ui/button';
import { PublicPageShell } from '../components/PublicPageShell';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { createBreadcrumbSchema } from '../lib/seo';

export default function TuneCoreAlternative() {
  useDocumentMeta({
    title: 'TuneCore Alternative | The Record Base',
    description: 'Looking for a TuneCore alternative? The Record Base gives artists, labels, and teams a stronger release workflow, clearer public launch surfaces, and a better label path.',
    canonicalPath: '/tunecore-alternative',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'TuneCore Alternative', path: '/tunecore-alternative' },
    ]),
  });

  return (
    <PublicPageShell
      eyebrow="TuneCore alternative"
      title={<>Distribution for teams that need a cleaner release system.</>}
      description="The Record Base is a strong TuneCore alternative when your workflow needs more than straightforward delivery. It is designed for artists, labels, and teams who want clearer launch operations and stronger public release surfaces."
      primaryCta={{ to: '/pricing', label: 'See Pricing' }}
      secondaryCta={{ to: '/compare', label: 'Compare Options' }}
      tertiaryLink={{ to: '/book-demo', label: 'Book a migration conversation' }}
      navLinks={[
        { to: '/why-switch', label: 'Why Switch' },
        { to: '/pricing', label: 'Pricing' },
        { to: '/book-demo', label: 'Enterprise Demo' },
      ]}
      heroAside={(
        <div className="rounded-3xl border border-white/10 bg-surface p-6">
          <p className="text-[11px] uppercase tracking-[0.2em] text-[#66a8ff]">Why it fits</p>
          <div className="mt-4 space-y-3">
            {[
              '450+ supported platforms',
              'Smart links and public artist pages',
              'Label and enterprise paths when the workload grows',
            ].map((item) => (
              <div key={item} className="rounded-2xl border border-white/10 bg-surface-elevated px-4 py-4 text-sm text-gray-200">
                <Check className="mr-2 inline h-4 w-4 text-[#66a8ff]" />
                {item}
              </div>
            ))}
          </div>
        </div>
      )}
    >
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid gap-5 md:grid-cols-3">
          {[
            {
              title: 'Release workflow',
              body: 'The release process stays more visible from prep through launch instead of ending at delivery.',
              icon: Workflow,
            },
            {
              title: 'Rights-friendly setup',
              body: 'Your rights stay with you while the platform handles the operational side of distribution.',
              icon: Shield,
            },
            {
              title: 'Better upgrade path',
              body: 'The stack grows from artist to label to enterprise without forcing a total tool reset.',
              icon: ArrowRight,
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

      <section className="border-t border-white/10 py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="rounded-3xl border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(0,112,243,0.2),rgba(10,10,10,0.96)_62%)] p-8">
            <h2 className="font-unbounded text-3xl text-white">A better fit when the release needs more structure.</h2>
            <p className="mt-4 max-w-3xl text-sm leading-7 text-gray-300">
              TuneCore-style delivery may still cover the basics. The Record Base becomes more useful when your team also wants better public pages, clearer workflow, label branding, and a more natural migration path into bigger operations.
            </p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <Link to="/pricing">
                <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">View Pricing</Button>
              </Link>
              <Link to="/why-switch">
                <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                  See Why Teams Switch
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </PublicPageShell>
  );
}
