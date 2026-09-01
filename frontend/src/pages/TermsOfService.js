import { FileText } from 'lucide-react';
import { LegalPage } from '../components/LegalPage';
import { SOCIAL_PRODUCT_NAME } from '../components/SocialBrand';
import { PLAN_CATALOG } from '../lib/entitlements';

const streamingBotStrikeTermsBody = 'Streaming bots, paid artificial streaming services, farms, click manipulation, fake saves, fake playlist activity, or any other attempt to inflate activity are prohibited. The Record Base may investigate suspicious activity and log policy strikes in the Risk Queue. We may freeze royalties, hold payouts, request evidence, remove affected releases, or take additional action if required by a DSP, payment provider, rights holder, or law.';
const copyrightedUploadTermsBody = 'Uploading copyrighted songs, recordings, beats, samples, vocals, stems, melodies, loops, artwork, or other materials that you do not own or have not properly licensed is prohibited, even if automated scanning does not detect the issue at upload. If we later determine that copyrighted material was uploaded without the required rights or license proof, we may log a policy strike, request documentation, leave the release in manual review, reject it, remove it, freeze related royalties, or apply account restrictions under the strike policy.';
const takedownFeeTermsBody = 'If TRB determines that a release contains unauthorized copyrighted material, including recordings, compositions, samples, beats, loops, vocals, artwork, or other third-party content, or that a release or account is associated with streaming bots, artificial streams, paid playlist manipulation, fake engagement, or other fraudulent activity, TRB may remove the release or request its removal from any DSP or platform. After discovering the violation, TRB may charge a takedown, rights-enforcement, or fraud-related fee at any time during the following three (3) months. The first confirmed violation is subject to a $50 fee. Each subsequent confirmed violation is subject to a $100 fee. These fees may be charged to your payment method, deducted from royalties or other amounts owed to you, or added to your account balance. TRB may also recover documented third-party charges and reasonable administrative, investigation, provider, payment-processing, and enforcement costs associated with the violation. A violation may be identified through automated detection, a rights-holder complaint, a DSP notice, manual review, account investigation, or another reliable source. TRB may additionally freeze or reverse royalties, reject releases, remove Content ID claims, suspend or terminate accounts, restrict future uploads, and pursue other remedies permitted by this Agreement or applicable law. Payment of a fee does not establish or resolve copyright ownership and does not relieve you of responsibility for obtaining all required rights and licenses.';
const planTermsBody = [
  `${PLAN_CATALOG.artist.label} (${PLAN_CATALOG.artist.price}): 90% royalties, 1 artist, The Record Base label line, limited TikTok, Instagram, Facebook, and YouTube/YouTube Music delivery.`,
  `${PLAN_CATALOG.musician.label} (${PLAN_CATALOG.musician.price}): 100% royalties, 1 artist, The Record Base label line, all-store delivery.`,
  `${PLAN_CATALOG.trb_select.label} (${PLAN_CATALOG.trb_select.price}): selective Core, Grow, and Select partnership levels with 100% royalties, unlimited artists, artist/label release identity, all-store delivery, priority options, and roster support. TRB Select is not an automatic record-label signing.`,
  `${PLAN_CATALOG.musician_pro.label} (${PLAN_CATALOG.musician_pro.price}): 100% royalties, 5 artists, custom label name, all-store delivery.`,
  `${PLAN_CATALOG.label.label} (${PLAN_CATALOG.label.price}): 100% royalties, unlimited artists, custom label name, all-store delivery.`,
  `${PLAN_CATALOG.api_portal.label} (${PLAN_CATALOG.api_portal.price}): 100% royalties, 5 artists, 1 primary label node, API keys, and ingestion rails.`,
  `${PLAN_CATALOG.enterprise.label} (${PLAN_CATALOG.enterprise.price}): 100% royalties, unlimited artists, full white-label matrix, private portal, dedicated queue, and 10 included seats. Additional Enterprise seats may be billed at $2/month per seat unless a separate written order says otherwise.`,
  `${PLAN_CATALOG.partner.label} (${PLAN_CATALOG.partner.price}): 95% royalties, 1 artist, priority review, and all-store delivery for artists signed to our distribution service.`,
].join('\n');

const defaultPage = {
  slug: 'terms',
  eyebrow: 'Master Agreement',
  title: 'Master Digital Distribution and Terms of Service Agreement',
  subtitle: null,
  last_updated: 'Version 8.1 - Effective August 31, 2026',
  intro: `JW Systems LLC ("The Record Base," "TRB," "we," "us," or "our") is the distributor, technology platform, and service provider for The Record Base. This Agreement governs your use of the platform, your account, your releases, your uploaded content, your royalty participation, your use of ${SOCIAL_PRODUCT_NAME}, and any distribution, Content ID, API, video, artist, label, or enterprise tools made available through the Service.`,
  badge_text: null,
  callout_title: 'Important Notice',
  callout_body: 'PLEASE READ CAREFULLY. THIS AGREEMENT CONTAINS RIGHTS GRANTS, PAYMENT TERMS, INDEMNIFICATION OBLIGATIONS, ACCOUNT RESTRICTIONS, AND LIMITATIONS OF LIABILITY. BY CREATING AN ACCOUNT, UPLOADING CONTENT, ACCEPTING THIS AGREEMENT, OR USING THE SERVICE, YOU AGREE TO BE BOUND BY THESE TERMS.',
  callout_tone: 'critical',
  sections: [
    {
      title: 'Eligibility and Representation',
      body: 'You must be at least 18 years old to enter into this Agreement. If you are between 13 and 17, your parent or legal guardian must accept this Agreement on your behalf, supervise your account, and be responsible for your use of the Service. Users under 13 may not use the Service. If you use the Service for a band, label, company, partnership, estate, collective, manager, or other entity, you represent that you have authority to bind that party and all relevant members, owners, artists, contributors, and rights holders.',
    },
    {
      title: 'Definitions',
      body: '"Recordings" means all audio, video, music videos, sound recordings, stems, files, artwork, metadata, titles, lyrics, credits, names, likenesses, release information, label information, contributor information, and other materials you submit. "Compositions" means the musical compositions, lyrics, and underlying publishing rights embodied in Recordings. "DSPs" means digital stores, streaming services, social platforms, UGC services, rights-management platforms, video services, and delivery partners. "Net Receipts" means amounts actually received and cleared by TRB from DSPs, partners, payment processors, or collection partners after deductions, adjustments, refunds, chargebacks, taxes, platform fees, provider fees, currency conversion, and third-party claims.',
    },
    {
      title: 'The Service and Your Rights',
      body: `TRB provides music distribution, release management, royalty tools, artist and label workflows, API/developer tools, Content ID-related workflows, ${SOCIAL_PRODUCT_NAME} community features, verification tools, smart links, and related services. JW Systems LLC does not take copyright ownership of your masters or publishing rights. You keep ownership of rights you already own, subject to the limited licenses and permissions needed for TRB to operate the Service.`,
    },
    {
      title: 'Distribution License',
      body: 'You grant TRB a non-exclusive, worldwide, sublicensable, transferable license during the term to reproduce, encode, format, host, transmit, distribute, publicly perform, publicly display, make available, monetize, create previews, deliver, edit for technical formatting, use metadata, generate identifiers, create fingerprints/reference files, and otherwise use your Recordings, Compositions, artwork, metadata, names, likenesses, label names, and related materials as needed to provide the Service, deliver releases to DSPs, collect revenue, process takedowns, administer claims, prevent fraud, and promote or display releases within TRB-controlled surfaces.',
    },
    {
      title: 'DSP and Store Discretion',
      body: 'DSPs may reject, delay, remove, hide, modify, classify, demonetize, territorial-limit, price, bundle, editorially exclude, or otherwise control releases according to their own policies. TRB does not guarantee DSP acceptance, release timing, playlisting, search placement, artist profile mapping, monetization, lyrics display, credits display, analytics availability, or continued store availability.',
    },
    {
      title: 'Delivery Targets by Plan',
      body: `${planTermsBody}\n\nNew Artist plan releases are limited to TikTok, Instagram, Facebook, and YouTube/YouTube Music delivery. Existing releases may retain their original destinations. Musician, TRB Select program levels, Musician Pro, Label, API Portal, Enterprise, and Partner releases are eligible for all-store delivery, subject to store rules, content review, plan limits, partner availability, release type, territory, and rights restrictions.`,
    },
    {
      title: 'Store Selection',
      body: 'Paid plans may request all-store delivery or manually select supported stores during upload. Store selections are requests, not guarantees. TRB may adjust delivery targets when required by DSP policy, rights restrictions, release type, territory, technical limitations, fraud review, legal risk, or partner availability. New free Artist releases remain limited to TikTok, Instagram, Facebook, and YouTube/YouTube Music unless the account upgrades or TRB approves an exception. Existing releases may retain their original destinations.',
    },
    {
      title: 'Subscriptions, Checkout, and Plan Changes',
      body: 'Musician, Musician Pro, Label, and API Portal are self-serve Stripe subscriptions from the Pricing page. TRB Select is a selective partnership program with Core, Grow, and Select levels and does not start Stripe checkout. TRB Music Group is the separate record-label division for artists who receive an actual label agreement. Enterprise requires approval before checkout. Paid subscriptions renew on the billing interval shown for the active plan unless canceled or changed according to the billing tools available in your account. Downgrades may require support assistance when a lower plan would conflict with roster size, branding, API access, delivery access, or Enterprise portal features. Grandfathered plans such as Partner, Artist+, or Growth are legacy access types and are not available for new public checkout unless we separately approve them in writing.',
    },
    {
      title: 'Royalties, Statements, and Payment Timing',
      body: 'TRB pays the royalty share for your active plan from Net Receipts actually received and cleared. No payment is owed until DSPs or partners report and pay TRB. Statements, analytics, and balances may be delayed, estimated, corrected, reversed, or adjusted. Plan prices are the public United States list prices shown on the Pricing page and may exclude taxes, payment processor fees, chargebacks, refunds, currency conversion costs, and store or platform deductions. No payouts are released until valid tax documentation and payment details are provided.',
    },
    {
      title: 'Holds, Setoff, Chargebacks, and Forfeiture',
      body: 'TRB may hold, offset, reverse, deduct, or freeze royalties for fraud, artificial streaming, copyright claims, ownership disputes, chargebacks, refunds, taxes, unpaid fees, negative balances, DSP clawbacks, advances, takedown costs, payment processor issues, legal demands, or breach of this Agreement. Revenue connected to fraud, infringement, fake activity, or policy abuse may be forfeited.',
    },
    {
      title: 'Warranties and Rights Clearance',
      body: 'You represent that you own or control all rights needed for every Recording, Composition, artwork file, beat, loop, sample, melody, vocal, stem, video, name, likeness, lyric, credit, AI-generated element, and metadata item you submit. You may not upload remixes, samples, covers, leased beats, non-exclusive material, or third-party content unless you have the required written rights or have opted into an applicable licensing workflow.',
    },
    {
      title: 'Covers, Samples, and Mechanical Licensing',
      body: 'Cover song licensing, sample clearance, publishing splits, sync rights, lyric rights, and third-party permissions are your responsibility unless TRB expressly provides a paid workflow for that specific right. A mechanical license does not clear samples, remixes, videos, artwork, trademarks, publicity rights, Content ID eligibility, or sync usage.',
    },
    {
      title: 'AI-Generated and AI-Assisted Music',
      body: 'You must disclose whether any submitted material was created, assisted, modified, or generated using artificial intelligence. TRB does not accept releases containing AI-generated or AI-assisted music, audio, vocals, lyrics, artwork, video, or other release material from any AI tool, including Suno, Udio, Boomy, AIVA, voice cloning tools, AI stem tools, AI lyric tools, or other generative platforms. Google Flow is the sole exception, and only material actually created through Google Flow may be submitted under this exception. Any permitted Google Flow material must still comply with all rights, disclosure, store, and TRB policy requirements. Commercial-use rights from an AI platform do not guarantee copyright registration, publishing ownership, YouTube Content ID eligibility, collection society acceptance, DSP acceptance, or protection from third-party claims.',
    },
    {
      title: 'Content ID, Fingerprinting, and Rights Management',
      body: 'YouTube Content ID and other fingerprinting tools are not automatic. To submit a track for Content ID, you must own or control 100% of the required master recording rights and, where applicable, publishing/composition rights. You must not submit tracks containing uncleared samples, loops, beats, melodies, vocals, stems, public domain recordings, Creative Commons material, royalty-free material, leased beats, non-exclusive production elements, covers, remixes, mashups, sound-alike recordings, or AI-generated material without commercial rights. TRB may approve, reject, suspend, release, or remove claims. You authorize TRB and its partners to create and store fingerprints, reference files, metadata, and claim records for rights management, fraud prevention, disputes, and monetization. Fingerprints or records may remain after takedown where needed for legal, fraud, accounting, dispute, or platform-compliance reasons.',
    },
    {
      title: 'Content ID Revenue Share',
      body: 'If your track is accepted for YouTube Content ID monetization, you will receive 70% of net Content ID earnings actually received by us for your submitted track, after platform fees, provider fees, processing fees, chargebacks, refunds, adjustments, taxes, third-party deductions, or other amounts withheld by YouTube, SourceAudio, payment processors, distributors, or collection partners. Payments are only made on revenue actually received and cleared by us. Content ID earnings may fluctuate, reverse, or be delayed and are not guaranteed.',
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
      title: 'Takedown, Copyright, and Artificial Streaming Fees',
      body: takedownFeeTermsBody,
    },
    {
      title: 'Account Security and User Responsibility',
      body: 'You are responsible for activity through your account, including uploads, metadata, collaborators, store selections, payouts, API keys, team permissions, takedown requests, comments, posts, and billing actions. You must keep login credentials, API keys, tax information, and payment information accurate and secure. We may treat actions taken through your authenticated account as authorized unless we determine otherwise.',
    },
    {
      title: `${SOCIAL_PRODUCT_NAME}, Comments, and Community Rules`,
      body: `${SOCIAL_PRODUCT_NAME} is a music-focused social feature for artist updates, release posts, fan replies, follows, likes, reposts, quotes, and bookmarks. Posts and replies publish immediately after automatic keyword screening. Content that matches an active blocked word or phrase is removed from public view and retained privately for moderation records and appeals. You may not post harassment, hate, threats, explicit sexual content, illegal content, scams, spam, impersonation, artificial streaming promotion, unsafe minor-directed behavior, or content that infringes another party's rights. We may reject, hide, remove, lock replies, restrict accounts, or escalate accounts to the Risk Queue or ban flow when content violates these rules.`,
    },
    {
      title: 'Paid or Sponsored Posts',
      body: 'If a post includes a paid endorsement, sponsored placement, brand partnership, gifted product, affiliate promotion, or other material connection, you must mark it as sponsored and include a clear disclosure in the post. Platform labels do not replace your responsibility to make truthful and clear disclosures.',
    },
    {
      title: `${SOCIAL_PRODUCT_NAME} Badges and Memberships`,
      body: `A ${SOCIAL_PRODUCT_NAME} badge means The Record Base manually reviewed or directly designated the account category. It is not an endorsement, ranking, rights guarantee, copyright guarantee, or promise of platform treatment. Basic does not include a badge. Verified permits a blue-badge application, while Verified+ permits a blue individual or gold organization application. Badge applicants save a payment method before review, but the verification subscription is activated and first charged only after approval. Rejected applications are not activated or charged. The platform owner may directly assign, change, or remove blue, gold, or gray badges for any account as an audited administrative override. Gray Official Record Base badges are not sold or publicly requestable. The Verification Policy provides the current prices, evidence rules, cancellation treatment, and badge meanings.`,
    },
    {
      title: 'API and Developer Terms',
      body: 'API keys are confidential and may not be shared, sold, abused, scraped, or used to overload the Service. TRB may rate-limit, rotate, suspend, or revoke API access for security risk, abuse, unpaid fees, policy violations, excessive load, or misuse. API access does not grant ownership of TRB systems, data, delivery rails, partner relationships, or platform infrastructure.',
    },
    {
      title: 'Term, Takedowns, and Termination',
      body: 'This Agreement remains effective until terminated. You may request takedown, but DSPs may take time to remove releases and may retain metadata, caches, reporting, prior downloads, analytics, or records. Upon breach, TRB may remove releases, restrict access, freeze payouts, or notify DSPs. Sections concerning rights, payments, disputes, records, indemnity, liability, fraud, and legal compliance survive termination.',
    },
    {
      title: 'Indemnification',
      body: 'You agree to defend, indemnify, and hold harmless JW Systems LLC, The Record Base, officers, employees, contractors, affiliates, vendors, DSPs, delivery partners, payment processors, and service providers from claims, damages, losses, penalties, costs, and attorney fees arising from your content, rights issues, fraud, metadata, account use, payments, collaborators, disputes, breach of this Agreement, or violation of law.',
    },
    {
      title: 'No Warranties',
      body: 'The Service is provided as available. TRB does not guarantee uninterrupted service, error-free delivery, DSP acceptance, revenue, playlisting, analytics accuracy, release timing, Content ID results, fraud detection, profile mapping, or third-party platform behavior.',
    },
    {
      title: 'Limitation of Liability',
      body: 'JW Systems LLC is not liable for indirect, incidental, consequential, special, exemplary, or punitive damages, lost profits, lost revenue, lost data, loss of goodwill, DSP removals, platform decisions, or third-party claims. TRB\'s total liability is limited to the amount you paid TRB in the 12 months before the claim.',
    },
    {
      title: 'Notices, Updates, and Legal Requests',
      body: 'TRB may send notices through email, dashboard alerts, support messages, or account notifications. Copyright notices are handled under the DMCA Policy and may be sent to legal@therecordbase.com. TRB may update this Agreement, and continued use or acceptance of the updated version means you agree to the updated terms.',
    },
    {
      title: 'Governing Law and Venue',
      body: 'This Agreement is governed by the laws of the State of Utah, without regard to conflict-of-law rules. Any dispute must be brought in the state or federal courts located in Utah, unless applicable law requires a different forum.',
    },
    {
      title: 'Miscellaneous',
      body: 'If any section is unenforceable, the rest remains effective. TRB may assign this Agreement in connection with a merger, acquisition, restructuring, sale, or transfer of business assets. You may not assign your rights or obligations without written approval. This Agreement, together with referenced policies, is the entire agreement between you and TRB for the Service.',
    },
  ],
};

export default function TermsOfService() {
  return <LegalPage slug="terms" defaultPage={defaultPage} metaTitle="Master Agreement | The Record Base" icon={FileText} forceStatic />;
}
