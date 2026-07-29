// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IntegrationStatus } from '../lib/types';
import {
  canManageIntegrationCredentials,
  IntegrationsPage,
  integrationDisplayStatus,
  isAllowedGoogleAuthorizationUrl,
} from './IntegrationPages';

const mocks = vi.hoisted(() => ({
  useCRM: vi.fn(),
  list: vi.fn(),
  authorizeGoogle: vi.fn(),
  testGoogle: vi.fn(),
  disconnectGoogle: vi.fn(),
  credentials: vi.fn(),
  saveCredentials: vi.fn(),
  testCredentials: vi.fn(),
  deleteCredentials: vi.fn(),
}));

vi.mock('../state/CRMContext', () => ({ useCRM: mocks.useCRM }));
vi.mock('../lib/api', () => ({
  crmApi: {
    integrations: {
      list: mocks.list,
      authorizeGoogle: mocks.authorizeGoogle,
      testGoogle: mocks.testGoogle,
      disconnectGoogle: mocks.disconnectGoogle,
      credentials: mocks.credentials,
      saveCredentials: mocks.saveCredentials,
      testCredentials: mocks.testCredentials,
      deleteCredentials: mocks.deleteCredentials,
    },
  },
}));

const googleStatus: IntegrationStatus = {
  provider: 'google',
  name: 'Google Calendar',
  implementation: 'live',
  platform_configured: true,
  connection_status: 'connected',
  external_account_hint: 'owne••••.com',
  scopes: ['calendar.events', 'calendar.freebusy'],
  capabilities: {
    calendar_discovery: true,
    freebusy_read: true,
    event_write: true,
    event_sync: false,
    watch_active: false,
  },
  last_health_at: '2026-07-28T18:00:00Z',
};

const twilioCredentials = {
  provider: 'twilio' as const,
  name: 'Twilio',
  configured: false,
  connection_status: 'not_connected' as const,
  account_hint: null,
  configured_fields: [] as string[],
  verification_mode: 'read_only' as const,
  requires_test_recipient: false,
  fields: [
    { name: 'account_sid', label: 'Account SID', input_type: 'text' as const, required: true, placeholder: 'AC…', help: 'Workspace subaccount SID.' },
    { name: 'api_key_sid', label: 'API Key SID', input_type: 'text' as const, required: true, placeholder: 'SK…', help: 'Restricted API key SID.' },
    { name: 'api_key_secret', label: 'API Key secret', input_type: 'password' as const, required: true, placeholder: 'Enter secret', help: 'Encrypted and never shown again.' },
    { name: 'messaging_service_sid', label: 'Messaging Service SID', input_type: 'text' as const, required: true, placeholder: 'MG…', help: 'Approved messaging service.' },
  ],
  last_health_at: null,
  last_error_code: null,
};

const resendCredentials = {
  provider: 'resend' as const,
  name: 'Resend',
  configured: false,
  connection_status: 'not_connected' as const,
  account_hint: null,
  configured_fields: [] as string[],
  verification_mode: 'controlled_send' as const,
  requires_test_recipient: true,
  fields: [
    { name: 'api_key', label: 'Sending API key', input_type: 'password' as const, required: true, placeholder: 're_…', help: 'Restricted Sending key.' },
    { name: 'from_address', label: 'From address', input_type: 'email' as const, required: true, placeholder: 'crm@example.com', help: 'Address on a verified domain.' },
    { name: 'test_recipient', label: 'Test recipient', input_type: 'email' as const, required: true, placeholder: 'you@example.com', help: 'Exactly one test email; never stored.' },
  ],
  last_health_at: null,
  last_error_code: null,
};

function renderPage(entry = '/app/northstar/integrations') {
  return render(<MemoryRouter initialEntries={[entry]}><IntegrationsPage /></MemoryRouter>);
}

describe('integration setup center', () => {
  beforeEach(() => {
    mocks.useCRM.mockReturnValue({
      mode: 'authenticated',
      workspace: { id: 'workspace-1', organization_id: 'org-1', name: 'Northstar', slug: 'northstar' },
      membership: { id: 'membership-1', organization_id: 'org-1', role: 'workspace_admin', permissions: [] },
    });
    mocks.list.mockReset().mockResolvedValue([googleStatus]);
    mocks.authorizeGoogle.mockReset();
    mocks.testGoogle.mockReset().mockResolvedValue({
      provider: 'google', connected: true, account_hint: 'owne••••.com', checked_at: '2026-07-28T18:00:00Z',
      calendars: [
        { id: 'primary', summary: 'Owner', primary: true, access_role: 'owner', timezone: 'America/Denver' },
        { id: 'team', summary: 'Team', primary: false, access_role: 'reader', timezone: 'America/Denver' },
      ],
    });
    mocks.disconnectGoogle.mockReset().mockResolvedValue({ provider: 'google', connection_status: 'disconnected', revoked: true, local_access_disabled: true, cleanup_pending: false });
    mocks.credentials.mockReset().mockImplementation(async (_workspaceId: string, provider: string) => provider === 'resend' ? resendCredentials : twilioCredentials);
    mocks.saveCredentials.mockReset().mockImplementation(async (_workspaceId: string, provider: string) => ({ ...(provider === 'resend' ? resendCredentials : twilioCredentials), configured: true, connection_status: 'connected' }));
    mocks.testCredentials.mockReset().mockImplementation(async (_workspaceId: string, provider: string) => ({ ...(provider === 'resend' ? resendCredentials : twilioCredentials), configured: true, connection_status: 'connected', last_health_at: '2026-07-28T20:00:00Z' }));
    mocks.deleteCredentials.mockReset().mockImplementation(async (_workspaceId: string, provider: string) => ({ ...(provider === 'resend' ? resendCredentials : twilioCredentials), configured: false, connection_status: 'disconnected' }));
  });

  afterEach(() => cleanup());

  it('exposes real Google test and confirmed disconnect controls without inventing controls for preview providers', async () => {
    renderPage();

    expect(await screen.findByText('Connected')).toBeTruthy();
    expect(mocks.list).toHaveBeenCalledWith('workspace-1');
    expect(screen.getByRole('button', { name: 'Test connection' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /connect twilio/i })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Test connection' }));
    expect(await screen.findByText(/1 writable calendar found/)).toBeTruthy();
    expect(mocks.testGoogle).toHaveBeenCalledWith('workspace-1');
    expect(screen.getByText('Google availability blocks busy times: Active')).toBeTruthy();
    expect(screen.getByText('Provider edits sync back into CRM: Planned')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    expect(screen.getByText('Disconnect this workspace from Google?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm disconnect' }));
    await waitFor(() => expect(mocks.disconnectGoogle).toHaveBeenCalledWith('workspace-1'));
  });

  it('clears verified state on a failed status request and provides a working retry', async () => {
    mocks.list.mockRejectedValueOnce(new Error('Status service unavailable')).mockResolvedValueOnce([googleStatus]);
    renderPage();

    expect(await screen.findByText(/Status service unavailable/)).toBeTruthy();
    expect(screen.getAllByText('Status unavailable').length).toBeGreaterThan(0);
    expect(screen.queryByText('Server ready')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(mocks.list).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('Connected')).toBeTruthy();
  });

  it('labels demo state and disables real connection actions', () => {
    mocks.useCRM.mockReturnValue({
      mode: 'demo',
      workspace: { id: 'demo', organization_id: 'demo-org', name: 'Demo', slug: 'demo' },
    });
    renderPage('/app/demo/integrations');

    expect(screen.getByText('Demo setup')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Google connection disabled in demo' })).toHaveProperty('disabled', true);
    expect(mocks.list).not.toHaveBeenCalled();
  });

  it('offers a useful empty search state', () => {
    mocks.useCRM.mockReturnValue({
      mode: 'demo',
      workspace: { id: 'demo', organization_id: 'demo-org', name: 'Demo', slug: 'demo' },
    });
    renderPage('/app/demo/integrations');
    fireEvent.change(screen.getByLabelText('Search integrations'), { target: { value: 'does-not-exist' } });
    expect(screen.getByText(/No integrations match/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(screen.getByText('Google Calendar')).toBeTruthy();
  });

  it('encrypts and verifies a strict Twilio credential bundle without redisplaying secrets', async () => {
    renderPage();
    const twilioCard = screen.getByText('Twilio').closest('article');
    if (!twilioCard) throw new Error('Twilio card missing');
    fireEvent.click(within(twilioCard).getByRole('button', { name: 'View setup' }));

    expect(await screen.findByLabelText('Twilio secure credentials')).toBeTruthy();
    const secretInput = screen.getByLabelText('API Key secret') as HTMLInputElement;
    expect(secretInput.type).toBe('password');
    expect(secretInput.autocomplete).toBe('new-password');
    expect(secretInput.getAttribute('spellcheck')).toBe('false');
    fireEvent.change(screen.getByLabelText('Account SID'), { target: { value: 'AC_workspace' } });
    fireEvent.change(screen.getByLabelText('API Key SID'), { target: { value: 'SK_workspace' } });
    fireEvent.change(secretInput, { target: { value: 'private-api-secret' } });
    fireEvent.change(screen.getByLabelText('Messaging Service SID'), { target: { value: 'MG_workspace' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify & encrypt' }));

    await waitFor(() => expect(mocks.saveCredentials).toHaveBeenCalledWith('workspace-1', 'twilio', {
      provider: 'twilio', account_sid: 'AC_workspace', api_key_sid: 'SK_workspace', api_key_secret: 'private-api-secret', messaging_service_sid: 'MG_workspace',
    }));
    expect(mocks.testCredentials).not.toHaveBeenCalled();
    expect(secretInput.value).toBe('');
    expect(screen.queryByDisplayValue('private-api-secret')).toBeNull();
    expect(await screen.findByText(/read-only provider check passed/i)).toBeTruthy();
  });

  it('discloses the one-email Resend check and sends its non-stored recipient only for verification', async () => {
    renderPage();
    const resendCard = screen.getByText('Resend').closest('article');
    if (!resendCard) throw new Error('Resend card missing');
    fireEvent.click(within(resendCard).getByRole('button', { name: 'View setup' }));

    expect(await screen.findByText(/Verify & encrypt sends exactly one test email/i)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Sending API key'), { target: { value: 're_private' } });
    fireEvent.change(screen.getByLabelText('From address'), { target: { value: 'crm@example.com' } });
    fireEvent.change(screen.getByLabelText('Test recipient'), { target: { value: 'safe-test@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify & encrypt' }));

    await waitFor(() => expect(mocks.saveCredentials).toHaveBeenCalledWith('workspace-1', 'resend', {
      provider: 'resend', api_key: 're_private', from_address: 'crm@example.com', test_recipient: 'safe-test@example.com',
    }));
    expect(mocks.testCredentials).not.toHaveBeenCalled();
    expect(screen.queryByDisplayValue('safe-test@example.com')).toBeNull();
    expect(await screen.findByText(/test recipient was not stored/i)).toBeTruthy();
  });

  it('clears secret inputs after an error and when switching providers', async () => {
    mocks.saveCredentials.mockRejectedValueOnce(new Error('Credential validation failed'));
    renderPage();
    const twilioCard = screen.getByText('Twilio').closest('article');
    if (!twilioCard) throw new Error('Twilio card missing');
    fireEvent.click(within(twilioCard).getByRole('button', { name: 'View setup' }));
    await screen.findByLabelText('Twilio secure credentials');
    fireEvent.change(screen.getByLabelText('Account SID'), { target: { value: 'AC_workspace' } });
    fireEvent.change(screen.getByLabelText('API Key SID'), { target: { value: 'SK_workspace' } });
    fireEvent.change(screen.getByLabelText('API Key secret'), { target: { value: 'must-clear' } });
    fireEvent.change(screen.getByLabelText('Messaging Service SID'), { target: { value: 'MG_workspace' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify & encrypt' }));

    expect((await screen.findByRole('alert')).textContent).toContain('Credential validation failed');
    expect((screen.getByLabelText('API Key secret') as HTMLInputElement).value).toBe('');
    const googleCard = screen.getByText('Google Calendar').closest('article');
    if (!googleCard) throw new Error('Google card missing');
    fireEvent.click(within(googleCard).getByRole('button', { name: 'View setup' }));
    fireEvent.click(within(twilioCard).getByRole('button', { name: 'View setup' }));
    expect((await screen.findByLabelText('API Key secret') as HTMLInputElement).value).toBe('');
  });

  it('keeps integration status visible but withholds credential controls from read-only members', async () => {
    mocks.useCRM.mockReturnValue({
      mode: 'authenticated',
      workspace: { id: 'workspace-1', organization_id: 'org-1', name: 'Northstar', slug: 'northstar' },
      membership: { id: 'membership-viewer', organization_id: 'org-1', role: 'viewer', permissions: [] },
    });
    renderPage();

    expect(await screen.findByText('Connected')).toBeTruthy();
    expect(screen.getByText('Verified workspace state')).toBeTruthy();
    expect(screen.getByText(/Ask an organization or workspace admin/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Test connection' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Disconnect' })).toBeNull();
    expect(mocks.testGoogle).not.toHaveBeenCalled();
    expect(mocks.disconnectGoogle).not.toHaveBeenCalled();

    const twilioCard = screen.getByText('Twilio').closest('article');
    if (!twilioCard) throw new Error('Twilio card missing');
    fireEvent.click(within(twilioCard).getByRole('button', { name: 'View setup' }));

    expect(screen.getByText(/Ask an organization or workspace admin/i)).toBeTruthy();
    expect(screen.queryByLabelText('Twilio secure credentials')).toBeNull();
    expect(mocks.credentials).not.toHaveBeenCalled();
  });

  it('allows a custom role with the explicit integration credential permission', async () => {
    mocks.useCRM.mockReturnValue({
      mode: 'authenticated',
      workspace: { id: 'workspace-1', organization_id: 'org-1', name: 'Northstar', slug: 'northstar' },
      membership: {
        id: 'membership-custom',
        organization_id: 'org-1',
        role: 'viewer',
        permissions: ['integrations.credentials.write'],
      },
    });
    renderPage();

    expect(await screen.findByRole('button', { name: 'Test connection' })).toBeTruthy();
    const twilioCard = screen.getByText('Twilio').closest('article');
    if (!twilioCard) throw new Error('Twilio card missing');
    fireEvent.click(within(twilioCard).getByRole('button', { name: 'View setup' }));

    expect(await screen.findByLabelText('Twilio secure credentials')).toBeTruthy();
    expect(mocks.credentials).toHaveBeenCalledWith('workspace-1', 'twilio');
  });
});

describe('integration readiness helpers', () => {
  it('never treats an authenticated missing status as verified readiness', () => {
    expect(integrationDisplayStatus(undefined, { mode: 'authenticated', loading: false, error: false, fallback: 'API-backed' }).label).toBe('Not reported');
    expect(integrationDisplayStatus(undefined, { mode: 'authenticated', loading: false, error: true, fallback: 'API-backed' }).label).toBe('Status unavailable');
  });

  it('allows only the official HTTPS Google authorization host', () => {
    expect(isAllowedGoogleAuthorizationUrl('https://accounts.google.com/o/oauth2/v2/auth?client_id=test')).toBe(true);
    expect(isAllowedGoogleAuthorizationUrl('http://accounts.google.com/o/oauth2/v2/auth')).toBe(false);
    expect(isAllowedGoogleAuthorizationUrl('https://accounts.google.com.evil.example/oauth')).toBe(false);
    expect(isAllowedGoogleAuthorizationUrl('javascript:alert(1)')).toBe(false);
  });

  it('matches the API credential-manager roles and explicit custom permission', () => {
    expect(canManageIntegrationCredentials({ id: '1', organization_id: 'org', role: 'organization_owner' })).toBe(true);
    expect(canManageIntegrationCredentials({ id: '2', organization_id: 'org', role: 'organization_admin' })).toBe(true);
    expect(canManageIntegrationCredentials({ id: '3', organization_id: 'org', role: 'workspace_admin' })).toBe(true);
    expect(canManageIntegrationCredentials({ id: '4', organization_id: 'org', role: 'billing_admin' })).toBe(false);
    expect(canManageIntegrationCredentials({ id: '5', organization_id: 'org', role: 'viewer', permissions: ['integrations.credentials.write'] })).toBe(true);
    expect(canManageIntegrationCredentials(null)).toBe(false);
  });
});
