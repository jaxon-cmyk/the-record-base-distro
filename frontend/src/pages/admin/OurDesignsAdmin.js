import { useMemo, useState } from 'react';
import { Activity, ArrowUpRight, Briefcase, CheckCircle2, Clock3, DollarSign, Globe2, ImagePlus, LayoutDashboard, Mail, ShieldCheck, Trash2, Upload, Users } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { OUR_DESIGNS_DEFAULT_CONTENT, OUR_DESIGNS_STORAGE_KEY, mergeOurDesignsContent } from '../OurDesigns';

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

const defaultSite = {
  content: OUR_DESIGNS_DEFAULT_CONTENT,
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
      content: mergeOurDesignsContent(parsed.content),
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

function TextField({ label, value, onChange, textarea = false }) {
  const Component = textarea ? 'textarea' : 'input';
  return (
    <label className="block">
      <span className="text-sm font-bold text-white/60">{label}</span>
      <Component
        value={value || ''}
        onChange={(event) => onChange(event.target.value)}
        className={`mt-2 w-full rounded-md border border-white/10 bg-black/30 px-3 text-sm text-white outline-none focus:border-[#66a8ff] ${textarea ? 'min-h-24 py-3' : 'h-11'}`}
      />
    </label>
  );
}

function fileToCompressedDataUrl(file, maxSize = 1600, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(image.width, image.height));
        const width = Math.max(1, Math.round(image.width * scale));
        const height = Math.max(1, Math.round(image.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      image.onerror = () => resolve(reader.result);
      image.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export default function OurDesignsAdmin() {
  const [filter, setFilter] = useState('all');
  const [site, setSite] = useState(() => readSiteSettings());
  const [photoDraft, setPhotoDraft] = useState(() => ({
    heroImage: site.heroImage || '',
    gallery: site.gallery || [],
    teamPhotos: site.teamPhotos || {},
  }));
  const [galleryDraft, setGalleryDraft] = useState({ title: '', caption: '' });
  const [message, setMessage] = useState('');
  const [photoMessage, setPhotoMessage] = useState('');
  const content = mergeOurDesignsContent(site.content);
  const inquiries = site.inquiries || [];
  const visibleLeads = useMemo(() => (
    filter === 'all' ? leads : leads.filter((lead) => lead.stage.toLowerCase() === filter)
  ), [filter]);

  const saveSite = (next) => {
    try {
      window.localStorage.setItem(OUR_DESIGNS_STORAGE_KEY, JSON.stringify(next));
      setSite(next);
      window.dispatchEvent(new Event('ourdesigns:update'));
      setMessage('OurDesigns site updated.');
      window.setTimeout(() => setMessage(''), 2500);
      return true;
    } catch (error) {
      setMessage('Could not save. Try using smaller photos or removing a few gallery images.');
      window.setTimeout(() => setMessage(''), 5000);
      return false;
    }
  };

  const saveContent = (nextContent) => {
    saveSite({ ...site, content: mergeOurDesignsContent(nextContent) });
  };

  const updateContentField = (field, value) => {
    saveContent({ ...content, [field]: value });
  };

  const updateFormLabel = (field, value) => {
    saveContent({ ...content, formLabels: { ...content.formLabels, [field]: value } });
  };

  const updateArrayValue = (field, index, value) => {
    const next = [...(content[field] || [])];
    next[index] = value;
    saveContent({ ...content, [field]: next });
  };

  const updateArrayItem = (field, index, itemField, value) => {
    const next = [...(content[field] || [])];
    next[index] = { ...next[index], [itemField]: value };
    saveContent({ ...content, [field]: next });
  };

  const addArrayValue = (field, value) => {
    saveContent({ ...content, [field]: [...(content[field] || []), value] });
  };

  const removeArrayIndex = (field, index) => {
    saveContent({ ...content, [field]: (content[field] || []).filter((_, itemIndex) => itemIndex !== index) });
  };

  const resetContent = () => {
    saveContent(OUR_DESIGNS_DEFAULT_CONTENT);
  };

  const handleHeroUpload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setPhotoMessage('Preparing hero photo...');
    const heroImage = await fileToCompressedDataUrl(file);
    setPhotoDraft((current) => ({ ...current, heroImage }));
    setPhotoMessage('Hero photo staged. Click Save Photos to publish it.');
  };

  const handleTeamUpload = async (personKey, event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setPhotoMessage('Preparing team photo...');
    const image = await fileToCompressedDataUrl(file, 1200, 0.82);
    setPhotoDraft((current) => ({
      ...current,
      teamPhotos: {
        ...current.teamPhotos,
        [personKey]: image,
      },
    }));
    setPhotoMessage('Team photo staged. Click Save Photos to publish it.');
  };

  const handleGalleryUpload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setPhotoMessage('Preparing gallery photo...');
    const image = await fileToCompressedDataUrl(file);
    const nextItem = {
      image,
      title: galleryDraft.title.trim() || 'Featured Project',
      caption: galleryDraft.caption.trim() || 'A new OurDesigns project image.',
    };
    setPhotoDraft((current) => ({ ...current, gallery: [nextItem, ...current.gallery].slice(0, 12) }));
    setGalleryDraft({ title: '', caption: '' });
    setPhotoMessage('Gallery photo staged. Click Save Photos to publish it.');
  };

  const removeGalleryItem = (index) => {
    setPhotoDraft((current) => ({
      ...current,
      gallery: current.gallery.filter((_, itemIndex) => itemIndex !== index),
    }));
    setPhotoMessage('Gallery change staged. Click Save Photos to publish it.');
  };

  const clearHero = () => {
    setPhotoDraft((current) => ({ ...current, heroImage: '' }));
    setPhotoMessage('Hero photo removal staged. Click Save Photos to publish it.');
  };

  const clearTeamPhoto = (personKey) => {
    const nextPhotos = { ...photoDraft.teamPhotos };
    delete nextPhotos[personKey];
    setPhotoDraft((current) => ({ ...current, teamPhotos: nextPhotos }));
    setPhotoMessage('Team photo removal staged. Click Save Photos to publish it.');
  };

  const savePhotos = () => {
    const saved = saveSite({
      ...site,
      heroImage: photoDraft.heroImage,
      gallery: photoDraft.gallery,
      teamPhotos: photoDraft.teamPhotos,
    });
    if (saved) {
      setPhotoMessage('Photos saved and published.');
      window.setTimeout(() => setPhotoMessage(''), 3000);
    } else {
      setPhotoMessage('Photos did not save. Try smaller images or remove a few gallery photos.');
      window.setTimeout(() => setPhotoMessage(''), 5000);
    }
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
          <AdminCard
            title="Site Copy & Structure"
            icon={LayoutDashboard}
            action={(
              <button type="button" onClick={resetContent} className="inline-flex min-h-10 items-center rounded-md border border-white/10 px-4 text-sm font-bold text-white/65 hover:bg-white/[0.06]">
                Reset Copy
              </button>
            )}
          >
            <div className="grid gap-6">
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                <TextField label="Brand name" value={content.brandName} onChange={(value) => updateContentField('brandName', value)} />
                <TextField label="Header button" value={content.startButtonLabel} onChange={(value) => updateContentField('startButtonLabel', value)} />
                <TextField label="Hero badge" value={content.heroBadge} onChange={(value) => updateContentField('heroBadge', value)} />
                <TextField label="Hero headline" value={content.heroHeadline} onChange={(value) => updateContentField('heroHeadline', value)} textarea />
                <TextField label="Hero description" value={content.heroDescription} onChange={(value) => updateContentField('heroDescription', value)} textarea />
                <div className="grid gap-4">
                  <TextField label="Primary CTA" value={content.heroPrimaryCta} onChange={(value) => updateContentField('heroPrimaryCta', value)} />
                  <TextField label="Secondary CTA" value={content.heroSecondaryCta} onChange={(value) => updateContentField('heroSecondaryCta', value)} />
                </div>
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-lg border border-white/10 bg-white/[0.03] p-4">
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-black text-white">Navigation</p>
                    <button type="button" onClick={() => addArrayValue('navItems', { label: 'New Link', href: '#' })} className="rounded-md bg-white px-3 py-2 text-xs font-black text-black">Add</button>
                  </div>
                  <div className="mt-4 grid gap-3">
                    {content.navItems.map((item, index) => (
                      <div key={`${item.label}-${index}`} className="grid gap-2 rounded-md bg-black/25 p-3 sm:grid-cols-[1fr_1fr_auto]">
                        <input value={item.label || ''} onChange={(event) => updateArrayItem('navItems', index, 'label', event.target.value)} className="h-10 rounded-md border border-white/10 bg-black/30 px-3 text-sm text-white outline-none focus:border-[#66a8ff]" />
                        <input value={item.href || ''} onChange={(event) => updateArrayItem('navItems', index, 'href', event.target.value)} className="h-10 rounded-md border border-white/10 bg-black/30 px-3 text-sm text-white outline-none focus:border-[#66a8ff]" />
                        <button type="button" onClick={() => removeArrayIndex('navItems', index)} className="rounded-md border border-white/10 px-3 text-xs font-bold text-white/55 hover:bg-white/[0.06]">Remove</button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-lg border border-white/10 bg-white/[0.03] p-4">
                  <p className="font-black text-white">Hero chips and steps</p>
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <div className="grid gap-2">
                      <p className="text-xs font-black uppercase tracking-[0.14em] text-white/35">Proof chips</p>
                      {content.proofPoints.map((item, index) => (
                        <div key={`${item}-${index}`} className="flex gap-2">
                          <input value={item} onChange={(event) => updateArrayValue('proofPoints', index, event.target.value)} className="h-10 min-w-0 flex-1 rounded-md border border-white/10 bg-black/30 px-3 text-sm text-white outline-none focus:border-[#66a8ff]" />
                          <button type="button" onClick={() => removeArrayIndex('proofPoints', index)} className="rounded-md border border-white/10 px-3 text-xs font-bold text-white/55">Remove</button>
                        </div>
                      ))}
                      <button type="button" onClick={() => addArrayValue('proofPoints', 'New chip')} className="min-h-9 rounded-md bg-white text-xs font-black text-black">Add Chip</button>
                    </div>
                    <div className="grid gap-2">
                      <p className="text-xs font-black uppercase tracking-[0.14em] text-white/35">Hero steps</p>
                      {content.heroSteps.map((item, index) => (
                        <div key={`${item}-${index}`} className="flex gap-2">
                          <input value={item} onChange={(event) => updateArrayValue('heroSteps', index, event.target.value)} className="h-10 min-w-0 flex-1 rounded-md border border-white/10 bg-black/30 px-3 text-sm text-white outline-none focus:border-[#66a8ff]" />
                          <button type="button" onClick={() => removeArrayIndex('heroSteps', index)} className="rounded-md border border-white/10 px-3 text-xs font-bold text-white/55">Remove</button>
                        </div>
                      ))}
                      <button type="button" onClick={() => addArrayValue('heroSteps', 'New step')} className="min-h-9 rounded-md bg-white text-xs font-black text-black">Add Step</button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-white/10 bg-white/[0.03] p-4">
                <div className="grid gap-4 md:grid-cols-2">
                  <TextField label="Services eyebrow" value={content.servicesEyebrow} onChange={(value) => updateContentField('servicesEyebrow', value)} />
                  <TextField label="Services headline" value={content.servicesHeadline} onChange={(value) => updateContentField('servicesHeadline', value)} />
                </div>
                <div className="mt-4 grid gap-3">
                  {content.services.map((service, index) => (
                    <div key={`${service.title}-${index}`} className="grid gap-3 rounded-md bg-black/25 p-3 md:grid-cols-[0.8fr_1.2fr_auto]">
                      <input value={service.title || ''} onChange={(event) => updateArrayItem('services', index, 'title', event.target.value)} className="h-10 rounded-md border border-white/10 bg-black/30 px-3 text-sm text-white outline-none focus:border-[#66a8ff]" />
                      <input value={service.description || ''} onChange={(event) => updateArrayItem('services', index, 'description', event.target.value)} className="h-10 rounded-md border border-white/10 bg-black/30 px-3 text-sm text-white outline-none focus:border-[#66a8ff]" />
                      <button type="button" onClick={() => removeArrayIndex('services', index)} className="rounded-md border border-white/10 px-3 text-xs font-bold text-white/55 hover:bg-white/[0.06]">Remove</button>
                    </div>
                  ))}
                  <button type="button" onClick={() => addArrayValue('services', { title: 'New Service', description: 'Describe this offer.' })} className="min-h-10 rounded-md bg-white text-sm font-black text-black">Add Service</button>
                </div>
              </div>

              <div className="rounded-lg border border-white/10 bg-white/[0.03] p-4">
                <div className="grid gap-4 md:grid-cols-2">
                  <TextField label="Work eyebrow" value={content.workEyebrow} onChange={(value) => updateContentField('workEyebrow', value)} />
                  <TextField label="Work headline" value={content.workHeadline} onChange={(value) => updateContentField('workHeadline', value)} />
                  <TextField label="Empty work title" value={content.emptyWorkTitle} onChange={(value) => updateContentField('emptyWorkTitle', value)} />
                  <TextField label="Empty work description" value={content.emptyWorkDescription} onChange={(value) => updateContentField('emptyWorkDescription', value)} />
                </div>
              </div>

              <div className="rounded-lg border border-white/10 bg-white/[0.03] p-4">
                <div className="grid gap-4 md:grid-cols-2">
                  <TextField label="Team eyebrow" value={content.teamEyebrow} onChange={(value) => updateContentField('teamEyebrow', value)} />
                  <TextField label="Team headline" value={content.teamHeadline} onChange={(value) => updateContentField('teamHeadline', value)} />
                </div>
                <div className="mt-4 grid gap-3">
                  {content.leaders.map((leader, index) => (
                    <div key={`${leader.key}-${index}`} className="grid gap-3 rounded-md bg-black/25 p-3 lg:grid-cols-[0.6fr_0.5fr_1.2fr_auto]">
                      <input value={leader.name || ''} onChange={(event) => updateArrayItem('leaders', index, 'name', event.target.value)} className="h-10 rounded-md border border-white/10 bg-black/30 px-3 text-sm text-white outline-none focus:border-[#66a8ff]" />
                      <input value={leader.role || ''} onChange={(event) => updateArrayItem('leaders', index, 'role', event.target.value)} className="h-10 rounded-md border border-white/10 bg-black/30 px-3 text-sm text-white outline-none focus:border-[#66a8ff]" />
                      <input value={leader.focus || ''} onChange={(event) => updateArrayItem('leaders', index, 'focus', event.target.value)} className="h-10 rounded-md border border-white/10 bg-black/30 px-3 text-sm text-white outline-none focus:border-[#66a8ff]" />
                      <button type="button" onClick={() => removeArrayIndex('leaders', index)} className="rounded-md border border-white/10 px-3 text-xs font-bold text-white/55 hover:bg-white/[0.06]">Remove</button>
                    </div>
                  ))}
                  <button type="button" onClick={() => addArrayValue('leaders', { key: `leader-${Date.now()}`, name: 'New Leader', role: 'Role', focus: 'Focus area' })} className="min-h-10 rounded-md bg-white text-sm font-black text-black">Add Leader</button>
                </div>
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-lg border border-white/10 bg-white/[0.03] p-4">
                  <TextField label="Process eyebrow" value={content.processEyebrow} onChange={(value) => updateContentField('processEyebrow', value)} />
                  <div className="mt-4 grid gap-2">
                    {content.processSteps.map((item, index) => (
                      <div key={`${item}-${index}`} className="flex gap-2">
                        <input value={item} onChange={(event) => updateArrayValue('processSteps', index, event.target.value)} className="h-10 min-w-0 flex-1 rounded-md border border-white/10 bg-black/30 px-3 text-sm text-white outline-none focus:border-[#66a8ff]" />
                        <button type="button" onClick={() => removeArrayIndex('processSteps', index)} className="rounded-md border border-white/10 px-3 text-xs font-bold text-white/55">Remove</button>
                      </div>
                    ))}
                    <button type="button" onClick={() => addArrayValue('processSteps', 'New process step')} className="min-h-9 rounded-md bg-white text-xs font-black text-black">Add Process Step</button>
                  </div>
                  <div className="mt-4">
                    <TextField label="Process card description" value={content.processDescription} onChange={(value) => updateContentField('processDescription', value)} textarea />
                  </div>
                </div>

                <div className="rounded-lg border border-white/10 bg-white/[0.03] p-4">
                  <div className="grid gap-4">
                    <TextField label="Form eyebrow" value={content.formEyebrow} onChange={(value) => updateContentField('formEyebrow', value)} />
                    <TextField label="Form headline" value={content.formHeadline} onChange={(value) => updateContentField('formHeadline', value)} />
                    <TextField label="Form description" value={content.formDescription} onChange={(value) => updateContentField('formDescription', value)} textarea />
                    <TextField label="Form card title" value={content.formCardTitle} onChange={(value) => updateContentField('formCardTitle', value)} />
                    <TextField label="Form card description" value={content.formCardDescription} onChange={(value) => updateContentField('formCardDescription', value)} textarea />
                    <TextField label="Submit button" value={content.formSubmitLabel} onChange={(value) => updateContentField('formSubmitLabel', value)} />
                    <div className="grid gap-3 rounded-md border border-white/10 bg-black/20 p-3">
                      <p className="text-xs font-black uppercase tracking-[0.14em] text-white/35">Form labels</p>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <TextField label="Name label" value={content.formLabels.name} onChange={(value) => updateFormLabel('name', value)} />
                        <TextField label="Email label" value={content.formLabels.email} onChange={(value) => updateFormLabel('email', value)} />
                        <TextField label="Company label" value={content.formLabels.company} onChange={(value) => updateFormLabel('company', value)} />
                        <TextField label="Project type label" value={content.formLabels.projectType} onChange={(value) => updateFormLabel('projectType', value)} />
                        <TextField label="Budget label" value={content.formLabels.budget} onChange={(value) => updateFormLabel('budget', value)} />
                        <TextField label="Timeline label" value={content.formLabels.timeline} onChange={(value) => updateFormLabel('timeline', value)} />
                      </div>
                      <TextField label="Message label" value={content.formLabels.message} onChange={(value) => updateFormLabel('message', value)} />
                      <TextField label="Budget placeholder" value={content.budgetPlaceholder} onChange={(value) => updateContentField('budgetPlaceholder', value)} />
                      <TextField label="Timeline placeholder" value={content.timelinePlaceholder} onChange={(value) => updateContentField('timelinePlaceholder', value)} />
                      <TextField
                        label="Project type options (comma separated)"
                        value={content.projectTypeOptions.join(', ')}
                        onChange={(value) => updateContentField('projectTypeOptions', value.split(',').map((item) => item.trim()).filter(Boolean))}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </AdminCard>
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
          <AdminCard
            title="Site Photos"
            icon={ImagePlus}
            action={(
              <button type="button" onClick={savePhotos} className="inline-flex min-h-10 items-center gap-2 rounded-md bg-[#0070f3] px-4 text-sm font-black text-white hover:bg-[#328bf6]">
                <CheckCircle2 className="h-4 w-4" />
                Save Photos
              </button>
            )}
          >
            {photoMessage ? <p className="mb-4 text-sm font-bold text-[#a8d0ff]">{photoMessage}</p> : null}
            <div className="grid gap-5 lg:grid-cols-2">
              <div className="rounded-lg border border-white/10 bg-white/[0.04] p-4">
                <div className="aspect-[4/3] overflow-hidden rounded-md bg-black/30">
                  {photoDraft.heroImage ? (
                    <img src={photoDraft.heroImage} alt="" className="h-full w-full object-cover" />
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
                  {photoDraft.heroImage ? (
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
              {photoDraft.gallery.map((item, index) => (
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
              {content.leaders.map((person) => (
                <div key={person.key} className="grid gap-4 rounded-lg border border-white/10 bg-white/[0.04] p-4 sm:grid-cols-[96px_1fr]">
                  <div className="h-24 w-24 overflow-hidden rounded-md bg-black/35">
                    {photoDraft.teamPhotos[person.key] ? (
                      <img src={photoDraft.teamPhotos[person.key]} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full items-center justify-center text-xs font-bold text-white/30">Photo</div>
                    )}
                  </div>
                  <div>
                    <p className="font-black text-white">{person.name}</p>
                    <p className="mt-1 text-sm font-bold text-[#66a8ff]">{person.role}</p>
                    <p className="mt-2 text-sm leading-relaxed text-white/45">{person.focus}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-md border border-white/10 px-3 text-xs font-bold text-white/75 hover:bg-white/[0.06]">
                        <Upload className="h-3.5 w-3.5" />
                        Upload
                        <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(event) => handleTeamUpload(person.key, event)} />
                      </label>
                      {photoDraft.teamPhotos[person.key] ? (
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
