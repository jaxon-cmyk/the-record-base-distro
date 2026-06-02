import { BadgeCheck } from 'lucide-react';
import { LegalPage } from '../components/LegalPage';

const defaultPage = {
  slug: 'verification-policy',
  eyebrow: 'Verification Policy',
  title: 'Blue Badge Verification Policy',
  subtitle: null,
  last_updated: 'Last updated: June 2, 2026',
  intro: 'A blue badge means The Record Base reviewed an account or artist identity. It is not an endorsement, ranking, copyright guarantee, or promise of special treatment.',
  badge_text: null,
  callout_title: null,
  callout_body: null,
  callout_tone: 'info',
  sections: [
    {
      title: 'Eligibility',
      body: 'Paid-plan users may apply for blue badge verification. Free-plan users are ineligible unless an admin explicitly enables verification eligibility for that account.',
    },
    {
      title: 'Review',
      body: 'Admins may approve, reject with a reason, revoke, or re-open applications. Rejected users may reapply after the cooldown unless reapplication is disabled.',
    },
    {
      title: 'Revocation',
      body: 'Verification may be revoked for impersonation, fraud, policy abuse, copyright or risk violations, plan changes, account changes, or other trust and safety reasons.',
    },
  ],
};

export default function VerificationPolicy() {
  return <LegalPage slug="verification-policy" defaultPage={defaultPage} metaTitle="Verification Policy | The Record Base" icon={BadgeCheck} forceStatic />;
}
