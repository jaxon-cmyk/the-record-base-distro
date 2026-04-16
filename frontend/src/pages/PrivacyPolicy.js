import { ShieldCheck } from 'lucide-react';
import { LegalPage } from '../components/LegalPage';

const defaultPage = {
  slug: 'privacy',
  eyebrow: 'Privacy Policy',
  title: 'How we handle your information',
  subtitle: null,
  last_updated: 'Last updated: April 12, 2026',
  intro: 'This page is a draft privacy policy for The Record Base and should be reviewed by counsel before publication.',
  badge_text: null,
  callout_title: null,
  callout_body: null,
  callout_tone: 'info',
  sections: [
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
  ],
};

export default function PrivacyPolicy() {
  return <LegalPage slug="privacy" defaultPage={defaultPage} metaTitle="Privacy Policy | The Record Base" icon={ShieldCheck} />;
}
