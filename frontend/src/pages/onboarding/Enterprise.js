import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import { Checkbox } from '../../components/ui/checkbox';
import { Music, Building2, Loader2, ArrowRight, ShieldCheck, Users, Globe, Sparkles } from 'lucide-react';
import { motion } from 'framer-motion';
import { planInquiryAPI, paymentsAPI } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { toast } from '../../components/ui/sonner';

const initialForm = {
  companyName: '',
  website: '',
  primaryGenre: '',
  topArtistLink: '',
  catalogSize: '',
  teamSize: '',
  rosterSize: '',
  description: '',
  termsAccepted: false,
};

const initialSeatContacts = [
  { role: 'Primary Admin', name: '', email: '' },
  { role: 'Second Admin', name: '', email: '' },
];

const featureList = [
  'White-label portal branding',
  'Dedicated onboarding and migration',
  'Roster-level team management',
  'Release operations support',
  'Custom workflow planning',
  '$100/month enterprise access',
];

function toNumberOrNull(value) {
  const trimmed = String(value || '').trim();
  if (!trimmed) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

export default function OnboardingEnterprise() {
  const [searchParams] = useSearchParams();
  const referralSlug = (searchParams.get('ref') || '').trim().toLowerCase();
  const checkoutRequested = searchParams.get('checkout') === '1';
  const checkoutApplicationId = (searchParams.get('application_id') || '').trim();
  const { user } = useAuth();
  const [form, setForm] = useState(initialForm);
  const [seatContacts, setSeatContacts] = useState(initialSeatContacts);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [enterpriseApplication, setEnterpriseApplication] = useState(null);
  const [loadingApplication, setLoadingApplication] = useState(true);

  const summaryRows = useMemo(() => [
    { label: 'Company', value: form.companyName || 'Your label or agency' },
    { label: 'Genre', value: form.primaryGenre || 'Primary genre' },
    { label: 'Catalog', value: form.catalogSize ? `${form.catalogSize} releases` : 'Catalog size' },
    { label: 'Seats', value: `${seatContacts.length} seats` },
  ], [form.companyName, form.primaryGenre, form.catalogSize, seatContacts.length]);

  const enterpriseSeatCount = seatContacts.length;
  const enterpriseExtraSeats = Math.max(enterpriseSeatCount - 10, 0);
  const enterpriseEstimate = 100 + (enterpriseExtraSeats * 2);

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const updateSeat = (index, field, value) => {
    setSeatContacts((current) => current.map((seat, seatIndex) => (
      seatIndex === index ? { ...seat, [field]: value } : seat
    )));
  };

  const addSeat = () => {
    setSeatContacts((current) => ([
      ...current,
      { role: `Seat ${current.length + 1}`, name: '', email: '' },
    ]));
  };

  const removeSeat = (index) => {
    if (index < 2) return;
    setSeatContacts((current) => current.filter((_, seatIndex) => seatIndex !== index));
  };

  const fetchEnterpriseApplication = useCallback(async () => {
    if (!user) return;
    setLoadingApplication(true);
    try {
      const { data } = await planInquiryAPI.getAll();
      const apps = Array.isArray(data) ? data : [];
      const currentApp = checkoutApplicationId
        ? apps.find((app) => app.id === checkoutApplicationId && app.plan_type === 'enterprise')
        : apps.find((app) => app.plan_type === 'enterprise');
      setEnterpriseApplication(currentApp || null);
    } catch (err) {
      console.error('Failed to load enterprise application:', err);
    } finally {
      setLoadingApplication(false);
    }
  }, [user, checkoutApplicationId]);

  useEffect(() => {
    fetchEnterpriseApplication();
  }, [fetchEnterpriseApplication]);

  const startCheckout = async (applicationId) => {
    const origin = window.location.origin;
    const { data } = await paymentsAPI.createCheckout(origin, 'enterprise', referralSlug, '', applicationId || checkoutApplicationId || enterpriseApplication?.id || '');
    if (!data?.url) {
      throw new Error('Stripe checkout did not return a redirect URL.');
    }
    window.location.href = data.url;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.termsAccepted) {
      setError('Please accept the enterprise terms to continue.');
      return;
    }
    if (!seatContacts[0]?.name?.trim() || !seatContacts[0]?.email?.trim() || !seatContacts[1]?.name?.trim() || !seatContacts[1]?.email?.trim()) {
      setError('Primary and second admin seats are required before submitting.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      await planInquiryAPI.create({
        plan_type: 'enterprise',
        company_name: form.companyName || null,
        website: form.website || null,
        primary_genre: form.primaryGenre || null,
        top_artist_link: form.topArtistLink || null,
        catalog_size: toNumberOrNull(form.catalogSize),
        team_size: toNumberOrNull(form.teamSize),
        roster_size: toNumberOrNull(form.rosterSize),
        seat_count: seatContacts.length,
        seat_contacts: seatContacts.map((seat) => ({
          role: seat.role,
          name: seat.name || null,
          email: seat.email || null,
        })),
        description: form.description || 'Enterprise application submitted from the onboarding flow.',
        terms_accepted: true,
      });
      setSubmitted(true);
      await fetchEnterpriseApplication();
    } catch (err) {
      console.error('Enterprise application failed:', err);
      const detail = err.response?.data?.detail || err.message || 'Failed to submit the enterprise application.';
      setError(detail);
      toast.error(detail);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] py-12 px-4 text-white">
      <div className="mx-auto max-w-7xl">
        <Link to="/" className="mb-10 flex items-center gap-2" data-testid="enterprise-app-logo">
          <div className="flex h-10 w-10 items-center justify-center rounded bg-[#0070f3]">
            <Music className="h-6 w-6 text-white" />
          </div>
          <span className="font-unbounded text-xl font-bold">The Record Base</span>
        </Link>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="grid gap-8 lg:grid-cols-[1.3fr_0.7fr]"
        >
          <div className="rounded-3xl border border-white/10 bg-surface p-6 shadow-2xl shadow-black/30 sm:p-8">
            <div className="mb-8 flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-amber-500/15">
                <Building2 className="h-6 w-6 text-amber-300" />
              </div>
              <div>
                <p className="text-xs uppercase tracking-[0.3em] text-amber-200">Enterprise Application</p>
                <h1 className="font-unbounded text-3xl font-bold">Apply for white-label access</h1>
              </div>
            </div>

            <p className="max-w-3xl text-sm leading-7 text-gray-300">
              Tell us about your label or agency, pre-invite your core operators, and wait for CAO approval before any Stripe checkout opens.
            </p>

            {error && (
              <div className="mt-6 rounded border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-8 space-y-8">
              <section className="rounded-2xl border border-white/10 bg-black/20 p-5">
                <div className="mb-4 flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[#66a8ff]" />
                  <h2 className="font-semibold text-white">Identity</h2>
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <Label className="text-gray-300">Label or Company Name</Label>
                    <Input value={form.companyName} onChange={(e) => updateField('companyName', e.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" placeholder="Atlas Music Group" />
                  </div>
                  <div>
                    <Label className="text-gray-300">Website or Social Link</Label>
                    <Input value={form.website} onChange={(e) => updateField('website', e.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" placeholder="https://..." />
                  </div>
                  <div>
                    <Label className="text-gray-300">Primary Genre</Label>
                    <Input value={form.primaryGenre} onChange={(e) => updateField('primaryGenre', e.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" placeholder="Hip-hop, pop, EDM..." />
                  </div>
                  <div>
                    <Label className="text-gray-300">Catalog Size</Label>
                    <Input type="number" min="0" value={form.catalogSize} onChange={(e) => updateField('catalogSize', e.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" placeholder="24" />
                  </div>
                </div>
              </section>

              <section className="rounded-2xl border border-white/10 bg-black/20 p-5">
                <div className="mb-4 flex items-center gap-2">
                  <Globe className="h-4 w-4 text-[#66a8ff]" />
                  <h2 className="font-semibold text-white">Catalog Proof</h2>
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <Label className="text-gray-300">Top Artist Link</Label>
                    <Input value={form.topArtistLink} onChange={(e) => updateField('topArtistLink', e.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" placeholder="Spotify, Apple Music, or artist page" />
                  </div>
                  <div>
                    <Label className="text-gray-300">Roster Size</Label>
                    <Input type="number" min="0" value={form.rosterSize} onChange={(e) => updateField('rosterSize', e.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" placeholder="12" />
                  </div>
                  <div>
                    <Label className="text-gray-300">Team Size</Label>
                    <Input type="number" min="0" value={form.teamSize} onChange={(e) => updateField('teamSize', e.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" placeholder="4" />
                  </div>
                  <div>
                    <Label className="text-gray-300">Application Notes</Label>
                    <Textarea value={form.description} onChange={(e) => updateField('description', e.target.value)} className="mt-1 h-28 bg-surface-elevated border-white/10 text-white" placeholder="Tell us how your team works and what you need from the portal." />
                  </div>
                </div>
              </section>

              <section className="rounded-2xl border border-white/10 bg-black/20 p-5">
                <div className="mb-4 flex items-center gap-2">
                  <Users className="h-4 w-4 text-[#66a8ff]" />
                  <h2 className="font-semibold text-white">Team</h2>
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  {seatContacts.map((seat, index) => (
                    <div key={seat.role} className="rounded-xl border border-white/10 bg-surface-elevated/60 p-4">
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-sm font-medium text-white">{seat.role}</p>
                        {index >= 2 && (
                          <button type="button" onClick={() => removeSeat(index)} className="text-xs text-red-300 hover:text-red-200">
                            Remove
                          </button>
                        )}
                      </div>
                      <div className="mt-3 space-y-3">
                        <div>
                          <Label className="text-xs text-gray-400">Name</Label>
                          <Input value={seat.name} onChange={(e) => updateSeat(index, 'name', e.target.value)} className="mt-1 bg-black/20 border-white/10 text-white" placeholder="Jane Doe" />
                        </div>
                        <div>
                          <Label className="text-xs text-gray-400">Email</Label>
                          <Input type="email" value={seat.email} onChange={(e) => updateSeat(index, 'email', e.target.value)} className="mt-1 bg-black/20 border-white/10 text-white" placeholder="jane@label.com" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-gray-400">
                    Start with 2 seats, then add more as your team grows.
                  </p>
                  <Button type="button" onClick={addSeat} variant="outline" className="border-white/10 bg-transparent text-white hover:bg-white/[0.04]">
                    Add Seat
                  </Button>
                </div>
              </section>

              <section className="rounded-2xl border border-white/10 bg-black/20 p-5">
                <div className="flex items-start gap-3">
                  <Checkbox checked={form.termsAccepted} onCheckedChange={(checked) => updateField('termsAccepted', Boolean(checked))} className="mt-1 border-white/30" />
                  <div>
                    <h2 className="font-semibold text-white">Agreement</h2>
                    <p className="mt-1 text-sm leading-6 text-gray-400">
                      I confirm that this account is a real label or agency, that I have permission to invite the listed admins, and that I agree to the enterprise terms and white-label service model.
                    </p>
                  </div>
                </div>
              </section>

              {submitted && (
                <div className="rounded border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-200">
                  Application saved. You will get a checkout email after CAO approval.
                </div>
              )}

              <Button type="submit" disabled={loading} className="w-full bg-amber-500 text-black hover:bg-amber-400">
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Submitting application...
                  </>
                ) : (
                  <>
                    Submit Application
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </>
                )}
              </Button>
            </form>
          </div>

          <aside className="space-y-6">
            <div className="rounded-3xl border border-amber-500/20 bg-[radial-gradient(circle_at_top,rgba(245,158,11,0.16),rgba(10,10,10,0.92)_55%)] p-6">
              <p className="text-xs uppercase tracking-[0.24em] text-amber-200">Enterprise Summary</p>
              <h2 className="mt-2 font-unbounded text-2xl font-bold text-white">$100 / month</h2>
              <p className="mt-3 text-sm leading-6 text-gray-300">
                White-label service for labels and agencies that want branded access, onboarding help, and a private portal.
              </p>

              <div className="mt-5 space-y-3">
                {featureList.map((feature) => (
                  <div key={feature} className="flex items-start gap-2 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-gray-200">
                    <ShieldCheck className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-300" />
                    <span>{feature}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-3xl border border-white/10 bg-surface p-6">
              <p className="text-xs uppercase tracking-[0.24em] text-[#66a8ff]">Enterprise Status</p>
              <div className="mt-4 space-y-3 text-sm text-gray-300">
                {summaryRows.map((row) => (
                  <div key={row.label} className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-black/20 px-4 py-3">
                    <span className="text-gray-400">{row.label}</span>
                    <span className="text-right text-white">{row.value}</span>
                  </div>
                ))}
              </div>

              <div className="mt-6 rounded-2xl border border-[#0070f3]/20 bg-[#0070f3]/10 p-4 text-sm text-[#c7ddff]">
                {loadingApplication
                  ? 'Checking application status...'
                  : enterpriseApplication?.status === 'paid'
                    ? 'Enterprise is active and your portal access is ready.'
                    : (enterpriseApplication?.status === 'approved_pending_payment' || enterpriseApplication?.status === 'approved')
                    ? (checkoutRequested ? 'CAO approved this application. Your checkout link is ready.' : 'CAO approved this application. Checkout is waiting on your email link.')
                    : 'Your application is pending CAO review.'}
              </div>

              <div className="mt-4 rounded-2xl border border-white/10 bg-black/20 p-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm text-gray-400">Monthly estimate</span>
                  <span className="font-unbounded text-xl text-white">${enterpriseEstimate}</span>
                </div>
                <p className="mt-2 text-xs leading-6 text-gray-500">
                  $100 includes up to 10 seats. Every seat after that adds $2/month.
                </p>
              </div>

              {(enterpriseApplication?.status === 'approved_pending_payment' || enterpriseApplication?.status === 'approved') && (
                <Button
                  type="button"
                  onClick={() => startCheckout(enterpriseApplication?.id)}
                  className="mt-4 w-full bg-amber-500 text-black hover:bg-amber-400"
                >
                  Proceed to Stripe
                </Button>
              )}
            </div>

            <div className="rounded-3xl border border-white/10 bg-surface-elevated p-6">
              <p className="text-sm font-medium text-white">Already submitted?</p>
              <p className="mt-2 text-sm leading-6 text-gray-400">
                {user ? 'You can continue from here without leaving the application flow.' : 'Sign in first, then come back here to finish the enterprise application.'}
              </p>
            </div>
          </aside>
        </motion.div>
      </div>
    </div>
  );
}
