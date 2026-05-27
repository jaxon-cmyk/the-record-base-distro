import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { publicAPI } from '../lib/api';
import { AnnouncementBanner } from './AnnouncementBanner';
import { SiteFooter } from './SiteFooter';
import { useDocumentMeta } from './useDocumentMeta';

const calloutStyles = {
  info: 'border-[#0070f3]/20 bg-[#0070f3]/10 text-gray-200',
  success: 'border-emerald-500/20 bg-emerald-500/10 text-emerald-100',
  warning: 'border-amber-500/20 bg-amber-500/10 text-amber-100',
  critical: 'border-red-500/25 bg-red-500/10 text-red-100',
};

export function LegalPage({
  slug,
  defaultPage,
  metaTitle,
  icon: Icon,
  forceStatic = false,
}) {
  const [page, setPage] = useState(defaultPage);
  const [loading, setLoading] = useState(!forceStatic);

  useDocumentMeta({ title: metaTitle });

  useEffect(() => {
    let active = true;

    const loadPage = async () => {
      if (forceStatic) {
        setPage(defaultPage);
        setLoading(false);
        return;
      }

      try {
        const { data } = await publicAPI.getLegalPage(slug);
        if (active && data) {
          setPage(data);
        }
      } catch (err) {
        console.error(`Failed to load legal page "${slug}":`, err);
        if (active) {
          setPage(defaultPage);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    loadPage();

    return () => {
      active = false;
    };
  }, [slug, defaultPage, forceStatic]);

  const content = page || defaultPage;
  const calloutTone = calloutStyles[content.callout_tone] || calloutStyles.info;

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white">
      <nav className="sticky top-0 z-50 border-b border-white/10 bg-[#0a0a0a]/95 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/" className="font-unbounded text-lg font-bold text-white">The Record Base</Link>
          <Link to="/contact" className="text-sm text-gray-400 transition-colors hover:text-white">Contact</Link>
        </div>
      </nav>

      <AnnouncementBanner />

      <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-white/10 bg-surface p-8 sm:p-10">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0070f3]/15">
              <Icon className="h-5 w-5 text-[#66a8ff]" />
            </div>
            <div className="min-w-0">
              <p className="text-xs uppercase tracking-[0.24em] text-[#66a8ff]">{content.eyebrow}</p>
              <h1 className="font-unbounded text-3xl text-white">{content.title}</h1>
              {content.subtitle && (
                <p className="mt-2 text-sm text-gray-400">{content.subtitle}</p>
              )}
              {content.badge_text && (
                <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-200">
                  {content.badge_text}
                </div>
              )}
            </div>
          </div>

          {content.last_updated && (
            <p className="mt-4 text-sm text-gray-500">{content.last_updated}</p>
          )}

          {content.intro && (
            <p className="mt-6 whitespace-pre-line text-lg leading-8 text-gray-300">{content.intro}</p>
          )}

          {content.callout_title && content.callout_body && (
            <section className={`mt-8 rounded-2xl border p-6 ${calloutTone}`}>
              <h2 className="font-unbounded text-xl text-white">{content.callout_title}</h2>
              <p className="mt-3 whitespace-pre-line text-sm leading-7 text-current">{content.callout_body}</p>
            </section>
          )}

          <div className="mt-8 space-y-5">
            {Array.isArray(content.sections) && content.sections.map((section) => (
              <section key={section.title} className="rounded-2xl border border-white/10 bg-black/20 p-6">
                <h2 className="font-unbounded text-xl text-white">{section.title}</h2>
                <p className="mt-3 whitespace-pre-line text-sm leading-7 text-gray-300">{section.body}</p>
              </section>
            ))}
          </div>

          {loading && (
            <div className="mt-8 flex items-center justify-end text-sm text-gray-500">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Refreshing content
            </div>
          )}
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
