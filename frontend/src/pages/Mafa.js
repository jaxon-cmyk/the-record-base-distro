import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowRight, Building2, CheckCircle2, FileWarning, Fingerprint, Loader2, Newspaper, Radar, ShieldCheck } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { SiteFooter } from '../components/SiteFooter';
import { publicAPI } from '../lib/api';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { createBreadcrumbSchema } from '../lib/seo';

const fallbackLeadership = [
  {
    id: 'systems-director',
    name: 'Jaxon West',
    title: 'Chief Executive & Systems Architect',
    category: 'Executive Directorate',
    description: 'Directs MAFA database architecture, enterprise routing, governance planning, and network integrity policy.',
    featured: true,
  },
  {
    id: 'waveform-seat',
    name: 'Waveform Telemetry Engine',
    title: 'Algorithmic Council Seat 01',
    category: 'Technical Governance',
    description: 'Maps audio structures against fingerprint intelligence and flags high-correlation copyright or manipulation risk.',
  },
  {
    id: 'kyc-seat',
    name: 'Gateway KYC Identity Ledger',
    title: 'Algorithmic Council Seat 02',
    category: 'Technical Governance',
    description: 'Maintains organization and operator verification standards for trusted network access.',
  },
  {
    id: 'webhook-seat',
    name: 'Telemetry Webhook Monitor',
    title: 'Algorithmic Council Seat 03',
    category: 'Technical Governance',
    description: 'Reviews velocity spikes, loop patterns, and retention anomalies tied to artificial streaming behavior.',
  },
];

const fallbackInitiatives = [
  {
    id: 'waveform-review',
    name: '75% Waveform Review Standard',
    title: 'Audio similarity and duplicate-loop detection',
    category: 'Audio Integrity',
    description: 'A review framework for suspicious waveform correlation, speed-altered reuse, and royalty-manipulation loops before delivery.',
    featured: true,
  },
  {
    id: 'metadata-hygiene',
    name: 'Metadata Hygiene Controls',
    title: 'Impersonation and recycled-code prevention',
    category: 'Metadata',
    description: 'Guidelines for detecting misleading artist names, keyword-stuffed titles, duplicate identifiers, and malformed release records.',
  },
  {
    id: 'telemetry-monitoring',
    name: 'Streaming Telemetry Monitoring',
    title: 'Velocity and retention anomaly review',
    category: 'Network Integrity',
    description: 'Initiatives focused on stream spikes, unnatural loop patterns, playlist abuse, and retention signals that can indicate manipulation.',
  },
];

const navItems = [
  ['#about', 'About Us'],
  ['#initiatives', 'Initiatives'],
  ['#news', 'News'],
  ['#members', 'Members'],
  ['#partners', 'Partners'],
];

const defaultMembers = [
  'The Record Base',
  'Independent Labels',
  'Catalog Operators',
  'Rights Administrators',
  'Music Developers',
];

const defaultPartners = [
  'Fingerprint Registries',
  'Metadata Systems',
  'Compliance Providers',
  'Rights Databases',
  'Delivery Rails',
];

function MafaMark() {
  return (
    <Link to="/mafa" className="flex items-center gap-3">
      <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/15 bg-white/5">
        <ShieldCheck className="h-6 w-6 text-white" />
      </div>
      <div>
        <div className="font-unbounded text-3xl font-black leading-none tracking-tight text-white">MAFA</div>
        <div className="mt-1 text-[9px] font-semibold uppercase tracking-[0.16em] text-gray-400">Music Anti-Fraud Agency</div>
      </div>
    </Link>
  );
}

function FloatingNav() {
  return (
    <header className="fixed left-0 right-0 top-5 z-40 px-4 sm:px-6">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-5 rounded-[28px] border border-white/10 bg-[#111318]/90 px-5 py-4 shadow-[0_20px_70px_rgba(0,0,0,0.45)] backdrop-blur-xl">
        <MafaMark />
        <nav className="hidden items-center gap-7 lg:flex">
          {navItems.map(([href, label]) => (
            <a key={href} href={href} className="text-sm font-medium text-gray-400 transition-colors hover:text-white">
              {label}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-3">
          <a href="#join-mafa">
            <Button className="rounded-full bg-[#1d45ad] px-6 text-xs font-black uppercase tracking-[0.16em] text-white hover:bg-[#2e5bd0]">
              Join Us
            </Button>
          </a>
          <Link to="/contact?topic=mafa" className="hidden sm:block">
            <Button className="rounded-full bg-[#1d45ad] px-6 text-xs font-black uppercase tracking-[0.16em] text-white hover:bg-[#2e5bd0]">
              Contact Us
            </Button>
          </Link>
        </div>
      </div>
    </header>
  );
}

function LogoTile({ item, fallbackIcon: Icon }) {
  return (
    <article className="flex min-h-[210px] flex-col items-center justify-center rounded-[10px] border border-white/10 bg-black/40 p-6 text-center transition-colors hover:border-[#2e5bd0]/50 hover:bg-white/[0.03]">
      <div className="flex min-h-[72px] items-center justify-center">
        {item.image_url ? (
          <img src={item.image_url} alt="" className="max-h-16 max-w-[160px] object-contain opacity-60 grayscale" />
        ) : (
          <Icon className="h-10 w-10 text-white/35" />
        )}
      </div>
      <h3 className="mt-6 text-xl font-semibold text-white">{item.name}</h3>
      {item.title && <p className="mt-2 text-xs font-black uppercase tracking-[0.18em] text-gray-400">{item.title}</p>}
    </article>
  );
}

function PersonTile({ item }) {
  return (
    <article className="flex min-h-[230px] flex-col items-center justify-center rounded-[10px] border border-white/10 bg-black/40 p-6 text-center transition-colors hover:border-[#2e5bd0]/50 hover:bg-white/[0.03]">
      <h3 className="max-w-[220px] text-2xl font-black leading-tight text-white">{item.name}</h3>
      <p className="mt-4 text-sm font-black uppercase tracking-[0.18em] text-white">{item.title || item.category}</p>
      {item.category && item.title && <p className="mt-2 text-xs font-bold uppercase tracking-[0.18em] text-gray-500">{String(item.category).replace(/_/g, ' ')}</p>}
    </article>
  );
}

function InitiativeTile({ item }) {
  return (
    <article className="rounded-[10px] border border-white/10 bg-black/40 p-6 transition-colors hover:border-[#2e5bd0]/50 hover:bg-white/[0.03]">
      <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#1d45ad]/20">
        <Radar className="h-5 w-5 text-[#7fa3ff]" />
      </div>
      <p className="text-xs font-black uppercase tracking-[0.18em] text-gray-500">{String(item.category || 'Initiative').replace(/_/g, ' ')}</p>
      <h3 className="mt-3 text-2xl font-black text-white">{item.name}</h3>
      {item.title && <p className="mt-2 text-sm font-semibold text-[#9bb8ff]">{item.title}</p>}
      <p className="mt-4 text-sm leading-7 text-gray-400">{item.description}</p>
    </article>
  );
}

function SectionShell({ id, title, children, topBorder = true }) {
  return (
    <section id={id} className={`${topBorder ? 'border-t border-white/10' : ''} px-4 py-24 sm:px-6 lg:px-8`}>
      <div className="mx-auto max-w-6xl">
        <h2 className="mb-12 text-center font-unbounded text-4xl font-black text-white sm:text-5xl">{title}</h2>
        {children}
      </div>
    </section>
  );
}

function toFallbackCards(names) {
  return names.map((name) => ({
    id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    name,
  }));
}

export default function Mafa() {
  const [payload, setPayload] = useState({ leadership: [], members: [], partners: [], initiatives: [], news: [] });
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({
    organization_name: '',
    contact_name: '',
    contact_email: '',
    website: '',
    company_type: '',
    catalog_size: '',
    expected_yearly_volume: '',
    desired_role: '',
    fraud_concerns: '',
    notes: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  useDocumentMeta({
    title: 'MAFA | The Music Anti-Fraud Agency',
    description: 'The Music Anti-Fraud Agency is The Record Base network integrity hub for music fraud detection, compliance initiatives, members, partners, and agency news.',
    canonicalPath: '/mafa',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'MAFA', path: '/mafa' },
    ]),
  });

  useEffect(() => {
    let active = true;
    publicAPI.getMafa()
      .then(({ data }) => {
        if (active) setPayload(data || {});
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const leadership = useMemo(() => (payload.leadership?.length ? payload.leadership : fallbackLeadership), [payload.leadership]);
  const initiatives = useMemo(() => (payload.initiatives?.length ? payload.initiatives : fallbackInitiatives), [payload.initiatives]);
  const members = useMemo(() => (payload.members?.length ? payload.members : toFallbackCards(defaultMembers)), [payload.members]);
  const partners = useMemo(() => (payload.partners?.length ? payload.partners : toFallbackCards(defaultPartners)), [payload.partners]);

  const updateField = (field, value) => setForm((current) => ({ ...current, [field]: value }));

  const submitApplication = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await publicAPI.submitMafaApplication(form);
      setSubmitted(true);
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to submit the MAFA application.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-black text-white">
      <FloatingNav />

      <main>
        <section id="about" className="relative flex min-h-screen items-center overflow-hidden px-4 pt-36 sm:px-6 lg:px-8">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_15%,rgba(29,69,173,0.22),transparent_34%),radial-gradient(circle_at_70%_20%,rgba(255,255,255,0.06),transparent_18%)]" />
          <div className="relative mx-auto max-w-4xl text-center">
            <p className="mb-5 text-xs font-black uppercase tracking-[0.3em] text-[#7fa3ff]">The Music Anti-Fraud Agency</p>
            <h1 className="font-unbounded text-4xl font-black tracking-tight text-white sm:text-6xl">
              The Origins of MAFA
            </h1>
            <div className="mx-auto mt-8 max-w-3xl space-y-6 text-lg leading-8 text-gray-400">
              <p>
                Streaming fraud, metadata abuse, and copyright theft do not stay inside one platform. They move through the same delivery rails, catalogs, and royalty systems that honest independent music depends on.
              </p>
              <p>
                MAFA was formed inside The Record Base to unite operators, developers, labels, rights administrators, and compliance partners around a cleaner B2B music supply chain.
              </p>
            </div>
            <div className="mt-9 flex flex-col items-center justify-center gap-4 sm:flex-row">
              <a href="#leadership">
                <Button variant="outline" className="rounded-full border-[#2e5bd0] bg-black px-8 text-xs font-black uppercase tracking-[0.16em] text-white hover:bg-[#1d45ad]/20">
                  Our Leadership
                </Button>
              </a>
              <a href="#members">
                <Button variant="outline" className="rounded-full border-[#2e5bd0] bg-black px-8 text-xs font-black uppercase tracking-[0.16em] text-white hover:bg-[#1d45ad]/20">
                  Our Members
                </Button>
              </a>
              <a href="#partners">
                <Button variant="outline" className="rounded-full border-[#2e5bd0] bg-black px-8 text-xs font-black uppercase tracking-[0.16em] text-white hover:bg-[#1d45ad]/20">
                  Our Partners
                </Button>
              </a>
            </div>
            <a href="#leadership" className="mt-24 inline-flex text-amber-300">
              <ArrowDown className="h-8 w-8" />
            </a>
          </div>
        </section>

        <SectionShell id="leadership" title="Our Leadership">
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
            {leadership.map((item) => <PersonTile key={item.id || item.name} item={item} />)}
          </div>
        </SectionShell>

        <SectionShell id="initiatives" title="Our Initiatives">
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {initiatives.map((item) => <InitiativeTile key={item.id || item.name} item={item} />)}
          </div>
        </SectionShell>

        <SectionShell id="members" title="Our Members">
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {members.map((item) => <LogoTile key={item.id || item.name} item={item} fallbackIcon={Building2} />)}
          </div>
        </SectionShell>

        <SectionShell id="partners" title="Our Partners">
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {partners.map((item) => <LogoTile key={item.id || item.name} item={item} fallbackIcon={Fingerprint} />)}
          </div>
        </SectionShell>

        <SectionShell id="news" title="News">
          {loading ? (
            <div className="flex justify-center py-14">
              <Loader2 className="h-8 w-8 animate-spin text-[#7fa3ff]" />
            </div>
          ) : (payload.news || []).length === 0 ? (
            <div className="mx-auto max-w-2xl rounded-[10px] border border-white/10 bg-black/40 p-8 text-center text-gray-400">
              MAFA news will appear here once published from the admin dashboard.
            </div>
          ) : (
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {payload.news.map((post) => (
                <article key={post.id} className="rounded-[10px] border border-white/10 bg-black/40 p-6">
                  <Newspaper className="h-5 w-5 text-[#7fa3ff]" />
                  <p className="mt-4 text-xs font-black uppercase tracking-[0.18em] text-gray-500">{String(post.category || 'news').replace(/_/g, ' ')}</p>
                  <h3 className="mt-3 text-2xl font-black text-white">{post.title}</h3>
                  <p className="mt-4 text-sm leading-7 text-gray-400">{post.summary}</p>
                </article>
              ))}
            </div>
          )}
        </SectionShell>

        <section id="join-mafa" className="border-t border-white/10 px-4 py-24 sm:px-6 lg:px-8">
          <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-[0.85fr_1.15fr]">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.3em] text-[#7fa3ff]">Join us</p>
              <h2 className="mt-4 font-unbounded text-4xl font-black text-white">Apply to join the MAFA network.</h2>
              <p className="mt-5 text-base leading-8 text-gray-400">
                Applications go into the MAFA admin dashboard for review. This is not a payment flow and does not create API access.
              </p>
              <div className="mt-7 rounded-[10px] border border-white/10 bg-black/40 p-6">
                <FileWarning className="h-5 w-5 text-amber-300" />
                <p className="mt-3 text-sm leading-7 text-gray-300">
                  Tell us what your organization handles, where fraud risk shows up, and how you want to participate in music anti-fraud initiatives.
                </p>
              </div>
            </div>

            <form onSubmit={submitApplication} className="rounded-[10px] border border-white/10 bg-[#080808] p-6">
              {submitted ? (
                <div className="flex min-h-[420px] flex-col items-start justify-center">
                  <CheckCircle2 className="h-10 w-10 text-emerald-300" />
                  <h3 className="mt-5 font-unbounded text-2xl text-white">Application received.</h3>
                  <p className="mt-3 text-sm leading-7 text-gray-400">MAFA will review your organization and follow up from the admin queue.</p>
                  <Link to="/contact?topic=mafa" className="mt-6">
                    <Button variant="outline" className="rounded-full border-white/10 bg-white/5 text-white hover:bg-white/10">Contact Us</Button>
                  </Link>
                </div>
              ) : (
                <>
                  {error && <div className="mb-5 rounded-[10px] border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">{error}</div>}
                  <div className="grid gap-4 md:grid-cols-2">
                    <Input required placeholder="Organization name" value={form.organization_name} onChange={(e) => updateField('organization_name', e.target.value)} className="border-white/10 bg-black text-white" />
                    <Input required placeholder="Contact name" value={form.contact_name} onChange={(e) => updateField('contact_name', e.target.value)} className="border-white/10 bg-black text-white" />
                    <Input required type="email" placeholder="Contact email" value={form.contact_email} onChange={(e) => updateField('contact_email', e.target.value)} className="border-white/10 bg-black text-white" />
                    <Input placeholder="Website" value={form.website} onChange={(e) => updateField('website', e.target.value)} className="border-white/10 bg-black text-white" />
                    <Input placeholder="Company type" value={form.company_type} onChange={(e) => updateField('company_type', e.target.value)} className="border-white/10 bg-black text-white" />
                    <Input placeholder="Catalog size" value={form.catalog_size} onChange={(e) => updateField('catalog_size', e.target.value)} className="border-white/10 bg-black text-white" />
                    <Input placeholder="Expected yearly volume" value={form.expected_yearly_volume} onChange={(e) => updateField('expected_yearly_volume', e.target.value)} className="border-white/10 bg-black text-white" />
                    <Input placeholder="Desired role" value={form.desired_role} onChange={(e) => updateField('desired_role', e.target.value)} className="border-white/10 bg-black text-white" />
                  </div>
                  <textarea required placeholder="Fraud or compliance concerns" value={form.fraud_concerns} onChange={(e) => updateField('fraud_concerns', e.target.value)} className="mt-4 min-h-28 w-full rounded-md border border-white/10 bg-black px-3 py-3 text-sm text-white outline-none placeholder:text-gray-500 focus:border-[#1d45ad]" />
                  <textarea placeholder="Notes" value={form.notes} onChange={(e) => updateField('notes', e.target.value)} className="mt-4 min-h-20 w-full rounded-md border border-white/10 bg-black px-3 py-3 text-sm text-white outline-none placeholder:text-gray-500 focus:border-[#1d45ad]" />
                  <Button type="submit" disabled={submitting} className="mt-5 rounded-full bg-[#1d45ad] px-7 text-xs font-black uppercase tracking-[0.16em] text-white hover:bg-[#2e5bd0]">
                    {submitting ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Submitting</> : <><span>Join Us</span><ArrowRight className="ml-2 h-4 w-4" /></>}
                  </Button>
                </>
              )}
            </form>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
