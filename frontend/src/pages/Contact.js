import { Link } from 'react-router-dom';
import { Mail, MessageSquare, ShieldCheck } from 'lucide-react';
import { Button } from '../components/ui/button';
import { SiteFooter } from '../components/SiteFooter';
import { AnnouncementBanner } from '../components/AnnouncementBanner';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { createBreadcrumbSchema } from '../lib/seo';
import { SUPPORT_CENTER_URL } from '../lib/support';

export default function Contact() {
  useDocumentMeta({
    title: 'Contact | The Record Base',
    description: 'Reach support, corporate, and enterprise teams at The Record Base through the right contact path.',
    canonicalPath: '/contact',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Contact', path: '/contact' },
    ]),
  });

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white">
      <nav className="sticky top-0 z-50 border-b border-white/10 bg-[#0a0a0a]/95 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/" className="font-unbounded text-lg font-bold text-white">
            The Record Base
          </Link>
          <Link to="/news" className="text-sm text-gray-400 transition-colors hover:text-white">
            News
          </Link>
        </div>
      </nav>

      <AnnouncementBanner />

      <main className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-white/10 bg-surface p-8 shadow-2xl shadow-black/20 sm:p-10">
          <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Contact</p>
          <h1 className="mt-3 font-unbounded text-4xl text-white">Reach the right team</h1>
          <p className="mt-4 max-w-3xl text-lg leading-8 text-gray-300">
            For support, partnership questions, or enterprise conversations, use the contact options below.
          </p>

          <div className="mt-10 grid gap-5 md:grid-cols-2">
            <div className="rounded-2xl border border-white/10 bg-black/20 p-6">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0070f3]/15">
                <MessageSquare className="h-5 w-5 text-[#66a8ff]" />
              </div>
              <h2 className="mt-4 font-unbounded text-xl text-white">Support Center</h2>
              <p className="mt-2 text-sm leading-6 text-gray-400">
                Best for account help, release questions, product support, and ticket tracking.
              </p>
              <a href={SUPPORT_CENTER_URL} className="mt-4 inline-flex text-sm font-medium text-white hover:text-[#66a8ff]">
                Open supports.therecordbase.com
              </a>
            </div>

            <div className="rounded-2xl border border-white/10 bg-black/20 p-6">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/15">
                <Mail className="h-5 w-5 text-emerald-300" />
              </div>
              <h2 className="mt-4 font-unbounded text-xl text-white">Corporate Inquiries</h2>
              <p className="mt-2 text-sm leading-6 text-gray-400">
                Best for business development, white-label setups, and company-wide questions.
              </p>
              <a href="mailto:corporate@therecordbase.com" className="mt-4 inline-flex text-sm font-medium text-white hover:text-[#66a8ff]">
                corporate@therecordbase.com
              </a>
              <div className="mt-5">
                <Link to="/pricing">
                  <Button className="bg-amber-500 text-black hover:bg-amber-400">
                    View Enterprise
                  </Button>
                </Link>
              </div>
            </div>
          </div>

          <div className="mt-8 rounded-2xl border border-white/10 bg-white/[0.03] p-6">
            <div className="flex items-center gap-3">
              <ShieldCheck className="h-5 w-5 text-[#66a8ff]" />
              <p className="font-medium text-white">Need immediate help?</p>
            </div>
            <p className="mt-2 text-sm leading-6 text-gray-400">
              Open the support center to submit a ticket for release-specific or account-specific issues.
            </p>
            <div className="mt-4">
              <a href={SUPPORT_CENTER_URL}>
                <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                  Open Support Center
                </Button>
              </a>
            </div>
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
