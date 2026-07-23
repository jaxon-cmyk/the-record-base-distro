import { BadgeCheck } from 'lucide-react';
import { LegalPage } from '../components/LegalPage';
import { SOCIAL_PRODUCT_NAME } from '../components/SocialBrand';

const defaultPage = {
  slug: 'verification-policy',
  eyebrow: 'Verification Policy',
  title: `${SOCIAL_PRODUCT_NAME} Verification and Badge Policy`,
  subtitle: null,
  last_updated: 'Last updated: July 23, 2026',
  intro: `A ${SOCIAL_PRODUCT_NAME} badge means The Record Base manually reviewed or directly designated the account category. A badge is not an endorsement, ranking, copyright guarantee, or promise of special treatment.`,
  badge_text: null,
  callout_title: null,
  callout_body: null,
  callout_tone: 'info',
  sections: [
    {
      title: 'Plans and badge eligibility',
      body: `${SOCIAL_PRODUCT_NAME} Basic is $1.49 monthly or $14.99 yearly and does not include a verification badge. ${SOCIAL_PRODUCT_NAME} Verified is $2.99 monthly or $29.99 yearly and permits an application for a blue artist or creator badge. ${SOCIAL_PRODUCT_NAME} Verified+ is $5.99 monthly or $59.99 yearly and permits an application for a blue individual badge or, for an eligible label, company, or organization, a gold organization badge. Prices are United States list prices and may exclude applicable taxes or payment fees.`,
    },
    {
      title: 'Payment authorization and manual review',
      body: 'Paying or adding a payment method never guarantees approval. Badge applicants add a payment method and enter a manual review queue before a verification subscription is charged or activated. The badge does not appear while an application is pending. If an application is rejected, its verification subscription is not activated or charged. If an approved payment cannot be activated, the badge remains unavailable until activation succeeds.',
    },
    {
      title: 'Evidence and identity review',
      body: `The Record Base does not require government ID for ${SOCIAL_PRODUCT_NAME} verification. Reviewers may consider an official website, a controlled social profile, TRB catalog or roster ownership, existing TRB account history, supporting articles or industry profiles, and the applicant’s written explanation. We may request clarification when the supplied evidence does not establish control of the account or the claimed identity.`,
    },
    {
      title: 'Badge meanings',
      body: 'Blue identifies a verified artist, creator, journalist, or other individual. Gold identifies a label, company, organization, or brand and is available to applicants only through Verified+. Gray identifies an Official Record Base account or authorized representative. Gray badges are not sold or publicly requestable. The platform owner may directly assign, change, or remove any badge for any account as an audited administrative override.',
    },
    {
      title: 'Cancellation',
      body: 'When a paid verification subscription is canceled normally, its paid badge remains through the end of the current paid billing period and is then removed. A badge may be removed sooner for fraud, impersonation, account compromise, policy violations, payment reversal, or another safety or legal reason.',
    },
    {
      title: 'Revocation',
      body: 'The Record Base may approve, reject with a reason, revoke, or re-open applications. Verification may be returned to review or revoked for impersonation, fraud, policy abuse, copyright or risk violations, material name or ownership changes, loss of subscription eligibility, or other trust and safety reasons. Rejected users may reapply after the stated cooldown unless reapplication is disabled.',
    },
  ],
};

export default function VerificationPolicy() {
  return <LegalPage slug="verification-policy" defaultPage={defaultPage} metaTitle={`${SOCIAL_PRODUCT_NAME} Verification Policy | The Record Base`} icon={BadgeCheck} forceStatic />;
}
