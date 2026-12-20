// This is the common music-release contract used by the main TRB uploader and
// white-label portals. UI shells and API adapters differ; release structure must not.
export const defaultReleaseTimezone = (() => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Etc/UTC'; }
  catch (_error) { return 'Etc/UTC'; }
})();

export const releaseTimezoneOptions = Array.from(new Set([
  defaultReleaseTimezone, 'Etc/UTC', 'America/New_York', 'America/Chicago',
  'America/Denver', 'America/Los_Angeles', 'America/Phoenix', 'America/Anchorage',
  'Pacific/Honolulu', 'Europe/London', 'Europe/Paris', 'Asia/Tokyo', 'Australia/Sydney',
]));

export const writerRoles = ['Composer', 'Lyricist'];
export const additionalCreditRoles = [
  'Producer', 'Mixer', 'Mastering Engineer', 'Recording Engineer', 'Sound Design',
  'Vocalist', 'Background Vocals', 'Guitarist', 'Bass Guitarist', 'Drummer', 'Percussion',
  'Piano', 'Keyboards', 'Instrumentalist', 'Performer', 'Arranger', 'Accordion', 'Banjo',
  'Brass', 'Cello', 'Choir', 'Clarinet', 'Conductor', 'DJ', 'Double Bass', 'Ensemble',
  'Flute', 'Harp', 'Horn', 'Mandolin', 'Organ', 'Saxophone', 'Strings', 'Synthesizer',
  'Trombone', 'Trumpet', 'Viola', 'Violin', 'Wind Instrument', 'Woodwinds', 'Trio',
  'Quartet', 'Quintet', 'Octet', 'Orchestra', 'Music Director', 'Manager', 'Marketing & PR',
  'Contributor',
];

export const uploadSteps = [
  { id: 1, name: 'Metadata', description: 'Basic release info' },
  { id: 2, name: 'Artists', description: 'Credits & store profiles' },
  { id: 3, name: 'Codes', description: 'UPC, licensing & territories' },
  { id: 4, name: 'Splits', description: 'Collaborator revenue splits' },
  { id: 5, name: 'Tracks', description: 'Tracklist & audio uploads' },
  { id: 6, name: 'Review', description: 'Final details' },
];

export const uploadWorkspaceSections = [
  { key: 'metadata', step: 1, parent: 'basic', parentLabel: 'Basic Information', label: 'Metadata', description: 'Release title, format, genre, language, and schedule' },
  { key: 'artists', step: 2, parent: 'basic', parentLabel: 'Basic Information', label: 'Artists', description: 'Primary, featured, and store-profile mapping' },
  { key: 'artwork', step: 5, view: 'artwork', parent: 'artwork', parentLabel: 'Artwork', label: 'Artwork', description: 'Upload and verify the release cover' },
  { key: 'codes', step: 3, parent: 'release', parentLabel: 'Release Information', label: 'Codes & Rights', description: 'UPC, licensing, territories, and transfer details' },
  { key: 'splits', step: 4, parent: 'release', parentLabel: 'Release Information', label: 'Splits', description: 'Collaborator revenue shares and invitations' },
  { key: 'tracks', step: 5, view: 'tracks', parent: 'tracks', parentLabel: 'Manage Tracks', label: 'Manage Tracks', description: 'Audio, participants, writers, credits, and lyrics' },
  { key: 'review', step: 6, parent: 'review', parentLabel: 'Review', label: 'Review', description: 'Delivery choices, final rights, and complete release preview' },
];

export const deliveryStoreGroups = [
  { title: 'Major Streaming', stores: [{ id: 'spotify', label: 'Spotify' }, { id: 'apple_music', label: 'Apple Music' }, { id: 'youtube', label: 'YouTube/YouTube Music' }, { id: 'amazon_music', label: 'Amazon Music' }, { id: 'deezer', label: 'Deezer' }, { id: 'tidal', label: 'TIDAL' }, { id: 'pandora', label: 'Pandora' }, { id: 'soundcloud', label: 'SoundCloud' }] },
  { title: 'Social and UGC', stores: [{ id: 'tiktok', label: 'TikTok' }, { id: 'instagram', label: 'Instagram' }, { id: 'facebook', label: 'Facebook' }, { id: 'youtube_ugc', label: 'YouTube' }, { id: 'snapchat', label: 'Snapchat' }, { id: 'capcut', label: 'CapCut' }, { id: 'twitch', label: 'Twitch' }] },
  { title: 'Discovery and Rights', stores: [{ id: 'shazam', label: 'Shazam' }, { id: 'musixmatch', label: 'Musixmatch' }, { id: 'genius', label: 'Genius' }, { id: 'gracenote', label: 'Gracenote' }, { id: 'jaxsta', label: 'Jaxsta' }, { id: 'lyricfind', label: 'LyricFind' }] },
  { title: 'International', stores: [{ id: 'boomplay', label: 'Boomplay' }, { id: 'audiomack', label: 'Audiomack' }, { id: 'anghami', label: 'Anghami' }, { id: 'jiosaavn', label: 'JioSaavn' }, { id: 'tencent_music', label: 'Tencent Music' }, { id: 'netease', label: 'NetEase Cloud Music' }, { id: 'melon', label: 'Melon' }] },
  { title: 'DJ and Specialty', stores: [{ id: 'beatport', label: 'Beatport' }, { id: 'beatsource', label: 'Beatsource' }, { id: 'traxsource', label: 'Traxsource' }, { id: 'qobuz', label: 'Qobuz' }, { id: '7digital', label: '7digital' }, { id: 'kkbox', label: 'KKBOX' }, { id: 'napster', label: 'Napster' }] },
];

export const allDeliveryStoreIds = deliveryStoreGroups.flatMap((group) => group.stores.map((store) => store.id));
export const deliveryStoreLabels = deliveryStoreGroups.flatMap((group) => group.stores).reduce((labels, store) => ({ ...labels, [store.id]: store.label }), {});

export const createEmptyMusicTrack = (trackNumber = 1) => ({
  title: '', version: '', isrc: '', iswc: '', tiktokStartTime: '00:30', language: '',
  isInstrumental: false, isExplicit: false, cleanVersion: false, lyrics: '', audioFile: null,
  writers: [], credits: [], guestContributors: [], inheritedGenre: '', inheritedLanguage: '',
  inheritedPrimaryArtists: [], trackNumber,
});
