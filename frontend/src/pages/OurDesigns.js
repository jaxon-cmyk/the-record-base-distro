import { Link } from 'react-router-dom';
import { ArrowRight, Briefcase, CheckCircle2, Code2, Layers3, Palette, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { useDocumentMeta } from '../components/useDocumentMeta';

const services = [
  {
    title: 'Brand Websites',
    description: 'Sharp public sites for artists, labels, local businesses, and creators who need a polished first impression.',
    icon: Palette,
  },
  {
    title: 'Web Apps',
    description: 'Dashboards, portals, booking flows, and internal tools built around the way your team actually works.',
    icon: Code2,
  },
  {
    title: 'Launch Systems',
    description: 'Landing pages, analytics setup, SEO basics, and conversion paths for campaigns that need to move quickly.',
    icon: Layers3,
  },
];

const leaders = [
  { name: 'Jaxon West', role: 'Co CEO', focus: 'Product vision, client strategy, and creative direction' },
  { name: 'Roenix Anderson', role: 'Co CEO', focus: 'Operations, brand systems, and growth planning' },
  { name: 'Jace West', role: 'COO', focus: 'Delivery, team coordination, and project quality' },
];

const proofPoints = [
  'Custom site design',
  'Mobile-first builds',
  'Admin-ready workflows',
  'Fast launch planning',
];

export default function OurDesigns() {
  useDocumentMeta({
    title: 'OurDesigns | Website Design Company',
    description: 'OurDesigns is a website design company led by Co CEOs Jaxon West and Roenix Anderson, with Jace West as COO.',
    canonicalPath: '/ourdesigns',
  });

  return (
    <main className="min-h-screen bg-[#f7f8f5] text-[#111318]">
      <header className="sticky top-0 z-40 border-b border-[#111318]/10 bg-[#f7f8f5]/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 sm:px-8 lg:px-6">
          <Link to="/ourdesigns" className="flex items-center gap-3 font-unbounded text-xl font-black text-[#111318]">
            <span className="flex h-9 w-9 items-center justify-center rounded-md bg-[#111318] text-white">
              <Sparkles className="h-4 w-4" />
            </span>
            OurDesigns
          </Link>
          <nav className="hidden items-center gap-7 text-sm font-bold uppercase tracking-[0.16em] text-[#525866] md:flex">
            <a className="transition hover:text-[#111318]" href="#services">Services</a>
            <a className="transition hover:text-[#111318]" href="#team">Team</a>
            <a className="transition hover:text-[#111318]" href="#process">Process</a>
          </nav>
          <a
            href="mailto:jaxon@therecordbase.com?subject=OurDesigns%20Project"
            className="inline-flex h-10 items-center justify-center rounded-md bg-[#111318] px-4 text-sm font-bold text-white transition hover:bg-[#2b3038]"
          >
            Start Project
          </a>
        </div>
      </header>

      <section className="relative overflow-hidden bg-[#f7f8f5] px-5 py-14 sm:px-8 lg:px-12 lg:py-20">
        <div className="mx-auto grid max-w-7xl gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:items-end">
          <div>
            <div className="inline-flex max-w-full items-center gap-3 rounded-md border border-[#111318]/10 bg-white px-4 py-3 text-sm font-bold text-[#525866] shadow-sm">
              <Briefcase className="h-4 w-4 text-[#13795b]" />
              Website design company led by young operators
            </div>
            <h1 className="mt-8 max-w-5xl text-5xl font-black leading-none text-[#111318] sm:text-6xl lg:text-7xl">
              Websites that look premium and work like a business tool.
            </h1>
            <p className="mt-7 max-w-3xl text-xl font-medium leading-relaxed text-[#4a515d]">
              OurDesigns builds modern websites, launch pages, and web systems for brands that want clean design, clear messaging, and fast execution.
            </p>
            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <a
                href="#services"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md bg-[#13795b] px-6 text-base font-bold text-white transition hover:bg-[#0f634b]"
              >
                View Services
                <ArrowRight className="h-4 w-4" />
              </a>
              <a
                href="#team"
                className="inline-flex min-h-12 items-center justify-center rounded-md border border-[#111318]/15 bg-white px-6 text-base font-bold text-[#111318] transition hover:bg-[#eef1ed]"
              >
                Meet Leadership
              </a>
            </div>
          </div>

          <div className="rounded-lg border border-[#111318]/10 bg-white p-5 shadow-[0_20px_60px_rgba(17,19,24,0.08)]">
            <div className="aspect-[4/3] rounded-md bg-[#111318] p-5 text-white">
              <div className="flex items-center justify-between border-b border-white/15 pb-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.2em] text-white/45">Project Studio</p>
                  <p className="mt-1 text-2xl font-black">OurDesigns OS</p>
                </div>
                <ShieldCheck className="h-7 w-7 text-[#58d6a9]" />
              </div>
              <div className="mt-6 grid gap-3">
                {['Discovery', 'Design Direction', 'Build Sprint', 'Launch'].map((item, index) => (
                  <div key={item} className="flex items-center justify-between rounded-md border border-white/10 bg-white/[0.06] px-4 py-3">
                    <span className="font-bold">{item}</span>
                    <span className="text-sm text-[#58d6a9]">0{index + 1}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {proofPoints.map((point) => (
                <div key={point} className="flex items-center gap-2 rounded-md bg-[#eef1ed] px-3 py-3 text-sm font-bold text-[#28313a]">
                  <CheckCircle2 className="h-4 w-4 text-[#13795b]" />
                  {point}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section id="services" className="border-t border-[#111318]/10 bg-white px-5 py-16 sm:px-8 lg:px-12">
        <div className="mx-auto max-w-7xl">
          <p className="text-sm font-black uppercase tracking-[0.24em] text-[#13795b]">Services</p>
          <h2 className="mt-3 text-3xl font-black text-[#111318] sm:text-4xl">Design, build, and launch support.</h2>
          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {services.map((service) => {
              const Icon = service.icon;
              return (
                <article key={service.title} className="rounded-lg border border-[#111318]/10 bg-[#f7f8f5] p-6">
                  <Icon className="h-7 w-7 text-[#13795b]" />
                  <h3 className="mt-5 text-2xl font-black text-[#111318]">{service.title}</h3>
                  <p className="mt-3 leading-relaxed text-[#4a515d]">{service.description}</p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <section id="team" className="border-t border-[#111318]/10 bg-[#e9eee9] px-5 py-16 sm:px-8 lg:px-12">
        <div className="mx-auto max-w-7xl">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-sm font-black uppercase tracking-[0.24em] text-[#13795b]">Leadership</p>
              <h2 className="mt-3 text-3xl font-black text-[#111318] sm:text-4xl">Built by Jaxon, Roenix, and Jace.</h2>
            </div>
            <Users className="hidden h-10 w-10 text-[#13795b] sm:block" />
          </div>
          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {leaders.map((person) => (
              <article key={person.name} className="rounded-lg border border-[#111318]/10 bg-white p-6">
                <p className="text-2xl font-black text-[#111318]">{person.name}</p>
                <p className="mt-2 inline-flex rounded-md bg-[#13795b]/10 px-3 py-1 text-sm font-black uppercase tracking-[0.14em] text-[#13795b]">{person.role}</p>
                <p className="mt-5 leading-relaxed text-[#4a515d]">{person.focus}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="process" className="border-t border-[#111318]/10 bg-[#111318] px-5 py-16 text-white sm:px-8 lg:px-12">
        <div className="mx-auto max-w-7xl">
          <p className="text-sm font-black uppercase tracking-[0.24em] text-[#58d6a9]">Process</p>
          <div className="mt-6 grid gap-5 md:grid-cols-4">
            {['Plan the offer', 'Shape the design', 'Build the site', 'Launch and refine'].map((step, index) => (
              <div key={step} className="border-l border-white/15 pl-5">
                <p className="text-sm font-black text-[#58d6a9]">0{index + 1}</p>
                <h3 className="mt-3 text-2xl font-black">{step}</h3>
              </div>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
