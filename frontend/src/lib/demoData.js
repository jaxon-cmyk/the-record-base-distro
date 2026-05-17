export const demoReleases = [
  {
    id: 'demo-001',
    title: 'Midnight Signal',
    artists: ['Nova Lane'],
    type: 'Single',
    status: 'Scheduled',
    releaseDate: 'May 22, 2026',
    readiness: 92,
    streams: 184200,
    earnings: 642.18,
    fans: 1240,
    smartLink: '/s/demo-midnight-signal',
    tasks: [
      { label: 'Artwork approved', done: true },
      { label: 'Spotify pitch drafted', done: true },
      { label: 'Pre-save campaign live', done: true },
      { label: 'Final store links pending', done: false },
    ],
  },
  {
    id: 'demo-002',
    title: 'Glass City',
    artists: ['Mika Vale', 'Sora Blue'],
    type: 'EP',
    status: 'Action Needed',
    releaseDate: 'June 5, 2026',
    readiness: 68,
    streams: 98240,
    earnings: 348.7,
    fans: 690,
    smartLink: '/s/demo-glass-city',
    tasks: [
      { label: 'Metadata complete', done: true },
      { label: 'Collaborator split accepted', done: false },
      { label: 'Clean audio uploaded', done: true },
      { label: 'Owner approval needed', done: false },
    ],
  },
  {
    id: 'demo-003',
    title: 'Northside Bloom',
    artists: ['The Harbor Kids'],
    type: 'Album',
    status: 'Live',
    releaseDate: 'April 17, 2026',
    readiness: 100,
    streams: 312880,
    earnings: 1188.31,
    fans: 2145,
    smartLink: '/s/demo-northside-bloom',
    tasks: [
      { label: 'Delivered to stores', done: true },
      { label: 'Release-day email sent', done: true },
      { label: 'Smart link published', done: true },
      { label: 'Fan follow-up queued', done: true },
    ],
  },
];

export const demoStreamData = [
  { label: 'Jan', streams: 18500, earnings: 64 },
  { label: 'Feb', streams: 32400, earnings: 113 },
  { label: 'Mar', streams: 57100, earnings: 204 },
  { label: 'Apr', streams: 88400, earnings: 329 },
  { label: 'May', streams: 126300, earnings: 482 },
  { label: 'Jun', streams: 174900, earnings: 681 },
];

export const demoPlatformData = [
  { platform: 'Spotify', value: 48, color: 'bg-emerald-400' },
  { platform: 'Apple Music', value: 22, color: 'bg-[#66a8ff]' },
  { platform: 'YouTube Music', value: 16, color: 'bg-red-300' },
  { platform: 'TikTok', value: 9, color: 'bg-pink-300' },
  { platform: 'Other', value: 5, color: 'bg-gray-400' },
];

export const demoFans = [
  { email: 'maya@example.com', release: 'Midnight Signal', status: 'Superfan', tags: ['pre-save', 'priority-vip'], source: 'Spotify' },
  { email: 'dante@example.com', release: 'Northside Bloom', status: 'Contacted', tags: ['email-first'], source: 'Smart Link' },
  { email: 'eli@example.com', release: 'Glass City', status: 'New', tags: ['playlist'], source: 'Pre-save' },
  { email: 'ren@example.com', release: 'Midnight Signal', status: 'New', tags: ['social'], source: 'TikTok' },
];

export const demoTeam = [
  { name: 'Ari Stone', role: 'Label Owner', access: 'Full access', status: 'Active' },
  { name: 'Cam Brooks', role: 'Release Manager', access: 'Catalog + upload', status: 'Active' },
  { name: 'Nova Lane', role: 'Artist', access: 'Assigned releases', status: 'Invited' },
];

export const demoSmartLinks = [
  { label: 'Spotify', clicks: 3620, conversion: '42%' },
  { label: 'Apple Music', clicks: 1180, conversion: '18%' },
  { label: 'YouTube Music', clicks: 940, conversion: '14%' },
  { label: 'TikTok Sound', clicks: 720, conversion: '11%' },
];
