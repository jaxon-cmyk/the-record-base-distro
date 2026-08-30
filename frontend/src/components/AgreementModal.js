import { useEffect, useState } from 'react';
import { Shield, Loader2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { userAPI } from '../lib/api';
import { Button } from './ui/button';
import { SOCIAL_PRODUCT_NAME } from './SocialBrand';
import { PLAN_CATALOG } from '../lib/entitlements';

const CURRENT_AGREEMENT_VERSION = 8;
const CURRENT_AGREEMENT_LAST_UPDATED = 'Version 8.0 - Effective August 30, 2026';
const takedownFeeTermsBody = 'If TRB determines that a release contains unauthorized copyrighted material, including recordings, compositions, samples, beats, loops, vocals, artwork, or other third-party content, or that a release or account is associated with streaming bots, artificial streams, paid playlist manipulation, fake engagement, or other fraudulent activity, TRB may remove the release or request its removal from any DSP or platform. After discovering the violation, TRB may charge a takedown, rights-enforcement, or fraud-related fee at any time during the following three (3) months. The first confirmed violation is subject to a $50 fee. Each subsequent confirmed violation is subject to a $100 fee. These fees may be charged to your payment method, deducted from royalties or other amounts owed to you, or added to your account balance. TRB may also recover documented third-party charges and reasonable administrative, investigation, provider, payment-processing, and enforcement costs associated with the violation. A violation may be identified through automated detection, a rights-holder complaint, a DSP notice, manual review, account investigation, or another reliable source. TRB may additionally freeze or reverse royalties, reject releases, remove Content ID claims, suspend or terminate accounts, restrict future uploads, and pursue other remedies permitted by this Agreement or applicable law. Payment of a fee does not establish or resolve copyright ownership and does not relieve you of responsibility for obtaining all required rights and licenses.';
const planSummary = [
  `- ${PLAN_CATALOG.artist.label} (${PLAN_CATALOG.artist.price}): 90% royalties, 1 artist, The Record Base label line, limited TikTok, Instagram, Facebook, and YouTube/YouTube Music delivery.`,
  `- ${PLAN_CATALOG.musician.label} (${PLAN_CATALOG.musician.price}): 100% royalties, 1 artist, The Record Base label line, all-store delivery.`,
  `- ${PLAN_CATALOG.trb_select.label} (${PLAN_CATALOG.trb_select.price}): selective Core, Grow, and Select partnership levels with 100% royalties, unlimited artists, artist/label release identity, all-store delivery, priority options, and roster support. TRB Select is not an automatic record-label signing.`,
  `- ${PLAN_CATALOG.musician_pro.label} (${PLAN_CATALOG.musician_pro.price}): 100% royalties, 5 artists, custom label name, all-store delivery.`,
  `- ${PLAN_CATALOG.label.label} (${PLAN_CATALOG.label.price}): 100% royalties, unlimited artists, custom label name, all-store delivery.`,
  `- ${PLAN_CATALOG.api_portal.label} (${PLAN_CATALOG.api_portal.price}): 100% royalties, 5 artists, 1 primary label node, API keys, and ingestion rails.`,
  `- ${PLAN_CATALOG.enterprise.label} (${PLAN_CATALOG.enterprise.price}): 100% royalties, unlimited artists, full white-label matrix, private portal, dedicated queue, and 10 included seats. Additional Enterprise seats may be billed at $2/month per seat unless a separate written order says otherwise.`,
  `- ${PLAN_CATALOG.partner.label} (${PLAN_CATALOG.partner.price}): 95% royalties, 1 artist, priority review, and all-store delivery for artists signed to our distribution service.`,
].join('\n');

const agreementSections = [
  {
    title: '1. ELIGIBILITY AND REPRESENTATION',
    body: 'a. Age Requirement: You must be at least 18 years of age to enter into this Agreement. If you are between 13 and 17, your parent or legal guardian must agree to these terms on your behalf, supervise your account, and be responsible for your use of the Service. Use by persons under 13 is strictly prohibited.\n\nb. Entity Representation: If you are entering this on behalf of a band, group, label, company, estate, manager, collective, or other rights holder, you warrant that you have authority to bind that party and all relevant members, contributors, artists, owners, and representatives.',
  },
  {
    title: '2. SERVICE, DEFINITIONS, AND DISTRIBUTION LICENSE',
    body: `a. The Service: The Record Base provides music distribution, release management, royalty tools, artist and label workflows, API/developer tools, Content ID-related workflows, ${SOCIAL_PRODUCT_NAME} community features, verification tools, smart links, and related services.\n\nb. Definitions: "Recordings" include audio, video, artwork, metadata, titles, lyrics, credits, names, likenesses, label information, files, and related materials you submit. "Compositions" means the underlying musical compositions and lyrics. "DSPs" means digital stores, streaming services, social platforms, UGC services, video services, rights-management platforms, and delivery partners.\n\nc. Grant of License: You grant us a non-exclusive, worldwide, sublicensable license to reproduce, encode, format, host, transmit, distribute, publicly perform, publicly display, make available, monetize, create previews, deliver, generate identifiers, create fingerprints/reference files, use metadata, and otherwise use your submitted materials as needed to provide the Service.\n\nd. Retention of Rights: JW SYSTEMS LLC DOES NOT TAKE COPYRIGHT OWNERSHIP. You retain the master and publishing rights you own. We act as your service provider and distributor.`,
  },
  {
    title: '3. TIERS AND COMPENSATION',
    body: `a. Plans:\n${planSummary}\n\nb. Delivery Targets: New Artist plan releases are limited to TikTok, Instagram, Facebook, and YouTube/YouTube Music. Existing releases may retain their original destinations. Paid and Partner plans are eligible for all-store delivery, subject to store rules, content review, plan limits, partner availability, release type, territory, and rights restrictions.\n\nc. Payment Terms: Plan prices may exclude taxes, payment processor fees, chargebacks, refunds, currency conversion costs, and store or platform deductions. We pay the royalty share described for your active plan from net amounts actually received and cleared by us.\n\nd. Holds and Setoff: We may hold, offset, reverse, deduct, or freeze royalties for fraud, artificial streaming, copyright claims, ownership disputes, chargebacks, refunds, taxes, unpaid fees, negative balances, DSP clawbacks, advances, takedown costs, legal demands, or breach of this Agreement.\n\ne. Subscriptions and Taxes: Paid subscriptions renew unless canceled or changed through available billing tools. No payments will be released until a valid IRS Form W-9 (US) or W-8BEN (International) is uploaded and verified.`,
  },
  {
    title: '4. DSP RULES, STORE SELECTION, AND TAKEDOWNS',
    body: 'DSPs may reject, delay, remove, hide, classify, demonetize, territorial-limit, price, bundle, editorially exclude, or otherwise control releases under their own policies. Store selections are requests, not guarantees. We may adjust delivery targets when required by DSP policy, rights restrictions, territory, fraud review, technical limitations, legal risk, or partner availability. Takedowns may take time, and stores may retain metadata, caches, reporting, prior downloads, or records.',
  },
  {
    title: '5. WARRANTIES AND RIGHTS CLEARANCE',
    body: 'You warrant that you own or control all rights needed for every recording, composition, artwork file, beat, loop, sample, melody, vocal, stem, video, name, likeness, lyric, credit, AI-generated element, and metadata item you submit. You cannot upload remixes, samples, covers, leased beats, non-exclusive material, or third-party content unless you have the required written rights or have opted into an applicable licensing workflow.\n\nINDEMNIFICATION: YOU AGREE TO DEFEND, INDEMNIFY, AND HOLD HARMLESS JW SYSTEMS LLC, THE RECORD BASE, OFFICERS, EMPLOYEES, CONTRACTORS, AFFILIATES, VENDORS, DSPS, DELIVERY PARTNERS, PAYMENT PROCESSORS, AND SERVICE PROVIDERS FROM CLAIMS, DAMAGES, LOSSES, PENALTIES, COSTS, AND ATTORNEY FEES ARISING FROM YOUR CONTENT, RIGHTS ISSUES, FRAUD, ACCOUNT USE, PAYMENTS, DISPUTES, OR BREACH OF THIS AGREEMENT.',
  },
  {
    title: '6. AI-GENERATED AND AI-ASSISTED MUSIC',
    body: 'You must disclose whether any submitted track was created, assisted, modified, or generated using artificial intelligence tools, including Suno, Udio, Boomy, AIVA, voice cloning tools, AI stem tools, AI lyric tools, or other generative audio platforms. You may only submit AI-generated or AI-assisted music if you have the full legal right to commercially use, distribute, monetize, and license the submitted work. Commercial use rights from an AI platform do not guarantee copyright registration, publishing ownership, YouTube Content ID eligibility, or acceptance by distributors, DSPs, collection societies, or monetization platforms.',
  },
  {
    title: '7. YOUTUBE CONTENT ID AND FINGERPRINTING',
    body: 'YouTube Content ID, fingerprinting, reference files, and rights-management tools are not automatic and are not guaranteed. To submit a track for Content ID, you must own or control 100% of the required rights. We may approve, reject, remove, suspend, release claims, create/store fingerprints or reference files, and retain rights-management records where needed for fraud prevention, disputes, accounting, legal compliance, or partner obligations. If accepted, you receive 70% of net Content ID earnings actually received by us for that track after platform, provider, processing, tax, refund, chargeback, and third-party deductions.',
  },
  {
    title: '8. ANTI-FRAUD AND BOT POLICY',
    body: 'Streaming bots, paid artificial streaming services, farms, click manipulation, fake saves, fake playlist activity, or any other attempt to inflate activity are prohibited. The Record Base may investigate suspicious activity and log policy strikes in the Risk Queue. We may freeze royalties, hold payouts, request evidence, remove affected releases, or take additional action if required by a DSP, payment provider, rights holder, or law.',
  },
  {
    title: '9. COPYRIGHTED UPLOADS AND LICENSE PROOF',
    body: 'Uploading copyrighted songs, recordings, beats, samples, vocals, stems, melodies, loops, artwork, or other materials that you do not own or have not properly licensed is prohibited, even if automated scanning does not detect the issue at upload. If we later determine that copyrighted material was uploaded without the required rights or license proof, we may log a policy strike, request documentation, leave the release in manual review, reject it, remove it, freeze related royalties, or apply account restrictions under the strike policy.',
  },
  {
    title: '10. TAKEDOWN, COPYRIGHT, AND ARTIFICIAL STREAMING FEES',
    body: takedownFeeTermsBody,
  },
  {
    title: '11. ACCOUNT, COMMUNITY, API, AND VERIFICATION RULES',
    body: `You are responsible for all activity through your account, including uploads, metadata, collaborators, store selections, payouts, API keys, team permissions, takedown requests, comments, posts, and billing actions. ${SOCIAL_PRODUCT_NAME} posts and comments may be moderated, sponsored posts must be clearly disclosed, and blue, gold, or gray badges are identity or account-category signals only. API keys are confidential and may be rate-limited, rotated, suspended, or revoked for security risk, abuse, unpaid fees, excessive load, or policy violations.`,
  },
  {
    title: '12. TERM, WARRANTY DISCLAIMER, LIABILITY, AND UTAH LAW',
    body: 'This Agreement remains effective until terminated. Sections concerning rights, payments, disputes, records, indemnity, liability, fraud, and legal compliance survive termination. The Service is provided as available. JW SYSTEMS LLC IS NOT LIABLE FOR INDIRECT, INCIDENTAL, CONSEQUENTIAL, SPECIAL, EXEMPLARY, OR PUNITIVE DAMAGES, LOST PROFITS, LOST REVENUE, LOST DATA, DSP REMOVALS, PLATFORM DECISIONS, OR THIRD-PARTY CLAIMS. OUR TOTAL LIABILITY IS LIMITED TO THE AMOUNT PAID BY YOU TO US IN THE 12 MONTHS PRIOR TO THE CLAIM. This Agreement is governed by Utah law, and disputes must be brought in Utah courts unless applicable law requires a different forum.',
  },
];

export default function AgreementModal() {
  const { user, refreshUser } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const agreementVersion = Number(user?.agreement_version_accepted || 0);
  const isLocked = Boolean(user) && agreementVersion < CURRENT_AGREEMENT_VERSION;

  useEffect(() => {
    if (!isLocked) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [isLocked]);

  if (!isLocked) return null;

  const handleAccept = async () => {
    setSubmitting(true);
    setError('');
    try {
      await userAPI.acceptAgreement();
      await refreshUser();
    } catch (err) {
      setError(err.response?.data?.detail || err.message || 'Failed to accept agreement.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] bg-black/95 backdrop-blur-sm">
      <div className="mx-auto flex h-full max-w-6xl flex-col px-4 py-6 sm:px-6 lg:px-8">
        <div className="mb-4 flex items-center gap-3 rounded-2xl border border-white/10 bg-surface px-5 py-4 shadow-2xl">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0070f3]/15">
            <Shield className="h-5 w-5 text-[#66a8ff]" />
          </div>
          <div>
            <p className="text-xs uppercase tracking-[0.24em] text-[#66a8ff]">Legal Gate</p>
            <h1 className="font-unbounded text-xl text-white">Master Digital Distribution and Terms of Service Agreement</h1>
          </div>
        </div>

        <div className="flex-1 overflow-hidden rounded-3xl border border-white/10 bg-surface shadow-2xl">
          <div className="grid h-full lg:grid-cols-[1.25fr_0.75fr]">
            <div className="overflow-y-auto p-6 sm:p-8">
              <p className="text-sm text-gray-400">{CURRENT_AGREEMENT_LAST_UPDATED}</p>
              <p className="mt-4 text-base leading-8 text-gray-300">
                JW Systems LLC (&ldquo;The Record Base&rdquo;) is the distributor and service provider for this platform.
              </p>

              <section className="mt-6 rounded-2xl border border-red-500/20 bg-red-500/10 p-5">
                <p className="font-semibold text-white">PLEASE READ CAREFULLY. THIS AGREEMENT CONTAINS INDEMNIFICATION PROVISIONS AND LIMITATIONS OF LIABILITY.</p>
              </section>

              <div className="mt-6 space-y-4">
                {agreementSections.map((section) => (
                  <section key={section.title} className="rounded-2xl border border-white/10 bg-black/20 p-5">
                    <h2 className="font-unbounded text-lg text-white">{section.title}</h2>
                    <p className="mt-3 whitespace-pre-line text-sm leading-7 text-gray-300">{section.body}</p>
                  </section>
                ))}
              </div>
            </div>

            <div className="border-t border-white/10 bg-black/20 p-6 lg:border-l lg:border-t-0">
              <div className="sticky top-0 space-y-5">
                <div className="rounded-2xl border border-white/10 bg-surface-elevated p-5">
                  <p className="text-xs uppercase tracking-[0.24em] text-gray-500">Account</p>
                  <p className="mt-2 font-medium text-white">{user?.email}</p>
                  <p className="mt-1 text-sm text-gray-400">
                    Agreement version accepted: <span className="text-white">{agreementVersion || 0}</span>
                  </p>
                </div>

                <div className="rounded-2xl border border-white/10 bg-surface-elevated p-5">
                  <h2 className="font-unbounded text-lg text-white">Action Required</h2>
                  <p className="mt-3 text-sm leading-7 text-gray-300">
                    We updated our terms and policies. Accepting this agreement updates your account to version {CURRENT_AGREEMENT_VERSION} and records the time and IP address of your consent.
                  </p>
                  {error && (
                    <div className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                      {error}
                    </div>
                  )}
                  <Button
                    type="button"
                    onClick={handleAccept}
                    disabled={submitting}
                    className="mt-5 w-full bg-[#0070f3] text-white hover:bg-[#328bf6]"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Accepting...
                      </>
                    ) : (
                      'Accept'
                    )}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
