import axios from 'axios';
import { getBackendBaseUrl } from '../lib/backendUrl';

export const distroGridApi = axios.create({
  baseURL: `${getBackendBaseUrl()}/api/distrogrid`,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

export const getPlans = () => distroGridApi.get('/plans');
export const getPortalContext = (hostname) => distroGridApi.get(`/public/portal-context/${encodeURIComponent(hostname)}`);
export const apply = (payload) => distroGridApi.post('/applications', payload);
export const login = (payload) => distroGridApi.post('/auth/login', payload);
export const logout = () => distroGridApi.post('/auth/logout');
export const getMe = () => distroGridApi.get('/me');
export const getReleases = () => distroGridApi.get('/releases');
export const previewExistingTrbCatalog = () => distroGridApi.get('/catalog-transfer/preview');
export const importExistingTrbCatalog = (payload) => distroGridApi.post('/catalog-transfer/import', payload);
export const createRelease = (payload) => distroGridApi.post('/releases', payload);
export const updateRelease = (id, payload) => distroGridApi.patch(`/releases/${id}`, payload);
export const submitRelease = (id) => distroGridApi.post(`/releases/${id}/submit-to-label`);
export const decideRelease = (id, payload) => distroGridApi.post(`/releases/${id}/label-decision`, payload);
export const getMembers = () => distroGridApi.get('/tenant/members');
export const createMember = (payload) => distroGridApi.post('/tenant/members', payload);
export const updateMember = (id, payload) => distroGridApi.patch(`/tenant/members/${id}`, payload);
export const getArtists = () => distroGridApi.get('/artists');
export const createArtist = (payload) => distroGridApi.post('/artists', payload);
export const updateArtist = (id, payload) => distroGridApi.patch(`/artists/${id}`, payload);
export const getInvitations = () => distroGridApi.get('/tenant/invitations');
export const createInvitation = (payload) => distroGridApi.post('/tenant/invitations', payload);
export const cancelInvitation = (id) => distroGridApi.post(`/tenant/invitations/${id}/cancel`);
export const acceptInvitation = (payload) => distroGridApi.post('/public/invitations/accept', payload);
export const updateBranding = (payload) => distroGridApi.patch('/tenant/branding', payload);
export const uploadBrandingLogo = (file, onUploadProgress) => {
  const data = new FormData(); data.append('file', file);
  return distroGridApi.post('/tenant/branding/logo', data, { headers: { 'Content-Type': 'multipart/form-data' }, onUploadProgress });
};
export const uploadBrandingFavicon = (file, onUploadProgress) => {
  const data = new FormData(); data.append('file', file);
  return distroGridApi.post('/tenant/branding/favicon', data, { headers: { 'Content-Type': 'multipart/form-data' }, onUploadProgress });
};
export const getTenantEmailIdentity = () => distroGridApi.get('/tenant/email-identity');
export const updateTenantEmailIdentity = (payload) => distroGridApi.put('/tenant/email-identity', payload);
export const verifyTenantEmailIdentity = () => distroGridApi.post('/tenant/email-identity/verify');
export const sendTenantPortalEmail = (payload) => distroGridApi.post('/tenant/emails/send', payload);
export const updatePortalSlug = (portal_slug) => distroGridApi.patch('/tenant/portal-slug', { portal_slug });
export const requestPortalDomain = (hostname) => distroGridApi.post('/tenant/portal-domain', { hostname });
export const checkPortalDomain = (hostname) => distroGridApi.post('/tenant/portal-domain/check', { hostname });
export const getTenantApiKeys = () => distroGridApi.get('/tenant/api-keys');
export const createTenantApiKey = (payload) => distroGridApi.post('/tenant/api-keys', payload);
export const revokeTenantApiKey = (id, payload) => distroGridApi.post(`/tenant/api-keys/${id}/revoke`, payload);
export const uploadArtwork = (id, file, onUploadProgress) => {
  const data = new FormData(); data.append('file', file);
  return distroGridApi.post(`/releases/${id}/artwork`, data, { headers: { 'Content-Type': 'multipart/form-data' }, onUploadProgress });
};
export const uploadTrackAudio = (id, trackNumber, file, onUploadProgress) => {
  const data = new FormData(); data.append('file', file);
  return distroGridApi.post(`/releases/${id}/tracks/${trackNumber}/audio`, data, { headers: { 'Content-Type': 'multipart/form-data' }, onUploadProgress });
};
export const updateContentIdRequest = (id, payload) => distroGridApi.put(`/releases/${id}/content-id`, payload);
export const getBankSummary = () => distroGridApi.get('/bank/summary');
export const getOwnerBankSummary = () => distroGridApi.get('/bank/owner-summary');
export const createPayoutRequest = (payload) => distroGridApi.post('/bank/payout-requests', payload);
