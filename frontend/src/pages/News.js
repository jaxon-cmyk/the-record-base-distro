import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Newspaper, Sparkles } from 'lucide-react';
import { Button } from '../components/ui/button';
import { publicAPI } from '../lib/api';
import { SiteFooter } from '../components/SiteFooter';
import { AnnouncementBanner } from '../components/AnnouncementBanner';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { createBreadcrumbSchema } from '../lib/seo';

export default function News() {
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  useDocumentMeta({
    title: 'News | The Record Base',
    description: 'Read updates, launch notes, and product announcements from The Record Base team.',
    canonicalPath: '/news',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'News', path: '/news' },
    ]),
  });

  useEffect(() => {
    const loadPosts = async () => {
      try {
        const { data } = await publicAPI.getNewsPosts();
        setPosts(Array.isArray(data) ? data : []);
      } catch (err) {
        console.error('Failed to load news posts:', err);
      } finally {
        setLoading(false);
      }
    };

    loadPosts();
  }, []);

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white">
      <nav className="sticky top-0 z-50 border-b border-white/10 bg-[#0a0a0a]/95 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded bg-[#0070f3]">
              <Newspaper className="h-5 w-5 text-white" />
            </div>
            <span className="font-unbounded text-lg font-bold text-white">The Record Base</span>
          </Link>
          <div className="flex items-center gap-3">
            <Link to="/pricing" className="text-sm text-gray-400 transition-colors hover:text-white">Pricing</Link>
            <Link to="/contact" className="text-sm text-gray-400 transition-colors hover:text-white">Contact</Link>
          </div>
        </div>
      </nav>

      <AnnouncementBanner />

      <section className="border-b border-white/10 bg-[radial-gradient(circle_at_top,rgba(0,112,243,0.18),transparent_32%),linear-gradient(180deg,rgba(255,255,255,0.03),transparent)]">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8 lg:py-24">
          <div className="max-w-3xl">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#0070f3]/30 bg-[#0070f3]/15 px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-[#9cc7ff]">
              <Sparkles className="h-4 w-4" />
              Company News
            </div>
            <h1 className="font-unbounded text-4xl font-black tracking-tight sm:text-5xl">
              Updates from The Record Base
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-8 text-gray-300">
              Product announcements, launch notes, and important updates from the team.
            </p>
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        {loading ? (
          <div className="rounded-2xl border border-white/10 bg-surface p-10 text-gray-400">Loading news...</div>
        ) : posts.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-surface p-10 text-gray-400">
            No news posts have been published yet.
          </div>
        ) : (
          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            {posts.map((post, index) => (
              <motion.article
                key={post.id}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: index * 0.06 }}
                className="group overflow-hidden rounded-2xl border border-white/10 bg-surface"
              >
                <div className="aspect-[16/9] overflow-hidden border-b border-white/10 bg-black/30">
                  {post.cover_image_url ? (
                    <img src={post.cover_image_url} alt={post.title} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-[radial-gradient(circle_at_top,rgba(0,112,243,0.22),rgba(10,10,10,0.96)_72%)]">
                      <span className="font-unbounded text-xl font-black text-white/60">{(post.category || 'news').replace(/_/g, ' ')}</span>
                    </div>
                  )}
                </div>
                <div className="p-6">
                  <p className="text-[11px] uppercase tracking-[0.24em] text-[#66a8ff]">
                    {(post.category || 'news').replace(/_/g, ' ')}
                  </p>
                  <h2 className="mt-2 font-unbounded text-2xl text-white">{post.title}</h2>
                  <p className="mt-4 line-clamp-4 text-sm leading-6 text-gray-400">{post.summary}</p>
                  <div className="mt-5 flex items-center justify-between gap-3">
                    <span className="text-xs text-gray-500">
                      {post.published_at ? new Date(post.published_at).toLocaleDateString() : ''}
                    </span>
                    <Link to={`/news/${post.slug}`} className="inline-flex items-center gap-1 text-sm font-medium text-[#66a8ff] transition-colors hover:text-white">
                      Read article
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </div>
                </div>
              </motion.article>
            ))}
          </div>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
