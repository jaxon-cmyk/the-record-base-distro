import { useEffect, useState } from "react";
import { api, errMsg } from "@/b2b/lib/api";
import { useAuth } from "@/b2b/contexts/AuthContext";
import { useAutoRefresh } from "@/b2b/hooks/useAutoRefresh";
import { PageHeader } from "@/b2b/components/Layout/DashboardLayout";
import { Modal, Row, Field, Input } from "@/b2b/pages/admin/AdminTenants";
import { Plus, Loader2, Trash2, Shield, Crown } from "lucide-react";
import { toast } from "sonner";

const ROLE_META = {
  super_admin: { label: "Super Admin", color: "#EF4444", icon: Crown },
  admin: { label: "Admin", color: "#F97316", icon: Shield },
};

export default function AdminStaff() {
  const { user } = useAuth();
  const [staff, setStaff] = useState([]);
  const [show, setShow] = useState(false);
  const [form, setForm] = useState({ email: "", name: "", password: "", role: "admin" });
  const [busy, setBusy] = useState(false);
  const [actionBusyId, setActionBusyId] = useState(null);

  const load = () => api.get("/admin/staff").then((r) => setStaff(r.data.staff));
  useEffect(() => { load(); }, []);
  useAutoRefresh(load, 60000);

  const create = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post("/admin/staff", form);
      toast.success(`${ROLE_META[form.role].label} added.`);
      setShow(false);
      setForm({ email: "", name: "", password: "", role: "admin" });
      load();
    } catch (ex) { toast.error(errMsg(ex)); }
    finally { setBusy(false); }
  };

  const remove = async (uid) => {
    if (!window.confirm("Remove this staff member?")) return;
    try {
      await api.delete(`/admin/staff/${uid}`);
      toast.success("Staff member removed.");
      load();
    } catch (e) { toast.error(errMsg(e)); }
  };

  const canManage = user?.role === "super_admin";

  const updateStatus = async (uid, status) => {
    setActionBusyId(uid);
    try {
      await api.patch(`/admin/staff/${uid}/status`, { status });
      toast.success(`Staff member marked ${status}.`);
      load();
    } catch (ex) {
      toast.error(errMsg(ex));
    } finally {
      setActionBusyId(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="TRB Staff"
        subtitle="Super Admins & Admins on The Record Base platform team."
        action={
          canManage && (
            <button onClick={() => setShow(true)} data-testid="add-staff-btn"
              className="inline-flex items-center gap-2 bg-white text-black px-4 py-2 hover:bg-zinc-200 font-medium text-sm">
              <Plus className="w-4 h-4" /> Add Staff Member
            </button>
          )
        }
      />
      <div className="p-8">
        <div className="border border-zinc-900 bg-zinc-950">
          <table className="w-full text-sm" data-testid="staff-table">
            <thead className="text-xs uppercase tracking-[0.15em] text-zinc-500 border-b border-zinc-900">
              <tr><Th>Name</Th><Th>Email</Th><Th>Role</Th><Th>Status</Th><Th>Joined</Th><Th>Actions</Th></tr>
            </thead>
            <tbody>
              {staff.map((s) => {
                const meta = ROLE_META[s.role] || ROLE_META.admin;
                const Icon = meta.icon;
                return (
                  <tr key={s.id} className="border-b border-zinc-900 hover:bg-zinc-900/40 align-top">
                    <Td>
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 flex items-center justify-center text-xs font-medium text-black rounded-sm"
                          style={{ background: meta.color }}>
                          {s.name?.[0]?.toUpperCase()}
                        </div>
                        <span className="font-medium text-white">{s.name}</span>
                      </div>
                    </Td>
                    <Td className="font-mono text-xs text-zinc-400">{s.email}</Td>
                    <Td>
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px]"
                        style={{ background: `${meta.color}22`, color: meta.color }}>
                        <Icon className="w-3 h-3" />
                        {meta.label}
                      </span>
                    </Td>
                    <Td>
                      <span className={`px-2 py-0.5 text-[11px] ${userStatusClass(s.status)}`}>
                        {s.status || "active"}
                      </span>
                    </Td>
                    <Td className="text-xs text-zinc-500">{s.created_at?.slice(0, 10)}</Td>
                    <Td>
                      {canManage && s.id !== user?.id && (
                        <div className="flex flex-wrap gap-2">
                          <ActionBtn disabled={actionBusyId === s.id || s.status === "active"} onClick={() => updateStatus(s.id, "active")} label="Reactivate" />
                          <ActionBtn disabled={actionBusyId === s.id} onClick={() => updateStatus(s.id, "inactive")} label="Inactive" />
                          <ActionBtn disabled={actionBusyId === s.id} onClick={() => updateStatus(s.id, "suspended")} label="Suspend" />
                          <ActionBtn disabled={actionBusyId === s.id} destructive onClick={() => remove(s.id)} label="Delete" />
                        </div>
                      )}
                    </Td>
                  </tr>
                );
              })}
              {staff.length === 0 && (
                <tr><td colSpan={6} className="text-center text-zinc-500 py-12 text-sm">No staff yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {show && (
        <Modal title="Add TRB Staff Member" onClose={() => setShow(false)}>
          <form onSubmit={create} className="space-y-4">
            <Row>
              <Field label="Name"><Input value={form.name} onChange={(v) => setForm({ ...form, name: v })} data-testid="staff-name" required /></Field>
              <Field label="Email"><Input type="email" value={form.email} onChange={(v) => setForm({ ...form, email: v })} data-testid="staff-email" required /></Field>
            </Row>
            <Row>
              <Field label="Password">
                <Input type="password" minLength={8} value={form.password} onChange={(v) => setForm({ ...form, password: v })} data-testid="staff-password" required />
              </Field>
              <Field label="Role">
                <select className="w-full bg-zinc-900 border border-zinc-800 text-white px-3 py-2.5 text-sm outline-none" data-testid="staff-role"
                  value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                  <option value="admin">Admin (helps Super Admin)</option>
                  <option value="super_admin">Super Admin</option>
                </select>
              </Field>
            </Row>
            <p className="text-xs text-zinc-500">
              Admins can manage tenants, releases, sales leads, and chat — but can't delete tenants, wipe releases, or remove other staff.
            </p>
            <button type="submit" disabled={busy} data-testid="staff-submit"
              className="bg-white text-black px-6 py-2.5 hover:bg-zinc-200 font-medium inline-flex items-center gap-2">
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              Add Staff Member
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}
const Th = ({ children }) => <th className="text-left px-6 py-3 font-medium">{children}</th>;
const Td = ({ children, className = "" }) => <td className={`px-6 py-3 ${className}`}>{children}</td>;
const ActionBtn = ({ label, destructive = false, ...props }) => (
  <button
    type="button"
    className={`px-2.5 py-1 text-[11px] border ${destructive ? "border-red-500/40 text-red-300 hover:bg-red-500/10" : "border-zinc-800 text-zinc-300 hover:bg-zinc-800"} disabled:opacity-50`}
    {...props}
  >
    {label}
  </button>
);
function userStatusClass(status) {
  switch (status) {
    case "active": return "bg-emerald-500/15 text-emerald-400";
    case "inactive": return "bg-amber-500/15 text-amber-300";
    case "suspended": return "bg-orange-500/15 text-orange-300";
    case "deleted": return "bg-red-500/15 text-red-300";
    default: return "bg-zinc-800 text-zinc-400";
  }
}
