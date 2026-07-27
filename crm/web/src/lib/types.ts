export type ID = string;

export type User = {
  id: ID;
  email: string;
  full_name: string;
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

export type Membership = {
  id: ID;
  role: string;
  organization_id: ID;
  workspace_ids?: ID[];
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
};
