// Mirrors ACRCloud Metadata's full service list; YouTube has two destinations.
export const MUSIC_PLATFORMS = [
  { id: 'spotify', label: 'Spotify', logo: 'spotify.svg', color: '#1ed760' },
  { id: 'apple_music', label: 'Apple Music', logo: 'applemusic.svg', color: '#fa243c' },
  { id: 'youtube_music', label: 'YouTube Music', logo: 'youtubemusic.svg', color: '#ff0000' },
  { id: 'youtube', label: 'YouTube', logo: 'youtube.svg', color: '#ff0000' },
  { id: 'deezer', label: 'Deezer', logo: 'deezer.svg', color: '#a238ff' },
  { id: 'tidal', label: 'TIDAL', logo: 'tidal.svg', color: '#101114' },
  { id: 'gaana', label: 'Gaana', logo: 'gaana.svg', color: '#e72c30' },
  { id: 'awa', label: 'AWA', logo: 'awa.svg', color: '#101114' },
  { id: 'kkbox', label: 'KKBOX', logo: 'kkbox.png', color: '#00afbe' },
  { id: 'soundcloud', label: 'SoundCloud', logo: 'soundcloud.svg', color: '#ff5500' },
];
export const MUSIC_PLATFORM_LABELS = Object.fromEntries(MUSIC_PLATFORMS.map(({ id, label }) => [id, label]));
export const MUSIC_PLATFORM_LOGOS = Object.fromEntries(MUSIC_PLATFORMS.map(({ id, logo }) => [id, `/platform-logos/${logo}`]));
