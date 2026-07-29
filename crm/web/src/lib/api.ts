import type {
  ApiErrorShape,
  Appointment,
  AuthPayload,
  BillingInvoice,
  BillingInterval,
  BillingPlanCode,
  BillingSummary,
  BillingSubscription,
  BillingUsageSummary,
  BookingSlot,
  Calendar,
  BookingResponse,
  Contact,
  ConsentRecord,
  ConsentChannel,
  Conversation,
  ConversationMessage,
  Invitation,
  BYOIntegrationProvider,
  IntegrationCredentialConfiguration,
  IntegrationCredentialInput,
  IntegrationStatus,
  GoogleAuthorizationSession,
  GoogleCalendarConnectionTest,
  GoogleDisconnectResult,
  AIAgentRun,
  AIPolicy,
  AIUsageBudget,
  LeadForm,
  LeadSubmission,
  MePayload,
  MessageResponse,
  Opportunity,
  Paginated,
  Pipeline,
  PlatformBillingMetrics,
  PlatformBillingTransaction,
  PlatformCustomer,
  PlatformUser,
  PublicBookingCalendar,
  PublicLeadForm,
  Task,
  Workflow,
  WorkflowRun,
  WorkflowSimulation,
  Workspace,
  HostedBillingSession,
} from './types';

const API_BASE = (import.meta.env.VITE_CRM_API_BASE || '/api/crm/v1').replace(/\/$/, '');

type ApiOpportunity = Omit<Opportunity, 'title'> & { name: string };

function normalizeOpportunity(item: ApiOpportunity): Opportunity {
  return { ...item, title: item.name };
}

function csrfToken() {
  const cookie = document.cookie
    .split('; ')
    .find((entry) => entry.startsWith('crm_csrf='));
  return cookie ? decodeURIComponent(cookie.split('=').slice(1).join('=')) : '';
}

export function hasCRMAuthSession() {
  return Boolean(csrfToken());
}

function errorMessage(body: ApiErrorShape | null, status: number) {
  if (typeof body?.detail === 'string') return body.detail;
  if (Array.isArray(body?.detail)) return body.detail.map((item) => item.msg).filter(Boolean).join(', ');
  return body?.message || `Request failed (${status})`;
}

let refreshPromise: Promise<boolean> | null = null;

async function refreshAccessToken(): Promise<boolean> {
  const initialCsrf = csrfToken();
  if (!initialCsrf) return false;
  const refresh = async () => {
    const currentCsrf = csrfToken();
    if (!currentCsrf) return false;
    // Another tab may have rotated the cookies while this tab waited for the
    // cross-document lock. In that case, retry the original request directly.
    if (currentCsrf !== initialCsrf) return true;
    try {
      const response = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-CSRF-Token': currentCsrf },
      });
      if (response.status === 428) {
        const body = await response.json().catch(() => null) as ApiErrorShape | null;
        throw new CRMApiError(
          errorMessage(body, response.status),
          response.status,
          body?.code,
        );
      }
      return response.ok;
    } catch (error) {
      if (error instanceof CRMApiError) throw error;
      return false;
    }
  };
  return navigator.locks
    ? navigator.locks.request('crm-session-refresh', refresh)
    : refresh();
}

export class CRMApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'CRMApiError';
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, init: RequestInit = {}, retried = false): Promise<T> {
  const method = (init.method || 'GET').toUpperCase();
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const csrf = csrfToken();
    if (csrf) headers.set('X-CSRF-Token', csrf);
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    credentials: 'include',
  });

  const refreshEligible = !['/auth/login', '/auth/signup', '/auth/refresh', '/auth/logout'].includes(path);
  if (response.status === 401 && refreshEligible && !retried) {
    refreshPromise ??= refreshAccessToken().finally(() => {
      refreshPromise = null;
    });
    if (await refreshPromise) return request<T>(path, init, true);
  }

  if (response.status === 204) return undefined as T;
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new CRMApiError(errorMessage(body, response.status), response.status, body?.code);
  return body as T;
}

function json(method: string, body?: unknown, idempotent: boolean | string = false): RequestInit {
  const headers: Record<string, string> = {};
  if (idempotent) headers['Idempotency-Key'] = typeof idempotent === 'string' ? idempotent : crypto.randomUUID();
  return {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  };
}

function list<T>(path: string) {
  return request<Paginated<T>>(path);
}

export const crmApi = {
  health: () => request<{ status: string }>('/health'),
  plans: () => request<unknown[]>('/plans'),
  auth: {
    signup: (payload: {
      email: string;
      password: string;
      full_name: string;
      organization_name: string;
      workspace_name: string;
      plan_code?: string;
    }) => request<AuthPayload>('/auth/signup', json('POST', payload, true)),
    login: (email: string, password: string) =>
      request<AuthPayload>('/auth/login', json('POST', { email, password })),
    me: () => request<MePayload>('/auth/me'),
    refresh: () => request<{ access_expires_at: string }>('/auth/refresh', json('POST')),
    logout: () => request<void>('/auth/logout', json('POST')),
    requestEmailVerification: (email?: string) =>
      request<MessageResponse>('/auth/email-verification/request', json('POST', email ? { email } : {})),
    confirmEmailVerification: (token: string) =>
      request<MessageResponse>('/auth/email-verification/confirm', json('POST', { token })),
    requestPasswordReset: (email: string) =>
      request<MessageResponse>('/auth/password-reset/request', json('POST', { email })),
    confirmPasswordReset: (token: string, password: string) =>
      request<MessageResponse>('/auth/password-reset/confirm', json('POST', { token, password })),
    confirmInitialPasswordSetup: (token: string, password: string) =>
      request<MessageResponse>('/auth/initial-password-setup/confirm', json('POST', { token, password })),
    acceptInvitation: (payload: { token: string; full_name?: string; password?: string }) =>
      request<MessageResponse>('/invitations/accept', json('POST', payload, true)),
  },
  organizations: {
    list: () => request<unknown[]>('/organizations'),
    createWorkspace: (organizationId: string, payload: { name: string; slug?: string; timezone?: string }) =>
      request<Workspace>(`/organizations/${organizationId}/workspaces`, json('POST', payload, true)),
    invitations: (organizationId: string) =>
      request<Invitation[]>(`/organizations/${organizationId}/invitations`),
    invite: (
      organizationId: string,
      payload: { email: string; role: string; workspace_ids: string[]; permissions?: string[] },
    ) => request<Invitation>(`/organizations/${organizationId}/invitations`, json('POST', payload, true)),
  },
  contacts: {
    list: (workspaceId: string, query = '') =>
      list<Contact>(`/workspaces/${workspaceId}/contacts${query ? `?q=${encodeURIComponent(query)}` : ''}`),
    create: (workspaceId: string, payload: Partial<Contact>) =>
      request<Contact>(`/workspaces/${workspaceId}/contacts`, json('POST', payload, true)),
    update: (workspaceId: string, contactId: string, payload: Partial<Contact> & { version: number }) =>
      request<Contact>(`/workspaces/${workspaceId}/contacts/${contactId}`, json('PATCH', payload)),
    remove: (workspaceId: string, contactId: string, version: number) =>
      request<void>(`/workspaces/${workspaceId}/contacts/${contactId}?version=${version}`, json('DELETE')),
  },
  pipelines: {
    list: (workspaceId: string) => request<Pipeline[]>(`/workspaces/${workspaceId}/pipelines`),
  },
  opportunities: {
    list: async (workspaceId: string) => {
      const result = await list<ApiOpportunity>(`/workspaces/${workspaceId}/opportunities`);
      return { ...result, items: result.items.map(normalizeOpportunity) };
    },
    create: async (workspaceId: string, payload: Partial<Opportunity>) => {
      const result = await request<ApiOpportunity>(
        `/workspaces/${workspaceId}/opportunities`,
        json('POST', {
          pipeline_id: payload.pipeline_id,
          stage_id: payload.stage_id,
          name: payload.title,
          contact_id: payload.contact_id,
          status: payload.status ?? 'open',
          value_cents: payload.value_cents ?? 0,
          expected_close_at: payload.expected_close_at,
        }, true),
      );
      return normalizeOpportunity(result);
    },
    move: (workspaceId: string, opportunityId: string, stageId: string, version: number) =>
      request<ApiOpportunity>(
        `/workspaces/${workspaceId}/opportunities/${opportunityId}/move`,
        json('POST', { stage_id: stageId, version }, true),
      ).then(normalizeOpportunity),
  },
  tasks: {
    list: (workspaceId: string) => list<Task>(`/workspaces/${workspaceId}/tasks`),
    create: (workspaceId: string, payload: Partial<Task>) =>
      request<Task>(`/workspaces/${workspaceId}/tasks`, json('POST', {
        title: payload.title,
        status: payload.status ?? 'open',
        priority: payload.priority ?? 'normal',
        due_at: payload.due_at,
      }, true)),
    setStatus: (workspaceId: string, taskId: string, status: string, version: number) =>
      request<Task>(
        `/workspaces/${workspaceId}/tasks/${taskId}/status`,
        json('POST', { status, version }, true),
      ),
  },
  consents: {
    list: (workspaceId: string, contactId: string) =>
      request<ConsentRecord[]>(`/workspaces/${workspaceId}/contacts/${contactId}/consents`),
    record: (
      workspaceId: string,
      contactId: string,
      payload: Pick<ConsentRecord, 'channel' | 'status' | 'source'> & Partial<ConsentRecord>,
    ) => request<ConsentRecord>(
      `/workspaces/${workspaceId}/contacts/${contactId}/consents`,
      json('POST', payload, true),
    ),
  },
  leadForms: {
    list: (workspaceId: string) => request<LeadForm[]>(`/workspaces/${workspaceId}/lead-forms`),
    create: (
      workspaceId: string,
      payload: Pick<LeadForm, 'name'> & Partial<LeadForm>,
    ) => request<LeadForm>(`/workspaces/${workspaceId}/lead-forms`, json('POST', payload, true)),
    publish: (workspaceId: string, formId: string) =>
      request<LeadForm>(`/workspaces/${workspaceId}/lead-forms/${formId}/publish`, json('POST', {}, true)),
    publicGet: (workspaceSlug: string, slug: string) => request<PublicLeadForm>(
      `/public/forms/${encodeURIComponent(workspaceSlug)}/${encodeURIComponent(slug)}`,
    ),
    submit: (
      workspaceSlug: string,
      slug: string,
      payload: {
        first_name: string;
        last_name: string;
        email?: string;
        phone?: string;
        company_name?: string;
        custom_fields?: Record<string, unknown>;
        consents?: Partial<Record<ConsentChannel, boolean>>;
      },
    ) => request<LeadSubmission>(
      `/public/forms/${encodeURIComponent(workspaceSlug)}/${encodeURIComponent(slug)}/submissions`,
      json('POST', payload, true),
    ),
  },
  conversations: {
    list: (workspaceId: string) =>
      list<Conversation>(`/workspaces/${workspaceId}/conversations`).then((result) => result.items),
    create: (workspaceId: string, contactId: string, channel: Conversation['channel']) =>
      request<Conversation>(`/workspaces/${workspaceId}/conversations`, json('POST', { contact_id: contactId, channel }, true)),
    messages: (workspaceId: string, conversationId: string) =>
      list<ConversationMessage>(`/workspaces/${workspaceId}/conversations/${conversationId}/messages`).then((result) =>
        result.items.slice().reverse().map((message) => ({ ...message, sandbox: message.status.startsWith('sandbox') })),
      ),
    send: (workspaceId: string, conversationId: string, body: string, channel?: Conversation['channel']) =>
      request<ConversationMessage>(
        `/workspaces/${workspaceId}/conversations/${conversationId}/messages`,
        json('POST', { body, channel }, true),
      ),
  },
  calendars: {
    list: (workspaceId: string) => request<Calendar[]>(`/workspaces/${workspaceId}/calendars`),
    create: (
      workspaceId: string,
      payload: Pick<Calendar, 'name' | 'slug' | 'timezone' | 'duration_minutes' | 'availability'> &
        Pick<Calendar, 'provider' | 'provider_calendar_id'>,
      idempotencyKey?: string,
    ) => request<Calendar>(`/workspaces/${workspaceId}/calendars`, json('POST', payload, idempotencyKey || true)),
    appointments: (workspaceId: string) =>
      list<Appointment>(`/workspaces/${workspaceId}/appointments`).then((result) => result.items),
    publicGet: (workspaceSlug: string, slug: string) =>
      request<PublicBookingCalendar>(
        `/public/booking/${encodeURIComponent(workspaceSlug)}/${encodeURIComponent(slug)}`,
      ),
    slots: async (workspaceSlug: string, slug: string, date: string) => {
      const result = await request<{ date: string; timezone: string; slots: string[] }>(
        `/public/booking/${encodeURIComponent(workspaceSlug)}/${encodeURIComponent(slug)}/slots?date=${encodeURIComponent(date)}`,
      );
      return result.slots.map((startAt) => ({ start_at: startAt } satisfies BookingSlot));
    },
    book: (
      workspaceSlug: string,
      slug: string,
      payload: {
        start_at: string;
        first_name: string;
        last_name: string;
        email: string;
        phone?: string;
        timezone?: string;
      },
      idempotencyKey: string = crypto.randomUUID(),
    ) => request<BookingResponse>(
      `/public/booking/${encodeURIComponent(workspaceSlug)}/${encodeURIComponent(slug)}/bookings`,
      json('POST', payload, idempotencyKey),
    ),
    bookingStatus: (
      workspaceSlug: string,
      slug: string,
      appointmentId: string,
      idempotencyKey: string,
    ) =>
      request<BookingResponse>(
        `/public/booking/${encodeURIComponent(workspaceSlug)}/${encodeURIComponent(slug)}/bookings/${encodeURIComponent(appointmentId)}`,
        { headers: { 'Idempotency-Key': idempotencyKey } },
      ),
  },
  workflows: {
    list: (workspaceId: string) => request<Workflow[]>(`/workspaces/${workspaceId}/workflows`),
    create: (
      workspaceId: string,
      payload: Pick<Workflow, 'name' | 'trigger' | 'actions'>,
    ) => request<Workflow>(`/workspaces/${workspaceId}/workflows`, json('POST', payload, true)),
    simulate: async (workspaceId: string, workflowId: string, contactId?: string) => {
      const result = await request<{
        trigger: string;
        actions: Workflow['actions'];
        actions_count: number;
        estimated_cost_cents: number;
      }>(
        `/workspaces/${workspaceId}/workflows/${workflowId}/simulate`,
        json('POST', contactId ? { contact_id: contactId } : {}, true),
      );
      return {
        status: 'passed',
        estimated_cost_cents: result.estimated_cost_cents,
        actions: result.actions.map((action) => ({
          type: action.type,
          status: 'mocked',
          detail: action.type === 'create_task' ? `Create task: ${action.title || 'Untitled task'}` : action.type === 'send_sandbox_message' ? `Save sandbox ${action.channel || 'message'} without delivery.` : `Apply ${action.type}.`,
        })),
      } satisfies WorkflowSimulation;
    },
    publish: (workspaceId: string, workflowId: string) =>
      request<Workflow>(`/workspaces/${workspaceId}/workflows/${workflowId}/publish`, json('POST', {}, true)),
    run: (workspaceId: string, workflowId: string, contactId: string) =>
      request<WorkflowRun>(
        `/workspaces/${workspaceId}/workflows/${workflowId}/run`,
        json('POST', { contact_id: contactId, event: 'lead.created' }, true),
      ),
  },
  integrations: {
    list: (workspaceId: string) =>
      request<IntegrationStatus[]>(`/workspaces/${workspaceId}/integrations`),
    authorizeGoogle: (workspaceId: string) =>
      request<GoogleAuthorizationSession>(`/workspaces/${workspaceId}/integrations/google/authorize`, json('POST')),
    testGoogle: (workspaceId: string) =>
      request<GoogleCalendarConnectionTest>(`/workspaces/${workspaceId}/integrations/google/test`, json('POST')),
    disconnectGoogle: (workspaceId: string) =>
      request<GoogleDisconnectResult>(`/workspaces/${workspaceId}/integrations/google`, json('DELETE', undefined, true)),
    credentials: (workspaceId: string, provider: BYOIntegrationProvider) =>
      request<IntegrationCredentialConfiguration>(
        `/workspaces/${workspaceId}/integrations/${encodeURIComponent(provider)}/credentials`,
      ),
    saveCredentials: (
      workspaceId: string,
      provider: BYOIntegrationProvider,
      payload: IntegrationCredentialInput,
    ) => request<IntegrationCredentialConfiguration>(
      `/workspaces/${workspaceId}/integrations/${encodeURIComponent(provider)}/credentials`,
      json('PUT', payload, true),
    ),
    testCredentials: (
      workspaceId: string,
      provider: BYOIntegrationProvider,
      testRecipient?: string,
    ) => request<IntegrationCredentialConfiguration>(
      `/workspaces/${workspaceId}/integrations/${encodeURIComponent(provider)}/credentials/test`,
      json('POST', testRecipient ? { test_recipient: testRecipient } : {}, true),
    ),
    deleteCredentials: (workspaceId: string, provider: BYOIntegrationProvider) =>
      request<IntegrationCredentialConfiguration>(
        `/workspaces/${workspaceId}/integrations/${encodeURIComponent(provider)}/credentials`,
        json('DELETE', undefined, true),
      ),
  },
  ai: {
    policy: (workspaceId: string) =>
      request<AIPolicy>(`/workspaces/${workspaceId}/ai/policy`),
    updatePolicy: (workspaceId: string, payload: Omit<AIPolicy, 'id' | 'workspace_id' | 'provider' | 'model' | 'provider_configured' | 'created_at' | 'updated_at'>) =>
      request<AIPolicy>(`/workspaces/${workspaceId}/ai/policy`, json('PUT', payload)),
    runSalesAgent: (
      workspaceId: string,
      payload: { contact_id: string; task: 'observe' | 'draft'; channel: 'email' | 'sms'; goal: string },
    ) => request<AIAgentRun>(`/workspaces/${workspaceId}/ai/sales-agent`, json('POST', payload, true)),
    runs: (workspaceId: string) =>
      request<AIAgentRun[]>(`/workspaces/${workspaceId}/ai/runs`),
    budget: (workspaceId: string) =>
      request<AIUsageBudget>(`/workspaces/${workspaceId}/usage/budget`),
    updateBudget: (
      workspaceId: string,
      payload: { version: number; budget_cents: number; hard_limit: true },
    ) => request<AIUsageBudget>(
      `/workspaces/${workspaceId}/usage/budget`,
      json('PUT', payload),
    ),
  },
  billing: {
    summary: (organizationId: string) =>
      request<BillingSummary>(`/organizations/${organizationId}/billing/summary`),
    invoices: (organizationId: string) =>
      list<BillingInvoice>(`/organizations/${organizationId}/billing/invoices?limit=25`),
    usage: (organizationId: string, periodStart?: string, periodEnd?: string) => {
      const query = new URLSearchParams();
      if (periodStart) query.set('period_start', periodStart);
      if (periodEnd) query.set('period_end', periodEnd);
      const suffix = query.size ? `?${query.toString()}` : '';
      return request<BillingUsageSummary>(`/organizations/${organizationId}/billing/usage${suffix}`);
    },
    createCheckoutSession: (
      organizationId: string,
      payload: { plan_code: Exclude<BillingPlanCode, 'enterprise'>; billing_interval: BillingInterval },
    ) => request<HostedBillingSession>(
      `/organizations/${organizationId}/billing/checkout`,
      json('POST', payload, true),
    ),
    createPortalSession: (organizationId: string) =>
      request<HostedBillingSession>(
        `/organizations/${organizationId}/billing/portal`,
        json('POST', {}, true),
      ),
  },
  platformBilling: {
    overview: () => request<PlatformBillingMetrics>('/admin/billing/overview'),
    customers: (search?: string) =>
      list<PlatformCustomer>(`/admin/customers${search ? `?search=${encodeURIComponent(search)}` : ''}`),
    users: (search?: string) =>
      list<PlatformUser>(`/admin/users${search ? `?search=${encodeURIComponent(search)}` : ''}`),
    updateUserStatus: (userId: string, isActive: boolean, reason: string) =>
      request<PlatformUser>(
        `/admin/users/${userId}/status`,
        json('PATCH', { is_active: isActive, reason, confirmation: 'UPDATE_USER_ACCESS' }, true),
      ),
    updateOrganizationPlan: (organizationId: string, planCode: BillingPlanCode, reason: string) =>
      request<PlatformCustomer>(
        `/admin/organizations/${organizationId}/plan`,
        json('PATCH', { plan_code: planCode, reason, confirmation: 'UPDATE_UNBILLED_PLAN' }, true),
      ),
    subscriptions: (status?: string) =>
      list<BillingSubscription>(`/admin/billing/subscriptions${status ? `?status=${encodeURIComponent(status)}` : ''}`),
    transactions: (status?: string) =>
      list<PlatformBillingTransaction>(`/admin/billing/transactions${status ? `?status=${encodeURIComponent(status)}` : ''}`),
    linkEnterpriseSubscription: (organizationId: string, stripeSubscriptionId: string) =>
      request<BillingSubscription>(
        '/admin/billing/subscriptions/enterprise',
        json('POST', {
          organization_id: organizationId,
          stripe_subscription_id: stripeSubscriptionId,
          confirmation: 'LINK_APPROVED_ENTERPRISE_SUBSCRIPTION',
        }, true),
      ),
  },
};
