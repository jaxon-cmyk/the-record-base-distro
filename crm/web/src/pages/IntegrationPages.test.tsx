// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IntegrationStatus } from '../lib/types';
import { IntegrationsPage, integrationDisplayStatus, isAllowedGoogleAuthorizationUrl } from './IntegrationPages';

const mocks = vi.hoisted(() => ({
  useCRM: vi.fn(),
  list: vi.fn(),
  authorizeGoogle: vi.fn(),
  testGoogle: vi.fn(),
  disconnectGoogle: vi.fn(),
}));

vi.mock('../state/CRMContext', () => ({ useCRM: mocks.useCRM }));
vi.mock('../lib/api', () => ({
  crmApi: {
    integrations: {
      list: mocks.list,
      authorizeGoogle: mocks.authorizeGoogle,
      testGoogle: mocks.testGoogle,
      disconnectGoogle: mocks.disconnectGoogle,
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

function renderPage(entry = '/app/northstar/integrations') {
  return render(<MemoryRouter initialEntries={[entry]}><IntegrationsPage /></MemoryRouter>);
}

describe('integration setup center', () => {
  beforeEach(() => {
    mocks.useCRM.mockReturnValue({
      mode: 'authenticated',
      workspace: { id: 'workspace-1', organization_id: 'org-1', name: 'Northstar', slug: 'northstar' },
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
    mocks.disconnectGoogle.mockReset().mockResolvedValue({ provider: 'google', connection_status: 'disconnected', revoked: true });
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
});
