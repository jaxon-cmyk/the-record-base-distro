import axios from 'axios';
import { getBackendBaseUrl } from '../lib/backendUrl';

export const distroGridApi = axios.create({
  baseURL: `${typeof window === 'undefined' ? getBackendBaseUrl() : window.location.origin}/api/distrogrid`,
  withCredentials: true,
});

export const getPlans = () => distroGridApi.get('/plans');
export const getPortalContext = (hostname) => distroGridApi.get(`/public/portal-context/${encodeURIComponent(hostname)}`);
export const apply = (payload) => distroGridApi.post('/applications', payload);
export const login = (payload) => distroGridApi.post('/auth/login', payload);
export const requestPasswordReset = (payload) => distroGridApi.post('/auth/forgot-password', payload);
export const resetPassword = (payload) => distroGridApi.post('/auth/reset-password', payload);
export const logout = () => distroGridApi.post('/auth/logout');
export const getMe = () => distroGridApi.get('/me');
// The API pages releases (at most 100 per call); follow next_cursor so labels
// with a large catalog see every release, not only the first page.
export const getReleases = async () => {
  const releases = [];
  let after;
  for (let page = 0; page < 200; page += 1) {
    const response = await distroGridApi.get('/releases', { params: { limit: 100, ...(after ? { after } : {}) } });
    releases.push(...(response.data?.data || []));
    after = response.data?.next_cursor;
    if (!after) break;
  }
  return { data: { data: releases } };
};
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
export const signupArtist = (payload) => distroGridApi.post('/public/artist-signup', payload);
export const updateArtistSignup = (enabled) => distroGridApi.patch('/tenant/artist-signup', { enabled });
export const updateBranding = (payload) => distroGridApi.patch('/tenant/branding', payload);
export const uploadBrandingLogo = (file, onUploadProgress) => {
  const data = new FormData(); data.append('file', file);
  return distroGridApi.post('/tenant/branding/logo', data, { headers: { 'Content-Type': 'multipart/form-data' }, onUploadProgress });
};
export const uploadBrandingFavicon = (file, onUploadProgress) => {
  const data = new FormData();
  data.append('file', file);
  return distroGridApi.post('/tenant/branding/favicon', data, { headers: { 'Content-Type': 'multipart/form-data' }, onUploadProgress });
};
export const updatePortalSlug = (portal_slug) => distroGridApi.patch('/tenant/portal-slug', { portal_slug });
export const requestPortalDomain = (hostname) => distroGridApi.post('/tenant/portal-domain', { hostname });
export const checkPortalDomain = (hostname) => distroGridApi.post('/tenant/portal-domain/check', { hostname });
export const getTenantApiKeys = () => distroGridApi.get('/tenant/api-keys');
export const createTenantApiKey = (payload) => distroGridApi.post('/tenant/api-keys', payload);
export const revokeTenantApiKey = (id, payload) => distroGridApi.post(`/tenant/api-keys/${id}/revoke`, payload);
export const getTenantWebhooks = () => distroGridApi.get('/tenant/webhooks');
export const createTenantWebhook = (payload) => distroGridApi.post('/tenant/webhooks', payload);
export const disableTenantWebhook = (id) => distroGridApi.delete(`/tenant/webhooks/${id}`);
export const uploadArtwork = (id, file, onUploadProgress) => {
  const data = new FormData(); data.append('file', file);
  return distroGridApi.post(`/releases/${id}/artwork`, data, { headers: { 'Content-Type': 'multipart/form-data' }, onUploadProgress });
};
export const uploadTrackAudio = (id, trackNumber, file, onUploadProgress) => {
  const data = new FormData(); data.append('file', file);
  return distroGridApi.post(`/releases/${id}/tracks/${trackNumber}/audio`, data, { headers: { 'Content-Type': 'multipart/form-data' }, onUploadProgress });
};

export const testTenantWebhook = (id, event) => distroGridApi.post(`/tenant/webhooks/${id}/test`, { event });
export const getWebhookDeliveries = id => distroGridApi.get(`/tenant/webhooks/${id}/deliveries`);
export const retryWebhookDelivery = (id, event) => distroGridApi.post(`/tenant/webhooks/${id}/deliveries/${event}/retry`);

export const getTenantActivity = () => distroGridApi.get('/tenant/activity');

export const getBankSummary = () => distroGridApi.get('/bank/summary');
export const getOwnerBankSummary = () => distroGridApi.get('/bank/owner-summary');
export const requestPayout = (payload) => distroGridApi.post('/bank/payout-requests', payload);
export const getStatements = () => distroGridApi.get('/statements');
export const statementCsvUrl = (period) => `${distroGridApi.defaults.baseURL}/statements/${encodeURIComponent(period)}.csv`;
export const getReporting = () => distroGridApi.get('/tenant/reporting');
export const getBilling = () => distroGridApi.get('/tenant/billing');
export const startBillingCheckout = (billing_cycle) => distroGridApi.post('/tenant/billing/checkout', { billing_cycle });
export const openBillingPortal = () => distroGridApi.post('/tenant/billing/portal');
export const cancelBilling = (reason) => distroGridApi.post('/tenant/billing/cancel', { reason: reason || null });
export const resumeBilling = () => distroGridApi.post('/tenant/billing/resume');
export const changePlan = (portal_plan, billing_cycle) => distroGridApi.post('/tenant/billing/plan', { portal_plan, billing_cycle });
export const getPortalEmailCompose = () => distroGridApi.get('/tenant/emails/compose');
export const sendTenantPortalEmail = (payload) => distroGridApi.post('/tenant/emails/send', payload);
export const getEmailIdentity = () => distroGridApi.get('/tenant/email-identity');
export const saveEmailIdentity = (payload) => distroGridApi.put('/tenant/email-identity', payload);
export const verifyEmailIdentity = () => distroGridApi.post('/tenant/email-identity/verify');
export const updateContentId = (id, payload) => distroGridApi.put(`/releases/${id}/content-id`, payload);
export const previewCatalogTransfer = () => distroGridApi.get('/catalog-transfer/preview');
export const importCatalogTransfer = (release_ids) => distroGridApi.post('/catalog-transfer/import', { confirmation: 'IMPORT', release_ids });
export const getAnalytics = (days = 28, release_id) => distroGridApi.get('/tenant/analytics', { params: { days, ...(release_id ? { release_id } : {}) } });

// Bulk release upload (label staff)
export const bulkTemplateUrl = () => `${distroGridApi.defaults.baseURL}/bulk-uploads/template.csv`;
const sheetForm = (file, extra = {}) => { const form = new FormData(); form.append('file', file); Object.entries(extra).forEach(([key, value]) => form.append(key, value)); return form; };
export const previewBulkUpload = (file) => distroGridApi.post('/bulk-uploads/preview', sheetForm(file));
export const createBulkUpload = (file) => distroGridApi.post('/bulk-uploads', sheetForm(file, { rights_confirmed: 'true' }));
export const getBulkUploads = () => distroGridApi.get('/bulk-uploads');
export const getBulkUpload = (id) => distroGridApi.get(`/bulk-uploads/${id}`);
export const uploadBulkArtwork = (releaseId, file, onProgress) => distroGridApi.post(`/bulk-uploads/releases/${releaseId}/artwork`, sheetForm(file), { onUploadProgress: event => onProgress?.(event.total ? event.loaded / event.total : 0) });
export const uploadBulkAudio = (releaseId, track, file, onProgress) => distroGridApi.post(`/bulk-uploads/releases/${releaseId}/tracks/${track}/audio`, sheetForm(file), { onUploadProgress: event => onProgress?.(event.total ? event.loaded / event.total : 0) });
export const sendBulkReleases = (release_ids) => distroGridApi.post('/bulk-uploads/send', { release_ids });

// Pre-save pages
export const getPresaves = () => distroGridApi.get('/tenant/presaves');
export const createPresave = (release_id) => distroGridApi.post('/tenant/presaves', { release_id });
export const updatePresave = (id, payload) => distroGridApi.patch(`/tenant/presaves/${id}`, payload);
export const presaveFansUrl = (id) => `${distroGridApi.defaults.baseURL}/tenant/presaves/${id}/fans.csv`;
export const getPublicPresave = (slug) => distroGridApi.get(`/public/presave/${encodeURIComponent(slug)}`);
export const joinPresave = (slug, payload) => distroGridApi.post(`/public/presave/${encodeURIComponent(slug)}/signup`, payload);
export const startSpotifyPresave = (slug, payload) => distroGridApi.post(`/public/presave/${encodeURIComponent(slug)}/spotify`, payload);
