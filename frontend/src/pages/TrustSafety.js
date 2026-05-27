import { ShieldCheck } from 'lucide-react';
import { LegalPage } from '../components/LegalPage';

const defaultPage = {
  slug: 'trust',
  eyebrow: 'Trust Dashboard',
  title: 'JW Systems LLC',
  subtitle: null,
  last_updated: null,
  intro: 'Built to keep release data visible, secure, and easy to verify.',
  badge_text: 'Trust Dashboard',
  callout_title: null,
  callout_body: null,
  callout_tone: 'info',
  sections: [
    {
      title: 'Ownership',
      body: '100% Artist Ownership Guarantee. Your masters stay yours.',
    },
    {
      title: 'Security',
      body: 'We use Oracle Cloud enterprise security and are a fully compliant Section 512 entity.',
    },
    {
      title: 'Why artists trust the platform',
      body: 'Built to keep release data visible, secure, and easy to verify.',
    },
  ],
};

export default function TrustSafety() {
  return <LegalPage slug="trust" defaultPage={defaultPage} metaTitle="Trust & Safety | The Record Base" icon={ShieldCheck} forceStatic />;
}
