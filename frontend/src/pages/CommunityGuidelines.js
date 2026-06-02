import { ShieldCheck } from 'lucide-react';
import { LegalPage } from '../components/LegalPage';

const defaultPage = {
  slug: 'community',
  eyebrow: 'Community Guidelines',
  title: 'TRB Feed Community Guidelines',
  subtitle: null,
  last_updated: 'Last updated: June 2, 2026',
  intro: 'These guidelines explain what is and is not allowed in TRB Feed.',
  badge_text: null,
  callout_title: '13+ social access',
  callout_body: 'TRB Feed is for users 13 and older. Teen accounts use conservative defaults, no DMs, no targeted ads, and no public birthdate, email, guardian information, or location display.',
  callout_tone: 'info',
  sections: [
    {
      title: 'Allowed use',
      body: 'Artists, labels, and fans may share music updates, release links, comments, follows, and likes. Public posts and comments remain pending until approved by moderation.',
    },
    {
      title: 'Prohibited content',
      body: 'Do not post harassment, hate, threats, scams, spam, impersonation, illegal content, explicit sexual content, unsafe minor-directed behavior, artificial streaming promotion, or content that infringes another party\'s rights.',
    },
    {
      title: 'Reports and moderation',
      body: 'Users can report copyright, impersonation, harassment, illegal content, minor safety, spam or scam, sponsored-content, and other policy concerns. We may reject, hide, disable, lock comments, restore, escalate, restrict, or close reports with an audit note.',
    },
    {
      title: 'Appeals',
      body: 'Users may appeal rejected or hidden social content, verification decisions, and account restrictions. Appeal decisions may uphold, reverse, or close the original action.',
    },
  ],
};

export default function CommunityGuidelines() {
  return <LegalPage slug="community" defaultPage={defaultPage} metaTitle="Community Guidelines | The Record Base" icon={ShieldCheck} forceStatic />;
}
