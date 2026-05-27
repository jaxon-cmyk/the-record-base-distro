import { FileText } from 'lucide-react';
import { LegalPage } from '../components/LegalPage';

const streamingBotStrikeTermsBody = 'Streaming bots, paid artificial streaming services, farms, click manipulation, fake saves, fake playlist activity, or any other attempt to inflate activity are prohibited. The Record Base may investigate suspicious activity and log policy strikes in the Risk Queue. Strike 1 is a warning with no takedown fee. Strike 2 may result in a 3-day account ban; if paid streaming bot activity is confirmed, a $100 takedown fee may also be charged. Strike 3 and later strikes may result in a 7-day account ban; if paid streaming bot activity is confirmed, a $100 takedown fee may also be charged. We may freeze royalties, hold payouts, request evidence, remove affected releases, or take additional action if required by a DSP, payment provider, rights holder, or law.';
const copyrightedUploadTermsBody = 'Uploading copyrighted songs, recordings, beats, samples, vocals, stems, melodies, loops, artwork, or other materials that you do not own or have not properly licensed is prohibited, even if automated scanning does not detect the issue at upload. If we later determine that copyrighted material was uploaded without the required rights or license proof, we may log a policy strike, request documentation, leave the release in manual review, reject it, remove it, freeze related royalties, or apply account restrictions under the strike policy.';

const defaultPage = {
  slug: 'terms',
  eyebrow: 'Master Agreement',
  title: 'Master Digital Distribution and Terms of Service Agreement',
  subtitle: null,
  last_updated: 'Version 4.0 - Effective May 20, 2026',
  intro: 'JW Systems LLC ("The Record Base") is the distributor and service provider for this platform.',
  badge_text: null,
  callout_title: 'Important Notice',
  callout_body: 'PLEASE READ CAREFULLY. THIS AGREEMENT CONTAINS INDEMNIFICATION PROVISIONS AND LIMITATIONS OF LIABILITY.',
  callout_tone: 'critical',
  sections: [
    {
      title: 'Eligibility and Representation',
      body: 'You must be at least 18 years of age to enter into this Agreement. If you are between 13 and 17, your parent or legal guardian must agree to these terms on your behalf and supervise your account. Use by persons under 13 is strictly prohibited.',
    },
    {
      title: 'The Service and Recordings',
      body: 'You grant us a non-exclusive, sub-licensable, worldwide license to reproduce, distribute, and publicly perform your recordings and underlying musical compositions. JW Systems LLC does not take copyright ownership. You retain 100% of your master and publishing rights. You must provide accurate metadata, and we may format it to meet DSP specifications.',
    },
    {
      title: 'Tiers and Compensation',
      body: 'Artist ($0/year): 90% royalties, 1 artist, The Record Base label line, limited Spotify/Apple Music/YouTube delivery. Musician ($10.99/year): 100% royalties, 1 artist, The Record Base label line, all-store delivery. Musician Pro ($25.99/year): 100% royalties, 5 artists, custom label name, all-store delivery. Label ($30.99/year): 100% royalties, unlimited artists, custom label name, all-store delivery. API Portal ($30.99/month): 100% royalties, 5 artists, 1 primary label node, API keys and ingestion rails. Enterprise ($100/month): 100% royalties, unlimited artists, full white-label matrix, private portal, and dedicated queue. We pay 100% of what we receive from stores, minus your plan split and third-party processing fees. No payments are released until a valid IRS Form W-9 (US) or W-8BEN (International) is uploaded and verified.',
    },
    {
      title: 'Warranties and Indemnification',
      body: 'You warrant that you own 100% of the rights to the material. You cannot upload remixes, samples, or covers unless you have written permission or have opted into a mechanical licensing service. You agree to indemnify and hold harmless JW Systems LLC and its officers from any claims, damages, or legal costs arising from your content.',
    },
    {
      title: 'AI-Generated and AI-Assisted Music',
      body: 'You must disclose whether any submitted track was created, assisted, modified, or generated using artificial intelligence tools, including Suno, Udio, Boomy, AIVA, voice cloning tools, AI stem tools, AI lyric tools, or other generative audio platforms. You may only submit AI-generated or AI-assisted music if you have the full legal right to commercially use, distribute, monetize, and license the submitted work. For AI-generated music, the work must have been generated under a plan or license that allowed commercial use at the time the work was created. Commercial use rights from an AI platform do not guarantee copyright registration, publishing ownership, YouTube Content ID eligibility, or acceptance by distributors, DSPs, collection societies, or monetization platforms.',
    },
    {
      title: 'Content ID Eligibility',
      body: 'YouTube Content ID is not automatic. To submit a track for Content ID, you must own or control 100% of the required master recording rights and, where applicable, publishing/composition rights. You must not submit tracks containing uncleared samples, loops, beats, melodies, vocals, stems, public domain recordings, Creative Commons material, royalty-free material, leased beats, non-exclusive production elements, covers, remixes, mashups, sound-alike recordings, or AI-generated material without commercial rights. We may approve, reject, remove, suspend, or release claims for any track at our discretion or if required by YouTube, SourceAudio, a distributor, a rights holder, or any applicable platform.',
    },
    {
      title: 'Content ID Revenue Share',
      body: 'If your track is accepted for YouTube Content ID monetization, you will receive 70% of net Content ID earnings actually received by us for your submitted track, after platform fees, provider fees, processing fees, chargebacks, refunds, adjustments, taxes, third-party deductions, or other amounts withheld by YouTube, SourceAudio, payment processors, distributors, or collection partners. Payments are only made on revenue actually received and cleared by us. Content ID earnings may fluctuate and are not guaranteed.',
    },
    {
      title: 'Anti-Fraud and Bot Policy',
      body: streamingBotStrikeTermsBody,
    },
    {
      title: 'Copyrighted Uploads and License Proof',
      body: copyrightedUploadTermsBody,
    },
    {
      title: 'Term and Termination',
      body: 'This Agreement is effective until terminated by either party. You may delete your music at any time; however, metadata may remain in store caches for a period after removal. Upon termination for breach, we will notify all stores to remove your catalog immediately.',
    },
    {
      title: 'Limitation of Liability',
      body: 'JW Systems LLC is not liable for any indirect, incidental, or punitive damages. Our total liability to you is limited to the amount paid by you to us in the 12 months prior to the claim.',
    },
  ],
};

export default function TermsOfService() {
  return <LegalPage slug="terms" defaultPage={defaultPage} metaTitle="Master Agreement | The Record Base" icon={FileText} />;
}
