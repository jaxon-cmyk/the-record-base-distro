import { useMemo, useState } from 'react';
import { Activity, ArrowUpRight, Briefcase, CheckCircle2, Clock3, DollarSign, Globe2, ImagePlus, LayoutDashboard, Mail, ShieldCheck, Trash2, Upload, Users } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { OUR_DESIGNS_STORAGE_KEY } from '../OurDesigns';

const leads = [
  { name: 'Artist portfolio rebuild', client: 'Music creator', budget: '$750', stage: 'Discovery', owner: 'Jaxon West' },
  { name: 'Restaurant launch site', client: 'Local business', budget: '$1.2K', stage: 'Design', owner: 'Roenix Anderson' },
  { name: 'Creator merch landing page', client: 'Creator brand', budget: '$500', stage: 'Proposal', owner: 'Jace West' },
];

const pipeline = [
  { label: 'New Leads', value: 8, icon: Mail },
  { label: 'Active Builds', value: 3, icon: LayoutDashboard },
  { label: 'Ready To Launch', value: 2, icon: Globe2 },
  { label: 'Monthly Target', value: '$5K', icon: DollarSign },
];

const leadership = [
  { key: 'jaxon', name: 'Jaxon West', title: 'Co CEO', access: 'Strategy and creative direction' },
  { key: 'roenix', name: 'Roenix Anderson', title: 'Co CEO', access: 'Operations and growth systems' },
  { key: 'jace', name: 'Jace West', title: 'COO', access: 'Delivery and project coordination' },
];

const defaultSite = {
  heroImage: '',
  gallery: [],
  teamPhotos: {},
  inquiries: [],
};

function readSiteSettings() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(OUR_DESIGNS_STORAGE_KEY) || '{}');
    return {
      ...defaultSite,
      ...parsed,
      gallery: Array.isArray(parsed.gallery) ? parsed.gallery : [],
      teamPhotos: parsed.teamPhotos && typeof parsed.teamPhotos === 'object' ? parsed.teamPhotos : {},
      inquiries: Array.isArray(parsed.inquiries) ? parsed.inquiries : [],
    };
  } catch {
    return defaultSite;
  }
}

function AdminCard({ title, icon: Icon, children, action }) {
  return (
    <section className="rounded-lg border border-white/10 bg-[#0b0f14]">
      <div className="flex flex-col gap-3 border-b border-white/10 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Icon className="h-5 w-5 text-[#66a8ff]" />
          <h2 className="text-xl font-black text-white">{title}</h2>
        </div>
        {action}
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export default function OurDesignsAdmin() {
  const [filter, setFilter] = useState('all');
  const [site, setSite] = useState(() => readSiteSettings());
  const [galleryDraft, setGalleryDraft] = useState({ title: '', caption: '' });
  const [message, setMessage] = useState('');
  const inquiries = site.inquiries || [];
  const visibleLeads = useMemo(() => (
    filter === 'all' ? leads : leads.filter((lead) => lead.stage.toLowerCase() === filter)
  ), [filter]);

  const saveSite = (next) => {
    setSite(next);
    window.localStorage.setItem(OUR_DESIGNS_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event('ourdesigns:update'));
    setMessage('OurDesigns site updated.');
    window.setTimeout(() => setMessage(''), 2500);
  };

  const handleHeroUpload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const heroImage = await fileToDataUrl(file);
    saveSite({ ...site, heroImage });
  };

  const handleTeamUpload = async (personKey, event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const image = await fileToDataUrl(file);
    saveSite({
      ...site,
      teamPhotos: {
        ...site.teamPhotos,
        [personKey]: image,
      },
    });
  };

  const handleGalleryUpload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const image = await fileToDataUrl(file);
    const nextItem = {
      image,
      title: galleryDraft.title.trim() || 'Featured Project',
      caption: galleryDraft.caption.trim() || 'A new OurDesigns project image.',
    };
    saveSite({ ...site, gallery: [nextItem, ...site.gallery].slice(0, 12) });
    setGalleryDraft({ title: '', caption: '' });
  };

  const removeGalleryItem = (index) => {
    saveSite({ ...site, gallery: site.gallery.filter((_, itemIndex) => itemIndex !== index) });
  };

  const clearHero = () => saveSite({ ...site, heroImage: '' });
  const clearTeamPhoto = (personKey) => {
    const nextPhotos = { ...site.teamPhotos };
    delete nextPhotos[personKey];
    saveSite({ ...site, teamPhotos: nextPhotos });
  };

  const updateInquiryStatus = (inquiryId, status) => {
    saveSite({
      ...site,
      inquiries: inquiries.map((item) => (
        item.id === inquiryId ? { ...item, status } : item
      )),
    });
  };

  const removeInquiry = (inquiryId) => {
    saveSite({
      ...site,
      inquiries: inquiries.filter((item) => item.id !== inquiryId),
    });
  };

  const formatInquiryDate = (value) => {
    if (!value) return 'Not recorded';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? 'Not recorded' : date.toLocaleString();
  };

  return (
    <Layout>
      <main className="mx-auto max-w-[1500px] text-white">
        <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-sm font-black uppercase tracking-[0.24em] text-[#66a8ff]">OurDesigns Admin</p>
            <h1 className="mt-3 text-4xl font-black text-white sm:text-5xl">Website studio command panel</h1>
            <p className="mt-4 max-w-3xl text-lg leading-relaxed text-white/60">
              Manage OurDesigns project inquiries, leadership, service packages, and the photos shown on the public site.
            </p>
            {message ? <p className="mt-3 text-sm font-bold text-emerald-300">{message}</p> : null}
          </div>
          <a
            href="/ourdesigns"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-white/10 bg-white/[0.04] px-4 text-sm font-bold text-white transition hover:bg-white/[0.08]"
          >
            Public Site
            <ArrowUpRight className="h-4 w-4" />
          </a>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {pipeline.map((item) => {
            const Icon = item.icon;
            const displayValue = item.label === 'New Leads' ? inquiries.filter((inquiry) => (inquiry.status || 'New') === 'New').length : item.value;
            return (
              <div key={item.label} className="rounded-lg border border-white/10 bg-white/[0.04] p-5">
                <div className="flex items-center justify-between">
                  <Icon className="h-5 w-5 text-[#66a8ff]" />
                  <span className="rounded-md bg-[#0070f3]/15 px-2 py-1 text-xs font-black uppercase tracking-[0.14em] text-[#66a8ff]">Live</span>
                </div>
                <p className="mt-5 text-4xl font-black text-white">{displayValue}</p>
                <p className="mt-2 text-sm font-bold text-white/55">{item.label}</p>
              </div>
            );
          })}
        </div>

        <div className="mt-6">
          <AdminCard title="Project Inquiries" icon={Mail}>
            {inquiries.length ? (
              <div className="grid gap-4">
                {inquiries.map((inquiry) => (
                  <article key={inquiry.id} className="rounded-lg border border-white/10 bg-white/[0.04] p-4">
                    <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-xl font-black text-white">{inquiry.name}</p>
                          <span className="rounded-md bg-[#0070f3]/15 px-2 py-1 text-xs font-black uppercase tracking-[0.14em] text-[#66a8ff]">{inquiry.status || 'New'}</span>
                        </div>
                        <p className="mt-1 text-sm font-bold text-white/55">{inquiry.email}</p>
                        <p className="mt-3 text-sm text-white/45">
                          {inquiry.company || 'No brand listed'} / {inquiry.projectType || 'Project'} / {inquiry.budget || 'Budget TBD'} / {inquiry.timeline || 'Timeline TBD'}
                        </p>
                        <p className="mt-4 max-w-4xl whitespace-pre-wrap text-sm leading-relaxed text-white/70">{inquiry.message}</p>
                        <p className="mt-3 text-xs font-bold uppercase tracking-[0.14em] text-white/35">{formatInquiryDate(inquiry.createdAt)}</p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {['New', 'Contacted', 'Proposal', 'Closed'].map((status) => (
                          <button
                            key={status}
                            type="button"
                            onClick={() => updateInquiryStatus(inquiry.id, status)}
                            className={`min-h-9 rounded-md px-3 text-xs font-black uppercase tracking-[0.12em] transition ${inquiry.status === status || (!inquiry.status && status === 'New') ? 'bg-[#0070f3] text-white' : 'border border-white/10 bg-black/20 text-white/55 hover:bg-white/[0.06]'}`}
                          >
                            {status}
                          </button>
                        ))}
                        <button type="button" onClick={() => removeInquiry(inquiry.id)} className="inline-flex min-h-9 items-center gap-2 rounded-md border border-white/10 px-3 text-xs font-bold text-white/55 hover:bg-white/[0.06]">
                          <Trash2 className="h-3.5 w-3.5" />
                          Remove
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-white/15 bg-black/20 p-8 text-center">
                <p className="text-lg font-black text-white">No project inquiries yet</p>
                <p className="mt-2 text-sm text-white/45">When someone submits the Start Project form on /ourdesigns, it will show up here.</p>
              </div>
            )}
          </AdminCard>
        </div>

        <div className="mt-6 grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
          <AdminCard title="Site Photos" icon={ImagePlus}>
            <div className="grid gap-5 lg:grid-cols-2">
              <div className="rounded-lg border border-white/10 bg-white/[0.04] p-4">
                <div className="aspect-[4/3] overflow-hidden rounded-md bg-black/30">
                  {site.heroImage ? (
                    <img src={site.heroImage} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full items-center justify-center text-sm font-bold text-white/35">No hero photo yet</div>
                  )}
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-md bg-[#0070f3] px-4 text-sm font-bold text-white transition hover:bg-[#328bf6]">
                    <Upload className="h-4 w-4" />
                    Upload Hero
                    <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleHeroUpload} />
                  </label>
                  {site.heroImage ? (
                    <button type="button" onClick={clearHero} className="inline-flex min-h-10 items-center gap-2 rounded-md border border-white/10 px-4 text-sm font-bold text-white/70 hover:bg-white/[0.06]">
                      <Trash2 className="h-4 w-4" />
                      Remove
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="rounded-lg border border-white/10 bg-white/[0.04] p-4">
                <div className="grid gap-3">
                  <input
                    value={galleryDraft.title}
                    onChange={(event) => setGalleryDraft((current) => ({ ...current, title: event.target.value }))}
                    placeholder="Project title"
                    className="h-11 rounded-md border border-white/10 bg-black/30 px-3 text-sm text-white outline-none focus:border-[#66a8ff]"
                  />
                  <textarea
                    value={galleryDraft.caption}
                    onChange={(event) => setGalleryDraft((current) => ({ ...current, caption: event.target.value }))}
                    placeholder="Short caption"
                    className="min-h-24 rounded-md border border-white/10 bg-black/30 px-3 py-3 text-sm text-white outline-none focus:border-[#66a8ff]"
                  />
                  <label className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-md bg-white text-sm font-black text-black transition hover:bg-white/90">
                    <ImagePlus className="h-4 w-4" />
                    Add Gallery Photo
                    <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleGalleryUpload} />
                  </label>
                </div>
              </div>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {site.gallery.map((item, index) => (
                <div key={`${item.title}-${index}`} className="overflow-hidden rounded-md border border-white/10 bg-black/25">
                  <img src={item.image} alt="" className="aspect-[4/3] w-full object-cover" />
                  <div className="p-3">
                    <p className="font-black text-white">{item.title}</p>
                    <p className="mt-1 line-clamp-2 text-xs text-white/45">{item.caption}</p>
                    <button type="button" onClick={() => removeGalleryItem(index)} className="mt-3 inline-flex h-8 items-center gap-2 rounded-md border border-white/10 px-3 text-xs font-bold text-white/60 hover:bg-white/[0.06]">
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </AdminCard>

          <AdminCard title="Leadership Photos" icon={Users}>
            <div className="grid gap-4">
              {leadership.map((person) => (
                <div key={person.key} className="grid gap-4 rounded-lg border border-white/10 bg-white/[0.04] p-4 sm:grid-cols-[96px_1fr]">
                  <div className="h-24 w-24 overflow-hidden rounded-md bg-black/35">
                    {site.teamPhotos[person.key] ? (
                      <img src={site.teamPhotos[person.key]} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full items-center justify-center text-xs font-bold text-white/30">Photo</div>
                    )}
                  </div>
                  <div>
                    <p className="font-black text-white">{person.name}</p>
                    <p className="mt-1 text-sm font-bold text-[#66a8ff]">{person.title}</p>
                    <p className="mt-2 text-sm leading-relaxed text-white/45">{person.access}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-md border border-white/10 px-3 text-xs font-bold text-white/75 hover:bg-white/[0.06]">
                        <Upload className="h-3.5 w-3.5" />
                        Upload
                        <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(event) => handleTeamUpload(person.key, event)} />
                      </label>
                      {site.teamPhotos[person.key] ? (
                        <button type="button" onClick={() => clearTeamPhoto(person.key)} className="inline-flex min-h-9 items-center gap-2 rounded-md border border-white/10 px-3 text-xs font-bold text-white/55 hover:bg-white/[0.06]">
                          <Trash2 className="h-3.5 w-3.5" />
                          Remove
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </AdminCard>
        </div>

        <div className="mt-6 grid gap-6 xl:grid-cols-[1.35fr_0.65fr]">
          <AdminCard title="Lead Pipeline" icon={Briefcase}>
            <div className="mb-5 flex flex-wrap gap-2">
              {['all', 'proposal', 'discovery', 'design'].map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setFilter(item)}
                  className={`min-h-10 rounded-md px-4 text-sm font-bold capitalize transition ${filter === item ? 'bg-[#0070f3] text-white' : 'border border-white/10 bg-white/[0.04] text-white/65 hover:bg-white/[0.08] hover:text-white'}`}
                >
                  {item}
                </button>
              ))}
            </div>
            <div className="overflow-x-auto rounded-lg border border-white/10">
              <div className="min-w-[760px]">
                <div className="grid grid-cols-[1.2fr_0.8fr_0.5fr_0.7fr] gap-3 border-b border-white/10 bg-white/[0.04] px-4 py-3 text-xs font-black uppercase tracking-[0.16em] text-white/45">
                  <span>Project</span>
                  <span>Owner</span>
                  <span>Budget</span>
                  <span>Stage</span>
                </div>
                {visibleLeads.map((lead) => (
                  <div key={lead.name} className="grid grid-cols-[1.2fr_0.8fr_0.5fr_0.7fr] gap-3 border-b border-white/10 px-4 py-4 last:border-b-0">
                    <div>
                      <p className="font-black text-white">{lead.name}</p>
                      <p className="mt-1 text-sm text-white/45">{lead.client}</p>
                    </div>
                    <p className="text-sm font-bold text-white/70">{lead.owner}</p>
                    <p className="text-sm font-black text-[#66a8ff]">{lead.budget}</p>
                    <span className="h-fit rounded-md border border-white/10 bg-white/[0.04] px-3 py-1 text-xs font-black uppercase tracking-[0.12em] text-white/60">{lead.stage}</span>
                  </div>
                ))}
              </div>
            </div>
          </AdminCard>

          <AdminCard title="Operations" icon={Activity}>
            <div className="grid gap-3">
              {[
                { label: 'Inquiry response SLA', value: '24 hours', icon: Clock3 },
                { label: 'Quality review', value: 'Required before launch', icon: ShieldCheck },
                { label: 'Client handoff', value: 'Checklist ready', icon: CheckCircle2 },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.label} className="flex items-center gap-3 rounded-md bg-white/[0.04] p-3">
                    <Icon className="h-4 w-4 text-[#66a8ff]" />
                    <div>
                      <p className="text-sm font-black text-white">{item.label}</p>
                      <p className="text-sm text-white/50">{item.value}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </AdminCard>
        </div>
      </main>
    </Layout>
  );
}
