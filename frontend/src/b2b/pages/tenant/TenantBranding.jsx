import { useState, useEffect, useRef } from "react";
import { api, errMsg, BACKEND_URL } from "@/b2b/lib/api";
import { useAuth } from "@/b2b/contexts/AuthContext";
import { PageHeader } from "@/b2b/components/Layout/DashboardLayout";
import { Field, Input } from "@/b2b/pages/admin/AdminTenants";
import { Loader2, Save, Upload, X, Image as ImageIcon } from "lucide-react";
import { toast } from "sonner";

export default function TenantBranding() {
  const { tenant, refresh } = useAuth();
  const [form, setForm] = useState({ accent_color: "#FAFAFA", logo_url: "", primary_domain: "" });
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef(null);

  useEffect(() => {
    if (tenant?.branding) setForm({
      accent_color: tenant.branding.accent_color || "#FAFAFA",
      logo_url: tenant.branding.logo_url || "",
      primary_domain: tenant.branding.primary_domain || "",
    });
  }, [tenant]);

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.patch("/tenant/branding", {
        accent_color: form.accent_color,
        logo_url: form.logo_url || null,
        primary_domain: form.primary_domain || null,
      });
      await refresh();
      toast.success("Branding updated.");
    } catch (ex) { toast.error(errMsg(ex)); }
    finally { setBusy(false); }
  };

  const upload = async (file) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { toast.error("Logo must be < 5MB"); return; }
    setUploading(true);
    try {
      const fd = new FormData(); fd.append("file", file); fd.append("kind", "logo");
      const { data } = await api.post("/upload", fd, { headers: { "Content-Type": "multipart/form-data" } });
      // build signed URL using existing /api/files endpoint (logged-in users can fetch tenant scoped files)
      const url = `${BACKEND_URL}/api/b2b/files/${data.file.id}?v=${Date.now()}`;
      setForm((f) => ({ ...f, logo_url: url }));
      toast.success("Logo uploaded. Click Save to apply.");
    } catch (e) { toast.error(errMsg(e)); }
    finally { setUploading(false); }
  };

  const clearLogo = () => setForm((f) => ({ ...f, logo_url: "" }));

  return (
    <div>
      <PageHeader title="Branding" subtitle="Customize how your tenant appears to artists & staff." />
      <div className="p-8 max-w-2xl">
        <form onSubmit={save} className="space-y-6">
          <Field label="Accent Color" hint="Used for sidebar accents, primary buttons, and highlights.">
            <div className="flex items-center gap-3">
              <input type="color" value={form.accent_color} onChange={(e) => setForm({ ...form, accent_color: e.target.value })} data-testid="branding-color"
                className="w-14 h-11 bg-transparent border border-zinc-800" />
              <Input value={form.accent_color} onChange={(v) => setForm({ ...form, accent_color: v })} />
            </div>
          </Field>

          {/* LOGO: upload OR paste URL */}
          <div>
            <span className="text-sm font-medium text-zinc-300 mb-1.5 block">Logo</span>
            <div className="grid md:grid-cols-[160px_1fr] gap-4">
              {/* Preview */}
              <div className="aspect-square border border-zinc-800 bg-zinc-950 flex items-center justify-center relative overflow-hidden">
                {form.logo_url ? (
                  <>
                    <img src={form.logo_url} alt="logo" className="w-full h-full object-contain p-3" data-testid="logo-preview" />
                    <button type="button" onClick={clearLogo} data-testid="logo-clear"
                      className="absolute top-1 right-1 bg-black/70 text-white p-1 hover:bg-black">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </>
                ) : (
                  <div className="text-zinc-600 text-center px-3">
                    <ImageIcon className="w-8 h-8 mx-auto mb-1" />
                    <div className="text-[10px] uppercase tracking-[0.15em]">No logo</div>
                  </div>
                )}
              </div>

              {/* Controls */}
              <div className="space-y-3">
                <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} data-testid="logo-upload-btn"
                  className="w-full inline-flex items-center justify-center gap-2 border border-zinc-700 text-white px-4 py-2.5 hover:bg-zinc-900 disabled:opacity-60">
                  {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                  {uploading ? "Uploading…" : "Upload Image"}
                </button>
                <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files?.[0])} data-testid="logo-file-input" />
                <div className="text-xs text-zinc-500 text-center">or</div>
                <Input value={form.logo_url} onChange={(v) => setForm({ ...form, logo_url: v })} data-testid="branding-logo" placeholder="Paste a logo URL" />
              </div>
            </div>
            <span className="text-xs text-zinc-500 mt-2 block">Square PNG/SVG recommended. Shown on the dashboard sidebar.</span>
          </div>

          <Field label="Primary Domain" hint="Your label's main web domain.">
            <Input value={form.primary_domain} onChange={(v) => setForm({ ...form, primary_domain: v })} data-testid="branding-domain" placeholder="label.com" />
          </Field>

          <button type="submit" disabled={busy} data-testid="branding-save"
            className="bg-white text-black px-6 py-3 hover:bg-zinc-200 transition-colors font-medium inline-flex items-center gap-2">
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Save Changes
          </button>
        </form>

        <div className="mt-12 border border-zinc-900 p-6 bg-zinc-950">
          <div className="text-xs uppercase tracking-[0.2em] text-zinc-500 mb-4">Sidebar Preview</div>
          <div className="flex items-center gap-3 bg-[#0A0A0A] border border-zinc-900 p-4">
            {form.logo_url ? (
              <img src={form.logo_url} alt="logo" className="w-7 h-7 object-contain" />
            ) : (
              <div className="w-5 h-5 rounded-full" style={{ background: form.accent_color }} />
            )}
            <div className="font-display font-medium">{tenant?.name}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
