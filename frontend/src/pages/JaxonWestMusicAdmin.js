import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, LogOut, Mail, RefreshCw, Send, ShieldCheck, Users } from 'lucide-react';
import './JaxonWestMusicAdmin.css';

const apiUrl = (path) => `${window.location.origin}/api/freelance/admin${path}`;
const request = async (path, options = {}) => {
  const response = await fetch(apiUrl(path), {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.detail || 'Something went wrong.');
  return data;
};

const formatDate = (value) => value ? new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(value)) : 'Unknown date';

function Login({ onAuthenticated }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setError('');
    try { const result = await request('/login', { method: 'POST', body: JSON.stringify({ password }) }); onAuthenticated(result); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  return <main className="jwm-admin-auth"><section><p>Jaxon West Music</p><h1>Admin</h1><form onSubmit={submit}><label>Password<input autoFocus type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>{error && <div role="alert">{error}</div>}<button disabled={busy}>{busy ? 'Checking...' : 'Continue'}</button></form></section></main>;
}

function ChangePassword({ onComplete }) {
  const [password, setPassword] = useState(''); const [confirm, setConfirm] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async (event) => { event.preventDefault(); setError(''); if (password !== confirm) { setError('The passwords do not match.'); return; } setBusy(true); try { await request('/change-password', { method: 'POST', body: JSON.stringify({ new_password: password }) }); onComplete(); } catch (err) { setError(err.message); } finally { setBusy(false); } };
  return <main className="jwm-admin-auth"><section><p>Security required</p><h1>Create your password</h1><span>Your temporary password can only be used once.</span><form onSubmit={submit}><label>New password<input autoFocus type="password" minLength="12" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} /></label><label>Confirm password<input type="password" minLength="12" autoComplete="new-password" value={confirm} onChange={(event) => setConfirm(event.target.value)} /></label>{error && <div role="alert">{error}</div>}<button disabled={busy}>{busy ? 'Saving...' : 'Set password'}</button></form></section></main>;
}

export default function JaxonWestMusicAdmin() {
  const [state, setState] = useState('checking');
  const [inquiries, setInquiries] = useState([]);
  const [selected, setSelected] = useState(new Set());
  const [subject, setSubject] = useState('An update from Jaxon West Music');
  const [message, setMessage] = useState('Hi,\n\nI wanted to share a quick update on your project.');
  const [notice, setNotice] = useState(''); const [error, setError] = useState(''); const [sending, setSending] = useState(false);
  const load = async () => { setError(''); try { const data = await request('/inquiries'); setInquiries(data.items || []); setState('ready'); } catch (err) { if (err.message.includes('login required')) setState('login'); else setError(err.message); } };
  useEffect(() => { request('/session').then(() => load()).catch(() => setState('login')); }, []);
  const selectedIds = useMemo(() => [...selected], [selected]);
  const toggle = (id) => setSelected((current) => { const next = new Set(current); next.has(id) ? next.delete(id) : next.add(id); return next; });
  const updateStatus = async (id, status) => { try { await request(`/inquiries/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }); setInquiries((items) => items.map((item) => item.id === id ? { ...item, status } : item)); } catch (err) { setError(err.message); } };
  const send = async (event) => { event.preventDefault(); if (!selectedIds.length) { setError('Choose at least one contact first.'); return; } if (!window.confirm(`Send this update to ${selectedIds.length} selected contact(s)?`)) return; setSending(true); setError(''); setNotice(''); try { const result = await request('/email', { method: 'POST', body: JSON.stringify({ inquiry_ids: selectedIds, subject, message }) }); setNotice(`Sent ${result.sent} email${result.sent === 1 ? '' : 's'}${result.failed ? `; ${result.failed} could not be sent.` : '.'}`); } catch (err) { setError(err.message); } finally { setSending(false); } };
  const logout = async () => { await request('/logout', { method: 'POST', body: '{}' }).catch(() => {}); setState('login'); setInquiries([]); setSelected(new Set()); };
  if (state === 'checking') return <main className="jwm-admin-auth"><section><p>Jaxon West Music</p><h1>Checking access...</h1></section></main>;
  if (state === 'login') return <Login onAuthenticated={(result) => result.must_change_password ? setState('change-password') : load()} />;
  if (state === 'change-password') return <ChangePassword onComplete={load} />;
  return <main className="jwm-admin"><header><div><p>Jaxon West Music</p><h1>Project inbox</h1></div><div><button className="jwm-admin-icon" title="Refresh inquiries" onClick={load}><RefreshCw size={18} /></button><button className="jwm-admin-logout" onClick={logout}><LogOut size={16} />Sign out</button></div></header><div className="jwm-admin-summary"><div><Users size={18} /><strong>{inquiries.length}</strong><span>project contacts</span></div><div><CheckCircle2 size={18} /><strong>{inquiries.filter((item) => item.status === 'completed').length}</strong><span>completed</span></div><div><ShieldCheck size={18} /><span>Private owner area</span></div></div><section className="jwm-admin-grid"><div className="jwm-admin-inbox"><div className="jwm-admin-heading"><div><p>Contacts</p><h2>Project inquiries</h2></div><button onClick={() => setSelected(new Set(inquiries.map((item) => item.id)))}>Select all</button></div>{inquiries.map((item) => <article key={item.id} className={selected.has(item.id) ? 'is-selected' : ''}><input aria-label={`Select ${item.name}`} type="checkbox" checked={selected.has(item.id)} onChange={() => toggle(item.id)} /><div><div className="jwm-admin-contact"><strong>{item.name}</strong><span>{item.email}</span></div><p>{item.service_label || item.service} {item.project_title ? `- ${item.project_title}` : ''}</p><small>{formatDate(item.created_at)}{item.target_deadline ? ` | Requested by ${item.target_deadline}` : ''}</small></div><select aria-label={`Status for ${item.name}`} value={item.status || 'new'} onChange={(event) => updateStatus(item.id, event.target.value)}><option value="new">New</option><option value="contacted">Contacted</option><option value="in_progress">In progress</option><option value="completed">Completed</option><option value="closed">Closed</option></select></article>)}{!inquiries.length && <p className="jwm-admin-empty">No project inquiries yet.</p>}</div><form className="jwm-admin-compose" onSubmit={send}><div><p>Selected: {selectedIds.length}</p><h2><Mail size={19} />Send project update</h2></div><label>Subject<input value={subject} onChange={(event) => setSubject(event.target.value)} maxLength="180" /></label><label>Message<textarea value={message} onChange={(event) => setMessage(event.target.value)} rows="11" maxLength="6000" /></label>{error && <p className="jwm-admin-error" role="alert">{error}</p>}{notice && <p className="jwm-admin-notice">{notice}</p>}<button disabled={sending || !selectedIds.length}>{sending ? 'Sending...' : <><Send size={16} />Send update</>}</button></form></section></main>;
}
