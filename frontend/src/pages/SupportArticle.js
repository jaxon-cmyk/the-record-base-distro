import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { publicAPI } from '../lib/api';
import { Button } from '../components/ui/button';
import { ArrowLeft, BookOpen } from 'lucide-react';

export default function SupportArticle() {
  const { slug } = useParams();
  const [article, setArticle] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadArticle = async () => {
      try {
        const { data } = await publicAPI.getHelpArticles();
        const articles = Array.isArray(data) ? data : [];
        setArticle(articles.find((entry) => entry.slug === slug) || null);
      } catch (err) {
        console.error('Failed to load help article:', err);
      } finally {
        setLoading(false);
      }
    };

    loadArticle();
  }, [slug]);

  return (
    <Layout>
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Link to="/support">
          <Button variant="ghost" className="text-gray-400 hover:text-white mb-6">
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back To Support
          </Button>
        </Link>

        {loading ? (
          <div className="rounded-xl border border-white/10 bg-surface p-8 text-gray-400">Loading article...</div>
        ) : !article ? (
          <div className="rounded-xl border border-white/10 bg-surface p-8">
            <h1 className="font-unbounded text-2xl text-white mb-2">Article Not Found</h1>
            <p className="text-gray-400">This help article could not be found.</p>
          </div>
        ) : (
          <article className="rounded-xl border border-white/10 bg-surface p-8">
            <div className="flex items-center gap-3 mb-6">
              <div className="w-12 h-12 rounded-lg bg-[#0070f3]/15 flex items-center justify-center">
                <BookOpen className="w-5 h-5 text-[#66a8ff]" />
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-[0.2em] text-[#66a8ff] mb-1">
                  {(article.category || 'general').replace(/_/g, ' ')}
                </p>
                <h1 className="font-unbounded text-3xl text-white">{article.title}</h1>
              </div>
            </div>

            <p className="text-lg text-gray-300 mb-8">{article.summary}</p>
            <div className="rounded-lg border border-white/10 bg-surface-elevated p-6">
              <p className="text-base leading-8 text-gray-200 whitespace-pre-wrap">{article.body}</p>
            </div>
          </article>
        )}
      </div>
    </Layout>
  );
}
