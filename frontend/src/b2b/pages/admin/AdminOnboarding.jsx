import { useEffect, useState } from "react";
import { api, errMsg } from "@/b2b/lib/api";
import { PageHeader } from "@/b2b/components/Layout/DashboardLayout";
import { Modal, Row, Field, Input } from "@/b2b/pages/admin/AdminTenants";
import { Plus, Copy, X, Loader2, Send } from "lucide-react";
import { useAutoRefresh } from "@/b2b/hooks/useAutoRefresh";
import { toast } from "sonner";

export default function AdminOnboarding() {
  const [invites, setInvites] = useState([]);
  const [show, setShow] = useState(false);
  const [form, setForm] = useState({ label_name: "", contact_email: "", plan: "standard", notes: "" });
  const [busy, setBusy] = useState(false);

  const load = () => api.get("/admin/onboarding").then((r) => setInvites(r.data.invites));
  useEffect(() => { load(); }, []);
  useAutoRefresh(load, 60000);

  const create = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api.post("/admin/onboarding", form);
      const sent = !!r.data?.email_sent || !!r.data?.invite?.email_sent;
      toast.success(sent ? `Onboarding email sent to ${form.contact_email}.` : `Invite created for ${form.contact_email}, but email could not be sent.`);
      setShow(false);
      setForm({ label_name: "", contact_email: "", plan: "label_pro", notes: "" });
      load();
    } catch (ex) { toast.error(errMsg(ex)); }
    finally { setBusy(false); }
  };

  const cancel = async (token) => {
    if (!window.confirm("Cancel this invite?")) return;
    await api.delete(`/admin/onboarding/${token}`);
    load();
  };

  const inviteUrl = (token) => `${window.location.origin}/onboarding/${token}`;

  const copy = (token) => {
    navigator.clipboard.writeText(inviteUrl(token));
    toast.success("Invite link copied to clipboard");
  };

  return (
    <div>
      <PageHeader
        title="Client Onboarding"
        subtitle="Generate links to send to new label clients. They set up their tenant on click."
        action={
          <button onClick={() => setShow(true)} data-testid="new-invite-btn"
            className="inline-flex items-center gap-2 bg-white text-black px-4 py-2 hover:bg-zinc-200 transition-colors font-medium text-sm">
            <Send className="w-4 h-4" /> New Onboarding Link
          </button>
        }
      />
      <div className="p-8 space-y-4">
        {invites.length === 0 && (
          <div className="border border-zinc-900 bg-zinc-950 p-12 text-center text-zinc-500" data-testid="invites-empty">
            No invites yet. Click "New Onboarding Link" to invite your first label client.
          </div>
        )}
        {invites.map((inv) => (
          <div key={inv.token} className="border border-zinc-900 bg-zinc-950 p-6 flex flex-col md:flex-row md:items-center gap-4" data-testid={`invite-${inv.token.slice(0, 8)}`}>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-3 mb-2">
                <h3 className="font-display text-lg">{inv.label_name}</h3>
                <Status status={inv.status} />
                <DeliveryBadge sent={inv.email_sent} />
              </div>
              <div className="text-xs text-zinc-500 font-mono break-all">{inviteUrl(inv.token)}</div>
              <div className="text-xs text-zinc-500 mt-1">{inv.contact_email} · plan: <span className="text-zinc-300">{inv.plan}</span> · {inv.created_at?.slice(0, 10)}</div>
            </div>
            <div className="flex gap-2">
              <button onClick={() => copy(inv.token)} data-testid={`copy-${inv.token.slice(0, 8)}`}
                className="border border-zinc-800 text-zinc-300 px-3 py-2 text-xs hover:bg-zinc-900 transition-colors inline-flex items-center gap-2">
                <Copy className="w-3.5 h-3.5" /> Copy Link
              </button>
              {inv.status === "pending" && (
                <button onClick={() => cancel(inv.token)} data-testid={`cancel-${inv.token.slice(0, 8)}`}
                  className="border border-zinc-800 text-zinc-400 px-3 py-2 text-xs hover:bg-red-500/10 hover:text-red-400 transition-colors">
                  Cancel
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {show && (
        <Modal title="New Onboarding Invite" onClose={() => setShow(false)}>
          <form onSubmit={create} className="space-y-4">
            <Field label="Label Name"><Input value={form.label_name} onChange={(v) => setForm({ ...form, label_name: v })} data-testid="inv-label-name" required /></Field>
            <Field label="Contact Email"><Input type="email" value={form.contact_email} onChange={(v) => setForm({ ...form, contact_email: v })} data-testid="inv-email" required /></Field>
            <Field label="Plan">
              <select className="w-full bg-zinc-900 border border-zinc-800 text-white px-3 py-2.5 text-sm outline-none" data-testid="inv-plan"
                value={form.plan} onChange={(e) => setForm({ ...form, plan: e.target.value })}>
                <option value="starter">Starter — $50/mo</option>
                <option value="standard">Standard — $100/mo</option>
                <option value="pro">Pro — $200/mo</option>
                <option value="enterprise">Enterprise — Custom</option>
              </select>
            </Field>
            <Field label="Internal Notes"><Input value={form.notes} onChange={(v) => setForm({ ...form, notes: v })} data-testid="inv-notes" /></Field>
            <button type="submit" disabled={busy} data-testid="inv-submit"
              className="bg-white text-black px-6 py-2.5 hover:bg-zinc-200 transition-colors font-medium inline-flex items-center gap-2">
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              Create Invite
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}

function Status({ status }) {
  const map = {
    pending: "bg-amber-500/15 text-amber-400",
    accepted: "bg-emerald-500/15 text-emerald-400",
    cancelled: "bg-zinc-800 text-zinc-400",
  };
  return <span className={`px-2 py-0.5 text-[11px] ${map[status] || "bg-zinc-800 text-zinc-400"}`}>{status}</span>;
}

function DeliveryBadge({ sent }) {
  const isSent = sent === true;
  return <span className={`px-2 py-0.5 text-[11px] ${isSent ? "bg-emerald-500/15 text-emerald-400" : "bg-red-500/15 text-red-400"}`}>{isSent ? "email sent" : "email not sent"}</span>;
}
