import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, Check, Copy, ExternalLink, ImageUp, Loader2, Music2, Plus, RefreshCw, Save, Search } from 'lucide-react';
import { Layout } from '../components/Layout';
import { api, bioLinksAPI, releasesAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { hasBioLinksAccess } from '../lib/entitlements';
import { toast } from '../components/ui/sonner';
import { MUSIC_PLATFORMS, MUSIC_PLATFORM_LABELS } from '../lib/musicPlatforms';
import { MusicPlatformLogo } from '../components/bio-links/MusicPlatformLink';
import '../components/bio-links/bio-links.css';

const platforms = MUSIC_PLATFORMS.map(({ id }) => id);
const names = MUSIC_PLATFORM_LABELS;
const fresh = () => ({ title: '', artist_name: '', release_date: '', slug: '', release_id: '', upc: '', artwork_url: '', description: '', platform_links: {}, active: false, rights_confirmed: false });
const detail = (error, fallback) => typeof error?.response?.data?.detail === 'string' ? error.response.data.detail : fallback;
const payload = (draft) => ({ ...Object.fromEntries(Object.keys(fresh()).map(key => [key, draft[key] ?? fresh()[key]])), release_id: draft.release_id || null });

function CampaignField({ label, children, wide = false }) {
  return <div className={`bio-field ${wide ? 'bio-field-wide' : ''}`}><label>{label}</label>{children}</div>;
}

export default function PreSaveCampaigns() {
  const { user } = useAuth();
  const access = hasBioLinksAccess(user);
  const [items, setItems] = useState([]);
  const [releases, setReleases] = useState([]);
  const [draft, setDraft] = useState(null);
  const [saved, setSaved] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [looking, setLooking] = useState(false);
  const [sourceUrl, setSourceUrl] = useState('');
  const [lookup, setLookup] = useState(null);
  const [error, setError] = useState('');
  const [config, setConfig] = useState({});
  const [linkAvailability, setLinkAvailability] = useState(null);
  const [campaignView, setCampaignView] = useState('pending');
  const [syncingId, setSyncingId] = useState('');
  const linkCount = (item) => item.store_link_count ?? Object.values(item.platform_links || {}).filter(Boolean).length;
  const scanComplete = item => item.automatic_store_scan_complete ?? linkCount(item) >= 4;
  const visibleItems = items.filter(item => campaignView === 'all' || !scanComplete(item));
  const dirty = draft && JSON.stringify(payload(draft)) !== saved;

  const load = async () => {
    setLoading(true); setError('');
    try {
      const { data } = await api.get('/pre-save-campaigns');
      setItems(data.items || []); setConfig(data);
      try { const catalog = await releasesAPI.getAll(undefined, true, 100); setReleases(catalog.data || []); } catch { /* Standalone campaigns remain usable. */ }
    } catch (err) { setError(detail(err, 'Could not load your campaigns.')); }
    finally { setLoading(false); }
  };
  useEffect(() => { if (access) load(); else setLoading(false); }, [access]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  useEffect(() => {
    if (!draft || draft.spotify_connected || !draft.slug?.trim()) { setLinkAvailability(null); return undefined; }
    let active = true;
    setLinkAvailability({ checking: true });
    const timer = window.setTimeout(async () => {
      try {
        const { data } = await api.get('/pre-save-campaigns/link-availability', { params: { slug: draft.slug, campaign_id: draft.id || '' } });
        if (active) setLinkAvailability({ ...data, checking: false });
      } catch {
        if (active) setLinkAvailability({ checking: false, available: false, reason: 'Could not check this link right now.' });
      }
    }, 350);
    return () => { active = false; window.clearTimeout(timer); };
  }, [draft?.id, draft?.slug, draft?.spotify_connected]);
  const select = (item) => { setDraft({ ...fresh(), ...item }); setSaved(item.id ? JSON.stringify(payload({ ...fresh(), ...item })) : ''); setLookup(null); setSourceUrl(''); setError(''); };
  const update = (key, value) => setDraft(current => ({ ...current, [key]: value }));
  const chooseRelease = (id) => {
    const release = releases.find(item => item.id === id);
    if (!release) { update('release_id', ''); return; }
    const artist = (release.primary_artists || []).map(item => typeof item === 'string' ? item : item.name).filter(Boolean).join(', ');
    setDraft(current => ({ ...current, release_id: id, title: release.title, artist_name: artist, release_date: release.release_date || '', slug: current.slug || release.promo_slug || '', upc: release.upc || '', artwork_url: release.download_artwork_url || release.artwork_url || '', platform_links: { ...current.platform_links, ...(release.spotify_release_url ? { spotify: release.spotify_release_url } : {}), ...(release.apple_music_release_url ? { apple_music: release.apple_music_release_url } : {}) } }));
  };
  const save = async () => {
    if (!draft || saving) return;
    setSaving(true); setError('');
    const sent = payload(draft);
    try {
      const { data } = draft.id ? await api.put(`/pre-save-campaigns/${draft.id}`, sent) : await api.post('/pre-save-campaigns', sent);
      setItems(current => [data, ...current.filter(item => item.id !== data.id)]);
      setDraft(current => JSON.stringify(payload(current)) === JSON.stringify(sent) ? { ...fresh(), ...data } : { ...current, id: data.id, public_url: data.public_url });
      setSaved(JSON.stringify(payload({ ...fresh(), ...data })));
      toast.success(data.active ? 'Pre-save campaign published.' : 'Campaign draft saved.');
    } catch (err) { setError(detail(err, 'Could not save. Check the title, date, address, and store links.')); }
    finally { setSaving(false); }
  };
  const find = async () => {
    setLooking(true); setError(''); setLookup(null);
    try { const { data } = await api.post('/pre-save-campaigns/lookup/metadata', { source_url: sourceUrl, upc: draft.upc, title: draft.title, artist_name: draft.artist_name }); setLookup(data); }
    catch (err) { setError(detail(err, 'Store lookup failed. You can still add links manually.')); }
    finally { setLooking(false); }
  };
  const upload = async (file) => {
    if (!file) return;
    setUploading(true);
    try { const { data } = await bioLinksAPI.uploadImage(file); update('artwork_url', data.image_url); }
    catch (err) { setError(detail(err, 'Artwork upload failed.')); }
    finally { setUploading(false); }
  };
  const copy = async (url) => { try { await navigator.clipboard.writeText(url); toast.success('Campaign URL copied.'); } catch { toast.error('Could not copy the URL.'); } };
  const syncStores = async (item) => {
    if (syncingId) return;
    setSyncingId(item.id); setError('');
    try {
      const { data } = await api.post(`/pre-save-campaigns/${item.id}/sync-stores`);
      setItems(current => current.map(row => row.id === item.id ? data : row));
      if (draft?.id === item.id) select(data);
      toast.success(`${linkCount(data)} store links saved. ${linkCount(data) >= 4 ? 'Automatic checks are complete.' : 'We’ll keep checking hourly from release day.'}`);
    } catch (err) { setError(detail(err, 'Store sync could not complete. Try again later.')); }
    finally { setSyncingId(''); }
  };
  if (!access) return <Layout><main className="bio-editor"><h1 className="text-3xl text-white">Pre-save campaigns</h1><p className="mt-4 text-gray-400">Create release campaigns with any paid TRB plan.</p><Link to="/pricing" className="bio-editor-primary mt-6">View plans</Link></main></Layout>;

  return <Layout><main className="bio-editor">
    <header className="bio-editor-header"><div><span className="bio-editor-kicker">Build the anticipation</span><h1>Pre-save campaigns</h1><p>For your TRB catalog or music distributed anywhere else.</p></div>{draft ? <div className="bio-editor-actions"><span className="bio-editor-status">{dirty ? 'Unsaved changes' : 'All changes saved'}</span><button className="bio-editor-secondary" onClick={() => setDraft(null)} disabled={saving}>{dirty ? 'Discard & back' : 'Back to campaigns'}</button><button className="bio-editor-primary" onClick={save} disabled={saving || uploading || !dirty}>{saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}{draft.active ? 'Save & publish' : 'Save draft'}</button></div> : <button className="bio-editor-primary" onClick={() => select(fresh())}><Plus size={16} />New campaign</button>}</header>
    {!draft && <div className="bio-editor-card"><div className="flex flex-wrap gap-3"><button className={campaignView === 'pending' ? 'bio-editor-primary' : 'bio-editor-secondary'} onClick={() => setCampaignView('pending')}>Needs store links ({items.filter(item => linkCount(item) < 4).length})</button><button className={campaignView === 'all' ? 'bio-editor-primary' : 'bio-editor-secondary'} onClick={() => setCampaignView('all')}>All campaigns ({items.length})</button></div><p className="mt-3">Automatic checks start on release day and stop at four confirmed stores. Completed campaigns stay in All campaigns, where you can sync stores yourself.</p></div>}
    {error && <div className="bio-error" role="alert">{error}<button onClick={load} disabled={Boolean(draft)} className="ml-3 underline">{!draft && 'Try again'}</button></div>}
    {loading ? <Loader2 aria-label="Loading campaigns" className="mx-auto my-20 animate-spin text-lime-300" /> : !draft ? <><div className="bio-editor-card"><h2>One link, from announcement to release day</h2><p>Fans connect Spotify before the release. Once it’s available, we save the confirmed track or album to their library. You can attach store links now or resolve them by UPC on release day.</p>{!config.spotify_configured && <p className="mt-3 text-amber-200">Spotify connections are temporarily unavailable. You can still prepare campaigns.</p>}</div>{!visibleItems.length ? <div className="bio-editor-empty"><CalendarClock size={30} /><h3>{items.length ? "No campaigns need store links" : "Your next release starts here"}</h3><p>{items.length ? "Campaigns that have finished automatic discovery are under All campaigns." : "Create a campaign from your catalog or enter a release from another distributor."}</p></div> : <div className="grid gap-4 md:grid-cols-2">{visibleItems.map(item => <article className="bio-editor-card" key={item.id}><div className="flex items-center gap-4">{item.artwork_url ? <img src={item.artwork_url} alt="" className="h-16 w-16 rounded-lg object-cover" /> : <Music2 size={30} className="text-lime-300" />}<div className="min-w-0"><h2>{item.title}</h2><p className="text-xs text-gray-400">{item.artist_name} · {item.release_date} · {item.active ? 'Published' : 'Draft'}</p></div></div><div className="bio-stats-grid">{[['Signups',item.signups],['Connected',item.spotify_connected],['Saved',item.spotify_saved]].map(([label,value]) => <div className="bio-stat" key={label}><strong>{value || 0}</strong><span>{label}</span></div>)}</div><p className="mt-4 text-xs text-gray-400">{linkCount(item)} store links · {scanComplete(item) ? "Automatic checks complete" : item.release_date > new Date().toISOString().slice(0,10) ? "Checks start on release day" : "Automatic checks hourly"}</p><div className="mt-5 flex flex-wrap gap-2"><button className="bio-editor-secondary" onClick={() => select(item)}>Edit campaign</button><button className="bio-editor-secondary" disabled={Boolean(syncingId)} onClick={() => syncStores(item)}>{syncingId === item.id ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}Sync stores</button><button className="bio-editor-secondary" onClick={() => copy(item.public_url)}><Copy size={14} />Copy link</button>{item.active && <a className="bio-editor-secondary" href={item.public_url} target="_blank" rel="noreferrer" aria-label={`Open ${item.title}`}><ExternalLink size={14} /></a>}</div></article>)}</div>}</> : <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]"><section>
      {draft.id && <div className="bio-editor-linkbar"><span>{draft.public_url}</span><button aria-label="Copy campaign URL" onClick={() => copy(draft.public_url)}><Copy size={15} /></button></div>}
      <section className="bio-editor-card"><h2>The release</h2><p>Choose your catalog release or enter the details yourself.</p><div className="bio-field-grid"><CampaignField label="Catalog release (optional)" wide><select aria-label="Catalog release" value={draft.release_id || ''} disabled={Boolean(draft.spotify_connected)} onChange={(event) => chooseRelease(event.target.value)}><option value="">Music distributed elsewhere / enter manually</option>{draft.release_id && !releases.some(item => item.id === draft.release_id) && <option value={draft.release_id}>Saved TRB release</option>}{releases.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></CampaignField><CampaignField label="Release title"><input aria-label="Release title" disabled={Boolean(draft.spotify_connected)} value={draft.title} maxLength={120} onChange={event => update('title',event.target.value)} /></CampaignField><CampaignField label="Artist name"><input aria-label="Campaign artist name" disabled={Boolean(draft.spotify_connected)} value={draft.artist_name} maxLength={120} onChange={event => update('artist_name',event.target.value)} /></CampaignField><CampaignField label="Release date"><input aria-label="Release date" type="date" value={draft.release_date} onChange={event => update('release_date',event.target.value)} /></CampaignField><CampaignField label="Campaign link" wide><input aria-label="Campaign link" disabled={Boolean(draft.spotify_connected)} placeholder="your-next-release" value={draft.slug} maxLength={80} onChange={event => update('slug',event.target.value)} />{!draft.spotify_connected && <p className={`bio-field-help mt-2 ${linkAvailability?.available ? 'text-lime-300' : linkAvailability?.checking ? 'text-gray-400' : linkAvailability ? 'text-amber-200' : ''}`} role="status">{linkAvailability?.checking ? 'Checking availability…' : linkAvailability?.reason || 'Choose the ending for your public link.'}</p>}{draft.slug && <p className="bio-field-help mt-1">therecordbase.com/pre-save/c/{linkAvailability?.slug || draft.slug}</p>}</CampaignField><CampaignField label="UPC (optional)"><input aria-label="Campaign UPC" disabled={Boolean(draft.spotify_connected)} placeholder="123456789012" value={draft.upc || ''} inputMode="numeric" maxLength={14} onChange={event => update('upc',event.target.value)} /></CampaignField><div className="bio-field"><label>Cover artwork</label><label className="bio-editor-secondary bio-editor-upload"><ImageUp size={14} />{uploading ? 'Uploading…' : 'Upload artwork'}<input className="sr-only" aria-label="Upload campaign artwork" type="file" accept="image/png,image/jpeg,image/webp" disabled={uploading} onChange={event => { upload(event.target.files?.[0]); event.target.value=''; }} /></label></div><CampaignField label="Message to fans" wide><textarea aria-label="Campaign description" value={draft.description} maxLength={600} onChange={event => update('description',event.target.value)} placeholder="Tell fans what’s coming…" /></CampaignField></div>{Boolean(draft.spotify_connected) && <p className="bio-field-help mt-4">Fans have connected Spotify. Music identity and the campaign link are locked; create a new campaign for different music.</p>}</section>
      <section className="bio-editor-card"><h2>Find your store links</h2>{draft.id && <button type="button" className="bio-editor-secondary mt-3" disabled={dirty || Boolean(syncingId)} onClick={() => syncStores(draft)}>{syncingId === draft.id ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}Sync stores now</button>}<div className="music-platform-options" aria-label="Supported music destinations">{MUSIC_PLATFORMS.map(({ id, label }) => <span key={id} className="music-platform-option"><MusicPlatformLogo platform={id} />{label}</span>)}</div><p className="mt-4">Paste a store URL, enter a UPC above, or search using the title and artist. Review each match before applying it.</p><div className="bio-field-grid"><CampaignField label="Spotify or other store URL" wide><div className="flex gap-2"><input aria-label="Store lookup URL" placeholder="https://open.spotify.com/track/…" value={sourceUrl} onChange={event => setSourceUrl(event.target.value)} /><button className="bio-editor-secondary" onClick={find} disabled={looking}>{looking ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}Find</button></div></CampaignField></div>{lookup && <div className="mt-5"><p className="bio-field-help" role="status">{lookup.message}</p>{lookup.warnings?.map((warning, index) => <p key={index} role="status" className="mt-3 text-xs text-amber-200">{warning}</p>)}{lookup.candidates?.map((candidate,index) => <article key={index} className="mt-3 rounded-lg border border-white/15 p-4"><strong className="text-sm text-white">{candidate.title}</strong><p className="mt-1 text-xs text-gray-400">{candidate.artist_name} · {candidate.upc ? `UPC ${candidate.upc}` : 'Store match'}</p><div className="music-match-destinations">{Object.keys(candidate.platform_links).map(key => <span key={key} className="music-platform-option"><MusicPlatformLogo platform={key} />{names[key] || key}</span>)}</div><button className="bio-editor-secondary mt-3" onClick={() => { setDraft(current => ({ ...current, platform_links:{...current.platform_links,...candidate.platform_links}, artwork_url:current.artwork_url || candidate.artwork_url })); toast.success('Store links applied. Save to update your campaign.'); }}><Check size={14} />Use these links</button></article>)}</div>}<div className="bio-field-grid">{platforms.map(platform => <CampaignField key={platform} label={<span className="bio-platform-field-label"><MusicPlatformLogo platform={platform} />{names[platform]}</span>} wide><input aria-label={`${names[platform]} campaign URL`} type="url" placeholder="https://…" value={draft.platform_links[platform] || ''} onChange={event => update('platform_links',{...draft.platform_links,[platform]:event.target.value})} /></CampaignField>)}</div><p className="bio-field-help mt-4">Store links can exist before release day. Their presence does not close your pre-save campaign. Spotify is the supported automatic-save service; other links become listening buttons.</p></section>
      <section className="bio-editor-card"><h2>Publish your campaign</h2><label className="bio-check"><input type="checkbox" checked={draft.rights_confirmed} onChange={event => update('rights_confirmed',event.target.checked)} />I represent this release and can promote it.</label><label className="bio-check"><input type="checkbox" checked={draft.active} onChange={event => update('active',event.target.checked)} />Publish this campaign</label><p className="bio-field-help mt-3">You can publish before store links are available. A UPC helps us find the release after it becomes available.</p></section>
    </section><aside className="lg:sticky lg:top-6 self-start"><div className="bio-editor-card text-center">{draft.artwork_url ? <img src={draft.artwork_url} alt="Campaign cover preview" className="mb-5 aspect-square w-full rounded-xl object-cover" /> : <div className="mb-5 flex aspect-square items-center justify-center rounded-xl bg-gradient-to-br from-emerald-900 to-slate-900"><Music2 size={50} className="text-lime-300" /></div>}<span className="bio-editor-kicker">Coming {draft.release_date || 'soon'}</span><h2 className="!mt-4 !text-2xl">{draft.title || 'Your next release'}</h2><p className="!mt-2">{draft.artist_name || 'Your artist name'}</p>{draft.description && <p className="!mt-4">{draft.description}</p>}<div className="bio-editor-primary mt-6 w-full">Pre-save on Spotify</div><p className="bio-field-help mt-3">Fans give permission for this release only.</p></div></aside></div>}
  </main></Layout>;
}
