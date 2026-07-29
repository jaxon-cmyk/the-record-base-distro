import { useEffect, useMemo, useState, type FormEvent } from 'react';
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
  LoaderCircle,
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
import type {
  BYOIntegrationProvider,
  IntegrationCredentialConfiguration,
  IntegrationCredentialInput,
  IntegrationStatus,
  Membership,
} from '../lib/types';
import { PageHeader, Pill } from '../components/UI';

const integrations = [
  { id: 'stripe-billing', name: 'Stripe Billing', group: 'Platform billing', text: 'CRM plans, hosted Checkout, Customer Portal, invoices, and subscription lifecycle.', icon: CreditCard, status: 'API-backed', tone: 'green', functional: true },
  { id: 'stripe-connect', name: 'Stripe Connect', group: 'Customer payments', text: 'Workspace merchant onboarding, invoices, payouts, refunds, and agency resale.', icon: CreditCard, status: 'Next phase', tone: 'purple', functional: false },
  { id: 'twilio', name: 'Twilio', group: 'Messaging & voice', text: 'Secure BYO subaccount credentials and workspace-isolated adapter verification.', icon: Phone, status: 'Preview', tone: 'neutral', functional: false },
  { id: 'resend', name: 'Resend', group: 'Email', text: 'Secure BYO sending credentials, controlled verification, and signed delivery events.', icon: Mail, status: 'Preview', tone: 'neutral', functional: false },
  { id: 'google', name: 'Google Calendar', group: 'Calendar connection', text: 'Live OAuth, free/busy protection, and automatic booking events with guest invitations. Gmail sync remains planned.', icon: CalendarDays, status: 'Primary connector', tone: 'purple', functional: true },
  { id: 'microsoft', name: 'Microsoft 365', group: 'Email & calendar', text: 'Outlook mail, calendars, teams, and room resources.', icon: Cloud, status: 'Preview', tone: 'neutral', functional: false },
  { id: 'meta', name: 'Meta Business', group: 'Social messaging', text: 'WhatsApp, Instagram, and Facebook conversations.', icon: MessageSquareText, status: 'Approval needed', tone: 'amber', functional: false },
  { id: 'gemini', name: 'Google Gemini', group: 'AI sales agent', text: 'Managed or securely encrypted BYO AI credentials with tenant-grounded sales analysis.', icon: Sparkles, status: 'API-backed', tone: 'green', functional: true },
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
    title: 'Connect Twilio securely', intro: 'A workspace can supply an isolated Twilio subaccount and API key without making those credentials visible again after submission.',
    requirements: ['Workspace-specific Twilio subaccount', 'API Key SID and secret', 'Approved Messaging Service', 'A2P registration and consent policy'],
    steps: ['Create a dedicated API key inside the workspace subaccount.', 'Enter the Account SID, API key, and Messaging Service below.', 'The CRM encrypts the credential bundle and runs a read-only provider check.', 'Keep outbound messaging gated until the workspace-aware worker, signed callbacks, A2P, and consent controls are active.'],
    boundary: 'Saving credentials does not enable customer messaging by itself. Outbound delivery remains gated until the provider worker, sender approval, and consent controls are active.',
  },
  resend: {
    title: 'Connect Resend securely', intro: 'A workspace can encrypt its own restricted Sending key and verified From address.',
    requirements: ['A dedicated verified sending domain', 'Restricted Sending API key', 'Approved test recipient', 'DMARC and suppression policy'],
    steps: ['Verify the sending domain and publish SPF, DKIM, and DMARC.', 'Enter the restricted key and From address below.', 'Provide a non-customer test recipient for the controlled verification.', 'Verify & encrypt sends exactly one test email; the recipient is never stored.', 'Configure signed delivery callbacks separately before enabling real campaigns.'],
    boundary: 'The controlled check sends only the one test email you request. Saving credentials does not activate campaigns, inbound routing, or customer sends.',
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
    intro: 'Use the CRM-managed Gemini service or encrypt a workspace-owned restricted key without exposing it to other workspaces or The Record Base.',
    requirements: ['A separate CRM-only Google Cloud project for BYO mode', 'A Gemini-restricted API key', 'Provider billing alerts and conservative quotas', 'A workspace sales playbook and recorded channel consent'],
    steps: ['Create a key dedicated to this CRM workspace and restrict it to Gemini.', 'Enter the key and approved model below.', 'The CRM encrypts the key and performs a read-only model check.', 'Train the workspace sales playbook and begin in Analyze only mode.', 'Test a consent-aware draft with a non-customer test contact before wider use.'],
    boundary: 'The CRM never falls back to The Record Base credentials. Gemini cannot send, book, change records, or bypass the workspace kill switch.',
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

const byoProviders = new Set<BYOIntegrationProvider>(['twilio', 'resend', 'gemini']);
const integrationCredentialManagerRoles = new Set([
  'organization_owner',
  'organization_admin',
  'workspace_admin',
]);

export function canManageIntegrationCredentials(membership: Membership | null | undefined) {
  return Boolean(
    membership && (
      integrationCredentialManagerRoles.has(membership.role)
      || membership.permissions?.includes('integrations.credentials.write')
    ),
  );
}

function isBYOProvider(provider: string): provider is BYOIntegrationProvider {
  return byoProviders.has(provider as BYOIntegrationProvider);
}

function IntegrationCredentialReadOnlyNotice() {
  return <div className="integration-boundary integration-boundary--action" role="note">
    <ShieldCheck size={16} />
    <span><strong>Read-only integration access.</strong> You can review status and capabilities. Ask an organization or workspace admin to connect, test, replace, or remove provider credentials.</span>
  </div>;
}

function credentialPayload(
  provider: BYOIntegrationProvider,
  values: Record<string, string>,
): IntegrationCredentialInput {
  if (provider === 'twilio') {
    return {
      provider,
      account_sid: values.account_sid?.trim() || '',
      api_key_sid: values.api_key_sid?.trim() || '',
      api_key_secret: values.api_key_secret?.trim() || '',
      messaging_service_sid: values.messaging_service_sid?.trim() || '',
    };
  }
  if (provider === 'resend') {
    return {
      provider,
      api_key: values.api_key?.trim() || '',
      from_address: values.from_address?.trim() || '',
      test_recipient: values.test_recipient?.trim() || '',
    };
  }
  return {
    provider,
    api_key: values.api_key?.trim() || '',
    model: values.model?.trim() || '',
  };
}

type BYOCredentialsPanelProps = {
  workspaceId: string;
  provider: BYOIntegrationProvider;
  mode: 'loading' | 'anonymous' | 'authenticated' | 'demo';
  onStatusRefresh: () => void;
};

function BYOCredentialsPanel({ workspaceId, provider, mode, onStatusRefresh }: BYOCredentialsPanelProps) {
  const [configuration, setConfiguration] = useState<IntegrationCredentialConfiguration | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(mode === 'authenticated');
  const [busy, setBusy] = useState<'save' | 'test' | 'delete' | ''>('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    let active = true;
    setValues({});
    setConfiguration(null);
    setError('');
    setNotice('');
    setConfirmDelete(false);
    if (mode !== 'authenticated') {
      setLoading(false);
      return () => { active = false; };
    }
    setLoading(true);
    void crmApi.integrations.credentials(workspaceId, provider).then((result) => {
      if (active) setConfiguration(result);
    }).catch((loadError: unknown) => {
      if (active) setError(loadError instanceof Error ? loadError.message : `${provider} credential settings are unavailable.`);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
      // This component is keyed by workspace/provider, so unmounting discards
      // every controlled input instead of carrying secrets to another tile.
    };
  }, [mode, provider, workspaceId]);

  const storedFields = configuration?.fields.filter((field) => field.name !== 'test_recipient') || [];
  const testRecipientField = configuration?.fields.find((field) => field.name === 'test_recipient');
  const testRecipient = values.test_recipient?.trim() || '';

  function updateValue(name: string, value: string) {
    setValues((current) => ({ ...current, [name]: value }));
  }

  function clearValues() {
    setValues({});
  }

  async function saveAndVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!configuration || busy) return;
    const submitted = { ...values };
    clearValues();
    setBusy('save');
    setError('');
    setNotice('');
    setConfirmDelete(false);
    try {
      const verified = await crmApi.integrations.saveCredentials(
        workspaceId,
        provider,
        credentialPayload(provider, submitted),
      );
      setConfiguration(verified);
      setNotice(
        configuration.verification_mode === 'controlled_send'
          ? 'Credentials were encrypted and exactly one verification email was requested. The test recipient was not stored.'
          : 'Credentials were encrypted and the read-only provider check passed.',
      );
      onStatusRefresh();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : `${configuration.name} could not be verified.`);
    } finally {
      Object.keys(submitted).forEach((key) => { submitted[key] = ''; });
      setBusy('');
    }
  }

  async function testExisting() {
    if (!configuration || busy) return;
    const recipient = testRecipient || undefined;
    clearValues();
    setBusy('test');
    setError('');
    setNotice('');
    try {
      const tested = await crmApi.integrations.testCredentials(workspaceId, provider, recipient);
      setConfiguration(tested);
      setNotice(
        configuration.verification_mode === 'controlled_send'
          ? 'Exactly one verification email was requested. The test recipient was not stored.'
          : 'The read-only provider check passed.',
      );
      onStatusRefresh();
    } catch (testError) {
      setError(testError instanceof Error ? testError.message : `${configuration.name} connection test failed.`);
    } finally {
      setBusy('');
    }
  }

  async function deleteCredentials() {
    if (!configuration || busy) return;
    clearValues();
    setBusy('delete');
    setError('');
    setNotice('');
    try {
      const removed = await crmApi.integrations.deleteCredentials(workspaceId, provider);
      setConfiguration(removed);
      setConfirmDelete(false);
      setNotice(`${configuration.name} credentials were removed from this workspace.`);
      onStatusRefresh();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : `${configuration.name} credentials could not be removed.`);
    } finally {
      setBusy('');
    }
  }

  if (mode === 'demo') {
    return <section className="credential-panel credential-panel--demo"><header><LockKeyhole size={17} /><div><strong>Secure credential vault</strong><p>Credential entry is disabled in the demonstration workspace.</p></div></header></section>;
  }
  if (mode !== 'authenticated') return null;
  if (loading) return <section className="credential-panel credential-panel--loading"><LoaderCircle className="spin" size={17} /> Loading secure credential settings…</section>;
  if (!configuration) return <section className="credential-panel"><div className="credential-message credential-message--error" role="alert"><ShieldCheck size={15} /> {error || 'Credential settings are unavailable.'}</div></section>;

  return <section className="credential-panel" aria-label={`${configuration.name} secure credentials`}>
    <header className="credential-panel__header"><span><LockKeyhole size={17} /></span><div><strong>Workspace credential vault</strong><p>Submitted values travel over the authenticated CRM API, are encrypted at rest, and are never displayed again.</p></div><Pill tone={configuration.configured ? configuration.connection_status === 'connected' ? 'green' : 'amber' : 'neutral'}>{configuration.configured ? configuration.connection_status.replaceAll('_', ' ') : 'Not configured'}</Pill></header>
    {configuration.configured && <div className="credential-current"><div><span className="eyebrow">ENCRYPTED CONNECTION</span><strong>{configuration.account_hint || 'Credential bundle stored'}</strong><small>Last verified {readableDate(configuration.last_health_at)}</small></div><div>{configuration.configured_fields.map((field) => <span key={field}><CheckCircle2 size={12} /> {configuration.fields.find((item) => item.name === field)?.label || field.replaceAll('_', ' ')}</span>)}</div></div>}
    {configuration.last_error_code && <div className="credential-message credential-message--warning"><ShieldCheck size={15} /><span>Provider check needs attention: {configuration.last_error_code.replaceAll('_', ' ')}</span></div>}
    {error && <div className="credential-message credential-message--error" role="alert"><ShieldCheck size={15} /><span>{error}</span><button type="button" onClick={() => setError('')}>Dismiss</button></div>}
    {notice && <div className="credential-message credential-message--success" role="status"><CheckCircle2 size={15} /><span>{notice}</span><button type="button" onClick={() => setNotice('')}>Dismiss</button></div>}
    <form className="credential-form" onSubmit={saveAndVerify} autoComplete="off">
      <div className="credential-form__intro"><div><strong>{configuration.configured ? 'Replace credential bundle' : 'Add your provider credentials'}</strong><p>For security, existing values cannot be viewed or reused in this form. Complete every required field to replace the bundle.</p></div><span><ShieldCheck size={13} /> No secret redisplay</span></div>
      <div className="credential-form__fields">{storedFields.map((field) => { const fieldId = `credential-${provider}-${field.name}`; const helpId = `${fieldId}-help`; return <div className="credential-field" key={field.name}><label htmlFor={fieldId}>{field.label}</label><input
        id={fieldId}
        aria-describedby={helpId}
        type={field.input_type}
        required={field.required}
        value={values[field.name] || ''}
        onChange={(event) => updateValue(field.name, event.target.value)}
        placeholder={field.placeholder}
        autoComplete={field.input_type === 'password' ? 'new-password' : 'off'}
        spellCheck={false}
        disabled={Boolean(busy)}
      /><small id={helpId}>{field.help}</small></div>; })}</div>
      {configuration.requires_test_recipient && <div className="credential-field credential-test-recipient"><label htmlFor={`credential-${provider}-test-recipient`}>{testRecipientField?.label || 'Verification email recipient'}</label><input
        id={`credential-${provider}-test-recipient`}
        aria-describedby={`credential-${provider}-test-recipient-help`}
        type="email"
        required
        value={values.test_recipient || ''}
        onChange={(event) => updateValue('test_recipient', event.target.value)}
        placeholder={testRecipientField?.placeholder || 'you@example.com'}
        autoComplete="off"
        spellCheck={false}
        disabled={Boolean(busy)}
      /><small id={`credential-${provider}-test-recipient-help`}>{testRecipientField?.help || 'Verify & encrypt sends exactly one test email to this address. It is used for this check only and is never stored.'}</small></div>}
      <div className="credential-verification-note"><TestTube2 size={15} /><span>{configuration.verification_mode === 'controlled_send' ? 'Controlled send: Verify & encrypt requests exactly one test email. No campaign or customer send is activated.' : 'Read-only verification: the CRM checks provider access without sending a message or changing provider data.'}</span></div>
      <button className="button button--primary" type="submit" disabled={Boolean(busy)}>{busy === 'save' ? <><LoaderCircle className="spin" size={15} /> Encrypting and verifying…</> : configuration.configured ? 'Replace, verify & encrypt' : 'Verify & encrypt'}</button>
    </form>
    {configuration.configured && <div className="credential-existing-actions"><div><strong>Existing encrypted connection</strong><p>Run another provider check without entering the stored credentials again.</p>{configuration.requires_test_recipient && <div className="credential-field"><label htmlFor={`credential-${provider}-existing-test-recipient`}>{testRecipientField?.label || 'Verification email recipient'} for existing connection</label><input id={`credential-${provider}-existing-test-recipient`} type="email" value={values.test_recipient || ''} onChange={(event) => updateValue('test_recipient', event.target.value)} placeholder={testRecipientField?.placeholder || 'you@example.com'} autoComplete="off" spellCheck={false} disabled={Boolean(busy)} /><small>Testing sends exactly one email and never stores this address.</small></div>}</div><button className="button button--secondary button--sm" type="button" onClick={() => void testExisting()} disabled={Boolean(busy) || (configuration.requires_test_recipient && !testRecipient)}>{busy === 'test' ? 'Testing…' : configuration.verification_mode === 'controlled_send' ? 'Send one test email' : 'Test connection'}</button></div>}
    {configuration.configured && (confirmDelete ? <div className="credential-delete-confirm"><span>Remove this workspace’s encrypted {configuration.name} credential bundle?</span><button className="button button--danger button--sm" type="button" onClick={() => void deleteCredentials()} disabled={Boolean(busy)}>{busy === 'delete' ? 'Removing…' : 'Confirm removal'}</button><button className="button button--ghost button--sm" type="button" onClick={() => setConfirmDelete(false)} disabled={Boolean(busy)}>Cancel</button></div> : <button className="credential-remove" type="button" onClick={() => setConfirmDelete(true)} disabled={Boolean(busy)}><Unplug size={14} /> Remove encrypted credentials</button>)}
  </section>;
}

export function IntegrationsPage() {
  const { workspace, mode, membership } = useCRM();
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
  const canManageCredentials = canManageIntegrationCredentials(membership);
  const implementationLabel = (implementation: IntegrationStatus['implementation']) => ({
    live: 'live connector',
    foundation: 'server foundation',
    setup_only: 'setup guide only',
  }[implementation]);

  async function runGoogleAction(nextAction: 'connect' | 'test' | 'disconnect') {
    if (!workspace || mode !== 'authenticated' || !canManageCredentials) return;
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
        setActionNotice(result.cleanup_pending
          ? 'Google use is disabled immediately in this CRM. Provider revocation is still pending; use Retry revocation when Google is available.'
          : result.revoked
            ? 'Google access was revoked and the encrypted workspace connection was removed.'
            : 'CRM access was disabled and the encrypted connection was removed. Google reported that the grant was already inactive.');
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
  const googleCleanupPending = selectedStatus?.connection_status === 'disconnected' && Boolean(selectedStatus.last_error_code?.startsWith('revocation_pending'));
  const googleCanConnect = mode === 'authenticated' && canManageCredentials && selectedStatus?.platform_configured && !loadingStatuses && !statusError;
  const googleCardStatus = statuses.google;
  const googleCardConnected = googleCardStatus?.connection_status === 'connected' || googleCardStatus?.connection_status === 'degraded';
  const googleCardCleanupPending = googleCardStatus?.connection_status === 'disconnected' && Boolean(googleCardStatus.last_error_code?.startsWith('revocation_pending'));
  const googleCardCanAct = mode === 'authenticated' && canManageCredentials && Boolean(googleCardStatus?.platform_configured) && !loadingStatuses && !statusError;
  const googleCallbackStatus = searchParams.get('provider') === 'google' ? searchParams.get('status') : null;
  const googleCallbackCode = googleCallbackStatus === 'error' ? searchParams.get('code') : null;
  const googleCallbackError = googleCallbackCode === 'google_account_switch_requires_disconnect'
    ? 'This workspace is already linked to another Google account. Disconnect it first, then connect the new account.'
    : googleCallbackCode === 'google_account_conflict'
      ? 'This Google authorization is already reserved by another CRM workspace. Use a separate Google account or disconnect the existing CRM connection first.'
    : googleCallbackCode === 'google_disconnect_cleanup_pending'
      ? 'The previous Google grant is still awaiting revocation. Retry revocation before connecting again.'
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
    <section className="connection-architecture"><div><span><LockKeyhole size={18} /></span><div><strong>Browser</strong><small>TLS entry · no redisplay</small></div></div><ChevronRight size={17} /><div><span><ShieldCheck size={18} /></span><div><strong>CRM API</strong><small>Validation + encryption</small></div></div><ChevronRight size={17} /><div><span><Webhook size={18} /></span><div><strong>Provider adapter</strong><small>Tests + signatures</small></div></div><ChevronRight size={17} /><div><span><CheckCircle2 size={18} /></span><div><strong>Workspace</strong><small>Tenant-bound access</small></div></div></section>
    <section className="integration-quickstart panel"><header><div><span className="eyebrow">CONNECTION ORDER</span><h2>Bring services online safely</h2></div><Pill tone="green">Provider-aware setup</Pill></header><ol>{[['1', 'Choose the safe flow', 'Use hosted OAuth or onboarding when the provider supports it.'], ['2', 'Encrypt supported BYO keys', 'Authorized organization and workspace managers can submit Twilio, Resend, or Gemini credentials without redisplay.'], ['3', 'Verify the connection', 'Run a read-only check or one clearly disclosed controlled test send.'], ['4', 'Activate after approval', 'Pass consent, webhook, quota, and end-to-end delivery gates.']].map(([number, title, text]) => <li key={number}><span>{number}</span><div><strong>{title}</strong><p>{text}</p></div></li>)}</ol></section>
    <div className="integration-toolbar"><label className="search-field"><Search size={15} /><input aria-label="Search integrations" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search providers and capabilities…" /></label><div>{mode === 'authenticated' && <button className="button button--ghost button--sm" onClick={() => setRefreshKey((value) => value + 1)} disabled={loadingStatuses}><RefreshCw className={loadingStatuses ? 'spin' : ''} size={14} /> Refresh status</button>}<span><ShieldCheck size={14} /> Supported BYO credentials are encrypted and never redisplayed</span></div></div>
    <div className="integration-setup-layout"><div>{visible.length ? <div className="integration-grid integration-grid--selectable">{visible.map(({ icon: Icon, ...item }) => { const live = statuses[item.id]; const display = integrationDisplayStatus(live, { mode, loading: loadingStatuses, error: Boolean(statusError), fallback: item.status }); return <article key={item.id} className={selected === item.id ? 'selected' : ''}><header><span className="integration-icon"><Icon size={22} /></span><Pill tone={display.tone}>{display.label}</Pill></header><span className="eyebrow">{item.group.toUpperCase()}</span><h3>{item.name}</h3><p>{item.text}</p><footer><span>{live ? <>{live.connection_status === 'connected' ? <CheckCircle2 size={14} /> : <TestTube2 size={14} />} {live.platform_configured ? 'Platform configured' : 'Platform configuration needed'} · {implementationLabel(live.implementation)}</> : mode === 'demo' ? <><TestTube2 size={14} /> Demonstration only</> : loadingStatuses ? <><RefreshCw className="spin" size={14} /> Verifying server state</> : <><TestTube2 size={14} /> No verified readiness</>}</span><div><button className="button button--ghost button--sm" aria-pressed={selected === item.id} onClick={() => setSelected(item.id)}>View setup</button>{item.id === 'google' && (mode === 'demo' || canManageCredentials) && <button className="button button--primary button--sm" onClick={() => { setSelected('google'); void runGoogleAction(googleCardCleanupPending ? 'disconnect' : googleCardConnected ? 'test' : 'connect'); }} disabled={!googleCardCanAct || action !== ''}>{action && selected === 'google' ? 'Working…' : googleCardCleanupPending ? 'Retry revocation' : googleCardConnected ? 'Test' : googleCardStatus?.platform_configured ? 'Connect' : 'Setup required'}</button>}{item.id === 'stripe-billing' && <Link className="button button--secondary button--sm" to={`/app/${workspace?.slug || 'workspace'}/billing`}>Open billing</Link>}{item.id === 'gemini' && <Link className="button button--secondary button--sm" to={`/app/${workspace?.slug || 'workspace'}/ai`}>Open AI</Link>}</div></footer></article>; })}</div> : <section className="integration-empty panel"><Search size={24} /><h2>No integrations match “{query}”</h2><p>Try a provider name, channel, or capability.</p><button className="button button--secondary button--sm" onClick={() => setQuery('')}>Clear search</button></section>}</div>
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
      })}</ul></section>}<section><strong>Before you start</strong><ul>{guide.requirements.map((item) => <li key={item}><CheckCircle2 size={14} /> {item}</li>)}</ul></section><section><strong>Connection steps</strong><ol>{guide.steps.map((item, index) => <li key={item}><span>{index + 1}</span>{item}</li>)}</ol></section><div className="integration-boundary"><ShieldCheck size={16} /><span>{guide.boundary}</span></div>{isBYOProvider(selected) && workspace && (mode === 'authenticated' && !canManageCredentials ? <IntegrationCredentialReadOnlyNotice /> : <BYOCredentialsPanel key={`${workspace.id}:${selected}`} workspaceId={workspace.id} provider={selected} mode={mode} onStatusRefresh={() => setRefreshKey((value) => value + 1)} />)}{selected === 'google' && (mode === 'authenticated' && !canManageCredentials ? <IntegrationCredentialReadOnlyNotice /> : <div className="integration-guide__actions">{mode === 'demo' ? <button className="button button--primary" disabled>Google connection disabled in demo</button> : !selectedStatus || loadingStatuses || statusError ? <button className="button button--primary" disabled>{loadingStatuses ? 'Checking Google status…' : 'Google status unavailable'}</button> : googleCleanupPending ? <button className="button button--primary" onClick={() => void runGoogleAction('disconnect')} disabled={Boolean(action)}>{action === 'disconnect' ? 'Retrying revocation…' : 'Retry Google revocation'}</button> : !selectedStatus.platform_configured ? <button className="button button--primary" disabled>Platform setup required</button> : googleConnected ? <><button className="button button--primary" onClick={() => void runGoogleAction('test')} disabled={Boolean(action)}>{action === 'test' ? 'Testing…' : 'Test connection'}</button>{confirmDisconnect ? <div className="integration-disconnect-confirm"><span>Disconnect this workspace from Google?</span><button className="button button--danger button--sm" onClick={() => void runGoogleAction('disconnect')} disabled={Boolean(action)}>{action === 'disconnect' ? 'Disconnecting…' : 'Confirm disconnect'}</button><button className="button button--ghost button--sm" onClick={() => setConfirmDisconnect(false)} disabled={Boolean(action)}>Cancel</button></div> : <button className="button button--secondary" onClick={() => setConfirmDisconnect(true)}><Unplug size={15} /> Disconnect</button>}</> : <button className="button button--primary" onClick={() => void runGoogleAction('connect')} disabled={!googleCanConnect || Boolean(action)}>{action === 'connect' ? 'Opening Google…' : 'Connect Google'}</button>}</div>)}{selected === 'stripe-billing' && <Link className="button button--primary" to={`/app/${workspace?.slug || 'workspace'}/billing`}>Open billing settings <ArrowRight size={15} /></Link>}{selected === 'gemini' && <Link className="button button--primary" to={`/app/${workspace?.slug || 'workspace'}/ai`}>Open Gemini sales agent <ArrowRight size={15} /></Link>}</aside>}
    </div>
  </div>;
}
