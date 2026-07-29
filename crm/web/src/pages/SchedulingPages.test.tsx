// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CRMApiError, crmApi } from '../lib/api';
import { PublicBookingPage } from './AlphaPublicPages';
import { CalendarPage } from './WorkspacePages';

const mocks = vi.hoisted(() => ({
  useCRM: vi.fn(),
  createCalendar: vi.fn(),
}));

function BookingRouteSwitchHarness() {
  const navigate = useNavigate();
  return <><button onClick={() => navigate('/book/northstar/missing')}>Open missing calendar</button><button onClick={() => navigate('/book/northstar/second')}>Open second calendar</button><Routes><Route path="/book/:workspaceSlug/:calendarSlug" element={<PublicBookingPage />} /></Routes></>;
}

vi.mock('../state/CRMContext', () => ({ useCRM: mocks.useCRM }));

describe('workspace Google scheduling setup', () => {
  beforeEach(() => {
    mocks.createCalendar.mockReset().mockResolvedValue({
      id: 'calendar-new',
      name: 'Discovery call',
      slug: 'discovery-call',
      timezone: 'America/Denver',
      duration_minutes: 30,
      availability: {},
      provider: 'google',
      provider_calendar_id: 'primary',
      provider_calendar_name: 'Owner calendar',
      provider_status: 'ready',
    });
    mocks.useCRM.mockReturnValue({
      calendars: [],
      appointments: [],
      contacts: [],
      createCalendar: mocks.createCalendar,
      refreshAlpha: vi.fn(),
      workspace: { id: 'workspace-1', organization_id: 'org-1', name: 'Northstar', slug: 'northstar', timezone: 'America/Denver' },
      mode: 'authenticated',
    });
    vi.spyOn(crmApi.integrations, 'testGoogle').mockResolvedValue({
      provider: 'google',
      connected: true,
      account_hint: 'owne••••.com',
      checked_at: '2026-07-28T18:00:00Z',
      calendars: [
        { id: 'primary', summary: 'Owner calendar', primary: true, access_role: 'owner', timezone: 'America/Denver' },
        { id: 'team', summary: 'Team calendar', primary: false, access_role: 'writer', timezone: 'America/Chicago' },
        { id: 'read-only', summary: 'Read only', primary: false, access_role: 'reader', timezone: 'America/New_York' },
      ],
    });
    vi.spyOn(crmApi.integrations, 'list').mockResolvedValue([{
      provider: 'google',
      name: 'Google Calendar',
      implementation: 'live',
      platform_configured: true,
      connection_status: 'connected',
      scopes: [],
      capabilities: { event_write: true, scheduling_worker: true },
    }]);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('loads verified writable calendars and sends the selected Google destination', async () => {
    render(<MemoryRouter><CalendarPage /></MemoryRouter>);

    fireEvent.click(screen.getByRole('button', { name: 'New calendar' }));
    const dialog = screen.getByRole('dialog', { name: 'Create a booking calendar' });
    const destination = within(dialog).getByLabelText('Scheduling destination');
    expect(await within(destination).findByRole('option', { name: 'Google · Owner calendar (Primary)' })).toBeTruthy();
    expect(within(destination).getByRole('option', { name: 'Google · Team calendar' })).toBeTruthy();
    expect(within(destination).queryByRole('option', { name: /Read only/ })).toBeNull();

    fireEvent.change(destination, { target: { value: 'google:team' } });
    expect(within(dialog).getByLabelText('Calendar timezone')).toHaveProperty('value', 'America/Chicago');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create calendar' }));

    await waitFor(() => expect(mocks.createCalendar).toHaveBeenCalledWith(expect.objectContaining({
      provider: 'google',
      provider_calendar_id: 'team',
      timezone: 'America/Chicago',
    }), expect.any(String)));
  });

  it('reuses the calendar submission key after an ambiguous failure', async () => {
    mocks.createCalendar
      .mockRejectedValueOnce(new CRMApiError('Calendar service unavailable', 503))
      .mockResolvedValueOnce({
        id: 'calendar-new',
        name: 'Discovery call',
        slug: 'discovery-call',
        timezone: 'America/Denver',
        duration_minutes: 30,
        availability: {},
        provider: 'crm',
        provider_calendar_id: null,
        provider_status: 'ready',
      });
    render(<MemoryRouter><CalendarPage /></MemoryRouter>);

    fireEvent.click(screen.getByRole('button', { name: 'New calendar' }));
    const dialog = screen.getByRole('dialog', { name: 'Create a booking calendar' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create calendar' }));
    expect(await within(dialog).findByText('Calendar service unavailable')).toBeTruthy();
    const firstKey = mocks.createCalendar.mock.calls[0][1];

    fireEvent.click(within(dialog).getByRole('button', { name: 'Create calendar' }));
    await waitFor(() => expect(mocks.createCalendar).toHaveBeenCalledTimes(2));

    expect(firstKey).toEqual(expect.any(String));
    expect(mocks.createCalendar.mock.calls[1][1]).toBe(firstKey);
  });

  it('rotates the calendar submission key when the form changes', async () => {
    mocks.createCalendar
      .mockRejectedValueOnce(new CRMApiError('Calendar service unavailable', 503))
      .mockResolvedValueOnce({
        id: 'calendar-new',
        name: 'Consultation',
        slug: 'discovery-call',
        timezone: 'America/Denver',
        duration_minutes: 30,
        availability: {},
        provider: 'crm',
        provider_calendar_id: null,
        provider_status: 'ready',
      });
    render(<MemoryRouter><CalendarPage /></MemoryRouter>);

    fireEvent.click(screen.getByRole('button', { name: 'New calendar' }));
    const dialog = screen.getByRole('dialog', { name: 'Create a booking calendar' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create calendar' }));
    expect(await within(dialog).findByText('Calendar service unavailable')).toBeTruthy();
    const firstKey = mocks.createCalendar.mock.calls[0][1];

    fireEvent.change(within(dialog).getByLabelText('Calendar name'), { target: { value: 'Consultation' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create calendar' }));
    await waitFor(() => expect(mocks.createCalendar).toHaveBeenCalledTimes(2));

    expect(mocks.createCalendar.mock.calls[1][1]).not.toBe(firstKey);
  });

  it('rotates the calendar submission key after a successful create', async () => {
    render(<MemoryRouter><CalendarPage /></MemoryRouter>);

    fireEvent.click(screen.getByRole('button', { name: 'New calendar' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Create a booking calendar' })).getByRole('button', { name: 'Create calendar' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Create a booking calendar' })).toBeNull());
    const firstKey = mocks.createCalendar.mock.calls[0][1];

    fireEvent.click(screen.getByRole('button', { name: 'New calendar' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Create a booking calendar' })).getByRole('button', { name: 'Create calendar' }));
    await waitFor(() => expect(mocks.createCalendar).toHaveBeenCalledTimes(2));

    expect(mocks.createCalendar.mock.calls[1][1]).not.toBe(firstKey);
  });

  it('rotates the calendar submission key when the form is cancelled and reopened', async () => {
    mocks.createCalendar
      .mockRejectedValueOnce(new CRMApiError('Calendar service unavailable', 503))
      .mockResolvedValueOnce({
        id: 'calendar-new',
        name: 'Discovery call',
        slug: 'discovery-call',
        timezone: 'America/Denver',
        duration_minutes: 30,
        availability: {},
        provider: 'crm',
        provider_calendar_id: null,
        provider_status: 'ready',
      });
    render(<MemoryRouter><CalendarPage /></MemoryRouter>);

    fireEvent.click(screen.getByRole('button', { name: 'New calendar' }));
    let dialog = screen.getByRole('dialog', { name: 'Create a booking calendar' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create calendar' }));
    expect(await within(dialog).findByText('Calendar service unavailable')).toBeTruthy();
    const firstKey = mocks.createCalendar.mock.calls[0][1];
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    fireEvent.click(screen.getByRole('button', { name: 'New calendar' }));
    dialog = screen.getByRole('dialog', { name: 'Create a booking calendar' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create calendar' }));
    await waitFor(() => expect(mocks.createCalendar).toHaveBeenCalledTimes(2));

    expect(mocks.createCalendar.mock.calls[1][1]).not.toBe(firstKey);
  });

  it('shows linked Google calendars as needing attention while the scheduling worker is offline', async () => {
    vi.mocked(crmApi.integrations.list).mockResolvedValueOnce([{
      provider: 'google',
      name: 'Google Calendar',
      implementation: 'live',
      platform_configured: true,
      connection_status: 'connected',
      scopes: [],
      capabilities: { event_write: true, scheduling_worker: false },
    }]);
    mocks.useCRM.mockReturnValue({
      calendars: [{
        id: 'calendar-1',
        name: 'Discovery call',
        slug: 'discovery',
        timezone: 'America/Denver',
        duration_minutes: 30,
        availability: {},
        provider: 'google',
        provider_calendar_id: 'primary',
        provider_calendar_name: 'Owner calendar',
        provider_status: 'ready',
      }],
      appointments: [],
      contacts: [],
      createCalendar: mocks.createCalendar,
      refreshAlpha: vi.fn(),
      workspace: { id: 'workspace-1', organization_id: 'org-1', name: 'Northstar', slug: 'northstar', timezone: 'America/Denver' },
      mode: 'authenticated',
    });

    render(<MemoryRouter><CalendarPage /></MemoryRouter>);

    expect(await screen.findByText('Google needs attention')).toBeTruthy();
    expect(screen.queryByText('Google sync active')).toBeNull();
  });

  it('treats legacy timezone-less API appointment values as UTC', async () => {
    mocks.useCRM.mockReturnValue({
      calendars: [],
      appointments: [{
        id: 'appointment-legacy-utc',
        calendar_id: 'calendar-1',
        contact_name: 'Calendar QA',
        start_at: '2099-07-29T15:00:00',
        end_at: '2099-07-29T15:30:00',
        timezone: 'America/Denver',
        status: 'confirmed',
        provider: 'crm',
        provider_sync_status: 'not_applicable',
      }],
      contacts: [],
      createCalendar: mocks.createCalendar,
      refreshAlpha: vi.fn(),
      workspace: { id: 'workspace-1', organization_id: 'org-1', name: 'Northstar', slug: 'northstar', timezone: 'America/Denver' },
      mode: 'authenticated',
    });

    render(<MemoryRouter><CalendarPage /></MemoryRouter>);

    expect(await screen.findByText(/9:00 AM MDT/)).toBeTruthy();
  });
});

describe('public Google booking flow', () => {
  const slot = { start_at: '2030-01-15T17:00:00.000Z', end_at: '2030-01-15T17:30:00.000Z' };

  function renderBooking() {
    return render(
      <MemoryRouter initialEntries={['/book/northstar/discovery']}>
        <Routes>
          <Route path="/book/:workspaceSlug/:calendarSlug" element={<PublicBookingPage />} />
        </Routes>
      </MemoryRouter>,
    );
  }

  beforeEach(() => {
    vi.spyOn(crmApi.calendars, 'publicGet').mockResolvedValue({
      name: 'Discovery call',
      slug: 'discovery',
      timezone: 'America/Denver',
      duration_minutes: 30,
      provider: 'google',
      provider_status: 'ready',
      workspace_name: 'Northstar',
    });
    vi.spyOn(crmApi.calendars, 'slots').mockResolvedValue([slot]);
    vi.spyOn(crmApi.calendars, 'book').mockResolvedValue({
      appointment_id: 'appointment-1',
      contact_id: 'contact-1',
      start_at: slot.start_at,
      end_at: slot.end_at,
      status: 'confirmed',
      provider: 'google',
      provider_sync_status: 'synced',
      provider_event_url: 'https://calendar.google.com/calendar/event?eid=test',
    });
    vi.spyOn(crmApi.calendars, 'bookingStatus').mockResolvedValue({
      appointment_id: 'appointment-1',
      contact_id: 'contact-1',
      start_at: slot.start_at,
      end_at: slot.end_at,
      status: 'confirmed',
      provider: 'google',
      provider_sync_status: 'synced',
      provider_event_url: 'https://calendar.google.com/calendar/event?eid=test',
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('shows the calendar timezone and confirms that the Google invitation was sent', async () => {
    renderBooking();

    expect(await screen.findByText('Google Calendar connected')).toBeTruthy();
    expect(screen.getByText('Times shown in America/Denver.')).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: /10:00 AM MST/ }));
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Maya' } });
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Chen' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'maya@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirm appointment/ }));

    expect(await screen.findByText(/Google Calendar invitation was created and sent/)).toBeTruthy();
    expect(crmApi.calendars.book).toHaveBeenCalledWith('northstar', 'discovery', expect.objectContaining({
      first_name: 'Maya',
      last_name: 'Chen',
      email: 'maya@example.com',
      start_at: slot.start_at,
    }), expect.any(String));
  });

  it('reuses one booking key after an ambiguous response and bounds the email field', async () => {
    vi.mocked(crmApi.calendars.book)
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce({
        appointment_id: 'appointment-1',
        contact_id: 'contact-1',
        start_at: slot.start_at,
        end_at: slot.end_at,
        status: 'confirmed',
        provider: 'google',
        provider_sync_status: 'synced',
      });
    renderBooking();

    fireEvent.click(await screen.findByRole('button', { name: /10:00 AM MST/ }));
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Maya' } });
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Chen' } });
    const email = screen.getByLabelText('Email');
    expect(email).toHaveProperty('maxLength', 320);
    fireEvent.change(email, { target: { value: 'maya@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirm appointment/ }));
    expect(await screen.findByText('Failed to fetch')).toBeTruthy();
    const firstKey = vi.mocked(crmApi.calendars.book).mock.calls[0][3];

    fireEvent.click(screen.getByRole('button', { name: /Confirm appointment/ }));
    expect(await screen.findByRole('heading', { name: 'You’re booked.' })).toBeTruthy();

    expect(vi.mocked(crmApi.calendars.book).mock.calls[1][3]).toBe(firstKey);
  });

  it('rotates the booking key after an edit even when the final values match', async () => {
    vi.mocked(crmApi.calendars.book)
      .mockRejectedValueOnce(new CRMApiError('Scheduling temporarily unavailable', 503))
      .mockResolvedValueOnce({
        appointment_id: 'appointment-1',
        contact_id: 'contact-1',
        start_at: slot.start_at,
        end_at: slot.end_at,
        status: 'confirmed',
        provider: 'google',
        provider_sync_status: 'synced',
      });
    renderBooking();

    fireEvent.click(await screen.findByRole('button', { name: /10:00 AM MST/ }));
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Maya' } });
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Chen' } });
    const email = screen.getByLabelText('Email');
    fireEvent.change(email, { target: { value: 'maya@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirm appointment/ }));
    expect(await screen.findByText('Scheduling temporarily unavailable')).toBeTruthy();
    const firstKey = vi.mocked(crmApi.calendars.book).mock.calls[0][3];

    fireEvent.change(email, { target: { value: 'edited@example.com' } });
    fireEvent.change(email, { target: { value: 'maya@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirm appointment/ }));
    await waitFor(() => expect(crmApi.calendars.book).toHaveBeenCalledTimes(2));

    expect(vi.mocked(crmApi.calendars.book).mock.calls[1][3]).not.toBe(firstKey);
  });

  it('prevents duplicate submits before React can disable the booking form', async () => {
    let resolveBooking: ((booking: Awaited<ReturnType<typeof crmApi.calendars.book>>) => void) | undefined;
    const pendingBooking = new Promise<Awaited<ReturnType<typeof crmApi.calendars.book>>>((resolve) => {
      resolveBooking = resolve;
    });
    vi.mocked(crmApi.calendars.book).mockReturnValueOnce(pendingBooking);
    renderBooking();

    fireEvent.click(await screen.findByRole('button', { name: /10:00 AM MST/ }));
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Maya' } });
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Chen' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'maya@example.com' } });
    const form = screen.getByLabelText('Email').closest('form');
    expect(form).toBeTruthy();
    fireEvent.submit(form!);
    fireEvent.submit(form!);

    expect(crmApi.calendars.book).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolveBooking?.({
        appointment_id: 'appointment-1',
        contact_id: 'contact-1',
        start_at: slot.start_at,
        end_at: slot.end_at,
        status: 'confirmed',
        provider: 'google',
        provider_sync_status: 'synced',
      });
      await pendingBooking;
    });
  });

  it('shows confirming for a pending write, polls with the same key, then confirms truthfully', async () => {
    let resolveStatus: ((booking: Awaited<ReturnType<typeof crmApi.calendars.bookingStatus>>) => void) | undefined;
    const pendingStatus = new Promise<Awaited<ReturnType<typeof crmApi.calendars.bookingStatus>>>((resolve) => {
      resolveStatus = resolve;
    });
    vi.mocked(crmApi.calendars.book).mockResolvedValueOnce({
      appointment_id: 'appointment-1',
      contact_id: 'contact-1',
      start_at: slot.start_at,
      end_at: slot.end_at,
      status: 'confirmed',
      provider: 'google',
      provider_sync_status: 'pending',
      provider_event_url: null,
    });
    vi.mocked(crmApi.calendars.bookingStatus).mockReturnValueOnce(pendingStatus);
    renderBooking();

    fireEvent.click(await screen.findByRole('button', { name: /10:00 AM MST/ }));
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Maya' } });
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Chen' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'maya@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirm appointment/ }));

    expect(await screen.findByRole('heading', { name: 'Confirming your appointment…' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'You’re booked.' })).toBeNull();
    await waitFor(() => expect(crmApi.calendars.bookingStatus).toHaveBeenCalledTimes(1));
    const bookingKey = vi.mocked(crmApi.calendars.book).mock.calls[0][3];
    expect(bookingKey).toEqual(expect.any(String));
    expect(crmApi.calendars.bookingStatus).toHaveBeenCalledWith(
      'northstar', 'discovery', 'appointment-1', bookingKey,
    );

    await act(async () => {
      resolveStatus?.({
        appointment_id: 'appointment-1',
        contact_id: 'contact-1',
        start_at: slot.start_at,
        end_at: slot.end_at,
        status: 'confirmed',
        provider: 'google',
        provider_sync_status: 'synced',
        provider_event_url: 'https://calendar.google.com/calendar/event?eid=test',
      });
      await pendingStatus;
    });
    expect(await screen.findByRole('heading', { name: 'You’re booked.' })).toBeTruthy();
    expect(screen.getByText(/Google Calendar invitation was created and sent/)).toBeTruthy();
  });

  it.each([
    ['conflict', 'This time could not be confirmed.', /appointment and invitation were not confirmed/],
    ['action_needed', 'Your request needs calendar attention.', /Google Calendar invitation could not be created/],
  ] as const)('shows the truthful %s terminal state instead of a booked claim', async (providerSyncStatus, title, copy) => {
    vi.mocked(crmApi.calendars.book).mockResolvedValueOnce({
      appointment_id: 'appointment-1',
      contact_id: 'contact-1',
      start_at: slot.start_at,
      end_at: slot.end_at,
      status: providerSyncStatus === 'conflict' ? 'cancelled' : 'confirmed',
      provider: 'google',
      provider_sync_status: 'pending',
      provider_event_url: null,
    });
    vi.mocked(crmApi.calendars.bookingStatus).mockResolvedValueOnce({
      appointment_id: 'appointment-1',
      contact_id: 'contact-1',
      start_at: slot.start_at,
      end_at: slot.end_at,
      status: providerSyncStatus === 'conflict' ? 'cancelled' : 'confirmed',
      provider: 'google',
      provider_sync_status: providerSyncStatus,
      provider_event_url: null,
    });
    renderBooking();

    fireEvent.click(await screen.findByRole('button', { name: /10:00 AM MST/ }));
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Maya' } });
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Chen' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'maya@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirm appointment/ }));

    expect(await screen.findByRole('heading', { name: title })).toBeTruthy();
    expect(screen.getByText(copy)).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'You’re booked.' })).toBeNull();
  });

  it('clears a stale selection and refreshes slots after a booking conflict', async () => {
    vi.mocked(crmApi.calendars.book).mockRejectedValueOnce(new CRMApiError('Booking conflict', 409));
    vi.mocked(crmApi.calendars.slots).mockResolvedValueOnce([slot]).mockResolvedValueOnce([]);
    renderBooking();

    fireEvent.click(await screen.findByRole('button', { name: /10:00 AM MST/ }));
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Maya' } });
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Chen' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'maya@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirm appointment/ }));

    expect(await screen.findByText(/Availability has been refreshed/)).toBeTruthy();
    await waitFor(() => expect(crmApi.calendars.slots).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('button', { name: /10:00 AM MST/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Choose a time' })).toHaveProperty('disabled', true);
  });

  it('does not leave a previous calendar visible after the route changes and reload fails', async () => {
    vi.mocked(crmApi.calendars.publicGet).mockImplementation(async (_workspaceSlug, slug) => {
      if (slug === 'missing') throw new CRMApiError('Calendar not found', 404);
      return {
        name: 'Discovery call',
        slug: 'discovery',
        timezone: 'America/Denver',
        duration_minutes: 30,
        provider: 'google',
        provider_status: 'ready',
        workspace_name: 'Northstar',
      };
    });
    render(<MemoryRouter initialEntries={['/book/northstar/discovery']}><BookingRouteSwitchHarness /></MemoryRouter>);

    expect(await screen.findByRole('heading', { name: 'Discovery call' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open missing calendar' }));

    expect(await screen.findByRole('heading', { name: 'Booking page unavailable' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Discovery call' })).toBeNull();
  });

  it('ignores a late booking response after navigation to another calendar', async () => {
    let resolveBooking: ((booking: Awaited<ReturnType<typeof crmApi.calendars.book>>) => void) | undefined;
    const pendingBooking = new Promise<Awaited<ReturnType<typeof crmApi.calendars.book>>>((resolve) => {
      resolveBooking = resolve;
    });
    vi.mocked(crmApi.calendars.book).mockReturnValueOnce(pendingBooking);
    vi.mocked(crmApi.calendars.publicGet).mockImplementation(async (_workspaceSlug, slug) => ({
      name: slug === 'second' ? 'Second consultation' : 'Discovery call',
      slug,
      timezone: 'America/Denver',
      duration_minutes: 30,
      provider: 'google',
      provider_status: 'ready',
      workspace_name: 'Northstar',
    }));
    render(<MemoryRouter initialEntries={['/book/northstar/discovery']}><BookingRouteSwitchHarness /></MemoryRouter>);

    fireEvent.click(await screen.findByRole('button', { name: /10:00 AM MST/ }));
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Maya' } });
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Chen' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'maya@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirm appointment/ }));
    await waitFor(() => expect(crmApi.calendars.book).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: 'Open second calendar' }));
    expect(await screen.findByRole('heading', { name: 'Second consultation' })).toBeTruthy();
    await act(async () => {
      resolveBooking?.({
        appointment_id: 'appointment-old',
        contact_id: 'contact-old',
        start_at: slot.start_at,
        end_at: slot.end_at,
        status: 'confirmed',
        provider: 'google',
        provider_sync_status: 'synced',
      });
      await pendingBooking;
    });

    expect(screen.getByRole('heading', { name: 'Second consultation' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: /You.re booked/i })).toBeNull();
    expect(screen.queryByText(/invitation was created and sent/i)).toBeNull();
  });

  it('shows an honest unavailable state when Google free-busy cannot be verified', async () => {
    vi.mocked(crmApi.calendars.slots).mockRejectedValue(
      new CRMApiError('Google Calendar availability could not be verified', 503),
    );
    renderBooking();

    expect(await screen.findByText('Scheduling temporarily unavailable')).toBeTruthy();
    expect(screen.queryByText('Google Calendar connected')).toBeNull();
  });

  it('shows a provider outage when a conflict refresh cannot verify Google availability', async () => {
    vi.mocked(crmApi.calendars.book).mockRejectedValueOnce(new CRMApiError('Booking conflict', 409));
    vi.mocked(crmApi.calendars.slots)
      .mockResolvedValueOnce([slot])
      .mockRejectedValueOnce(new CRMApiError('Google Calendar availability could not be verified', 503));
    renderBooking();

    fireEvent.click(await screen.findByRole('button', { name: /10:00 AM MST/ }));
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Maya' } });
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Chen' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'maya@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirm appointment/ }));

    expect(await screen.findByText('Scheduling temporarily unavailable')).toBeTruthy();
    expect(screen.getByText(/Google availability is temporarily unavailable/)).toBeTruthy();
    expect(screen.queryByText('Google Calendar connected')).toBeNull();
    expect(screen.queryByText(/send a Google Calendar invitation/i)).toBeNull();
    expect(screen.getByRole('button', { name: 'Choose a time' })).toHaveProperty('disabled', true);
  });
});
