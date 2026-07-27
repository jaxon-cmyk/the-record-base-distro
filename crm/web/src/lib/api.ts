import type {
  ApiErrorShape,
  AuthPayload,
  Contact,
  MePayload,
  Opportunity,
  Paginated,
  Pipeline,
  Task,
  Workspace,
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
      return response.ok;
    } catch {
      return false;
    }
  };
  return navigator.locks
    ? navigator.locks.request('crm-session-refresh', refresh)
    : refresh();
}

export class CRMApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'CRMApiError';
    this.status = status;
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
  if (!response.ok) throw new CRMApiError(errorMessage(body, response.status), response.status);
  return body as T;
}

function json(method: string, body?: unknown, idempotent = false): RequestInit {
  const headers: Record<string, string> = {};
  if (idempotent) headers['Idempotency-Key'] = crypto.randomUUID();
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
  },
  organizations: {
    list: () => request<unknown[]>('/organizations'),
    createWorkspace: (organizationId: string, payload: { name: string; slug?: string; timezone?: string }) =>
      request<Workspace>(`/organizations/${organizationId}/workspaces`, json('POST', payload, true)),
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
};
