import { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue 
} from '../components/ui/select';
import { Switch } from '../components/ui/switch';
import { Checkbox } from '../components/ui/checkbox';
import { Progress } from '../components/ui/progress';
import { Badge } from '../components/ui/badge';
import { Calendar } from '../components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '../components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '../components/ui/tooltip';
import { RadioGroup, RadioGroupItem } from '../components/ui/radio-group';
import {
  Music, ArrowRight, ArrowLeft, Check,
  CalendarIcon, Plus, X, Loader2, Image, FileAudio, Info,
  ExternalLink, Instagram, RefreshCcw, UploadCloud, Video, Building2, Users, FileText, Shield, Lock, Pencil, Search, Store,
  AlertTriangle, BookOpen, Circle, Disc3, ListChecks
} from 'lucide-react';
import { motion } from 'framer-motion';
import { adminAPI, cmgAPI, paymentsAPI as trbPaymentsAPI, releasesAPI as trbReleasesAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { hasArtistRosterAccess as hasRosterAccess, hasBrandingAccess, hasBulkUploadAccess, hasVideoDistributionAccess, getEntitlementPlan, getPlanComplianceRules, formatPlanName } from '../lib/entitlements';
import { format } from 'date-fns';
import { EnterpriseShell } from '../components/EnterpriseShell';
import ManualReviewNotice from '../components/ManualReviewNotice';
import UploadHowToGuide from '../components/UploadHowToGuide';
import { COVER_SONG_LICENSE_PRICE_LABEL } from '../lib/coverSongLicensing';
import { isManualReviewActive } from '../lib/manualReview';
import { isReleaseInNeedsFixes, normalizeReleaseWorkflowStatus } from '../lib/releaseTimeline';

const genres = [
  'Pop', 'Hip-Hop/Rap', 'R&B/Soul', 'Rock', 'Electronic', 'Dance', 'House',
  'Techno', 'Afrobeats', 'Amapiano', 'Drill', 'Trap', 'Country', 'Folk',
  'Singer-Songwriter', 'Jazz', 'Blues', 'Classical', 'Opera', 'Soundtrack',
  'Reggae', 'Dancehall', 'Ska', 'Latin', 'Regional Mexican', 'Salsa', 'Bachata',
  'Reggaeton', 'Indie', 'Alternative', 'Punk', 'Metal', 'Gospel', 'Christian',
  'Worship', 'Lo-Fi', 'Ambient', 'Experimental', 'World', 'K-Pop', 'J-Pop',
  'Children\'s Music', 'Comedy', 'Spoken Word', 'Instrumental', 'Other'
];

const languages = [
  'English', 'Spanish', 'French', 'German', 'Portuguese', 'Italian',
  'Japanese', 'Korean', 'Chinese', 'Hindi', 'Arabic', 'Other'
];

const releaseFormats = ['Single', 'EP', 'Album', 'Compilation'];

const normalizeUpcInput = (value) => String(value || '').replace(/\D/g, '').slice(0, 14);
const normalizeStoredUpc = (value) => {
  const rawValue = String(value || '').trim();
  return /^(?:\d{8}|\d{12,14})$/.test(rawValue) ? rawValue : '';
};
const licenseTypes = ['Copyright', 'Creative Commons'];
const forbiddenTitlePhrases = ['exclusive', 'produced by'];
const containsEmoji = (value) => /\p{Extended_Pictographic}/u.test(value);
const getMetadataValidationError = (label, value) => {
  const trimmed = (value || '').trim();
  if (!trimmed) return '';
  if (containsEmoji(trimmed)) return `${label} cannot contain emojis`;
  if (forbiddenTitlePhrases.some((phrase) => trimmed.toLowerCase().includes(phrase))) {
    return `${label} cannot contain words like "Exclusive" or "Produced by"`;
  }
  return '';
};
const defaultReleaseTimezone = (() => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Etc/UTC';
  } catch (_error) {
    return 'Etc/UTC';
  }
})();
const releaseTimezoneOptions = Array.from(new Set([
  defaultReleaseTimezone,
  'Etc/UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Phoenix',
  'America/Anchorage',
  'Pacific/Honolulu',
  'Europe/London',
  'Europe/Paris',
  'Asia/Tokyo',
  'Australia/Sydney',
]));

const writerRoles = ['Composer', 'Lyricist'];

const additionalCreditRoles = [
  'Producer', 'Mixer', 'Mastering Engineer', 'Recording Engineer', 'Sound Design',
  'Vocalist', 'Background Vocals', 'Guitarist', 'Bass Guitarist', 'Drummer',
  'Percussion', 'Piano', 'Keyboards', 'Instrumentalist', 'Performer', 'Arranger',
  'Accordion', 'Banjo', 'Brass', 'Cello', 'Choir', 'Clarinet', 'Conductor', 'DJ',
  'Double Bass', 'Ensemble', 'Flute', 'Harp', 'Horn', 'Mandolin', 'Organ',
  'Saxophone', 'Strings', 'Synthesizer', 'Trombone', 'Trumpet', 'Viola', 'Violin',
  'Wind Instrument', 'Woodwinds', 'Trio', 'Quartet', 'Quintet', 'Octet', 'Orchestra',
  'Music Director', 'Manager', 'Marketing & PR', 'Contributor'
];

const writerRoleSet = new Set(writerRoles.map((role) => role.toLowerCase()));

const videoDeliverySpecs = [
  'Format: .MOV or .MP4 (Apple ProRes 422 or H.264).',
  'Resolution: 1920x1080 HD or 3840x2160 4K.',
  'Frame rate: Native frame rate, progressive only.',
  'Bit rate: Minimum 20 Mbps.',
  'Use standard widescreen 16:9 only.',
];

const videoAudioSpecs = [
  'Audio format: AAC or LPCM.',
  'Channels: Stereo (Left/Right).',
  'Sample rate: 44.1 kHz or 48 kHz.',
  'Bit rate: 320 kbps CBR.',
];

const motionArtworkSpecs = [
  'Apple ProRes 422 or ProRes 4444 in a .MOV container.',
  '1:1 file: exactly 3840 x 3840.',
  '3:4 file: exactly 2048 x 2732.',
  '23.976, 24, 25, 29.97, or 30 FPS.',
  'Rec. 709 or sRGB color space.',
  '15–35 seconds with no audio track.',
];

const validateMotionArtworkFile = (file) => {
  if (!file) return 'Choose a Motion Artwork file.';
  const extension = String(file.name || '').split('.').pop()?.toLowerCase();
  if (extension !== 'mov') return 'Apple Motion Artwork must be a .mov file.';
  if (file.size > 5 * 1024 * 1024 * 1024) return 'Motion Artwork must be 5GB or smaller.';
  return '';
};

const ASAP_RELEASE_INCLUDED_PLANS = new Set(['trb_grow', 'trb_select', 'musician_pro', 'label', 'api_portal', 'enterprise']);
const ASAP_RELEASE_24_HOUR_PLANS = new Set(['label', 'api_portal', 'enterprise']);

const videoNoGoList = [
  'No social media handles on screen.',
  'No QR codes.',
  'No letterboxing or black bars at the top/bottom.',
  'No watermarks.',
];

const videoAssetChecklist = [
  'Video thumbnail: 1920x1080 still frame taken directly from the video.',
  'TRB artist profile photo: 2400x2400 square high-resolution press photo.',
  'TRB channel banner: 2560x1440 with the artist name centered safely for mobile.',
];

const aiPlanOptions = [
  { value: 'none', label: 'No AI plan' },
  { value: 'google_flow', label: 'Google Flow' },
  { value: 'suno_premier', label: 'Suno Premier' },
  { value: 'suno_pro', label: 'Suno Pro' },
  { value: 'suno_free_basic', label: 'Suno Free/Basic' },
  { value: 'other_paid', label: 'Other paid commercial plan' },
  { value: 'other_free', label: 'Other free/non-commercial plan' },
  { value: 'unknown', label: 'Unknown' },
];

const aiUsageLabels = {
  none: 'No AI used',
  ai_assisted: 'AI-assisted',
  ai_generated: 'AI-generated music',
};

const lyricsOriginLabels = {
  human: 'Human-written',
  human_ai_assisted: 'Human + AI-assisted',
  ai: 'AI-generated',
  instrumental: 'Instrumental',
  third_party: 'Third-party licensed',
  unknown: 'Unknown',
};

const participantTrackTabs = [
  { value: 'artists', label: 'Artist Roles' },
  { value: 'writers', label: 'Writers' },
  { value: 'credits', label: 'Credits' },
];
const participantTrackPanels = new Set(participantTrackTabs.map((panel) => panel.value));

const steps = [
  { id: 1, name: 'Metadata', description: 'Basic release info' },
  { id: 2, name: 'Artists', description: 'Credits & store profiles' },
  { id: 3, name: 'Codes', description: 'UPC, licensing & territories' },
  { id: 4, name: 'Splits', description: 'Collaborator revenue splits' },
  { id: 5, name: 'Tracks', description: 'Tracklist & audio uploads' },
  { id: 6, name: 'Review', description: 'Final details' }
];

const uploadWorkspaceSections = [
  {
    key: 'metadata',
    step: 1,
    parent: 'basic',
    parentLabel: 'Basic Information',
    label: 'Metadata',
    description: 'Release title, format, genre, language, and schedule',
  },
  {
    key: 'artists',
    step: 2,
    parent: 'basic',
    parentLabel: 'Basic Information',
    label: 'Artists',
    description: 'Primary, featured, and store-profile mapping',
  },
  {
    key: 'artwork',
    step: 5,
    view: 'artwork',
    parent: 'artwork',
    parentLabel: 'Artwork',
    label: 'Artwork',
    description: 'Upload and verify the release cover',
  },
  {
    key: 'codes',
    step: 3,
    parent: 'release',
    parentLabel: 'Release Information',
    label: 'Codes & Rights',
    description: 'UPC, licensing, territories, and transfer details',
  },
  {
    key: 'splits',
    step: 4,
    parent: 'release',
    parentLabel: 'Release Information',
    label: 'Splits',
    description: 'Collaborator revenue shares and invitations',
  },
  {
    key: 'tracks',
    step: 5,
    view: 'tracks',
    parent: 'tracks',
    parentLabel: 'Manage Tracks',
    label: 'Manage Tracks',
    description: 'Audio, participants, writers, credits, and lyrics',
  },
  {
    key: 'review',
    step: 6,
    parent: 'review',
    parentLabel: 'Review',
    label: 'Review',
    description: 'Delivery choices, final rights, and complete release preview',
  },
];

const simpleUploadWorkspaceSections = uploadWorkspaceSections
  .filter((section) => ['metadata', 'artists', 'artwork', 'tracks', 'review'].includes(section.key))
  .map((section) => ({
    ...section,
    label: {
      metadata: 'Release Setup',
      artists: 'Primary Artists',
      artwork: 'Artwork',
      tracks: 'Track Essentials',
      review: 'Final Review',
    }[section.key] || section.label,
  }));

const uploadWorkspaceGroups = [
  { key: 'basic', label: 'Basic Information', icon: Info, sections: ['metadata', 'artists'] },
  { key: 'artwork', label: 'Artwork', icon: Image, sections: ['artwork'] },
  { key: 'release', label: 'Release Information', icon: FileText, sections: ['codes', 'splits'] },
  { key: 'tracks', label: 'Manage Tracks', icon: Disc3, sections: ['tracks'] },
];

const uploadStepGuidance = {
  1: {
    eyebrow: 'Release setup',
    title: 'Start with the release foundation',
    description: 'These details become the shared metadata stores use to identify and schedule the release.',
    tips: [
      'Match the title and capitalization exactly to the artwork.',
      'Choose the closest primary genre and use a secondary genre only when it adds useful context.',
      'Leave enough lead time for TRB review and store processing.',
    ],
  },
  2: {
    eyebrow: 'Artist mapping',
    title: 'Set the release artist profile',
    description: 'Confirm the main release artist here, then assign every guest artist and remixer only on the tracks where they appear.',
    tips: [
      'Use the existing Spotify URI and Apple Music ID whenever an artist already has profiles.',
      'Mark an artist as new only when no matching store profile exists.',
      'Add featured artists, additional primary artists, and remixers inside each track in the Tracks step.',
    ],
  },
  3: {
    eyebrow: 'Identifiers',
    title: 'Keep or generate the UPC',
    description: 'A UPC identifies the release as a whole. TRB can generate one when you do not already have it.',
    tips: [
      'Reuse a UPC only when this is the same previously released product.',
      'Leave the field blank for a distributor-generated code.',
      'Track ISRCs are managed separately in the Tracks step.',
    ],
  },
  4: {
    eyebrow: 'Royalty splits',
    title: 'Set collaborator shares',
    description: 'Invite collaborators by account email and confirm the total before moving to files and credits.',
    tips: [
      'The collaborator total cannot exceed 100%.',
      'Pending or rejected invitations remain with the owner share.',
      'Use the email tied to the collaborator\'s TRB account when possible.',
    ],
  },
  5: {
    eyebrow: 'Files and credits',
    title: 'Build each track completely',
    description: 'Attach final assets, then review each track\'s audio, writers, artists, and production credits.',
    tips: [
      'Upload WAV, MP3, FLAC, or M4A audio up to 1GB per track.',
      'Every track needs at least one legal songwriter name with Composer or Lyricist selected.',
      'Artwork is normalized to a square 3000x3000 delivery file while keeping your original release data.',
    ],
  },
  6: {
    eyebrow: 'Final review',
    title: 'Check the release before publishing',
    description: 'Publishing sends the completed release into the existing TRB review and export queue.',
    tips: [
      'Resolve every readiness item and recheck spelling, files, rights, and store choices.',
      'Save Draft remains available if the release is not ready for review.',
      'Nothing is sent to a delivery partner directly from this screen.',
    ],
  },
};

const limitedDeliveryStoreIds = ['tiktok', 'instagram', 'facebook', 'youtube'];
const legacyLimitedDeliveryStoreIds = ['spotify', 'apple_music', 'youtube'];

const deliveryStoreGroups = [
  {
    title: 'Major Streaming',
    stores: [
      { id: 'spotify', label: 'Spotify' },
      { id: 'apple_music', label: 'Apple Music' },
      { id: 'youtube', label: 'YouTube/YouTube Music' },
      { id: 'amazon_music', label: 'Amazon Music' },
      { id: 'deezer', label: 'Deezer' },
      { id: 'tidal', label: 'TIDAL' },
      { id: 'pandora', label: 'Pandora' },
      { id: 'soundcloud', label: 'SoundCloud' },
    ],
  },
  {
    title: 'Social and UGC',
    stores: [
      { id: 'tiktok', label: 'TikTok' },
      { id: 'instagram', label: 'Instagram' },
      { id: 'facebook', label: 'Facebook' },
      { id: 'youtube_ugc', label: 'YouTube' },
      { id: 'snapchat', label: 'Snapchat' },
      { id: 'capcut', label: 'CapCut' },
      { id: 'twitch', label: 'Twitch' },
    ],
  },
  {
    title: 'Discovery and Rights',
    stores: [
      { id: 'shazam', label: 'Shazam' },
      { id: 'musixmatch', label: 'Musixmatch' },
      { id: 'genius', label: 'Genius' },
      { id: 'gracenote', label: 'Gracenote' },
      { id: 'jaxsta', label: 'Jaxsta' },
      { id: 'lyricfind', label: 'LyricFind' },
    ],
  },
  {
    title: 'International',
    stores: [
      { id: 'boomplay', label: 'Boomplay' },
      { id: 'audiomack', label: 'Audiomack' },
      { id: 'anghami', label: 'Anghami' },
      { id: 'jiosaavn', label: 'JioSaavn' },
      { id: 'tencent_music', label: 'Tencent Music' },
      { id: 'netease', label: 'NetEase Cloud Music' },
      { id: 'melon', label: 'Melon' },
    ],
  },
  {
    title: 'DJ and Specialty',
    stores: [
      { id: 'beatport', label: 'Beatport' },
      { id: 'beatsource', label: 'Beatsource' },
      { id: 'traxsource', label: 'Traxsource' },
      { id: 'qobuz', label: 'Qobuz' },
      { id: '7digital', label: '7digital' },
      { id: 'kkbox', label: 'KKBOX' },
      { id: 'napster', label: 'Napster' },
    ],
  },
];

const allDeliveryStoreIds = deliveryStoreGroups.flatMap((group) => group.stores.map((store) => store.id));
const deliveryStoreLabels = deliveryStoreGroups
  .flatMap((group) => group.stores)
  .reduce((acc, store) => ({ ...acc, [store.id]: store.label }), {});

const additionalDeliveryOptions = [
  { id: 'youtube_content_id', label: 'YouTube Content ID', description: 'Monetize and protect your music on YouTube. Requires 100% exclusive rights.', terms: 'I own or control 100% exclusive rights and accept the Content ID terms and 70% net earnings share.' },
  { id: 'meta_rights_manager', label: 'Meta Rights Manager', description: 'Fingerprint-based content protection on Facebook and Instagram.' },
  { id: 'soundcloud_monetization', label: 'SoundCloud Monetization', description: 'Monetized streaming and copyright protection on SoundCloud.' },
  { id: 'soundexchange', label: 'SoundExchange', description: 'Collect digital performance royalties for sound recordings in the U.S.' },
  { id: 'beatport_additional', label: 'Beatport', description: 'Electronic music delivery for DJs. Eligibility depends on genre and language.' },
  { id: 'tracklib', label: 'Tracklib', description: 'Let producers sample and clear your original music for official use.' },
  { id: 'hook', label: 'Hook', description: 'Get paid when your music is used in remixes by other creators.' },
  { id: 'lyricfind', label: 'LyricFind', description: 'Lyric licensing and synchronization across major music platforms.' },
  { id: 'udio', label: 'Udio', description: 'Request participation in royalty-bearing AI model training programs.' },
];
const additionalDeliveryOptionIds = new Set(additionalDeliveryOptions.map((option) => option.id));

function CMGUploadShell({ children }) {
  return (
    <main className="min-h-screen bg-[#050914] text-white">
      <header className="border-b border-white/10 bg-[#091222]">
        <div className="mx-auto flex max-w-7xl flex-col gap-5 px-5 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <Link to="/cmg" className="text-4xl font-black tracking-[-0.02em] text-white">
              CMG<span className="text-[#f4a100]">.</span>
            </Link>
            <p className="mt-2 text-sm font-semibold uppercase tracking-[0.22em] text-white/50">Upload Portal</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link to="/cmgadmin" className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/10 px-4 text-sm font-bold text-white hover:bg-white/5">
              <Shield className="h-4 w-4" />
              CMG Admin
            </Link>
            <Link to="/cmg" className="inline-flex min-h-10 items-center rounded-lg border border-[#8a641d] px-4 text-sm font-bold text-[#f8c766] hover:bg-[#f4a100]/10">
              View Site
            </Link>
          </div>
        </div>
      </header>
      {children}
    </main>
  );
}

const getReviewQueueDetails = (accountPriorityLevel, hasPriorityRelease, entitlementPlan = 'artist') => {
  const accountLevel = (accountPriorityLevel || 'default').trim().toLowerCase();
  if (accountLevel === 'vip') {
    return {
      estimate: 'Within 12 Hours',
      status: 'Priority VIP Review',
      description: 'Your Priority VIP account is routed to the fastest review lane once submitted.',
    };
  }
  if (accountLevel === 'priority' || hasPriorityRelease) {
    return {
      estimate: 'Within the Day',
      status: 'Priority Review',
      description: hasPriorityRelease
        ? 'This release is flagged for priority handling once checkout clears.'
        : 'Your Priority account is routed ahead of the standard review lane.',
    };
  }
  return {
    estimate: entitlementPlan === 'musician' ? '2-7 Days' : entitlementPlan === 'musician_pro' ? '2-3 Days' : '5-7 Days',
    status: 'Standard Review',
    description: 'We will email you if anything needs to be corrected before delivery.',
  };
};

const createEmptyTrack = (trackNumber = 1) => ({
  existingTrackId: null,
  title: '',
  version: '',
  isrc: '',
  iswc: '',
  tiktokStartTime: '00:30',
  language: '',
  isInstrumental: false,
  isExplicit: false,
  cleanVersion: false,
  lyrics: '',
  audioFile: null,
  instrumentalAlternateFile: null,
  existingInstrumentalAlternateUrl: '',
  appleDigitalMasterEmail: '',
  appleDigitalMasterFile: null,
  existingAppleDigitalMasterUrl: '',
  atmosEnabled: false,
  atmosFile: null,
  atmosSourceCertified: false,
  atmosSyncConfirmed: false,
  existingAtmosUrl: '',
  atmosQcStatus: '',
  atmosQcDetails: null,
  aiUsage: 'none',
  aiTool: '',
  aiPlan: 'none',
  aiPaidPlanActiveAtCreation: false,
  aiGeneratedVocals: false,
  aiGeneratedInstrumental: false,
  lyricsOrigin: 'unknown',
  aiRightsConfirmed: false,
  writers: [],
  credits: [],
  guestContributors: [],
  inheritedGenre: '',
  inheritedLanguage: '',
  inheritedPrimaryArtists: [],
  trackNumber,
});

const normalizeCreditRole = (role = '') => {
  const cleanedRole = String(role || '').trim();
  const normalizedRole = cleanedRole.toLowerCase().replace(/_/g, ' ');
  if (['songwriter', 'writer', 'composer'].includes(normalizedRole)) return 'Composer';
  if (['author', 'lyricist'].includes(normalizedRole)) return 'Lyricist';
  const additionalRoleAliases = {
    producer: 'Producer',
    mixer: 'Mixer',
    'mixing engineer': 'Mixer',
    'mastering engineer': 'Mastering Engineer',
    mastering: 'Mastering Engineer',
    vocalist: 'Vocalist',
    singer: 'Vocalist',
    vocals: 'Vocalist',
    'lead vocals': 'Vocalist',
    instrumentalist: 'Instrumentalist',
    performer: 'Performer',
    arranger: 'Arranger',
    'recording engineer': 'Recording Engineer',
    'sound design': 'Sound Design',
    guitarist: 'Guitarist',
    'bass guitarist': 'Bass Guitarist',
    drummer: 'Drummer',
    percussion: 'Percussion',
    piano: 'Piano',
    keyboards: 'Keyboards',
    'background vocals': 'Background Vocals',
    accordion: 'Accordion',
    banjo: 'Banjo',
    brass: 'Brass',
    cello: 'Cello',
    choir: 'Choir',
    clarinet: 'Clarinet',
    conductor: 'Conductor',
    dj: 'DJ',
    'double bass': 'Double Bass',
    ensemble: 'Ensemble',
    flute: 'Flute',
    harp: 'Harp',
    horn: 'Horn',
    mandolin: 'Mandolin',
    organ: 'Organ',
    saxophone: 'Saxophone',
    strings: 'Strings',
    synthesizer: 'Synthesizer',
    trombone: 'Trombone',
    trumpet: 'Trumpet',
    viola: 'Viola',
    violin: 'Violin',
    'wind instrument': 'Wind Instrument',
    woodwinds: 'Woodwinds',
    trio: 'Trio',
    quartet: 'Quartet',
    quintet: 'Quintet',
    octet: 'Octet',
    orchestra: 'Orchestra',
    'music director': 'Music Director',
    manager: 'Manager',
    'marketing & pr': 'Marketing & PR',
    contributor: 'Contributor',
  };
  if (additionalRoleAliases[normalizedRole]) return additionalRoleAliases[normalizedRole];
  return cleanedRole;
};

const normalizeCreditEntry = (credit = {}) => {
  const rawRoles = Array.isArray(credit.roles) && credit.roles.some(Boolean)
    ? credit.roles
    : (credit.role ? [credit.role] : []);
  return {
    ...credit,
    name: credit.name || '',
    roles: Array.from(new Set(rawRoles.map(normalizeCreditRole).filter(Boolean))),
  };
};

const addGroupedCreditEntry = (entries, credit, roles) => {
  const normalizedCredit = normalizeCreditEntry(credit);
  const name = normalizedCredit.name.trim();
  if (!name || roles.length === 0) return entries;
  const existingIndex = entries.findIndex((entry) => entry.name.trim().toLowerCase() === name.toLowerCase());
  if (existingIndex === -1) {
    entries.push({ ...normalizedCredit, name, roles: Array.from(new Set(roles)) });
    return entries;
  }
  entries[existingIndex] = {
    ...normalizedCredit,
    ...entries[existingIndex],
    roles: Array.from(new Set([...(entries[existingIndex].roles || []), ...roles])),
  };
  return entries;
};

const splitTrackCreditEntries = (rawCredits = [], legacySongwriterNames = [], legacyProducerNames = []) => {
  const writers = [];
  const credits = [];
  (Array.isArray(rawCredits) ? rawCredits : []).forEach((credit) => {
    const normalizedCredit = normalizeCreditEntry(credit);
    const creditWriterRoles = normalizedCredit.roles.filter((role) => writerRoleSet.has(role.toLowerCase()));
    const otherRoles = normalizedCredit.roles.filter((role) => !writerRoleSet.has(role.toLowerCase()));
    addGroupedCreditEntry(writers, normalizedCredit, creditWriterRoles);
    addGroupedCreditEntry(credits, normalizedCredit, otherRoles);
  });
  (Array.isArray(legacySongwriterNames) ? legacySongwriterNames : []).forEach((entry) => {
    const name = typeof entry === 'object' ? entry?.name : entry;
    addGroupedCreditEntry(writers, { name: name || '' }, ['Composer']);
  });
  (Array.isArray(legacyProducerNames) ? legacyProducerNames : []).forEach((entry) => {
    const name = typeof entry === 'object' ? entry?.name : entry;
    addGroupedCreditEntry(credits, { name: name || '' }, ['Producer']);
  });
  return { writers, credits };
};

const flattenCreditEntries = (entries = []) => entries
  .map(normalizeCreditEntry)
  .filter((credit) => credit.name.trim() && credit.roles.length > 0)
  .flatMap((credit) => {
    const creditMetadata = { ...credit };
    delete creditMetadata.roles;
    delete creditMetadata.role;
    return credit.roles.map((role) => ({ ...creditMetadata, name: credit.name.trim(), role }));
  });

const hasUsableWriterName = (value = '') => Boolean(String(value || '').trim());

const trackHasCompleteWriter = (track = {}) => (track.writers || [])
  .map(normalizeCreditEntry)
  .some((writer) => hasUsableWriterName(writer.name) && writer.roles.some((role) => writerRoleSet.has(role.toLowerCase())));

const extractSpotifyArtistId = (value = '') => {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('spotify:artist:')) {
    return trimmed.split(':').pop() || '';
  }
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const { pathname } = new URL(trimmed);
      const segments = pathname.split('/').filter(Boolean);
      const artistIndex = segments.indexOf('artist');
      if (artistIndex >= 0 && segments[artistIndex + 1]) {
        return decodeURIComponent(segments[artistIndex + 1]);
      }
    } catch (_error) {
      return '';
    }
    return '';
  }
  if (!trimmed.includes(':') && !trimmed.includes('/') && !trimmed.includes(' ')) {
    return trimmed;
  }
  return '';
};

const normalizeSpotifyArtistInput = (value = '') => {
  const trimmed = value.trim();
  if (!trimmed) return '';
  const artistId = extractSpotifyArtistId(trimmed);
  return artistId ? `spotify:artist:${artistId}` : trimmed;
};

const extractAppleArtistId = (value = '') => {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const { pathname } = new URL(trimmed);
      const segments = pathname.split('/').filter(Boolean);
      const artistIndex = segments.indexOf('artist');
      if (artistIndex >= 0) {
        for (const segment of segments.slice(artistIndex + 1)) {
          if (/^id\d+$/i.test(segment)) return segment.replace(/^id/i, '');
          if (/^\d+$/.test(segment)) return segment;
        }
      }
    } catch (_error) {
      return '';
    }
    return '';
  }
  if (/^id\d+$/i.test(trimmed)) return trimmed.replace(/^id/i, '');
  return trimmed;
};

const normalizeAppleArtistInput = (value = '') => {
  const trimmed = value.trim();
  if (!trimmed) return '';
  return extractAppleArtistId(trimmed);
};

const getSpotifyVerificationUrl = (value = '') => {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const artistId = extractSpotifyArtistId(trimmed);
  return artistId ? `https://open.spotify.com/artist/${artistId}` : '';
};

const buildArtistPrefill = (artist = {}, fallbackName = '') => ({
  name: artist.name || fallbackName || '',
  isNewArtist: Boolean(artist.isNewArtist),
  spotifyUri: artist.spotifyUri || '',
  appleId: artist.appleId || '',
  showSocials: Boolean(artist.instagram || artist.tiktok),
  instagram: artist.instagram || '',
  tiktok: artist.tiktok || '',
  libraryKey: artist.key || artist.libraryKey || '',
});

const getDisplayTrackTitle = (track, index) => track.title?.trim() || `Track ${index + 1}`;
const MAX_ARTWORK_BYTES = 15 * 1024 * 1024;
const MAX_AUDIO_BYTES = 1 * 1024 * 1024 * 1024;
const MAX_ATMOS_BYTES = 2 * 1024 * 1024 * 1024;
const MAX_VIDEO_BYTES = 5 * 1024 * 1024 * 1024;
const MAX_AGREEMENT_BYTES = 20 * 1024 * 1024;

const sanitizeForMatch = (value = '') => value.toLowerCase().replace(/[^a-z0-9]+/g, '');

const validateArtworkFile = (file) => {
  if (!file) return '';
  if (!file.type.startsWith('image/')) return 'Artwork must be an image file.';
  if (file.size > MAX_ARTWORK_BYTES) return 'Artwork must be 15MB or smaller.';
  return '';
};

const validateAudioFile = (file) => {
  if (!file) return '';
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (!['wav', 'mp3', 'flac', 'm4a'].includes(extension || '')) return 'Audio must be WAV, MP3, FLAC, or M4A.';
  if (file.size > MAX_AUDIO_BYTES) return 'Audio must be 1GB or smaller.';
  return '';
};

const validateAtmosFile = (file) => {
  if (!file) return '';
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (extension !== 'wav') return 'Dolby Atmos must be an ADM BWF WAV file.';
  if (file.size > MAX_ATMOS_BYTES) return 'Dolby Atmos file must be 2GB or smaller.';
  return '';
};

const validateVideoFile = (file) => {
  if (!file) return '';
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (!['mp4', 'mov', 'm4v'].includes(extension || '')) return 'Video must be MP4, MOV, or M4V.';
  if (file.size > MAX_VIDEO_BYTES) return 'Video must be 5GB or smaller.';
  return '';
};

const validateAgreementFile = (file, label = 'Agreement file') => {
  if (!file) return '';
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (!['pdf', 'doc', 'docx', 'jpg', 'jpeg', 'png', 'webp'].includes(extension || '')) {
    return `${label} must be PDF, DOC, DOCX, JPG, PNG, or WEBP.`;
  }
  if (file.size > MAX_AGREEMENT_BYTES) return `${label} must be 20MB or smaller.`;
  return '';
};

const validateSubmissionAttachmentFile = (file) => {
  if (!file) return '';
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (!['pdf', 'doc', 'docx', 'txt', 'jpg', 'jpeg', 'png', 'webp'].includes(extension || '')) {
    return 'Submission attachment must be PDF, DOC, DOCX, TXT, JPG, PNG, or WEBP.';
  }
  if (file.size > MAX_AGREEMENT_BYTES) return 'Submission attachment must be 20MB or smaller.';
  return '';
};

const createContributorEntry = (overrides = {}) => ({
  name: '',
  roleType: 'featured',
  spotifyUri: '',
  appleId: '',
  showSocials: false,
  instagram: '',
  tiktok: '',
  libraryKey: '',
  ...overrides,
});

const TRACK_CONTRIBUTOR_ROLES = {
  featured: 'Featured',
  additional_primary: 'Additional Primary Artist',
  remixer: 'Remixer',
};

const normalizeContributorEntry = (artist) => {
  if (typeof artist === 'string') {
    return createContributorEntry({ name: artist });
  }
  return createContributorEntry(artist || {});
};

const normalizeAiTrackState = (track = {}) => {
  const aiUsage = track.aiUsage || track.ai_usage || 'none';
  return {
    aiUsage,
    aiTool: track.aiTool || track.ai_tool || '',
    aiPlan: track.aiPlan || track.ai_plan || (aiUsage === 'none' ? 'none' : 'unknown'),
    aiPaidPlanActiveAtCreation: Boolean(track.aiPaidPlanActiveAtCreation ?? track.ai_paid_plan_active_at_creation),
    aiGeneratedVocals: Boolean(track.aiGeneratedVocals ?? track.ai_generated_vocals),
    aiGeneratedInstrumental: Boolean(track.aiGeneratedInstrumental ?? track.ai_generated_instrumental),
    lyricsOrigin: track.lyricsOrigin || track.lyrics_origin || 'unknown',
    aiRightsConfirmed: Boolean(track.aiRightsConfirmed ?? track.ai_rights_confirmed ?? track.ai_rights_attestation),
  };
};

const isAiTrackDisclosureComplete = (track = {}) => {
  const aiState = normalizeAiTrackState(track);
  if (aiState.aiUsage === 'none') return true;
  if (aiState.aiPlan === 'suno_free_basic') {
    return Boolean(aiState.aiTool.trim());
  }
  return Boolean(
    aiState.aiTool.trim()
    && !['none', 'unknown', 'suno_free_basic', 'other_free'].includes(aiState.aiPlan)
    && aiState.aiPaidPlanActiveAtCreation
    && aiState.aiRightsConfirmed
  );
};

const summarizeReleaseAiDisclosure = (tracks = []) => {
  const normalizedTracks = tracks.map(normalizeAiTrackState);
  const aiTracks = normalizedTracks.filter((track) => track.aiUsage !== 'none');
  if (aiTracks.length === 0) {
    return {
      ai_usage: 'none',
      ai_tools: [],
      ai_plans: [],
      ai_generated_vocals: false,
      ai_generated_instrumental: false,
      ai_track_count: 0,
    };
  }
  return {
    ai_usage: aiTracks.some((track) => track.aiUsage === 'ai_generated') ? 'ai_generated' : 'ai_assisted',
    ai_tools: Array.from(new Set(aiTracks.map((track) => track.aiTool.trim()).filter(Boolean))),
    ai_plans: Array.from(new Set(aiTracks.map((track) => track.aiPlan).filter(Boolean))),
    ai_generated_vocals: aiTracks.some((track) => track.aiGeneratedVocals),
    ai_generated_instrumental: aiTracks.some((track) => track.aiGeneratedInstrumental),
    ai_track_count: aiTracks.length,
  };
};

const matchAudioFilesToTracks = (files, currentTracks) => {
  const assignments = [];
  const unmatched = [];
  const usedTrackIndexes = new Set();

  files.forEach((file) => {
    const normalizedName = sanitizeForMatch(file.name.replace(/\.[^.]+$/, ''));
    let matchedIndex = currentTracks.findIndex((track, index) => {
      if (usedTrackIndexes.has(index)) return false;
      const titleMatch = sanitizeForMatch(track.title);
      return titleMatch && normalizedName.includes(titleMatch);
    });

    if (matchedIndex === -1) {
      matchedIndex = currentTracks.findIndex((track, index) => {
        if (usedTrackIndexes.has(index)) return false;
        return normalizedName.includes(`track${index + 1}`) || normalizedName.startsWith(`${index + 1}`);
      });
    }

    if (matchedIndex === -1) {
      unmatched.push(file.name);
      return;
    }

    usedTrackIndexes.add(matchedIndex);
    assignments.push({ file, trackIndex: matchedIndex });
  });

  return { assignments, unmatched };
};

const getApiErrorMessage = (err, fallback = 'Something went wrong') => {
  if (err?.response?.status === 413) {
    return 'The upload was too large for the server request limit. Increase nginx client_max_body_size on the server and reload nginx.';
  }

  const data = err?.response?.data;

  if (typeof data?.detail === 'string' && data.detail.trim()) {
    return data.detail;
  }

  if (Array.isArray(data?.detail) && data.detail.length > 0) {
    return data.detail.map((item) => {
      if (typeof item === 'string') return item;
      const location = Array.isArray(item?.loc) ? item.loc.join(' > ') : '';
      const message = item?.msg || JSON.stringify(item);
      return location ? `${location}: ${message}` : message;
    }).join(' | ');
  }

  if (typeof data?.message === 'string' && data.message.trim()) {
    return data.message;
  }

  if (typeof err?.message === 'string' && err.message.trim()) {
    return err.message;
  }

  return fallback;
};

const buildReadinessScore = ({
  releaseMetadataReady,
  primaryArtistsReady,
  splitReady,
  licensingReady,
  artworkReady,
  trackAssetsReady,
  trackWritersReady,
  rightsCertified,
  aiDisclosureReady,
  deliverySelectionReady,
  additionalDeliveryRightsReady,
  distributionMode,
  videoChannelReady,
  videoBetaAcknowledged,
  videoReady,
  videoDistributionPaid,
}) => {
  if (distributionMode === 'video') {
    const checks = [
      { label: 'Release metadata and format are valid', pass: releaseMetadataReady },
      { label: 'Primary artist mapping is complete', pass: primaryArtistsReady },
      { label: 'Licensing and territories are complete', pass: licensingReady },
      { label: 'Video file is uploaded', pass: videoReady },
      { label: 'TRB channel setup is ready', pass: videoChannelReady },
      { label: 'Checklist acknowledgement is complete', pass: Boolean(videoBetaAcknowledged) },
      { label: 'Payment is complete', pass: Boolean(videoDistributionPaid) },
      { label: 'Rights certification is complete', pass: rightsCertified },
    ];
    const completed = checks.filter((check) => check.pass).length;
    return {
      score: Math.round((completed / checks.length) * 100),
      checks,
    };
  }
  const checks = [
    { label: 'Release metadata and format are valid', pass: releaseMetadataReady },
    { label: 'Primary artist mapping is complete', pass: primaryArtistsReady },
    { label: 'Licensing and territories are complete', pass: licensingReady },
    { label: 'Artwork is attached', pass: artworkReady },
    { label: 'Track metadata and audio are valid', pass: trackAssetsReady },
    { label: 'Every track has a writer credit', pass: trackWritersReady },
    { label: 'Collaborator splits are valid', pass: splitReady },
    { label: 'AI disclosure is complete', pass: aiDisclosureReady },
    { label: 'Store delivery selection is complete', pass: deliverySelectionReady },
    { label: 'Additional-delivery rights are confirmed', pass: additionalDeliveryRightsReady },
    { label: 'Rights certification is complete', pass: rightsCertified },
  ];
  const completed = checks.filter((check) => check.pass).length;
  return {
    score: Math.round((completed / checks.length) * 100),
    checks,
  };
};

export default function Upload({ enterpriseMode = false, cmgMode = false, runtime = null }) {
  const trbAuth = useAuth(runtime?.auth);
  const { user, refreshUser } = runtime?.auth || trbAuth;
  const releasesAPI = runtime?.releasesAPI || trbReleasesAPI;
  const paymentsAPI = runtime?.paymentsAPI || trbPaymentsAPI;
  const routeNavigate = useNavigate();
  const navigate = (to, options) => routeNavigate(runtime?.mapPath ? runtime.mapPath(to) : to, options);
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const refreshedEntitlementsRef = useRef(false);
  const editingReleaseId = runtime?.releaseId || searchParams.get('releaseId');
  const adminEditMode = !runtime && searchParams.get('adminEdit') === '1';
  const adminReturnTo = searchParams.get('returnTo') || '/admin/releases';
  const isEditMode = Boolean(editingReleaseId);
  const [currentStep, setCurrentStep] = useState(1);
  const [stepFiveView, setStepFiveView] = useState('artwork');
  const [uploadExperience, setUploadExperience] = useState(() => (isEditMode ? 'normal' : null));
  const [uploadGuideOpen, setUploadGuideOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitMode, setSubmitMode] = useState('');
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState(location.state?.successMessage || '');
  const [, setReleaseId] = useState(null);
  const [existingRelease, setExistingRelease] = useState(null);
  const isCatalogMigration = searchParams.get('migration') === '1' || Boolean(existingRelease?.is_catalog_migration);
  const [initializingEdit, setInitializingEdit] = useState(false);
  const isViewer = user?.role === 'viewer';
  const manualReviewLocked = !adminEditMode && isManualReviewActive(user);
  const canAccessVideoDistribution = hasVideoDistributionAccess(user);
  const isEnterprisePortal = !cmgMode && enterpriseMode;
  const Shell = runtime?.Shell || (cmgMode ? CMGUploadShell : isEnterprisePortal ? EnterpriseShell : Layout);
  const selectedMode = (
    canAccessVideoDistribution && searchParams.get('mode') === 'video'
    || (isEditMode && (existingRelease?.distribution_mode || '').toLowerCase() === 'video')
  ) ? 'video' : 'music';
  const isVideoDistribution = selectedMode === 'video';
  const isSimpleUpload = uploadExperience === 'simple' && !isVideoDistribution;
  const shellProps = isEnterprisePortal ? {
    title: isEditMode ? 'Edit Enterprise Release' : isVideoDistribution ? 'Enterprise Video Upload' : 'Enterprise Release Upload',
    subtitle: isEditMode
      ? 'Update release metadata, artists, and assets inside the private portal.'
      : isVideoDistribution
        ? 'Create a video delivery submission from the enterprise workspace.'
        : 'Build a new enterprise release without leaving the private portal.',
    status: 'Enterprise Portal Online',
    labelName: user?.label_name || user?.artist_name || 'Enterprise Portal',
    profileName: user?.label_name || user?.artist_name || 'Enterprise Portal',
    actions: (
      <div className="flex flex-wrap items-center gap-3">
        <Button asChild variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]">
          <Link to="/enterprise/dashboard">
            <Building2 className="mr-2 h-4 w-4" />
            Dashboard
          </Link>
        </Button>
        <Button asChild variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]">
          <Link to="/enterprise/artists">
            <Users className="mr-2 h-4 w-4" />
            Artists
          </Link>
        </Button>
      </div>
    ),
  } : {};
  const videoDistributionPaid = (existingRelease?.video_distribution_payment_status || '').trim().toLowerCase() === 'paid';
  const videoSubmitButtonLabel = 'Submit Video';
  const pageTitle = cmgMode
    ? (isEditMode ? 'Edit CMG Release' : 'CMG Release Upload')
    : isEnterprisePortal
    ? (isEditMode ? 'Edit Enterprise Release' : isVideoDistribution ? 'Enterprise Video Upload' : 'Enterprise Release Upload')
    : (isEditMode ? 'Edit Release' : isVideoDistribution ? 'New Video Distribution' : 'New Release');
  const pageSubtitle = cmgMode
    ? (isEditMode
      ? 'Update this Christian Music Group release before it returns to review.'
      : 'Create a private CMG release draft, attach it to the CMG catalogue, and send it through the normal TRB review flow.')
    : isEnterprisePortal
    ? (isEditMode
      ? 'Update release metadata, artists, and assets inside the private portal.'
      : isVideoDistribution
        ? 'Create a video delivery submission from the enterprise workspace.'
        : 'Build a new enterprise release without leaving the private portal.')
    : (isEditMode
      ? (adminEditMode ? 'Admin edit mode. Changes save for the release owner and existing assets stay attached unless replaced.' : 'Update release metadata, assets, and promo details')
      : isVideoDistribution
        ? 'Prepare a TRB video delivery request'
        : 'Distribute your music to 450+ platforms');
  const modeMusicLabel = cmgMode ? 'CMG Music' : isEnterprisePortal ? 'Enterprise Release' : 'Upload Music';
  const modeVideoLabel = 'TRB Video Coming Soon';
  const bulkUploadLabel = isEnterprisePortal ? 'Enterprise Bulk Import' : 'Bulk Upload';
  const canAccessBulkUpload = hasBulkUploadAccess(user);
  const canAccessAppleMotionArtwork = Boolean(user?.apple_motion_artwork_enabled);

  useEffect(() => {
    if (refreshedEntitlementsRef.current) return;
    refreshedEntitlementsRef.current = true;
    refreshUser().catch((err) => {
      console.error('Failed to refresh upload entitlements:', err);
    });
  }, [refreshUser]);

  // Step 1: Metadata
  const [title, setTitle] = useState('');
  const [genre, setGenre] = useState('');
  const [customGenre, setCustomGenre] = useState('');
  const [secondaryGenre, setSecondaryGenre] = useState('');
  const [customSecondaryGenre, setCustomSecondaryGenre] = useState('');
  const [language, setLanguage] = useState('English');
  const [releaseFormat, setReleaseFormat] = useState('Single');
  const [releaseVersion, setReleaseVersion] = useState('');
  const [releaseDate, setReleaseDate] = useState(null);
  const [releaseTime, setReleaseTime] = useState('00:00');
  const [releaseTimezone, setReleaseTimezone] = useState(defaultReleaseTimezone);
  const [preorderDate, setPreorderDate] = useState('');
  const [releaseInstrumental, setReleaseInstrumental] = useState(false);
  const [licenseType, setLicenseType] = useState('Copyright');
  const [licenseInfo, setLicenseInfo] = useState('');
  const [territories, setTerritories] = useState('Worldwide');
  const [explicit, setExplicit] = useState(false);
  const [sublabelName, setSublabelName] = useState('');
  const [cmgLabels, setCmgLabels] = useState([]);
  const [cmgArtists, setCmgArtists] = useState([]);
  const [cmgLabelId, setCmgLabelId] = useState('');
  const [cmgArtistId, setCmgArtistId] = useState('');
  const [cmgInternalNotes, setCmgInternalNotes] = useState('');
  const [cmgRole, setCmgRole] = useState('');
  const [isTransfer, setIsTransfer] = useState(false);
  const [originalReleaseDate, setOriginalReleaseDate] = useState('');
  const [originalUpc, setOriginalUpc] = useState('');
  const [originalIsrc, setOriginalIsrc] = useState('');
  
  // Step 2: Artists (per-artist socials)
  const [primaryArtists, setPrimaryArtists] = useState([{ 
    name: user?.artist_name || '', 
    isNewArtist: false,
    spotifyUri: '',
    appleId: '',
    showSocials: false,
    instagram: '',
    tiktok: '',
    libraryKey: ''
  }]);
  
  // Step 3: Codes
  const [upc, setUpc] = useState('');
  
  // Step 5: Tracks / assets
  // Upload progress
  const [artworkFile, setArtworkFile] = useState(null);
  const [artworkPreview, setArtworkPreview] = useState(null);
  const [artworkDetails, setArtworkDetails] = useState(null);
  const [motionArtworkEnabled, setMotionArtworkEnabled] = useState(false);
  const [motionArtworkFiles, setMotionArtworkFiles] = useState({ '1x1': null, '3x4': null });
  const [motionArtworkUploadStatus, setMotionArtworkUploadStatus] = useState({});
  const [agreementFile, setAgreementFile] = useState(null);
  const [submissionNotes, setSubmissionNotes] = useState('');
  const [submissionAttachmentFile, setSubmissionAttachmentFile] = useState(null);
  const [tracks, setTracks] = useState([createEmptyTrack(1)]);
  const [activeTrackIndex, setActiveTrackIndex] = useState(0);
  const [activeTrackPanel, setActiveTrackPanel] = useState('information');
  const [trackTabsOrientation, setTrackTabsOrientation] = useState('horizontal');
  const [trackEditorOpen, setTrackEditorOpen] = useState(false);
  const [trackFocusRequest, setTrackFocusRequest] = useState(0);
  const [errorFocusRequest, setErrorFocusRequest] = useState(0);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadPhase, setUploadPhase] = useState('');
  const [audioProcessingTaskIds, setAudioProcessingTaskIds] = useState([]);
  const [audioProcessingMessage, setAudioProcessingMessage] = useState('');
  const artworkRef = useRef(null);
  const motionArtworkRefs = useRef({});
  const bulkAudioRef = useRef(null);
  const audioPollingRef = useRef(null);
  const mobileWorkspaceSectionRefs = useRef({});
  const trackManagerRef = useRef(null);
  const activeTrackEditorRef = useRef(null);
  const workspaceSectionHeadingRef = useRef(null);
  const pendingTrackFocusRef = useRef(false);
  const pendingWorkspaceFocusRef = useRef(false);
  const validationErrorRef = useRef(null);
  const pendingErrorFocusRef = useRef(false);
  const [trackUploadStatus, setTrackUploadStatus] = useState({});
  const [atmosUploadStatus, setAtmosUploadStatus] = useState({});
  const [artworkUploadStatus, setArtworkUploadStatus] = useState({ state: 'idle', message: '' });
  const [agreementUploadStatus, setAgreementUploadStatus] = useState({ state: 'idle', message: '' });
  const [submissionAttachmentUploadStatus, setSubmissionAttachmentUploadStatus] = useState({ state: 'idle', message: '' });
  const [instrumentalAlternateUploadStatus, setInstrumentalAlternateUploadStatus] = useState({});
  const [appleDigitalMasterUploadStatus, setAppleDigitalMasterUploadStatus] = useState({});
  const [collaboratorSplits, setCollaboratorSplits] = useState([]);
  
  const [artistLibrary, setArtistLibrary] = useState([]);
  const [spotifyArtistSearches, setSpotifyArtistSearches] = useState({});
  const spotifyArtistSearchRequestRef = useRef({});
  const canUseReleaseBranding = cmgMode || hasBrandingAccess(user);
  const hasArtistRosterAccess = hasRosterAccess(user);
  const entitlementPlan = getEntitlementPlan(user);
  const hasLimitedDeliveryPlan = entitlementPlan === 'artist';
  const planRules = getPlanComplianceRules(user);
  const canCustomizePlines = planRules.customPlines;
  const lockedImprintName = runtime?.brandName || planRules.imprintName || 'The Record Base';
  const complianceStatus = (user?.compliance_status || (user?.w9_verified ? 'VERIFIED' : 'PENDING') || 'PENDING').toUpperCase();
  const selectedCMGLabel = cmgLabels.find((label) => label.id === cmgLabelId) || null;
  const activeBrandName = cmgMode
    ? (selectedCMGLabel?.name || 'Christian Music Group')
    : canUseReleaseBranding && sublabelName.trim()
    ? sublabelName.trim()
    : lockedImprintName;
  const [rightsCertified, setRightsCertified] = useState(false);
  const [publishConfirmOpen, setPublishConfirmOpen] = useState(false);
  const [assignedArtistKey, setAssignedArtistKey] = useState('');
  const [internalNotes, setInternalNotes] = useState('');
  const [pLine, setPLine] = useState('');
  const [cLine, setCLine] = useState('');
  const [vevoChannelAction, setVevoChannelAction] = useState(() => (searchParams.get('vevoAction') === 'create' ? 'create' : 'existing'));
  const [vevoChannelReference, setVevoChannelReference] = useState('');
  const [videoBetaAcknowledged, setVideoBetaAcknowledged] = useState(false);
  const [priorityReleaseRequested, setPriorityReleaseRequested] = useState(false);
  const [isCoverSong, setIsCoverSong] = useState(false);
  const [deliveryStoreMode, setDeliveryStoreMode] = useState('all_stores');
  const [selectedDeliveryStores, setSelectedDeliveryStores] = useState(allDeliveryStoreIds);
  const [additionalDeliveryServices, setAdditionalDeliveryServices] = useState([]);
  const [additionalDeliveryRights, setAdditionalDeliveryRights] = useState({});
  const [deliveryStoreCatalog, setDeliveryStoreCatalog] = useState(() => deliveryStoreGroups.flatMap((group) => group.stores.map((store) => ({ ...store, group: group.title }))));
  const [storeSelectionOpen, setStoreSelectionOpen] = useState(false);
  const [storeSearch, setStoreSearch] = useState('');
  const [storeListView, setStoreListView] = useState('included');
  const isLegacyFreeRelease = Boolean(hasLimitedDeliveryPlan && existingRelease && !existingRelease.delivery_store_policy);
  const effectiveLimitedDeliveryStoreIds = isLegacyFreeRelease
    ? (existingRelease.selected_delivery_stores || existingRelease.limited_distribution_stores || legacyLimitedDeliveryStoreIds)
    : limitedDeliveryStoreIds;
  const availableDeliveryStoreIds = useMemo(() => deliveryStoreCatalog.map((store) => store.id), [deliveryStoreCatalog]);
  const availableDeliveryStoreLabels = useMemo(() => deliveryStoreCatalog.reduce((labels, store) => ({ ...labels, [store.id]: store.label }), { ...deliveryStoreLabels }), [deliveryStoreCatalog]);
  const hasAnyTrackLyrics = useMemo(
    () => tracks.some((track) => !track.isInstrumental && String(track.lyrics || '').trim()),
    [tracks]
  );
  const existingReleaseStatus = normalizeReleaseWorkflowStatus(existingRelease?.status);
  const editingStoredDraft = existingReleaseStatus === 'draft';
  const releaseNeedsFixes = isReleaseInNeedsFixes(existingRelease);
  const importedEditMode = Boolean(isEditMode && existingRelease?.imported_from_catalog);
  const canSaveAsDraft = !isEditMode || editingStoredDraft;
  const submittedEditMode = Boolean(isEditMode && existingRelease && !editingStoredDraft && !importedEditMode);
  const existingProviderEditMode = Boolean(isEditMode && existingRelease && !existingRelease.toolost_sandbox_test && !existingRelease.sandbox_test_release && (
    existingRelease.provider_edit_original_status || existingRelease.live_at || existingRelease.distributed_at || existingRelease.exported_at
    || existingRelease.toolost_production_export_status === 'submitted'
    || ['live', 'released', 'delivered', 'distributed', 'pending_distribution', 'completed', 'delivery_completed'].includes(existingReleaseStatus)
  ));
  // CMG submits through /releases/{id}/submit, which enforces lyrics + vocals + producer, so check them up front.
  const requireNewTrackCredits = !adminEditMode && !runtime && !importedEditMode && !existingProviderEditMode;
  const primaryAssetFilesLocked = Boolean(
    isEditMode
    && existingRelease
    && (existingRelease.provider_edit_original_status || (!editingStoredDraft && !releaseNeedsFixes))
  );

  useEffect(() => {
    const mediaQuery = window.matchMedia('(min-width: 1024px)');
    const updateOrientation = () => setTrackTabsOrientation(mediaQuery.matches ? 'vertical' : 'horizontal');
    updateOrientation();
    mediaQuery.addEventListener?.('change', updateOrientation);
    return () => mediaQuery.removeEventListener?.('change', updateOrientation);
  }, []);

  useEffect(() => {
    if (hasAnyTrackLyrics) return;
    setAdditionalDeliveryServices((current) => current.includes('lyricfind')
      ? current.filter((serviceId) => serviceId !== 'lyricfind')
      : current);
    setAdditionalDeliveryRights((current) => {
      if (!Object.prototype.hasOwnProperty.call(current, 'lyricfind')) return current;
      const next = { ...current };
      delete next.lyricfind;
      return next;
    });
  }, [hasAnyTrackLyrics]);

  useEffect(() => {
    let active = true;
    releasesAPI.getDeliveryStores().then(({ data }) => {
      if (!active || !Array.isArray(data?.items) || data.items.length === 0) return;
      setDeliveryStoreCatalog(data.items);
    }).catch((err) => console.error('Failed to load delivery store catalog:', err));
    return () => { active = false; };
  }, []);
  const currentVevoChannelAction = (
    (existingRelease?.vevo_channel_action || vevoChannelAction || '').trim().toLowerCase()
  );
  const currentVevoChannelReference = (existingRelease?.vevo_channel_reference || vevoChannelReference || '').trim();
  const currentVevoChannelReviewStatus = (existingRelease?.vevo_channel_review_status || '').trim().toLowerCase();
  const currentVevoChannelPaymentStatus = (existingRelease?.vevo_channel_payment_status || '').trim().toLowerCase();
  const currentUserVevoChannelStatus = (user?.vevo_channel_status || user?.vevo_channel_review_status || '').trim().toLowerCase();
  const currentUserVevoChannelReady = currentUserVevoChannelStatus === 'approved';
  const vevoChannelPaid = (currentVevoChannelPaymentStatus === 'paid') || currentUserVevoChannelReady;
  const vevoChannelReady = !isVideoDistribution
    ? true
    : currentVevoChannelAction === 'existing'
      ? Boolean(currentVevoChannelReference) || currentUserVevoChannelReady
      : currentVevoChannelAction === 'create'
        ? ((currentVevoChannelReviewStatus === 'approved' && (existingRelease?.vevo_channel_payment_status || '').trim().toLowerCase() === 'paid') || currentUserVevoChannelReady)
        : currentUserVevoChannelReady;
  const videoUploadUnlocked = canAccessVideoDistribution && videoDistributionPaid && vevoChannelReady;
  const priorityReleaseActive = (existingRelease?.admin_priority || '').trim().toLowerCase() === 'urgent'
    || (existingRelease?.priority_release_payment_status || '').trim().toLowerCase() === 'paid';
  const asapReleaseIncluded = runtime?.asapReleaseIncluded ?? ASAP_RELEASE_INCLUDED_PLANS.has(entitlementPlan);
  const asapRelease24HourApproval = ASAP_RELEASE_24_HOUR_PLANS.has(entitlementPlan);
  const asapReleasePlanLabel = formatPlanName(entitlementPlan || user?.plan || 'artist');
  const priorityReleaseSelected = priorityReleaseActive || priorityReleaseRequested;
  const reviewQueueDetails = getReviewQueueDetails(user?.account_priority_level, priorityReleaseSelected, entitlementPlan);
  const coverSongLicenseActive = (existingRelease?.cover_song_license_payment_status || '').trim().toLowerCase() === 'paid';
  const videoUploadLockedMessage = !vevoChannelReady
    ? currentVevoChannelAction === 'create'
      ? currentVevoChannelReviewStatus === 'rejected'
        ? 'This TRB Managed Channel request was rejected. Open the TRB Video dashboard to revise the request or create a new one.'
        : currentVevoChannelReviewStatus === 'pending'
          ? 'Your TRB Managed Channel request is waiting on admin approval. Once it is approved, pay the $5 video fee before uploading.'
          : 'Create the TRB Managed Channel in the dashboard first, then pay the $5 video fee before uploading.'
      : 'Set up a TRB Managed Channel in the dashboard first, then pay the $5 video fee before uploading.'
    : 'Each video upload unlocks after the $5 checkout is complete. Finish the draft, then return from the TRB Video dashboard to attach the master file.';
  const [videoFile, setVideoFile] = useState(null);
  const [videoUploadStatus, setVideoUploadStatus] = useState({ state: 'idle', message: '' });

  useEffect(() => {
    setActiveTrackIndex((current) => Math.min(current, Math.max(tracks.length - 1, 0)));
  }, [tracks.length]);

  useEffect(() => {
    if (!pendingTrackFocusRef.current || currentStep !== 5) return undefined;
    pendingTrackFocusRef.current = false;
    const frameId = window.requestAnimationFrame(() => {
      activeTrackEditorRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
      activeTrackEditorRef.current?.focus?.({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [activeTrackIndex, activeTrackPanel, currentStep, error, trackFocusRequest]);

  useEffect(() => {
    if (!pendingErrorFocusRef.current || !error) return undefined;
    pendingErrorFocusRef.current = false;
    const frameId = window.requestAnimationFrame(() => {
      validationErrorRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      validationErrorRef.current?.focus?.({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [currentStep, error, errorFocusRequest]);

  useEffect(() => {
    if (cmgMode && isVideoDistribution) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.set('mode', 'music');
      setSearchParams(nextParams, { replace: true });
      setCurrentStep(1);
    }
  }, [cmgMode, isVideoDistribution, searchParams, setSearchParams]);

  useEffect(() => {
    if (!cmgMode) return;
    const loadCMGUploadContext = async () => {
      try {
        const [labelsRes, artistsRes, summaryRes] = await Promise.all([
          cmgAPI.getLabels(),
          cmgAPI.getArtists(),
          cmgAPI.getSummary(),
        ]);
        const nextLabels = labelsRes.data || [];
        const nextArtists = artistsRes.data || [];
        setCmgRole(summaryRes.data?.viewer?.role || '');
        setCmgLabels(nextLabels);
        setCmgArtists(nextArtists);
        setCmgLabelId((current) => current || nextLabels[0]?.id || '');
        setCmgArtistId((current) => current || '');
      } catch (err) {
        setError(err.response?.data?.detail || 'Unable to load CMG upload settings.');
      }
    };
    loadCMGUploadContext();
  }, [cmgMode]);

  useEffect(() => {
    if (!isVideoDistribution || canAccessVideoDistribution) return;
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('mode', 'music');
    setSearchParams(nextParams, { replace: true });
    setCurrentStep(1);
    setError('Video distribution is available to all non-viewer accounts.');
  }, [canAccessVideoDistribution, isVideoDistribution, searchParams, setSearchParams]);

  const collaboratorTotal = collaboratorSplits.reduce((sum, split) => sum + (Number(split.sharePercent) || 0), 0);
  const ownerShare = Math.max(0, 100 - collaboratorTotal);
  const isSingleRelease = releaseFormat === 'Single';
  const releaseTitleLabel = `${releaseFormat} Title *`;
  const releaseTitlePlaceholder = `Enter ${releaseFormat.toLowerCase()} title`;
  const reviewTitleLabel = `${releaseFormat} Title`;
  const releaseModeTitleLabel = isVideoDistribution ? 'Video Title *' : releaseTitleLabel;
  const releaseModePlaceholder = isVideoDistribution ? 'Enter video title' : releaseTitlePlaceholder;
  const releaseAiDisclosure = useMemo(() => summarizeReleaseAiDisclosure(tracks), [tracks]);
  const aiDisclosureReady = isVideoDistribution || tracks.every(isAiTrackDisclosureComplete);
  const flowSteps = useMemo(() => steps.map((step) => {
    if (!isVideoDistribution) return step;
    if (step.id === 1) {
      return { ...step, description: 'Basic release info + TRB channel setup' };
    }
    if (step.id === 5) {
      return { ...step, name: 'Delivery', description: 'TRB video specs, assets, and delivery checklist' };
    }
    if (step.id === 6) {
      return { ...step, description: 'Video delivery confirmation' };
    }
    return step;
  }), [isVideoDistribution]);
  const activeWorkspaceSections = useMemo(() => {
    if (!isVideoDistribution) return isSimpleUpload ? simpleUploadWorkspaceSections : uploadWorkspaceSections;
    return flowSteps.map((step) => ({
      key: `video-${step.id}`,
      step: step.id,
      parent: 'video',
      parentLabel: 'Video Distribution',
      label: step.name,
      description: step.description,
    }));
  }, [flowSteps, isSimpleUpload, isVideoDistribution]);
  const activeWorkspaceSectionKeys = activeWorkspaceSections.map((section) => section.key);
  const currentWorkspaceSection = activeWorkspaceSections.find((section) => (
    section.step === currentStep
    && (!section.view || section.view === stepFiveView)
  )) || activeWorkspaceSections[0];
  const currentWorkspaceSectionKey = currentWorkspaceSection.key;
  const currentWorkspaceSectionIndex = activeWorkspaceSectionKeys.indexOf(currentWorkspaceSectionKey);
  useEffect(() => {
    if (typeof window === 'undefined' || window.matchMedia('(min-width: 1024px)').matches) return;
    const button = mobileWorkspaceSectionRefs.current[currentWorkspaceSectionKey];
    const nav = button?.parentElement;
    if (!button || !nav) return;
    const leftEdge = button.offsetLeft - 8;
    const rightEdge = button.offsetLeft + button.offsetWidth + 8;
    let nextScrollLeft = nav.scrollLeft;
    if (leftEdge < nav.scrollLeft) {
      nextScrollLeft = leftEdge;
    } else if (rightEdge > nav.scrollLeft + nav.clientWidth) {
      nextScrollLeft = rightEdge - nav.clientWidth;
    }
    if (nextScrollLeft !== nav.scrollLeft) {
      nav.scrollTo({ left: Math.max(0, nextScrollLeft), behavior: 'smooth' });
    }
  }, [currentWorkspaceSectionKey]);
  useEffect(() => {
    if (!pendingWorkspaceFocusRef.current) return undefined;
    pendingWorkspaceFocusRef.current = false;
    const frameId = window.requestAnimationFrame(() => {
      workspaceSectionHeadingRef.current?.focus?.({ preventScroll: true });
      workspaceSectionHeadingRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [currentWorkspaceSectionKey]);
  const effectiveGenre = genre === 'Other' ? customGenre.trim() : genre;
  const effectiveSecondaryGenre = secondaryGenre === 'Other' ? customSecondaryGenre.trim() : secondaryGenre;
  const daysUntilRelease = useMemo(() => {
    if (!releaseDate) return null;
    const releaseDay = new Date(releaseDate);
    releaseDay.setHours(0, 0, 0, 0);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return Math.ceil((releaseDay.getTime() - today.getTime()) / 86400000);
  }, [releaseDate]);
  const readiness = useMemo(() => {
    const releaseFormatTrackCountReady = releaseFormats.includes(releaseFormat) && (
      releaseFormat === 'Single'
        ? tracks.length >= 1 && tracks.length <= 3
        : releaseFormat === 'EP'
          ? tracks.length >= 4 && tracks.length <= 6
          : releaseFormat === 'Album'
            ? tracks.length >= 6
            : tracks.length > 0
    );
    const preorderReady = !preorderDate || !releaseDate || preorderDate <= format(releaseDate, 'yyyy-MM-dd');
    const transferReady = !isTransfer || Boolean(originalReleaseDate && originalUpc.trim() && originalIsrc.trim());
    const releaseMetadataReady = Boolean(
      title.trim()
      && effectiveGenre
      && releaseDate
      && releaseTimezone.trim()
      && releaseFormatTrackCountReady
      && preorderReady
      && transferReady
      && !getMetadataValidationError('Song title', title)
    );
    const licensingReady = licenseTypes.includes(licenseType) && Boolean(territories.trim());
    const primaryArtistsReady = primaryArtists.filter((artist) => artist.name.trim()).length > 0 && primaryArtists.every((artist) => (
      !artist.name.trim()
      || (!getMetadataValidationError('Artist name', artist.name) && (artist.isNewArtist || artist.spotifyUri || artist.appleId))
    ));
    const splitReady = collaboratorTotal <= 100 && collaboratorSplits.every((split) => (
      Boolean(split.email.trim()) && Number(split.sharePercent) > 0
    ));
    const motionArtworkReady = !motionArtworkEnabled || Boolean(
      canAccessAppleMotionArtwork
      && ['1x1', '3x4'].every((aspect) => {
        const file = motionArtworkFiles[aspect];
        const existingAsset = existingRelease?.apple_motion_artwork?.[aspect];
        return (file && !validateMotionArtworkFile(file)) || (!file && existingAsset?.path && existingAsset?.qc_status === 'passed');
      })
    );
    const artworkReady = Boolean(artworkFile || existingRelease?.artwork_path)
      && (!artworkFile || !validateArtworkFile(artworkFile))
      && motionArtworkReady;
    const trackAssetsReady = tracks.length > 0 && tracks.every((track, index) => {
      const trackLanguage = track.language || track.inheritedLanguage || language;
      const tiktokStartReady = !track.tiktokStartTime || /^\d{1,3}:[0-5]\d$/.test(track.tiktokStartTime.trim());
      const appleMasterReady = !(track.appleDigitalMasterFile || track.existingAppleDigitalMasterUrl)
        || /^\S+@\S+\.\S+$/.test((track.appleDigitalMasterEmail || '').trim());
      const atmosReady = !track.atmosEnabled || Boolean(
        track.atmosSourceCertified
        && track.atmosSyncConfirmed
        && (track.atmosFile || track.existingAtmosUrl)
        && (track.atmosFile || track.atmosQcStatus === 'passed')
      );
      return Boolean(
        track.title.trim()
        && !getMetadataValidationError(`Track ${index + 1} title`, track.title)
        && (track.audioFile || track.existingAudioUrl)
        && trackLanguage.trim()
        && tiktokStartReady
        && !(track.isExplicit && track.cleanVersion)
        && appleMasterReady
        && (!track.audioFile || !validateAudioFile(track.audioFile))
        && (!track.instrumentalAlternateFile || !validateAudioFile(track.instrumentalAlternateFile))
        && (!track.appleDigitalMasterFile || !validateAtmosFile(track.appleDigitalMasterFile))
        && (!track.atmosFile || !validateAtmosFile(track.atmosFile))
        && atmosReady
      );
    });
    const deliverySelectionReady = isVideoDistribution
      || hasLimitedDeliveryPlan
      || deliveryStoreMode !== 'manual'
      || selectedDeliveryStores.length > 0;
    const additionalDeliveryRightsReady = isVideoDistribution || additionalDeliveryServices.every(
      (serviceId) => additionalDeliveryRights[serviceId] === true
    );
    const trackWritersReady = tracks.length > 0 && tracks.every((track) => {
      const writers = (track.writers || []).map(normalizeCreditEntry);
      const credits = (track.credits || []).map(normalizeCreditEntry);
      return writers.some((writer) => writer.name.trim() && writer.roles.some((role) => writerRoleSet.has(role.toLowerCase())))
        && writers.every((writer) => {
          const started = writer.name.trim() || writer.roles.length > 0;
          return !started || Boolean(
            writer.name.trim()
            && writer.name.trim().length <= 120
            && writer.roles.some((role) => writerRoleSet.has(role.toLowerCase()))
          );
        })
        && credits.every((credit) => {
          const started = credit.name.trim() || credit.roles.length > 0;
          return !started || Boolean(credit.name.trim() && credit.name.trim().length <= 120 && credit.roles.length > 0);
        });
    });

    return buildReadinessScore({
      releaseMetadataReady,
      primaryArtistsReady,
      splitReady,
      licensingReady,
      artworkReady,
      trackAssetsReady,
      trackWritersReady,
      rightsCertified,
      aiDisclosureReady,
      deliverySelectionReady,
      additionalDeliveryRightsReady,
      distributionMode: isVideoDistribution ? 'video' : 'music',
      videoChannelReady: isVideoDistribution ? vevoChannelReady : true,
      videoBetaAcknowledged,
      videoReady: isVideoDistribution
        ? Boolean(videoFile || existingRelease?.video_path) && (!videoFile || !validateVideoFile(videoFile))
        : true,
      videoDistributionPaid,
    });
  }, [additionalDeliveryRights, additionalDeliveryServices, aiDisclosureReady, artworkFile, canAccessAppleMotionArtwork, collaboratorSplits, collaboratorTotal, deliveryStoreMode, effectiveGenre, existingRelease?.apple_motion_artwork, existingRelease?.artwork_path, existingRelease?.video_path, hasLimitedDeliveryPlan, isTransfer, isVideoDistribution, language, licenseType, motionArtworkEnabled, motionArtworkFiles, originalIsrc, originalReleaseDate, originalUpc, preorderDate, primaryArtists, releaseDate, releaseFormat, releaseTimezone, rightsCertified, selectedDeliveryStores.length, territories, title, tracks, vevoChannelReady, videoBetaAcknowledged, videoDistributionPaid, videoFile]);
  const audioProgressItems = useMemo(() => tracks.map((track, trackIndex) => {
    const status = trackUploadStatus[trackIndex];
    if (!status || !['uploading', 'retrying', 'processing', 'done', 'error'].includes(status.state)) {
      return null;
    }
    const uploadedPercentMatch = String(status.message || '').match(/(\d{1,3})%/);
    const uploadedPercent = uploadedPercentMatch ? Math.min(100, Number(uploadedPercentMatch[1])) : 0;
    const progress = status.state === 'done' || status.state === 'error'
      ? 100
      : status.state === 'processing'
        ? 85
        : status.state === 'retrying'
          ? 10
          : Math.max(5, Math.round(uploadedPercent * 0.7));
    return {
      trackIndex,
      title: track.title?.trim() || `Track ${trackIndex + 1}`,
      state: status.state,
      message: status.message,
      progress,
    };
  }).filter(Boolean), [trackUploadStatus, tracks]);
  const completedAudioTrackCount = audioProgressItems.filter((item) => item.state === 'done').length;
  const failedAudioTrackCount = audioProgressItems.filter((item) => item.state === 'error').length;
  const albumAudioProgress = audioProgressItems.length > 0
    ? Math.round((completedAudioTrackCount / audioProgressItems.length) * 100)
    : 0;
  const currentGuidance = isVideoDistribution && currentStep === 5
    ? {
      eyebrow: 'Video delivery',
      title: 'Prepare the final video package',
      description: 'Attach the approved master and confirm the channel, asset, and delivery requirements before review.',
      tips: [
        'Use the final MP4, MOV, or M4V master associated with this release.',
        'Confirm the selected TRB channel setup and required lead time.',
        'Publishing still sends the request into the TRB review queue before any delivery work starts.',
      ],
    }
    : uploadStepGuidance[currentStep];
  const contextualGuidance = !isVideoDistribution && currentWorkspaceSectionKey === 'artwork'
    ? {
      eyebrow: 'Artwork',
      title: 'Prepare the release cover',
      description: 'Upload the final square cover before moving into release rights and track delivery details.',
      tips: [
        'Use a clean JPG, PNG, or WEBP without store logos or URLs.',
        'TRB normalizes the delivery copy to 3000x3000.',
        'The original artwork stays attached to this release draft.',
      ],
    }
    : currentGuidance;
  const incompleteReadinessChecks = readiness.checks.filter((check) => !check.pass);
  const isParticipantTrackPanel = participantTrackPanels.has(activeTrackPanel);

  const isWorkspaceSectionComplete = (sectionKey) => {
    switch (sectionKey) {
      case 'metadata':
        return Boolean(title.trim() && effectiveGenre && releaseDate && releaseTimezone.trim());
      case 'artists':
        return primaryArtists.some((artist) => artist.name.trim())
          && primaryArtists.every((artist) => !artist.name.trim() || artist.isNewArtist || artist.spotifyUri || artist.appleId);
      case 'artwork':
        return Boolean(artworkFile || existingRelease?.artwork_path);
      case 'codes':
        return licenseTypes.includes(licenseType) && Boolean(territories.trim());
      case 'splits':
        return collaboratorTotal <= 100 && collaboratorSplits.every((split) => (
          Boolean(split.email.trim()) && Number(split.sharePercent) > 0
        ));
      case 'tracks':
        return tracks.length > 0 && tracks.every((track) => (
          Boolean(track.title.trim() && (track.audioFile || track.existingAudioUrl) && trackHasCompleteWriter(track))
        ));
      case 'review':
        return readiness.score === 100;
      default:
        return false;
    }
  };

  const findArtistLibraryMatch = useCallback((name) => {
    const normalized = (name || '').trim().toLowerCase();
    if (!normalized) return null;
    return artistLibrary.find((artist) => (artist.name || '').trim().toLowerCase() === normalized) || null;
  }, [artistLibrary]);

  useEffect(() => {
    const loadArtistLibrary = async () => {
      try {
        const { data } = await releasesAPI.getArtistLibrary();
        setArtistLibrary(Array.isArray(data) ? data : []);
      } catch (err) {
        console.error('Failed to load artist library:', err);
      }
    };

    loadArtistLibrary();
  }, []);

  useEffect(() => {
    if (hasLimitedDeliveryPlan) {
      setDeliveryStoreMode('limited');
      setSelectedDeliveryStores(effectiveLimitedDeliveryStoreIds);
    } else if (deliveryStoreMode === 'limited') {
      setDeliveryStoreMode('all_stores');
      setSelectedDeliveryStores(availableDeliveryStoreIds);
    }
  }, [availableDeliveryStoreIds, deliveryStoreMode, effectiveLimitedDeliveryStoreIds, hasLimitedDeliveryPlan, isLegacyFreeRelease]);

  useEffect(() => {
    const loadReleaseForEdit = async () => {
      if (!isEditMode) return;

      setInitializingEdit(true);
      try {
        const { data } = adminEditMode
          ? await adminAPI.getReleaseForEdit(editingReleaseId)
          : await releasesAPI.getOne(editingReleaseId);
        setExistingRelease(data);
        setUploadExperience(data.upload_mode === 'simple' ? 'simple' : 'normal');
        setMotionArtworkEnabled(Boolean(data.apple_motion_artwork_enabled));
        setMotionArtworkFiles({ '1x1': null, '3x4': null });
        setMotionArtworkUploadStatus(Object.fromEntries(
          ['1x1', '3x4'].map((aspect) => {
            const asset = data.apple_motion_artwork?.[aspect];
            return [aspect, asset?.original_filename
              ? { state: asset.qc_status === 'passed' ? 'done' : 'error', message: `${asset.original_filename} (${asset.qc_status || 'attached'})` }
              : { state: 'idle', message: '' }];
          })
        ));
        setTitle(data.title || '');
        setGenre(data.genre || '');
        setCustomGenre(genres.includes(data.genre || '') ? '' : (data.genre || ''));
        setSecondaryGenre(data.secondary_genre ? (genres.includes(data.secondary_genre) ? data.secondary_genre : 'Other') : '');
        setCustomSecondaryGenre(data.secondary_genre && !genres.includes(data.secondary_genre) ? data.secondary_genre : '');
        setLanguage(data.language || 'English');
        setReleaseFormat(releaseFormats.includes(data.release_format) ? data.release_format : (Array.isArray(data.tracks) && data.tracks.length === 1 ? 'Single' : 'Album'));
        setReleaseVersion(data.release_version || data.version || '');
        setReleaseTime(data.release_time || '00:00');
        setReleaseTimezone(data.release_timezone || data.time_zone || defaultReleaseTimezone);
        setPreorderDate(data.preorder_date || '');
        setReleaseInstrumental(Boolean(data.is_instrumental));
        setLicenseType(data.license_type || 'Copyright');
        setLicenseInfo(data.license_info || '');
        setTerritories(data.territories || 'Worldwide');
        setExplicit(Boolean(data.is_explicit || data.explicit));
        setSubmissionNotes(data.submitter_review_notes || data.submission_notes || '');
        setSublabelName(data.sublabel_name || '');
        setIsTransfer(Boolean(data.is_transfer));
        setOriginalReleaseDate(data.original_release_date || '');
        setOriginalUpc(normalizeStoredUpc(data.original_upc));
        setOriginalIsrc(data.original_isrc || '');
        setUpc(normalizeStoredUpc(data.upc));
        setAssignedArtistKey(data.assigned_artist_key || '');
        setInternalNotes(data.internal_notes || '');
        setPLine(data.p_line || '');
        setCLine(data.c_line || '');
        setVevoChannelAction((data.vevo_channel_action || 'existing').toLowerCase());
        setVevoChannelReference(data.vevo_channel_reference || '');
        setVideoBetaAcknowledged(Boolean(data.video_beta_acknowledged));
        const hydratedDeliveryMode = (data.delivery_store_mode || (data.distribution_target === 'limited' ? 'limited' : 'all_stores')).trim().toLowerCase();
        const hydratedStores = Array.isArray(data.selected_delivery_stores) && data.selected_delivery_stores.length > 0
          ? data.selected_delivery_stores
          : Array.isArray(data.limited_distribution_stores) && data.limited_distribution_stores.length > 0
            ? data.limited_distribution_stores
            : allDeliveryStoreIds;
        setDeliveryStoreMode(hydratedDeliveryMode);
        setSelectedDeliveryStores(hydratedStores);
        const hydratedHasTrackLyrics = (data.tracks || []).some((track) => (
          !Boolean(track.is_instrumental ?? data.is_instrumental)
          && String(track.lyrics || '').trim()
        ));
        const hydratedAdditionalServices = Array.isArray(data.additional_delivery_services)
          ? data.additional_delivery_services.filter((serviceId) => (
              additionalDeliveryOptionIds.has(serviceId)
              && (serviceId !== 'lyricfind' || hydratedHasTrackLyrics)
            ))
          : [];
        const savedAdditionalRights = data.additional_delivery_rights_confirmations || {};
        setAdditionalDeliveryServices(hydratedAdditionalServices);
        setAdditionalDeliveryRights(hydratedAdditionalServices.reduce((rights, serviceId) => ({
          ...rights,
          [serviceId]: savedAdditionalRights[serviceId] === true,
        }), {}));
        setVideoFile(null);
        setAgreementFile(null);
        setSubmissionAttachmentFile(null);
        setVideoUploadStatus(
          data.video_original_filename
            ? { state: 'done', message: `${data.video_original_filename} already attached.` }
            : { state: 'idle', message: '' }
        );
        setAgreementUploadStatus(
          data.agreement_document_original_filename
            ? { state: 'done', message: `${data.agreement_document_original_filename} already attached.` }
            : { state: 'idle', message: '' }
        );
        setSubmissionAttachmentUploadStatus(
          data.submission_attachment_original_filename
            ? { state: 'done', message: `${data.submission_attachment_original_filename} already attached.` }
            : { state: 'idle', message: '' }
        );
        setRightsCertified(Boolean(data.rights_certified));
        setIsCoverSong(Boolean(data.is_cover_song));
        setPriorityReleaseRequested(Boolean(data.priority_release_requested));

        if (data.release_date) {
          const parsedDate = new Date(`${data.release_date}T00:00:00`);
          if (!Number.isNaN(parsedDate.getTime())) {
            setReleaseDate(parsedDate);
          }
        }

        const existingPrimaryArtists = Array.isArray(data.primary_artists_full) && data.primary_artists_full.length > 0
          ? data.primary_artists_full
          : [{ name: user?.artist_name || '', isNewArtist: false }];
        setPrimaryArtists(existingPrimaryArtists.map((artist) => ({
          name: artist.name || '',
          isNewArtist: Boolean(artist.isNewArtist),
          spotifyUri: artist.spotifyUri || '',
          appleId: artist.appleId || '',
          showSocials: Boolean(artist.instagram || artist.tiktok),
          instagram: artist.instagram || '',
          tiktok: artist.tiktok || '',
          libraryKey: '',
        })));

        setCollaboratorSplits((data.collaborator_splits || []).map((split) => ({
          email: split.email || '',
          sharePercent: String(split.share_percent || ''),
        })));

        if (Array.isArray(data.tracks) && data.tracks.length > 0) {
          setTracks(data.tracks.map((track, index) => {
            const hydratedCredits = splitTrackCreditEntries(
              Object.prototype.hasOwnProperty.call(track, 'credits') ? track.credits : data.credits,
              Object.prototype.hasOwnProperty.call(track, 'songwriter_names') ? track.songwriter_names : data.songwriter_names,
              Object.prototype.hasOwnProperty.call(track, 'producers') ? track.producers : data.producers
            );
            return {
              existingTrackId: track.id || null,
              title: track.title || '',
              version: track.version || track.track_version || '',
              isrc: track.isrc && track.isrc !== 'Not Assigned' ? track.isrc : '',
              iswc: track.iswc || '',
              tiktokStartTime: track.tiktok_start_time || track.tiktok_start || '00:30',
              language: Boolean(track.is_instrumental ?? data.is_instrumental) ? 'Instrumental' : (track.language || data.language || 'English'),
              isInstrumental: Boolean(track.is_instrumental ?? data.is_instrumental),
              isExplicit: Boolean(track.is_explicit ?? track.explicit ?? data.is_explicit ?? data.explicit),
              cleanVersion: Boolean(track.clean_version),
              lyrics: typeof track.lyrics === 'string' ? track.lyrics : track.lyrics?.text || track.lyrics?.content || '',
              audioFile: null,
              existingAudioUrl: track.audio_url || '',
              instrumentalAlternateFile: null,
              existingInstrumentalAlternateUrl: track.instrumental_alternate_url || '',
              appleDigitalMasterEmail: track.apple_digital_master_email || '',
              appleDigitalMasterFile: null,
              existingAppleDigitalMasterUrl: track.apple_digital_master_url || '',
              atmosEnabled: Boolean(track.dolby_atmos_enabled),
              atmosFile: null,
              atmosSourceCertified: Boolean(track.atmos_source_certified),
              atmosSyncConfirmed: Boolean(track.atmos_sync_confirmed),
              existingAtmosUrl: track.atmos_audio_url || '',
              atmosQcStatus: track.atmos_qc_status || '',
              atmosQcDetails: track.atmos_qc_details || null,
              ...normalizeAiTrackState(track),
              writers: hydratedCredits.writers,
              credits: hydratedCredits.credits,
              guestContributors: [
              ...((track.primary_artists_full || [])
                .filter((artist) => !((data.primary_artists || []).some((name) => (name || '').trim().toLowerCase() === (artist.name || '').trim().toLowerCase())))
                .map((artist) => createContributorEntry({
                  name: artist.name || '',
                  roleType: 'additional_primary',
                  spotifyUri: artist.spotifyUri || '',
                  appleId: artist.appleId || '',
                  showSocials: Boolean(artist.instagram || artist.tiktok),
                  instagram: artist.instagram || '',
                  tiktok: artist.tiktok || '',
                  libraryKey: '',
                }))),
              ...(
              (track.featured_artists_full || []).length > 0
                ? (track.featured_artists_full || [])
                : ((data.tracks || []).length === 1 ? (data.featured_artists_full || []) : [])
              ).map((artist) => createContributorEntry({
                name: artist.name || '',
                roleType: artist.roleType || artist.role_type || 'featured',
                spotifyUri: artist.spotifyUri || '',
                appleId: artist.appleId || '',
                showSocials: Boolean(artist.instagram || artist.tiktok),
                instagram: artist.instagram || '',
                tiktok: artist.tiktok || '',
                libraryKey: '',
              })),
              ...((Array.isArray(track.remixers)
                ? track.remixers
                : ((data.tracks || []).length === 1 ? (data.remixers || []) : []))
                .map((artist) => createContributorEntry({
                  name: typeof artist === 'object' ? (artist.name || '') : (artist || ''),
                  roleType: 'remixer',
                }))),
              ],
              inheritedGenre: track.genre || data.genre || '',
              inheritedLanguage: track.language || data.language || '',
              inheritedPrimaryArtists: data.primary_artists || [],
              trackNumber: track.track_number || index + 1,
            };
          }));
        }
      } catch (err) {
        setError(err.response?.data?.detail || 'Failed to load release for editing.');
      } finally {
        setInitializingEdit(false);
      }
    };

    loadReleaseForEdit();
  }, [adminEditMode, editingReleaseId, isEditMode, user?.artist_name]);

  useEffect(() => {
    const primaryNames = primaryArtists.filter((artist) => artist.name.trim()).map((artist) => artist.name.trim());
    setTracks((current) => current.map((track) => ({
      ...track,
      inheritedGenre: genre,
      inheritedLanguage: language,
      inheritedPrimaryArtists: primaryNames,
    })));
  }, [genre, language, primaryArtists]);

  useEffect(() => {
    if (!isTransfer) return;
    const normalizedOriginalUpc = originalUpc.trim();
    if (!normalizedOriginalUpc) return;

    setUpc((current) => {
      const trimmedCurrent = (current || '').trim();
      if (trimmedCurrent && trimmedCurrent !== normalizedOriginalUpc) {
        return current;
      }
      return normalizedOriginalUpc;
    });
  }, [isTransfer, originalUpc]);

  useEffect(() => {
    if (!isTransfer || tracks.length !== 1) return;
    const normalizedOriginalIsrc = originalIsrc.trim();
    if (!normalizedOriginalIsrc) return;

    setTracks((current) => {
      if (current.length !== 1) return current;
      const firstTrack = current[0];
      const currentIsrc = (firstTrack?.isrc || '').trim();
      if (currentIsrc && currentIsrc !== normalizedOriginalIsrc) {
        return current;
      }
      return [{ ...firstTrack, isrc: normalizedOriginalIsrc }];
    });
  }, [isTransfer, originalIsrc, tracks.length]);

  useEffect(() => {
    if (isEditMode || artistLibrary.length === 0 || primaryArtists.length === 0) return;

    const firstArtist = primaryArtists[0];
    const alreadyHydrated = Boolean(
      firstArtist?.spotifyUri ||
      firstArtist?.appleId ||
      firstArtist?.instagram ||
      firstArtist?.tiktok ||
      firstArtist?.libraryKey
    );
    if (alreadyHydrated) return;

    const matchedArtist = findArtistLibraryMatch(firstArtist?.name || user?.artist_name || '');
    if (!matchedArtist) return;

    setPrimaryArtists((current) => {
      if (current.length === 0) return current;
      const next = [...current];
      next[0] = {
        ...buildArtistPrefill(matchedArtist, current[0]?.name || user?.artist_name || ''),
        name: current[0]?.name || matchedArtist.name || user?.artist_name || '',
      };
      return next;
    });
  }, [artistLibrary, findArtistLibraryMatch, isEditMode, primaryArtists, user?.artist_name]);

  const loadImageMetadata = (file) => new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new window.Image();
    image.onload = () => {
      resolve({
        image,
        width: image.width,
        height: image.height,
        objectUrl,
      });
    };
    image.onerror = () => reject(new Error('Unable to read artwork dimensions.'));
    image.src = objectUrl;
  });

  const buildNormalizedArtworkFile = async (file, metadata) => {
    const targetSize = 3000;
    const canvas = document.createElement('canvas');
    canvas.width = targetSize;
    canvas.height = targetSize;
    const context = canvas.getContext('2d');

    if (!context) {
      throw new Error('Unable to prepare artwork for upload.');
    }

    const sourceSize = Math.min(metadata.width, metadata.height);
    const sourceX = Math.max(0, Math.floor((metadata.width - sourceSize) / 2));
    const sourceY = Math.max(0, Math.floor((metadata.height - sourceSize) / 2));

    context.drawImage(
      metadata.image,
      sourceX,
      sourceY,
      sourceSize,
      sourceSize,
      0,
      0,
      targetSize,
      targetSize,
    );

    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob((nextBlob) => {
        if (!nextBlob) {
          reject(new Error('Unable to export normalized artwork.'));
          return;
        }
        resolve(nextBlob);
      }, 'image/jpeg', 0.92);
    });

    const normalizedName = `${file.name.replace(/\.[^.]+$/, '') || 'artwork'}-3000x3000.jpg`;
    return new File([blob], normalizedName, { type: 'image/jpeg' });
  };

  const handleArtworkChange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    try {
      setError('');
      const artworkValidationError = validateArtworkFile(file);
      if (artworkValidationError) throw new Error(artworkValidationError);

      const metadata = await loadImageMetadata(file);
      const normalizedFile = await buildNormalizedArtworkFile(file, metadata);
      const normalizedPreview = URL.createObjectURL(normalizedFile);

      URL.revokeObjectURL(metadata.objectUrl);

      setArtworkFile(normalizedFile);
      setArtworkPreview(normalizedPreview);
      setArtworkDetails({
        width: metadata.width,
        height: metadata.height,
        normalizedWidth: 3000,
        normalizedHeight: 3000,
      });
      setArtworkUploadStatus({ state: 'ready', message: 'Artwork ready for upload.' });
    } catch (err) {
      setArtworkFile(null);
      setArtworkPreview(null);
      setArtworkDetails(null);
      setArtworkUploadStatus({ state: 'error', message: err.message || 'Invalid artwork file.' });
      setError(err.message || 'Invalid artwork file.');
    }
  };

  const handleMotionArtworkChange = (aspect, file) => {
    if (!file) return;
    setError('');
    const validationError = validateMotionArtworkFile(file);
    if (validationError) {
      setMotionArtworkFiles((current) => ({ ...current, [aspect]: null }));
      setMotionArtworkUploadStatus((current) => ({
        ...current,
        [aspect]: { state: 'error', message: validationError },
      }));
      setError(validationError);
      return;
    }
    setMotionArtworkFiles((current) => ({ ...current, [aspect]: file }));
    setMotionArtworkUploadStatus((current) => ({
      ...current,
      [aspect]: { state: 'ready', message: `${file.name} ready for technical QC.` },
    }));
  };

  const getMotionArtworkValidationError = () => {
    if (!motionArtworkEnabled) return '';
    if (!canAccessAppleMotionArtwork) return 'Apple Motion Artwork access is not enabled for this account.';
    for (const aspect of ['1x1', '3x4']) {
      const file = motionArtworkFiles[aspect];
      const existingAsset = existingRelease?.apple_motion_artwork?.[aspect];
      if (!file && !existingAsset?.path) return `${aspect === '1x1' ? '1:1' : '3:4'} Apple Motion Artwork is required.`;
      if (file) {
        const validationError = validateMotionArtworkFile(file);
        if (validationError) return `${aspect === '1x1' ? '1:1' : '3:4'}: ${validationError}`;
      } else if (existingAsset?.qc_status !== 'passed') {
        return `${aspect === '1x1' ? '1:1' : '3:4'} Apple Motion Artwork must pass QC.`;
      }
    }
    return '';
  };

  const handleVideoChange = (file) => {
    if (!file) return;
    setError('');
    const videoValidationError = validateVideoFile(file);
    if (videoValidationError) {
      setError(videoValidationError);
      setVideoUploadStatus({ state: 'error', message: videoValidationError });
      return;
    }

    setVideoFile(file);
    setVideoUploadStatus({ state: 'ready', message: `${file.name} queued.` });
  };

  const handleAgreementChange = (file) => {
    if (!file) {
      setAgreementFile(null);
      setAgreementUploadStatus({ state: 'idle', message: '' });
      return;
    }
    setError('');
    const agreementValidationError = validateAgreementFile(file);
    if (agreementValidationError) {
      setAgreementFile(null);
      setAgreementUploadStatus({ state: 'error', message: agreementValidationError });
      setError(agreementValidationError);
      return;
    }

    setAgreementFile(file);
    setAgreementUploadStatus({ state: 'ready', message: `${file.name} queued.` });
  };

  const handleSubmissionAttachmentChange = (file) => {
    if (!file) {
      setSubmissionAttachmentFile(null);
      setSubmissionAttachmentUploadStatus({ state: 'idle', message: '' });
      return;
    }
    setError('');
    const validationError = validateSubmissionAttachmentFile(file);
    if (validationError) {
      setSubmissionAttachmentFile(null);
      setSubmissionAttachmentUploadStatus({ state: 'error', message: validationError });
      setError(validationError);
      return;
    }
    setSubmissionAttachmentFile(file);
    setSubmissionAttachmentUploadStatus({ state: 'ready', message: `${file.name} queued.` });
  };

  const removeSubmissionAttachment = async () => {
    if (!editingReleaseId || !existingRelease?.submission_attachment_path) {
      setSubmissionAttachmentFile(null);
      setSubmissionAttachmentUploadStatus({ state: 'idle', message: '' });
      return;
    }
    try {
      setSubmissionAttachmentUploadStatus({ state: 'uploading', message: 'Removing attachment...' });
      await releasesAPI.deleteSubmissionAttachment(editingReleaseId);
      setExistingRelease((current) => current ? {
        ...current,
        submission_attachment_path: null,
        submission_attachment_url: null,
        submission_attachment_original_filename: null,
      } : current);
      setSubmissionAttachmentFile(null);
      setSubmissionAttachmentUploadStatus({ state: 'done', message: 'Attachment removed.' });
    } catch (err) {
      const message = err.response?.data?.detail || 'Unable to remove the attachment.';
      setSubmissionAttachmentUploadStatus({ state: 'error', message });
      setError(message);
    }
  };

  const handleTrackAudioChange = (index, file) => {
    if (!file) return;
    const audioValidationError = validateAudioFile(file);
    if (audioValidationError) {
      setError(`Track ${index + 1}: ${audioValidationError}`);
      setTrackUploadStatus((current) => ({
        ...current,
        [index]: { state: 'error', message: audioValidationError },
      }));
      return;
    }
    const updatedTracks = [...tracks];
    updatedTracks[index] = { ...updatedTracks[index], audioFile: file };
    setTracks(updatedTracks);
    setTrackUploadStatus((current) => ({
      ...current,
      [index]: { state: 'ready', message: `${file.name} queued.` },
    }));
  };

  const handleTrackAtmosChange = (index, file) => {
    if (!file) return;
    const atmosValidationError = validateAtmosFile(file);
    if (atmosValidationError) {
      setError(`Track ${index + 1}: ${atmosValidationError}`);
      setAtmosUploadStatus((current) => ({
        ...current,
        [index]: { state: 'error', message: atmosValidationError },
      }));
      return;
    }
    const updatedTracks = [...tracks];
    updatedTracks[index] = { ...updatedTracks[index], atmosFile: file, atmosEnabled: true };
    setTracks(updatedTracks);
    setAtmosUploadStatus((current) => ({
      ...current,
      [index]: { state: 'ready', message: `${file.name} queued.` },
    }));
  };

  const handleTrackInstrumentalAlternateChange = (index, file) => {
    if (!file) return;
    const validationError = validateAudioFile(file);
    if (validationError) {
      setError(`Track ${index + 1}: ${validationError}`);
      setInstrumentalAlternateUploadStatus((current) => ({
        ...current,
        [index]: { state: 'error', message: validationError },
      }));
      return;
    }
    updateTrack(index, 'instrumentalAlternateFile', file);
    setInstrumentalAlternateUploadStatus((current) => ({
      ...current,
      [index]: { state: 'ready', message: `${file.name} queued.` },
    }));
  };

  const handleTrackAppleDigitalMasterChange = (index, file) => {
    if (!file) return;
    const validationError = validateAtmosFile(file);
    if (validationError) {
      setError(`Track ${index + 1}: ${validationError}`);
      setAppleDigitalMasterUploadStatus((current) => ({
        ...current,
        [index]: { state: 'error', message: validationError },
      }));
      return;
    }
    updateTrack(index, 'appleDigitalMasterFile', file);
    setAppleDigitalMasterUploadStatus((current) => ({
      ...current,
      [index]: { state: 'ready', message: `${file.name} queued.` },
    }));
  };

  const removeTrackAsset = async (trackIndex, assetType) => {
    const track = tracks[trackIndex];
    const isInstrumentalAlternate = assetType === 'instrumentalAlternate';
    const fileField = isInstrumentalAlternate ? 'instrumentalAlternateFile' : 'appleDigitalMasterFile';
    const urlField = isInstrumentalAlternate ? 'existingInstrumentalAlternateUrl' : 'existingAppleDigitalMasterUrl';
    const setStatus = isInstrumentalAlternate ? setInstrumentalAlternateUploadStatus : setAppleDigitalMasterUploadStatus;
    if (!editingReleaseId || !track?.[urlField]) {
      updateTrack(trackIndex, fileField, null);
      setStatus((current) => ({ ...current, [trackIndex]: { state: 'idle', message: '' } }));
      return;
    }
    try {
      setStatus((current) => ({ ...current, [trackIndex]: { state: 'uploading', message: 'Removing file...' } }));
      if (isInstrumentalAlternate) {
        await releasesAPI.deleteTrackInstrumentalAlternate(editingReleaseId, trackIndex + 1);
      } else {
        await releasesAPI.deleteTrackAppleDigitalMaster(editingReleaseId, trackIndex + 1);
      }
      updateTrackFields(trackIndex, { [fileField]: null, [urlField]: '' });
      setStatus((current) => ({ ...current, [trackIndex]: { state: 'done', message: 'File removed.' } }));
    } catch (err) {
      const message = err.response?.data?.detail || 'Unable to remove the file.';
      setStatus((current) => ({ ...current, [trackIndex]: { state: 'error', message } }));
      setError(message);
    }
  };

  const applyBulkAudioFiles = (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    setError('');

    const invalidFile = files.find((file) => validateAudioFile(file));
    if (invalidFile) {
      setError(validateAudioFile(invalidFile));
      return;
    }

    const { assignments, unmatched } = matchAudioFilesToTracks(files, tracks);
    if (assignments.length === 0) {
      setError('No dropped files matched your current track titles. Rename files to include the track title or number.');
      return;
    }

    setTracks((current) => current.map((track, index) => {
      const assignment = assignments.find((item) => item.trackIndex === index);
      return assignment ? { ...track, audioFile: assignment.file } : track;
    }));
    setTrackUploadStatus((current) => {
      const next = { ...current };
      assignments.forEach(({ file, trackIndex }) => {
        next[trackIndex] = { state: 'ready', message: `${file.name} matched automatically.` };
      });
      return next;
    });
    if (unmatched.length > 0) {
      setError(`These files were not matched: ${unmatched.join(', ')}`);
    }
  };

  const uploadWithRetry = async (uploadFn, onRetryState) => {
    let lastError;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        return await uploadFn(attempt);
      } catch (err) {
        lastError = err;
        if (attempt === 3) break;
        if (onRetryState) onRetryState(attempt);
        await new Promise((resolve) => window.setTimeout(resolve, attempt * 750));
      }
    }
    throw lastError;
  };

  const runWithConcurrency = async (items, limit, worker) => {
    const results = [];
    let nextIndex = 0;
    const workerCount = Math.min(limit, items.length);

    const runWorker = async () => {
      while (nextIndex < items.length) {
        const currentIndex = nextIndex;
        nextIndex += 1;
        results[currentIndex] = await worker(items[currentIndex], currentIndex);
      }
    };

    await Promise.all(Array.from({ length: workerCount }, runWorker));
    return results;
  };

  const clearAudioPolling = useCallback(() => {
    if (audioPollingRef.current) {
      window.clearInterval(audioPollingRef.current);
      audioPollingRef.current = null;
    }
  }, []);

  useEffect(() => clearAudioPolling, [clearAudioPolling]);

  const waitForAudioProcessing = useCallback((tasks) => {
    const uniqueTasks = [...new Map(
      tasks
        .filter((task) => task?.taskId)
        .map((task) => [task.taskId, task])
    ).values()];
    const uniqueTaskIds = uniqueTasks.map((task) => task.taskId);
    if (uniqueTasks.length === 0) return Promise.resolve();

    clearAudioPolling();
    setAudioProcessingTaskIds(uniqueTaskIds);
    setAudioProcessingMessage('Processing Audio...');
    setUploadPhase('Processing Audio...');

    return new Promise((resolve, reject) => {
      let isSettled = false;
      let pollFailures = 0;
      let pollInFlight = false;
      const startedAt = Date.now();

      const finish = (callback, value) => {
        if (isSettled) return;
        isSettled = true;
        clearAudioPolling();
        setAudioProcessingTaskIds([]);
        setAudioProcessingMessage('');
        callback(value);
      };

      const poll = async () => {
        if (pollInFlight || isSettled) return;
        if (Date.now() - startedAt > 10 * 60 * 1000) {
          finish(reject, new Error('Audio processing is taking longer than expected. Your draft was saved, so please check Music and refresh the release status.'));
          return;
        }

        pollInFlight = true;
        try {
          const responses = await Promise.all(uniqueTaskIds.map((taskId) => releasesAPI.getTrackStatus(taskId)));
          pollFailures = 0;
          const statuses = responses.map(({ data }) => data?.status);
          const failedTaskIndex = responses.findIndex(({ data }) => data?.status === 'failed');
          const completedCount = statuses.filter((status) => status === 'success').length;
          setAudioProcessingMessage(`Processing Audio... ${completedCount}/${uniqueTasks.length} complete`);
          setTrackUploadStatus((current) => {
            const next = { ...current };
            responses.forEach(({ data }, responseIndex) => {
              const trackIndex = uniqueTasks[responseIndex].trackIndex;
              if (data?.status === 'success') {
                next[trackIndex] = { state: 'done', message: 'Audio processed successfully.' };
              } else if (data?.status === 'failed') {
                next[trackIndex] = { state: 'error', message: data?.error || 'Audio processing failed.' };
              } else {
                next[trackIndex] = { state: 'processing', message: 'Processing Audio...' };
              }
            });
            return next;
          });
          const failedTask = failedTaskIndex >= 0 ? responses[failedTaskIndex] : null;
          if (failedTask) {
            finish(reject, new Error(failedTask.data?.error || 'Audio processing failed.'));
            return;
          }
          if (statuses.every((status) => status === 'success')) {
            finish(resolve);
          }
        } catch (err) {
          pollFailures += 1;
          if (pollFailures >= 3) {
            finish(reject, new Error('We could not confirm audio processing right now. Your upload was saved, so please check Music and refresh the release status.'));
          }
        } finally {
          pollInFlight = false;
        }
      };

      poll();
      audioPollingRef.current = window.setInterval(poll, 2500);
    });
  }, [clearAudioPolling]);

  const addTrack = () => {
    const primaryNames = primaryArtists.filter((artist) => artist.name.trim()).map((artist) => artist.name.trim());
    setActiveTrackIndex(tracks.length);
    setActiveTrackPanel('information');
    setTracks((current) => [
      ...current,
      {
        ...createEmptyTrack(current.length + 1),
        language,
        isInstrumental: releaseInstrumental,
        isExplicit: explicit,
        lyricsOrigin: releaseInstrumental ? 'instrumental' : 'unknown',
        inheritedGenre: genre,
        inheritedLanguage: language,
        inheritedPrimaryArtists: primaryNames,
      },
    ]);
  };

  const updateTrack = (index, field, value) => {
    const updatedTracks = [...tracks];
    updatedTracks[index] = { ...updatedTracks[index], [field]: value };
    setTracks(updatedTracks);
  };

  const updateTrackFields = (index, updates) => {
    const updatedTracks = [...tracks];
    updatedTracks[index] = { ...updatedTracks[index], ...updates };
    setTracks(updatedTracks);
  };

  const removeTrack = (index) => {
    if (tracks.length === 1) return;
    setTracks(tracks.filter((_, trackIndex) => trackIndex !== index).map((track, trackIndex) => ({
      ...track,
      trackNumber: trackIndex + 1,
    })));
    setActiveTrackIndex((current) => {
      if (current > index) return current - 1;
      if (current === index) return Math.max(0, Math.min(index, tracks.length - 2));
      return current;
    });
    const reindexStatuses = (current) => Object.entries(current).reduce((next, [key, value]) => {
      const statusIndex = Number(key);
      if (statusIndex === index) return next;
      next[statusIndex > index ? statusIndex - 1 : statusIndex] = value;
      return next;
    }, {});
    setTrackUploadStatus(reindexStatuses);
    setAtmosUploadStatus(reindexStatuses);
    setInstrumentalAlternateUploadStatus(reindexStatuses);
    setAppleDigitalMasterUploadStatus(reindexStatuses);
  };

  const addTrackCredit = (trackIndex) => {
    const updatedTracks = [...tracks];
    updatedTracks[trackIndex].credits = [...(updatedTracks[trackIndex].credits || []).map(normalizeCreditEntry), { name: '', roles: [] }];
    setTracks(updatedTracks);
  };

  const updateTrackCredit = (trackIndex, creditIndex, field, value) => {
    const updatedTracks = [...tracks];
    const updatedCredits = [...(updatedTracks[trackIndex].credits || []).map(normalizeCreditEntry)];
    updatedCredits[creditIndex] = { ...updatedCredits[creditIndex], [field]: value };
    updatedTracks[trackIndex].credits = updatedCredits;
    setTracks(updatedTracks);
  };

  const toggleTrackCreditRole = (trackIndex, creditIndex, role) => {
    const updatedTracks = [...tracks];
    const updatedCredits = [...(updatedTracks[trackIndex].credits || []).map(normalizeCreditEntry)];
    const currentRoles = updatedCredits[creditIndex]?.roles || [];
    const nextRoles = currentRoles.includes(role)
      ? currentRoles.filter((entry) => entry !== role)
      : [...currentRoles, role];
    updatedCredits[creditIndex] = { ...updatedCredits[creditIndex], roles: nextRoles };
    updatedTracks[trackIndex].credits = updatedCredits;
    setTracks(updatedTracks);
  };

  const removeTrackCredit = (trackIndex, creditIndex) => {
    const updatedTracks = [...tracks];
    updatedTracks[trackIndex].credits = (updatedTracks[trackIndex].credits || []).filter((_, idx) => idx !== creditIndex);
    setTracks(updatedTracks);
  };

  const addTrackWriter = (trackIndex) => {
    const updatedTracks = [...tracks];
    updatedTracks[trackIndex].writers = [...(updatedTracks[trackIndex].writers || []).map(normalizeCreditEntry), { name: '', roles: [] }];
    setTracks(updatedTracks);
  };

  const updateTrackWriter = (trackIndex, writerIndex, field, value) => {
    const updatedTracks = [...tracks];
    const updatedWriters = [...(updatedTracks[trackIndex].writers || []).map(normalizeCreditEntry)];
    updatedWriters[writerIndex] = { ...updatedWriters[writerIndex], [field]: value };
    updatedTracks[trackIndex].writers = updatedWriters;
    setTracks(updatedTracks);
  };

  const toggleTrackWriterRole = (trackIndex, writerIndex, role) => {
    const updatedTracks = [...tracks];
    const updatedWriters = [...(updatedTracks[trackIndex].writers || []).map(normalizeCreditEntry)];
    const currentRoles = updatedWriters[writerIndex]?.roles || [];
    const nextRoles = currentRoles.includes(role)
      ? currentRoles.filter((entry) => entry !== role)
      : [...currentRoles, role];
    updatedWriters[writerIndex] = { ...updatedWriters[writerIndex], roles: nextRoles };
    updatedTracks[trackIndex].writers = updatedWriters;
    setTracks(updatedTracks);
  };

  const removeTrackWriter = (trackIndex, writerIndex) => {
    const updatedTracks = [...tracks];
    updatedTracks[trackIndex].writers = (updatedTracks[trackIndex].writers || []).filter((_, idx) => idx !== writerIndex);
    setTracks(updatedTracks);
  };

  const addTrackContributor = (trackIndex) => {
    const updatedTracks = [...tracks];
    updatedTracks[trackIndex].guestContributors = [...(updatedTracks[trackIndex].guestContributors || []), createContributorEntry()];
    setTracks(updatedTracks);
  };

  const updateTrackContributor = (trackIndex, contributorIndex, updates) => {
    const updatedTracks = [...tracks];
    const contributors = [...(updatedTracks[trackIndex].guestContributors || [])];
    const current = normalizeContributorEntry(contributors[contributorIndex]);
    contributors[contributorIndex] = { ...current, ...updates };
    updatedTracks[trackIndex].guestContributors = contributors;
    setTracks(updatedTracks);
  };

  const removeTrackContributor = (trackIndex, contributorIndex) => {
    const updatedTracks = [...tracks];
    updatedTracks[trackIndex].guestContributors = (updatedTracks[trackIndex].guestContributors || []).filter((_, idx) => idx !== contributorIndex);
    setTracks(updatedTracks);
  };

  const copyCreditsFromTrackOne = (trackIndex) => {
    if (trackIndex === 0 || !tracks[0]) return;
    const updatedTracks = [...tracks];
    updatedTracks[trackIndex] = {
      ...updatedTracks[trackIndex],
      writers: (tracks[0].writers || []).map((writer) => ({ ...normalizeCreditEntry(writer) })),
      credits: (tracks[0].credits || []).map((credit) => ({ ...normalizeCreditEntry(credit) })),
    };
    setTracks(updatedTracks);
  };

  const primaryArtistLibrary = artistLibrary;
  const savedRosterArtists = artistLibrary.filter((artist) => (artist.types || []).includes('saved'));

  const applySavedPrimaryArtist = (index, artistKey) => {
    const savedArtist = primaryArtistLibrary.find((artist) => artist.key === artistKey);
    if (!savedArtist) return;

    const updated = [...primaryArtists];
    updated[index] = buildArtistPrefill(savedArtist);
    setPrimaryArtists(updated);
  };

  const applySavedTrackContributor = (trackIndex, contributorIndex, artistKey) => {
    const savedArtist = artistLibrary.find((artist) => artist.key === artistKey);
    if (!savedArtist) return;
    const current = normalizeContributorEntry(tracks[trackIndex]?.guestContributors?.[contributorIndex]);
    updateTrackContributor(trackIndex, contributorIndex, {
      ...buildArtistPrefill(savedArtist),
      roleType: current.roleType || 'featured',
    });
  };

  const addPrimaryArtist = () => {
    setPrimaryArtists([...primaryArtists, { name: '', isNewArtist: false, spotifyUri: '', appleId: '', showSocials: false, instagram: '', tiktok: '', libraryKey: '' }]);
  };

  const updatePrimaryArtist = (index, field, value) => {
    const updated = [...primaryArtists];
    updated[index] = { ...updated[index], [field]: value };
    if (field !== 'libraryKey') {
      updated[index].libraryKey = '';
    }
    if (field === 'name') {
      const matchedArtist = findArtistLibraryMatch(value);
      if (matchedArtist) {
        updated[index] = {
          ...buildArtistPrefill(matchedArtist, value),
          name: value,
        };
      }
    }
    // If switching to new artist, clear the URIs
    if (field === 'isNewArtist' && value === true) {
      updated[index].spotifyUri = '';
      updated[index].appleId = '';
    }
    setPrimaryArtists(updated);
  };

  useEffect(() => {
    const timers = [];
    primaryArtists.forEach((artist, index) => {
      const query = artist.name.trim();
      const catalogArtist = findArtistLibraryMatch(query);
      if (artist.isNewArtist || query.length < 2 || catalogArtist) {
        setSpotifyArtistSearches((current) => {
          if (!current[index]) return current;
          const next = { ...current };
          delete next[index];
          return next;
        });
        return;
      }

      const requestId = `${Date.now()}-${index}-${query}`;
      spotifyArtistSearchRequestRef.current[index] = requestId;
      timers.push(window.setTimeout(async () => {
        setSpotifyArtistSearches((current) => ({
          ...current,
          [index]: { ...(current[index] || {}), loading: true, error: '' },
        }));
        try {
          const { data } = await releasesAPI.searchSpotifyTransferCatalog({ kind: 'artists', q: query });
          if (spotifyArtistSearchRequestRef.current[index] !== requestId) return;
          setSpotifyArtistSearches((current) => ({
            ...current,
            [index]: { loading: false, artists: data.artists || [], error: '' },
          }));
        } catch (err) {
          if (spotifyArtistSearchRequestRef.current[index] !== requestId) return;
          setSpotifyArtistSearches((current) => ({
            ...current,
            [index]: { loading: false, artists: [], error: getApiErrorMessage(err, 'Spotify artist search is unavailable.') },
          }));
        }
      }, 350));
    });

    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [artistLibrary, findArtistLibraryMatch, primaryArtists]);

  const selectSpotifyArtist = (index, artist) => {
    if (!artist?.id) return;
    const updated = [...primaryArtists];
    updated[index] = {
      ...updated[index],
      name: artist.name || updated[index].name,
      isNewArtist: false,
      spotifyUri: `spotify:artist:${artist.id}`,
      libraryKey: '',
    };
    setPrimaryArtists(updated);
    setSpotifyArtistSearches((current) => ({
      ...current,
      [index]: { loading: false, artists: [], error: '', selected: artist },
    }));
  };

  const removePrimaryArtist = (index) => {
    setPrimaryArtists(primaryArtists.filter((_, i) => i !== index));
  };

  const addCollaboratorSplit = () => {
    setCollaboratorSplits([...collaboratorSplits, { email: '', sharePercent: '' }]);
  };

  const updateCollaboratorSplit = (index, field, value) => {
    const updated = [...collaboratorSplits];
    updated[index] = { ...updated[index], [field]: value };
    setCollaboratorSplits(updated);
  };

  const removeCollaboratorSplit = (index) => {
    setCollaboratorSplits(collaboratorSplits.filter((_, i) => i !== index));
  };

  const verifySpotifyUri = (uri) => {
    const url = getSpotifyVerificationUrl(uri);
    if (!url) return;
    window.open(url, '_blank');
  };

  const failTrackValidation = (index, message, panel = 'information') => {
    pendingTrackFocusRef.current = true;
    setTrackFocusRequest((current) => current + 1);
    setActiveTrackIndex(index);
    setActiveTrackPanel(panel);
    setTrackEditorOpen(true);
    setStepFiveView('tracks');
    if (currentStep === 6) setCurrentStep(5);
    setError(message);
    return false;
  };

  const failReleaseValidation = (step, message) => {
    pendingErrorFocusRef.current = true;
    setErrorFocusRequest((current) => current + 1);
    if (step === 5) setStepFiveView(isVideoDistribution ? 'tracks' : 'artwork');
    if (currentStep !== step) setCurrentStep(step);
    setError(message);
    return false;
  };

  const validateTrackCreditRequirements = () => {
    for (const [index, track] of tracks.entries()) {
      const trackWriters = (track.writers || []).map(normalizeCreditEntry);
      if (!trackWriters.some((writer) => hasUsableWriterName(writer.name) && writer.roles.some((role) => writerRoleSet.has(role.toLowerCase())))) {
        return failTrackValidation(index, `Track ${index + 1} needs at least one writer name and a Composer or Lyricist role.`, 'writers');
      }
      for (const writer of trackWriters) {
        const hasStartedWriter = writer.name.trim() || writer.roles.length > 0;
        if (!hasStartedWriter) continue;
        if (!writer.name.trim()) return failTrackValidation(index, `Track ${index + 1} has a writer role without a legal name.`, 'writers');
        if (writer.name.trim().length > 120) return failTrackValidation(index, `Track ${index + 1} writer names must be 120 characters or fewer.`, 'writers');
        if (!writer.roles.some((role) => writerRoleSet.has(role.toLowerCase()))) {
          return failTrackValidation(index, `Track ${index + 1} writer ${writer.name.trim()} needs a Composer or Lyricist role.`, 'writers');
        }
      }
      const trackCredits = (track.credits || []).map(normalizeCreditEntry);
      for (const credit of trackCredits) {
        const hasStartedCredit = credit.name.trim() || credit.roles.length > 0;
        if (!hasStartedCredit) continue;
        if (!credit.name.trim()) return failTrackValidation(index, `Track ${index + 1} has a credit role without a name.`, 'credits');
        if (credit.name.trim().length > 120) return failTrackValidation(index, `Track ${index + 1} credit names must be 120 characters or fewer.`, 'credits');
        if (credit.roles.length === 0) return failTrackValidation(index, `Track ${index + 1} credit ${credit.name.trim()} needs at least one role.`, 'credits');
      }
      if (requireNewTrackCredits) {
        const creditedRoles = new Set(trackCredits.filter((credit) => credit.name.trim()).flatMap((credit) => credit.roles));
        if (!track.isInstrumental && !track.lyrics?.trim()) {
          return failTrackValidation(index, `Track ${index + 1} needs lyrics.`, 'lyrics');
        }
        if (!track.isInstrumental && !['Vocalist', 'Background Vocals', 'Choir'].some((role) => creditedRoles.has(role))) {
          return failTrackValidation(index, `Track ${index + 1} needs a named vocals credit.`, 'credits');
        }
        if (!creditedRoles.has('Producer')) {
          return failTrackValidation(index, `Track ${index + 1} needs a named Producer credit.`, 'credits');
        }
      }
    }
    return true;
  };

  const validatePublishRequirements = () => {
    if (!title.trim()) return failReleaseValidation(1, 'Title is required');
    if (!effectiveGenre) return failReleaseValidation(1, 'Genre is required');
    if (!releaseDate) return failReleaseValidation(1, 'Release date is required');
    if (!releaseFormats.includes(releaseFormat)) return failReleaseValidation(1, 'Choose a release format');
    if (releaseFormat === 'Single' && (tracks.length < 1 || tracks.length > 3)) {
      return failReleaseValidation(1, 'Singles must contain 1 to 3 tracks. Choose another release format or adjust the tracklist.');
    }
    if (releaseFormat === 'EP' && (tracks.length < 4 || tracks.length > 6)) {
      return failReleaseValidation(1, 'EPs must contain 4 to 6 tracks. Choose another release format or adjust the tracklist.');
    }
    if (releaseFormat === 'Album' && tracks.length < 6) {
      return failReleaseValidation(1, 'Albums must contain at least 6 tracks. Choose another release format or add tracks.');
    }
    if (!releaseTimezone.trim()) return failReleaseValidation(1, 'Release timezone is required');
    if (!licenseTypes.includes(licenseType)) return failReleaseValidation(3, 'Choose a licensing type');
    if (!territories.trim()) return failReleaseValidation(3, 'Territories are required');
    if (preorderDate && releaseDate && preorderDate > format(releaseDate, 'yyyy-MM-dd')) {
      return failReleaseValidation(1, 'Pre-order date cannot be after the release date');
    }
    if (originalReleaseDate && releaseDate && originalReleaseDate >= format(releaseDate, 'yyyy-MM-dd')) {
      return failReleaseValidation(1, 'Original release date must be before the release date');
    }
    const titleError = getMetadataValidationError('Song title', title);
    if (titleError) return failReleaseValidation(1, titleError);
    if (isTransfer) {
      if (!originalReleaseDate) return failReleaseValidation(1, 'Original release date is required for transfers');
      if (!originalUpc.trim()) return failReleaseValidation(1, 'Original UPC is required for transfers');
      if (!originalIsrc.trim()) return failReleaseValidation(1, 'Original ISRC is required for transfers');
    }
    if (isVideoDistribution) {
      if (!vevoChannelAction) return failReleaseValidation(1, 'Choose whether you already have a YouTube/OAC channel or need TRB to create one.');
      if (vevoChannelAction === 'existing' && !vevoChannelReference.trim()) {
        return failReleaseValidation(1, 'Please add your existing YouTube/OAC channel ID or URL.');
      }
      if (vevoChannelAction === 'create') {
        const releaseDays = Math.floor((new Date(releaseDate).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86400000);
        if (releaseDays < 21) return failReleaseValidation(1, 'TRB Managed Channels must be submitted at least 21 days before the release date.');
      }
    }

    if (primaryArtists.filter((artist) => artist.name.trim()).length === 0) {
      return failReleaseValidation(2, 'At least one primary artist is required');
    }
    for (const artist of primaryArtists) {
      const artistError = getMetadataValidationError('Artist name', artist.name);
      if (artistError) return failReleaseValidation(2, artistError);
      if (!artist.isNewArtist && artist.name.trim() && !artist.spotifyUri && !artist.appleId) {
        return failReleaseValidation(2, `Please provide Spotify URI or Apple ID for "${artist.name}", or mark as new artist`);
      }
    }

    if (collaboratorTotal > 100) return failReleaseValidation(4, 'Collaborator split percentages cannot exceed 100%');
    for (const split of collaboratorSplits) {
      if (!split.email.trim()) return failReleaseValidation(4, 'Each collaborator split needs an email address');
      if (!split.sharePercent || Number(split.sharePercent) <= 0) {
        return failReleaseValidation(4, 'Each collaborator split needs a valid percentage');
      }
    }

    if (isVideoDistribution) {
      if (!vevoChannelReady) return failReleaseValidation(5, 'Set up a TRB Managed Channel in the dashboard before you upload the video.');
      if (videoUploadUnlocked && !videoFile && !existingRelease?.video_path) {
        return failReleaseValidation(5, 'A video file is required for video distribution.');
      }
      if (videoFile) {
        const videoValidationError = validateVideoFile(videoFile);
        if (videoValidationError) return failReleaseValidation(5, videoValidationError);
      }
      return true;
    }

    if (!artworkFile && !existingRelease?.artwork_path) return failReleaseValidation(5, 'Artwork is required');
    if (artworkFile) {
      const artworkValidationError = validateArtworkFile(artworkFile);
      if (artworkValidationError) return failReleaseValidation(5, artworkValidationError);
    }
    const motionArtworkValidationError = getMotionArtworkValidationError();
    if (motionArtworkValidationError) return failReleaseValidation(5, motionArtworkValidationError);
    for (const [index, track] of tracks.entries()) {
      if (!track.title.trim()) return failTrackValidation(index, `Track ${index + 1} title is required`);
      const trackTitleError = getMetadataValidationError(`Track ${index + 1} title`, track.title);
      if (trackTitleError) return failTrackValidation(index, trackTitleError);
      if (!track.audioFile && !track.existingAudioUrl) return failTrackValidation(index, `Track ${index + 1} audio file is required`);
      if (!(track.language || track.inheritedLanguage || language).trim()) return failTrackValidation(index, `Track ${index + 1} language is required`, 'information');
      if (track.tiktokStartTime && !/^\d{1,3}:[0-5]\d$/.test(track.tiktokStartTime.trim())) {
        return failTrackValidation(index, `Track ${index + 1} TikTok start time must use MM:SS, such as 00:30.`, 'information');
      }
      if (track.isExplicit && track.cleanVersion) {
        return failTrackValidation(index, `Track ${index + 1} cannot be marked explicit and clean at the same time.`, 'lyrics');
      }
      if ((track.appleDigitalMasterFile || track.existingAppleDigitalMasterUrl) && !/^\S+@\S+\.\S+$/.test((track.appleDigitalMasterEmail || '').trim())) {
        return failTrackValidation(index, `Track ${index + 1} needs the certified Apple Digital Masters engineer email.`, 'audio');
      }
      if (track.instrumentalAlternateFile) {
        const alternateValidationError = validateAudioFile(track.instrumentalAlternateFile);
        if (alternateValidationError) return failTrackValidation(index, `Track ${index + 1}: ${alternateValidationError}`, 'audio');
      }
      if (track.appleDigitalMasterFile) {
        const appleMasterValidationError = validateAtmosFile(track.appleDigitalMasterFile);
        if (appleMasterValidationError) return failTrackValidation(index, `Track ${index + 1}: ${appleMasterValidationError}`, 'audio');
      }
      if (track.audioFile) {
        const audioValidationError = validateAudioFile(track.audioFile);
        if (audioValidationError) return failTrackValidation(index, `Track ${index + 1}: ${audioValidationError}`);
      }
      if (track.atmosEnabled) {
        if (!track.atmosSourceCertified) return failTrackValidation(index, `Track ${index + 1}: confirm the Atmos file was created from multitracks or stems.`);
        if (!track.atmosSyncConfirmed) return failTrackValidation(index, `Track ${index + 1}: confirm the Atmos file is synced to the stereo master.`);
        if (!track.atmosFile && !track.existingAtmosUrl) return failTrackValidation(index, `Track ${index + 1} needs an ADM BWF WAV file for Dolby Atmos.`);
        if (track.atmosFile) {
          const atmosValidationError = validateAtmosFile(track.atmosFile);
          if (atmosValidationError) return failTrackValidation(index, `Track ${index + 1}: ${atmosValidationError}`);
        }
        if (!track.atmosFile && track.existingAtmosUrl && track.atmosQcStatus !== 'passed') {
          return failTrackValidation(index, `Track ${index + 1} Dolby Atmos QC must pass before submission.`);
        }
      }
    }
    return validateTrackCreditRequirements();
  };

  const validateStep = (step = currentStep, view = stepFiveView) => {
    setError('');
    if (!isVideoDistribution && step === 5 && view === 'tracks' && !validateTrackCreditRequirements()) {
      return false;
    }
    if (step === 6 && !validatePublishRequirements()) {
      return false;
    }
    
    switch (step) {
      case 1:
        if (!title.trim()) { setError('Title is required'); return false; }
        if (!effectiveGenre) { setError('Genre is required'); return false; }
        if (!releaseDate) { setError('Release date is required'); return false; }
        if (!releaseFormats.includes(releaseFormat)) { setError('Choose a release format'); return false; }
        if (!releaseTimezone.trim()) { setError('Release timezone is required'); return false; }
        if (preorderDate && releaseDate && preorderDate > format(releaseDate, 'yyyy-MM-dd')) {
          setError('Pre-order date cannot be after the release date');
          return false;
        }
        if (originalReleaseDate && releaseDate && originalReleaseDate >= format(releaseDate, 'yyyy-MM-dd')) {
          setError('Original release date must be before the release date');
          return false;
        }
        {
          const titleError = getMetadataValidationError('Song title', title);
          if (titleError) { setError(titleError); return false; }
        }
        if (isTransfer) {
          if (!originalReleaseDate) { setError('Original release date is required for transfers'); return false; }
          if (!originalUpc.trim()) { setError('Original UPC is required for transfers'); return false; }
          if (!originalIsrc.trim()) { setError('Original ISRC is required for transfers'); return false; }
        }
        if (isVideoDistribution) {
          if (!vevoChannelAction) {
            setError('Choose whether you already have a YouTube/OAC channel or need TRB to create one.');
            return false;
          }
          if (vevoChannelAction === 'existing' && !vevoChannelReference.trim()) {
            setError('Please add your existing YouTube/OAC channel ID or URL.');
            return false;
          }
          if (vevoChannelAction === 'create' && releaseDate) {
            const releaseDays = Math.floor((new Date(releaseDate).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86400000);
            if (releaseDays < 21) {
              setError('TRB Managed Channels must be submitted at least 21 days before the release date.');
              return false;
            }
          }
        }
        break;
      case 2:
        if (primaryArtists.filter(a => a.name.trim()).length === 0) {
          setError('At least one primary artist is required');
          return false;
        }
        for (const artist of primaryArtists) {
          const artistError = getMetadataValidationError('Artist name', artist.name);
          if (artistError) {
            setError(artistError);
            return false;
          }
        }
        // Validate that existing artists have at least one URI
        for (const artist of primaryArtists) {
          if (!artist.isNewArtist && artist.name.trim() && !artist.spotifyUri && !artist.appleId) {
            setError(`Please provide Spotify URI or Apple ID for "${artist.name}", or mark as new artist`);
            return false;
          }
        }
        break;
      case 3:
        if (!licenseTypes.includes(licenseType)) {
          setError('Choose a licensing type');
          return false;
        }
        if (!territories.trim()) {
          setError('Territories are required');
          return false;
        }
        break;
      case 4:
        if (collaboratorTotal > 100) {
          setError('Collaborator split percentages cannot exceed 100%');
          return false;
        }
        for (const split of collaboratorSplits) {
          if (!split.email.trim()) {
            setError('Each collaborator split needs an email address');
            return false;
          }
          if (!split.sharePercent || Number(split.sharePercent) <= 0) {
            setError('Each collaborator split needs a valid percentage');
            return false;
          }
        }
        break;
      case 5:
        if (isVideoDistribution) {
          if (!vevoChannelReady) {
            setError('Set up a TRB Managed Channel in the dashboard before you upload the video.');
            return false;
          }
          if (videoUploadUnlocked) {
            if (!videoFile && !existingRelease?.video_path) {
              setError('A video file is required for video distribution.');
              return false;
            }
          }
          if (videoFile) {
            const videoValidationError = validateVideoFile(videoFile);
            if (videoValidationError) {
              setError(videoValidationError);
              return false;
            }
          }
          break;
        }
        if (view === 'artwork') {
          if (!artworkFile && !existingRelease?.artwork_path) { setError('Artwork is required'); return false; }
          if (artworkFile) {
            const artworkValidationError = validateArtworkFile(artworkFile);
            if (artworkValidationError) { setError(artworkValidationError); return false; }
          }
          const motionArtworkValidationError = getMotionArtworkValidationError();
          if (motionArtworkValidationError) { setError(motionArtworkValidationError); return false; }
          break;
        }
        for (const [index, track] of tracks.entries()) {
          if (!track.title.trim()) return failTrackValidation(index, `Track ${index + 1} title is required`);
          {
            const trackTitleError = getMetadataValidationError(`Track ${index + 1} title`, track.title);
            if (trackTitleError) return failTrackValidation(index, trackTitleError);
          }
          if (!track.audioFile && !track.existingAudioUrl) return failTrackValidation(index, `Track ${index + 1} audio file is required`);
          if (!(track.language || track.inheritedLanguage || language).trim()) return failTrackValidation(index, `Track ${index + 1} language is required`, 'information');
          if (track.tiktokStartTime && !/^\d{1,3}:[0-5]\d$/.test(track.tiktokStartTime.trim())) {
            return failTrackValidation(index, `Track ${index + 1} TikTok start time must use MM:SS, such as 00:30.`, 'information');
          }
          if (track.isExplicit && track.cleanVersion) {
            return failTrackValidation(index, `Track ${index + 1} cannot be marked explicit and clean at the same time.`, 'lyrics');
          }
          if ((track.appleDigitalMasterFile || track.existingAppleDigitalMasterUrl) && !/^\S+@\S+\.\S+$/.test((track.appleDigitalMasterEmail || '').trim())) {
            return failTrackValidation(index, `Track ${index + 1} needs the certified Apple Digital Masters engineer email.`, 'audio');
          }
          if (track.instrumentalAlternateFile) {
            const alternateValidationError = validateAudioFile(track.instrumentalAlternateFile);
            if (alternateValidationError) return failTrackValidation(index, `Track ${index + 1}: ${alternateValidationError}`, 'audio');
          }
          if (track.appleDigitalMasterFile) {
            const appleMasterValidationError = validateAtmosFile(track.appleDigitalMasterFile);
            if (appleMasterValidationError) return failTrackValidation(index, `Track ${index + 1}: ${appleMasterValidationError}`, 'audio');
          }
          if (track.audioFile) {
            const audioValidationError = validateAudioFile(track.audioFile);
            if (audioValidationError) return failTrackValidation(index, `Track ${index + 1}: ${audioValidationError}`);
          }
          if (track.atmosEnabled) {
            if (!track.atmosSourceCertified) return failTrackValidation(index, `Track ${index + 1}: confirm the Atmos file was created from multitracks or stems.`);
            if (!track.atmosSyncConfirmed) return failTrackValidation(index, `Track ${index + 1}: confirm the Atmos file is synced to the stereo master.`);
            if (!track.atmosFile && !track.existingAtmosUrl) return failTrackValidation(index, `Track ${index + 1} needs an ADM BWF WAV file for Dolby Atmos.`);
            if (track.atmosFile) {
              const atmosValidationError = validateAtmosFile(track.atmosFile);
              if (atmosValidationError) return failTrackValidation(index, `Track ${index + 1}: ${atmosValidationError}`);
            }
            if (!track.atmosFile && track.existingAtmosUrl && track.atmosQcStatus !== 'passed') {
              return failTrackValidation(index, `Track ${index + 1} Dolby Atmos QC must pass before submission.`);
            }
          }
        }
        break;
      default:
        break;
    }
    if (isVideoDistribution && step === 6 && !videoBetaAcknowledged) {
      return failReleaseValidation(6, 'Please acknowledge the video distribution checklist.');
    }
    if (step === 6 && !rightsCertified) {
      return failReleaseValidation(6, 'You must certify that you own all rights to this audio and artwork and agree to the Distribution Terms');
    }
    if (step === 6 && !aiDisclosureReady) {
      return failReleaseValidation(6, 'Complete the AI disclosure for every track made with AI before submitting.');
    }
    if (step === 6 && !isVideoDistribution && !hasLimitedDeliveryPlan && deliveryStoreMode === 'manual' && selectedDeliveryStores.length === 0) {
      return failReleaseValidation(6, 'Choose at least one delivery store or switch back to all-store delivery.');
    }
    if (step === 6 && !isVideoDistribution) {
      const missingRights = additionalDeliveryServices.find((serviceId) => additionalDeliveryRights[serviceId] !== true);
      if (missingRights) {
        const service = additionalDeliveryOptions.find((item) => item.id === missingRights);
        return failReleaseValidation(6, `Confirm the separate rights statement for ${service?.label || 'each additional delivery service'}.`);
      }
    }
    return true;
  };

  const handleNext = async () => {
    if (!validateStep()) return;
    
    if (currentStep === 6) {
      setPublishConfirmOpen(true);
    } else {
      const nextSectionKey = activeWorkspaceSectionKeys[currentWorkspaceSectionIndex + 1];
      if (nextSectionKey) {
        handleStepNavigation(nextSectionKey);
      }
    }
  };

  const handleSimplePublish = () => {
    setError('');
    setSuccessMessage('');
    if (!validateStep(1) || !validateStep(2) || !validateStep(5, 'artwork') || !validateStep(5, 'tracks') || !validateStep(6)) return;
    setCurrentStep(6);
    setPublishConfirmOpen(true);
  };

  const handleStepNavigation = (targetSectionKey) => {
    const normalizedTargetSectionKey = isVideoDistribution && targetSectionKey === 'review'
      ? 'video-6'
      : targetSectionKey;
    const targetSection = activeWorkspaceSections.find((section) => section.key === normalizedTargetSectionKey);
    if (!targetSection || isSubmitting || normalizedTargetSectionKey === currentWorkspaceSectionKey) return;
    pendingWorkspaceFocusRef.current = true;
    setError('');
    setSuccessMessage('');
    if (targetSection.view) setStepFiveView(targetSection.view);
    setCurrentStep(targetSection.step);
  };

  const handleBack = () => {
    const previousSectionKey = activeWorkspaceSectionKeys[currentWorkspaceSectionIndex - 1];
    if (previousSectionKey) handleStepNavigation(previousSectionKey);
  };

  const handleTrackEditorDone = () => {
    setTrackEditorOpen(false);
    window.requestAnimationFrame(() => {
      trackManagerRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
      trackManagerRef.current?.querySelector?.(`[data-testid="track-manager-${activeTrackIndex + 1}"]`)?.focus?.({ preventScroll: true });
    });
  };

  const handleWorkspacePublish = () => {
    if (currentStep !== 6) {
      handleStepNavigation('review');
      return;
    }
    handleNext();
  };

  const handlePublishConfirm = async () => {
    setPublishConfirmOpen(false);
    if (!validateStep()) return;
    await handleSubmit('publish');
  };

  const toggleDeliveryStore = (storeId) => {
    if (hasLimitedDeliveryPlan) return;
    setSelectedDeliveryStores((current) => {
      if (current.includes(storeId)) {
        return current.filter((item) => item !== storeId);
      }
      return [...current, storeId];
    });
  };

  const setManualDeliveryMode = () => {
    if (hasLimitedDeliveryPlan) return;
    setDeliveryStoreMode('manual');
    setSelectedDeliveryStores((current) => (deliveryStoreMode === 'all_stores' || current.length === 0 ? availableDeliveryStoreIds : current));
  };

  const selectedDeliveryStoreLabels = (hasLimitedDeliveryPlan
    ? effectiveLimitedDeliveryStoreIds
    : deliveryStoreMode === 'manual'
      ? selectedDeliveryStores
      : availableDeliveryStoreIds
  ).map((storeId) => availableDeliveryStoreLabels[storeId]).filter(Boolean);

  const renderStoreDeliveryCard = () => {
    if (isVideoDistribution) return null;

    const includedStoreIds = hasLimitedDeliveryPlan
      ? effectiveLimitedDeliveryStoreIds
      : deliveryStoreMode === 'manual' ? selectedDeliveryStores : availableDeliveryStoreIds;
    const query = storeSearch.trim().toLowerCase();
    const visibleStores = deliveryStoreCatalog
      .filter((store) => (storeListView === 'included' ? includedStoreIds.includes(store.id) : !includedStoreIds.includes(store.id)))
      .filter((store) => !query || `${store.label} ${store.group}`.toLowerCase().includes(query));

    return (
      <div className="rounded-xl border border-white/10 bg-surface-elevated p-5">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300"><Store className="h-5 w-5" /></span>
          <div><p className="text-xs uppercase tracking-[0.2em] text-violet-300">Stores / Services</p><h3 className="mt-1 font-semibold text-white">Choose delivery destinations</h3></div>
        </div>

        <div className="mt-5 flex items-start gap-3">
          <Switch aria-label="Manually select stores and services" checked={!hasLimitedDeliveryPlan && deliveryStoreMode === 'manual'} disabled={hasLimitedDeliveryPlan} onCheckedChange={(checked) => checked ? setManualDeliveryMode() : setDeliveryStoreMode('all_stores')} />
          <div><p className="text-sm font-medium text-white">Manually select stores/services</p><p className="mt-1 text-sm text-gray-400">{hasLimitedDeliveryPlan ? 'Manual selection is available on Musician and higher plans.' : 'By default, your release is delivered to every eligible store. Enable this to choose specific destinations.'}</p></div>
        </div>

        <div className="mt-5 flex flex-col gap-4 rounded-xl border border-white/10 bg-black/20 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div><span className="text-3xl font-bold text-violet-300">{includedStoreIds.length}</span><span className="ml-2 text-sm text-gray-400">of {availableDeliveryStoreIds.length} stores included</span></div>
          <Button type="button" variant="outline" onClick={() => setStoreSelectionOpen(true)} className="border-white/10 text-white hover:bg-white/5"><Pencil className="mr-2 h-4 w-4" />{hasLimitedDeliveryPlan ? 'View included stores' : 'Edit selection'}</Button>
        </div>

        <div className={`mt-4 flex items-start gap-3 rounded-xl border px-4 py-3 ${hasLimitedDeliveryPlan ? 'border-amber-400/20 bg-amber-400/10' : 'border-violet-400/20 bg-violet-400/[0.06]'}`}>
          {hasLimitedDeliveryPlan ? <Lock className="mt-0.5 h-4 w-4 text-amber-200" /> : <Store className="mt-0.5 h-4 w-4 text-violet-300" />}
          <div className="text-sm">
            <p className={hasLimitedDeliveryPlan ? 'text-amber-100' : 'text-gray-200'}>{hasLimitedDeliveryPlan ? (isLegacyFreeRelease ? 'This existing release keeps its original free-plan stores.' : 'Free Artist releases include TikTok, Instagram, Facebook, and YouTube/YouTube Music.') : deliveryStoreMode === 'manual' ? `${selectedDeliveryStoreLabels.length} stores selected.` : `All ${availableDeliveryStoreIds.length} eligible stores included.`}</p>
            {hasLimitedDeliveryPlan && <p className="mt-1 text-amber-100/70">Upgrade to Musician to unlock Spotify, Apple Music, and the full store network.</p>}
          </div>
        </div>

        <Dialog open={storeSelectionOpen} onOpenChange={setStoreSelectionOpen}>
          <DialogContent className="max-h-[82vh] overflow-hidden border-white/10 bg-[#101010] text-white sm:max-w-2xl">
            <DialogHeader><DialogTitle>Select Stores / Services</DialogTitle><DialogDescription className="text-gray-400">{includedStoreIds.length} out of {availableDeliveryStoreIds.length} included{hasLimitedDeliveryPlan ? ' · fixed by your current plan' : ''}</DialogDescription></DialogHeader>
            <div className="relative mt-2"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" /><Input value={storeSearch} onChange={(event) => setStoreSearch(event.target.value)} placeholder="Search stores…" className="border-white/10 bg-black/20 pl-10 text-white" /></div>
            <div className="mt-2 grid grid-cols-2 border-b border-white/10">
              {['included', 'excluded'].map((view) => <button key={view} type="button" onClick={() => setStoreListView(view)} className={`border-b-2 px-3 py-3 text-sm capitalize ${storeListView === view ? 'border-violet-400 text-white' : 'border-transparent text-gray-400'}`}>{view} <span className="ml-1 rounded-full bg-white/10 px-2 py-0.5 text-xs">{view === 'included' ? includedStoreIds.length : availableDeliveryStoreIds.length - includedStoreIds.length}</span></button>)}
            </div>
            {!hasLimitedDeliveryPlan && <label className="mt-3 flex items-center gap-3 rounded-lg border border-white/10 p-3 text-sm text-gray-300"><Checkbox checked={deliveryStoreMode === 'all_stores'} onCheckedChange={(checked) => { setDeliveryStoreMode(checked ? 'all_stores' : 'manual'); setSelectedDeliveryStores(availableDeliveryStoreIds); }} />Include all stores</label>}
            <div className="mt-3 max-h-[42vh] space-y-2 overflow-y-auto pr-1">
              {visibleStores.map((store) => {
                const included = includedStoreIds.includes(store.id);
                return <label key={store.id} className={`flex items-center justify-between rounded-lg border px-4 py-3 ${included ? 'border-violet-400/25 bg-violet-400/[0.07]' : 'border-white/10 bg-black/20'} ${hasLimitedDeliveryPlan ? 'cursor-default' : 'cursor-pointer'}`}><span><span className="block text-sm text-white">{store.label}</span><span className="text-xs text-gray-400">{store.group}</span></span><Checkbox checked={included} disabled={hasLimitedDeliveryPlan} onCheckedChange={() => { if (deliveryStoreMode === 'all_stores') { setDeliveryStoreMode('manual'); setSelectedDeliveryStores(availableDeliveryStoreIds.filter((id) => id !== store.id)); } else { toggleDeliveryStore(store.id); } }} /></label>;
              })}
              {visibleStores.length === 0 && <p className="py-10 text-center text-sm text-gray-400">No stores in this view.</p>}
            </div>
            <DialogFooter><Button type="button" onClick={() => setStoreSelectionOpen(false)} className="bg-violet-600 text-white hover:bg-violet-500">Done</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    );
  };

  const renderAdditionalDeliveryCard = () => {
    if (isVideoDistribution || isSimpleUpload) return null;

    const toggleService = (serviceId, checked) => {
      setAdditionalDeliveryServices((current) => (
        checked ? [...new Set([...current, serviceId])] : current.filter((item) => item !== serviceId)
      ));
      if (!checked) {
        setAdditionalDeliveryRights((current) => ({ ...current, [serviceId]: false }));
      }
    };

    return (
      <div className="rounded-xl border border-cyan-400/20 bg-cyan-400/[0.04] p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-cyan-300">Additional Delivery</p>
            <h3 className="mt-1 font-semibold text-white">Optional rights and monetization services</h3>
            <p className="mt-2 text-sm text-gray-400">
              These are separate from standard store delivery. Select each service individually and confirm its rights statement.
              {' '}<a href="https://help.toolost.com/hc/en-us/articles/47160130828948-What-Are-Additional-Deliveries" target="_blank" rel="noreferrer" className="text-cyan-300 underline underline-offset-4">Learn more</a>
            </p>
          </div>
          <Shield className="h-5 w-5 shrink-0 text-cyan-300" />
        </div>

        <div className="mt-5 grid gap-3 lg:grid-cols-2">
          {additionalDeliveryOptions.map((service) => {
            const selected = additionalDeliveryServices.includes(service.id);
            const rightsConfirmed = additionalDeliveryRights[service.id] === true;
            const unavailableWithoutLyrics = service.id === 'lyricfind' && !hasAnyTrackLyrics;
            return (
              <div key={service.id} className={`rounded-xl border p-4 ${selected ? 'border-cyan-400/30 bg-cyan-400/[0.07]' : 'border-white/10 bg-black/20'} ${unavailableWithoutLyrics ? 'opacity-60' : ''}`}>
                <label className={`flex items-start gap-3 ${unavailableWithoutLyrics ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
                  <Checkbox
                    checked={selected}
                    disabled={unavailableWithoutLyrics}
                    onCheckedChange={(checked) => {
                      if (!unavailableWithoutLyrics) toggleService(service.id, checked === true);
                    }}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="block text-sm font-medium text-white">{service.label}</span>
                    <span className="mt-1 block text-xs leading-5 text-gray-400">{service.description}</span>
                    {unavailableWithoutLyrics && (
                      <span className="mt-1 block text-xs leading-5 text-amber-300">Add lyrics to at least one track to request this separate service.</span>
                    )}
                  </span>
                </label>
                {selected && (
                  <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-lg border border-amber-400/20 bg-amber-400/[0.06] p-3">
                    <Checkbox
                      checked={rightsConfirmed}
                      onCheckedChange={(checked) => setAdditionalDeliveryRights((current) => ({ ...current, [service.id]: checked === true }))}
                      className="mt-0.5"
                    />
                    <span className="text-xs leading-5 text-amber-100">
                      {service.terms || `I own or control all master, composition, publishing, sample, beat, lyric, and other rights required for ${service.label}.`}
                    </span>
                  </label>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const startReleaseAddonsCheckout = async (releaseId, { includeCoverLicense = false, includePriority = false } = {}) => {
    setUploadPhase(includeCoverLicense ? 'Starting required cover song checkout...' : 'Starting release add-on checkout...');
    setUploadProgress(95);
    const { data: addonsCheckout } = await paymentsAPI.createReleaseAddonsCheckout(window.location.origin, releaseId, {
      priority_release: includePriority,
      cover_song_license: includeCoverLicense,
    });
    if (!addonsCheckout?.url) {
      throw new Error('Stripe checkout did not return a redirect URL.');
    }
    window.location.href = addonsCheckout.url;
  };

  const handleSubmit = async (mode = 'publish') => {
    const isDraftSave = mode === 'draft';
    setIsSubmitting(true);
    setSubmitMode(mode);
    setError('');
    setSuccessMessage('');
    setAudioProcessingTaskIds([]);
    setAudioProcessingMessage('');
    let createdReleaseId = null;
    const audioTasks = [];
    
    try {
      // Prepare per-artist data
      const primaryData = primaryArtists.filter(a => a.name.trim()).map(a => ({
        name: a.name,
        isNewArtist: a.isNewArtist,
        spotifyUri: a.isNewArtist ? null : (normalizeSpotifyArtistInput(a.spotifyUri) || null),
        appleId: a.isNewArtist ? null : (normalizeAppleArtistInput(a.appleId) || null),
        instagram: a.showSocials ? (a.instagram || null) : null,
        tiktok: a.showSocials ? (a.tiktok || null) : null
      }));
      
      const trackPayload = isVideoDistribution ? [] : tracks.map((track, index) => {
        const trackContributors = (track.guestContributors || [])
          .map((artist) => normalizeContributorEntry(artist))
          .filter((artist) => artist.name?.trim());
        const additionalPrimaryArtists = trackContributors
          .filter((artist) => artist.roleType === 'additional_primary')
          .map((artist) => ({
            name: artist.name.trim(),
            spotifyUri: normalizeSpotifyArtistInput(artist.spotifyUri) || null,
            appleId: normalizeAppleArtistInput(artist.appleId) || null,
            instagram: artist.showSocials ? (artist.instagram || null) : null,
            tiktok: artist.showSocials ? (artist.tiktok || null) : null,
          }));
        const flattenedCredits = flattenCreditEntries([...(track.writers || []), ...(track.credits || [])]);
        const trackProducerNames = flattenedCredits
          .filter((credit) => String(credit.role || '').trim().toLowerCase() === 'producer')
          .map((credit) => String(credit.name || '').trim())
          .filter(Boolean);

        return {
          id: track.existingTrackId || null,
          title: track.title?.trim() || (isDraftSave ? `Track ${index + 1}` : track.title),
          version: (track.version || '').trim() || null,
          isrc: (track.isrc || (isTransfer && tracks.length === 1 ? originalIsrc.trim() : '')) || null,
          iswc: (track.iswc || '').trim() || null,
          tiktok_start_time: (track.tiktokStartTime || '').trim() || '00:30',
          is_instrumental: Boolean(track.isInstrumental),
          is_explicit: Boolean(track.isExplicit),
          clean_version: Boolean(track.cleanVersion),
          lyrics: track.isInstrumental ? null : (track.lyrics || '').trim() || null,
          apple_digital_master_email: (track.appleDigitalMasterEmail || '').trim() || null,
          ai_usage: track.aiUsage || 'none',
          ai_tool: track.aiUsage === 'none' ? null : (track.aiTool || '').trim() || null,
          ai_plan: track.aiUsage === 'none' ? 'none' : track.aiPlan,
          ai_paid_plan_active_at_creation: track.aiUsage === 'none' ? null : Boolean(track.aiPaidPlanActiveAtCreation),
          ai_generated_vocals: Boolean(track.aiGeneratedVocals),
          ai_generated_instrumental: Boolean(track.aiGeneratedInstrumental),
          lyrics_origin: track.lyricsOrigin || 'unknown',
          ai_rights_confirmed: track.aiUsage === 'none' ? false : Boolean(track.aiRightsConfirmed),
          featured_artists: trackContributors
            .filter((artist) => artist.roleType === 'featured')
            .map((artist) => ({
              name: artist.name.trim(),
              spotifyUri: normalizeSpotifyArtistInput(artist.spotifyUri) || null,
              appleId: normalizeAppleArtistInput(artist.appleId) || null,
              instagram: artist.showSocials ? (artist.instagram || null) : null,
              tiktok: artist.showSocials ? (artist.tiktok || null) : null,
            })),
          remixers: Array.from(new Set(trackContributors
            .filter((artist) => artist.roleType === 'remixer')
            .map((artist) => artist.name.trim())
            .filter(Boolean))),
          primary_artists: [...primaryData, ...additionalPrimaryArtists],
          credits: flattenedCredits,
          producers: trackProducerNames,
          songwriter_names: (track.writers || [])
            .map(normalizeCreditEntry)
            .filter((writer) => writer.name.trim() && writer.roles.includes('Composer'))
            .map((writer) => writer.name.trim()),
          genre: track.inheritedGenre || effectiveGenre || (isDraftSave ? 'Unknown' : effectiveGenre),
          language: track.isInstrumental ? 'Instrumental' : (track.language || language),
          dolby_atmos_enabled: Boolean(track.atmosEnabled),
          atmos_source_certified: Boolean(track.atmosEnabled && track.atmosSourceCertified),
          atmos_sync_confirmed: Boolean(track.atmosEnabled && track.atmosSyncConfirmed),
          track_number: index + 1,
        };
      });

      const producerData = Array.from(new Set(
        trackPayload
          .flatMap((track) => track.credits || [])
          .filter((credit) => String(credit.role || '').trim().toLowerCase() === 'producer')
          .map((credit) => String(credit.name || '').trim())
          .filter(Boolean)
      ));
      
      const hasNewArtist = primaryData.some(a => a.isNewArtist);
      const primarySpotifyUri = primaryData.find(a => a.spotifyUri)?.spotifyUri || null;
      const primaryAppleId = primaryData.find(a => a.appleId)?.appleId || null;
      let cmgArtistIdForAssociation = cmgArtistId;
      if (cmgMode && cmgArtistId === '__create_primary__') {
        const primaryName = (primaryData[0]?.name || '').trim();
        if (!primaryName) {
          throw new Error('Add a primary artist before creating a CMG roster artist from this upload.');
        }
        const { data: createdCMGArtist } = await cmgAPI.createArtist({
          name: primaryName,
          label_id: cmgLabelId || null,
          bio: '',
          genre: effectiveGenre,
          city: '',
          image_url: '',
          active: true,
          featured: false,
        });
        cmgArtistIdForAssociation = createdCMGArtist?.id || '';
        setCmgArtistId(cmgArtistIdForAssociation);
      }

      const releaseData = {
        title: title.trim() || (isDraftSave ? 'Untitled Release Draft' : title),
        distribution_mode: isVideoDistribution ? 'video' : 'music',
        release_format: releaseFormat,
        release_version: releaseVersion.trim() || null,
        genre: effectiveGenre || (isDraftSave ? 'Unknown' : effectiveGenre),
        secondary_genre: effectiveSecondaryGenre || null,
        language,
        release_date: releaseDate ? format(releaseDate, 'yyyy-MM-dd') : format(new Date(), 'yyyy-MM-dd'),
        release_time: existingProviderEditMode ? (existingRelease.release_time || '00:00') : releaseTime,
        release_timezone: existingProviderEditMode ? (existingRelease.release_timezone || existingRelease.time_zone || null) : releaseTimezone,
        preorder_date: preorderDate || null,
        is_instrumental: tracks.length > 0 && tracks.every((track) => Boolean(track.isInstrumental)),
        license_type: licenseType,
        license_info: licenseInfo.trim() || null,
        territories: territories.trim() || 'Worldwide',
        sublabel_name: cmgMode ? (selectedCMGLabel?.name || 'Christian Music Group') : canUseReleaseBranding ? (sublabelName.trim() || null) : null,
        is_transfer: isTransfer,
        original_release_date: originalReleaseDate || null,
        original_upc: isTransfer ? (originalUpc.trim() || null) : null,
        original_isrc: isTransfer ? (originalIsrc.trim() || null) : null,
        rights_certified: rightsCertified,
        primary_artists: primaryData,
        featured_artists: [],
        producers: producerData,
        remixers: [],
        spotify_uri: hasNewArtist ? null : primarySpotifyUri,
        apple_uri: hasNewArtist ? null : primaryAppleId,
        upc: (upc || (isTransfer ? originalUpc.trim() : '')) || null,
        generate_codes: false,
        tracks: trackPayload,
        is_cover_song: isCoverSong,
        cover_song_license_requested: isCoverSong,
        priority_release_requested: priorityReleaseSelected,
        apple_motion_artwork_enabled: Boolean(canAccessAppleMotionArtwork && motionArtworkEnabled && !isVideoDistribution),
        ...releaseAiDisclosure,
        collaborator_splits: collaboratorSplits
          .filter((split) => split.email.trim() && Number(split.sharePercent) > 0)
          .map((split) => ({
            email: split.email.trim().toLowerCase(),
            share_percent: Number(split.sharePercent),
          })),
        is_new_artist: hasNewArtist,
        explicit: tracks.some((track) => Boolean(track.isExplicit)),
        is_explicit: tracks.some((track) => Boolean(track.isExplicit)),
        assigned_artist_key: assignedArtistKey || null,
        assigned_artist_name: savedRosterArtists.find((artist) => artist.key === assignedArtistKey)?.name || null,
        internal_notes: internalNotes.trim() || null,
        submitter_review_notes: submissionNotes.trim() || null,
        vevo_channel_action: isVideoDistribution ? vevoChannelAction : null,
        vevo_channel_reference: isVideoDistribution ? (vevoChannelReference.trim() || null) : null,
        video_beta_acknowledged: isVideoDistribution ? videoBetaAcknowledged : null,
        upload_mode: uploadExperience || 'normal',
        save_as_draft: isDraftSave,
        delivery_store_mode: hasLimitedDeliveryPlan ? 'limited' : (deliveryStoreMode === 'manual' ? 'manual' : 'all_stores'),
        selected_delivery_stores: hasLimitedDeliveryPlan
          ? effectiveLimitedDeliveryStoreIds
          : deliveryStoreMode === 'manual'
            ? selectedDeliveryStores
            : [],
        additional_delivery_services: isVideoDistribution
          ? []
          : additionalDeliveryServices.filter((serviceId) => serviceId !== 'lyricfind' || hasAnyTrackLyrics),
        additional_delivery_rights_confirmations: isVideoDistribution
          ? {}
          : Object.fromEntries(Object.entries(additionalDeliveryRights).filter(
              ([serviceId]) => serviceId !== 'lyricfind' || hasAnyTrackLyrics
            )),
        p_line: canCustomizePlines ? pLine.trim() || null : null,
        c_line: canCustomizePlines ? cLine.trim() || null : null,
        defer_review_submission: Boolean(
          isEditMode
          && (editingStoredDraft || releaseNeedsFixes)
        ),
      };

      let releaseId = editingReleaseId;
      if (isEditMode) {
        if (adminEditMode) {
          await adminAPI.updateReleaseForEdit(editingReleaseId, releaseData);
        } else {
          await releasesAPI.update(editingReleaseId, releaseData);
        }
        createdReleaseId = editingReleaseId;
        setReleaseId(editingReleaseId);
      } else {
        const { data: release } = cmgMode
          ? await cmgAPI.createUploadRelease({
              release: releaseData,
              label_id: cmgLabelId || null,
              artist_id: cmgArtistIdForAssociation && cmgArtistIdForAssociation !== '__create_primary__' ? cmgArtistIdForAssociation : null,
              internal_notes: cmgInternalNotes.trim() || null,
            })
          : await releasesAPI.create(releaseData);
        createdReleaseId = release.id;
        releaseId = release.id;
        setReleaseId(release.id);
      }

      if (isVideoDistribution && !canAccessVideoDistribution) {
        throw new Error('Video distribution is available to all non-viewer accounts.');
      }

      if (artworkFile) {
        setUploadPhase('Uploading artwork...');
        setUploadProgress(25);
        setArtworkUploadStatus({ state: 'uploading', message: 'Uploading artwork...' });
        await uploadWithRetry(
          (attempt) => releasesAPI.uploadArtwork(releaseId, artworkFile, (progress) => {
            setUploadProgress(Math.max(10, Math.min(35, progress)));
            setUploadPhase(`Uploading artwork${attempt > 1 ? ` (attempt ${attempt})` : ''}...`);
          }),
          (attempt) => setArtworkUploadStatus({ state: 'retrying', message: `Retrying artwork upload (attempt ${attempt + 1}/3)...` }),
        );
        setArtworkUploadStatus({ state: 'done', message: 'Artwork uploaded.' });
      }

      if (canAccessAppleMotionArtwork && motionArtworkEnabled && !isVideoDistribution) {
        for (const aspect of ['1x1', '3x4']) {
          const motionFile = motionArtworkFiles[aspect];
          if (!motionFile) continue;
          const aspectLabel = aspect === '1x1' ? '1:1' : '3:4';
          setUploadPhase(`Uploading ${aspectLabel} Apple Motion Artwork...`);
          setMotionArtworkUploadStatus((current) => ({
            ...current,
            [aspect]: { state: 'uploading', message: `Uploading ${aspectLabel} file...` },
          }));
          try {
            const { data: motionResult } = await uploadWithRetry(
              (attempt) => releasesAPI.uploadMotionArtwork(releaseId, aspect, motionFile, (progress) => {
                setMotionArtworkUploadStatus((current) => ({
                  ...current,
                  [aspect]: { state: 'uploading', message: `${progress}% uploaded${attempt > 1 ? ` on attempt ${attempt}` : ''}` },
                }));
              }),
              (attempt) => setMotionArtworkUploadStatus((current) => ({
                ...current,
                [aspect]: { state: 'retrying', message: `Retrying upload (${attempt + 1}/3)...` },
              })),
            );
            setMotionArtworkUploadStatus((current) => ({
              ...current,
              [aspect]: { state: 'done', message: motionResult?.message || `${aspectLabel} Motion Artwork passed QC.` },
            }));
          } catch (motionError) {
            const message = motionError.response?.data?.detail || motionError.message || `${aspectLabel} Motion Artwork failed QC.`;
            setMotionArtworkUploadStatus((current) => ({
              ...current,
              [aspect]: { state: 'error', message },
            }));
            throw new Error(`${aspectLabel} Motion Artwork: ${message}`);
          }
        }
      }

      if (isVideoDistribution && videoFile) {
        if (!vevoChannelReady) {
          if (isDraftSave) {
            setVideoUploadStatus({ state: 'idle', message: 'Video file not uploaded yet. Set up the TRB channel before attaching it.' });
          } else {
            throw new Error('Set up a TRB Managed Channel in the dashboard before uploading the video.');
          }
        }
        if (!videoDistributionPaid) {
          if (isDraftSave) {
            setVideoUploadStatus({ state: 'idle', message: 'Video file not uploaded yet. Complete video payment before attaching it.' });
          } else {
            throw new Error('Video payment must be complete before the file can be uploaded.');
          }
        }
        if (vevoChannelReady && videoDistributionPaid) {
          setUploadPhase('Uploading video...');
          setUploadProgress(35);
          setVideoUploadStatus({ state: 'uploading', message: 'Uploading video...' });
          await uploadWithRetry(
            (attempt) => releasesAPI.uploadVideo(releaseId, videoFile, (progress) => {
              setUploadProgress(Math.max(15, Math.min(45, progress)));
              setUploadPhase(`Uploading video${attempt > 1 ? ` (attempt ${attempt})` : ''}...`);
            }),
            (attempt) => setVideoUploadStatus({ state: 'retrying', message: `Retrying video upload (attempt ${attempt + 1}/3)...` }),
          );
          setVideoUploadStatus({ state: 'done', message: 'Video uploaded.' });
        }
      }

      if (agreementFile) {
        setUploadPhase('Uploading agreement...');
        setUploadProgress(40);
        setAgreementUploadStatus({ state: 'uploading', message: 'Uploading agreement...' });
        await uploadWithRetry(
          (attempt) => releasesAPI.uploadAgreementDocument(releaseId, agreementFile, (progress) => {
            setUploadProgress(Math.max(20, Math.min(55, progress)));
            setUploadPhase(`Uploading agreement${attempt > 1 ? ` (attempt ${attempt})` : ''}...`);
          }),
          (attempt) => setAgreementUploadStatus({ state: 'retrying', message: `Retrying agreement upload (attempt ${attempt + 1}/3)...` }),
        );
        setAgreementUploadStatus({ state: 'done', message: 'Agreement uploaded.' });
      }

      if (submissionAttachmentFile) {
        setUploadPhase('Uploading review attachment...');
        setUploadProgress(42);
        setSubmissionAttachmentUploadStatus({ state: 'uploading', message: 'Uploading review attachment...' });
        await uploadWithRetry(
          (attempt) => releasesAPI.uploadSubmissionAttachment(releaseId, submissionAttachmentFile, (progress) => {
            setUploadProgress(Math.max(20, Math.min(55, progress)));
            setUploadPhase(`Uploading review attachment${attempt > 1 ? ` (attempt ${attempt})` : ''}...`);
          }),
          (attempt) => setSubmissionAttachmentUploadStatus({ state: 'retrying', message: `Retrying attachment upload (attempt ${attempt + 1}/3)...` }),
        );
        setSubmissionAttachmentUploadStatus({ state: 'done', message: 'Review attachment uploaded.' });
      }
      
      const audioUploadItems = tracks
        .map((track, trackIndex) => ({ track, trackIndex }))
        .filter(({ track }) => Boolean(track.audioFile));
      if (audioUploadItems.length > 0) {
        let completedAudioUploads = 0;
        setUploadPhase(`Uploading ${audioUploadItems.length} track${audioUploadItems.length === 1 ? '' : 's'}...`);
        setTrackUploadStatus((current) => {
          const next = { ...current };
          audioUploadItems.forEach(({ trackIndex }) => {
            next[trackIndex] = { state: 'uploading', message: 'Waiting to upload...' };
          });
          return next;
        });

        await runWithConcurrency(audioUploadItems, 1, async ({ track, trackIndex }) => {
          setTrackUploadStatus((current) => ({
            ...current,
            [trackIndex]: { state: 'uploading', message: 'Uploading...' },
          }));
          const { data: uploadResult } = await uploadWithRetry(
            (attempt) => releasesAPI.uploadTrackAudio(releaseId, trackIndex + 1, track.audioFile, (progress) => {
              setTrackUploadStatus((current) => ({
                ...current,
                [trackIndex]: { state: 'uploading', message: `${progress}% uploaded${attempt > 1 ? ` on attempt ${attempt}` : ''}` },
              }));
            }),
            (attempt) => setTrackUploadStatus((current) => ({
              ...current,
              [trackIndex]: { state: 'retrying', message: `Retrying upload (${attempt + 1}/3)...` },
            })),
          );
          if (uploadResult?.task_id) {
            audioTasks.push({ taskId: uploadResult.task_id, trackIndex });
          }
          completedAudioUploads += 1;
          setUploadProgress(35 + Math.round((completedAudioUploads / audioUploadItems.length) * 45));
          setTrackUploadStatus((current) => ({
            ...current,
            [trackIndex]: {
              state: uploadResult?.status === 'processing' ? 'processing' : 'done',
              message: uploadResult?.status === 'processing' ? 'Processing Audio...' : 'Uploaded successfully.',
            },
          }));
          return uploadResult;
        });
      }

      await waitForAudioProcessing(audioTasks);
      if (audioTasks.length > 0) {
        setTrackUploadStatus((current) => {
          const next = { ...current };
          audioTasks.forEach(({ trackIndex }) => {
            if (next[trackIndex]?.state === 'processing') {
              next[trackIndex] = { state: 'done', message: 'Audio processed successfully.' };
            }
          });
          return next;
        });
      }

      const atmosUploadItems = tracks
        .map((track, trackIndex) => ({ track, trackIndex }))
        .filter(({ track }) => Boolean(track.atmosEnabled && track.atmosFile));
      if (atmosUploadItems.length > 0) {
        let completedAtmosUploads = 0;
        setUploadPhase(`Uploading ${atmosUploadItems.length} Dolby Atmos file${atmosUploadItems.length === 1 ? '' : 's'}...`);
        setAtmosUploadStatus((current) => {
          const next = { ...current };
          atmosUploadItems.forEach(({ trackIndex }) => {
            next[trackIndex] = { state: 'uploading', message: 'Waiting to upload Dolby Atmos file...' };
          });
          return next;
        });

        await runWithConcurrency(atmosUploadItems, 1, async ({ track, trackIndex }) => {
          setAtmosUploadStatus((current) => ({
            ...current,
            [trackIndex]: { state: 'uploading', message: 'Uploading Dolby Atmos file...' },
          }));
          const { data: atmosResult } = await uploadWithRetry(
            (attempt) => releasesAPI.uploadTrackAtmos(releaseId, trackIndex + 1, track.atmosFile, (progress) => {
              setAtmosUploadStatus((current) => ({
                ...current,
                [trackIndex]: { state: 'uploading', message: `${progress}% uploaded${attempt > 1 ? ` on attempt ${attempt}` : ''}` },
              }));
            }),
            (attempt) => setAtmosUploadStatus((current) => ({
              ...current,
              [trackIndex]: { state: 'retrying', message: `Retrying Dolby Atmos upload (${attempt + 1}/3)...` },
            })),
          );
          if (atmosResult?.qc_status !== 'passed') {
            const reason = atmosResult?.qc_details?.reason || 'Dolby Atmos QC did not pass.';
            setAtmosUploadStatus((current) => ({
              ...current,
              [trackIndex]: { state: 'error', message: reason },
            }));
            throw new Error(`Track ${trackIndex + 1}: ${reason}`);
          }
          completedAtmosUploads += 1;
          setUploadProgress(78 + Math.round((completedAtmosUploads / atmosUploadItems.length) * 10));
          setAtmosUploadStatus((current) => ({
            ...current,
            [trackIndex]: { state: 'done', message: 'Dolby Atmos uploaded and QC passed.' },
          }));
          return atmosResult;
        });
      }

      const instrumentalAlternateUploadItems = tracks
        .map((track, trackIndex) => ({ track, trackIndex }))
        .filter(({ track }) => Boolean(track.instrumentalAlternateFile));
      if (instrumentalAlternateUploadItems.length > 0) {
        let completedUploads = 0;
        setUploadPhase('Uploading instrumental alternates...');
        await runWithConcurrency(instrumentalAlternateUploadItems, 1, async ({ track, trackIndex }) => {
          setInstrumentalAlternateUploadStatus((current) => ({
            ...current,
            [trackIndex]: { state: 'uploading', message: 'Uploading instrumental alternate...' },
          }));
          await uploadWithRetry(
            (attempt) => releasesAPI.uploadTrackInstrumentalAlternate(releaseId, trackIndex + 1, track.instrumentalAlternateFile, (progress) => {
              setInstrumentalAlternateUploadStatus((current) => ({
                ...current,
                [trackIndex]: { state: 'uploading', message: `${progress}% uploaded${attempt > 1 ? ` on attempt ${attempt}` : ''}` },
              }));
            }),
            (attempt) => setInstrumentalAlternateUploadStatus((current) => ({
              ...current,
              [trackIndex]: { state: 'retrying', message: `Retrying upload (${attempt + 1}/3)...` },
            })),
          );
          completedUploads += 1;
          setUploadProgress(88 + Math.round((completedUploads / instrumentalAlternateUploadItems.length) * 5));
          setInstrumentalAlternateUploadStatus((current) => ({
            ...current,
            [trackIndex]: { state: 'done', message: 'Instrumental alternate uploaded.' },
          }));
        });
      }

      const appleDigitalMasterUploadItems = tracks
        .map((track, trackIndex) => ({ track, trackIndex }))
        .filter(({ track }) => Boolean(track.appleDigitalMasterFile));
      if (appleDigitalMasterUploadItems.length > 0) {
        let completedUploads = 0;
        setUploadPhase('Uploading Apple Digital Masters...');
        await runWithConcurrency(appleDigitalMasterUploadItems, 1, async ({ track, trackIndex }) => {
          setAppleDigitalMasterUploadStatus((current) => ({
            ...current,
            [trackIndex]: { state: 'uploading', message: 'Uploading Apple Digital Master...' },
          }));
          await uploadWithRetry(
            (attempt) => releasesAPI.uploadTrackAppleDigitalMaster(
              releaseId,
              trackIndex + 1,
              track.appleDigitalMasterFile,
              track.appleDigitalMasterEmail,
              (progress) => setAppleDigitalMasterUploadStatus((current) => ({
                ...current,
                [trackIndex]: { state: 'uploading', message: `${progress}% uploaded${attempt > 1 ? ` on attempt ${attempt}` : ''}` },
              })),
            ),
            (attempt) => setAppleDigitalMasterUploadStatus((current) => ({
              ...current,
              [trackIndex]: { state: 'retrying', message: `Retrying upload (${attempt + 1}/3)...` },
            })),
          );
          completedUploads += 1;
          setUploadProgress(93 + Math.round((completedUploads / appleDigitalMasterUploadItems.length) * 4));
          setAppleDigitalMasterUploadStatus((current) => ({
            ...current,
            [trackIndex]: { state: 'done', message: 'Apple Digital Master uploaded.' },
          }));
        });
      }

      if (isDraftSave) {
        setUploadPhase('Draft saved');
        setUploadProgress(100);
        setSuccessMessage('Draft saved. You can finish and publish it later from Music.');
        setTimeout(() => {
          navigate(cmgMode ? '/cmgadmin' : (adminEditMode ? adminReturnTo : '/music'), {
            state: { successMessage: 'Draft saved. You can finish and publish it later.' }
          });
        }, 900);
        return;
      }

      if (isEditMode) {
        if (existingRelease?.imported_from_catalog) {
          const importedSaveMessage = adminEditMode
            ? 'Imported release changes saved from admin.'
            : 'Imported release changes saved.';
          setUploadPhase('Changes saved');
          setUploadProgress(100);
          setSuccessMessage(importedSaveMessage);
          setTimeout(() => {
            navigate(adminEditMode ? adminReturnTo : '/music', {
              state: { successMessage: importedSaveMessage }
            });
          }, 900);
          return;
        }
        if (isVideoDistribution) {
          setUploadPhase('Submitting release...');
          setUploadProgress(90);
          let submitResponse = null;
          if (adminEditMode) {
            await adminAPI.resubmitRelease(editingReleaseId);
          } else {
            submitResponse = await releasesAPI.submit(editingReleaseId);
          }
          setUploadPhase('Submission successful');
          setUploadProgress(100);
          const reviewMessage = submitResponse?.data?.message || 'Your video release has been submitted for review.';
          setSuccessMessage(adminEditMode ? 'Release changes saved and resubmitted from admin.' : reviewMessage);
          setTimeout(() => {
            navigate(adminEditMode ? adminReturnTo : (isEnterprisePortal ? '/overview' : '/music'), {
              state: {
                successMessage: adminEditMode ? 'Release changes saved and resubmitted from admin.' : reviewMessage
              }
            });
          }, 1200);
          return;
        }
        if (adminEditMode) {
          setUploadPhase('Resubmitting release...');
          await adminAPI.resubmitRelease(editingReleaseId);
        } else {
          setUploadPhase('Submitting release...');
          try {
            await releasesAPI.submit(editingReleaseId);
          } catch (submitErr) {
            if (submitErr.response?.status === 402 && isCoverSong && !coverSongLicenseActive) {
              const includePriority = !asapReleaseIncluded && !priorityReleaseActive && priorityReleaseRequested;
              await startReleaseAddonsCheckout(editingReleaseId, {
                includeCoverLicense: true,
                includePriority,
              });
              return;
            }
            throw submitErr;
          }
        }
        setUploadProgress(100);
        setSuccessMessage(adminEditMode ? 'Release changes saved and resubmitted from admin.' : 'Release changes saved and sent back into review.');
        setTimeout(() => {
          navigate(adminEditMode ? adminReturnTo : (isEnterprisePortal ? '/overview' : '/music'), {
            state: {
              successMessage: adminEditMode ? 'Release changes saved and resubmitted from admin.' : 'Release changes saved and sent back into review.'
            }
          });
        }, 1200);
        return;
      }

      setUploadPhase('Submitting release...');
      setUploadProgress(90);
      let submitResponse;
      try {
        submitResponse = await releasesAPI.submit(releaseId);
      } catch (submitErr) {
        if (submitErr.response?.status === 402 && isCoverSong && !coverSongLicenseActive) {
          const includePriority = !asapReleaseIncluded && !priorityReleaseActive && priorityReleaseRequested;
          await startReleaseAddonsCheckout(releaseId, {
            includeCoverLicense: true,
            includePriority,
          });
          return;
        }
        throw submitErr;
      }
      const submissionMessage = submitResponse?.data?.message || (
        cmgMode
          ? 'CMG release uploaded privately, attached to CMG, and sent into review.'
          : isEnterprisePortal
            ? 'Release submitted to the label owner QC lane.'
            : 'Successful submission. Your release is now in review and we will email you if action is required.'
      );

      const billablePriorityReleaseRequested = !asapReleaseIncluded && !priorityReleaseActive && priorityReleaseRequested;
      const needsReleaseAddonCheckout = billablePriorityReleaseRequested;
      if (needsReleaseAddonCheckout) {
        try {
          await startReleaseAddonsCheckout(releaseId, {
            includePriority: billablePriorityReleaseRequested,
          });
          return;
        } catch (addonsErr) {
          console.error('Failed to start release add-ons checkout:', addonsErr);
          setError(addonsErr.response?.data?.detail || addonsErr.message || 'Your release was submitted, but the release add-on checkout could not start.');
        }
      }
      
      setUploadPhase('Submission successful');
      setUploadProgress(100);
      setSuccessMessage(submissionMessage);
      
      setTimeout(() => {
        navigate(cmgMode ? '/cmgadmin' : (isEnterprisePortal ? '/overview' : '/music'), {
          state: {
            successMessage: submissionMessage
          }
        });
      }, 1200);
    } catch (err) {
      const fallbackMessage = createdReleaseId
        ? (isVideoDistribution
          ? 'Your video distribution draft was created, but the request did not finish. Please check the saved draft in Music and try again.'
          : 'Your release draft was created, but the upload did not finish. Please check the saved draft in Music and try the remaining upload step again.')
        : 'Failed to create release';
      const apiMessage = getApiErrorMessage(err, fallbackMessage);
      const phasePrefix = uploadPhase ? `${uploadPhase} failed.` : '';
      if (uploadPhase.toLowerCase().includes('track')) {
        setTrackUploadStatus((current) => Object.fromEntries(
          Object.entries(current).map(([key, value]) => [
            key,
            value?.state === 'uploading' || value?.state === 'retrying' || value?.state === 'processing'
              ? { state: 'error', message: apiMessage }
              : value,
          ]),
        ));
      }
      if (uploadPhase.toLowerCase().includes('motion artwork')) {
        setMotionArtworkUploadStatus((current) => Object.fromEntries(
          Object.entries(current).map(([key, value]) => [
            key,
            value?.state === 'uploading' || value?.state === 'retrying'
              ? { state: 'error', message: apiMessage }
              : value,
          ]),
        ));
      } else if (uploadPhase.toLowerCase().includes('artwork')) {
        setArtworkUploadStatus({ state: 'error', message: apiMessage });
      }
      if (uploadPhase.toLowerCase().includes('agreement')) {
        setAgreementUploadStatus({ state: 'error', message: apiMessage });
      }
      if (uploadPhase.toLowerCase().includes('review attachment')) {
        setSubmissionAttachmentUploadStatus({ state: 'error', message: apiMessage });
      }
      if (uploadPhase.toLowerCase().includes('atmos')) {
        setAtmosUploadStatus((current) => Object.fromEntries(
          Object.entries(current).map(([key, value]) => [
            key,
            value?.state === 'uploading' || value?.state === 'retrying'
              ? { state: 'error', message: apiMessage }
              : value,
          ]),
        ));
      }
      if (uploadPhase.toLowerCase().includes('instrumental alternate')) {
        setInstrumentalAlternateUploadStatus((current) => Object.fromEntries(
          Object.entries(current).map(([key, value]) => [
            key,
            value?.state === 'uploading' || value?.state === 'retrying'
              ? { state: 'error', message: apiMessage }
              : value,
          ]),
        ));
      }
      if (uploadPhase.toLowerCase().includes('apple digital master')) {
        setAppleDigitalMasterUploadStatus((current) => Object.fromEntries(
          Object.entries(current).map(([key, value]) => [
            key,
            value?.state === 'uploading' || value?.state === 'retrying'
              ? { state: 'error', message: apiMessage }
              : value,
          ]),
        ));
      }
      setError([phasePrefix, apiMessage].filter(Boolean).join(' '));
    } finally {
      setIsSubmitting(false);
      setSubmitMode('');
    }
  };

  const setDistributionMode = (mode) => {
    if (mode === 'video' && !canAccessVideoDistribution) {
      setError('TRB Video is coming soon.');
      return;
    }
    const nextParams = new URLSearchParams(searchParams);
    if (mode === 'video') {
      nextParams.set('mode', 'video');
    } else {
      nextParams.set('mode', 'music');
    }
    if (editingReleaseId) {
      nextParams.set('releaseId', editingReleaseId);
    }
    setSearchParams(nextParams, { replace: true });
    setCurrentStep(1);
    setStepFiveView('artwork');
    setError('');
  };

  const switchUploadExperience = (nextExperience) => {
    if (nextExperience === uploadExperience || isSubmitting) return;
    setUploadExperience(nextExperience);
    if (nextExperience === 'simple') setActiveTrackPanel('information');
    if (nextExperience === 'simple' && !simpleUploadWorkspaceSections.some((section) => section.key === currentWorkspaceSectionKey)) {
      setCurrentStep(1);
      setStepFiveView('artwork');
    }
    setError('');
    setSuccessMessage('');
  };

  const renderStep = (step = currentStep, options = {}) => {
    const showAllSimpleSections = Boolean(options.showAllSimpleSections);
    switch (step) {
      case 1:
        return (
          <div className="space-y-6">
            {cmgMode && (
              <div className="rounded-lg border border-[#8a641d]/40 bg-[#f4a100]/10 p-5">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#f8c766]">Christian Music Group</p>
                    <h3 className="mt-2 text-lg font-bold text-white">CMG catalogue assignment</h3>
                    <p className="mt-1 text-sm text-gray-300">
                      This release will be created privately in CMG first. Toggle it public from CMG Admin after review.
                    </p>
                  </div>
                  <span className="rounded-full border border-white/10 px-3 py-1 text-xs font-bold text-white/70">
                    Private by default
                  </span>
                </div>
                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <div>
                    <Label className="text-gray-300">CMG Label / Imprint *</Label>
                    <Select value={cmgLabelId || 'none'} onValueChange={(value) => setCmgLabelId(value === 'none' ? '' : value)}>
                      <SelectTrigger aria-label="CMG label or imprint" className="mt-1 bg-surface border-white/10 text-white">
                        <SelectValue placeholder="Select CMG label" />
                      </SelectTrigger>
                      <SelectContent className="bg-surface border-white/10">
                        <SelectItem value="none" className="text-white">Christian Music Group</SelectItem>
                        {cmgLabels.map((label) => (
                          <SelectItem key={label.id} value={label.id} className="text-white">
                            {label.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="mt-1 text-xs text-gray-400">Parent label is Christian Music Group. This sets the imprint/sublabel.</p>
                  </div>
                  <div>
                    <Label className="text-gray-300">CMG Roster Artist</Label>
                    <Select value={cmgArtistId || 'none'} onValueChange={(value) => setCmgArtistId(value === 'none' ? '' : value)}>
                      <SelectTrigger aria-label="CMG roster artist" className="mt-1 bg-surface border-white/10 text-white">
                        <SelectValue placeholder="Optional CMG artist" />
                      </SelectTrigger>
                      <SelectContent className="bg-surface border-white/10">
                        <SelectItem value="none" className="text-white">No roster assignment yet</SelectItem>
                        <SelectItem value="__create_primary__" className="text-white">Create from primary artist on submit</SelectItem>
                        {cmgArtists.map((artist) => (
                          <SelectItem key={artist.id} value={artist.id} className="text-white">
                            {artist.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="mt-1 text-xs text-gray-400">Assign the release to the public CMG roster or create the artist from this upload.</p>
                  </div>
                  <div className="sm:col-span-2">
                    <Label htmlFor="cmgInternalNotes" className="text-gray-300">CMG Internal Notes</Label>
                    <Textarea
                      id="cmgInternalNotes"
                      value={cmgInternalNotes}
                      onChange={(e) => setCmgInternalNotes(e.target.value)}
                      placeholder="Optional CMG-only handoff notes for this release"
                      className="mt-1 h-[92px] bg-surface border-white/10 text-white resize-none"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_minmax(180px,0.45fr)]">
              <div>
                <Label htmlFor="title" className="text-gray-300">{releaseModeTitleLabel}</Label>
                <Input
                  id="title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={releaseModePlaceholder}
                  className="mt-1 bg-surface border-white/10 text-white"
                  data-testid="upload-title"
                />
              </div>
              {!isVideoDistribution && !isSimpleUpload && (
                <div>
                  <Label htmlFor="releaseVersion" className="text-gray-300">Release Version</Label>
                  <Input
                    id="releaseVersion"
                    value={releaseVersion}
                    onChange={(event) => setReleaseVersion(event.target.value)}
                    placeholder="Deluxe, Remastered, Radio Edit"
                    className="mt-1 bg-surface border-white/10 text-white"
                    data-testid="release-version"
                  />
                </div>
              )}
            </div>

            {!isVideoDistribution && (
              <div>
                <Label className="text-gray-300">Release Format *</Label>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="release-format-selector">
                  {releaseFormats.map((formatOption) => (
                    <button
                      key={formatOption}
                      type="button"
                      onClick={() => setReleaseFormat(formatOption)}
                      className={`rounded-lg border px-3 py-3 text-left text-sm transition-colors ${
                        releaseFormat === formatOption
                          ? 'border-[#0070f3] bg-[#0070f3]/15 text-white'
                          : 'border-white/10 bg-surface text-gray-400 hover:border-white/25 hover:text-white'
                      }`}
                      aria-pressed={releaseFormat === formatOption}
                      data-testid={`release-format-${formatOption.toLowerCase()}`}
                    >
                      <span className="block font-medium">{formatOption}</span>
                      <span className="mt-1 block text-[11px] text-gray-400">
                        {formatOption === 'Single' ? '1–3 tracks' : formatOption === 'EP' ? '4–6 tracks' : formatOption === 'Album' ? '6+ tracks' : 'Various artists'}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid gap-6 sm:grid-cols-3">
              <div>
                <Label className="text-gray-300">Genre *</Label>
                <Select value={genre} onValueChange={(value) => {
                  setGenre(value);
                  if (value !== 'Other') setCustomGenre('');
                }}>
                  <SelectTrigger aria-label="Genre" className="mt-1 bg-surface border-white/10 text-white" data-testid="upload-genre">
                    <SelectValue placeholder="Select genre" />
                  </SelectTrigger>
                  <SelectContent className="bg-surface border-white/10">
                    {genres.map((g) => (
                      <SelectItem key={g} value={g} className="text-white hover:bg-white/10">
                        {g}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {genre === 'Other' && (
                  <div className="mt-3">
                    <Label className="text-gray-400 text-sm">Custom Genre</Label>
                    <Input
                      value={customGenre}
                      onChange={(e) => setCustomGenre(e.target.value)}
                      placeholder="Enter any genre"
                      className="mt-1 bg-surface border-white/10 text-white"
                      data-testid="upload-custom-genre"
                    />
                  </div>
                )}
                <p className="text-xs text-gray-400 mt-2">
                  If your genre is not listed, choose `Other` and type exactly what fits your music.
                </p>
              </div>

              {!isSimpleUpload && <div>
                <Label className="text-gray-300">Secondary Genre</Label>
                <Select value={secondaryGenre} onValueChange={(value) => {
                  setSecondaryGenre(value);
                  if (value !== 'Other') setCustomSecondaryGenre('');
                }}>
                  <SelectTrigger aria-label="Secondary genre" className="mt-1 bg-surface border-white/10 text-white" data-testid="upload-secondary-genre">
                    <SelectValue placeholder="Select secondary genre" />
                  </SelectTrigger>
                  <SelectContent className="bg-surface border-white/10">
                    {genres.map((g) => (
                      <SelectItem key={g} value={g} className="text-white hover:bg-white/10">
                        {g}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {secondaryGenre === 'Other' && (
                  <div className="mt-3">
                    <Label className="text-gray-400 text-sm">Custom Secondary Genre</Label>
                    <Input
                      value={customSecondaryGenre}
                      onChange={(e) => setCustomSecondaryGenre(e.target.value)}
                      placeholder="Enter secondary genre"
                      className="mt-1 bg-surface border-white/10 text-white"
                      data-testid="upload-custom-secondary-genre"
                    />
                  </div>
                )}
              </div>}

              <div>
                <Label className="text-gray-300">Language</Label>
                <Select value={language} onValueChange={setLanguage}>
                  <SelectTrigger aria-label="Release language" className="mt-1 bg-surface border-white/10 text-white" data-testid="upload-language">
                    <SelectValue placeholder="Select language" />
                  </SelectTrigger>
                  <SelectContent className="bg-surface border-white/10">
                    {languages.map((l) => (
                      <SelectItem key={l} value={l} className="text-white hover:bg-white/10">
                        {l}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {isVideoDistribution && (
              <div className="rounded-lg border border-white/10 bg-surface-elevated p-5 space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff]">Video distribution</p>
                    <p className="text-sm text-gray-400 mt-1">
                      Set your TRB Managed Channel details here, then continue to payment.
                    </p>
                  </div>
                  {vevoChannelPaid && (
                    <div className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-200">
                      {currentVevoChannelReviewStatus === 'approved' || currentUserVevoChannelReady
                        ? 'TRB channel paid and approved'
                        : 'TRB setup fee paid'}
                    </div>
                  )}
                </div>

                <RadioGroup
                  value={vevoChannelAction}
                  onValueChange={setVevoChannelAction}
                  className="grid gap-3 sm:grid-cols-2"
                >
                  <div className="flex items-start gap-3 rounded-lg border border-white/10 bg-surface p-3">
                    <RadioGroupItem value="existing" id="vevo-existing" className="mt-1" />
                    <label htmlFor="vevo-existing" className="cursor-pointer">
                      <p className="text-sm text-white font-medium">I already have a YouTube/OAC channel</p>
                      <p className="text-xs text-gray-400 mt-1">Use this if the channel is already set up.</p>
                    </label>
                  </div>
                  <div className="flex items-start gap-3 rounded-lg border border-white/10 bg-surface p-3">
                    <RadioGroupItem value="create" id="vevo-create" className="mt-1" />
                    <label htmlFor="vevo-create" className="cursor-pointer">
                      <p className="text-sm text-white font-medium">Create a TRB Managed Channel</p>
                      <p className="text-xs text-gray-400 mt-1">Pick this if TRB should create and manage the channel.</p>
                    </label>
                  </div>
                </RadioGroup>

                {vevoChannelAction === 'existing' ? (
                  <div>
                    <Label htmlFor="vevoChannelReference" className="text-gray-300">YouTube/OAC channel ID or URL</Label>
                    <Input
                      id="vevoChannelReference"
                      value={vevoChannelReference}
                      onChange={(e) => setVevoChannelReference(e.target.value)}
                      placeholder="Paste your existing YouTube or OAC channel reference"
                      className="mt-1 bg-surface border-white/10 text-white"
                      data-testid="vevo-channel-reference"
                    />
                    {vevoChannelPaid && (
                      <p className="mt-2 text-xs text-emerald-300">
                        This release already has a paid TRB channel setup on file.
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="rounded-lg border border-white/10 bg-surface p-4 text-sm text-gray-300">
                    <p className="font-semibold text-white">New channel timing</p>
                    <p className="mt-1">
                      TRB Managed Channels must be submitted at least 21 days before your release date. Existing YouTube/OAC channels need at least 10 business days.
                    </p>
                    {vevoChannelPaid && (
                      <p className="mt-3 text-xs text-emerald-300">
                        Your TRB channel setup fee is already paid, so this release is linked to an approved setup request.
                      </p>
                    )}
                  </div>
                )}

              </div>
            )}

            {!cmgMode && canUseReleaseBranding && !isSimpleUpload && (
              <div>
                <Label htmlFor="sublabelName" className="text-gray-300">Sublabel / Imprint</Label>
                <Input
                  id="sublabelName"
                  value={sublabelName}
                  onChange={(e) => setSublabelName(e.target.value)}
                  placeholder="Optional sublabel for this release"
                  className="mt-1 bg-surface border-white/10 text-white"
                  data-testid="upload-sublabel-name"
                />
                <p className="text-xs text-gray-400 mt-1">
                  Optional. Use this if the release should go out under a sublabel instead of your main label.
                </p>
              </div>
            )}

            {hasArtistRosterAccess && !isSimpleUpload && (
              <div className="grid sm:grid-cols-2 gap-6">
                <div>
                  <Label className="text-gray-300">Assigned Roster Artist</Label>
                  <Select value={assignedArtistKey || 'none'} onValueChange={(value) => setAssignedArtistKey(value === 'none' ? '' : value)}>
                    <SelectTrigger aria-label="Assigned roster artist" className="mt-1 bg-surface border-white/10 text-white">
                      <SelectValue placeholder="Optional roster assignment" />
                    </SelectTrigger>
                    <SelectContent className="bg-surface border-white/10">
                      <SelectItem value="none" className="text-white">No roster assignment</SelectItem>
                      {savedRosterArtists.map((artist) => (
                        <SelectItem key={artist.key} value={artist.key} className="text-white">
                          {artist.name}{artist.status ? ` • ${artist.status.replace('_', ' ')}` : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-gray-400 mt-1">
                    Link this release to a saved roster profile for manager and label workflow tracking.
                  </p>
                </div>
                <div>
                  <Label htmlFor="internalNotes" className="text-gray-300">Internal Notes</Label>
                  <Textarea
                    id="internalNotes"
                    value={internalNotes}
                    onChange={(e) => setInternalNotes(e.target.value)}
                    placeholder="Optional launch notes, ownership context, or internal handoff details"
                    className="mt-1 h-[104px] bg-surface border-white/10 text-white resize-none"
                  />
                </div>
              </div>
            )}

            <div className="grid gap-6 sm:grid-cols-3">
              <div>
                <Label className="text-gray-300">Release Date *</Label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      className="w-full mt-1 justify-start bg-surface border-white/10 text-white hover:bg-white/5"
                      data-testid="upload-date"
                    >
                      <CalendarIcon className="w-4 h-4 mr-2" />
                      {releaseDate ? format(releaseDate, 'PPP') : 'Pick a date'}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0 bg-surface border-white/10">
                    <Calendar
                      mode="single"
                      selected={releaseDate}
                      onSelect={setReleaseDate}
                      disabled={(date) => date < new Date()}
                      initialFocus
                    />
                  </PopoverContent>
                </Popover>
              </div>

              <div>
                <Label htmlFor="releaseTime" className="text-gray-300">Release Time</Label>
                <Input
                  id="releaseTime"
                  type="time"
                  disabled={existingProviderEditMode}
                  value={releaseTime}
                  onChange={(e) => setReleaseTime(e.target.value)}
                  className="mt-1 bg-surface border-white/10 text-white"
                  data-testid="upload-time"
                />
              </div>
              <div>
                <Label className="text-gray-300">Release Timezone *</Label>
                <Select value={releaseTimezone} onValueChange={setReleaseTimezone} disabled={existingProviderEditMode}>
                  <SelectTrigger aria-label="Release timezone" className="mt-1 bg-surface border-white/10 text-white" data-testid="release-timezone">
                    <SelectValue placeholder="Select timezone" />
                  </SelectTrigger>
                  <SelectContent className="max-h-72 bg-surface border-white/10">
                    {releaseTimezoneOptions.map((timezone) => (
                      <SelectItem key={timezone} value={timezone} className="text-white">{timezone.replace(/_/g, ' ')}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {!isVideoDistribution && !isSimpleUpload && (
              <div className="grid gap-6 sm:grid-cols-2">
                <div>
                  <Label htmlFor="originalReleaseDate" className="text-gray-300">Original Release Date</Label>
                  <Input
                    id="originalReleaseDate"
                    type="date"
                    disabled={existingProviderEditMode}
                    value={originalReleaseDate}
                    onChange={(event) => setOriginalReleaseDate(event.target.value)}
                    className="mt-1 bg-surface border-white/10 text-white"
                    data-testid="original-release-date"
                  />
                  <p className="mt-1 text-xs text-gray-400">Optional unless this release is transferring from another distributor.</p>
                </div>
                <div>
                  <Label htmlFor="preorderDate" className="text-gray-300">Pre-order Date</Label>
                  <Input
                    id="preorderDate"
                    type="date"
                    disabled={existingProviderEditMode}
                    value={preorderDate}
                    max={releaseDate ? format(releaseDate, 'yyyy-MM-dd') : undefined}
                    onChange={(event) => setPreorderDate(event.target.value)}
                    className="mt-1 bg-surface border-white/10 text-white"
                    data-testid="preorder-date"
                  />
                  <p className="mt-1 text-xs text-gray-400">Optional. Must be on or before the release date.</p>
                </div>
              </div>
            )}

            {!isVideoDistribution && (
              <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                <div className="flex items-center justify-between gap-5">
                  <div>
                    <h3 className="font-medium text-white">Instrumental Release</h3>
                    <p className="mt-1 text-sm text-gray-400">Marks every track as instrumental and disables lyrics, explicit, and clean-version fields.</p>
                  </div>
                  <Switch
                    aria-label="Instrumental release"
                    checked={releaseInstrumental}
                    onCheckedChange={(checked) => {
                      const nextValue = Boolean(checked);
                      setReleaseInstrumental(nextValue);
                      setTracks((current) => current.map((track) => ({
                        ...track,
                        isInstrumental: nextValue,
                        ...(nextValue ? {
                          language: 'Instrumental',
                          isExplicit: false,
                          cleanVersion: false,
                          lyrics: '',
                          lyricsOrigin: 'instrumental',
                        } : {
                          language: track.language === 'Instrumental' ? language : track.language,
                          lyricsOrigin: track.lyricsOrigin === 'instrumental' ? 'unknown' : track.lyricsOrigin,
                        }),
                      })));
                      if (nextValue) setExplicit(false);
                    }}
                    data-testid="release-instrumental-toggle"
                  />
                </div>
              </div>
            )}

            {!isSimpleUpload && <div className="rounded-lg border border-[#0070f3]/25 bg-[#0070f3]/10 p-4">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-medium text-white">ASAP Release</h3>
                    <Badge className={asapReleaseIncluded ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200' : 'border-[#66a8ff]/30 bg-[#0070f3]/10 text-[#9fc8ff]'}>
                      {asapReleaseIncluded ? 'Included' : '$1 upgrade'}
                    </Badge>
                  </div>
                  <p className="mt-2 text-sm leading-6 text-gray-300">
                    {asapReleaseIncluded
                      ? asapRelease24HourApproval
                        ? 'Label, API Portal, and Enterprise releases are routed for approval within 24 hours.'
                        : entitlementPlan === 'musician_pro'
                          ? 'Musician Pro releases are routed for approval in 2-3 days.'
                          : 'TRB Select releases receive priority handling; timing is confirmed by the partnership team.'
                      : 'Artist and Musician plans can add ASAP review for $1 to move this release up to the Musician Pro review level.'}
                  </p>
                  <p className="mt-2 text-xs text-gray-400">
                    Current plan: {asapReleasePlanLabel}. ASAP affects TRB review priority; stores still control their own go-live timing after delivery.
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3 rounded-lg border border-white/10 bg-black/20 px-3 py-2">
                  <div className="text-right">
                    <p className="text-sm font-medium text-white">{asapReleaseIncluded ? 'Use ASAP' : 'Add ASAP'}</p>
                    <p className="text-xs text-gray-400">{asapReleaseIncluded ? 'No extra charge' : 'Checkout after submit'}</p>
                  </div>
                  <Switch
                    aria-label="ASAP release review"
                    checked={priorityReleaseSelected}
                    onCheckedChange={(checked) => setPriorityReleaseRequested(Boolean(checked))}
                    disabled={priorityReleaseActive}
                    data-testid="asap-release-toggle"
                  />
                </div>
              </div>
              {priorityReleaseActive ? (
                <p className="mt-3 text-xs text-emerald-300">ASAP priority is already active on this release.</p>
              ) : priorityReleaseRequested && !asapReleaseIncluded ? (
                <p className="mt-3 text-xs text-[#9fc8ff]">You will be sent to Stripe after submission for the $1 ASAP upgrade.</p>
              ) : priorityReleaseRequested ? (
                <p className="mt-3 text-xs text-emerald-300">ASAP review is included with your plan and will be applied when you submit.</p>
              ) : null}
            </div>}

            {/* Explicit Content Toggle */}
            <div className="p-4 rounded-lg bg-surface-elevated border border-white/10">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-medium text-white">Explicit Content (Parental Advisory)</h3>
                  <p className="text-gray-400 text-sm mt-1">
                    Does this release contain explicit language or content?
                  </p>
                </div>
                <Switch
                  aria-label="Explicit content"
                  checked={explicit}
                  disabled={releaseInstrumental}
                  onCheckedChange={(checked) => {
                    const nextValue = Boolean(checked);
                    setExplicit(nextValue);
                    setTracks((current) => current.map((track) => ({
                      ...track,
                      isExplicit: track.isInstrumental ? false : nextValue,
                      cleanVersion: nextValue ? false : track.cleanVersion,
                    })));
                  }}
                  data-testid="explicit-toggle"
                />
              </div>
              {explicit && (
                <div className="mt-3 p-2 rounded bg-red-500/10 border border-red-500/30">
                  <p className="text-xs text-red-400">
                    This release will be marked with a Parental Advisory label on all streaming platforms.
                  </p>
                </div>
              )}
            </div>

            {!isSimpleUpload && <div className="p-4 rounded-lg bg-surface-elevated border border-white/10">
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-medium text-white">Transferring from another Distributor?</h3>
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger aria-label="Transfer identifier help">
                          <Info className="w-4 h-4 text-gray-400" />
                        </TooltipTrigger>
                        <TooltipContent className="bg-surface border-white/10 max-w-xs">
                          <p className="text-sm">Ensure these match your previous distributor exactly to preserve play counts.</p>
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </div>
                  <p className="text-gray-400 text-sm mt-1">
                    Turn this on if you are migrating an existing release and need to preserve historical identifiers.
                  </p>
                </div>
                <Switch
                  aria-label="Transfer from another distributor"
                  checked={isTransfer}
                  onCheckedChange={setIsTransfer}
                  data-testid="transfer-toggle"
                />
              </div>

              {isTransfer && (
                <div className="mt-4 pt-4 border-t border-white/10 space-y-5">
                  <div className="rounded-lg border border-[#0070f3]/30 bg-[#0070f3]/10 p-4">
                    <h4 className="text-white font-semibold mb-2">The Safe Transfer Guide (The Overlap Method)</h4>
                    <div className="space-y-3 text-sm text-gray-300">
                      <p>
                        <strong className="text-white">1. Get your codes:</strong> Log into your current distributor
                        {' '}(`DistroKid`, `TuneCore`, etc.) and copy the exact `ISRC` for each track and the `UPC`
                        for the single or album.
                      </p>
                      <p>
                        <strong className="text-white">2. Upload to The Record Base:</strong> Upload the exact same
                        audio files, release title, and artist name here. Paste your original `ISRC`, `UPC`, and
                        original release date below.
                      </p>
                      <p>
                        <strong className="text-white">3. Wait for the overlap:</strong> Submit your release to us.
                        Once it is approved and sent to stores, you may temporarily see two versions on Spotify. That
                        is normal while stores link the releases together.
                      </p>
                      <p>
                        <strong className="text-white">4. Delete the old version:</strong> Once our version is live and
                        showing your streams, log into your previous distributor and request a takedown there. That is
                        the safest time to complete the transfer.
                      </p>
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="originalUpc" className="text-gray-300">Original UPC *</Label>
                      <Input
                        id="originalUpc"
                        value={originalUpc}
                        onChange={(e) => setOriginalUpc(normalizeUpcInput(e.target.value))}
                        placeholder="Use the exact UPC from your old distributor"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={14}
                        className="mt-1 bg-surface border-white/10 text-white"
                        data-testid="original-upc"
                      />
                      <p className="mt-1 text-xs text-gray-400">This will auto-fill the release UPC field unless you already set a different UPC.</p>
                    </div>
                    <div>
                      <Label htmlFor="originalIsrc" className="text-gray-300">Original ISRC *</Label>
                      <Input
                        id="originalIsrc"
                        value={originalIsrc}
                        onChange={(e) => setOriginalIsrc(e.target.value)}
                        placeholder="Use the exact track ISRC from your old distributor"
                        className="mt-1 bg-surface border-white/10 text-white"
                        data-testid="original-isrc"
                      />
                      <p className="mt-1 text-xs text-gray-400">For single-track transfers, this auto-fills the track ISRC field too.</p>
                    </div>
                  </div>
                </div>
              )}
            </div>}

            {!isSimpleUpload && <div className="rounded-lg border border-white/10 bg-surface-elevated p-5">
              <div className="flex items-center justify-between gap-4 mb-4">
                <div>
                  <Label className="text-gray-300 text-base font-semibold">Track Metadata *</Label>
                  <p className="text-xs text-gray-400 mt-1">
                    Add every track here first. You&apos;ll upload artwork and audio files in the Tracks step.
                  </p>
                </div>
                <Button type="button" variant="ghost" size="sm" onClick={addTrack} className="text-[#0070f3]">
                  <Plus className="w-4 h-4 mr-1" /> Add Track
                </Button>
              </div>

              <div className="space-y-3">
                {tracks.map((track, trackIndex) => (
                  <div key={`metadata-track-${trackIndex}`} className="rounded-lg border border-white/10 bg-surface px-4 py-4">
                    <div className="flex items-start justify-between gap-3 mb-4">
                      <div>
                        <p className="text-white font-semibold">Track {trackIndex + 1}</p>
                        <p className="text-xs text-gray-400 mt-1">
                          This title will carry into the track upload step and final review.
                        </p>
                      </div>
                      {tracks.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => removeTrack(trackIndex)}
                          className="text-gray-400 hover:text-red-400"
                          aria-label={`Remove track ${trackIndex + 1}`}
                        >
                          <X className="w-4 h-4" />
                        </Button>
                      )}
                    </div>

                    <div className="grid sm:grid-cols-2 gap-4">
                      <div>
                        <Label className="text-gray-300">Track Title *</Label>
                        <Input
                          value={track.title}
                          onChange={(e) => updateTrack(trackIndex, 'title', e.target.value)}
                          placeholder={`Track ${trackIndex + 1} title`}
                          className="mt-1 bg-surface-elevated border-white/10 text-white"
                        />
                      </div>
                      <div>
                        <Label className="text-gray-300">Track ISRC</Label>
                        <Input
                          value={track.isrc}
                          onChange={(e) => updateTrack(trackIndex, 'isrc', e.target.value)}
                          placeholder="Optional custom ISRC"
                          className="mt-1 bg-surface-elevated border-white/10 text-white"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>}
          </div>
        );

      case 2:
        return (
          <TooltipProvider>
            <div className="space-y-8">
              {/* Primary Artists with Smart Mapping */}
              <div>
                <Label className="text-gray-300 text-base font-semibold">Primary Artist(s) *</Label>
                <p className="text-xs text-gray-400 mb-4">Add artist details to prevent profile splitting on stores</p>
                
                <div className="space-y-6">
                  {primaryArtists.map((artist, i) => (
                    <div key={i} className="p-4 rounded-lg bg-surface-elevated border border-white/5">
                      {primaryArtistLibrary.length > 0 && (
                        <div className="mb-4">
                          <Label className="text-gray-400 text-xs">Use a used artist</Label>
                          <Select
                            value={artist.libraryKey || undefined}
                            onValueChange={(value) => applySavedPrimaryArtist(i, value)}
                          >
                            <SelectTrigger aria-label={`Use a saved primary artist for artist ${i + 1}`} className="mt-1 bg-surface border-white/10 text-white" data-testid={`used-primary-artist-${i}`}>
                              <SelectValue placeholder="Choose from previously used artists" />
                            </SelectTrigger>
                            <SelectContent className="bg-surface border-white/10">
                              {primaryArtistLibrary.map((savedArtist) => (
                                <SelectItem key={savedArtist.key} value={savedArtist.key} className="text-white">
                                  {savedArtist.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                      <div className="flex items-start gap-3 mb-4">
                        <Input
                          value={artist.name}
                          onChange={(e) => updatePrimaryArtist(i, 'name', e.target.value)}
                          placeholder="Artist name — start typing to search Spotify"
                          className="flex-1 bg-surface border-white/10 text-white"
                          data-testid={`primary-artist-${i}`}
                        />
                        {primaryArtists.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => removePrimaryArtist(i)}
                            className="text-gray-400 hover:text-red-400 shrink-0"
                            aria-label={`Remove primary artist ${i + 1}`}
                          >
                            <X className="w-4 h-4" />
                          </Button>
                        )}
                      </div>

                      {!artist.isNewArtist && artist.name.trim().length >= 2 && !findArtistLibraryMatch(artist.name) && (
                        <div className="mb-4">
                          {spotifyArtistSearches[i]?.loading && (
                            <p className="mt-2 flex items-center gap-2 text-xs text-gray-400"><Loader2 className="h-3 w-3 animate-spin" />Searching Spotify…</p>
                          )}
                          {spotifyArtistSearches[i]?.error && (
                            <p className="mt-2 text-xs text-amber-300">{spotifyArtistSearches[i].error}</p>
                          )}
                          {!spotifyArtistSearches[i]?.loading && (spotifyArtistSearches[i]?.artists || []).length > 0 && (
                            <div className="overflow-hidden rounded-lg border border-white/10 bg-black/40">
                              <p className="border-b border-white/10 px-3 py-2 text-[11px] uppercase tracking-wide text-gray-500">Spotify artist matches — select one to link the profile</p>
                              {(spotifyArtistSearches[i].artists || []).slice(0, 5).map((spotifyArtist) => (
                                <button
                                  type="button"
                                  key={spotifyArtist.id}
                                  onClick={() => selectSpotifyArtist(i, spotifyArtist)}
                                  className="flex w-full items-center gap-3 border-b border-white/5 px-3 py-2 text-left last:border-b-0 hover:bg-white/10"
                                >
                                  {spotifyArtist.image_url ? (
                                    <img src={spotifyArtist.image_url} alt="" className="h-9 w-9 rounded-full object-cover" />
                                  ) : (
                                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-gray-400"><Music className="h-4 w-4" /></span>
                                  )}
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm font-medium text-white">{spotifyArtist.name}</span>
                                    <span className="block truncate text-xs text-gray-500">Spotify artist{spotifyArtist.genres?.[0] ? ` · ${spotifyArtist.genres[0]}` : ''}</span>
                                  </span>
                                  <Check className="h-4 w-4 text-emerald-400" />
                                </button>
                              ))}
                            </div>
                          )}
                          {!spotifyArtistSearches[i]?.loading && spotifyArtistSearches[i]?.artists && spotifyArtistSearches[i].artists.length === 0 && !spotifyArtistSearches[i]?.error && (
                            <p className="mt-2 text-xs text-gray-500">No Spotify artist matches. You can still paste a profile link below.</p>
                          )}
                        </div>
                      )}

                      {artist.name.trim() && (
                        <div className="space-y-4">
                          {/* New Artist Toggle */}
                          <RadioGroup 
                            value={artist.isNewArtist ? 'new' : 'existing'}
                            onValueChange={(v) => updatePrimaryArtist(i, 'isNewArtist', v === 'new')}
                            className="space-y-2"
                          >
                            <div className="flex items-center space-x-3 p-3 rounded-lg bg-surface border border-white/10 cursor-pointer hover:border-white/20">
                              <RadioGroupItem value="existing" id={`existing-${i}`} />
                              <label htmlFor={`existing-${i}`} className="flex-1 cursor-pointer">
                                <p className="text-white text-sm font-medium">Existing Artist</p>
                                <p className="text-xs text-gray-400">This artist already has music on Spotify/Apple</p>
                              </label>
                            </div>
                            <div className="flex items-center space-x-3 p-3 rounded-lg bg-surface border border-white/10 cursor-pointer hover:border-white/20">
                              <RadioGroupItem value="new" id={`new-${i}`} />
                              <label htmlFor={`new-${i}`} className="flex-1 cursor-pointer">
                                <p className="text-white text-sm font-medium">New Artist</p>
                                <p className="text-xs text-gray-400">This is a brand new artist's first release</p>
                              </label>
                            </div>
                          </RadioGroup>

                          {/* Store Profile Mapping - Only for existing artists */}
                          {!artist.isNewArtist && (
                            <div className="pt-4 border-t border-white/10">
                              <div className="flex items-center gap-2 mb-4">
                                <h4 className="text-sm font-medium text-white">Store Profile Mapping</h4>
                                <Tooltip>
                                  <TooltipTrigger aria-label="Store profile mapping help">
                                    <Info className="w-4 h-4 text-gray-400" />
                                  </TooltipTrigger>
                                  <TooltipContent className="bg-surface border-white/10 max-w-xs">
                                    <p className="text-sm">Link to existing profiles to prevent duplicate artist pages on streaming platforms.</p>
                                  </TooltipContent>
                                </Tooltip>
                              </div>

                              <div className="space-y-4">
                                {/* Spotify URI */}
                                <div>
                                  <div className="flex items-center gap-2 mb-1">
                                    <Label className="text-gray-400 text-sm">Spotify Artist URI</Label>
                                    <Tooltip>
                                      <TooltipTrigger aria-label="Spotify artist URI help">
                                        <Info className="w-3 h-3 text-gray-400" />
                                      </TooltipTrigger>
                                      <TooltipContent className="bg-surface border-white/10 max-w-xs">
                                        <p className="text-sm">Paste the Spotify artist link people already copy, or a `spotify:artist:...` URI.</p>
                                      </TooltipContent>
                                    </Tooltip>
                                  </div>
                                  <div className="flex gap-2">
                                    <Input
                                      value={artist.spotifyUri}
                                      onChange={(e) => updatePrimaryArtist(i, 'spotifyUri', e.target.value)}
                                      placeholder="Spotify artist link or URI"
                                      className="flex-1 bg-surface border-white/10 text-white font-mono text-sm"
                                      data-testid={`spotify-uri-${i}`}
                                    />
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      onClick={() => verifySpotifyUri(artist.spotifyUri)}
                                      disabled={!artist.spotifyUri}
                                      className="border-emerald-500/50 text-emerald-400 hover:bg-emerald-500/10 shrink-0"
                                    >
                                      <ExternalLink className="w-4 h-4 mr-1" />
                                      Verify
                                    </Button>
                                  </div>
                                </div>

                                {/* Apple Music ID */}
                                <div>
                                  <Label className="text-gray-400 text-sm">Apple Music Artist Link or ID</Label>
                                  <Input
                                    value={artist.appleId}
                                    onChange={(e) => updatePrimaryArtist(i, 'appleId', e.target.value)}
                                    placeholder="Apple Music artist link or ID"
                                    className="mt-1 bg-surface border-white/10 text-white text-sm"
                                    data-testid={`apple-id-${i}`}
                                  />
                                </div>
                              </div>
                            </div>
                          )}

                          {/* New Artist Notice */}
                          {artist.isNewArtist && (
                            <div className="p-3 rounded-lg bg-[#0070f3]/10 border border-[#0070f3]/30">
                              <p className="text-sm text-[#0070f3]">
                                <strong>New Artist:</strong> We will create new profiles for "{artist.name}" on all platforms.
                              </p>
                            </div>
                          )}

                          {/* Per-Artist Social Profiles */}
                          <div className="pt-4 border-t border-white/10">
                            <div className="flex items-center justify-between mb-3">
                              <div className="flex items-center gap-2">
                                <Instagram className="w-4 h-4 text-gray-400" />
                                <span className="text-sm text-gray-300">Add social profiles for {artist.name}?</span>
                              </div>
                              <Switch
                                aria-label={`Add social profiles for ${artist.name || `artist ${i + 1}`}`}
                                checked={artist.showSocials || false}
                                onCheckedChange={(v) => updatePrimaryArtist(i, 'showSocials', v)}
                                data-testid={`socials-toggle-${i}`}
                              />
                            </div>
                            {artist.showSocials && (
                              <div className="grid sm:grid-cols-2 gap-3">
                                <div>
                                  <Label className="text-gray-400 text-xs flex items-center gap-1">
                                    <Instagram className="w-3 h-3" /> Instagram
                                  </Label>
                                  <Input
                                    value={artist.instagram || ''}
                                    onChange={(e) => updatePrimaryArtist(i, 'instagram', e.target.value)}
                                    placeholder="@username"
                                    className="mt-1 bg-surface border-white/10 text-white text-sm"
                                    data-testid={`artist-instagram-${i}`}
                                  />
                                </div>
                                <div>
                                  <Label className="text-gray-400 text-xs flex items-center gap-1">
                                    <svg className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor"><path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z"/></svg>
                                    TikTok
                                  </Label>
                                  <Input
                                    value={artist.tiktok || ''}
                                    onChange={(e) => updatePrimaryArtist(i, 'tiktok', e.target.value)}
                                    placeholder="@username"
                                    className="mt-1 bg-surface border-white/10 text-white text-sm"
                                    data-testid={`artist-tiktok-${i}`}
                                  />
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                  
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={addPrimaryArtist}
                    className="text-[#0070f3]"
                  >
                    <Plus className="w-4 h-4 mr-1" /> Add Another Artist
                  </Button>
                </div>
              </div>

              <div className="rounded-lg border border-[#0070f3]/30 bg-[#0070f3]/10 p-4">
                <p className="text-sm font-medium text-white">Guest artists are assigned per track</p>
                <p className="mt-1 text-xs text-gray-300">
                  Add featured artists, additional primary artists, and remixers from each track&apos;s Artist Roles tab. They will only be delivered on that track.
                </p>
              </div>
            </div>
          </TooltipProvider>
        );

      case 3:
        return (
          <div className="space-y-6">
            <div className="p-6 rounded-lg bg-surface-elevated border border-white/10">
              <div>
                <div>
                  <h3 className="font-semibold text-white">{releaseFormat} UPC &amp; Licensing</h3>
                  <p className="text-gray-400 text-sm mt-1">
                    Leave this blank if your distributor will generate it for you. Track ISRCs are entered on each track row.
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <Label htmlFor="upc" className="text-gray-300">UPC Code</Label>
                <Input
                  id="upc"
                  value={upc}
                  onChange={(e) => setUpc(normalizeUpcInput(e.target.value))}
                  placeholder="Optional custom UPC"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={14}
                  className="mt-1 bg-surface border-white/10 text-white"
                  data-testid="upload-upc"
                />
              </div>
              <p className="text-xs text-gray-400">
                Only enter this if you already have a custom distributor-approved UPC.
              </p>
            </div>

            <div className="rounded-lg border border-white/10 bg-surface-elevated p-5">
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <Label className="text-gray-300">Licensing Type *</Label>
                  <Select value={licenseType} onValueChange={setLicenseType} disabled={existingProviderEditMode}>
                    <SelectTrigger aria-label="Licensing type" className="mt-1 bg-surface border-white/10 text-white" data-testid="license-type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-surface border-white/10">
                      {licenseTypes.map((type) => <SelectItem key={type} value={type} className="text-white">{type}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="territories" className="text-gray-300">Territories *</Label>
                  <Input
                    id="territories"
                    value={territories}
                    onChange={(event) => setTerritories(event.target.value)}
                    placeholder="Worldwide or territory codes"
                    className="mt-1 bg-surface border-white/10 text-white"
                    data-testid="territories"
                  />
                  <p className="mt-1 text-xs text-gray-400">Use Worldwide, or list the territories covered by your rights.</p>
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor="licenseInfo" className="text-gray-300">Licensing Information</Label>
                  <Textarea
                    id="licenseInfo"
                    value={licenseInfo}
                    onChange={(event) => setLicenseInfo(event.target.value)}
                    placeholder="Optional license URL, identifier, or rights notes"
                    className="mt-1 min-h-24 bg-surface border-white/10 text-white"
                    data-testid="license-info"
                  />
                </div>
              </div>
            </div>
          </div>
        );

      case 4:
        return (
          <div className="space-y-6">
            <div className="rounded-lg border border-white/10 bg-surface-elevated p-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <h3 className="font-semibold text-white">Collaborator Splits</h3>
                  <p className="text-sm text-gray-400 mt-1">
                    Add collaborators by email and assign their royalty percentage. Your owner share updates automatically.
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs uppercase tracking-[0.2em] text-gray-400">Owner Share</p>
                  <p className="font-unbounded text-2xl text-white">{ownerShare.toFixed(2)}%</p>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              {collaboratorSplits.map((split, index) => (
                <div key={index} className="grid sm:grid-cols-[1fr_180px_auto] gap-3 items-end">
                  <div>
                    <Label className="text-gray-300">Collaborator Email</Label>
                    <Input
                      type="email"
                      value={split.email}
                      onChange={(e) => updateCollaboratorSplit(index, 'email', e.target.value)}
                      placeholder="collaborator@example.com"
                      className="mt-1 bg-surface border-white/10 text-white"
                    />
                  </div>
                  <div>
                    <Label className="text-gray-300">Share %</Label>
                    <Input
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={split.sharePercent}
                      onChange={(e) => updateCollaboratorSplit(index, 'sharePercent', e.target.value)}
                      placeholder="25"
                      className="mt-1 bg-surface border-white/10 text-white"
                    />
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => removeCollaboratorSplit(index)}
                    className="text-gray-400 hover:text-red-400"
                    aria-label={`Remove collaborator split ${index + 1}`}
                  >
                    <X className="w-4 h-4" />
                  </Button>
                </div>
              ))}
            </div>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={addCollaboratorSplit}
              className="text-[#0070f3]"
            >
              <Plus className="w-4 h-4 mr-1" /> Add Collaborator Split
            </Button>

            <div className="rounded-lg border border-white/10 bg-surface-elevated p-5 space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-gray-400">Collaborator Total</span>
                <span className={`${collaboratorTotal > 100 ? 'text-red-400' : 'text-white'}`}>{collaboratorTotal.toFixed(2)}%</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-gray-400">Your Net Share</span>
                <span className="text-emerald-400">{ownerShare.toFixed(2)}%</span>
              </div>
              <p className="text-xs text-gray-400">
                Royalties imported later only pay collaborator shares that have been accepted by the matching account email. Pending or rejected splits stay with the owner share until accepted.
                Invite emails are sent automatically, and accepted splits route future earnings straight to the matched collaborator account.
              </p>
            </div>
          </div>
        );

      case 5:
        if (isVideoDistribution) {
          return (
            <div className="space-y-6">
              <div className="rounded-lg border border-white/10 bg-surface-elevated p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <h3 className="font-semibold text-white">Video Upload</h3>
                    <p className="text-sm text-gray-400 mt-1">
                      Drop the final master video here in MP4, MOV, or M4V format.
                    </p>
                  </div>
                </div>
                {videoUploadUnlocked ? (
                  <label
                    className={`mt-5 block rounded-xl border-2 border-dashed p-6 transition-colors ${
                      videoFile || existingRelease?.video_path
                        ? 'border-[#0070f3]/50 bg-black/20'
                        : 'border-white/20 hover:border-white/40 bg-black/10'
                    }`}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => {
                      event.preventDefault();
                      handleVideoChange(event.dataTransfer.files?.[0]);
                    }}
                  >
                    <input
                      type="file"
                      accept="video/mp4,video/quicktime,.mp4,.mov,.m4v"
                      onChange={(e) => handleVideoChange(e.target.files?.[0])}
                      className="hidden"
                    />
                    {videoFile ? (
                      <div className="flex items-center gap-4">
                        <div className="w-14 h-14 bg-[#0070f3]/20 rounded flex items-center justify-center">
                          <Video className="w-7 h-7 text-[#0070f3]" />
                        </div>
                        <div>
                          <p className="text-white font-medium">{videoFile.name}</p>
                          <p className="text-sm text-gray-400">Click to change</p>
                        </div>
                      </div>
                    ) : existingRelease?.video_path ? (
                      <div className="flex items-center gap-4">
                        <div className="w-14 h-14 bg-emerald-500/15 rounded flex items-center justify-center">
                          <Video className="w-7 h-7 text-emerald-300" />
                        </div>
                        <div>
                          <p className="text-white font-medium">{existingRelease.video_original_filename || 'Existing video attached'}</p>
                          <p className="text-sm text-gray-400">A video file is already saved for this release.</p>
                        </div>
                      </div>
                    ) : (
                      <div className="text-center">
                        <UploadCloud className="w-10 h-10 text-gray-400 mx-auto mb-3" />
                        <p className="text-gray-300">Click or drop your video file</p>
                        <p className="text-xs text-gray-400 mt-1">MP4, MOV, or M4V up to 5GB</p>
                      </div>
                    )}
                  </label>
                ) : (
                  <div className="mt-5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-6 text-sm text-amber-100 space-y-3">
                    <div className="flex items-start gap-3">
                      <Info className="mt-0.5 h-4 w-4 shrink-0" />
                      <p>
                        {videoUploadLockedMessage}
                      </p>
                    </div>
                    <p className="text-amber-50/90">
                      We consume that checkout when the file is attached, so any replacement video needs a fresh payment.
                    </p>
                    {editingReleaseId ? (
                      <a href="/videos/channel/create">
                        <Button type="button" className="bg-[#0070f3] hover:bg-[#328bf6] text-white">
                          Open TRB Channel Dashboard
                        </Button>
                      </a>
                    ) : (
                      <p className="text-amber-50/80">
                        Save the release first, then open the TRB Channel dashboard to set up the channel and pay before continuing.
                      </p>
                    )}
                  </div>
                )}
                {videoUploadStatus.message && (
                  <div className="mt-2 flex items-center gap-2 text-xs">
                    {videoUploadStatus.state === 'retrying' && <RefreshCcw className="w-3.5 h-3.5 text-amber-300" />}
                    <p className={
                      videoUploadStatus.state === 'error'
                        ? 'text-red-300'
                        : videoUploadStatus.state === 'done'
                          ? 'text-emerald-300'
                          : 'text-gray-400'
                    }>
                      {videoUploadStatus.message}
                    </p>
                  </div>
                )}
                {!videoFile && videoUploadUnlocked && existingRelease?.video_path && (
                  <p className="mt-2 text-xs text-emerald-300">
                    Existing video is already attached. Upload a new file only if you want to replace it.
                  </p>
                )}
              </div>
              <div className="rounded-lg border border-white/10 bg-surface-elevated p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <h3 className="font-semibold text-white">Video Details</h3>
                    <p className="text-sm text-gray-400 mt-1">
                      These are the release details and channel setup needed for video distribution.
                    </p>
                  </div>
                </div>

                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <div className="rounded-lg border border-white/10 bg-surface p-4">
                    <p className="text-xs uppercase tracking-[0.2em] text-gray-400">Required assets</p>
                    <ul className="mt-3 space-y-2 text-sm text-gray-300">
                      {videoAssetChecklist.map((item) => (
                        <li key={item} className="flex gap-2">
                          <span className="mt-1 h-1.5 w-1.5 rounded-full bg-[#0070f3]" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-surface p-4">
                    <p className="text-xs uppercase tracking-[0.2em] text-gray-400">What you can expect</p>
                    <ul className="mt-3 space-y-2 text-sm text-gray-300">
                      <li className="flex gap-2">
                        <span className="mt-1 h-1.5 w-1.5 rounded-full bg-emerald-400" />
                        <span>Video delivery is processed after the $5 checkout for this release is complete.</span>
                      </li>
                      <li className="flex gap-2">
                        <span className="mt-1 h-1.5 w-1.5 rounded-full bg-emerald-400" />
                        <span>Existing YouTube/OAC channels need 10 business days before release.</span>
                      </li>
                      <li className="flex gap-2">
                        <span className="mt-1 h-1.5 w-1.5 rounded-full bg-emerald-400" />
                        <span>New channels need at least 21 days before release.</span>
                      </li>
                    </ul>
                  </div>
                </div>

                <div className="mt-5 rounded-lg border border-white/10 bg-surface p-4 text-sm text-gray-300">
                  <p className="font-semibold text-white">Channel choice</p>
                  <p className="mt-1 text-gray-400">
                    Your selected channel setup was captured in Step 1. If you need to change it, go back and adjust the TRB video section.
                  </p>
                </div>
              </div>
            </div>
          );
        }
        return (
          <div className="space-y-6">
            {/* Artwork */}
            <div className={showAllSimpleSections || stepFiveView === 'artwork' ? 'block' : 'hidden'}>
              {isTransfer && existingRelease?.catalog_migration_spotify_artwork_url && (
                <div className="mb-5 flex items-center gap-4 rounded-xl border border-[#66a8ff]/25 bg-[#66a8ff]/[0.06] p-4">
                  <img
                    src={existingRelease.catalog_migration_spotify_artwork_url}
                    alt="Spotify artwork reference"
                    className="h-20 w-20 shrink-0 rounded-lg object-cover"
                  />
                  <div>
                    <p className="text-sm font-semibold text-white">Spotify artwork reference</p>
                    <p className="mt-1 text-xs leading-5 text-gray-400">
                      This artwork was attached when the migration draft was created. Replace it below if you need to use a different authorized file.
                    </p>
                  </div>
                </div>
              )}
              <Label className="text-gray-300">Album Artwork *</Label>
              <p className="text-xs text-gray-400 mt-1 mb-3">
                Upload the release cover here. We will auto crop, resize, and upscale it to 3000x3000 for you if needed.
              </p>
              <div 
                onClick={() => {
                  if (!primaryAssetFilesLocked) artworkRef.current?.click();
                }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  if (primaryAssetFilesLocked) return;
                  handleArtworkChange({ target: { files: event.dataTransfer.files } });
                }}
                className={`relative border-2 border-dashed rounded-lg p-8 transition-colors ${
                  primaryAssetFilesLocked
                    ? 'cursor-not-allowed border-amber-500/25 bg-amber-500/5'
                    : artworkPreview
                    ? 'border-[#0070f3]/50' 
                    : 'cursor-pointer border-white/20 hover:border-white/40'
                }`}
                data-testid="artwork-upload"
              >
                <input
                  ref={artworkRef}
                  type="file"
                  accept="image/*"
                  onChange={handleArtworkChange}
                  disabled={primaryAssetFilesLocked}
                  className="hidden"
                />
                {artworkPreview ? (
                  <div className="flex items-center gap-4">
                    <img 
                      src={artworkPreview} 
                      alt="Preview" 
                      className="w-24 h-24 object-cover rounded"
                    />
                    <div>
                      <p className="text-white font-medium">{artworkFile?.name}</p>
                      <p className="text-sm text-gray-400">
                        {artworkDetails ? `${artworkDetails.width}x${artworkDetails.height}px source -> ${artworkDetails.normalizedWidth}x${artworkDetails.normalizedHeight}px upload` : 'Click to change'}
                      </p>
                    </div>
                  </div>
                ) : (
                    <div className="text-center">
                      <Image className="w-12 h-12 text-gray-400 mx-auto mb-3" />
                      <p className="text-gray-300">{primaryAssetFilesLocked ? 'Artwork locked after submission' : 'Click or drop artwork here'}</p>
                      <p className="text-xs text-gray-400 mt-1">
                        {primaryAssetFilesLocked
                          ? 'TRB must return the release as Needs Fixes before this file can be replaced.'
                          : 'JPG, PNG, or WEBP up to 15MB. We auto crop and normalize to 3000x3000.'}
                      </p>
                    </div>
                )}
              </div>
              {!artworkPreview && existingRelease?.artwork_path && (
                <p className={`text-xs mt-2 ${primaryAssetFilesLocked ? 'text-amber-200' : 'text-emerald-300'}`}>
                  {primaryAssetFilesLocked
                    ? 'The submitted artwork is locked. It cannot be switched while this release is in review or approved.'
                    : 'Existing artwork is already on this release. Upload a new file only if you want to replace it.'}
                </p>
              )}
              {artworkUploadStatus.message && (
                <p className={`text-xs mt-2 ${
                  artworkUploadStatus.state === 'error'
                    ? 'text-red-300'
                    : artworkUploadStatus.state === 'done'
                      ? 'text-emerald-300'
                      : 'text-gray-400'
                }`}>
                  {artworkUploadStatus.message}
                </p>
              )}

              {canAccessAppleMotionArtwork && (
                <div className="mt-6 rounded-xl border border-white/10 bg-black/20 p-4" data-testid="apple-motion-artwork-panel">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <Video className="h-4 w-4 text-gray-200" />
                        <p className="font-semibold text-white">Apple Music Motion Artwork</p>
                      </div>
                      <p className="mt-1 text-xs leading-5 text-gray-400">
                        Optional animated album artwork. Both aspect ratios are required when enabled and will be checked before the release enters review.
                      </p>
                    </div>
                    <Switch
                      checked={motionArtworkEnabled}
                      onCheckedChange={(checked) => setMotionArtworkEnabled(Boolean(checked))}
                      disabled={primaryAssetFilesLocked}
                      className="data-[state=checked]:bg-white data-[state=checked]:text-black"
                      data-testid="apple-motion-artwork-toggle"
                    />
                  </div>

                  {motionArtworkEnabled && (
                    <div className="mt-4 space-y-4">
                      <div className="grid gap-2 text-xs text-gray-400 sm:grid-cols-2">
                        {motionArtworkSpecs.map((spec) => (
                          <div key={spec} className="flex gap-2"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gray-300" /><span>{spec}</span></div>
                        ))}
                      </div>
                      <div className="grid gap-3 md:grid-cols-2">
                        {[
                          { aspect: '1x1', label: '1:1 Desktop / TV', resolution: '3840 x 3840' },
                          { aspect: '3x4', label: '3:4 Mobile', resolution: '2048 x 2732' },
                        ].map((item) => {
                          const file = motionArtworkFiles[item.aspect];
                          const existingAsset = existingRelease?.apple_motion_artwork?.[item.aspect];
                          const status = motionArtworkUploadStatus[item.aspect];
                          return (
                            <div key={item.aspect} className="rounded-lg border border-white/10 bg-surface p-4">
                              <input
                                ref={(node) => { motionArtworkRefs.current[item.aspect] = node; }}
                                type="file"
                                accept="video/quicktime,.mov"
                                onChange={(event) => handleMotionArtworkChange(item.aspect, event.target.files?.[0])}
                                disabled={primaryAssetFilesLocked}
                                className="hidden"
                                data-testid={`apple-motion-artwork-${item.aspect}-file`}
                              />
                              <div className="flex items-start justify-between gap-3">
                                <div>
                                  <p className="text-sm font-medium text-white">{item.label}</p>
                                  <p className="mt-1 text-xs text-gray-500">{item.resolution} ProRes .mov</p>
                                </div>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={primaryAssetFilesLocked}
                                  onClick={() => motionArtworkRefs.current[item.aspect]?.click()}
                                  className="border-white/15 bg-gray-800 text-white hover:bg-gray-700"
                                >
                                  {file || existingAsset?.path ? 'Replace' : 'Choose file'}
                                </Button>
                              </div>
                              <p className="mt-3 truncate text-xs text-gray-300">
                                {file?.name || existingAsset?.original_filename || 'No file selected'}
                              </p>
                              {status?.message && (
                                <p className={`mt-2 text-xs ${status.state === 'error' ? 'text-red-300' : status.state === 'done' ? 'text-emerald-300' : 'text-gray-400'}`}>
                                  {status.message}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                      <div className="rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2 text-xs leading-5 text-amber-100/90">
                        Motion Artwork cannot be used for music video releases. Apple schedules it for the release or pre-order date, and it cannot be removed after delivery; later changes require an edit request.
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className={showAllSimpleSections || stepFiveView === 'tracks' ? 'space-y-4' : 'hidden'}>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <Label className="text-gray-300">Track Uploads *</Label>
                  <p className="text-xs text-gray-400 mt-1">
                    Track titles come from the Metadata step. Upload audio and finish credits here.
                  </p>
                </div>
                <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                  <input
                    ref={bulkAudioRef}
                    type="file"
                    accept="audio/wav,audio/x-wav,audio/mpeg,audio/flac,audio/mp4,audio/x-m4a,.wav,.mp3,.flac,.m4a"
                    multiple
                    onChange={(e) => applyBulkAudioFiles(e.target.files)}
                    disabled={primaryAssetFilesLocked}
                    className="hidden"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      if (!primaryAssetFilesLocked) bulkAudioRef.current?.click();
                    }}
                    disabled={primaryAssetFilesLocked}
                    className="w-full border-white/10 text-white hover:bg-white/5 sm:w-auto"
                  >
                    <UploadCloud className="w-4 h-4 mr-2" />
                    Bulk Add Audio
                  </Button>
                </div>
              </div>

              <div
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  if (primaryAssetFilesLocked) return;
                  applyBulkAudioFiles(event.dataTransfer.files);
                }}
                className={`rounded-lg border border-dashed px-4 py-5 text-center ${
                  primaryAssetFilesLocked
                    ? 'border-amber-500/25 bg-amber-500/5'
                    : 'border-white/10 bg-surface-elevated'
                }`}
              >
                <p className="text-sm text-white">
                  {primaryAssetFilesLocked
                    ? 'Audio stays locked while this release is in review.'
                    : 'Drop multiple audio files here to auto-match them by track title or number.'}
                </p>
                <p className="text-xs text-gray-400 mt-1">
                  {primaryAssetFilesLocked
                    ? 'TRB must return it as Needs Fixes before masters can be replaced.'
                    : 'Supported: WAV, MP3, FLAC, M4A up to 1GB each.'}
                </p>
              </div>

              <div ref={trackManagerRef} className="overflow-hidden rounded-xl border border-white/10 bg-black/20" data-testid="track-manager">
                <div className="flex flex-col gap-3 border-b border-white/10 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff]">Manage Tracks</p>
                    <p className="mt-1 text-sm text-gray-400">
                      Select one track at a time to finish its information, audio, artists, writers, and credits.
                    </p>
                  </div>
                  <Badge className="w-fit border-white/10 bg-white/5 text-gray-200">
                    {tracks.length} track{tracks.length === 1 ? '' : 's'}
                  </Badge>
                </div>
                <div className="divide-y divide-white/10">
                  {tracks.map((track, trackIndex) => {
                    const hasAudio = Boolean(track.audioFile || track.existingAudioUrl);
                    const hasWriter = trackHasCompleteWriter(track);
                    const isActive = trackEditorOpen && trackIndex === activeTrackIndex;
                    return (
                      <button
                        key={`track-manager-${trackIndex}`}
                        type="button"
                        onClick={() => {
                          pendingTrackFocusRef.current = true;
                          setTrackFocusRequest((current) => current + 1);
                          setActiveTrackIndex(trackIndex);
                          setActiveTrackPanel('information');
                          setTrackEditorOpen(true);
                        }}
                        className={`flex w-full min-w-0 items-center gap-3 px-4 py-3 text-left transition-colors ${
                          isActive ? 'bg-[#0070f3]/10' : 'hover:bg-white/[0.04]'
                        }`}
                        aria-current={isActive ? 'true' : undefined}
                        data-testid={`track-manager-${trackIndex + 1}`}
                      >
                        <Music className="h-4 w-4 shrink-0 text-gray-600" aria-hidden="true" />
                        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-xs font-semibold ${
                          isActive
                            ? 'border-[#0070f3] bg-[#0070f3] text-white'
                            : 'border-white/10 bg-white/5 text-gray-400'
                        }`}>
                          {trackIndex + 1}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-white">
                            {track.title?.trim() || `Untitled Track ${trackIndex + 1}`}
                          </span>
                          <span className="mt-0.5 block truncate text-xs text-gray-400">
                            {track.audioFile?.name || (track.existingAudioUrl ? 'Existing audio attached' : 'Audio needed')}
                          </span>
                        </span>
                        <span className="hidden shrink-0 items-center gap-2 sm:flex">
                          <span className={`rounded-full border px-2 py-1 text-[11px] ${
                            hasAudio
                              ? 'border-emerald-400/20 bg-emerald-500/10 text-emerald-300'
                              : 'border-amber-400/20 bg-amber-500/10 text-amber-300'
                          }`}>
                            {hasAudio ? 'Audio ready' : 'Needs audio'}
                          </span>
                          <span className={`rounded-full border px-2 py-1 text-[11px] ${
                            hasWriter
                              ? 'border-emerald-400/20 bg-emerald-500/10 text-emerald-300'
                              : 'border-amber-400/20 bg-amber-500/10 text-amber-300'
                          }`}>
                            {hasWriter ? 'Writer ready' : 'Needs writer'}
                          </span>
                        </span>
                        <span className="shrink-0 text-xs font-medium text-[#66a8ff]">Edit</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {trackEditorOpen && tracks.map((track, trackIndex) => (
                <div
                  key={`track-${trackIndex}`}
                  ref={trackIndex === activeTrackIndex ? activeTrackEditorRef : null}
                  className={`${trackIndex === activeTrackIndex ? 'block' : 'hidden'} rounded-xl border border-white/10 bg-surface-elevated p-4 sm:p-5`}
                  data-testid={`track-editor-${trackIndex + 1}`}
                  tabIndex={trackIndex === activeTrackIndex ? -1 : undefined}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between lg:sticky lg:top-20 lg:z-20 lg:-mx-5 lg:-mt-5 lg:h-24 lg:flex-nowrap lg:border-b lg:border-white/10 lg:bg-surface-elevated/95 lg:px-5 lg:py-4 lg:backdrop-blur">
                    <div className="min-w-0 sm:flex-1">
                      <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff]">Editing Track {trackIndex + 1}</p>
                      <p className="mt-1 truncate text-white font-semibold">{track.title?.trim() || `Untitled Track ${trackIndex + 1}`}</p>
                      <p className="truncate text-xs text-gray-400">
                        Inherits {track.inheritedPrimaryArtists.join(', ') || 'Primary Artist'}, {track.inheritedGenre || 'Genre'}, {track.inheritedLanguage || 'Language'}
                      </p>
                    </div>
                    <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end lg:shrink-0 lg:flex-nowrap">
                      {trackIndex > 0 && (
                        <Button type="button" variant="ghost" size="sm" onClick={() => copyCreditsFromTrackOne(trackIndex)} className="h-auto whitespace-normal text-left text-[#66a8ff] lg:whitespace-nowrap">
                          Copy Writers &amp; Credits from Track 1
                        </Button>
                      )}
                      {tracks.length > 1 && (
                        <Button type="button" variant="ghost" size="icon" onClick={() => removeTrack(trackIndex)} className="text-gray-400 hover:text-red-400" aria-label={`Remove track ${trackIndex + 1}`}>
                          <X className="w-4 h-4" />
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        onClick={handleTrackEditorDone}
                        className="bg-[#0070f3] text-white hover:bg-[#328bf6]"
                        data-testid={`track-editor-${trackIndex + 1}-done`}
                      >
                        Done
                        <Check className="ml-2 h-4 w-4" />
                      </Button>
                    </div>
                  </div>

                  <Tabs value={activeTrackPanel} onValueChange={setActiveTrackPanel} orientation={trackTabsOrientation} className="mt-5">
                    <div className="grid min-w-0 gap-5 lg:grid-cols-[176px_minmax(0,1fr)]">
                      <div className="min-w-0 lg:sticky lg:top-48 lg:self-start">
                        <p className="mb-2 hidden px-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-gray-600 lg:block">
                          Track sections
                        </p>
                        <TabsList className="flex h-auto w-full justify-start gap-1 overflow-x-auto rounded-lg border border-white/10 bg-black/20 p-1 lg:flex-col lg:items-stretch lg:overflow-visible">
                          <TabsTrigger
                            value="information"
                            className="shrink-0 justify-start gap-2 text-gray-400 data-[state=active]:bg-[#0070f3]/15 data-[state=active]:text-white lg:w-full"
                          >
                            <Music className="h-4 w-4" aria-hidden="true" />
                            Information
                          </TabsTrigger>
                          {isSimpleUpload ? (
                            <TabsTrigger
                              value="writers"
                              className="shrink-0 justify-start gap-2 text-gray-400 data-[state=active]:bg-[#0070f3]/15 data-[state=active]:text-white lg:w-full"
                              data-testid={`track-${trackIndex + 1}-writers-tab`}
                            >
                              <Users className="h-4 w-4" aria-hidden="true" />
                              Writers
                            </TabsTrigger>
                          ) : null}
                          {isSimpleUpload ? (
                            <TabsTrigger
                              value="credits"
                              className="shrink-0 justify-start gap-2 text-gray-400 data-[state=active]:bg-[#0070f3]/15 data-[state=active]:text-white lg:w-full"
                              data-testid={`track-${trackIndex + 1}-credits-tab`}
                              id={`track-${trackIndex + 1}-credits-tab`}
                            >
                              <Users className="h-4 w-4" aria-hidden="true" />
                              {requireNewTrackCredits ? 'Credits *' : 'Credits'}
                            </TabsTrigger>
                          ) : (
                            <TabsTrigger
                              value={isParticipantTrackPanel ? activeTrackPanel : 'artists'}
                              className="shrink-0 justify-start gap-2 text-gray-400 data-[state=active]:bg-[#0070f3]/15 data-[state=active]:text-white lg:w-full"
                              data-testid={`track-${trackIndex + 1}-participants-tab`}
                            >
                              <Users className="h-4 w-4" aria-hidden="true" />
                              Participants
                            </TabsTrigger>
                          )}
                          <TabsTrigger
                            value="audio"
                            className="shrink-0 justify-start gap-2 text-gray-400 data-[state=active]:bg-[#0070f3]/15 data-[state=active]:text-white lg:w-full"
                          >
                            <FileAudio className="h-4 w-4" aria-hidden="true" />
                            Audio
                          </TabsTrigger>
                          <TabsTrigger
                            value="lyrics"
                            className="shrink-0 justify-start gap-2 text-gray-400 data-[state=active]:bg-[#0070f3]/15 data-[state=active]:text-white lg:w-full"
                          >
                            <FileText className="h-4 w-4" aria-hidden="true" />
                            Lyrics
                          </TabsTrigger>
                        </TabsList>
                      </div>

                      <div className="min-w-0">
                        {isParticipantTrackPanel && !isSimpleUpload && (
                          <div
                            className="mb-5 flex w-full gap-1 overflow-x-auto rounded-lg border border-white/10 bg-black/20 p-1"
                            role="tablist"
                            aria-label={`Track ${trackIndex + 1} participant details`}
                          >
                            {participantTrackTabs.map((panel, panelIndex) => (
                              <button
                                key={panel.value}
                                type="button"
                                role="tab"
                                id={`track-${trackIndex + 1}-${panel.value}-tab`}
                                aria-controls={`track-${trackIndex + 1}-${panel.value}-panel`}
                                aria-selected={activeTrackPanel === panel.value}
                                tabIndex={activeTrackPanel === panel.value ? 0 : -1}
                                onClick={() => setActiveTrackPanel(panel.value)}
                                onKeyDown={(event) => {
                                  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                                  event.preventDefault();
                                  const nextPanelIndex = event.key === 'Home'
                                    ? 0
                                    : event.key === 'End'
                                      ? participantTrackTabs.length - 1
                                      : (panelIndex + (event.key === 'ArrowRight' ? 1 : -1) + participantTrackTabs.length) % participantTrackTabs.length;
                                  const nextPanel = participantTrackTabs[nextPanelIndex];
                                  setActiveTrackPanel(nextPanel.value);
                                  window.requestAnimationFrame(() => {
                                    document.getElementById(`track-${trackIndex + 1}-${nextPanel.value}-tab`)?.focus();
                                  });
                                }}
                                className={`shrink-0 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                                  activeTrackPanel === panel.value
                                    ? 'bg-[#0070f3] text-white'
                                    : 'text-gray-400 hover:bg-white/5 hover:text-white'
                                }`}
                                data-testid={`track-${trackIndex + 1}-${panel.value}-tab`}
                              >
                                {panel.label}
                              </button>
                            ))}
                          </div>
                        )}

                    <TabsContent value={activeTrackPanel === 'audio' ? 'audio' : 'information'} className="mt-5 space-y-4">

                  <div className={`${activeTrackPanel === 'information' ? 'grid' : 'hidden'} gap-4 sm:grid-cols-2`}>
                    <div>
                      <Label className="text-gray-300">Track Title *</Label>
                      <Input
                        value={track.title}
                        onChange={(e) => updateTrack(trackIndex, 'title', e.target.value)}
                        placeholder={`Track ${trackIndex + 1} title`}
                        className="mt-1 bg-surface border-white/10 text-white"
                      />
                    </div>
                    <div>
                      <Label className="text-gray-300">Track ISRC</Label>
                      <Input
                        value={track.isrc}
                        onChange={(e) => updateTrack(trackIndex, 'isrc', e.target.value)}
                        placeholder="Optional custom ISRC"
                        className="mt-1 bg-surface border-white/10 text-white"
                      />
                    </div>
                  </div>

                  <div className={`${activeTrackPanel === 'information' ? 'grid' : 'hidden'} gap-4 sm:grid-cols-2 lg:grid-cols-3`}>
                    <div>
                      <Label className="text-gray-300">Track Version</Label>
                      <Input
                        value={track.version || ''}
                        onChange={(event) => updateTrack(trackIndex, 'version', event.target.value)}
                        placeholder="Remix, Acoustic, Radio Edit"
                        className="mt-1 bg-surface border-white/10 text-white"
                        data-testid={`track-${trackIndex + 1}-version`}
                      />
                    </div>
                    <div>
                      <Label className="text-gray-300">ISWC</Label>
                      <Input
                        value={track.iswc || ''}
                        onChange={(event) => updateTrack(trackIndex, 'iswc', event.target.value)}
                        placeholder="Optional composition ISWC"
                        className="mt-1 bg-surface border-white/10 text-white"
                        data-testid={`track-${trackIndex + 1}-iswc`}
                      />
                    </div>
                    <div>
                      <Label className="text-gray-300">TikTok Start Time</Label>
                      <Input
                        value={track.tiktokStartTime || ''}
                        onChange={(event) => updateTrack(trackIndex, 'tiktokStartTime', event.target.value)}
                        placeholder="00:30"
                        inputMode="numeric"
                        className="mt-1 bg-surface border-white/10 text-white"
                        data-testid={`track-${trackIndex + 1}-tiktok-start`}
                      />
                      <p className="mt-1 text-xs text-gray-400">Use MM:SS.</p>
                    </div>
                    <div>
                      <Label className="text-gray-300">Track Language *</Label>
                      <Select
                        value={track.isInstrumental ? 'Instrumental' : (track.language || language)}
                        disabled={track.isInstrumental}
                        onValueChange={(value) => updateTrack(trackIndex, 'language', value)}
                      >
                        <SelectTrigger aria-label={`Track ${trackIndex + 1} language`} className="mt-1 bg-surface border-white/10 text-white" data-testid={`track-${trackIndex + 1}-language`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="bg-surface border-white/10">
                          {[...languages, 'Instrumental'].map((trackLanguage) => (
                            <SelectItem key={trackLanguage} value={trackLanguage} className="text-white">{trackLanguage}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-black/20 p-3 sm:col-span-2">
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <p className="text-sm font-medium text-white">Instrumental Track</p>
                          <p className="mt-1 text-xs text-gray-400">Instrumentals use the no-linguistic-content language code and do not send lyrics or explicit flags.</p>
                        </div>
                        <Switch
                          checked={Boolean(track.isInstrumental)}
                          onCheckedChange={(checked) => {
                            const nextValue = Boolean(checked);
                            updateTrackFields(trackIndex, nextValue ? {
                              isInstrumental: true,
                              language: 'Instrumental',
                              isExplicit: false,
                              cleanVersion: false,
                              lyrics: '',
                              lyricsOrigin: 'instrumental',
                            } : {
                              isInstrumental: false,
                              language: language || 'English',
                              lyricsOrigin: 'unknown',
                            });
                            if (nextValue && track.isExplicit) {
                              setExplicit(tracks.some((candidate, candidateIndex) => candidateIndex !== trackIndex && candidate.isExplicit));
                            }
                            setReleaseInstrumental(nextValue
                              ? tracks.every((candidate, candidateIndex) => candidateIndex === trackIndex || candidate.isInstrumental)
                              : false);
                          }}
                          aria-label={`Track ${trackIndex + 1} instrumental`}
                          data-testid={`track-${trackIndex + 1}-instrumental`}
                        />
                      </div>
                    </div>
                  </div>

                  <div className={activeTrackPanel === 'audio' ? 'block' : 'hidden'}>
                    {releaseNeedsFixes && (
                      <div className="mb-4 rounded-lg border border-emerald-400/25 bg-emerald-400/10 px-4 py-3 text-xs leading-5 text-emerald-200">
                        This release is in Needs Fixes. Replace any track master here, then save to upload the new audio and send the release back into review.
                      </div>
                    )}
                    <div className="mb-4 rounded-lg border border-[#66a8ff]/20 bg-[#0070f3]/10 px-4 py-3 text-xs leading-5 text-[#9fc8ff]">
                      Stereo, Dolby Atmos, instrumental alternates, and Apple Digital Master files stay attached to this TRB review/export submission. The export team finalizes supported provider delivery after review.
                    </div>
                    <Label className="text-gray-300">Audio Upload *</Label>
                    <label className={`mt-2 block relative border-2 border-dashed rounded-lg p-6 transition-colors ${
                      primaryAssetFilesLocked
                        ? 'cursor-not-allowed border-amber-500/25 bg-amber-500/5'
                        : track.audioFile
                          ? 'cursor-pointer border-[#0070f3]/50'
                          : 'cursor-pointer border-white/20 hover:border-white/40'
                    }`}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => {
                      event.preventDefault();
                      if (primaryAssetFilesLocked) return;
                      handleTrackAudioChange(trackIndex, event.dataTransfer.files?.[0]);
                    }}>
                      <input
                        type="file"
                        accept="audio/wav,audio/x-wav,audio/mpeg,audio/flac,audio/mp4,audio/x-m4a,.wav,.mp3,.flac,.m4a"
                        onChange={(e) => handleTrackAudioChange(trackIndex, e.target.files?.[0])}
                        disabled={primaryAssetFilesLocked}
                        className="hidden"
                      />
                      {track.audioFile ? (
                        <div className="flex items-center gap-4">
                          <div className="w-14 h-14 bg-[#0070f3]/20 rounded flex items-center justify-center">
                            <FileAudio className="w-7 h-7 text-[#0070f3]" />
                          </div>
                          <div>
                            <p className="text-white font-medium">{track.audioFile.name}</p>
                            <p className="text-sm text-gray-400">Click to change</p>
                          </div>
                        </div>
                      ) : (
                        <div className="text-center">
                          <FileAudio className="w-10 h-10 text-gray-400 mx-auto mb-3" />
                          <p className="text-gray-300">{primaryAssetFilesLocked ? 'Track audio locked after submission' : 'Click or drop track audio'}</p>
                          <p className="text-xs text-gray-400 mt-1">
                            {primaryAssetFilesLocked
                              ? 'TRB must return the release as Needs Fixes before this master can be replaced.'
                              : 'WAV, MP3, FLAC, or M4A'}
                          </p>
                        </div>
                      )}
                    </label>
                    {!track.audioFile && track.existingAudioUrl && (
                      <p className={`text-xs mt-2 ${primaryAssetFilesLocked ? 'text-amber-200' : 'text-emerald-300'}`}>
                        {primaryAssetFilesLocked
                          ? 'The submitted track audio is locked. It cannot be switched while this release is in review or approved.'
                          : 'Existing track audio is already attached. Upload a new file only if you want to replace it.'}
                      </p>
                    )}
                    {trackUploadStatus[trackIndex]?.message && (
                      <div className="mt-2 flex items-center gap-2 text-xs">
                        {trackUploadStatus[trackIndex].state === 'retrying' && <RefreshCcw className="w-3.5 h-3.5 text-amber-300" />}
                        {trackUploadStatus[trackIndex].state === 'processing' ? (
                          <Badge className="border-[#66a8ff]/30 bg-[#0070f3]/10 text-[#9fc8ff]">
                            {trackUploadStatus[trackIndex].message}
                          </Badge>
                        ) : (
                          <p className={
                            trackUploadStatus[trackIndex].state === 'error'
                              ? 'text-red-300'
                              : trackUploadStatus[trackIndex].state === 'done'
                                ? 'text-emerald-300'
                                : 'text-gray-400'
                          }>
                            {trackUploadStatus[trackIndex].message}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className={`${activeTrackPanel === 'audio' && !isSimpleUpload ? 'block' : 'hidden'} rounded-lg border border-white/10 bg-surface p-4`}>
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <p className="text-sm font-medium text-white">Dolby Atmos / Spatial Audio</p>
                        <p className="mt-1 text-xs text-gray-400">
                          Optional and free. Upload an ADM BWF WAV only if this track has a real Atmos master.
                        </p>
                      </div>
                      <Switch
                        aria-label={`Track ${trackIndex + 1} Dolby Atmos`}
                        checked={Boolean(track.atmosEnabled)}
                        onCheckedChange={(checked) => {
                          updateTrackFields(trackIndex, checked
                            ? { atmosEnabled: true }
                            : {
                              atmosEnabled: false,
                              atmosFile: null,
                              atmosSourceCertified: false,
                              atmosSyncConfirmed: false,
                            });
                          if (!checked) {
                            setAtmosUploadStatus((current) => ({
                              ...current,
                              [trackIndex]: { state: 'idle', message: '' },
                            }));
                          }
                        }}
                        data-testid={`track-${trackIndex + 1}-atmos-toggle`}
                      />
                    </div>

                    {track.atmosEnabled && (
                      <div className="mt-4 space-y-4">
                        <label
                          className={`block relative border-2 border-dashed rounded-lg p-6 cursor-pointer transition-colors ${
                            track.atmosFile ? 'border-[#0070f3]/50' : 'border-white/20 hover:border-white/40'
                          }`}
                          onDragOver={(event) => event.preventDefault()}
                          onDrop={(event) => {
                            event.preventDefault();
                            handleTrackAtmosChange(trackIndex, event.dataTransfer.files?.[0]);
                          }}
                        >
                          <input
                            type="file"
                            accept="audio/wav,audio/x-wav,.wav"
                            onChange={(event) => handleTrackAtmosChange(trackIndex, event.target.files?.[0])}
                            className="hidden"
                            data-testid={`track-${trackIndex + 1}-atmos-file`}
                          />
                          {track.atmosFile ? (
                            <div className="flex items-center gap-4">
                              <div className="w-14 h-14 bg-[#0070f3]/20 rounded flex items-center justify-center">
                                <FileAudio className="w-7 h-7 text-[#0070f3]" />
                              </div>
                              <div>
                                <p className="text-white font-medium">{track.atmosFile.name}</p>
                                <p className="text-sm text-gray-400">Click to change</p>
                              </div>
                            </div>
                          ) : (
                            <div className="text-center">
                              <FileAudio className="w-10 h-10 text-gray-400 mx-auto mb-3" />
                              <p className="text-gray-300">Click or drop ADM BWF WAV</p>
                              <p className="text-xs text-gray-400 mt-1">WAV up to 2GB. Stereo upmixes are not accepted.</p>
                            </div>
                          )}
                        </label>
                        {!track.atmosFile && track.existingAtmosUrl && (
                          <p className="text-xs text-emerald-300">
                            Existing Dolby Atmos file is already attached. Upload a new file only if you want to replace it.
                          </p>
                        )}

                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className="flex items-start gap-3 rounded-lg border border-white/10 bg-black/20 p-3">
                            <Checkbox
                              checked={Boolean(track.atmosSourceCertified)}
                              onCheckedChange={(checked) => updateTrack(trackIndex, 'atmosSourceCertified', Boolean(checked))}
                              className="mt-0.5"
                              data-testid={`track-${trackIndex + 1}-atmos-source-certified`}
                            />
                            <span className="text-sm text-gray-300">Created from multitracks or stems, not a stereo upmix.</span>
                          </label>
                          <label className="flex items-start gap-3 rounded-lg border border-white/10 bg-black/20 p-3">
                            <Checkbox
                              checked={Boolean(track.atmosSyncConfirmed)}
                              onCheckedChange={(checked) => updateTrack(trackIndex, 'atmosSyncConfirmed', Boolean(checked))}
                              className="mt-0.5"
                              data-testid={`track-${trackIndex + 1}-atmos-sync-confirmed`}
                            />
                            <span className="text-sm text-gray-300">Synced to the stereo master for this track.</span>
                          </label>
                        </div>

                        {(atmosUploadStatus[trackIndex]?.message || track.atmosQcStatus) && (
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            {atmosUploadStatus[trackIndex]?.state === 'retrying' && <RefreshCcw className="w-3.5 h-3.5 text-amber-300" />}
                            {track.atmosQcStatus && !atmosUploadStatus[trackIndex]?.message && (
                              <Badge className={track.atmosQcStatus === 'passed'
                                ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200'
                                : 'border-amber-400/30 bg-amber-500/10 text-amber-200'}
                              >
                                Atmos QC: {track.atmosQcStatus}
                              </Badge>
                            )}
                            {atmosUploadStatus[trackIndex]?.message && (
                              <p className={
                                atmosUploadStatus[trackIndex].state === 'error'
                                  ? 'text-red-300'
                                  : atmosUploadStatus[trackIndex].state === 'done'
                                    ? 'text-emerald-300'
                                    : 'text-gray-400'
                              }>
                                {atmosUploadStatus[trackIndex].message}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className={`${activeTrackPanel === 'audio' && !isSimpleUpload ? 'block' : 'hidden'} rounded-lg border border-white/10 bg-surface p-4`}>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <p className="text-sm font-medium text-white">Instrumental Alternate</p>
                        <p className="mt-1 text-xs text-gray-400">Optional clean instrumental master paired with this track. This does not replace the primary stereo audio.</p>
                      </div>
                      {(track.instrumentalAlternateFile || track.existingInstrumentalAlternateUrl) && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => removeTrackAsset(trackIndex, 'instrumentalAlternate')}
                          className="text-gray-400 hover:text-red-300"
                        >
                          <X className="mr-1 h-4 w-4" /> Remove
                        </Button>
                      )}
                    </div>
                    <label className={`mt-4 block cursor-pointer rounded-lg border-2 border-dashed p-5 transition-colors ${
                      track.instrumentalAlternateFile ? 'border-[#0070f3]/50' : 'border-white/20 hover:border-white/40'
                    }`}>
                      <input
                        type="file"
                        accept="audio/wav,audio/x-wav,audio/mpeg,audio/flac,audio/mp4,audio/x-m4a,.wav,.mp3,.flac,.m4a"
                        onChange={(event) => handleTrackInstrumentalAlternateChange(trackIndex, event.target.files?.[0])}
                        className="hidden"
                        data-testid={`track-${trackIndex + 1}-instrumental-alternate-file`}
                      />
                      <div className="flex items-center gap-3">
                        <FileAudio className="h-7 w-7 text-[#66a8ff]" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-white">
                            {track.instrumentalAlternateFile?.name || (track.existingInstrumentalAlternateUrl ? 'Existing instrumental alternate attached' : 'Choose instrumental alternate')}
                          </p>
                          <p className="mt-1 text-xs text-gray-400">WAV, MP3, FLAC, or M4A up to 1GB.</p>
                        </div>
                      </div>
                    </label>
                    {instrumentalAlternateUploadStatus[trackIndex]?.message && (
                      <p className={`mt-2 text-xs ${instrumentalAlternateUploadStatus[trackIndex].state === 'error' ? 'text-red-300' : instrumentalAlternateUploadStatus[trackIndex].state === 'done' ? 'text-emerald-300' : 'text-gray-400'}`}>
                        {instrumentalAlternateUploadStatus[trackIndex].message}
                      </p>
                    )}
                  </div>

                  <div className={`${activeTrackPanel === 'audio' && !isSimpleUpload ? 'block' : 'hidden'} rounded-lg border border-white/10 bg-surface p-4`}>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <p className="text-sm font-medium text-white">Apple Digital Master</p>
                        <p className="mt-1 text-xs text-gray-400">Optional. Add the certified mastering engineer email and the Apple Digital Masters WAV/BWF source.</p>
                      </div>
                      {(track.appleDigitalMasterFile || track.existingAppleDigitalMasterUrl) && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => removeTrackAsset(trackIndex, 'appleDigitalMaster')}
                          className="text-gray-400 hover:text-red-300"
                        >
                          <X className="mr-1 h-4 w-4" /> Remove
                        </Button>
                      )}
                    </div>
                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      <div>
                        <Label className="text-gray-300">Certified Engineer Email</Label>
                        <Input
                          type="email"
                          value={track.appleDigitalMasterEmail || ''}
                          onChange={(event) => updateTrack(trackIndex, 'appleDigitalMasterEmail', event.target.value)}
                          placeholder="engineer@example.com"
                          className="mt-1 bg-surface-elevated border-white/10 text-white"
                          data-testid={`track-${trackIndex + 1}-apple-digital-master-email`}
                        />
                      </div>
                      <label className={`cursor-pointer rounded-lg border-2 border-dashed p-4 transition-colors ${
                        track.appleDigitalMasterFile ? 'border-[#0070f3]/50' : 'border-white/20 hover:border-white/40'
                      }`}>
                        <input
                          type="file"
                          accept="audio/wav,audio/x-wav,.wav"
                          onChange={(event) => handleTrackAppleDigitalMasterChange(trackIndex, event.target.files?.[0])}
                          className="hidden"
                          data-testid={`track-${trackIndex + 1}-apple-digital-master-file`}
                        />
                        <div className="flex items-center gap-3">
                          <FileAudio className="h-7 w-7 text-[#66a8ff]" />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-white">
                              {track.appleDigitalMasterFile?.name || (track.existingAppleDigitalMasterUrl ? 'Existing Apple Digital Master attached' : 'Choose WAV/BWF source')}
                            </p>
                            <p className="mt-1 text-xs text-gray-400">WAV up to 2GB.</p>
                          </div>
                        </div>
                      </label>
                    </div>
                    {appleDigitalMasterUploadStatus[trackIndex]?.message && (
                      <p className={`mt-2 text-xs ${appleDigitalMasterUploadStatus[trackIndex].state === 'error' ? 'text-red-300' : appleDigitalMasterUploadStatus[trackIndex].state === 'done' ? 'text-emerald-300' : 'text-gray-400'}`}>
                        {appleDigitalMasterUploadStatus[trackIndex].message}
                      </p>
                    )}
                  </div>

                  <div className={`${activeTrackPanel === 'information' ? 'block' : 'hidden'} rounded-lg border border-white/10 bg-surface p-4`}>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <p className="text-sm font-medium text-white">AI Disclosure</p>
                        <p className="mt-1 text-xs text-gray-400">Required for every track, including Suno, Udio, AI vocals, AI beats, AI lyrics, or AI-assisted production.</p>
                      </div>
                      {isAiTrackDisclosureComplete(track) ? (
                        <Badge className="w-fit border-emerald-400/30 bg-emerald-500/10 text-emerald-200">Complete</Badge>
                      ) : (
                        <Badge className="w-fit border-amber-400/30 bg-amber-500/10 text-amber-200">Needs details</Badge>
                      )}
                    </div>
                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      <div>
                        <Label className="text-gray-300">AI Use *</Label>
                        <Select
                          value={track.aiUsage || 'none'}
                          onValueChange={(value) => {
                            updateTrackFields(trackIndex, value === 'none'
                              ? {
                                aiUsage: value,
                                aiTool: '',
                                aiPlan: 'none',
                                aiPaidPlanActiveAtCreation: false,
                                aiGeneratedVocals: false,
                                aiGeneratedInstrumental: false,
                                aiRightsConfirmed: false,
                              }
                              : { aiUsage: value });
                          }}
                        >
                          <SelectTrigger aria-label={`Track ${trackIndex + 1} AI use`} className="mt-1 bg-surface-elevated border-white/10 text-white">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="bg-surface border-white/10">
                            <SelectItem value="none" className="text-white">No AI used</SelectItem>
                            <SelectItem value="ai_assisted" className="text-white">AI-assisted</SelectItem>
                            <SelectItem value="ai_generated" className="text-white">AI-generated music</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label className="text-gray-300">Lyrics</Label>
                        <Select value={track.lyricsOrigin || 'unknown'} onValueChange={(value) => updateTrack(trackIndex, 'lyricsOrigin', value)}>
                          <SelectTrigger aria-label={`Track ${trackIndex + 1} lyrics origin`} className="mt-1 bg-surface-elevated border-white/10 text-white">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="bg-surface border-white/10">
                            {Object.entries(lyricsOriginLabels).map(([value, label]) => (
                              <SelectItem key={value} value={value} className="text-white">{label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    {(track.aiUsage || 'none') !== 'none' && (
                      <div className="mt-4 space-y-3">
                        <div className="grid gap-4 sm:grid-cols-2">
                          <div>
                            <Label className="text-gray-300">AI Tool *</Label>
                            <Input
                              value={track.aiTool || ''}
                              onChange={(event) => updateTrack(trackIndex, 'aiTool', event.target.value)}
                              placeholder="Suno, Udio, etc."
                              className="mt-1 bg-surface-elevated border-white/10 text-white"
                            />
                          </div>
                          <div>
                            <Label className="text-gray-300">Plan / License *</Label>
                            <Select value={track.aiPlan || 'unknown'} onValueChange={(value) => updateTrack(trackIndex, 'aiPlan', value)}>
                              <SelectTrigger aria-label={`Track ${trackIndex + 1} AI plan or license`} className="mt-1 bg-surface-elevated border-white/10 text-white">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent className="bg-surface border-white/10">
                                {aiPlanOptions.filter((option) => option.value !== 'none').map((option) => (
                                  <SelectItem key={option.value} value={option.value} className="text-white">{option.label}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                        {track.aiUsage !== 'none' && track.aiTool && !track.aiTool.toLowerCase().includes('google flow') ? (
                          <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs leading-5 text-red-100">
                            AI-generated or AI-assisted material is not accepted by TRB. Google Flow is the only permitted exception under the current Terms.
                          </p>
                        ) : ['suno_free_basic', 'other_free'].includes(track.aiPlan) && (
                          <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs leading-5 text-amber-100">
                            {track.aiPlan === 'suno_free_basic'
                              ? 'Suno Free/Basic outputs are personal and non-commercial under Suno\'s terms. Submitting this release will automatically reject it.'
                              : 'Free or non-commercial AI plans are not eligible for distribution monetization or Content ID.'}
                          </p>
                        )}
                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className="flex items-start gap-3 rounded-lg border border-white/10 bg-black/20 p-3">
                            <Checkbox
                              checked={Boolean(track.aiGeneratedVocals)}
                              onCheckedChange={(checked) => updateTrack(trackIndex, 'aiGeneratedVocals', Boolean(checked))}
                              className="mt-0.5"
                            />
                            <span className="text-sm text-gray-300">AI generated vocals</span>
                          </label>
                          <label className="flex items-start gap-3 rounded-lg border border-white/10 bg-black/20 p-3">
                            <Checkbox
                              checked={Boolean(track.aiGeneratedInstrumental)}
                              onCheckedChange={(checked) => updateTrack(trackIndex, 'aiGeneratedInstrumental', Boolean(checked))}
                              className="mt-0.5"
                            />
                            <span className="text-sm text-gray-300">AI generated beat or instrumental</span>
                          </label>
                        </div>
                        <label className="flex items-start gap-3 rounded-lg border border-white/10 bg-black/20 p-3">
                          <Checkbox
                            checked={Boolean(track.aiPaidPlanActiveAtCreation)}
                            onCheckedChange={(checked) => updateTrack(trackIndex, 'aiPaidPlanActiveAtCreation', Boolean(checked))}
                            className="mt-0.5"
                          />
                          <span className="text-sm text-gray-300">The paid commercial-use plan was active when this track was created.</span>
                        </label>
                        <label className="flex items-start gap-3 rounded-lg border border-white/10 bg-black/20 p-3">
                          <Checkbox
                            checked={Boolean(track.aiRightsConfirmed)}
                            onCheckedChange={(checked) => updateTrack(trackIndex, 'aiRightsConfirmed', Boolean(checked))}
                            className="mt-0.5"
                          />
                          <span className="text-sm text-gray-300">I have commercial rights for the AI-generated or AI-assisted material in this track.</span>
                        </label>
                      </div>
                    )}
                  </div>

                  {trackIndex === 0 && (
                    <div className={activeTrackPanel === 'audio' && !isSimpleUpload ? 'block' : 'hidden'}>
                      <Label className="text-gray-300">Beat / License Agreement</Label>
                      <p className="text-xs text-gray-400 mt-1">
                        Optional. Upload the beat lease, producer agreement, or license paperwork for this release.
                      </p>
                      <label
                        className={`mt-2 block relative border-2 border-dashed rounded-lg p-6 cursor-pointer transition-colors ${
                          agreementFile ? 'border-[#0070f3]/50' : 'border-white/20 hover:border-white/40'
                        }`}
                        onDragOver={(event) => event.preventDefault()}
                        onDrop={(event) => {
                          event.preventDefault();
                          handleAgreementChange(event.dataTransfer.files?.[0]);
                        }}
                      >
                        <input
                          type="file"
                          accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/jpeg,image/png,image/webp"
                          onChange={(e) => handleAgreementChange(e.target.files?.[0])}
                          className="hidden"
                        />
                        {agreementFile ? (
                          <div className="flex items-center gap-4">
                            <div className="w-14 h-14 bg-[#0070f3]/20 rounded flex items-center justify-center">
                              <FileText className="w-7 h-7 text-[#0070f3]" />
                            </div>
                            <div>
                              <p className="text-white font-medium">{agreementFile.name}</p>
                              <p className="text-sm text-gray-400">Click to change</p>
                            </div>
                          </div>
                        ) : (
                          <div className="text-center">
                            <FileText className="w-10 h-10 text-gray-400 mx-auto mb-3" />
                            <p className="text-gray-300">Click or drop agreement file here</p>
                            <p className="text-xs text-gray-400 mt-1">PDF, DOC, DOCX, JPG, PNG, or WEBP up to 20MB.</p>
                          </div>
                        )}
                      </label>
                      {!agreementFile && existingRelease?.agreement_document_path && (
                        <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
                          <p className="text-emerald-300">
                            Existing agreement is already attached. Upload a new file only if you want to replace it.
                          </p>
                          {existingRelease?.agreement_document_url && (
                            <a
                              href={existingRelease.agreement_document_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[#66a8ff] hover:text-white"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              Open current file
                            </a>
                          )}
                        </div>
                      )}
                      {agreementUploadStatus.message && (
                        <p className={`text-xs mt-2 ${
                          agreementUploadStatus.state === 'error'
                            ? 'text-red-300'
                            : agreementUploadStatus.state === 'done'
                              ? 'text-emerald-300'
                              : 'text-gray-400'
                        }`}>
                          {agreementUploadStatus.message}
                        </p>
                      )}
                    </div>
                  )}

                    </TabsContent>

                    <TabsContent value="lyrics" className="mt-5 space-y-4">
                      <div className="rounded-lg border border-white/10 bg-black/20 p-4">
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div className="flex items-center justify-between gap-4 rounded-lg border border-white/10 bg-surface p-3">
                            <div>
                              <p className="text-sm font-medium text-white">Explicit</p>
                              <p className="mt-1 text-xs text-gray-400">Mark only this track as explicit.</p>
                            </div>
                            <Switch
                              checked={Boolean(track.isExplicit)}
                              disabled={track.isInstrumental}
                              onCheckedChange={(checked) => {
                                const nextValue = Boolean(checked);
                                updateTrackFields(trackIndex, { isExplicit: nextValue, cleanVersion: nextValue ? false : track.cleanVersion });
                                if (nextValue) {
                                  setExplicit(true);
                                } else {
                                  setExplicit(tracks.some((candidate, candidateIndex) => candidateIndex !== trackIndex && candidate.isExplicit));
                                }
                              }}
                              aria-label={`Track ${trackIndex + 1} explicit`}
                              data-testid={`track-${trackIndex + 1}-explicit`}
                            />
                          </div>
                          <div className="flex items-center justify-between gap-4 rounded-lg border border-white/10 bg-surface p-3">
                            <div>
                              <p className="text-sm font-medium text-white">Clean Version</p>
                              <p className="mt-1 text-xs text-gray-400">This file is the clean counterpart of an explicit recording.</p>
                            </div>
                            <Switch
                              checked={Boolean(track.cleanVersion)}
                              disabled={track.isInstrumental}
                              onCheckedChange={(checked) => {
                                const nextValue = Boolean(checked);
                                updateTrackFields(trackIndex, { cleanVersion: nextValue, isExplicit: nextValue ? false : track.isExplicit });
                                if (nextValue) {
                                  setExplicit(tracks.some((candidate, candidateIndex) => candidateIndex !== trackIndex && candidate.isExplicit));
                                }
                              }}
                              aria-label={`Track ${trackIndex + 1} clean version`}
                              data-testid={`track-${trackIndex + 1}-clean-version`}
                            />
                          </div>
                        </div>
                        {track.isInstrumental ? (
                          <p className="mt-4 rounded-lg border border-[#66a8ff]/20 bg-[#0070f3]/10 px-3 py-3 text-sm text-[#9fc8ff]">
                            This track is instrumental, so lyrics and explicit/clean flags are disabled.
                          </p>
                        ) : (
                          <div className="mt-4 grid gap-4 sm:grid-cols-[220px_minmax(0,1fr)]">
                            <div>
                              <Label className="text-gray-300">Lyrics Origin</Label>
                              <Select value={track.lyricsOrigin || 'unknown'} onValueChange={(value) => updateTrack(trackIndex, 'lyricsOrigin', value)}>
                                <SelectTrigger aria-label={`Track ${trackIndex + 1} lyrics origin`} className="mt-1 bg-surface border-white/10 text-white">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="bg-surface border-white/10">
                                  {Object.entries(lyricsOriginLabels).filter(([value]) => value !== 'instrumental').map(([value, label]) => (
                                    <SelectItem key={value} value={value} className="text-white">{label}</SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                            <div>
                              <Label htmlFor={`track-${trackIndex + 1}-lyrics`} className="text-gray-300">
                                {requireNewTrackCredits ? 'Lyrics *' : 'Lyrics'}
                              </Label>
                              <Textarea
                                id={`track-${trackIndex + 1}-lyrics`}
                                aria-required={requireNewTrackCredits}
                                value={track.lyrics || ''}
                                onChange={(event) => updateTrack(trackIndex, 'lyrics', event.target.value)}
                                placeholder="Enter the lyrics as performed."
                                className="mt-1 min-h-52 whitespace-pre-wrap bg-surface border-white/10 text-white"
                                data-testid={`track-${trackIndex + 1}-lyrics`}
                              />

                            </div>
                          </div>
                        )}
                      </div>
                    </TabsContent>

                    <TabsContent value="writers" className="mt-5">

                  <div
                    id={`track-${trackIndex + 1}-writers-panel`}
                    role="tabpanel"
                    aria-labelledby={`track-${trackIndex + 1}-writers-tab`}
                    tabIndex={0}
                    className="rounded-lg border border-white/10 bg-black/20 p-4"
                  >
                    <Label className="text-gray-300">Writer Roles</Label>
                    <p className="text-xs text-gray-400 mt-1">
                      Every track needs at least one songwriter. TRB automatically splits full names for Delivery API; a one-word name uses A as the fallback last name. Then choose Composer and/or Lyricist.
                    </p>
                    <div className="space-y-3 mt-2">
                      {(track.writers || []).map((writer, writerIndex) => (
                        <div key={writerIndex} className="grid gap-2 rounded-lg border border-white/10 bg-surface p-3 sm:grid-cols-[minmax(0,1fr)_minmax(180px,0.7fr)_auto] sm:items-start">
                          <Input
                            value={normalizeCreditEntry(writer).name}
                            onChange={(e) => updateTrackWriter(trackIndex, writerIndex, 'name', e.target.value)}
                            placeholder="Writer legal name"
                            maxLength={120}
                            className="bg-surface border-white/10 text-white"
                          />
                          <Popover>
                            <PopoverTrigger asChild>
                              <Button type="button" variant="outline" className="min-w-0 justify-between border-white/10 bg-surface-elevated text-gray-200 hover:bg-white/5 hover:text-white">
                                <span className="truncate">{normalizeCreditEntry(writer).roles.join(', ') || 'Select writer roles'}</span>
                                <ListChecks className="ml-2 h-4 w-4 shrink-0 text-[#66a8ff]" />
                              </Button>
                            </PopoverTrigger>
                            <PopoverContent align="start" className="w-64 border-white/10 bg-surface-elevated p-3 text-white">
                              <p className="mb-2 text-xs uppercase tracking-[0.18em] text-gray-400">Writer roles</p>
                              <div className="space-y-2">
                                {writerRoles.map((role) => {
                                  const checked = normalizeCreditEntry(writer).roles.includes(role);
                                  return (
                                    <label key={role} className="flex cursor-pointer items-center gap-3 rounded-md border border-white/10 bg-black/20 px-3 py-2 text-sm text-gray-200">
                                      <Checkbox
                                        checked={checked}
                                        onCheckedChange={() => toggleTrackWriterRole(trackIndex, writerIndex, role)}
                                        className="border-white/20 data-[state=checked]:border-[#0070f3] data-[state=checked]:bg-[#0070f3]"
                                      />
                                      <span>{role}</span>
                                    </label>
                                  );
                                })}
                              </div>
                            </PopoverContent>
                          </Popover>
                          <Button type="button" variant="ghost" size="icon" onClick={() => removeTrackWriter(trackIndex, writerIndex)} className="text-gray-400 hover:text-red-400" aria-label={`Remove writer ${writerIndex + 1}`}>
                            <X className="w-4 h-4" />
                          </Button>
                        </div>
                      ))}
                      <Button type="button" variant="ghost" size="sm" onClick={() => addTrackWriter(trackIndex)} className="text-[#0070f3]">
                        <Plus className="w-4 h-4 mr-1" /> Add Writer
                      </Button>
                    </div>
                  </div>

                    </TabsContent>

                    <TabsContent value="credits" className="mt-5">

                  <div
                    id={`track-${trackIndex + 1}-credits-panel`}
                    role="tabpanel"
                    aria-labelledby={`track-${trackIndex + 1}-credits-tab`}
                    tabIndex={0}
                    className="rounded-lg border border-white/10 bg-black/20 p-4"
                  >
                    <Label className="text-gray-300">Production and Performance Credits</Label>
                    <p className="text-xs text-gray-400 mt-1">
                      {requireNewTrackCredits
                        ? track.isInstrumental
                          ? 'Name at least one Producer.'
                          : 'Name at least one producer and one vocalist. One person can hold both roles.'
                        : 'Add production and performance credits separately from the writer roles.'}
                    </p>
                    <div className="space-y-3 mt-2">
                      {(track.credits || []).map((credit, creditIndex) => (
                        <div key={creditIndex} className="grid gap-2 rounded-lg border border-white/10 bg-surface p-3 sm:grid-cols-[minmax(0,1fr)_minmax(200px,0.8fr)_auto] sm:items-start">
                          <Input
                            value={normalizeCreditEntry(credit).name}
                            onChange={(e) => updateTrackCredit(trackIndex, creditIndex, 'name', e.target.value)}
                            placeholder="Credit legal name"
                            maxLength={120}
                            className="bg-surface border-white/10 text-white"
                          />
                          <Popover>
                            <PopoverTrigger asChild>
                              <Button type="button" variant="outline" className="min-w-0 justify-between border-white/10 bg-surface-elevated text-gray-200 hover:bg-white/5 hover:text-white">
                                <span className="truncate">{normalizeCreditEntry(credit).roles.join(', ') || 'Select credit roles'}</span>
                                <ListChecks className="ml-2 h-4 w-4 shrink-0 text-[#66a8ff]" />
                              </Button>
                            </PopoverTrigger>
                            <PopoverContent align="start" className="max-h-80 w-72 overflow-y-auto border-white/10 bg-surface-elevated p-3 text-white">
                              <p className="mb-2 text-xs uppercase tracking-[0.18em] text-gray-400">Credit roles</p>
                              <div className="space-y-2">
                                {Array.from(new Set([...additionalCreditRoles, ...normalizeCreditEntry(credit).roles])).map((role) => {
                                  const checked = normalizeCreditEntry(credit).roles.includes(role);
                                  return (
                                    <label key={role} className="flex cursor-pointer items-center gap-3 rounded-md border border-white/10 bg-black/20 px-3 py-2 text-sm text-gray-200">
                                      <Checkbox
                                        checked={checked}
                                        onCheckedChange={() => toggleTrackCreditRole(trackIndex, creditIndex, role)}
                                        className="border-white/20 data-[state=checked]:border-[#0070f3] data-[state=checked]:bg-[#0070f3]"
                                      />
                                      <span>{role}</span>
                                    </label>
                                  );
                                })}
                              </div>
                            </PopoverContent>
                          </Popover>
                          <Button type="button" variant="ghost" size="icon" onClick={() => removeTrackCredit(trackIndex, creditIndex)} className="text-gray-400 hover:text-red-400" aria-label={`Remove credit ${creditIndex + 1}`}>
                            <X className="w-4 h-4" />
                          </Button>
                        </div>
                      ))}
                      <Button type="button" variant="ghost" size="sm" onClick={() => addTrackCredit(trackIndex)} className="text-[#0070f3]">
                        <Plus className="w-4 h-4 mr-1" /> Add Additional Credit
                      </Button>
                    </div>
                  </div>

                    </TabsContent>

                    <TabsContent value="artists" className="mt-5">

                  <div
                    id={`track-${trackIndex + 1}-artists-panel`}
                    role="tabpanel"
                    aria-labelledby={`track-${trackIndex + 1}-artists-tab`}
                    tabIndex={0}
                    className="rounded-lg border border-white/10 bg-black/20 p-4"
                  >
                    <Label className="text-gray-300">Track Guest Artists</Label>
                    <p className="text-xs text-gray-400 mt-1 mb-2">Featured artists belong to the specific track they appear on.</p>
                    <div className="space-y-3 mt-2">
                      {(track.guestContributors || []).map((artist, contributorIndex) => {
                        const currentArtist = normalizeContributorEntry(artist);
                        return (
                          <div key={`track-contributor-${trackIndex}-${contributorIndex}`} className="rounded-lg border border-white/10 bg-surface p-3 space-y-3">
                            {artistLibrary.length > 0 && (
                              <div>
                                <Label className="text-gray-400 text-xs">Use a saved artist</Label>
                                <Select
                                  value={currentArtist.libraryKey || undefined}
                                  onValueChange={(value) => applySavedTrackContributor(trackIndex, contributorIndex, value)}
                                >
                                  <SelectTrigger aria-label={`Use a saved artist for track ${trackIndex + 1} contributor ${contributorIndex + 1}`} className="mt-1 bg-surface-elevated border-white/10 text-white" data-testid={`track-${trackIndex + 1}-saved-artist-${contributorIndex + 1}`}>
                                    <SelectValue placeholder="Choose from previously used artists" />
                                  </SelectTrigger>
                                  <SelectContent className="max-h-72 bg-surface border-white/10">
                                    {artistLibrary.map((savedArtist) => (
                                      <SelectItem key={savedArtist.key} value={savedArtist.key} className="text-white">{savedArtist.name}</SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                            )}
                            <div className="grid sm:grid-cols-[1.4fr_0.8fr_auto] gap-2">
                              <Input
                                value={currentArtist.name || ''}
                                onChange={(e) => updateTrackContributor(trackIndex, contributorIndex, { name: e.target.value, libraryKey: '' })}
                                placeholder="Artist name"
                                className="bg-surface border-white/10 text-white"
                              />
                              <Select
                                value={currentArtist.roleType || 'featured'}
                                onValueChange={(value) => updateTrackContributor(trackIndex, contributorIndex, { roleType: value, libraryKey: '' })}
                              >
                                <SelectTrigger aria-label={`Track ${trackIndex + 1} contributor ${contributorIndex + 1} role`} className="bg-surface border-white/10 text-white">
                                  <SelectValue placeholder="Artist type" />
                                </SelectTrigger>
                                <SelectContent className="bg-surface border-white/10">
                                  {Object.entries(TRACK_CONTRIBUTOR_ROLES).map(([value, label]) => (
                                    <SelectItem key={value} value={value} className="text-white">{label}</SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                              <Button type="button" variant="ghost" size="icon" onClick={() => removeTrackContributor(trackIndex, contributorIndex)} className="text-gray-400 hover:text-red-400" aria-label={`Remove track ${trackIndex + 1} contributor ${contributorIndex + 1}`}>
                                <X className="w-4 h-4" />
                              </Button>
                            </div>
                            {currentArtist.roleType !== 'remixer' && currentArtist.name?.trim() && (
                              <>
                                <div className="grid sm:grid-cols-2 gap-3">
                                  <div>
                                    <Label className="text-gray-400 text-xs">Spotify Artist URI</Label>
                                    <Input
                                      value={currentArtist.spotifyUri || ''}
                                      onChange={(e) => updateTrackContributor(trackIndex, contributorIndex, { spotifyUri: e.target.value, libraryKey: '' })}
                                      placeholder="Spotify artist link or URI"
                                      className="mt-1 bg-surface border-white/10 text-white text-sm"
                                    />
                                  </div>
                                  <div>
                                    <Label className="text-gray-400 text-xs">Apple Music Artist Link or ID</Label>
                                    <Input
                                      value={currentArtist.appleId || ''}
                                      onChange={(e) => updateTrackContributor(trackIndex, contributorIndex, { appleId: e.target.value, libraryKey: '' })}
                                      placeholder="Apple Music artist link or ID"
                                      className="mt-1 bg-surface border-white/10 text-white text-sm"
                                    />
                                  </div>
                                </div>
                                <div className="flex items-center justify-between">
                                  <span className="text-xs text-gray-400 flex items-center gap-1">
                                    <Instagram className="w-3 h-3" /> Add socials?
                                  </span>
                                  <Switch
                                    aria-label={`Add social profiles for track ${trackIndex + 1} contributor ${contributorIndex + 1}`}
                                    checked={currentArtist.showSocials || false}
                                    onCheckedChange={(value) => updateTrackContributor(trackIndex, contributorIndex, { showSocials: value, libraryKey: '' })}
                                  />
                                </div>
                                {currentArtist.showSocials && (
                                  <div className="grid grid-cols-2 gap-2">
                                    <Input
                                      value={currentArtist.instagram || ''}
                                      onChange={(e) => updateTrackContributor(trackIndex, contributorIndex, { instagram: e.target.value, libraryKey: '' })}
                                      placeholder="@instagram"
                                      className="bg-surface border-white/10 text-white text-sm"
                                    />
                                    <Input
                                      value={currentArtist.tiktok || ''}
                                      onChange={(e) => updateTrackContributor(trackIndex, contributorIndex, { tiktok: e.target.value, libraryKey: '' })}
                                      placeholder="@tiktok"
                                      className="bg-surface border-white/10 text-white text-sm"
                                    />
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        );
                      })}
                      <Button type="button" variant="ghost" size="sm" onClick={() => addTrackContributor(trackIndex)} className="text-[#0070f3]">
                        <Plus className="w-4 h-4 mr-1" /> Add Track Artist
                      </Button>
                    </div>
                  </div>

                    </TabsContent>
                      </div>
                    </div>
                  </Tabs>
                  <div className="mt-5 flex justify-end border-t border-white/10 pt-4 lg:hidden">
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleTrackEditorDone}
                      className="w-full bg-[#0070f3] text-white hover:bg-[#328bf6] sm:w-auto"
                      data-testid={`track-editor-${trackIndex + 1}-done-mobile`}
                    >
                      Done Editing
                      <Check className="ml-2 h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            {(showAllSimpleSections || stepFiveView === 'tracks') && audioProcessingMessage && (
              <Badge className="border-[#66a8ff]/30 bg-[#0070f3]/10 text-[#9fc8ff]" data-testid="audio-processing-badge">
                {audioProcessingMessage}
              </Badge>
            )}

            {(showAllSimpleSections || stepFiveView === 'tracks') && uploadProgress > 0 && uploadProgress < 100 && (
              <div>
                <Progress value={uploadProgress} aria-label="Release upload progress" className="h-2" />
                <p className="text-sm text-gray-400 mt-2">{uploadPhase} {uploadProgress}%</p>
              </div>
            )}
          </div>
        );

      case 6:
        return (
          <div className="space-y-6">
            <div className="rounded-lg border border-[#0070f3]/20 bg-[#0070f3]/5 p-5">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-4">
                <div>
                  <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff] mb-2">Release Readiness</p>
                  <h3 className="font-unbounded text-lg text-white">Score: {readiness.score}%</h3>
                  <p className="text-sm text-gray-400 mt-1">This score helps catch common delivery blockers before you submit.</p>
                </div>
                <div className="w-full sm:w-56">
                  <Progress value={readiness.score} aria-label="Release readiness" className="h-2" />
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-3 text-sm">
                {readiness.checks.map((check) => (
                  <div key={check.label} className="rounded-lg border border-white/10 bg-surface px-3 py-3 text-gray-300">
                    <span className={check.pass ? 'text-emerald-300' : 'text-amber-300'}>{check.pass ? 'Ready' : 'Needs work'}</span>
                    <p className="text-white mt-1">{check.label}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-lg border border-white/10 bg-surface-elevated p-5">
              <h3 className="font-semibold text-white mb-3">{isVideoDistribution ? 'Video Summary' : `${releaseFormat} Summary`}</h3>
              <div className="grid sm:grid-cols-2 gap-3 text-sm">
                <p className="text-gray-400">{reviewTitleLabel}: <span className="text-white">{title || '—'}</span></p>
                {!isVideoDistribution && <p className="text-gray-400">Release Format: <span className="text-white">{releaseFormat}{releaseVersion ? ` — ${releaseVersion}` : ''}</span></p>}
                <p className="text-gray-400">
                  {isVideoDistribution ? 'Channel setup' : 'Tracks'}:
                  <span className="text-white ml-1">
                    {isVideoDistribution
                      ? (vevoChannelAction === 'create' ? 'New channel requested' : 'Existing channel supplied')
                      : tracks.length}
                  </span>
                </p>
                <p className="text-gray-400">Primary Artist: <span className="text-white">{primaryArtists.filter((artist) => artist.name.trim()).map((artist) => artist.name).join(', ') || '—'}</span></p>
                <p className="text-gray-400">UPC: <span className="text-white">{upc || 'Distributor generated'}</span></p>
                <p className="text-gray-400">Release Date: <span className="text-white">{releaseDate ? format(releaseDate, 'PPP') : '—'} at {releaseTime} ({releaseTimezone})</span></p>
                {!isVideoDistribution && <p className="text-gray-400">Original / Pre-order: <span className="text-white">{originalReleaseDate || 'Not set'} / {preorderDate || 'Not set'}</span></p>}
                {!isVideoDistribution && <p className="text-gray-400">License: <span className="text-white">{licenseType} · {territories}</span></p>}
                {!isVideoDistribution && <p className="text-gray-400">Instrumental: <span className="text-white">{tracks.every((track) => track.isInstrumental) ? 'Yes' : 'No / mixed'}</span></p>}
                <p className="text-gray-400">Agreement: <span className="text-white">{agreementFile?.name || existingRelease?.agreement_document_original_filename || 'Not attached'}</span></p>
                {!isVideoDistribution && (
                  <p className="text-gray-400">AI Disclosure: <span className="text-white">{releaseAiDisclosure.ai_usage === 'none' ? 'No AI disclosed' : `${releaseAiDisclosure.ai_track_count} track${releaseAiDisclosure.ai_track_count === 1 ? '' : 's'} disclosed`}</span></p>
                )}
                {!isVideoDistribution && canAccessAppleMotionArtwork && (
                  <p className="text-gray-400">Apple Motion Artwork: <span className="text-white">{motionArtworkEnabled ? `1:1 ${motionArtworkFiles['1x1']?.name || existingRelease?.apple_motion_artwork?.['1x1']?.original_filename || 'missing'} · 3:4 ${motionArtworkFiles['3x4']?.name || existingRelease?.apple_motion_artwork?.['3x4']?.original_filename || 'missing'}` : 'Not selected'}</span></p>
                )}
                {isVideoDistribution && (
                  <p className="text-gray-400">Video File: <span className="text-white">{videoFile?.name || existingRelease?.video_original_filename || (existingRelease?.video_path ? 'Existing video attached' : 'Missing file')}</span></p>
                )}
              </div>
            </div>

            <div className="rounded-lg border border-white/10 bg-surface-elevated p-5">
              <h3 className="font-semibold text-white">Notes for TRB Review</h3>
              <p className="mt-1 text-sm text-gray-400">These notes and the optional attachment go only to The Record Base reviewers. They do not bypass the review or export queue.</p>
              <Textarea
                value={submissionNotes}
                onChange={(event) => setSubmissionNotes(event.target.value)}
                placeholder="Add anything our review team should verify before export."
                className="mt-4 min-h-28 bg-surface border-white/10 text-white"
                data-testid="submission-notes"
              />
              <div className="mt-4 rounded-lg border border-white/10 bg-black/20 p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white">Optional Review Attachment</p>
                    <p className="mt-1 truncate text-xs text-gray-400">
                      {submissionAttachmentFile?.name || existingRelease?.submission_attachment_original_filename || 'PDF, DOC, DOCX, TXT, JPG, PNG, or WEBP up to 20MB.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <label className="inline-flex cursor-pointer items-center rounded-md border border-white/10 px-3 py-2 text-sm text-white hover:bg-white/5">
                      <UploadCloud className="mr-2 h-4 w-4" />
                      {submissionAttachmentFile || existingRelease?.submission_attachment_path ? 'Replace' : 'Attach file'}
                      <input
                        type="file"
                        accept=".pdf,.doc,.docx,.txt,.jpg,.jpeg,.png,.webp,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,image/jpeg,image/png,image/webp"
                        onChange={(event) => handleSubmissionAttachmentChange(event.target.files?.[0])}
                        className="hidden"
                        data-testid="submission-attachment"
                      />
                    </label>
                    {(submissionAttachmentFile || existingRelease?.submission_attachment_path) && (
                      <Button type="button" variant="ghost" size="sm" onClick={removeSubmissionAttachment} className="text-gray-400 hover:text-red-300">
                        <X className="mr-1 h-4 w-4" /> Remove
                      </Button>
                    )}
                  </div>
                </div>
                {submissionAttachmentUploadStatus.message && (
                  <p className={`mt-2 text-xs ${submissionAttachmentUploadStatus.state === 'error' ? 'text-red-300' : submissionAttachmentUploadStatus.state === 'done' ? 'text-emerald-300' : 'text-gray-400'}`}>
                    {submissionAttachmentUploadStatus.message}
                  </p>
                )}
              </div>
            </div>

            {renderStoreDeliveryCard()}
            {renderAdditionalDeliveryCard()}

            {isVideoDistribution ? (
              <div className="rounded-lg border border-white/10 bg-surface-elevated p-5 space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <h3 className="font-semibold text-white">Video Delivery Review</h3>
                    <p className="text-sm text-gray-400">This request is queued for the delivery team once you submit it.</p>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-gray-200">
                    <p className="text-xs uppercase tracking-[0.18em] text-gray-400">TRB video channel</p>
                    <p className="mt-1 text-white">{vevoChannelAction === 'create' ? 'Create a new channel' : 'Use existing channel'}</p>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-white/10 bg-black/20 p-4 text-sm text-gray-300">
                    <p className="text-xs uppercase tracking-[0.2em] text-gray-400 mb-2">Specs</p>
                    <ul className="space-y-2">
                      {videoDeliverySpecs.concat(videoAudioSpecs).map((item) => (
                        <li key={item} className="flex gap-2">
                          <span className="mt-1 h-1.5 w-1.5 rounded-full bg-[#0070f3]" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-black/20 p-4 text-sm text-gray-300">
                    <p className="text-xs uppercase tracking-[0.2em] text-gray-400 mb-2">Visual assets</p>
                    <ul className="space-y-2">
                      {videoAssetChecklist.map((item) => (
                        <li key={item} className="flex gap-2">
                          <span className="mt-1 h-1.5 w-1.5 rounded-full bg-emerald-400" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="rounded-lg border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-100">
                  <p className="text-xs uppercase tracking-[0.2em] text-red-200 mb-2">No-go list</p>
                  <ul className="space-y-2">
                    {videoNoGoList.map((item) => (
                      <li key={item} className="flex gap-2">
                        <span className="mt-1 h-1.5 w-1.5 rounded-full bg-red-300" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-lg border border-white/10 bg-surface p-4">
                  <div className="flex items-start gap-3">
                    <Checkbox
                      checked={videoBetaAcknowledged}
                      onCheckedChange={(checked) => setVideoBetaAcknowledged(Boolean(checked))}
                      className="mt-1"
                      data-testid="video-beta-acknowledged"
                    />
                    <div>
                      <p className="text-white font-medium">Please acknowledge the video distribution checklist.</p>
                      <p className="text-sm text-gray-400 mt-1">
                        This confirms you understand the delivery requirements before payment and upload.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border border-white/10 bg-black/20 p-4 text-sm text-gray-300">
                  <p className="text-xs uppercase tracking-[0.2em] text-gray-400 mb-2">Channel notes</p>
                  <p className="text-white">{vevoChannelAction === 'create' ? 'New TRB Managed Channel request included.' : 'Existing YouTube/OAC channel reference attached.'}</p>
                  {vevoChannelAction === 'existing' && vevoChannelReference.trim() && (
                    <p className="mt-1 text-gray-400 font-mono break-all">{vevoChannelReference.trim()}</p>
                  )}
                  <p className="mt-2 text-gray-400">
                    TRB Managed Channels need 21 days before release. Existing YouTube/OAC channels need 10 business days. New channel creation now routes through the TRB Channel dashboard checkout.
                  </p>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-white/10 bg-surface-elevated p-5">
                <div className="flex items-center justify-between gap-3 mb-4">
                  <div>
                    <h3 className="font-semibold text-white">Track Metadata</h3>
                    <p className="text-sm text-gray-400">Review every track before submitting the release.</p>
                  </div>
                  <p className="text-sm text-gray-400">
                    <span className="text-white font-medium">{tracks.length}</span> track{tracks.length === 1 ? '' : 's'}
                  </p>
                </div>

                <div className="space-y-3">
                  {tracks.map((track, trackIndex) => {
                  const trackArtistNames = [
                    ...(track.inheritedPrimaryArtists || []),
                    ...((track.guestContributors || [])
                      .map((artist) => normalizeContributorEntry(artist))
                      .filter((artist) => artist.name?.trim())
                      .map((artist) => {
                        if (artist.roleType === 'additional_primary') return `${artist.name.trim()} (primary)`;
                        if (artist.roleType === 'remixer') return `${artist.name.trim()} (remixer)`;
                        return artist.name.trim();
                      })),
                  ];
                  const uniqueTrackArtistNames = [...new Set(trackArtistNames.filter(Boolean))];

                  return (
                    <div
                      key={`review-track-${trackIndex}`}
                      className="rounded-lg border border-white/10 bg-surface px-4 py-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                        <div>
                          <p className="text-white font-medium">
                            {trackIndex + 1}. {getDisplayTrackTitle(track, trackIndex)}{track.version ? ` (${track.version})` : ''}
                          </p>
                          <p className="text-xs text-gray-400 mt-1">
                            {uniqueTrackArtistNames.join(', ') || 'Primary Artist'} • {track.inheritedGenre || genre || 'Genre'}{effectiveSecondaryGenre ? ` / ${effectiveSecondaryGenre}` : ''} • {track.isInstrumental ? 'Instrumental' : (track.language || language || 'Language')}
                          </p>
                        </div>
                      <div className="text-sm text-gray-400 sm:text-right">
                        <p>ISRC: <span className="text-white">{track.isrc?.trim() || 'Distributor generated'}</span></p>
                        <p className="mt-1">ISWC / TikTok: <span className="text-white">{track.iswc?.trim() || 'Not set'} / {track.tiktokStartTime || '00:30'}</span></p>
                        <p className="mt-1">Audio: <span className="text-white">{track.audioFile?.name || (track.existingAudioUrl ? 'Existing audio attached' : 'Missing file')}</span></p>
                        <p className="mt-1">Dolby Atmos: <span className="text-white">{track.atmosEnabled ? (track.atmosFile?.name || (track.existingAtmosUrl ? `Attached${track.atmosQcStatus ? ` (${track.atmosQcStatus})` : ''}` : 'Missing ADM BWF')) : 'Not selected'}</span></p>
                        <p className="mt-1">Instrumental alternate: <span className="text-white">{track.instrumentalAlternateFile?.name || (track.existingInstrumentalAlternateUrl ? 'Attached' : 'Not attached')}</span></p>
                        <p className="mt-1">Apple Digital Master: <span className="text-white">{track.appleDigitalMasterFile?.name || (track.existingAppleDigitalMasterUrl ? 'Attached' : 'Not attached')}</span></p>
                        <p className="mt-1">Lyrics: <span className="text-white">{track.isInstrumental ? 'Instrumental' : track.isExplicit ? 'Explicit' : track.cleanVersion ? 'Clean version' : track.lyrics?.trim() ? 'Attached' : 'Not attached'}</span></p>
                        <p className="mt-1">AI: <span className="text-white">{aiUsageLabels[track.aiUsage || 'none'] || 'No AI used'}</span></p>
                      </div>
                      </div>

                      {(track.aiUsage || 'none') !== 'none' && (
                        <div className="mt-3 rounded-lg border border-[#0070f3]/20 bg-[#0070f3]/10 px-3 py-2 text-sm text-gray-300">
                          <p><span className="text-gray-400">Tool:</span> <span className="text-white">{track.aiTool || 'Missing'}</span></p>
                          <p className="mt-1"><span className="text-gray-400">Plan:</span> <span className="text-white">{aiPlanOptions.find((option) => option.value === track.aiPlan)?.label || track.aiPlan || 'Missing'}</span></p>
                          <p className="mt-1"><span className="text-gray-400">Lyrics:</span> <span className="text-white">{lyricsOriginLabels[track.lyricsOrigin || 'unknown'] || 'Unknown'}</span></p>
                        </div>
                      )}

                      {(track.writers?.length > 0 || track.credits?.length > 0) && (
                        <div className="mt-3 grid sm:grid-cols-2 gap-3 text-sm">
                          <div>
                            <p className="text-gray-400 uppercase tracking-[0.2em] text-[11px] mb-2">Writer Roles</p>
                            {track.writers?.length > 0 ? (
                              <div className="space-y-1">
                                {track.writers.map((writer, writerIndex) => (
                                  <p key={`review-writer-${trackIndex}-${writerIndex}`} className="text-gray-300">
                                    <span className="text-white">{writer.name || 'Unnamed'}</span>
                                    {normalizeCreditEntry(writer).roles.length > 0 ? ` • ${normalizeCreditEntry(writer).roles.join(', ')}` : ''}
                                  </p>
                                ))}
                              </div>
                            ) : (
                              <p className="text-red-300">Writer required</p>
                            )}
                          </div>
                          <div>
                            <p className="text-gray-400 uppercase tracking-[0.2em] text-[11px] mb-2">Additional Credits</p>
                            {track.credits?.length > 0 ? (
                              <div className="space-y-1">
                                {track.credits.map((credit, creditIndex) => (
                                  <p key={`review-credit-${trackIndex}-${creditIndex}`} className="text-gray-300">
                                    <span className="text-white">{credit.name || 'Unnamed'}</span>
                                    {normalizeCreditEntry(credit).roles.length > 0 ? ` • ${normalizeCreditEntry(credit).roles.join(', ')}` : ''}
                                  </p>
                                ))}
                              </div>
                            ) : (
                              <p className="text-gray-400">No additional credits added</p>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                  })}
                </div>
              </div>
            )}

            <div className={`${isSimpleUpload ? 'hidden' : ''} rounded-lg border border-white/10 bg-surface-elevated p-5`}>
              <div className="flex items-start justify-between gap-4">
                <div className="max-w-2xl">
                  <p className="text-xs uppercase tracking-[0.2em] text-emerald-300">Publishing</p>
                  <h3 className="mt-2 font-semibold text-white">Cover song licensing</h3>
                  <p className="mt-2 text-sm text-gray-400 leading-6">
                    Marking this as a cover song requires the {COVER_SONG_LICENSE_PRICE_LABEL} mechanical licensing checkout. The release cannot enter review until payment clears.
                  </p>
                </div>
                <div className="flex items-center gap-3 rounded-lg border border-white/10 bg-black/20 px-3 py-2">
                  <div className="text-right">
                    <p className="text-sm font-medium text-white">Cover song</p>
                    <p className="text-xs text-gray-400">Required for licensing workflow</p>
                  </div>
                  <Switch
                    aria-label="Cover song"
                    checked={isCoverSong}
                    onCheckedChange={(checked) => setIsCoverSong(Boolean(checked))}
                    data-testid="cover-song-toggle"
                  />
                </div>
              </div>
              {isCoverSong && (
                <div className="mt-4 flex items-center justify-between gap-4 rounded-lg border border-white/10 bg-black/20 px-4 py-3">
                  <div>
                    <p className="text-sm font-medium text-white">{COVER_SONG_LICENSE_PRICE_LABEL} cover song licensing add-on</p>
                    <p className="text-xs text-gray-400">We’ll send you to Stripe after submission to complete the licensing payment.</p>
                  </div>
                  <Switch
                    aria-label="Cover song licensing add-on"
                    checked
                    disabled
                    data-testid="cover-song-license-toggle"
                  />
                </div>
              )}
              {coverSongLicenseActive ? (
                <p className="mt-3 text-xs text-emerald-300">
                  Cover song licensing is already paid on this release.
                </p>
              ) : isCoverSong ? (
                <p className="mt-3 text-xs text-amber-300">
                  Required checkout. Until it is paid, this release will show Needs Fixes and stay out of the review and export queues.
                </p>
              ) : null}
            </div>

            <div className={`${isSimpleUpload ? 'hidden' : ''} rounded-lg border border-white/10 bg-surface-elevated p-5`}>
              <div className="flex items-start justify-between gap-4">
                <div className="max-w-2xl">
                  <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff]">Queue priority</p>
                  <h3 className="mt-2 font-semibold text-white">ASAP release review</h3>
                  <p className="mt-2 text-sm text-gray-400 leading-6">
                    {asapReleaseIncluded
                      ? 'ASAP review is included with your plan. Select it to route this release into the priority review lane when you submit.'
                      : 'Add $1 to route this release into the Musician Pro review lane. Once checkout clears, we mark the release as priority and email Jaxon for approval.'}
                  </p>
                </div>
                <div className="flex items-center gap-3 rounded-lg border border-white/10 bg-black/20 px-3 py-2">
                  <div className="text-right">
                    <p className="text-sm font-medium text-white">{asapReleaseIncluded ? 'Included' : '$1 add-on'}</p>
                    <p className="text-xs text-gray-400">{asapReleaseIncluded ? 'No extra charge' : 'Moves to priority review'}</p>
                  </div>
                  <Switch
                    aria-label="ASAP release review"
                    checked={priorityReleaseSelected}
                    onCheckedChange={(checked) => setPriorityReleaseRequested(Boolean(checked))}
                    disabled={priorityReleaseActive}
                    data-testid="priority-release-toggle"
                  />
                </div>
              </div>
              {priorityReleaseActive ? (
                <p className="mt-3 text-xs text-emerald-300">
                  Priority is already active on this release.
                </p>
              ) : (
                <p className="mt-3 text-xs text-gray-400">
                  {asapReleaseIncluded
                    ? 'Included ASAP review applies only when this switch is on.'
                    : 'You will be sent to Stripe after submission. If you cancel the checkout, the release still stays in the normal queue.'}
                </p>
              )}
            </div>

            {/* Branding Preview */}
            <div className={`${isSimpleUpload ? 'hidden' : ''} p-6 rounded-lg bg-surface-elevated border border-white/10`}>
              <h3 className="font-semibold text-white mb-4">Branding Preview</h3>
              <div className="space-y-2 text-sm">
                {cmgMode ? (
                  <p className="text-gray-400 text-xs mb-3">
                    Parent label: <span className="text-white">Christian Music Group</span>
                  </p>
                ) : canUseReleaseBranding && sublabelName.trim() && (
                  <p className="text-gray-400 text-xs mb-3">
                    Parent label: <span className="text-white">{user?.label_name}</span>
                  </p>
                )}
                <p className="text-gray-400">
                  P-Line: <span className="text-white font-mono">{cmgMode ? `℗ ${new Date().getFullYear()} ${activeBrandName}` : canCustomizePlines ? (pLine || `℗ ${new Date().getFullYear()} ${user?.label_name || 'Your Label'}`) : `℗ ${new Date().getFullYear()} ${lockedImprintName}`}</span>
                </p>
                <p className="text-gray-400">
                  C-Line: <span className="text-white font-mono">{cmgMode ? `© ${new Date().getFullYear()} ${activeBrandName}` : canCustomizePlines ? (cLine || `© ${new Date().getFullYear()} ${user?.label_name || 'Your Label'}`) : `© ${new Date().getFullYear()} ${lockedImprintName}`}</span>
                </p>
                <p className="text-gray-400 mt-4 text-xs">
                  Your releases will show "Provided to YouTube by {activeBrandName}"
                </p>
              </div>
              {canCustomizePlines ? (
                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <div>
                    <Label className="text-gray-300">P-Line</Label>
                    <Input
                      value={pLine}
                      onChange={(e) => setPLine(e.target.value)}
                      placeholder={`℗ ${new Date().getFullYear()} ${user?.label_name || 'Your Label'}`}
                      className="mt-1 bg-surface border-white/10 text-white"
                    />
                  </div>
                  <div>
                    <Label className="text-gray-300">C-Line</Label>
                    <Input
                      value={cLine}
                      onChange={(e) => setCLine(e.target.value)}
                      placeholder={`© ${new Date().getFullYear()} ${user?.label_name || 'Your Label'}`}
                      className="mt-1 bg-surface border-white/10 text-white"
                    />
                  </div>
                </div>
              ) : (
                <p className="mt-4 text-xs text-gray-400">
                  P-Line and C-Line remain locked to {lockedImprintName} on this plan.
                </p>
              )}
            </div>

            <div className="rounded-lg border border-white/10 bg-surface-elevated p-5">
              <div className="flex items-start gap-3">
                <Checkbox
                  checked={rightsCertified}
                  onCheckedChange={(checked) => setRightsCertified(Boolean(checked))}
                  className="mt-1"
                  data-testid="rights-certification-checkbox"
                />
                <div>
                  <p className="text-white font-medium">
                    I certify that I own all rights to this audio and artwork and agree to the Distribution Terms.
                  </p>
                  <p className="text-sm text-gray-400 mt-2">
                    This agreement is stored with the release submission for compliance and audit history.
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-white/10 bg-surface-elevated p-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="font-semibold text-white">Digital Fingerprints</h3>
                  <p className="text-gray-400 text-sm mt-1">
                    Auto-generated UPC and ISRC codes are the identifiers tied to this release.
                  </p>
                </div>
                <p className="text-xs text-amber-300 max-w-xs text-right">
                  Confirmed artificial-streaming activity may result in a $50 takedown fee. Repeated or ongoing activity may be investigated; royalties and accounts are not automatically frozen.
                </p>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-white/10 bg-surface p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-gray-400 mb-1">UPC</p>
                  <p className="font-mono text-white">{upc || 'Distributor generated'}</p>
                </div>
                <div className="rounded-lg border border-white/10 bg-surface p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-gray-400 mb-1">ISRC</p>
                  <p className="font-mono text-white">{tracks[0]?.isrc?.trim() || 'Distributor generated'}</p>
                </div>
              </div>
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  if (cmgMode && cmgRole === 'cmg_viewer') {
    return (
      <Shell {...shellProps}>
        <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-lg rounded-xl border border-white/10 bg-[#07111f] p-8 text-center">
            <Shield className="mx-auto h-10 w-10 text-[#f4a100]" />
            <h1 className="mt-4 font-unbounded text-2xl text-white">CMG Viewer Access</h1>
            <p className="mt-3 text-gray-400">
              CMG viewers can review catalogue information, but only CMG admins and managers can upload releases.
            </p>
            <Button asChild className="mt-6 bg-[#348cff] text-white hover:bg-[#5da2ff]">
              <Link to="/cmgadmin">Back to CMG Admin</Link>
            </Button>
          </div>
        </div>
      </Shell>
    );
  }

  if (isViewer) {
    const viewerContent = (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="max-w-lg mx-auto rounded-xl border border-white/10 bg-surface p-8 text-center">
          <h1 className="font-unbounded text-2xl text-white mb-3">Read-Only Access</h1>
          <p className="text-gray-400">
            Viewer accounts can review releases, but they cannot upload, edit, or submit music.
          </p>
        </div>
      </div>
    );
    return (
      <Shell {...shellProps}>{viewerContent}</Shell>
    );
  }

  if (manualReviewLocked) {
    return (
      <Shell {...shellProps}>
        <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8">
          <ManualReviewNotice user={user} />
          <div className="mt-6 rounded-xl border border-white/10 bg-surface p-6 text-sm leading-6 text-gray-300">
            Uploads and release edits are paused while the review is active. Your existing catalog and analytics stay available in read-only mode.
          </div>
        </div>
      </Shell>
    );
  }

  if (!isEditMode && !cmgMode && !isVideoDistribution && uploadExperience === null) {
    return (
      <Shell {...shellProps}>
        <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8" data-testid="upload-experience-chooser">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#66a8ff]">New release</p>
          <h1 className="mt-3 font-unbounded text-3xl font-bold text-white">Choose your upload experience</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-gray-400">
            Both paths use the same TRB delivery checks and review queue. Choose the layout that fits this release.
          </p>
          <div className="mt-8 grid gap-5 md:grid-cols-2">
            <button
              type="button"
              onClick={() => setUploadExperience('simple')}
              className="rounded-2xl border border-[#0070f3]/45 bg-[#0070f3]/10 p-6 text-left transition-colors hover:bg-[#0070f3]/15"
              data-testid="choose-simple-upload"
            >
              <Badge className="bg-[#0070f3] text-white">Recommended</Badge>
              <h2 className="mt-4 font-unbounded text-xl font-semibold text-white">Simple Upload</h2>
              <p className="mt-2 text-sm leading-6 text-gray-300">A five-step path for release setup, artist mapping, files, track essentials, and final review.</p>
              <p className="mt-5 flex items-center text-sm font-medium text-[#9fc8ff]">Start simple <ArrowRight className="ml-2 h-4 w-4" /></p>
            </button>
            <button
              type="button"
              onClick={() => setUploadExperience('normal')}
              className="rounded-2xl border border-white/10 bg-surface p-6 text-left transition-colors hover:bg-white/[0.05]"
              data-testid="choose-normal-upload"
            >
              <Badge variant="outline" className="border-white/15 text-gray-300">Full workspace</Badge>
              <h2 className="mt-4 font-unbounded text-xl font-semibold text-white">Normal Upload</h2>
              <p className="mt-2 text-sm leading-6 text-gray-300">Use every available release setting, including transfers, splits, specialized delivery choices, and detailed track roles.</p>
              <p className="mt-5 flex items-center text-sm font-medium text-gray-200">Open full workspace <ArrowRight className="ml-2 h-4 w-4" /></p>
            </button>
          </div>
        </div>
      </Shell>
    );
  }

  return (
    <Shell {...shellProps}>
      <div className="mx-auto max-w-[1600px] px-4 py-8 sm:px-6 lg:px-8">
        {initializingEdit ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
          </div>
        ) : (
          <>
        {/* Header */}
        <div className="mb-8 flex flex-col gap-4 xl:flex-row xl:flex-wrap xl:items-start xl:justify-between">
          <div className="min-w-0 flex-1">
            <h1 className="font-unbounded text-2xl sm:text-3xl font-bold text-white" data-testid="upload-page-title">
              {pageTitle}
            </h1>
            <p className="text-gray-400 mt-1">
              {pageSubtitle}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => setUploadGuideOpen(true)}
            className="w-full border-[#0070f3]/25 bg-[#0070f3]/5 text-[#b8d8ff] hover:bg-[#0070f3]/10 hover:text-white sm:w-auto"
            data-testid="open-upload-guide"
          >
            <BookOpen className="mr-2 h-4 w-4" />
            How to upload
          </Button>
          {!cmgMode && !isVideoDistribution && uploadExperience && (
            <div className="flex w-full rounded-lg border border-white/10 bg-black/20 p-1 sm:w-auto" aria-label="Upload experience">
              <Button
                type="button"
                size="sm"
                variant={isSimpleUpload ? 'default' : 'ghost'}
                onClick={() => switchUploadExperience('simple')}
                disabled={isSubmitting}
                className={isSimpleUpload ? 'bg-[#0070f3] text-white hover:bg-[#328bf6]' : 'text-gray-300 hover:text-white'}
                data-testid="switch-simple-upload"
              >
                Simple
              </Button>
              <Button
                type="button"
                size="sm"
                variant={!isSimpleUpload ? 'default' : 'ghost'}
                onClick={() => switchUploadExperience('normal')}
                disabled={isSubmitting}
                className={!isSimpleUpload ? 'bg-[#0070f3] text-white hover:bg-[#328bf6]' : 'text-gray-300 hover:text-white'}
                data-testid="switch-normal-upload"
              >
                Normal
              </Button>
            </div>
          )}
          {adminEditMode && (
            <Button
              type="button"
              variant="outline"
              onClick={() => navigate(adminReturnTo)}
              className="border-white/10 text-white hover:bg-white/5"
            >
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back to Admin Releases
            </Button>
          )}
          {!isEditMode && !cmgMode && (
            <div className="flex flex-col sm:items-end gap-3">
              <div className="grid w-full gap-2 sm:flex sm:w-auto">
                <Button
                  type="button"
                  variant={isVideoDistribution ? 'outline' : 'default'}
                  onClick={() => setDistributionMode('music')}
                  className={`${isVideoDistribution ? 'border-white/10 text-white hover:bg-white/5' : 'bg-[#0070f3] hover:bg-[#328bf6] text-white'} w-full sm:w-auto`}
                  data-testid="upload-mode-music"
                >
                  <Music className="w-4 h-4 mr-2" />
                  {modeMusicLabel}
                </Button>
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="block w-full sm:w-auto">
                        <Button
                          type="button"
                          variant={isVideoDistribution ? 'default' : 'outline'}
                          onClick={() => setDistributionMode('video')}
                          disabled
                          className={isVideoDistribution
                            ? 'w-full bg-amber-500 text-black hover:bg-amber-400 sm:w-auto'
                            : 'w-full border-white/10 text-white hover:bg-white/5 sm:w-auto'}
                          data-testid="upload-mode-video"
                        >
                          <Video className="w-4 h-4 mr-2" />
                          {modeVideoLabel}
                        </Button>
                      </span>
                    </TooltipTrigger>
                    <TooltipContent className="max-w-xs border border-white/10 bg-surface-elevated text-gray-200">
                      {canAccessVideoDistribution
                        ? 'Video distribution is available to all non-viewer accounts.'
                        : 'TRB Video is coming soon.'}
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </div>
              {canAccessBulkUpload && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => navigate(isEnterprisePortal ? '/enterprise/upload/bulk' : '/upload/bulk')}
                  className="border-white/10 text-white hover:bg-white/5"
                >
                  {bulkUploadLabel}
                </Button>
              )}
            </div>
          )}
        </div>

        <div className={isSimpleUpload ? 'min-w-0' : 'grid min-w-0 gap-6 lg:grid-cols-[220px_minmax(0,1fr)] 2xl:grid-cols-[220px_minmax(0,1fr)_280px]'}>
          <aside className={`${isSimpleUpload ? 'hidden' : ''} min-w-0 self-start lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto lg:overscroll-contain lg:pr-1`}>
            <div className="overflow-hidden rounded-xl border border-white/10 bg-surface">
              <div className="hidden border-b border-white/10 p-4 lg:block">
                <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff]">Upload Workspace</p>
                <p className="mt-1 text-xs leading-5 text-gray-400">Build the release in order, then preview it before publishing.</p>
              </div>
              <nav className="flex min-w-0 gap-2 overflow-x-auto p-2 lg:hidden" aria-label="Release upload sections">
                {activeWorkspaceSections.map((section) => {
                  const isActive = currentWorkspaceSectionKey === section.key;
                  const isComplete = isVideoDistribution
                    ? section.step < currentStep
                    : isWorkspaceSectionComplete(section.key);
                  return (
                    <button
                      key={`mobile-workspace-section-${section.key}`}
                      ref={(node) => {
                        if (node) mobileWorkspaceSectionRefs.current[section.key] = node;
                        else delete mobileWorkspaceSectionRefs.current[section.key];
                      }}
                      type="button"
                      onClick={() => handleStepNavigation(section.key)}
                      disabled={isSubmitting}
                      className={`flex shrink-0 items-center gap-2 rounded-full border px-3 py-2.5 text-left text-sm transition-colors ${
                        isActive
                          ? 'border-[#0070f3]/40 bg-[#0070f3]/10'
                          : 'border-white/10 bg-black/20 hover:bg-white/[0.04]'
                      }`}
                      aria-current={isActive ? 'step' : undefined}
                      data-testid={`mobile-workspace-section-${section.key}`}
                    >
                      <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                        isActive
                          ? 'border-[#0070f3] bg-[#0070f3] text-white'
                          : isComplete
                            ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-300'
                            : 'border-white/10 bg-white/5 text-gray-600'
                      }`}>
                        {isComplete ? <Check className="h-3 w-3" /> : <Circle className="h-2.5 w-2.5" />}
                      </span>
                      <span className={isActive ? 'text-white' : 'text-gray-300'}>{section.label}</span>
                    </button>
                  );
                })}
              </nav>

              <nav className="hidden p-3 lg:block" aria-label="Release upload side sections">
                <div className="space-y-2">
                  {isVideoDistribution || isSimpleUpload ? activeWorkspaceSections.map((section) => {
                    const isActive = currentWorkspaceSectionKey === section.key;
                    const isComplete = section.step < currentStep;
                    return (
                      <button
                        key={section.key}
                        type="button"
                        onClick={() => handleStepNavigation(section.key)}
                        disabled={isSubmitting}
                        className={`flex w-full items-center gap-3 rounded-lg border px-3 py-3 text-left transition-colors ${
                          isActive
                            ? 'border-[#0070f3]/35 bg-[#0070f3]/10 text-white'
                            : 'border-transparent text-gray-300 hover:bg-white/[0.04]'
                        }`}
                        aria-current={isActive ? 'step' : undefined}
                        data-testid={`step-${section.step}`}
                      >
                        <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold ${
                          isActive
                            ? 'border-[#0070f3] bg-[#0070f3] text-white'
                            : isComplete
                              ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-300'
                              : 'border-white/10 bg-white/5 text-gray-400'
                        }`}>
                          {isComplete ? <Check className="h-3.5 w-3.5" /> : section.step}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium">{section.label}</span>
                          <span className="mt-0.5 block text-xs leading-5 text-gray-400">{section.description}</span>
                        </span>
                      </button>
                    );
                  }) : (
                    <>
                  {uploadWorkspaceGroups.map((group) => {
                    const GroupIcon = group.icon;
                    const groupSections = group.sections.map((sectionKey) => (
                      uploadWorkspaceSections.find((section) => section.key === sectionKey)
                    )).filter(Boolean);
                    const hasNestedSections = groupSections.length > 1;

                    if (!hasNestedSections) {
                      const section = groupSections[0];
                      const isActive = currentWorkspaceSectionKey === section.key;
                      const isComplete = isWorkspaceSectionComplete(section.key);
                      return (
                        <button
                          key={group.key}
                          type="button"
                          onClick={() => handleStepNavigation(section.key)}
                          disabled={isSubmitting}
                          className={`flex w-full items-center gap-3 rounded-lg border px-3 py-3 text-left transition-colors ${
                            isActive
                              ? 'border-[#0070f3]/35 bg-[#0070f3]/10 text-white'
                              : 'border-transparent text-gray-300 hover:bg-white/[0.04]'
                          }`}
                          aria-current={isActive ? 'step' : undefined}
                          data-testid={section.key === 'artwork' ? 'step-artwork' : 'step-5'}
                        >
                          <GroupIcon className={`h-4 w-4 shrink-0 ${isActive ? 'text-[#66a8ff]' : 'text-gray-600'}`} aria-hidden="true" />
                          <span className="min-w-0 flex-1 text-sm font-medium">{group.label}</span>
                          {isComplete && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-300" />}
                        </button>
                      );
                    }

                    return (
                      <div key={group.key} className="rounded-lg border border-white/[0.06] bg-black/10 p-2">
                        <div className="flex items-center gap-2 px-2 py-2">
                          <GroupIcon className="h-4 w-4 text-gray-600" aria-hidden="true" />
                          <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-gray-400">{group.label}</p>
                        </div>
                        <div className="ml-2 border-l border-white/10 pl-2">
                          {groupSections.map((section) => {
                            const isActive = currentWorkspaceSectionKey === section.key;
                            const isComplete = isWorkspaceSectionComplete(section.key);
                            return (
                              <button
                                key={section.key}
                                type="button"
                                onClick={() => handleStepNavigation(section.key)}
                                disabled={isSubmitting}
                                className={`flex w-full items-center gap-2 rounded-md px-2 py-2.5 text-left text-sm transition-colors ${
                                  isActive
                                    ? 'bg-[#0070f3]/12 text-white'
                                    : 'text-gray-400 hover:bg-white/[0.04] hover:text-white'
                                }`}
                                aria-current={isActive ? 'step' : undefined}
                                data-testid={`step-${section.step}`}
                              >
                                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${isActive ? 'bg-[#0070f3]' : isComplete ? 'bg-emerald-400' : 'bg-gray-700'}`} />
                                <span className="min-w-0 flex-1">{section.label}</span>
                                {isComplete && <Check className="h-3 w-3 shrink-0 text-emerald-300" />}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}

                  <div className="border-t border-white/10 pt-2">
                    <button
                      type="button"
                      onClick={() => handleStepNavigation('review')}
                      disabled={isSubmitting}
                      className={`flex w-full items-center gap-3 rounded-lg border px-3 py-3 text-left transition-colors ${
                        currentWorkspaceSectionKey === 'review'
                          ? 'border-[#0070f3]/35 bg-[#0070f3]/10 text-white'
                          : 'border-transparent text-gray-300 hover:bg-white/[0.04]'
                      }`}
                      aria-current={currentWorkspaceSectionKey === 'review' ? 'step' : undefined}
                      data-testid="step-6"
                    >
                      <ListChecks className={`h-4 w-4 shrink-0 ${currentWorkspaceSectionKey === 'review' ? 'text-[#66a8ff]' : 'text-gray-600'}`} />
                      <span className="min-w-0 flex-1 text-sm font-medium">Review</span>
                      {isWorkspaceSectionComplete('review') && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-300" />}
                    </button>
                  </div>
                    </>
                  )}
                </div>
              </nav>
            </div>

            <div className="mt-3 rounded-xl border border-white/10 bg-surface p-3 lg:mt-4 lg:p-4" data-testid="upload-readiness-card">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs uppercase tracking-[0.2em] text-gray-400">Release Readiness</p>
                  <p className="mt-1 font-unbounded text-lg text-white">{readiness.score}%</p>
                </div>
                <ListChecks className="h-5 w-5 text-[#66a8ff]" />
              </div>
              <Progress value={readiness.score} aria-label="Release readiness" className="mt-3 h-2" />
              <div className="mt-3 flex items-start gap-2 text-xs leading-5 lg:hidden">
                {incompleteReadinessChecks.length > 0 ? (
                  <>
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                    <span className="text-gray-400">Next issue: {incompleteReadinessChecks[0].label}</span>
                  </>
                ) : (
                  <>
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-300" />
                    <span className="text-emerald-300">All readiness checks are complete.</span>
                  </>
                )}
              </div>
              <div className="mt-4 hidden space-y-2 lg:block 2xl:hidden">
                {incompleteReadinessChecks.length > 0 ? (
                  incompleteReadinessChecks.slice(0, 4).map((check) => (
                    <div key={check.label} className="flex items-start gap-2 text-xs leading-5 text-gray-400">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                      <span>{check.label}</span>
                    </div>
                  ))
                ) : (
                  <div className="flex items-start gap-2 text-xs leading-5 text-emerald-300">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>All readiness checks are complete.</span>
                  </div>
                )}
                {incompleteReadinessChecks.length > 4 && (
                  <p className="pl-5 text-xs text-gray-400">+{incompleteReadinessChecks.length - 4} more item{incompleteReadinessChecks.length - 4 === 1 ? '' : 's'}</p>
                )}
              </div>
            </div>
          </aside>

          <section className="min-w-0" aria-label={isSimpleUpload ? 'Simple upload form' : `${currentWorkspaceSection.label} upload section`}>

        {/* Form */}
        <motion.div
          key={isSimpleUpload ? 'simple-upload-one-page' : currentWorkspaceSectionKey}
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.3 }}
          className="rounded-xl border border-white/10 bg-surface p-5 sm:p-8"
        >
          <div className="mb-6 border-b border-white/10 pb-5">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#66a8ff]">
              {isSimpleUpload ? 'Simple Upload' : currentWorkspaceSection.parentLabel}
            </p>
            <h2 ref={workspaceSectionHeadingRef} tabIndex={-1} className="font-unbounded text-xl font-semibold text-white focus:outline-none">
              {isSimpleUpload ? 'Build your release' : currentWorkspaceSection.label}
            </h2>
            <p className="mt-1 text-sm leading-6 text-gray-400">
              {isSimpleUpload ? 'Complete the release from top to bottom. Your draft saves the same way as Normal Upload.' : isVideoDistribution ? flowSteps[currentStep - 1].description : currentWorkspaceSection.description}
            </p>
          </div>

          {error && (
            <div ref={validationErrorRef} className="p-3 rounded bg-red-500/10 border border-red-500/50 text-red-400 text-sm mb-6" data-testid="upload-error" role="alert" aria-live="assertive" tabIndex={-1}>
              {error}
            </div>
          )}

          {successMessage && (
            <div className="p-3 rounded bg-emerald-500/10 border border-emerald-500/40 text-emerald-300 text-sm mb-6" data-testid="upload-success" role="status" aria-live="polite">
              {successMessage}
            </div>
          )}

          {isCatalogMigration && (
            <div className="mb-6 rounded-xl border border-[#0070f3]/30 bg-[#0070f3]/10 p-4" data-testid="catalog-migration-required-fields" role="status">
              <div className="flex items-start gap-3">
                <Disc3 className="mt-0.5 h-5 w-5 shrink-0 text-[#66a8ff]" />
                <div>
                  <p className="font-semibold text-white">Complete the full migration package</p>
                  <p className="mt-1 text-sm leading-6 text-blue-100/75">
                    A catalog link does not transfer your files or credits. Add the final artwork, an original master for every track, artist profiles, songwriter and production credits, licensing, delivery stores, disclosures, and rights certification. The migration cannot enter QC until all required sections pass.
                  </p>
                </div>
              </div>
            </div>
          )}

          {isSimpleUpload && (
            <div className="mb-6 flex flex-col gap-3 rounded-xl border border-[#0070f3]/25 bg-[#0070f3]/5 p-4 sm:flex-row sm:items-center sm:justify-between" data-testid="simple-upload-advanced-callout">
              <p className="text-sm leading-6 text-blue-100/80">
                Need a transfer, royalty splits, specialized delivery services, or detailed track roles? Your entered release details stay here when you switch.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => switchUploadExperience('normal')}
                disabled={isSubmitting}
                className="shrink-0 border-[#0070f3]/35 text-[#b8d8ff] hover:bg-[#0070f3]/10 hover:text-white"
              >
                Switch to Normal
              </Button>
            </div>
          )}

          {isSimpleUpload ? (
            <div className="space-y-10" data-testid="simple-upload-one-page">
              {!isVideoDistribution && (
                <details className="rounded-xl border border-white/10 bg-black/20 p-4" data-testid="simple-upload-stores-summary">
                  <summary className="cursor-pointer list-none">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#66a8ff]">Eligible stores</p>
                        <p className="mt-1 text-sm text-white">{hasLimitedDeliveryPlan ? selectedDeliveryStoreLabels.join(', ') : deliveryStoreMode === 'manual' ? `${selectedDeliveryStoreLabels.length} selected store${selectedDeliveryStoreLabels.length === 1 ? '' : 's'}` : `All ${availableDeliveryStoreIds.length} eligible stores`}</p>
                      </div>
                      <span className="text-xs text-gray-400">Change</span>
                    </div>
                  </summary>
                  <div className="mt-4">{renderStoreDeliveryCard()}</div>
                </details>
              )}
              <div><div className="mb-5"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#66a8ff]">1. Release setup</p><p className="mt-1 text-sm text-gray-400">Release type, title, genre, language, and schedule.</p></div>{renderStep(1)}</div>
              <div className="border-t border-white/10 pt-8"><div className="mb-5"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#66a8ff]">2. Primary artists</p><p className="mt-1 text-sm text-gray-400">Map each primary artist to the right store profiles.</p></div>{renderStep(2)}</div>
              <div className="border-t border-white/10 pt-8"><div className="mb-5"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#66a8ff]">3. Artwork and track masters</p><p className="mt-1 text-sm text-gray-400">Add your cover art, audio, and the essentials for every track.</p></div>{renderStep(5, { showAllSimpleSections: true })}</div>
              <div className="border-t border-white/10 pt-8"><div className="mb-5"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#66a8ff]">4. Final review</p><p className="mt-1 text-sm text-gray-400">Confirm delivery, rights, and the release preview before submitting.</p></div>{renderStep(6)}</div>
            </div>
          ) : renderStep()}

          {(!isSimpleUpload && currentStep === 6) && complianceStatus !== 'VERIFIED' && (
            <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
              W-9 is optional for release submission. Upload it later from the Dashboard if you want payouts to be active.
            </div>
          )}

          {isSubmitting && audioProgressItems.length > 0 && (
            <div
              className="mt-6 rounded-xl border border-[#0070f3]/25 bg-[#0070f3]/5 p-4 sm:p-5"
              data-testid="album-audio-processing-progress"
              aria-live="polite"
            >
              <div className="mb-3 flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#66a8ff]">Audio processing</p>
                  <p className="mt-1 text-sm text-white">
                    {completedAudioTrackCount} of {audioProgressItems.length} tracks complete
                  </p>
                </div>
                <span className="text-sm font-semibold text-[#9fc8ff]">{albumAudioProgress}%</span>
              </div>
              <Progress
                value={albumAudioProgress}
                aria-label={`${completedAudioTrackCount} of ${audioProgressItems.length} audio tracks processed`}
                className="h-2"
              />
              <div className="mt-4 max-h-72 space-y-3 overflow-y-auto pr-1">
                {audioProgressItems.map((item) => (
                  <div key={item.trackIndex} className="rounded-lg border border-white/10 bg-surface/80 px-3 py-3">
                    <div className="mb-2 flex items-center justify-between gap-3 text-sm">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-white">{item.trackIndex + 1}. {item.title}</p>
                        <p className={`truncate text-xs ${item.state === 'error' ? 'text-red-300' : item.state === 'done' ? 'text-emerald-300' : 'text-gray-400'}`}>
                          {item.message}
                        </p>
                      </div>
                      {item.state === 'done' ? (
                        <Check className="h-4 w-4 shrink-0 text-emerald-300" aria-label="Done processing" />
                      ) : item.state === 'error' ? (
                        <AlertTriangle className="h-4 w-4 shrink-0 text-red-300" aria-label="Processing failed" />
                      ) : (
                        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#66a8ff]" aria-label="Processing" />
                      )}
                    </div>
                    <Progress
                      value={item.progress}
                      aria-label={`Track ${item.trackIndex + 1} ${item.state === 'done' ? 'processing complete' : item.message}`}
                      className="h-1.5"
                    />
                  </div>
                ))}
              </div>
              {failedAudioTrackCount > 0 && (
                <p className="mt-3 text-xs text-red-300">
                  {failedAudioTrackCount} track{failedAudioTrackCount === 1 ? '' : 's'} need attention before submission can continue.
                </p>
              )}
            </div>
          )}

          {/* Navigation */}
          <div className="flex justify-between mt-8 pt-6 border-t border-white/10">
              {!isSimpleUpload && <Button
                type="button"
                variant="ghost"
                onClick={handleBack}
                disabled={currentWorkspaceSectionIndex === 0 || isSubmitting}
                className="text-gray-400 hover:text-white"
                data-testid="upload-back"
              >
                <ArrowLeft className="w-4 h-4 mr-2" />
                Back
              </Button>}
              <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center">
                {canSaveAsDraft && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleSubmit('draft')}
                    disabled={isSubmitting}
                    className="border-white/10 bg-surface text-gray-200 hover:bg-white/10 hover:text-white"
                    data-testid="upload-save-draft"
                  >
                    {isSubmitting && submitMode === 'draft' ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : null}
                    {isSubmitting && submitMode === 'draft' ? (uploadPhase || 'Saving Draft...') : 'Save Draft'}
                  </Button>
                )}
                <Button
                  type="button"
                  onClick={isSimpleUpload ? handleSimplePublish : handleNext}
                  disabled={isSubmitting}
                  className="bg-[#0070f3] hover:bg-[#328bf6] text-white"
                  data-testid="upload-next"
                >
                  {isSubmitting && submitMode !== 'draft' && audioProcessingMessage ? (
                    <span
                      className="inline-flex items-center rounded-md border border-[#66a8ff]/30 bg-[#0070f3]/10 px-2.5 py-0.5 text-xs font-semibold text-[#d8ebff]"
                      data-testid="audio-processing-submit-badge"
                      aria-label={`Processing ${audioProcessingTaskIds.length || 1} audio task${audioProcessingTaskIds.length === 1 ? '' : 's'}`}
                    >
                      {audioProcessingMessage}
                    </span>
                  ) : isSubmitting && submitMode !== 'draft' ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      {currentStep === 6 ? (uploadPhase || 'Creating...') : 'Processing...'}
                    </>
                  ) : (isSimpleUpload || currentStep === 6) ? (
                    <>
                      {isVideoDistribution
                        ? videoSubmitButtonLabel
                        : (submittedEditMode ? 'Submit Changes' : importedEditMode ? 'Save Changes' : isEditMode ? 'Publish Release' : cmgMode ? 'Submit CMG Release' : 'Publish Release')}
                      <Check className="w-4 h-4 ml-2" />
                    </>
                  ) : (
                    <>
                      Next
                      <ArrowRight className="w-4 h-4 ml-2" />
                    </>
                  )}
                </Button>
              </div>
          </div>
        </motion.div>
          </section>

          <aside className="hidden self-start 2xl:sticky 2xl:top-24 2xl:block 2xl:max-h-[calc(100vh-7rem)] 2xl:overflow-y-auto 2xl:overscroll-contain 2xl:pr-1">
            <div className="rounded-xl border border-white/10 bg-surface p-5" data-testid="upload-issue-panel">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-300">Issues</p>
                  <h3 className="mt-2 font-unbounded text-lg text-white">
                    {incompleteReadinessChecks.length === 0
                      ? 'Ready to preview'
                      : `${incompleteReadinessChecks.length} item${incompleteReadinessChecks.length === 1 ? '' : 's'} left`}
                  </h3>
                </div>
                <AlertTriangle className={`h-5 w-5 ${incompleteReadinessChecks.length === 0 ? 'text-emerald-300' : 'text-amber-300'}`} />
              </div>

              <div className="mt-4 space-y-2">
                {incompleteReadinessChecks.length > 0 ? (
                  incompleteReadinessChecks.slice(0, 5).map((check) => (
                    <div key={`issue-${check.label}`} className="flex items-start gap-2 rounded-lg border border-white/[0.07] bg-black/20 px-3 py-2.5 text-xs leading-5 text-gray-400">
                      <Circle className="mt-1 h-2.5 w-2.5 shrink-0 fill-amber-300 text-amber-300" />
                      <span>{check.label}</span>
                    </div>
                  ))
                ) : (
                  <div className="flex items-start gap-2 rounded-lg border border-emerald-400/15 bg-emerald-500/[0.06] px-3 py-3 text-xs leading-5 text-emerald-200">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>All release-readiness checks are complete.</span>
                  </div>
                )}
                {incompleteReadinessChecks.length > 5 && (
                  <p className="px-1 text-xs text-gray-600">+{incompleteReadinessChecks.length - 5} more in Review</p>
                )}
              </div>

              <div className="mt-5 space-y-2 border-t border-white/10 pt-5">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleStepNavigation('review')}
                  disabled={isSubmitting}
                  className="w-full justify-center border-white/10 bg-black/20 text-white hover:bg-white/[0.06]"
                  data-testid="upload-preview-release"
                >
                  <Search className="mr-2 h-4 w-4" />
                  Preview Release
                </Button>
                {canSaveAsDraft && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleSubmit('draft')}
                    disabled={isSubmitting}
                    className="w-full justify-center border-white/10 bg-black/20 text-white hover:bg-white/[0.06]"
                    data-testid="upload-save-changes"
                  >
                    {isSubmitting && submitMode === 'draft' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Pencil className="mr-2 h-4 w-4" />}
                    Save Draft
                  </Button>
                )}
                <Button
                  type="button"
                  onClick={handleWorkspacePublish}
                  disabled={isSubmitting}
                  className="w-full justify-center bg-[#0070f3] text-white hover:bg-[#328bf6]"
                  data-testid="upload-workspace-publish"
                >
                  {submittedEditMode ? 'Submit Changes' : importedEditMode ? 'Save Changes' : 'Publish'}
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </div>

              <div className="mt-4 rounded-lg border border-emerald-400/15 bg-emerald-500/[0.06] p-3">
                <p className="text-xs font-medium uppercase tracking-[0.16em] text-emerald-300">TRB workflow</p>
                <p className="mt-2 text-xs leading-5 text-gray-400">Publishing enters The Record Base review and export queue first.</p>
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-white/10 bg-surface p-5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#0070f3]/20 bg-[#0070f3]/10">
                <BookOpen className="h-4 w-4 text-[#66a8ff]" />
              </div>
              <p className="mt-4 text-xs uppercase tracking-[0.2em] text-[#66a8ff]">{contextualGuidance.eyebrow}</p>
              <h3 className="mt-2 text-sm font-semibold leading-6 text-white">{contextualGuidance.title}</h3>
              <p className="mt-2 text-xs leading-5 text-gray-400">{contextualGuidance.description}</p>
              <ul className="mt-4 space-y-2 border-t border-white/10 pt-4">
                {contextualGuidance.tips.slice(0, 3).map((tip) => (
                  <li key={tip} className="flex items-start gap-2 text-xs leading-5 text-gray-400">
                    <Circle className="mt-1.5 h-2 w-2 shrink-0 fill-[#0070f3] text-[#0070f3]" />
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        </div>
          </>
        )}
      </div>
      <UploadHowToGuide
        user={user}
        refreshUser={refreshUser}
        autoPrompt={!isEditMode}
        guideOpen={uploadGuideOpen}
        onGuideOpenChange={setUploadGuideOpen}
        guideType={isVideoDistribution ? 'video' : 'release'}
        onNavigateSection={handleStepNavigation}
      />
      <Dialog open={publishConfirmOpen} onOpenChange={(open) => !isSubmitting && setPublishConfirmOpen(open)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto border-white/10 bg-[#050505] text-white shadow-[0_0_100px_rgba(255,255,255,0.08)] sm:max-w-2xl">
          <DialogHeader className="space-y-3">
            <DialogTitle className="font-unbounded text-2xl">{submittedEditMode ? 'Submit Changes for Review' : importedEditMode ? 'Save Release Changes' : cmgMode ? 'Submit CMG Release' : 'Publish Release'}</DialogTitle>
            <DialogDescription className="text-sm leading-7 text-gray-300">
              Double-check your spelling, cover artwork, credits, and audio files before publishing. Once submitted, your release enters our review queue for quality control, rights checks, and store-readiness review. {cmgMode ? 'CMG releases are attached privately first, so they will not appear on the public CMG site until you toggle them public.' : ''} Most reviews are completed within {reviewQueueDetails.estimate.toLowerCase()} depending on release complexity and any issues we need you to fix.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 border-y border-white/10 py-5">
            <div className="rounded-xl border border-[#66a8ff]/20 bg-[#66a8ff]/8 p-4">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 rounded-full border border-[#66a8ff]/30 bg-[#66a8ff]/15 p-2">
                  <Info className="h-4 w-4 text-[#8bbcff]" />
                </div>
                <div>
                  <p className="text-sm font-medium text-white">What happens after submission</p>
                  <p className="mt-1 text-sm leading-6 text-gray-300">
                    We review metadata, artwork, audio quality, rights certification, and delivery formatting before your release moves forward.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <p className="text-xs uppercase tracking-[0.2em] text-gray-400">Release Lead Time</p>
                <p className={`mt-2 font-unbounded text-xl ${daysUntilRelease !== null && daysUntilRelease < 0 ? 'text-red-300' : 'text-white'}`}>
                  {daysUntilRelease === null ? 'No date' : daysUntilRelease === 0 ? 'Today' : `${daysUntilRelease} day${daysUntilRelease === 1 ? '' : 's'}`}
                </p>
                <p className="mt-2 text-sm text-gray-400">Until {releaseDate ? format(releaseDate, 'PPP') : 'the selected date'}.</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <p className="text-xs uppercase tracking-[0.2em] text-gray-400">Estimated Review Time</p>
                <p className="mt-2 font-unbounded text-xl text-white">{reviewQueueDetails.estimate}</p>
                <p className="mt-2 text-sm text-gray-400">Faster when files, rights, and credits are complete on first submission.</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <p className="text-xs uppercase tracking-[0.2em] text-gray-400">Queue Status</p>
                <p className="mt-2 font-unbounded text-xl text-white">{reviewQueueDetails.status}</p>
                <p className="mt-2 text-sm text-gray-400">
                  {reviewQueueDetails.description}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <Label htmlFor="publishSubmissionNotes" className="text-gray-200">Notes for TRB Review</Label>
              <Textarea
                id="publishSubmissionNotes"
                value={submissionNotes}
                onChange={(event) => setSubmissionNotes(event.target.value)}
                placeholder="Optional notes our team should review before export"
                className="mt-2 min-h-24 bg-black/20 border-white/10 text-white"
                data-testid="publish-submission-notes"
              />
              <div className="mt-3 flex flex-col gap-2 rounded-lg border border-white/10 bg-black/20 p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white">Optional attachment</p>
                  <p className="truncate text-xs text-gray-400">{submissionAttachmentFile?.name || existingRelease?.submission_attachment_original_filename || 'No attachment selected'}</p>
                </div>
                <div className="flex gap-2">
                  <label className="inline-flex cursor-pointer items-center rounded-md border border-white/10 px-3 py-2 text-sm text-white hover:bg-white/5">
                    <UploadCloud className="mr-2 h-4 w-4" /> Choose file
                    <input
                      type="file"
                      accept=".pdf,.doc,.docx,.txt,.jpg,.jpeg,.png,.webp,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,image/jpeg,image/png,image/webp"
                      onChange={(event) => handleSubmissionAttachmentChange(event.target.files?.[0])}
                      className="hidden"
                    />
                  </label>
                  {(submissionAttachmentFile || existingRelease?.submission_attachment_path) && (
                    <Button type="button" variant="ghost" size="sm" onClick={removeSubmissionAttachment} className="text-gray-400 hover:text-red-300">
                      Remove
                    </Button>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-start gap-3">
                <Checkbox checked disabled className="mt-1 opacity-100" />
                <p className="text-sm text-gray-200">You have certified that you own the necessary rights to distribute this release.</p>
              </div>
              {!isVideoDistribution && (
                <div className="flex items-start gap-3">
                  <Checkbox checked={aiDisclosureReady} disabled className="mt-1 opacity-100" />
                  <p className="text-sm text-gray-200">
                    AI disclosure is complete for this release{releaseAiDisclosure.ai_usage === 'none' ? '; no AI use was disclosed.' : `; ${releaseAiDisclosure.ai_track_count} track${releaseAiDisclosure.ai_track_count === 1 ? '' : 's'} include AI-generated or AI-assisted material.`}
                  </p>
                </div>
              )}
              <div className="flex items-start gap-3">
                <Checkbox checked disabled className="mt-1 opacity-100" />
                <p className="text-sm text-gray-200">
                  You agree to the <Link to={runtime?.termsPath || '/terms'} target="_blank" rel="noreferrer" className="text-[#66a8ff] hover:text-white underline underline-offset-4">Distribution Terms</Link>.
                </p>
              </div>
              {!isVideoDistribution && (
                <div className="flex items-start gap-3">
                  <Checkbox checked disabled className="mt-1 opacity-100" />
                  <p className="text-sm text-gray-200">
                    Store delivery target: {hasLimitedDeliveryPlan
                      ? selectedDeliveryStoreLabels.join(', ')
                      : deliveryStoreMode === 'manual'
                        ? `${selectedDeliveryStoreLabels.length} selected store${selectedDeliveryStoreLabels.length === 1 ? '' : 's'}`
                        : 'All eligible stores'}.
                  </p>
                </div>
              )}
            </div>
          </div>

          <DialogFooter className="gap-3 sm:gap-3">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setPublishConfirmOpen(false)}
              disabled={isSubmitting}
              className="text-gray-300 hover:text-white"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handlePublishConfirm}
              disabled={isSubmitting}
              className="bg-[#0070f3] text-white hover:bg-[#328bf6]"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {uploadPhase || 'Publishing...'}
                </>
              ) : (
                <>
                  {cmgMode ? 'Submit CMG Release' : 'Publish Release'}
                  <Check className="ml-2 h-4 w-4" />
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Shell>
  );
}
