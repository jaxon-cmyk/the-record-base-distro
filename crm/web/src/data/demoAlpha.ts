import type {
  Appointment,
  Calendar,
  Conversation,
  ConversationMessage,
  Invitation,
  LeadForm,
  Workflow,
} from '../lib/types';

const now = Date.now();
const hour = 3_600_000;
const day = 86_400_000;

export const demoInvitations: Invitation[] = [
  {
    id: 'invite-demo-1',
    organization_id: 'demo-org',
    email: 'jordan@northstar.co',
    role: 'sales',
    workspace_ids: ['demo'],
    status: 'pending',
    created_at: new Date(now - day).toISOString(),
    expires_at: new Date(now + 6 * day).toISOString(),
  },
];

export const demoLeadForms: LeadForm[] = [
  {
    id: 'form-demo-1',
    public_id: 'northstar-consultation',
    slug: 'northstar-consultation',
    name: 'Book a consultation',
    status: 'published',
    fields: [
      { key: 'first_name', label: 'First name', type: 'text', required: true },
      { key: 'last_name', label: 'Last name', type: 'text', required: true },
      { key: 'email', label: 'Work email', type: 'email', required: true },
      { key: 'phone', label: 'Mobile phone', type: 'tel' },
      { key: 'company_name', label: 'Company', type: 'text' },
    ],
    create_opportunity: true,
    opportunity_name: 'Website consultation',
    submission_count: 38,
    updated_at: new Date(now - 2 * hour).toISOString(),
    version: 2,
  },
  {
    id: 'form-demo-2',
    public_id: 'growth-audit',
    slug: 'growth-audit',
    name: 'Growth audit request',
    status: 'draft',
    fields: [
      { key: 'first_name', label: 'First name', type: 'text', required: true },
      { key: 'last_name', label: 'Last name', type: 'text', required: true },
      { key: 'email', label: 'Email', type: 'email', required: true },
    ],
    create_opportunity: false,
    submission_count: 0,
    updated_at: new Date(now - day).toISOString(),
    version: 1,
  },
];

export const demoConversations: Conversation[] = [
  {
    id: 'conversation-demo-1',
    contact_id: 'c1',
    contact_name: 'Maya Chen',
    company_name: 'Atlas & Co.',
    channel: 'sms',
    status: 'open',
    unread_count: 1,
    last_message_preview: 'Thursday at 2 works perfectly. Can you send an invite?',
    last_message_at: new Date(now - 12 * 60_000).toISOString(),
    consent_status: 'opted_in',
    sandbox: true,
  },
  {
    id: 'conversation-demo-2',
    contact_id: 'c2',
    contact_name: 'Theo Bennett',
    company_name: 'Roam Works',
    channel: 'email',
    status: 'open',
    unread_count: 0,
    last_message_preview: 'The team loved the kickoff. One question about timing…',
    last_message_at: new Date(now - 48 * 60_000).toISOString(),
    consent_status: 'opted_in',
    sandbox: true,
  },
];

export const demoMessages: Record<string, ConversationMessage[]> = {
  'conversation-demo-1': [
    { id: 'dm1', conversation_id: 'conversation-demo-1', direction: 'outbound', channel: 'sms', body: 'Hi Maya! I sent the updated scope. Want to walk through it together?', status: 'sandboxed', sandbox: true, created_at: new Date(now - hour).toISOString() },
    { id: 'dm2', conversation_id: 'conversation-demo-1', direction: 'inbound', channel: 'sms', body: 'Yes, it looks great. Is Thursday still open?', status: 'received', sandbox: true, created_at: new Date(now - 35 * 60_000).toISOString() },
    { id: 'dm3', conversation_id: 'conversation-demo-1', direction: 'outbound', channel: 'sms', body: 'I have 2:00 or 3:30 available. Which works better?', status: 'sandboxed', sandbox: true, created_at: new Date(now - 20 * 60_000).toISOString() },
    { id: 'dm4', conversation_id: 'conversation-demo-1', direction: 'inbound', channel: 'sms', body: 'Thursday at 2 works perfectly. Can you send an invite?', status: 'received', sandbox: true, created_at: new Date(now - 12 * 60_000).toISOString() },
  ],
  'conversation-demo-2': [
    { id: 'dm5', conversation_id: 'conversation-demo-2', direction: 'inbound', channel: 'email', body: 'The team loved the kickoff. One question about timing for the second phase.', status: 'received', sandbox: true, created_at: new Date(now - 48 * 60_000).toISOString() },
  ],
};

export const demoCalendars: Calendar[] = [
  {
    id: 'calendar-demo-1',
    name: 'Discovery call',
    slug: 'northstar-discovery',
    public_id: 'northstar-discovery',
    timezone: 'America/Denver',
    duration_minutes: 30,
    availability: {
      monday: [{ start: '09:00', end: '16:00' }],
      tuesday: [{ start: '09:00', end: '16:00' }],
      wednesday: [{ start: '09:00', end: '16:00' }],
      thursday: [{ start: '09:00', end: '16:00' }],
      friday: [{ start: '09:00', end: '13:00' }],
    },
    provider: 'CRM scheduler',
    provider_status: 'sandbox',
  },
];

export const demoAppointments: Appointment[] = [
  {
    id: 'appointment-demo-1',
    calendar_id: 'calendar-demo-1',
    contact_id: 'c1',
    contact_name: 'Maya Chen',
    email: 'maya@atlasandco.com',
    start_at: new Date(now + 2 * day).toISOString(),
    end_at: new Date(now + 2 * day + 30 * 60_000).toISOString(),
    timezone: 'America/Denver',
    status: 'booked',
    source: 'public_booking',
    version: 1,
  },
];

export const demoWorkflows: Workflow[] = [
  {
    id: 'workflow-demo-1',
    name: 'New lead follow-up',
    trigger: 'lead.created',
    status: 'published',
    actions: [
      { type: 'create_task', title: 'Review new lead', priority: 'high' },
      { type: 'send_sandbox_message', channel: 'email', body: 'Thanks for reaching out. We will be in touch shortly.' },
    ],
    run_count: 14,
    updated_at: new Date(now - 2 * hour).toISOString(),
    version: 2,
  },
  {
    id: 'workflow-demo-2',
    name: 'Qualified lead handoff',
    trigger: 'lead.created',
    status: 'draft',
    actions: [{ type: 'create_task', title: 'Call qualified lead', priority: 'normal' }],
    run_count: 0,
    updated_at: new Date(now - day).toISOString(),
    version: 1,
  },
];
