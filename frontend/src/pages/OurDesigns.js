import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BadgeCheck, Briefcase, CheckCircle2, Code2, Layers3, Palette, Send, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { publicAPI } from '../lib/api';

export const OUR_DESIGNS_STORAGE_KEY = 'therecordbase:ourdesigns-site';

const serviceIcons = [Palette, Code2, Layers3];

export const OUR_DESIGNS_DEFAULT_CONTENT = {
  brandName: 'OurDesigns',
  navItems: [
    { label: 'Services', href: '#services' },
    { label: 'Work', href: '#work' },
    { label: 'Team', href: '#team' },
    { label: 'Process', href: '#process' },
  ],
  startButtonLabel: 'Start Project',
  heroBadge: 'Small studio. Serious websites.',
  heroHeadline: 'Websites that make your brand feel real.',
  heroDescription: 'We build clean, sharp sites for artists, creators, and small businesses that need to look official without making the process complicated.',
  heroPrimaryCta: 'Start a project',
  heroSecondaryCta: 'Meet Leadership',
  proofPoints: ['Custom sites', 'Clean mobile layouts', 'Simple project flow', 'Launch help'],
  heroSteps: ['Discovery', 'Design', 'Launch'],
  servicesEyebrow: 'Services',
  servicesHeadline: 'What we can build.',
  services: [
  {
    title: 'Brand Websites',
    description: 'A sharp homepage, service pages, contact flow, and the pieces your brand needs to feel put together.',
  },
  {
    title: 'Web Apps',
    description: 'Simple portals, dashboards, booking flows, and tools for teams that need more than a normal website.',
  },
  {
    title: 'Launch Systems',
    description: 'Pages for releases, offers, waitlists, signups, and anything that needs to go live fast.',
  },
  ],
  workEyebrow: 'Photos & Work',
  workHeadline: 'A place to show what we are working on.',
  emptyWorkTitle: 'Featured Project',
  emptyWorkDescription: 'Add photos from OurDesigns Admin to replace these studio placeholders.',
  teamEyebrow: 'Leadership',
  teamHeadline: 'The people behind OurDesigns.',
  leaders: [
    { key: 'jaxon', name: 'Jaxon West', role: 'Co CEO', focus: 'Works on the vision, the client plan, and how each site should feel.' },
    { key: 'roenix', name: 'Roenix Anderson', role: 'Co CEO', focus: 'Keeps the studio organized and helps shape the brand side of each project.' },
    { key: 'jace', name: 'Jace West', role: 'COO', focus: 'Helps keep projects moving, clean, and ready to launch.' },
  ],
  processEyebrow: 'Process',
  processDescription: 'We keep it simple, agree on the direction, build it, then clean it up before launch.',
  processSteps: ['Talk it through', 'Pick the direction', 'Build the site', 'Launch it'],
  formEyebrow: 'Start Project',
  formHeadline: 'Tell us what you need.',
  formDescription: 'Send the basics and we will look it over from the admin panel.',
  formCardTitle: 'Reviewed by our leader',
  formCardDescription: 'New project requests go straight to the OurDesigns team.',
  formSubmitLabel: 'Send project',
  formLabels: {
    name: 'Name',
    email: 'Email',
    company: 'Brand or company',
    projectType: 'Project type',
    budget: 'Budget',
    timeline: 'Timeline',
    message: 'Project details',
  },
  projectTypeOptions: ['Website', 'Landing page', 'Web app', 'Redesign', 'Other'],
  budgetPlaceholder: '$500, $1K, etc.',
  timelinePlaceholder: 'ASAP, 2 weeks, this month...',
};

export function mergeOurDesignsContent(content = {}) {
  content = content || {};
  const merged = {
    ...OUR_DESIGNS_DEFAULT_CONTENT,
    ...content,
    navItems: Array.isArray(content.navItems) ? content.navItems : OUR_DESIGNS_DEFAULT_CONTENT.navItems,
    proofPoints: Array.isArray(content.proofPoints) ? content.proofPoints : OUR_DESIGNS_DEFAULT_CONTENT.proofPoints,
    heroSteps: Array.isArray(content.heroSteps) ? content.heroSteps : OUR_DESIGNS_DEFAULT_CONTENT.heroSteps,
    services: Array.isArray(content.services) ? content.services : OUR_DESIGNS_DEFAULT_CONTENT.services,
    leaders: Array.isArray(content.leaders) ? content.leaders : OUR_DESIGNS_DEFAULT_CONTENT.leaders,
    processSteps: Array.isArray(content.processSteps) ? content.processSteps : OUR_DESIGNS_DEFAULT_CONTENT.processSteps,
    formLabels: content.formLabels && typeof content.formLabels === 'object' ? { ...OUR_DESIGNS_DEFAULT_CONTENT.formLabels, ...content.formLabels } : OUR_DESIGNS_DEFAULT_CONTENT.formLabels,
    projectTypeOptions: Array.isArray(content.projectTypeOptions) ? content.projectTypeOptions : OUR_DESIGNS_DEFAULT_CONTENT.projectTypeOptions,
  };

  const oldCopy = {
    heroBadge: 'Website design company powered by The Record Base energy',
    heroHeadline: 'Websites with the polish of a real company.',
    heroDescription: 'OurDesigns builds cinematic websites, launch pages, and web systems for brands that need sharp design, clean messaging, and a serious online presence.',
    servicesHeadline: 'Design, build, and launch support.',
    workHeadline: 'A visual studio wall you can update.',
    teamHeadline: 'Built by Jaxon, Roenix, and Jace.',
    processDescription: 'Clear steps, clean handoff, and room to make the design feel like the brand.',
    formHeadline: 'Tell us what you want built.',
    formDescription: 'Send the basics here and it will land directly in the OurDesigns admin panel for the team to review.',
    formCardDescription: 'Jaxon, Roenix, and Jace can see new project inquiries in the admin command panel.',
    formSubmitLabel: 'Send To Admin',
  };

  Object.entries(oldCopy).forEach(([key, value]) => {
    if (merged[key] === value) merged[key] = OUR_DESIGNS_DEFAULT_CONTENT[key];
  });

  return merged;
}

const defaultSite = {
  content: OUR_DESIGNS_DEFAULT_CONTENT,
  heroImage: '',
  gallery: [],
  teamPhotos: {},
  inquiries: [],
};

function readSiteSettings() {
  if (typeof window === 'undefined') return defaultSite;
  try {
    const parsed = JSON.parse(window.localStorage.getItem(OUR_DESIGNS_STORAGE_KEY) || '{}');
    return {
      ...defaultSite,
      ...parsed,
      content: mergeOurDesignsContent(parsed.content),
      gallery: Array.isArray(parsed.gallery) ? parsed.gallery : [],
      teamPhotos: parsed.teamPhotos && typeof parsed.teamPhotos === 'object' ? parsed.teamPhotos : {},
      inquiries: Array.isArray(parsed.inquiries) ? parsed.inquiries : [],
    };
  } catch {
    return defaultSite;
  }
}

function VisualPlaceholder({ label, className = '' }) {
  return (
    <div className={`relative flex h-full min-h-[220px] w-full items-center justify-center overflow-hidden bg-[#070b12] ${className}`}>
      <div className="absolute inset-0 bg-[linear-gradient(135deg,rgba(0,112,243,0.34),rgba(102,168,255,0.05)_48%,rgba(255,255,255,0.08))]" />
      <div className="absolute left-5 top-5 h-24 w-32 rounded-md border border-white/10 bg-white/[0.05]" />
      <div className="absolute bottom-6 right-6 h-28 w-44 rounded-md border border-[#66a8ff]/25 bg-[#0070f3]/20 shadow-[0_0_50px_rgba(0,112,243,0.25)]" />
      <div className="relative rounded-md border border-white/10 bg-black/35 px-4 py-3 text-sm font-black uppercase tracking-[0.18em] text-white/75 backdrop-blur">
        {label}
      </div>
    </div>
  );
}

export default function OurDesigns() {
  const [site, setSite] = useState(() => readSiteSettings());
  const [inquiry, setInquiry] = useState({
    name: '',
    email: '',
    company: '',
    projectType: 'Website',
    budget: '',
    timeline: '',
    message: '',
  });
  const [formStatus, setFormStatus] = useState('');

  useDocumentMeta({
    title: 'OurDesigns | Website Design Company',
    description: 'OurDesigns is a website design company led by Co CEOs Jaxon West and Roenix Anderson, with Jace West as COO.',
    canonicalPath: '/ourdesigns',
  });

  useEffect(() => {
    let active = true;
    publicAPI.getOurDesignsSite()
      .then(({ data }) => {
        if (!active) return;
        const next = {
          ...readSiteSettings(),
          ...data,
          content: mergeOurDesignsContent(data?.content),
          gallery: Array.isArray(data?.gallery) ? data.gallery : [],
          teamPhotos: data?.teamPhotos && typeof data.teamPhotos === 'object' ? data.teamPhotos : {},
        };
        setSite(next);
        window.localStorage.setItem(OUR_DESIGNS_STORAGE_KEY, JSON.stringify(next));
      })
      .catch(() => {
        if (active) setSite(readSiteSettings());
      });

    const handleStorage = (event) => {
      if (!event.key || event.key === OUR_DESIGNS_STORAGE_KEY) {
        setSite(readSiteSettings());
      }
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener('ourdesigns:update', handleStorage);
    return () => {
      active = false;
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('ourdesigns:update', handleStorage);
    };
  }, []);

  const content = mergeOurDesignsContent(site.content);
  const featuredGallery = useMemo(() => site.gallery.slice(0, 6), [site.gallery]);

  const updateInquiry = (field, value) => {
    setInquiry((current) => ({ ...current, [field]: value }));
  };

  const saveSiteSettings = (next) => {
    window.localStorage.setItem(OUR_DESIGNS_STORAGE_KEY, JSON.stringify(next));
    setSite(next);
    window.dispatchEvent(new Event('ourdesigns:update'));
  };

  const submitInquiry = (event) => {
    event.preventDefault();
    setFormStatus('');

    if (!inquiry.name.trim() || !inquiry.email.trim() || !inquiry.message.trim()) {
      setFormStatus('Please add your name, email, and project details.');
      return;
    }

    const nextInquiry = {
      id: `inquiry-${Date.now()}`,
      ...inquiry,
      name: inquiry.name.trim(),
      email: inquiry.email.trim(),
      company: inquiry.company.trim(),
      budget: inquiry.budget.trim(),
      timeline: inquiry.timeline.trim(),
      message: inquiry.message.trim(),
      status: 'New',
      createdAt: new Date().toISOString(),
    };
    publicAPI.submitOurDesignsInquiry(nextInquiry).catch(() => null);
    saveSiteSettings({
      ...site,
      inquiries: [nextInquiry, ...(site.inquiries || [])].slice(0, 100),
    });
    setInquiry({
      name: '',
      email: '',
      company: '',
      projectType: 'Website',
      budget: '',
      timeline: '',
      message: '',
    });
    setFormStatus('Project inquiry sent. It is now in the OurDesigns admin panel.');
  };

  return (
    <main className="min-h-screen bg-[#050609] text-white">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-black/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 sm:px-8 lg:px-6">
          <Link to="/ourdesigns" className="flex items-center gap-3 font-unbounded text-xl font-black text-white">
            <span className="flex h-9 w-9 items-center justify-center rounded-md bg-[linear-gradient(135deg,#0070f3,#66a8ff)] shadow-lg shadow-[#0070f3]/25">
              <Sparkles className="h-4 w-4" />
            </span>
            {content.brandName}
          </Link>
          <nav className="hidden items-center gap-7 text-sm font-bold uppercase tracking-[0.16em] text-white/55 md:flex">
            {content.navItems.map((item) => (
              <a key={`${item.label}-${item.href}`} className="transition hover:text-white" href={item.href || '#'}>
                {item.label}
              </a>
            ))}
          </nav>
          <a
            href="#start-project"
            className="inline-flex h-10 items-center justify-center rounded-md bg-[#0070f3] px-4 text-sm font-bold text-white shadow-lg shadow-[#0070f3]/25 transition hover:bg-[#328bf6]"
          >
            {content.startButtonLabel}
          </a>
        </div>
      </header>

      <section className="relative overflow-hidden border-b border-white/10 bg-[#050609] px-5 py-16 sm:px-8 lg:px-12 lg:py-24">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_18%_12%,rgba(0,112,243,0.22),transparent_32%),radial-gradient(circle_at_86%_18%,rgba(102,168,255,0.14),transparent_28%)]" />
        <div className="relative mx-auto grid max-w-7xl gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
          <div>
            <div className="inline-flex max-w-full items-center gap-3 rounded-md border border-[#66a8ff]/25 bg-[#0070f3]/10 px-4 py-3 text-sm font-bold text-[#a8d0ff]">
              <Briefcase className="h-4 w-4 text-[#66a8ff]" />
              {content.heroBadge}
            </div>
            <h1 className="mt-8 max-w-5xl font-unbounded text-5xl font-black leading-none text-white sm:text-6xl lg:text-7xl">
              {content.heroHeadline}
            </h1>
            <p className="mt-7 max-w-3xl text-xl font-medium leading-relaxed text-[#b8c2d6]">
              {content.heroDescription}
            </p>
            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <a
                href="#start-project"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md bg-[#0070f3] px-6 text-base font-bold text-white transition hover:bg-[#328bf6]"
              >
                {content.heroPrimaryCta}
                <ArrowRight className="h-4 w-4" />
              </a>
              <a
                href="#team"
                className="inline-flex min-h-12 items-center justify-center rounded-md border border-white/12 bg-white/[0.04] px-6 text-base font-bold text-white transition hover:bg-white/[0.08]"
              >
                {content.heroSecondaryCta}
              </a>
            </div>
            <div className="mt-10 grid max-w-3xl gap-3 sm:grid-cols-4">
              {content.proofPoints.map((point) => (
                <div key={point} className="flex items-center gap-2 rounded-md border border-white/10 bg-white/[0.04] px-3 py-3 text-sm font-bold text-white/75">
                  <CheckCircle2 className="h-4 w-4 text-[#66a8ff]" />
                  {point}
                </div>
              ))}
            </div>
          </div>

          <div className="overflow-hidden rounded-lg border border-white/10 bg-white/[0.04] p-3 shadow-[0_24px_90px_rgba(0,0,0,0.45)] backdrop-blur">
            <div className="overflow-hidden rounded-md">
              {site.heroImage ? (
                <img src={site.heroImage} alt="OurDesigns featured work" className="aspect-[4/3] w-full object-cover" />
              ) : (
                <VisualPlaceholder label="Upload Hero Photo In Admin" className="aspect-[4/3]" />
              )}
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              {content.heroSteps.map((item, index) => (
                <div key={item} className="rounded-md border border-white/10 bg-black/35 p-4">
                  <p className="text-xs font-black uppercase tracking-[0.18em] text-[#66a8ff]">0{index + 1}</p>
                  <p className="mt-2 font-black text-white">{item}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section id="services" className="border-b border-white/10 bg-[#07080d] px-5 py-16 sm:px-8 lg:px-12">
        <div className="mx-auto max-w-7xl">
          <p className="text-sm font-black uppercase tracking-[0.24em] text-[#66a8ff]">{content.servicesEyebrow}</p>
          <h2 className="mt-3 text-3xl font-black text-white sm:text-4xl">{content.servicesHeadline}</h2>
          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {content.services.map((service, index) => {
              const Icon = serviceIcons[index % serviceIcons.length];
              return (
                <article key={service.title} className="rounded-lg border border-white/10 bg-white/[0.04] p-6 transition hover:border-[#66a8ff]/40 hover:bg-white/[0.06]">
                  <Icon className="h-7 w-7 text-[#66a8ff]" />
                  <h3 className="mt-5 text-2xl font-black text-white">{service.title}</h3>
                  <p className="mt-3 leading-relaxed text-[#aab4c8]">{service.description}</p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <section id="work" className="border-b border-white/10 bg-[#050609] px-5 py-16 sm:px-8 lg:px-12">
        <div className="mx-auto max-w-7xl">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-sm font-black uppercase tracking-[0.24em] text-[#66a8ff]">{content.workEyebrow}</p>
              <h2 className="mt-3 text-3xl font-black text-white sm:text-4xl">{content.workHeadline}</h2>
            </div>
            <BadgeCheck className="hidden h-10 w-10 text-[#66a8ff] sm:block" />
          </div>
          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {featuredGallery.length ? featuredGallery.map((item, index) => (
              <article key={`${item.title}-${index}`} className="overflow-hidden rounded-lg border border-white/10 bg-white/[0.04]">
                <img src={item.image} alt={item.title || 'OurDesigns project'} className="aspect-[4/3] w-full object-cover" />
                <div className="p-5">
                  <p className="text-xl font-black text-white">{item.title || 'Featured Project'}</p>
                  <p className="mt-2 text-sm leading-relaxed text-white/55">{item.caption || 'Added from the OurDesigns admin panel.'}</p>
                </div>
              </article>
            )) : [1, 2, 3].map((item) => (
              <article key={item} className="overflow-hidden rounded-lg border border-white/10 bg-white/[0.04]">
                <VisualPlaceholder label="Project Photo" className="aspect-[4/3]" />
                <div className="p-5">
                  <p className="text-xl font-black text-white">{content.emptyWorkTitle}</p>
                  <p className="mt-2 text-sm leading-relaxed text-white/55">{content.emptyWorkDescription}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="team" className="border-b border-white/10 bg-[#07080d] px-5 py-16 sm:px-8 lg:px-12">
        <div className="mx-auto max-w-7xl">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-sm font-black uppercase tracking-[0.24em] text-[#66a8ff]">{content.teamEyebrow}</p>
              <h2 className="mt-3 text-3xl font-black text-white sm:text-4xl">{content.teamHeadline}</h2>
            </div>
            <Users className="hidden h-10 w-10 text-[#66a8ff] sm:block" />
          </div>
          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {content.leaders.map((person) => (
              <article key={person.name} className="overflow-hidden rounded-lg border border-white/10 bg-white/[0.04]">
                <div className="aspect-[4/3] overflow-hidden bg-[#0d1118]">
                  {site.teamPhotos[person.key] ? (
                    <img src={site.teamPhotos[person.key]} alt={person.name} className="h-full w-full object-cover" />
                  ) : (
                    <VisualPlaceholder label={person.name} />
                  )}
                </div>
                <div className="p-6">
                  <p className="text-2xl font-black text-white">{person.name}</p>
                  <p className="mt-2 inline-flex rounded-md bg-[#0070f3]/15 px-3 py-1 text-sm font-black uppercase tracking-[0.14em] text-[#66a8ff]">{person.role}</p>
                  <p className="mt-5 leading-relaxed text-[#aab4c8]">{person.focus}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="process" className="bg-[#050609] px-5 py-16 text-white sm:px-8 lg:px-12">
        <div className="mx-auto max-w-7xl">
          <p className="text-sm font-black uppercase tracking-[0.24em] text-[#66a8ff]">{content.processEyebrow}</p>
          <div className="mt-6 grid gap-5 md:grid-cols-4">
            {content.processSteps.map((step, index) => (
              <div key={step} className="rounded-lg border border-white/10 bg-white/[0.04] p-5">
                <p className="text-sm font-black text-[#66a8ff]">0{index + 1}</p>
                <h3 className="mt-3 text-2xl font-black">{step}</h3>
                <p className="mt-3 text-sm leading-relaxed text-white/50">{content.processDescription}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="start-project" className="border-t border-white/10 bg-[#07080d] px-5 py-16 text-white sm:px-8 lg:px-12">
        <div className="mx-auto grid max-w-7xl gap-8 lg:grid-cols-[0.8fr_1.2fr] lg:items-start">
          <div>
            <p className="text-sm font-black uppercase tracking-[0.24em] text-[#66a8ff]">{content.formEyebrow}</p>
            <h2 className="mt-3 text-3xl font-black text-white sm:text-4xl">{content.formHeadline}</h2>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-white/55">
              {content.formDescription}
            </p>
            <div className="mt-6 rounded-lg border border-[#66a8ff]/20 bg-[#0070f3]/10 p-5">
              <p className="font-black text-white">{content.formCardTitle}</p>
              <p className="mt-2 text-sm leading-relaxed text-white/55">
                {content.formCardDescription}
              </p>
            </div>
          </div>

          <form onSubmit={submitInquiry} className="rounded-lg border border-white/10 bg-white/[0.04] p-5 shadow-[0_24px_90px_rgba(0,0,0,0.35)]">
            <div className="grid gap-4 md:grid-cols-2">
              <label className="block">
                <span className="text-sm font-bold text-white/65">{content.formLabels.name}</span>
                <input value={inquiry.name} onChange={(event) => updateInquiry('name', event.target.value)} className="mt-2 h-11 w-full rounded-md border border-white/10 bg-black/30 px-3 text-white outline-none focus:border-[#66a8ff]" />
              </label>
              <label className="block">
                <span className="text-sm font-bold text-white/65">{content.formLabels.email}</span>
                <input type="email" value={inquiry.email} onChange={(event) => updateInquiry('email', event.target.value)} className="mt-2 h-11 w-full rounded-md border border-white/10 bg-black/30 px-3 text-white outline-none focus:border-[#66a8ff]" />
              </label>
              <label className="block">
                <span className="text-sm font-bold text-white/65">{content.formLabels.company}</span>
                <input value={inquiry.company} onChange={(event) => updateInquiry('company', event.target.value)} className="mt-2 h-11 w-full rounded-md border border-white/10 bg-black/30 px-3 text-white outline-none focus:border-[#66a8ff]" />
              </label>
              <label className="block">
                <span className="text-sm font-bold text-white/65">{content.formLabels.projectType}</span>
                <select value={inquiry.projectType} onChange={(event) => updateInquiry('projectType', event.target.value)} className="mt-2 h-11 w-full rounded-md border border-white/10 bg-black/30 px-3 text-white outline-none focus:border-[#66a8ff]">
                  {content.projectTypeOptions.map((option) => <option key={option}>{option}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="text-sm font-bold text-white/65">{content.formLabels.budget}</span>
                <input value={inquiry.budget} onChange={(event) => updateInquiry('budget', event.target.value)} placeholder={content.budgetPlaceholder} className="mt-2 h-11 w-full rounded-md border border-white/10 bg-black/30 px-3 text-white outline-none placeholder:text-white/25 focus:border-[#66a8ff]" />
              </label>
              <label className="block">
                <span className="text-sm font-bold text-white/65">{content.formLabels.timeline}</span>
                <input value={inquiry.timeline} onChange={(event) => updateInquiry('timeline', event.target.value)} placeholder={content.timelinePlaceholder} className="mt-2 h-11 w-full rounded-md border border-white/10 bg-black/30 px-3 text-white outline-none placeholder:text-white/25 focus:border-[#66a8ff]" />
              </label>
            </div>
            <label className="mt-4 block">
              <span className="text-sm font-bold text-white/65">{content.formLabels.message}</span>
              <textarea value={inquiry.message} onChange={(event) => updateInquiry('message', event.target.value)} className="mt-2 min-h-32 w-full rounded-md border border-white/10 bg-black/30 px-3 py-3 text-white outline-none focus:border-[#66a8ff]" />
            </label>
            <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <button type="submit" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md bg-[#0070f3] px-6 text-base font-black text-white transition hover:bg-[#328bf6]">
                <Send className="h-4 w-4" />
                {content.formSubmitLabel}
              </button>
              {formStatus ? <p className="text-sm font-bold text-[#a8d0ff]">{formStatus}</p> : null}
            </div>
          </form>
        </div>
      </section>
    </main>
  );
}
