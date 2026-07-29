import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlarmClock,
  ArrowRight,
  BarChart3,
  Bot,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  CircleDollarSign,
  Clock3,
  Code2,
  Columns3,
  Copy,
  FileCheck2,
  FileText,
  Filter,
  GitBranch,
  Globe2,
  Inbox,
  LayoutTemplate,
  Mail,
  MessageCircle,
  MessageSquareText,
  MoreHorizontal,
  Paperclip,
  Pause,
  Phone,
  Play,
  Plus,
  RotateCcw,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  TicketCheck,
  UsersRound,
  Video,
  WandSparkles,
  Zap,
} from 'lucide-react';
import { Avatar, Button, EmptyState, Modal, PageHeader, Pill, ReadinessPanel } from '../components/UI';
import { useCRM } from '../state/CRMContext';
import { CRMApiError, crmApi } from '../lib/api';
import type { ConversationChannel, GoogleCalendarConnectionTest, LeadFormField, WorkflowAction, WorkflowSimulation } from '../lib/types';

function ChannelIcon({ channel }: { channel: string }) {
  if (channel === 'sms') return <MessageSquareText size={13} />;
  if (channel === 'email') return <Mail size={13} />;
  if (channel === 'whatsapp') return <Phone size={13} />;
  return <MessageCircle size={13} />;
}

export function InboxPage() {
  const { contacts, conversations, messages, loadMessages, loadConsents, createConversation, sendMessage, mode } = useCRM();
  const [selectedId, setSelectedId] = useState('');
  const [filter, setFilter] = useState('All');
  const [query, setQuery] = useState('');
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [newOpen, setNewOpen] = useState(false);
  const [newConversation, setNewConversation] = useState<{ contactId: string; channel: ConversationChannel }>({ contactId: '', channel: 'email' });
  const selected = conversations.find((item) => item.id === selectedId) || conversations[0];
  const history = selected ? messages[selected.id] || [] : [];
  const visible = conversations.filter((item) => {
    const matchesFilter = filter === 'All' || (filter === 'Unread' ? (item.unread_count || 0) > 0 : item.channel === filter.toLowerCase());
    return matchesFilter && `${item.contact_name || ''} ${item.company_name || ''} ${item.last_message_preview || ''}`.toLowerCase().includes(query.toLowerCase());
  });

  useEffect(() => {
    if (!selectedId && conversations[0]) setSelectedId(conversations[0].id);
  }, [conversations, selectedId]);

  useEffect(() => {
    if (selected) {
      void loadMessages(selected.id).catch((loadError) => setError(loadError instanceof Error ? loadError.message : 'Messages could not be loaded.'));
      void loadConsents(selected.contact_id).catch((loadError) => setError(loadError instanceof Error ? loadError.message : 'Consent history could not be loaded.'));
    }
  }, [selected?.id]);

  async function sendReply() {
    const trimmed = reply.trim();
    if (!trimmed || !selected) return;
    setSending(true); setError('');
    try { await sendMessage(selected.id, trimmed); setReply(''); }
    catch (sendError) { setError(sendError instanceof Error ? sendError.message : 'The sandbox message could not be recorded.'); }
    finally { setSending(false); }
  }

  async function beginConversation(event: React.FormEvent) {
    event.preventDefault(); setError('');
    try { const created = await createConversation(newConversation.contactId, newConversation.channel); setSelectedId(created.id); setNewOpen(false); }
    catch (createError) { setError(createError instanceof Error ? createError.message : 'Conversation could not be created.'); }
  }

  return <div className="inbox-page">
    <PageHeader eyebrow="SANDBOX INBOX" title="Inbox" description="Record safe test conversations now. Connect an approved provider before real delivery." actions={<><Pill tone="amber">{mode === 'demo' ? 'Demo sandbox' : 'Provider sandbox'}</Pill><Button onClick={() => { setNewConversation({ contactId: contacts[0]?.id || '', channel: 'email' }); setNewOpen(true); }}><Plus size={16} /> New conversation</Button></>} />
    <section className="sandbox-notice"><ShieldCheck size={17} /><span><strong>No external message is sent from this inbox yet.</strong> Outbound replies are persisted as sandbox events and still enforce recorded channel opt-outs.</span></section>
    <section className="inbox-shell panel"><aside className="conversation-sidebar"><div className="conversation-sidebar__toolbar"><label className="search-field"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search conversations" /></label></div><div className="conversation-filters">{['All', 'Unread', 'SMS', 'Email'].map((item) => <button className={filter === item ? 'active' : ''} onClick={() => setFilter(item)} key={item}>{item}{item === 'Unread' && <span>{conversations.reduce((sum, conversation) => sum + (conversation.unread_count || 0), 0)}</span>}</button>)}</div><div className="conversation-list">{visible.map((item) => <button key={item.id} className={selected?.id === item.id ? 'active' : ''} onClick={() => setSelectedId(item.id)}><div className="conversation-avatar"><Avatar name={item.contact_name || 'Contact'} /><span><ChannelIcon channel={item.channel} /></span></div><div><header><strong>{item.contact_name || 'Unknown contact'}</strong><small>{item.last_message_at ? new Date(item.last_message_at).toLocaleDateString([], { month: 'short', day: 'numeric' }) : ''}</small></header><p>{item.last_message_preview || 'No messages yet'}</p><footer><span>{item.company_name || item.channel.toUpperCase()}</span><Pill tone={item.consent_status === 'opted_out' ? 'rose' : item.consent_status === 'opted_in' ? 'green' : 'amber'}>{item.consent_status === 'opted_out' ? 'Opted out' : item.consent_status === 'opted_in' ? 'Consent on file' : 'Permission unknown'}</Pill></footer></div>{(item.unread_count || 0) > 0 && <em>{item.unread_count}</em>}</button>)}</div></aside>
      {selected ? <main className="message-thread"><header className="thread-header"><div><Avatar name={selected.contact_name || 'Contact'} /><span><strong>{selected.contact_name || 'Unknown contact'}</strong><small>{selected.company_name || 'CRM contact'} · {selected.channel.toUpperCase()}</small></span></div><Pill tone="amber">Sandbox</Pill></header><div className="thread-context"><Pill tone={selected.consent_status === 'opted_out' ? 'rose' : selected.consent_status === 'opted_in' ? 'green' : 'amber'}><ShieldCheck size={12} /> {selected.channel.toUpperCase()} {selected.consent_status === 'opted_out' ? 'opted out' : selected.consent_status === 'opted_in' ? 'consent verified' : 'permission unknown'}</Pill><span>External provider: not connected</span></div><div className="message-history"><div className="message-day"><span>Recorded conversation</span></div>{history.map((message) => <div className={`message-bubble message-bubble--${message.direction === 'outbound' ? 'out' : 'in'}`} key={message.id}><p>{message.body}</p><small>{(message.sandbox || message.status.startsWith('sandbox')) && message.direction === 'outbound' ? 'Sandboxed · ' : ''}{new Date(message.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</small></div>)}{!history.length && <EmptyState title="No messages yet" description="Write the first sandbox message. It will be saved without external delivery." />}</div><div className="composer"><div className="composer__mode"><button className="active">Sandbox reply</button><span>via {selected.channel.toUpperCase()} <ChevronDown size={13} /></span></div><textarea value={reply} onChange={(event) => setReply(event.target.value)} placeholder={`Write a sandbox reply to ${selected.contact_name || 'this contact'}…`} /><footer><span className="composer-note">Saved in CRM · never externally delivered</span><button className="send-button" onClick={() => void sendReply()} disabled={!reply.trim() || sending || selected.consent_status === 'opted_out'}><Send size={16} /> {sending ? 'Saving…' : 'Save sandbox reply'}</button></footer></div></main> : <main className="message-thread"><EmptyState title="No conversations yet" description="Start a sandbox conversation with an existing contact." action={<Button onClick={() => setNewOpen(true)}>New conversation</Button>} /></main>}
      {selected && <aside className="conversation-context"><div className="context-profile"><Avatar name={selected.contact_name || 'Contact'} size="lg" /><h3>{selected.contact_name}</h3><p>{selected.company_name}</p><Pill tone="neutral">{selected.channel.toUpperCase()}</Pill></div><section><span className="eyebrow">DELIVERY STATUS</span><div className="context-deal"><span>CRM sandbox</span><strong>Not connected</strong><small>Connect a provider in Integrations after verification.</small></div></section><section><span className="eyebrow">CONSENT</span><div className="context-task"><ShieldCheck size={15} /><span><strong>{selected.consent_status === 'opted_out' ? 'Sending blocked' : 'Permission recorded'}</strong><small>Enforced before every send</small></span></div></section></aside>}
    </section>
    {error && <div className="toast-error" onClick={() => setError('')}>{error}</div>}
    {newOpen && <Modal title="New sandbox conversation" description="Choose a contact and channel. No external message will be sent." onClose={() => setNewOpen(false)}><form className="modal-form" onSubmit={beginConversation}><label>Contact<select required value={newConversation.contactId} onChange={(event) => setNewConversation({ ...newConversation, contactId: event.target.value })}><option value="">Choose a contact</option>{contacts.map((contact) => <option key={contact.id} value={contact.id}>{contact.first_name} {contact.last_name} · {contact.email}</option>)}</select></label><label>Channel<select value={newConversation.channel} onChange={(event) => setNewConversation({ ...newConversation, channel: event.target.value as ConversationChannel })}><option value="email">Email sandbox</option><option value="sms">SMS sandbox</option></select></label>{error && <div className="form-error">{error}</div>}<div className="modal-form__actions"><Button type="button" variant="ghost" onClick={() => setNewOpen(false)}>Cancel</Button><Button type="submit">Create conversation</Button></div></form></Modal>}
  </div>;
}

type GoogleCalendarDestination = GoogleCalendarConnectionTest['calendars'][number];

function calendarStatus(calendar: { provider?: string; provider_status?: string }, googleWorkerReady: boolean | null) {
  if (calendar.provider_status === 'sandbox') return { label: 'Demo calendar', tone: 'amber' as const };
  if (calendar.provider !== 'google') return { label: 'CRM-only calendar', tone: 'neutral' as const };
  if (googleWorkerReady === null) return { label: 'Checking Google sync', tone: 'neutral' as const };
  if ((calendar.provider_status === 'ready' || calendar.provider_status === 'connected') && googleWorkerReady) return { label: 'Google sync active', tone: 'green' as const };
  return { label: 'Google needs attention', tone: 'amber' as const };
}

function appointmentSyncStatus(provider?: string, status?: string) {
  if (provider !== 'google' || status === 'not_applicable') return { label: 'CRM only', tone: 'neutral' as const };
  if (status === 'synced') return { label: 'Google synced', tone: 'green' as const };
  if (status === 'pending') return { label: 'Invite syncing', tone: 'purple' as const };
  if (status === 'conflict') return { label: 'Google conflict', tone: 'rose' as const };
  return { label: 'Sync action needed', tone: 'amber' as const };
}

function safeGoogleEventUrl(value?: string | null) {
  if (!value) return '';
  try {
    const parsed = new URL(value);
    const isCalendarHost = parsed.hostname === 'calendar.google.com';
    const isGoogleCalendarPath = parsed.hostname === 'www.google.com' && parsed.pathname.startsWith('/calendar/');
    return parsed.protocol === 'https:' && (isCalendarHost || isGoogleCalendarPath) ? parsed.href : '';
  } catch {
    return '';
  }
}

function safeTimezone(value: string | undefined, fallback: string) {
  for (const candidate of [value, fallback, 'UTC']) {
    if (!candidate) continue;
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: candidate }).format();
      return candidate;
    } catch {
      // Try the next safe fallback.
    }
  }
  return 'UTC';
}

function apiUtcDate(value: string) {
  const hasExplicitZone = /(?:Z|[+-]\d{2}:\d{2})$/i.test(value);
  return new Date(hasExplicitZone ? value : `${value}Z`);
}

export function CalendarPage() {
  const { calendars, appointments, contacts, createCalendar, refreshAlpha, workspace, mode } = useCRM();
  const [createOpen, setCreateOpen] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [googleCalendars, setGoogleCalendars] = useState<GoogleCalendarDestination[]>([]);
  const [loadingGoogle, setLoadingGoogle] = useState(false);
  const [creating, setCreating] = useState(false);
  const [googleError, setGoogleError] = useState('');
  const [googleWorkerReady, setGoogleWorkerReady] = useState<boolean | null>(mode === 'demo' ? true : null);
  const [form, setForm] = useState({
    name: 'Discovery call',
    slug: 'discovery-call',
    timezone: workspace?.timezone || 'America/Denver',
    duration: '30',
    destination: 'crm',
  });
  const calendarSubmissionKey = useRef(crypto.randomUUID());

  function rotateCalendarSubmissionKey() {
    calendarSubmissionKey.current = crypto.randomUUID();
  }

  function updateCalendarForm(next: typeof form) {
    if (
      form.name !== next.name
      || form.slug !== next.slug
      || form.timezone !== next.timezone
      || form.duration !== next.duration
      || form.destination !== next.destination
    ) rotateCalendarSubmissionKey();
    setForm(next);
  }
  const upcoming = appointments
    .filter((item) => (
      item.status !== 'cancelled' || item.provider_sync_status === 'conflict'
    ) && apiUtcDate(item.start_at).getTime() >= Date.now())
    .sort((a, b) => apiUtcDate(a.start_at).getTime() - apiUtcDate(b.start_at).getTime());
  const scheduledCount = upcoming.filter((item) => item.status !== 'cancelled').length;
  const attentionCount = upcoming.filter((item) => (
    item.provider_sync_status === 'conflict'
    || item.provider_sync_status === 'action_needed'
  )).length;

  useEffect(() => {
    if (workspace?.timezone) {
      rotateCalendarSubmissionKey();
      setForm((current) => ({ ...current, timezone: workspace.timezone || current.timezone }));
    }
  }, [workspace?.id, workspace?.timezone]);

  useEffect(() => {
    let active = true;
    if (mode !== 'authenticated' || !workspace) {
      setGoogleWorkerReady(mode === 'demo' ? true : null);
      return () => { active = false; };
    }
    setGoogleWorkerReady(null);
    const refreshIntegrationStatus = async () => {
      try {
        const statuses = await crmApi.integrations.list(workspace.id);
        if (!active) return;
        const google = statuses.find((item) => item.provider === 'google');
        setGoogleWorkerReady(Boolean(
          google?.platform_configured
          && google.capabilities.event_write
          && google.capabilities.scheduling_worker,
        ));
      } catch {
        if (active) setGoogleWorkerReady(false);
      }
    };
    void refreshIntegrationStatus();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshAlpha();
        void refreshIntegrationStatus();
      }
    }, 10_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [mode, workspace?.id]);

  async function openCreateCalendar() {
    rotateCalendarSubmissionKey();
    setCreateOpen(true);
    setError('');
    setGoogleError('');
    setGoogleCalendars([]);
    setForm((current) => ({ ...current, destination: 'crm' }));
    if (!workspace || mode !== 'authenticated') return;
    setLoadingGoogle(true);
    try {
      const result = await crmApi.integrations.testGoogle(workspace.id);
      setGoogleCalendars(result.calendars.filter((calendar) => calendar.access_role === 'owner' || calendar.access_role === 'writer'));
    } catch (loadError) {
      setGoogleError(loadError instanceof Error ? loadError.message : 'Google calendars could not be loaded.');
    } finally {
      setLoadingGoogle(false);
    }
  }

  function selectDestination(value: string) {
    const googleCalendarId = value.startsWith('google:') ? value.slice('google:'.length) : '';
    const selectedCalendar = googleCalendars.find((calendar) => calendar.id === googleCalendarId);
    updateCalendarForm({
      ...form,
      destination: googleCalendarId ? value : 'crm',
      timezone: selectedCalendar?.timezone || form.timezone,
    });
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (creating) return;
    setCreating(true);
    setError('');
    const providerCalendarId = form.destination.startsWith('google:') ? form.destination.slice('google:'.length) : null;
    try {
      await createCalendar({
        name: form.name,
        slug: form.slug,
        timezone: form.timezone,
        duration_minutes: Number(form.duration),
        provider: providerCalendarId ? 'google' : 'crm',
        provider_calendar_id: providerCalendarId,
        availability: {
          monday: [{ start: '09:00', end: '17:00' }], tuesday: [{ start: '09:00', end: '17:00' }],
          wednesday: [{ start: '09:00', end: '17:00' }], thursday: [{ start: '09:00', end: '17:00' }], friday: [{ start: '09:00', end: '15:00' }],
        },
      }, calendarSubmissionKey.current);
      rotateCalendarSubmissionKey();
      setCreateOpen(false);
      setSaved(providerCalendarId ? 'Booking calendar created with Google availability and automatic guest invitations.' : 'CRM-only booking calendar created. It is available through its public link.');
    } catch (submitError) {
      const isAmbiguousFailure = !(submitError instanceof CRMApiError)
        || submitError.status === 408
        || submitError.status === 425
        || submitError.status === 429
        || submitError.status >= 500;
      if (!isAmbiguousFailure) rotateCalendarSubmissionKey();
      setError(submitError instanceof Error ? submitError.message : 'Calendar could not be created.');
    } finally {
      setCreating(false);
    }
  }

  return <div><PageHeader eyebrow="SCHEDULING" title="Calendars & bookings" description="Publish availability, prevent double booking, and keep each appointment on the customer timeline." actions={<><Pill tone="amber">{mode === 'demo' ? 'Demo scheduler' : 'CRM scheduler'}</Pill><Button onClick={() => void openCreateCalendar()}><Plus size={16} /> New calendar</Button></>} />
    {saved && <section className="success-banner"><CheckCircle2 size={17} /> {saved}</section>}
    <section className="calendar-resource-grid">{calendars.map((calendar) => {
      const publicSlug = calendar.public_id || calendar.slug;
      const publicPath = `/book/${mode === 'demo' ? 'demo' : workspace?.slug || 'workspace'}/${publicSlug}`;
      const status = calendarStatus(calendar, googleWorkerReady);
      return <article className="panel calendar-resource" key={calendar.id}><header><span><CalendarDays size={20} /></span><Pill tone={status.tone}>{status.label}</Pill></header><h2>{calendar.name}</h2><p>{calendar.duration_minutes} minutes · {calendar.timezone}</p>{calendar.provider === 'google' && <p>Writes to {calendar.provider_calendar_name || 'the selected Google calendar'}</p>}<div><span>Public booking link</span><code>{publicPath}</code></div><footer><Link className="button button--secondary button--sm" target="_blank" to={publicPath}>Open booking page <ArrowRight size={14} /></Link><button className="button button--ghost button--sm" onClick={() => void navigator.clipboard?.writeText(`${window.location.origin}/crm${publicPath}`)}><Copy size={14} /> Copy link</button></footer></article>;
    })}{!calendars.length && <EmptyState title="Create your first booking calendar" description="Set a duration, choose CRM or Google as its destination, then share the public link." action={<Button onClick={() => void openCreateCalendar()}>Create calendar</Button>} />}</section>
    <section className="panel appointment-list"><header className="panel__header"><div><span className="eyebrow">UPCOMING</span><h2>Booked appointments</h2></div><div><Pill tone="purple">{scheduledCount} scheduled</Pill>{attentionCount > 0 && <Pill tone="rose">{attentionCount} needs attention</Pill>}</div></header>{upcoming.map((appointment) => {
      const timezone = safeTimezone(appointment.timezone, workspace?.timezone || 'UTC');
      const sync = appointmentSyncStatus(appointment.provider, appointment.provider_sync_status);
      const eventUrl = safeGoogleEventUrl(appointment.provider_event_url);
      const contact = contacts.find((item) => item.id === appointment.contact_id);
      const contactName = appointment.contact_name || `${appointment.first_name || contact?.first_name || ''} ${appointment.last_name || contact?.last_name || ''}`.trim() || appointment.email || contact?.email || 'Booked guest';
      const startsAt = apiUtcDate(appointment.start_at);
      return <div key={appointment.id}><span className="appointment-date"><strong>{startsAt.toLocaleDateString([], { day: '2-digit', timeZone: timezone })}</strong><small>{startsAt.toLocaleDateString([], { month: 'short', timeZone: timezone })}</small></span><div><strong>{contactName}</strong><small>{startsAt.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: timezone, timeZoneName: 'short' })} · {timezone}</small></div><Pill tone={appointment.status === 'cancelled' ? 'rose' : 'green'}>{appointment.status}</Pill><span><Pill tone={sync.tone}>{sync.label}</Pill>{eventUrl && <> · <a href={eventUrl} target="_blank" rel="noreferrer">Open event</a></>}</span></div>;
    })}{!upcoming.length && <EmptyState title="No appointments yet" description="Share a public booking link to receive your first appointment." />}</section>
    <section className="sandbox-notice"><ShieldCheck size={17} /><span><strong>Google scheduling is live only for calendars linked below.</strong> Those calendars block Google busy times and create guest invitations automatically. CRM-only calendars stay internal; Microsoft scheduling remains preview-only.</span></section>
    {createOpen && <Modal title="Create a booking calendar" description="Choose where confirmed appointments should be written, then set the public schedule’s duration and timezone." onClose={() => { if (!creating) { rotateCalendarSubmissionKey(); setCreateOpen(false); } }}><form className="modal-form" onSubmit={submit}><label>Calendar name<input required disabled={creating} value={form.name} onChange={(event) => updateCalendarForm({ ...form, name: event.target.value })} /></label><label>Public slug<input required disabled={creating} pattern="[a-z0-9-]+" value={form.slug} onChange={(event) => updateCalendarForm({ ...form, slug: event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') })} /></label><label>Scheduling destination<select aria-label="Scheduling destination" disabled={creating} value={form.destination} onChange={(event) => selectDestination(event.target.value)}><option value="crm">CRM only — no external invitation</option>{googleCalendars.map((calendar) => <option key={calendar.id} value={`google:${calendar.id}`}>Google · {calendar.summary}{calendar.primary ? ' (Primary)' : ''}</option>)}</select><small>{loadingGoogle ? 'Checking your connected Google account…' : form.destination.startsWith('google:') ? 'Bookings check Google free/busy and send a Google Calendar invitation.' : 'Bookings stay in CRM and do not create an external event.'}</small></label>{googleError && <div className="integration-boundary"><ShieldCheck size={15} /><span>Google is unavailable: {googleError} <Link to={`/app/${workspace?.slug || 'workspace'}/integrations?provider=google`}>Open integration setup</Link></span></div>}{!loadingGoogle && !googleError && mode === 'authenticated' && !googleCalendars.length && <div className="integration-boundary"><ShieldCheck size={15} /><span>No writable Google calendars were found. You can create a CRM-only calendar or <Link to={`/app/${workspace?.slug || 'workspace'}/integrations?provider=google`}>review the Google connection</Link>.</span></div>}<div className="form-row"><label>Duration<select disabled={creating} value={form.duration} onChange={(event) => updateCalendarForm({ ...form, duration: event.target.value })}><option value="15">15 minutes</option><option value="30">30 minutes</option><option value="45">45 minutes</option><option value="60">60 minutes</option></select></label><label>Calendar timezone<input aria-label="Calendar timezone" required disabled={creating} value={form.timezone} onChange={(event) => updateCalendarForm({ ...form, timezone: event.target.value })} /><small>Availability and confirmation times use this IANA timezone.</small></label></div>{error && <div className="form-error">{error}</div>}<div className="modal-form__actions"><Button type="button" variant="ghost" disabled={creating} onClick={() => { rotateCalendarSubmissionKey(); setCreateOpen(false); }}>Cancel</Button><Button type="submit" disabled={creating}>{creating ? 'Creating…' : 'Create calendar'}</Button></div></form></Modal>}
  </div>;
}

export function AutomationsPage() {
  const { workflows, createWorkflow, simulateWorkflow, publishWorkflow, mode } = useCRM();
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedId, setSelectedId] = useState('');
  const [simulation, setSimulation] = useState<WorkflowSimulation | null>(null);
  const [simulating, setSimulating] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ name: 'New lead follow-up', createTask: true, sendMessage: false });
  const selectedWorkflow = workflows.find((item) => item.id === selectedId);
  const published = workflows.filter((item) => item.status === 'published');
  const totalRuns = workflows.reduce((sum, item) => sum + (item.run_count || 0), 0);

  async function create(event: React.FormEvent) {
    event.preventDefault(); setError('');
    const actions: WorkflowAction[] = [];
    if (form.createTask) actions.push({ type: 'create_task', title: 'Review new lead', priority: 'high' });
    if (form.sendMessage) actions.push({ type: 'send_sandbox_message', channel: 'email', body: 'Thanks for reaching out. We will follow up soon.' });
    if (!actions.length) { setError('Choose at least one action.'); return; }
    try { const workflow = await createWorkflow({ name: form.name, trigger: 'lead.created', actions }); setSelectedId(workflow.id); setCreateOpen(false); }
    catch (createError) { setError(createError instanceof Error ? createError.message : 'Workflow could not be created.'); }
  }

  async function simulate(id: string) {
    setSelectedId(id); setSimulation(null); setSimulating(true); setError('');
    try { setSimulation(await simulateWorkflow(id)); }
    catch (simulateError) { setError(simulateError instanceof Error ? simulateError.message : 'Simulation could not run.'); }
    finally { setSimulating(false); }
  }

  async function publish(id: string) {
    setError('');
    try { await publishWorkflow(id); setSimulation(null); }
    catch (publishError) { setError(publishError instanceof Error ? publishError.message : 'Workflow could not be published.'); }
  }

  return <div><PageHeader eyebrow="SAFE AUTOMATION" title="Automations" description="Lead-created workflows persist, simulate their side effects, and publish as immutable runnable versions." actions={<><Pill tone="amber">{mode === 'demo' ? 'Demo engine' : 'Alpha engine'}</Pill><Button onClick={() => setCreateOpen(true)}><Plus size={16} /> New workflow</Button></>} />
    <section className="automation-stats"><article><span><GitBranch size={18} /></span><div><strong>{workflows.length}</strong><small>total workflows</small></div></article><article><span><CheckCircle2 size={18} /></span><div><strong>{published.length}</strong><small>published versions</small></div></article><article><span><Zap size={18} /></span><div><strong>{totalRuns}</strong><small>lead runs recorded</small></div></article><article><span><CircleDollarSign size={18} /></span><div><strong>$0.00</strong><small>external provider spend</small></div></article></section>
    <section className="sandbox-notice"><ShieldCheck size={17} /><span><strong>Alpha workflows run only approved built-in actions.</strong> Message actions remain sandboxed; publishing cannot send through an external provider.</span></section>
    <section className="panel data-panel"><div className="data-table-wrap"><table className="data-table automation-table"><thead><tr><th>Workflow</th><th>Trigger</th><th>Status</th><th>Actions</th><th>Runs</th><th>Updated</th><th /></tr></thead><tbody>{workflows.map((workflow) => <tr key={workflow.id}><td><div className="automation-name"><span><GitBranch size={16} /></span><strong>{workflow.name}</strong></div></td><td>Lead created</td><td><Pill tone={workflow.status === 'published' ? 'green' : 'neutral'}>{workflow.status === 'published' && <span className="pulse-dot" />}{workflow.status}</Pill></td><td>{workflow.actions.length}</td><td>{workflow.run_count || 0}</td><td>{workflow.updated_at ? new Date(workflow.updated_at).toLocaleDateString() : '—'}</td><td><Button variant="secondary" size="sm" onClick={() => void simulate(workflow.id)} disabled={simulating && selectedId === workflow.id}><Play size={14} /> {simulating && selectedId === workflow.id ? 'Testing…' : 'Simulate'}</Button></td></tr>)}</tbody></table></div>{!workflows.length && <EmptyState title="No workflows yet" description="Create a lead-created workflow, test every side effect, then publish it." action={<Button onClick={() => setCreateOpen(true)}>Create workflow</Button>} />}</section>
    {error && <div className="toast-error" onClick={() => setError('')}>{error}</div>}
    {createOpen && <Modal title="Create a basic workflow" description="For external alpha, workflows start when a lead is created and use a small safe action set." onClose={() => setCreateOpen(false)}><form className="modal-form" onSubmit={create}><label>Workflow name<input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label><div className="workflow-trigger-card"><span><Zap size={16} /></span><div><strong>Trigger: lead created</strong><p>Runs after a public form creates or updates a lead.</p></div></div><fieldset className="workflow-actions-field"><legend>Actions</legend><label><input type="checkbox" checked={form.createTask} onChange={(event) => setForm({ ...form, createTask: event.target.checked })} /><span><strong>Create a review task</strong><small>Assigned inside CRM with high priority.</small></span></label><label><input type="checkbox" checked={form.sendMessage} onChange={(event) => setForm({ ...form, sendMessage: event.target.checked })} /><span><strong>Save a sandbox email</strong><small>Records the intended reply without external delivery.</small></span></label></fieldset>{error && <div className="form-error">{error}</div>}<div className="modal-form__actions"><Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>Cancel</Button><Button type="submit">Create draft</Button></div></form></Modal>}
    {simulation && selectedWorkflow && <div className="drawer-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setSimulation(null)}><aside className="simulation-drawer"><header><div><span className="eyebrow">FIXTURE TEST</span><h2>{selectedWorkflow.name}</h2></div><button className="icon-button" onClick={() => setSimulation(null)}>×</button></header><div className="simulation-status"><span><Play size={16} /></span><div><strong>Simulation {simulation.status}</strong><p>Fixture: sample lead · all provider side effects mocked</p></div><Pill tone={simulation.status === 'passed' ? 'green' : 'rose'}>{simulation.status}</Pill></div><div className="simulation-timeline"><div><span><Check size={14} /></span><div><strong>Trigger</strong><p>Lead created fixture accepted</p></div><small>0:00</small></div>{simulation.actions.map((action, index) => <div key={`${action.type}-${index}`}><span><Check size={14} /></span><div><strong>{action.type.replaceAll('_', ' ')}</strong><p>{action.detail}</p></div><small>{action.status}</small></div>)}</div><div className="simulation-cost"><div><span>Estimated provider cost</span><strong>${((simulation.estimated_cost_cents || 0) / 100).toFixed(2)}</strong></div><div><span>External effects</span><strong>Mocked</strong></div></div><footer><Button variant="secondary" onClick={() => void simulate(selectedWorkflow.id)}><RotateCcw size={15} /> Run again</Button>{selectedWorkflow.status !== 'published' && <Button onClick={() => void publish(selectedWorkflow.id)}>Publish workflow</Button>}</footer></aside></div>}
  </div>;
}

const defaultLeadFields: LeadFormField[] = [
  { key: 'first_name', label: 'First name', type: 'text', required: true },
  { key: 'last_name', label: 'Last name', type: 'text', required: true },
  { key: 'email', label: 'Work email', type: 'email', required: true },
  { key: 'phone', label: 'Mobile phone', type: 'tel' },
  { key: 'company_name', label: 'Company', type: 'text' },
];

export function FormsPage() {
  const { leadForms, pipelines, createLeadForm, publishLeadForm, workspace, mode } = useCRM();
  const [createOpen, setCreateOpen] = useState(false);
  const [error, setError] = useState('');
  const [publishing, setPublishing] = useState('');
  const pipeline = pipelines[0];
  const [form, setForm] = useState({ name: 'Book a consultation', slug: 'book-a-consultation', createOpportunity: true });

  async function create(event: React.FormEvent) {
    event.preventDefault(); setError('');
    try {
      await createLeadForm({
        name: form.name,
        slug: form.slug,
        fields: defaultLeadFields,
        pipeline_id: pipeline?.id,
        stage_id: pipeline?.stages[0]?.id,
        create_opportunity: form.createOpportunity,
        opportunity_name: form.name,
      });
      setCreateOpen(false);
    } catch (createError) { setError(createError instanceof Error ? createError.message : 'Lead form could not be created.'); }
  }

  async function publish(id: string) {
    setPublishing(id); setError('');
    try { await publishLeadForm(id); }
    catch (publishError) { setError(publishError instanceof Error ? publishError.message : 'Lead form could not be published.'); }
    finally { setPublishing(''); }
  }

  return <div><PageHeader eyebrow="LEAD CAPTURE" title="Lead forms" description="Create public forms that deduplicate contacts, capture channel consent, and optionally open pipeline opportunities." actions={<Button onClick={() => setCreateOpen(true)}><Plus size={16} /> New lead form</Button>} />
    <section className="sandbox-notice"><ShieldCheck size={17} /><span><strong>Consent is never implied.</strong> Every public form shows separate email and SMS choices and stores the disclosure, source, form version, and timestamp with the contact.</span></section>
    <div className="lead-form-grid">{leadForms.map((leadForm) => {
      const publicSlug = leadForm.public_id || leadForm.slug || leadForm.id;
      const publicPath = `/forms/${mode === 'demo' ? 'demo' : workspace?.slug || 'workspace'}/${publicSlug}`;
      return <article className="panel lead-form-card" key={leadForm.id}><header><span className="lead-form-icon"><FileText size={20} /></span><Pill tone={leadForm.status === 'published' ? 'green' : 'neutral'}>{leadForm.status}</Pill></header><h2>{leadForm.name}</h2><p>{leadForm.fields.length} fields · {leadForm.create_opportunity ? 'Creates an opportunity' : 'Contact only'}</p><div className="lead-form-metrics"><span><strong>{leadForm.submission_count || 0}</strong><small>submissions</small></span><span><strong>{leadForm.status === 'published' ? 'On' : 'Off'}</strong><small>public capture</small></span></div><div className="lead-form-link"><code>{publicPath}</code><button onClick={() => void navigator.clipboard?.writeText(`${window.location.origin}/crm${publicPath}`)}><Copy size={14} /> Copy</button></div><footer>{leadForm.status === 'published' ? <Link target="_blank" className="button button--secondary button--sm" to={publicPath}>Open public form <ArrowRight size={14} /></Link> : <Button size="sm" onClick={() => void publish(leadForm.id)} disabled={publishing === leadForm.id}>{publishing === leadForm.id ? 'Publishing…' : 'Publish form'}</Button>}<span>{leadForm.updated_at ? `Updated ${new Date(leadForm.updated_at).toLocaleDateString()}` : 'Ready to configure'}</span></footer></article>;
    })}</div>
    {!leadForms.length && <section className="panel"><EmptyState title="Create your first lead form" description="Start with contact details, explicit channel consent, and optional opportunity creation." action={<Button onClick={() => setCreateOpen(true)}>Create form</Button>} /></section>}
    {error && <div className="toast-error" onClick={() => setError('')}>{error}</div>}
    {createOpen && <Modal title="Create a lead form" description="The alpha form starts with five standard contact fields and explicit consent choices." onClose={() => setCreateOpen(false)}><form className="modal-form" onSubmit={create}><label>Form name<input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label><label>Public slug<input required pattern="[a-z0-9-]+" value={form.slug} onChange={(event) => setForm({ ...form, slug: event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') })} /></label><div className="field-preview"><span className="eyebrow">INCLUDED FIELDS</span>{defaultLeadFields.map((field) => <span key={field.key}><Check size={13} /> {field.label}{field.required ? ' · required' : ''}</span>)}</div><label className="checkbox-row"><input type="checkbox" checked={form.createOpportunity} onChange={(event) => setForm({ ...form, createOpportunity: event.target.checked })} /><span>Create an opportunity in {pipeline?.name || 'the default pipeline'} after submission.</span></label>{error && <div className="form-error">{error}</div>}<div className="modal-form__actions"><Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>Cancel</Button><Button type="submit">Create draft</Button></div></form></Modal>}
  </div>;
}

export function SitesPage() {
  const [tab, setTab] = useState('Sites');
  const { mode } = useCRM();
  const assets = [{ name: 'Northstar homepage', type: 'Website', status: 'Published', updated: '2 days ago', visits: '2,481', conversion: '4.8%' }, { name: 'Strategy call funnel', type: 'Funnel', status: 'Published', updated: '5 days ago', visits: '884', conversion: '12.3%' }, { name: 'Q3 growth guide', type: 'Landing page', status: 'Draft', updated: 'Yesterday', visits: '—', conversion: '—' }];
  if (mode !== 'demo') return <div><PageHeader eyebrow="CREATE & ACQUIRE" title="Sites & campaigns" description="The unified site, funnel, email, social, and template builder is staged for a later release." /><ReadinessPanel icon={<LayoutTemplate size={30} />} eyebrow="PREVIEW MODULE" title="The block builder is not active yet." description="Customer workspaces do not display sample sites or conversion metrics. Lead forms remain available in their dedicated, API-backed workspace." bullets={['Canonical schema-driven source is still being built', 'Publishing will require version history and rollback', 'Custom domains will require verified tenant routing']} action={<Link className="button button--primary" to="../forms">Open working lead forms <ArrowRight size={15} /></Link>} /></div>;
  return <div><PageHeader eyebrow="CREATE & ACQUIRE" title="Sites & campaigns" description="Create customer experiences from one reusable, accessible block system." actions={<Button><Plus size={16} /> Create new</Button>} /><div className="section-tabs">{['Sites', 'Email', 'Forms', 'Social', 'Templates'].map((item) => <button key={item} onClick={() => setTab(item)} className={tab === item ? 'active' : ''}>{item}</button>)}</div>{tab === 'Sites' ? <><div className="asset-grid">{assets.map((asset, index) => <article className="asset-card" key={asset.name}><div className={`asset-card__preview asset-card__preview--${index + 1}`}><div className="mini-browser"><span /><span /><span /></div><div className="mini-page"><i /><strong /><p /><p /><button /></div><span className="asset-type"><Globe2 size={13} /> {asset.type}</span></div><div className="asset-card__body"><header><div><h3>{asset.name}</h3><span>Updated {asset.updated}</span></div><button className="icon-button"><MoreHorizontal size={16} /></button></header><div><Pill tone={asset.status === 'Published' ? 'green' : 'neutral'}>{asset.status}</Pill><span><strong>{asset.visits}</strong> visits</span><span><strong>{asset.conversion}</strong> conversion</span></div></div></article>)}</div><ReadinessPanel icon={<LayoutTemplate size={30} />} eyebrow="UNIFIED BLOCK ENGINE" title="Build once, reuse everywhere." description="The same responsive sections will power sites, funnels, emails, stores, courses, and portals—without trapping your source in generated HTML." bullets={['Responsive, accessible output by default', 'Version history, preview, and one-click rollback', 'Reusable sections, variables, experiments, and custom domains']} action={<Button variant="secondary">Explore the builder roadmap <ArrowRight size={15} /></Button>} /></> : tab === 'Forms' ? <ReadinessPanel icon={<FileText size={30} />} eyebrow="WORKING IN EXTERNAL ALPHA" title="Lead forms are live in their own workspace." description="Create, publish, and test consent-aware lead capture without waiting for the broader site builder." bullets={['Public forms create or deduplicate contacts', 'Separate email and SMS consent evidence', 'Optional opportunity and workflow enrollment']} action={<Link className="button button--primary" to="../forms">Open lead forms <ArrowRight size={15} /></Link>} /> : <ReadinessPanel icon={tab === 'Email' ? <Mail size={30} /> : <LayoutTemplate size={30} />} title={`${tab} workspace is ready for configuration.`} description="The shared builder foundation is in place. Connect the appropriate provider and choose a starting template to activate this module." bullets={['Uses the same CRM records and segmentation', 'Draft, preview, approval, and rollback built in', 'Analytics return to the complete customer timeline']} action={<Button>Configure {tab.toLowerCase()}</Button>} />}</div>;
}

const projects = [{ name: 'Roam Works lifecycle launch', client: 'Roam Works', progress: 72, status: 'On track', due: 'Aug 14', tasks: '18 / 25' }, { name: 'Copper Lane revenue ops', client: 'Copper Lane', progress: 48, status: 'At risk', due: 'Aug 28', tasks: '12 / 31' }, { name: 'Kinship multi-location rollout', client: 'Kinship Home', progress: 24, status: 'On track', due: 'Sep 18', tasks: '7 / 29' }, { name: 'Atlas brand expansion', client: 'Atlas & Co.', progress: 8, status: 'Planning', due: 'Oct 02', tasks: '2 / 24' }];

export function ProjectsPage() {
  const { mode } = useCRM();
  if (mode !== 'demo') return <div><PageHeader eyebrow="CLIENT DELIVERY" title="Projects" description="Projects, milestones, deliverables, files, and approvals are staged for a later release." /><ReadinessPanel icon={<FileCheck2 size={30} />} eyebrow="PREVIEW MODULE" title="Client delivery is not active yet." description="This workspace will show only tenant-backed project data after the project API, permissions, audit events, and file boundaries pass acceptance testing." bullets={['No sample projects are mixed into customer workspaces', 'Projects will connect won opportunities to delivery', 'Approvals and files will remain tenant-isolated and auditable']} /></div>;
  return <div><PageHeader eyebrow="CLIENT DELIVERY" title="Projects" description="Turn won revenue into clear, collaborative delivery." actions={<Button><Plus size={16} /> New project</Button>} /><section className="project-overview"><article><strong>4</strong><span>active projects</span></article><article><strong>39</strong><span>open deliverables</span></article><article><strong>94%</strong><span>on-time rate</span></article><article><strong>2</strong><span>awaiting approval</span></article></section><div className="project-grid">{projects.map((project) => <article className="project-card" key={project.name}><header><span className="project-card__icon"><BriefcaseIcon /></span><button className="icon-button"><MoreHorizontal size={16} /></button></header><Pill tone={project.status === 'On track' ? 'green' : project.status === 'At risk' ? 'rose' : 'neutral'}>{project.status}</Pill><h3>{project.name}</h3><p>{project.client}</p><div className="project-card__progress"><div><span>Progress</span><strong>{project.progress}%</strong></div><div><span style={{ width: `${project.progress}%` }} /></div></div><footer><span><CheckCircle2 size={14} /> {project.tasks} tasks</span><span><CalendarDays size={14} /> {project.due}</span></footer></article>)}</div><section className="panel approval-strip"><div><span><FileCheck2 size={20} /></span><div><strong>Two deliverables need your approval</strong><p>Reviewing them today keeps both projects on schedule.</p></div></div><Button variant="secondary">Review approvals <ArrowRight size={15} /></Button></section></div>;
}

function BriefcaseIcon() { return <FileText size={19} />; }

const tickets = [{ id: 'CS-1842', subject: 'Update billing contact', customer: 'Roam Works', priority: 'Normal', status: 'Open', assignee: 'Alex Morgan', age: '18m' }, { id: 'CS-1841', subject: 'Form submission not appearing', customer: 'Copper Lane', priority: 'High', status: 'Investigating', assignee: 'Sam Ortiz', age: '1h' }, { id: 'CS-1839', subject: 'Add teammate to workspace', customer: 'Kinship Home', priority: 'Normal', status: 'Waiting', assignee: 'Mina Park', age: '3h' }, { id: 'CS-1834', subject: 'Invoice tax question', customer: 'Atlas & Co.', priority: 'Low', status: 'Open', assignee: 'Alex Morgan', age: 'Yesterday' }];

export function TicketsPage() {
  const { mode } = useCRM();
  if (mode !== 'demo') return <div><PageHeader eyebrow="CUSTOMER SUPPORT" title="Tickets" description="Cases, queues, SLAs, assignments, and customer requests are staged for a later release." /><ReadinessPanel icon={<TicketCheck size={30} />} eyebrow="PREVIEW MODULE" title="The support desk is not active yet." description="Real tickets will appear only after the tenant-scoped ticket API and notification paths are complete." bullets={['No sample ticket counts in customer workspaces', 'Queue ownership and SLA timers will be server-enforced', 'Customer portal requests will share the same audited case history']} /></div>;
  return <div><PageHeader eyebrow="CUSTOMER SUPPORT" title="Tickets" description="Resolve requests with full relationship, purchase, and project context." actions={<Button><Plus size={16} /> New ticket</Button>} /><section className="ticket-metrics"><article><span><Inbox size={18} /></span><div><strong>8</strong><small>open</small></div></article><article><span><Clock3 size={18} /></span><div><strong>1h 24m</strong><small>first response</small></div></article><article><span><CheckCircle2 size={18} /></span><div><strong>94%</strong><small>within SLA</small></div></article><article><span><Sparkles size={18} /></span><div><strong>68%</strong><small>AI draft accepted</small></div></article></section><section className="panel data-panel"><div className="table-toolbar"><div className="filter-tabs"><button className="active">Mine <span>3</span></button><button>Unassigned <span>2</span></button><button>All open <span>8</span></button></div><label className="search-field"><Search size={15} /><input placeholder="Search tickets…" /></label></div><div className="data-table-wrap"><table className="data-table ticket-table"><thead><tr><th>Ticket</th><th>Customer</th><th>Priority</th><th>Status</th><th>Assignee</th><th>Age</th><th /></tr></thead><tbody>{tickets.map((ticket) => <tr key={ticket.id}><td><div><small>{ticket.id}</small><strong>{ticket.subject}</strong></div></td><td>{ticket.customer}</td><td><Pill tone={ticket.priority === 'High' ? 'rose' : ticket.priority === 'Low' ? 'neutral' : 'blue'}>{ticket.priority}</Pill></td><td><Pill tone={ticket.status === 'Investigating' ? 'purple' : ticket.status === 'Waiting' ? 'amber' : 'green'}>{ticket.status}</Pill></td><td><span className="owner-cell"><Avatar name={ticket.assignee} size="sm" /> {ticket.assignee}</span></td><td>{ticket.age}</td><td><button className="icon-button"><MoreHorizontal size={16} /></button></td></tr>)}</tbody></table></div></section></div>;
}

export function ReportsPage() {
  const { mode } = useCRM();
  if (mode !== 'demo') return <div><PageHeader eyebrow="DECISION INTELLIGENCE" title="Reports" description="Cross-channel attribution, revenue, service, and delivery reporting are staged for a later release." /><ReadinessPanel icon={<BarChart3 size={30} />} eyebrow="PREVIEW MODULE" title="Advanced reports are not active yet." description="The production report surface will read append-only tenant events from the analytics pipeline. Until then, customer workspaces show no simulated revenue or forecasts." bullets={['Core pipeline totals remain available on the dashboard', 'Exports will use tenant-filtered, auditable jobs', 'AI forecasts will include evidence and model-run history']} /></div>;
  const bars = [42, 56, 48, 64, 59, 73, 68, 82, 77, 91, 88, 96];
  return <div><PageHeader eyebrow="DECISION INTELLIGENCE" title="Reports" description="Live revenue, acquisition, service, and delivery signals—without spreadsheet stitching." actions={<><button className="select-button">Last 90 days <ChevronDown size={15} /></button><Button variant="secondary">Export</Button></>} /><section className="metrics-grid"><article className="report-metric"><span>Revenue</span><strong>$92,480</strong><small><ArrowRight size={13} /> +16.2%</small></article><article className="report-metric"><span>New customers</span><strong>28</strong><small><ArrowRight size={13} /> +12.0%</small></article><article className="report-metric"><span>Acquisition cost</span><strong>$184</strong><small className="positive">↓ 8.4%</small></article><article className="report-metric"><span>Lifetime value</span><strong>$8,620</strong><small><ArrowRight size={13} /> +6.8%</small></article></section><section className="reports-grid"><article className="panel report-revenue"><header className="panel__header"><div><span className="eyebrow">REVENUE BY MONTH</span><h2>Growth trend</h2></div><Pill tone="green">On track</Pill></header><div className="big-bar-chart">{bars.map((height, index) => <div key={index}><span style={{ height: `${height}%` }} /><small>{index % 2 === 0 ? ['Aug', 'Oct', 'Dec', 'Feb', 'Apr', 'Jun'][index / 2] : ''}</small></div>)}</div></article><article className="panel source-report"><header className="panel__header"><div><span className="eyebrow">LEAD SOURCES</span><h2>What’s converting</h2></div><BarChart3 size={17} /></header>{[['Referral', 38, '$34.2k'], ['Website', 27, '$26.8k'], ['Partner', 19, '$18.4k'], ['Outbound', 10, '$8.9k'], ['Other', 6, '$4.1k']].map(([name, value, revenue]) => <div className="source-row" key={name}><span>{name}</span><div><i style={{ width: `${Number(value) * 2}%` }} /></div><strong>{value}%</strong><small>{revenue}</small></div>)}</article><article className="panel funnel-report"><header className="panel__header"><div><span className="eyebrow">FUNNEL HEALTH</span><h2>Stage conversion</h2></div><Pill tone="purple">31.8% won</Pill></header>{[['New leads', '184', '100%'], ['Qualified', '98', '53%'], ['Proposal', '61', '33%'], ['Decision', '44', '24%'], ['Won', '28', '15%']].map(([name, count, width]) => <div className="funnel-row" key={name}><span>{name}</span><div><i style={{ width }} /></div><strong>{count}</strong></div>)}</article><article className="panel forecast-report"><span className="eyebrow">AI FORECAST</span><h2>Likely close this quarter</h2><strong>$126,400</strong><p>Model confidence <b>82%</b></p><div><span style={{ width: '82%' }} /></div><ul><li><Sparkles size={14} /> $48k has strong buying signals</li><li><AlarmClock size={14} /> $12k needs attention this week</li><li><ShieldCheck size={14} /> Based on 842 activity signals</li></ul></article></section></div>;
}
