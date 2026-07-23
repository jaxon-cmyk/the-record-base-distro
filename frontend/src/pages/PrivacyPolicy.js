import { ShieldCheck } from 'lucide-react';
import { LegalPage } from '../components/LegalPage';
import { SOCIAL_PRODUCT_NAME } from '../components/SocialBrand';

const complianceUseBody = 'We may process release metadata, audio fingerprints, artwork, uploaded license documents, account history, fraud signals, streaming activity signals, risk queue notes, policy strikes, ban records, support messages, and payment or fee records to operate the service, investigate rights or fraud issues, enforce our Terms, comply with DSP or legal obligations, and notify you when our policies or your account status changes.';

const defaultPage = {
  slug: 'privacy',
  eyebrow: 'Privacy Policy',
  title: 'How we handle your information',
  subtitle: null,
  last_updated: 'Last updated: July 23, 2026',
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
      title: 'Compliance, fraud, and rights enforcement',
      body: complianceUseBody,
    },
    {
      title: `${SOCIAL_PRODUCT_NAME} feed and verification data`,
      body: `If you use ${SOCIAL_PRODUCT_NAME}, we process posts, comments, likes, follows, reports, appeals, DMCA notices, automated keyword matches, moderation decisions, verification applications, badge and subscription status, sponsor disclosures, and related audit notes to run social features, protect users, and enforce platform policies. Posts and comments normally become public immediately. Content matched by an automated rule is kept private as a moderation record so it can be audited and appealed.`,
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
  return <LegalPage slug="privacy" defaultPage={defaultPage} metaTitle="Privacy Policy | The Record Base" icon={ShieldCheck} forceStatic />;
}
