import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { CalendarClock, CheckCircle2, Loader2, Music2 } from 'lucide-react';
import { api, publicAPI } from '../api';
import { PlatformIcon } from '../../components/bio-links/BioLinkPage';
import { MusicPlatformLogo, MusicPlatformLink } from '../../components/bio-links/MusicPlatformLink';
import { MUSIC_PLATFORMS, MUSIC_PLATFORM_LABELS } from '../../lib/musicPlatforms';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '../../components/ui/dialog';
import { useDocumentMeta } from '../useDocumentMeta';
import {PAGE_DEFAULTS,pageStyle,visibleServices} from '../linkTools';
import {FutureReleaseSignup} from './PublicTools';
import PrivacyPanel,{usePagePrivacy} from '../components/PrivacyPanel';

const labels = MUSIC_PLATFORM_LABELS;
const message = (err, fallback) => typeof err?.response?.data?.detail === 'string' ? err.response.data.detail : fallback;

export default function PreSavePage() {
  const { releaseId, campaignSlug } = useParams();
  const navigate = useNavigate();
  const [release, setRelease] = useState(null);
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [connected, setConnected] = useState(false);
  const [joined, setJoined] = useState(false);
  const [selectedServices, setSelectedServices] = useState([]);
  const [serviceJoined, setServiceJoined] = useState(false);
  const [savedServices, setSavedServices] = useState([]);
  const privacy=usePagePrivacy(release?.id&&campaignSlug?`campaign:${campaignSlug}`:'',()=>{let referrer='';try{referrer=document.referrer?new URL(document.referrer).hostname:'';}catch{}api.post(`/public/campaign-events/${campaignSlug}`,{referrer,channel:new URLSearchParams(window.location.search).get('utm_source')||''}).catch(()=>{});});
  useDocumentMeta({ title: release?.page_settings?.share_title || (release ? `${release.title} — Music & Links` : 'Music & Links | TRB Links'), description: release?.page_settings?.share_description || release?.description || release?.marketing_settings?.fan_message || 'Connect Spotify to save this release when it arrives.', canonicalPath: campaignSlug ? `/p/${campaignSlug}` : `/pre-save/${releaseId}`, image: release?.page_settings?.share_image_url || release?.artwork_url, noindex: !release });
  useEffect(() => {
    let alive = true;
    setRelease(null); setLoading(true); setError(''); setSuccess(''); setEmail(''); setConsent(false); setSelectedServices([]); setServiceJoined(false);
    const params = new URLSearchParams(window.location.search);
    setConnected(params.get('spotify') === 'connected'); setJoined(params.get('joined') === '1');
    if (params.has('spotify_error')) setError('Spotify was not connected. Please try again and approve library access.');

    const request = campaignSlug ? api.get(`/public/pre-save-campaigns/${campaignSlug}`) : publicAPI.getPreSaveRelease(releaseId);
    request.then(({ data }) => {
      if (!alive) return;
      if (!campaignSlug) {
        // Old shared URLs resolve to the artist's current campaign slug.
        const target = new URL(data.pre_save_url || `/pre-save/${encodeURIComponent(releaseId)}`, window.location.origin);
        const canonicalPath = target.origin === window.location.origin && /^\/pre-save\/c\/[^/]+$/.test(target.pathname)
          ? target.pathname : `/pre-save/${encodeURIComponent(releaseId)}`;
        if (window.location.pathname !== canonicalPath) {
          setRelease(data);
          navigate(`${canonicalPath}${window.location.search}${window.location.hash}`, { replace: true });
          return;
        }
      }
      setRelease(data);
    }).catch(err => alive && setError(message(err, 'This pre-save is unavailable.'))).finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [releaseId, campaignSlug, navigate]);
  const submit = async (spotify) => {
    if (submitting) return;
    setError(''); setSuccess(''); setSubmitting(spotify ? 'spotify' : 'email');
    try {
      const body = { email: email.trim(), ...(spotify ? { consent } : {}) };
      if (spotify) {
        if (!consent) { setError('Allow this release to be saved to your Spotify library first.'); return; }
        const { data } = campaignSlug ? await api.post(`/public/pre-save-campaigns/${campaignSlug}/spotify`, body) : await publicAPI.startSpotifyPreSave(releaseId, body);
        // Only the provider's authorization page is an acceptable redirect.
        const target = new URL(data.auth_url);
        if (target.protocol !== 'https:' || target.hostname !== 'accounts.spotify.com' || target.pathname !== '/authorize') throw new Error('Unexpected authorization destination');
        window.location.assign(target.href);
      } else {
        const { data } = campaignSlug ? await api.post(`/public/pre-save-campaigns/${campaignSlug}/signups`, body) : await publicAPI.preSave(releaseId, body);
        setJoined(true); setSuccess(data.message || 'You are on the release list.');
      }
    } catch (err) { setError(message(err, 'Could not complete your request. Please try again.')); }
    finally { setSubmitting(''); }
  };
  const subscribeServices = async (event) => {
    event.preventDefault();
    if (!selectedServices.length || submitting) return;
    setSubmitting('services'); setError('');
    try {
      const { data } = await api.post(`/public/pre-save-campaigns/${campaignSlug}/signups`, { email: email.trim(), platforms: selectedServices });
      setSuccess(data.message); setServiceJoined(true); setSavedServices(current => [...new Set([...current,...selectedServices])]);
    } catch (err) { setError(message(err, 'Could not save your service choices.')); }
    finally { setSubmitting(''); }
  };
  const artists = release?.artist_name || (release?.primary_artists || []).map(item => typeof item === 'string' ? item : item.name).filter(Boolean).join(', ');
  const marketing = release?.marketing_settings || {};
  const links = { ...(release?.platform_links || {}), ...(release?.spotify_release_url ? { spotify: release.spotify_release_url } : {}), ...(release?.apple_music_release_url ? { apple_music: release.apple_music_release_url } : {}) };
  const upcoming = Boolean(release?.pre_save_eligible);
  const settings={...PAGE_DEFAULTS,...release?.page_settings};
  const visiblePlatforms=visibleServices({...release,platform_links:links});
  return <main className={`ffm-link-page ffm-public-link style-${settings.button_style} layout-${settings.layout} min-h-screen px-5 py-12`} style={pageStyle(release||{})}>
    {loading ? <div className="flex min-h-[60vh] items-center justify-center"><Loader2 className="animate-spin" aria-label="Loading pre-save" /></div> : !release ? <div className="mx-auto max-w-md rounded-2xl border border-white/10 p-8 text-center"><Music2 className="mx-auto mb-4 text-gray-400" /><h1 className="text-xl">This pre-save is unavailable</h1><p className="mt-3 text-sm text-gray-400">{error}</p></div> : <div className="ffm-link-body mx-auto max-w-md">
      {settings.brand_logo_url&&<img className="mx-auto mb-5 max-h-16 max-w-[160px] object-contain" src={settings.brand_logo_url} alt={settings.brand_name||'Artist logo'}/>}
      {release.artwork_url ? <img src={release.artwork_url} alt={`${release.title} cover artwork`} className="ffm-link-cover aspect-square w-full rounded-2xl object-cover shadow-2xl" /> : <div className="ffm-link-cover placeholder flex aspect-square items-center justify-center rounded-2xl bg-white/5"><Music2 size={64} className="text-lime-300" /></div>}
      <div className="mt-7 text-center"><p className="inline-flex items-center gap-2 text-xs uppercase tracking-[.14em] text-lime-300"><CalendarClock size={14} />{(release.release_at?new Date(release.release_at).getTime()>Date.now():release.release_date > new Date().toISOString().slice(0,10)) ? `Coming ${release.release_at?new Date(release.release_at).toLocaleString():release.release_date}` : Object.keys(links).length ? 'Listen now' : 'Listening links coming soon'}</p><h1 className="mt-4 text-3xl !font-[Manrope] font-bold">{marketing.headline || release.title}</h1><p className="mt-2 text-sm text-gray-300">{artists}</p>{(release.description || marketing.fan_message) && <p className="mt-4 whitespace-pre-line text-sm leading-6 text-gray-400">{release.description || marketing.fan_message}</p>}</div>
      {error && <p role="alert" className="mt-6 rounded-xl border border-red-400/30 bg-red-400/10 p-4 text-sm text-red-200">{error}</p>}
      {campaignSlug && <>
        <section className="mt-7 space-y-3" aria-label="Music services">
          {visiblePlatforms.map(({ id, label }) => release.release_date <= new Date().toISOString().slice(0,10) && links[id]
            ? <MusicPlatformLink key={id} platform={id} href={links[id]} action={settings.cta_labels[id]||'Play'} onClick={()=>privacy.choice.performance&&api.post(`/public/campaign-events/${campaignSlug}`,{platform:id,channel:new URLSearchParams(window.location.search).get('utm_source')||''}).catch(()=>{})} />
            : <button key={id} type="button" className="music-platform-link text-left" aria-label={`Pre-save on ${label}`} onClick={() => { setSelectedServices([id]); setServiceJoined(false); setSuccess(''); setError(''); }}><MusicPlatformLogo platform={id} /><span className="music-platform-name">{label}</span><span className="music-platform-action">{savedServices.includes(id) ? 'Pre-saved' : settings.cta_labels[id] || 'Pre-save'}</span></button>)}
        </section>
        {connected && <p role="status" className="mt-5 text-center text-sm text-lime-300">Spotify is connected. We’ll save this release when it arrives.</p>}
        <Dialog open={selectedServices.length > 0} onOpenChange={open => { if (!open) setSelectedServices([]); }}>
          <DialogContent className="max-w-sm rounded-2xl border-white/15 bg-[#17191d] text-white">
            <div className="flex items-center gap-3"><MusicPlatformLogo platform={selectedServices[0]} /><DialogTitle>Pre-save on {labels[selectedServices[0]]}</DialogTitle></div>
            <DialogDescription className="text-gray-400">Enter your email and we’ll send you a direct {labels[selectedServices[0]]} link when this release is ready there.</DialogDescription>
            {serviceJoined ? <div role="status" className="space-y-4"><p className="text-sm text-lime-300">You’re on the list for {labels[selectedServices[0]]}.</p><button type="button" onClick={() => setSelectedServices([])} className="w-full rounded-full bg-white p-3 text-sm font-semibold text-black">Done</button></div> : <form onSubmit={subscribeServices} className="space-y-4">
              <label className="block text-xs text-gray-300">Email address<input aria-label="Service notification email" type="email" required maxLength={254} autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} className="mt-2 w-full rounded-xl border border-white/15 bg-black/20 p-3 text-sm" /></label>
              <button type="submit" disabled={Boolean(submitting)} className="w-full rounded-full bg-white p-3 text-sm font-semibold text-black disabled:opacity-40">{submitting === 'services' ? 'Saving…' : `Pre-save on ${labels[selectedServices[0]]}`}</button>
              <p className="text-xs leading-5 text-gray-400">This is an email reminder. It doesn’t add music to your library.</p>
              {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
              {selectedServices[0] === 'spotify' && release.spotify_presave_available && <div className="space-y-3 border-t border-white/10 pt-4"><label className="flex items-start gap-2 text-xs leading-5 text-gray-300"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} className="mt-1" />Also allow TRB to save this release to my Spotify library.</label><button type="button" disabled={!consent || Boolean(submitting)} onClick={event => { if (event.currentTarget.form.reportValidity()) submit(true); }} className="w-full rounded-full bg-[#1ed760] p-3 text-sm font-semibold text-black disabled:opacity-40">Connect Spotify for automatic save</button></div>}
            </form>}
          </DialogContent>
        </Dialog>
      </>}

      {!campaignSlug && ((upcoming && (!campaignSlug || release.spotify_presave_available)) ? connected ? <section className="mt-7 rounded-2xl border border-lime-300/20 bg-lime-300/5 p-6 text-center"><CheckCircle2 className="mx-auto mb-3 text-lime-300" /><h2 className="!font-[Manrope] text-xl font-semibold">Spotify is connected</h2><p className="mt-3 text-sm leading-6 text-gray-300">We’ll save this release to your library once release day arrives and it’s available on Spotify.</p></section> : <section className="mt-7 rounded-2xl border border-white/10 bg-white/[.04] p-6"><h2 className="!font-[Manrope] text-xl font-semibold">Be there from the first play</h2><p className="mt-2 text-sm leading-6 text-gray-400">Join the release list and we’ll email you the listening link when the song is ready.{release.spotify_presave_available && ' You can also connect Spotify for an automatic library save.'}</p>{joined && <p role="status" className="mt-4 text-sm text-lime-300">{success || 'You’re on the release list.'} {release.spotify_presave_available && 'Connect Spotify below for an automatic save.'}</p>}<form className="mt-5 space-y-4" onSubmit={event => { event.preventDefault(); submit(Boolean(release.spotify_presave_available)); }}><div><label htmlFor="presave-email" className="text-xs text-gray-300">Email address</label><input id="presave-email" type="email" required autoComplete="email" maxLength={254} value={email} onChange={event => setEmail(event.target.value)} className="mt-2 w-full rounded-xl border border-white/15 bg-black/20 p-3 text-sm outline-none focus:border-lime-300" placeholder="you@example.com" /></div>{release.spotify_presave_available && <><label className="flex items-start gap-3 text-xs leading-5 text-gray-300"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} className="mt-1 accent-lime-300" />Allow The Record Base to save this release to my Spotify library when it becomes available.</label><button type="submit" disabled={Boolean(submitting) || !consent} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1ed760] p-3 text-sm font-bold text-black disabled:opacity-40">{submitting === 'spotify' ? <Loader2 size={18} className="animate-spin" /> : <PlatformIcon platform="spotify" className="h-5 w-5" />}Pre-save on Spotify</button></>}{!campaignSlug && !joined && <button type={release.spotify_presave_available ? 'button' : 'submit'} onClick={release.spotify_presave_available ? event => { const form = event.currentTarget.form; if (form.reportValidity()) submit(false); } : undefined} disabled={Boolean(submitting)} className="w-full rounded-xl border border-white/15 p-3 text-sm text-gray-300">{submitting === 'email' ? 'Joining…' : release.spotify_presave_available ? 'Email me when it’s ready' : 'Email me when it’s ready'}</button>}<p className="text-center text-[10px] leading-4 text-gray-500">We’ll send a release-ready email with your listening link. Email signup alone does not save music to Spotify.</p></form></section> : <section className="mt-7"><h2 className="mb-4 text-center text-lg !font-[Manrope] font-semibold">{Object.keys(links).length ? 'Listen on your favorite platform' : 'Store links are on their way'}</h2><div className="space-y-3">{Object.entries(links).filter(([platform,url]) => labels[platform] && /^https:\/\//.test(url)).map(([platform,url]) => <MusicPlatformLink key={platform} platform={platform} href={url} />)}</div><p className="mt-4 text-center text-xs leading-5 text-gray-400">{campaignSlug ? 'You can request an email for any service above, including destinations that are still pending.' : 'Pre-save signup has closed. Connected Spotify saves complete as the release becomes available.'}</p></section>)}

      {Object.values(settings.social_links).some(Boolean)&&<nav className="ffm-public-socials" aria-label="Artist social profiles">{Object.entries(settings.social_links).filter(([,url])=>url).map(([key,url])=><a key={key} href={url} target="_blank" rel="noopener noreferrer">{key.replaceAll('_',' ')}</a>)}</nav>}
      {!settings.hide_branding&&<p className="mt-9 text-center text-[11px] text-gray-500">Powered by <a href="https://ffm.therecordbase.com">TRB Links</a></p>}
    </div>}
    {release&&<>{campaignSlug&&<div className="mx-auto max-w-lg px-5 pb-8"><FutureReleaseSignup slug={campaignSlug} artistName={release.artist_name}/></div>}<PrivacyPanel artistName={artists} imageUrl={release.artwork_url} privacy={privacy}/></>}
  </main>;
}
