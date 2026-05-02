import { useEffect, useMemo, useState } from 'react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { getBackendBaseUrl } from '../../lib/backendUrl';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Textarea } from '../../components/ui/textarea';
import { Switch } from '../../components/ui/switch';
import {
  Users,
  UserRound,
  Mail,
  Phone,
  CalendarDays,
  Loader2,
  Search,
  Save,
  UploadCloud,
  Trash2,
  Building2,
} from 'lucide-react';

function buildManagedImageUrl(imageUrl) {
  const value = (imageUrl || '').trim();
  if (!value) return '';
  if (/^https?:\/\//i.test(value)) return value;
  if (value.startsWith('/')) return `${getBackendBaseUrl()}${value}`;
  return value;
}

function createEmptyManager() {
  return {
    id: null,
    name: '',
    title: '',
    email: '',
    phone: '',
    image_url: '',
    bio: '',
    calendar_url: '',
    active: true,
  };
}

function getDisplayPlan(user) {
  return (user?.active_paid_plan || user?.plan || 'artist').toString().trim().toLowerCase();
}

function isEligibleUser(user) {
  return Boolean(user?.account_manager_eligible);
}

export default function AdminAccountManagers() {
  const [managers, setManagers] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [assigningUserId, setAssigningUserId] = useState('');
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [form, setForm] = useState(createEmptyManager());

  const loadAll = async () => {
    setLoading(true);
    try {
      const [{ data: managersData }, { data: usersData }] = await Promise.all([
        adminAPI.getAccountManagers(),
        adminAPI.getUsers(),
      ]);
      setManagers(Array.isArray(managersData) ? managersData : []);
      setUsers(Array.isArray(usersData) ? usersData : []);
    } catch (err) {
      console.error('Failed to load account manager data:', err);
      setError(err.response?.data?.detail || 'Failed to load account managers.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const eligibleUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users
      .filter((user) => isEligibleUser(user))
      .filter((user) => {
        if (!q) return true;
        return [
          user.name,
          user.email,
          user.artist_name,
          user.label_name,
          user.account_manager?.name,
        ].some((value) => (value || '').toLowerCase().includes(q));
      })
      .sort((a, b) => {
        const labelA = (a.label_name || a.artist_name || a.name || '').toLowerCase();
        const labelB = (b.label_name || b.artist_name || b.name || '').toLowerCase();
        return labelA.localeCompare(labelB);
      });
  }, [search, users]);

  const activeManagers = useMemo(
    () => managers.filter((manager) => manager.active),
    [managers],
  );

  const resetForm = () => {
    setForm(createEmptyManager());
  };

  const openManager = (manager) => {
    setForm({
      id: manager.id,
      name: manager.name || '',
      title: manager.title || '',
      email: manager.email || '',
      phone: manager.phone || '',
      image_url: manager.image_url || '',
      bio: manager.bio || '',
      calendar_url: manager.calendar_url || '',
      active: manager.active !== false,
    });
  };

  const handleSaveManager = async () => {
    if (!form.name.trim()) {
      setError('Manager name is required.');
      return;
    }
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const payload = {
        name: form.name.trim(),
        title: form.title.trim() || undefined,
        email: form.email.trim() || undefined,
        phone: form.phone.trim() || undefined,
        image_url: form.image_url.trim() || undefined,
        bio: form.bio.trim() || undefined,
        calendar_url: form.calendar_url.trim() || undefined,
        active: !!form.active,
      };
      if (form.id) {
        await adminAPI.updateAccountManager(form.id, payload);
        setMessage('Account manager updated.');
      } else {
        await adminAPI.createAccountManager(payload);
        setMessage('Account manager created.');
      }
      await loadAll();
      resetForm();
    } catch (err) {
      console.error('Failed to save account manager:', err);
      setError(err.response?.data?.detail || 'Failed to save account manager.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteManager = async (managerId) => {
    if (!window.confirm('Delete this account manager? Any assignments will be cleared.')) return;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      await adminAPI.deleteAccountManager(managerId);
      setMessage('Account manager deleted.');
      await loadAll();
      if (form.id === managerId) {
        resetForm();
      }
    } catch (err) {
      console.error('Failed to delete account manager:', err);
      setError(err.response?.data?.detail || 'Failed to delete account manager.');
    } finally {
      setSaving(false);
    }
  };

  const handleImageUpload = async (file) => {
    if (!file) return;
    setSaving(true);
    setError('');
    try {
      const { data } = await adminAPI.uploadAccountManagerImage(file);
      setForm((current) => ({ ...current, image_url: data?.image_url || '' }));
    } catch (err) {
      console.error('Failed to upload account manager image:', err);
      setError(err.response?.data?.detail || 'Failed to upload image.');
    } finally {
      setSaving(false);
    }
  };

  const handleAssignManager = async (userId, managerId) => {
    setAssigningUserId(userId);
    setError('');
    setMessage('');
    try {
      await adminAPI.updateUser(userId, {
        account_manager_id: managerId || null,
      });
      setUsers((current) => current.map((user) => (
        user.id === userId
          ? {
              ...user,
              account_manager: managerId ? managers.find((manager) => manager.id === managerId) || null : null,
              account_manager_assignment_source: managerId ? 'direct' : null,
            }
          : user
      )));
      setMessage(managerId ? 'Account manager assigned.' : 'Account manager cleared.');
    } catch (err) {
      console.error('Failed to assign account manager:', err);
      setError(err.response?.data?.detail || 'Failed to assign account manager.');
    } finally {
      setAssigningUserId('');
    }
  };

  if (loading) {
    return (
      <Layout>
        <div className="flex min-h-[50vh] items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-[#0070f3]" />
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="space-y-8">
        <div className="rounded-3xl border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(0,112,243,0.18),transparent_32%),linear-gradient(180deg,rgba(255,255,255,0.05),rgba(255,255,255,0.02))] p-6 sm:p-8">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="text-sm font-medium uppercase tracking-[0.18em] text-[#66a8ff]">People Ops</p>
              <h1 className="mt-3 font-unbounded text-3xl text-white">Account Managers</h1>
              <p className="mt-3 max-w-3xl text-sm leading-6 text-gray-400">
                Create dedicated account manager profiles, then assign them to label, enterprise, and partner accounts so the contact card appears at the top of the portal automatically.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Card className="border-white/10 bg-white/[0.03]">
                <CardContent className="p-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Managers</p>
                  <p className="mt-2 text-2xl font-semibold text-white">{managers.length}</p>
                </CardContent>
              </Card>
              <Card className="border-white/10 bg-white/[0.03]">
                <CardContent className="p-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Active</p>
                  <p className="mt-2 text-2xl font-semibold text-white">{activeManagers.length}</p>
                </CardContent>
              </Card>
              <Card className="border-white/10 bg-white/[0.03]">
                <CardContent className="p-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Eligible Accounts</p>
                  <p className="mt-2 text-2xl font-semibold text-white">{eligibleUsers.length}</p>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}
        {message && (
          <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
            {message}
          </div>
        )}

        <div className="grid gap-8 xl:grid-cols-[1.1fr,1.4fr]">
          <div className="space-y-6">
            <Card className="border-white/10 bg-surface">
              <CardHeader>
                <CardTitle className="text-white">Manager Profile</CardTitle>
                <CardDescription>Create or update the profile users will see in their portal.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-start gap-4">
                  <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04]">
                    {form.image_url ? (
                      <img src={buildManagedImageUrl(form.image_url)} alt={form.name || 'Account manager'} className="h-full w-full object-cover" />
                    ) : (
                      <UserRound className="h-8 w-8 text-[#66a8ff]" />
                    )}
                  </div>
                  <div className="flex-1 space-y-3">
                    <Input
                      value={form.image_url}
                      onChange={(event) => setForm((current) => ({ ...current, image_url: event.target.value }))}
                      placeholder="/uploads/account-managers/..."
                      className="bg-surface-elevated border-white/10 text-white"
                    />
                    <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-gray-300">
                      <UploadCloud className="h-4 w-4" />
                      Upload photo
                      <input
                        type="file"
                        accept=".jpg,.jpeg,.png,.webp"
                        className="hidden"
                        onChange={(event) => handleImageUpload(event.target.files?.[0] || null)}
                      />
                    </label>
                  </div>
                </div>

                <Input value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} placeholder="Full name" className="bg-surface-elevated border-white/10 text-white" />
                <Input value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} placeholder="Title" className="bg-surface-elevated border-white/10 text-white" />
                <div className="grid gap-4 md:grid-cols-2">
                  <Input value={form.email} onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} placeholder="Dedicated email" className="bg-surface-elevated border-white/10 text-white" />
                  <Input value={form.phone} onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))} placeholder="Direct phone number" className="bg-surface-elevated border-white/10 text-white" />
                </div>
                <Input value={form.calendar_url} onChange={(event) => setForm((current) => ({ ...current, calendar_url: event.target.value }))} placeholder="Booking link (optional)" className="bg-surface-elevated border-white/10 text-white" />
                <Textarea value={form.bio} onChange={(event) => setForm((current) => ({ ...current, bio: event.target.value }))} placeholder="Short intro or support note" className="min-h-[110px] bg-surface-elevated border-white/10 text-white" />

                <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3">
                  <div>
                    <p className="text-sm font-medium text-white">Active profile</p>
                    <p className="text-xs text-gray-500">Inactive managers stay saved but won&apos;t be shown to users.</p>
                  </div>
                  <Switch checked={!!form.active} onCheckedChange={(checked) => setForm((current) => ({ ...current, active: checked }))} />
                </div>

                <div className="flex flex-wrap gap-3">
                  <Button onClick={handleSaveManager} disabled={saving} className="bg-[#0070f3] hover:bg-[#328bf6] text-white">
                    {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                    {form.id ? 'Save Manager' : 'Create Manager'}
                  </Button>
                  <Button type="button" variant="outline" onClick={resetForm} className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
                    New Profile
                  </Button>
                  {form.id && (
                    <Button type="button" variant="outline" onClick={() => handleDeleteManager(form.id)} className="border-red-500/20 bg-red-500/10 text-red-200 hover:bg-red-500/15">
                      <Trash2 className="mr-2 h-4 w-4" />
                      Delete
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card className="border-white/10 bg-surface">
              <CardHeader>
                <CardTitle className="text-white">Saved Profiles</CardTitle>
                <CardDescription>Click a manager to edit their profile or review contact details.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {managers.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-white/10 px-4 py-8 text-center text-sm text-gray-400">
                    No account managers yet.
                  </div>
                ) : managers.map((manager) => (
                  <button
                    key={manager.id}
                    type="button"
                    onClick={() => openManager(manager)}
                    className="flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-left transition hover:bg-white/[0.05]"
                  >
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-white/[0.04]">
                      {manager.image_url ? (
                        <img src={buildManagedImageUrl(manager.image_url)} alt={manager.name} className="h-full w-full object-cover" />
                      ) : (
                        <UserRound className="h-5 w-5 text-[#66a8ff]" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-white">{manager.name}</p>
                      <p className="truncate text-sm text-gray-400">{manager.title || 'No title yet'}</p>
                    </div>
                    <div className="text-right text-xs text-gray-500">
                      <p>{manager.active ? 'Active' : 'Inactive'}</p>
                    </div>
                  </button>
                ))}
              </CardContent>
            </Card>
          </div>

          <Card className="border-white/10 bg-surface">
            <CardHeader>
              <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                <div>
                  <CardTitle className="text-white">Assign Accounts</CardTitle>
                  <CardDescription>Attach a dedicated account manager to label, enterprise, and partner accounts.</CardDescription>
                </div>
                <div className="relative w-full max-w-md">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
                  <Input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search name, email, label, artist..."
                    className="pl-10 bg-surface-elevated border-white/10 text-white"
                  />
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {eligibleUsers.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/10 px-4 py-10 text-center text-sm text-gray-400">
                  No eligible accounts matched your search.
                </div>
              ) : eligibleUsers.map((user) => {
                const currentManagerId = user.account_manager_assignment_source === 'direct'
                  ? (user.account_manager?.id || '')
                  : '';
                return (
                  <div key={user.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                    <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-medium text-white">{user.label_name || user.artist_name || user.name || user.email}</p>
                          <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[11px] uppercase tracking-[0.16em] text-gray-400">
                            {getDisplayPlan(user)}
                          </span>
                          {user.team_id && (
                            <span className="rounded-full border border-[#66a8ff]/20 bg-[#0070f3]/10 px-2 py-0.5 text-[11px] text-[#9fc8ff]">
                              Team Account
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-sm text-gray-400">{user.email}</p>
                        <div className="mt-3 flex flex-wrap gap-4 text-xs text-gray-500">
                          <span className="inline-flex items-center gap-2"><Users className="h-3.5 w-3.5" /> {user.name || 'Unnamed user'}</span>
                          {user.label_name && <span className="inline-flex items-center gap-2"><Building2 className="h-3.5 w-3.5" /> {user.label_name}</span>}
                          {user.account_manager?.name && (
                            <span className="inline-flex items-center gap-2">
                              <UserRound className="h-3.5 w-3.5" />
                              {user.account_manager.name}
                              {user.account_manager_assignment_source === 'team' ? ' (team)' : ''}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex w-full max-w-sm items-center gap-3">
                        <select
                          value={currentManagerId}
                          onChange={(event) => handleAssignManager(user.id, event.target.value)}
                          disabled={assigningUserId === user.id}
                          className="h-11 w-full rounded-xl border border-white/10 bg-surface-elevated px-3 text-sm text-white outline-none"
                        >
                          <option value="">No direct manager</option>
                          {activeManagers.map((manager) => (
                            <option key={manager.id} value={manager.id}>
                              {manager.name}
                            </option>
                          ))}
                        </select>
                        {assigningUserId === user.id && <Loader2 className="h-4 w-4 animate-spin text-[#66a8ff]" />}
                      </div>
                    </div>
                    {user.account_manager_assignment_source === 'team' && user.account_manager?.name && (
                      <p className="mt-3 text-xs text-[#9fc8ff]">
                        This account is inheriting the manager from the team assignment.
                      </p>
                    )}
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </div>
      </div>
    </Layout>
  );
}
