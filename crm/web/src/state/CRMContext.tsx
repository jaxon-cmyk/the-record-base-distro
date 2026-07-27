import {
  createContext,
  type FormEvent,
  type PropsWithChildren,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { crmApi } from '../lib/api';
import type {
  Contact,
  Membership,
  MePayload,
  Opportunity,
  Organization,
  Pipeline,
  Task,
  User,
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
  syncing: boolean;
  dataError: string;
  login: (email: string, password: string) => Promise<void>;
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
};

const CRMContext = createContext<CRMContextValue | null>(null);

const now = new Date();
const day = 86_400_000;

const demoUser: User = { id: 'demo-user', email: 'alex@northstar.co', full_name: 'Alex Morgan' };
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
  const [syncing, setSyncing] = useState(false);
  const [dataError, setDataError] = useState('');

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      if (sessionStorage.getItem('crm_demo_session') === '1') {
        if (active) activateDemo();
        return;
      }
      try {
        const me = await crmApi.auth.me();
        if (!active) return;
        applyMe(me);
      } catch {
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
        crmApi.contacts.list(workspace.id),
        crmApi.pipelines.list(workspace.id),
        crmApi.opportunities.list(workspace.id),
        crmApi.tasks.list(workspace.id),
      ]);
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
      setDataError(error instanceof Error ? error.message : 'The workspace could not be synced.');
    } finally {
      setSyncing(false);
    }
  }

  useEffect(() => {
    if (workspace && (mode === 'authenticated' || mode === 'demo')) void refreshCore();
  }, [workspace?.id, mode]);

  function applyAuth(payload: {
    user: User;
    organization: Organization;
    workspace: Workspace;
    membership: Membership;
  }) {
    sessionStorage.removeItem('crm_demo_session');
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
    applyAuth(session);
    try {
      applyMe(await crmApi.auth.me(), session.workspace.id);
    } catch {
      // The authenticated primary workspace remains usable; a reload retries
      // the complete agency access graph through the refresh-aware /me call.
    }
  }

  async function signup(input: SignupInput) {
    applyAuth(await crmApi.auth.signup(input));
  }

  function activateDemo() {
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
    setMode('anonymous');
  }

  function setWorkspace(nextWorkspace: Workspace) {
    const access = organizationAccesses.find((entry) => entry.workspaces.some((item) => item.id === nextWorkspace.id));
    if (access) {
      setOrganization(access.organization);
      setMembership(access.membership);
    }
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
    }),
    [mode, user, organization, membership, workspace, workspaces, contacts, pipelines, opportunities, tasks, syncing, dataError],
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
