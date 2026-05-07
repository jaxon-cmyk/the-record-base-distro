import { useEffect, useMemo, useState } from 'react';
import { Copy, Eye, EyeOff, KeyRound, Loader2, Plus, RefreshCcw, Save, Sparkles, Trash2 } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Checkbox } from '../../components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import { toast } from '../../components/ui/sonner';

const demoSections = [
  { key: 'overview', label: 'Overview' },
  { key: 'releases', label: 'Releases' },
  { key: 'analytics', label: 'Analytics' },
  { key: 'fans', label: 'Fans' },
  { key: 'links', label: 'Smart Links' },
  { key: 'team', label: 'Team' },
];

const initialForm = {
  name: '',
  email: '',
  password: '',
  notes: '',
  active: true,
  visible_sections: demoSections.map((section) => section.key),
};

function buildCredentialText(account) {
  if (!account) return '';
  return [
    'The Record Base demo credentials',
    `Login: ${account.login_url || 'https://therecordbase.com/login'}`,
    `Demo: ${account.demo_url || 'https://therecordbase.com/demo'}`,
    `Email: ${account.email}`,
    account.password ? `Password: ${account.password}` : '',
  ].filter(Boolean).join('\n');
}

function getApiErrorMessage(err, fallback) {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((item) => item?.msg || item?.message || JSON.stringify(item))
      .filter(Boolean)
      .join(' ');
  }
  if (detail && typeof detail === 'object') {
    return detail.msg || detail.message || JSON.stringify(detail);
  }
  return err?.message || fallback;
}

export default function AdminDemoAccounts() {
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dialogMode, setDialogMode] = useState('');
  const [selectedAccount, setSelectedAccount] = useState(null);
  const [form, setForm] = useState(initialForm);
  const [generatedCredentials, setGeneratedCredentials] = useState(null);
  const [showPassword, setShowPassword] = useState(false);

  const visibleCount = useMemo(
    () => accounts.filter((account) => account.active !== false).length,
    [accounts],
  );

  const loadAccounts = async () => {
    setLoading(true);
    try {
      const { data } = await adminAPI.getDemoAccounts();
      setAccounts(Array.isArray(data) ? data : []);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to load demo accounts.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAccounts();
  }, []);

  const updateForm = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const toggleSection = (sectionKey) => {
    setForm((current) => {
      const currentSections = current.visible_sections || [];
      const nextSections = currentSections.includes(sectionKey)
        ? currentSections.filter((key) => key !== sectionKey)
        : [...currentSections, sectionKey];
      return {
        ...current,
        visible_sections: nextSections.length ? nextSections : ['overview'],
      };
    });
  };

  const openCreate = () => {
    setSelectedAccount(null);
    setGeneratedCredentials(null);
    setForm(initialForm);
    setShowPassword(false);
    setDialogMode('create');
  };

  const openEdit = (account) => {
    setSelectedAccount(account);
    setGeneratedCredentials(null);
    setForm({
      name: account.name || '',
      email: account.email || '',
      password: '',
      notes: account.notes || '',
      active: account.active !== false,
      visible_sections: account.visible_sections?.length ? account.visible_sections : ['overview'],
    });
    setShowPassword(false);
    setDialogMode('edit');
  };

  const closeDialog = () => {
    setDialogMode('');
    setSelectedAccount(null);
  };

  const saveAccount = async () => {
    if (!form.name.trim() || !form.email.trim()) {
      toast.error('Name and email are required.');
      return;
    }

    setSaving(true);
    try {
      if (dialogMode === 'create') {
        const { data } = await adminAPI.createDemoAccount({
          name: form.name.trim(),
          email: form.email.trim(),
          password: form.password.trim() || undefined,
          notes: form.notes.trim() || undefined,
          active: form.active,
          visible_sections: form.visible_sections,
        });
        setGeneratedCredentials(data);
        toast.success('Demo account created.');
      } else if (selectedAccount) {
        const { data } = await adminAPI.updateDemoAccount(selectedAccount.id, {
          name: form.name.trim(),
          notes: form.notes.trim(),
          active: form.active,
          visible_sections: form.visible_sections,
        });
        setSelectedAccount(data);
        toast.success('Demo account updated.');
      }
      await loadAccounts();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not save demo account.'));
    } finally {
      setSaving(false);
    }
  };

  const resetPassword = async (account) => {
    setSaving(true);
    try {
      const { data } = await adminAPI.updateDemoAccount(account.id, { reset_password: true });
      setGeneratedCredentials(data);
      setSelectedAccount(data);
      setDialogMode('edit');
      toast.success('Password reset. Copy it now before closing.');
      await loadAccounts();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not reset password.'));
    } finally {
      setSaving(false);
    }
  };

  const deleteAccount = async (account) => {
    if (!window.confirm(`Delete demo account ${account.email}? This cannot be undone.`)) return;
    setSaving(true);
    try {
      await adminAPI.deleteDemoAccount(account.id);
      toast.success('Demo account deleted.');
      await loadAccounts();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not delete demo account.'));
    } finally {
      setSaving(false);
    }
  };

  const copyCredentials = async (account) => {
    try {
      await navigator.clipboard.writeText(buildCredentialText(account));
      toast.success('Credentials copied.');
    } catch {
      toast.error('Could not copy credentials.');
    }
  };

  return (
    <Layout>
      <div className="mb-8 overflow-hidden rounded-3xl border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(0,112,243,0.2),transparent_34%),linear-gradient(180deg,rgba(255,255,255,0.05),rgba(255,255,255,0.02))] p-8">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#66a8ff]/30 bg-[#0070f3]/15 px-4 py-2 text-xs font-semibold uppercase tracking-[0.22em] text-[#c7ddff]">
              <Sparkles className="h-4 w-4" />
              Demo access
            </div>
            <h1 className="font-unbounded text-3xl font-bold text-white">Demo Accounts</h1>
            <p className="mt-3 max-w-3xl text-sm leading-7 text-white/65">
              Create controlled demo logins for prospects. Each account can see only the demo tabs you enable.
            </p>
          </div>
          <Button onClick={openCreate} className="bg-white text-black hover:bg-white/90">
            <Plus className="mr-2 h-4 w-4" />
            Create Demo Account
          </Button>
        </div>
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-white/10 bg-surface p-5">
          <p className="text-xs uppercase tracking-[0.22em] text-gray-500">Total</p>
          <p className="mt-2 font-unbounded text-3xl text-white">{accounts.length}</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-surface p-5">
          <p className="text-xs uppercase tracking-[0.22em] text-gray-500">Active</p>
          <p className="mt-2 font-unbounded text-3xl text-emerald-300">{visibleCount}</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-surface p-5">
          <p className="text-xs uppercase tracking-[0.22em] text-gray-500">Login Path</p>
          <p className="mt-2 text-sm text-white">/login then /demo</p>
        </div>
      </div>

      <section className="rounded-3xl border border-white/10 bg-surface p-6">
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-[#66a8ff]" />
          </div>
        ) : accounts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/10 bg-surface-elevated p-8 text-center">
            <p className="font-unbounded text-xl text-white">No demo accounts yet</p>
            <p className="mt-2 text-sm text-gray-400">Create the first account and copy the generated credential.</p>
          </div>
        ) : (
          <div className="grid gap-4">
            {accounts.map((account) => (
              <div key={account.id} className="rounded-2xl border border-white/10 bg-surface-elevated p-5">
                <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-unbounded text-xl text-white">{account.name}</h2>
                      <span className={`rounded-full border px-3 py-1 text-xs ${account.active === false ? 'border-red-500/30 bg-red-500/10 text-red-200' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'}`}>
                        {account.active === false ? 'Disabled' : 'Active'}
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-gray-400">{account.email}</p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      {(account.visible_sections || []).map((section) => (
                        <span key={section} className="rounded-full border border-white/10 bg-black/20 px-3 py-1 text-xs text-gray-300">
                          {demoSections.find((item) => item.key === section)?.label || section}
                        </span>
                      ))}
                    </div>
                    {account.notes ? <p className="mt-4 max-w-3xl text-sm leading-6 text-gray-400">{account.notes}</p> : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" onClick={() => openEdit(account)} className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                      Edit
                    </Button>
                    <Button variant="outline" onClick={() => resetPassword(account)} disabled={saving} className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                      <RefreshCcw className="mr-2 h-4 w-4" />
                      Reset Password
                    </Button>
                    <Button variant="ghost" onClick={() => deleteAccount(account)} disabled={saving} className="text-red-300 hover:bg-red-500/10">
                      <Trash2 className="mr-2 h-4 w-4" />
                      Delete
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <Dialog open={Boolean(dialogMode)} onOpenChange={(open) => !open && closeDialog()}>
        <DialogContent className="max-w-3xl border-white/10 bg-surface text-white">
          <DialogHeader>
            <DialogTitle className="font-unbounded text-2xl">
              {dialogMode === 'create' ? 'Create demo account' : 'Edit demo account'}
            </DialogTitle>
            <DialogDescription className="text-gray-400">
              Choose credentials and the public demo sections this person can see.
            </DialogDescription>
          </DialogHeader>

          {generatedCredentials && (
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-semibold text-white">Copy this password now</p>
                  <p className="mt-1 font-mono text-sm text-emerald-100">{generatedCredentials.email} / {generatedCredentials.password}</p>
                </div>
                <Button onClick={() => copyCredentials(generatedCredentials)} className="bg-white text-black hover:bg-white/90">
                  <Copy className="mr-2 h-4 w-4" />
                  Copy Credentials
                </Button>
              </div>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label className="text-gray-300">Name</Label>
              <Input value={form.name} onChange={(event) => updateForm('name', event.target.value)} className="mt-1 border-white/10 bg-surface-elevated text-white" />
            </div>
            <div>
              <Label className="text-gray-300">Email</Label>
              <Input value={form.email} disabled={dialogMode === 'edit'} onChange={(event) => updateForm('email', event.target.value)} className="mt-1 border-white/10 bg-surface-elevated text-white disabled:opacity-60" />
            </div>
            {dialogMode === 'create' && (
              <div className="sm:col-span-2">
                <Label className="text-gray-300">Password</Label>
                <div className="mt-1 flex gap-2">
                  <Input
                    type={showPassword ? 'text' : 'password'}
                    value={form.password}
                    onChange={(event) => updateForm('password', event.target.value)}
                    placeholder="Leave blank to generate one"
                    className="border-white/10 bg-surface-elevated text-white"
                  />
                  <Button type="button" variant="outline" onClick={() => setShowPassword((current) => !current)} className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </Button>
                </div>
              </div>
            )}
            <div className="sm:col-span-2">
              <Label className="text-gray-300">Internal Notes</Label>
              <Textarea value={form.notes} onChange={(event) => updateForm('notes', event.target.value)} className="mt-1 min-h-24 border-white/10 bg-surface-elevated text-white" />
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-surface-elevated p-4">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-white">Visible demo sections</p>
                <p className="text-xs text-gray-500">At least Overview will stay enabled.</p>
              </div>
              <label className="flex items-center gap-2 text-sm text-gray-300">
                <Checkbox checked={form.active} onCheckedChange={(value) => updateForm('active', Boolean(value))} />
                Active
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {demoSections.map((section) => (
                <label key={section.key} className="flex items-center gap-3 rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-gray-200">
                  <Checkbox
                    checked={(form.visible_sections || []).includes(section.key)}
                    onCheckedChange={() => toggleSection(section.key)}
                  />
                  {section.label}
                </label>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:justify-between">
            {dialogMode === 'edit' && selectedAccount ? (
              <Button type="button" variant="outline" onClick={() => resetPassword(selectedAccount)} disabled={saving} className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                <KeyRound className="mr-2 h-4 w-4" />
                Reset Password
              </Button>
            ) : <span />}
            <Button onClick={saveAccount} disabled={saving} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
              {dialogMode === 'create' ? 'Create Account' : 'Save Changes'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Layout>
  );
}
