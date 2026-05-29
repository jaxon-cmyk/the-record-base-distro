import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Globe, Instagram, Loader2, Music2, Save, Sparkles, Youtube, X } from 'lucide-react';
import { Layout } from '../components/Layout';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import { Switch } from '../components/ui/switch';
import { useAuth } from '../contexts/AuthContext';
import { artistSiteAPI, paymentsAPI } from '../lib/api';
import { buildPublicSiteUrl } from '../lib/backendUrl';
import { getEffectivePlan, hasFreeArtistWebsiteAccess } from '../lib/entitlements';
import { toast } from '../components/ui/sonner';
import ManualReviewNotice from '../components/ManualReviewNotice';
import { isManualReviewActive } from '../lib/manualReview';

const initialForm = {
  slug: '',
  artist_name: '',
  headline: '',
  about: '',
  hero_image_url: '',
  website_url: '',
  spotify_url: '',
  apple_music_url: '',
  instagram_url: '',
  tiktok_url: '',
  youtube_url: '',
  contact_email: '',
  cta_label: 'Listen Now',
  cta_url: '',
  active: true,
};

export default function ArtistWebsite() {
  const { user } = useAuth();
  const [form, setForm] = useState(initialForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [purchasing, setPurchasing] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [site, setSite] = useState(null);
  const [siteLocked, setSiteLocked] = useState(false);
  const plan = getEffectivePlan(user);
  const hasFreeAccess = hasFreeArtistWebsiteAccess(user);
  const manualReviewLocked = isManualReviewActive(user);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const { data } = await artistSiteAPI.getMine();
        if (!active) return;
        setSite(data);
        setSiteLocked(false);
        setForm({
          slug: data?.slug || '',
          artist_name: data?.artist_name || user?.artist_name || user?.name || '',
          headline: data?.headline || '',
          about: data?.about || '',
          hero_image_url: data?.hero_image_url || '',
          website_url: data?.website_url || '',
          spotify_url: data?.spotify_url || '',
          apple_music_url: data?.apple_music_url || '',
          instagram_url: data?.instagram_url || '',
          tiktok_url: data?.tiktok_url || '',
          youtube_url: data?.youtube_url || '',
          contact_email: data?.contact_email || user?.email || '',
          cta_label: data?.cta_label || 'Listen Now',
          cta_url: data?.cta_url || '',
          active: data?.active !== false,
        });
      } catch (err) {
        if (!active) return;
        const status = err.response?.status;
        if (status === 402 || status === 403) {
          setSiteLocked(true);
          setError('');
        } else {
          setError(err.response?.data?.detail || 'Failed to load your artist website.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    load();
    return () => {
      active = false;
    };
  }, [user]);

  const publicUrl = useMemo(() => {
    const slug = (form.slug || site?.slug || '').trim();
    return slug ? buildPublicSiteUrl(slug) : '';
  }, [form.slug, site?.slug]);

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const uploadImage = async (file, onSuccess) => {
    if (!file) return;
    if (manualReviewLocked) {
      toast.error('Your account is under review. Website edits are locked for now.');
      return;
    }
    setError('');
    setUploadingImage(true);
    try {
      const { data } = await artistSiteAPI.uploadImage(file);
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
      setUploadingImage(false);
    }
  };

  const saveDraft = async () => {
    if (manualReviewLocked) {
      toast.error('Your account is under review. Website edits are locked for now.');
      return null;
    }
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const payload = {
        slug: form.slug.trim() || undefined,
        artist_name: form.artist_name.trim() || user?.artist_name || user?.name || 'Artist',
        headline: form.headline.trim(),
        about: form.about.trim(),
        hero_image_url: form.hero_image_url.trim() || null,
        website_url: form.website_url.trim() || null,
        spotify_url: form.spotify_url.trim() || null,
        apple_music_url: form.apple_music_url.trim() || null,
        instagram_url: form.instagram_url.trim() || null,
        tiktok_url: form.tiktok_url.trim() || null,
        youtube_url: form.youtube_url.trim() || null,
        contact_email: form.contact_email.trim() || null,
        cta_label: form.cta_label.trim() || 'Listen Now',
        cta_url: form.cta_url.trim() || null,
        active: Boolean(form.active),
      };
      const { data } = await artistSiteAPI.saveMine(payload);
      setSite(data);
      setForm({
        slug: data?.slug || '',
        artist_name: data?.artist_name || '',
        headline: data?.headline || '',
        about: data?.about || '',
        hero_image_url: data?.hero_image_url || '',
        website_url: data?.website_url || '',
        spotify_url: data?.spotify_url || '',
        apple_music_url: data?.apple_music_url || '',
        instagram_url: data?.instagram_url || '',
        tiktok_url: data?.tiktok_url || '',
        youtube_url: data?.youtube_url || '',
        contact_email: data?.contact_email || '',
        cta_label: data?.cta_label || 'Listen Now',
        cta_url: data?.cta_url || '',
        active: data?.active !== false,
      });
      setSuccess('Artist site saved.');
      toast.success('Artist site saved.');
      return data;
    } catch (err) {
      const detail = err.response?.data?.detail || 'Failed to save your artist site.';
      setError(detail);
      toast.error(detail);
      return null;
    } finally {
      setSaving(false);
    }
  };

  const unlockSite = async () => {
    if (manualReviewLocked) {
      toast.error('Your account is under review. Website purchases are locked for now.');
      return;
    }
    setPurchasing(true);
    try {
      if (hasFreeAccess) {
        toast.success('Artist site is included on your plan.');
        return;
      }
      const siteSlug = websiteIsPaid ? (site?.slug || form.slug || '').trim() : '';
      const { data } = await paymentsAPI.createArtistSiteCheckout(window.location.origin, siteSlug);
      if (!data?.url) {
        throw new Error('Stripe checkout did not return a redirect URL.');
      }
      window.location.href = data.url;
    } catch (err) {
      const detail = err.response?.data?.detail || err.message || 'Could not start the artist site checkout.';
      setError(detail);
      toast.error(detail);
    } finally {
      setPurchasing(false);
    }
  };

  const websiteIsPaid = hasFreeAccess || (site?.payment_status || '').toLowerCase() === 'paid';
  const canPurchase = plan === 'artist' && !hasFreeAccess && !websiteIsPaid;
  const shouldLockEditor = siteLocked || (!websiteIsPaid && !hasFreeAccess);

  return (
    <Layout>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between"
        >
          <div>
            <p className="text-xs uppercase tracking-[0.3em] text-[#66a8ff] mb-2">Artist website</p>
            <h1 className="font-unbounded text-3xl font-bold text-white">Build your artist site</h1>
            <p className="mt-2 max-w-2xl text-sm text-gray-400">
              Create a public page at a root slug like <span className="text-white">/{form.slug || 'artistname'}</span>
              {hasFreeAccess ? ' and publish it as part of your plan.' : ' and unlock it forever with a one-time $1 payment.'}
            </p>
          </div>
          <div className="flex items-center gap-3">
            {shouldLockEditor ? (
              <Button
                type="button"
                onClick={unlockSite}
                disabled={manualReviewLocked || purchasing || loading}
                className="bg-emerald-500 text-white hover:bg-emerald-600"
              >
                {purchasing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ArrowRight className="mr-2 h-4 w-4" />}
                Unlock for $1
              </Button>
            ) : (
              <>
                {publicUrl && (
                  <a href={publicUrl} target="_blank" rel="noreferrer">
                    <Button variant="outline" className="border-white/10 bg-surface text-white hover:bg-white/5">
                      Open public page
                    </Button>
                  </a>
                )}
                <Button onClick={saveDraft} disabled={manualReviewLocked || saving || loading} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                  {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                  Save draft
                </Button>
              </>
            )}
          </div>
        </motion.div>

        {manualReviewLocked && <ManualReviewNotice user={user} className="mb-6" />}

        {(error || success) && (
          <div className={`mb-6 rounded-xl border p-4 text-sm ${error ? 'border-red-500/40 bg-red-500/10 text-red-200' : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'}`}>
            {error || success}
          </div>
        )}

        {!hasFreeAccess && shouldLockEditor ? (
          <div className="grid gap-6 lg:grid-cols-[1fr_0.9fr]">
            <div className="rounded-3xl border border-white/10 bg-surface p-8 shadow-2xl shadow-black/20">
              <p className="text-xs uppercase tracking-[0.25em] text-[#66a8ff]">Public page</p>
              <h2 className="mt-3 font-unbounded text-3xl text-white">Unlock your artist website</h2>
              <p className="mt-3 max-w-xl text-sm text-gray-400">
                This page is locked until the one-time $1 purchase is complete. Once unlocked, you can edit your public site, save drafts, and publish the page at your chosen slug.
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  onClick={unlockSite}
                  disabled={manualReviewLocked || purchasing || loading}
                  className="bg-emerald-500 text-white hover:bg-emerald-600"
                >
                  {purchasing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ArrowRight className="mr-2 h-4 w-4" />}
                  Unlock for $1
                </Button>
                {publicUrl && (
                  <Button variant="outline" className="border-white/10 bg-surface text-white hover:bg-white/5" disabled>
                    Open public page
                  </Button>
                )}
              </div>
              <div className="mt-6 rounded-2xl border border-white/10 bg-black/20 p-4 text-sm text-gray-300">
                Pay once and keep access forever. After checkout, this editor opens automatically on your next visit.
              </div>
            </div>

            <div className="rounded-3xl border border-white/10 bg-surface p-6">
              <div className="mb-4 flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-[#0070f3]/15 flex items-center justify-center">
                  <Sparkles className="w-5 h-5 text-[#66a8ff]" />
                </div>
                <div>
                  <h3 className="font-unbounded text-lg text-white">What the unlock includes</h3>
                  <p className="text-sm text-gray-400">A one-time payment to open the artist site builder.</p>
                </div>
              </div>
              <div className="space-y-3 text-sm text-gray-300">
                <div className="flex items-center gap-2"><Music2 className="h-4 w-4 text-[#66a8ff]" /> Edit your artist page</div>
                <div className="flex items-center gap-2"><Globe className="h-4 w-4 text-[#66a8ff]" /> Publish on your own slug</div>
                <div className="flex items-center gap-2"><Instagram className="h-4 w-4 text-[#66a8ff]" /> Add links and socials</div>
                <div className="flex items-center gap-2"><Youtube className="h-4 w-4 text-[#66a8ff]" /> Keep the page live forever</div>
              </div>
            </div>
          </div>
        ) : (
        <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
          <div className="rounded-3xl border border-white/10 bg-surface p-6 shadow-2xl shadow-black/20">
            <div className="mb-6 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-[0.25em] text-[#66a8ff]">Public page</p>
                <h2 className="mt-2 font-unbounded text-2xl text-white">Artist website builder</h2>
              </div>
              {hasFreeAccess ? (
                <div className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-4 py-2 text-sm font-medium text-emerald-300">
                  Included on your plan
                </div>
              ) : (
                <Button
                  type="button"
                  onClick={unlockSite}
                  disabled={manualReviewLocked || purchasing || loading || !canPurchase || websiteIsPaid}
                  className="bg-emerald-500 text-white hover:bg-emerald-600"
                >
                  {purchasing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ArrowRight className="mr-2 h-4 w-4" />}
                  {websiteIsPaid ? 'Site unlocked' : 'Unlock for $1'}
                </Button>
              )}
            </div>

            <fieldset disabled={manualReviewLocked} className="grid gap-4 md:grid-cols-2">
              <div>
                <Label className="text-gray-300">Artist Name</Label>
                <Input value={form.artist_name} onChange={(e) => updateField('artist_name', e.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" placeholder="Your artist name" />
              </div>
              <div>
                <Label className="text-gray-300">Public Slug</Label>
                <Input value={form.slug} onChange={(e) => updateField('slug', e.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" placeholder="artistname" />
              </div>
              <div>
                <Label className="text-gray-300">Headline</Label>
                <Input value={form.headline} onChange={(e) => updateField('headline', e.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" placeholder="Official home for new music and updates" />
              </div>
              <div>
                <Label className="text-gray-300">Contact Email</Label>
                <Input value={form.contact_email} onChange={(e) => updateField('contact_email', e.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" placeholder="booking@example.com" />
              </div>
              <div>
                <Label className="text-gray-300">Hero Image URL</Label>
                <Input value={form.hero_image_url} onChange={(e) => updateField('hero_image_url', e.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" placeholder="https://..." />
                <Input
                  type="file"
                  accept="image/*"
                  disabled={uploadingImage}
                  onChange={(e) => uploadImage(e.target.files?.[0], (imageUrl) => updateField('hero_image_url', imageUrl))}
                  className="mt-2 bg-surface-elevated border-white/10 text-white file:mr-4 file:rounded-md file:border-0 file:bg-[#0070f3] file:px-3 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-[#328bf6]"
                />
                <p className="mt-1 text-xs text-gray-500">
                  {uploadingImage ? 'Uploading hero image...' : 'You can paste a URL or upload a file here.'}
                </p>
              </div>
              <div>
                <Label className="text-gray-300">Website URL</Label>
                <Input value={form.website_url} onChange={(e) => updateField('website_url', e.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" placeholder="https://..." />
              </div>
              <div>
                <Label className="text-gray-300">Spotify URL</Label>
                <Input value={form.spotify_url} onChange={(e) => updateField('spotify_url', e.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" placeholder="https://open.spotify.com/..." />
              </div>
              <div>
                <Label className="text-gray-300">Apple Music URL</Label>
                <Input value={form.apple_music_url} onChange={(e) => updateField('apple_music_url', e.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" placeholder="https://music.apple.com/..." />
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
              <div>
                <Label className="text-gray-300">CTA Label</Label>
                <Input value={form.cta_label} onChange={(e) => updateField('cta_label', e.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" placeholder="Listen Now" />
              </div>
              <div>
                <Label className="text-gray-300">CTA URL</Label>
                <Input value={form.cta_url} onChange={(e) => updateField('cta_url', e.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" placeholder="https://..." />
              </div>
            </fieldset>

            <div className="mt-4">
              <Label className="text-gray-300">About</Label>
              <Textarea disabled={manualReviewLocked} value={form.about} onChange={(e) => updateField('about', e.target.value)} className="mt-1 min-h-[160px] bg-surface-elevated border-white/10 text-white" placeholder="Tell your story, sound, and what fans should expect." />
            </div>

            <div className="mt-6 flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/20 p-4">
              <div>
                <p className="text-sm font-medium text-white">Publish site</p>
                <p className="text-sm text-gray-400">When active, this page is live at your root slug.</p>
              </div>
              <Switch disabled={manualReviewLocked} checked={form.active} onCheckedChange={(checked) => updateField('active', checked)} />
            </div>
          </div>

          <div className="space-y-6">
            <div className="rounded-3xl border border-white/10 bg-surface p-6">
              <p className="text-xs uppercase tracking-[0.24em] text-[#66a8ff]">Preview</p>
              <h3 className="mt-2 font-unbounded text-2xl text-white">{form.artist_name || 'Your Artist Name'}</h3>
              <p className="mt-3 text-sm text-gray-300">{form.headline || 'Your headline will appear here.'}</p>
              <div className="mt-4 rounded-2xl border border-white/10 bg-black/20 p-4 text-sm text-gray-300">
                {form.about || 'Your about section will appear here.'}
              </div>
              <div className="mt-4 flex flex-wrap gap-2 text-xs text-gray-400">
                <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">{form.active ? 'Published' : 'Draft'}</span>
                <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">{websiteIsPaid ? 'Paid' : 'Unpaid'}</span>
                <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">{publicUrl ? publicUrl : 'No slug yet'}</span>
              </div>
              {publicUrl && (
                <a href={publicUrl} target="_blank" rel="noreferrer" className="mt-4 block break-all text-[#66a8ff] hover:underline">
                  Open {publicUrl}
                </a>
              )}
            </div>

            <div className="rounded-3xl border border-white/10 bg-surface p-6">
              <div className="mb-4 flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-[#0070f3]/15 flex items-center justify-center">
                  <Sparkles className="w-5 h-5 text-[#66a8ff]" />
                </div>
                <div>
                  <h3 className="font-unbounded text-lg text-white">
                    {hasFreeAccess ? 'Included on your plan' : 'One-time purchase'}
                  </h3>
                  <p className="text-sm text-gray-400">
                    {hasFreeAccess ? 'Your label or enterprise plan includes the artist site at no extra cost.' : 'Pay once and keep the site forever.'}
                  </p>
                </div>
              </div>
              <div className="rounded-2xl border border-white/10 bg-black/20 p-4 text-sm text-gray-300">
                {hasFreeAccess
                  ? 'Once you save the draft, your site becomes public at the slug you chose.'
                  : 'The checkout charges $1 exactly once. After payment, your site becomes public at the slug you chose.'}
              </div>
              <div className="mt-4 space-y-3 text-sm text-gray-300">
                <div className="flex items-center gap-2"><Music2 className="h-4 w-4 text-[#66a8ff]" /> Music links and social links</div>
                <div className="flex items-center gap-2"><Globe className="h-4 w-4 text-[#66a8ff]" /> Root slug like /artistname</div>
                <div className="flex items-center gap-2"><Instagram className="h-4 w-4 text-[#66a8ff]" /> Fan-facing public page</div>
                <div className="flex items-center gap-2"><Youtube className="h-4 w-4 text-[#66a8ff]" /> Lightweight public site</div>
              </div>
            </div>

            <div className="rounded-3xl border border-white/10 bg-surface p-6">
              <div className="mb-3 flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-[#0070f3]/15 flex items-center justify-center">
                  <X className="w-5 h-5 text-[#66a8ff]" />
                </div>
                <div>
                  <h3 className="font-unbounded text-lg text-white">What gets published</h3>
                  <p className="text-sm text-gray-400">Home, about, social links, and call-to-action.</p>
                </div>
              </div>
              <p className="text-sm text-gray-300">
                Once unlocked, we can keep expanding the artist site with releases, embedded players, and fan signup forms.
              </p>
            </div>
          </div>
        </div>
        )}
      </div>
    </Layout>
  );
}
