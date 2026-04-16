import { FileWarning } from 'lucide-react';
import { LegalPage } from '../components/LegalPage';

const defaultPage = {
  slug: 'dmca',
  eyebrow: 'DMCA Policy',
  title: 'Copyright claims and designated agent',
  subtitle: null,
  last_updated: null,
  intro: 'JW Systems LLC is a registered Service Provider. Our Designated Agent for copyright claims is: Copyright Manager, JW Systems LLC, legal@therecordbase.com.',
  badge_text: 'Safe Harbor Notice',
  callout_title: null,
  callout_body: null,
  callout_tone: 'success',
  sections: [
    {
      title: 'How to contact us',
      body: 'Send any copyright notices or takedown correspondence to the designated agent above so the request can be reviewed promptly.',
    },
  ],
};

export default function DMCA() {
  return <LegalPage slug="dmca" defaultPage={defaultPage} metaTitle="DMCA Policy | The Record Base" icon={FileWarning} />;
}
