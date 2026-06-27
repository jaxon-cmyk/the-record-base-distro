import { useEffect, useState } from "react";
import { api, errMsg } from "@/b2b/lib/api";
import { useAuth } from "@/b2b/contexts/AuthContext";
import { PageHeader } from "@/b2b/components/Layout/DashboardLayout";
import { Plus, X, Loader2 } from "lucide-react";
import { useAutoRefresh } from "@/b2b/hooks/useAutoRefresh";
import { toast } from "sonner";

export default function AdminTenants() {
  const { user } = useAuth();
  const [tenants, setTenants] = useState([]);
  const [show, setShow] = useState(false);
  const [form, setForm] = useState({
    name: "", slug: "", plan: "standard",
    owner_email: "", owner_name: "", owner_password: "",
    branding: { accent_color: "#FAFAFA", logo_url: null, primary_domain: "" },
  });
  const [busy, setBusy] = useState(false);
  const [actionBusyId, setActionBusyId] = useState(null);

  const load = () => api.get("/admin/tenants").then((r) => setTenants(r.data.tenants));
  useEffect(() => { load(); }, []);
  useAutoRefresh(load, 60000);

  const create = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { data } = await api.post("/admin/tenants", form);
      toast.success(`Tenant created. Owner password: ${data.owner_password}`);
      setShow(false);
      setForm({ ...form, name: "", slug: "", owner_email: "", owner_name: "", owner_password: "" });
      load();
    } catch (ex) {
      toast.error(errMsg(ex));
    } finally {
      setBusy(false);
    }
  };

  const updateStatus = async (tid, status) => {
    setActionBusyId(tid);
    try {
      await api.patch(`/admin/tenants/${tid}`, { status });
      toast.success(`Tenant marked ${status}.`);
      load();
    } catch (ex) {
      toast.error(errMsg(ex));
    } finally {
      setActionBusyId(null);
    }
  };

  const removeTenant = async (tid, name) => {
    if (!window.confirm(`Delete tenant ${name}? This will mark it deleted.`)) return;
    setActionBusyId(tid);
    try {
      await api.delete(`/admin/tenants/${tid}`);
      toast.success("Tenant deleted.");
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
        title="Tenants"
        subtitle="All labels & distributors on the platform."
        action={
          <button onClick={() => setShow(true)} data-testid="new-tenant-btn"
            className="inline-flex items-center gap-2 bg-white text-black px-4 py-2 hover:bg-zinc-200 transition-colors font-medium text-sm">
            <Plus className="w-4 h-4" /> New Tenant
          </button>
        }
      />
      <div className="p-8">
        <div className="border border-zinc-900 bg-zinc-950">
          <table className="w-full text-sm" data-testid="tenants-table">
            <thead className="text-xs uppercase tracking-[0.15em] text-zinc-500 border-b border-zinc-900">
              <tr><Th>Name</Th><Th>Slug</Th><Th>Plan</Th><Th>Users</Th><Th>Releases</Th><Th>Status</Th><Th>Created</Th><Th>Actions</Th></tr>
            </thead>
            <tbody>
              {tenants.map((t) => (
                <tr key={t.id} className="border-b border-zinc-900 hover:bg-zinc-900/40 align-top">
                  <Td><span className="font-medium text-white">{t.name}</span></Td>
                  <Td><span className="font-mono text-zinc-400">{t.slug}</span></Td>
                  <Td><span className="font-mono text-zinc-400">{t.plan}</span></Td>
                  <Td>{t.users_count}</Td>
                  <Td>{t.releases_count}</Td>
                  <Td><span className={`px-2 py-0.5 text-[11px] ${tenantStatusClass(t.status)}`}>{t.status || "active"}</span></Td>
                  <Td className="text-zinc-500 text-xs">{t.created_at?.slice(0, 10)}</Td>
                  <Td>
                    <div className="flex flex-wrap gap-2">
                      <ActionBtn disabled={actionBusyId === t.id || t.status === "active"} onClick={() => updateStatus(t.id, "active")} label="Reactivate" />
                      <ActionBtn disabled={actionBusyId === t.id} onClick={() => updateStatus(t.id, "inactive")} label="Inactive" />
                      <ActionBtn disabled={actionBusyId === t.id} onClick={() => updateStatus(t.id, "suspended")} label="Suspend" />
                      {user?.role === "super_admin" && (
                        <ActionBtn disabled={actionBusyId === t.id} destructive onClick={() => removeTenant(t.id, t.name)} label="Delete" />
                      )}
                    </div>
                  </Td>
                </tr>
              ))}
              {tenants.length === 0 && <tr><td colSpan={7} className="text-center text-zinc-500 py-12">No tenants yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {show && (
        <Modal title="New Tenant" onClose={() => setShow(false)}>
          <form onSubmit={create} className="space-y-4">
            <Row><Field label="Name"><Input value={form.name} onChange={(v) => setForm({ ...form, name: v, slug: v.toLowerCase().replace(/[^a-z0-9]+/g, "-") })} data-testid="t-name" required /></Field>
            <Field label="Slug"><Input value={form.slug} onChange={(v) => setForm({ ...form, slug: v })} data-testid="t-slug" required /></Field></Row>
            <Field label="Plan">
              <select className="w-full bg-zinc-900 border border-zinc-800 text-white px-3 py-2.5 text-sm outline-none" data-testid="t-plan"
                value={form.plan} onChange={(e) => setForm({ ...form, plan: e.target.value })}>
                <option value="starter">Starter — $50/mo</option>
                <option value="standard">Standard — $100/mo</option>
                <option value="pro">Pro — $200/mo</option>
                <option value="enterprise">Enterprise — Custom</option>
              </select>
            </Field>
            <Row>
              <Field label="Owner Name"><Input value={form.owner_name} onChange={(v) => setForm({ ...form, owner_name: v })} data-testid="t-owner-name" required /></Field>
              <Field label="Owner Email"><Input type="email" value={form.owner_email} onChange={(v) => setForm({ ...form, owner_email: v })} data-testid="t-owner-email" required /></Field>
            </Row>
            <Field label="Owner Password (blank = auto-generate)"><Input value={form.owner_password} onChange={(v) => setForm({ ...form, owner_password: v })} data-testid="t-owner-password" /></Field>
            <button type="submit" disabled={busy} data-testid="t-submit"
              className="bg-white text-black px-6 py-2.5 hover:bg-zinc-200 transition-colors font-medium inline-flex items-center gap-2">
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              Create Tenant
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}

export function Modal({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-zinc-950 border border-zinc-800 max-w-lg w-full p-6 md:p-8" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-6">
          <h2 className="font-display text-xl tracking-tight">{title}</h2>
          <button onClick={onClose} className="text-zinc-500 hover:text-white" data-testid="modal-close"><X className="w-5 h-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}
export const Row = ({ children }) => <div className="grid md:grid-cols-2 gap-4">{children}</div>;
export const Field = ({ label, children, hint }) => (
  <label className="block">
    <span className="text-sm font-medium text-zinc-300 mb-1.5 block">{label}</span>
    {children}
    {hint && <span className="text-xs text-zinc-500 mt-1 block">{hint}</span>}
  </label>
);
export const Input = ({ value, onChange, type = "text", ...rest }) => (
  <input type={type} value={value || ""} onChange={(e) => onChange(e.target.value)}
    className="w-full bg-zinc-900 border border-zinc-800 rounded-none focus:ring-1 focus:ring-white focus:border-white text-white px-3 py-2.5 text-sm outline-none" {...rest} />
);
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
function tenantStatusClass(status) {
  switch (status) {
    case "active": return "bg-emerald-500/15 text-emerald-400";
    case "inactive": return "bg-amber-500/15 text-amber-300";
    case "suspended": return "bg-orange-500/15 text-orange-300";
    case "cancelled": return "bg-sky-500/15 text-sky-300";
    case "deleted": return "bg-red-500/15 text-red-300";
    default: return "bg-zinc-800 text-zinc-400";
  }
}
