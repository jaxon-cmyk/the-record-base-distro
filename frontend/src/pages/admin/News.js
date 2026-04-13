import { useCallback, useEffect, useState } from 'react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import { Switch } from '../../components/ui/switch';
import { ArrowUpRight, Loader2, Megaphone, Newspaper, Plus, Save, Trash2 } from 'lucide-react';

const emptyNewsForm = {
  title: '',
  slug: '',
  category: 'general',
  summary: '',
  body: '',
  cover_image_url: '',
  featured: false,
  published: true,
};

const emptyBannerForm = {
  enabled: false,
  title: '',
  message: '',
  cta_label: '',
  cta_url: '',
  tone: 'info',
  dismissible: true,
};

export default function AdminNews() {
  const [posts, setPosts] = useState([]);
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [savingPost, setSavingPost] = useState(false);
  const [editingPostId, setEditingPostId] = useState('');
  const [newsForm, setNewsForm] = useState(emptyNewsForm);
  const [bannerForm, setBannerForm] = useState(emptyBannerForm);
  const [loadingBanner, setLoadingBanner] = useState(true);
  const [savingBanner, setSavingBanner] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadData = useCallback(async () => {
    try {
      const [{ data: newsData }, { data: bannerData }] = await Promise.all([
        adminAPI.getNewsPosts(),
        adminAPI.getSiteAnnouncement(),
      ]);
      setPosts(Array.isArray(newsData) ? newsData : []);
      setBannerForm((current) => ({
        ...current,
        ...(bannerData || {}),
        cta_label: bannerData?.cta_label || '',
        cta_url: bannerData?.cta_url || '',
      }));
    } catch (err) {
      console.error('Failed to load news admin data:', err);
      setError(err.response?.data?.detail || 'Unable to load news settings.');
    } finally {
      setLoadingPosts(false);
      setLoadingBanner(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const updateNewsField = (field, value) => {
    setNewsForm((current) => ({ ...current, [field]: value }));
  };

  const updateBannerField = (field, value) => {
    setBannerForm((current) => ({ ...current, [field]: value }));
  };

  const startCreate = () => {
    setEditingPostId('');
    setNewsForm(emptyNewsForm);
  };

  const startEdit = (post) => {
    setEditingPostId(post.id);
    setNewsForm({
      title: post.title || '',
      slug: post.slug || '',
      category: post.category || 'general',
      summary: post.summary || '',
      body: post.body || '',
      cover_image_url: post.cover_image_url || '',
      featured: Boolean(post.featured),
      published: Boolean(post.published),
    });
  };

  const handleSavePost = async () => {
    setError('');
    setSuccess('');
    if (!newsForm.title.trim() || !newsForm.summary.trim() || !newsForm.body.trim()) {
      setError('Title, summary, and body are required.');
      return;
    }

    setSavingPost(true);
    try {
      const payload = {
        ...newsForm,
        slug: newsForm.slug.trim() || undefined,
        cover_image_url: newsForm.cover_image_url.trim() || undefined,
      };
      if (editingPostId) {
        await adminAPI.updateNewsPost(editingPostId, payload);
        setSuccess('News post updated.');
      } else {
        await adminAPI.createNewsPost(payload);
        setSuccess('News post published.');
      }
      startCreate();
      await loadData();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to save news post.');
    } finally {
      setSavingPost(false);
    }
  };

  const handleDeletePost = async (post) => {
    if (!window.confirm(`Delete "${post.title}"?`)) return;
    setError('');
    setSuccess('');
    try {
      await adminAPI.deleteNewsPost(post.id);
      setSuccess('News post deleted.');
      if (editingPostId === post.id) {
        startCreate();
      }
      await loadData();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to delete news post.');
    }
  };

  const handleSaveBanner = async () => {
    setError('');
    setSuccess('');
    setSavingBanner(true);
    try {
      await adminAPI.updateSiteAnnouncement({
        enabled: bannerForm.enabled,
        title: bannerForm.title.trim(),
        message: bannerForm.message.trim(),
        cta_label: bannerForm.cta_label.trim() || null,
        cta_url: bannerForm.cta_url.trim() || null,
        tone: bannerForm.tone,
        dismissible: bannerForm.dismissible,
      });
      setSuccess('Announcement banner updated.');
      await loadData();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to save the announcement banner.');
    } finally {
      setSavingBanner(false);
    }
  };

  return (
    <Layout>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0070f3]/15">
              <Newspaper className="h-5 w-5 text-[#66a8ff]" />
            </div>
            <div>
              <h1 className="font-unbounded text-2xl font-bold text-white">News & Announcement</h1>
              <p className="text-sm text-gray-400">Publish news posts and manage the global announcement banner.</p>
            </div>
          </div>
          <Button type="button" onClick={startCreate} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
            <Plus className="mr-2 h-4 w-4" />
            New Post
          </Button>
        </div>

        {(error || success) && (
          <div className={`mb-6 rounded-xl border p-4 text-sm ${error ? 'border-red-500/40 bg-red-500/10 text-red-200' : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'}`}>
            {error || success}
          </div>
        )}

        <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
          <section className="rounded-3xl border border-white/10 bg-surface p-6">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h2 className="font-unbounded text-lg text-white">Published Posts</h2>
                <p className="text-sm text-gray-400">Click a post to edit it.</p>
              </div>
              <span className="text-xs text-gray-500">{posts.length} total</span>
            </div>

            {loadingPosts ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="h-8 w-8 animate-spin text-[#0070f3]" />
              </div>
            ) : (
              <div className="space-y-3">
                {posts.map((post) => (
                  <div key={post.id} className="rounded-2xl border border-white/10 bg-black/20 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <button type="button" onClick={() => startEdit(post)} className="text-left">
                        <p className="font-medium text-white">{post.title}</p>
                        <p className="mt-1 text-xs uppercase tracking-[0.24em] text-[#66a8ff]">
                          {(post.category || 'general').replace(/_/g, ' ')}
                        </p>
                      </button>
                      <div className="flex items-center gap-2">
                        <span className={`rounded-full px-2 py-1 text-[11px] font-semibold ${post.published ? 'bg-emerald-500/10 text-emerald-300' : 'bg-amber-500/10 text-amber-300'}`}>
                          {post.published ? 'Published' : 'Draft'}
                        </span>
                        {post.featured && (
                          <span className="rounded-full bg-[#0070f3]/15 px-2 py-1 text-[11px] font-semibold text-[#9cc7ff]">
                            Featured
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="mt-3 line-clamp-2 text-sm text-gray-400">{post.summary}</p>
                    <div className="mt-4 flex items-center justify-between">
                      <span className="text-xs text-gray-500">
                        {post.published_at ? new Date(post.published_at).toLocaleDateString() : 'Not published yet'}
                      </span>
                      <Button variant="ghost" size="sm" onClick={() => handleDeletePost(post)} className="text-red-300 hover:bg-red-500/10 hover:text-red-200">
                        <Trash2 className="mr-2 h-4 w-4" />
                        Delete
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-3xl border border-white/10 bg-surface p-6">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h2 className="font-unbounded text-lg text-white">{editingPostId ? 'Edit Post' : 'Create Post'}</h2>
                <p className="text-sm text-gray-400">News posts appear publicly at /news.</p>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <Label className="text-gray-300">Title</Label>
                <Input value={newsForm.title} onChange={(e) => updateNewsField('title', e.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" />
              </div>
              <div>
                <Label className="text-gray-300">Slug</Label>
                <Input value={newsForm.slug} onChange={(e) => updateNewsField('slug', e.target.value)} placeholder="auto-generated if blank" className="mt-1 bg-surface-elevated border-white/10 text-white" />
              </div>
              <div>
                <Label className="text-gray-300">Category</Label>
                <Input value={newsForm.category} onChange={(e) => updateNewsField('category', e.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" />
              </div>
              <div>
                <Label className="text-gray-300">Summary</Label>
                <Textarea value={newsForm.summary} onChange={(e) => updateNewsField('summary', e.target.value)} rows={3} className="mt-1 bg-surface-elevated border-white/10 text-white resize-none" />
              </div>
              <div>
                <Label className="text-gray-300">Body</Label>
                <Textarea value={newsForm.body} onChange={(e) => updateNewsField('body', e.target.value)} rows={8} className="mt-1 bg-surface-elevated border-white/10 text-white resize-none" />
              </div>
              <div>
                <Label className="text-gray-300">Cover Image URL</Label>
                <Input value={newsForm.cover_image_url} onChange={(e) => updateNewsField('cover_image_url', e.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" />
              </div>
              <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-black/20 px-4 py-3">
                <div>
                  <p className="text-sm text-white">Featured</p>
                  <p className="text-xs text-gray-400">Highlight this post near the top of the news index.</p>
                </div>
                <Switch checked={newsForm.featured} onCheckedChange={(checked) => updateNewsField('featured', checked)} />
              </div>
              <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-black/20 px-4 py-3">
                <div>
                  <p className="text-sm text-white">Published</p>
                  <p className="text-xs text-gray-400">Unpublished posts stay hidden from the public.</p>
                </div>
                <Switch checked={newsForm.published} onCheckedChange={(checked) => updateNewsField('published', checked)} />
              </div>
              <Button onClick={handleSavePost} disabled={savingPost} className="w-full bg-[#0070f3] text-white hover:bg-[#328bf6]">
                {savingPost ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                {editingPostId ? 'Save Changes' : 'Publish Post'}
              </Button>
            </div>
          </section>
        </div>

        <section className="mt-6 rounded-3xl border border-white/10 bg-surface p-6">
          <div className="mb-5 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-500/15">
              <Megaphone className="h-5 w-5 text-amber-300" />
            </div>
            <div>
              <h2 className="font-unbounded text-lg text-white">Global Announcement Banner</h2>
              <p className="text-sm text-gray-400">This message can be shown across the site for urgent updates or reminders.</p>
            </div>
          </div>

          {loadingBanner ? (
            <div className="flex items-center justify-center py-10">
              <Loader2 className="h-8 w-8 animate-spin text-[#0070f3]" />
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
              <div className="space-y-4">
                <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-black/20 px-4 py-3">
                  <div>
                    <p className="text-sm text-white">Enabled</p>
                    <p className="text-xs text-gray-400">Turn the banner on or off instantly.</p>
                  </div>
                  <Switch checked={bannerForm.enabled} onCheckedChange={(checked) => updateBannerField('enabled', checked)} />
                </div>

                <div>
                  <Label className="text-gray-300">Title</Label>
                  <Input value={bannerForm.title} onChange={(e) => updateBannerField('title', e.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" />
                </div>
                <div>
                  <Label className="text-gray-300">Message</Label>
                  <Textarea value={bannerForm.message} onChange={(e) => updateBannerField('message', e.target.value)} rows={4} className="mt-1 bg-surface-elevated border-white/10 text-white resize-none" />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <Label className="text-gray-300">CTA Label</Label>
                    <Input value={bannerForm.cta_label} onChange={(e) => updateBannerField('cta_label', e.target.value)} placeholder="Learn more" className="mt-1 bg-surface-elevated border-white/10 text-white" />
                  </div>
                  <div>
                    <Label className="text-gray-300">CTA URL</Label>
                    <Input value={bannerForm.cta_url} onChange={(e) => updateBannerField('cta_url', e.target.value)} placeholder="/news" className="mt-1 bg-surface-elevated border-white/10 text-white" />
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <Label className="text-gray-300">Tone</Label>
                    <Input value={bannerForm.tone} onChange={(e) => updateBannerField('tone', e.target.value)} placeholder="info / success / warning / critical" className="mt-1 bg-surface-elevated border-white/10 text-white" />
                  </div>
                  <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-black/20 px-4 py-3">
                    <div>
                      <p className="text-sm text-white">Dismissible</p>
                      <p className="text-xs text-gray-400">Allow visitors to hide the banner.</p>
                    </div>
                    <Switch checked={bannerForm.dismissible} onCheckedChange={(checked) => updateBannerField('dismissible', checked)} />
                  </div>
                </div>
                <Button onClick={handleSaveBanner} disabled={savingBanner} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                  {savingBanner ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                  Save Banner
                </Button>
              </div>

              <div className="rounded-2xl border border-white/10 bg-black/20 p-5">
                <p className="text-xs uppercase tracking-[0.24em] text-gray-500">Preview</p>
                <div className="mt-4 rounded-2xl border border-[#0070f3]/25 bg-[#0070f3]/10 p-4">
                  <p className="font-semibold text-white">{bannerForm.title || 'Announcement title'}</p>
                  <p className="mt-2 text-sm leading-6 text-white/80">
                    {bannerForm.message || 'Announcement message appears here when the banner is enabled.'}
                  </p>
                  {bannerForm.cta_label && (
                    <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white px-3 py-1 text-xs font-semibold text-[#0a0a0a]">
                      {bannerForm.cta_label}
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </Layout>
  );
}
