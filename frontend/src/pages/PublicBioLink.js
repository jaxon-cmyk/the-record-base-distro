import { useEffect, useState } from 'react';
import { ExternalLink, Globe2, Instagram, Loader2, Mail, Music2, Play, Youtube } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { toast } from '../components/ui/sonner';
import { api } from '../lib/api';

const socialIcons = { website: Globe2, spotify: Music2, instagram: Instagram, youtube: Youtube, apple_music: Music2, tiktok: Play, soundcloud: Music2 };

export default function PublicBioLink() {
  const { slug, affiliateSlug } = useParams();
  const bioSlug = String(slug || affiliateSlug || '').replace(/^@+/, '');
  const [profile, setProfile] = useState(null);
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let alive = true;
    if (!bioSlug) {
      setProfile(false);
      return () => { alive = false; };
    }
    api.get(`/public/bio-links/${bioSlug}`).then(({ data }) => {
      if (!alive) return;
      setProfile(data);
      api.post(`/public/bio-links/${bioSlug}/events`, {}).catch(() => {});
    }).catch(() => alive && setProfile(false));
    return () => { alive = false; };
  }, [bioSlug]);

  const submit = async (event) => {
    event.preventDefault();
    if (!email) return;
    setSubmitting(true);
    try { await api.post(`/public/bio-links/${bioSlug}/signups`, { email }); setEmail(''); toast.success('You are on the list.'); }
    catch (error) { toast.error(error.response?.data?.detail || 'Could not join the list.'); }
    finally { setSubmitting(false); }
  };
  const track = (linkId) => api.post(`/public/bio-links/${bioSlug}/events`, { link_id: linkId }).catch(() => {});

  if (profile === null) return <div className="flex min-h-screen items-center justify-center bg-[#0b0d10]"><Loader2 className="h-7 w-7 animate-spin text-white" /></div>;
  if (profile === false) return <div className="flex min-h-screen items-center justify-center bg-[#0b0d10] px-6 text-center text-white"><div><Music2 className="mx-auto h-8 w-8 text-gray-500" /><h1 className="mt-4 font-unbounded text-2xl">This Bio Link is unavailable.</h1></div></div>;
  const accent = profile.accent_color || '#16a34a';
  return <main className="min-h-screen bg-[#0b0d10] px-4 py-10 text-white" style={{ '--bio-accent': accent }}>
    <div className="mx-auto max-w-md text-center">
      {profile.image_url ? <img src={profile.image_url} alt={profile.artist_name} className="mx-auto h-28 w-28 rounded-full border-2 object-cover" style={{ borderColor: accent }} /> : <div className="mx-auto flex h-28 w-28 items-center justify-center rounded-full bg-white/10"><Music2 className="h-10 w-10" /></div>}
      <h1 className="mt-5 font-unbounded text-2xl">{profile.artist_name}</h1>
      {profile.bio && <p className="mt-3 text-sm leading-6 text-gray-300">{profile.bio}</p>}
      {Object.keys(profile.social_links || {}).length > 0 && <div className="mt-5 flex justify-center gap-3">{Object.entries(profile.social_links).map(([network, url]) => { const Icon = socialIcons[network] || ExternalLink; return <a key={network} href={url} target="_blank" rel="noreferrer" aria-label={network} className="p-2 text-gray-300 hover:text-white"><Icon className="h-5 w-5" /></a>; })}</div>}
      <div className="mt-8 space-y-3">{profile.links.map((link) => <a key={link.id} href={link.url} target="_blank" rel="noreferrer" onClick={() => track(link.id)} className="group flex min-h-14 items-center border border-white/15 bg-white/[0.06] p-2 text-left transition hover:bg-white/[0.12]" style={{ borderColor: `${accent}66` }}><div className="flex h-10 w-10 items-center justify-center bg-black/30">{link.artwork_url ? <img src={link.artwork_url} alt="" className="h-full w-full object-cover" /> : <ExternalLink className="h-4 w-4" />}</div><span className="min-w-0 flex-1 px-3 text-sm font-medium">{link.title}</span><ExternalLink className="mr-2 h-4 w-4 text-gray-400" /></a>)}</div>
      <form onSubmit={submit} className="mt-8 border-t border-white/10 pt-7"><label className="flex items-center justify-center gap-2 text-sm font-medium"><Mail className="h-4 w-4" />Stay in the loop</label><div className="mt-3 flex gap-2"><input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Email address" className="min-w-0 flex-1 border border-white/15 bg-white/5 px-3 text-sm text-white outline-none focus:border-white/50" /><button disabled={submitting} className="px-4 text-sm font-semibold text-black" style={{ backgroundColor: accent }}>{submitting ? '...' : 'Join'}</button></div></form>
      <p className="mt-10 text-xs text-gray-600">Powered by The Record Base</p>
    </div>
  </main>;
}
