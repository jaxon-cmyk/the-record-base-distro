import { Link } from 'react-router-dom';
import { ArrowRight, Quote, Sparkles } from 'lucide-react';
import { Button } from '../components/ui/button';
import { PublicPageShell } from '../components/PublicPageShell';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { createBreadcrumbSchema } from '../lib/seo';
import { publicTestimonials, trustStats } from '../lib/publicProof';

const studies = [
  {
    name: 'Jaxon West',
    type: 'Independent artist',
    challenge: 'Needed a distributor that felt more complete than a plain upload tool.',
    solution: 'Used The Record Base for release workflow, smart links, and a cleaner artist-facing launch path.',
    result: 'Found a platform that feels like a stronger home base for releases and fan touchpoints.',
  },
  {
    name: 'Holy House Records',
    type: 'Small label',
    challenge: 'Needed help keeping multiple releases organized without building a patchwork stack.',
    solution: 'Used The Record Base as the shared release system for label launches and day-to-day catalog movement.',
    result: 'The team now has one place to support releases across the roster.',
  },
  {
    name: 'Mennenga Records',
    type: 'Enterprise team',
    challenge: 'Wanted to move off DistroKid, reduce cost, and avoid a messy migration process.',
    solution: 'Worked with The Record Base on release transfer and a more deliberate operating setup.',
    result: 'Migrated releases, saved money, and landed in a system built for a more serious roster workflow.',
  },
];

const navLinks = [
  { to: '/pricing', label: 'Pricing' },
  { to: '/book-demo', label: 'Enterprise Demo' },
  { to: '/why-switch', label: 'Why Switch' },
];

export default function CaseStudies() {
  useDocumentMeta({
    title: 'Case Studies | The Record Base',
    description: 'See how artists, labels, and enterprise teams use The Record Base for release workflow, migration help, and cleaner distribution operations.',
    canonicalPath: '/case-studies',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Case Studies', path: '/case-studies' },
    ]),
  });

  return (
    <PublicPageShell
      eyebrow="Case studies"
      title={<>Real teams using The Record Base in the wild.</>}
      description="These stories make the product feel concrete: an artist who wants the strongest distributor experience, a label running active releases, and an enterprise team that needed migration support."
      primaryCta={{ to: '/book-demo', label: 'Book Enterprise Demo' }}
      secondaryCta={{ to: '/pricing', label: 'See Pricing' }}
      tertiaryLink={{ to: '/how-distribution-works', label: 'See how distribution works' }}
      navLinks={navLinks}
      heroAside={(
        <div className="rounded-3xl border border-white/10 bg-surface p-6 shadow-[0_20px_80px_rgba(0,0,0,0.35)]">
          <p className="text-[11px] uppercase tracking-[0.2em] text-[#66a8ff]">Proof points</p>
          <div className="mt-5 grid grid-cols-2 gap-3">
            {trustStats.map((item) => (
              <div key={item.label} className="rounded-2xl border border-white/10 bg-surface-elevated px-4 py-5">
                <div className="font-unbounded text-2xl text-white">{item.value}</div>
                <div className="mt-1 text-xs uppercase tracking-[0.18em] text-gray-500">{item.label}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    >
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid gap-6 lg:grid-cols-3">
          {studies.map((study, index) => (
            <article key={study.name} className="rounded-3xl border border-white/10 bg-surface p-6">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs uppercase tracking-[0.22em] text-[#66a8ff]">{study.type}</p>
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-[#0070f3]/15">
                  <Quote className="h-4 w-4 text-[#66a8ff]" />
                </span>
              </div>
              <h2 className="mt-4 font-unbounded text-2xl text-white">{study.name}</h2>
              <div className="mt-5 space-y-4 text-sm leading-7 text-gray-300">
                <div className="rounded-2xl border border-white/10 bg-surface-elevated p-4">
                  <p className="text-[11px] uppercase tracking-[0.18em] text-gray-500">Challenge</p>
                  <p className="mt-2">{study.challenge}</p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-surface-elevated p-4">
                  <p className="text-[11px] uppercase tracking-[0.18em] text-gray-500">What changed</p>
                  <p className="mt-2">{study.solution}</p>
                </div>
                <div className="rounded-2xl border border-[#0070f3]/20 bg-[#0070f3]/10 p-4">
                  <p className="text-[11px] uppercase tracking-[0.18em] text-[#9fc8ff]">Result</p>
                  <p className="mt-2 text-white">{study.result}</p>
                </div>
              </div>
              <div className="mt-6 rounded-2xl border border-white/10 bg-black/20 p-4">
                <p className="text-[11px] uppercase tracking-[0.18em] text-gray-500">Direct quote</p>
                <p className="mt-3 text-base leading-7 text-white">&ldquo;{publicTestimonials[index].quote}&rdquo;</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="border-y border-white/10 bg-white/[0.02]">
        <div className="mx-auto grid max-w-7xl gap-6 px-4 py-16 sm:px-6 lg:grid-cols-3 lg:px-8">
          {publicTestimonials.map((item) => (
            <div key={item.name} className="rounded-3xl border border-white/10 bg-surface p-6">
              <Sparkles className="h-5 w-5 text-[#66a8ff]" />
              <p className="mt-4 text-lg leading-8 text-white">&ldquo;{item.quote}&rdquo;</p>
              <div className="mt-5 text-sm text-gray-400">
                <div className="font-semibold text-white">{item.name}</div>
                <div>{item.company}</div>
                <div className="mt-2 text-[#9fc8ff]">{item.highlight}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(0,112,243,0.18),rgba(10,10,10,0.96)_62%)] p-8 sm:p-10">
          <div className="grid gap-8 lg:grid-cols-[1fr_auto] lg:items-center">
            <div>
              <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Next step</p>
              <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Want to see how this looks for your roster?</h2>
              <p className="mt-4 max-w-2xl text-sm leading-7 text-gray-300">
                The best follow-up to these stories is a live walkthrough. We can show the release workflow, migration angle, and enterprise fit in one short conversation.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row lg:flex-col">
              <Link to="/book-demo">
                <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                  Book Enterprise Demo
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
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
