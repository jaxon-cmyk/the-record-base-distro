// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crmApi, hasCRMAuthSession } from './api';
import { isAllowedStripeHostedUrl } from '../pages/BillingPages';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('CRM alpha API adapters', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    document.cookie = 'crm_csrf=; Max-Age=0; Path=/';
    vi.unstubAllGlobals();
  });

  it('detects a CRM session without probing auth/me for anonymous visitors', () => {
    expect(hasCRMAuthSession()).toBe(false);
    document.cookie = 'crm_csrf=session-csrf-token; Path=/';
    expect(hasCRMAuthSession()).toBe(true);
  });

  it('submits the public consent map with an idempotency key', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValue(jsonResponse({
      submission_id: 'submission-1',
      contact_id: 'contact-1',
      contact_created: true,
      opportunity_id: null,
    }, 201));

    await crmApi.leadForms.submit('northstar', 'consultation', {
      first_name: 'Maya',
      last_name: 'Chen',
      email: 'maya@example.com',
      consents: { email: true, sms: false },
    });

    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(String(init?.body))).toMatchObject({
      consents: { email: true, sms: false },
    });
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      '/public/forms/northstar/consultation/submissions',
    );
    expect(new Headers(init?.headers).get('Idempotency-Key')).toBeTruthy();
  });

  it('unwraps cursor pages and orders messages oldest first', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ items: [{ id: 'conversation-1', contact_id: 'contact-1', channel: 'email', status: 'open', version: 1 }], next_cursor: null }))
      .mockResolvedValueOnce(jsonResponse({
        items: [
          { id: 'new', conversation_id: 'conversation-1', direction: 'outbound', channel: 'email', body: 'Second', status: 'sandbox_sent', created_at: '2026-07-27T12:01:00Z' },
          { id: 'old', conversation_id: 'conversation-1', direction: 'inbound', channel: 'email', body: 'First', status: 'received', created_at: '2026-07-27T12:00:00Z' },
        ],
        next_cursor: null,
      }));

    const conversations = await crmApi.conversations.list('workspace-1');
    const messages = await crmApi.conversations.messages('workspace-1', 'conversation-1');

    expect(conversations).toHaveLength(1);
    expect(messages.map((message) => message.id)).toEqual(['old', 'new']);
    expect(messages[1].sandbox).toBe(true);
  });

  it('normalizes the public availability envelope into selectable slots', async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({
      date: '2026-07-28',
      timezone: 'America/Denver',
      slots: ['2026-07-28T15:00:00Z', '2026-07-28T15:30:00Z'],
    }));

    const slots = await crmApi.calendars.slots('northstar', 'discovery', '2026-07-28');
    expect(String(vi.mocked(fetch).mock.calls[0][0])).toContain(
      '/public/booking/northstar/discovery/slots',
    );
    expect(slots).toEqual([
      { start_at: '2026-07-28T15:00:00Z' },
      { start_at: '2026-07-28T15:30:00Z' },
    ]);
  });

  it('reuses the booking idempotency key as the private status polling header', async () => {
    const fetchMock = vi.mocked(fetch);
    const response = {
      appointment_id: '019f0000-0000-7000-8000-000000000001',
      contact_id: 'contact-1',
      start_at: '2030-01-15T17:00:00Z',
      end_at: '2030-01-15T17:30:00Z',
      status: 'confirmed',
      provider: 'google',
      provider_sync_status: 'pending',
      provider_event_url: null,
    };
    fetchMock
      .mockResolvedValueOnce(jsonResponse(response, 201))
      .mockResolvedValueOnce(jsonResponse({ ...response, provider_sync_status: 'synced' }));
    const bookingKey = 'browser-owned-booking-key';

    await crmApi.calendars.book('northstar', 'discovery', {
      start_at: response.start_at,
      first_name: 'Maya',
      last_name: 'Chen',
      email: 'maya@example.com',
    }, bookingKey);
    await crmApi.calendars.bookingStatus(
      'northstar', 'discovery', response.appointment_id, bookingKey,
    );

    expect(new Headers(fetchMock.mock.calls[0][1]?.headers).get('Idempotency-Key')).toBe(bookingKey);
    expect(new Headers(fetchMock.mock.calls[1][1]?.headers).get('Idempotency-Key')).toBe(bookingKey);
    expect(String(fetchMock.mock.calls[1][0])).toContain(
      `/public/booking/northstar/discovery/bookings/${response.appointment_id}`,
    );
    expect(fetchMock.mock.calls[1][1]?.method).toBeUndefined();
  });

  it('uses a caller-owned idempotency key for calendar creation retries', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValue(jsonResponse({
      id: 'calendar-1',
      name: 'Discovery call',
      slug: 'discovery-call',
      timezone: 'America/Denver',
      duration_minutes: 30,
      availability: {},
      provider: 'crm',
      provider_calendar_id: null,
    }, 201));
    const payload = {
      name: 'Discovery call',
      slug: 'discovery-call',
      timezone: 'America/Denver',
      duration_minutes: 30,
      availability: {},
      provider: 'crm',
      provider_calendar_id: null,
    } as const;
    const submissionKey = 'calendar-create-logical-submission';

    await crmApi.calendars.create('workspace-1', payload, submissionKey);
    await crmApi.calendars.create('workspace-1', payload, submissionKey);

    expect(new Headers(fetchMock.mock.calls[0][1]?.headers).get('Idempotency-Key')).toBe(submissionKey);
    expect(new Headers(fetchMock.mock.calls[1][1]?.headers).get('Idempotency-Key')).toBe(submissionKey);
  });

  it('creates a hosted Stripe Checkout session through the organization API', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValue(jsonResponse({
      session_id: 'cs_test_123',
      url: 'https://checkout.stripe.com/c/pay/cs_test_123',
      expires_at: '2026-07-27T13:00:00Z',
    }, 201));

    await crmApi.billing.createCheckoutSession('org-1', {
      plan_code: 'pro',
      billing_interval: 'annual',
    });

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/organizations/org-1/billing/checkout');
    expect(JSON.parse(String(init?.body))).toEqual({ plan_code: 'pro', billing_interval: 'annual' });
    expect(new Headers(init?.headers).get('Idempotency-Key')).toBeTruthy();
    expect(String(init?.body)).not.toMatch(/sk_|rk_|price_/);
  });

  it('opens Customer Portal through an idempotent server session and keeps owner reporting read-only', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ session_id: 'bps_123', url: 'https://billing.stripe.com/p/session/test' }, 201))
      .mockResolvedValueOnce(jsonResponse({ organizations_total: 0, subscriptions_total: 0, active_subscriptions: 0, trialing_subscriptions: 0, past_due_subscriptions: 0, canceled_subscriptions: 0, monthly_recurring_revenue_cents: 0, annualized_recurring_revenue_cents: 0, invoice_revenue_cents: 0, outstanding_cents: 0, currency: 'usd' }));

    await crmApi.billing.createPortalSession('org-1');
    await crmApi.platformBilling.overview();

    expect(String(fetchMock.mock.calls[0][0])).toContain('/organizations/org-1/billing/portal');
    expect(new Headers(fetchMock.mock.calls[0][1]?.headers).get('Idempotency-Key')).toBeTruthy();
    expect(fetchMock.mock.calls[1][1]?.method).toBeUndefined();
    expect(String(fetchMock.mock.calls[1][0])).toContain('/admin/billing/overview');
  });

  it('accepts only HTTPS Stripe-hosted redirect URLs', () => {
    expect(isAllowedStripeHostedUrl('https://checkout.stripe.com/c/pay/test')).toBe(true);
    expect(isAllowedStripeHostedUrl('https://billing.stripe.com/p/session/test')).toBe(true);
    expect(isAllowedStripeHostedUrl('javascript:alert(1)')).toBe(false);
    expect(isAllowedStripeHostedUrl('https://stripe.example.com/checkout')).toBe(false);
    expect(isAllowedStripeHostedUrl('http://checkout.stripe.com/test')).toBe(false);
  });

  it('links only an existing approved Enterprise subscription with the required confirmation', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValue(jsonResponse({ id: 'local-sub-1', organization_id: 'org-1', organization_name: 'Atlas', plan_code: 'enterprise', status: 'active' }, 201));

    await crmApi.platformBilling.linkEnterpriseSubscription('org-1', 'sub_enterprise_123');

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/admin/billing/subscriptions/enterprise');
    expect(JSON.parse(String(init?.body))).toEqual({
      organization_id: 'org-1',
      stripe_subscription_id: 'sub_enterprise_123',
      confirmation: 'LINK_APPROVED_ENTERPRISE_SUBSCRIPTION',
    });
    expect(new Headers(init?.headers).get('Idempotency-Key')).toBeTruthy();
    expect(String(init?.body)).not.toMatch(/price|amount|currency|api.key/i);
  });

  it('loads integration truth from the workspace API without sending provider secrets', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValue(jsonResponse([{
      provider: 'twilio',
      name: 'Twilio',
      implementation: 'foundation',
      platform_configured: true,
      connection_status: 'connected',
      external_account_hint: 'AC12••••CDEF',
      scopes: ['sms'],
      capabilities: { messaging: 'active' },
    }]));

    const result = await crmApi.integrations.list('workspace-1');

    expect(result[0].connection_status).toBe('connected');
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/workspaces/workspace-1/integrations');
    expect(init?.method).toBeUndefined();
    expect(JSON.stringify(fetchMock.mock.calls[0])).not.toMatch(/auth.token|client.secret|api.key/i);
  });

  it('uses the server-only Google OAuth, health test, and idempotent disconnect contracts', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ authorization_url: 'https://accounts.google.com/o/oauth2/v2/auth?client_id=test', expires_at: '2026-07-28T19:00:00Z' }))
      .mockResolvedValueOnce(jsonResponse({ provider: 'google', connected: true, account_hint: 'owne••••.com', calendars: [], checked_at: '2026-07-28T18:00:00Z' }))
      .mockResolvedValueOnce(jsonResponse({ provider: 'google', connection_status: 'disconnected', revoked: true, local_access_disabled: true, cleanup_pending: false }));

    await crmApi.integrations.authorizeGoogle('workspace-1');
    await crmApi.integrations.testGoogle('workspace-1');
    await crmApi.integrations.disconnectGoogle('workspace-1');

    expect(String(fetchMock.mock.calls[0][0])).toContain('/workspaces/workspace-1/integrations/google/authorize');
    expect(fetchMock.mock.calls[0][1]?.method).toBe('POST');
    expect(String(fetchMock.mock.calls[1][0])).toContain('/workspaces/workspace-1/integrations/google/test');
    expect(fetchMock.mock.calls[1][1]?.method).toBe('POST');
    expect(String(fetchMock.mock.calls[2][0])).toContain('/workspaces/workspace-1/integrations/google');
    expect(fetchMock.mock.calls[2][1]?.method).toBe('DELETE');
    expect(new Headers(fetchMock.mock.calls[2][1]?.headers).get('Idempotency-Key')).toBeTruthy();
    expect(JSON.stringify(fetchMock.mock.calls)).not.toMatch(/client.secret|refresh.token|access.token/i);
  });

  it('uses the workspace credential-vault contract for supported BYO providers', async () => {
    const fetchMock = vi.mocked(fetch);
    const configuration = {
      provider: 'resend', name: 'Resend', configured: true, connection_status: 'connected',
      account_hint: 'crm@example.com', configured_fields: ['api_key', 'from_address'],
      verification_mode: 'controlled_send', requires_test_recipient: true, fields: [],
      last_health_at: '2026-07-28T20:00:00Z', last_error_code: null,
    };
    fetchMock
      .mockResolvedValueOnce(jsonResponse(configuration))
      .mockResolvedValueOnce(jsonResponse(configuration))
      .mockResolvedValueOnce(jsonResponse(configuration))
      .mockResolvedValueOnce(jsonResponse({ ...configuration, configured: false, connection_status: 'disconnected' }));

    await crmApi.integrations.credentials('workspace-1', 'resend');
    await crmApi.integrations.saveCredentials('workspace-1', 'resend', {
      provider: 'resend', api_key: 're_private', from_address: 'CRM <crm@example.com>', test_recipient: 'test-recipient@example.com',
    });
    await crmApi.integrations.testCredentials('workspace-1', 'resend', 'test-recipient@example.com');
    await crmApi.integrations.deleteCredentials('workspace-1', 'resend');

    expect(String(fetchMock.mock.calls[0][0])).toContain('/workspaces/workspace-1/integrations/resend/credentials');
    expect(fetchMock.mock.calls[0][1]?.method).toBeUndefined();
    expect(fetchMock.mock.calls[1][1]?.method).toBe('PUT');
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual({
      provider: 'resend', api_key: 're_private', from_address: 'CRM <crm@example.com>', test_recipient: 'test-recipient@example.com',
    });
    expect(new Headers(fetchMock.mock.calls[1][1]?.headers).get('Idempotency-Key')).toBeTruthy();
    expect(String(fetchMock.mock.calls[2][0])).toContain('/credentials/test');
    expect(JSON.parse(String(fetchMock.mock.calls[2][1]?.body))).toEqual({ test_recipient: 'test-recipient@example.com' });
    expect(new Headers(fetchMock.mock.calls[2][1]?.headers).get('Idempotency-Key')).toBeTruthy();
    expect(fetchMock.mock.calls[3][1]?.method).toBe('DELETE');
    expect(new Headers(fetchMock.mock.calls[3][1]?.headers).get('Idempotency-Key')).toBeTruthy();
  });

  it('runs the Gemini sales agent through an idempotent CRM endpoint without a browser key', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValue(jsonResponse({
      id: 'ai-run-1', workspace_id: 'workspace-1', contact_id: 'contact-1',
      provider: 'gemini', model: 'gemini-3.6-flash', mode: 'draft', task: 'draft',
      channel: 'email', goal: 'Qualify this lead', status: 'completed',
      output: { summary: 'Grounded result', lead_score: 70, qualification_state: 'nurture', next_best_action: 'Ask one question', draft_message: 'Hello', qualification_questions: [], evidence: [], risk_flags: [], requires_human_approval: true },
      input_tokens: 100, output_tokens: 30, total_tokens: 130,
      created_at: '2026-07-27T12:00:00Z', completed_at: '2026-07-27T12:00:01Z',
    }));

    await crmApi.ai.runSalesAgent('workspace-1', {
      contact_id: 'contact-1', task: 'draft', channel: 'email', goal: 'Qualify this lead',
    });

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/workspaces/workspace-1/ai/sales-agent');
    expect(init?.method).toBe('POST');
    expect(new Headers(init?.headers).get('Idempotency-Key')).toBeTruthy();
    expect(String(init?.body)).not.toMatch(/api.key|gemini.api.key|x-goog/i);
  });

  it('preserves the first-login setup code and confirms the permanent password', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock
      .mockResolvedValueOnce(jsonResponse({
        detail: 'Choose a new password to finish setting up this account.',
        code: 'initial_password_setup_required',
      }, 428))
      .mockResolvedValueOnce(jsonResponse({ message: 'Password created. Signing you in now.' }));

    await expect(
      crmApi.auth.login('first-owner@example.com', 'one-time-credential'),
    ).rejects.toMatchObject({
      status: 428,
      code: 'initial_password_setup_required',
    });

    await crmApi.auth.confirmInitialPasswordSetup(
      'one-time-credential',
      'permanent-owner-password-4821',
    );

    const [url, init] = fetchMock.mock.calls[1];
    expect(String(url)).toContain('/auth/initial-password-setup/confirm');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({
      token: 'one-time-credential',
      password: 'permanent-owner-password-4821',
    });
  });

  it('propagates a setup-required refresh response instead of retrying protected APIs', async () => {
    document.cookie = 'crm_csrf=session-csrf-token; Path=/';
    expect(hasCRMAuthSession()).toBe(true);
    const fetchMock = vi.mocked(fetch);
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ detail: 'Authentication required' }, 401))
      .mockResolvedValueOnce(jsonResponse({
        detail: 'Choose a new password to finish setting up this account.',
        code: 'initial_password_setup_required',
      }, 428));

    await expect(crmApi.auth.me()).rejects.toMatchObject({
      status: 428,
      code: 'initial_password_setup_required',
    });

    expect(String(fetchMock.mock.calls[0][0])).toContain('/auth/me');
    expect(String(fetchMock.mock.calls[1][0])).toContain('/auth/refresh');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
