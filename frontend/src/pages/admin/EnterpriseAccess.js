import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { buildPublicSiteUrl } from '../../lib/backendUrl';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Textarea } from '../../components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { Building2, Crown, ExternalLink, Globe2, Image, Loader2, Pencil, Plus, RefreshCw, Save, Search, ShieldCheck, ToggleLeft, ToggleRight, Trash2 } from 'lucide-react';
import { getEffectivePlan, hasEnterprisePortalAccess, isLabelTeamMember } from '../../lib/entitlements';

const INTERNAL_ROLES = new Set(['owner', 'admin', 'qc_officer', 'support_agent']);

function normalizeSeatDraft(value) {
  if (value === '' || value === null || value === undefined) return '';
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? String(parsed) : '';
}

function fallbackDistributorName(user) {
  return user?.enterprise_access_site?.label_name || user?.label_name || user?.artist_name || user?.name || '';
}

function fallbackSlug(user) {
  return user?.enterprise_access_site?.slug || '';
}

function makeStaffDraft(entry = {}, index = 0) {
  return {
    name: entry.name || '',
    title: entry.title || '',
    image_url: entry.image_url || '',
    description: entry.description || '',
    order_index: Number.isFinite(Number(entry.order_index)) ? Number(entry.order_index) : index,
  };
}

function makeArtistDraft(entry = {}, index = 0) {
  return {
    name: entry.name || '',
    headline: entry.headline || '',
    image_url: entry.image_url || '',
    public_slug: entry.public_slug || '',
    order_index: Number.isFinite(Number(entry.order_index)) ? Number(entry.order_index) : index,
  };
}

function cleanStaffEntries(entries = []) {
  return entries
    .map((entry, index) => makeStaffDraft(entry, index))
    .filter((entry) => entry.name.trim() || entry.title.trim() || entry.image_url.trim() || entry.description.trim())
    .map((entry, index) => ({
      name: entry.name.trim() || 'Team member',
      title: entry.title.trim() || 'Team',
      image_url: entry.image_url.trim() || null,
      description: entry.description.trim() || null,
      order_index: index,
    }));
}

function cleanArtistEntries(entries = []) {
  return entries
    .map((entry, index) => makeArtistDraft(entry, index))
    .filter((entry) => entry.name.trim() || entry.headline.trim() || entry.image_url.trim() || entry.public_slug.trim())
    .map((entry, index) => ({
      name: entry.name.trim() || 'Artist',
      headline: entry.headline.trim() || null,
      image_url: entry.image_url.trim() || null,
      public_slug: entry.public_slug.trim() || null,
      order_index: index,
    }));
}

function makeDraft(user) {
  const site = user?.enterprise_access_site || {};
  const distributorName = fallbackDistributorName(user);
  const inheritedTeamAccess = Boolean(user?.team_id || ['label_owner', 'label_manager'].includes(user?.role));
  return {
    distributorName,
    slug: fallbackSlug(user),
    customDomain: site.custom_portal_domain || '',
    seatLimit: normalizeSeatDraft(user?.team_seat_limit ?? user?.seat_limit ?? user?.max_team_seats ?? ''),
    logoUrl: site.logo_url || '',
    heroImageUrl: site.hero_image_url || '',
    headline: site.headline || (distributorName ? `${distributorName} enterprise access` : ''),
    about: site.about || 'Sign in to access this enterprise workspace on The Record Base.',
    websiteUrl: site.website_url || '',
    instagramUrl: site.instagram_url || '',
    tiktokUrl: site.tiktok_url || '',
    youtubeUrl: site.youtube_url || '',
    contactEmail: site.contact_email || user?.email || '',
    staff: Array.isArray(site.staff) ? site.staff.map(makeStaffDraft) : [],
    artists: Array.isArray(site.artists) ? site.artists.map(makeArtistDraft) : [],
    whiteLabelSignupsEnabled: site.white_label_signups_enabled !== false,
    teamAccess: Boolean(user?.team_access_enabled || inheritedTeamAccess),
  };
}

function planBadge(plan, role) {
  if (INTERNAL_ROLES.has(role)) {
    return <span className="rounded-full bg-amber-500/20 px-2.5 py-1 text-xs font-medium text-amber-300">Internal</span>;
  }
  const normalized = (plan || '').toLowerCase();
  if (normalized === 'enterprise') {
    return <span className="rounded-full bg-amber-500/20 px-2.5 py-1 text-xs font-medium text-amber-300">Enterprise Plan</span>;
  }
  if (normalized === 'label') {
    return <span className="rounded-full bg-[#0070f3]/20 px-2.5 py-1 text-xs font-medium text-[#66a8ff]">Label</span>;
  }
  if (normalized === 'manager') {
    return <span className="rounded-full bg-cyan-500/20 px-2.5 py-1 text-xs font-medium text-cyan-300">Artist+</span>;
  }
  if (normalized === 'partner') {
    return <span className="rounded-full bg-purple-500/20 px-2.5 py-1 text-xs font-medium text-purple-300">Partner</span>;
  }
  return <span className="rounded-full bg-white/10 px-2.5 py-1 text-xs font-medium text-gray-300">Artist</span>;
}

function accessState(user) {
  const plan = getEffectivePlan(user);
  const explicit = Boolean(user?.enterprise_portal_enabled || user?.enterprise_access_enabled || user?.enterprise_partner);
  const portalAccess = hasEnterprisePortalAccess(user);
  const labelTeamMember = isLabelTeamMember(user);
  const teamAccess = Boolean(user?.team_access_enabled || user?.team_id || ['label_owner', 'label_manager'].includes(user?.role));
  const inherited = portalAccess && (plan === 'enterprise' || labelTeamMember);
  return {
    plan,
    explicit,
    portalAccess,
    teamAccess,
    inherited,
    locked: INTERNAL_ROLES.has(user?.role) || plan === 'enterprise' || labelTeamMember,
  };
}

export default function AdminEnterpriseAccess() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingUserId, setSavingUserId] = useState(null);
  const [savingProfileUserId, setSavingProfileUserId] = useState(null);
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [profileDrafts, setProfileDrafts] = useState({});
  const [editingUserId, setEditingUserId] = useState(null);
  const [uploadingImageKey, setUploadingImageKey] = useState('');

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await adminAPI.getUsers();
      const nextUsers = Array.isArray(data) ? data : [];
      setUsers(nextUsers);
      setProfileDrafts(Object.fromEntries(nextUsers.map((user) => [user.id, makeDraft(user)])));
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load enterprise access users.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const updateDraft = (userId, field, value) => {
    setProfileDrafts((current) => ({
      ...current,
      [userId]: {
        ...(current[userId] || {}),
        [field]: value,
      },
    }));
  };

  const updateListItem = (userId, listName, index, field, value) => {
    setProfileDrafts((current) => {
      const currentDraft = current[userId] || {};
      const nextList = [...(currentDraft[listName] || [])];
      nextList[index] = {
        ...(nextList[index] || {}),
        [field]: value,
      };
      return {
        ...current,
        [userId]: {
          ...currentDraft,
          [listName]: nextList,
        },
      };
    });
  };

  const addListItem = (userId, listName, factory) => {
    setProfileDrafts((current) => {
      const currentDraft = current[userId] || {};
      const nextList = [...(currentDraft[listName] || []), factory({}, currentDraft[listName]?.length || 0)];
      return {
        ...current,
        [userId]: {
          ...currentDraft,
          [listName]: nextList,
        },
      };
    });
  };

  const removeListItem = (userId, listName, index) => {
    setProfileDrafts((current) => {
      const currentDraft = current[userId] || {};
      return {
        ...current,
        [userId]: {
          ...currentDraft,
          [listName]: (currentDraft[listName] || []).filter((_, itemIndex) => itemIndex !== index),
        },
      };
    });
  };

  const saveProfile = async (user, options = {}) => {
    if (!user) return;
    const draft = profileDrafts[user.id] || makeDraft(user);
    const state = accessState(user);
    const nextEnabled = options.nextEnabled ?? state.explicit;
    const seatLimit = draft.seatLimit === '' ? null : Number.parseInt(draft.seatLimit, 10);

    if (!draft.distributorName.trim()) {
      setError('Distributor name is required.');
      return false;
    }

    setSavingProfileUserId(user.id);
    setMessage('');
    setError('');
    try {
      await adminAPI.updateEnterpriseAccessProfile(user.id, {
        enterprise_portal_enabled: nextEnabled,
        enterprise_access_enabled: nextEnabled,
        enterprise_partner: nextEnabled,
        team_access_enabled: Boolean(draft.teamAccess),
        team_seat_limit: seatLimit,
        distributor_name: draft.distributorName.trim(),
        slug: draft.slug.trim() || undefined,
        custom_portal_domain: draft.customDomain.trim() || null,
        active: true,
        logo_url: draft.logoUrl.trim() || null,
        hero_image_url: draft.heroImageUrl.trim() || null,
        headline: draft.headline.trim() || undefined,
        about: draft.about.trim() || undefined,
        website_url: draft.websiteUrl.trim() || null,
        instagram_url: draft.instagramUrl.trim() || null,
        tiktok_url: draft.tiktokUrl.trim() || null,
        youtube_url: draft.youtubeUrl.trim() || null,
        contact_email: draft.contactEmail.trim() || undefined,
        staff: cleanStaffEntries(draft.staff),
        artists: cleanArtistEntries(draft.artists),
        white_label_signups_enabled: draft.whiteLabelSignupsEnabled !== false,
      });
      setMessage(`${draft.distributorName.trim()} enterprise access profile saved.`);
      await loadUsers();
      return true;
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to save enterprise access profile.');
      return false;
    } finally {
      setSavingProfileUserId(null);
    }
  };

  const uploadBrandImage = async (userId, field, file) => {
    if (!file) return;
    const imageKey = `${userId}:${field}`;
    setUploadingImageKey(imageKey);
    setError('');
    try {
      const { data } = await adminAPI.uploadEnterpriseAccessImage(file);
      const imageUrl = data?.image_url || '';
      if (!imageUrl) throw new Error('Image upload did not return a URL.');
      updateDraft(userId, field, imageUrl);
    } catch (err) {
      setError(err.response?.data?.detail || err.message || 'Failed to upload image.');
    } finally {
      setUploadingImageKey('');
    }
  };

  const updateAccess = async (user, nextEnabled) => {
    if (!user) return;
    setSavingUserId(user.id);
    try {
      const saved = await saveProfile(user, { nextEnabled });
      if (saved) {
        setMessage(`${fallbackDistributorName(user) || user.email} ${nextEnabled ? 'granted' : 'revoked'} enterprise portal access.`);
      }
    } finally {
      setSavingUserId(null);
    }
  };

  const filteredUsers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return users.filter((user) => {
      const site = user.enterprise_access_site || {};
      const haystack = [
        user.name,
        user.email,
        user.role,
        user.label_name,
        user.artist_name,
        user.plan,
        site.label_name,
        site.slug,
        site.custom_portal_domain,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return !query || haystack.includes(query);
    });
  }, [users, search]);

  const metrics = useMemo(() => {
    const labelScopedAccess = users.filter((user) => (
      hasEnterprisePortalAccess(user)
      && isLabelTeamMember(user)
    )).length;
    return {
      total: users.length,
      enterprisePlan: users.filter((user) => getEffectivePlan(user) === 'enterprise').length,
      explicit: users.filter((user) => Boolean(user?.enterprise_portal_enabled || user?.enterprise_access_enabled || user?.enterprise_partner)).length,
      branded: users.filter((user) => Boolean(user?.enterprise_access_site?.slug)).length,
      labelScoped: labelScopedAccess,
    };
  }, [users]);

  const editingUser = useMemo(() => (
    users.find((user) => user.id === editingUserId) || null
  ), [editingUserId, users]);
  const editingDraft = editingUser ? (profileDrafts[editingUser.id] || makeDraft(editingUser)) : null;

  return (
    <Layout>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="mb-2 text-xs uppercase tracking-[0.25em] text-amber-300">Enterprise</p>
            <h1 className="font-unbounded text-3xl font-bold text-white">Enterprise Access Portals</h1>
            <p className="mt-2 max-w-4xl text-gray-400">
              See who has portal access, grant enterprise and team portals, and assign each distributor a branded entry path or custom portal domain.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button onClick={loadUsers} variant="outline" className="border-white/10 bg-surface text-white hover:bg-white/5">
              <RefreshCw className="mr-2 h-4 w-4" />
              Refresh
            </Button>
            <Button asChild className="bg-amber-400 text-black hover:bg-amber-300">
              <Link to="/admin/billing">
                <Crown className="mr-2 h-4 w-4" />
                Billing
              </Link>
            </Button>
          </div>
        </div>

        {error && <div className="mb-6 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">{error}</div>}
        {message && <div className="mb-6 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">{message}</div>}

        <div className="mb-6 grid gap-4 md:grid-cols-4">
          {[
            { label: 'Total Users', value: metrics.total, icon: Building2, tone: 'text-white' },
            { label: 'Enterprise Plan', value: metrics.enterprisePlan, icon: Crown, tone: 'text-amber-300' },
            { label: 'Explicit Access', value: metrics.explicit, icon: ToggleRight, tone: 'text-emerald-300' },
            { label: 'Branded URLs', value: metrics.branded, icon: Globe2, tone: 'text-[#66a8ff]' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <motion.div key={item.label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="rounded-xl border border-white/10 bg-surface p-5">
                <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg bg-white/5">
                  <Icon className={`h-5 w-5 ${item.tone}`} />
                </div>
                <p className="text-xs uppercase tracking-[0.2em] text-gray-500">{item.label}</p>
                <p className="mt-2 font-unbounded text-2xl text-white">{item.value}</p>
              </motion.div>
            );
          })}
        </div>

        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by name, email, distributor, slug, role, or plan..."
              className="border-white/10 bg-surface pl-10 text-white"
            />
          </div>
          <div className="text-sm text-gray-400">{filteredUsers.length} matching accounts</div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-amber-300" />
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-white/10">
            <table className="w-full min-w-[1100px]">
              <thead>
                <tr className="border-b border-white/10 bg-surface-elevated">
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-[0.2em] text-gray-400">Account</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-[0.2em] text-gray-400">Portal Access</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-[0.2em] text-gray-400">URL</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-[0.2em] text-gray-400">Seats</th>
                  <th className="px-4 py-3 text-right text-xs font-medium uppercase tracking-[0.2em] text-gray-400">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((user, index) => {
                  const state = accessState(user);
                  const draft = profileDrafts[user.id] || makeDraft(user);
                  const slug = draft.slug.trim() || user.enterprise_access_site?.slug || '';
                  const publicUrl = slug ? buildPublicSiteUrl(slug) : '';
                  const customDomain = draft.customDomain.trim() || user.enterprise_access_site?.custom_portal_domain || '';
                  const customPortalUrl = customDomain ? `https://${customDomain}` : '';
                  const savingProfile = savingProfileUserId === user.id;
                  const savingAccess = savingUserId === user.id;
                  const actionDisabled = state.locked || savingAccess || savingProfile;
                  const actionLabel = state.locked
                    ? state.plan === 'enterprise'
                      ? 'Inherited'
                      : 'Locked'
                    : state.explicit
                      ? 'Revoke'
                      : 'Grant';
                  const actionTone = state.explicit ? 'text-red-300 hover:bg-red-500/10' : 'text-emerald-300 hover:bg-emerald-500/10';

                  return (
                    <motion.tr key={user.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: index * 0.02 }} className="border-b border-white/5 hover:bg-white/[0.02]">
                      <td className="px-4 py-4 align-top">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-white">{user.name || user.artist_name || 'Unnamed user'}</p>
                          <p className="truncate text-xs text-gray-500">{user.email}</p>
                          <div className="mt-2 flex flex-wrap gap-2">
                            {planBadge(state.plan, user.role)}
                            {state.portalAccess ? (
                              <span className="rounded-full bg-emerald-500/20 px-2.5 py-1 text-xs font-medium text-emerald-300">
                                {state.inherited ? 'Inherited Access' : 'Explicit Access'}
                              </span>
                            ) : (
                              <span className="rounded-full bg-white/10 px-2.5 py-1 text-xs font-medium text-gray-300">No Portal Access</span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-4 align-top">
                        <div className="grid gap-2">
                          <div className="flex items-center gap-2">
                            <Input
                              value={draft.distributorName}
                              onChange={(event) => updateDraft(user.id, 'distributorName', event.target.value)}
                              placeholder="Holy House Records"
                              className="w-72 border-white/10 bg-surface text-white"
                            />
                            {draft.distributorName.trim() && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => setEditingUserId(user.id)}
                                className="border-white/10 bg-white/5 text-white hover:bg-white/10"
                              >
                                <Pencil className="mr-2 h-4 w-4" />
                                Edit
                              </Button>
                            )}
                          </div>
                          <Input
                            value={draft.slug}
                            onChange={(event) => updateDraft(user.id, 'slug', event.target.value)}
                            placeholder="holyhouserecords"
                            className="w-72 border-white/10 bg-surface text-white"
                          />
                          <Input
                            value={draft.customDomain}
                            onChange={(event) => updateDraft(user.id, 'customDomain', event.target.value)}
                            placeholder="portal.mennengarecords.com"
                            className="w-72 border-white/10 bg-surface text-white"
                          />
                          <div className="flex flex-wrap gap-2 pt-1">
                            <label className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-gray-300">
                              <input
                                type="checkbox"
                                checked={state.explicit}
                                onChange={(event) => updateAccess(user, event.target.checked)}
                                disabled={actionDisabled}
                                className="h-3.5 w-3.5 accent-emerald-400"
                              />
                              Enterprise
                            </label>
                            <label className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-gray-300">
                              <input
                                type="checkbox"
                                checked={Boolean(draft.teamAccess)}
                                onChange={(event) => updateDraft(user.id, 'teamAccess', event.target.checked)}
                                className="h-3.5 w-3.5 accent-[#66a8ff]"
                              />
                              Team
                            </label>
                            {state.teamAccess && !user?.team_access_enabled && (
                              <span className="rounded-full bg-[#0070f3]/10 px-3 py-1 text-xs text-[#66a8ff]">Inherited team portal</span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-4 align-top">
                        {publicUrl ? (
                          <div className="grid gap-2">
                            {customPortalUrl && (
                              <a href={customPortalUrl} target="_blank" rel="noreferrer" className="inline-flex max-w-[320px] items-center gap-2 truncate text-sm text-emerald-300 hover:underline">
                                <ExternalLink className="h-4 w-4 shrink-0" />
                                <span className="truncate">{customPortalUrl}</span>
                              </a>
                            )}
                            <a href={publicUrl} target="_blank" rel="noreferrer" className="inline-flex max-w-[320px] items-center gap-2 truncate text-sm text-[#66a8ff] hover:underline">
                              <ExternalLink className="h-4 w-4 shrink-0" />
                              <span className="truncate">{publicUrl}</span>
                            </a>
                          </div>
                        ) : (
                          <span className="text-sm text-gray-500">Save a slug to generate a URL.</span>
                        )}
                        <p className="mt-2 text-[11px] uppercase tracking-[0.18em] text-gray-600">Custom domain + fallback slug</p>
                      </td>
                      <td className="px-4 py-4 align-top">
                        <Input
                          type="number"
                          min="0"
                          step="1"
                          value={draft.seatLimit}
                          onChange={(event) => updateDraft(user.id, 'seatLimit', event.target.value)}
                          placeholder="10"
                          className="w-24 border-white/10 bg-surface text-white"
                        />
                        <p className="mt-2 text-[11px] uppercase tracking-[0.18em] text-gray-500">
                          Current: {user.team_seat_limit ?? user.seat_limit ?? user.max_team_seats ?? 'Unset'}
                        </p>
                      </td>
                      <td className="px-4 py-4 text-right align-top">
                        <div className="flex flex-col items-end gap-2">
                          <Button
                            size="sm"
                            onClick={() => saveProfile(user)}
                            disabled={savingProfile}
                            className="bg-[#0070f3] text-white hover:bg-[#328bf6]"
                          >
                            {savingProfile ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                            Save
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => updateAccess(user, !state.explicit)} disabled={actionDisabled} className={actionTone}>
                            {savingAccess ? (
                              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            ) : state.explicit ? (
                              <ToggleLeft className="mr-2 h-4 w-4" />
                            ) : (
                              <ToggleRight className="mr-2 h-4 w-4" />
                            )}
                            {actionLabel}
                          </Button>
                          {state.locked && (
                            <span className="inline-flex items-center gap-1 text-[11px] uppercase tracking-[0.18em] text-gray-500">
                              <ShieldCheck className="h-3 w-3" />
                              Plan or role controlled
                            </span>
                          )}
                        </div>
                      </td>
                    </motion.tr>
                  );
                })}
                {filteredUsers.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-12 text-center text-sm text-gray-500">
                      No matching users found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        <Dialog open={Boolean(editingUser)} onOpenChange={(open) => !open && setEditingUserId(null)}>
          <DialogContent className="max-h-[88vh] overflow-y-auto border-white/10 bg-[#090909] text-white sm:max-w-4xl">
            <DialogHeader>
              <DialogTitle className="font-unbounded text-white">Edit Branded Access Page</DialogTitle>
            </DialogHeader>
            {editingUser && editingDraft && (
              <div className="space-y-5">
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <label className="text-sm text-gray-300">Distributor Name</label>
                    <Input
                      value={editingDraft.distributorName}
                      onChange={(event) => updateDraft(editingUser.id, 'distributorName', event.target.value)}
                      className="mt-2 border-white/10 bg-surface text-white"
                    />
                  </div>
                  <div>
                    <label className="text-sm text-gray-300">Access Slug</label>
                    <Input
                      value={editingDraft.slug}
                      onChange={(event) => updateDraft(editingUser.id, 'slug', event.target.value)}
                      className="mt-2 border-white/10 bg-surface text-white"
                      placeholder="holyhouserecords"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-sm text-gray-300">Custom Portal Domain</label>
                  <Input
                    value={editingDraft.customDomain}
                    onChange={(event) => updateDraft(editingUser.id, 'customDomain', event.target.value)}
                    className="mt-2 border-white/10 bg-surface text-white"
                    placeholder="portal.mennengarecords.com"
                  />
                  <p className="mt-2 text-xs text-gray-500">
                    After their CNAME points to wl.therecordbase.com, save the domain here to attach that hostname to this client's branded portal.
                  </p>
                </div>

                <label className="flex items-start justify-between gap-4 rounded-lg border border-white/10 bg-white/[0.03] p-4">
                  <span>
                    <span className="block text-sm font-semibold text-white">Allow Portal Signups</span>
                    <span className="mt-1 block text-xs text-gray-500">
                      When enabled, visitors who sign up from this custom portal are created as TRB users scoped to this client's white-label workspace.
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    checked={editingDraft.whiteLabelSignupsEnabled !== false}
                    onChange={(event) => updateDraft(editingUser.id, 'whiteLabelSignupsEnabled', event.target.checked)}
                    className="mt-1 h-4 w-4 rounded border-white/20 bg-black text-[#0070f3] focus:ring-[#0070f3]"
                  />
                </label>

                <div>
                  <label className="text-sm text-gray-300">Headline</label>
                  <Input
                    value={editingDraft.headline}
                    onChange={(event) => updateDraft(editingUser.id, 'headline', event.target.value)}
                    className="mt-2 border-white/10 bg-surface text-white"
                    placeholder="Access your private enterprise workspace"
                  />
                </div>

                <div>
                  <label className="text-sm text-gray-300">Intro Copy</label>
                  <Textarea
                    value={editingDraft.about}
                    onChange={(event) => updateDraft(editingUser.id, 'about', event.target.value)}
                    className="mt-2 min-h-24 border-white/10 bg-surface text-white"
                    placeholder="Sign in to manage releases, catalog, finance, and team workflows."
                  />
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <label className="text-sm text-gray-300">Website URL</label>
                    <Input
                      value={editingDraft.websiteUrl}
                      onChange={(event) => updateDraft(editingUser.id, 'websiteUrl', event.target.value)}
                      className="mt-2 border-white/10 bg-surface text-white"
                      placeholder="https://mennengarecords.com"
                    />
                  </div>
                  <div>
                    <label className="text-sm text-gray-300">Instagram URL</label>
                    <Input
                      value={editingDraft.instagramUrl}
                      onChange={(event) => updateDraft(editingUser.id, 'instagramUrl', event.target.value)}
                      className="mt-2 border-white/10 bg-surface text-white"
                      placeholder="https://instagram.com/..."
                    />
                  </div>
                  <div>
                    <label className="text-sm text-gray-300">TikTok URL</label>
                    <Input
                      value={editingDraft.tiktokUrl}
                      onChange={(event) => updateDraft(editingUser.id, 'tiktokUrl', event.target.value)}
                      className="mt-2 border-white/10 bg-surface text-white"
                      placeholder="https://tiktok.com/@..."
                    />
                  </div>
                  <div>
                    <label className="text-sm text-gray-300">YouTube URL</label>
                    <Input
                      value={editingDraft.youtubeUrl}
                      onChange={(event) => updateDraft(editingUser.id, 'youtubeUrl', event.target.value)}
                      className="mt-2 border-white/10 bg-surface text-white"
                      placeholder="https://youtube.com/..."
                    />
                  </div>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <label className="text-sm text-gray-300">Logo URL</label>
                    <Input
                      value={editingDraft.logoUrl}
                      onChange={(event) => updateDraft(editingUser.id, 'logoUrl', event.target.value)}
                      className="mt-2 border-white/10 bg-surface text-white"
                      placeholder="https://..."
                    />
                    <div className="mt-2 flex items-center gap-3">
                      <Input
                        type="file"
                        accept="image/*"
                        disabled={uploadingImageKey === `${editingUser.id}:logoUrl`}
                        onChange={(event) => uploadBrandImage(editingUser.id, 'logoUrl', event.target.files?.[0])}
                        className="border-white/10 bg-surface text-white file:mr-3 file:rounded file:border-0 file:bg-[#0070f3] file:px-3 file:py-2 file:text-sm file:text-white"
                      />
                      {uploadingImageKey === `${editingUser.id}:logoUrl` && <Loader2 className="h-4 w-4 animate-spin text-[#66a8ff]" />}
                    </div>
                  </div>
                  <div>
                    <label className="text-sm text-gray-300">Hero Image URL</label>
                    <Input
                      value={editingDraft.heroImageUrl}
                      onChange={(event) => updateDraft(editingUser.id, 'heroImageUrl', event.target.value)}
                      className="mt-2 border-white/10 bg-surface text-white"
                      placeholder="https://..."
                    />
                    <div className="mt-2 flex items-center gap-3">
                      <Input
                        type="file"
                        accept="image/*"
                        disabled={uploadingImageKey === `${editingUser.id}:heroImageUrl`}
                        onChange={(event) => uploadBrandImage(editingUser.id, 'heroImageUrl', event.target.files?.[0])}
                        className="border-white/10 bg-surface text-white file:mr-3 file:rounded file:border-0 file:bg-[#0070f3] file:px-3 file:py-2 file:text-sm file:text-white"
                      />
                      {uploadingImageKey === `${editingUser.id}:heroImageUrl` && <Loader2 className="h-4 w-4 animate-spin text-[#66a8ff]" />}
                    </div>
                  </div>
                </div>

                <div className="space-y-3 rounded-lg border border-white/10 bg-white/[0.03] p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-white">Client Staff</p>
                      <p className="text-xs text-gray-500">Shown on the client's branded label site and portal surfaces.</p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => addListItem(editingUser.id, 'staff', makeStaffDraft)}
                      className="border-white/10 text-white hover:bg-white/10"
                    >
                      <Plus className="mr-2 h-4 w-4" />
                      Add
                    </Button>
                  </div>
                  {editingDraft.staff.length === 0 && <p className="rounded border border-dashed border-white/10 px-3 py-4 text-sm text-gray-500">No staff added yet.</p>}
                  {editingDraft.staff.map((member, index) => (
                    <div key={`staff-${index}`} className="grid gap-3 rounded border border-white/10 bg-black/20 p-3 md:grid-cols-2">
                      <Input
                        value={member.name}
                        onChange={(event) => updateListItem(editingUser.id, 'staff', index, 'name', event.target.value)}
                        className="border-white/10 bg-surface text-white"
                        placeholder="Name"
                      />
                      <Input
                        value={member.title}
                        onChange={(event) => updateListItem(editingUser.id, 'staff', index, 'title', event.target.value)}
                        className="border-white/10 bg-surface text-white"
                        placeholder="Title"
                      />
                      <Input
                        value={member.image_url}
                        onChange={(event) => updateListItem(editingUser.id, 'staff', index, 'image_url', event.target.value)}
                        className="border-white/10 bg-surface text-white md:col-span-2"
                        placeholder="Image URL"
                      />
                      <Textarea
                        value={member.description}
                        onChange={(event) => updateListItem(editingUser.id, 'staff', index, 'description', event.target.value)}
                        className="min-h-20 border-white/10 bg-surface text-white md:col-span-2"
                        placeholder="Short bio or role note"
                      />
                      <div className="md:col-span-2">
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => removeListItem(editingUser.id, 'staff', index)}
                          className="text-red-300 hover:bg-red-500/10 hover:text-red-200"
                        >
                          <Trash2 className="mr-2 h-4 w-4" />
                          Remove
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="space-y-3 rounded-lg border border-white/10 bg-white/[0.03] p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-white">Client Artists</p>
                      <p className="text-xs text-gray-500">Use public slugs to link artist pages that should appear under this client.</p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => addListItem(editingUser.id, 'artists', makeArtistDraft)}
                      className="border-white/10 text-white hover:bg-white/10"
                    >
                      <Plus className="mr-2 h-4 w-4" />
                      Add
                    </Button>
                  </div>
                  {editingDraft.artists.length === 0 && <p className="rounded border border-dashed border-white/10 px-3 py-4 text-sm text-gray-500">No artists added yet.</p>}
                  {editingDraft.artists.map((artist, index) => (
                    <div key={`artist-${index}`} className="grid gap-3 rounded border border-white/10 bg-black/20 p-3 md:grid-cols-2">
                      <Input
                        value={artist.name}
                        onChange={(event) => updateListItem(editingUser.id, 'artists', index, 'name', event.target.value)}
                        className="border-white/10 bg-surface text-white"
                        placeholder="Artist name"
                      />
                      <Input
                        value={artist.public_slug}
                        onChange={(event) => updateListItem(editingUser.id, 'artists', index, 'public_slug', event.target.value)}
                        className="border-white/10 bg-surface text-white"
                        placeholder="artist-public-slug"
                      />
                      <Input
                        value={artist.headline}
                        onChange={(event) => updateListItem(editingUser.id, 'artists', index, 'headline', event.target.value)}
                        className="border-white/10 bg-surface text-white md:col-span-2"
                        placeholder="Headline"
                      />
                      <Input
                        value={artist.image_url}
                        onChange={(event) => updateListItem(editingUser.id, 'artists', index, 'image_url', event.target.value)}
                        className="border-white/10 bg-surface text-white md:col-span-2"
                        placeholder="Image URL"
                      />
                      <div className="md:col-span-2">
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => removeListItem(editingUser.id, 'artists', index)}
                          className="text-red-300 hover:bg-red-500/10 hover:text-red-200"
                        >
                          <Trash2 className="mr-2 h-4 w-4" />
                          Remove
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
                  <div>
                    <label className="text-sm text-gray-300">Contact Email</label>
                    <Input
                      type="email"
                      value={editingDraft.contactEmail}
                      onChange={(event) => updateDraft(editingUser.id, 'contactEmail', event.target.value)}
                      className="mt-2 border-white/10 bg-surface text-white"
                    />
                  </div>
                  <Button
                    type="button"
                    onClick={async () => {
                      const saved = await saveProfile(editingUser);
                      if (saved) setEditingUserId(null);
                    }}
                    disabled={savingProfileUserId === editingUser.id}
                    className="bg-[#0070f3] text-white hover:bg-[#328bf6]"
                  >
                    {savingProfileUserId === editingUser.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                    Save Branding
                  </Button>
                </div>

                {(editingDraft.logoUrl || editingDraft.heroImageUrl) && (
                  <div className="grid gap-4 rounded-lg border border-white/10 bg-white/[0.03] p-4 md:grid-cols-2">
                    <div>
                      <p className="mb-2 inline-flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-gray-500">
                        <Image className="h-3.5 w-3.5" />
                        Logo
                      </p>
                      {editingDraft.logoUrl ? <img src={editingDraft.logoUrl} alt="" className="h-20 max-w-full rounded bg-white object-contain p-2" /> : <p className="text-sm text-gray-500">No logo yet.</p>}
                    </div>
                    <div>
                      <p className="mb-2 text-xs uppercase tracking-[0.18em] text-gray-500">Hero</p>
                      {editingDraft.heroImageUrl ? <img src={editingDraft.heroImageUrl} alt="" className="h-24 w-full rounded object-cover" /> : <p className="text-sm text-gray-500">No hero image yet.</p>}
                    </div>
                  </div>
                )}
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </Layout>
  );
}
