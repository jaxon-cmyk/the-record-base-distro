// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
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
});
