import { useEffect, useState, useRef } from "react";
import { api, errMsg, BACKEND_URL } from "@/b2b/lib/api";
import { useAuth } from "@/b2b/contexts/AuthContext";
import { useAutoRefresh } from "@/b2b/hooks/useAutoRefresh";
import { PageHeader } from "@/b2b/components/Layout/DashboardLayout";
import { Send, Hash, Lock, Users, Loader2, Trash2, MessageSquare, AtSign, Bell, LifeBuoy, X } from "lucide-react";
import { toast } from "sonner";
import { formatRoleLabel } from "@/b2b/lib/utils";

const DEFAULT_ANNOUNCEMENT_ROLES = ["super_admin", "admin"];

function normalizeList(values) {
  return Array.from(new Set((values || []).map((value) => String(value || "").trim()).filter(Boolean)));
}

function canPostInChannel(user, channel) {
  if (!channel) return false;
  if (channel.type !== "announcement") return true;
  const allowedRoles = normalizeList(channel.allowed_roles?.length ? channel.allowed_roles : DEFAULT_ANNOUNCEMENT_ROLES);
  const allowedChatRoleIds = normalizeList(channel.allowed_chat_role_ids);
  if (allowedRoles.includes(user?.role)) return true;
  return !!user?.chat_role_id && allowedChatRoleIds.includes(String(user.chat_role_id));
}

export default function ChatPage() {
  const { user } = useAuth();
  const [channels, setChannels] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [unread, setUnread] = useState(0);
  const [presence, setPresence] = useState({ users: [], online_users: [], top_roles: [] });
  const [supportOpen, setSupportOpen] = useState(false);
  const [supportBusy, setSupportBusy] = useState(false);
  const [supportForm, setSupportForm] = useState({ subject: "", category: "General", message: "" });
  const endRef = useRef(null);
  const wsRef = useRef(null);

  const loadChannels = async () => {
    try {
      const { data } = await api.get("/chat/channels");
      setChannels(data.channels);
      if (!selectedId && data.channels.length) setSelectedId(data.channels[0].id);
    } catch (_) { /* silent */ }
  };
  const loadMessages = async () => {
    if (!selectedId) return;
    try {
      const { data } = await api.get(`/chat/channels/${selectedId}/messages`);
      setMessages(data.messages);
    } catch (_) { /* silent */ }
  };
  const loadNotifications = async () => {
    try {
      const { data } = await api.get("/chat/notifications");
      setUnread(data.unread_count);
    } catch (_) { /* silent */ }
  };
  const loadPresence = async () => {
    try {
      const { data } = await api.get("/chat/presence");
      setPresence({ users: data.users || data.online_users || [], online_users: data.online_users || [], top_roles: data.top_roles || [] });
    } catch (_) { /* silent */ }
  };

  // Initial load
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { loadChannels(); loadNotifications(); loadPresence(); }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { loadMessages(); }, [selectedId]);
  useAutoRefresh(loadNotifications, 30000);
  useAutoRefresh(loadPresence, 30000);
  useAutoRefresh(loadChannels, 60000);

  // WebSocket realtime
  useEffect(() => {
    if (!selectedId) return;
    // Get a short-lived access token via /auth/me (cookie auth). Use a JWT we can pass as query.
    let cancelled = false;
    const setup = async () => {
      try {
        // We need the actual access_token. Backend stores it in HttpOnly cookie, so we
        // hit a small helper endpoint to mint a ws token. Simpler: call /auth/refresh
        // then read response cookie? Cookie is HttpOnly. Use refresh which returns no body.
        // Workaround: backend WS reads ?token=... — we expose a /auth/ws-token endpoint.
        const { data } = await api.post("/auth/ws-token");
        if (cancelled) return;
        const wsUrl = BACKEND_URL.replace(/^http/, "ws") + `/api/b2b/chat/ws?token=${data.token}`;
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;
        ws.onopen = () => ws.send(JSON.stringify({ action: "subscribe", channel_id: selectedId }));
        ws.onmessage = (ev) => {
          const d = JSON.parse(ev.data);
          if (d.type === "message_created" && d.message?.channel_id === selectedId) {
            setMessages((prev) => prev.find((m) => m.id === d.message.id) ? prev : [...prev, d.message]);
          } else if (d.type === "message_deleted") {
            setMessages((prev) => prev.filter((m) => m.id !== d.id));
          }
        };
      } catch (_) { /* silent */ }
    };
    setup();
    return () => { cancelled = true; wsRef.current?.close(); };
  }, [selectedId]);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  const send = async (e) => {
    e?.preventDefault();
    const body = text.trim();
    if (!body || !selectedId || (selected?.type === "announcement" && !canSendSelected)) return;
    setSending(true);
    setText("");
    try {
      const { data } = await api.post(`/chat/channels/${selectedId}/messages`, { body });
      // WS will deliver too — dedupe by id
      setMessages((prev) => prev.find((m) => m.id === data.message.id) ? prev : [...prev, data.message]);
    } catch (e) { toast.error(errMsg(e)); setText(body); }
    finally { setSending(false); }
  };

  const remove = async (mid) => {
    if (!window.confirm("Delete this message?")) return;
    try { await api.delete(`/chat/messages/${mid}`); setMessages((prev) => prev.filter((m) => m.id !== mid)); }
    catch (e) { toast.error(errMsg(e)); }
  };

  const markRead = async () => {
    await api.post("/chat/notifications/read");
    setUnread(0);
  };

  const submitSupport = async (e) => {
    e.preventDefault();
    const payload = {
      subject: supportForm.subject.trim(),
      category: supportForm.category.trim() || "General",
      message: supportForm.message.trim(),
    };
    if (!payload.subject || !payload.message) return;
    setSupportBusy(true);
    try {
      await api.post("/chat/support", payload);
      toast.success("Support request sent to TRB admins.");
      setSupportOpen(false);
      setSupportForm({ subject: "", category: "General", message: "" });
      loadNotifications();
    } catch (ex) {
      toast.error(errMsg(ex));
    } finally {
      setSupportBusy(false);
    }
  };

  const selected = channels.find((c) => c.id === selectedId);
  const canSendSelected = canPostInChannel(user, selected);
  const grouped = channels.reduce((acc, c) => {
    const k = c.type === "staff" ? "Staff" : c.type === "tenant" ? "Your Label" : c.type === "announcement" ? "Announcements" : "Community";
    (acc[k] = acc[k] || []).push(c); return acc;
  }, {});

  return (
    <div className="flex flex-col h-screen">
      <PageHeader
        title="Community"
        subtitle="Real-time chat. WebSocket delivery, @mentions, custom roles."
        action={
          <button onClick={markRead} data-testid="chat-notif-bell"
            className={`relative inline-flex items-center gap-2 px-3 py-1.5 border ${unread ? "border-amber-500/40 bg-amber-500/10 text-amber-300" : "border-zinc-800 text-zinc-400"} text-xs`}>
            <AtSign className="w-3.5 h-3.5" />
            {unread > 0 ? `${unread} mention${unread > 1 ? "s" : ""}` : "No mentions"}
          </button>
        }
      />
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)_300px] min-h-0 border-t border-zinc-900">
        <aside className="border-r border-zinc-900 bg-zinc-950 overflow-y-auto" data-testid="chat-channel-list">
          <div className="p-4 border-b border-zinc-900">
            <button
              type="button"
              onClick={() => setSupportOpen(true)}
              className="w-full rounded border border-violet-500/30 bg-violet-500/10 px-3 py-2 text-left text-sm text-violet-100 hover:bg-violet-500/15 transition-colors"
              data-testid="open-chat-support-form"
            >
              <span className="flex items-center gap-2 font-medium"><LifeBuoy className="w-4 h-4" /> Need TRB help?</span>
              <span className="mt-1 block text-xs text-violet-200/70">Send a locked support form to TRB admins.</span>
            </button>
          </div>
          {Object.entries(grouped).map(([group, list]) => (
            <div key={group} className="py-3">
              <div className="px-4 text-[10px] uppercase tracking-[0.2em] text-zinc-500 mb-1">{group}</div>
              {list.map((c) => (
                <button key={c.id} onClick={() => setSelectedId(c.id)} data-testid={`chat-ch-${c.slug}`}
                  className={`w-full text-left px-4 py-1.5 flex items-center gap-2 text-sm transition-colors border-l-2 ${selectedId === c.id ? "bg-zinc-900 text-white" : "text-zinc-400 hover:text-white hover:bg-zinc-900/40 border-l-transparent"}`}
                  style={selectedId === c.id ? { borderLeftColor: c.color } : {}}>
                  {c.type === "staff" || c.type === "tenant" ? <Lock className="w-3 h-3 opacity-60" /> : c.type === "announcement" ? <Bell className="w-3 h-3 opacity-60" /> : <Hash className="w-3 h-3 opacity-60" />}
                  <span className="truncate">{c.name.replace(/^#\s*/, "")}</span>
                </button>
              ))}
            </div>
          ))}
        </aside>

        <section className="flex flex-col min-h-0 bg-[#0A0A0A] lg:border-r lg:border-zinc-900">
          {selected ? (
            <>
              <header className="px-6 py-3 border-b border-zinc-900 flex items-center gap-3">
                <div className="w-2 h-2 rounded-full" style={{ background: selected.color }} />
                <h2 className="font-display text-lg tracking-tight">{selected.name}</h2>
                <span className="text-xs text-zinc-500">— {selected.description}</span>
                <span className="ml-auto text-[10px] font-mono text-zinc-600">live · ws</span>
              </header>

              <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3" data-testid="chat-messages">
                {messages.length === 0 && (
                  <div className="flex flex-col items-center justify-center h-full text-center text-zinc-500">
                    <MessageSquare className="w-10 h-10 mb-3 opacity-30" />
                    <p>No messages yet. Be the first.</p>
                  </div>
                )}
                {messages.map((m, i) => {
                  const showHeader = i === 0 || messages[i - 1].user_id !== m.user_id ||
                    new Date(m.created_at).getTime() - new Date(messages[i - 1].created_at).getTime() > 60000 * 5;
                  const mine = m.user_id === user.id;
                  const mentioned = (m.mentions || []).includes(user.id);
                  return (
                    <div key={m.id} className={`group ${mentioned ? "border-l-2 border-amber-400 -ml-3 pl-3 bg-amber-500/5" : ""}`} data-testid={`msg-${m.id.slice(0, 8)}`}>
                      {showHeader && (
                        <div className="flex items-center gap-2 mb-1">
                          <div className="w-7 h-7 rounded-md flex items-center justify-center text-xs font-medium text-black"
                            style={{ background: m.author?.color || "#A1A1AA" }}>
                            {m.author?.name?.[0]?.toUpperCase() || "?"}
                          </div>
                          <span className="font-medium text-zinc-100 text-sm">{m.author?.name || "Unknown"}</span>
                          <span className="px-1.5 py-0.5 text-[10px] uppercase tracking-[0.12em] font-mono rounded-sm"
                            style={{ background: `${m.author?.color}22`, color: m.author?.color }}>
                            {m.author?.role_label}
                          </span>
                          <span className="text-[10px] text-zinc-600 font-mono">
                            {new Date(m.created_at).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                          </span>
                        </div>
                      )}
                      <div className={`flex items-start gap-2 ml-9`}>
                        <p className="text-sm text-zinc-200 whitespace-pre-wrap flex-1 leading-relaxed">
                          <MentionText body={m.body} />
                        </p>
                        {(mine || user.role === "super_admin" || user.role === "admin") && (
                          <button onClick={() => remove(m.id)} data-testid={`msg-delete-${m.id.slice(0, 8)}`}
                            className="opacity-0 group-hover:opacity-100 text-zinc-600 hover:text-red-400 transition-opacity">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
                <div ref={endRef} />
              </div>

              <form onSubmit={send} className="border-t border-zinc-900 px-6 py-3 flex gap-2" data-testid="chat-composer">
                <input type="text" value={text} onChange={(e) => setText(e.target.value)}
                  placeholder={selected?.type === "announcement" && !canSendSelected ? "Read-only announcements channel" : `Message ${selected.name}  ·  type @name to mention`}
                  disabled={selected?.type === "announcement" && !canSendSelected}
                  className="flex-1 bg-zinc-900 border border-zinc-800 text-white px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-white disabled:opacity-60"
                  data-testid="chat-input" />
                <button type="submit" disabled={sending || !text.trim() || (selected?.type === "announcement" && !canSendSelected)} data-testid="chat-send"
                  className="bg-white text-black px-4 py-2 font-medium hover:bg-zinc-200 disabled:opacity-50 inline-flex items-center gap-2">
                  {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  Send
                </button>
              </form>
              {selected?.type === "announcement" && !canSendSelected && (
                <div className="px-6 pb-4 text-xs text-zinc-500">
                  This is a read-only announcement channel for your role.
                </div>
              )}
            </>
          ) : (
            <div className="flex items-center justify-center h-full text-zinc-500 text-sm">Select a channel</div>
          )}
        </section>

        <aside className="hidden lg:flex flex-col min-h-0 border-l border-zinc-900 bg-zinc-950/70 overflow-y-auto">
          <div className="px-4 py-3 border-b border-zinc-900">
            <div className="text-[10px] uppercase tracking-[0.2em] text-zinc-500">Members</div>
            <div className="mt-1 text-sm text-zinc-300">{presence.users.length} users · {presence.online_users.length} active</div>
          </div>
          <div className="p-4 border-b border-zinc-900 space-y-2">
            {presence.users.length > 0 ? presence.users.map((account) => (
              <div key={account.id || account.email} className="flex items-center justify-between gap-3 rounded border border-zinc-800 bg-zinc-950 px-3 py-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={`w-1.5 h-1.5 rounded-full ${account.online ? "bg-emerald-400" : "bg-zinc-700"}`} />
                    <div className="text-sm text-white truncate">{account.name}</div>
                  </div>
                  <div className="text-[11px] truncate" style={{ color: account.chat_role_color || "#A1A1AA" }}>
                    {account.chat_role_name || account.role_label || formatRoleLabel(account.role)}
                  </div>
                  {(account.tenant_name || account.tenant_slug) && (
                    <div className="text-[10px] text-zinc-600 truncate">{account.tenant_name || account.tenant_slug}</div>
                  )}
                </div>
                <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: account.chat_role_color || "#A1A1AA" }} />
              </div>
            )) : (
              <div className="text-xs text-zinc-500">No users found.</div>
            )}
          </div>
          <div className="px-4 py-3 border-b border-zinc-900">
            <div className="text-[10px] uppercase tracking-[0.2em] text-zinc-500">Top roles</div>
          </div>
          <div className="p-4 space-y-2">
            {presence.top_roles.length > 0 ? presence.top_roles.map((role, index) => (
              <div key={role.key} className="flex items-center justify-between rounded border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm">
                <div className="min-w-0">
                  <div className="text-zinc-200 truncate">{index + 1}. {role.label}</div>
                  <div className="text-[11px]" style={{ color: role.color || "#71717A" }}>Rank {role.sort_order || 0}</div>
                </div>
                <span className="text-xs text-zinc-400">{role.count}</span>
              </div>
            )) : (
              <div className="text-xs text-zinc-500">No roles yet.</div>
            )}
          </div>
        </aside>
      </div>
      {supportOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4" data-testid="chat-support-modal">
          <div className="w-full max-w-lg border border-zinc-800 bg-[#0A0A0A] shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-900 px-5 py-4">
              <div>
                <div className="text-[10px] uppercase tracking-[0.2em] text-violet-300">TRB Admin Support Form</div>
                <h3 className="font-display text-xl text-white">Get help from TRB</h3>
              </div>
              <button type="button" onClick={() => setSupportOpen(false)} className="text-zinc-500 hover:text-white" aria-label="Close support form">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={submitSupport} className="space-y-4 p-5">
              <label className="block">
                <span className="mb-1 block text-xs uppercase tracking-[0.15em] text-zinc-500">Subject</span>
                <input
                  value={supportForm.subject}
                  onChange={(e) => setSupportForm({ ...supportForm, subject: e.target.value })}
                  required
                  minLength={3}
                  maxLength={120}
                  className="w-full border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white outline-none focus:ring-1 focus:ring-violet-300"
                  placeholder="What do you need help with?"
                  data-testid="chat-support-subject"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs uppercase tracking-[0.15em] text-zinc-500">Category</span>
                <select
                  value={supportForm.category}
                  onChange={(e) => setSupportForm({ ...supportForm, category: e.target.value })}
                  className="w-full border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white outline-none focus:ring-1 focus:ring-violet-300"
                  data-testid="chat-support-category"
                >
                  <option>General</option>
                  <option>Release help</option>
                  <option>Account access</option>
                  <option>Billing</option>
                  <option>Bug report</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs uppercase tracking-[0.15em] text-zinc-500">Message</span>
                <textarea
                  value={supportForm.message}
                  onChange={(e) => setSupportForm({ ...supportForm, message: e.target.value })}
                  required
                  minLength={5}
                  maxLength={4000}
                  rows={6}
                  className="w-full resize-none border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white outline-none focus:ring-1 focus:ring-violet-300"
                  placeholder="Tell us what is happening and what you already tried."
                  data-testid="chat-support-message"
                />
              </label>
              <p className="text-xs text-zinc-500">This creates a locked message in # TRB Admin Support Form for TRB admins only.</p>
              <button
                type="submit"
                disabled={supportBusy || !supportForm.subject.trim() || !supportForm.message.trim()}
                className="inline-flex items-center gap-2 bg-white px-5 py-2.5 text-sm font-medium text-black hover:bg-zinc-200 disabled:opacity-60"
                data-testid="chat-support-submit"
              >
                {supportBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <LifeBuoy className="w-4 h-4" />}
                Send to TRB Admins
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function MentionText({ body }) {
  const parts = body.split(/(@[A-Za-z0-9_-]+)/g);
  return parts.map((p, i) =>
    p.startsWith("@") ? (
      <span key={i} className="bg-amber-500/15 text-amber-300 px-1 rounded">{p}</span>
    ) : <span key={i}>{p}</span>
  );
}

