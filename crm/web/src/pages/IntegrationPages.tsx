import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Cloud,
  Code2,
  CreditCard,
  Database,
  KeyRound,
  LockKeyhole,
  Mail,
  MessageSquareText,
  Phone,
  PlugZap,
  RefreshCw,
  Search,
  Sparkles,
  ShieldCheck,
  TestTube2,
  Unplug,
  Webhook,
} from 'lucide-react';
import { useCRM } from '../state/CRMContext';
import { crmApi } from '../lib/api';
import type { IntegrationStatus } from '../lib/types';
import { PageHeader, Pill } from '../components/UI';

const integrations = [
  { id: 'stripe-billing', name: 'Stripe Billing', group: 'Platform billing', text: 'CRM plans, hosted Checkout, Customer Portal, invoices, and subscription lifecycle.', icon: CreditCard, status: 'API-backed', tone: 'green', functional: true },
  { id: 'stripe-connect', name: 'Stripe Connect', group: 'Customer payments', text: 'Workspace merchant onboarding, invoices, payouts, refunds, and agency resale.', icon: CreditCard, status: 'Next phase', tone: 'purple', functional: false },
  { id: 'twilio', name: 'Twilio', group: 'Messaging & voice', text: 'SMS, MMS, voice, voicemail, and workspace-isolated phone numbers.', icon: Phone, status: 'Preview', tone: 'neutral', functional: false },
  { id: 'resend', name: 'Resend', group: 'Email', text: 'Managed sending domains, campaigns, transactional mail, and inbound routing.', icon: Mail, status: 'Preview', tone: 'neutral', functional: false },
  { id: 'google', name: 'Google Calendar', group: 'Calendar connection', text: 'Live OAuth, free/busy protection, and automatic booking events with guest invitations. Gmail sync remains planned.', icon: CalendarDays, status: 'Primary connector', tone: 'purple', functional: true },
  { id: 'microsoft', name: 'Microsoft 365', group: 'Email & calendar', text: 'Outlook mail, calendars, teams, and room resources.', icon: Cloud, status: 'Preview', tone: 'neutral', functional: false },
  { id: 'meta', name: 'Meta Business', group: 'Social messaging', text: 'WhatsApp, Instagram, and Facebook conversations.', icon: MessageSquareText, status: 'Approval needed', tone: 'amber', functional: false },
  { id: 'gemini', name: 'Google Gemini', group: 'AI sales agent', text: 'Tenant-grounded lead analysis, qualification, next-best actions, and consent-aware outreach drafts.', icon: Sparkles, status: 'API-backed', tone: 'green', functional: true },
  { id: 'api', name: 'Open API', group: 'Developer platform', text: 'Granular API keys, OAuth apps, signed webhooks, and replay.', icon: Code2, status: 'Pro', tone: 'purple', functional: false },
  { id: 'storage', name: 'S3-compatible storage', group: 'Files & data', text: 'A secure object namespace for imports, exports, media, and customer files.', icon: Database, status: 'Infrastructure', tone: 'neutral', functional: false },
] as const;

const guides: Record<string, { title: string; intro: string; requirements: string[]; steps: string[]; boundary: string }> = {
  'stripe-billing': {
    title: 'Connect CRM subscription billing',
    intro: 'Stripe Billing is wired through secure server endpoints. Customers never enter card details into CRM itself.',
    requirements: ['A dedicated CRM Stripe account with test mode available; live approval is required before launch', 'Server-side restricted Stripe key', 'Webhook signing secret', 'Starter, Pro, and Agency Price IDs'],
    steps: ['Create recurring Prices in Stripe for each monthly and annual plan.', 'Add the restricted key, Price IDs, and webhook secret to the CRM server secret store.', 'Register the CRM Stripe webhook URL and enable the required subscription and invoice events.', 'Run test-mode Checkout, Portal, renewal, failed-payment, and cancellation journeys.', 'Switch the CRM environment to live credentials and verify a real low-risk subscription.'],
    boundary: 'Secret keys and webhook secrets belong in the server secret store—never in this browser screen.',
  },
  'stripe-connect': {
    title: 'Connect workspace customer payments',
    intro: 'Stripe Connect is separate from the CRM’s own SaaS subscription. It will let each workspace act as merchant of record.',
    requirements: ['Connect platform approval', 'Accounts v2 platform configuration', 'Hosted onboarding return URLs', 'Workspace merchant policies'],
    steps: ['Configure the platform and merchant responsibilities in Stripe.', 'Use Stripe-hosted onboarding for every workspace merchant.', 'Verify account capabilities before enabling payment links or invoices.', 'Route events into the workspace-isolated webhook adapter.', 'Test refunds, disputes, payouts, and disconnected-account recovery.'],
    boundary: 'This connector is a documented preview; it does not create connected accounts in the external alpha.',
  },
  twilio: {
    title: 'Connect messaging and voice', intro: 'Each workspace receives an isolated Twilio subaccount and purpose-specific Messaging Service.',
    requirements: ['Twilio ISV account', 'Business verification', 'A2P campaign approval', 'Workspace consent policy'],
    steps: ['Complete platform and brand verification.', 'Create a subaccount for the workspace.', 'Register messaging use cases and numbers.', 'Add signed status and inbound webhooks.', 'Send sandbox fixtures, then a controlled live test.'],
    boundary: 'Outbound messaging remains preview-only until provider verification and consent enforcement pass.',
  },
  resend: {
    title: 'Connect managed email', intro: 'Resend will handle sending domains, delivery events, transactional mail, and inbound routing.',
    requirements: ['A dedicated sending domain', 'DNS access', 'Resend restricted key', 'DMARC and suppression policy'],
    steps: ['Add the sending domain in Resend.', 'Publish SPF, DKIM, and DMARC records.', 'Store the provider key in the server secret store.', 'Register signed delivery and inbound webhooks.', 'Warm the domain gradually and monitor bounces.'],
    boundary: 'No email provider call is made by the current alpha workspace.',
  },
  google: {
    title: 'Connect Google Calendar', intro: 'The live Google OAuth flow authorizes scheduling without asking a workspace user for a password or secret. Linked booking calendars check Google availability and create guest invitations automatically.',
    requirements: ['A Google Cloud project owned by the CRM platform', 'OAuth consent screen and exact CRM callback URL', 'CRM Google client ID and secret stored only on the API server', 'Calendar event and free/busy permissions approved on the consent screen'],
    steps: ['The platform owner configures the Google OAuth client and callback URL on the CRM API.', 'A workspace admin selects Connect Google below and approves the requested calendar permissions.', 'The CRM verifies OAuth state, exchanges the code server-side, and stores the encrypted workspace connection.', 'Select Test connection to verify the account and list calendars, then choose a writable calendar when creating a booking calendar.', 'New bookings check Google free/busy and start a durable Google event-and-invitation job; each appointment shows synced, pending, conflict, or action-needed status.'],
    boundary: 'Google free/busy checks and automatic booking-event invitations are live for linked calendars. Provider-side edits, cancellations, incremental sync, and watch-channel renewal are still planned; Disconnect revokes the provider grant and removes stored tokens.',
  },
  microsoft: {
    title: 'Connect Microsoft 365', intro: 'Microsoft Graph will sync authorized Outlook mailboxes, calendars, and resources.',
    requirements: ['Microsoft Entra app', 'Tenant consent policy', 'Exact redirect URLs', 'Minimum Graph permissions'],
    steps: ['Register staging and production applications.', 'Configure OAuth redirects and secrets server-side.', 'Approve only required delegated scopes.', 'Connect a test mailbox and calendar.', 'Validate change-notification renewal and revocation.'],
    boundary: 'OAuth connection controls are preview-only in external alpha.',
  },
  meta: {
    title: 'Connect Meta Business messaging', intro: 'Meta approval is required before WhatsApp, Instagram, or Facebook conversations can go live.',
    requirements: ['Verified Meta business', 'Approved Meta application', 'Channel assets', 'Privacy and deletion URLs'],
    steps: ['Verify the business and app.', 'Request the required messaging permissions.', 'Connect approved business assets.', 'Register and verify webhooks.', 'Test assignments, opt-outs, and failure recovery.'],
    boundary: 'Meta channels remain disabled until platform and business approvals are complete.',
  },
  gemini: {
    title: 'Connect the Gemini sales agent',
    intro: 'Gemini runs only through the CRM API, using a restricted server-side key and tenant-scoped CRM evidence.',
    requirements: ['A separate CRM-only Google Cloud project', 'A restricted Gemini API key stored only in the CRM server secret store', 'Provider billing alerts and conservative quotas', 'A workspace sales playbook and recorded channel consent'],
    steps: ['Create a Gemini key dedicated to this CRM and restrict it to the Gemini API.', 'Store it as CRM_GEMINI_API_KEY only in the CRM server environment.', 'Keep the stable CRM_GEMINI_MODEL default or deliberately select another approved stable model.', 'Deploy only the CRM API and confirm this card reports Ready to connect.', 'Train the workspace sales playbook, run Analyze only, then test a consent-aware draft with a non-customer test contact.'],
    boundary: 'The CRM never reads The Record Base credentials or sends CRM evidence through The Record Base. Gemini still cannot send, book, change records, or bypass the workspace kill switch.',
  },
  api: {
    title: 'Connect your own systems', intro: 'The public API and signed webhooks will connect CRM records and events to trusted internal tools.',
    requirements: ['Pro or higher plan', 'Least-privilege API scopes', 'HTTPS webhook receiver', 'Replay-safe event handling'],
    steps: ['Create a narrowly scoped API credential.', 'Register an HTTPS webhook receiver.', 'Verify every webhook signature.', 'Deduplicate events by immutable event ID.', 'Use the inspector to replay safe test events before going live.'],
    boundary: 'API credential management and the webhook inspector are preview modules.',
  },
  storage: {
    title: 'Connect object storage', intro: 'Files and immutable data artifacts use a dedicated tenant namespace in S3-compatible storage.',
    requirements: ['S3-compatible bucket', 'Encryption enabled', 'Lifecycle policy', 'Least-privilege service identity'],
    steps: ['Create separate buckets or namespaces by environment.', 'Grant only required object operations.', 'Configure encryption and retention rules.', 'Verify signed upload and download expiry.', 'Test export, deletion, and isolated restore.'],
    boundary: 'Storage is infrastructure-managed and never asks workspace users to paste a secret into the browser.',
  },
};

type StatusContext = {
  mode: 'loading' | 'anonymous' | 'authenticated' | 'demo';
  loading: boolean;
  error: boolean;
  fallback: string;
};

export function integrationDisplayStatus(status: IntegrationStatus | undefined, context: StatusContext) {
  if (context.mode === 'demo') return { label: 'Demo preview', tone: 'neutral' as const };
  if (!status) {
    if (context.loading) return { label: 'Checking…', tone: 'neutral' as const };
    if (context.error) return { label: 'Status unavailable', tone: 'amber' as const };
    return { label: 'Not reported', tone: 'neutral' as const };
  }
  if (status.connection_status === 'connected') return { label: 'Connected', tone: 'green' as const };
  if (status.connection_status === 'degraded') return { label: 'Needs attention', tone: 'amber' as const };
  if (status.connection_status === 'pending') return { label: 'Pending approval', tone: 'amber' as const };
  if (!status.platform_configured) return { label: 'Platform setup needed', tone: 'amber' as const };
  if (status.implementation === 'live') return { label: 'Server ready', tone: 'purple' as const };
  if (status.implementation === 'foundation') return { label: 'Foundation configured', tone: 'neutral' as const };
  return { label: 'Setup recorded', tone: 'neutral' as const };
}

export function isAllowedGoogleAuthorizationUrl(value: string) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' && parsed.hostname === 'accounts.google.com';
  } catch {
    return false;
  }
}

function readableDate(value?: string | null) {
  if (!value) return 'Not checked yet';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? 'Unavailable' : parsed.toLocaleString();
}

export function IntegrationsPage() {
  const { workspace, mode } = useCRM();
  const [searchParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('google');
  const [statuses, setStatuses] = useState<Record<string, IntegrationStatus>>({});
  const [statusError, setStatusError] = useState('');
  const [loadingStatuses, setLoadingStatuses] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [action, setAction] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionNotice, setActionNotice] = useState('');
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  useEffect(() => {
    let active = true;
    setStatuses({});
    setStatusError('');
    if (!workspace || mode !== 'authenticated') {
      setLoadingStatuses(false);
      return () => { active = false; };
    }
    setLoadingStatuses(true);
    void crmApi.integrations.list(workspace.id).then((items) => {
      if (active) setStatuses(Object.fromEntries(items.map((item) => [item.provider, item])));
    }).catch((error: unknown) => {
      if (active) {
        setStatuses({});
        setStatusError(error instanceof Error ? error.message : 'Integration status is unavailable.');
      }
    }).finally(() => {
      if (active) setLoadingStatuses(false);
    });
    return () => { active = false; };
  }, [mode, workspace?.id, refreshKey]);

  useEffect(() => {
    setAction('');
    setActionError('');
    setActionNotice('');
    setConfirmDisconnect(false);
  }, [workspace?.id]);

  useEffect(() => {
    if (searchParams.get('provider') === 'google') setSelected('google');
  }, [searchParams]);

  const normalizedQuery = query.trim().toLowerCase();
  const visible = useMemo(() => integrations.filter((item) => `${item.name} ${item.group} ${item.text}`.toLowerCase().includes(normalizedQuery)), [normalizedQuery]);
  useEffect(() => {
    if (visible.length && !visible.some((item) => item.id === selected)) setSelected(visible[0].id);
  }, [selected, visible]);

  const guide = guides[selected];
  const selectedDefinition = integrations.find((item) => item.id === selected);
  const selectedStatus = statuses[selected];
  const connectedCount = Object.values(statuses).filter((item) => item.connection_status === 'connected').length;
  const readyCount = Object.values(statuses).filter((item) => item.platform_configured).length;
  const implementationLabel = (implementation: IntegrationStatus['implementation']) => ({
    live: 'live connector',
    foundation: 'server foundation',
    setup_only: 'setup guide only',
  }[implementation]);

  async function runGoogleAction(nextAction: 'connect' | 'test' | 'disconnect') {
    if (!workspace || mode !== 'authenticated') return;
    setAction(nextAction);
    setActionError('');
    setActionNotice('');
    try {
      if (nextAction === 'connect') {
        const session = await crmApi.integrations.authorizeGoogle(workspace.id);
        if (!isAllowedGoogleAuthorizationUrl(session.authorization_url)) throw new Error('The CRM API returned an invalid Google authorization URL.');
        window.location.assign(session.authorization_url);
        return;
      }
      if (nextAction === 'test') {
        const result = await crmApi.integrations.testGoogle(workspace.id);
        const writableCount = result.calendars.filter((calendar) => calendar.access_role === 'owner' || calendar.access_role === 'writer').length;
        setActionNotice(`Google connection passed. ${writableCount} writable calendar${writableCount === 1 ? '' : 's'} found${result.account_hint ? ` for ${result.account_hint}` : ''}.`);
      } else {
        const result = await crmApi.integrations.disconnectGoogle(workspace.id);
        setActionNotice(result.revoked ? 'Google access was revoked and the workspace connection was removed.' : 'The workspace connection was removed. Google reported that the grant was already inactive.');
        setConfirmDisconnect(false);
      }
      setRefreshKey((value) => value + 1);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : `Google ${nextAction} failed.`);
    } finally {
      setAction('');
    }
  }

  const statusSummary = mode === 'demo'
    ? { label: 'Demo setup', tone: 'neutral' as const }
    : loadingStatuses
      ? { label: 'Checking status…', tone: 'neutral' as const }
      : statusError
        ? { label: 'Status unavailable', tone: 'amber' as const }
        : { label: `${connectedCount} connected · ${readyCount} configured`, tone: connectedCount ? 'green' as const : 'purple' as const };

  const googleConnected = selectedStatus?.connection_status === 'connected' || selectedStatus?.connection_status === 'degraded';
  const googleCanConnect = mode === 'authenticated' && selectedStatus?.platform_configured && !loadingStatuses && !statusError;
  const googleCardStatus = statuses.google;
  const googleCardConnected = googleCardStatus?.connection_status === 'connected' || googleCardStatus?.connection_status === 'degraded';
  const googleCardCanAct = mode === 'authenticated' && Boolean(googleCardStatus?.platform_configured) && !loadingStatuses && !statusError;
  const googleCallbackStatus = searchParams.get('provider') === 'google' ? searchParams.get('status') : null;
  const googleCallbackCode = googleCallbackStatus === 'error' ? searchParams.get('code') : null;
  const googleCallbackError = googleCallbackCode === 'google_account_switch_requires_disconnect'
    ? 'This workspace is already linked to another Google account. Disconnect it first, then connect the new account.'
    : googleCallbackCode === 'google_account_identity_missing'
      ? 'The existing Google connection needs to be disconnected before it can be replaced safely.'
      : 'Google did not connect. Review the server OAuth configuration, then try the provider-hosted consent flow again.';

  return <div className="integrations-page">
    <PageHeader eyebrow="CONNECTED PLATFORM" title="Integration setup center" description={mode === 'demo' ? 'Explore provider setup guides in a clearly marked demo. No external accounts are connected.' : 'Verified server readiness, workspace connection state, and supported provider controls.'} actions={<Pill tone={statusSummary.tone}><PlugZap size={13} /> {statusSummary.label}</Pill>} />
    {statusError && <div className="integration-boundary integration-boundary--action"><ShieldCheck size={16} /><span>Provider status could not be loaded: {statusError}</span><button className="button button--secondary button--sm" onClick={() => setRefreshKey((value) => value + 1)} disabled={loadingStatuses}><RefreshCw size={14} /> Retry</button></div>}
    {actionError && <div className="integration-boundary integration-boundary--action"><ShieldCheck size={16} /><span>{actionError}</span><button onClick={() => setActionError('')} className="button button--ghost button--sm">Dismiss</button></div>}
    {googleCallbackStatus === 'error' && <div className="integration-boundary"><ShieldCheck size={16} /><span>{googleCallbackError}</span></div>}
    {googleCallbackStatus === 'connected' && !actionNotice && <div className="integration-success"><CheckCircle2 size={16} /><span>Google returned successfully. The live workspace status below confirms whether the connection was stored.</span></div>}
    {actionNotice && <div className="integration-success"><CheckCircle2 size={16} /><span>{actionNotice}</span><button onClick={() => setActionNotice('')}>Dismiss</button></div>}
    <section className="connection-architecture"><div><span><LockKeyhole size={18} /></span><div><strong>Browser</strong><small>No provider secrets</small></div></div><ChevronRight size={17} /><div><span><ShieldCheck size={18} /></span><div><strong>CRM API</strong><small>Authorization + audit</small></div></div><ChevronRight size={17} /><div><span><Webhook size={18} /></span><div><strong>Provider adapter</strong><small>Retries + signatures</small></div></div><ChevronRight size={17} /><div><span><CheckCircle2 size={18} /></span><div><strong>Workspace</strong><small>Normalized activity</small></div></div></section>
    <section className="integration-quickstart panel"><header><div><span className="eyebrow">CONNECTION ORDER</span><h2>Bring services online safely</h2></div><Pill tone="green">Server-first setup</Pill></header><ol>{[['1', 'Provision secrets', 'Platform owner stores restricted credentials in the CRM server secret store.'], ['2', 'Authorize', 'Use provider-hosted OAuth or onboarding whenever available.'], ['3', 'Verify events', 'Register signed webhooks, deduplication, retries, and health checks.'], ['4', 'Test then activate', 'Pass sandbox fixtures and one controlled end-to-end journey.']].map(([number, title, text]) => <li key={number}><span>{number}</span><div><strong>{title}</strong><p>{text}</p></div></li>)}</ol></section>
    <div className="integration-toolbar"><label className="search-field"><Search size={15} /><input aria-label="Search integrations" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search providers and capabilities…" /></label><div>{mode === 'authenticated' && <button className="button button--ghost button--sm" onClick={() => setRefreshKey((value) => value + 1)} disabled={loadingStatuses}><RefreshCw className={loadingStatuses ? 'spin' : ''} size={14} /> Refresh status</button>}<span><ShieldCheck size={14} /> Secrets are never entered in this UI</span></div></div>
    <div className="integration-setup-layout"><div>{visible.length ? <div className="integration-grid integration-grid--selectable">{visible.map(({ icon: Icon, ...item }) => { const live = statuses[item.id]; const display = integrationDisplayStatus(live, { mode, loading: loadingStatuses, error: Boolean(statusError), fallback: item.status }); return <article key={item.id} className={selected === item.id ? 'selected' : ''}><header><span className="integration-icon"><Icon size={22} /></span><Pill tone={display.tone}>{display.label}</Pill></header><span className="eyebrow">{item.group.toUpperCase()}</span><h3>{item.name}</h3><p>{item.text}</p><footer><span>{live ? <>{live.connection_status === 'connected' ? <CheckCircle2 size={14} /> : <TestTube2 size={14} />} {live.platform_configured ? 'Platform configured' : 'Platform configuration needed'} · {implementationLabel(live.implementation)}</> : mode === 'demo' ? <><TestTube2 size={14} /> Demonstration only</> : loadingStatuses ? <><RefreshCw className="spin" size={14} /> Verifying server state</> : <><TestTube2 size={14} /> No verified readiness</>}</span><div><button className="button button--ghost button--sm" aria-pressed={selected === item.id} onClick={() => setSelected(item.id)}>View setup</button>{item.id === 'google' && <button className="button button--primary button--sm" onClick={() => { setSelected('google'); void runGoogleAction(googleCardConnected ? 'test' : 'connect'); }} disabled={!googleCardCanAct || action !== ''}>{action && selected === 'google' ? 'Working…' : googleCardConnected ? 'Test' : googleCardStatus?.platform_configured ? 'Connect' : 'Setup required'}</button>}{item.id === 'stripe-billing' && <Link className="button button--secondary button--sm" to={`/app/${workspace?.slug || 'workspace'}/billing`}>Open billing</Link>}{item.id === 'gemini' && <Link className="button button--secondary button--sm" to={`/app/${workspace?.slug || 'workspace'}/ai`}>Open AI</Link>}</div></footer></article>; })}</div> : <section className="integration-empty panel"><Search size={24} /><h2>No integrations match “{query}”</h2><p>Try a provider name, channel, or capability.</p><button className="button button--secondary button--sm" onClick={() => setQuery('')}>Clear search</button></section>}</div>
      {guide && selectedDefinition && <aside className="integration-guide panel"><header><span className="integration-guide__icon"><KeyRound size={20} /></span><div><span className="eyebrow">SETUP PLAYBOOK</span><h2>{guide.title}</h2></div></header><p>{guide.intro}</p>{mode === 'authenticated' && <section className="integration-live-state"><strong>Verified workspace state</strong>{loadingStatuses ? <p><RefreshCw className="spin" size={14} /> Checking {selectedDefinition.name}…</p> : statusError ? <p><ShieldCheck size={14} /> Status unavailable until the check succeeds.</p> : selectedStatus ? <dl><div><dt>Platform</dt><dd>{selectedStatus.platform_configured ? 'Configured' : 'Setup needed'}</dd></div><div><dt>Connection</dt><dd>{selectedStatus.connection_status.replaceAll('_', ' ')}</dd></div><div><dt>Implementation</dt><dd>{implementationLabel(selectedStatus.implementation)}</dd></div><div><dt>Account</dt><dd>{selectedStatus.external_account_hint || 'Not connected'}</dd></div><div><dt>Last health check</dt><dd>{readableDate(selectedStatus.last_health_at)}</dd></div>{selectedStatus.last_error_code && <div><dt>Provider error</dt><dd>{selectedStatus.last_error_code}</dd></div>}</dl> : <p><ShieldCheck size={14} /> This provider was not reported by the CRM API.</p>}</section>}{selected === 'google' && selectedStatus && <section><strong>Scheduling capabilities</strong><ul>{[
        ['freebusy_read', 'Google availability blocks busy times'],
        ['scheduling_worker', 'Durable scheduling worker is online'],
        ['event_write', 'New bookings create Google events and invitations'],
        ['event_sync', 'Provider edits sync back into CRM'],
        ['watch_active', 'Google change notifications are active'],
      ].map(([capability, label]) => {
        const active = Boolean(selectedStatus.capabilities[capability]) && (capability !== 'event_write' || Boolean(selectedStatus.capabilities.scheduling_worker));
        const unavailable = capability === 'event_write' && selectedStatus.capabilities.event_write && !selectedStatus.capabilities.scheduling_worker;
        return <li key={capability}>{active ? <CheckCircle2 size={14} /> : <ShieldCheck size={14} />} {label}: {active ? 'Active' : unavailable ? 'Needs worker' : 'Planned'}</li>;
      })}</ul></section>}<section><strong>Before you start</strong><ul>{guide.requirements.map((item) => <li key={item}><CheckCircle2 size={14} /> {item}</li>)}</ul></section><section><strong>Connection steps</strong><ol>{guide.steps.map((item, index) => <li key={item}><span>{index + 1}</span>{item}</li>)}</ol></section><div className="integration-boundary"><ShieldCheck size={16} /><span>{guide.boundary}</span></div>{selected === 'google' && <div className="integration-guide__actions">{mode === 'demo' ? <button className="button button--primary" disabled>Google connection disabled in demo</button> : !selectedStatus || loadingStatuses || statusError ? <button className="button button--primary" disabled>{loadingStatuses ? 'Checking Google status…' : 'Google status unavailable'}</button> : !selectedStatus.platform_configured ? <button className="button button--primary" disabled>Platform setup required</button> : googleConnected ? <><button className="button button--primary" onClick={() => void runGoogleAction('test')} disabled={Boolean(action)}>{action === 'test' ? 'Testing…' : 'Test connection'}</button>{confirmDisconnect ? <div className="integration-disconnect-confirm"><span>Disconnect this workspace from Google?</span><button className="button button--danger button--sm" onClick={() => void runGoogleAction('disconnect')} disabled={Boolean(action)}>{action === 'disconnect' ? 'Disconnecting…' : 'Confirm disconnect'}</button><button className="button button--ghost button--sm" onClick={() => setConfirmDisconnect(false)} disabled={Boolean(action)}>Cancel</button></div> : <button className="button button--secondary" onClick={() => setConfirmDisconnect(true)}><Unplug size={15} /> Disconnect</button>}</> : <button className="button button--primary" onClick={() => void runGoogleAction('connect')} disabled={!googleCanConnect || Boolean(action)}>{action === 'connect' ? 'Opening Google…' : 'Connect Google'}</button>}</div>}{selected === 'stripe-billing' && <Link className="button button--primary" to={`/app/${workspace?.slug || 'workspace'}/billing`}>Open billing settings <ArrowRight size={15} /></Link>}{selected === 'gemini' && <Link className="button button--primary" to={`/app/${workspace?.slug || 'workspace'}/ai`}>Open Gemini sales agent <ArrowRight size={15} /></Link>}</aside>}
    </div>
  </div>;
}
