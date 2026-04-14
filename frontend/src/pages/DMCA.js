import { Link } from 'react-router-dom';
import { FileWarning, Lock } from 'lucide-react';
import { SiteFooter } from '../components/SiteFooter';
import { AnnouncementBanner } from '../components/AnnouncementBanner';
import { useDocumentMeta } from '../components/useDocumentMeta';

export default function DMCA() {
  useDocumentMeta({ title: 'DMCA Policy | The Record Base', noindex: true });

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
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0070f3]/15">
              <FileWarning className="h-5 w-5 text-[#66a8ff]" />
            </div>
            <div>
              <p className="text-xs uppercase tracking-[0.24em] text-[#66a8ff]">DMCA Policy</p>
              <h1 className="font-unbounded text-3xl text-white">Copyright claims and designated agent</h1>
            </div>
          </div>

          <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-200">
            <Lock className="h-3.5 w-3.5" />
            Safe Harbor Notice
          </div>

          <p className="mt-6 text-lg leading-8 text-gray-300">
            JW Systems LLC is a registered Service Provider. Our Designated Agent for copyright claims is: Copyright Manager, JW Systems LLC, [INSERT ADDRESS], legal@therecordbase.com.
          </p>

          <section className="mt-8 rounded-2xl border border-white/10 bg-black/20 p-6">
            <h2 className="font-unbounded text-xl text-white">How to contact us</h2>
            <p className="mt-3 text-sm leading-7 text-gray-300">
              Send any copyright notices or takedown correspondence to the designated agent above so the request can be reviewed promptly.
            </p>
          </section>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
