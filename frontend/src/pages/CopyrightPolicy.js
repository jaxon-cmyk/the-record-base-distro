import { Link } from 'react-router-dom';
import { Scale } from 'lucide-react';
import { SiteFooter } from '../components/SiteFooter';
import { AnnouncementBanner } from '../components/AnnouncementBanner';

const sections = [
  {
    title: 'Reporting infringement',
    body: 'If you believe content on the platform infringes your copyright, send us the relevant links, ownership details, and a clear description of the issue.',
  },
  {
    title: 'Review process',
    body: 'We review takedown requests and may contact the uploader for additional information before removing or restricting content.',
  },
  {
    title: 'False claims',
    body: 'Submitting inaccurate or fraudulent claims can lead to account action and may expose the claimant to legal consequences.',
  },
  {
    title: 'Repeat issues',
    body: 'Accounts involved in repeated infringement or abuse may be suspended or terminated to protect rights holders and the platform.',
  },
];

export default function CopyrightPolicy() {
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
              <Scale className="h-5 w-5 text-[#66a8ff]" />
            </div>
            <div>
              <p className="text-xs uppercase tracking-[0.24em] text-[#66a8ff]">Copyright Policy</p>
              <h1 className="font-unbounded text-3xl text-white">How we handle copyright concerns</h1>
            </div>
          </div>

          <p className="mt-4 text-sm text-gray-500">Last updated: April 12, 2026</p>
          <p className="mt-6 text-lg leading-8 text-gray-300">
            This copyright policy is a draft and should be reviewed by legal counsel before use.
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
