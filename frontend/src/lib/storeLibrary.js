const STORE_LIBRARY_KEY = 'trb-store-library-v1';
export const STORE_LIBRARY_EVENT = 'trb-store-library-updated';

function emitLibraryUpdated() {
  try {
    window.dispatchEvent(new Event(STORE_LIBRARY_EVENT));
  } catch {
    // Browser event dispatch is best-effort for older embedded views.
  }
}

export function readStoreLibrary() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORE_LIBRARY_KEY) || '{}');
    return {
      releaseIds: Array.isArray(parsed.releaseIds) ? parsed.releaseIds : [],
      artistIds: Array.isArray(parsed.artistIds) ? parsed.artistIds : [],
    };
  } catch {
    return { releaseIds: [], artistIds: [] };
  }
}

export function writeStoreLibrary(library) {
  const next = {
    releaseIds: Array.from(new Set(library.releaseIds || [])).filter(Boolean),
    artistIds: Array.from(new Set(library.artistIds || [])).filter(Boolean),
  };
  try {
    window.localStorage.setItem(STORE_LIBRARY_KEY, JSON.stringify(next));
    emitLibraryUpdated();
  } catch {
    return next;
  }
  return next;
}

export function getReleaseLibraryId(release) {
  return String(release?.id || release?.release_id || '').trim();
}

export function getArtistLibraryId(artistOrRelease) {
  return String(
    artistOrRelease?.artist_public_slug
    || artistOrRelease?.public_slug
    || artistOrRelease?.artist?.public_slug
    || artistOrRelease?.artist_id
    || artistOrRelease?.id
    || artistOrRelease?.artist_name
    || artistOrRelease?.name
    || ''
  ).trim();
}

export function isReleaseSaved(library, release) {
  const id = getReleaseLibraryId(release);
  return Boolean(id && (library.releaseIds || []).includes(id));
}

export function isArtistFollowed(library, artistOrRelease) {
  const id = getArtistLibraryId(artistOrRelease);
  return Boolean(id && (library.artistIds || []).includes(id));
}

export function toggleReleaseSaved(release) {
  const id = getReleaseLibraryId(release);
  const library = readStoreLibrary();
  if (!id) return library;
  const saved = library.releaseIds.includes(id);
  return writeStoreLibrary({
    ...library,
    releaseIds: saved ? library.releaseIds.filter((item) => item !== id) : [...library.releaseIds, id],
  });
}

export function toggleArtistFollowed(artistOrRelease) {
  const id = getArtistLibraryId(artistOrRelease);
  const library = readStoreLibrary();
  if (!id) return library;
  const followed = library.artistIds.includes(id);
  return writeStoreLibrary({
    ...library,
    artistIds: followed ? library.artistIds.filter((item) => item !== id) : [...library.artistIds, id],
  });
}
