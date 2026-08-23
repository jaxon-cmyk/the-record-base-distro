import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { Button } from '../components/ui/button';
import { PublicPageShell } from '../components/PublicPageShell';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { createBreadcrumbSchema } from '../lib/seo';

const stages = [
  {
    number: '01',
    title: 'Send the record',
    body: 'Share one strong music link, the artist profile, and the context behind the project. A private or unlisted link is welcome for unreleased music.',
  },
  {
    number: '02',
    title: 'We review the fit',
    body: 'The team looks at the music, direction, momentum, rights clarity, and the kind of support that would genuinely help the project.',
  },
  {
    number: '03',
    title: 'We discuss next steps',
    body: 'If there is a meaningful fit, we contact you directly. A submission is a conversation—not a signing, approval, or promise of representation.',
  },
];

const supportAreas = [
  ['A&R and development', 'Creative direction, project conversations, and a plan for the next chapter.'],
  ['Release strategy', 'Timing, priorities, metadata readiness, and a launch path that makes sense.'],
  ['Marketing and creative', 'Campaign thinking and assets that help the record meet the right audience.'],
  ['Distribution and operations', 'Reliable delivery through The Record Base with a clear view of the release.'],
];

export default function TRBMusicGroupHowItWorks() {
  useDocumentMeta({
    title: 'How TRB Music Group Works',
    description: 'Learn how TRB Music Group reviews music and develops selective label relationships.',
    canonicalPath: '/trb-music-group/how-it-works',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'TRB Music Group', path: '/trb-music-group' },
      { name: 'How it works', path: '/trb-music-group/how-it-works' },
    ]),
  });

  return (
    <PublicPageShell
      eyebrow="TRB Music Group"
      title={<>No one-size-fits-all deal.</>}
      description="TRB Music Group is built around the artist, the project, and the support that will actually move the work forward."
      primaryCta={{ to: '/trb-music-group#submit', label: 'Submit your music' }}
      secondaryCta={{ to: '/trb-music-group', label: 'Back to Music Group' }}
      navLinks={[
        { to: '/trb-music-group', label: 'Music Group' },
        { to: '/trb-music-group#submit', label: 'Submit music' },
      ]}
      heroAside={(
        <div className="rounded-3xl border border-[#5da2ff]/25 bg-[#0d1727] p-7">
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#9fc8ff]">The relationship</p>
          <h2 className="mt-4 font-unbounded text-2xl font-black text-white">The right team for the right record.</h2>
          <div className="mt-6 space-y-4 text-sm leading-6 text-gray-300">
            {['Selective by nature', 'Built for a lasting body of work', 'Support shaped around the project'].map((item) => (
              <div key={item} className="flex gap-3"><CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-teal-300" /><span>{item}</span></div>
            ))}
          </div>
        </div>
      )}
    >
      <section className="border-b border-white/10 bg-[#080b11]">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="grid gap-4 md:grid-cols-3">
            {stages.map((stage) => (
              <div key={stage.number} className="rounded-2xl border border-white/10 bg-white/[0.03] p-6">
                <span className="font-unbounded text-sm text-[#5da2ff]">{stage.number}</span>
                <h2 className="mt-5 font-unbounded text-xl font-black text-white">{stage.title}</h2>
                <p className="mt-3 text-sm leading-7 text-gray-400">{stage.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="border-b border-white/10 bg-[#0b0d12]">
        <div className="mx-auto grid max-w-7xl gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:px-8">
          <div>
            <p className="text-sm uppercase tracking-[0.25em] text-[#9fc8ff]">What we can build around</p>
            <h2 className="mt-4 font-unbounded text-3xl font-black text-white sm:text-4xl">More than a release date.</h2>
            <p className="mt-5 max-w-lg text-base leading-8 text-gray-400">The exact support depends on the artist, project, and agreement. The goal is a useful relationship with clear expectations.</p>
          </div>
          <div className="grid gap-px overflow-hidden rounded-3xl border border-white/10 bg-white/10 sm:grid-cols-2">
            {supportAreas.map(([title, body]) => (
              <div key={title} className="bg-[#0b0d12] p-6 sm:p-7">
                <h3 className="font-unbounded text-lg font-black text-white">{title}</h3>
                <p className="mt-3 text-sm leading-6 text-gray-400">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-black px-4 py-20 text-center sm:px-6">
        <h2 className="font-unbounded text-3xl font-black text-white sm:text-4xl">Have a record ready?</h2>
        <p className="mx-auto mt-5 max-w-xl text-base leading-8 text-gray-400">Send the private link and let the music lead the conversation.</p>
        <Link to="/trb-music-group#submit" className="mt-8 inline-block">
          <Button size="lg" className="bg-[#1677ff] text-white hover:bg-[#328bf6]">Submit your music <ArrowRight className="ml-2 h-4 w-4" /></Button>
        </Link>
      </section>
    </PublicPageShell>
  );
}
