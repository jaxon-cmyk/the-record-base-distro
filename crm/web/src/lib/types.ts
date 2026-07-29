export type ID = string;

export type User = {
  id: ID;
  email: string;
  full_name: string;
  email_verified_at?: string | null;
  is_platform_owner?: boolean;
  password_setup_required: boolean;
};

export type Organization = {
  id: ID;
  name: string;
  slug?: string;
  plan_code?: string;
  trial_ends_at?: string;
  status?: string;
};

export type Workspace = {
  id: ID;
  organization_id: ID;
  name: string;
  slug: string;
  timezone?: string;
};

export type IntegrationStatus = {
  provider: string;
  name: string;
  implementation: 'live' | 'foundation' | 'setup_only';
  platform_configured: boolean;
  connection_status: 'not_connected' | 'pending' | 'connected' | 'degraded' | 'disconnected';
  external_account_hint?: string | null;
  scopes: string[];
  capabilities: Record<string, unknown>;
  last_health_at?: string | null;
  last_event_at?: string | null;
  last_error_code?: string | null;
};

export type BYOIntegrationProvider = 'twilio' | 'resend' | 'gemini';

export type IntegrationCredentialField = {
  name: string;
  label: string;
  input_type: 'text' | 'password' | 'email';
  required: boolean;
  placeholder: string;
  help: string;
};

export type IntegrationCredentialConfiguration = {
  provider: BYOIntegrationProvider;
  name: string;
  configured: boolean;
  connection_status: 'not_connected' | 'pending' | 'connected' | 'degraded' | 'disconnected';
  account_hint: string | null;
  configured_fields: string[];
  verification_mode: 'read_only' | 'controlled_send';
  requires_test_recipient: boolean;
  fields: IntegrationCredentialField[];
  last_health_at: string | null;
  last_error_code: string | null;
};

export type TwilioCredentialInput = {
  provider: 'twilio';
  account_sid: string;
  api_key_sid: string;
  api_key_secret: string;
  messaging_service_sid: string;
};

export type ResendCredentialInput = {
  provider: 'resend';
  api_key: string;
  from_address: string;
  test_recipient: string;
};

export type GeminiCredentialInput = {
  provider: 'gemini';
  api_key: string;
  model: string;
};

export type IntegrationCredentialInput =
  | TwilioCredentialInput
  | ResendCredentialInput
  | GeminiCredentialInput;

export type GoogleAuthorizationSession = {
  authorization_url: string;
  expires_at: string;
};

export type GoogleCalendarConnectionTest = {
  provider: 'google';
  connected: true;
  account_hint: string | null;
  calendars: Array<{
    id: string;
    summary: string;
    primary: boolean;
    access_role: string;
    timezone: string | null;
  }>;
  checked_at: string;
};

export type GoogleDisconnectResult = {
  provider: 'google';
  connection_status: 'disconnected';
  revoked: boolean;
  local_access_disabled: boolean;
  cleanup_pending: boolean;
};

export type AIPolicy = {
  id: ID;
  workspace_id: ID;
  version: number;
  mode: 'observe' | 'draft' | 'autopilot';
  kill_switch: boolean;
  business_name: string;
  business_summary: string;
  offering_summary: string;
  ideal_customer_profile: string;
  tone: string;
  qualification_questions: string[];
  prohibited_claims: string[];
  max_daily_runs: number;
  provider: 'gemini' | string;
  model: string;
  provider_configured: boolean;
  created_at: string;
  updated_at: string;
};

export type AISalesAgentOutput = {
  summary: string;
  lead_score: number;
  qualification_state: 'unqualified' | 'nurture' | 'qualified' | 'customer' | 'unknown';
  next_best_action: string;
  draft_message?: string | null;
  qualification_questions: string[];
  evidence: string[];
  risk_flags: string[];
  requires_human_approval: boolean;
};

export type AIAgentRun = {
  id: ID;
  workspace_id: ID;
  contact_id: ID;
  provider: string;
  model: string;
  mode: string;
  task: 'observe' | 'draft' | string;
  channel: 'email' | 'sms' | string;
  goal: string;
  status: 'running' | 'completed' | 'failed' | string;
  output?: AISalesAgentOutput | null;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  error_code?: string | null;
  created_at: string;
  completed_at?: string | null;
};

export type AIUsageBudget = {
  id: ID | null;
  workspace_id: ID;
  period_start: string;
  period_end: string;
  version: number;
  budget_cents: number;
  spent_cents: number;
  remaining_cents: number;
  hard_limit: true;
  auto_replenish_cents: number;
  created_at: string | null;
  updated_at: string | null;
};

export type Membership = {
  id: ID;
  role: string;
  organization_id: ID;
  workspace_ids?: ID[];
  permissions?: string[];
};

export type AuthPayload = {
  user: User;
  organization: Organization;
  workspace: Workspace;
  membership: Membership;
  access_expires_at: string;
};

export type MePayload = {
  user: User;
  organizations: Array<{
    organization: Organization;
    membership: Membership;
    workspaces: Workspace[];
  }>;
};

export type Contact = {
  id: ID;
  workspace_id?: ID;
  first_name: string;
  last_name: string;
  email: string;
  phone?: string;
  company_name?: string;
  title?: string;
  status?: string;
  source?: string;
  tags?: string[];
  owner_name?: string;
  last_activity_at?: string;
  created_at?: string;
  version: number;
};

export type PipelineStage = {
  id: ID;
  name: string;
  color?: string;
  position?: number;
  probability?: number;
};

export type Pipeline = {
  id: ID;
  workspace_id?: ID;
  name: string;
  stages: PipelineStage[];
  version?: number;
};

export type Opportunity = {
  id: ID;
  workspace_id?: ID;
  pipeline_id: ID;
  stage_id: ID;
  title: string;
  contact_id?: ID;
  contact_name?: string;
  company_name?: string;
  value_cents: number;
  probability?: number;
  status?: string;
  owner_name?: string;
  expected_close_at?: string;
  version: number;
};

export type Task = {
  id: ID;
  workspace_id?: ID;
  title: string;
  status: 'open' | 'in_progress' | 'completed' | string;
  priority?: 'low' | 'medium' | 'high' | string;
  due_at?: string;
  assignee_name?: string;
  related_name?: string;
  version: number;
};

export type Paginated<T> = {
  items: T[];
  next_cursor?: string | null;
};

export type ApiErrorShape = {
  detail?: string | Array<{ msg?: string }>;
  message?: string;
  code?: string;
};

export type MessageResponse = {
  message: string;
  development_token?: string;
};

export type Invitation = {
  id: ID;
  organization_id: ID;
  email: string;
  role: string;
  workspace_ids: ID[];
  permissions?: string[];
  status: 'pending' | 'accepted' | 'revoked' | 'expired' | string;
  expires_at: string;
  created_at: string;
  development_token?: string;
};

export type ConsentChannel = 'email' | 'sms' | 'voice' | 'whatsapp';

export type ConsentRecord = {
  id: ID;
  workspace_id?: ID;
  contact_id?: ID;
  channel: ConsentChannel;
  status: 'opted_in' | 'opted_out';
  source: string;
  evidence?: Record<string, unknown>;
  legal_basis?: string;
  created_at?: string;
  captured_at?: string;
};

export type LeadFormField = {
  key: string;
  label: string;
  type: 'text' | 'email' | 'tel' | 'textarea' | 'select';
  required?: boolean;
  options?: string[];
};

export type LeadForm = {
  id: ID;
  workspace_id?: ID;
  name: string;
  slug?: string;
  public_id?: string;
  status: 'draft' | 'published' | string;
  fields: LeadFormField[];
  pipeline_id?: ID | null;
  stage_id?: ID | null;
  create_opportunity?: boolean;
  opportunity_name?: string | null;
  submission_count?: number;
  created_at?: string;
  updated_at?: string;
  version?: number;
};

export type PublicLeadForm = {
  name: string;
  slug: string;
  fields: LeadFormField[];
  workspace_name?: string;
  consent_disclosure?: string;
};

export type LeadSubmission = {
  submission_id: ID;
  contact_id: ID;
  contact_created: boolean;
  opportunity_id?: ID | null;
};

export type ConversationChannel = 'email' | 'sms' | 'voice' | 'whatsapp' | 'webchat';

export type Conversation = {
  id: ID;
  workspace_id?: ID;
  contact_id: ID;
  contact_name?: string;
  company_name?: string;
  channel: ConversationChannel;
  status?: string;
  unread_count?: number;
  last_message_preview?: string;
  last_message_at?: string;
  consent_status?: 'opted_in' | 'opted_out' | 'unknown';
  sandbox?: boolean;
  created_at?: string;
};

export type ConversationMessage = {
  id: ID;
  conversation_id: ID;
  direction: 'inbound' | 'outbound';
  channel: ConversationChannel;
  body: string;
  status: string;
  sandbox?: boolean;
  created_at: string;
};

export type CalendarAvailability = Record<string, Array<{ start: string; end: string }>>;

export type Calendar = {
  id: ID;
  workspace_id?: ID;
  name: string;
  slug: string;
  public_id?: string;
  timezone: string;
  duration_minutes: number;
  availability: CalendarAvailability;
  provider?: 'crm' | 'google' | string;
  provider_calendar_id?: string | null;
  provider_calendar_name?: string | null;
  provider_status?: 'sandbox' | 'ready' | 'connected' | 'not_connected' | string;
  created_at?: string;
};

export type ProviderSyncStatus = 'not_applicable' | 'pending' | 'synced' | 'action_needed' | 'conflict';

export type Appointment = {
  id: ID;
  workspace_id?: ID;
  calendar_id: ID;
  contact_id?: ID;
  contact_name?: string;
  first_name?: string;
  last_name?: string;
  email?: string;
  phone?: string;
  start_at: string;
  end_at: string;
  timezone?: string;
  status: 'booked' | 'confirmed' | 'cancelled' | string;
  source?: string;
  provider?: 'crm' | 'google' | string;
  provider_sync_status?: ProviderSyncStatus | string;
  provider_event_url?: string | null;
  created_at?: string;
  version?: number;
};

export type BookingSlot = {
  start_at: string;
  end_at?: string;
};

export type PublicBookingCalendar = {
  name: string;
  slug: string;
  timezone: string;
  duration_minutes: number;
  provider?: 'crm' | 'google' | string;
  provider_status?: string;
  workspace_name?: string;
};

export type BookingResponse = {
  appointment_id?: ID;
  contact_id?: ID;
  start_at: string;
  end_at?: string;
  status: string;
  provider?: 'crm' | 'google' | string;
  provider_sync_status?: ProviderSyncStatus | string;
  provider_event_url?: string | null;
};

export type WorkflowAction = {
  type: 'create_task' | 'send_sandbox_message' | 'update_contact_status' | string;
  title?: string;
  priority?: string;
  description?: string;
  channel?: ConsentChannel;
  body?: string;
  tag?: string;
  config?: Record<string, unknown>;
};

export type Workflow = {
  id: ID;
  workspace_id?: ID;
  name: string;
  trigger: 'lead.created' | string;
  actions: WorkflowAction[];
  status: 'draft' | 'published' | 'paused' | string;
  version?: number;
  run_count?: number;
  updated_at?: string;
  created_at?: string;
};

export type WorkflowSimulation = {
  status: 'passed' | 'failed' | string;
  estimated_cost_cents?: number;
  actions: Array<{
    type: string;
    status: string;
    detail: string;
  }>;
};

export type WorkflowRun = {
  run_id: ID;
  status: string;
  actions_executed: number;
};

export type BillingInterval = 'monthly' | 'annual';

export type BillingPlanCode = 'starter' | 'pro' | 'agency' | 'enterprise';

export type BillingSubscription = {
  id: ID;
  organization_id?: ID;
  organization_name?: string;
  plan_code: BillingPlanCode | string;
  plan_version?: number;
  status: 'trialing' | 'active' | 'past_due' | 'canceled' | 'unpaid' | string;
  billing_interval?: BillingInterval | string;
  cancel_at_period_end?: boolean;
  current_period_start?: string | null;
  current_period_end?: string | null;
  trial_start?: string | null;
  trial_end?: string | null;
  canceled_at?: string | null;
  ended_at?: string | null;
  currency?: string;
  unit_amount_cents?: number;
  updated_at?: string;
  stripe_customer_id?: string;
  stripe_subscription_id?: string;
};

export type BillingInvoice = {
  id: ID;
  status: 'paid' | 'open' | 'void' | 'uncollectible' | 'draft' | string;
  currency: string;
  subtotal_cents: number;
  total_cents: number;
  amount_due_cents: number;
  amount_paid_cents: number;
  amount_remaining_cents: number;
  hosted_invoice_url?: string | null;
  invoice_pdf_url?: string | null;
  period_start?: string | null;
  period_end?: string | null;
  due_at?: string | null;
  paid_at?: string | null;
  created_at: string;
};

export type BillingUsageItem = {
  category: string;
  provider?: string;
  amount_cents?: number;
  customer_cost_cents?: number;
  provider_cost_cents?: number;
  platform_fee_cents?: number;
  percent_of_total?: number;
};

export type AvailableBillingPlan = {
  code: BillingPlanCode | string;
  display_name: string;
  monthly_cents: number | null;
  annual_cents: number | null;
  checkout_available: boolean;
  sales_assisted: boolean;
};

export type BillingSummary = {
  organization_id: ID;
  plan_code: BillingPlanCode | string;
  plan_version: number;
  organization_status: string;
  trial_ends_at?: string | null;
  stripe_configured: boolean;
  enterprise_sales_url?: string | null;
  subscription: BillingSubscription | null;
  plans: AvailableBillingPlan[];
};

export type BillingUsageSummary = {
  organization_id: ID;
  period_start: string;
  period_end: string;
  customer_cost_cents: number;
  provider_cost_cents: number;
  platform_fee_cents: number;
  workspace_count: number;
};

export type HostedBillingSession = {
  session_id: string;
  url: string;
  expires_at?: string;
};

export type PlatformBillingMetrics = {
  organizations_total: number;
  subscriptions_total: number;
  active_subscriptions: number;
  trialing_subscriptions: number;
  past_due_subscriptions: number;
  canceled_subscriptions: number;
  monthly_recurring_revenue_cents: number;
  annualized_recurring_revenue_cents: number;
  invoice_revenue_cents: number;
  outstanding_cents: number;
  currency: string;
};

export type PlatformBillingTransaction = BillingInvoice & {
  organization_id: ID;
  organization_name: string;
  stripe_invoice_id?: string;
};

export type PlatformCustomer = {
  organization_id: ID;
  organization_name: string;
  organization_slug: string;
  organization_status: string;
  plan_code: string;
  owner_email?: string | null;
  members_count: number;
  workspaces_count: number;
  active_contacts: number;
  subscription_status?: string | null;
  stripe_customer_id?: string | null;
  created_at: string;
};

export type PlatformUser = {
  user_id: ID;
  email: string;
  full_name: string;
  is_active: boolean;
  is_platform_owner: boolean;
  organization_names: string[];
  roles: string[];
  created_at: string;
};
