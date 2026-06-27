import { useEffect, useState } from "react";
import { api, errMsg } from "@/b2b/lib/api";
import { PageHeader } from "@/b2b/components/Layout/DashboardLayout";
import { Modal, Field, Input } from "@/b2b/pages/admin/AdminTenants";
import { Plus, Copy, Loader2, UserPlus } from "lucide-react";
import { useAutoRefresh } from "@/b2b/hooks/useAutoRefresh";
import { toast } from "sonner";

export default function TenantArtists() {
  const [artists, setArtists] = useState([]);
  const [invites, setInvites] = useState([]);
  const [show, setShow] = useState(false);
  const [form, setForm] = useState({ artist_email: "", artist_name: "", stage_name: "" });
  const [busy, setBusy] = useState(false);

  const load = () => {
    api.get("/tenant/artists").then((r) => setArtists(r.data.artists));
    api.get("/tenant/artist-invites").then((r) => setInvites(r.data.invites));
  };
  useEffect(() => { load(); }, []);
  useAutoRefresh(load, 60000);

  const create = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api.post("/tenant/artist-invites", form);
      const sent = !!r.data?.email_sent || !!r.data?.invite?.email_sent;
      toast.success(sent ? `Artist invite email sent to ${form.artist_email}.` : `Artist invite created for ${form.artist_email}, but email could not be sent.`);
      setShow(false);
      setForm({ artist_email: "", artist_name: "", stage_name: "" });
      load();
    } catch (ex) { toast.error(errMsg(ex)); }
    finally { setBusy(false); }
  };

  const getB2BOrigin = () => {
    if (window.location.hostname === "b2b.therecordbase.com") return window.location.origin;
    return "https://b2b.therecordbase.com";
  };

  const copy = (token) => {
    navigator.clipboard.writeText(`${getB2BOrigin()}/invite/${token}`);
    toast.success("Artist signup link copied");
  };

  return (
    <div>
      <PageHeader
        title="Artists"
        subtitle="Your roster and pending invitations."
        action={
          <button onClick={() => setShow(true)} data-testid="invite-artist-btn"
            className="inline-flex items-center gap-2 bg-white text-black px-4 py-2 hover:bg-zinc-200 transition-colors font-medium text-sm">
            <UserPlus className="w-4 h-4" /> Invite Artist
          </button>
        }
      />
      <div className="p-8 space-y-8">
        <Section title="Active Artists" count={artists.length}>
          <table className="w-full text-sm" data-testid="artists-table">
            <thead className="text-xs uppercase tracking-[0.15em] text-zinc-500 border-b border-zinc-900">
              <tr><Th>Stage Name</Th><Th>Legal Name</Th><Th>Email</Th><Th>Joined</Th></tr>
            </thead>
            <tbody>
              {artists.map((a) => (
                <tr key={a.id} className="border-b border-zinc-900 hover:bg-zinc-900/40">
                  <Td><span className="font-medium text-white">{a.name}</span></Td>
                  <Td className="text-zinc-400">{a.legal_name}</Td>
                  <Td className="text-zinc-400 font-mono text-xs">{a.email}</Td>
                  <Td className="text-xs text-zinc-500">{a.created_at?.slice(0, 10)}</Td>
                </tr>
              ))}
              {artists.length === 0 && <tr><td colSpan={4} className="text-center text-zinc-500 py-12">No artists yet.</td></tr>}
            </tbody>
          </table>
        </Section>

        <Section title="Pending Invitations" count={invites.filter((i) => !i.consumed).length}>
          <table className="w-full text-sm" data-testid="invites-table">
            <thead className="text-xs uppercase tracking-[0.15em] text-zinc-500 border-b border-zinc-900">
              <tr><Th>Stage / Name</Th><Th>Email</Th><Th>Status</Th><Th>Link</Th></tr>
            </thead>
            <tbody>
              {invites.map((i) => (
                <tr key={i.token} className="border-b border-zinc-900 hover:bg-zinc-900/40">
                  <Td><span className="font-medium text-white">{i.stage_name || i.artist_name}</span></Td>
                  <Td className="font-mono text-xs">{i.artist_email}</Td>
                  <Td className="space-x-2"><span className={`px-2 py-0.5 text-[11px] ${i.consumed ? "bg-emerald-500/15 text-emerald-400" : "bg-amber-500/15 text-amber-400"}`}>{i.consumed ? "accepted" : "pending"}</span><span className={`px-2 py-0.5 text-[11px] ${i.email_sent ? "bg-emerald-500/15 text-emerald-400" : "bg-red-500/15 text-red-400"}`}>{i.email_sent ? "email sent" : "email not sent"}</span></Td>
                  <Td>
                    {!i.consumed && (
                      <button onClick={() => copy(i.token)} data-testid={`copy-invite-${i.token.slice(0, 8)}`}
                        className="inline-flex items-center gap-1 text-xs text-zinc-300 hover:text-white">
                        <Copy className="w-3.5 h-3.5" /> Copy
                      </button>
                    )}
                  </Td>
                </tr>
              ))}
              {invites.length === 0 && <tr><td colSpan={4} className="text-center text-zinc-500 py-8 text-sm">No invitations sent.</td></tr>}
            </tbody>
          </table>
        </Section>
      </div>

      {show && (
        <Modal title="Invite Artist" onClose={() => setShow(false)}>
          <form onSubmit={create} className="space-y-4">
            <Field label="Artist Email"><Input type="email" value={form.artist_email} onChange={(v) => setForm({ ...form, artist_email: v })} data-testid="ai-email-inv" required /></Field>
            <Field label="Legal / Contact Name"><Input value={form.artist_name} onChange={(v) => setForm({ ...form, artist_name: v })} data-testid="ai-name-inv" required /></Field>
            <Field label="Stage Name (optional)"><Input value={form.stage_name} onChange={(v) => setForm({ ...form, stage_name: v })} data-testid="ai-stage-inv" /></Field>
            <button type="submit" disabled={busy} data-testid="ai-submit-inv"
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

function Section({ title, count, children }) {
  return (
    <div className="border border-zinc-900 bg-zinc-950">
      <div className="px-6 py-4 border-b border-zinc-900 flex items-center justify-between">
        <h2 className="font-display text-lg">{title}</h2>
        <span className="text-xs text-zinc-500 font-mono">{count} total</span>
      </div>
      {children}
    </div>
  );
}
const Th = ({ children }) => <th className="text-left px-6 py-3 font-medium">{children}</th>;
const Td = ({ children, className = "" }) => <td className={`px-6 py-3 ${className}`}>{children}</td>;
