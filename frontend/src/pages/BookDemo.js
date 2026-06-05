import { Link } from 'react-router-dom';
import { ArrowRight, Building2, CalendarRange, Check, MonitorPlay, Users2 } from 'lucide-react';
import { Button } from '../components/ui/button';
import { PublicPageShell } from '../components/PublicPageShell';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { createBreadcrumbSchema } from '../lib/seo';
import { publicTestimonials } from '../lib/publicProof';

const navLinks = [
  { to: '/pricing', label: 'Pricing' },
  { to: '/case-studies', label: 'Case Studies' },
  { to: '/why-switch', label: 'Why Switch' },
];

const demoTopics = [
  'How releases move from intake to launch inside the platform',
  'How a move off DistroKid or another distributor would be handled',
  'What Enterprise changes for branding, permissions, and roster management',
  'Whether Enterprise is the right fit or if Label is enough',
];

const DEMO_CALENDAR_URL = 'https://calendar.app.google/L2bxHiBui3KP6jm26';

export default function BookDemo() {
  useDocumentMeta({
    title: 'Book a Demo | The Record Base',
    description: 'Book an enterprise demo to review release setup, migration support, branding, and roster management in The Record Base.',
    canonicalPath: '/book-demo',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Enterprise Demo', path: '/book-demo' },
    ]),
  });

  return (
    <PublicPageShell
      eyebrow="Enterprise demo"
      title={<>Book a demo for the private, higher-touch side of The Record Base.</>}
      description="This page is for labels, agencies, and larger roster teams that want migration help, a branded setup, and more support than a basic distributor usually gives."
      primaryCta={{ to: '/pricing', label: 'See Enterprise Pricing', state: { focusPlan: 'enterprise' } }}
      secondaryCta={{ to: '/case-studies', label: 'Read Enterprise Case Studies' }}
      tertiaryLink={{ to: '/how-distribution-works', label: 'See how distribution works' }}
      navLinks={navLinks}
      heroAside={(
        <div className="rounded-3xl border border-white/10 bg-surface p-6 shadow-[0_20px_80px_rgba(0,0,0,0.35)]">
          <p className="text-[11px] uppercase tracking-[0.2em] text-amber-200">What the demo covers</p>
          <div className="mt-5 space-y-3">
            {demoTopics.map((item) => (
              <div key={item} className="flex items-start gap-3 rounded-2xl border border-white/10 bg-surface-elevated px-4 py-4 text-sm text-gray-200">
                <Check className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-300" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    >
      <section className="mx-auto grid max-w-7xl gap-6 px-4 py-16 sm:px-6 lg:grid-cols-[0.92fr_1.08fr] lg:px-8">
        <div className="space-y-6">
          <div className="rounded-3xl border border-white/10 bg-surface p-6">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/15">
              <Building2 className="h-6 w-6 text-amber-300" />
            </div>
            <h2 className="mt-5 font-unbounded text-2xl text-white">Built for bigger setups.</h2>
            <p className="mt-3 text-sm leading-7 text-gray-400">
              Enterprise is the best fit when you need migration help, branding, private portal support, or a better setup for a larger roster.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-3xl border border-white/10 bg-surface p-5">
              <MonitorPlay className="h-5 w-5 text-[#66a8ff]" />
              <h3 className="mt-4 font-unbounded text-xl text-white">Live walkthrough</h3>
              <p className="mt-2 text-sm leading-7 text-gray-400">See the release flow, team setup, and migration angle in a practical tour.</p>
            </div>
            <div className="rounded-3xl border border-white/10 bg-surface p-5">
              <Users2 className="h-5 w-5 text-[#66a8ff]" />
              <h3 className="mt-4 font-unbounded text-xl text-white">Enterprise fit check</h3>
              <p className="mt-2 text-sm leading-7 text-gray-400">We can sanity-check whether your team truly needs Enterprise or whether the Label plan is enough.</p>
            </div>
          </div>

          <div className="rounded-3xl border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(0,112,243,0.18),rgba(10,10,10,0.95)_60%)] p-6">
            <p className="text-[11px] uppercase tracking-[0.18em] text-[#9fc8ff]">Customer proof</p>
            <p className="mt-4 text-lg leading-8 text-white">&ldquo;{publicTestimonials[2].quote}&rdquo;</p>
            <p className="mt-4 text-sm text-gray-400">{publicTestimonials[2].name} • {publicTestimonials[2].company}</p>
          </div>

          <div className="rounded-3xl border border-white/10 bg-surface p-6">
            <p className="text-[11px] uppercase tracking-[0.18em] text-[#66a8ff]">Direct contact</p>
            <h3 className="mt-4 font-unbounded text-2xl text-white">Prefer to reach out directly?</h3>
            <p className="mt-3 text-sm leading-7 text-gray-400">
              Enterprise teams can also call, text, or email if they want to move faster on migration, onboarding, or white-label questions.
            </p>
            <div className="mt-5 flex flex-col gap-3">
              <a
                href="tel:+18016094418"
                className="inline-flex items-center rounded-2xl border border-[#0070f3]/25 bg-[#0070f3]/10 px-4 py-3 text-lg font-semibold text-white transition-colors hover:bg-[#0070f3]/20"
              >
                (801) 609-4418
              </a>
              <a
                href="mailto:corporate@therecordbase.com"
                className="inline-flex items-center rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-white/10"
              >
                corporate@therecordbase.com
              </a>
            </div>
          </div>
        </div>

        <div className="rounded-3xl border border-white/10 bg-surface p-6 shadow-[0_20px_70px_rgba(0,0,0,0.28)] sm:p-8">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0070f3]/15">
              <CalendarRange className="h-6 w-6 text-[#66a8ff]" />
            </div>
            <div>
              <p className="text-xs uppercase tracking-[0.24em] text-[#66a8ff]">Book demo</p>
              <h2 className="font-unbounded text-2xl text-white">Pick a time on the calendar.</h2>
            </div>
          </div>

          <div className="mt-8 space-y-6">
            <div className="rounded-2xl border border-white/10 bg-surface-elevated p-5">
              <p className="text-sm leading-7 text-gray-300">
                Schedule directly through Google Calendar. You&apos;ll choose a time that works, and the invite will handle the details.
              </p>
            </div>

            <Button asChild className="w-full bg-[#0070f3] py-6 text-white hover:bg-[#328bf6]">
              <a href={DEMO_CALENDAR_URL} target="_blank" rel="noreferrer">
                Book a Demo
                <ArrowRight className="ml-2 h-4 w-4" />
              </a>
            </Button>

            <div className="grid gap-3 sm:grid-cols-2">
              <Link to="/case-studies">
                <Button variant="outline" className="w-full border-white/10 bg-white/5 text-white hover:bg-white/10">Read Case Studies</Button>
              </Link>
              <Link to="/why-switch">
                <Button variant="outline" className="w-full border-white/10 bg-white/5 text-white hover:bg-white/10">See Why Teams Switch</Button>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </PublicPageShell>
  );
}
