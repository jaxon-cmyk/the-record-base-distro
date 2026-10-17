import { cloneElement, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, ChevronDown, ChevronUp, Copy, ExternalLink, Eye, EyeOff, GripVertical, ImageUp, Link2, Loader2, Music2, Plus, Save, Smartphone, Trash2, Type } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Layout } from '../components/FFMLayout';
import { useAuth } from '../FFMAuth';
import { bioLinksAPI, releasesAPI } from '../api';
import { hasBioLinksAccess } from '../api';
import { toast } from '../../components/ui/sonner';
import { BIO_DEFAULTS, BIO_THEMES, BioLinkPage, NETWORKS } from '../FFMBioLinkPage';

const draftId = () => `draft-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const errorMessage = (error, fallback) => typeof error?.response?.data?.detail === 'string' ? error.response.data.detail : fallback;
function editableProfile(data, paid) {
  return { ...BIO_DEFAULTS, ...data, hide_branding:paid&&Boolean(data.hide_branding), links: (data.links || []).map((link) => ({ ...link, resolved_title: link.title, title: link.type === 'release' && !link.title_override ? '' : link.title })) };
}
function savePayload(profile) {
  const { slug, artist_name, bio, image_url, accent_color, social_links, active, theme, font, button_style, background_image_url, signup_enabled, signup_title, signup_description, hide_branding } = profile;
  return { slug, artist_name, bio, image_url, accent_color, social_links, active, theme, font, button_style, background_image_url, signup_enabled, signup_title, signup_description, hide_branding,
    links: profile.links.map(({ id, type, title, url, release_id, active: enabled, featured, subtitle, artwork_url, cta_label, destination }) => ({ id, type, title, url, release_id, active: enabled, featured: Boolean(featured), subtitle: subtitle || '', artwork_url: type === 'release' ? null : artwork_url || null, cta_label: cta_label || '', destination: destination || 'smartlink' })),
  };
}
function Field({ label, children, hint, wide = false }) {
  const id = useId();
  const control = children?.type && ['input', 'textarea', 'select'].includes(children.type) ? cloneElement(children, { id }) : children;
  return <div className={`bio-field ${wide ? 'bio-field-wide' : ''}`}><label htmlFor={id}>{label}</label>{control}{hint && <p className="bio-field-help">{hint}</p>}</div>;
}

export default function BioLinks() {
  const { user } = useAuth();
  const canAccess = hasBioLinksAccess(user);
  const [profile, setProfile] = useState(null);
  const [saved, setSaved] = useState('');
  const [savedUrl, setSavedUrl] = useState('');
  const [savedActive, setSavedActive] = useState(false);
  const [releases, setReleases] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [auxError, setAuxError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState('');
  const [tab, setTab] = useState('links');
  const [expanded, setExpanded] = useState(null);
  const [mobilePreview, setMobilePreview] = useState(false);
  const [dropTarget, setDropTarget] = useState(null);
  const dragId = useRef(null);
  const loadSequence = useRef(0);

  const load = useCallback(async () => {
    if (!canAccess) { setLoading(false); return; }
    const sequence = ++loadSequence.current;
    setLoading(true); setLoadError(''); setAuxError('');
    const results = await Promise.allSettled([bioLinksAPI.getMine(), releasesAPI.getAll(undefined, true, 100), bioLinksAPI.getAnalytics()]);
    if (sequence !== loadSequence.current) return;
    if (results[0].status === 'fulfilled') {
      const next = editableProfile(results[0].value.data,user.plan!=='free');
      setProfile(next); setSaved(JSON.stringify(savePayload(next))); setSavedUrl(next.public_url); setSavedActive(next.active);
    } else setLoadError(errorMessage(results[0].reason, 'Your page could not be loaded. Please try again.'));
    if (results[1].status === 'fulfilled') setReleases(results[1].value.data || []);
    if (results[2].status === 'fulfilled') setAnalytics(results[2].value.data);
    if (results.slice(1).some((result) => result.status === 'rejected')) setAuxError('Some release or analytics data could not load. Your page is still editable.');
    setLoading(false);
  }, [canAccess]);
  useEffect(() => { load(); return () => { loadSequence.current += 1; }; }, [load]);
  const dirty = profile && JSON.stringify(savePayload(profile)) !== saved;
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const update = (field, value) => { setProfile((current) => ({ ...current, [field]: value })); setSaveError(''); };
  const updateLink = (id, changes) => setProfile((current) => ({ ...current, links: current.links.map((link) => link.id === id ? { ...link, ...changes } : link) }));
  const move = (id, targetId) => setProfile((current) => {
    const from = current.links.findIndex((link) => link.id === id);
    const to = current.links.findIndex((link) => link.id === targetId);
    if (from < 0 || to < 0 || from === to) return current;
    const links = [...current.links]; const [link] = links.splice(from, 1); links.splice(to, 0, link);
    return { ...current, links };
  });
  const add = (type) => {
    const link = { id: draftId(), type, title: '', url: '', active: true, featured: type === 'release', destination: 'smartlink' };
    update('links', [...profile.links, link]); setExpanded(link.id);
  };
  const previewProfile = useMemo(() => profile ? { ...profile, links: profile.links.map((link) => {
    if (link.type !== 'release') return link;
    const release = releases.find((item) => item.id === link.release_id);
    if (!release) return { ...link, title: link.title || link.resolved_title };
    return { ...link, title: link.title || release.title, artwork_url: release.download_artwork_url || release.artwork_url || release.artwork_external_url || release.cover_art_url || link.artwork_url, url: link.destination === 'presave' ? release.pre_save_url : release.smart_link_url };
  }) } : null, [profile, releases]);

  const save = async () => {
    if (!profile || saving) return;
    setSaveError(''); setSaving(true);
    try {
      if (!profile.artist_name?.trim()) throw new Error('Add your artist name before saving.');
      for (const link of profile.links) {
        if (link.type === 'release' && !link.release_id) throw new Error('Choose a release for each release block.');
        if (link.type !== 'release' && !link.title?.trim()) throw new Error('Give each link or section a title.');
        if (link.type === 'custom' && !/^https:\/\//i.test(link.url || '')) throw new Error('Custom links must start with https://.');
      }
      const payload = savePayload(profile);
      const { data } = await bioLinksAPI.saveMine(payload);
      const next = editableProfile(data,user.plan!=='free');
      // Keep edits made while a save request was in flight.
      setProfile((current) => JSON.stringify(savePayload(current)) === JSON.stringify(payload) ? next : current);
      setSaved(JSON.stringify(savePayload(next))); setSavedUrl(data.public_url); setSavedActive(data.active);
      toast.success(data.active ? 'Your Bio Link is live.' : 'Draft saved.');
    } catch (error) { setSaveError(errorMessage(error, error.message || 'Could not save your page.')); }
    finally { setSaving(false); }
  };
  const upload = async (file, field, linkId) => {
    if (!file) return;
    const key = linkId || field; setUploading(key);
    try {
      const { data } = await bioLinksAPI.uploadImage(file);
      if (linkId) updateLink(linkId, { artwork_url: data.image_url }); else update(field, data.image_url);
      toast.success('Image ready. Save your page to apply it.');
    } catch (error) { toast.error(errorMessage(error, 'Could not upload that image.')); }
    finally { setUploading(''); }
  };
  const uploadControl = (field, label, linkId) => <label className="bio-editor-secondary bio-editor-upload"><ImageUp size={14} />{uploading === (linkId || field) ? 'Uploading…' : label}<input aria-label={label} className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" disabled={Boolean(uploading)} onChange={(event) => { upload(event.target.files?.[0], field, linkId); event.target.value = ''; }} /></label>;
  const copy = async () => { try { await navigator.clipboard.writeText(savedUrl); toast.success('Published URL copied.'); } catch { toast.error('Could not copy. You can select the URL above.'); } };

  if (!canAccess) return <Layout><main className="bio-editor"><h1 className="text-3xl text-white">Bio Links</h1><p className="mt-3 text-gray-400">Build your artist hub with any paid TRB plan.</p><Link to="/pricing" className="bio-editor-primary mt-6">View plans</Link></main></Layout>;
  if (loading) return <Layout><div className="flex min-h-[50vh] items-center justify-center"><Loader2 aria-label="Loading editor" className="h-7 w-7 animate-spin text-lime-300" /></div></Layout>;
  if (loadError || !profile) return <Layout><main className="bio-editor"><div className="bio-error" role="alert">{loadError || 'Could not load your page.'}</div><button className="bio-editor-secondary" onClick={load}>Try again</button></main></Layout>;

  return <Layout><main className="bio-editor">
    <header className="bio-editor-header"><div><span className="bio-editor-kicker">Your music. Your world.</span><h1>Bio Links</h1><p>Create a home for your music and everything that comes next.</p></div><div className="bio-editor-actions"><span className="bio-editor-status" role="status">{dirty ? 'Unsaved changes' : <><Check size={12} className="inline mr-1" />All changes saved</>}</span><button className="bio-editor-secondary bio-mobile-preview-toggle" onClick={() => setMobilePreview(!mobilePreview)}><Smartphone size={15} />{mobilePreview ? 'Back to editor' : 'Preview'}</button><button onClick={save} disabled={saving || Boolean(uploading) || !dirty} className="bio-editor-primary">{saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}{saving ? 'Saving…' : profile.active ? 'Save & publish' : 'Save draft'}</button></div></header>
    <div className="bio-editor-linkbar"><span title={savedUrl}>{savedUrl}</span><span className="!flex-none text-xs">{savedActive ? 'Live' : 'Draft'}</span><button aria-label="Copy saved page URL" onClick={copy}><Copy size={15} /></button>{savedActive && <a href={savedUrl} target="_blank" rel="noreferrer" aria-label="Open published page"><ExternalLink size={15} /></a>}</div>
    {saveError && <div className="bio-error" role="alert">{saveError}</div>}{auxError && <p className="mb-5 text-sm text-amber-200" role="status">{auxError}</p>}
    <div className="bio-editor-grid"><section className={`bio-editor-panel ${mobilePreview ? 'bio-editor-mobile-hidden' : ''}`}>
      <div className="bio-editor-tabs" role="tablist" aria-label="Bio Link editor">{[['links', 'Profile & links'], ['design', 'Design'], ['audience', 'Audience'], ['stats', 'Analytics']].map(([id, label]) => <button key={id} role="tab" id={`bio-tab-${id}`} aria-controls="bio-editor-content" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>)}</div>
      <div role="tabpanel" id="bio-editor-content" aria-labelledby={`bio-tab-${tab}`}>
      {tab === 'links' && <>
        <section className="bio-editor-card"><h2>The artist behind the music</h2><p>A little introduction goes a long way.</p><div className="bio-upload-row">{profile.image_url ? <img className="bio-upload-avatar" src={profile.image_url} alt="Profile" /> : <div className="bio-upload-avatar"><Music2 size={26} /></div>}<div>{uploadControl('image_url', 'Upload profile photo')}{profile.image_url && <button className="ml-3 text-xs text-gray-400" onClick={() => update('image_url', '')}>Remove</button>}<p className="bio-field-help mt-2">JPG, PNG or WebP. A square photo works best.</p></div></div><div className="bio-field-grid"><Field label="Artist name"><input aria-label="Artist name" maxLength={120} value={profile.artist_name || ''} onChange={(e) => update('artist_name', e.target.value)} placeholder="Your artist name" /></Field><Field label="Page address" hint="Changing this changes the URL fans use."><input aria-label="Page address" maxLength={80} value={profile.slug || ''} onChange={(e) => update('slug', e.target.value)} placeholder="your-artist-name" /></Field><Field label="Bio" wide hint={`${(profile.bio || '').length}/600 characters`}><textarea aria-label="Bio" maxLength={600} placeholder="Tell your fans a little about you…" value={profile.bio || ''} onChange={(e) => update('bio', e.target.value)} /></Field></div></section>
        <div className="bio-block-toolbar"><h2>Your page, your order</h2><div><button className="bio-editor-secondary" disabled={profile.links.length >= 50} onClick={() => add('custom')}><Plus size={14} />Link</button><button className="bio-editor-secondary" disabled={profile.links.length >= 50} onClick={() => add('release')}><Music2 size={14} />Release</button><button className="bio-editor-secondary" disabled={profile.links.length >= 50} onClick={() => add('heading')}><Type size={14} />Heading</button></div></div>
        <p className="bio-field-help mb-4">Drag the grip to reorder, or use the arrows. Hidden blocks stay in your editor.</p>
        {!profile.links.length && <div className="bio-editor-empty"><Link2 size={26} /><h3>Give your fans somewhere to go</h3><p>Add a streaming link, feature a release, or group links with a heading.</p><button className="bio-editor-primary mt-5" onClick={() => add('custom')}><Plus size={14} />Add your first link</button></div>}
        {profile.links.map((link, index) => {
          const open = expanded === link.id;
          const release = releases.find((item) => item.id === link.release_id);
          const title = link.title || release?.title || (link.type === 'heading' ? 'New heading' : link.type === 'release' ? 'Choose a release' : 'New link');
          return <article key={link.id} className={`bio-block-editor ${link.active === false ? 'bio-block-hidden' : ''} ${dropTarget === link.id ? 'bio-drop-target' : ''}`} onDragOver={(e) => { if (dragId.current) { e.preventDefault(); setDropTarget(link.id); } }} onDrop={(e) => { e.preventDefault(); move(dragId.current, link.id); dragId.current = null; setDropTarget(null); }}>
            <div className="bio-block-editor-head"><span draggable onDragStart={(e) => { dragId.current = link.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', link.id); }} onDragEnd={() => { dragId.current = null; setDropTarget(null); }} title="Drag to reorder" className="cursor-grab p-1"><GripVertical size={16} /></span><button className="bio-block-expand" aria-expanded={open} onClick={() => setExpanded(open ? null : link.id)}><span className="bio-block-label">{title}<span className="bio-block-kind">{link.type === 'heading' ? 'Section heading' : link.type === 'release' ? 'TRB release' : 'Custom link'}{link.featured ? ' · Featured' : ''}</span></span></button><button className="bio-block-icon-button" disabled={index === 0} aria-label={`Move ${title} up`} onClick={() => move(link.id, profile.links[index - 1].id)}><ArrowUp size={15} /></button><button className="bio-block-icon-button" disabled={index === profile.links.length - 1} aria-label={`Move ${title} down`} onClick={() => move(link.id, profile.links[index + 1].id)}><ArrowDown size={15} /></button><button className="bio-block-icon-button" aria-label={`${link.active === false ? 'Show' : 'Hide'} ${title}`} onClick={() => updateLink(link.id, { active: link.active === false })}>{link.active === false ? <EyeOff size={15} /> : <Eye size={15} />}</button><button className="bio-block-icon-button" aria-label={`Remove ${title}`} onClick={() => { const removed = link; update('links', profile.links.filter((item) => item.id !== link.id)); toast('Block removed', { action: { label: 'Undo', onClick: () => setProfile((current) => { if (current.links.some((item) => item.id === removed.id) || current.links.length >= 50) return current; const links = [...current.links]; links.splice(Math.min(index, links.length), 0, removed); return { ...current, links }; }) } }); }}><Trash2 size={15} /></button><button className="bio-block-icon-button" aria-label={`${open ? 'Collapse' : 'Edit'} ${title}`} onClick={() => setExpanded(open ? null : link.id)}>{open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}</button></div>
            {open && <div className="bio-block-editor-body"><div className="bio-field-grid">
              {link.type === 'release' && <><Field label="Choose a pre-save campaign" wide><select aria-label="Choose release" value={link.release_id || ''} onChange={(e) => updateLink(link.id, { release_id: e.target.value, title: '', artwork_url: '' })}><option value="">Select a release</option>{link.release_id && !release && <option value={link.release_id}>{link.title || 'Saved release'}</option>}{releases.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></Field><Field label="Destination"><select aria-label="Release destination" value={link.destination || 'smartlink'} onChange={(e) => updateLink(link.id, { destination: e.target.value })}><option value="smartlink">Listen / smart link</option><option value="presave">Pre-save page</option></select></Field></>}
              <Field label={link.type === 'release' ? 'Title override (optional)' : 'Title'} wide={link.type === 'heading'}><input aria-label="Block title" maxLength={120} placeholder={release?.title || 'What should fans see?'} value={link.title || ''} onChange={(e) => updateLink(link.id, { title: e.target.value })} /></Field>
              {link.type === 'custom' && <Field label="Destination URL" wide><input aria-label="Destination URL" type="url" placeholder="https://…" maxLength={2000} value={link.url || ''} onChange={(e) => updateLink(link.id, { url: e.target.value })} /></Field>}
              {link.type !== 'heading' && <><Field label="Description (optional)" wide><input aria-label="Block description" maxLength={160} placeholder="A little context for this link" value={link.subtitle || ''} onChange={(e) => updateLink(link.id, { subtitle: e.target.value })} /></Field>{link.featured && <Field label="Button text (optional)"><input aria-label="Featured button text" maxLength={40} placeholder={link.destination === 'presave' ? 'Pre-save' : 'Listen now'} value={link.cta_label || ''} onChange={(e) => updateLink(link.id, { cta_label: e.target.value })} /></Field>}{link.type === 'custom' && <div className="bio-field"><label>Link image (optional)</label>{uploadControl('artwork_url', 'Upload link image', link.id)}{link.artwork_url && <button className="bio-editor-secondary" onClick={() => updateLink(link.id, { artwork_url: '' })}>Remove image</button>}</div>}</>}
            </div>{link.type !== 'heading' && <label className="bio-check"><input type="checkbox" checked={Boolean(link.featured)} onChange={(e) => updateLink(link.id, { featured: e.target.checked })} />Feature as a large card</label>}</div>}
          </article>;
        })}
        <section className="bio-editor-card mt-6"><h2>Find you everywhere</h2><p>Social icons appear below your bio.</p><div className="bio-field-grid">{Object.entries(NETWORKS).map(([network, label]) => <Field key={network} label={label}><input aria-label={`${label} social URL`} type="url" placeholder="https://…" value={profile.social_links?.[network] || ''} onChange={(e) => update('social_links', { ...profile.social_links, [network]: e.target.value })} /></Field>)}</div></section>
      </>}
      {tab === 'design' && <><section className="bio-editor-card"><h2>Set the mood</h2><label className="bio-check"><input aria-label="Hide TRB branding" type="checkbox" disabled={user.plan==='free'} checked={Boolean(profile.hide_branding)&&user.plan!=='free'} onChange={e=>update('hide_branding',e.target.checked)}/>Hide TRB branding</label><p>{user.plan==='free'?'Available on every paid plan.':'Remove the promotional footer from this bio page. Privacy controls remain available.'}</p><p>Choose a starting point, then make it yours.</p><div className="bio-theme-options">{BIO_THEMES.map((theme) => <button key={theme.id} className="bio-theme-option" aria-pressed={profile.theme === theme.id} onClick={() => update('theme', theme.id)}><span className={`bio-theme-swatch bio-theme-${theme.id}`} style={theme.id === 'midnight' || theme.id === 'paper' ? { background: theme.color } : {}} />{theme.name}</button>)}</div><div className="bio-field-grid"><Field label="Typography"><select aria-label="Typography" value={profile.font} onChange={(e) => update('font', e.target.value)}><option value="modern">Modern</option><option value="editorial">Editorial</option><option value="bold">Bold</option></select></Field><Field label="Button shape"><select aria-label="Button shape" value={profile.button_style} onChange={(e) => update('button_style', e.target.value)}><option value="rounded">Soft corners</option><option value="pill">Pill</option><option value="square">Square</option></select></Field><Field label="Accent color" wide hint="Used for featured buttons and email signup."><div className="bio-color-row"><input type="color" aria-label="Choose accent color" value={/^#[0-9a-f]{6}$/i.test(profile.accent_color) ? profile.accent_color : '#a3e635'} onChange={(e) => update('accent_color', e.target.value)} /><input aria-label="Accent hex color" maxLength={7} value={profile.accent_color || ''} onChange={(e) => update('accent_color', e.target.value)} /></div></Field></div></section><section className="bio-editor-card"><h2>Background image</h2><p>Add your own photo. We add a dark overlay to keep the page readable.</p><div className="mt-5 flex gap-3">{uploadControl('background_image_url', 'Upload background')}{profile.background_image_url && <button className="bio-editor-secondary" onClick={() => update('background_image_url', '')}>Remove background</button>}</div></section></>}
      {tab === 'audience' && <><section className="bio-editor-card"><h2>Keep fans close</h2><p>Invite fans to join your email list.</p><label className="bio-check"><input type="checkbox" checked={profile.signup_enabled} onChange={(e) => update('signup_enabled', e.target.checked)} />Show email signup</label>{profile.signup_enabled && <div className="bio-field-grid"><Field label="Signup heading" wide><input aria-label="Signup heading" maxLength={80} value={profile.signup_title} onChange={(e) => update('signup_title', e.target.value)} /></Field><Field label="Signup description" wide><textarea aria-label="Signup description" maxLength={200} value={profile.signup_description} onChange={(e) => update('signup_description', e.target.value)} /></Field></div>}</section></>}
      {tab === 'stats' && <section className="bio-editor-card"><h2>See what connects</h2><p>Visits and clicks from your public page. Editor previews aren’t counted.</p>{analytics ? <><div className="bio-stats-grid">{[['Visits', analytics.visits], ['Clicks', analytics.clicks], ['Email signups', analytics.email_signups]].map(([label, value]) => <div className="bio-stat" key={label}><strong>{Number(value || 0).toLocaleString()}</strong><span>{label}</span></div>)}</div><h3 className="mt-7 text-sm text-white">Top links</h3>{Object.entries(analytics.top_links || {}).sort((a, b) => b[1] - a[1]).map(([id, count]) => <div className="bio-stat-row" key={id}><span>{previewProfile.links.find((link) => link.id === id)?.title || 'Removed link'}</span><span>{count} clicks</span></div>)}{!Object.keys(analytics.top_links || {}).length && <p className="bio-field-help mt-3">Your first clicks will show up here.</p>}<h3 className="mt-6 text-sm text-white">Referring domains</h3>{Object.entries(analytics.referrers || {}).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([name, count]) => <div className="bio-stat-row" key={name}><span>{name}</span><span>{count} events</span></div>)}</> : <p className="bio-field-help mt-4">Analytics are temporarily unavailable.</p>}</section>}
      </div>
      <section className="bio-editor-card"><h2>Ready for your fans?</h2><label className="bio-check"><input type="checkbox" checked={Boolean(profile.active)} onChange={(e) => update('active', e.target.checked)} />Publish this page</label><p className="bio-field-help mt-3">{profile.active ? 'Save & publish applies your changes to the live page.' : 'Your draft stays private until you enable publishing and save.'}</p></section>
    </section><aside className={`bio-preview-aside ${mobilePreview ? 'bio-preview-mobile-visible' : ''}`}><div className="bio-preview-label"><strong>Live preview</strong><span>Updates as you edit</span></div><div className="bio-phone"><BioLinkPage profile={previewProfile} preview /></div><p className="bio-preview-note">This is what your fans will see.<br />Changes go live when you save & publish.</p></aside></div>
  </main></Layout>;
}
