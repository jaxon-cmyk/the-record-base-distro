import { useEffect, useState } from 'react';
import { Loader2, Music2 } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { api } from '../api';
import { useDocumentMeta } from '../useDocumentMeta';
import { BioLinkPage } from '../FFMBioLinkPage';
import PrivacyPanel,{usePagePrivacy} from '../components/PrivacyPanel';

function incomingReferrer() {
  try { return document.referrer ? new URL(document.referrer).hostname : ''; } catch { return ''; }
}

export default function PublicBioLink() {
  const { slug, affiliateSlug, bioHandle } = useParams();
  const bioSlug = String(slug || affiliateSlug || (bioHandle?.startsWith('@') ? bioHandle : '') || '').replace(/^@+/, '');
  const [profile, setProfile] = useState(null);
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [signupSuccess, setSignupSuccess] = useState(false);
  const [signupError, setSignupError] = useState('');
  const privacy=usePagePrivacy(profile?.id ? `bio:${bioSlug}` : '',()=>api.post(`/public/bio-links/${bioSlug}/events`,{referrer:incomingReferrer()}).catch(()=>{}));
  useDocumentMeta({ title: profile?.artist_name ? `${profile.artist_name} | Music & Links` : 'Bio Links | The Record Base', description: profile?.bio || 'Music, links and updates from your favorite artist.', canonicalPath: `/@${bioSlug}`, image: profile?.image_url, imageAlt: profile?.artist_name || 'Artist', noindex: !profile });

  useEffect(() => {
    let alive = true;
    setProfile(null); setSignupSuccess(false); setSignupError(''); setEmail('');
    if (!bioSlug) { setProfile(false); return () => { alive = false; }; }
    api.get(`/public/bio-links/${bioSlug}`).then(({ data }) => {
      if (!alive) return;
      setProfile(data);

    }).catch(() => alive && setProfile(false));
    return () => { alive = false; };
  }, [bioSlug]);
  const submit = async () => {
    if (!email || submitting) return;
    setSubmitting(true); setSignupError('');
    try { await api.post(`/public/bio-links/${bioSlug}/signups`, { email }); setEmail(''); setSignupSuccess(true); }
    catch (error) { setSignupError(typeof error.response?.data?.detail === 'string' ? error.response.data.detail : 'Could not join the list. Please try again.'); }
    finally { setSubmitting(false); }
  };
  const track = (linkId) => privacy.choice.performance && api.post(`/public/bio-links/${bioSlug}/events`, { link_id: linkId, referrer: incomingReferrer() }).catch(() => {});
  if (profile === null) return <div className="flex min-h-screen items-center justify-center bg-[#101114]"><Loader2 aria-label="Loading artist page" className="h-7 w-7 animate-spin text-white" /></div>;
  if (profile === false) return <div className="flex min-h-screen items-center justify-center bg-[#101114] px-6 text-center text-white"><div><Music2 className="mx-auto h-8 w-8 text-gray-500" /><h1 className="mt-4 text-2xl">This Bio Link is unavailable.</h1><p className="mt-3 text-sm text-gray-400">The artist may be updating their page. Check back soon.</p></div></div>;
  return <main><BioLinkPage profile={profile} onTrack={track} onSignup={submit} email={email} onEmailChange={setEmail} submitting={submitting} signupSuccess={signupSuccess} signupError={signupError} /><PrivacyPanel artistName={profile.artist_name} imageUrl={profile.image_url} privacy={privacy}/></main>;
}
