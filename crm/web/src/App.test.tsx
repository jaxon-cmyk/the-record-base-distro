// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { CRMProvider } from './state/CRMContext';

function LocationProbe() {
  const location = useLocation();
  return <output aria-label="Current route">{location.pathname}</output>;
}

function renderApp(path: string) {
  return render(<MemoryRouter initialEntries={[path]}><CRMProvider><App /><LocationProbe /></CRMProvider></MemoryRouter>);
}

describe('workspace route boundary', () => {
  beforeEach(() => {
    sessionStorage.setItem('crm_demo_session', '1');
    vi.stubGlobal('scrollTo', vi.fn());
  });

  afterEach(() => {
    cleanup();
    sessionStorage.clear();
    vi.unstubAllGlobals();
  });

  it('selects the workspace named by a direct integration deep link before rendering it', async () => {
    renderApp('/app/harbor/integrations');

    expect(await screen.findByText('Integration setup center')).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('button', { name: /Harbor Dental/ })).toBeTruthy());
    expect(screen.getByLabelText('Current route').textContent).toBe('/app/harbor/integrations');
  });

  it('redirects an unknown workspace slug to the active workspace instead of rendering mismatched data', async () => {
    renderApp('/app/not-a-workspace/integrations');

    await waitFor(() => expect(screen.getByLabelText('Current route').textContent).toBe('/app/demo/dashboard'));
    expect(await screen.findByText(/Good (morning|afternoon|evening)/)).toBeTruthy();
  });

  it('shows a short accessible loading cue while changing CRM views', async () => {
    renderApp('/app/demo/dashboard');

    expect(await screen.findByText(/Good (morning|afternoon|evening)/)).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: 'Contacts' }));

    expect(screen.getByLabelText('Current route').textContent).toBe('/app/demo/contacts');
    expect(screen.getByRole('status', { name: 'Loading view' })).toBeTruthy();
    expect(await screen.findByRole('heading', { name: 'Contacts' })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('status', { name: 'Loading view' })).toBeNull(), { timeout: 1_000 });
  });

  it('does not add a deliberate route delay when reduced motion is requested', async () => {
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }));
    renderApp('/app/demo/dashboard');

    expect(await screen.findByText(/Good (morning|afternoon|evening)/)).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: 'Contacts' }));

    await waitFor(() => expect(screen.getByLabelText('Current route').textContent).toBe('/app/demo/contacts'));
    expect(screen.queryByRole('status', { name: 'Loading view' })).toBeNull();
  });
});

describe('public trust routes', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
    vi.stubGlobal('scrollTo', vi.fn());
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it.each([
    ['/privacy', 'Your customer data stays under your control.'],
    ['/terms', 'Clear rules for a responsible CRM.'],
  ])('renders %s as a working CRM-only page', async (path, heading) => {
    renderApp(path);
    expect(await screen.findByRole('heading', { name: heading })).toBeTruthy();
    expect(screen.getByLabelText('Current route').textContent).toBe(path);
  });

  it('shows the live CRM readiness result on the status page', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse({ status: 'ok' }));
    renderApp('/status');
    expect(await screen.findByText('CRM API is operational')).toBeTruthy();
    expect(String(vi.mocked(fetch).mock.calls[0][0])).toContain('/health');
  });
});

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const ownerSession = {
  user: {
    id: 'owner-1',
    email: 'owner@example.com',
    full_name: 'Platform Owner',
    email_verified_at: '2026-07-28T12:00:00Z',
    is_platform_owner: true,
    password_setup_required: true,
  },
  organization: {
    id: 'organization-1',
    name: 'CRM Platform Operations',
    slug: 'crm-platform-operations',
    plan_code: 'agency',
  },
  workspace: {
    id: 'workspace-1',
    organization_id: 'organization-1',
    name: 'CRM Platform Operations',
    slug: 'platform-operations',
    timezone: 'America/Denver',
  },
  membership: {
    id: 'membership-1',
    organization_id: 'organization-1',
    role: 'organization_owner',
    workspace_ids: ['workspace-1'],
  },
  access_expires_at: '2026-07-28T12:15:00Z',
};

describe('platform owner first-login gate', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
    vi.stubGlobal('scrollTo', vi.fn());
  });

  afterEach(() => {
    cleanup();
    document.cookie = 'crm_csrf=; Max-Age=0; Path=/';
    sessionStorage.clear();
    vi.unstubAllGlobals();
  });

  it('switches a 428 login response to the one-time password screen without leaving login', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse({
      detail: 'Choose a new password to finish setting up this account.',
      code: 'initial_password_setup_required',
    }, 428));

    renderApp('/login');
    fireEvent.change(await screen.findByLabelText('Email address'), { target: { value: 'owner@example.com' } });
    fireEvent.change(screen.getByPlaceholderText('Your password'), { target: { value: 'one-time-credential' } });
    fireEvent.click(screen.getByRole('button', { name: /^Log in/ }));

    expect(await screen.findByRole('heading', { name: 'Create your owner password' })).toBeTruthy();
    expect(screen.getByText(/one-time credential for owner@example.com was accepted/i)).toBeTruthy();
    expect(screen.getByLabelText('Current route').textContent).toBe('/login');
    expect(screen.queryByText('Platform command center')).toBeNull();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('rejects an unexpected setup-required session and clears it before showing setup', async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(jsonResponse(ownerSession))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    renderApp('/login');
    fireEvent.change(await screen.findByLabelText('Email address'), { target: { value: 'owner@example.com' } });
    fireEvent.change(screen.getByPlaceholderText('Your password'), { target: { value: 'one-time-credential' } });
    fireEvent.click(screen.getByRole('button', { name: /^Log in/ }));

    expect(await screen.findByRole('heading', { name: 'Create your owner password' })).toBeTruthy();
    expect(String(vi.mocked(fetch).mock.calls[1][0])).toContain('/auth/logout');
    expect(screen.getByLabelText('Current route').textContent).toBe('/login');
  });

  it('revokes a stale setup-required browser session instead of opening admin', async () => {
    document.cookie = 'crm_csrf=session-csrf-token; Path=/';
    vi.mocked(fetch)
      .mockResolvedValueOnce(jsonResponse({
        user: ownerSession.user,
        organizations: [{
          organization: ownerSession.organization,
          membership: ownerSession.membership,
          workspaces: [ownerSession.workspace],
        }],
      }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    renderApp('/admin');

    await waitFor(() => expect(screen.getByLabelText('Current route').textContent).toBe('/login'));
    expect(String(vi.mocked(fetch).mock.calls[0][0])).toContain('/auth/me');
    expect(String(vi.mocked(fetch).mock.calls[1][0])).toContain('/auth/logout');
    expect(screen.queryByText('Platform command center')).toBeNull();
  });

  it('clears a session when auth/me reports that initial setup was re-armed', async () => {
    document.cookie = 'crm_csrf=session-csrf-token; Path=/';
    vi.mocked(fetch)
      .mockResolvedValueOnce(jsonResponse({
        detail: 'Choose a new password to finish setting up this account.',
        code: 'initial_password_setup_required',
      }, 428))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    renderApp('/admin');

    await waitFor(() => expect(screen.getByLabelText('Current route').textContent).toBe('/login'));
    expect(String(vi.mocked(fetch).mock.calls[0][0])).toContain('/auth/me');
    expect(String(vi.mocked(fetch).mock.calls[1][0])).toContain('/auth/logout');
    expect(screen.queryByText('Platform command center')).toBeNull();
  });
});
