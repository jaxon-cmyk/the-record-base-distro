import { Link } from 'react-router-dom';
import { Lock, ShieldCheck, Sparkles } from 'lucide-react';
import { SiteFooter } from '../components/SiteFooter';
import { AnnouncementBanner } from '../components/AnnouncementBanner';
import { useDocumentMeta } from '../components/useDocumentMeta';

export default function TrustSafety() {
  useDocumentMeta({ title: 'Trust & Safety | The Record Base', noindex: true });

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white">
      <nav className="sticky top-0 z-50 border-b border-white/10 bg-[#0a0a0a]/95 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/" className="font-unbounded text-lg font-bold text-white">The Record Base</Link>
          <Link to="/contact" className="text-sm text-gray-400 transition-colors hover:text-white">Contact</Link>
        </div>
      </nav>

      <AnnouncementBanner />

      <main className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="overflow-hidden rounded-3xl border border-white/10 bg-surface">
          <div className="border-b border-white/10 bg-gradient-to-r from-[#0070f3]/20 via-transparent to-emerald-500/10 px-8 py-10 sm:px-10">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10">
                <ShieldCheck className="h-6 w-6 text-[#66a8ff]" />
              </div>
              <div>
                <p className="text-xs uppercase tracking-[0.24em] text-[#66a8ff]">Trust Dashboard</p>
                <h1 className="font-unbounded text-3xl text-white">
                  <span className="inline-flex items-center gap-2">
                    <Lock className="h-6 w-6 text-emerald-300" />
                    JW Systems LLC
                  </span>
                </h1>
              </div>
            </div>
          </div>

          <div className="grid gap-4 px-8 py-8 sm:grid-cols-2 sm:px-10">
            <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/10 p-6">
              <p className="text-xs uppercase tracking-[0.24em] text-emerald-200">Ownership</p>
              <p className="mt-3 text-lg leading-8 text-white">
                100% Artist Ownership Guarantee. Your masters stay yours.
              </p>
            </div>
            <div className="rounded-2xl border border-[#0070f3]/20 bg-[#0070f3]/10 p-6">
              <p className="text-xs uppercase tracking-[0.24em] text-[#66a8ff]">Security</p>
              <p className="mt-3 text-lg leading-8 text-white">
                We use Oracle Cloud enterprise security and are a fully compliant Section 512 entity.
              </p>
            </div>
          </div>

          <div className="px-8 pb-8 sm:px-10">
            <section className="rounded-2xl border border-white/10 bg-black/20 p-6">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10">
                  <Sparkles className="h-5 w-5 text-white" />
                </div>
                <div>
                  <h2 className="font-unbounded text-xl text-white">Why artists trust the platform</h2>
                  <p className="mt-1 text-sm text-gray-400">Built to keep release data visible, secure, and easy to verify.</p>
                </div>
              </div>
            </section>
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
