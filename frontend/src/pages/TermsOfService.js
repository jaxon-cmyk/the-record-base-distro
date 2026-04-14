import { Link } from 'react-router-dom';
import { FileText } from 'lucide-react';
import { SiteFooter } from '../components/SiteFooter';
import { AnnouncementBanner } from '../components/AnnouncementBanner';
import { useDocumentMeta } from '../components/useDocumentMeta';

const sections = [
  {
    title: 'Using the service',
    body: 'You agree to provide accurate information, keep your account secure, and use the platform only for lawful purposes.',
  },
  {
    title: 'Content and rights',
    body: 'You represent that you have the rights needed to upload, distribute, or otherwise submit content through the service.',
  },
  {
    title: 'Account restrictions',
    body: 'We may suspend or terminate access for policy violations, fraud, abuse, or behavior that risks the service or other users.',
  },
  {
    title: 'Changes',
    body: 'We may update these terms from time to time. If we make material changes, we will provide notice where appropriate.',
  },
];

export default function TermsOfService() {
  useDocumentMeta({ title: 'Terms of Service | The Record Base', noindex: true });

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
              <FileText className="h-5 w-5 text-[#66a8ff]" />
            </div>
            <div>
              <p className="text-xs uppercase tracking-[0.24em] text-[#66a8ff]">Terms of Service</p>
              <h1 className="font-unbounded text-3xl text-white">Rules for using The Record Base</h1>
            </div>
          </div>

          <p className="mt-4 text-sm text-gray-500">Last updated: April 12, 2026</p>
          <p className="mt-6 text-lg leading-8 text-gray-300">
            These terms describe how The Record Base can be used and the responsibilities that apply when content is uploaded or distributed through the platform.
          </p>

          <div className="mt-8 space-y-5">
            {sections.map((section) => (
              <section key={section.title} className="rounded-2xl border border-white/10 bg-black/20 p-6">
                <h2 className="font-unbounded text-xl text-white">{section.title}</h2>
                <p className="mt-3 text-sm leading-7 text-gray-300">{section.body}</p>
              </section>
            ))}
            <section className="rounded-2xl border border-amber-500/20 bg-amber-500/10 p-6">
              <h2 className="font-unbounded text-xl text-white">Indemnification</h2>
              <p className="mt-3 text-sm leading-7 text-gray-200">
                <strong>Artists agree to indemnify and hold JW Systems LLC harmless from any legal claims or fees arising from the Artist&apos;s content (e.g., uncleared samples or copyright infringement).</strong>
              </p>
            </section>
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
