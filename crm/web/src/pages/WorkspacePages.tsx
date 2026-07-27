import { useMemo, useState } from 'react';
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
import { Avatar, Button, EmptyState, PageHeader, Pill, ReadinessPanel } from '../components/UI';

const conversations = [
  { id: 'm1', name: 'Maya Chen', company: 'Atlas & Co.', channel: 'sms', preview: 'Thursday at 2 works perfectly. Can you send…', time: '12m', unread: 2, status: 'Hot lead', tone: 'rose' },
  { id: 'm2', name: 'Theo Bennett', company: 'Roam Works', channel: 'email', preview: 'The team loved the kickoff. One question about…', time: '48m', unread: 0, status: 'Customer', tone: 'green' },
  { id: 'm3', name: 'Priya Shah', company: 'Kinship Home', channel: 'whatsapp', preview: 'Could we include the east coast locations in…', time: '2h', unread: 1, status: 'Qualified', tone: 'purple' },
  { id: 'm4', name: 'Jordan Lee', company: 'Modest Goods', channel: 'chat', preview: 'Thanks for the webinar! I’m curious about the…', time: '4h', unread: 0, status: 'Lead', tone: 'blue' },
  { id: 'm5', name: 'Sofia Martinez', company: 'Copper Lane', channel: 'email', preview: 'Legal sent over two small revisions. Attached…', time: 'Yesterday', unread: 0, status: 'Decision', tone: 'amber' },
];

function ChannelIcon({ channel }: { channel: string }) {
  if (channel === 'sms') return <MessageSquareText size={13} />;
  if (channel === 'email') return <Mail size={13} />;
  if (channel === 'whatsapp') return <Phone size={13} />;
  return <MessageCircle size={13} />;
}

export function InboxPage() {
  const [selectedId, setSelectedId] = useState('m1');
  const [filter, setFilter] = useState('All');
  const [reply, setReply] = useState('');
  const [sent, setSent] = useState<string[]>([]);
  const selected = conversations.find((item) => item.id === selectedId) || conversations[0];
  const visible = conversations.filter((item) => filter === 'All' || (filter === 'Unread' ? item.unread : item.channel === filter.toLowerCase()));

  function sendReply() {
    const trimmed = reply.trim();
    if (!trimmed) return;
    setSent((items) => [...items, trimmed]);
    setReply('');
  }

  return <div className="inbox-page"><PageHeader eyebrow="OMNICHANNEL" title="Inbox" description="One customer conversation, regardless of where it happens." actions={<><Button variant="secondary"><UsersRound size={16} /> My queue</Button><Button><Plus size={16} /> New message</Button></>} /><section className="inbox-shell panel"><aside className="conversation-sidebar"><div className="conversation-sidebar__toolbar"><label className="search-field"><Search size={15} /><input placeholder="Search conversations" /></label><button className="icon-button"><Filter size={16} /></button></div><div className="conversation-filters">{['All', 'Unread', 'SMS', 'Email'].map((item) => <button className={filter === item ? 'active' : ''} onClick={() => setFilter(item)} key={item}>{item}{item === 'Unread' && <span>3</span>}</button>)}</div><div className="conversation-list">{visible.map((item) => <button key={item.id} className={selectedId === item.id ? 'active' : ''} onClick={() => setSelectedId(item.id)}><div className="conversation-avatar"><Avatar name={item.name} /><span><ChannelIcon channel={item.channel} /></span></div><div><header><strong>{item.name}</strong><small>{item.time}</small></header><p>{item.preview}</p><footer><span>{item.company}</span><Pill tone={item.tone}>{item.status}</Pill></footer></div>{item.unread > 0 && <em>{item.unread}</em>}</button>)}</div></aside><main className="message-thread"><header className="thread-header"><div><Avatar name={selected.name} /><span><strong>{selected.name}</strong><small>{selected.company} · <span className="online-dot" /> Active now</small></span></div><div><button className="icon-button"><Phone size={17} /></button><button className="icon-button"><Video size={17} /></button><button className="icon-button"><MoreHorizontal size={17} /></button></div></header><div className="thread-context"><Pill tone="green"><ShieldCheck size={12} /> SMS consent verified</Pill><span>Assigned to Alex Morgan</span><button>View contact <ArrowRight size={13} /></button></div><div className="message-history"><div className="message-day"><span>Today</span></div><div className="message-bubble message-bubble--out"><p>Hi Maya! I just sent the updated scope with the phased launch you asked for. Want to walk through it together?</p><small>Delivered · 10:04 AM</small></div><div className="message-bubble message-bubble--in"><p>Yes, it looks great. I think we’re close. Is Thursday still open?</p><small>10:18 AM</small></div><div className="message-bubble message-bubble--out"><p>I have 2:00 or 3:30 available. Which works better for you?</p><small>Delivered · 10:20 AM</small></div><div className="message-bubble message-bubble--in"><p>Thursday at 2 works perfectly. Can you send an invite to me and Jordan?</p><small>10:24 AM</small></div>{sent.map((message, index) => <div className="message-bubble message-bubble--out" key={`${message}-${index}`}><p>{message}</p><small>Sending…</small></div>)}</div><div className="ai-reply-suggestion"><Sparkles size={16} /><span><strong>Suggested reply</strong><p>Absolutely—I’ll send that over now and include Jordan.</p></span><button onClick={() => setReply('Absolutely—I’ll send that over now and include Jordan.')}>Use</button></div><div className="composer"><div className="composer__mode"><button className="active">Reply</button><button>Internal note</button><span>via SMS <ChevronDown size={13} /></span></div><textarea value={reply} onChange={(event) => setReply(event.target.value)} placeholder={`Reply to ${selected.name}…`} /><footer><div><button><Paperclip size={17} /></button><button><Sparkles size={17} /></button><button><LayoutTemplate size={17} /></button></div><button className="send-button" onClick={sendReply} disabled={!reply.trim()}><Send size={16} /> Send</button></footer></div></main><aside className="conversation-context"><div className="context-profile"><Avatar name={selected.name} size="lg" /><h3>{selected.name}</h3><p>{selected.company}</p><Pill tone={selected.tone}>{selected.status}</Pill></div><div className="context-actions"><button><Mail size={16} /><span>Email</span></button><button><Phone size={16} /><span>Call</span></button><button><CalendarDays size={16} /><span>Book</span></button></div><section><span className="eyebrow">OPPORTUNITY</span><div className="context-deal"><span>Brand expansion</span><strong>$6,800</strong><small>New lead · 20%</small></div></section><section><span className="eyebrow">NEXT UP</span><div className="context-task"><Circle size={15} /><span><strong>Send discovery invite</strong><small>Due today</small></span></div></section></aside></section></div>;
}

const calendarEvents = [
  { day: 0, top: 80, height: 70, time: '9:30', title: 'Team pipeline review', type: 'team', attendees: '6 people' },
  { day: 0, top: 245, height: 84, time: '1:00', title: 'Roam Works kickoff', type: 'customer', attendees: 'Theo + 3' },
  { day: 1, top: 132, height: 72, time: '10:30', title: 'Brightpath discovery', type: 'sales', attendees: 'Noah Williams' },
  { day: 1, top: 340, height: 70, time: '3:15', title: 'Focus block', type: 'focus', attendees: 'Private' },
  { day: 2, top: 80, height: 72, time: '9:30', title: 'Client delivery standup', type: 'team', attendees: '8 people' },
  { day: 2, top: 288, height: 86, time: '2:00', title: 'Atlas proposal review', type: 'sales', attendees: 'Maya + Jordan' },
  { day: 3, top: 184, height: 70, time: '11:30', title: 'Kinship planning', type: 'customer', attendees: 'Priya Shah' },
  { day: 4, top: 132, height: 72, time: '10:30', title: 'Weekly operations', type: 'team', attendees: '5 people' },
];

export function CalendarPage() {
  const [view, setView] = useState('Week');
  const days = ['Mon 27', 'Tue 28', 'Wed 29', 'Thu 30', 'Fri 31'];
  return <div><PageHeader eyebrow="SCHEDULING" title="Calendar" description="Bookings, team availability, and customer moments in one place." actions={<><Button variant="secondary"><Settings2 size={16} /> Booking pages</Button><Button><Plus size={16} /> New event</Button></>} /><section className="panel calendar-panel"><header className="calendar-toolbar"><div><button className="icon-button"><ChevronLeft size={17} /></button><button className="icon-button"><ChevronRight size={17} /></button><button className="button button--secondary button--sm">Today</button><h2>July 27 – 31, 2026</h2></div><div className="filter-tabs">{['Day', 'Week', 'Month'].map((item) => <button className={view === item ? 'active' : ''} onClick={() => setView(item)} key={item}>{item}</button>)}</div></header><div className="calendar-meta"><span><span className="calendar-dot calendar-dot--sales" /> Sales</span><span><span className="calendar-dot calendar-dot--customer" /> Customer</span><span><span className="calendar-dot calendar-dot--team" /> Team</span><span><span className="calendar-dot calendar-dot--focus" /> Focus</span><button>America/Denver <ChevronDown size={13} /></button></div><div className="week-calendar"><div className="week-calendar__corner" />{days.map((day, index) => <div className={`week-calendar__day ${index === 0 ? 'today' : ''}`} key={day}><small>{day.split(' ')[0]}</small><strong>{day.split(' ')[1]}</strong></div>)}<div className="week-calendar__times">{['9 AM', '10 AM', '11 AM', '12 PM', '1 PM', '2 PM', '3 PM', '4 PM', '5 PM'].map((time) => <span key={time}>{time}</span>)}</div>{days.map((day, dayIndex) => <div className="week-calendar__column" key={day}>{[0, 1, 2, 3, 4, 5, 6, 7, 8].map((row) => <i key={row} />)}{calendarEvents.filter((event) => event.day === dayIndex).map((event) => <button key={event.title} className={`calendar-event calendar-event--${event.type}`} style={{ top: event.top, height: event.height }}><small>{event.time}</small><strong>{event.title}</strong><span>{event.attendees}</span></button>)}</div>)}</div></section><div className="calendar-bottom-grid"><section className="panel upcoming-panel"><header className="panel__header"><div><span className="eyebrow">NEXT EVENT</span><h2>Atlas proposal review</h2></div><Pill tone="purple">In 2 days</Pill></header><div><span className="event-time-block"><strong>2:00</strong><small>PM · 45 min</small></span><span><strong>Maya Chen + Jordan Lee</strong><small>Google Meet · Proposal review</small></span><button className="button button--secondary button--sm">Open prep brief</button></div></section><section className="panel availability-panel"><span className="eyebrow">BOOKING HEALTH</span><h2>6.5 hours open this week</h2><div><span style={{ width: '68%' }} /></div><p><CheckCircle2 size={15} /> No scheduling conflicts detected</p></section></div></div>;
}

const automationRows = [
  { name: 'New lead speed-to-contact', trigger: 'Form submitted', status: 'Live', enrolled: '184', conversion: '42.4%', updated: '2h ago' },
  { name: 'Appointment reminders', trigger: 'Appointment booked', status: 'Live', enrolled: '93', conversion: '88.1%', updated: 'Yesterday' },
  { name: 'Proposal follow-up', trigger: 'Stage changed', status: 'Canary', enrolled: '12', conversion: '33.3%', updated: '3d ago' },
  { name: 'Customer onboarding', trigger: 'Opportunity won', status: 'Draft', enrolled: '—', conversion: '—', updated: '4d ago' },
  { name: 'At-risk deal rescue', trigger: 'No activity for 5 days', status: 'Paused', enrolled: '27', conversion: '18.5%', updated: '1w ago' },
];

export function AutomationsPage() {
  const [simulation, setSimulation] = useState(false);
  return <div><PageHeader eyebrow="SAFE AUTOMATION" title="Automations" description="Build powerful customer journeys you can test, inspect, and reverse." actions={<><Button variant="secondary" onClick={() => setSimulation(true)}><Play size={16} /> Run simulation</Button><Button><Plus size={16} /> New workflow</Button></>} /><section className="automation-stats"><article><span><Zap size={18} /></span><div><strong>316</strong><small>active enrollments</small></div></article><article><span><CheckCircle2 size={18} /></span><div><strong>98.7%</strong><small>successful actions</small></div></article><article><span><Clock3 size={18} /></span><div><strong>12.4 hrs</strong><small>saved this week</small></div></article><article><span><CircleDollarSign size={18} /></span><div><strong>$28.16</strong><small>provider cost this month</small></div></article></section><section className="panel data-panel"><div className="table-toolbar"><label className="search-field"><Search size={16} /><input placeholder="Search workflows…" /></label><button className="button button--secondary button--sm"><Filter size={15} /> Status</button></div><div className="data-table-wrap"><table className="data-table automation-table"><thead><tr><th>Workflow</th><th>Trigger</th><th>Status</th><th>Enrolled</th><th>Goal rate</th><th>Updated</th><th /></tr></thead><tbody>{automationRows.map((row) => <tr key={row.name}><td><div className="automation-name"><span><GitBranch size={16} /></span><strong>{row.name}</strong></div></td><td>{row.trigger}</td><td><Pill tone={row.status === 'Live' ? 'green' : row.status === 'Canary' ? 'purple' : row.status === 'Draft' ? 'neutral' : 'amber'}>{row.status === 'Live' && <span className="pulse-dot" />}{row.status}</Pill></td><td>{row.enrolled}</td><td>{row.conversion}</td><td>{row.updated}</td><td><button className="icon-button"><MoreHorizontal size={16} /></button></td></tr>)}</tbody></table></div></section><section className="automation-callout"><div><span><WandSparkles size={20} /></span><div><h3>Build from plain language</h3><p>Describe the outcome. AI will draft a workflow with test fixtures, cost estimates, and approval gates.</p></div></div><button className="button button--secondary">Describe a workflow <ArrowRight size={15} /></button></section>{simulation && <div className="drawer-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setSimulation(false)}><aside className="simulation-drawer"><header><div><span className="eyebrow">VIRTUAL TEST RUN</span><h2>New lead speed-to-contact</h2></div><button className="icon-button" onClick={() => setSimulation(false)}>×</button></header><div className="simulation-status"><span><Play size={16} /></span><div><strong>Simulation passed</strong><p>Fixture: Qualified website lead · Virtual time: 2 days</p></div><Pill tone="green">No errors</Pill></div><div className="simulation-timeline">{[['Trigger', 'Form “Book a consultation” submitted', '0:00'], ['AI qualify', 'Score 84 · reason: budget and timeline matched', '0:01'], ['Human approval', 'Mock approval granted by workspace admin', '0:03'], ['Send SMS', 'Mocked · consent valid · quiet hours clear', '0:04'], ['Wait', 'Virtual time advanced', '+2 hrs'], ['Create task', 'Follow up with Maya Chen', '2:00']].map(([name, detail, time], index) => <div key={name}><span>{index < 6 ? <Check size={14} /> : index + 1}</span><div><strong>{name}</strong><p>{detail}</p></div><small>{time}</small></div>)}</div><div className="simulation-cost"><div><span>Estimated provider cost</span><strong>$0.018 / enrollment</strong></div><div><span>Estimated for 1,000 contacts</span><strong>$18.00</strong></div><div><span>Budget cap</span><strong>$25.00</strong></div></div><footer><button className="button button--secondary"><RotateCcw size={15} /> Change fixture</button><button className="button button--primary">Publish to 5% canary</button></footer></aside></div>}</div>;
}

export function SitesPage() {
  const [tab, setTab] = useState('Sites');
  const assets = [{ name: 'Northstar homepage', type: 'Website', status: 'Published', updated: '2 days ago', visits: '2,481', conversion: '4.8%' }, { name: 'Strategy call funnel', type: 'Funnel', status: 'Published', updated: '5 days ago', visits: '884', conversion: '12.3%' }, { name: 'Q3 growth guide', type: 'Landing page', status: 'Draft', updated: 'Yesterday', visits: '—', conversion: '—' }];
  return <div><PageHeader eyebrow="CREATE & ACQUIRE" title="Sites & campaigns" description="Create customer experiences from one reusable, accessible block system." actions={<Button><Plus size={16} /> Create new</Button>} /><div className="section-tabs">{['Sites', 'Email', 'Forms', 'Social', 'Templates'].map((item) => <button key={item} onClick={() => setTab(item)} className={tab === item ? 'active' : ''}>{item}</button>)}</div>{tab === 'Sites' ? <><div className="asset-grid">{assets.map((asset, index) => <article className="asset-card" key={asset.name}><div className={`asset-card__preview asset-card__preview--${index + 1}`}><div className="mini-browser"><span /><span /><span /></div><div className="mini-page"><i /><strong /><p /><p /><button /></div><span className="asset-type"><Globe2 size={13} /> {asset.type}</span></div><div className="asset-card__body"><header><div><h3>{asset.name}</h3><span>Updated {asset.updated}</span></div><button className="icon-button"><MoreHorizontal size={16} /></button></header><div><Pill tone={asset.status === 'Published' ? 'green' : 'neutral'}>{asset.status}</Pill><span><strong>{asset.visits}</strong> visits</span><span><strong>{asset.conversion}</strong> conversion</span></div></div></article>)}</div><ReadinessPanel icon={<LayoutTemplate size={30} />} eyebrow="UNIFIED BLOCK ENGINE" title="Build once, reuse everywhere." description="The same responsive sections will power sites, funnels, emails, forms, stores, courses, and portals—without trapping your source in generated HTML." bullets={['Responsive, accessible output by default', 'Version history, preview, and one-click rollback', 'Reusable sections, variables, experiments, and custom domains']} action={<Button variant="secondary">Explore the builder roadmap <ArrowRight size={15} /></Button>} /></> : <ReadinessPanel icon={tab === 'Email' ? <Mail size={30} /> : tab === 'Forms' ? <FileText size={30} /> : <LayoutTemplate size={30} />} title={`${tab} workspace is ready for configuration.`} description="The shared builder foundation is in place. Connect the appropriate provider and choose a starting template to activate this module." bullets={['Uses the same CRM records and segmentation', 'Draft, preview, approval, and rollback built in', 'Analytics return to the complete customer timeline']} action={<Button>Configure {tab.toLowerCase()}</Button>} />}</div>;
}

const projects = [{ name: 'Roam Works lifecycle launch', client: 'Roam Works', progress: 72, status: 'On track', due: 'Aug 14', tasks: '18 / 25' }, { name: 'Copper Lane revenue ops', client: 'Copper Lane', progress: 48, status: 'At risk', due: 'Aug 28', tasks: '12 / 31' }, { name: 'Kinship multi-location rollout', client: 'Kinship Home', progress: 24, status: 'On track', due: 'Sep 18', tasks: '7 / 29' }, { name: 'Atlas brand expansion', client: 'Atlas & Co.', progress: 8, status: 'Planning', due: 'Oct 02', tasks: '2 / 24' }];

export function ProjectsPage() {
  return <div><PageHeader eyebrow="CLIENT DELIVERY" title="Projects" description="Turn won revenue into clear, collaborative delivery." actions={<Button><Plus size={16} /> New project</Button>} /><section className="project-overview"><article><strong>4</strong><span>active projects</span></article><article><strong>39</strong><span>open deliverables</span></article><article><strong>94%</strong><span>on-time rate</span></article><article><strong>2</strong><span>awaiting approval</span></article></section><div className="project-grid">{projects.map((project) => <article className="project-card" key={project.name}><header><span className="project-card__icon"><BriefcaseIcon /></span><button className="icon-button"><MoreHorizontal size={16} /></button></header><Pill tone={project.status === 'On track' ? 'green' : project.status === 'At risk' ? 'rose' : 'neutral'}>{project.status}</Pill><h3>{project.name}</h3><p>{project.client}</p><div className="project-card__progress"><div><span>Progress</span><strong>{project.progress}%</strong></div><div><span style={{ width: `${project.progress}%` }} /></div></div><footer><span><CheckCircle2 size={14} /> {project.tasks} tasks</span><span><CalendarDays size={14} /> {project.due}</span></footer></article>)}</div><section className="panel approval-strip"><div><span><FileCheck2 size={20} /></span><div><strong>Two deliverables need your approval</strong><p>Reviewing them today keeps both projects on schedule.</p></div></div><Button variant="secondary">Review approvals <ArrowRight size={15} /></Button></section></div>;
}

function BriefcaseIcon() { return <FileText size={19} />; }

const tickets = [{ id: 'CS-1842', subject: 'Update billing contact', customer: 'Roam Works', priority: 'Normal', status: 'Open', assignee: 'Alex Morgan', age: '18m' }, { id: 'CS-1841', subject: 'Form submission not appearing', customer: 'Copper Lane', priority: 'High', status: 'Investigating', assignee: 'Sam Ortiz', age: '1h' }, { id: 'CS-1839', subject: 'Add teammate to workspace', customer: 'Kinship Home', priority: 'Normal', status: 'Waiting', assignee: 'Mina Park', age: '3h' }, { id: 'CS-1834', subject: 'Invoice tax question', customer: 'Atlas & Co.', priority: 'Low', status: 'Open', assignee: 'Alex Morgan', age: 'Yesterday' }];

export function TicketsPage() {
  return <div><PageHeader eyebrow="CUSTOMER SUPPORT" title="Tickets" description="Resolve requests with full relationship, purchase, and project context." actions={<Button><Plus size={16} /> New ticket</Button>} /><section className="ticket-metrics"><article><span><Inbox size={18} /></span><div><strong>8</strong><small>open</small></div></article><article><span><Clock3 size={18} /></span><div><strong>1h 24m</strong><small>first response</small></div></article><article><span><CheckCircle2 size={18} /></span><div><strong>94%</strong><small>within SLA</small></div></article><article><span><Sparkles size={18} /></span><div><strong>68%</strong><small>AI draft accepted</small></div></article></section><section className="panel data-panel"><div className="table-toolbar"><div className="filter-tabs"><button className="active">Mine <span>3</span></button><button>Unassigned <span>2</span></button><button>All open <span>8</span></button></div><label className="search-field"><Search size={15} /><input placeholder="Search tickets…" /></label></div><div className="data-table-wrap"><table className="data-table ticket-table"><thead><tr><th>Ticket</th><th>Customer</th><th>Priority</th><th>Status</th><th>Assignee</th><th>Age</th><th /></tr></thead><tbody>{tickets.map((ticket) => <tr key={ticket.id}><td><div><small>{ticket.id}</small><strong>{ticket.subject}</strong></div></td><td>{ticket.customer}</td><td><Pill tone={ticket.priority === 'High' ? 'rose' : ticket.priority === 'Low' ? 'neutral' : 'blue'}>{ticket.priority}</Pill></td><td><Pill tone={ticket.status === 'Investigating' ? 'purple' : ticket.status === 'Waiting' ? 'amber' : 'green'}>{ticket.status}</Pill></td><td><span className="owner-cell"><Avatar name={ticket.assignee} size="sm" /> {ticket.assignee}</span></td><td>{ticket.age}</td><td><button className="icon-button"><MoreHorizontal size={16} /></button></td></tr>)}</tbody></table></div></section></div>;
}

export function ReportsPage() {
  const bars = [42, 56, 48, 64, 59, 73, 68, 82, 77, 91, 88, 96];
  return <div><PageHeader eyebrow="DECISION INTELLIGENCE" title="Reports" description="Live revenue, acquisition, service, and delivery signals—without spreadsheet stitching." actions={<><button className="select-button">Last 90 days <ChevronDown size={15} /></button><Button variant="secondary">Export</Button></>} /><section className="metrics-grid"><article className="report-metric"><span>Revenue</span><strong>$92,480</strong><small><ArrowRight size={13} /> +16.2%</small></article><article className="report-metric"><span>New customers</span><strong>28</strong><small><ArrowRight size={13} /> +12.0%</small></article><article className="report-metric"><span>Acquisition cost</span><strong>$184</strong><small className="positive">↓ 8.4%</small></article><article className="report-metric"><span>Lifetime value</span><strong>$8,620</strong><small><ArrowRight size={13} /> +6.8%</small></article></section><section className="reports-grid"><article className="panel report-revenue"><header className="panel__header"><div><span className="eyebrow">REVENUE BY MONTH</span><h2>Growth trend</h2></div><Pill tone="green">On track</Pill></header><div className="big-bar-chart">{bars.map((height, index) => <div key={index}><span style={{ height: `${height}%` }} /><small>{index % 2 === 0 ? ['Aug', 'Oct', 'Dec', 'Feb', 'Apr', 'Jun'][index / 2] : ''}</small></div>)}</div></article><article className="panel source-report"><header className="panel__header"><div><span className="eyebrow">LEAD SOURCES</span><h2>What’s converting</h2></div><BarChart3 size={17} /></header>{[['Referral', 38, '$34.2k'], ['Website', 27, '$26.8k'], ['Partner', 19, '$18.4k'], ['Outbound', 10, '$8.9k'], ['Other', 6, '$4.1k']].map(([name, value, revenue]) => <div className="source-row" key={name}><span>{name}</span><div><i style={{ width: `${Number(value) * 2}%` }} /></div><strong>{value}%</strong><small>{revenue}</small></div>)}</article><article className="panel funnel-report"><header className="panel__header"><div><span className="eyebrow">FUNNEL HEALTH</span><h2>Stage conversion</h2></div><Pill tone="purple">31.8% won</Pill></header>{[['New leads', '184', '100%'], ['Qualified', '98', '53%'], ['Proposal', '61', '33%'], ['Decision', '44', '24%'], ['Won', '28', '15%']].map(([name, count, width]) => <div className="funnel-row" key={name}><span>{name}</span><div><i style={{ width }} /></div><strong>{count}</strong></div>)}</article><article className="panel forecast-report"><span className="eyebrow">AI FORECAST</span><h2>Likely close this quarter</h2><strong>$126,400</strong><p>Model confidence <b>82%</b></p><div><span style={{ width: '82%' }} /></div><ul><li><Sparkles size={14} /> $48k has strong buying signals</li><li><AlarmClock size={14} /> $12k needs attention this week</li><li><ShieldCheck size={14} /> Based on 842 activity signals</li></ul></article></section></div>;
}
