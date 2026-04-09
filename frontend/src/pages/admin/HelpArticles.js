import { useCallback, useEffect, useState } from 'react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import { Switch } from '../../components/ui/switch';
import { Loader2, BookOpen, Plus, Save } from 'lucide-react';

const initialForm = {
  title: '',
  category: 'general',
  summary: '',
  body: '',
  published: true,
};

export default function AdminHelpArticles() {
  const [articles, setArticles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState('');
  const [form, setForm] = useState(initialForm);

  const loadArticles = useCallback(async () => {
    try {
      const { data } = await adminAPI.getHelpArticles();
      setArticles(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to load help articles:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadArticles();
  }, [loadArticles]);

  const updateForm = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const startCreate = () => {
    setEditingId('');
    setForm(initialForm);
  };

  const startEdit = (article) => {
    setEditingId(article.id);
    setForm({
      title: article.title || '',
      category: article.category || 'general',
      summary: article.summary || '',
      body: article.body || '',
      published: Boolean(article.published),
    });
  };

  const handleSave = async () => {
    if (!form.title.trim() || !form.summary.trim() || !form.body.trim()) return;
    setSaving(true);
    try {
      if (editingId) {
        await adminAPI.updateHelpArticle(editingId, form);
      } else {
        await adminAPI.createHelpArticle(form);
      }
      startCreate();
      await loadArticles();
    } catch (err) {
      console.error('Failed to save help article:', err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-6 mb-8">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#0070f3]/15 flex items-center justify-center">
              <BookOpen className="w-5 h-5 text-[#66a8ff]" />
            </div>
            <div>
              <h1 className="font-unbounded text-2xl text-white" data-testid="admin-help-articles-title">Help Articles</h1>
              <p className="text-sm text-gray-400">Publish support articles for delivery, royalties, and review standards.</p>
            </div>
          </div>
          <Button type="button" variant="outline" onClick={startCreate} className="border-white/10 text-white hover:bg-white/5">
            <Plus className="w-4 h-4 mr-2" />
            New Article
          </Button>
        </div>

        <div className="grid xl:grid-cols-[1.2fr_0.8fr] gap-6">
          <div className="rounded-lg border border-white/10 bg-surface p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-unbounded text-lg text-white">Published Library</h2>
              <span className="text-xs text-gray-500">{articles.length} article{articles.length === 1 ? '' : 's'}</span>
            </div>
            {loading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="w-8 h-8 animate-spin text-[#0070f3]" />
              </div>
            ) : (
              <div className="space-y-3">
                {articles.map((article) => (
                  <button
                    key={article.id}
                    type="button"
                    onClick={() => startEdit(article)}
                    className="w-full rounded-lg border border-white/10 bg-surface-elevated p-4 text-left hover:border-[#0070f3]/40"
                  >
                    <div className="flex items-center justify-between gap-3 mb-2">
                      <p className="font-medium text-white">{article.title}</p>
                      <span className={`text-xs ${article.published ? 'text-emerald-300' : 'text-amber-300'}`}>
                        {article.published ? 'Published' : 'Draft'}
                      </span>
                    </div>
                    <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff] mb-2">{(article.category || 'general').replace(/_/g, ' ')}</p>
                    <p className="text-sm text-gray-400 line-clamp-2">{article.summary}</p>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-lg border border-white/10 bg-surface p-6">
            <h2 className="font-unbounded text-lg text-white mb-4">{editingId ? 'Edit Article' : 'Create Article'}</h2>
            <div className="space-y-4">
              <div>
                <Label className="text-gray-300">Title</Label>
                <Input value={form.title} onChange={(event) => updateForm('title', event.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" />
              </div>
              <div>
                <Label className="text-gray-300">Category</Label>
                <Input value={form.category} onChange={(event) => updateForm('category', event.target.value)} className="mt-1 bg-surface-elevated border-white/10 text-white" />
              </div>
              <div>
                <Label className="text-gray-300">Summary</Label>
                <Textarea value={form.summary} onChange={(event) => updateForm('summary', event.target.value)} rows={3} className="mt-1 bg-surface-elevated border-white/10 text-white resize-none" />
              </div>
              <div>
                <Label className="text-gray-300">Body</Label>
                <Textarea value={form.body} onChange={(event) => updateForm('body', event.target.value)} rows={8} className="mt-1 bg-surface-elevated border-white/10 text-white resize-none" />
              </div>
              <div className="flex items-center justify-between rounded-lg border border-white/10 bg-surface-elevated px-4 py-3">
                <div>
                  <p className="text-sm text-white">Published</p>
                  <p className="text-xs text-gray-400">Unpublished articles stay out of the support center.</p>
                </div>
                <Switch checked={form.published} onCheckedChange={(checked) => updateForm('published', checked)} />
              </div>
              <Button onClick={handleSave} disabled={saving} className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white">
                {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
                {editingId ? 'Save Changes' : 'Publish Article'}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}
