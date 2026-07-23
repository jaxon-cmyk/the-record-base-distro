import { FileWarning } from 'lucide-react';
import { LegalPage } from '../components/LegalPage';
import { SOCIAL_PRODUCT_NAME } from '../components/SocialBrand';

const defaultPage = {
  slug: 'dmca',
  eyebrow: 'DMCA Policy',
  title: 'Digital Millennium Copyright Act (DMCA) Policy',
  subtitle: null,
  last_updated: null,
  intro: 'The Record Base ("Company") respects the intellectual property rights of others and expects its users to do the same. In accordance with the Digital Millennium Copyright Act of 1998, the text of which may be found on the U.S. Copyright Office website, we will respond expeditiously to claims of copyright infringement.',
  badge_text: null,
  callout_title: null,
  callout_body: null,
  callout_tone: 'info',
  sections: [
    {
      title: '1. Designated Agent Information',
      body: 'Notifications of claimed infringement should be sent to our Designated Agent:\n\nName: Jaxon West\nCompany: JW Systems LLC\nRegistration Number: DMCA-1071467\nAddress: On file with our designated agent and not displayed yet.\nEmail: legal@therecordbase.com',
    },
    {
      title: '2. Filing a Takedown Notice',
      body: 'To be effective, a notification of claimed infringement must be a written communication provided to the Designated Agent that includes substantially the following:\n\n1. A physical or electronic signature of a person authorized to act on behalf of the owner of an exclusive right that is allegedly infringed.\n2. Identification of the copyrighted work claimed to have been infringed.\n3. Identification of the material that is claimed to be infringing and information reasonably sufficient to permit the service provider to locate the material (for example, the specific URL).\n4. Information reasonably sufficient to permit us to contact you, such as an address, telephone number, and email address.\n5. A statement that you have a good faith belief that use of the material in the manner complained of is not authorized by the copyright owner, its agent, or the law.\n6. A statement that the information in the notification is accurate, and under penalty of perjury, that you are authorized to act on behalf of the owner.',
    },
    {
      title: '3. Counter-Notification Procedures',
      body: 'If you believe that material you posted was removed by mistake or misidentification, you may file a counter-notification with our Designated Agent. It must include:\n\n1. Your physical or electronic signature.\n2. Identification of the material that has been removed and the location at which the material appeared before it was removed.\n3. A statement under penalty of perjury that you have a good faith belief that the material was removed or disabled as a result of mistake or misidentification.\n4. Your name, address, and telephone number, and a statement that you consent to the jurisdiction of the Federal District Court for the judicial district in which the address is located (or if you are outside the U.S., for any judicial district in which the service provider may be found).',
    },
    {
      title: '4. Repeat Infringer Policy',
      body: 'In accordance with the DMCA and other applicable law, The Record Base has adopted a policy of terminating, in appropriate circumstances and at our sole discretion, users who are deemed to be repeat infringers. We may also, at our sole discretion, limit access to the Service and/or terminate the accounts of any users who infringe any intellectual property rights of others, whether or not there is any repeat infringement.',
    },
    {
      title: `5. ${SOCIAL_PRODUCT_NAME} Copyright Notices`,
      body: `Copyright concerns involving ${SOCIAL_PRODUCT_NAME} posts, comments, or artist pages may be submitted from the feed report flow or through this DMCA policy. Admins can disable access to allegedly infringing social content while review, counter-notice, and repeat-infringer tracking continue.`,
    },
  ],
};

export default function DMCA() {
  return <LegalPage slug="dmca" defaultPage={defaultPage} metaTitle="DMCA Policy | The Record Base" icon={FileWarning} forceStatic />;
}
