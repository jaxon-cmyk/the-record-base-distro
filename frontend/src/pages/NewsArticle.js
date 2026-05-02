import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Calendar, Newspaper } from 'lucide-react';
import { Button } from '../components/ui/button';
import { publicAPI } from '../lib/api';
import { SiteFooter } from '../components/SiteFooter';
import { AnnouncementBanner } from '../components/AnnouncementBanner';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { createArticleSchema, createBreadcrumbSchema } from '../lib/seo';

export default function NewsArticle() {
  const { slug } = useParams();
  const [article, setArticle] = useState(null);
  const [loading, setLoading] = useState(true);

  useDocumentMeta({
    title: article?.title ? `${article.title} | The Record Base` : 'News | The Record Base',
    description: article?.summary || 'Read updates, launch notes, and product announcements from The Record Base team.',
    canonicalPath: article?.slug ? `/news/${article.slug}` : `/news/${slug}`,
    noindex: !loading && !article,
    image: article?.cover_image_url || undefined,
    ogType: 'article',
    structuredData: article ? [
      createBreadcrumbSchema([
        { name: 'Home', path: '/' },
        { name: 'News', path: '/news' },
        { name: article.title, path: `/news/${article.slug}` },
      ]),
      createArticleSchema({
        headline: article.title,
        description: article.summary,
        path: `/news/${article.slug}`,
        image: article.cover_image_url || undefined,
        datePublished: article.published_at,
        dateModified: article.updated_at || article.published_at,
        section: article.category,
      }),
    ] : createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'News', path: '/news' },
    ]),
  });

  useEffect(() => {
    const loadArticle = async () => {
      try {
        const { data } = await publicAPI.getNewsPost(slug);
        setArticle(data);
      } catch (err) {
        console.error('Failed to load news article:', err);
        setArticle(null);
      } finally {
        setLoading(false);
      }
    };

    loadArticle();
  }, [slug]);

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white">
      <nav className="sticky top-0 z-50 border-b border-white/10 bg-[#0a0a0a]/95 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/news" className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded bg-[#0070f3]">
              <Newspaper className="h-5 w-5 text-white" />
            </div>
            <span className="font-unbounded text-lg font-bold text-white">News</span>
          </Link>
          <Link to="/contact" className="text-sm text-gray-400 transition-colors hover:text-white">
            Contact
          </Link>
        </div>
      </nav>

      <AnnouncementBanner />

      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
        <Link to="/news">
          <Button variant="ghost" className="mb-6 text-gray-400 hover:text-white">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to news
          </Button>
        </Link>

        {loading ? (
          <div className="rounded-2xl border border-white/10 bg-surface p-10 text-gray-400">Loading article...</div>
        ) : !article ? (
          <div className="rounded-2xl border border-white/10 bg-surface p-10">
            <h1 className="font-unbounded text-3xl text-white">Article not found</h1>
            <p className="mt-2 text-gray-400">The article may have been removed or is still unpublished.</p>
          </div>
        ) : (
          <article className="overflow-hidden rounded-3xl border border-white/10 bg-surface shadow-2xl shadow-black/20">
            {article.cover_image_url && (
              <div className="aspect-[16/9] border-b border-white/10">
                <img src={article.cover_image_url} alt={article.title} className="h-full w-full object-cover" />
              </div>
            )}
            <div className="p-6 sm:p-8">
              <p className="text-[11px] uppercase tracking-[0.24em] text-[#66a8ff]">
                {(article.category || 'news').replace(/_/g, ' ')}
              </p>
              <h1 className="mt-3 font-unbounded text-3xl sm:text-4xl text-white">{article.title}</h1>
              <div className="mt-4 flex items-center gap-2 text-sm text-gray-400">
                <Calendar className="h-4 w-4" />
                {article.published_at ? new Date(article.published_at).toLocaleDateString() : ''}
              </div>
              <p className="mt-6 text-lg leading-8 text-gray-300">{article.summary}</p>
              <div className="mt-8 rounded-2xl border border-white/10 bg-black/20 p-6">
                <p className="whitespace-pre-wrap text-base leading-8 text-gray-200">{article.body}</p>
              </div>
            </div>
          </article>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
