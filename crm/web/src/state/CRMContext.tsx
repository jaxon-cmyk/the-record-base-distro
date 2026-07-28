import {
  createContext,
  type FormEvent,
  type PropsWithChildren,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { CRMApiError, crmApi, hasCRMAuthSession } from '../lib/api';
import {
  demoAppointments,
  demoCalendars,
  demoConversations,
  demoInvitations,
  demoLeadForms,
  demoMessages,
  demoWorkflows,
} from '../data/demoAlpha';
import type {
  Appointment,
  AuthPayload,
  Calendar,
  Contact,
  ConsentRecord,
  Conversation,
  ConversationMessage,
  Invitation,
  LeadForm,
  Membership,
  MePayload,
  Opportunity,
  Organization,
  Pipeline,
  Task,
  User,
  Workflow,
  WorkflowAction,
  WorkflowSimulation,
  Workspace,
} from '../lib/types';

type SessionMode = 'loading' | 'anonymous' | 'authenticated' | 'demo';

type SignupInput = {
  email: string;
  password: string;
  full_name: string;
  organization_name: string;
  workspace_name: string;
  plan_code?: string;
};

type CRMContextValue = {
  mode: SessionMode;
  user: User | null;
  organization: Organization | null;
  membership: Membership | null;
  workspace: Workspace | null;
  workspaces: Workspace[];
  contacts: Contact[];
  pipelines: Pipeline[];
  opportunities: Opportunity[];
  tasks: Task[];
  invitations: Invitation[];
  leadForms: LeadForm[];
  conversations: Conversation[];
  messages: Record<string, ConversationMessage[]>;
  calendars: Calendar[];
  appointments: Appointment[];
  workflows: Workflow[];
  consentsByContact: Record<string, ConsentRecord[]>;
  syncing: boolean;
  dataError: string;
  login: (email: string, password: string) => Promise<AuthPayload>;
  signup: (input: SignupInput) => Promise<void>;
  logout: () => Promise<void>;
  enterDemo: () => void;
  setWorkspace: (workspace: Workspace) => void;
  refreshCore: () => Promise<void>;
  createContact: (input: Partial<Contact>) => Promise<Contact>;
  createOpportunity: (input: Partial<Opportunity>) => Promise<Opportunity>;
  createTask: (input: Partial<Task>) => Promise<Task>;
  moveOpportunity: (opportunityId: string, stageId: string) => Promise<void>;
  toggleTask: (taskId: string) => Promise<void>;
  refreshAlpha: () => Promise<void>;
  inviteMember: (input: { email: string; role: string; workspace_ids: string[] }) => Promise<Invitation>;
  createLeadForm: (input: Pick<LeadForm, 'name'> & Partial<LeadForm>) => Promise<LeadForm>;
  publishLeadForm: (formId: string) => Promise<LeadForm>;
  loadMessages: (conversationId: string) => Promise<void>;
  createConversation: (contactId: string, channel: Conversation['channel']) => Promise<Conversation>;
  sendMessage: (conversationId: string, body: string) => Promise<ConversationMessage>;
  createCalendar: (
    input: Pick<Calendar, 'name' | 'slug' | 'timezone' | 'duration_minutes' | 'availability'> &
      Pick<Calendar, 'provider' | 'provider_calendar_id'>,
    idempotencyKey?: string,
  ) => Promise<Calendar>;
  createWorkflow: (input: { name: string; trigger: string; actions: WorkflowAction[] }) => Promise<Workflow>;
  simulateWorkflow: (workflowId: string) => Promise<WorkflowSimulation>;
  publishWorkflow: (workflowId: string) => Promise<Workflow>;
  loadConsents: (contactId: string) => Promise<ConsentRecord[]>;
  recordConsent: (contactId: string, input: Pick<ConsentRecord, 'channel' | 'status' | 'source'> & Partial<ConsentRecord>) => Promise<ConsentRecord>;
};

const CRMContext = createContext<CRMContextValue | null>(null);

const now = new Date();
const day = 86_400_000;

const demoUser: User = {
  id: 'demo-user',
  email: 'alex@northstar.co',
  full_name: 'Alex Morgan',
  is_platform_owner: true,
  password_setup_required: false,
};
const demoOrganization: Organization = {
  id: 'demo-org',
  name: 'Northstar Studio',
  slug: 'northstar',
  plan_code: 'pro',
  trial_ends_at: new Date(now.getTime() + 9 * day).toISOString(),
};
const demoWorkspaces: Workspace[] = [
  { id: 'demo', organization_id: 'demo-org', name: 'Northstar Studio', slug: 'demo', timezone: 'America/Denver' },
  { id: 'harbor', organization_id: 'demo-org', name: 'Harbor Dental', slug: 'harbor', timezone: 'America/Chicago' },
  { id: 'field', organization_id: 'demo-org', name: 'Field & Form', slug: 'field', timezone: 'America/New_York' },
];
const demoMembership: Membership = {
  id: 'demo-membership',
  organization_id: 'demo-org',
  role: 'organization_owner',
  workspace_ids: demoWorkspaces.map((workspace) => workspace.id),
};

const demoContacts: Contact[] = [
  { id: 'c1', first_name: 'Maya', last_name: 'Chen', email: 'maya@atlasandco.com', phone: '(720) 555-0188', company_name: 'Atlas & Co.', title: 'Founder', status: 'Lead', source: 'Website', tags: ['High intent', 'Denver'], owner_name: 'Alex Morgan', last_activity_at: new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString(), version: 1 },
  { id: 'c2', first_name: 'Theo', last_name: 'Bennett', email: 'theo@roamworks.com', phone: '(512) 555-0129', company_name: 'Roam Works', title: 'COO', status: 'Customer', source: 'Referral', tags: ['Pro'], owner_name: 'Sam Ortiz', last_activity_at: new Date(now.getTime() - 2 * day).toISOString(), version: 2 },
  { id: 'c3', first_name: 'Priya', last_name: 'Shah', email: 'priya@kinshiphome.com', phone: '(415) 555-0164', company_name: 'Kinship Home', title: 'Marketing Director', status: 'Qualified', source: 'LinkedIn', tags: ['Enterprise'], owner_name: 'Alex Morgan', last_activity_at: new Date(now.getTime() - 3 * day).toISOString(), version: 1 },
  { id: 'c4', first_name: 'Jordan', last_name: 'Lee', email: 'jordan@modestgoods.com', phone: '(503) 555-0104', company_name: 'Modest Goods', title: 'Owner', status: 'Lead', source: 'Webinar', tags: ['Nurture'], owner_name: 'Mina Park', last_activity_at: new Date(now.getTime() - 4 * day).toISOString(), version: 1 },
  { id: 'c5', first_name: 'Sofia', last_name: 'Martinez', email: 'sofia@copperlane.com', phone: '(303) 555-0146', company_name: 'Copper Lane', title: 'VP Sales', status: 'Customer', source: 'Partner', tags: ['VIP'], owner_name: 'Sam Ortiz', last_activity_at: new Date(now.getTime() - 5 * day).toISOString(), version: 3 },
  { id: 'c6', first_name: 'Noah', last_name: 'Williams', email: 'noah@brightpath.io', phone: '(206) 555-0175', company_name: 'Brightpath', title: 'CEO', status: 'Qualified', source: 'Outbound', tags: ['Follow-up'], owner_name: 'Alex Morgan', last_activity_at: new Date(now.getTime() - 6 * day).toISOString(), version: 1 },
];

const demoPipeline: Pipeline = {
  id: 'sales',
  name: 'New business',
  stages: [
    { id: 'new', name: 'New lead', color: '#85a9ff' },
    { id: 'qualified', name: 'Qualified', color: '#9e8cff' },
    { id: 'proposal', name: 'Proposal', color: '#ffca63' },
    { id: 'negotiation', name: 'Decision', color: '#ff8a68' },
    { id: 'won', name: 'Won', color: '#52cf9c' },
  ],
};

const demoOpportunities: Opportunity[] = [
  { id: 'o1', pipeline_id: 'sales', stage_id: 'new', title: 'Brand expansion', contact_id: 'c1', contact_name: 'Maya Chen', company_name: 'Atlas & Co.', value_cents: 680000, probability: 20, owner_name: 'Alex Morgan', version: 1 },
  { id: 'o2', pipeline_id: 'sales', stage_id: 'new', title: 'CRM migration', contact_id: 'c6', contact_name: 'Noah Williams', company_name: 'Brightpath', value_cents: 1200000, probability: 20, owner_name: 'Alex Morgan', version: 2 },
  { id: 'o3', pipeline_id: 'sales', stage_id: 'qualified', title: 'Multi-location rollout', contact_id: 'c3', contact_name: 'Priya Shah', company_name: 'Kinship Home', value_cents: 2450000, probability: 45, owner_name: 'Mina Park', version: 1 },
  { id: 'o4', pipeline_id: 'sales', stage_id: 'proposal', title: 'Growth retainer', contact_id: 'c4', contact_name: 'Jordan Lee', company_name: 'Modest Goods', value_cents: 840000, probability: 65, owner_name: 'Sam Ortiz', version: 4 },
  { id: 'o5', pipeline_id: 'sales', stage_id: 'negotiation', title: 'Revenue operations', contact_id: 'c5', contact_name: 'Sofia Martinez', company_name: 'Copper Lane', value_cents: 3600000, probability: 80, owner_name: 'Alex Morgan', version: 3 },
  { id: 'o6', pipeline_id: 'sales', stage_id: 'won', title: 'Lifecycle launch', contact_id: 'c2', contact_name: 'Theo Bennett', company_name: 'Roam Works', value_cents: 1950000, probability: 100, owner_name: 'Mina Park', version: 5 },
];

const demoTasks: Task[] = [
  { id: 't1', title: 'Send Atlas & Co. discovery recap', status: 'open', priority: 'high', due_at: new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString(), assignee_name: 'Alex Morgan', related_name: 'Maya Chen', version: 1 },
  { id: 't2', title: 'Review Brightpath migration scope', status: 'open', priority: 'medium', due_at: new Date(now.getTime() + day).toISOString(), assignee_name: 'Alex Morgan', related_name: 'Brightpath', version: 1 },
  { id: 't3', title: 'Approve Q3 nurture sequence', status: 'in_progress', priority: 'medium', due_at: new Date(now.getTime() + 2 * day).toISOString(), assignee_name: 'Mina Park', related_name: 'Marketing', version: 2 },
  { id: 't4', title: 'Prepare Copper Lane agreement', status: 'open', priority: 'high', due_at: new Date(now.getTime() + 3 * day).toISOString(), assignee_name: 'Sam Ortiz', related_name: 'Copper Lane', version: 1 },
  { id: 't5', title: 'Confirm Roam Works kickoff', status: 'completed', priority: 'low', due_at: new Date(now.getTime() - day).toISOString(), assignee_name: 'Mina Park', related_name: 'Roam Works', version: 4 },
];

export function CRMProvider({ children }: PropsWithChildren) {
  const [mode, setMode] = useState<SessionMode>('loading');
  const [user, setUser] = useState<User | null>(null);
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [membership, setMembership] = useState<Membership | null>(null);
  const [organizationAccesses, setOrganizationAccesses] = useState<MePayload['organizations']>([]);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [workspace, setWorkspaceState] = useState<Workspace | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [leadForms, setLeadForms] = useState<LeadForm[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messages, setMessages] = useState<Record<string, ConversationMessage[]>>({});
  const [calendars, setCalendars] = useState<Calendar[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [consentsByContact, setConsentsByContact] = useState<Record<string, ConsentRecord[]>>({});
  const [syncing, setSyncing] = useState(false);
  const [dataError, setDataError] = useState('');
  const activeWorkspaceIdRef = useRef<string | null>(null);

  function clearWorkspaceData() {
    setContacts([]);
    setPipelines([]);
    setOpportunities([]);
    setTasks([]);
    setInvitations([]);
    setLeadForms([]);
    setConversations([]);
    setMessages({});
    setCalendars([]);
    setAppointments([]);
    setWorkflows([]);
    setConsentsByContact({});
    setDataError('');
  }

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      if (sessionStorage.getItem('crm_demo_session') === '1') {
        if (active) activateDemo();
        return;
      }
      // crm_csrf is created and cleared with the HttpOnly CRM session cookies.
      // Avoid an expected 401 on every anonymous visit to the login page while
      // still restoring an existing authenticated session after a reload.
      if (!hasCRMAuthSession()) {
        if (active) setMode('anonymous');
        return;
      }
      try {
        const me = await crmApi.auth.me();
        if (!active) return;
        if (me.user.password_setup_required) {
          // A setup-required owner must never inherit an old browser session.
          // The one-time credential is entered again on the login screen and
          // stays only in that component's memory while the password changes.
          await crmApi.auth.logout().catch(() => undefined);
          if (active) setMode('anonymous');
          return;
        }
        applyMe(me);
      } catch (error) {
        if (
          error instanceof CRMApiError
          && error.status === 428
          && error.code === 'initial_password_setup_required'
        ) {
          await crmApi.auth.logout().catch(() => undefined);
        }
        if (active) setMode('anonymous');
      }
    }
    void bootstrap();
    return () => {
      active = false;
    };
  }, []);

  async function refreshCore() {
    if (!workspace) return;
    const workspaceId = workspace.id;
    if (mode === 'demo') {
      setContacts(demoContacts);
      setPipelines([demoPipeline]);
      setOpportunities(demoOpportunities);
      setTasks(demoTasks);
      return;
    }
    if (mode !== 'authenticated') return;
    setSyncing(true);
    setDataError('');
    try {
      const [contactResult, pipelineResult, opportunityResult, taskResult] = await Promise.all([
        crmApi.contacts.list(workspaceId),
        crmApi.pipelines.list(workspaceId),
        crmApi.opportunities.list(workspaceId),
        crmApi.tasks.list(workspaceId),
      ]);
      if (activeWorkspaceIdRef.current !== workspaceId) return;
      setContacts(contactResult.items);
      setPipelines(pipelineResult);
      setOpportunities(opportunityResult.items.map((opportunity) => {
        const contact = contactResult.items.find((item) => item.id === opportunity.contact_id);
        const stage = pipelineResult.flatMap((item) => item.stages).find((item) => item.id === opportunity.stage_id);
        return {
          ...opportunity,
          contact_name: contact ? `${contact.first_name} ${contact.last_name}`.trim() : undefined,
          company_name: contact?.company_name,
          probability: stage?.probability,
        };
      }));
      setTasks(taskResult.items);
    } catch (error) {
      if (activeWorkspaceIdRef.current === workspaceId) {
        setDataError(error instanceof Error ? error.message : 'The workspace could not be synced.');
      }
    } finally {
      if (activeWorkspaceIdRef.current === workspaceId) setSyncing(false);
    }
  }

  async function refreshAlpha() {
    if (!workspace) return;
    const workspaceId = workspace.id;
    const organizationId = organization?.id;
    if (mode === 'demo') {
      setInvitations(demoInvitations);
      setLeadForms(demoLeadForms);
      setConversations(demoConversations);
      setMessages(demoMessages);
      setCalendars(demoCalendars);
      setAppointments(demoAppointments);
      setWorkflows(demoWorkflows);
      return;
    }
    if (mode !== 'authenticated' || !organization) return;
    const canReadInvitations = membership?.role === 'organization_owner' || membership?.role === 'organization_admin';
    const results = await Promise.allSettled([
      canReadInvitations ? crmApi.organizations.invitations(organizationId!) : Promise.resolve([]),
      crmApi.leadForms.list(workspaceId),
      crmApi.conversations.list(workspaceId),
      crmApi.calendars.list(workspaceId),
      crmApi.calendars.appointments(workspaceId),
      crmApi.workflows.list(workspaceId),
    ]);
    if (activeWorkspaceIdRef.current !== workspaceId) return;
    const [invitationResult, formResult, conversationResult, calendarResult, appointmentResult, workflowResult] = results;
    if (invitationResult.status === 'fulfilled') setInvitations(invitationResult.value);
    if (formResult.status === 'fulfilled') setLeadForms(formResult.value);
    if (conversationResult.status === 'fulfilled') setConversations(conversationResult.value);
    if (calendarResult.status === 'fulfilled') setCalendars(calendarResult.value);
    if (appointmentResult.status === 'fulfilled') setAppointments(appointmentResult.value);
    if (workflowResult.status === 'fulfilled') setWorkflows(workflowResult.value);
    const rejected = results.find((result) => result.status === 'rejected');
    if (rejected?.status === 'rejected') {
      setDataError(rejected.reason instanceof Error ? rejected.reason.message : 'Some alpha workspace tools could not sync.');
    }
  }

  useEffect(() => {
    if (workspace && (mode === 'authenticated' || mode === 'demo')) {
      void refreshCore();
      void refreshAlpha();
    }
  }, [workspace?.id, mode, organization?.id]);

  useEffect(() => {
    if (!contacts.length) return;
    setConversations((items) => items.map((conversation) => {
      const contact = contacts.find((item) => item.id === conversation.contact_id);
      const channelConsent = consentsByContact[conversation.contact_id]?.find((item) => item.channel === conversation.channel);
      return {
        ...conversation,
        contact_name: contact ? `${contact.first_name} ${contact.last_name}`.trim() : conversation.contact_name,
        company_name: contact?.company_name || conversation.company_name,
        consent_status: channelConsent?.status || conversation.consent_status || 'unknown',
      };
    }));
    setAppointments((items) => items.map((appointment) => {
      const contact = contacts.find((item) => item.id === appointment.contact_id);
      return { ...appointment, contact_name: contact ? `${contact.first_name} ${contact.last_name}`.trim() : appointment.contact_name };
    }));
  }, [contacts, consentsByContact]);

  function applyAuth(payload: {
    user: User;
    organization: Organization;
    workspace: Workspace;
    membership: Membership;
  }) {
    sessionStorage.removeItem('crm_demo_session');
    if (activeWorkspaceIdRef.current !== payload.workspace.id) clearWorkspaceData();
    activeWorkspaceIdRef.current = payload.workspace.id;
    setUser(payload.user);
    setOrganization(payload.organization);
    setMembership(payload.membership);
    setOrganizationAccesses([{
      organization: payload.organization,
      membership: payload.membership,
      workspaces: [payload.workspace],
    }]);
    setWorkspaces([payload.workspace]);
    setWorkspaceState(payload.workspace);
    setMode('authenticated');
  }

  function applyMe(payload: MePayload, preferredWorkspaceId?: string) {
    const allWorkspaces = payload.organizations.flatMap((entry) => entry.workspaces);
    const selected = allWorkspaces.find((item) => item.id === preferredWorkspaceId) || allWorkspaces[0] || null;
    const access = payload.organizations.find((entry) => entry.workspaces.some((item) => item.id === selected?.id));
    if (activeWorkspaceIdRef.current !== selected?.id) clearWorkspaceData();
    activeWorkspaceIdRef.current = selected?.id || null;
    setUser(payload.user);
    setOrganizationAccesses(payload.organizations);
    setWorkspaces(allWorkspaces);
    setWorkspaceState(selected);
    setOrganization(access?.organization || payload.organizations[0]?.organization || null);
    setMembership(access?.membership || payload.organizations[0]?.membership || null);
    setMode('authenticated');
  }

  async function login(email: string, password: string) {
    const session = await crmApi.auth.login(email, password);
    if (session.user.password_setup_required) {
      // The API normally signals this with a 428 response before issuing a
      // session. Keep the client safe if an older server returns a session.
      await crmApi.auth.logout().catch(() => undefined);
      throw new CRMApiError(
        'Choose a new password to finish setting up this account.',
        428,
        'initial_password_setup_required',
      );
    }
    applyAuth(session);
    try {
      applyMe(await crmApi.auth.me(), session.workspace.id);
    } catch {
      // The authenticated primary workspace remains usable; a reload retries
      // the complete agency access graph through the refresh-aware /me call.
    }
    return session;
  }

  async function signup(input: SignupInput) {
    applyAuth(await crmApi.auth.signup(input));
  }

  function activateDemo() {
    if (activeWorkspaceIdRef.current !== demoWorkspaces[0].id) clearWorkspaceData();
    activeWorkspaceIdRef.current = demoWorkspaces[0].id;
    setUser(demoUser);
    setOrganization(demoOrganization);
    setMembership(demoMembership);
    setOrganizationAccesses([{
      organization: demoOrganization,
      membership: demoMembership,
      workspaces: demoWorkspaces,
    }]);
    setWorkspaces(demoWorkspaces);
    setWorkspaceState(demoWorkspaces[0]);
    setMode('demo');
  }

  function enterDemo() {
    sessionStorage.setItem('crm_demo_session', '1');
    activateDemo();
  }

  async function logout() {
    if (mode === 'authenticated') await crmApi.auth.logout().catch(() => undefined);
    sessionStorage.removeItem('crm_demo_session');
    activeWorkspaceIdRef.current = null;
    setUser(null);
    setOrganization(null);
    setMembership(null);
    setOrganizationAccesses([]);
    setWorkspaceState(null);
    setWorkspaces([]);
    setContacts([]);
    setPipelines([]);
    setOpportunities([]);
    setTasks([]);
    setInvitations([]);
    setLeadForms([]);
    setConversations([]);
    setMessages({});
    setCalendars([]);
    setAppointments([]);
    setWorkflows([]);
    setConsentsByContact({});
    setMode('anonymous');
  }

  function setWorkspace(nextWorkspace: Workspace) {
    const changed = activeWorkspaceIdRef.current !== nextWorkspace.id;
    const access = organizationAccesses.find((entry) => entry.workspaces.some((item) => item.id === nextWorkspace.id));
    if (access) {
      setOrganization(access.organization);
      setMembership(access.membership);
    }
    if (changed) clearWorkspaceData();
    activeWorkspaceIdRef.current = nextWorkspace.id;
    setWorkspaceState(nextWorkspace);
  }

  async function createContact(input: Partial<Contact>) {
    if (!workspace) throw new Error('Choose a workspace first.');
    const created =
      mode === 'demo'
        ? ({
            id: crypto.randomUUID(),
            first_name: input.first_name || '',
            last_name: input.last_name || '',
            email: input.email || '',
            phone: input.phone,
            company_name: input.company_name,
            status: input.status || 'Lead',
            source: input.source || 'Manual',
            tags: input.tags || [],
            owner_name: user?.full_name,
            last_activity_at: new Date().toISOString(),
            version: 1,
          } satisfies Contact)
        : await crmApi.contacts.create(workspace.id, input);
    setContacts((current) => [created, ...current]);
    return created;
  }

  async function moveOpportunity(opportunityId: string, stageId: string) {
    if (!workspace) return;
    const current = opportunities.find((item) => item.id === opportunityId);
    if (!current || current.stage_id === stageId) return;
    setOpportunities((items) =>
      items.map((item) => (item.id === opportunityId ? { ...item, stage_id: stageId } : item)),
    );
    if (mode === 'demo') return;
    try {
      const updated = await crmApi.opportunities.move(workspace.id, opportunityId, stageId, current.version);
      const stage = pipelines.flatMap((item) => item.stages).find((item) => item.id === updated.stage_id);
      const enriched = { ...current, ...updated, probability: stage?.probability };
      setOpportunities((items) => items.map((item) => (item.id === opportunityId ? enriched : item)));
    } catch (error) {
      setOpportunities((items) => items.map((item) => (item.id === opportunityId ? current : item)));
      throw error;
    }
  }

  async function createOpportunity(input: Partial<Opportunity>) {
    if (!workspace) throw new Error('Choose a workspace first.');
    const created =
      mode === 'demo'
        ? ({
            id: crypto.randomUUID(),
            pipeline_id: input.pipeline_id || pipelines[0]?.id || 'sales',
            stage_id: input.stage_id || pipelines[0]?.stages[0]?.id || 'new',
            title: input.title || 'New opportunity',
            contact_id: input.contact_id,
            contact_name: input.contact_name,
            company_name: input.company_name,
            value_cents: input.value_cents || 0,
            probability: input.probability || 20,
            owner_name: input.owner_name || user?.full_name,
            version: 1,
          } satisfies Opportunity)
        : await crmApi.opportunities.create(workspace.id, input);
    const contact = contacts.find((item) => item.id === created.contact_id);
    const stage = pipelines.flatMap((item) => item.stages).find((item) => item.id === created.stage_id);
    const enriched = {
      ...created,
      contact_name: created.contact_name || (contact ? `${contact.first_name} ${contact.last_name}`.trim() : undefined),
      company_name: created.company_name || contact?.company_name,
      probability: created.probability ?? stage?.probability,
    };
    setOpportunities((items) => [enriched, ...items]);
    return enriched;
  }

  async function createTask(input: Partial<Task>) {
    if (!workspace) throw new Error('Choose a workspace first.');
    const created =
      mode === 'demo'
        ? ({
            id: crypto.randomUUID(),
            title: input.title || 'New task',
            status: input.status || 'open',
            priority: input.priority || 'normal',
            due_at: input.due_at,
            assignee_name: input.assignee_name || user?.full_name,
            related_name: input.related_name,
            version: 1,
          } satisfies Task)
        : await crmApi.tasks.create(workspace.id, input);
    setTasks((items) => [created, ...items]);
    return created;
  }

  async function toggleTask(taskId: string) {
    if (!workspace) return;
    const current = tasks.find((item) => item.id === taskId);
    if (!current) return;
    const status = current.status === 'completed' ? 'open' : 'completed';
    setTasks((items) => items.map((item) => (item.id === taskId ? { ...item, status } : item)));
    if (mode === 'demo') return;
    try {
      const updated = await crmApi.tasks.setStatus(workspace.id, taskId, status, current.version);
      setTasks((items) => items.map((item) => (item.id === taskId ? updated : item)));
    } catch (error) {
      setTasks((items) => items.map((item) => (item.id === taskId ? current : item)));
      throw error;
    }
  }

  async function inviteMember(input: { email: string; role: string; workspace_ids: string[] }) {
    if (!organization) throw new Error('Choose an organization first.');
    const invitation = mode === 'demo'
      ? {
          id: crypto.randomUUID(),
          organization_id: organization.id,
          email: input.email,
          role: input.role,
          workspace_ids: input.workspace_ids,
          status: 'pending',
          created_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + 7 * day).toISOString(),
        } satisfies Invitation
      : await crmApi.organizations.invite(organization.id, input);
    setInvitations((items) => [invitation, ...items.filter((item) => item.id !== invitation.id)]);
    return invitation;
  }

  async function createLeadForm(input: Pick<LeadForm, 'name'> & Partial<LeadForm>) {
    if (!workspace) throw new Error('Choose a workspace first.');
    const created = mode === 'demo'
      ? {
          id: crypto.randomUUID(),
          public_id: input.slug || input.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
          slug: input.slug || input.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
          name: input.name,
          status: 'draft',
          fields: input.fields || [
            { key: 'first_name', label: 'First name', type: 'text', required: true },
            { key: 'last_name', label: 'Last name', type: 'text', required: true },
            { key: 'email', label: 'Email', type: 'email', required: true },
          ],
          pipeline_id: input.pipeline_id,
          stage_id: input.stage_id,
          create_opportunity: input.create_opportunity ?? true,
          opportunity_name: input.opportunity_name || input.name,
          submission_count: 0,
          updated_at: new Date().toISOString(),
          version: 1,
        } satisfies LeadForm
      : await crmApi.leadForms.create(workspace.id, input);
    setLeadForms((items) => [created, ...items]);
    return created;
  }

  async function publishLeadForm(formId: string) {
    if (!workspace) throw new Error('Choose a workspace first.');
    const current = leadForms.find((item) => item.id === formId);
    if (!current) throw new Error('Lead form not found.');
    const published = mode === 'demo'
      ? { ...current, status: 'published', updated_at: new Date().toISOString(), version: (current.version || 0) + 1 }
      : await crmApi.leadForms.publish(workspace.id, formId);
    setLeadForms((items) => items.map((item) => item.id === formId ? published : item));
    return published;
  }

  async function loadMessages(conversationId: string) {
    if (!workspace || messages[conversationId]) return;
    const loaded = mode === 'demo'
      ? demoMessages[conversationId] || []
      : await crmApi.conversations.messages(workspace.id, conversationId);
    setMessages((items) => ({ ...items, [conversationId]: loaded }));
  }

  async function createConversation(contactId: string, channel: Conversation['channel']) {
    if (!workspace) throw new Error('Choose a workspace first.');
    const contact = contacts.find((item) => item.id === contactId);
    if (!contact) throw new Error('Choose a contact first.');
    const created = mode === 'demo'
      ? {
          id: crypto.randomUUID(),
          contact_id: contactId,
          contact_name: `${contact.first_name} ${contact.last_name}`.trim(),
          company_name: contact.company_name,
          channel,
          status: 'open',
          unread_count: 0,
          last_message_preview: 'New sandbox conversation',
          last_message_at: new Date().toISOString(),
          consent_status: 'opted_in',
          sandbox: true,
          created_at: new Date().toISOString(),
        } satisfies Conversation
      : await crmApi.conversations.create(workspace.id, contactId, channel);
    setConversations((items) => [created, ...items]);
    setMessages((items) => ({ ...items, [created.id]: [] }));
    return created;
  }

  async function sendMessage(conversationId: string, body: string) {
    if (!workspace) throw new Error('Choose a workspace first.');
    const conversation = conversations.find((item) => item.id === conversationId);
    if (!conversation) throw new Error('Conversation not found.');
    if (conversation.consent_status === 'opted_out') throw new Error(`${conversation.channel.toUpperCase()} consent is opted out. Nothing was sent.`);
    const sent = mode === 'demo'
      ? {
          id: crypto.randomUUID(),
          conversation_id: conversationId,
          direction: 'outbound',
          channel: conversation.channel,
          body,
          status: 'sandboxed',
          sandbox: true,
          created_at: new Date().toISOString(),
        } satisfies ConversationMessage
      : await crmApi.conversations.send(workspace.id, conversationId, body, conversation.channel);
    setMessages((items) => ({ ...items, [conversationId]: [...(items[conversationId] || []), sent] }));
    setConversations((items) => items.map((item) => item.id === conversationId
      ? { ...item, last_message_preview: body, last_message_at: sent.created_at }
      : item));
    return sent;
  }

  async function createCalendar(
    input: Pick<Calendar, 'name' | 'slug' | 'timezone' | 'duration_minutes' | 'availability'> &
      Pick<Calendar, 'provider' | 'provider_calendar_id'>,
    idempotencyKey?: string,
  ) {
    if (!workspace) throw new Error('Choose a workspace first.');
    const created = mode === 'demo'
      ? {
          id: crypto.randomUUID(),
          ...input,
          public_id: input.slug,
          provider: input.provider || 'crm',
          provider_status: 'sandbox',
          created_at: new Date().toISOString(),
        } satisfies Calendar
      : await crmApi.calendars.create(workspace.id, input, idempotencyKey);
    setCalendars((items) => [created, ...items]);
    return created;
  }

  async function createWorkflow(input: { name: string; trigger: string; actions: WorkflowAction[] }) {
    if (!workspace) throw new Error('Choose a workspace first.');
    const created = mode === 'demo'
      ? {
          id: crypto.randomUUID(),
          name: input.name,
          trigger: input.trigger,
          actions: input.actions,
          status: 'draft',
          run_count: 0,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          version: 1,
        } satisfies Workflow
      : await crmApi.workflows.create(workspace.id, input as Pick<Workflow, 'name' | 'trigger' | 'actions'>);
    setWorkflows((items) => [created, ...items]);
    return created;
  }

  async function simulateWorkflow(workflowId: string) {
    if (!workspace) throw new Error('Choose a workspace first.');
    const workflow = workflows.find((item) => item.id === workflowId);
    if (!workflow) throw new Error('Workflow not found.');
    if (mode !== 'demo') return crmApi.workflows.simulate(workspace.id, workflowId, contacts[0]?.id);
    return {
      status: 'passed',
      estimated_cost_cents: workflow.actions.some((action) => action.type.includes('message')) ? 2 : 0,
      actions: workflow.actions.map((action) => ({
        type: action.type,
        status: 'mocked',
        detail: action.type === 'create_task' ? 'Task would be created.' : 'Provider side effect stayed in sandbox.',
      })),
    } satisfies WorkflowSimulation;
  }

  async function publishWorkflow(workflowId: string) {
    if (!workspace) throw new Error('Choose a workspace first.');
    const current = workflows.find((item) => item.id === workflowId);
    if (!current) throw new Error('Workflow not found.');
    const published = mode === 'demo'
      ? { ...current, status: 'published', version: (current.version || 0) + 1, updated_at: new Date().toISOString() }
      : await crmApi.workflows.publish(workspace.id, workflowId);
    setWorkflows((items) => items.map((item) => item.id === workflowId ? published : item));
    return published;
  }

  async function loadConsents(contactId: string) {
    if (!workspace) return [];
    if (consentsByContact[contactId]) return consentsByContact[contactId];
    const contactConversations = conversations.filter((item) => item.contact_id === contactId);
    const loaded = mode === 'demo'
      ? contactConversations.map((item) => ({
          id: `demo-consent-${item.id}`,
          contact_id: contactId,
          channel: item.channel === 'webchat' ? 'email' : item.channel as ConsentRecord['channel'],
          status: item.consent_status === 'opted_out' ? 'opted_out' : 'opted_in',
          source: 'Demo lead form',
          evidence: { note: 'Disclosure accepted during sample form submission.' },
          captured_at: new Date(Date.now() - day).toISOString(),
        } satisfies ConsentRecord))
      : await crmApi.consents.list(workspace.id, contactId);
    setConsentsByContact((items) => ({ ...items, [contactId]: loaded }));
    return loaded;
  }

  async function recordConsent(contactId: string, input: Pick<ConsentRecord, 'channel' | 'status' | 'source'> & Partial<ConsentRecord>) {
    if (!workspace) throw new Error('Choose a workspace first.');
    const recorded = mode === 'demo'
      ? {
          id: crypto.randomUUID(),
          contact_id: contactId,
          ...input,
          captured_at: new Date().toISOString(),
        } satisfies ConsentRecord
      : await crmApi.consents.record(workspace.id, contactId, input);
    setConsentsByContact((items) => ({
      ...items,
      [contactId]: [recorded, ...(items[contactId] || []).filter((item) => item.channel !== recorded.channel)],
    }));
    return recorded;
  }

  const value = useMemo<CRMContextValue>(
    () => ({
      mode,
      user,
      organization,
      membership,
      workspace,
      workspaces,
      contacts,
      pipelines,
      opportunities,
      tasks,
      invitations,
      leadForms,
      conversations,
      messages,
      calendars,
      appointments,
      workflows,
      consentsByContact,
      syncing,
      dataError,
      login,
      signup,
      logout,
      enterDemo,
      setWorkspace,
      refreshCore,
      createContact,
      createOpportunity,
      createTask,
      moveOpportunity,
      toggleTask,
      refreshAlpha,
      inviteMember,
      createLeadForm,
      publishLeadForm,
      loadMessages,
      createConversation,
      sendMessage,
      createCalendar,
      createWorkflow,
      simulateWorkflow,
      publishWorkflow,
      loadConsents,
      recordConsent,
    }),
    [mode, user, organization, membership, workspace, workspaces, contacts, pipelines, opportunities, tasks, invitations, leadForms, conversations, messages, calendars, appointments, workflows, consentsByContact, syncing, dataError],
  );

  return <CRMContext.Provider value={value}>{children}</CRMContext.Provider>;
}

export function useCRM() {
  const value = useContext(CRMContext);
  if (!value) throw new Error('useCRM must be used inside CRMProvider');
  return value;
}

export function preventDefault(handler: () => void) {
  return (event: FormEvent) => {
    event.preventDefault();
    handler();
  };
}
