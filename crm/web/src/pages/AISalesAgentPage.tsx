import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  CircleDollarSign,
  KeyRound,
  LoaderCircle,
  Mail,
  MessageSquareText,
  Save,
  ShieldCheck,
  Sparkles,
  Target,
} from 'lucide-react';
import { Button, Modal, PageHeader, Pill } from '../components/UI';
import { crmApi } from '../lib/api';
import type { AIAgentRun, AIPolicy, AIUsageBudget, Membership } from '../lib/types';
import { useCRM } from '../state/CRMContext';

const demoPolicy: AIPolicy = {
  id: 'demo-ai-policy', workspace_id: 'demo', version: 1, mode: 'draft', kill_switch: false,
  business_name: 'Northstar Studio', business_summary: 'A customer growth and lifecycle consultancy.',
  offering_summary: 'Strategy, lifecycle campaigns, implementation, and ongoing optimization.',
  ideal_customer_profile: 'Growing service businesses with a clear customer acquisition goal.',
  tone: 'warm, consultative, direct, and concise',
  qualification_questions: ['What outcome matters most?', 'What timeline are you working toward?', 'Who is involved in the decision?'],
  prohibited_claims: ['Guaranteed revenue', 'Unsupported pricing or deadlines'], max_daily_runs: 50,
  provider: 'gemini', model: 'gemini-3.6-flash', provider_configured: true,
  created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
};

const demoBudget: AIUsageBudget = {
  id: 'demo-ai-budget',
  workspace_id: 'demo',
  period_start: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString(),
  period_end: new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1).toISOString(),
  version: 1,
  budget_cents: 15_000,
  spent_cents: 4_218,
  remaining_cents: 10_782,
  hard_limit: true,
  auto_replenish_cents: 0,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

const AI_BUDGET_READ_ROLES = new Set(['organization_owner', 'organization_admin', 'billing_admin', 'workspace_admin', 'operations', 'analyst']);
const AI_BUDGET_WRITE_ROLES = new Set(['organization_owner', 'organization_admin', 'billing_admin', 'workspace_admin']);

export function canReadAIUsageBudget(membership: Membership | null | undefined) {
  return Boolean(
    membership
    && (
      AI_BUDGET_READ_ROLES.has(membership.role)
      || membership.permissions?.includes('usage.read')
      || membership.permissions?.includes('billing.write')
    )
  );
}

export function canManageAIUsageBudget(membership: Membership | null | undefined) {
  return Boolean(
    membership
    && (
      AI_BUDGET_WRITE_ROLES.has(membership.role)
      || membership.permissions?.includes('billing.write')
    )
  );
}

export function parseBudgetDollars(value: string) {
  const normalized = value.trim();
  if (!/^(?:0|[1-9]\d{0,6})(?:\.\d{1,2})?$/.test(normalized)) return null;
  const [whole, fraction = ''] = normalized.split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return cents <= 100_000_000 ? cents : null;
}

function formatCents(cents: number) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

function lines(value: string) {
  return value.split('\n').map((item) => item.trim()).filter(Boolean);
}

function PolicyForm({ policy, saving, onCancel, onSave }: { policy: AIPolicy; saving: boolean; onCancel: () => void; onSave: (policy: AIPolicy) => Promise<void> }) {
  const [draft, setDraft] = useState(policy);
  return <Modal title="Train the Gemini sales agent" description="Give the agent verified business context. This configures its behavior; it does not fine-tune a public model or expose secrets." onClose={onCancel}>
    <form className="modal-form ai-training-form" onSubmit={(event) => { event.preventDefault(); void onSave(draft); }}>
      <label>Business name<input required value={draft.business_name} onChange={(event) => setDraft({ ...draft, business_name: event.target.value })} /></label>
      <label>What the business does<textarea required rows={3} value={draft.business_summary} onChange={(event) => setDraft({ ...draft, business_summary: event.target.value })} /></label>
      <label>Verified offers, boundaries, and pricing context<textarea required rows={4} value={draft.offering_summary} onChange={(event) => setDraft({ ...draft, offering_summary: event.target.value })} /></label>
      <label>Ideal customer profile<textarea rows={3} value={draft.ideal_customer_profile} onChange={(event) => setDraft({ ...draft, ideal_customer_profile: event.target.value })} /></label>
      <label>Sales voice<input required value={draft.tone} onChange={(event) => setDraft({ ...draft, tone: event.target.value })} /></label>
      <div className="form-row">
        <label>Qualification questions<textarea rows={5} value={draft.qualification_questions.join('\n')} onChange={(event) => setDraft({ ...draft, qualification_questions: lines(event.target.value) })} placeholder="One question per line" /></label>
        <label>Claims the agent must never make<textarea rows={5} value={draft.prohibited_claims.join('\n')} onChange={(event) => setDraft({ ...draft, prohibited_claims: lines(event.target.value) })} placeholder="One prohibited claim per line" /></label>
      </div>
      <label>Daily run cap<input type="number" min="1" max="10000" value={draft.max_daily_runs} onChange={(event) => setDraft({ ...draft, max_daily_runs: Number(event.target.value) })} /></label>
      <div className="integration-boundary"><ShieldCheck size={16} /><span>The Gemini key remains in the CRM server secret store. Prompts use tenant-scoped CRM evidence and every completed run is audited.</span></div>
      <div className="modal-form__actions"><Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? <><LoaderCircle className="spin" size={15} /> Saving…</> : <><Save size={15} /> Save agent training</>}</Button></div>
    </form>
  </Modal>;
}

function BudgetForm({ budget, saving, error, onCancel, onSave }: {
  budget: AIUsageBudget;
  saving: boolean;
  error: string;
  onCancel: () => void;
  onSave: (budgetCents: number) => Promise<void>;
}) {
  const [dollars, setDollars] = useState((budget.budget_cents / 100).toFixed(2));
  const [validationError, setValidationError] = useState('');
  return <Modal title="Adjust monthly AI budget" description="Set the maximum metered CRM provider spend Gemini may consume in this workspace this month." onClose={onCancel}>
    <form className="modal-form ai-budget-form" onSubmit={(event) => {
      event.preventDefault();
      const cents = parseBudgetDollars(dollars);
      if (cents === null) {
        setValidationError('Enter an amount from $0 to $1,000,000 with no more than two decimal places.');
        return;
      }
      setValidationError('');
      void onSave(cents);
    }}>
      <label>Monthly hard cap (USD)<input required autoFocus inputMode="decimal" min="0" max="1000000" step="0.01" type="number" value={dollars} onChange={(event) => setDollars(event.target.value)} /></label>
      <div className="ai-budget-modal-summary"><span>Spent this month<strong>{formatCents(budget.spent_cents)}</strong></span><span>Current remaining<strong>{formatCents(budget.remaining_cents)}</strong></span></div>
      <div className="integration-boundary"><ShieldCheck size={16} /><span>This is always a hard cap. Setting it to $0 blocks Gemini runs. It does not enable automatic replenishment or automatic spending.</span></div>
      {(validationError || error) && <div className="form-error">{validationError || error}</div>}
      <div className="modal-form__actions"><Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? <><LoaderCircle className="spin" size={15} /> Saving…</> : <><Save size={15} /> Save hard cap</>}</Button></div>
    </form>
  </Modal>;
}

export function AISalesAgentPage() {
  const { workspace, contacts, membership, mode } = useCRM();
  const [policy, setPolicy] = useState<AIPolicy | null>(mode === 'demo' ? demoPolicy : null);
  const [runs, setRuns] = useState<AIAgentRun[]>([]);
  const [budget, setBudget] = useState<AIUsageBudget | null>(mode === 'demo' ? demoBudget : null);
  const [loading, setLoading] = useState(mode !== 'demo');
  const [budgetLoading, setBudgetLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [budgetSaving, setBudgetSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [trainingOpen, setTrainingOpen] = useState(false);
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [error, setError] = useState('');
  const [budgetError, setBudgetError] = useState('');
  const [selectedRun, setSelectedRun] = useState<AIAgentRun | null>(null);
  const [request, setRequest] = useState({ contactId: contacts[0]?.id || '', task: 'observe' as 'observe' | 'draft', channel: 'email' as 'email' | 'sms', goal: 'Qualify this lead and recommend the most useful next step.' });
  const canReadBudget = mode === 'demo' || canReadAIUsageBudget(membership);
  const canManageBudget = mode === 'demo' || canManageAIUsageBudget(membership);

  useEffect(() => {
    if (!request.contactId && contacts[0]) setRequest((value) => ({ ...value, contactId: contacts[0].id }));
  }, [contacts, request.contactId]);

  useEffect(() => {
    let active = true;
    if (!workspace || mode !== 'authenticated') {
      if (mode === 'demo') {
        setPolicy(demoPolicy);
        setRuns([]);
        setBudget(demoBudget);
        setSelectedRun(null);
        setLoading(false);
        setBudgetLoading(false);
        setBudgetError('');
      }
      return () => { active = false; };
    }
    setPolicy(null); setRuns([]); setSelectedRun(null); setLoading(true); setError('');
    void Promise.all([crmApi.ai.policy(workspace.id), crmApi.ai.runs(workspace.id)]).then(([nextPolicy, nextRuns]) => {
      if (active) { setPolicy(nextPolicy); setRuns(nextRuns); }
    }).catch((loadError: unknown) => {
      if (active) setError(loadError instanceof Error ? loadError.message : 'Gemini sales agent could not be loaded.');
    }).finally(() => { if (active) setLoading(false); });
    if (canReadBudget) {
      setBudget(null); setBudgetLoading(true); setBudgetError('');
      void crmApi.ai.budget(workspace.id).then((nextBudget) => {
        if (active) setBudget(nextBudget);
      }).catch((loadError: unknown) => {
        if (active) setBudgetError(loadError instanceof Error ? loadError.message : 'AI usage budget could not be loaded.');
      }).finally(() => { if (active) setBudgetLoading(false); });
    } else {
      setBudget(null); setBudgetLoading(false); setBudgetError('');
    }
    return () => { active = false; };
  }, [canReadBudget, mode, workspace?.id]);

  const selectedContact = useMemo(() => contacts.find((item) => item.id === request.contactId), [contacts, request.contactId]);

  async function savePolicy(next: AIPolicy) {
    if (!workspace || !policy) return;
    if (mode === 'demo') { setPolicy({ ...next, version: next.version + 1, updated_at: new Date().toISOString() }); setTrainingOpen(false); return; }
    setSaving(true); setError('');
    try {
      const saved = await crmApi.ai.updatePolicy(workspace.id, {
        version: policy.version, mode: next.mode, kill_switch: next.kill_switch,
        business_name: next.business_name, business_summary: next.business_summary,
        offering_summary: next.offering_summary, ideal_customer_profile: next.ideal_customer_profile,
        tone: next.tone, qualification_questions: next.qualification_questions,
        prohibited_claims: next.prohibited_claims, max_daily_runs: next.max_daily_runs,
      });
      setPolicy(saved); setTrainingOpen(false);
    } catch (saveError) { setError(saveError instanceof Error ? saveError.message : 'AI policy could not be saved.'); }
    finally { setSaving(false); }
  }

  async function setMode(nextMode: AIPolicy['mode']) {
    if (!policy) return;
    await savePolicy({ ...policy, mode: nextMode });
  }

  async function toggleKillSwitch() {
    if (!policy) return;
    await savePolicy({ ...policy, kill_switch: !policy.kill_switch });
  }

  async function saveBudget(budgetCents: number) {
    if (!workspace || !budget || !canManageBudget) return;
    if (mode === 'demo') {
      setBudget({
        ...budget,
        version: budget.version + 1,
        budget_cents: budgetCents,
        remaining_cents: Math.max(0, budgetCents - budget.spent_cents),
        updated_at: new Date().toISOString(),
      });
      setBudgetError('');
      setBudgetOpen(false);
      return;
    }
    setBudgetSaving(true); setBudgetError('');
    try {
      const saved = await crmApi.ai.updateBudget(workspace.id, {
        version: budget.version,
        budget_cents: budgetCents,
        hard_limit: true,
      });
      setBudget(saved); setBudgetOpen(false);
    } catch (saveError) {
      setBudgetError(saveError instanceof Error ? saveError.message : 'AI usage budget could not be saved.');
    } finally {
      setBudgetSaving(false);
    }
  }

  async function runAgent() {
    if (!workspace || !policy || !selectedContact) return;
    setRunning(true); setError(''); setSelectedRun(null);
    try {
      if (mode === 'demo') {
        const result: AIAgentRun = {
          id: crypto.randomUUID(), workspace_id: workspace.id, contact_id: selectedContact.id,
          provider: 'gemini', model: policy.model, mode: policy.mode, task: request.task,
          channel: request.channel, goal: request.goal, status: 'completed', input_tokens: 184,
          output_tokens: 92, total_tokens: 276, created_at: new Date().toISOString(),
          output: { summary: `${selectedContact.first_name} is a promising lead, but decision timing and desired outcome still need confirmation.`, lead_score: 68, qualification_state: 'nurture', next_best_action: 'Ask one outcome-focused question and offer a short discovery call.', draft_message: request.task === 'draft' ? `Hi ${selectedContact.first_name}, thanks for your interest. What customer outcome matters most to your team right now? If useful, we can map the next step together on a short call.` : null, qualification_questions: ['What outcome matters most?', 'What timeline are you working toward?'], evidence: ['CRM lead status', 'Company and opportunity context'], risk_flags: ['Budget and authority are not confirmed'], requires_human_approval: true },
        };
        setRuns((items) => [result, ...items]); setSelectedRun(result); return;
      }
      const result = await crmApi.ai.runSalesAgent(workspace.id, { contact_id: selectedContact.id, task: request.task, channel: request.channel, goal: request.goal });
      setRuns((items) => [result, ...items.filter((item) => item.id !== result.id)]); setSelectedRun(result);
      if (canReadBudget) {
        const refreshedBudget = await crmApi.ai.budget(workspace.id).catch(() => null);
        if (refreshedBudget) setBudget(refreshedBudget);
      }
    } catch (runError) { setError(runError instanceof Error ? runError.message : 'Gemini could not complete the sales analysis.'); }
    finally { setRunning(false); }
  }

  if (loading) return <div className="ai-loading"><LoaderCircle className="spin" size={22} /> Loading the Gemini sales agent…</div>;
  if (!policy) return <div className="ai-sales-page"><PageHeader eyebrow="GEMINI SALES AGENT" title="AI control room" description="The sales-agent policy could not be loaded." /><section className="ai-setup-banner"><AlertTriangle size={20} /><div><strong>Gemini setup is incomplete</strong><p>{error || 'Run the CRM migration and restart the API, then try again.'}</p></div><Button variant="secondary" onClick={() => window.location.reload()}>Retry</Button></section></div>;
  const budgetAllowsRun = !canReadBudget || Boolean(budget && budget.remaining_cents > 0);
  const readyToRun = policy.provider_configured && !policy.kill_switch && budgetAllowsRun && Boolean(selectedContact) && Boolean(request.goal.trim()) && !(request.task === 'draft' && policy.mode === 'observe');
  const budgetPercent = budget?.budget_cents ? Math.min(100, Math.round((budget.spent_cents / budget.budget_cents) * 100)) : 0;
  return <div className="ai-sales-page">
    <PageHeader eyebrow="GEMINI SALES AGENT" title="AI control room" description="Ground Gemini in your CRM, qualify leads, and prepare consent-aware outreach for human review." actions={<Pill tone={policy.kill_switch ? 'rose' : policy.provider_configured ? 'green' : 'amber'}><span className="pulse-dot" /> {policy.kill_switch ? 'All AI paused' : policy.provider_configured ? `${policy.mode} mode · Gemini ready` : 'Gemini setup required'}</Pill>} />
    {error && <div className="toast-error" onClick={() => setError('')}>{error}</div>}
    {!policy.provider_configured && <section className="ai-setup-banner"><KeyRound size={20} /><div><strong>Connect a CRM-only Gemini key</strong><p>Open Integrations → Google Gemini to verify and encrypt a workspace-only key, or ask the platform owner to configure a dedicated CRM platform key. The CRM never reads a TRB Gemini credential.</p></div><Pill tone="amber">Gemini not connected</Pill></section>}
    <section className="ai-control-grid">
      <article className="panel ai-mode-panel"><span className="eyebrow">WORKSPACE MODE</span><h2>Choose the autonomy boundary</h2><p>Gemini never sends from this screen. Drafts always require human review, and consent is checked before generation.</p><div className="mode-options">{[
        { name: 'observe', label: 'Observe', text: 'Score leads and recommend next moves.', icon: Activity },
        { name: 'draft', label: 'Draft', text: 'Prepare one-to-one outreach for review.', icon: Sparkles },
        { name: 'autopilot', label: 'Autopilot', text: 'Policy-ready; external actions still remain approval-gated.', icon: Bot },
      ].map(({ name, label, text, icon: Icon }) => <button key={name} disabled={saving} onClick={() => void setMode(name as AIPolicy['mode'])} className={policy.mode === name ? 'selected' : ''}><span><Icon size={18} /></span><div><strong>{label}</strong><small>{text}</small></div>{policy.mode === name && <CheckCircle2 size={18} />}</button>)}</div></article>
      <article className="panel ai-usage-budget-card"><header><div><span className="eyebrow">MONTHLY AI BUDGET</span><h2>{budget ? formatCents(budget.budget_cents) : 'Spend control'}</h2></div><span className="ai-budget-icon"><CircleDollarSign size={20} /></span></header>
        {budgetLoading ? <div className="ai-budget-loading"><LoaderCircle className="spin" size={16} /> Loading current usage…</div> : canReadBudget && budget ? <>
          <div className="ai-budget-progress" role="progressbar" aria-label="AI budget used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={budgetPercent}><span style={{ width: `${budgetPercent}%` }} /></div>
          <div className="ai-budget-figures"><span>Spent<strong>{formatCents(budget.spent_cents)}</strong></span><span>Remaining<strong>{formatCents(budget.remaining_cents)}</strong></span></div>
          <p>{budget.budget_cents === 0 ? 'Gemini is blocked until an admin explicitly sets a cap.' : `Hard cap active · ${budgetPercent}% used · no auto-replenishment`}</p>
          {budgetError && <div className="form-error">{budgetError}</div>}
          {canManageBudget ? <Button variant="secondary" size="sm" onClick={() => { setBudgetError(''); setBudgetOpen(true); }}>Adjust budget</Button> : <Pill tone="neutral">View only</Pill>}
        </> : <div className="ai-budget-restricted"><ShieldCheck size={18} /><p>{budgetError || 'Budget details are available to teammates with usage access.'}</p></div>}
      </article>
      <article className="panel ai-training-card"><header><div><span className="eyebrow">SALES PLAYBOOK</span><h2>{policy.business_name || 'Agent training needed'}</h2></div><Pill tone={policy.business_summary && policy.offering_summary ? 'green' : 'amber'}>{policy.business_summary && policy.offering_summary ? 'Grounded' : 'Incomplete'}</Pill></header><p>{policy.offering_summary || 'Add verified offers, ideal customers, qualification questions, voice, and prohibited claims.'}</p><dl><div><dt>Voice</dt><dd>{policy.tone}</dd></div><div><dt>Qualification prompts</dt><dd>{policy.qualification_questions.length}</dd></div><div><dt>Daily hard cap</dt><dd>{policy.max_daily_runs} runs</dd></div></dl><Button variant="secondary" onClick={() => setTrainingOpen(true)}><Target size={15} /> Configure sales training</Button></article>
      <article className={`panel kill-switch-card ${policy.kill_switch ? 'is-active' : ''}`}><div><span><AlertTriangle size={20} /></span><div><h3>Workspace kill switch</h3><p>Immediately stop every new Gemini run in this workspace.</p></div></div><button className={`toggle ${policy.kill_switch ? 'on' : ''}`} onClick={() => void toggleKillSwitch()} disabled={saving} aria-label="Toggle AI kill switch"><span /></button></article>
    </section>
    <section className="ai-sales-workbench">
      <article className="panel ai-agent-runner"><header><div><span className="eyebrow">LIVE CRM ANALYSIS</span><h2>Run the sales agent</h2></div><Pill tone="purple">{policy.model}</Pill></header><div className="form-row"><label>Lead<select value={request.contactId} onChange={(event) => setRequest({ ...request, contactId: event.target.value })}><option value="">Choose a contact</option>{contacts.map((contact) => <option key={contact.id} value={contact.id}>{`${contact.first_name} ${contact.last_name}`.trim()} {contact.company_name ? `· ${contact.company_name}` : ''}</option>)}</select></label><label>Task<select value={request.task} onChange={(event) => setRequest({ ...request, task: event.target.value as 'observe' | 'draft' })}><option value="observe">Analyze only</option><option value="draft">Analyze + draft outreach</option></select></label><label>Channel<select value={request.channel} onChange={(event) => setRequest({ ...request, channel: event.target.value as 'email' | 'sms' })}><option value="email">Email</option><option value="sms">SMS</option></select></label></div><label>Sales goal<textarea rows={3} value={request.goal} onChange={(event) => setRequest({ ...request, goal: event.target.value })} /></label><div className="ai-run-boundary"><ShieldCheck size={16} /><span>{request.task === 'draft' ? `${request.channel.toUpperCase()} opt-in must be recorded. The result is a draft only.` : 'Observe mode can analyze CRM evidence without preparing outreach.'}</span></div><Button onClick={() => void runAgent()} disabled={!readyToRun || running}>{running ? <><LoaderCircle className="spin" size={16} /> Gemini is analyzing…</> : <><Sparkles size={16} /> Run Gemini sales agent</>}</Button></article>
      <article className="panel ai-agent-result"><header><div><span className="eyebrow">LATEST RESULT</span><h2>{selectedRun?.output ? `${selectedRun.output.lead_score}/100 lead score` : 'Ready for a grounded result'}</h2></div>{selectedRun?.output && <Pill tone={selectedRun.output.qualification_state === 'qualified' ? 'green' : 'purple'}>{selectedRun.output.qualification_state}</Pill>}</header>{selectedRun?.output ? <><p className="ai-result-summary">{selectedRun.output.summary}</p><div className="ai-next-action"><Target size={17} /><span><small>Next best action</small><strong>{selectedRun.output.next_best_action}</strong></span></div>{selectedRun.output.draft_message && <div className="ai-draft-message"><header><Mail size={15} /><strong>Draft for human approval</strong></header><p>{selectedRun.output.draft_message}</p></div>}<div className="ai-evidence"><strong>Evidence used</strong>{selectedRun.output.evidence.map((item) => <span key={item}><CheckCircle2 size={13} /> {item}</span>)}</div>{selectedRun.output.risk_flags.length > 0 && <div className="ai-risk-flags"><strong>Review before acting</strong>{selectedRun.output.risk_flags.map((item) => <span key={item}><AlertTriangle size={13} /> {item}</span>)}</div>}<small>{selectedRun.total_tokens.toLocaleString()} tokens · Audited · No external action executed</small></> : <div className="ai-empty-result"><MessageSquareText size={30} /><strong>Select a real CRM lead</strong><p>Gemini receives only that workspace’s evidence and your verified sales playbook.</p></div>}</article>
    </section>
    <section className="panel ai-run-log"><header className="panel__header"><div><span className="eyebrow">RECENT RUNS</span><h2>Auditable Gemini activity</h2></div><Pill tone="neutral">{runs.length} shown</Pill></header>{runs.length ? runs.map((run) => <button className="ai-run-row" key={run.id} onClick={() => setSelectedRun(run)}><span className="run-icon"><Bot size={16} /></span><div><strong>{run.output?.summary || run.goal}</strong><p>{run.task} · {run.channel} · {run.model}</p></div><Pill tone={run.status === 'completed' ? 'green' : run.status === 'failed' ? 'rose' : 'amber'}>{run.status}</Pill><small>{new Date(run.created_at).toLocaleString()}</small></button>) : <div className="ai-empty-runs">No Gemini runs yet. Start with Analyze only.</div>}</section>
    {trainingOpen && <PolicyForm policy={policy} saving={saving} onCancel={() => setTrainingOpen(false)} onSave={savePolicy} />}
    {budgetOpen && budget && <BudgetForm budget={budget} saving={budgetSaving} error={budgetError} onCancel={() => { setBudgetError(''); setBudgetOpen(false); }} onSave={saveBudget} />}
  </div>;
}
