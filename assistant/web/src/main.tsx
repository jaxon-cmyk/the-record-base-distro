import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowUp, ArrowUpRight, Bell, Check, CheckCheck, ChevronRight, CircleHelp, Clock3, Globe2, Leaf, Link2, LogOut, Mail, MessageCircle, MoreHorizontal, Plus, Settings2, ShieldCheck, Sparkles, Trash2, Users, X } from 'lucide-react';
import './style.css';

type User = { id: string; email: string; name: string; admin: boolean; timezone: string; route: string; phone: string | null; consent: boolean; imessage_allowed: boolean };
type Task = { id: string; kind: string; title: string; status: string; payload: { text?: string; due?: string; to?: string[]; subject?: string; body?: string; start?: string; end?: string; title?: string }; result: string; created: number };
type Approval = { id: string; task_id: string; expires: number };
type Workspace = { user: User; demo: boolean; tasks: Task[]; memories: { id: string; text: string; source: string }[]; approvals: Approval[]; connections: string[]; budgets: { name: string; used: number; limit: number }[]; readiness: Record<string, boolean>; numbers: Record<string, string> };
type View = 'today' | 'tasks' | 'memory' | 'connections' | 'settings' | 'people';
type Modal = 'reminder' | 'memory' | 'email' | 'calendar' | 'phone' | 'invite' | null;
const routeNames: Record<string, string> = { twilio: 'SMS', sendblue: 'iMessage test group' };
const statuses: Record<string, string> = { queued: 'Scheduled', running: 'In progress', completed: 'Done', awaiting_approval: 'Needs your approval', previewed: 'Preview only', canceled: 'Canceled', paused: 'Allowance reached', needs_connection: 'Connection needed', needs_review: 'Needs a review', failed: 'Couldn’t complete' };

async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch('/api' + path, { method, credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const error = new Error(typeof data.detail === 'string' ? data.detail : 'Please check the form and try again.');
    Object.assign(error, { status: response.status }); throw error;
  }
  return response.json();
}
const date = (value: string | number, zone?: string) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: zone }).format(new Date(typeof value === 'number' ? value * 1000 : value));
const IconFor = ({ kind }: { kind: string }) => kind === 'reminder' ? <Bell size={19}/> : kind === 'email' ? <Mail size={19}/> : kind === 'calendar' ? <Clock3 size={19}/> : <Sparkles size={19}/>;

function App() {
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [checking, setChecking] = useState(true);
  const [demo, setDemo] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [view, setView] = useState<View>(new URLSearchParams(location.search).get('view') === 'settings' ? 'settings' : 'today');
  const [modal, setModal] = useState<Modal>(null);
  const [busy, setBusy] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [people, setPeople] = useState<User[]>([]);
  const [filter, setFilter] = useState('all');

  async function refresh() {
    try { const data = await api<Workspace>('/workspace'); setWorkspace(data); setDemo(data.demo); }
    catch (e) { if ((e as Error & {status?: number}).status === 401) setWorkspace(null); else setError((e as Error).message); }
    finally { setChecking(false); }
  }
  useEffect(() => { api<{demo: boolean}>('/health').then(x => setDemo(x.demo)).catch(() => {}); void refresh(); }, []);
  useEffect(() => { if (!workspace) return; const interval = setInterval(() => { if (!document.hidden) void refresh(); }, 4000); return () => clearInterval(interval); }, [Boolean(workspace)]);
  useEffect(() => { if (view === 'people' && workspace?.user.admin) api<User[]>('/admin/users').then(setPeople).catch(e => setError(e.message)); }, [view, workspace?.user.id]);
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(''), 7000); return () => clearTimeout(timer); }, [notice]);

  async function act(action: () => Promise<unknown>, message?: string) {
    setBusy(true); setError('');
    try { await action(); if (message) setNotice(message); await refresh(); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  if (checking) return <div className="loading"><Leaf size={36}/><span>Making a little room…</span></div>;
  if (!workspace) return <Auth demo={demo} onDone={refresh}/>;
  const { user, tasks, memories, approvals } = workspace;
  const open = tasks.filter(t => ['queued', 'running', 'awaiting_approval', 'needs_review'].includes(t.status));
  const reminders = tasks.filter(t => t.kind === 'reminder' && t.status === 'queued').sort((a,b) => (a.payload.due || '').localeCompare(b.payload.due || ''));
  const pending = tasks.filter(t => approvals.some(a => a.task_id === t.id));
  const activity = tasks.filter(t => (t.kind !== 'reminder' || t.status !== 'queued') && !pending.some(p => p.id === t.id));
  const nav = [{ key: 'today', icon: <Leaf size={19}/>, label: 'Today' }, { key: 'tasks', icon: <CheckCheck size={19}/>, label: 'Task history' }, { key: 'memory', icon: <Sparkles size={19}/>, label: 'Memory' }, { key: 'connections', icon: <Link2 size={19}/>, label: 'Connections' }] as const;

  function taskCard(task: Task) {
    const approval = approvals.find(a => a.task_id === task.id);
    const show = expanded === task.id || Boolean(approval) || new URLSearchParams(location.search).get('approval') === approval?.id;
    return <article className={'task-card ' + (approval ? 'approval-card' : '')} key={task.id}>
      <button className="task-header" aria-expanded={show} onClick={() => setExpanded(expanded === task.id ? null : task.id)}>
        <span className={'task-symbol ' + task.kind}><IconFor kind={task.kind}/></span>
        <span className="task-main"><strong>{task.title}</strong><span>{date(task.created, user.timezone)} · {task.kind === 'assistant' ? 'Your request' : task.kind.charAt(0).toUpperCase() + task.kind.slice(1)}</span></span>
        <span className={'status ' + task.status}>{statuses[task.status] || task.status}</span><ChevronRight className={show ? 'rotated' : ''} size={17}/>
      </button>
      {show && <div className="task-detail">
        {task.kind === 'reminder' && task.payload.due && <p>Scheduled for {date(task.payload.due, user.timezone)} ({user.timezone})</p>}
        {task.kind === 'email' && <><div className="detail-label">To</div><p>{task.payload.to?.join(', ')}</p><div className="detail-label">Subject</div><p>{task.payload.subject}</p><pre>{task.payload.body}</pre></>}
        {task.kind === 'calendar' && <><p>{task.payload.title}</p><p>{task.payload.start && date(task.payload.start, user.timezone)} – {task.payload.end && date(task.payload.end, user.timezone)}</p></>}
        {task.result && <div className="result-text">{task.result.split(/(https:\/\/[^\s<>]+)/g).map((part, i) => part.startsWith('https://') ? <a key={i} href={part} target="_blank" rel="noreferrer">{part}</a> : <React.Fragment key={i}>{part}</React.Fragment>)}</div>}
        {approval && <div className="approval-actions"><span><ShieldCheck size={15}/> Review the exact details above. Expires {date(approval.expires, user.timezone)}.</span><div><button disabled={busy} className="button secondary" onClick={() => act(() => api(`/approvals/${approval.id}/reject`, 'POST'), 'Proposal declined.')}>Decline</button><button disabled={busy} className="button" onClick={() => act(() => api(`/approvals/${approval.id}/approve`, 'POST'), demo ? 'Preview approval recorded. Nothing was sent.' : 'Approved. The task is queued for execution.')}><Check size={15}/>{demo ? 'Try approval' : 'Approve action'}</button></div></div>}
        {task.status === 'awaiting_approval' && !approval && <p className="muted">This approval has expired. Create a fresh proposal to continue.</p>}
        {task.status === 'queued' && <button className="text-button danger" disabled={busy} onClick={() => act(() => api(`/tasks/${task.id}/cancel`, 'POST'), 'Task canceled.')}>Cancel task</button>}
      </div>}
    </article>;
  }

  return <div className="app-shell">
    <aside className="sidebar">
      <a href="/" className="brand"><span className="brand-mark"><Leaf size={23}/></span>assistant<span className="brand-dot">.</span></a>
      <div className="workspace-label">YOUR SPACE <span>PRIVATE BETA</span></div>
      <nav aria-label="Main navigation">{nav.map(item => <button key={item.key} onClick={() => setView(item.key)} className={view === item.key ? 'active' : ''}>{item.icon}{item.label}{item.key === 'tasks' && open.length > 0 && <span className="nav-count">{open.length}</span>}</button>)}</nav>
      <div className="sidebar-note"><span className="little-spark"><Sparkles size={18}/></span><strong>A little less on your mind.</strong><p>Reminders, research, and the things in between.</p><button onClick={() => setView('connections')}>Make it yours <ArrowUpRight size={14}/></button></div>
      <div className="sidebar-bottom">{user.admin && <button onClick={() => setView('people')} className={view === 'people' ? 'active' : ''}><Users size={18}/>Beta members</button>}<button onClick={() => setView('settings')} className={view === 'settings' ? 'active' : ''}><Settings2 size={18}/>Settings</button><button onClick={() => act(() => api('/auth/logout', 'POST'))}><LogOut size={18}/>Sign out</button><div className="profile"><span>{user.name.slice(0,1).toUpperCase()}</span><div><strong>{user.name}</strong><small>{user.admin ? 'Workspace owner' : 'Beta member'}</small></div><ShieldCheck size={16}/></div></div>
    </aside>
    <main className="main">
      <header className="topbar"><span className="breadcrumb">Your space <ChevronRight size={13}/> {view === 'today' ? 'Today' : view === 'people' ? 'Beta members' : view.charAt(0).toUpperCase()+view.slice(1)}</span><span className="today-date">{new Intl.DateTimeFormat('en-US', {month: 'long', day: 'numeric', year: 'numeric', timeZone: user.timezone}).format(new Date())}</span></header>
      {demo && <div className="preview-banner"><span><span className="live-dot"/>Local preview</span>Try the workspace. Texting, AI, and external actions are off.</div>}
      {error && <div role="alert" className="alert error">{error}<button aria-label="Dismiss error" onClick={() => setError('')}><X size={16}/></button></div>}
      {notice && <div role="status" className="alert success"><Check size={16}/>{notice}</div>}
      <div className="content">
      {view === 'today' && <>
        <div className="greeting"><span className="eyebrow">A LITTLE SPACE TO BREATHE</span><h1>Make room for your day<span>.</span></h1><p>Hi {user.name.split(' ')[0]}. What can I take off your list?</p></div>
        <form className="composer" onSubmit={e => { e.preventDefault(); if (!prompt.trim()) return; const text = prompt; void act(async () => { await api('/messages', 'POST', {text}); setPrompt(''); }, 'Request added to your task history.'); }}>
          <div className="composer-intro"><Sparkles size={20}/><span>Your assistant is here</span><span className="quiet-badge">{demo ? 'Preview' : workspace.readiness.ai ? 'Ready' : 'Setup in progress'}</span></div>
          <textarea aria-label="Ask your assistant" value={prompt} onChange={e => setPrompt(e.target.value)} placeholder="Remind me, find something, plan my day…" maxLength={4000} rows={3}/>
          <div className="composer-footer"><span><ShieldCheck size={14}/>You approve changes before they happen.</span><button className="send-button" type="submit" disabled={busy || !prompt.trim()} aria-label="Send request"><ArrowUp size={21}/></button></div>
        </form>
        <div className="quick-actions"><button onClick={() => setModal('reminder')}><Bell size={16}/>Set a reminder<Plus size={14}/></button><button onClick={() => setModal('email')}><Mail size={16}/>Draft an email<Plus size={14}/></button><button onClick={() => setModal('calendar')}><Clock3 size={16}/>Plan an event<Plus size={14}/></button><button onClick={() => {setPrompt('Research this for me: '); document.querySelector<HTMLTextAreaElement>('textarea')?.focus();}}><Globe2 size={16}/>Research something<ArrowUpRight size={14}/></button></div>
        <div className="today-grid"><section><div className="section-title"><h2>On the horizon <span>{reminders.length}</span></h2><button onClick={() => setModal('reminder')} aria-label="Add reminder"><Plus size={18}/></button></div><div className="reminder-list">{reminders.length ? reminders.slice(0,4).map(t => <div key={t.id} className="reminder-row"><span className="reminder-check"><Bell size={16}/></span><div><strong>{t.title}</strong><small>{t.payload.due && date(t.payload.due, user.timezone)}</small></div><button aria-label={'Cancel '+t.title} onClick={() => act(() => api(`/tasks/${t.id}/cancel`, 'POST'), 'Reminder canceled.')}><X size={15}/></button></div>) : <Empty icon={<Bell size={23}/>} title="A clear horizon" text="Add a reminder and let your assistant keep track." action="Add a reminder" onClick={() => setModal('reminder')}/>}</div></section><section className="personal-card"><div className="section-title"><h2>Made for you</h2><Sparkles size={18}/></div><p>The more you choose to share, the more helpful your assistant becomes.</p><div className="personal-stat"><span className="tiny-icon"><Sparkles size={16}/></span><div><strong>{memories.length} saved {memories.length === 1 ? 'preference' : 'preferences'}</strong><small>Only what you ask me to remember</small></div></div><button className="text-button" onClick={() => setView('memory')}>Explore your memory <ArrowUpRight size={15}/></button></section></div>
        {pending.length > 0 && <section><div className="section-title"><h2>Waiting for your go-ahead <span>{pending.length}</span></h2><ShieldCheck size={18}/></div>{pending.map(taskCard)}</section>}
        <section className="activity"><div className="section-title"><h2>Recent activity</h2><button className="text-button" onClick={() => setView('tasks')}>View all <ArrowUpRight size={14}/></button></div>{activity.slice(0,4).map(taskCard)}{!activity.length && <Empty icon={<CheckCheck size={24}/>} title="A fresh start" text="Your requests and completed tasks will appear here."/>}</section>
      </>}
      {view === 'tasks' && <><PageTitle eyebrow="A LITTLE MORE FOLLOW-THROUGH" title="Your task history." text="Every request, every result, and anything that needs your attention."/><div className="filters">{['all','queued','awaiting_approval','completed','needs_review'].map(value => <button className={filter === value ? 'selected' : ''} onClick={() => setFilter(value)} key={value}>{value === 'all' ? 'All tasks' : statuses[value]}</button>)}</div>{tasks.filter(t => filter === 'all' || t.status === filter).map(taskCard)}</>}
      {view === 'memory' && <><PageTitle eyebrow="THE LITTLE THINGS THAT MATTER" title="A memory you control." text="Your preferences help your assistant feel more like yours. Add, edit, or forget them anytime." action={<button className="button" onClick={() => setModal('memory')}><Plus size={16}/>Add a preference</button>}/><div className="privacy-note"><ShieldCheck size={20}/><p>Memory is intentional. Your assistant saves preferences only when you ask. Keep passwords and private credentials out of memory.</p></div><div className="memory-grid">{memories.map(m => <MemoryCard key={m.id} memory={m} onSave={text => act(() => api(`/memories/${m.id}`, 'PATCH', {text}), 'Preference updated.')} onDelete={() => act(() => api(`/memories/${m.id}`, 'DELETE'), 'Preference forgotten.')}/>)}</div>{!memories.length && <Empty icon={<Sparkles size={24}/>} title="Get to know each other" text="Start with how you like replies, your usual schedule, or a favorite preference."/>}</>}
      {view === 'connections' && <><PageTitle eyebrow="YOUR ASSISTANT, CONNECTED" title="Bring your day together." text="Connect only what you need. You stay in control of every account."/><div className="connection-grid">{[{kind:'gmail', title:'Gmail', description:'Prepare and send emails after your approval. Inbox access is never requested.', icon:<Mail size={27}/>},{kind:'calendar', title:'Google Calendar', description:'Find open time and propose new events on your own calendars.', icon:<Clock3 size={27}/>}].map(item => <article className="connection-card" key={item.kind}><span className="connection-icon">{item.icon}</span><span className={'connection-state '+(workspace.connections.includes(item.kind)?'connected':'')}>{workspace.connections.includes(item.kind)?'Connected':'Not connected'}</span><h2>{item.title}</h2><p>{item.description}</p><button className="button secondary" disabled={busy} onClick={() => act(async () => { if (workspace.connections.includes(item.kind)) await api(`/google/${item.kind}`, 'DELETE'); else {const r=await api<{url:string}>(`/google/${item.kind}/connect`); location.assign(r.url);} })}>{workspace.connections.includes(item.kind)?'Disconnect':'Connect account'}<ArrowUpRight size={15}/></button></article>)}</div><div className="channel-panel"><div><MessageCircle size={27}/><h2>An assistant, just a text away.</h2><p>{user.phone ? `Your linked phone: ${user.phone}. ${user.consent ? 'Assistant messaging is enabled.' : 'Messaging is paused.'}` : 'Link your phone to get help and reminders without opening another app.'}</p><span className="channel-pill">{routeNames[user.route]}</span></div><button className="button" onClick={() => setModal('phone')}>{user.phone?'Manage phone':'Link your phone'}<ArrowUpRight size={16}/></button></div><p className="footnote">Selected beta members can test iMessage. Other members use the dedicated SMS number. The two channels use different numbers.</p></>}
      {view === 'settings' && <><PageTitle eyebrow="ON YOUR TERMS" title="Make yourself at home." text="Your profile, preferences, and account controls."/><Profile user={user} busy={busy} onSave={data => act(() => api('/profile','PATCH',data), 'Profile saved.')}/><section className="settings-card"><h2>Monthly usage</h2><p>Texting and AI have a capped beta allowance. New paid work pauses when an allowance is reached.</p>{workspace.budgets.filter(b => !b.name.startsWith('sms_user:') || b.name.endsWith(user.id)).map(b => <div className="budget" key={b.name}><div><span>{b.name === 'ai_micro_usd'?'AI and research':b.name === 'sms_micro_usd'?'SMS estimated cost':b.name === 'sms_segments'?'All SMS segments':b.name.startsWith('sms_user:')?'Your SMS segments':'Your web requests'}</span><strong>{b.name.endsWith('micro_usd') ? '$'+(b.used/1e6).toFixed(2)+' / $'+(b.limit/1e6).toFixed(2) : b.used+' / '+b.limit}</strong></div><progress max={b.limit} value={Math.min(b.used,b.limit)}/></div>)}{!workspace.budgets.length && <p className="muted">No metered usage yet.</p>}</section><section className="settings-card"><h2>Phone and privacy</h2><p>{user.phone || 'No linked phone'}</p>{user.phone && <button className="button secondary" onClick={() => act(() => api('/phone', 'DELETE'), 'Phone unlinked; pending approvals revoked.')}>Unlink phone</button>}{!user.admin && <button className="text-button danger" onClick={() => {if(window.confirm('Delete your account, tasks, saved memory, and connections? This cannot be undone.')) void act(() => api('/account','DELETE'));}}>Delete my account</button>}</section></>}
      {view === 'people' && user.admin && <><PageTitle eyebrow="A SMALL BEGINNING" title="Your beta circle." text="Invite up to 25 members. Give up to 10 verified testers access to the iMessage sandbox." action={<button className="button" onClick={() => setModal('invite')}><Plus size={16}/>Invite someone</button>}/><div className="people-list">{people.map(person => <div className="person" key={person.id}><span className="avatar">{person.name.slice(0,1)}</span><div><strong>{person.name}</strong><small>{person.email}</small></div><label><input type="checkbox" checked={person.imessage_allowed} disabled={busy} onChange={e => { const allowed = e.target.checked; void act(async () => { await api(`/admin/users/${person.id}/imessage`, 'PATCH', {allowed}); setPeople(await api<User[]>('/admin/users')); }, allowed?'iMessage test access enabled. Verify this contact in the provider before linking.':'iMessage test access removed.'); }}/>iMessage tester</label></div>)}</div><section className="settings-card"><h2>Launch readiness</h2><div className="readiness">{Object.entries(workspace.readiness).map(([key,ready]) => <div key={key}><span className={ready?'ready-dot':'setup-dot'}/><span>{({sms:'Registered SMS', imessage:'iMessage sandbox', ai:'Approved AI model', google:'Google connections', backups:'Off-server backups',reviewed:'Launch review'} as Record<string,string>)[key]}</span><small>{ready?'Configured':'Needs setup'}</small></div>)}</div><p className="footnote">Configuration checks are not proof of delivery or provider approval. Complete the real-device acceptance checklist before inviting users.</p></section></>}
      </div><footer className="main-footer"><Leaf size={14}/>A little help. A little more space.<span>Private beta · v0.1</span></footer>
    </main>
    {modal && <ModalForm modal={modal} user={user} demo={demo} busy={busy} onClose={() => setModal(null)} onSubmit={async (path, method, data) => { const result = await api<Record<string,unknown>>(path, method, data); await refresh(); return result; }} onError={setError} onNotice={setNotice}/>}
  </div>;
}

function Auth({demo,onDone}:{demo:boolean;onDone:()=>Promise<void>}) {
  const invite = new URLSearchParams(location.search).get('invite');
  const [error,setError]=useState(''); const [busy,setBusy]=useState(false);
  async function submit(e:React.FormEvent<HTMLFormElement>){e.preventDefault(); const f=new FormData(e.currentTarget);setBusy(true);setError('');try{await api(invite?'/auth/register':'/auth/login','POST',invite?{email:f.get('email'),password:f.get('password'),name:f.get('name'),timezone:f.get('timezone'),invitation:invite}:{email:f.get('email'),password:f.get('password')});await onDone();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  return <main className="auth-page"><section className="auth-story"><div className="brand"><span className="brand-mark"><Leaf size={24}/></span>assistant.</div><div><span className="eyebrow">YOUR DAY, A LITTLE LIGHTER</span><h1>Life has enough<br/>open tabs.</h1><p>A thoughtful little assistant for reminders, research, and getting things off your mind.</p><div className="auth-example"><MessageCircle size={21}/><span>“Remind me to take a moment tomorrow.”</span><CheckCheck size={18}/></div></div><small>Personal by design. Always on your terms.</small></section><section className="auth-form"><span className="quiet-badge">PRIVATE BETA</span><h2>{invite?'A little help awaits.':'Welcome back.'}</h2><p>{invite?'Create your account with your invitation.':'Sign in to your own little corner of calm.'}</p>{error&&<p className="error" role="alert">{error}</p>}<form onSubmit={submit}>{invite&&<label>Your name<input name="name" required maxLength={100}/></label>}<label>Email<input name="email" type="email" autoComplete="email" required/></label><label>Password<input name="password" type="password" minLength={invite?12:1} maxLength={200} autoComplete={invite?'new-password':'current-password'} required/></label>{invite&&<label>Time zone<input name="timezone" defaultValue={Intl.DateTimeFormat().resolvedOptions().timeZone}/></label>}<button className="button" disabled={busy}>{invite?'Create your account':'Sign in'}<ArrowUpRight size={17}/></button></form>{demo&&<><div className="auth-divider">OR EXPLORE FIRST</div><button className="button secondary" disabled={busy} onClick={async()=>{setBusy(true);try{await api('/auth/preview','POST');await onDone();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}}>Open local preview<Leaf size={17}/></button><small className="muted">No live texts, emails, or AI requests.</small></>}<div className="auth-foot"><ShieldCheck size={16}/>An invitation-only space. Your data stays yours.</div></section></main>;
}

function PageTitle({eyebrow,title,text,action}:{eyebrow:string;title:string;text:string;action?:React.ReactNode}){return <div className="page-title"><div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{text}</p></div>{action}</div>;}
function Empty({icon,title,text,action,onClick}:{icon:React.ReactNode;title:string;text:string;action?:string;onClick?:()=>void}){return <div className="empty"><span>{icon}</span><h3>{title}</h3><p>{text}</p>{action&&<button className="text-button" onClick={onClick}>{action}<ArrowUpRight size={14}/></button>}</div>;}
function MemoryCard({memory,onSave,onDelete}:{memory:Workspace['memories'][number];onSave:(text:string)=>Promise<void>;onDelete:()=>void}){const [editing,setEditing]=useState(false);const [text,setText]=useState(memory.text);return <article className="memory-card"><Sparkles size={18}/>{editing?<form onSubmit={async e=>{e.preventDefault();await onSave(text);setEditing(false);}}><textarea aria-label="Edit preference" value={text} onChange={e=>setText(e.target.value)} maxLength={1000} required/><div className="button-row"><button className="button">Save</button><button className="text-button" type="button" onClick={()=>setEditing(false)}>Cancel</button></div></form>:<p>{memory.text}</p>}<div className="memory-bottom"><span>{memory.source}</span><button aria-label="Edit preference" onClick={()=>setEditing(true)}><Settings2 size={15}/></button><button aria-label="Forget preference" onClick={onDelete}><Trash2 size={15}/></button></div></article>;}
function Profile({user,busy,onSave}:{user:User;busy:boolean;onSave:(data:unknown)=>Promise<void>}){return <form className="settings-card" key={user.id+user.timezone+user.route} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void onSave({name:f.get('name'),timezone:f.get('timezone'),route:f.get('route')});}}><h2>Your profile</h2><div className="form-grid"><label>Name<input name="name" defaultValue={user.name} required/></label><label>Time zone<input name="timezone" defaultValue={user.timezone} required/></label></div><label>Reminder channel<select name="route" defaultValue={user.route}><option value="twilio">SMS</option>{user.imessage_allowed&&<option value="sendblue">iMessage test group</option>}</select></label><button className="button" disabled={busy}>Save changes</button></form>;}

function ModalForm({modal,user,demo,busy,onClose,onSubmit,onError,onNotice}:{modal:Exclude<Modal,null>;user:User;demo:boolean;busy:boolean;onClose:()=>void;onSubmit:(path:string,method:string,data:unknown)=>Promise<Record<string,unknown>>;onError:(s:string)=>void;onNotice:(s:string)=>void}) {
  const [working,setWorking]=useState(false);const [result,setResult]=useState<Record<string,unknown>|null>(null);const [error,setError]=useState('');
  useEffect(()=>{
    const before=document.activeElement as HTMLElement|null;
    const background=Array.from(document.querySelectorAll<HTMLElement>('.app-shell > aside, .app-shell > main'));
    background.forEach(el=>el.setAttribute('inert',''));
    const close=(e:KeyboardEvent)=>{
      if(e.key==='Escape')onClose();
      if(e.key==='Tab'){
        const items=Array.from(document.querySelectorAll<HTMLElement>('.modal button:not(:disabled), .modal input, .modal textarea, .modal select')).filter(el=>el.offsetParent!==null);
        const first=items[0],last=items[items.length-1];
        if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}
        else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}
      }
    };
    document.addEventListener('keydown',close);document.querySelector<HTMLButtonElement>('.modal-close')?.focus();
    return()=>{document.removeEventListener('keydown',close);background.forEach(el=>el.removeAttribute('inert'));before?.focus();};
  },[]);
  const title={reminder:'One less thing to remember.',memory:'It’s the little things.',email:'An email, ready for your review.',calendar:'Make a little time.',phone:'Your assistant, by text.',invite:'A little help for someone new.'}[modal];
  async function submit(e:React.FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget);setWorking(true);setError('');try{let path='', data:unknown={};
    if(modal==='reminder'){path='/reminders'; data={title:f.get('title'),due:new Date(String(f.get('due'))).toISOString()};}
    if(modal==='memory'){path='/memories';data={text:f.get('text')};}
    if(modal==='email'){path='/drafts';data={kind:'email',payload:{to:String(f.get('to')).split(',').map(x=>x.trim()),subject:f.get('subject'),body:f.get('body')}};}
    if(modal==='calendar'){path='/drafts';data={kind:'calendar',payload:{title:f.get('title'),start:new Date(String(f.get('start'))).toISOString(),end:new Date(String(f.get('end'))).toISOString()}};}
    if(modal==='phone'){path='/phone/link';data={phone:f.get('phone'),provider:f.get('provider')};}
    if(modal==='invite'){path='/admin/invites';data={email:f.get('email')};}
    const value=await onSubmit(path,'POST',data);if(modal==='phone'||modal==='invite')setResult(value);else{onNotice(modal==='reminder'?'Reminder saved.':modal==='memory'?'Preference remembered.':'Proposal ready. Review it on Today or Task history.');onClose();}
  }catch(e){setError((e as Error).message);}finally{setWorking(false);}}
  return <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}><section role="dialog" aria-modal="true" aria-labelledby="modal-title" className="modal"><button className="modal-close" aria-label="Close dialog" onClick={onClose}><X size={20}/></button><span className="eyebrow">A LITTLE HELP</span><h2 id="modal-title">{title}</h2>{error&&<p className="error" role="alert">{error}</p>}{result?<div className="link-result">{modal==='invite'?<><p>Share this invitation privately. It is tied to that email address and expires in seven days.</p><input readOnly aria-label="Invitation link" value={String(result.url)} onFocus={e=>e.target.select()}/></>:<><p>From your phone, text this exact message to <strong>{String(result.number)}</strong> within ten minutes:</p><pre>{String(result.message)}</pre><p>{String(result.consent)}</p>{user.imessage_allowed&&<p className="footnote">For iMessage testing, the owner must also verify this contact in the sandbox provider.</p>}</>}<button className="button" onClick={onClose}>Done<Check size={16}/></button></div>:<form onSubmit={submit}>
    {modal==='reminder'&&<><label>What should I remind you about?<input name="title" placeholder="Call Mom" maxLength={300} required/></label><label>When?<input name="due" type="datetime-local" required/></label><p className="footnote">The picker uses your device’s local time ({Intl.DateTimeFormat().resolvedOptions().timeZone}). Dates are saved with an explicit UTC offset and shown in {user.timezone}.</p></>}
    {modal==='memory'&&<><label>Something you’d like me to remember<textarea name="text" placeholder="I prefer short replies with sources." maxLength={1000} rows={4} required/></label><p className="footnote">You can edit or forget this anytime. Never add passwords or credentials.</p></>}
    {modal==='email'&&<><label>To<input name="to" type="email" multiple required placeholder="alex@example.com"/></label><label>Subject<input name="subject" maxLength={200} required/></label><label>Message<textarea name="body" rows={6} maxLength={10000} required/></label><p className="footnote">This creates a draft proposal. Nothing is sent until you approve the exact content.</p></>}
    {modal==='calendar'&&<><label>Event title<input name="title" maxLength={200} required/></label><div className="form-grid"><label>Starts<input name="start" type="datetime-local" required/></label><label>Ends<input name="end" type="datetime-local" required/></label></div><p className="footnote">The picker uses your device’s local time. You’ll review the event before it’s added to your calendar.</p></>}
    {modal==='phone'&&<><label>Phone number<input name="phone" type="tel" placeholder="+15551234567" pattern="\+[1-9][0-9]{7,14}" required/></label><label>Messaging channel<select name="provider" defaultValue={user.route}><option value="twilio">SMS</option>{user.imessage_allowed&&<option value="sendblue">iMessage test group</option>}</select></label><p className="footnote">You’ll text a verification code to link your phone and opt in to assistant replies and requested reminders. Message and data rates may apply. STOP to opt out.</p>{demo&&<p className="footnote">Phone linking needs provider setup and is unavailable in the local preview.</p>}</>}
    {modal==='invite'&&<label>Their email address<input name="email" type="email" required placeholder="friend@example.com"/></label>}
    <div className="modal-actions"><button className="button secondary" type="button" onClick={onClose}>Cancel</button><button className="button" disabled={working||busy}>{modal==='phone'?'Get linking code':modal==='invite'?'Create invitation':modal==='email'||modal==='calendar'?'Prepare proposal':'Save'}<ArrowUpRight size={16}/></button></div>
  </form>}</section></div>;
}

createRoot(document.getElementById('root')!).render(<React.StrictMode><App/></React.StrictMode>);
