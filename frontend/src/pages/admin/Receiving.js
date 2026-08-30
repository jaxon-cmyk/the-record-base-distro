import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Archive, Inbox, Loader2, Mail, RefreshCw, Search, Send, Star, Trash2, X } from 'lucide-react';

const folders = [
  { key: 'inbox', label: 'Inbox', icon: Inbox },
  { key: 'sent', label: 'Sent', icon: Send },
  { key: 'starred', label: 'Starred', icon: Star },
  { key: 'archive', label: 'Archive', icon: Archive },
  { key: 'trash', label: 'Trash', icon: Trash2 },
];

function formatDate(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export default function AdminReceiving() {
  const [folder, setFolder] = useState('inbox');
  const [query, setQuery] = useState('');
  const [emails, setEmails] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [mailboxes, setMailboxes] = useState([]);
  const [composeOpen, setComposeOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [compose, setCompose] = useState({ to: '', subject: '', text: '', from_email: '' });

  const loadEmails = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await adminAPI.getReceivingEmails({ folder, q: query });
      setEmails(data?.items || []);
      setUnreadCount(data?.unread_count || 0);
      setMailboxes(data?.mailboxes || []);
    } catch (error) {
      console.error('Failed to load receiving inbox:', error);
    } finally {
      setLoading(false);
    }
  }, [folder, query]);

  useEffect(() => { loadEmails(); }, [loadEmails]);

  const openEmail = async (email) => {
    setDetailLoading(true);
    try {
      const { data } = await adminAPI.getReceivingEmail(email.id);
      setSelected(data);
      setEmails((current) => current.map((item) => item.id === email.id ? { ...item, read: true } : item));
    } finally {
      setDetailLoading(false);
    }
  };

  const updateEmail = async (id, patch) => {
    const { data } = await adminAPI.updateReceivingEmail(id, patch);
    setSelected((current) => current?.id === id ? data : current);
    await loadEmails();
  };

  const openCompose = () => {
    setCompose({ to: '', subject: '', text: '', from_email: mailboxes[0]?.address || '' });
    setComposeOpen(true);
  };

  const sendCompose = async (event) => {
    event.preventDefault();
    setSending(true);
    try {
      await adminAPI.sendStaffMail({ ...compose, to: compose.to.split(',').map((item) => item.trim()).filter(Boolean) });
      setComposeOpen(false);
      setFolder('sent');
      await loadEmails();
    } finally { setSending(false); }
  };

  return (
    <Layout>
      <div className="min-h-screen bg-[#090b10] px-4 py-6 text-white md:px-8">
        <div className="mx-auto max-w-[1500px]">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff]">TRB Mail</p>
              <h1 className="mt-1 text-3xl font-semibold">Receiving</h1>
              <p className="mt-1 text-sm text-gray-400">A complete inbox for messages received through Resend.</p>
            </div>
            <div className="flex gap-2"><Button onClick={openCompose} className="bg-[#1478ff] hover:bg-[#2b88ff]"><Send className="mr-2 h-4 w-4" />Compose</Button><Button variant="outline" onClick={loadEmails} className="border-white/10 bg-white/5 text-white hover:bg-white/10"><RefreshCw className="mr-2 h-4 w-4" />Refresh</Button></div>
          </div>

          <div className="grid min-h-[680px] overflow-hidden rounded-2xl border border-white/10 bg-[#10131a] lg:grid-cols-[220px_420px_minmax(0,1fr)]">
            <aside className="border-b border-white/10 p-3 lg:border-b-0 lg:border-r">
              <Link to="/admin/receiving/settings" className="mb-4 block rounded-lg border border-[#1478ff]/20 bg-[#1478ff]/10 px-3 py-2 text-xs text-[#c7ddff] hover:bg-[#1478ff]/20">Manage staff mailboxes →</Link>
              <nav className="space-y-1">
                {folders.map(({ key, label, icon: Icon }) => (
                  <button key={key} onClick={() => { setFolder(key); setSelected(null); }} className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm ${folder === key ? 'bg-[#1478ff]/20 text-white' : 'text-gray-400 hover:bg-white/5 hover:text-white'}`}>
                    <span className="flex items-center gap-3"><Icon className="h-4 w-4" />{label}</span>
                    {key === 'inbox' && unreadCount > 0 && <span className="rounded-full bg-[#1478ff] px-2 py-0.5 text-xs">{unreadCount}</span>}
                  </button>
                ))}
              </nav>
              <div className="mt-8 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs leading-5 text-gray-500">Inbound email is securely captured, searchable, and linked to its TRB Desk record.</div>
            </aside>

            <section className="border-b border-white/10 lg:border-b-0 lg:border-r">
              <div className="border-b border-white/10 p-3"><div className="relative"><Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-500" /><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search mail" className="border-white/10 bg-white/5 pl-9 text-white placeholder:text-gray-500" /></div></div>
              <div className="max-h-[620px] overflow-y-auto">
                {loading ? <div className="flex justify-center p-10"><Loader2 className="h-5 w-5 animate-spin text-[#66a8ff]" /></div> : emails.length === 0 ? <div className="p-8 text-center text-sm text-gray-500">No messages in this folder.</div> : emails.map((email) => (
                  <button key={email.id} onClick={() => openEmail(email)} className={`w-full border-b border-white/5 px-4 py-4 text-left transition-colors hover:bg-white/[0.05] ${selected?.id === email.id ? 'bg-[#1478ff]/10' : ''} ${email.read ? '' : 'bg-white/[0.025]'}`}>
                    <div className="flex items-start gap-3"><div className={`mt-1 h-2 w-2 shrink-0 rounded-full ${email.read ? 'bg-transparent' : 'bg-[#1478ff]'}`} /><div className="min-w-0 flex-1"><div className="flex items-center justify-between gap-3"><span className={`truncate text-sm ${email.read ? 'text-gray-300' : 'font-semibold text-white'}`}>{email.from_name || email.from}</span><span className="shrink-0 text-[11px] text-gray-500">{formatDate(email.updated_at)}</span></div><div className={`mt-1 truncate text-sm ${email.read ? 'text-gray-400' : 'font-medium text-white'}`}>{email.subject}</div><div className="mt-1 truncate text-xs text-gray-500">{email.preview}</div></div>{email.starred && <Star className="h-4 w-4 shrink-0 fill-amber-400 text-amber-400" />}</div>
                  </button>
                ))}
              </div>
            </section>

            <section className="min-h-[500px] bg-[#0c0f15]">
              {detailLoading ? <div className="flex h-full items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-[#66a8ff]" /></div> : !selected ? <div className="flex h-full flex-col items-center justify-center p-8 text-center text-gray-500"><Mail className="mb-4 h-10 w-10 text-gray-700" /><p>Select a message to read it.</p></div> : <div>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 p-5"><div><h2 className="text-xl font-semibold">{selected.subject}</h2><p className="mt-1 text-sm text-gray-400">{selected.from_name || selected.from} &lt;{selected.from}&gt; · {formatDate(selected.created_at)}</p></div><div className="flex gap-2"><Button size="icon" variant="outline" onClick={() => updateEmail(selected.id, { starred: !selected.mail_starred })} className="border-white/10 bg-white/5 text-white"><Star className={selected.mail_starred ? 'h-4 w-4 fill-amber-400 text-amber-400' : 'h-4 w-4'} /></Button><Button size="icon" variant="outline" onClick={() => updateEmail(selected.id, { folder: folder === 'trash' ? 'inbox' : 'trash' })} className="border-white/10 bg-white/5 text-white"><Trash2 className="h-4 w-4" /></Button><Button size="icon" variant="outline" onClick={() => updateEmail(selected.id, { folder: 'archive' })} className="border-white/10 bg-white/5 text-white"><Archive className="h-4 w-4" /></Button></div></div>
                <div className="space-y-4 p-5">{(selected.messages || []).map((message) => <article key={message.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-4"><div className="mb-3 flex justify-between text-xs text-gray-500"><span>{message.direction === 'outbound' ? 'TRB Staff' : message.from}</span><span>{formatDate(message.created_at)}</span></div><p className="whitespace-pre-wrap text-sm leading-6 text-gray-200">{message.text}</p></article>)}</div>
              </div>}
            </section>
          </div>
        </div>
      </div>
      {composeOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"><form onSubmit={sendCompose} className="w-full max-w-xl rounded-2xl border border-white/10 bg-[#151923] p-5 shadow-2xl"><div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">New staff email</h2><button type="button" onClick={() => setComposeOpen(false)} className="text-gray-400 hover:text-white"><X className="h-5 w-5" /></button></div><div className="space-y-3"><select required value={compose.from_email} onChange={(e) => setCompose((current) => ({ ...current, from_email: e.target.value }))} className="h-10 w-full rounded-md border border-white/10 bg-[#10131a] px-3 text-sm text-white"><option value="">Choose sending mailbox</option>{mailboxes.map((mailbox) => <option key={mailbox.id} value={mailbox.address}>{mailbox.display_name || mailbox.address} · {mailbox.address}</option>)}</select><Input required value={compose.to} onChange={(e) => setCompose((current) => ({ ...current, to: e.target.value }))} placeholder="To (comma-separated)" className="border-white/10 bg-white/5 text-white placeholder:text-gray-500" /><Input required value={compose.subject} onChange={(e) => setCompose((current) => ({ ...current, subject: e.target.value }))} placeholder="Subject" className="border-white/10 bg-white/5 text-white placeholder:text-gray-500" /><textarea required value={compose.text} onChange={(e) => setCompose((current) => ({ ...current, text: e.target.value }))} rows={9} placeholder="Write your message..." className="w-full rounded-md border border-white/10 bg-white/5 p-3 text-sm text-white outline-none placeholder:text-gray-500" /><Button type="submit" disabled={sending} className="w-full bg-[#1478ff] hover:bg-[#2b88ff]"><Send className="mr-2 h-4 w-4" />{sending ? 'Sending...' : 'Send email'}</Button></div></form></div>}
    </Layout>
  );
}
