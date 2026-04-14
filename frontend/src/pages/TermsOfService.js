import { Link } from 'react-router-dom';
import { FileText } from 'lucide-react';
import { SiteFooter } from '../components/SiteFooter';
import { AnnouncementBanner } from '../components/AnnouncementBanner';
import { useDocumentMeta } from '../components/useDocumentMeta';

const sections = [
  {
    title: 'Eligibility and Representation',
    body: 'You must be at least 18 years of age to enter into this Agreement. If you are between 13 and 17, your parent or legal guardian must agree to these terms on your behalf and supervise your account. Use by persons under 13 is strictly prohibited.',
  },
  {
    title: 'The Service and Recordings',
    body: 'You grant us a non-exclusive, sub-licensable, worldwide license to reproduce, distribute, and publicly perform your recordings and underlying musical compositions. JW Systems LLC does not take copyright ownership. You retain 100% of your master and publishing rights. You must provide accurate metadata, and we may format it to meet DSP specifications.',
  },
  {
    title: 'Tiers and Compensation',
    body: 'Artist ($0): 90% royalties. Partner (Apply): 95% royalties. Manager ($5): 90% royalties + multi-artist tools. Label ($10): 100% royalties + custom branding. We pay 100% of what we receive from stores, minus your plan split and third-party processing fees. No payments are released until a valid IRS Form W-9 (US) or W-8BEN (International) is uploaded and verified.',
  },
  {
    title: 'Warranties and Indemnification',
    body: 'You warrant that you own 100% of the rights to the material. You cannot upload remixes, samples, or covers unless you have written permission or have opted into a mechanical licensing service. You agree to indemnify and hold harmless JW Systems LLC and its officers from any claims, damages, or legal costs arising from your content.',
  },
  {
    title: 'Anti-Fraud and Bot Policy',
    body: 'We monitor all streams. If we or a DSP detect artificial streaming, we reserve the right to freeze all royalties, charge an administrative fee of $100 per takedown notice, and terminate your account without refund or payment.',
  },
  {
    title: 'Term and Termination',
    body: 'This Agreement is effective until terminated by either party. You may delete your music at any time; however, metadata may remain in store caches for a period after removal. Upon termination for breach, we will notify all stores to remove your catalog immediately.',
  },
  {
    title: 'Limitation of Liability',
    body: 'JW Systems LLC is not liable for any indirect, incidental, or punitive damages. Our total liability to you is limited to the amount paid by you to us in the 12 months prior to the claim.',
  },
];

export default function TermsOfService() {
  useDocumentMeta({ title: 'Master Agreement | The Record Base', noindex: true });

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
              <p className="text-xs uppercase tracking-[0.24em] text-[#66a8ff]">Master Agreement</p>
              <h1 className="font-unbounded text-3xl text-white">Master Digital Distribution and Terms of Service Agreement</h1>
            </div>
          </div>

          <p className="mt-4 text-sm text-gray-500">Version 3.0 - Effective April 13, 2026</p>
          <p className="mt-6 text-lg leading-8 text-gray-300">
            JW Systems LLC ("The Record Base") is the distributor and service provider for this platform.
          </p>

          <section className="mt-8 rounded-2xl border border-red-500/20 bg-red-500/10 p-6">
            <h2 className="font-unbounded text-xl text-white">Important Notice</h2>
            <p className="mt-3 text-sm leading-7 text-gray-200">
              PLEASE READ CAREFULLY. THIS AGREEMENT CONTAINS INDEMNIFICATION PROVISIONS AND LIMITATIONS OF LIABILITY.
            </p>
          </section>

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
