import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Building2, Crown, Loader2, RefreshCw, Search, ShieldCheck, ToggleLeft, ToggleRight } from 'lucide-react';
import { getEffectivePlan, hasEnterprisePortalAccess } from '../../lib/entitlements';

const INTERNAL_ROLES = new Set(['owner', 'admin', 'qc_officer', 'support_agent']);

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
  const inherited = portalAccess && (plan === 'enterprise' || (['label_owner', 'label_manager'].includes(user?.role) && user?.team_id));
  return {
    plan,
    explicit,
    portalAccess,
    inherited,
    locked: INTERNAL_ROLES.has(user?.role) || plan === 'enterprise' || (['label_owner', 'label_manager'].includes(user?.role) && user?.team_id),
  };
}

export default function AdminEnterpriseAccess() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingUserId, setSavingUserId] = useState(null);
  const [savingSeatUserId, setSavingSeatUserId] = useState(null);
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [seatDrafts, setSeatDrafts] = useState({});

  const normalizeSeatDraft = (value) => {
    if (value === '' || value === null || value === undefined) return '';
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? String(parsed) : '';
  };

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await adminAPI.getUsers();
      const nextUsers = Array.isArray(data) ? data : [];
      setUsers(nextUsers);
      setSeatDrafts(Object.fromEntries(nextUsers.map((user) => [
        user.id,
        normalizeSeatDraft(user.team_seat_limit ?? user.seat_limit ?? user.max_team_seats ?? ''),
      ])));
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load enterprise access users.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const updateAccess = async (user, nextEnabled) => {
    if (!user) return;
    setSavingUserId(user.id);
    setMessage('');
    setError('');
    try {
      const seatLimit = seatDrafts[user.id] === '' || seatDrafts[user.id] === undefined
        ? user.team_seat_limit ?? user.seat_limit ?? user.max_team_seats ?? ''
        : seatDrafts[user.id];
      await adminAPI.updateUser(user.id, {
        enterprise_portal_enabled: nextEnabled,
        enterprise_access_enabled: nextEnabled,
        enterprise_partner: nextEnabled,
        team_seat_limit: seatLimit,
      });
      setMessage(`${user.name || user.email} ${nextEnabled ? 'granted' : 'revoked'} enterprise portal access.`);
      await loadUsers();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to update enterprise access.');
    } finally {
      setSavingUserId(null);
    }
  };

  const updateSeatLimit = async (user) => {
    if (!user) return;
    const seatDraft = seatDrafts[user.id];
    if (seatDraft === undefined || seatDraft === '') {
      setError('Seat limit must be a whole number.');
      return;
    }

    setSavingSeatUserId(user.id);
    setMessage('');
    setError('');
    try {
      await adminAPI.updateUser(user.id, {
        team_seat_limit: Number.parseInt(seatDraft, 10),
      });
      setMessage(`${user.name || user.email} seat limit updated.`);
      await loadUsers();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to update seat limit.');
    } finally {
      setSavingSeatUserId(null);
    }
  };

  const filteredUsers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return users.filter((user) => {
      const haystack = [
        user.name,
        user.email,
        user.role,
        user.label_name,
        user.artist_name,
        user.plan,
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
      && ['label_owner', 'label_manager'].includes(user?.role)
      && Boolean(user?.team_id)
    )).length;
    return {
      total: users.length,
      enterprisePlan: users.filter((user) => getEffectivePlan(user) === 'enterprise').length,
      explicit: users.filter((user) => Boolean(user?.enterprise_portal_enabled || user?.enterprise_access_enabled || user?.enterprise_partner)).length,
      inherited: users.filter((user) => hasEnterprisePortalAccess(user) && getEffectivePlan(user) === 'enterprise').length,
      labelScoped: labelScopedAccess,
    };
  }, [users]);

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.25em] text-amber-300 mb-2">Enterprise</p>
            <h1 className="font-unbounded text-3xl font-bold text-white">Enterprise Access Center</h1>
            <p className="mt-2 text-gray-400">
              Grant or revoke private portal access without changing the billing plan. Approved enterprise accounts inherit access automatically, and label managers or owners with a team can use the portal for their own label only.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button
              onClick={loadUsers}
              variant="outline"
              className="border-white/10 bg-surface text-white hover:bg-white/5"
            >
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

        {error && (
          <div className="mb-6 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {error}
          </div>
        )}
        {message && (
          <div className="mb-6 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
            {message}
          </div>
        )}

        <div className="grid gap-4 md:grid-cols-4 mb-6">
            {[
            { label: 'Total Users', value: metrics.total, icon: Building2, tone: 'text-white' },
            { label: 'Enterprise Plan', value: metrics.enterprisePlan, icon: Crown, tone: 'text-amber-300' },
            { label: 'Explicit Access', value: metrics.explicit, icon: ToggleRight, tone: 'text-emerald-300' },
            { label: 'Label Access', value: metrics.labelScoped, icon: ShieldCheck, tone: 'text-cyan-300' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <motion.div
                key={item.label}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="rounded-xl border border-white/10 bg-surface p-5"
              >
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
              placeholder="Search by name, email, role, or plan..."
              className="border-white/10 bg-surface pl-10 text-white"
            />
          </div>
          <div className="text-sm text-gray-400">
            {filteredUsers.length} matching accounts
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-amber-300" />
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-white/10">
            <table className="w-full">
              <thead>
                <tr className="border-b border-white/10 bg-surface-elevated">
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-[0.2em] text-gray-400">User</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-[0.2em] text-gray-400 hidden md:table-cell">Plan</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-[0.2em] text-gray-400 hidden lg:table-cell">Seats</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-[0.2em] text-gray-400 hidden lg:table-cell">Access</th>
                  <th className="px-4 py-3 text-right text-xs font-medium uppercase tracking-[0.2em] text-gray-400">Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((user, index) => {
                  const state = accessState(user);
                  const actionDisabled = state.locked || savingUserId === user.id;
                  const actionLabel = state.locked
                    ? state.plan === 'enterprise'
                      ? 'Inherited'
                      : 'Locked'
                    : state.explicit
                      ? 'Revoke Access'
                      : 'Grant Access';
                  const actionTone = state.explicit
                    ? 'text-red-300 hover:bg-red-500/10'
                    : 'text-emerald-300 hover:bg-emerald-500/10';

                  return (
                    <motion.tr
                      key={user.id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ delay: index * 0.02 }}
                      className="border-b border-white/5 hover:bg-white/[0.02]"
                    >
                      <td className="px-4 py-4">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-white">{user.name || user.artist_name || 'Unnamed user'}</p>
                          <p className="truncate text-xs text-gray-500">{user.email}</p>
                          <p className="mt-1 text-[11px] uppercase tracking-[0.18em] text-gray-600">{user.role || 'artist'}</p>
                        </div>
                      </td>
                      <td className="px-4 py-4 hidden md:table-cell">
                        <div className="flex flex-wrap items-center gap-2">
                          {planBadge(state.plan, user.role)}
                          {user?.enterprise_partner && (
                            <span className="rounded-full bg-white/10 px-2.5 py-1 text-xs font-medium text-gray-300">Legacy Partner</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-4 hidden lg:table-cell">
                        <div className="flex items-center gap-2">
                          <Input
                            type="number"
                            min="0"
                            step="1"
                            value={seatDrafts[user.id] ?? ''}
                            onChange={(event) => setSeatDrafts((current) => ({ ...current, [user.id]: event.target.value }))}
                            placeholder="10"
                            className="w-24 border-white/10 bg-surface text-white"
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => updateSeatLimit(user)}
                            disabled={savingSeatUserId === user.id}
                            className="border-white/10 bg-white/5 text-white hover:bg-white/10"
                          >
                            {savingSeatUserId === user.id ? (
                              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            ) : null}
                            Save
                          </Button>
                        </div>
                        <p className="mt-2 text-[11px] uppercase tracking-[0.18em] text-gray-500">
                          Current: {user.team_seat_limit ?? user.seat_limit ?? user.max_team_seats ?? 'Unset'}
                        </p>
                      </td>
                      <td className="px-4 py-4 hidden lg:table-cell">
                        <div className="flex flex-wrap gap-2">
                          {state.portalAccess ? (
                            <span className="rounded-full bg-emerald-500/20 px-2.5 py-1 text-xs font-medium text-emerald-300">
                              {state.inherited ? (state.plan === 'enterprise' ? 'Inherited Access' : 'Label Scoped Access') : 'Explicit Access'}
                            </span>
                          ) : (
                            <span className="rounded-full bg-white/10 px-2.5 py-1 text-xs font-medium text-gray-300">No Portal Access</span>
                          )}
                          {state.locked && (
                            <span className="rounded-full bg-amber-500/20 px-2.5 py-1 text-xs font-medium text-amber-300">Locked by plan or role</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-4 text-right">
                        <div className="flex flex-col items-end gap-2">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => updateAccess(user, !state.explicit)}
                            disabled={actionDisabled}
                            className={actionTone}
                          >
                            {savingUserId === user.id ? (
                              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            ) : state.explicit ? (
                              <ToggleLeft className="mr-2 h-4 w-4" />
                            ) : (
                              <ToggleRight className="mr-2 h-4 w-4" />
                            )}
                            {actionLabel}
                          </Button>
                          {state.plan === 'enterprise' && (
                            <span className="text-[11px] uppercase tracking-[0.18em] text-gray-500">
                              Seat cap inherited from enterprise plan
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
      </div>
    </Layout>
  );
}
