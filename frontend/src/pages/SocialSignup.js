import { useMemo, useState } from 'react';
import { AGREEMENT_TERMS_KEY, AGREEMENT_SHA256 } from '../lib/currentAgreement';
import { Link, useNavigate } from 'react-router-dom';
import { Check, Eye, EyeOff, LayoutDashboard, Loader2, ShieldCheck, UserPlus } from 'lucide-react';
import { SocialBrandLockup } from '../components/SocialBrand';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { useAuth } from '../contexts/AuthContext';

const SIGNUP_POST_KYC_NEXT_PATH_KEY = 'trb_signup_post_kyc_next_path';
const SIGNUP_KYC_ATTEMPT_KEY = 'trb_signup_kyc_attempt';

function calculateAge(dob) {
  if (!dob) return null;
  const birthDate = new Date(`${dob}T00:00:00`);
  if (Number.isNaN(birthDate.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const month = today.getMonth() - birthDate.getMonth();
  if (month < 0 || (month === 0 && today.getDate() < birthDate.getDate())) age -= 1;
  return age;
}

export default function SocialSignup() {
  const navigate = useNavigate();
  const { user, loading: authLoading, register } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [dob, setDob] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [guardianAgreement, setGuardianAgreement] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const age = useMemo(() => calculateAge(dob), [dob]);
  const needsGuardian = age !== null && age >= 13 && age < 18;

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (password.length < 6) return setError('Password must be at least 6 characters.');
    if (age === null) return setError('Enter a valid date of birth.');
    if (age < 13) return setError('You must be at least 13 years old to join TRB Today.');
    if (needsGuardian && !guardianName.trim()) return setError('A parent or guardian name is required for members under 18.');
    if (needsGuardian && !guardianAgreement) return setError('Your parent or guardian must approve the account terms.');
    if (!acceptedTerms) return setError('Accept the account terms and community rules to continue.');

    setSubmitting(true);
    try {
      const registeredUser = await register({
        email: email.trim(),
        password,
        name: name.trim(),
        dob,
        guardian_name: needsGuardian ? guardianName.trim() : null,
        guardian_agreement: needsGuardian ? guardianAgreement : false,
        agreement_version: AGREEMENT_TERMS_KEY,
        agreement_sha256: AGREEMENT_SHA256,
        signup_intent_source: 'trb_today',
      });
      if (registeredUser?.signup_kyc_required) {
        try {
          window.sessionStorage.setItem(SIGNUP_POST_KYC_NEXT_PATH_KEY, '/social');
          const attemptId = registeredUser.signup_attempt_id || registeredUser.signup_kyc?.attempt_id;
          const attemptToken = registeredUser.signup_attempt_token;
          if (attemptId && attemptToken) {
            window.sessionStorage.setItem(SIGNUP_KYC_ATTEMPT_KEY, JSON.stringify({
              attempt_id: attemptId,
              attempt_token: attemptToken,
              session_url: registeredUser.signup_kyc_url || registeredUser.signup_kyc?.session_url,
            }));
          }
        } catch {
          // The age-check page can still recover from the authenticated account.
        }
        navigate('/signup/verify');
        return;
      }
      navigate('/social', { replace: true });
    } catch (err) {
      setError(err.message || 'Could not create your TRB Today account.');
    } finally {
      setSubmitting(false);
    }
  };

  if (authLoading) {
    return <div className="flex min-h-screen items-center justify-center bg-[#050505] text-white"><Loader2 className="h-7 w-7 animate-spin text-[#a3a3a3]" /></div>;
  }

  if (user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#050505] px-4 text-white">
        <div className="w-full max-w-lg rounded-3xl border border-[#303030] bg-[#101010] p-8 text-center shadow-2xl">
          <div className="flex justify-center"><SocialBrandLockup /></div>
          <span className="mx-auto mt-8 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-300"><Check className="h-7 w-7" /></span>
          <h1 className="mt-5 text-2xl font-black">Your Record Base account already has access</h1>
          <p className="mt-3 text-sm leading-6 text-[#a3a3a3]">There is nothing else to purchase or activate. Every Record Base member can use TRB Today automatically.</p>
          <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
            <Link to="/social"><Button className="w-full rounded-full bg-white px-6 font-bold text-black hover:bg-[#d7dbdc]">Open TRB Today</Button></Link>
            <Link to="/dashboard"><Button variant="outline" className="w-full rounded-full border-[#3a3a3a] bg-transparent text-white hover:bg-white/10"><LayoutDashboard className="mr-2 h-4 w-4" />TRB Dashboard</Button></Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#050505] bg-[radial-gradient(circle_at_15%_0%,rgba(255,255,255,0.08),transparent_32rem)] px-4 py-8 text-white sm:py-12">
      <div className="mx-auto grid max-w-5xl overflow-hidden rounded-3xl border border-[#303030] bg-[#0d0d0d] shadow-2xl shadow-black/50 lg:grid-cols-[0.9fr_1.1fr]">
        <aside className="border-b border-[#2a2a2a] bg-gradient-to-br from-[#1a1a1a] to-[#080808] p-7 lg:border-b-0 lg:border-r lg:p-10">
          <SocialBrandLockup />
          <p className="mt-10 text-xs font-extrabold uppercase tracking-[0.2em] text-[#8a8a8a]">One account, the whole community</p>
          <h1 className="mt-3 text-3xl font-black leading-tight sm:text-4xl">Join the people behind the music.</h1>
          <p className="mt-4 text-sm leading-7 text-[#a3a3a3]">Create a free Record Base account for TRB Today. If you already use The Record Base, your existing login works automatically.</p>
          <div className="mt-8 space-y-4 text-sm text-[#d4d4d4]">
            {['Post, reply, follow, and discover music people', 'Apply for creator or organization badges', 'Use the same login for Record Base tools later'].map((item) => <p key={item} className="flex items-start gap-3"><ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#a3a3a3]" />{item}</p>)}
          </div>
          <div className="mt-9 rounded-2xl border border-white/10 bg-black/25 p-4">
            <p className="font-bold">Already a Record Base member?</p>
            <p className="mt-1 text-sm text-[#8a8a8a]">Do not create another account.</p>
            <Link to="/login" state={{ from: { pathname: '/social' } }} className="mt-3 inline-flex text-sm font-bold text-white underline underline-offset-4">Sign in with your existing account</Link>
          </div>
        </aside>

        <main className="p-7 sm:p-10">
          <div className="flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10"><UserPlus className="h-5 w-5" /></span><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-[#8a8a8a]">TRB Today signup</p><h2 className="text-2xl font-black">Create your account</h2></div></div>
          <form onSubmit={submit} className="mt-8 space-y-5">
            {error ? <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">{error}</p> : null}
            <div><Label htmlFor="social-signup-name" className="text-[#d4d4d4]">Full name</Label><Input id="social-signup-name" value={name} onChange={(event) => setName(event.target.value)} required autoComplete="name" className="mt-2 border-[#303030] bg-black text-white" /></div>
            <div><Label htmlFor="social-signup-email" className="text-[#d4d4d4]">Email</Label><Input id="social-signup-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="email" className="mt-2 border-[#303030] bg-black text-white" /></div>
            <div><Label htmlFor="social-signup-password" className="text-[#d4d4d4]">Password</Label><div className="relative mt-2"><Input id="social-signup-password" type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} required minLength={6} autoComplete="new-password" className="border-[#303030] bg-black pr-11 text-white" /><button type="button" onClick={() => setShowPassword((current) => !current)} aria-label={showPassword ? 'Hide password' : 'Show password'} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-[#8a8a8a] hover:text-white">{showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button></div></div>
            <div><Label htmlFor="social-signup-dob" className="text-[#d4d4d4]">Date of birth</Label><Input id="social-signup-dob" type="date" value={dob} onChange={(event) => setDob(event.target.value)} required max={new Date().toISOString().slice(0, 10)} autoComplete="bday" className="mt-2 border-[#303030] bg-black text-white" /><p className="mt-1 text-xs text-[#737373]">TRB Today is available to people age 13 and older.</p></div>
            {needsGuardian ? <div className="space-y-3 rounded-2xl border border-amber-500/20 bg-amber-500/[0.06] p-4"><div><Label htmlFor="social-signup-guardian" className="text-amber-100">Parent or guardian name</Label><Input id="social-signup-guardian" value={guardianName} onChange={(event) => setGuardianName(event.target.value)} className="mt-2 border-amber-500/20 bg-black text-white" /></div><label className="flex items-start gap-3 text-sm leading-6 text-amber-100"><input type="checkbox" checked={guardianAgreement} onChange={(event) => setGuardianAgreement(event.target.checked)} className="mt-1 h-4 w-4 accent-white" /><span>I am the parent or guardian and approve this account and its terms.</span></label></div> : null}
            <label className="flex items-start gap-3 rounded-2xl border border-[#303030] bg-black/40 p-4 text-sm leading-6 text-[#b3b3b3]"><input type="checkbox" checked={acceptedTerms} onChange={(event) => setAcceptedTerms(event.target.checked)} className="mt-1 h-4 w-4 accent-white" /><span>I accept The Record Base <Link to="/terms-of-service" className="font-semibold text-white underline underline-offset-4">Terms of Service</Link>, <Link to="/community-guidelines" className="font-semibold text-white underline underline-offset-4">Community Guidelines</Link>, and <Link to="/privacy-policy" className="font-semibold text-white underline underline-offset-4">Privacy Policy</Link>.</span></label>
            <Button type="submit" disabled={submitting} className="h-11 w-full rounded-full bg-white font-black text-black hover:bg-[#d7dbdc]">{submitting ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Creating account…</> : 'Create account and open TRB Today'}</Button>
          </form>
        </main>
      </div>
    </div>
  );
}
