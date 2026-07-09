import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Loader2, Plus, Save, Trash2, Globe, Instagram, Youtube, Users, Music2, Sparkles } from 'lucide-react';
import { Layout } from '../components/Layout';
import { EnterpriseShell } from '../components/EnterpriseShell';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import { Switch } from '../components/ui/switch';
import { useAuth } from '../contexts/AuthContext';
import { buildPublicSiteUrl } from '../lib/backendUrl';
import { buildPortalSignupUrl } from '../lib/portalHost';
import { getEffectivePlan, hasTeamAccess } from '../lib/entitlements';
import { labelSiteAPI } from '../lib/api';
import { toast } from '../components/ui/sonner';
import ManualReviewNotice from '../components/ManualReviewNotice';
import { isManualReviewActive } from '../lib/manualReview';

const emptyStaff = () => ({ name: '', title: '', image_url: '', description: '' });
const emptyArtist = () => ({ name: '', headline: '', image_url: '', public_slug: '' });

const initialForm = {
  slug: '',
  label_name: '',
  headline: '',
  about: '',
  hero_image_url: '',
  website_url: '',
  instagram_url: '',
  tiktok_url: '',
  youtube_url: '',
  contact_email: '',
  custom_portal_domain: '',
  active: true,
  white_label_signups_enabled: true,
  staff: [emptyStaff()],
  artists: [emptyArtist()],
};

function normalizeList(entries, factory) {
  const list = Array.isArray(entries) ? entries : [];
  return list.length ? list : [factory()];
}

export default function LabelWebsite() {
  const { user } = useAuth();
  const [form, setForm] = useState(initialForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingImageKey, setUploadingImageKey] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const canAccess = hasTeamAccess(user);
  const isEnterprisePortal = getEffectivePlan(user) === 'enterprise' || Boolean(user?.enterprise_portal_enabled || user?.enterprise_access_enabled || user?.enterprise_partner);
  const Shell = isEnterprisePortal ? EnterpriseShell : Layout;
  const manualReviewLocked = isManualReviewActive(user);

  useEffect(() => {
    const load = async () => {
      if (!canAccess) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const { data } = await labelSiteAPI.getMine();
        setForm({
          slug: data?.slug || '',
          label_name: data?.label_name || '',
          headline: data?.headline || '',
          about: data?.about || '',
          hero_image_url: data?.hero_image_url || '',
          website_url: data?.website_url || '',
          instagram_url: data?.instagram_url || '',
          tiktok_url: data?.tiktok_url || '',
          youtube_url: data?.youtube_url || '',
          contact_email: data?.contact_email || '',
          custom_portal_domain: data?.custom_portal_domain || '',
          active: data?.active !== false,
          white_label_signups_enabled: data?.white_label_signups_enabled !== false,
          staff: normalizeList(data?.staff, emptyStaff),
          artists: normalizeList(data?.artists, emptyArtist),
        });
      } catch (err) {
        setError(err.response?.data?.detail || 'Failed to load label website.');
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [canAccess]);

  const publicUrl = useMemo(() => {
    if (!form.slug.trim()) return '';
    return buildPublicSiteUrl(form.slug.trim());
  }, [form.slug]);
  const portalSignupUrl = useMemo(
    () => buildPortalSignupUrl(form.custom_portal_domain),
    [form.custom_portal_domain],
  );

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const updateListItem = (field, index, key, value) => {
    setForm((current) => ({
      ...current,
      [field]: current[field].map((item, itemIndex) => (itemIndex === index ? { ...item, [key]: value } : item)),
    }));
  };

  const uploadImage = async (file, key, onSuccess) => {
    if (!file) return;
    if (manualReviewLocked) {
      toast.error('Your account is under review. Website edits are locked for now.');
      return;
    }
    setError('');
    setUploadingImageKey(key);
    try {
      const { data } = await labelSiteAPI.uploadImage(file);
      const imageUrl = data?.image_url || '';
      if (!imageUrl) {
        throw new Error('Image upload did not return a URL.');
      }
      onSuccess(imageUrl);
    } catch (err) {
      const detail = err.response?.data?.detail || err.message || 'Failed to upload image.';
      setError(detail);
      toast.error(detail);
    } finally {
      setUploadingImageKey('');
    }
  };

  const addListItem = (field, factory) => {
    if (manualReviewLocked) return;
    setForm((current) => ({ ...current, [field]: [...current[field], factory()] }));
  };

  const removeListItem = (field, index) => {
    if (manualReviewLocked) return;
    setForm((current) => {
      const next = current[field].filter((_, itemIndex) => itemIndex !== index);
      return { ...current, [field]: next.length ? next : [field === 'staff' ? emptyStaff() : emptyArtist()] };
    });
  };

  const handleSave = async (event) => {
    event.preventDefault();
    if (manualReviewLocked) {
      setError('Your account is under review. Website edits are locked for now.');
      return;
    }
    if (!form.label_name.trim() || !form.headline.trim() || !form.about.trim()) {
      setError('Label name, headline, and about copy are required.');
      return;
    }
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const payload = {
        slug: form.slug.trim() || undefined,
        label_name: form.label_name.trim(),
        headline: form.headline.trim(),
        about: form.about.trim(),
        hero_image_url: form.hero_image_url.trim() || null,
        website_url: form.website_url.trim() || null,
        instagram_url: form.instagram_url.trim() || null,
        tiktok_url: form.tiktok_url.trim() || null,
        youtube_url: form.youtube_url.trim() || null,
        contact_email: form.contact_email.trim() || null,
        active: Boolean(form.active),
        white_label_signups_enabled: form.white_label_signups_enabled !== false,
        staff: form.staff
          .map((entry, index) => ({
            ...entry,
            order_index: index,
          }))
          .filter((entry) => entry.name.trim() || entry.title.trim()),
        artists: form.artists
          .map((entry, index) => ({
            ...entry,
            order_index: index,
          }))
          .filter((entry) => entry.name.trim()),
      };
      const { data } = await labelSiteAPI.saveMine(payload);
      setForm({
        slug: data?.slug || '',
        label_name: data?.label_name || '',
        headline: data?.headline || '',
        about: data?.about || '',
        hero_image_url: data?.hero_image_url || '',
        website_url: data?.website_url || '',
        instagram_url: data?.instagram_url || '',
        tiktok_url: data?.tiktok_url || '',
        youtube_url: data?.youtube_url || '',
        contact_email: data?.contact_email || '',
        custom_portal_domain: data?.custom_portal_domain || '',
        active: data?.active !== false,
        white_label_signups_enabled: data?.white_label_signups_enabled !== false,
        staff: normalizeList(data?.staff, emptyStaff),
        artists: normalizeList(data?.artists, emptyArtist),
      });
      setSuccess('Label website saved.');
      toast.success('Label website saved.');
    } catch (err) {
      const detail = err.response?.data?.detail || 'Failed to save label website.';
      setError(detail);
      toast.error(detail);
    } finally {
      setSaving(false);
    }
  };

  const previewCounts = {
    staff: form.staff.filter((item) => item.name.trim() || item.title.trim()).length,
    artists: form.artists.filter((item) => item.name.trim()).length,
  };

  return (
    <Shell
      title="Label Website"
      subtitle="Build the public home page, about page, staff page, and artist lineup for your label."
      status="Website Builder"
      labelName={form.label_name || user?.label_name || user?.artist_name || 'Label Website'}
    >
      <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <motion.form
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          onSubmit={handleSave}
          className="rounded-3xl border border-white/10 bg-surface p-6 shadow-2xl shadow-black/20"
        >
          <div className="mb-6 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-[0.25em] text-[#66a8ff]">Public website</p>
              <h2 className="mt-2 font-unbounded text-2xl text-white">Label home page builder</h2>
            </div>
            <Button type="submit" disabled={manualReviewLocked || saving || loading} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
              Save
            </Button>
          </div>

          {error && <div className="mb-5 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">{error}</div>}
          {success && <div className="mb-5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-200">{success}</div>}
          {manualReviewLocked && <ManualReviewNotice user={user} className="mb-5" />}

          <fieldset disabled={manualReviewLocked} className="grid gap-4 md:grid-cols-2">
            <div>
              <Label className="text-gray-300">Label Name</Label>
              <Input value={form.label_name} onChange={(e) => updateField('label_name', e.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" placeholder="Holy House Records" />
            </div>
            <div>
              <Label className="text-gray-300">Public Slug</Label>
              <Input value={form.slug} onChange={(e) => updateField('slug', e.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" placeholder="holyhouserecords" />
            </div>
            <div>
              <Label className="text-gray-300">Headline</Label>
              <Input value={form.headline} onChange={(e) => updateField('headline', e.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" placeholder="Official home of the roster" />
            </div>
            <div>
              <Label className="text-gray-300">Contact Email</Label>
              <Input value={form.contact_email} onChange={(e) => updateField('contact_email', e.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" placeholder="info@label.com" />
            </div>
            <div>
              <Label className="text-gray-300">Website URL</Label>
              <Input value={form.website_url} onChange={(e) => updateField('website_url', e.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" placeholder="https://label.com" />
            </div>
            <div>
              <Label className="text-gray-300">Hero Image URL</Label>
              <Input value={form.hero_image_url} onChange={(e) => updateField('hero_image_url', e.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" placeholder="https://..." />
              <Input
                type="file"
                accept="image/*"
                disabled={uploadingImageKey === 'hero_image_url'}
                onChange={(e) => uploadImage(e.target.files?.[0], 'hero_image_url', (imageUrl) => updateField('hero_image_url', imageUrl))}
                className="mt-2 bg-surface-elevated border-white/10 text-white file:mr-4 file:rounded-md file:border-0 file:bg-[#0070f3] file:px-3 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-[#328bf6]"
              />
              <p className="mt-1 text-xs text-gray-500">
                {uploadingImageKey === 'hero_image_url' ? 'Uploading image...' : 'You can paste a URL or upload a file here.'}
              </p>
            </div>
            <div>
              <Label className="text-gray-300">Instagram URL</Label>
              <Input value={form.instagram_url} onChange={(e) => updateField('instagram_url', e.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" placeholder="https://instagram.com/..." />
            </div>
            <div>
              <Label className="text-gray-300">TikTok URL</Label>
              <Input value={form.tiktok_url} onChange={(e) => updateField('tiktok_url', e.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" placeholder="https://tiktok.com/@..." />
            </div>
            <div>
              <Label className="text-gray-300">YouTube URL</Label>
              <Input value={form.youtube_url} onChange={(e) => updateField('youtube_url', e.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" placeholder="https://youtube.com/..." />
            </div>
          </fieldset>

          <div className="mt-4">
            <Label className="text-gray-300">About Us</Label>
            <Textarea disabled={manualReviewLocked} value={form.about} onChange={(e) => updateField('about', e.target.value)} className="mt-1 min-h-[140px] bg-surface-elevated border-white/10 text-white" placeholder="Tell the story of the label, who you work with, and what makes the roster special." />
          </div>

          <fieldset disabled={manualReviewLocked}>
          <div className="mt-6 rounded-2xl border border-white/10 bg-black/20 p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold text-white">Staff</h3>
                <p className="text-sm text-gray-400">Add the people who should appear on the public label site.</p>
              </div>
              <Button type="button" variant="outline" onClick={() => addListItem('staff', emptyStaff)} className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]">
                <Plus className="mr-2 h-4 w-4" />
                Add Staff
              </Button>
            </div>
            <div className="space-y-4">
              {form.staff.map((item, index) => (
                <div key={`staff-${index}`} className="rounded-xl border border-white/10 bg-surface p-4">
                  <div className="grid gap-3 md:grid-cols-2">
                    <Input value={item.name} onChange={(e) => updateListItem('staff', index, 'name', e.target.value)} className="bg-surface-elevated border-white/10 text-white" placeholder="Staff name" />
                    <Input value={item.title} onChange={(e) => updateListItem('staff', index, 'title', e.target.value)} className="bg-surface-elevated border-white/10 text-white" placeholder="Title" />
                    <Input value={item.image_url} onChange={(e) => updateListItem('staff', index, 'image_url', e.target.value)} className="bg-surface-elevated border-white/10 text-white md:col-span-2" placeholder="Portrait URL" />
                    <Input
                      type="file"
                      accept="image/*"
                      disabled={uploadingImageKey === `staff-${index}`}
                      onChange={(e) => uploadImage(e.target.files?.[0], `staff-${index}`, (imageUrl) => updateListItem('staff', index, 'image_url', imageUrl))}
                      className="bg-surface-elevated border-white/10 text-white md:col-span-2 file:mr-4 file:rounded-md file:border-0 file:bg-[#0070f3] file:px-3 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-[#328bf6]"
                    />
                    <p className="text-xs text-gray-500 md:col-span-2">
                      {uploadingImageKey === `staff-${index}` ? 'Uploading portrait...' : 'Upload a portrait or keep using an image URL.'}
                    </p>
                    <Textarea value={item.description} onChange={(e) => updateListItem('staff', index, 'description', e.target.value)} className="min-h-[90px] bg-surface-elevated border-white/10 text-white md:col-span-2" placeholder="Short bio or role description" />
                  </div>
                  <div className="mt-3 flex justify-end">
                    <Button type="button" variant="ghost" onClick={() => removeListItem('staff', index)} className="text-red-300 hover:bg-red-500/10">
                      <Trash2 className="mr-2 h-4 w-4" />
                      Remove
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-6 rounded-2xl border border-white/10 bg-black/20 p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold text-white">Artists</h3>
                <p className="text-sm text-gray-400">Add the artists that should appear on the public roster page.</p>
              </div>
              <Button type="button" variant="outline" onClick={() => addListItem('artists', emptyArtist)} className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]">
                <Plus className="mr-2 h-4 w-4" />
                Add Artist
              </Button>
            </div>
            <div className="space-y-4">
              {form.artists.map((item, index) => (
                <div key={`artist-${index}`} className="rounded-xl border border-white/10 bg-surface p-4">
                  <div className="grid gap-3 md:grid-cols-2">
                    <Input value={item.name} onChange={(e) => updateListItem('artists', index, 'name', e.target.value)} className="bg-surface-elevated border-white/10 text-white" placeholder="Artist name" />
                    <Input value={item.public_slug} onChange={(e) => updateListItem('artists', index, 'public_slug', e.target.value)} className="bg-surface-elevated border-white/10 text-white" placeholder="Public artist slug" />
                    <Input value={item.image_url} onChange={(e) => updateListItem('artists', index, 'image_url', e.target.value)} className="bg-surface-elevated border-white/10 text-white md:col-span-2" placeholder="Artist image URL" />
                    <Input
                      type="file"
                      accept="image/*"
                      disabled={uploadingImageKey === `artist-${index}`}
                      onChange={(e) => uploadImage(e.target.files?.[0], `artist-${index}`, (imageUrl) => updateListItem('artists', index, 'image_url', imageUrl))}
                      className="bg-surface-elevated border-white/10 text-white md:col-span-2 file:mr-4 file:rounded-md file:border-0 file:bg-[#0070f3] file:px-3 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-[#328bf6]"
                    />
                    <p className="text-xs text-gray-500 md:col-span-2">
                      {uploadingImageKey === `artist-${index}` ? 'Uploading artist image...' : 'Upload an artist image or keep using an image URL.'}
                    </p>
                    <Textarea value={item.headline} onChange={(e) => updateListItem('artists', index, 'headline', e.target.value)} className="min-h-[90px] bg-surface-elevated border-white/10 text-white md:col-span-2" placeholder="Artist headline or short bio" />
                  </div>
                  <div className="mt-3 flex justify-end">
                    <Button type="button" variant="ghost" onClick={() => removeListItem('artists', index)} className="text-red-300 hover:bg-red-500/10">
                      <Trash2 className="mr-2 h-4 w-4" />
                      Remove
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-6 flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/20 p-4">
            <div>
              <p className="text-sm font-medium text-white">Publish website</p>
              <p className="text-sm text-gray-400">When enabled, the public page is live at your label slug.</p>
            </div>
            <Switch disabled={manualReviewLocked} checked={form.active} onCheckedChange={(checked) => updateField('active', checked)} />
          </div>

          <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/20 p-4">
            <div>
              <p className="text-sm font-medium text-white">Allow portal signups</p>
              <p className="text-sm text-gray-400">When enabled, visitors can create an account from your custom portal domain and enter this workspace.</p>
            </div>
            <Switch
              disabled={manualReviewLocked}
              checked={form.white_label_signups_enabled !== false}
              onCheckedChange={(checked) => updateField('white_label_signups_enabled', checked)}
            />
          </div>
          </fieldset>
        </motion.form>

        <motion.aside
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.05 }}
          className="space-y-6"
        >
          <div className="rounded-3xl border border-white/10 bg-surface p-6">
            <p className="text-xs uppercase tracking-[0.24em] text-[#66a8ff]">Preview</p>
            <h3 className="mt-2 font-unbounded text-2xl text-white">{form.label_name || 'Your label'}</h3>
            <p className="mt-3 text-sm text-gray-300">{form.headline || 'Your public headline will appear here.'}</p>
            <div className="mt-4 rounded-2xl border border-white/10 bg-black/20 p-4 text-sm text-gray-300">
              {form.about || 'Your about section will appear here.'}
            </div>
            <div className="mt-4 flex flex-wrap gap-2 text-xs text-gray-400">
              <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">{previewCounts.staff} staff</span>
              <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">{previewCounts.artists} artists</span>
              <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">{form.active ? 'Published' : 'Hidden'}</span>
              <span className={`rounded-full border px-3 py-1 ${form.white_label_signups_enabled !== false ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-200' : 'border-amber-500/20 bg-amber-500/10 text-amber-200'}`}>
                {form.white_label_signups_enabled !== false ? 'Portal signups open' : 'Portal signups closed'}
              </span>
            </div>
            {publicUrl && (
              <div className="mt-4 rounded-xl border border-white/10 bg-black/20 p-4">
                <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Public URL</p>
                <a href={publicUrl} target="_blank" rel="noreferrer" className="mt-2 block break-all text-[#66a8ff] hover:underline">
                  {publicUrl}
                </a>
              </div>
            )}
            <div className="mt-4 rounded-xl border border-white/10 bg-black/20 p-4">
              <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Portal Signup</p>
              {portalSignupUrl ? (
                <>
                  <a href={portalSignupUrl} target="_blank" rel="noreferrer" className="mt-2 block break-all text-[#66a8ff] hover:underline">
                    {portalSignupUrl}
                  </a>
                  <p className="mt-2 text-xs text-gray-500">
                    {form.white_label_signups_enabled !== false ? 'New artists can join from this portal.' : 'The portal is connected, but new signups are closed.'}
                  </p>
                </>
              ) : (
                <p className="mt-2 text-sm leading-6 text-gray-400">
                  No custom portal domain is connected yet.
                </p>
              )}
            </div>
          </div>

          <div className="rounded-3xl border border-white/10 bg-surface p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-lg bg-[#0070f3]/15 flex items-center justify-center">
                <Sparkles className="w-5 h-5 text-[#66a8ff]" />
              </div>
              <div>
                <h3 className="font-unbounded text-lg text-white">What goes live</h3>
                <p className="text-sm text-gray-400">Home, about, staff, and artist sections on one page.</p>
              </div>
            </div>
            <div className="space-y-3 text-sm text-gray-300">
              <div className="rounded-xl border border-white/10 bg-black/20 p-4">
                <p className="font-medium text-white">Home</p>
                <p className="mt-1 text-gray-400">Hero image, headline, and label-first intro.</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/20 p-4">
                <p className="font-medium text-white">About Us</p>
                <p className="mt-1 text-gray-400">Long-form label story and contact info.</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/20 p-4">
                <p className="font-medium text-white">Staff & Artists</p>
                <p className="mt-1 text-gray-400">Rostered staff and artist cards for the public.</p>
              </div>
            </div>
          </div>
        </motion.aside>
      </div>
    </Shell>
  );
}
