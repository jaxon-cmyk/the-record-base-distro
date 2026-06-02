import { FileText } from 'lucide-react';
import { LegalPage } from '../components/LegalPage';
import { PLAN_CATALOG } from '../lib/entitlements';

const streamingBotStrikeTermsBody = 'Streaming bots, paid artificial streaming services, farms, click manipulation, fake saves, fake playlist activity, or any other attempt to inflate activity are prohibited. The Record Base may investigate suspicious activity and log policy strikes in the Risk Queue. Strike 1 is a warning with no takedown fee. Strike 2 may result in a 3-day account ban; if paid streaming bot activity is confirmed, a $100 takedown fee may also be charged. Strike 3 and later strikes may result in a 7-day account ban; if paid streaming bot activity is confirmed, a $100 takedown fee may also be charged. We may freeze royalties, hold payouts, request evidence, remove affected releases, or take additional action if required by a DSP, payment provider, rights holder, or law.';
const copyrightedUploadTermsBody = 'Uploading copyrighted songs, recordings, beats, samples, vocals, stems, melodies, loops, artwork, or other materials that you do not own or have not properly licensed is prohibited, even if automated scanning does not detect the issue at upload. If we later determine that copyrighted material was uploaded without the required rights or license proof, we may log a policy strike, request documentation, leave the release in manual review, reject it, remove it, freeze related royalties, or apply account restrictions under the strike policy.';
const planTermsBody = [
  `${PLAN_CATALOG.artist.label} (${PLAN_CATALOG.artist.price}): 90% royalties, 1 artist, The Record Base label line, limited Spotify, Apple Music, and YouTube delivery.`,
  `${PLAN_CATALOG.musician.label} (${PLAN_CATALOG.musician.price}): 100% royalties, 1 artist, The Record Base label line, all-store delivery.`,
  `${PLAN_CATALOG.musician_pro.label} (${PLAN_CATALOG.musician_pro.price}): 100% royalties, 5 artists, custom label name, all-store delivery.`,
  `${PLAN_CATALOG.label.label} (${PLAN_CATALOG.label.price}): 100% royalties, unlimited artists, custom label name, all-store delivery.`,
  `${PLAN_CATALOG.api_portal.label} (${PLAN_CATALOG.api_portal.price}): 100% royalties, 5 artists, 1 primary label node, API keys, and ingestion rails.`,
  `${PLAN_CATALOG.enterprise.label} (${PLAN_CATALOG.enterprise.price}): 100% royalties, unlimited artists, full white-label matrix, private portal, dedicated queue, and 10 included seats. Additional Enterprise seats may be billed at $2/month per seat unless a separate written order says otherwise.`,
].join('\n');

const defaultPage = {
  slug: 'terms',
  eyebrow: 'Master Agreement',
  title: 'Master Digital Distribution and Terms of Service Agreement',
  subtitle: null,
  last_updated: 'Version 5.0 - Effective May 27, 2026',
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
      body: `${planTermsBody}\n\nPlan prices are the public United States list prices shown on the Pricing page and may exclude taxes, payment processor fees, chargebacks, refunds, currency conversion costs, and store or platform deductions. We pay the royalty share described for your active plan from amounts actually received and cleared from stores, minus third-party processing fees and any deductions required by law, payment processors, DSPs, or rights holders. No payments are released until a valid IRS Form W-9 (US) or W-8BEN (International) is uploaded and verified.`,
    },
    {
      title: 'Subscriptions, Checkout, and Plan Changes',
      body: 'Musician, Musician Pro, Label, and API Portal are self-serve Stripe subscriptions from the Pricing page. Enterprise requires approval before checkout. Paid subscriptions renew on the billing interval shown for the active plan unless canceled or changed according to the billing tools available in your account. Downgrades may require support assistance when a lower plan would conflict with roster size, branding, API access, or Enterprise portal features. Grandfathered plans such as Partner, Artist+, or Growth are legacy access types and are not available for new public checkout unless we separately approve them in writing.',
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
      title: 'TRB Feed, Comments, and Community Rules',
      body: 'TRB Feed is a music-focused social feature for artist updates, release posts, fan comments, follows, and likes. Public posts and comments may require moderation approval before publication. You may not post harassment, hate, threats, explicit sexual content, illegal content, scams, spam, impersonation, artificial streaming promotion, unsafe minor-directed behavior, or content that infringes another party\'s rights. We may reject, hide, remove, lock comments, restrict accounts, or escalate accounts to the Risk Queue or ban flow when content violates these rules.',
    },
    {
      title: 'Paid or Sponsored Posts',
      body: 'If a post includes a paid endorsement, sponsored placement, brand partnership, affiliate promotion, gifted product, or other material connection, you must mark it as sponsored and include a clear disclosure in the post. Platform labels do not replace your responsibility to make truthful and clear disclosures.',
    },
    {
      title: 'Blue Badge Verification',
      body: 'A blue badge means The Record Base has reviewed and verified the account or artist identity according to our internal process. It is not an endorsement, ranking, rights guarantee, copyright guarantee, or promise of platform treatment. Verification is generally available to paid plans, and free-plan accounts may apply only if an admin enables eligibility. We may approve, reject, revoke, or re-open verification at any time for impersonation, fraud, policy abuse, copyright or risk violations, account changes, or plan changes.',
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
  return <LegalPage slug="terms" defaultPage={defaultPage} metaTitle="Master Agreement | The Record Base" icon={FileText} forceStatic />;
}
