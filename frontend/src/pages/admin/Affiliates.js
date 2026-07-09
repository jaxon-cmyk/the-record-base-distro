import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  BadgePercent,
  Copy,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { buildPublicSiteUrl } from '../../lib/backendUrl';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import { Switch } from '../../components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';

const emptyForm = {
  slug: '',
  name: '',
  title: '',
  headline: '',
  description: '',
  discount_percent: 10,
  recommended_plan: 'artist',
  promo_code: '',
  button_label: 'Claim Offer',
  image_url: '',
  active: true,
  order_index: 0,
};

function buildPublicUrl(slug) {
  return buildPublicSiteUrl(slug);
}

function buildQuizPreviewUrl(slug) {
  return buildPublicSiteUrl(`/pricing?ref=${encodeURIComponent(slug)}#affiliate-quiz`);
}

export default function AdminAffiliates() {
  const [pages, setPages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncingId, setSyncingId] = useState('');
  const [deletingId, setDeletingId] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [search, setSearch] = useState('');
  const [form, setForm] = useState(emptyForm);
  const [selectedImageFile, setSelectedImageFile] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const openPage = useCallback((page) => {
    setSelectedId(page.id || page.slug || '');
    setForm({
      slug: page.slug || '',
      name: page.name || '',
      title: page.title || '',
      headline: page.headline || '',
      description: page.description || '',
      discount_percent: Number(page.discount_percent || 10),
      recommended_plan: page.recommended_plan || 'artist',
      promo_code: page.promo_code || '',
      button_label: page.button_label || 'Claim Offer',
      image_url: page.image_url || '',
      active: page.active !== false,
      order_index: Number(page.order_index || 0),
    });
    setSelectedImageFile(null);
  }, []);

  const loadPages = useCallback(async (openFirst = false) => {
    setLoading(true);
    try {
      const { data } = await adminAPI.getAffiliates();
      const nextPages = Array.isArray(data) ? data : [];
      setPages(nextPages);
      if (openFirst && nextPages.length) {
        openPage(nextPages[0]);
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load referral pages.');
    } finally {
      setLoading(false);
    }
  }, [openPage]);

  const resetForm = () => {
    setSelectedId('');
    setForm(emptyForm);
    setSelectedImageFile(null);
  };

  useEffect(() => {
    loadPages();
  }, [loadPages]);

  const uploadImageIfNeeded = async () => {
    if (!selectedImageFile) return form.image_url.trim();
    const { data } = await adminAPI.uploadAffiliateImage(selectedImageFile);
    return data?.image_url || '';
  };

  const handleSave = async () => {
    setError('');
    setSuccess('');
    if (!form.name.trim() || !form.headline.trim()) {
      setError('Name and headline are required.');
      return;
    }
    if (Number(form.discount_percent || 0) < 1) {
      setError('Discount percent must be at least 1.');
      return;
    }

    setSaving(true);
    try {
      const imageUrl = await uploadImageIfNeeded();
      const payload = {
        ...form,
        slug: form.slug.trim() || undefined,
        name: form.name.trim(),
        title: form.title.trim() || null,
        headline: form.headline.trim(),
        description: form.description.trim() || null,
        discount_percent: Number(form.discount_percent || 10),
        recommended_plan: form.recommended_plan || 'artist',
        promo_code: form.promo_code.trim() || null,
        button_label: form.button_label.trim() || 'Claim Offer',
        image_url: imageUrl || form.image_url.trim() || null,
        active: form.active,
        order_index: Number(form.order_index || 0),
      };

      if (selectedId) {
        await adminAPI.updateAffiliate(selectedId, payload);
        setSuccess('Referral page updated.');
      } else {
        await adminAPI.createAffiliate(payload);
        setSuccess('Referral page created.');
      }

      resetForm();
      await loadPages();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to save referral page.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedId) return;
    if (!window.confirm('Delete this referral page?')) return;
    setDeletingId(selectedId);
    setError('');
    setSuccess('');
    try {
      await adminAPI.deleteAffiliate(selectedId);
      setSuccess('Referral page deleted.');
      resetForm();
      await loadPages();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to delete referral page.');
    } finally {
      setDeletingId('');
    }
  };

  const handleSyncStripe = async (pageId) => {
    if (!pageId) return;
    setSyncingId(pageId);
    setError('');
    setSuccess('');
    try {
      await adminAPI.syncAffiliateStripe(pageId);
      setSuccess('Stripe code synced.');
      await loadPages();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to sync Stripe code.');
    } finally {
      setSyncingId('');
    }
  };

  const filteredPages = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pages.filter((page) => {
      if (!q) return true;
      return [page.name, page.title, page.headline, page.slug, page.promo_code]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [pages, search]);

  const activePages = pages.filter((page) => page.active !== false);
  const totalClicks = pages.reduce((sum, page) => sum + Number(page.click_count || 0), 0);
  const totalConversions = pages.reduce((sum, page) => sum + Number(page.conversion_count || 0), 0);
  const quizPreviewSlug = (form.slug && form.slug.trim()) || activePages[0]?.slug || pages[0]?.slug || '';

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
            <p className="text-xs uppercase tracking-[0.28em] text-[#66a8ff] mb-2">Owner referral studio</p>
            <h1 className="font-unbounded text-3xl font-bold text-white">Referral Pages</h1>
            <p className="mt-2 max-w-2xl text-sm text-gray-400">
              Create public offer pages like /jaxonwest, upload images, set the discount, and let Stripe generate the promo code automatically.
            </p>
          </div>
          <div className="flex items-center gap-3">
            {quizPreviewSlug && (
              <Button
                type="button"
                variant="outline"
                className="border-white/10 bg-surface text-white hover:bg-white/5"
                onClick={() => window.open(buildQuizPreviewUrl(quizPreviewSlug), '_blank', 'noopener,noreferrer')}
              >
                Take the quiz
              </Button>
            )}
            <div className="rounded-2xl border border-white/10 bg-surface px-4 py-3">
              <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Active</p>
              <p className="font-unbounded text-xl text-white">{activePages.length}</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-surface px-4 py-3">
              <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Clicks</p>
              <p className="font-unbounded text-xl text-white">{totalClicks}</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-surface px-4 py-3">
              <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Conversions</p>
              <p className="font-unbounded text-xl text-emerald-300">{totalConversions}</p>
            </div>
          </div>
        </motion.div>

        {(error || success) && (
          <div className={`mb-6 rounded-xl border p-4 text-sm ${error ? 'border-red-500/40 bg-red-500/10 text-red-200' : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'}`}>
            {error || success}
          </div>
        )}

        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-md">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search referral pages..."
              className="pl-10 bg-surface border-white/10 text-white"
            />
          </div>
          <Button type="button" onClick={resetForm} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
            <Plus className="mr-2 h-4 w-4" />
            New Page
          </Button>
        </div>

        <div className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
          <section className="rounded-3xl border border-white/10 bg-surface p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="font-unbounded text-lg text-white">Public referral pages</h2>
                <p className="text-sm text-gray-400">Click a page to edit it or resync its Stripe promo code.</p>
              </div>
              <div className="flex items-center gap-2">
                {quizPreviewSlug && (
                  <Button
                    type="button"
                    variant="outline"
                    className="border-white/10 bg-surface-elevated text-white hover:bg-white/5"
                    onClick={() => window.open(buildQuizPreviewUrl(quizPreviewSlug), '_blank', 'noopener,noreferrer')}
                  >
                    Take the quiz
                  </Button>
                )}
                <span className="text-xs text-gray-500">{filteredPages.length} total</span>
              </div>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="h-8 w-8 animate-spin text-[#0070f3]" />
              </div>
            ) : (
              <div className="space-y-3">
                {filteredPages.length === 0 ? (
                  <div className="rounded-2xl border border-white/10 bg-black/20 p-6 text-center text-gray-400">
                    No referral pages yet.
                  </div>
                ) : (
                  filteredPages.map((page, index) => (
                    <motion.button
                      type="button"
                      key={page.id || page.slug || index}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: index * 0.03 }}
                      onClick={() => openPage(page)}
                      className={`w-full rounded-2xl border p-4 text-left transition-colors ${
                        selectedId === (page.id || page.slug) ? 'border-[#0070f3]/50 bg-[#0070f3]/10' : 'border-white/10 bg-black/20 hover:bg-white/5'
                      }`}
                    >
                      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                        <div className="flex items-start gap-3">
                          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0070f3]/15">
                            <BadgePercent className="h-5 w-5 text-[#66a8ff]" />
                          </div>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-medium text-white">{page.name}</p>
                              <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${page.active !== false ? 'bg-emerald-500/10 text-emerald-300' : 'bg-amber-500/10 text-amber-300'}`}>
                                {page.active !== false ? 'Active' : 'Paused'}
                              </span>
                            </div>
                            <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff] mt-1">{page.title || 'Referral page'}</p>
                            <p className="mt-2 text-sm text-gray-300 line-clamp-2">{page.headline}</p>
                            <p className="mt-2 text-xs text-gray-500">{page.slug} • {page.promo_code || 'Auto code'} • {page.recommended_plan || 'artist'}</p>
                          </div>
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-center text-xs text-gray-400 lg:min-w-[240px]">
                          <div className="rounded-xl border border-white/10 bg-surface-elevated px-3 py-2">
                            <p className="text-gray-500">Views</p>
                            <p className="font-semibold text-white">{page.view_count || 0}</p>
                          </div>
                          <div className="rounded-xl border border-white/10 bg-surface-elevated px-3 py-2">
                            <p className="text-gray-500">Clicks</p>
                            <p className="font-semibold text-white">{page.click_count || 0}</p>
                          </div>
                          <div className="rounded-xl border border-white/10 bg-surface-elevated px-3 py-2">
                            <p className="text-gray-500">Sales</p>
                            <p className="font-semibold text-emerald-300">{page.conversion_count || 0}</p>
                          </div>
                        </div>
                      </div>
                    </motion.button>
                  ))
                )}
              </div>
            )}
          </section>

          <section className="rounded-3xl border border-white/10 bg-surface p-5 sm:p-6">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h2 className="font-unbounded text-lg text-white">{selectedId ? 'Edit referral page' : 'Create a referral page'}</h2>
                <p className="text-sm text-gray-400">This is the page customers will see before they start checkout.</p>
              </div>
              {form.slug && (
                <Button
                  type="button"
                  variant="outline"
                  className="border-white/10 bg-surface-elevated text-white hover:bg-white/5"
                  onClick={async () => {
                    await navigator.clipboard.writeText(form.promo_code || form.slug);
                    setSuccess('Code copied.');
                  }}
                >
                  <Copy className="mr-2 h-4 w-4" />
                  Copy Code
                </Button>
              )}
            </div>

            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label className="text-gray-300 text-xs">Public Slug</Label>
                  <Input value={form.slug} onChange={(e) => setForm((current) => ({ ...current, slug: e.target.value }))} placeholder="jaxonwest" className="mt-1 bg-surface-elevated border-white/10 text-white" />
                </div>
                <div>
                  <Label className="text-gray-300 text-xs">Display Name *</Label>
                  <Input value={form.name} onChange={(e) => setForm((current) => ({ ...current, name: e.target.value }))} placeholder="Jaxon West" className="mt-1 bg-surface-elevated border-white/10 text-white" />
                </div>
              </div>

              <div>
                <Label className="text-gray-300 text-xs">Title / Role</Label>
                <Input value={form.title} onChange={(e) => setForm((current) => ({ ...current, title: e.target.value }))} placeholder="Founder Partner" className="mt-1 bg-surface-elevated border-white/10 text-white" />
              </div>

              <div>
                <Label className="text-gray-300 text-xs">Headline *</Label>
                  <Input value={form.headline} onChange={(e) => setForm((current) => ({ ...current, headline: e.target.value }))} placeholder="Get 10% off your first plan" className="mt-1 bg-surface-elevated border-white/10 text-white" />
                </div>

              <div>
                <Label className="text-gray-300 text-xs">Recommended Plan</Label>
                <Select value={form.recommended_plan} onValueChange={(value) => setForm((current) => ({ ...current, recommended_plan: value }))}>
                  <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white">
                    <SelectValue placeholder="Choose a plan" />
                  </SelectTrigger>
                  <SelectContent className="bg-surface border-white/10">
                    <SelectItem value="artist" className="text-white">Artist</SelectItem>
                    <SelectItem value="musician" className="text-white">Musician</SelectItem>
                    <SelectItem value="trb_core" className="text-white">TRB Select - Core</SelectItem>
                    <SelectItem value="trb_grow" className="text-white">TRB Select - Grow</SelectItem>
                    <SelectItem value="trb_select" className="text-white">TRB Select</SelectItem>
                    <SelectItem value="musician_pro" className="text-white">Musician Pro</SelectItem>
                    <SelectItem value="label" className="text-white">Label</SelectItem>
                    <SelectItem value="api_portal" className="text-white">API Portal</SelectItem>
                    <SelectItem value="enterprise" className="text-white">Enterprise</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-gray-300 text-xs">Description</Label>
                <Textarea value={form.description} onChange={(e) => setForm((current) => ({ ...current, description: e.target.value }))} placeholder="Tell people why they should use the offer." className="mt-1 min-h-24 bg-surface-elevated border-white/10 text-white" />
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <Label className="text-gray-300 text-xs">Discount Percent</Label>
                  <Input
                    type="number"
                    min="1"
                    max="90"
                    value={form.discount_percent}
                    onChange={(e) => setForm((current) => ({ ...current, discount_percent: e.target.value }))}
                    className="mt-1 bg-surface-elevated border-white/10 text-white"
                  />
                </div>
                <div>
                  <Label className="text-gray-300 text-xs">Promo Code</Label>
                  <Input value={form.promo_code} onChange={(e) => setForm((current) => ({ ...current, promo_code: e.target.value }))} placeholder="JAXONWEST" className="mt-1 bg-surface-elevated border-white/10 text-white" />
                </div>
                <div>
                  <Label className="text-gray-300 text-xs">Button Label</Label>
                  <Input value={form.button_label} onChange={(e) => setForm((current) => ({ ...current, button_label: e.target.value }))} placeholder="Claim Offer" className="mt-1 bg-surface-elevated border-white/10 text-white" />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-[1.2fr_0.8fr]">
                <div>
                  <Label className="text-gray-300 text-xs">Image URL</Label>
                  <Input value={form.image_url} onChange={(e) => setForm((current) => ({ ...current, image_url: e.target.value }))} placeholder="/uploads/affiliates/..." className="mt-1 bg-surface-elevated border-white/10 text-white" />
                  <div className="mt-3 flex items-center gap-3">
                    <label className="inline-flex cursor-pointer items-center rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm text-gray-300 hover:bg-white/5">
                      <Upload className="mr-2 h-4 w-4" />
                      Upload image
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => setSelectedImageFile(e.target.files?.[0] || null)}
                      />
                    </label>
                    {selectedImageFile && (
                      <span className="text-xs text-gray-500">{selectedImageFile.name}</span>
                    )}
                  </div>
                </div>
                <div className="space-y-3 rounded-2xl border border-white/10 bg-black/20 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm text-white font-medium">Active page</p>
                      <p className="text-xs text-gray-400">Hide or show this page publicly.</p>
                    </div>
                    <Switch checked={form.active} onCheckedChange={(checked) => setForm((current) => ({ ...current, active: checked }))} />
                  </div>
                  <div>
                    <Label className="text-gray-300 text-xs">Sort Order</Label>
                    <Input type="number" value={form.order_index} onChange={(e) => setForm((current) => ({ ...current, order_index: e.target.value }))} className="mt-1 bg-surface-elevated border-white/10 text-white" />
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-white/10 bg-gradient-to-br from-[#0e1625] to-black/30 p-4">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[#66a8ff]" />
                  <p className="text-sm font-medium text-white">Stripe automation</p>
                </div>
                <p className="mt-2 text-xs text-gray-400">
                  Saving this page will create or refresh a Stripe coupon + promotion code when Stripe is configured.
                </p>
                <div className="mt-3 flex flex-wrap gap-2 text-xs text-gray-300">
                  <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">Code: {form.promo_code || 'Auto-generated'}</span>
                  <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">Offer: {Number(form.discount_percent || 0)}%</span>
                  <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">Plan: {form.recommended_plan || 'artist'}</span>
                  <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">URL: {form.slug ? `/${form.slug}` : '/[slug]'}</span>
                </div>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap gap-2">
                  {selectedId && (
                    <Button
                      type="button"
                      variant="outline"
                      className="border-white/10 bg-surface-elevated text-white hover:bg-white/5"
                      onClick={() => handleSyncStripe(selectedId)}
                      disabled={syncingId === selectedId}
                    >
                      {syncingId === selectedId ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                      Sync Stripe Code
                    </Button>
                  )}
                  {selectedId && (
                    <Button
                      type="button"
                      variant="outline"
                      className="border-red-500/40 bg-red-500/10 text-red-200 hover:bg-red-500/15"
                      onClick={handleDelete}
                      disabled={deletingId === selectedId}
                    >
                      {deletingId === selectedId ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
                      Delete
                    </Button>
                  )}
                </div>
                <Button onClick={handleSave} disabled={saving} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                  {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                  {selectedId ? 'Save Changes' : 'Create Page'}
                </Button>
              </div>
            </div>

            {form.slug && (
              <div className="mt-6 rounded-3xl border border-white/10 bg-black/20 p-4">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Live Preview</p>
                    <p className="text-sm text-gray-300">How the public page will feel.</p>
                  </div>
                  <p className="text-xs text-[#66a8ff]">{buildPublicUrl(form.slug)}</p>
                </div>
                <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0b0b0b]">
                  <div className="grid gap-0 md:grid-cols-[1fr_0.95fr]">
                    <div className="min-h-60 bg-[radial-gradient(circle_at_top,rgba(0,112,243,0.24),rgba(10,10,10,0.95)_60%)] p-6">
                      <div className="inline-flex rounded-full border border-[#0070f3]/30 bg-[#0070f3]/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9cc7ff]">
                        {form.discount_percent}% off
                      </div>
                      <h3 className="mt-4 font-unbounded text-2xl font-bold text-white">{form.headline || 'Your offer headline'}</h3>
                      <p className="mt-3 text-sm leading-6 text-gray-300">{form.description || 'Add a short description for the public page.'}</p>
                      <div className="mt-6 flex flex-wrap gap-2">
                        <span className="rounded-full border border-white/10 bg-black/40 px-3 py-1 text-xs text-white">{form.promo_code || 'Auto code'}</span>
                        <span className="rounded-full border border-white/10 bg-black/40 px-3 py-1 text-xs text-gray-300">{form.button_label || 'Claim Offer'}</span>
                      </div>
                    </div>
                    <div className="min-h-60 p-6">
                      <div className="flex h-full items-center justify-center rounded-2xl border border-white/10 bg-white/[0.03]">
                        {form.image_url ? (
                          <img src={form.image_url} alt={form.name || 'Affiliate'} className="h-full w-full rounded-2xl object-cover" />
                        ) : (
                          <div className="text-center">
                            <BadgePercent className="mx-auto mb-3 h-10 w-10 text-[#66a8ff]" />
                            <p className="text-sm text-gray-400">Add a portrait or brand image to preview it here.</p>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </Layout>
  );
}
