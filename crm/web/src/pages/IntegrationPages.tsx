import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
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
  Search,
  Sparkles,
  ShieldCheck,
  TestTube2,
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
  { id: 'google', name: 'Google Workspace', group: 'Email & calendar', text: 'Gmail sync, calendars, availability, and booking.', icon: CalendarDays, status: 'Preview', tone: 'neutral', functional: false },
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
    title: 'Connect Google Workspace', intro: 'Google OAuth will authorize selected mailboxes and calendars without sharing account passwords.',
    requirements: ['Google Cloud project', 'OAuth consent screen', 'Approved redirect URLs', 'Minimum Gmail and Calendar scopes'],
    steps: ['Create separate staging and production OAuth clients.', 'Configure the exact CRM callback URLs.', 'Request only required mailbox and calendar scopes.', 'Connect a test user and validate token refresh.', 'Verify push notification renewal and disconnect cleanup.'],
    boundary: 'OAuth connection controls are preview-only in external alpha.',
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

export function IntegrationsPage() {
  const { workspace, mode } = useCRM();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('stripe-billing');
  const [statuses, setStatuses] = useState<Record<string, IntegrationStatus>>({});
  const [statusError, setStatusError] = useState('');
  const [loadingStatuses, setLoadingStatuses] = useState(false);
  useEffect(() => {
    let active = true;
    if (!workspace || mode !== 'authenticated') {
      setStatuses({});
      setStatusError('');
      return () => { active = false; };
    }
    setLoadingStatuses(true);
    setStatusError('');
    void crmApi.integrations.list(workspace.id).then((items) => {
      if (active) setStatuses(Object.fromEntries(items.map((item) => [item.provider, item])));
    }).catch((error: unknown) => {
      if (active) setStatusError(error instanceof Error ? error.message : 'Integration status is unavailable.');
    }).finally(() => {
      if (active) setLoadingStatuses(false);
    });
    return () => { active = false; };
  }, [mode, workspace]);
  const visible = useMemo(() => integrations.filter((item) => `${item.name} ${item.group}`.toLowerCase().includes(query.toLowerCase())), [query]);
  const guide = guides[selected];
  const connectedCount = Object.values(statuses).filter((item) => item.connection_status === 'connected').length;
  const readyCount = Object.values(statuses).filter((item) => item.platform_configured).length;
  const displayStatus = (id: string, fallback: string) => {
    const status = statuses[id];
    if (!status) return { label: loadingStatuses ? 'Checking…' : fallback, tone: 'neutral' as const };
    if (status.connection_status === 'connected') return { label: 'Connected', tone: 'green' as const };
    if (status.connection_status === 'degraded') return { label: 'Needs attention', tone: 'amber' as const };
    if (status.connection_status === 'pending') return { label: 'Pending approval', tone: 'amber' as const };
    if (!status.platform_configured) return { label: 'Platform setup needed', tone: 'amber' as const };
    if (id === 'stripe-billing') return { label: 'API ready', tone: 'green' as const };
    return { label: 'Ready to connect', tone: 'purple' as const };
  };
  const implementationLabel = (implementation: IntegrationStatus['implementation']) => ({
    live: 'API-backed',
    foundation: 'foundation',
    setup_only: 'setup only',
  }[implementation]);
  return <div className="integrations-page">
    <PageHeader eyebrow="CONNECTED PLATFORM" title="Integration setup center" description="Live server status, provider readiness, and the exact order for bringing each service online." actions={<Pill tone={connectedCount ? 'green' : 'purple'}><PlugZap size={13} /> {connectedCount} connected · {readyCount} configured</Pill>} />
    {statusError && <div className="integration-boundary"><ShieldCheck size={16} /><span>Live provider status could not be loaded: {statusError}</span></div>}
    <section className="connection-architecture"><div><span><LockKeyhole size={18} /></span><div><strong>Browser</strong><small>No provider secrets</small></div></div><ChevronRight size={17} /><div><span><ShieldCheck size={18} /></span><div><strong>CRM API</strong><small>Authorization + audit</small></div></div><ChevronRight size={17} /><div><span><Webhook size={18} /></span><div><strong>Provider adapter</strong><small>Retries + signatures</small></div></div><ChevronRight size={17} /><div><span><CheckCircle2 size={18} /></span><div><strong>Workspace</strong><small>Normalized activity</small></div></div></section>
    <section className="integration-quickstart panel"><header><div><span className="eyebrow">CONNECTION ORDER</span><h2>Bring services online safely</h2></div><Pill tone="green">Server-first setup</Pill></header><ol>{[['1', 'Provision secrets', 'Platform owner stores restricted credentials in the CRM server secret store.'], ['2', 'Authorize', 'Use provider-hosted OAuth or onboarding whenever available.'], ['3', 'Verify events', 'Register signed webhooks, deduplication, retries, and health checks.'], ['4', 'Test then activate', 'Pass sandbox fixtures and one controlled end-to-end journey.']].map(([number, title, text]) => <li key={number}><span>{number}</span><div><strong>{title}</strong><p>{text}</p></div></li>)}</ol></section>
    <div className="integration-toolbar"><label className="search-field"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search providers and capabilities…" /></label><span><ShieldCheck size={14} /> Secrets are never entered in this UI</span></div>
    <div className="integration-setup-layout"><div className="integration-grid integration-grid--selectable">{visible.map(({ icon: Icon, ...item }) => { const live = statuses[item.id]; const display = displayStatus(item.id, item.status); return <button key={item.id} className={selected === item.id ? 'selected' : ''} onClick={() => setSelected(item.id)}><header><span className="integration-icon"><Icon size={22} /></span><Pill tone={display.tone}>{display.label}</Pill></header><span className="eyebrow">{item.group.toUpperCase()}</span><h3>{item.name}</h3><p>{item.text}</p><footer>{live ? <span>{live.connection_status === 'connected' ? <CheckCircle2 size={14} /> : <TestTube2 size={14} />} {live.platform_configured ? 'Server configured' : 'Code status'} · {implementationLabel(live.implementation)}</span> : item.functional ? <span><CheckCircle2 size={14} /> Secure API flow available</span> : <span><TestTube2 size={14} /> Preview configuration</span>}<ChevronRight size={16} /></footer></button>; })}</div>
      <aside className="integration-guide panel"><header><span className="integration-guide__icon"><KeyRound size={20} /></span><div><span className="eyebrow">SETUP PLAYBOOK</span><h2>{guide.title}</h2></div></header><p>{guide.intro}</p><section><strong>Before you start</strong><ul>{guide.requirements.map((item) => <li key={item}><CheckCircle2 size={14} /> {item}</li>)}</ul></section><section><strong>Connection steps</strong><ol>{guide.steps.map((item, index) => <li key={item}><span>{index + 1}</span>{item}</li>)}</ol></section><div className="integration-boundary"><ShieldCheck size={16} /><span>{guide.boundary}</span></div>{selected === 'stripe-billing' && <Link className="button button--primary" to={`/app/${workspace?.slug || 'workspace'}/billing`}>Open billing settings <ArrowRight size={15} /></Link>}{selected === 'gemini' && <Link className="button button--primary" to={`/app/${workspace?.slug || 'workspace'}/ai`}>Open Gemini sales agent <ArrowRight size={15} /></Link>}</aside>
    </div>
  </div>;
}
