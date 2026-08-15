import { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, BadgeCheck, Loader2, Music, ShieldCheck } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import { PublicPageShell } from '../components/PublicPageShell';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { createBreadcrumbSchema } from '../lib/seo';
import { planInquiryAPI } from '../lib/api';
import { toast } from '../components/ui/sonner';

const navLinks = [
  { to: '/pricing', label: 'Pricing' },
  { to: '/compare', label: 'Compare' },
  { to: '/trb-music-group', label: 'TRB Music Group' },
  { to: '/contact', label: 'Contact' },
];

const levels = [
  {
    id: 'trb_core',
    name: 'TRB Core',
    eyebrow: 'Partnership access',
    accent: 'from-[#0070f3] to-teal-300',
    summary: 'For independent artists and emerging labels that want a higher-touch partnership while staying independent.',
    features: ['Independent artists or labels', 'Unlimited artists', 'All-store distribution', 'Artist/label release identity', '100% royalties'],
  },
  {
    id: 'trb_grow',
    name: 'TRB Grow',
    eyebrow: 'Campaign support',
    accent: 'from-teal-300 to-emerald-300',
    summary: 'For artists or labels with stronger audience signals, active releases, or momentum that needs more campaign support.',
    features: ['Everything in Core', 'Listener and activity signals reviewed', 'Priority release handling', 'Growth checklist', 'Campaign prep notes'],
  },
  {
    id: 'trb_select',
    name: 'TRB Select',
    eyebrow: 'Roster support',
    accent: 'from-[#0070f3] to-[#9fc8ff]',
    summary: 'For stronger independent artists, labels, and rosters with clear catalog activity, audience traction, or operational needs. A separate TRB Music Group signing is only by agreement.',
    features: ['Everything in Grow', 'Independent artist or label roster support', 'Team workflow', 'Catalog visibility', 'Shared release process'],
  },
];

const services = [
  'Distribution',
  'TRB Select partnership analytics',
  'A&R discovery',
  'Artist rep',
  'Campaign prep',
  'Priority review',
  'Marketing support',
  'Catalog strategy',
  'Roster workflow',
];

const reviewSignals = [
  'Release quality and metadata readiness',
  'Monthly listeners and audience momentum',
  'Independent artist or label roster activity',
  'Catalog fit for the TRB Select partnership',
  'Roster size and release frequency',
  'Rights clarity and account standing',
  'How much support the workflow needs',
];

const stageDetails = [
  {
    id: 'trb_core_detail',
    planId: 'trb_core',
    level: 'Core',
    headline: 'For independent artists and labels with a clear trajectory.',
    body: 'Core is the entry lane into TRB Select. It is for artists or labels building listeners, catalog quality, and a story that fits the partnership.',
    determines: 'Release quality, clean rights, listener growth, metadata readiness, and whether the project fits TRB Select.',
    support: [
      { title: 'Distribution', body: 'All-store delivery through The Record Base while the artist or label keeps its own release identity.' },
      { title: 'TRB Select partnership analytics', body: 'Streaming, store, and catalog signals help us understand what is gaining traction.' },
      { title: 'A&R discovery', body: 'We watch for artists and labels that are building fans in interesting ways.' },
    ],
  },
  {
    id: 'trb_grow_detail',
    planId: 'trb_grow',
    level: 'Grow',
    headline: 'For artists and labels showing stronger momentum.',
    body: 'Grow is for projects that have more audience signal, more consistent release activity, or a campaign that needs closer handling.',
    determines: 'Monthly listeners, save rates, release frequency, campaign timing, roster activity, and whether priority support would materially help.',
    support: [
      { title: 'Artist rep', body: 'A clearer point of contact for release planning, campaign timing, and operational questions.' },
      { title: 'Campaign prep', body: 'Release checklist support, rollout notes, and practical guidance before important drops.' },
      { title: 'Priority review', body: 'Higher-priority handling for releases that need more careful timing or support.' },
    ],
  },
  {
    id: 'trb_select_detail',
    planId: 'trb_select',
    level: 'Select',
    headline: 'For stronger independent artists, labels, and rosters.',
    body: 'Select is the deeper support lane for accounts with meaningful audience traction, label activity, or roster operations that need more structure.',
    determines: 'Audience scale, listener consistency, roster size, catalog performance, release cadence, team needs, and overall fit for deeper support.',
    support: [
      { title: 'Roster workflow', body: 'Team and catalog structure for artists, labels, managers, and operators running multiple releases.' },
      { title: 'Catalog strategy', body: 'A broader look at releases, timing, metadata, and how the account should grow through TRB Select.' },
      { title: 'Marketing support', body: 'More hands-on campaign direction when the project has the momentum to justify it.' },
    ],
  },
];

const initialForm = {
  contactName: '',
  contactEmail: '',
  artistOrCompany: '',
  website: '',
  rosterSize: '',
  monthlyListeners: '',
  description: '',
};

function TRBSelectMap({ selectedLevel, onSelectLevel }) {
  const selectedLevelMeta = levels.find((level) => level.id === selectedLevel) || levels[2];

  return (
    <div className="rounded-3xl border border-teal-300/20 bg-black/30 p-5 shadow-2xl shadow-teal-950/30">
      <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-[0.22em] text-teal-200">Program</p>
            <h2 className="mt-1 font-unbounded text-2xl text-white">TRB Select</h2>
          </div>
          <BadgeCheck className="h-8 w-8 text-teal-300" />
        </div>
        <div className={`mt-5 rounded-2xl bg-gradient-to-br ${selectedLevelMeta.accent} p-[1px]`}>
          <div className="rounded-2xl bg-black/70 p-4">
            <p className="text-xs uppercase tracking-[0.22em] text-white/65">Selected role</p>
            <p className="mt-2 font-unbounded text-3xl font-black text-white">{selectedLevelMeta.name}</p>
            <p className="mt-2 text-xs leading-5 text-white/70">{selectedLevelMeta.eyebrow}</p>
          </div>
        </div>
        <div className="mt-5 grid gap-3">
          {levels.map((level) => (
            <button
              key={level.id}
              type="button"
              onMouseEnter={() => onSelectLevel(level.id)}
              onFocus={() => onSelectLevel(level.id)}
              onClick={() => onSelectLevel(level.id)}
              className={`rounded-xl border p-4 text-left transition-colors ${
                selectedLevel === level.id ? 'border-[#0070f3]/70 bg-[#0070f3]/10' : 'border-white/10 bg-black/30 hover:border-[#0070f3]/40'
              }`}
            >
              <p className="text-xs uppercase tracking-[0.18em] text-[#9fc8ff]">{level.eyebrow}</p>
              <div className="mt-2 flex items-center justify-between gap-4">
                <p className="font-unbounded text-xl text-white">{level.name}</p>
                <span className={`rounded-full border px-3 py-1 text-xs ${
                  selectedLevel === level.id ? 'border-teal-300/35 bg-teal-300/10 text-teal-100' : 'border-white/10 text-gray-400'
                }`}>
                  {selectedLevel === level.id ? 'Active' : 'Paid program'}
                </span>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function TRBSelect() {
  const location = useLocation();
  const requestedLevel = location.state?.selectedLevel || location.state?.plan || 'trb_select';
  const [selectedLevel, setSelectedLevel] = useState(levels.some((level) => level.id === requestedLevel) ? requestedLevel : 'trb_select');
  const [form, setForm] = useState(initialForm);
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const selectedLevelMeta = useMemo(() => levels.find((level) => level.id === selectedLevel) || levels[2], [selectedLevel]);
  const selectedStage = useMemo(() => stageDetails.find((stage) => stage.planId === selectedLevel) || stageDetails[2], [selectedLevel]);
  const selectLevel = (levelId) => {
    setSelectedLevel(levelId);
  };

  useDocumentMeta({
    title: 'TRB Select | The Record Base',
    description: 'Learn how TRB Select works as an independent artist partnership operated by TRB Music Group, with Core, Grow, and roster-support levels assigned after review.',
    canonicalPath: '/trb-select',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Pricing', path: '/pricing' },
      { name: 'TRB Select', path: '/trb-select' },
    ]),
  });

  const updateForm = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!form.description.trim()) {
      toast.error('Tell us what you need from TRB Select.');
      return;
    }

    setLoading(true);
    try {
      await planInquiryAPI.create({
        plan_type: selectedLevel,
        contact_name: form.contactName || null,
        contact_email: form.contactEmail || null,
        company_name: form.artistOrCompany || null,
        website: form.website || null,
        roster_size: form.rosterSize ? parseInt(form.rosterSize, 10) : null,
        monthly_listeners: form.monthlyListeners ? parseInt(form.monthlyListeners, 10) : null,
        description: form.description,
      });
      setSubmitted(true);
      setForm(initialForm);
      toast.success('TRB Select application sent.');
    } catch (err) {
      toast.error(err?.response?.data?.detail || 'Could not send the TRB Select application.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <PublicPageShell
      eyebrow="TRB Select"
      title={<>Selective artist services for artists we choose to support.</>}
      description="TRB Select is the higher-touch partnership program operated by TRB Music Group. Artists and labels can receive enhanced distribution, marketing assistance, release strategy, playlist pitching, and priority support while retaining their independence. A TRB Music Group signing is a separate label agreement."
      primaryCta={{ to: '#request', label: 'Apply to TRB Select' }}
      secondaryCta={{ to: '/pricing', label: 'Back to Pricing' }}
      navLinks={navLinks}
      heroAside={<TRBSelectMap selectedLevel={selectedLevel} onSelectLevel={selectLevel} />}
    >
      <section className="border-y border-white/10 bg-background text-white">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-sm uppercase tracking-[0.28em] text-teal-200">Three clear relationships</p>
            <h2 className="mt-4 font-unbounded text-3xl font-black sm:text-4xl">Three separate relationships.</h2>
            <p className="mt-5 text-lg leading-8 text-gray-300">The Record Base, TRB Select, and TRB Music Group serve different purposes. Using distribution or applying to TRB Select does not make an artist a signed TRB Music Group artist.</p>
          </div>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {[
              { name: 'The Record Base Artist', eyebrow: 'Distribution platform', body: 'Uses The Record Base to distribute music without being signed to or represented by TRB Music Group.', tone: 'border-white/10 bg-white/[0.03]' },
              { name: 'TRB Select Artist', eyebrow: 'Selective partnership', body: 'Receives higher-touch services such as release strategy, marketing assistance, playlist pitching, and priority support while retaining independence.', tone: 'border-teal-300/30 bg-teal-300/[0.06]' },
              { name: 'TRB Music Group Artist', eyebrow: 'Record label relationship', body: 'Has an actual TRB Music Group label agreement and a deeper investment in artist development, A&R, marketing, and releases.', tone: 'border-[#9fc8ff]/30 bg-[#9fc8ff]/[0.06]' },
            ].map((relationship, index) => (
              <div key={relationship.name} className={`rounded-3xl border p-6 ${relationship.tone}`}>
                <p className="text-xs uppercase tracking-[0.2em] text-[#9fc8ff]">0{index + 1} · {relationship.eyebrow}</p>
                <h3 className="mt-4 font-unbounded text-xl font-black text-white">{relationship.name}</h3>
                <p className="mt-4 text-sm leading-7 text-gray-300">{relationship.body}</p>
              </div>
            ))}
          </div>
          <p className="mt-8 text-center font-unbounded text-lg font-black text-white sm:text-xl">Distribute your music · Partner to grow · Sign with the label</p>
        </div>
      </section>
      <section className="relative overflow-hidden border-y border-white/10 bg-[#06080d] text-white">
        <div className="absolute inset-0 opacity-60 [background-image:radial-gradient(circle_at_50%_0%,rgba(0,112,243,0.22),transparent_34%),radial-gradient(circle_at_80%_80%,rgba(20,184,166,0.16),transparent_28%)]" />
        <div className="relative mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-4xl text-center">
            <p className="text-sm uppercase tracking-[0.28em] text-[#9fc8ff]">How It Works</p>
            <h2 className="mt-4 font-unbounded text-4xl font-black sm:text-5xl">No size fits all.</h2>
            <p className="mt-6 text-lg leading-9 text-gray-300">
              TRB Select is designed to build long-term careers for independent artists and labels without treating partnership support as an automatic signing.
            </p>
          </div>

          <div className="mt-16 grid gap-4 lg:grid-cols-3">
            {levels.map((level, index) => (
              <button
                key={level.id}
                type="button"
                onMouseEnter={() => selectLevel(level.id)}
                onFocus={() => selectLevel(level.id)}
                onClick={() => selectLevel(level.id)}
                className={`group rounded-3xl border p-6 text-left transition-all duration-200 ${
                  selectedLevel === level.id
                    ? 'border-[#0070f3]/70 bg-[#0070f3]/10 shadow-[0_24px_90px_rgba(0,112,243,0.22)]'
                    : 'border-white/10 bg-surface/80 hover:border-[#0070f3]/45 hover:bg-surface-elevated'
                }`}
              >
                <div className={`h-1.5 rounded-full bg-gradient-to-r ${level.accent}`} />
                <div className="mt-5 flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs uppercase tracking-[0.22em] text-[#9fc8ff]">{level.eyebrow}</p>
                    <h3 className="mt-2 font-unbounded text-2xl text-white">{level.name}</h3>
                  </div>
                  <span className={`rounded-full border px-3 py-1 text-xs ${
                    selectedLevel === level.id ? 'border-teal-300/35 bg-teal-300/10 text-teal-100' : 'border-white/10 text-gray-400'
                  }`}>
                    {selectedLevel === level.id ? 'Selected' : `0${index + 1}`}
                  </span>
                </div>
                <p className="mt-5 text-sm leading-7 text-gray-300">{level.summary}</p>
              </button>
            ))}
          </div>

          <div className="mt-6 grid gap-4 rounded-3xl border border-white/10 bg-black/30 p-6 lg:grid-cols-[0.85fr_1.15fr]">
            <div>
              <p className="text-xs uppercase tracking-[0.24em] text-teal-200">Current selection</p>
              <h3 className="mt-2 font-unbounded text-3xl text-white">{selectedLevelMeta.name}</h3>
              <p className="mt-4 text-sm leading-7 text-gray-300">{selectedStage.headline}</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {selectedLevelMeta.features.map((feature) => (
                <div key={feature} className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-gray-200">
                  {feature}
                </div>
              ))}
            </div>
          </div>

          <div className="mt-16 text-center">
            <p className="text-sm text-gray-500">Services:</p>
            <div className="mx-auto mt-8 flex max-w-5xl flex-wrap justify-center gap-x-12 gap-y-6">
              {services.map((service) => (
                <span key={service} className="text-sm font-black uppercase tracking-[0.18em] text-white">
                  {service}
                </span>
              ))}
            </div>
            <p className="mx-auto mt-20 max-w-4xl font-unbounded text-3xl font-black leading-tight text-white sm:text-4xl">
              These are separate relationship options. An artist can use The Record Base for distribution, apply to TRB Select for selective services, or enter a separate TRB Music Group label agreement if invited and mutually agreed.
            </p>
          </div>
        </div>
      </section>

      {stageDetails.map((stage, index) => (
        <section key={stage.id} className="border-t border-white/10 bg-background text-white">
          <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-5xl text-center">
              <p className="text-sm uppercase tracking-[0.24em] text-[#9fc8ff]">Level {index + 1}</p>
              <h2 className="mt-3 font-unbounded text-4xl font-black sm:text-5xl">TRB Select: {stage.level}</h2>
              <p className="mx-auto mt-8 max-w-4xl text-2xl font-black leading-tight text-gray-100">
                {stage.headline}
              </p>
            </div>

            <div className="mx-auto mt-16 grid max-w-6xl gap-8 rounded-3xl border border-white/10 bg-surface p-6 shadow-[0_24px_90px_rgba(0,0,0,0.28)] md:grid-cols-[0.75fr_1.25fr]">
              <div className={`min-h-80 rounded-2xl bg-gradient-to-br ${levels[index]?.accent || 'from-[#0070f3] to-teal-300'} p-5`}>
                <div className="flex h-full flex-col justify-between rounded-2xl border border-white/20 bg-black/20 p-5">
                  <p className="text-xs uppercase tracking-[0.22em] text-white/70">TRB Select</p>
                  <p className="font-unbounded text-5xl font-black text-white">{stage.level}</p>
                </div>
              </div>
              <div className="flex items-center justify-center text-center">
                <div>
                  <p className="text-sm font-black uppercase tracking-[0.2em] text-teal-200">Milestone signals</p>
                  <p className="mt-8 font-unbounded text-3xl font-black leading-tight text-white">
                    {stage.determines}
                  </p>
                </div>
              </div>
            </div>

            <div className="mx-auto mt-20 max-w-4xl text-center">
              <p className="text-2xl font-black leading-tight text-gray-100">
                {stage.body} Once you are in, support can include:
              </p>
              <div className="mx-auto my-14 h-28 w-px bg-white/20" />
              <div className="grid gap-4">
                {stage.support.map((item) => (
                  <div key={item.title} className="rounded-3xl border border-white/10 bg-surface p-6">
                    <p className="text-sm font-black uppercase tracking-[0.2em] text-[#9fc8ff]">{item.title}</p>
                    <h3 className="mt-4 font-unbounded text-2xl font-black">{item.title}</h3>
                    <p className="mx-auto mt-4 max-w-3xl text-base leading-8 text-gray-300">{item.body}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      ))}

      <section className="border-t border-white/10 bg-background text-white">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:px-8">
          <div className="rounded-3xl border border-white/10 bg-surface p-8">
            <Music className="h-8 w-8 text-[#9fc8ff]" />
            <h2 className="mt-5 font-unbounded text-3xl font-black">Release identity</h2>
            <p className="mt-4 text-lg leading-8 text-gray-300">
              TRB Select releases keep the artist or label’s release identity. The Record Base handles distribution, while TRB Music Group is reserved for artists who sign a separate label agreement.
            </p>
            <p className="mt-8 font-unbounded text-3xl font-black">℗ 2026 [Artist or Artist Label]</p>
            <p className="mt-3 text-sm text-gray-400">Distributed by The Record Base · TRB Select partnership</p>
          </div>
          <div className="rounded-3xl border border-white/10 bg-surface p-8">
            <ShieldCheck className="h-8 w-8 text-teal-300" />
            <h2 className="mt-5 font-unbounded text-3xl font-black">Review signals</h2>
            <ul className="mt-6 grid gap-3">
              {reviewSignals.map((signal) => (
                <li key={signal} className="flex items-start gap-3 text-lg text-gray-300">
                  <BadgeCheck className="mt-1 h-5 w-5 shrink-0 text-teal-300" />
                  {signal}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section id="request" className="border-t border-white/10 bg-[radial-gradient(circle_at_bottom,rgba(20,184,166,0.16),transparent_34%)]">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-16 sm:px-6 lg:grid-cols-[0.9fr_1.1fr] lg:px-8">
          <div>
            <p className="text-sm uppercase tracking-[0.24em] text-teal-200">Paid program application</p>
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Apply for the level that fits.</h2>
            <p className="mt-4 text-sm leading-7 text-gray-400">
              Pick the level you think matches the artist, label, listener base, or roster. We will confirm eligibility, final level, and pricing after review.
            </p>
            <div className="mt-6 grid gap-3">
              {levels.map((level) => (
                <button
                  key={level.id}
                  type="button"
                  onMouseEnter={() => selectLevel(level.id)}
                  onFocus={() => selectLevel(level.id)}
                  onClick={() => selectLevel(level.id)}
                  className={`rounded-2xl border p-4 text-left transition-colors ${
                    selectedLevel === level.id
                      ? 'border-[#0070f3] bg-[#0070f3]/10'
                      : 'border-white/10 bg-surface hover:border-[#0070f3]/35'
                  }`}
                >
                  <p className="font-unbounded text-lg text-white">{level.name}</p>
                  <p className="mt-1 text-sm text-gray-400">{level.eyebrow}</p>
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleSubmit} className="rounded-3xl border border-white/10 bg-surface p-6">
            {submitted && (
              <div className="mb-5 rounded-2xl border border-emerald-300/25 bg-emerald-300/10 p-4 text-sm text-emerald-100">
                Application sent. We will review the fit and follow up with level and pricing information.
              </div>
            )}
            <div className="mb-5 rounded-2xl border border-teal-300/20 bg-teal-300/10 p-4">
              <p className="text-xs uppercase tracking-[0.22em] text-teal-100">Selected level</p>
              <p className="mt-1 font-unbounded text-2xl text-white">{selectedLevelMeta.name}</p>
              <p className="mt-2 text-sm text-gray-300">{selectedLevelMeta.summary}</p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label className="text-gray-300">Name</Label>
                <Input value={form.contactName} onChange={(event) => updateForm('contactName', event.target.value)} className="mt-2 border-white/10 bg-black/20 text-white" />
              </div>
              <div>
                <Label className="text-gray-300">Email</Label>
                <Input type="email" value={form.contactEmail} onChange={(event) => updateForm('contactEmail', event.target.value)} className="mt-2 border-white/10 bg-black/20 text-white" />
              </div>
              <div>
                <Label className="text-gray-300">Artist / company</Label>
                <Input value={form.artistOrCompany} onChange={(event) => updateForm('artistOrCompany', event.target.value)} className="mt-2 border-white/10 bg-black/20 text-white" />
              </div>
              <div>
                <Label className="text-gray-300">Website or profile</Label>
                <Input value={form.website} onChange={(event) => updateForm('website', event.target.value)} placeholder="https://..." className="mt-2 border-white/10 bg-black/20 text-white" />
              </div>
              <div>
                <Label className="text-gray-300">Roster size</Label>
                <Input type="number" min="0" value={form.rosterSize} onChange={(event) => updateForm('rosterSize', event.target.value)} className="mt-2 border-white/10 bg-black/20 text-white" />
              </div>
              <div>
                <Label className="text-gray-300">Monthly listeners</Label>
                <Input type="number" min="0" value={form.monthlyListeners} onChange={(event) => updateForm('monthlyListeners', event.target.value)} className="mt-2 border-white/10 bg-black/20 text-white" />
              </div>
            </div>

            <div className="mt-4">
              <Label className="text-gray-300">What should we know? *</Label>
              <Textarea
                value={form.description}
                onChange={(event) => updateForm('description', event.target.value)}
                placeholder="Tell us about the artist, roster, release plans, catalog, and why TRB Select is the right lane."
                className="mt-2 min-h-32 resize-none border-white/10 bg-black/20 text-white"
              />
            </div>

            <Button type="submit" disabled={loading} className="mt-5 w-full bg-teal-300 font-semibold text-black hover:bg-teal-200">
              {loading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Sending...</> : <>Submit TRB Select Application <ArrowRight className="ml-2 h-4 w-4" /></>}
            </Button>
          </form>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="flex flex-col items-start justify-between gap-4 rounded-3xl border border-white/10 bg-surface p-6 sm:flex-row sm:items-center">
          <div>
            <p className="text-sm uppercase tracking-[0.22em] text-[#9fc8ff]">Still comparing?</p>
            <h2 className="mt-2 font-unbounded text-2xl text-white">See how TRB Select sits next to the other plans.</h2>
          </div>
          <Link to="/pricing">
            <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
              Back to Pricing
              <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </Link>
        </div>
      </section>
    </PublicPageShell>
  );
}
