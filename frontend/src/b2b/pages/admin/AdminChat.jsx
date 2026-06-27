import { useEffect, useState } from "react";
import { api, errMsg } from "@/b2b/lib/api";
import { useAutoRefresh } from "@/b2b/hooks/useAutoRefresh";
import { PageHeader } from "@/b2b/components/Layout/DashboardLayout";
import { Modal, Row, Field, Input } from "@/b2b/pages/admin/AdminTenants";
import { Plus, Trash2, Hash, Lock, Loader2, Palette, Save, Users, Pencil, Bell, ArrowUp, ArrowDown } from "lucide-react";
import { toast } from "sonner";

const PLATFORM_ROLE_OPTIONS = [
  ["super_admin", "Super Admin"],
  ["admin", "Admin"],
  ["tenant_super_admin", "Tenant Owner"],
  ["tenant_admin", "Tenant Admin"],
  ["artist", "Artist"],
];
const DEFAULT_ANNOUNCEMENT_ROLES = ["super_admin", "admin"];

function normalizeList(values) {
  return Array.from(new Set((values || []).map((value) => String(value || "").trim()).filter(Boolean)));
}

function formatRoleLabel(role) {
  return PLATFORM_ROLE_OPTIONS.find(([value]) => value === role)?.[1] || role;
}

export default function AdminChat() {
  const [tab, setTab] = useState("channels");
  return (
    <div>
      <PageHeader title="Chat Admin" subtitle="Manage community channels and custom chat roles." />
      <div className="p-8 space-y-6">
        <div className="flex gap-px bg-zinc-900 border border-zinc-900 w-fit" data-testid="chat-admin-tabs">
          {[["channels", "Channels"], ["roles", "Roles"], ["members", "Members"]].map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} data-testid={`tab-${k}`}
              className={`px-4 py-2.5 text-xs uppercase tracking-[0.15em] ${tab === k ? "bg-zinc-950 text-white" : "bg-[#0A0A0A] text-zinc-500 hover:text-white"}`}>
              {l}
            </button>
          ))}
        </div>
        {tab === "channels" ? <ChannelsTab /> : tab === "roles" ? <RolesTab /> : <MembersTab />}
      </div>
    </div>
  );
}

function ChannelsTab() {
  const [channels, setChannels] = useState([]);
  const [chatRoles, setChatRoles] = useState([]);
  const [show, setShow] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    name: "",
    description: "",
    color: "#3B82F6",
    type: "community",
    allowed_roles: DEFAULT_ANNOUNCEMENT_ROLES,
    allowed_chat_role_ids: [],
  });
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const [channelsRes, rolesRes] = await Promise.all([api.get("/chat/channels"), api.get("/chat/roles")]);
    setChannels(channelsRes.data.channels || []);
    setChatRoles(rolesRes.data.roles || []);
  };
  useEffect(() => { load(); }, []);
  useAutoRefresh(load, 60000);

  const openCreate = () => {
    setEditing(null);
    setForm({
      name: "",
      description: "",
      color: "#3B82F6",
      type: "community",
      allowed_roles: DEFAULT_ANNOUNCEMENT_ROLES,
      allowed_chat_role_ids: [],
    });
    setShow(true);
  };

  const openEdit = (channel) => {
    setEditing(channel);
    setForm({
      name: (channel.name || "").replace(/^#\s*/, ""),
      description: channel.description || "",
      color: channel.color || "#3B82F6",
      type: channel.type || "community",
      allowed_roles: normalizeList(channel.allowed_roles?.length ? channel.allowed_roles : (channel.type === "announcement" ? DEFAULT_ANNOUNCEMENT_ROLES : [])),
      allowed_chat_role_ids: normalizeList(channel.allowed_chat_role_ids),
    });
    setShow(true);
  };

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        ...form,
        allowed_roles: form.type === "announcement" ? normalizeList(form.allowed_roles) : [],
        allowed_chat_role_ids: form.type === "announcement" ? normalizeList(form.allowed_chat_role_ids) : [],
      };
      if (payload.type === "announcement" && !payload.allowed_roles.length && !payload.allowed_chat_role_ids.length) {
        payload.allowed_roles = DEFAULT_ANNOUNCEMENT_ROLES;
      }
      if (editing) {
        await api.patch(`/chat/channels/${editing.id}`, payload);
        toast.success("Channel updated.");
      } else {
        await api.post("/chat/channels", payload);
        toast.success("Channel created.");
      }
      setShow(false);
      setEditing(null);
      setForm({
        name: "",
        description: "",
        color: "#3B82F6",
        type: "community",
        allowed_roles: DEFAULT_ANNOUNCEMENT_ROLES,
        allowed_chat_role_ids: [],
      });
      load();
    } catch (ex) {
      toast.error(errMsg(ex));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (channel) => {
    if (!window.confirm(`Delete #${channel.slug}? All messages will be lost.`)) return;
    try {
      await api.delete(`/chat/channels/${channel.id}`);
      toast.success("Channel deleted.");
      load();
    } catch (e) { toast.error(errMsg(e)); }
  };

  const getAllowedSummary = (channel) => {
    if (channel.type !== "announcement") return null;
    const platformRoles = normalizeList(channel.allowed_roles?.length ? channel.allowed_roles : DEFAULT_ANNOUNCEMENT_ROLES).map(formatRoleLabel);
    const chatRoleNames = normalizeList(channel.allowed_chat_role_ids)
      .map((id) => chatRoles.find((role) => role.id === id)?.name || null)
      .filter(Boolean);
    const pieces = [...platformRoles, ...chatRoleNames];
    return pieces.length ? pieces.join(", ") : "Super Admin, Admin";
  };

  return (
    <div>
      <div className="flex justify-end mb-4">
        <button onClick={openCreate} data-testid="add-channel-btn"
          className="inline-flex items-center gap-2 bg-white text-black px-4 py-2 hover:bg-zinc-200 font-medium text-sm">
          <Plus className="w-4 h-4" /> New Channel
        </button>
      </div>
      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-px bg-zinc-900 border border-zinc-900">
        {channels.map((c) => (
          <div key={c.id} className="bg-[#0A0A0A] p-5 flex flex-col" data-testid={`channel-card-${c.slug}`}>
            <div className="flex items-start justify-between mb-3 gap-3">
              <div className="flex items-center gap-2 min-w-0">
                {c.type === "staff" ? <Lock className="w-4 h-4" style={{ color: c.color }} />
                 : c.type === "announcement" ? <Bell className="w-4 h-4" style={{ color: c.color }} />
                 : <Hash className="w-4 h-4" style={{ color: c.color }} />}
                <h3 className="font-display text-lg truncate">{c.name}</h3>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] uppercase tracking-[0.15em] px-2 py-0.5 bg-zinc-900 text-zinc-400">{c.type}</span>
                <button onClick={() => openEdit(c)} className="text-zinc-500 hover:text-white" aria-label={`Edit ${c.name}`}>
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <p className="text-xs text-zinc-500 mb-3 min-h-[28px]">{c.description || "No description"}</p>
            {c.type === "announcement" && (
              <div className="mb-4 rounded border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-xs text-zinc-400">
                <span className="text-zinc-500 uppercase tracking-[0.15em] text-[10px] block mb-1">Posting access</span>
                {getAllowedSummary(c)}
              </div>
            )}
            <div className="flex items-center gap-2 mt-auto">
              <span className="w-3 h-3 rounded-full" style={{ background: c.color }} />
              <span className="text-[10px] font-mono text-zinc-500">{c.color}</span>
              {!['community', 'staff', 'announcements', 'releases-help', 'trb-admin-support-form'].includes(c.slug) && (
                <button onClick={() => remove(c)} data-testid={`delete-channel-${c.slug}`}
                  className="ml-auto text-zinc-500 hover:text-red-400"><Trash2 className="w-4 h-4" /></button>
              )}
            </div>
          </div>
        ))}
      </div>

      {show && (
        <Modal title={editing ? "Edit Channel" : "New Channel"} onClose={() => { setShow(false); setEditing(null); }}>
          <form onSubmit={save} className="space-y-4">
            <Field label="Channel name" hint="Use lowercase letters and hyphens (e.g. mastering-tips)">
              <Input value={form.name} onChange={(v) => setForm({ ...form, name: v })} data-testid="ch-name" required />
            </Field>
            <Field label="Description"><Input value={form.description} onChange={(v) => setForm({ ...form, description: v })} data-testid="ch-desc" /></Field>
            <Row>
              <Field label="Color">
                <div className="flex items-center gap-2">
                  <input type="color" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} data-testid="ch-color"
                    className="w-12 h-10 bg-transparent border border-zinc-800" />
                  <Input value={form.color} onChange={(v) => setForm({ ...form, color: v })} />
                </div>
              </Field>
              <Field label="Type">
                <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} data-testid="ch-type"
                  className="w-full bg-zinc-900 border border-zinc-800 text-white px-3 py-2.5 text-sm outline-none">
                  <option value="community">Community (everyone sees it)</option>
                  <option value="staff">Staff only (TRB Super Admin + Admin)</option>
                  <option value="announcement">Announcement (readable by everyone, writable by selected roles)</option>
                </select>
              </Field>
            </Row>
            {form.type === "announcement" && (
              <div className="space-y-4 border-t border-zinc-900 pt-4">
                <div className="text-xs uppercase tracking-[0.15em] text-zinc-500">Posting access</div>
                <Field label="Platform roles">
                  <div className="grid sm:grid-cols-2 gap-2">
                    {PLATFORM_ROLE_OPTIONS.map(([roleValue, roleLabel]) => (
                      <label key={roleValue} className="flex items-center gap-2 rounded border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-300">
                        <input
                          type="checkbox"
                          checked={form.allowed_roles.includes(roleValue)}
                          onChange={(event) => {
                            const next = event.target.checked
                              ? [...form.allowed_roles, roleValue]
                              : form.allowed_roles.filter((item) => item !== roleValue);
                            setForm({ ...form, allowed_roles: normalizeList(next) });
                          }}
                          className="accent-white"
                        />
                        {roleLabel}
                      </label>
                    ))}
                  </div>
                </Field>
                <Field label="Custom chat roles">
                  {chatRoles.length > 0 ? (
                    <div className="grid sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
                      {chatRoles.map((role) => (
                        <label key={role.id} className="flex items-center gap-2 rounded border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-300">
                          <input
                            type="checkbox"
                            checked={form.allowed_chat_role_ids.includes(role.id)}
                            onChange={(event) => {
                              const next = event.target.checked
                                ? [...form.allowed_chat_role_ids, role.id]
                                : form.allowed_chat_role_ids.filter((item) => item !== role.id);
                              setForm({ ...form, allowed_chat_role_ids: normalizeList(next) });
                            }}
                            className="accent-white"
                          />
                          <span className="inline-flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full" style={{ background: role.color }} />
                            {role.name}
                          </span>
                        </label>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-500">
                      Create a custom chat role first, then assign it here.
                    </div>
                  )}
                </Field>
                <p className="text-xs text-zinc-500">
                  Everyone can read this channel. Only selected roles can send messages.
                </p>
              </div>
            )}
            <button type="submit" disabled={busy} data-testid="ch-submit"
              className="bg-white text-black px-6 py-2.5 hover:bg-zinc-200 font-medium inline-flex items-center gap-2">
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              {editing ? "Save Channel" : "Create Channel"}
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}

function RolesTab() {
  const [roles, setRoles] = useState([]);
  const [show, setShow] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: "", color: "#A855F7", can_manage_messages: false, can_manage_channels: false, can_mention_everyone: false });
  const [busy, setBusy] = useState(false);

  const load = () => api.get("/chat/roles").then((r) => {
    const loaded = r.data.roles || [];
    setRoles(loaded.map((role, index) => ({
      ...role,
      sort_order: role.sort_order ?? (loaded.length - index),
    })));
  });
  useEffect(() => { load(); }, []);
  useAutoRefresh(load, 60000);

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (editing) {
        await api.patch(`/chat/roles/${editing.id}`, form);
        toast.success("Role updated.");
      } else {
        await api.post("/chat/roles", form);
        toast.success("Role created.");
      }
      setShow(false); setEditing(null);
      setForm({ name: "", color: "#A855F7", can_manage_messages: false, can_manage_channels: false, can_mention_everyone: false });
      load();
    } catch (ex) { toast.error(errMsg(ex)); }
    finally { setBusy(false); }
  };

  const remove = async (r) => {
    if (!window.confirm(`Delete role "${r.name}"?`)) return;
    try {
      await api.delete(`/chat/roles/${r.id}`);
      toast.success("Role deleted.");
      load();
    } catch (e) { toast.error(errMsg(e)); }
  };

  const openEdit = (r) => {
    setEditing(r);
    setForm({
      name: r.name, color: r.color,
      can_manage_messages: r.can_manage_messages, can_manage_channels: r.can_manage_channels,
      can_mention_everyone: r.can_mention_everyone,
    });
    setShow(true);
  };

  const moveRole = async (currentIndex, direction) => {
    const targetIndex = currentIndex + direction;
    if (targetIndex < 0 || targetIndex >= roles.length) return;
    const currentRole = roles[currentIndex];
    const targetRole = roles[targetIndex];
    const currentSortOrder = currentRole.sort_order ?? (roles.length - currentIndex);
    const targetSortOrder = targetRole.sort_order ?? (roles.length - targetIndex);
    try {
      await api.patch(`/chat/roles/${currentRole.id}`, {
        name: currentRole.name,
        color: currentRole.color,
        can_manage_messages: currentRole.can_manage_messages,
        can_manage_channels: currentRole.can_manage_channels,
        can_mention_everyone: currentRole.can_mention_everyone,
        sort_order: targetSortOrder,
      });
      await api.patch(`/chat/roles/${targetRole.id}`, {
        name: targetRole.name,
        color: targetRole.color,
        can_manage_messages: targetRole.can_manage_messages,
        can_manage_channels: targetRole.can_manage_channels,
        can_mention_everyone: targetRole.can_mention_everyone,
        sort_order: currentSortOrder,
      });
      load();
    } catch (ex) { toast.error(errMsg(ex)); }
  };

  return (
    <div>
      <div className="flex justify-end mb-4">
        <button onClick={() => { setEditing(null); setShow(true); }} data-testid="add-role-btn"
          className="inline-flex items-center gap-2 bg-white text-black px-4 py-2 hover:bg-zinc-200 font-medium text-sm">
          <Plus className="w-4 h-4" /> New Role
        </button>
      </div>
      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-px bg-zinc-900 border border-zinc-900">
        {roles.map((r, index) => (
          <div key={r.id} className="bg-[#0A0A0A] p-5" data-testid={`role-card-${r.id.slice(0,8)}`}>
            <div className="flex items-center justify-between mb-3 gap-2">
              <span className="inline-flex items-center gap-2 px-3 py-1 font-medium text-sm"
                style={{ background: `${r.color}22`, color: r.color }}>
                <span className="text-[10px] text-zinc-500">#{index + 1}</span>
                {r.name}
              </span>
              <div className="flex gap-2 items-center">
                <button onClick={() => moveRole(index, -1)} disabled={index === 0} className="text-zinc-500 hover:text-white disabled:opacity-30" aria-label={`Move ${r.name} up`}>
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button onClick={() => moveRole(index, 1)} disabled={index === roles.length - 1} className="text-zinc-500 hover:text-white disabled:opacity-30" aria-label={`Move ${r.name} down`}>
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button onClick={() => openEdit(r)} className="text-zinc-500 hover:text-white text-xs"><Palette className="w-3.5 h-3.5" /></button>
                <button onClick={() => remove(r)} className="text-zinc-500 hover:text-red-400"><Trash2 className="w-4 h-4" /></button>
              </div>
            </div>
            <div className="text-xs text-zinc-400 space-y-1">
              <Perm enabled={r.can_manage_messages} label="Manage messages" />
              <Perm enabled={r.can_manage_channels} label="Manage channels" />
              <Perm enabled={r.can_mention_everyone} label="@everyone mentions" />
            </div>
          </div>
        ))}
        {roles.length === 0 && (
          <div className="bg-[#0A0A0A] p-12 text-center text-zinc-500 col-span-3 text-sm">
            No custom roles yet. Built-in roles (Super Admin, Label Owner, etc.) work without setup.
          </div>
        )}
      </div>

      {show && (
        <Modal title={editing ? "Edit Role" : "New Chat Role"} onClose={() => { setShow(false); setEditing(null); }}>
          <form onSubmit={save} className="space-y-4">
            <Field label="Role name"><Input value={form.name} onChange={(v) => setForm({ ...form, name: v })} data-testid="role-name" required /></Field>
            <Field label="Color">
              <div className="flex items-center gap-2">
                <input type="color" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} data-testid="role-color"
                  className="w-12 h-10 bg-transparent border border-zinc-800" />
                <Input value={form.color} onChange={(v) => setForm({ ...form, color: v })} />
              </div>
            </Field>
            <div className="space-y-2 border-t border-zinc-900 pt-4">
              <div className="text-xs uppercase tracking-[0.15em] text-zinc-500">Permissions</div>
              <PermToggle label="Manage messages (delete others')" value={form.can_manage_messages}
                onChange={(v) => setForm({ ...form, can_manage_messages: v })} testid="role-perm-messages" />
              <PermToggle label="Manage channels" value={form.can_manage_channels}
                onChange={(v) => setForm({ ...form, can_manage_channels: v })} testid="role-perm-channels" />
              <PermToggle label="@everyone mentions" value={form.can_mention_everyone}
                onChange={(v) => setForm({ ...form, can_mention_everyone: v })} testid="role-perm-everyone" />
            </div>
            <button type="submit" disabled={busy} data-testid="role-submit"
              className="bg-white text-black px-6 py-2.5 hover:bg-zinc-200 font-medium inline-flex items-center gap-2">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              {editing ? "Save Changes" : "Create Role"}
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}

function MembersTab() {
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [busyId, setBusyId] = useState(null);

  const load = async () => {
    const rolesRes = await api.get("/chat/roles");
    setRoles(rolesRes.data.roles || []);
    try {
      const usersRes = await api.get("/chat/users");
      setUsers(usersRes.data.users || []);
    } catch (ex) {
      if (ex?.response?.status === 404) {
        try {
          const staffRes = await api.get("/admin/staff");
          setUsers((staffRes.data.staff || []).filter((u) => ["admin", "super_admin"].includes(u.role)));
        } catch {
          setUsers([]);
        }
      } else {
        throw ex;
      }
    }
  };

  useEffect(() => { load(); }, []);
  useAutoRefresh(load, 60000);

  const saveRole = async (uid, chatRoleId) => {
    setBusyId(uid);
    try {
      await api.post(`/chat/users/${uid}/role`, { chat_role_id: chatRoleId || null });
      toast.success(chatRoleId ? "Chat role assigned." : "Chat role cleared.");
      load();
    } catch (ex) {
      toast.error(errMsg(ex));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-xs uppercase tracking-[0.15em] text-zinc-500">
        <Users className="w-4 h-4" />
        Assign a custom chat role to any person on the platform.
      </div>
      <div className="border border-zinc-900 bg-zinc-950 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="text-xs uppercase tracking-[0.15em] text-zinc-500 border-b border-zinc-900">
            <tr>
              <Th>Name</Th>
              <Th>Email</Th>
              <Th>Tenant</Th>
              <Th>Platform Role</Th>
              <Th>Chat Role</Th>
              <Th></Th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <MemberRow key={u.id} user={u} roles={roles} busy={busyId === u.id} onSave={saveRole} />
            ))}
            {users.length === 0 && (
              <tr><td colSpan={6} className="text-center text-zinc-500 py-12">No users found.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function MemberRow({ user, roles, busy, onSave }) {
  const [selected, setSelected] = useState(user.chat_role_id || "");
  useEffect(() => { setSelected(user.chat_role_id || ""); }, [user.chat_role_id]);
  const tenantLabel = user.tenant_name || user.tenant_slug || "-";

  return (
    <tr className="border-b border-zinc-900 hover:bg-zinc-900/30 align-top">
      <Td><span className="font-medium text-white">{user.name || "Unnamed"}</span></Td>
      <Td className="text-zinc-400 text-xs font-mono">{user.email || "-"}</Td>
      <Td className="text-zinc-400 text-xs">{tenantLabel}</Td>
      <Td><span className="text-xs uppercase tracking-[0.15em] text-zinc-400">{user.role || "-"}</span></Td>
      <Td>
        <select
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
          className="w-full max-w-xs bg-zinc-900 border border-zinc-800 text-white px-3 py-2 text-sm outline-none"
          data-testid={`member-role-${user.id}`}
        >
          <option value="">No custom role</option>
          {roles.map((r) => (
            <option key={r.id} value={r.id}>{r.name}</option>
          ))}
        </select>
      </Td>
      <Td className="text-right">
        <button
          type="button"
          onClick={() => onSave(user.id, selected)}
          disabled={busy}
          className="inline-flex items-center gap-2 bg-white text-black px-4 py-2 hover:bg-zinc-200 font-medium text-sm disabled:opacity-60"
          data-testid={`member-save-${user.id}`}
        >
          {busy && <Loader2 className="w-4 h-4 animate-spin" />}
          Save
        </button>
      </Td>
    </tr>
  );
}

function Th({ children }) {
  return <th className="text-left px-6 py-3 font-medium">{children}</th>;
}

function Td({ children, className = "" }) {
  return <td className={`px-6 py-3 ${className}`}>{children}</td>;
}

function Perm({ enabled, label }) {
  return (
    <div className={`flex items-center gap-2 ${enabled ? "text-emerald-400" : "text-zinc-600"}`}>
      <span className="w-1.5 h-1.5 rounded-full bg-current" /> {label}
    </div>
  );
}

function PermToggle({ label, value, onChange, testid }) {
  return (
    <label className="flex items-center justify-between py-2 cursor-pointer">
      <span className="text-sm text-zinc-300">{label}</span>
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} className="accent-white" data-testid={testid} />
    </label>
  );
}
