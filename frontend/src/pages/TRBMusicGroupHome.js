import { useState } from 'react';
import { ArrowDown, ArrowRight, Minus, Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PublicSiteNav } from '../components/PublicSiteNav';
import { SiteFooter } from '../components/SiteFooter';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { createBreadcrumbSchema } from '../lib/seo';

const services = [
  ['01', 'Distribution', 'Reliable delivery through The Record Base with a clear view of the release.'],
  ['02', 'Release strategy', 'Timing, priorities, metadata readiness, and a launch path that makes sense.'],
  ['03', 'A&R and development', 'Creative direction, project conversations, and a plan for the next chapter.'],
  ['04', 'Marketing and creative', 'Campaign thinking and assets that help the record meet the right audience.'],
  ['05', 'Catalog operations', 'A focused operating layer for releases, teams, and the work around the music.'],
  ['06', 'Long-term support', 'A relationship shaped around the artist, project, and agreement—not a preset ladder.'],
];

const principles = [
  'We follow the music',
  'The relationship is selective',
  'The artist keeps a clear point of view',
  'The plan is built around the project',
  'Expectations stay explicit',
  'The long game matters',
];

const departments = [
  'Global release planning',
  'Digital strategy',
  'Artist marketing',
  'Creative support',
  'Catalog operations',
  'Team workflow',
  'Release links',
  'Support and reporting',
];

export default function TRBMusicGroupHome() {
  const [expanded, setExpanded] = useState(false);

  useDocumentMeta({
    title: 'TRB Music Group',
    description: 'TRB Music Group is a selective label and artist-development relationship for independent artists and teams.',
    canonicalPath: '/trb-music-group',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'TRB Music Group', path: '/trb-music-group' },
    ]),
  });

  return (
    <div className="min-h-screen bg-black text-white">
      <PublicSiteNav extraLinks={[
        { to: '/trb-music-group/how-it-works', label: 'How it works' },
        { to: '/trb-music-group/submit', label: 'Submit music' },
      ]} />

      <main>
        <section className="relative flex min-h-[calc(100vh-72px)] flex-col items-center justify-center border-b border-white/10 px-5 py-28 text-center sm:px-8">
          <p className="select-none font-unbounded text-[26vw] font-black leading-[0.75] tracking-[-0.08em] text-transparent sm:text-[22vw] md:text-[220px]" style={{ WebkitTextStroke: '1px rgba(255,255,255,0.35)' }}>TRB</p>
          <button type="button" onClick={() => setExpanded((value) => !value)} className="mt-10 inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/[0.04] px-5 py-3 font-mono text-[11px] text-white/90 transition hover:border-white/60">
            Powering independent artists {expanded ? <Minus size={13} /> : <Plus size={13} />}
          </button>
          <div className={`overflow-hidden transition-all duration-500 ${expanded ? 'mt-8 max-h-80 opacity-100' : 'max-h-0 opacity-0'}`}>
            <p className="mx-auto max-w-2xl text-[15px] leading-relaxed text-white/60">TRB Music Group exists for focused projects, clear creative direction, and relationships where the support is useful to the work.</p>
          </div>
          <ArrowDown className="absolute bottom-8 animate-bounce text-white/35" size={20} />
        </section>

        <section className="border-b border-white/10">
          <div className="mx-auto max-w-7xl px-5 py-20 sm:px-10 sm:py-28">
            <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:items-end">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.25em] text-[#9fc8ff]">TRB Music Group</p>
                <h1 className="mt-5 max-w-3xl font-unbounded text-4xl font-black leading-[0.95] sm:text-6xl">Independent artists. Bigger possibilities.</h1>
              </div>
              <div className="lg:pl-10">
                <p className="max-w-2xl text-lg leading-8 text-white/55">A selective label and artist-development relationship for artists with a clear point of view, a strong record, and the ambition to build something lasting.</p>
                <div className="mt-8 flex flex-wrap gap-3">
                  <Link to="/trb-music-group/submit" className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 font-mono text-[11px] text-black transition hover:-translate-y-0.5">Submit your music <ArrowRight size={14} /></Link>
                  <Link to="/trb-music-group/how-it-works" className="inline-flex items-center gap-2 rounded-full border border-white/25 px-6 py-3 font-mono text-[11px] text-white transition hover:border-white/60">How it works</Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="border-b border-white/10 bg-[#080b11]">
          <div className="mx-auto max-w-7xl px-5 py-20 sm:px-10 sm:py-28">
            <h2 className="max-w-4xl font-unbounded text-3xl font-black leading-[1.02] sm:text-5xl">Everything around the record. None of the automatic assumptions.</h2>
            <p className="mt-6 max-w-xl text-base leading-8 text-white/55">Distribution, TRB Select, and TRB Music Group are separate relationships. The right next step depends on the artist, the project, and the work that needs to happen.</p>
            <div className="mt-14 grid border-t border-white/10 sm:grid-cols-2 lg:grid-cols-3">
              {services.map(([number, title, body]) => (
                <div key={number} className="border-b border-white/10 py-8 pr-6 lg:[&:nth-child(3n+1)]:border-r lg:[&:nth-child(3n+2)]:border-r">
                  <span className="font-mono text-[11px] text-white/40">{number}</span>
                  <h3 className="mt-4 font-unbounded text-xl font-black text-white">{title}</h3>
                  <p className="mt-3 max-w-sm text-sm leading-7 text-white/50">{body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="border-b border-white/10">
          <div className="mx-auto max-w-7xl px-5 py-20 sm:px-10 sm:py-28">
            <h2 className="max-w-5xl font-unbounded text-3xl font-black leading-[1.02] sm:text-6xl">Global team. Major resources. No compromise.</h2>
            <div className="mt-14 grid border-t border-white/10 sm:grid-cols-2">
              {principles.map((principle, index) => (
                <div key={principle} className="flex items-baseline gap-6 border-b border-white/10 py-6">
                  <span className="font-mono text-xs text-white/35">{String(index + 1).padStart(2, '0')}</span>
                  <span className="font-unbounded text-lg font-black text-white sm:text-2xl">{principle}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="border-b border-white/10 bg-[#080b11]">
          <div className="mx-auto grid max-w-7xl gap-14 px-5 py-20 sm:px-10 sm:py-28 lg:grid-cols-2">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.25em] text-[#9fc8ff]">Built around the artist</p>
              <h2 className="mt-5 font-unbounded text-3xl font-black leading-[1.02] sm:text-5xl">A useful team around the music.</h2>
              <p className="mt-6 max-w-lg text-base leading-8 text-white/55">The work is cross-functional by design: planning, creative, marketing, delivery, and operations stay connected to the same release.</p>
            </div>
            <div className="border-t border-white/10">
              {departments.map((department, index) => (
                <div key={department} className="flex items-center justify-between border-b border-white/10 py-4 font-mono text-sm text-white/75"><span>{department}</span><span className="text-[10px] text-white/30">{String(index + 1).padStart(2, '0')}</span></div>
              ))}
            </div>
          </div>
        </section>

        <section className="border-b border-white/10 px-5 py-24 text-center sm:px-10 sm:py-32">
          <p className="mx-auto max-w-2xl text-lg leading-8 text-white/55">TRB only joins forces with artists we think we can help. If you do not have a direct link to the team, submit your music—we are listening.</p>
          <Link to="/trb-music-group/submit" className="mt-10 inline-flex items-center gap-3 rounded-full bg-white px-8 py-4 font-unbounded text-lg font-black text-black transition hover:-translate-y-0.5">Submit your music <ArrowRight size={20} /></Link>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
