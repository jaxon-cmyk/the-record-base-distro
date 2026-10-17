import { distroGridApi } from './api';

// Transport only: metadata, steps, validation, file selection and submit UI live
// in TRB's Upload component. Never fall back to account-level TRB credentials.
const upload = (path, file, onProgress, extra = {}) => {
  const form = new FormData();
  form.append('file', file);
  Object.entries(extra).forEach(([key, value]) => { if (value) form.append(key, value); });
  return distroGridApi.post(path, form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: event => onProgress?.(event.total ? Math.round(event.loaded * 100 / event.total) : 0),
  });
};

export function asTrbRelease(release) {
  const metadata = release.metadata || {};
  return {
    ...metadata, ...release,
    tracks: (release.tracks || []).map((track, index) => ({...track,
      audio_url: track.audio_path ? `${distroGridApi.defaults.baseURL}/releases/${release.id}/tracks/${index + 1}/audio` : null,
    })),
    territories: Array.isArray(release.territories) ? release.territories.join(', ') : release.territories,
    primary_artists_full: release.primary_artists_full || metadata.primary_artists_full ||
      (release.primary_artists || []).map(name => ({ name, isNewArtist: false })),
    release_version: release.release_version || metadata.release_version || metadata.version,
  };
}

export const trbUploaderAPI = {
  getDeliveryStores: () => distroGridApi.get('/uploader/delivery-stores'),
  getArtistLibrary: async () => {
    const response = await distroGridApi.get('/artists');
    return { ...response, data: (response.data.data || []).filter(artist => artist.status !== 'inactive').map(artist => ({
      ...artist, key: artist.id, types: ['saved'], spotifyUri: artist.spotify_uri || '',
      appleId: artist.apple_artist_id || '', isNewArtist: !artist.spotify_uri && !artist.apple_artist_id,
    })) };
  },
  getOne: async id => { const response = await distroGridApi.get(`/releases/${id}`); return { ...response, data: asTrbRelease(response.data) }; },
  create: payload => distroGridApi.post('/releases', payload),
  update: (id, payload) => distroGridApi.patch(`/releases/${id}`, payload),
  submit: id => distroGridApi.post(`/releases/${id}/submit-to-label`),
  searchSpotifyTransferCatalog: params => distroGridApi.get('/uploader/spotify-search', { params }),
  getTrackStatus: id => distroGridApi.get(`/uploader/track-status/${id}`),
  uploadArtwork: (id, file, progress) => upload(`/releases/${id}/artwork`, file, progress),
  uploadTrackAudio: (id, track, file, progress) => upload(`/releases/${id}/tracks/${track}/audio`, file, progress),
  uploadMotionArtwork: (id, aspect, file, progress) => upload(`/releases/${id}/motion-artwork/${aspect}`, file, progress),
  uploadTrackAtmos: (id, track, file, progress) => upload(`/releases/${id}/tracks/${track}/atmos`, file, progress),
  uploadTrackInstrumentalAlternate: (id, track, file, progress) => upload(`/releases/${id}/tracks/${track}/instrumental-alternate`, file, progress),
  deleteTrackInstrumentalAlternate: (id, track) => distroGridApi.delete(`/releases/${id}/tracks/${track}/instrumental-alternate`),
  uploadTrackAppleDigitalMaster: (id, track, file, email, progress) => upload(`/releases/${id}/tracks/${track}/apple-digital-master`, file, progress, { email }),
  deleteTrackAppleDigitalMaster: (id, track) => distroGridApi.delete(`/releases/${id}/tracks/${track}/apple-digital-master`),
  uploadAgreementDocument: (id, file, progress) => upload(`/releases/${id}/agreement-document`, file, progress),
  uploadSubmissionAttachment: (id, file, progress) => upload(`/releases/${id}/submission-attachment`, file, progress),
  deleteSubmissionAttachment: id => distroGridApi.delete(`/releases/${id}/submission-attachment`),
};

export const trbUploaderPaymentsAPI = {
  createReleaseAddonsCheckout: (origin, id, options) => distroGridApi.post(`/releases/${id}/addons-checkout`, {
    origin_url: origin, release_id: id, priority_release: options?.priority_release,
    cover_song_license: options?.cover_song_license,
  }),
};
