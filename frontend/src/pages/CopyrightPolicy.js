import { Scale } from 'lucide-react';
import { LegalPage } from '../components/LegalPage';

const defaultPage = {
  slug: 'copyright',
  eyebrow: 'Copyright Policy',
  title: 'How we handle copyright concerns',
  subtitle: null,
  last_updated: 'Last updated: July 23, 2026',
  intro: 'This copyright policy is a draft and should be reviewed by legal counsel before use.',
  badge_text: null,
  callout_title: null,
  callout_body: null,
  callout_tone: 'info',
  sections: [
    {
      title: 'Reporting infringement',
      body: 'If you believe content on the platform infringes your copyright, send us the relevant links, ownership details, and a clear description of the issue.',
    },
    {
      title: 'Review process',
      body: 'We review takedown requests and may contact the uploader for additional information before removing or restricting content. Social posts and comments can be reported from the timeline and routed to the Social admin panel. Automated keyword removal does not replace the formal DMCA review process.',
    },
    {
      title: 'False claims',
      body: 'Submitting inaccurate or fraudulent claims can lead to account action and may expose the claimant to legal consequences.',
    },
    {
      title: 'Repeat issues',
      body: 'Accounts involved in repeated infringement or abuse may be suspended or terminated to protect rights holders and the platform.',
    },
  ],
};

export default function CopyrightPolicy() {
  return <LegalPage slug="copyright" defaultPage={defaultPage} metaTitle="Copyright Policy | The Record Base" icon={Scale} forceStatic />;
}
