import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { SiteFooter } from '../components/SiteFooter';
import { AnnouncementBanner } from '../components/AnnouncementBanner';
import { useDocumentMeta } from '../components/useDocumentMeta';

const sections = [
  {
    title: 'Information we collect',
    body: 'We may collect account information, contact details, usage data, and content you submit to the platform so we can operate the service and support your account.',
  },
  {
    title: 'How we use information',
    body: 'We use data to provide the service, process releases and support requests, send notifications, improve the product, and maintain security and compliance.',
  },
  {
    title: 'Sharing',
    body: 'We do not sell personal information. We may share data with trusted service providers or when required to operate the platform, fulfill requests, or comply with law.',
  },
  {
    title: 'Your choices',
    body: 'You can update account details in your profile and contact us if you need help with privacy-related requests or account data questions.',
  },
];

export default function PrivacyPolicy() {
  useDocumentMeta({ title: 'Privacy Policy | The Record Base', noindex: true });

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
              <ShieldCheck className="h-5 w-5 text-[#66a8ff]" />
            </div>
            <div>
              <p className="text-xs uppercase tracking-[0.24em] text-[#66a8ff]">Privacy Policy</p>
              <h1 className="font-unbounded text-3xl text-white">How we handle your information</h1>
            </div>
          </div>

          <p className="mt-4 text-sm text-gray-500">Last updated: April 12, 2026</p>
          <p className="mt-6 text-lg leading-8 text-gray-300">
            This page is a draft privacy policy for The Record Base and should be reviewed by counsel before publication.
          </p>

          <div className="mt-8 space-y-5">
            {sections.map((section) => (
              <section key={section.title} className="rounded-2xl border border-white/10 bg-black/20 p-6">
                <h2 className="font-unbounded text-xl text-white">{section.title}</h2>
                <p className="mt-3 text-sm leading-7 text-gray-300">{section.body}</p>
              </section>
            ))}
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
