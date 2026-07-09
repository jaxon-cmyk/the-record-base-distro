import { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, BadgeCheck, Check, Loader2, Music, ShieldCheck } from 'lucide-react';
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
  { to: '/contact', label: 'Contact' },
];

const levels = [
  {
    id: 'trb_core',
    name: 'Core',
    eyebrow: 'Imprint access',
    summary: 'For independent artists and emerging labels that fit the TRB Select imprint and need clean all-store delivery.',
    features: ['Independent artists or labels', 'Unlimited artists', 'All-store distribution', 'TRB Select label line', '100% royalties'],
  },
  {
    id: 'trb_grow',
    name: 'Grow',
    eyebrow: 'Campaign support',
    summary: 'For artists or labels with stronger audience signals, active releases, or momentum that needs more campaign support.',
    features: ['Everything in Core', 'Listener and activity signals reviewed', 'Priority release handling', 'Growth checklist', 'Campaign prep notes'],
  },
  {
    id: 'trb_select',
    name: 'Select',
    eyebrow: 'Roster support',
    summary: 'For stronger independent artists, labels, and rosters with clear catalog activity, audience traction, or operational needs.',
    features: ['Everything in Grow', 'Independent artist or label roster support', 'Team workflow', 'Catalog visibility', 'Shared release process'],
  },
];

const audienceTypes = [
  {
    title: 'Independent artists',
    body: 'Solo artists can fit TRB Select when the release quality, listener signals, audience growth, or project momentum makes the Select imprint a better lane than standard distribution.',
  },
  {
    title: 'Labels and rosters',
    body: 'Labels, managers, and small roster operators can fit when multiple artists need one Select imprint lane, shared review expectations, and stronger catalog organization.',
  },
];

const structureSteps = [
  {
    title: 'One public program',
    body: 'Independent artists and labels apply to TRB Select. The public-facing brand is TRB Select, not three separate label names.',
  },
  {
    title: 'Levels depend on fit',
    body: 'Core, Grow, and Select are based on signals like listeners, roster size, release momentum, catalog quality, and how much support the account needs.',
  },
  {
    title: 'One imprint line',
    body: 'Accepted releases stay credited under TRB Select for delivery metadata, including the YouTube provided-by line.',
  },
];

const services = [
  'Distribution',
  'TRB Select analytics',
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
  'Catalog fit for the TRB Select imprint',
  'Roster size and release frequency',
  'Rights clarity and account standing',
  'How much support the workflow needs',
];

const stageDetails = [
  {
    id: 'trb_core_detail',
    level: 'Core',
    headline: 'For independent artists and labels with a clear trajectory.',
    body: 'Core is the entry lane into TRB Select. It is for artists or labels building listeners, catalog quality, and a story that fits the Select imprint.',
    determines: 'Release quality, clean rights, listener growth, metadata readiness, and whether the project fits TRB Select.',
    support: [
      { title: 'Distribution', body: 'All-store delivery under the TRB Select imprint, with releases credited through the Select lane.' },
      { title: 'TRB Select analytics', body: 'Streaming, store, and catalog signals help us understand what is gaining traction.' },
      { title: 'A&R discovery', body: 'We watch for artists and labels that are building fans in interesting ways.' },
    ],
  },
  {
    id: 'trb_grow_detail',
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
    level: 'Select',
    headline: 'For stronger independent artists, labels, and rosters.',
    body: 'Select is the deeper support lane for accounts with meaningful audience traction, label activity, or roster operations that need more structure.',
    determines: 'Audience scale, listener consistency, roster size, catalog performance, release cadence, team needs, and overall fit for deeper support.',
    support: [
      { title: 'Roster workflow', body: 'Team and catalog structure for artists, labels, managers, and operators running multiple releases.' },
      { title: 'Catalog strategy', body: 'A broader look at releases, timing, metadata, and how the account should grow inside TRB Select.' },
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

function TRBSelectMap() {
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
        <div className="mt-5 grid gap-3">
          {levels.map((level) => (
            <div key={level.id} className="rounded-xl border border-white/10 bg-black/30 p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-[#9fc8ff]">{level.eyebrow}</p>
              <div className="mt-2 flex items-center justify-between gap-4">
                <p className="font-unbounded text-xl text-white">{level.name}</p>
                <span className="rounded-full border border-teal-300/25 bg-teal-300/10 px-3 py-1 text-xs text-teal-100">Selective</span>
              </div>
            </div>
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

  useDocumentMeta({
    title: 'TRB Select | The Record Base',
    description: 'Learn how TRB Select works for independent artists and labels, including Core, Grow, and Select levels based on listeners, roster activity, momentum, and support needs.',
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
      toast.success('TRB Select request sent.');
    } catch (err) {
      toast.error(err?.response?.data?.detail || 'Could not send the TRB Select request.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <PublicPageShell
      eyebrow="TRB Select"
      title={<>A selective imprint program with Core, Grow, and Select levels.</>}
      description="TRB Select is for independent artists and labels that should release under the TRB Select imprint. It is not a checkout plan. Access is reviewed, artists are unlimited, and the level depends on listener signals, roster activity, release momentum, and support needs."
      primaryCta={{ to: '#request', label: 'Request Info' }}
      secondaryCta={{ to: '/pricing', label: 'Back to Pricing' }}
      navLinks={navLinks}
      heroAside={<TRBSelectMap />}
    >
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mb-10 max-w-3xl">
          <p className="text-sm uppercase tracking-[0.24em] text-teal-200">How It Works</p>
          <h2 className="mt-2 font-unbounded text-3xl font-black text-white">No size fits all.</h2>
          <p className="mt-4 text-sm leading-7 text-gray-400">
            TRB Select is designed to build long-term careers for independent artists and labels. The public-facing name is TRB Select; Core, Grow, and Select are access levels based on fit, audience signals, release activity, and support needs.
          </p>
        </div>

        <div className="grid gap-5 lg:grid-cols-3">
          {levels.map((level) => (
            <div key={level.id} className="rounded-3xl border border-white/10 bg-surface p-6">
              <p className="text-xs uppercase tracking-[0.22em] text-[#9fc8ff]">{level.eyebrow}</p>
              <h3 className="mt-3 font-unbounded text-3xl text-white">{level.name}</h3>
              <p className="mt-3 min-h-24 text-sm leading-7 text-gray-400">{level.summary}</p>
              <ul className="mt-6 space-y-3">
                {level.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-3 text-sm text-gray-200">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-teal-300" />
                    {feature}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section className="border-y border-white/10 bg-black/20">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <p className="text-xs uppercase tracking-[0.24em] text-teal-200">Services</p>
          <div className="mt-5 flex flex-wrap gap-3">
            {services.map((service) => (
              <span key={service} className="rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-sm font-semibold uppercase tracking-[0.12em] text-gray-200">
                {service}
              </span>
            ))}
          </div>
          <p className="mt-6 max-w-4xl text-sm leading-7 text-gray-400">
            At every level, TRB Select is built around ownership, creative control, and flexible support. The level changes how much priority, strategy, and hands-on help we attach to the account.
          </p>
        </div>
      </section>

      <section className="border-y border-white/10 bg-white/[0.02]">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="mb-10 max-w-3xl">
            <p className="text-sm uppercase tracking-[0.24em] text-teal-200">Who it is for</p>
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Built for independent artists and labels.</h2>
            <p className="mt-4 text-sm leading-7 text-gray-400">
              TRB Select is selective because not every account needs the same lane. Listener count matters, but it is one signal beside release quality, roster activity, rights clarity, and the amount of support needed.
            </p>
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            {audienceTypes.map((type) => (
              <div key={type.title} className="rounded-3xl border border-white/10 bg-surface p-6">
                <h3 className="font-unbounded text-2xl text-white">{type.title}</h3>
                <p className="mt-3 text-sm leading-7 text-gray-400">{type.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="border-b border-white/10 bg-white/[0.02]">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-16 sm:px-6 lg:grid-cols-[0.9fr_1.1fr] lg:px-8">
          <div>
            <p className="text-sm uppercase tracking-[0.24em] text-teal-200">How it works</p>
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">What changes when an artist or label is in TRB Select?</h2>
            <p className="mt-4 text-sm leading-7 text-gray-400">
              The account still uses The Record Base tools, but the release identity and review lane shift into the TRB Select program.
            </p>
          </div>
          <div className="grid gap-4">
            {structureSteps.map((step, index) => (
              <div key={step.title} className="rounded-2xl border border-white/10 bg-surface p-5">
                <div className="flex items-start gap-4">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-300 text-sm font-black text-black">
                    {index + 1}
                  </div>
                  <div>
                    <h3 className="font-unbounded text-xl text-white">{step.title}</h3>
                    <p className="mt-2 text-sm leading-7 text-gray-400">{step.body}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mb-10 max-w-3xl">
          <p className="text-sm uppercase tracking-[0.24em] text-teal-200">Explore each stage</p>
          <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Each level unlocks a different amount of support.</h2>
          <p className="mt-4 text-sm leading-7 text-gray-400">
            Some artists and labels enter through Core. Others may fit Grow or Select sooner because of listeners, team activity, roster needs, or release momentum.
          </p>
        </div>

        <div className="space-y-6">
          {stageDetails.map((stage) => (
            <div key={stage.id} className="rounded-3xl border border-white/10 bg-surface p-6">
              <div className="grid gap-6 lg:grid-cols-[0.8fr_1.2fr]">
                <div>
                  <p className="text-xs uppercase tracking-[0.22em] text-teal-200">TRB Select</p>
                  <h3 className="mt-2 font-unbounded text-4xl text-white">{stage.level}</h3>
                  <p className="mt-4 text-lg font-semibold text-gray-100">{stage.headline}</p>
                  <p className="mt-3 text-sm leading-7 text-gray-400">{stage.body}</p>
                  <div className="mt-5 rounded-2xl border border-teal-300/20 bg-teal-300/10 p-4">
                    <p className="text-xs uppercase tracking-[0.18em] text-teal-100">What determines fit?</p>
                    <p className="mt-2 text-sm leading-7 text-gray-200">{stage.determines}</p>
                  </div>
                </div>
                <div className="grid gap-4 md:grid-cols-3">
                  {stage.support.map((item) => (
                    <div key={item.title} className="rounded-2xl border border-white/10 bg-black/20 p-4">
                      <p className="font-unbounded text-lg text-white">{item.title}</p>
                      <p className="mt-3 text-sm leading-6 text-gray-400">{item.body}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid gap-8 lg:grid-cols-2">
          <div className="rounded-3xl border border-white/10 bg-surface p-6">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0070f3]/15">
              <Music className="h-6 w-6 text-[#8cc2ff]" />
            </div>
            <h2 className="mt-5 font-unbounded text-3xl text-white">Release identity</h2>
            <p className="mt-4 text-sm leading-7 text-gray-400">
              TRB Select releases are meant to read as part of the Select imprint. That means release metadata can use TRB Select as the locked imprint line instead of a custom label name.
            </p>
            <div className="mt-6 rounded-2xl border border-white/10 bg-black/25 p-4">
              <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Example store credit</p>
              <p className="mt-2 font-unbounded text-2xl text-white">Provided to YouTube by TRB Select</p>
            </div>
          </div>

          <div className="rounded-3xl border border-white/10 bg-surface p-6">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-300/15">
              <ShieldCheck className="h-6 w-6 text-teal-200" />
            </div>
            <h2 className="mt-5 font-unbounded text-3xl text-white">Review signals</h2>
            <p className="mt-4 text-sm leading-7 text-gray-400">
              TRB Select is selective because the imprint should stay clean. The review is about fit, readiness, listener and roster signals, and whether the artist or label needs this lane.
            </p>
            <ul className="mt-6 grid gap-3">
              {reviewSignals.map((signal) => (
                <li key={signal} className="flex items-start gap-3 rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-gray-200">
                  <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-300" />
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
            <p className="text-sm uppercase tracking-[0.24em] text-teal-200">Request info</p>
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Tell us which level fits.</h2>
            <p className="mt-4 text-sm leading-7 text-gray-400">
              Pick the level you think matches the artist, label, listener base, or roster. We can move it up or down during review if another level makes more sense.
            </p>
            <div className="mt-6 grid gap-3">
              {levels.map((level) => (
                <button
                  key={level.id}
                  type="button"
                  onClick={() => setSelectedLevel(level.id)}
                  className={`rounded-2xl border p-4 text-left transition-colors ${
                    selectedLevel === level.id
                      ? 'border-teal-300 bg-teal-300/10'
                      : 'border-white/10 bg-surface hover:border-white/25'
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
                Request sent. We will review the fit and follow up by email.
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
              {loading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Sending...</> : <>Send TRB Select Request <ArrowRight className="ml-2 h-4 w-4" /></>}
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
