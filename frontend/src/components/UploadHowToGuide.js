import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Circle,
  FileAudio,
  FileSpreadsheet,
  FileText,
  Image,
  ListChecks,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { authAPI } from '../lib/api';
import { COVER_SONG_LICENSE_PRICE_LABEL } from '../lib/coverSongLicensing';
import { Button } from './ui/button';
import { Checkbox } from './ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';

const GUIDE_STORAGE_VERSION = 'v1';

const releaseGuideSteps = [
  {
    key: 'prepare',
    label: 'Prepare',
    title: 'Get everything together first',
    description: 'A few minutes of preparation makes the upload much faster and prevents most review delays.',
    icon: Sparkles,
    items: [
      'Final audio masters and square cover artwork. TRB accepts JPG, PNG, or WEBP artwork and WAV, MP3, FLAC, or M4A audio.',
      'Every artist name, existing Spotify URI or Apple Music artist ID, and the legal names of all songwriters.',
      'Your release date, genre, language, territories, and any UPC or ISRC codes you need to keep from an earlier release.',
      'Collaborator emails and percentages, plus cover-song, sample, transfer, AI, and delivery-rights information.',
    ],
    tip: 'Use Save Draft at any point. You do not need to finish the release in one sitting.',
  },
  {
    key: 'metadata',
    label: 'Metadata',
    title: 'Set up the release',
    description: 'Enter the shared information stores will use to identify and schedule the release.',
    icon: FileText,
    items: [
      'Match the release title and capitalization exactly to the artwork.',
      'Choose the correct format, genre, language, release date, time, and timezone.',
      'Use a version such as Deluxe, Remastered, or Radio Edit only when it is genuinely part of the title.',
    ],
    tip: 'Leave enough lead time for TRB review and store processing.',
    sectionKey: 'metadata',
  },
  {
    key: 'artists',
    label: 'Artists',
    title: 'Map the correct artist profiles',
    description: 'Tell stores exactly which existing artist pages should receive the release.',
    icon: Users,
    items: [
      'Add release-level primary and featured artists exactly as their public names appear.',
      'Paste existing Spotify URIs and Apple Music artist IDs whenever those profiles already exist.',
      'Choose New Artist only when there is no matching store profile; add track-only guests later on their tracks.',
    ],
    tip: 'Correct profile IDs prevent stores from creating duplicate artist pages.',
    sectionKey: 'artists',
  },
  {
    key: 'artwork',
    label: 'Artwork',
    title: 'Attach the final cover',
    description: 'Use the artwork that should appear everywhere the release is delivered.',
    icon: Image,
    items: [
      'Upload a clean, square, high-resolution JPG, PNG, or WEBP image.',
      'Keep URLs, social handles, QR codes, store logos, pricing, and misleading badges off the cover.',
      'Make sure the artist and title shown in the artwork agree with the metadata.',
    ],
    tip: 'TRB prepares a square 3000×3000 delivery copy while preserving the release data.',
    sectionKey: 'artwork',
  },
  {
    key: 'codes',
    label: 'Codes & Rights',
    title: 'Confirm codes, ownership, and licensing',
    description: 'Choose whether TRB should generate identifiers and document the release-level rights you control.',
    icon: ShieldCheck,
    items: [
      'Leave UPC and ISRC fields blank when you want distributor-generated codes; reuse codes only for the same previously released recording/product.',
      'For a transfer, enter the original release date and the exact existing UPC and ISRC values.',
      'Choose the correct license type and list Worldwide or the exact territories covered by your rights.',
      'Add any helpful license URL, identifier, or rights note for the TRB review team.',
    ],
    tip: 'Track ISRCs are entered with each track; this section’s UPC identifies the release as a whole.',
    sectionKey: 'codes',
  },
  {
    key: 'splits',
    label: 'Splits',
    title: 'Set collaborator shares',
    description: 'Assign revenue percentages before finishing files and delivery choices.',
    icon: ListChecks,
    items: [
      'Use the email connected to each collaborator’s TRB account and enter their percentage.',
      'The collaborator total cannot exceed 100%; any remaining share stays with the release owner.',
      'Double-check every email and percentage before invitations are created.',
    ],
    tip: 'Pending or rejected split invitations remain with the owner share until accepted.',
    sectionKey: 'splits',
  },
  {
    key: 'tracks',
    label: 'Tracks & Credits',
    title: 'Finish every track',
    description: 'Upload the final audio and complete the people, credits, and identifiers attached to each recording.',
    icon: FileAudio,
    items: [
      'Add tracks in final order and upload the correct master for each title.',
      'Add track artists and featured guests, then give every track at least one legal songwriter name with Composer or Lyricist selected.',
      'Add producers and other production credits, lyrics, explicit status, track language/genre, and an existing ISRC when applicable.',
      'Complete the AI disclosure for the track and accurately identify any AI tools, plans, vocals, or instrumental generation used.',
      'Attach optional Atmos, alternate instrumental, or Apple Digital Master files only when they meet the displayed requirements.',
    ],
    tip: 'Review every track tab before moving on; most preventable fixes start with a missing legal writer or wrong audio file.',
    sectionKey: 'tracks',
  },
  {
    key: 'review',
    label: 'Review & Publish',
    title: 'Resolve the checklist and submit',
    description: 'Preview the complete release before it enters the TRB workflow.',
    icon: Check,
    items: [
      'Resolve each Release Readiness item and recheck spelling, artwork, audio, artist mapping, codes, credits, splits, and store choices.',
      'Choose all stores or a manual store list, complete any additional-delivery confirmations, and certify that you control the audio and artwork rights.',
      `If this is a cover song, mark it as a cover. The required ${COVER_SONG_LICENSE_PRICE_LABEL} licensing checkout must clear before review; unpaid covers stay in Needs Fixes.`,
      'Save Draft if anything is still missing. Publish only when the release is complete.',
      'Publishing enters The Record Base review and export queue first; it does not send directly to a delivery partner.',
    ],
    tip: 'After a cover payment, the release returns to the queue and TRB is alerted to begin mechanical-license filing.',
    sectionKey: 'review',
  },
];

const videoGuideSteps = [
  {
    key: 'video-prepare',
    label: 'Prepare',
    title: 'Prepare the complete video package',
    description: 'Gather the final video, channel decision, artwork assets, metadata, and credits before you begin.',
    icon: Sparkles,
    items: [
      'Use the final MOV, MP4, or M4V master in its native frame rate, progressive format, and standard 16:9 widescreen layout.',
      'Prepare a 1920×1080 video thumbnail, 2400×2400 artist profile photo, and 2560×1440 channel banner when channel setup requires them.',
      'Have every artist profile, legal songwriter name, production credit, release date, territory, and existing identifier ready.',
      'Know whether this delivery uses an approved TRB Managed Channel or needs a new channel request.',
    ],
    tip: 'Keep social handles, QR codes, watermarks, letterboxing, and black bars out of the final video master.',
  },
  {
    key: 'video-metadata',
    label: 'Metadata',
    title: 'Set up the video release',
    description: 'Enter the title, format, schedule, genre, language, and channel setup information.',
    icon: FileText,
    items: [
      'Match the release and track titles exactly to the delivered video and thumbnail.',
      'Choose the correct date, time, timezone, genre, language, and explicit status.',
      'Select the intended TRB Managed Channel or complete the channel-request path shown on the page.',
    ],
    tip: 'TRB Video still follows the review queue; channel approval and payment must be ready before final delivery.',
    sectionKey: 'video-1',
  },
  {
    key: 'video-artists',
    label: 'Artists',
    title: 'Map the correct artist profiles',
    description: 'Identify every release-level artist and connect existing public profiles.',
    icon: Users,
    items: [
      'Add primary and featured artists exactly as their public names appear.',
      'Use existing Spotify URIs and Apple Music artist IDs whenever those profiles already exist.',
      'Choose New Artist only when no matching profile exists, and add track-only guests on the track itself.',
    ],
    tip: 'Accurate artist mapping prevents duplicate profiles and makes the channel handoff clearer.',
    sectionKey: 'video-2',
  },
  {
    key: 'video-codes',
    label: 'Codes & Rights',
    title: 'Confirm identifiers and territories',
    description: 'Document the product codes, transfer history, license type, and regions you control.',
    icon: ShieldCheck,
    items: [
      'Leave UPC and ISRC blank for distributor-generated codes, or preserve the exact codes for the same transferred product and recording.',
      'Enter the original release date when moving an existing video release from another distributor.',
      'Choose the correct license type and list Worldwide or the exact licensed territories.',
    ],
    tip: 'Never reuse an identifier from a different product or recording.',
    sectionKey: 'video-3',
  },
  {
    key: 'video-splits',
    label: 'Splits',
    title: 'Set collaborator shares',
    description: 'Invite collaborators and confirm their revenue percentages.',
    icon: ListChecks,
    items: [
      'Use the email connected to each collaborator’s TRB account.',
      'The collaborator total cannot exceed 100%; the remaining share stays with the release owner.',
      'Review every email and percentage before moving to the final files.',
    ],
    tip: 'Pending or rejected split invitations remain with the owner share until accepted.',
    sectionKey: 'video-4',
  },
  {
    key: 'video-delivery',
    label: 'Video Delivery',
    title: 'Attach and verify the delivery package',
    description: 'Upload the approved video master and complete its technical, channel, asset, participant, and credit requirements.',
    icon: FileAudio,
    items: [
      'Confirm the selected channel is ready and attach the final video master that meets the displayed codec, resolution, frame-rate, bit-rate, and audio specs.',
      'Attach the required thumbnail, profile image, and banner without prohibited overlays or formatting.',
      'Complete track artists, legal songwriter roles, production credits, lyrics/explicit details, identifiers, and AI disclosure.',
      'Review the delivery checklist before continuing; missing files or failed technical checks will block submission.',
    ],
    tip: 'Use the status shown beside each file to catch a bad format before final review.',
    sectionKey: 'video-5',
  },
  {
    key: 'video-review',
    label: 'Review & Submit',
    title: 'Resolve the checklist and submit',
    description: 'Preview the complete video request before it enters the TRB workflow.',
    icon: Check,
    items: [
      'Resolve every Release Readiness item and verify the channel, video, thumbnail, artist assets, metadata, credits, rights, and payment status.',
      'Acknowledge the video delivery terms and certify that you control the submitted audio, video, and artwork rights.',
      'Save Draft if anything is missing; submit only after the complete package is ready.',
      'Submission enters The Record Base review and export queue first—it does not deliver directly from this screen.',
    ],
    tip: 'If TRB returns Needs Fixes, address the exact reason shown on the release and resubmit the corrected package.',
    sectionKey: 'video-6',
  },
];

const bulkGuideSteps = [
  {
    key: 'bulk-prepare',
    label: 'Prepare',
    title: 'Start with the TRB template',
    description: 'Bulk Upload turns a clean CSV into draft releases so your team can finish assets and review them normally.',
    icon: FileSpreadsheet,
    items: [
      'Download a fresh template from this page instead of reusing an older column layout.',
      'Work in Excel or Google Sheets, then export the finished sheet as a UTF-8 CSV.',
      'Keep artwork and audio masters organized by release; the CSV creates drafts but does not attach those files.',
    ],
    tip: 'Bulk import creates drafts only—nothing goes directly to review or a delivery partner.',
  },
  {
    key: 'bulk-rows',
    label: 'Rows & Releases',
    title: 'Use one row per track',
    description: 'Repeat release information for every track and use one release key to group tracks together.',
    icon: ListChecks,
    items: [
      'Give every release a unique release_key and repeat that same value on all of its track rows.',
      'Repeat release title, date, language, genre, primary artists, and other release-level fields on each row.',
      'Number tracks in the intended order and keep each row’s title, ISRC, writers, and credits specific to that track.',
    ],
    tip: 'A consistent release_key is the safest way to prevent tracks from being grouped into the wrong draft.',
  },
  {
    key: 'bulk-values',
    label: 'People & Codes',
    title: 'Format multi-value fields correctly',
    description: 'Use the template syntax so artists, writers, credits, splits, and codes import cleanly.',
    icon: Users,
    items: [
      'Separate multiple people or values inside one cell with semicolons.',
      'Write credits as Name (Role) or Name:Role, and use legal songwriter names.',
      'Keep existing UPC/ISRC values only for the same product or recording; otherwise leave them blank for later generation.',
      'Match collaborator emails and percentages in the same order, and never exceed 100% total collaborator share.',
    ],
    tip: 'Do not use commas as an improvised list separator—they also control CSV columns.',
  },
  {
    key: 'bulk-preview',
    label: 'Preview',
    title: 'Fix every preview issue',
    description: 'Upload the CSV, then use the preview as a validation pass before creating anything.',
    icon: ShieldCheck,
    items: [
      'Confirm the number of grouped releases and tracks matches your sheet.',
      'Resolve missing fields, invalid dates, split problems, duplicate-release warnings, and artist-mapping issues.',
      'Only rows marked Ready are eligible for import.',
    ],
    tip: 'If many rows share one error, fix the source sheet and upload a corrected CSV instead of patching rows one by one.',
  },
  {
    key: 'bulk-finish',
    label: 'Create & Finish',
    title: 'Create drafts, then finish each release',
    description: 'The import stages valid releases; the normal editor remains the source of truth for final delivery.',
    icon: Check,
    items: [
      'Select Create Draft Releases after every intended release is marked Ready.',
      'Open each new draft to attach artwork and audio, verify artist profiles, complete rights and cover-song details, and review credits.',
      'Resolve the normal Release Readiness checklist and publish each release into the TRB review and export queue.',
    ],
    tip: 'A successful CSV import is the beginning of the release workflow, not the final submission.',
  },
];

function getUserStorageKey(user) {
  const userKey = String(user?.id || user?._id || user?.email || 'account').trim().toLowerCase();
  return `trb_upload_guide_do_not_ask_again:${userKey}:${GUIDE_STORAGE_VERSION}`;
}

function readLocalPreference(user) {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(getUserStorageKey(user)) === '1';
  } catch {
    return false;
  }
}

function saveLocalPreference(user) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getUserStorageKey(user), '1');
  } catch {
    // Account persistence remains the source of truth when storage is unavailable.
  }
}

export default function UploadHowToGuide({
  user,
  refreshUser,
  autoPrompt = false,
  guideOpen,
  onGuideOpenChange,
  guideType = 'release',
  onNavigateSection,
}) {
  const [promptOpen, setPromptOpen] = useState(false);
  const [doNotAskAgain, setDoNotAskAgain] = useState(false);
  const [savingPreference, setSavingPreference] = useState(false);
  const [guideIndex, setGuideIndex] = useState(0);
  const promptHandledRef = useRef(false);
  const activeUserRef = useRef('');
  const steps = useMemo(() => {
    if (guideType === 'bulk') return bulkGuideSteps;
    if (guideType === 'video') return videoGuideSteps;
    return releaseGuideSteps;
  }, [guideType]);

  useEffect(() => {
    const activeUser = String(user?.id || user?._id || user?.email || '');
    if (activeUserRef.current !== activeUser) {
      activeUserRef.current = activeUser;
      promptHandledRef.current = false;
    }
    if (!autoPrompt || !activeUser || promptHandledRef.current) return;
    promptHandledRef.current = true;
    const disabledForAccount = Boolean(user?.upload_guide_do_not_ask_again);
    if (!disabledForAccount && !readLocalPreference(user)) {
      setPromptOpen(true);
    }
  }, [autoPrompt, user]);

  useEffect(() => {
    if (guideOpen) setGuideIndex(0);
  }, [guideOpen, guideType]);

  const showGuide = () => {
    setPromptOpen(false);
    setDoNotAskAgain(false);
    onGuideOpenChange(true);
  };

  const dismissPrompt = async () => {
    if (!doNotAskAgain) {
      setPromptOpen(false);
      return;
    }

    setSavingPreference(true);
    saveLocalPreference(user);
    try {
      await authAPI.updateProfile({ upload_guide_do_not_ask_again: true });
      await refreshUser?.();
    } catch (error) {
      // Keep the local fallback so the user's explicit choice is still honored
      // on this browser if account preference sync is temporarily unavailable.
      console.warn('Unable to sync upload guide preference:', error);
    } finally {
      setSavingPreference(false);
      setPromptOpen(false);
    }
  };

  const currentStep = steps[guideIndex];
  const StepIcon = currentStep.icon;
  const isLastStep = guideIndex === steps.length - 1;

  const jumpToSection = () => {
    if (currentStep.sectionKey && onNavigateSection) {
      onNavigateSection(currentStep.sectionKey);
    }
    onGuideOpenChange(false);
  };

  return (
    <>
      <Dialog open={promptOpen} onOpenChange={setPromptOpen}>
        <DialogContent className="border-white/10 bg-[#090909] text-white sm:max-w-lg" data-testid="upload-guide-prompt">
          <DialogHeader className="space-y-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#0070f3]/25 bg-[#0070f3]/10">
              <BookOpen className="h-5 w-5 text-[#66a8ff]" aria-hidden="true" />
            </div>
            <DialogTitle className="font-unbounded text-xl">Want a quick upload walkthrough?</DialogTitle>
            <DialogDescription className="text-sm leading-6 text-gray-300">
              See what to prepare, what each section means, and the easiest path from a new upload to the TRB review queue.
            </DialogDescription>
          </DialogHeader>

          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
            <p className="text-sm font-medium text-white">The guide covers</p>
            <ul className="mt-3 space-y-2">
              {(guideType === 'bulk'
                ? ['CSV setup and grouping', 'People, codes, and credits', 'Preview fixes and draft creation']
                : guideType === 'video'
                  ? ['Video, channel, and asset preparation', 'Every video-upload section in order', 'Technical blockers, rights, and submission']
                  : ['Files and information to prepare', 'Every upload section in order', 'Common blockers, payments, and submission'])
                .map((item) => (
                  <li key={item} className="flex items-start gap-2 text-sm text-gray-400">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
            </ul>
          </div>

          <label htmlFor="upload-guide-do-not-ask" className="flex cursor-pointer items-start gap-3 rounded-lg px-1 py-2 text-sm text-gray-300">
            <Checkbox
              id="upload-guide-do-not-ask"
              checked={doNotAskAgain}
              onCheckedChange={(checked) => setDoNotAskAgain(Boolean(checked))}
              className="mt-0.5"
              data-testid="upload-guide-do-not-ask"
            />
            <span>
              Don’t ask me again
              <span className="mt-1 block text-xs leading-5 text-gray-400">You can still open the guide anytime from the “How to upload” button.</span>
            </span>
          </label>

          <DialogFooter className="gap-3 sm:gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={dismissPrompt}
              disabled={savingPreference}
              className="min-h-11 border-white/10 text-white hover:bg-white/5"
              data-testid="upload-guide-decline"
            >
              {savingPreference ? 'Saving...' : doNotAskAgain ? 'No, don’t ask again' : 'Not now'}
            </Button>
            <Button
              type="button"
              onClick={showGuide}
              className="min-h-11 bg-[#0070f3] text-white hover:bg-[#328bf6]"
              data-testid="upload-guide-accept"
            >
              Yes, show me
              <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={guideOpen} onOpenChange={onGuideOpenChange}>
        <DialogContent className="grid max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden border-white/10 bg-[#070707] p-0 text-white sm:max-w-3xl" data-testid="upload-guide-dialog">
          <DialogHeader className="border-b border-white/10 px-5 pb-4 pt-6 text-left sm:px-7">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#0070f3]/25 bg-[#0070f3]/10">
                <BookOpen className="h-5 w-5 text-[#66a8ff]" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#66a8ff]">
                  {guideType === 'bulk' ? 'Bulk upload guide' : guideType === 'video' ? 'Video upload guide' : 'Release upload guide'}
                </p>
                <DialogTitle className="mt-1 font-unbounded text-xl sm:text-2xl">An easier way through your upload</DialogTitle>
              </div>
            </div>
            <DialogDescription className="pt-2 text-sm leading-6 text-gray-400">
              Follow this in order, or jump straight to the section you need. You can reopen this guide anytime.
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 overflow-y-auto px-5 py-5 sm:px-7 sm:py-6">
            <div className="flex items-center justify-between gap-4" aria-live="polite">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gray-400">Step {guideIndex + 1} of {steps.length}</p>
              <p className="text-xs text-gray-400">{currentStep.label}</p>
            </div>
            <div className="mt-3 flex gap-1.5" aria-hidden="true">
              {steps.map((step, index) => (
                <span key={step.key} className={`h-1.5 flex-1 rounded-full ${index <= guideIndex ? 'bg-[#0070f3]' : 'bg-white/10'}`} />
              ))}
            </div>

            <div className="mt-7 flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04]">
                <StepIcon className="h-6 w-6 text-[#66a8ff]" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-unbounded text-xl font-semibold text-white sm:text-2xl">{currentStep.title}</h2>
                <p className="mt-2 text-sm leading-6 text-gray-400">{currentStep.description}</p>
              </div>
            </div>

            <ol className="mt-6 space-y-3">
              {currentStep.items.map((item, index) => (
                <li key={item} className="flex items-start gap-3 rounded-xl border border-white/[0.08] bg-white/[0.025] p-4 text-sm leading-6 text-gray-300">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[#0070f3]/25 bg-[#0070f3]/10 text-xs font-semibold text-[#8bbcff]">
                    {index + 1}
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ol>

            <div className="mt-5 rounded-xl border border-emerald-400/15 bg-emerald-500/[0.06] p-4">
              <div className="flex items-start gap-3">
                <Circle className="mt-1 h-3 w-3 shrink-0 fill-emerald-300 text-emerald-300" aria-hidden="true" />
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-300">Make it easier</p>
                  <p className="mt-1 text-sm leading-6 text-gray-300">{currentStep.tip}</p>
                </div>
              </div>
            </div>
          </div>

          <div className="border-t border-white/10 bg-[#090909] px-5 py-4 sm:px-7">
            {currentStep.sectionKey && (
              <Button
                type="button"
                variant="outline"
                onClick={jumpToSection}
                className="mb-3 min-h-11 w-full border-[#0070f3]/25 bg-[#0070f3]/5 text-[#b8d8ff] hover:bg-[#0070f3]/10 hover:text-white"
                data-testid="upload-guide-go-to-section"
              >
                Go to {currentStep.label}
              </Button>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => setGuideIndex((index) => Math.max(0, index - 1))}
                disabled={guideIndex === 0}
                className="min-h-11 border-white/10 text-white hover:bg-white/5"
                data-testid="upload-guide-back"
              >
                <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
                Back
              </Button>
              <Button
                type="button"
                onClick={() => {
                  if (isLastStep) onGuideOpenChange(false);
                  else setGuideIndex((index) => Math.min(steps.length - 1, index + 1));
                }}
                className="min-h-11 bg-[#0070f3] text-white hover:bg-[#328bf6]"
                data-testid="upload-guide-next"
              >
                {isLastStep ? 'Start uploading' : 'Next'}
                {!isLastStep && <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
