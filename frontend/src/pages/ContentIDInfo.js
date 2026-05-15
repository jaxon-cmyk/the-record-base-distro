import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, BadgeCheck, Bot, CheckCircle2, CircleDollarSign, FileCheck2, ShieldCheck, Youtube } from 'lucide-react';
import { Button } from '../components/ui/button';
import { PublicPageShell } from '../components/PublicPageShell';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { createBreadcrumbSchema } from '../lib/seo';

const navLinks = [
  { to: '/pricing', label: 'Pricing' },
  { to: '/how-distribution-works', label: 'How It Works' },
  { to: '/terms-of-service', label: 'Terms' },
];

const eligibilityItems = [
  'You own or control 100% of the master recording rights.',
  'You control the publishing/composition rights being submitted.',
  'The song does not contain uncleared samples, loops, vocals, stems, remixes, covers, leased beats, or non-exclusive production elements.',
  'AI-generated or AI-assisted material is disclosed and was created under a commercial-use plan or license.',
];

const reviewSteps = [
  {
    icon: FileCheck2,
    title: 'Submit the song',
    body: 'Choose the release, confirm the rights owner, disclose AI use, and accept the Content ID terms before it reaches review.',
  },
  {
    icon: ShieldCheck,
    title: 'Rights review',
    body: 'We check the application for ownership, duplicate entries, obvious rights issues, and Content ID eligibility before any SourceAudio handoff.',
  },
  {
    icon: Youtube,
    title: 'SourceAudio handoff',
    body: 'Approved tracks can be prepared for SourceAudio and YouTube Content ID monetization. Acceptance is not guaranteed.',
  },
];

const blockedItems = [
  'Suno Free/Basic or other non-commercial AI plan outputs',
  'Uncleared sample-pack loops or royalty-free material that cannot be exclusively claimed',
  'Leased beats or non-exclusive beats',
  'Covers, remixes, mashups, sound-alikes, or cloned voices without written rights',
];

export default function ContentIDInfo() {
  useDocumentMeta({
    title: 'YouTube Content ID | The Record Base',
    description: 'Learn how The Record Base reviews YouTube Content ID applications, including AI music disclosure, SourceAudio review, eligibility rules, and the 70% net earnings artist share.',
    canonicalPath: '/contentid',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Content ID', path: '/contentid' },
    ]),
  });

  return (
    <PublicPageShell
      eyebrow="YouTube Content ID"
      title={<>Monetize eligible music when it is used across YouTube.</>}
      description="The Record Base reviews Content ID applications before eligible tracks are sent through our SourceAudio workflow. Artists keep 70% of net Content ID earnings actually received for accepted tracks."
      primaryCta={{ to: '/content-id', label: 'Apply In Your Dashboard' }}
      secondaryCta={{ to: '/terms-of-service', label: 'Read The Terms' }}
      navLinks={navLinks}
      heroAside={(
        <div className="overflow-hidden rounded-lg border border-white/10 bg-surface shadow-[0_20px_80px_rgba(0,0,0,0.35)]">
          <div className="border-b border-white/10 bg-white/[0.03] px-5 py-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] uppercase tracking-[0.2em] text-[#66a8ff]">Artist Share</p>
                <p className="mt-1 font-unbounded text-4xl text-white">70%</p>
              </div>
              <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-red-500/15">
                <Youtube className="h-6 w-6 text-red-200" />
              </div>
            </div>
          </div>
          <div className="space-y-3 p-5">
            {[
              ['Status', 'Manual review required'],
              ['Provider', 'SourceAudio workflow'],
              ['AI Music', 'Disclosure required'],
              ['Approval', 'Not guaranteed'],
            ].map(([label, value]) => (
              <div key={label} className="flex items-center justify-between gap-4 rounded-lg border border-white/10 bg-black/20 px-4 py-3 text-sm">
                <span className="text-gray-500">{label}</span>
                <span className="text-right text-white">{value}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    >
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid gap-4 md:grid-cols-3">
          {reviewSteps.map((step) => {
            const Icon = step.icon;
            return (
              <div key={step.title} className="rounded-lg border border-white/10 bg-surface p-6">
                <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#0070f3]/15">
                  <Icon className="h-5 w-5 text-[#66a8ff]" />
                </div>
                <h2 className="mt-5 font-unbounded text-lg text-white">{step.title}</h2>
                <p className="mt-3 text-sm leading-7 text-gray-400">{step.body}</p>
              </div>
            );
          })}
        </div>
      </section>

      <section className="border-y border-white/10 bg-white/[0.02]">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-16 sm:px-6 lg:grid-cols-[0.9fr_1.1fr] lg:px-8">
          <div>
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Eligibility</p>
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Only exclusive, rights-cleared music belongs in Content ID.</h2>
            <p className="mt-4 max-w-xl text-sm leading-7 text-gray-400">
              Content ID claims other people&apos;s YouTube videos, so the rights standard is higher than basic distribution. If a track uses non-exclusive material, it may be fine for streaming but still wrong for Content ID.
            </p>
          </div>

          <div className="grid gap-3">
            {eligibilityItems.map((item) => (
              <div key={item} className="flex gap-3 rounded-lg border border-white/10 bg-surface p-4">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-300" />
                <p className="text-sm leading-7 text-gray-200">{item}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-lg border border-white/10 bg-surface p-6">
            <div className="flex items-center gap-3">
              <Bot className="h-5 w-5 text-[#66a8ff]" />
              <h2 className="font-unbounded text-xl text-white">AI Music Disclosure</h2>
            </div>
            <p className="mt-4 text-sm leading-7 text-gray-400">
              AI-generated and AI-assisted songs can be reviewed, but they are not accepted automatically. Artists must disclose the tool, the plan or license used at creation, whether AI generated vocals or instrumentals, and whether lyrics were human-written, AI-assisted, or AI-generated.
            </p>
            <div className="mt-5 rounded-lg border border-amber-400/20 bg-amber-500/10 p-4">
              <p className="flex items-start gap-3 text-sm leading-7 text-amber-100">
                <AlertTriangle className="mt-1 h-4 w-4 shrink-0" />
                Suno Pro, Suno Premier, or another paid commercial-use plan can be submitted for manual review. Suno Free/Basic and other non-commercial AI outputs are blocked for Content ID.
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-white/10 bg-surface p-6">
            <div className="flex items-center gap-3">
              <CircleDollarSign className="h-5 w-5 text-emerald-300" />
              <h2 className="font-unbounded text-xl text-white">Earnings Split</h2>
            </div>
            <p className="mt-4 text-sm leading-7 text-gray-400">
              If your track is accepted for YouTube Content ID monetization, you receive 70% of net Content ID earnings actually received by The Record Base for that track.
            </p>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-emerald-400/20 bg-emerald-500/10 p-4">
                <p className="text-xs uppercase tracking-[0.2em] text-emerald-200">Artist</p>
                <p className="mt-2 font-unbounded text-3xl text-white">70%</p>
              </div>
              <div className="rounded-lg border border-white/10 bg-black/20 p-4">
                <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Net Earnings</p>
                <p className="mt-2 text-sm leading-7 text-gray-300">After platform, provider, processing, tax, refund, chargeback, and third-party deductions.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="border-y border-white/10 bg-white/[0.02]">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Not Eligible</p>
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Some tracks should not be submitted.</h2>
          </div>
          <div className="mt-8 grid gap-4 md:grid-cols-2">
            {blockedItems.map((item) => (
              <div key={item} className="flex gap-3 rounded-lg border border-red-500/20 bg-red-500/10 p-4">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-200" />
                <p className="text-sm leading-7 text-red-100">{item}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="rounded-lg border border-white/10 bg-[linear-gradient(135deg,rgba(0,112,243,0.18),rgba(10,10,10,0.96)_62%)] p-8 sm:p-10">
          <div className="grid gap-8 lg:grid-cols-[1fr_auto] lg:items-center">
            <div>
              <div className="flex items-center gap-3">
                <BadgeCheck className="h-5 w-5 text-[#66a8ff]" />
                <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Ready to apply?</p>
              </div>
              <h2 className="mt-3 font-unbounded text-3xl font-black text-white">Submit from your artist dashboard.</h2>
              <p className="mt-4 max-w-2xl text-sm leading-7 text-gray-300">
                Pick the exact song, complete the rights and AI disclosures, and accept the Content ID terms. Our team reviews the application before any SourceAudio submission.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row lg:flex-col">
              <Link to="/content-id">
                <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                  Apply In Dashboard
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </Link>
              <Link to="/signup" state={{ plan: 'artist' }}>
                <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                  Create Account
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </PublicPageShell>
  );
}
