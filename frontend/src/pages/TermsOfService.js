import { FileText } from 'lucide-react';
import { LegalPage } from '../components/LegalPage';

const defaultPage = {
  slug: 'terms',
  eyebrow: 'Master Agreement',
  title: 'Master Digital Distribution and Terms of Service Agreement',
  subtitle: null,
  last_updated: 'Version 3.0 - Effective April 13, 2026',
  intro: 'JW Systems LLC ("The Record Base") is the distributor and service provider for this platform.',
  badge_text: null,
  callout_title: 'Important Notice',
  callout_body: 'PLEASE READ CAREFULLY. THIS AGREEMENT CONTAINS INDEMNIFICATION PROVISIONS AND LIMITATIONS OF LIABILITY.',
  callout_tone: 'critical',
  sections: [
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
      body: 'Artist ($0): 90% royalties. Partner (Apply): 95% royalties. Artist+ ($5): 90% royalties + light convenience tools. Growth ($7): more analytics and release control. Label ($10): 100% royalties + custom branding. We pay 100% of what we receive from stores, minus your plan split and third-party processing fees. No payments are released until a valid IRS Form W-9 (US) or W-8BEN (International) is uploaded and verified.',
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
  ],
};

export default function TermsOfService() {
  return <LegalPage slug="terms" defaultPage={defaultPage} metaTitle="Master Agreement | The Record Base" icon={FileText} />;
}
