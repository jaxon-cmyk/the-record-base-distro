import { useEffect, useState } from 'react';
import { Shield, Loader2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { userAPI } from '../lib/api';
import { Button } from './ui/button';
import { PLAN_CATALOG } from '../lib/entitlements';

const CURRENT_AGREEMENT_VERSION = 5;
const CURRENT_AGREEMENT_LAST_UPDATED = 'Version 5.0 - Effective May 27, 2026';
const planSummary = [
  `- ${PLAN_CATALOG.artist.label} (${PLAN_CATALOG.artist.price}): 90% royalties, 1 artist, The Record Base label line, limited Spotify, Apple Music, and YouTube delivery.`,
  `- ${PLAN_CATALOG.musician.label} (${PLAN_CATALOG.musician.price}): 100% royalties, 1 artist, The Record Base label line, all-store delivery.`,
  `- ${PLAN_CATALOG.musician_pro.label} (${PLAN_CATALOG.musician_pro.price}): 100% royalties, 5 artists, custom label name, all-store delivery.`,
  `- ${PLAN_CATALOG.label.label} (${PLAN_CATALOG.label.price}): 100% royalties, unlimited artists, custom label name, all-store delivery.`,
  `- ${PLAN_CATALOG.api_portal.label} (${PLAN_CATALOG.api_portal.price}): 100% royalties, 5 artists, 1 primary label node, API keys, and ingestion rails.`,
  `- ${PLAN_CATALOG.enterprise.label} (${PLAN_CATALOG.enterprise.price}): 100% royalties, unlimited artists, full white-label matrix, private portal, dedicated queue, and 10 included seats. Additional Enterprise seats may be billed at $2/month per seat unless a separate written order says otherwise.`,
].join('\n');

const agreementSections = [
  {
    title: '1. ELIGIBILITY AND REPRESENTATION',
    body: 'a. Age Requirement: You must be at least 18 years of age to enter into this Agreement. If you are between 13 and 17, your parent or legal guardian must agree to these terms on your behalf and supervise your account. Use by persons under 13 is strictly prohibited.\n\nb. Entity Representation: If you are entering this on behalf of a band, group, or label, you warrant that you have the authority to bind all members to this Agreement.',
  },
  {
    title: '2. THE SERVICE AND RECORDINGS',
    body: 'a. Grant of License: You grant us a non-exclusive, sub-licensable, worldwide license to reproduce, distribute, and publicly perform your recordings ("Recordings") and underlying musical compositions ("Compositions").\n\nb. Retention of Rights: JW SYSTEMS LLC DOES NOT TAKE COPYRIGHT OWNERSHIP. You retain 100% of your master and publishing rights. We act only as your service provider.\n\nc. Metadata: You must provide accurate metadata (Artist Name, Titles, Credits). We reserve the right to format this data to meet Digital Service Provider (DSP) specifications.',
  },
  {
    title: '3. TIERS AND COMPENSATION',
    body: `a. Plans:\n${planSummary}\n\nb. Payment Terms: Plan prices are the public United States list prices shown on the Pricing page and may exclude taxes, payment processor fees, chargebacks, refunds, currency conversion costs, and store or platform deductions. We pay the royalty share described for your active plan from amounts actually received and cleared from stores, minus third-party processing fees and any deductions required by law, payment processors, DSPs, or rights holders.\n\nc. Subscriptions: Musician, Musician Pro, Label, and API Portal are self-serve Stripe subscriptions from the Pricing page. Enterprise requires approval before checkout. Grandfathered Partner, Artist+, and Growth plans are legacy access types and are not available for new public checkout unless separately approved in writing.\n\nd. Tax Compliance: No payments will be released until a valid IRS Form W-9 (US) or W-8BEN (International) is uploaded and verified. Royalties will be held in escrow until compliance is met.`,
  },
  {
    title: '4. WARRANTIES AND INDEMNIFICATION (THE “SHIELD”)',
    body: 'a. Originality: You warrant that you own 100% of the rights to the material. You cannot upload remixes, samples, or covers unless you have written permission or have opted into our mechanical licensing service.\n\nb. INDEMNIFICATION: YOU AGREE TO INDEMNIFY AND HOLD HARMLESS JW SYSTEMS LLC AND ITS OFFICERS FROM ANY CLAIMS, DAMAGES, OR LEGAL COSTS (INCLUDING ATTORNEY FEES) ARISING FROM YOUR CONTENT. IF WE ARE SUED BECAUSE YOUR MUSIC IS STOLEN, YOU ARE LEGALLY OBLIGATED TO PAY OUR DEFENSE COSTS.',
  },
  {
    title: '5. AI-GENERATED AND AI-ASSISTED MUSIC',
    body: 'You must disclose whether any submitted track was created, assisted, modified, or generated using artificial intelligence tools, including Suno, Udio, Boomy, AIVA, voice cloning tools, AI stem tools, AI lyric tools, or other generative audio platforms. You may only submit AI-generated or AI-assisted music if you have the full legal right to commercially use, distribute, monetize, and license the submitted work. Commercial use rights from an AI platform do not guarantee copyright registration, publishing ownership, YouTube Content ID eligibility, or acceptance by distributors, DSPs, collection societies, or monetization platforms.',
  },
  {
    title: '6. YOUTUBE CONTENT ID',
    body: 'YouTube Content ID is not automatic. To submit a track for Content ID, you must own or control 100% of the required master recording rights and, where applicable, publishing/composition rights. You must not submit tracks containing uncleared samples, loops, beats, vocals, stems, royalty-free material, leased beats, non-exclusive production elements, covers, remixes, mashups, sound-alike recordings, or AI-generated material without commercial rights. If accepted, you receive 70% of net Content ID earnings actually received by us for that track after platform, provider, processing, tax, refund, chargeback, and third-party deductions.',
  },
  {
    title: '7. ANTI-FRAUD AND BOT POLICY',
    body: 'Streaming bots, paid artificial streaming services, farms, click manipulation, fake saves, fake playlist activity, or any other attempt to inflate activity are prohibited. The Record Base may investigate suspicious activity and log policy strikes in the Risk Queue. Strike 1 is a warning with no takedown fee. Strike 2 may result in a 3-day account ban; if paid streaming bot activity is confirmed, a $100 takedown fee may also be charged. Strike 3 and later strikes may result in a 7-day account ban; if paid streaming bot activity is confirmed, a $100 takedown fee may also be charged. We may freeze royalties, hold payouts, request evidence, remove affected releases, or take additional action if required by a DSP, payment provider, rights holder, or law.',
  },
  {
    title: '8. COPYRIGHTED UPLOADS AND LICENSE PROOF',
    body: 'Uploading copyrighted songs, recordings, beats, samples, vocals, stems, melodies, loops, artwork, or other materials that you do not own or have not properly licensed is prohibited, even if automated scanning does not detect the issue at upload. If we later determine that copyrighted material was uploaded without the required rights or license proof, we may log a policy strike, request documentation, leave the release in manual review, reject it, remove it, freeze related royalties, or apply account restrictions under the strike policy.',
  },
  {
    title: '9. TERM AND TERMINATION',
    body: 'a. This Agreement is effective until terminated by either party.\n\nb. You may delete your music at any time; however, metadata may remain in store caches for a period after removal.\n\nc. Upon termination for breach (e.g., copyright theft), we will notify all stores to remove your catalog immediately.',
  },
  {
    title: '10. LIMITATION OF LIABILITY',
    body: 'JW SYSTEMS LLC IS NOT LIABLE FOR ANY INDIRECT, INCIDENTAL, OR PUNITIVE DAMAGES. OUR TOTAL LIABILITY TO YOU IS LIMITED TO THE AMOUNT PAID BY YOU TO US IN THE 12 MONTHS PRIOR TO THE CLAIM.',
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
