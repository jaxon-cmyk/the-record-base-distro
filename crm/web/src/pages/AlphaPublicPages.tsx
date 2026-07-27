import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  CircleCheck,
  Clock3,
  KeyRound,
  LoaderCircle,
  MailCheck,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { BrandMark, Button, Pill } from '../components/UI';
import { demoCalendars, demoLeadForms } from '../data/demoAlpha';
import { CRMApiError, crmApi } from '../lib/api';
import type { BookingSlot, LeadFormField, PublicBookingCalendar, PublicLeadForm } from '../lib/types';
import { useCRM } from '../state/CRMContext';

function PublicFlowShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="public-flow">
      <header><Link to="/"><BrandMark /></Link><span><ShieldCheck size={14} /> Secure CRM workspace</span></header>
      <main>{children}</main>
      <footer>CRM keeps account, consent, and scheduling history in one auditable workspace.</footer>
    </div>
  );
}

export function PasswordResetPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (token) {
        if (password !== confirmPassword) throw new Error('Passwords do not match.');
        const result = await crmApi.auth.confirmPasswordReset(token, password);
        setMessage(result.message || 'Your password has been updated.');
      } else {
        const result = await crmApi.auth.requestPasswordReset(email);
        setMessage(result.message || 'If the account exists, a recovery message is on its way.');
      }
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Account recovery could not be completed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <PublicFlowShell>
      <section className="public-flow-card auth-card">
        <span className="flow-icon"><KeyRound size={23} /></span>
        <span className="eyebrow">ACCOUNT RECOVERY</span>
        <h1>{token ? 'Choose a new password' : 'Reset your password'}</h1>
        <p>{token ? 'Use at least 10 characters with a letter and number.' : 'Enter your CRM email. For privacy, the response is the same whether or not an account exists.'}</p>
        {message ? (
          <div className="flow-success"><CircleCheck size={25} /><h2>{token ? 'Password updated' : 'Recovery request recorded'}</h2><p>{message}</p>{!token && <div className="delivery-warning"><strong>Email delivery is not connected in external alpha.</strong><span>No recovery email was sent. Password confirmation is implemented, but it requires the CRM-only email worker planned for the production environment.</span></div>}<Link className="button button--primary" to="/login">Back to log in</Link></div>
        ) : (
          <form className="auth-form" onSubmit={submit}>
            {token ? <><label>New password<input required minLength={10} pattern="(?=.*[A-Za-z])(?=.*\d).{10,}" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} /></label><label>Confirm password<input required type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} /></label></> : <label>Email address<input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@company.com" /></label>}
            {error && <div className="form-error">{error}</div>}
            <Button type="submit" disabled={loading}>{loading ? <><LoaderCircle className="spin" size={16} /> Working…</> : token ? 'Update password' : 'Send recovery link'} {!loading && <ArrowRight size={16} />}</Button>
          </form>
        )}
        <p className="auth-switch"><Link to="/login"><ArrowLeft size={13} /> Return to login</Link></p>
      </section>
    </PublicFlowShell>
  );
}

export function EmailVerificationPage() {
  const { user } = useCRM();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const [email, setEmail] = useState(user?.email || '');
  const [state, setState] = useState<'idle' | 'working' | 'done' | 'error'>(token ? 'working' : 'idle');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!token) return;
    let active = true;
    crmApi.auth.confirmEmailVerification(token)
      .then((result) => { if (active) { setMessage(result.message || 'Your email is verified.'); setState('done'); } })
      .catch((error) => { if (active) { setMessage(error instanceof Error ? error.message : 'This verification link is invalid or expired.'); setState('error'); } });
    return () => { active = false; };
  }, [token]);

  async function resend(event: React.FormEvent) {
    event.preventDefault();
    setState('working');
    try {
      const result = await crmApi.auth.requestEmailVerification(email || undefined);
      setMessage(result.message || 'If eligible, a verification message is on its way.');
      setState('done');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Verification could not be requested.');
      setState('error');
    }
  }

  return (
    <PublicFlowShell>
      <section className="public-flow-card auth-card">
        <span className="flow-icon"><MailCheck size={23} /></span><span className="eyebrow">VERIFY YOUR ACCOUNT</span><h1>{token ? 'Checking your email link' : 'Verify your email'}</h1>
        <p>Verification protects invitations, recovery, and workspace access.</p>
        {state === 'working' && <div className="flow-loading"><LoaderCircle className="spin" size={22} /> Verifying securely…</div>}
        {(state === 'done' || state === 'error') && <div className={state === 'done' ? 'flow-success' : 'form-error'}>{state === 'done' && <CircleCheck size={23} />}<p>{message}</p>{state === 'done' && !token && <div className="delivery-warning"><strong>Email delivery is not connected in external alpha.</strong><span>Your workspace still works, but this request will not produce an email until the isolated CRM email worker is configured.</span></div>}{state === 'done' && <Link className="button button--primary" to={token ? '/app' : '/onboarding'}>{token ? 'Open CRM' : 'Continue workspace setup'}</Link>}</div>}
        {!token && state !== 'working' && <form className="auth-form" onSubmit={resend}><label>Email address<input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label><Button type="submit">Send verification link <ArrowRight size={16} /></Button></form>}
        <p className="auth-switch"><Link to="/login">Back to login</Link></p>
      </section>
    </PublicFlowShell>
  );
}

export function InvitationAcceptPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(token ? '' : 'This invitation link is missing its token.');
  const [done, setDone] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault(); setLoading(true); setError('');
    try { await crmApi.auth.acceptInvitation({ token, full_name: fullName || undefined, password: password || undefined }); setDone(true); }
    catch (submitError) { setError(submitError instanceof Error ? submitError.message : 'Invitation could not be accepted.'); }
    finally { setLoading(false); }
  }

  return <PublicFlowShell><section className="public-flow-card auth-card"><span className="flow-icon"><UserPlus size={23} /></span><span className="eyebrow">TEAM INVITATION</span><h1>Join your CRM workspace</h1><p>Accept the role and workspace access selected by the organization owner.</p>{done ? <div className="flow-success"><CircleCheck size={25} /><h2>Invitation accepted</h2><p>Your access is ready. Sign in with your CRM account.</p><Link className="button button--primary" to="/login">Continue to login</Link></div> : <form className="auth-form" onSubmit={submit}><label>Full name<input autoComplete="name" value={fullName} onChange={(event) => setFullName(event.target.value)} placeholder="Only needed for a new account" /></label><label>Create password<input type="password" minLength={10} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Only needed for a new account" /></label>{error && <div className="form-error">{error}</div>}<Button type="submit" disabled={loading || !token}>{loading ? 'Accepting…' : 'Accept invitation'} <ArrowRight size={16} /></Button></form>}</section></PublicFlowShell>;
}

function fieldValue(form: HTMLFormElement, key: string) {
  const data = new FormData(form);
  return String(data.get(key) || '').trim();
}

export function PublicLeadFormPage() {
  const { workspaceSlug = '', formSlug = '' } = useParams();
  const isDemo = workspaceSlug === 'demo';
  const [form, setForm] = useState<PublicLeadForm | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ contact_created: boolean } | null>(null);

  useEffect(() => {
    let active = true;
    const load = isDemo
      ? Promise.resolve(demoLeadForms.find((item) => (item.public_id || item.slug) === formSlug) as PublicLeadForm | undefined)
      : crmApi.leadForms.publicGet(formSlug);
    load.then((item) => { if (active) { setForm(item || null); setError(item ? '' : 'This lead form was not found.'); } })
      .catch((loadError) => { if (active) setError(loadError instanceof Error ? loadError.message : 'This lead form is unavailable.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [formSlug, isDemo]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSubmitting(true); setError('');
    const element = event.currentTarget;
    const emailOptIn = new FormData(element).get('email_consent') === 'yes';
    const smsOptIn = new FormData(element).get('sms_consent') === 'yes';
    const payload = {
      first_name: fieldValue(element, 'first_name'), last_name: fieldValue(element, 'last_name'), email: fieldValue(element, 'email') || undefined,
      phone: fieldValue(element, 'phone') || undefined, company_name: fieldValue(element, 'company_name') || undefined,
      consents: { email: emailOptIn, sms: smsOptIn },
    };
    try {
      const submission = isDemo ? { contact_created: true } : await crmApi.leadForms.submit(formSlug, payload);
      setResult(submission);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Your request could not be submitted.');
    } finally { setSubmitting(false); }
  }

  if (loading) return <PublicFlowShell><div className="flow-loading"><LoaderCircle className="spin" /> Loading form…</div></PublicFlowShell>;
  if (!form || error && !result) return <PublicFlowShell><section className="public-flow-card"><h1>Form unavailable</h1><p>{error}</p></section></PublicFlowShell>;
  return <PublicFlowShell><section className="public-flow-card capture-card"><Pill tone={isDemo ? 'amber' : 'green'}>{isDemo ? 'Demo submission' : 'Secure form'}</Pill><h1>{form.name}</h1><p>Tell {form.workspace_name || 'the team'} how they can help. Required fields are marked.</p>{result ? <div className="flow-success"><CircleCheck size={30} /><h2>Thanks—your request is in.</h2><p>{result.contact_created ? 'A new customer record was created.' : 'Your existing customer record was updated without creating a duplicate.'}</p></div> : <form className="public-capture-form" onSubmit={submit}>{form.fields.map((field) => <DynamicLeadField key={field.key} field={field} />)}<fieldset className="consent-box"><legend>Communication choices</legend><label><input type="checkbox" name="email_consent" value="yes" /><span><strong>Email updates</strong><small>I agree to receive relevant email follow-up. I can unsubscribe at any time.</small></span></label><label><input type="checkbox" name="sms_consent" value="yes" /><span><strong>Text messages</strong><small>I agree to receive recurring texts related to this request. Message and data rates may apply. Reply STOP to opt out.</small></span></label><p>Submitting the form does not automatically opt you into either channel. Your choices are stored with the form version, source, and timestamp.</p></fieldset>{error && <div className="form-error">{error}</div>}<Button type="submit" disabled={submitting}>{submitting ? 'Submitting…' : 'Send request'} <ArrowRight size={16} /></Button></form>}</section></PublicFlowShell>;
}

function DynamicLeadField({ field }: { field: LeadFormField }) {
  if (field.type === 'textarea') return <label>{field.label}{field.required && ' *'}<textarea name={field.key} required={field.required} /></label>;
  if (field.type === 'select') return <label>{field.label}{field.required && ' *'}<select name={field.key} required={field.required}><option value="">Choose one</option>{field.options?.map((option) => <option key={option}>{option}</option>)}</select></label>;
  return <label>{field.label}{field.required && ' *'}<input name={field.key} required={field.required} type={field.type} /></label>;
}

function demoSlots(date: string, durationMinutes: number): BookingSlot[] {
  return [9, 10, 13, 14, 15].map((hour) => {
    const start = new Date(`${date}T${String(hour).padStart(2, '0')}:00:00`);
    return { start_at: start.toISOString(), end_at: new Date(start.getTime() + durationMinutes * 60_000).toISOString() };
  });
}

export function PublicBookingPage() {
  const { workspaceSlug = '', calendarSlug = '' } = useParams();
  const isDemo = workspaceSlug === 'demo';
  const defaultDate = useMemo(() => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10), []);
  const [calendar, setCalendar] = useState<PublicBookingCalendar | null>(null);
  const [date, setDate] = useState(defaultDate);
  const [slots, setSlots] = useState<BookingSlot[]>([]);
  const [selected, setSelected] = useState<BookingSlot | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [booked, setBooked] = useState<{ start_at: string; status: string } | null>(null);

  useEffect(() => {
    let active = true;
    const load = isDemo ? Promise.resolve(demoCalendars.find((item) => (item.public_id || item.slug) === calendarSlug)) : crmApi.calendars.publicGet(calendarSlug);
    load.then((item) => { if (active) setCalendar(item || null); }).catch((loadError) => { if (active) setError(loadError instanceof Error ? loadError.message : 'This booking page is unavailable.'); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [calendarSlug, isDemo]);

  useEffect(() => {
    if (!calendar) return;
    setSelected(null);
    const load = isDemo ? Promise.resolve(demoSlots(date, calendar.duration_minutes)) : crmApi.calendars.slots(calendarSlug, date);
    load.then(setSlots).catch((slotError) => setError(slotError instanceof Error ? slotError.message : 'Availability could not be loaded.'));
  }, [calendar, calendarSlug, date, isDemo]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selected) return; setSubmitting(true); setError('');
    const element = event.currentTarget;
    const payload = { start_at: selected.start_at, first_name: fieldValue(element, 'first_name'), last_name: fieldValue(element, 'last_name'), email: fieldValue(element, 'email'), phone: fieldValue(element, 'phone') || undefined, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone };
    try { const result = isDemo ? { start_at: selected.start_at, status: 'booked' } : await crmApi.calendars.book(calendarSlug, payload); setBooked(result); }
    catch (submitError) { setError(submitError instanceof CRMApiError && submitError.status === 409 ? 'That time was just booked. Choose another available time.' : submitError instanceof Error ? submitError.message : 'The appointment could not be booked.'); }
    finally { setSubmitting(false); }
  }

  if (loading) return <PublicFlowShell><div className="flow-loading"><LoaderCircle className="spin" /> Loading availability…</div></PublicFlowShell>;
  if (!calendar) return <PublicFlowShell><section className="public-flow-card"><h1>Booking page unavailable</h1><p>{error || 'This calendar was not found.'}</p></section></PublicFlowShell>;
  return <PublicFlowShell><section className="public-flow-card booking-card"><Pill tone={isDemo || calendar.provider_status !== 'connected' ? 'amber' : 'green'}>{isDemo ? 'Demo booking' : calendar.provider_status === 'connected' ? 'Calendar connected' : 'CRM calendar · provider not connected'}</Pill><span className="flow-icon"><CalendarDays size={24} /></span><h1>{calendar.name}</h1><p><Clock3 size={14} /> {calendar.duration_minutes} minutes · {calendar.timezone}</p>{booked ? <div className="flow-success"><CircleCheck size={30} /><h2>You’re booked.</h2><p>{new Date(booked.start_at).toLocaleString([], { dateStyle: 'full', timeStyle: 'short' })}</p><small>{isDemo ? 'This is a demo appointment; no external invite was sent.' : 'The appointment is saved in CRM. External calendar invitations depend on provider connection status.'}</small></div> : <div className="booking-layout"><div className="booking-slots"><label>Choose a date<input type="date" min={new Date().toISOString().slice(0, 10)} value={date} onChange={(event) => setDate(event.target.value)} /></label><div>{slots.length ? slots.map((slot) => <button type="button" key={slot.start_at} className={selected?.start_at === slot.start_at ? 'selected' : ''} onClick={() => setSelected(slot)}>{new Date(slot.start_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}{selected?.start_at === slot.start_at && <Check size={14} />}</button>) : <p>No open times on this date.</p>}</div></div><form className="public-capture-form" onSubmit={submit}><div className="form-row"><label>First name<input required name="first_name" /></label><label>Last name<input required name="last_name" /></label></div><label>Email<input required name="email" type="email" /></label><label>Phone (optional)<input name="phone" type="tel" /></label>{error && <div className="form-error">{error}</div>}<Button type="submit" disabled={!selected || submitting}>{submitting ? 'Booking…' : selected ? 'Confirm appointment' : 'Choose a time'} <ArrowRight size={16} /></Button></form></div>}</section></PublicFlowShell>;
}
