import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Building2, CalendarRange, Check, Loader2, MonitorPlay, Users2 } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import { PublicPageShell } from '../components/PublicPageShell';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { createBreadcrumbSchema } from '../lib/seo';
import { planInquiryAPI } from '../lib/api';
import { toast } from '../components/ui/sonner';
import { publicTestimonials } from '../lib/publicProof';

const navLinks = [
  { to: '/pricing', label: 'Pricing' },
  { to: '/case-studies', label: 'Case Studies' },
  { to: '/why-switch', label: 'Why Switch' },
];

const demoTopics = [
  'How releases move from intake to launch inside the platform',
  'How a move off DistroKid or another distributor would be handled',
  'What Enterprise changes for branding, permissions, and roster management',
  'Whether Enterprise is the right fit or if Label is enough',
];

export default function BookDemo() {
  const [form, setForm] = useState({
    contactName: '',
    contactEmail: '',
    contactPhone: '',
    contactRole: '',
    companyName: '',
    website: '',
    teamSize: '',
    rosterSize: '',
    description: '',
  });
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');

  useDocumentMeta({
    title: 'Book a Demo | The Record Base',
    description: 'Book an enterprise demo to review release setup, migration support, branding, and roster management in The Record Base.',
    canonicalPath: '/book-demo',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Enterprise Demo', path: '/book-demo' },
    ]),
  });

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!form.contactName.trim() || !form.contactEmail.trim() || !form.companyName.trim() || !form.description.trim()) {
      setError('Please add your name, email, company name, and a short note about what you need.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      await planInquiryAPI.create({
        plan_type: 'enterprise',
        intake_type: 'demo',
        contact_name: form.contactName || null,
        contact_email: form.contactEmail || null,
        contact_phone: form.contactPhone || null,
        contact_role: form.contactRole || null,
        admin_1_name: form.contactName || null,
        admin_1_email: form.contactEmail || null,
        company_name: form.companyName || null,
        website: form.website || null,
        team_size: form.teamSize ? parseInt(form.teamSize, 10) : null,
        roster_size: form.rosterSize ? parseInt(form.rosterSize, 10) : null,
        description: `Book a demo request: ${form.description}`,
      });
      setSuccess(true);
      toast.success('Demo request sent. We will follow up soon.');
    } catch (err) {
      const detail = err.response?.data?.detail || 'Failed to send demo request. Please try again.';
      setError(detail);
      toast.error(detail);
    } finally {
      setLoading(false);
    }
  };

  return (
    <PublicPageShell
      eyebrow="Enterprise demo"
      title={<>Book a demo for the private, higher-touch side of The Record Base.</>}
      description="This page is for labels, agencies, and larger roster teams that want migration help, a branded setup, and more support than a basic distributor usually gives."
      primaryCta={{ to: '/pricing', label: 'See Enterprise Pricing', state: { focusPlan: 'enterprise' } }}
      secondaryCta={{ to: '/case-studies', label: 'Read Enterprise Case Studies' }}
      tertiaryLink={{ to: '/how-distribution-works', label: 'See how distribution works' }}
      navLinks={navLinks}
      heroAside={(
        <div className="rounded-3xl border border-white/10 bg-surface p-6 shadow-[0_20px_80px_rgba(0,0,0,0.35)]">
          <p className="text-[11px] uppercase tracking-[0.2em] text-amber-200">What the demo covers</p>
          <div className="mt-5 space-y-3">
            {demoTopics.map((item) => (
              <div key={item} className="flex items-start gap-3 rounded-2xl border border-white/10 bg-surface-elevated px-4 py-4 text-sm text-gray-200">
                <Check className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-300" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    >
      <section className="mx-auto grid max-w-7xl gap-6 px-4 py-16 sm:px-6 lg:grid-cols-[0.92fr_1.08fr] lg:px-8">
        <div className="space-y-6">
          <div className="rounded-3xl border border-white/10 bg-surface p-6">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/15">
              <Building2 className="h-6 w-6 text-amber-300" />
            </div>
            <h2 className="mt-5 font-unbounded text-2xl text-white">Built for bigger setups.</h2>
            <p className="mt-3 text-sm leading-7 text-gray-400">
              Enterprise is the best fit when you need migration help, branding, private portal support, or a better setup for a larger roster.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-3xl border border-white/10 bg-surface p-5">
              <MonitorPlay className="h-5 w-5 text-[#66a8ff]" />
              <h3 className="mt-4 font-unbounded text-xl text-white">Live walkthrough</h3>
              <p className="mt-2 text-sm leading-7 text-gray-400">See the release flow, team setup, and migration angle in a practical tour.</p>
            </div>
            <div className="rounded-3xl border border-white/10 bg-surface p-5">
              <Users2 className="h-5 w-5 text-[#66a8ff]" />
              <h3 className="mt-4 font-unbounded text-xl text-white">Enterprise fit check</h3>
              <p className="mt-2 text-sm leading-7 text-gray-400">We can sanity-check whether your team truly needs Enterprise or whether the Label plan is enough.</p>
            </div>
          </div>

          <div className="rounded-3xl border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(0,112,243,0.18),rgba(10,10,10,0.95)_60%)] p-6">
            <p className="text-[11px] uppercase tracking-[0.18em] text-[#9fc8ff]">Customer proof</p>
            <p className="mt-4 text-lg leading-8 text-white">&ldquo;{publicTestimonials[2].quote}&rdquo;</p>
            <p className="mt-4 text-sm text-gray-400">{publicTestimonials[2].name} • {publicTestimonials[2].company}</p>
          </div>

          <div className="rounded-3xl border border-white/10 bg-surface p-6">
            <p className="text-[11px] uppercase tracking-[0.18em] text-[#66a8ff]">Direct contact</p>
            <h3 className="mt-4 font-unbounded text-2xl text-white">Prefer to reach out directly?</h3>
            <p className="mt-3 text-sm leading-7 text-gray-400">
              Enterprise teams can also call, text, or email if they want to move faster on migration, onboarding, or white-label questions.
            </p>
            <div className="mt-5 flex flex-col gap-3">
              <a
                href="tel:+13852043402"
                className="inline-flex items-center rounded-2xl border border-[#0070f3]/25 bg-[#0070f3]/10 px-4 py-3 text-lg font-semibold text-white transition-colors hover:bg-[#0070f3]/20"
              >
                (385) 204-3402
              </a>
              <a
                href="mailto:corporate@therecordbase.com"
                className="inline-flex items-center rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-white/10"
              >
                corporate@therecordbase.com
              </a>
            </div>
          </div>
        </div>

        <div className="rounded-3xl border border-white/10 bg-surface p-6 shadow-[0_20px_70px_rgba(0,0,0,0.28)] sm:p-8">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0070f3]/15">
              <CalendarRange className="h-6 w-6 text-[#66a8ff]" />
            </div>
            <div>
              <p className="text-xs uppercase tracking-[0.24em] text-[#66a8ff]">Request demo</p>
              <h2 className="font-unbounded text-2xl text-white">Tell us about your team.</h2>
            </div>
          </div>

          {success ? (
            <div className="mt-8 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5">
              <p className="text-sm font-semibold text-white">Enterprise demo request sent.</p>
              <p className="mt-2 text-sm leading-7 text-emerald-100">
                We&apos;ll follow up to schedule a walkthrough and review your migration, branding, or roster workflow needs.
              </p>
              <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                <Link to="/case-studies">
                  <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">Read Case Studies</Button>
                </Link>
                <Link to="/why-switch">
                  <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">See Why Teams Switch</Button>
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-8 space-y-5">
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <Label className="text-gray-300">Your name</Label>
                  <Input value={form.contactName} onChange={(e) => updateField('contactName', e.target.value)} className="mt-2 border-white/10 bg-surface-elevated text-white" placeholder="Jake Mennenga" />
                </div>
                <div>
                  <Label className="text-gray-300">Work email</Label>
                  <Input type="email" value={form.contactEmail} onChange={(e) => updateField('contactEmail', e.target.value)} className="mt-2 border-white/10 bg-surface-elevated text-white" placeholder="you@company.com" />
                </div>
                <div>
                  <Label className="text-gray-300">Phone</Label>
                  <Input value={form.contactPhone} onChange={(e) => updateField('contactPhone', e.target.value)} className="mt-2 border-white/10 bg-surface-elevated text-white" placeholder="(385) 204-3402" />
                </div>
                <div>
                  <Label className="text-gray-300">Role</Label>
                  <Input value={form.contactRole} onChange={(e) => updateField('contactRole', e.target.value)} className="mt-2 border-white/10 bg-surface-elevated text-white" placeholder="Founder, label manager, operations..." />
                </div>
                <div>
                  <Label className="text-gray-300">Company or label name</Label>
                  <Input value={form.companyName} onChange={(e) => updateField('companyName', e.target.value)} className="mt-2 border-white/10 bg-surface-elevated text-white" placeholder="Mennenga Records" />
                </div>
                <div>
                  <Label className="text-gray-300">Website</Label>
                  <Input value={form.website} onChange={(e) => updateField('website', e.target.value)} className="mt-2 border-white/10 bg-surface-elevated text-white" placeholder="https://..." />
                </div>
                <div>
                  <Label className="text-gray-300">Team size</Label>
                  <Input value={form.teamSize} onChange={(e) => updateField('teamSize', e.target.value)} className="mt-2 border-white/10 bg-surface-elevated text-white" placeholder="5" />
                </div>
                <div>
                  <Label className="text-gray-300">Roster size</Label>
                  <Input value={form.rosterSize} onChange={(e) => updateField('rosterSize', e.target.value)} className="mt-2 border-white/10 bg-surface-elevated text-white" placeholder="18" />
                </div>
              </div>

              <div>
                <Label className="text-gray-300">What do you want to see?</Label>
                <Textarea
                  value={form.description}
                  onChange={(e) => updateField('description', e.target.value)}
                  className="mt-2 min-h-36 border-white/10 bg-surface-elevated text-white"
                  placeholder="Tell us about your current distributor, migration goals, branding needs, or roster setup."
                />
              </div>

              {error ? (
                <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
                  {error}
                </div>
              ) : null}

              <Button type="submit" className="w-full bg-[#0070f3] py-6 text-white hover:bg-[#328bf6]" disabled={loading}>
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Sending request
                  </>
                ) : (
                  <>
                    Book Enterprise Demo
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </>
                )}
              </Button>
            </form>
          )}
        </div>
      </section>
    </PublicPageShell>
  );
}
