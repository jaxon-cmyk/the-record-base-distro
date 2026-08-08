import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, GripVertical, ImageUp, Link2, Loader2, Music2, Plus, Save, Trash2, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import { useAuth } from '../contexts/AuthContext';
import { bioLinksAPI, releasesAPI } from '../lib/api';
import { hasBioLinksAccess } from '../lib/entitlements';
import { toast } from '../components/ui/sonner';

const blankLink = () => ({ id: `draft-${Date.now()}-${Math.random()}`, type: 'custom', title: '', url: '', active: true });

export default function BioLinks() {
  const { user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [releases, setReleases] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const canAccess = hasBioLinksAccess(user);

  useEffect(() => {
    if (!canAccess) { setLoading(false); return; }
    let alive = true;
    Promise.all([bioLinksAPI.getMine(), releasesAPI.getAll(undefined, true, 100), bioLinksAPI.getAnalytics()])
      .then(([bio, catalog, stats]) => {
        if (!alive) return;
        setProfile(bio.data);
        setReleases(catalog.data || []);
        setAnalytics(stats.data);
      })
      .catch((error) => toast.error(error.response?.data?.detail || 'Could not load Bio Links.'))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [canAccess]);

  const publicUrl = useMemo(() => profile?.public_url || '', [profile]);
  const update = (field, value) => setProfile((current) => ({ ...current, [field]: value }));
  const updateLink = (index, changes) => setProfile((current) => ({ ...current, links: current.links.map((item, itemIndex) => itemIndex === index ? { ...item, ...changes } : item) }));

  const save = async () => {
    if (!profile) return;
    setSaving(true);
    try {
      const { data } = await bioLinksAPI.saveMine({
        slug: profile.slug, artist_name: profile.artist_name, bio: profile.bio, image_url: profile.image_url,
        accent_color: profile.accent_color, social_links: profile.social_links, links: profile.links, active: profile.active,
      });
      setProfile(data);
      toast.success(profile.active ? 'Bio Link published.' : 'Bio Link draft saved.');
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Could not save your Bio Link.');
    } finally { setSaving(false); }
  };

  const uploadImage = async (file) => {
    if (!file) return;
    setUploading(true);
    try {
      const { data } = await bioLinksAPI.uploadImage(file);
      update('image_url', data.image_url);
      toast.success('Profile image uploaded.');
    } catch (error) { toast.error(error.response?.data?.detail || 'Image upload failed.'); }
    finally { setUploading(false); }
  };

  if (!canAccess) return <Layout><main className="mx-auto max-w-2xl px-4 py-12"><h1 className="font-unbounded text-3xl text-white">Bio Links</h1><p className="mt-3 text-gray-400">Bio Links are included with every paid TRB plan. Upgrade your account to build a public artist hub.</p><Button asChild className="mt-6 bg-[#0070f3] text-white"><Link to="/pricing">View Plans</Link></Button></main></Layout>;
  if (loading || !profile) return <Layout><div className="flex min-h-[50vh] items-center justify-center"><Loader2 className="h-7 w-7 animate-spin text-[#66a8ff]" /></div></Layout>;

  return <Layout>
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-white/10 pb-6 sm:flex-row sm:items-end">
        <div><p className="text-sm uppercase tracking-[0.18em] text-emerald-300">Marketing Suite</p><h1 className="mt-2 font-unbounded text-3xl text-white">Bio Links</h1><p className="mt-2 text-sm text-gray-400">One public home for every release, platform, and campaign.</p></div>
        <div className="flex gap-2"><Button asChild variant="outline" className="border-white/15 bg-white/5 text-white"><a href={publicUrl} target="_blank" rel="noreferrer"><ExternalLink className="mr-2 h-4 w-4" />Preview</a></Button><Button onClick={save} disabled={saving} className="bg-emerald-500 text-black hover:bg-emerald-400">{saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}{profile.active ? 'Save & Publish' : 'Save Draft'}</Button></div>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
        <section className="space-y-7">
          <div className="border border-white/10 bg-[#121417] p-5">
            <h2 className="font-unbounded text-lg text-white">Profile</h2>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div><Label>Artist name</Label><Input value={profile.artist_name || ''} onChange={(e) => update('artist_name', e.target.value)} className="mt-2 border-white/10 bg-black/20 text-white" /></div>
              <div><Label>Public URL</Label><div className="mt-2 flex items-center gap-2"><span className="text-sm text-gray-500">/@</span><Input value={profile.slug || ''} onChange={(e) => update('slug', e.target.value)} className="border-white/10 bg-black/20 text-white" /></div></div>
              <div className="sm:col-span-2"><Label>Short bio</Label><Textarea value={profile.bio || ''} onChange={(e) => update('bio', e.target.value)} className="mt-2 border-white/10 bg-black/20 text-white" /></div>
              <div><Label>Accent color</Label><div className="mt-2 flex items-center gap-3"><input aria-label="Accent color" type="color" value={profile.accent_color || '#16a34a'} onChange={(e) => update('accent_color', e.target.value)} className="h-10 w-12 bg-transparent" /><Input value={profile.accent_color || '#16a34a'} onChange={(e) => update('accent_color', e.target.value)} className="border-white/10 bg-black/20 text-white" /></div></div>
              <div><Label>Profile image</Label><label className="mt-2 flex h-10 cursor-pointer items-center justify-center gap-2 border border-dashed border-white/20 text-sm text-gray-300 hover:border-emerald-400"><ImageUp className="h-4 w-4" />{uploading ? 'Uploading' : 'Upload image'}<input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => uploadImage(e.target.files?.[0])} /></label></div>
            </div>
          </div>

          <div className="border border-white/10 bg-[#121417] p-5">
            <div className="flex items-center justify-between"><div><h2 className="font-unbounded text-lg text-white">Your links</h2><p className="mt-1 text-sm text-gray-500">Feature a TRB release or add any secure external link.</p></div><Button size="sm" onClick={() => update('links', [...profile.links, blankLink()])} className="bg-white text-black hover:bg-gray-200"><Plus className="mr-1 h-4 w-4" />Add link</Button></div>
            <div className="mt-5 space-y-3">
              {profile.links.map((item, index) => <div key={item.id} className="grid gap-3 border border-white/10 bg-black/20 p-3 sm:grid-cols-[auto_140px_minmax(0,1fr)_auto] sm:items-center"><GripVertical className="hidden h-4 w-4 text-gray-600 sm:block" /><select value={item.type} onChange={(e) => updateLink(index, { type: e.target.value, release_id: '', url: '' })} className="h-10 border border-white/10 bg-[#171a1f] px-2 text-sm text-white"><option value="custom">Custom link</option><option value="release">TRB release</option></select>{item.type === 'release' ? <select value={item.release_id || ''} onChange={(e) => updateLink(index, { release_id: e.target.value })} className="h-10 min-w-0 border border-white/10 bg-[#171a1f] px-2 text-sm text-white"><option value="">Choose a release</option>{releases.map((release) => <option key={release.id} value={release.id}>{release.title}</option>)}</select> : <div className="grid gap-2 sm:grid-cols-2"><Input placeholder="Button title" value={item.title || ''} onChange={(e) => updateLink(index, { title: e.target.value })} className="border-white/10 bg-[#171a1f] text-white" /><Input placeholder="https://..." value={item.url || ''} onChange={(e) => updateLink(index, { url: e.target.value })} className="border-white/10 bg-[#171a1f] text-white" /></div>}<div className="flex items-center gap-2"><button title={item.active ? 'Hide link' : 'Show link'} onClick={() => updateLink(index, { active: !item.active })} className={`h-6 w-6 border text-xs ${item.active ? 'border-emerald-400 text-emerald-300' : 'border-white/20 text-gray-500'}`}>{item.active ? 'On' : 'Off'}</button><button title="Remove link" onClick={() => update('links', profile.links.filter((_, itemIndex) => itemIndex !== index))} className="p-1 text-gray-400 hover:text-red-300"><Trash2 className="h-4 w-4" /></button></div></div>)}
              {!profile.links.length && <div className="border border-dashed border-white/15 py-8 text-center text-sm text-gray-500"><Link2 className="mx-auto mb-2 h-5 w-5" />Add your first release or custom destination.</div>}
            </div>
          </div>
        </section>
        <aside className="space-y-5"><div className="border border-white/10 bg-[#121417] p-5"><h2 className="font-unbounded text-base text-white">Social links</h2>{['spotify', 'instagram', 'tiktok', 'youtube', 'website'].map((network) => <div key={network} className="mt-3"><Label className="capitalize">{network.replace('_', ' ')}</Label><Input placeholder="https://" value={profile.social_links?.[network] || ''} onChange={(e) => update('social_links', { ...profile.social_links, [network]: e.target.value })} className="mt-1 border-white/10 bg-black/20 text-white" /></div>)}</div><div className="border border-white/10 bg-[#121417] p-5"><div className="flex items-center gap-2 text-white"><Users className="h-4 w-4 text-emerald-300" /><h2 className="font-unbounded text-base">Performance</h2></div><div className="mt-4 grid grid-cols-3 gap-3"><div><p className="text-2xl text-white">{analytics?.visits || 0}</p><p className="text-xs text-gray-500">Visits</p></div><div><p className="text-2xl text-white">{analytics?.clicks || 0}</p><p className="text-xs text-gray-500">Clicks</p></div><div><p className="text-2xl text-white">{analytics?.email_signups || 0}</p><p className="text-xs text-gray-500">Emails</p></div></div></div><label className="flex cursor-pointer items-center gap-3 border border-emerald-400/30 bg-emerald-400/10 p-4 text-sm text-emerald-100"><input type="checkbox" checked={Boolean(profile.active)} onChange={(e) => update('active', e.target.checked)} />Publish this Bio Link</label></aside>
      </div>
    </main>
  </Layout>;
}
