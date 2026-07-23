import { Megaphone } from 'lucide-react';
import { LegalPage } from '../components/LegalPage';
import { SOCIAL_PRODUCT_NAME } from '../components/SocialBrand';

const defaultPage = {
  slug: 'sponsored-content',
  eyebrow: 'Sponsored Content Policy',
  title: 'Sponsored Content and Endorsement Policy',
  subtitle: null,
  last_updated: 'Last updated: June 2, 2026',
  intro: `${SOCIAL_PRODUCT_NAME} does not run platform ads in v1. Users and artists may post sponsored content only when it is clearly disclosed.`,
  badge_text: null,
  callout_title: 'Disclose material connections',
  callout_body: 'If you were paid, sponsored, gifted, partnered, affiliated, or otherwise materially connected to a promotion, mark the post as sponsored and say so clearly in the post text.',
  callout_tone: 'warning',
  sections: [
    {
      title: 'Required label',
      body: 'Sponsored posts must use the Sponsored label and may include the sponsor name. The platform label does not replace the author\'s responsibility to make truthful, clear disclosures in the post body.',
    },
    {
      title: 'Moderation',
      body: 'Posts that appear promotional but are not marked sponsored may be rejected, hidden, or sent back for correction with a policy reason.',
    },
    {
      title: 'No deceptive claims',
      body: 'Sponsored content must be truthful, must not mislead users, and must not imply The Record Base endorsement or ranking.',
    },
  ],
};

export default function SponsoredContentPolicy() {
  return <LegalPage slug="sponsored-content" defaultPage={defaultPage} metaTitle="Sponsored Content Policy | The Record Base" icon={Megaphone} forceStatic />;
}
