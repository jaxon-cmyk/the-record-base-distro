import { ShieldCheck } from 'lucide-react';
import { LegalPage } from '../components/LegalPage';
import { SOCIAL_PRODUCT_NAME } from '../components/SocialBrand';

const defaultPage = {
  slug: 'community',
  eyebrow: 'Community Guidelines',
  title: `${SOCIAL_PRODUCT_NAME} Community Guidelines`,
  subtitle: null,
  last_updated: 'Last updated: July 23, 2026',
  intro: `These guidelines explain what is and is not allowed on ${SOCIAL_PRODUCT_NAME}.`,
  badge_text: null,
  callout_title: '13+ social access',
  callout_body: `${SOCIAL_PRODUCT_NAME} is for users 13 and older. Teen accounts use conservative defaults, no DMs, no targeted ads, and no public birthdate, email, guardian information, or location display.`,
  callout_tone: 'info',
  sections: [
    {
      title: 'Allowed use',
      body: 'Artists, labels, and fans may share music updates, release links, comments, follows, and likes. Posts and comments normally publish immediately. Automated keyword rules can remove prohibited content as it is submitted, and the moderation team can review or remove live content later.',
    },
    {
      title: 'Prohibited content',
      body: 'Do not post harassment, hate, threats, scams, spam, impersonation, illegal content, explicit sexual content, unsafe minor-directed behavior, artificial streaming promotion, or content that infringes another party\'s rights.',
    },
    {
      title: 'Reports and moderation',
      body: 'Users can report copyright, impersonation, harassment, illegal content, minor safety, spam or scam, sponsored-content, and other policy concerns. Automated matches and staff actions are logged. We may remove, hide, disable, lock comments, restore, escalate, restrict, or close reports with an audit note.',
    },
    {
      title: 'Appeals',
      body: 'Users may appeal automatically removed, rejected, or hidden social content, verification decisions, and account restrictions. Appeal decisions may uphold, reverse, or close the original action.',
    },
  ],
};

export default function CommunityGuidelines() {
  return <LegalPage slug="community" defaultPage={defaultPage} metaTitle="Community Guidelines | The Record Base" icon={ShieldCheck} forceStatic />;
}
