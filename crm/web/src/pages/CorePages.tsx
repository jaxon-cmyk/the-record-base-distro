import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BriefcaseBusiness,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  Circle,
  CircleDollarSign,
  Clock3,
  Filter,
  GripVertical,
  Mail,
  MessageSquareText,
  MoreHorizontal,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Target,
  UserRoundPlus,
  UsersRound,
  X,
  Zap,
} from 'lucide-react';
import { useCRM } from '../state/CRMContext';
import type { ConsentChannel, Contact, Opportunity, Task } from '../lib/types';
import { Avatar, Button, EmptyState, MetricCard, Modal, PageHeader, Pill } from '../components/UI';

const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

function shortDate(value?: string) {
  if (!value) return 'No date';
  const date = new Date(value);
  const delta = Math.round((Date.now() - date.getTime()) / 86_400_000);
  if (delta === 0) return 'Today';
  if (delta === 1) return 'Yesterday';
  if (delta > 1 && delta < 7) return `${delta} days ago`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function DashboardPage() {
  const { contacts, tasks, workspace } = useCRM();
  const openTasks = tasks.filter((task) => task.status !== 'completed');

  return (
    <div className="dashboard-page">
      <PageHeader
        eyebrow="SATURDAY · AUGUST 15, 2026 · UTAH"
        title="Good morning, Jaxon."
        description={`Here’s the pulse of ${workspace?.name || 'Haul & Home'} today.`}
        actions={<><Button variant="secondary"><CalendarClock size={16} /> Today’s route</Button><Button><Plus size={16} /> New pickup</Button></>}
      />

      <section className="metrics-grid">
        <MetricCard label="ORDERS TO PREPARE" value="12" change="↑ 4 since yesterday" tone="purple">
          <div className="micro-bars">{[32, 45, 38, 58, 53, 72, 67, 88].map((height, index) => <span key={index} style={{ height: `${height}%` }} />)}</div>
        </MetricCard>
        <MetricCard label="LISTINGS LIVE" value="38" change="6 added this week" tone="mint">
          <span className="metric-icon"><BriefcaseBusiness size={20} /></span>
        </MetricCard>
        <MetricCard label="CUSTOMERS" value={(contacts.length || 24).toLocaleString()} change="3 new requests today" tone="sand">
          <span className="metric-icon"><UsersRound size={20} /></span>
        </MetricCard>
        <MetricCard label="ORDERS READY" value="7" change="2 need a quick call" tone="rose">
          <span className="metric-icon"><CheckCircle2 size={20} /></span>
        </MetricCard>
      </section>

      <section className="dashboard-grid dashboard-grid--primary">
        <article className="panel revenue-panel">
          <header className="panel__header"><div><span className="eyebrow">PICKUP DEMAND</span><h2>Requests this week</h2></div><button className="select-button">Last 7 days <ChevronDown size={15} /></button></header>
          <div className="revenue-summary"><div><strong>24</strong><span><ArrowUpRight size={14} /> 18%</span><small>new requests</small></div><div><strong>18</strong><small>confirmed pickups</small></div><div><strong>92%</strong><small>show-up rate</small></div></div>
          <div className="revenue-chart">
            <div className="chart-y"><span>$40k</span><span>$30k</span><span>$20k</span><span>$10k</span><span>$0</span></div>
            <div className="chart-area">
              <div className="chart-gridlines"><i /><i /><i /><i /><i /></div>
              <svg viewBox="0 0 700 180" preserveAspectRatio="none" aria-hidden="true">
                <defs><linearGradient id="chartFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8d6cff" stopOpacity=".28" /><stop offset="1" stopColor="#8d6cff" stopOpacity="0" /></linearGradient></defs>
                <path d="M0 160 C65 150, 70 130, 120 134 S200 104, 250 116 S330 78, 380 90 S455 45, 510 64 S585 24, 700 34 L700 180 L0 180 Z" fill="url(#chartFill)" />
                <path d="M0 160 C65 150, 70 130, 120 134 S200 104, 250 116 S330 78, 380 90 S455 45, 510 64 S585 24, 700 34" fill="none" stroke="#8267e8" strokeWidth="3" vectorEffect="non-scaling-stroke" />
              </svg>
              <div className="chart-x"><span>May</span><span>Jun</span><span>Jul</span></div>
            </div>
          </div>
        </article>

        <article className="panel ai-focus-panel">
          <header><span><Sparkles size={18} /></span><div><div className="eyebrow">OWNER FOCUS</div><h2>Three moves for today</h2></div><Pill tone="green">On track</Pill></header>
          <div className="ai-focus-list">
            <button><span className="priority-number">1</span><div><strong>Confirm 1420 S 900 E</strong><p>Customer needs a 3-seat couch picked up before noon.</p><small><Zap size={13} /> High priority</small></div><ArrowRight size={16} /></button>
            <button><span className="priority-number">2</span><div><strong>Publish the Layton mattress set</strong><p>Photos and measurements are ready for review.</p><small><Clock3 size={13} /> 10 minutes</small></div><ArrowRight size={16} /></button>
            <button><span className="priority-number">3</span><div><strong>Reply to Rosa’s delivery question</strong><p>She is deciding between a queen mattress and sectional.</p><small><CheckCircle2 size={13} /> Warm lead</small></div><ArrowRight size={16} /></button>
          </div>
          <a className="panel-link" href="contacts">Open customer list <ArrowRight size={14} /></a>
        </article>
      </section>

      <section className="dashboard-grid dashboard-grid--secondary">
        <article className="panel pipeline-snapshot">
          <header className="panel__header"><div><span className="eyebrow">PICKUP BOARD</span><h2>Requests in motion</h2></div><a href="pipelines">Open board <ArrowRight size={14} /></a></header>
          <div className="pipeline-snapshot__bar"><span style={{ width: '29%' }} /><span style={{ width: '21%' }} /><span style={{ width: '19%' }} /><span style={{ width: '16%' }} /><span style={{ width: '15%' }} /></div>
          <div className="pipeline-snapshot__rows">
            {[['New request', '5', 'Pickup', 'blue'], ['Confirmed', '3', 'Today', 'purple'], ['On route', '2', 'Now', 'amber'], ['Delivered', '1', 'Done', 'rose'], ['Listed', '4', 'For sale', 'green']].map(([name, count, value, tone]) => <div key={name}><span className={`stage-dot stage-dot--${tone}`} /><strong>{name}</strong><span>{count} item{count === '1' ? '' : 's'}</span><b>{value}</b></div>)}
          </div>
        </article>
        <article className="panel task-snapshot">
          <header className="panel__header"><div><span className="eyebrow">TODAY’S ROUTE</span><h2>Up next</h2></div><a href="tasks">Open route <ArrowRight size={14} /></a></header>
          {(openTasks.length ? openTasks.slice(0, 3) : [{ id: 'route-1', title: 'Pick up sectional · Murray', related_name: '10:00 AM · Jordan Lee', due_at: new Date().toISOString(), priority: 'high' } as any]).map((task) => <div className="task-snapshot__row" key={task.id}><Circle size={17} /><div><strong>{task.title}</strong><span>{task.related_name}</span></div><small className="is-urgent">{task.due_at ? new Date(task.due_at).toLocaleDateString('en-US', { weekday: 'short', hour: 'numeric' }) : 'Anytime'}</small></div>)}
        </article>
        <article className="panel activity-snapshot">
          <header className="panel__header"><div><span className="eyebrow">LIVE ACTIVITY</span><h2>Customer pulse</h2></div><Activity size={17} /></header>
          <div className="timeline-list">
            <div><span className="timeline-icon timeline-icon--mint"><MessageSquareText size={14} /></span><p><strong>Rosa Martinez</strong> asked about delivery<small>12 minutes ago</small></p></div>
            <div><span className="timeline-icon timeline-icon--purple"><CircleDollarSign size={14} /></span><p><strong>Queen mattress set</strong> marked reserved<small>48 minutes ago</small></p></div>
            <div><span className="timeline-icon timeline-icon--sand"><UserRoundPlus size={14} /></span><p><strong>3 new requests</strong> came from the pickup form<small>2 hours ago</small></p></div>
            <div><span className="timeline-icon timeline-icon--blue"><CalendarClock size={14} /></span><p><strong>Jordan Lee</strong> pickup window confirmed<small>3 hours ago</small></p></div>
          </div>
        </article>
      </section>
    </div>
  );
}

export function InventoryPage() {
  const [query, setQuery] = useState('');
  const [items, setItems] = useState([
    { id: 1, name: 'Cloud gray sectional', category: 'Couches', location: 'Sandy', price: '$420', status: 'Published', condition: 'Good' },
    { id: 2, name: 'Queen mattress + frame', category: 'Mattresses', location: 'Murray', price: '$180', status: 'Published', condition: 'Clean' },
    { id: 3, name: 'Walnut 6-drawer dresser', category: 'Bedroom', location: 'Layton', price: '$145', status: 'Draft', condition: 'Solid wood' },
    { id: 4, name: 'Leather recliner pair', category: 'Living room', location: 'West Jordan', price: '$260', status: 'Reserved', condition: 'Very good' },
    { id: 5, name: 'King platform bed', category: 'Bedroom', location: 'Salt Lake City', price: '$220', status: 'Ready to publish', condition: 'Like new' },
  ]);
  const filtered = items.filter((item) => `${item.name} ${item.category} ${item.location}`.toLowerCase().includes(query.toLowerCase()));

  function togglePublished(id: number) {
    setItems((current) => current.map((item) => item.id === id ? { ...item, status: item.status === 'Published' ? 'Draft' : 'Published' } : item));
  }

  return <div>
    <PageHeader eyebrow="INVENTORY & LISTINGS" title="Inventory" description="Keep every mattress and furniture piece organized, priced, and ready to publish." actions={<><Button variant="secondary"><ArrowDownRight size={16} /> Import items</Button><Button><Plus size={16} /> Add item</Button></>} />
    <section className="inventory-stats">
      <article><span className="eyebrow">TOTAL ITEMS</span><strong>42</strong><small>5 need photos or details</small></article>
      <article><span className="eyebrow">PUBLISHED</span><strong>38</strong><small>Visible on the public site</small></article>
      <article><span className="eyebrow">RESERVED</span><strong>4</strong><small>Waiting for pickup or delivery</small></article>
      <article><span className="eyebrow">THIS MONTH</span><strong>$6,840</strong><small>Sales from listed items</small></article>
    </section>
    <section className="panel data-panel">
      <div className="table-toolbar"><label className="search-field"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search inventory…" /></label><div className="filter-tabs"><button className="active">All items</button><button>Published</button><button>Reserved</button><button>Drafts</button></div><Button variant="secondary" size="sm">Public site preview</Button></div>
      <div className="inventory-grid">{filtered.map((item) => <article className="inventory-card" key={item.id}><div className={`inventory-card__image inventory-card__image--${item.id}`}><span>H&amp;H</span><Pill tone={item.status === 'Published' ? 'green' : item.status === 'Reserved' ? 'amber' : 'neutral'}>{item.status}</Pill></div><div className="inventory-card__body"><div><span className="eyebrow">{item.category.toUpperCase()}</span><h3>{item.name}</h3><p>{item.condition} · {item.location}</p></div><strong>{item.price}</strong><div className="inventory-card__actions"><Button variant="secondary" size="sm">Edit item</Button><Button variant="ghost" size="sm" onClick={() => togglePublished(item.id)}>{item.status === 'Published' ? 'Unpublish' : 'Publish'}</Button></div></div></article>)}</div>
      {!filtered.length && <EmptyState title="No inventory matches" description="Try a different search or add a new item." />}
      <footer className="table-footer"><span>Showing {filtered.length} of {items.length} inventory items</span><span>Public listings update when you publish an item.</span></footer>
    </section>
  </div>;
}

export function ContactsPage() {
  const { contacts, createContact, consentsByContact, loadConsents, recordConsent } = useCRM();
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('All');
  const [selected, setSelected] = useState<Contact | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [consentOpen, setConsentOpen] = useState(false);
  const [consentForm, setConsentForm] = useState<{ channel: ConsentChannel; status: 'opted_in' | 'opted_out'; evidence: string }>({ channel: 'email', status: 'opted_out', evidence: '' });
  const [form, setForm] = useState({ first_name: '', last_name: '', email: '', phone: '', company_name: '', status: 'Lead' });
  const addOpen = searchParams.get('new') === '1';
  const filtered = useMemo(() => contacts.filter((contact) => {
    const haystack = `${contact.first_name} ${contact.last_name} ${contact.email} ${contact.company_name || ''}`.toLowerCase();
    return haystack.includes(query.toLowerCase()) && (status === 'All' || contact.status === status);
  }), [contacts, query, status]);
  const selectedConsents = selected ? consentsByContact[selected.id] || [] : [];

  useEffect(() => {
    if (selected) void loadConsents(selected.id).catch((loadError) => setError(loadError instanceof Error ? loadError.message : 'Consent history could not be loaded.'));
  }, [selected?.id]);

  async function saveConsent(event: React.FormEvent) {
    event.preventDefault();
    if (!selected) return;
    setSaving(true); setError('');
    try {
      await recordConsent(selected.id, {
        channel: consentForm.channel,
        status: consentForm.status,
        source: 'manual_workspace_update',
        evidence: { note: consentForm.evidence || 'Recorded manually by a workspace member.' },
      });
      setConsentOpen(false);
      setConsentForm({ channel: 'email', status: 'opted_out', evidence: '' });
    } catch (consentError) { setError(consentError instanceof Error ? consentError.message : 'Consent could not be recorded.'); }
    finally { setSaving(false); }
  }

  function closeAdd() {
    searchParams.delete('new');
    setSearchParams(searchParams, { replace: true });
    setError('');
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await createContact(form);
      setForm({ first_name: '', last_name: '', email: '', phone: '', company_name: '', status: 'Lead' });
      closeAdd();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Contact could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <PageHeader eyebrow="PEOPLE & COMPANIES" title="Contacts" description={`${contacts.length} active relationships, with every interaction in one timeline.`} actions={<><Button variant="secondary"><ArrowDownRight size={16} /> Import</Button><Button onClick={() => setSearchParams({ new: '1' })}><Plus size={16} /> Add contact</Button></>} />
      <section className="panel data-panel">
        <div className="table-toolbar">
          <label className="search-field"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search contacts…" /></label>
          <div className="filter-tabs">{['All', 'Lead', 'Qualified', 'Customer'].map((item) => <button key={item} className={status === item ? 'active' : ''} onClick={() => setStatus(item)}>{item}</button>)}</div>
          <button className="button button--secondary button--sm"><Filter size={15} /> Filters</button>
        </div>
        {filtered.length ? (
          <div className="data-table-wrap">
            <table className="data-table contacts-table">
              <thead><tr><th><input type="checkbox" aria-label="Select all contacts" /></th><th>Name</th><th>Company</th><th>Status</th><th>Source</th><th>Last activity</th><th>Owner</th><th /></tr></thead>
              <tbody>{filtered.map((contact) => <tr key={contact.id} onClick={() => setSelected(contact)}>
                <td onClick={(event) => event.stopPropagation()}><input type="checkbox" aria-label={`Select ${contact.first_name} ${contact.last_name}`} /></td>
                <td><div className="person-cell"><Avatar name={`${contact.first_name} ${contact.last_name}`} /><span><strong>{contact.first_name} {contact.last_name}</strong><small>{contact.email}</small></span></div></td>
                <td><strong className="table-secondary">{contact.company_name || '—'}</strong></td>
                <td><Pill tone={contact.status === 'Customer' ? 'green' : contact.status === 'Qualified' ? 'purple' : 'blue'}>{contact.status || 'Lead'}</Pill></td>
                <td>{contact.source || 'Manual'}</td><td>{shortDate(contact.last_activity_at)}</td><td>{contact.owner_name || 'Unassigned'}</td>
                <td><button className="icon-button" aria-label="More actions"><MoreHorizontal size={17} /></button></td>
              </tr>)}</tbody>
            </table>
          </div>
        ) : <EmptyState title="No contacts match" description="Adjust your filters or add a new relationship." action={<Button onClick={() => setSearchParams({ new: '1' })}>Add contact</Button>} />}
        <footer className="table-footer"><span>Showing {filtered.length} of {contacts.length} contacts</span><div><button disabled>Previous</button><button disabled>Next</button></div></footer>
      </section>

      {addOpen && <Modal title="Add a contact" description="Create a clean customer record. You can enrich it later." onClose={closeAdd}><form className="modal-form" onSubmit={submit}><div className="form-row"><label>First name<input required value={form.first_name} onChange={(event) => setForm({ ...form, first_name: event.target.value })} placeholder="Maya" /></label><label>Last name<input required value={form.last_name} onChange={(event) => setForm({ ...form, last_name: event.target.value })} placeholder="Chen" /></label></div><label>Email<input required type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} placeholder="maya@company.com" /></label><div className="form-row"><label>Phone<input value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} placeholder="(720) 555-0123" /></label><label>Company<input value={form.company_name} onChange={(event) => setForm({ ...form, company_name: event.target.value })} placeholder="Atlas & Co." /></label></div><label>Status<select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}><option>Lead</option><option>Qualified</option><option>Customer</option></select></label>{error && <div className="form-error">{error}</div>}<div className="modal-form__actions"><Button type="button" variant="ghost" onClick={closeAdd}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Add contact'}</Button></div></form></Modal>}

      {selected && <div className="drawer-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setSelected(null)}><aside className="record-drawer"><header><button className="icon-button" onClick={() => setSelected(null)}><X size={19} /></button><button className="icon-button"><MoreHorizontal size={18} /></button></header><div className="record-drawer__identity"><Avatar name={`${selected.first_name} ${selected.last_name}`} size="lg" /><h2>{selected.first_name} {selected.last_name}</h2><p>{selected.title || 'Contact'} at {selected.company_name || '—'}</p><Pill tone={selected.status === 'Customer' ? 'green' : 'purple'}>{selected.status}</Pill></div><div className="record-actions"><button><Mail size={17} /> Email</button><button><Phone size={17} /> Call</button><button><MessageSquareText size={17} /> Text</button></div><section><span className="eyebrow">CONTACT DETAILS</span><dl><div><dt>Email</dt><dd>{selected.email}</dd></div><div><dt>Phone</dt><dd>{selected.phone || 'Not added'}</dd></div><div><dt>Owner</dt><dd>{selected.owner_name || 'Unassigned'}</dd></div><div><dt>Source</dt><dd>{selected.source || 'Manual'}</dd></div></dl></section><section className="consent-section"><div className="drawer-section-head"><span className="eyebrow">CHANNEL CONSENT</span><button onClick={() => setConsentOpen(true)}>Record change</button></div>{selectedConsents.length ? <div className="consent-list">{selectedConsents.map((consent) => <div key={consent.id}><span><ShieldCheck size={15} /></span><div><strong>{consent.channel.toUpperCase()}</strong><small>{consent.source} · {shortDate(consent.captured_at || consent.created_at)}</small></div><Pill tone={consent.status === 'opted_in' ? 'green' : 'rose'}>{consent.status === 'opted_in' ? 'Opted in' : 'Opted out'}</Pill></div>)}</div> : <p className="consent-empty"><ShieldCheck size={15} /> No channel permission is recorded. Outbound messaging should remain blocked until evidence is captured.</p>}</section><section><span className="eyebrow">RECENT ACTIVITY</span><div className="drawer-timeline"><div><span /><p><strong>Opportunity updated</strong><small>Pipeline activity is retained in CRM</small></p></div><div><span /><p><strong>Contact created</strong><small>From {selected.source || 'manual entry'}</small></p></div></div></section></aside></div>}
      {selected && consentOpen && <Modal title="Record a consent change" description="Use the exact customer instruction and source. Opt-outs take effect immediately across human and automated sends." onClose={() => setConsentOpen(false)}><form className="modal-form" onSubmit={saveConsent}><div className="form-row"><label>Channel<select value={consentForm.channel} onChange={(event) => setConsentForm({ ...consentForm, channel: event.target.value as ConsentChannel })}><option value="email">Email</option><option value="sms">SMS</option><option value="voice">Voice</option><option value="whatsapp">WhatsApp</option></select></label><label>Status<select value={consentForm.status} onChange={(event) => setConsentForm({ ...consentForm, status: event.target.value as 'opted_in' | 'opted_out' })}><option value="opted_out">Opted out</option><option value="opted_in">Opted in</option></select></label></div><label>Evidence<textarea required value={consentForm.evidence} onChange={(event) => setConsentForm({ ...consentForm, evidence: event.target.value })} placeholder="For example: Customer replied STOP by SMS at 2:14 PM." /></label><div className="safety-note"><ShieldCheck size={17} /><span><strong>Manual opt-ins require real evidence.</strong> Do not mark someone opted in based on an assumption or a pre-checked box.</span></div>{error && <div className="form-error">{error}</div>}<div className="modal-form__actions"><Button type="button" variant="ghost" onClick={() => setConsentOpen(false)}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? 'Recording…' : 'Record consent'}</Button></div></form></Modal>}
    </div>
  );
}

export function PipelinesPage() {
  const { pipelines, opportunities, contacts, createOpportunity, moveOpportunity } = useCRM();
  const pipeline = pipelines[0];
  const [addOpen, setAddOpen] = useState(false);
  const [dragged, setDragged] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ title: '', contact_id: contacts[0]?.id || '', value: '', stage_id: pipeline?.stages[0]?.id || '' });
  const total = opportunities.reduce((sum, item) => sum + item.value_cents, 0);

  async function submit(event: React.FormEvent) {
    event.preventDefault(); setSaving(true); setError('');
    const contact = contacts.find((item) => item.id === form.contact_id);
    try {
      await createOpportunity({ pipeline_id: pipeline?.id, stage_id: form.stage_id || pipeline?.stages[0]?.id, title: form.title, contact_id: form.contact_id, contact_name: contact ? `${contact.first_name} ${contact.last_name}` : undefined, company_name: contact?.company_name, value_cents: Math.round(Number(form.value || 0) * 100) });
      setAddOpen(false); setForm({ title: '', contact_id: contacts[0]?.id || '', value: '', stage_id: pipeline?.stages[0]?.id || '' });
    } catch (submitError) { setError(submitError instanceof Error ? submitError.message : 'Opportunity could not be created.'); } finally { setSaving(false); }
  }

  return (
    <div className="pipeline-page">
      <PageHeader eyebrow="REVENUE WORKSPACE" title="New business" description={`${opportunities.length} open opportunities · ${currency.format(total / 100)} total value`} actions={<><button className="select-button">{pipeline?.name || 'Pipeline'} <ChevronDown size={15} /></button><Button onClick={() => setAddOpen(true)}><Plus size={16} /> Add opportunity</Button></>} />
      <div className="pipeline-toolbar"><div><Pill tone="green"><span className="pulse-dot" /> Live forecast</Pill><span>Weighted: {currency.format(opportunities.reduce((sum, item) => sum + item.value_cents * ((item.probability || 0) / 100), 0) / 100)}</span></div><div><button><UsersRound size={15} /> All owners</button><button><Filter size={15} /> Filter</button><button><MoreHorizontal size={16} /></button></div></div>
      {pipeline ? <div className="kanban-board">{pipeline.stages.map((stage) => {
        const stageDeals = opportunities.filter((item) => item.stage_id === stage.id);
        const stageValue = stageDeals.reduce((sum, item) => sum + item.value_cents, 0);
        return <section className={`kanban-column ${dragged ? 'is-dragging' : ''}`} key={stage.id} onDragOver={(event) => event.preventDefault()} onDrop={() => { if (dragged) void moveOpportunity(dragged, stage.id).catch((moveError) => setError(moveError instanceof Error ? moveError.message : 'Deal could not be moved.')); setDragged(null); }}><header><span className="stage-dot" style={{ background: stage.color }} /><strong>{stage.name}</strong><em>{stageDeals.length}</em><small>{currency.format(stageValue / 100)}</small></header><div className="kanban-cards">{stageDeals.map((deal) => <OpportunityCard key={deal.id} deal={deal} onDragStart={() => setDragged(deal.id)} onDragEnd={() => setDragged(null)} />)}<button className="kanban-add" onClick={() => { setForm({ ...form, stage_id: stage.id }); setAddOpen(true); }}><Plus size={15} /> Add opportunity</button></div></section>;
      })}</div> : <EmptyState title="Create your first pipeline" description="Model the stages your team uses to turn interest into revenue." action={<Button>Create pipeline</Button>} />}
      {error && <div className="toast-error" onClick={() => setError('')}>{error}<X size={15} /></div>}
      {addOpen && <Modal title="New opportunity" description="Add revenue to your pipeline and connect it to a customer." onClose={() => setAddOpen(false)}><form className="modal-form" onSubmit={submit}><label>Opportunity name<input required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Website redesign" /></label><label>Contact<select value={form.contact_id} onChange={(event) => setForm({ ...form, contact_id: event.target.value })}>{contacts.map((contact) => <option value={contact.id} key={contact.id}>{contact.first_name} {contact.last_name} · {contact.company_name}</option>)}</select></label><div className="form-row"><label>Value<input type="number" min="0" value={form.value} onChange={(event) => setForm({ ...form, value: event.target.value })} placeholder="12000" /></label><label>Stage<select value={form.stage_id} onChange={(event) => setForm({ ...form, stage_id: event.target.value })}>{pipeline?.stages.map((stage) => <option key={stage.id} value={stage.id}>{stage.name}</option>)}</select></label></div>{error && <div className="form-error">{error}</div>}<div className="modal-form__actions"><Button type="button" variant="ghost" onClick={() => setAddOpen(false)}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? 'Adding…' : 'Add opportunity'}</Button></div></form></Modal>}
    </div>
  );
}

function OpportunityCard({ deal, onDragStart, onDragEnd }: { deal: Opportunity; onDragStart: () => void; onDragEnd: () => void }) {
  return <article className="opportunity-card" draggable onDragStart={onDragStart} onDragEnd={onDragEnd}><div className="opportunity-card__drag"><GripVertical size={14} /><Pill tone={(deal.probability || 0) >= 70 ? 'green' : (deal.probability || 0) >= 40 ? 'amber' : 'blue'}>{deal.probability || 20}%</Pill></div><h3>{deal.title}</h3><p>{deal.company_name}</p><strong>{currency.format(deal.value_cents / 100)}</strong><footer><Avatar name={deal.contact_name || 'Contact'} size="sm" /><span>{deal.contact_name}</span><button><MoreHorizontal size={15} /></button></footer></article>;
}

export function TasksPage() {
  const { tasks, createTask, toggleTask } = useCRM();
  const [filter, setFilter] = useState('Open');
  const [addOpen, setAddOpen] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ title: '', priority: 'normal', due_at: '' });
  const visible = tasks.filter((task) => filter === 'All' || (filter === 'Completed' ? task.status === 'completed' : task.status !== 'completed'));

  async function submit(event: React.FormEvent) {
    event.preventDefault(); setError('');
    try { await createTask({ ...form, status: 'open', due_at: form.due_at ? new Date(form.due_at).toISOString() : undefined }); setAddOpen(false); setForm({ title: '', priority: 'normal', due_at: '' }); }
    catch (submitError) { setError(submitError instanceof Error ? submitError.message : 'Task could not be created.'); }
  }

  return <div><PageHeader eyebrow="FOCUS & FOLLOW-THROUGH" title="Tasks" description={`${tasks.filter((item) => item.status !== 'completed').length} open tasks across your team.`} actions={<Button onClick={() => setAddOpen(true)}><Plus size={16} /> Add task</Button>} /><section className="panel data-panel"><div className="table-toolbar"><div className="filter-tabs">{['Open', 'Completed', 'All'].map((item) => <button key={item} className={filter === item ? 'active' : ''} onClick={() => setFilter(item)}>{item}</button>)}</div><button className="button button--secondary button--sm"><UsersRound size={15} /> All assignees</button></div><div className="task-list-page">{visible.map((task) => <div className={`task-row ${task.status === 'completed' ? 'is-complete' : ''}`} key={task.id}><button className="task-checkbox" onClick={() => void toggleTask(task.id)} aria-label={task.status === 'completed' ? 'Reopen task' : 'Complete task'}>{task.status === 'completed' ? <Check size={15} /> : null}</button><div><strong>{task.title}</strong><span>{task.related_name || 'No related record'}</span></div><Pill tone={task.priority === 'high' || task.priority === 'urgent' ? 'rose' : task.priority === 'normal' ? 'amber' : 'neutral'}>{task.priority || 'normal'}</Pill><span className="task-row__due"><Clock3 size={14} /> {task.due_at ? new Date(task.due_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: 'numeric' }) : 'Anytime'}</span><span className="task-row__owner"><Avatar name={task.assignee_name || 'Unassigned'} size="sm" /> {task.assignee_name || 'Unassigned'}</span><button className="icon-button"><MoreHorizontal size={16} /></button></div>)}</div></section>{addOpen && <Modal title="Add a task" description="Create a clear next action for your team." onClose={() => setAddOpen(false)}><form className="modal-form" onSubmit={submit}><label>Task title<input required autoFocus value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Follow up with Maya" /></label><div className="form-row"><label>Priority<select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></select></label><label>Due date<input type="datetime-local" value={form.due_at} onChange={(event) => setForm({ ...form, due_at: event.target.value })} /></label></div>{error && <div className="form-error">{error}</div>}<div className="modal-form__actions"><Button type="button" variant="ghost" onClick={() => setAddOpen(false)}>Cancel</Button><Button type="submit">Add task</Button></div></form></Modal>}</div>;
}
