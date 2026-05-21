import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Building2, CheckCircle2, FileWarning, Fingerprint, Loader2, Newspaper, Radar, ShieldCheck, Users2 } from 'lucide-react';
import { PublicPageShell } from '../components/PublicPageShell';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { publicAPI } from '../lib/api';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { createBreadcrumbSchema } from '../lib/seo';

const fallbackLeadership = [
  {
    id: 'systems-director',
    name: 'Jaxon West',
    title: 'Chief Executive & Systems Architect',
    category: 'executive_directorate',
    description: 'Directs MAFA database architecture, secure enterprise routing, API governance planning, and network integrity policy.',
    featured: true,
  },
  {
    id: 'waveform-seat',
    name: 'Waveform Telemetry Engine',
    title: 'Algorithmic Council Seat 01',
    category: 'technical_governance',
    description: 'Maps incoming audio structures against fingerprint intelligence and flags high-correlation copyright or manipulation risk.',
  },
  {
    id: 'kyc-seat',
    name: 'Gateway KYC Identity Ledger',
    title: 'Algorithmic Council Seat 02',
    category: 'technical_governance',
    description: 'Maintains identity-verification readiness standards for organizations seeking trusted network access.',
  },
];

const fallbackInitiatives = [
  {
    id: 'waveform-review',
    name: '75% Waveform Review Standard',
    title: 'Audio similarity and duplicate-loop detection',
    category: 'audio_integrity',
    description: 'A review framework for identifying suspicious waveform correlation, speed-altered reuse, and royalty-manipulation loops before delivery.',
    featured: true,
  },
  {
    id: 'metadata-hygiene',
    name: 'Metadata Hygiene Controls',
    title: 'Impersonation and recycled-code prevention',
    category: 'metadata',
    description: 'Guidelines for detecting misleading artist names, keyword-stuffed titles, duplicate identifiers, and malformed release records.',
  },
  {
    id: 'telemetry-monitoring',
    name: 'Streaming Telemetry Monitoring',
    title: 'Velocity and retention anomaly review',
    category: 'network_integrity',
    description: 'Initiatives focused on stream spikes, unnatural loop patterns, playlist abuse, and retention signals that can indicate manipulation.',
  },
];

const statRows = [
  ['3', 'Compliance gates'],
  ['75%', 'Waveform threshold'],
  ['B2B', 'Network focus'],
];

function MafaPreview() {
  return (
    <div className="rounded-3xl border border-white/10 bg-surface p-6 shadow-[0_20px_80px_rgba(0,0,0,0.35)]">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[11px] uppercase tracking-[0.22em] text-[#66a8ff]">Network integrity</p>
          <h2 className="mt-2 font-unbounded text-2xl text-white">MAFA compliance node</h2>
        </div>
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0070f3]/15">
          <ShieldCheck className="h-5 w-5 text-[#66a8ff]" />
        </div>
      </div>
      <div className="mt-6 grid gap-3">
        {[
          ['Waveform', 'Similarity review and loop-risk detection'],
          ['Identity', 'Organization and operator verification readiness'],
          ['Metadata', 'Code reuse, impersonation, and title hygiene'],
        ].map(([label, value]) => (
          <div key={label} className="rounded-2xl border border-white/10 bg-surface-elevated p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-gray-500">{label}</p>
            <p className="mt-2 text-sm leading-6 text-gray-200">{value}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function CardGrid({ title, eyebrow, items, emptyText, icon: Icon }) {
  return (
    <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
      <div className="mb-8 max-w-3xl">
        <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">{eyebrow}</p>
        <h2 className="mt-2 font-unbounded text-3xl font-black text-white">{title}</h2>
      </div>
      {items.length === 0 ? (
        <div className="rounded-3xl border border-white/10 bg-surface p-6 text-sm text-gray-400">{emptyText}</div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <article key={item.id || item.name} className="rounded-3xl border border-white/10 bg-surface p-6">
              <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0070f3]/15">
                <Icon className="h-5 w-5 text-[#66a8ff]" />
              </div>
              <p className="text-xs uppercase tracking-[0.2em] text-gray-500">{(item.category || 'MAFA').replace(/_/g, ' ')}</p>
              <h3 className="mt-2 font-unbounded text-xl text-white">{item.name || item.title}</h3>
              {item.title && <p className="mt-2 text-sm font-medium text-[#9cc7ff]">{item.title}</p>}
              <p className="mt-3 text-sm leading-7 text-gray-400">{item.description || item.summary}</p>
              {item.website_url && (
                <a href={item.website_url} className="mt-5 inline-flex items-center gap-2 text-sm text-[#9fc8ff] hover:text-white">
                  Visit site
                  <ArrowRight className="h-4 w-4" />
                </a>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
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
    <PublicPageShell
      eyebrow="Music Anti-Fraud Agency"
      title={<>MAFA protects independent music supply chains from fraud.</>}
      description="The Music Anti-Fraud Agency is a B2B network integrity hub for fraud detection initiatives, compliance standards, trusted company members, and industry alignment."
      primaryCta={{ to: '/mafa#join-mafa', label: 'Join Us' }}
      secondaryCta={{ to: '/contact?topic=mafa', label: 'Contact Us' }}
      navLinks={[
        { to: '/developer', label: 'Developer' },
        { to: '/trust', label: 'Trust' },
        { to: '/contact', label: 'Contact' },
      ]}
      heroAside={<MafaPreview />}
    >
      <section className="border-b border-white/10 bg-white/[0.02]">
        <div className="mx-auto grid max-w-7xl gap-4 px-4 py-8 sm:grid-cols-3 sm:px-6 lg:px-8">
          {statRows.map(([value, label]) => (
            <div key={label} className="rounded-2xl border border-white/10 bg-surface p-5">
              <p className="font-unbounded text-3xl text-white">{value}</p>
              <p className="mt-2 text-sm text-gray-400">{label}</p>
            </div>
          ))}
        </div>
      </section>

      <CardGrid title="Leadership and technical governance." eyebrow="Leadership" items={leadership} emptyText="Leadership profiles will appear here once published." icon={Users2} />
      <CardGrid title="Fraud-detection initiatives." eyebrow="Initiatives" items={initiatives} emptyText="MAFA initiatives will appear here once published." icon={Radar} />
      <CardGrid title="Company members." eyebrow="Members" items={payload.members || []} emptyText="Approved MAFA company members will appear here." icon={Building2} />
      <CardGrid title="Partners and alignment nodes." eyebrow="Partners" items={payload.partners || []} emptyText="MAFA partners will appear here once published." icon={Fingerprint} />

      <section className="border-y border-white/10 bg-white/[0.02]">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">News</p>
              <h2 className="mt-2 font-unbounded text-3xl font-black text-white">MAFA updates and music fraud signals.</h2>
            </div>
            {loading && <Loader2 className="h-5 w-5 animate-spin text-[#66a8ff]" />}
          </div>
          {(payload.news || []).length === 0 ? (
            <div className="rounded-3xl border border-white/10 bg-surface p-6 text-sm text-gray-400">MAFA news will appear here once published.</div>
          ) : (
            <div className="grid gap-5 lg:grid-cols-3">
              {payload.news.map((post) => (
                <article key={post.id} className="rounded-3xl border border-white/10 bg-surface p-6">
                  <Newspaper className="h-5 w-5 text-[#66a8ff]" />
                  <p className="mt-4 text-xs uppercase tracking-[0.2em] text-gray-500">{(post.category || 'news').replace(/_/g, ' ')}</p>
                  <h3 className="mt-2 font-unbounded text-xl text-white">{post.title}</h3>
                  <p className="mt-3 text-sm leading-7 text-gray-400">{post.summary}</p>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      <section id="join-mafa" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid gap-8 lg:grid-cols-[0.85fr_1.15fr]">
          <div>
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Join us</p>
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Apply to join the MAFA network.</h2>
            <p className="mt-4 text-sm leading-7 text-gray-400">
              Applications go to the MAFA admin dashboard for review. This is not a payment flow and does not create API access.
            </p>
            <div className="mt-6 rounded-3xl border border-white/10 bg-surface p-6">
              <FileWarning className="h-5 w-5 text-amber-300" />
              <p className="mt-3 text-sm leading-7 text-gray-300">
                Tell us what your organization handles, where fraud risk shows up, and how you want to participate in music anti-fraud initiatives.
              </p>
            </div>
          </div>

          <form onSubmit={submitApplication} className="rounded-3xl border border-white/10 bg-surface p-6">
            {submitted ? (
              <div className="flex min-h-[420px] flex-col items-start justify-center">
                <CheckCircle2 className="h-10 w-10 text-emerald-300" />
                <h3 className="mt-5 font-unbounded text-2xl text-white">Application received.</h3>
                <p className="mt-3 text-sm leading-7 text-gray-400">MAFA will review your organization and follow up from the admin queue.</p>
                <Link to="/contact?topic=mafa" className="mt-6">
                  <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">Contact Us</Button>
                </Link>
              </div>
            ) : (
              <>
                {error && <div className="mb-5 rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">{error}</div>}
                <div className="grid gap-4 md:grid-cols-2">
                  <Input required placeholder="Organization name" value={form.organization_name} onChange={(e) => updateField('organization_name', e.target.value)} className="border-white/10 bg-black/30 text-white" />
                  <Input required placeholder="Contact name" value={form.contact_name} onChange={(e) => updateField('contact_name', e.target.value)} className="border-white/10 bg-black/30 text-white" />
                  <Input required type="email" placeholder="Contact email" value={form.contact_email} onChange={(e) => updateField('contact_email', e.target.value)} className="border-white/10 bg-black/30 text-white" />
                  <Input placeholder="Website" value={form.website} onChange={(e) => updateField('website', e.target.value)} className="border-white/10 bg-black/30 text-white" />
                  <Input placeholder="Company type" value={form.company_type} onChange={(e) => updateField('company_type', e.target.value)} className="border-white/10 bg-black/30 text-white" />
                  <Input placeholder="Catalog size" value={form.catalog_size} onChange={(e) => updateField('catalog_size', e.target.value)} className="border-white/10 bg-black/30 text-white" />
                  <Input placeholder="Expected yearly volume" value={form.expected_yearly_volume} onChange={(e) => updateField('expected_yearly_volume', e.target.value)} className="border-white/10 bg-black/30 text-white" />
                  <Input placeholder="Desired role" value={form.desired_role} onChange={(e) => updateField('desired_role', e.target.value)} className="border-white/10 bg-black/30 text-white" />
                </div>
                <textarea required placeholder="Fraud or compliance concerns" value={form.fraud_concerns} onChange={(e) => updateField('fraud_concerns', e.target.value)} className="mt-4 min-h-28 w-full rounded-md border border-white/10 bg-black/30 px-3 py-3 text-sm text-white outline-none placeholder:text-gray-500 focus:border-[#0070f3]" />
                <textarea placeholder="Notes" value={form.notes} onChange={(e) => updateField('notes', e.target.value)} className="mt-4 min-h-20 w-full rounded-md border border-white/10 bg-black/30 px-3 py-3 text-sm text-white outline-none placeholder:text-gray-500 focus:border-[#0070f3]" />
                <Button type="submit" disabled={submitting} className="mt-5 bg-[#0070f3] text-white hover:bg-[#328bf6]">
                  {submitting ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Submitting</> : 'Join Us'}
                </Button>
              </>
            )}
          </form>
        </div>
      </section>
    </PublicPageShell>
  );
}
