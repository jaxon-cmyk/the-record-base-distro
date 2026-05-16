import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ArrowLeft, BookOpen, ShieldCheck } from 'lucide-react';
import { publicAPI } from '../lib/api';
import { SiteFooter } from '../components/SiteFooter';
import { Button } from '../components/ui/button';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { createArticleSchema, createBreadcrumbSchema } from '../lib/seo';
import { SUPPORT_CENTER_URL } from '../lib/support';

export default function SupportArticle() {
  const { slug } = useParams();
  const [article, setArticle] = useState(null);
  const [loading, setLoading] = useState(true);

  useDocumentMeta({
    title: article?.title ? `${article.title} | Support | The Record Base` : 'Support | The Record Base',
    description: article?.summary || 'Browse public support articles from The Record Base.',
    canonicalPath: article?.slug ? `/support/articles/${article.slug}` : `/support/articles/${slug}`,
    noindex: !loading && !article,
    ogType: 'article',
    structuredData: article ? [
      createBreadcrumbSchema([
        { name: 'Home', path: '/' },
        { name: 'Support', path: '/support' },
        { name: article.title, path: `/support/articles/${article.slug}` },
      ]),
      createArticleSchema({
        headline: article.title,
        description: article.summary,
        path: `/support/articles/${article.slug}`,
        section: article.category,
      }),
    ] : createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Support', path: '/support' },
    ]),
  });

  useEffect(() => {
    let active = true;

    const loadArticle = async () => {
      try {
        const { data } = await publicAPI.getHelpArticles();
        if (!active) return;
        const articles = Array.isArray(data) ? data : [];
        setArticle(articles.find((entry) => entry.slug === slug) || null);
      } catch (err) {
        console.error('Failed to load help article:', err);
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    loadArticle();
    return () => {
      active = false;
    };
  }, [slug]);

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(0,112,243,0.18),rgba(10,10,10,0.96)_52%)]" />
      <div className="relative">
        <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0a0a0a]/95 backdrop-blur-xl">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
            <a href={SUPPORT_CENTER_URL} className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0070f3]">
                <BookOpen className="h-5 w-5 text-white" />
              </div>
              <div>
                <span className="font-unbounded text-base font-bold text-white">Support Center</span>
                <p className="text-[11px] uppercase tracking-[0.22em] text-gray-500">Article</p>
              </div>
            </a>
            <a href={SUPPORT_CENTER_URL}>
              <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                <ArrowLeft className="mr-2 h-4 w-4" />
                Back to Support
              </Button>
            </a>
          </div>
        </header>

        <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
          {loading ? (
            <div className="rounded-3xl border border-white/10 bg-surface p-8 text-gray-400">Loading article...</div>
          ) : !article ? (
            <div className="rounded-3xl border border-white/10 bg-surface p-8">
              <h1 className="font-unbounded text-2xl text-white mb-2">Article Not Found</h1>
              <p className="text-gray-400">This help article could not be found.</p>
            </div>
          ) : (
            <article className="rounded-3xl border border-white/10 bg-surface p-8 shadow-[0_20px_80px_rgba(0,0,0,0.35)]">
              <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-emerald-200">
                <ShieldCheck className="h-3.5 w-3.5" />
                Public support article
              </div>
              <p className="text-[11px] uppercase tracking-[0.2em] text-[#66a8ff] mb-2">
                {(article.category || 'general').replace(/_/g, ' ')}
              </p>
              <h1 className="font-unbounded text-3xl text-white">{article.title}</h1>
              <p className="mt-4 text-lg text-gray-300">{article.summary}</p>
              <div className="mt-8 rounded-2xl border border-white/10 bg-surface-elevated p-6">
                <p className="whitespace-pre-wrap text-base leading-8 text-gray-200">{article.body}</p>
              </div>
            </article>
          )}
        </main>
      </div>

      <SiteFooter />
    </div>
  );
}
