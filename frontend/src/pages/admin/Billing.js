import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';
import { Loader2, Search, Crown, CreditCard, Users2, Check, RefreshCw, Ban, ShieldAlert, BadgeDollarSign, Sparkles } from 'lucide-react';

const planOptions = [
  { value: 'artist', label: 'Artist', color: 'text-gray-300', bg: 'bg-gray-500/20' },
  { value: 'musician', label: 'Musician', color: 'text-sky-300', bg: 'bg-sky-500/20' },
  { value: 'trb_core', label: 'TRB Select - Core', color: 'text-emerald-300', bg: 'bg-emerald-500/20' },
  { value: 'trb_grow', label: 'TRB Select - Grow', color: 'text-lime-300', bg: 'bg-lime-500/20' },
  { value: 'trb_select', label: 'TRB Select', color: 'text-emerald-300', bg: 'bg-emerald-500/20' },
  { value: 'musician_pro', label: 'Musician Pro', color: 'text-violet-300', bg: 'bg-violet-500/20' },
  { value: 'label', label: 'Label', color: 'text-[#0070f3]', bg: 'bg-[#0070f3]/20' },
  { value: 'api_portal', label: 'API Portal', color: 'text-cyan-300', bg: 'bg-cyan-500/20' },
  { value: 'enterprise', label: 'Enterprise', color: 'text-amber-400', bg: 'bg-amber-500/20' },
  { value: 'partner', label: 'Partner', color: 'text-purple-400', bg: 'bg-purple-500/20' },
  { value: 'manager', label: 'Artist+', color: 'text-cyan-400', bg: 'bg-cyan-500/20' },
  { value: 'growth', label: 'Growth', color: 'text-violet-300', bg: 'bg-violet-500/20' },
];
const trialPlanOptions = [
  { value: 'musician', label: 'Musician' },
  { value: 'musician_pro', label: 'Musician Pro' },
  { value: 'label', label: 'Label' },
  { value: 'api_portal', label: 'API Portal' },
];
const trialPlanValues = trialPlanOptions.map((plan) => plan.value);

function planBadge(plan) {
  const item = planOptions.find((option) => option.value === plan) || planOptions[0];
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${item.bg} ${item.color}`}>
      {item.label}
    </span>
  );
}

function statusBadge(user) {
  const status = (user?.subscription_status || '').toLowerCase();
  const trialOfferStatus = (user?.trial_offer_status || '').toLowerCase();
  const issueStatuses = new Map([
    ['past_due', 'Past Due'],
    ['unpaid', 'Unpaid'],
    ['incomplete', 'Incomplete'],
    ['incomplete_expired', 'Expired'],
    ['paused', 'Paused'],
  ]);
  if (status === 'canceling') {
    return <span className="inline-flex items-center rounded-full bg-amber-500/20 px-2.5 py-1 text-xs font-medium text-amber-300">Canceling</span>;
  }
  if (status === 'trialing') {
    return <span className="inline-flex items-center rounded-full bg-cyan-500/20 px-2.5 py-1 text-xs font-medium text-cyan-300">Trialing</span>;
  }
  if (issueStatuses.has(status)) {
    return <span className="inline-flex items-center rounded-full bg-red-500/20 px-2.5 py-1 text-xs font-medium text-red-300">{issueStatuses.get(status)}</span>;
  }
  if (user?.has_paid_subscription) {
    return <span className="inline-flex items-center rounded-full bg-emerald-500/20 px-2.5 py-1 text-xs font-medium text-emerald-300">Active</span>;
  }
  if (trialOfferStatus === 'preselected') {
    return <span className="inline-flex items-center rounded-full bg-cyan-500/20 px-2.5 py-1 text-xs font-medium text-cyan-300">Preselected</span>;
  }
  if ((user?.plan || '').toLowerCase() === 'enterprise') {
    return <span className="inline-flex items-center rounded-full bg-amber-500/20 px-2.5 py-1 text-xs font-medium text-amber-300">Enterprise</span>;
  }
  if ((user?.plan || '').toLowerCase() === 'label') {
    return <span className="inline-flex items-center rounded-full bg-[#0070f3]/20 px-2.5 py-1 text-xs font-medium text-[#66a8ff]">Selected</span>;
  }
  return <span className="inline-flex items-center rounded-full bg-white/10 px-2.5 py-1 text-xs font-medium text-gray-300">Free</span>;
}

function formatDate(value) {
  if (!value) return '—';
  try {
    return new Date(value).toLocaleDateString();
  } catch {
    return '—';
  }
}

function hasFutureDate(value) {
  if (!value) return false;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.getTime() > Date.now();
}

function canSendTrialReminder(user) {
  const subscriptionStatus = (user?.subscription_status || '').toLowerCase();
  const trialOfferStatus = (user?.trial_offer_status || '').toLowerCase();
  if (subscriptionStatus === 'trialing' && hasFutureDate(user?.subscription_current_period_end)) {
    return true;
  }
  if (trialOfferStatus === 'preselected' && hasFutureDate(user?.trial_offer_expires_at)) {
    return true;
  }
  return Boolean(hasFutureDate(user?.subscription_current_period_end));
}

export default function AdminBilling() {
  const { user } = useAuth();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingUserId, setSavingUserId] = useState(null);
  const [cancelingUserId, setCancelingUserId] = useState(null);
  const [grantingTrialUserId, setGrantingTrialUserId] = useState(null);
  const [revokingTrialUserId, setRevokingTrialUserId] = useState(null);
  const [sendingTrialReminderUserId, setSendingTrialReminderUserId] = useState(null);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [search, setSearch] = useState('');
  const [planFilter, setPlanFilter] = useState('all');
  const [selectedPlan, setSelectedPlan] = useState('enterprise');
  const [selectedTrialPlan, setSelectedTrialPlan] = useState('musician_pro');
  const [teamAccessEnabled, setTeamAccessEnabled] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const canManageBillingPlans = ['owner', 'admin', 'cfo'].includes(user?.role);
  const canCancelSubscriptions = canManageBillingPlans || user?.role === 'support_agent';

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await adminAPI.getUsers();
      setUsers(data || []);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load billing accounts.');
    } finally {
      setLoading(false);
    }
  }, []);

  const selectedUser = users.find((user) => user.id === selectedUserId) || null;

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  useEffect(() => {
    if (selectedUserId || users.length === 0) return;
    const firstUser = users[0];
    setSelectedUserId(firstUser.id);
    setSelectedPlan((firstUser.plan || 'enterprise').toLowerCase());
    setTeamAccessEnabled(Boolean(firstUser.team_access_enabled));
  }, [users, selectedUserId]);

  useEffect(() => {
    if (!selectedUser) return;
    setSelectedPlan((selectedUser.plan || 'artist').toLowerCase());
    setTeamAccessEnabled(Boolean(selectedUser.team_access_enabled));
    const currentTrialPlan = (selectedUser.trial_offer_plan || '').toLowerCase();
    const currentPlan = (selectedUser.plan || '').toLowerCase();
    setSelectedTrialPlan(
      trialPlanValues.includes(currentTrialPlan)
        ? currentTrialPlan
        : (trialPlanValues.includes(currentPlan) ? currentPlan : 'musician_pro')
    );
  }, [selectedUser]);

  const filteredUsers = useMemo(() => {
    return users.filter((user) => {
      const plan = (user.plan || '').toLowerCase();
      const haystack = [user.name, user.email, user.artist_name, user.label_name, user.role, user.subscription_status]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      const matchesSearch = !search.trim() || haystack.includes(search.trim().toLowerCase());
      const matchesPlan = planFilter === 'all' || plan === planFilter;
      return matchesSearch && matchesPlan;
    });
  }, [users, search, planFilter]);

  const metrics = useMemo(() => {
    const issueStatuses = new Set(['past_due', 'unpaid', 'incomplete', 'incomplete_expired', 'paused']);
    const counts = {
      total: users.length,
      active: users.filter((user) => ['active', 'trialing'].includes((user.subscription_status || '').toLowerCase()) && user.has_paid_subscription).length,
      canceling: users.filter((user) => (user.subscription_status || '').toLowerCase() === 'canceling').length,
      issues: users.filter((user) => issueStatuses.has((user.subscription_status || '').toLowerCase())).length,
      enterprise: users.filter((user) => (user.plan || '').toLowerCase() === 'enterprise').length,
      selected: users.filter((user) => trialPlanValues.includes((user.plan || '').toLowerCase()) && !user.has_paid_subscription).length,
    };
    return counts;
  }, [users]);

  const persistUser = async (user, nextPlan = selectedPlan, options = {}) => {
    if (!user) return;
    setSavingUserId(user.id);
    setMessage('');
    setError('');
    try {
      const nextTeamAccess = options.teamAccessEnabled ?? (nextPlan === 'enterprise' ? true : Boolean(user.team_access_enabled));
      await adminAPI.updateUser(user.id, {
        plan: nextPlan,
        grant_plan_perks: nextPlan !== 'artist',
        clear_paid_plan: nextPlan === 'artist',
        team_access_enabled: nextTeamAccess,
      });
      setMessage(`${user.name || user.email} updated to ${nextPlan}.`);
      await loadUsers();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to update billing plan.');
    } finally {
      setSavingUserId(null);
    }
  };

  const cancelSubscription = async (user) => {
    if (!user) return;
    if (!window.confirm(`Cancel ${user.name || user.email}'s subscription and move them back to Artist?`)) return;
    setCancelingUserId(user.id);
    setMessage('');
    setError('');
    try {
      await adminAPI.cancelUserSubscription(user.id, {
        reason: 'Canceled from admin billing center',
      });
      setMessage(`Canceled ${user.name || user.email}'s subscription.`);
      await loadUsers();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to cancel subscription.');
    } finally {
      setCancelingUserId(null);
    }
  };

  const grantTrialOffer = async (user) => {
    if (!user) return;
    const plan = (selectedTrialPlan || '').toLowerCase();
    if (!trialPlanValues.includes(plan)) {
      setError('Choose Musician, Musician Pro, Label, or API Portal for the trial offer before granting it.');
      return;
    }
    if (!window.confirm(`Grant a 7-day free ${plan} trial to ${user.name || user.email}?`)) return;
    setGrantingTrialUserId(user.id);
    setMessage('');
    setError('');
    try {
      await adminAPI.grantTrialOffer(user.id, {
        plan,
        days: 7,
      });
      setMessage(`Granted a 7-day free ${plan} trial to ${user.name || user.email}.`);
      await loadUsers();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to grant trial offer.');
    } finally {
      setGrantingTrialUserId(null);
    }
  };

  const revokeTrialOffer = async (user) => {
    if (!user) return;
    if (!window.confirm(`Revoke the trial offer for ${user.name || user.email}?`)) return;
    setRevokingTrialUserId(user.id);
    setMessage('');
    setError('');
    try {
      await adminAPI.revokeTrialOffer(user.id, {
        reason: 'Revoked from admin billing center',
      });
      setMessage(`Revoked the trial offer for ${user.name || user.email}.`);
      await loadUsers();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to revoke trial offer.');
    } finally {
      setRevokingTrialUserId(null);
    }
  };

  const sendTrialReminder = async (user) => {
    if (!user) return;
    if (!window.confirm(`Send the trial ending reminder email to ${user.name || user.email}?`)) return;
    setSendingTrialReminderUserId(user.id);
    setMessage('');
    setError('');
    try {
      const { data } = await adminAPI.sendTrialReminder(user.id);
      setMessage(`Sent the trial reminder to ${user.name || user.email} with ${data?.days_left ?? 'the current'} day(s) left.`);
      await loadUsers();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to send trial reminder.');
    } finally {
      setSendingTrialReminderUserId(null);
    }
  };

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.25em] text-[#66a8ff] mb-2">Admin Billing</p>
            <h1 className="font-unbounded text-3xl font-bold text-white">Billing Control Center</h1>
            <p className="text-gray-400 mt-2">Manage paid plans, enterprise access, and cancellation state from one place.</p>
          </div>
          <Button
            onClick={loadUsers}
            variant="outline"
            className="border-white/10 bg-surface text-white hover:bg-white/5"
          >
            <RefreshCw className="w-4 h-4 mr-2" />
            Refresh
          </Button>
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

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 animate-spin text-[#0070f3]" />
          </div>
        ) : (
          <div className="space-y-8">
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-6">
              {[
                { label: 'All Accounts', value: metrics.total, icon: Users2, tone: 'text-white' },
                { label: 'Active Paid', value: metrics.active, icon: CreditCard, tone: 'text-emerald-300' },
                { label: 'Canceling', value: metrics.canceling, icon: ShieldAlert, tone: 'text-amber-300' },
                { label: 'Stripe Issues', value: metrics.issues, icon: Ban, tone: 'text-red-300' },
                { label: 'Enterprise', value: metrics.enterprise, icon: Crown, tone: 'text-amber-300' },
                { label: 'Selected Paid', value: metrics.selected, icon: BadgeDollarSign, tone: 'text-[#66a8ff]' },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <div key={card.label} className="rounded-xl border border-white/10 bg-surface p-5">
                    <div className="flex items-center justify-between mb-4">
                      <div className="w-11 h-11 rounded-lg bg-white/5 flex items-center justify-center">
                        <Icon className={`w-5 h-5 ${card.tone}`} />
                      </div>
                      <span className={`text-3xl font-unbounded ${card.tone}`}>{card.value}</span>
                    </div>
                    <p className="text-sm text-gray-400">{card.label}</p>
                  </div>
                );
              })}
            </div>

            <div className="grid xl:grid-cols-[0.95fr_1.05fr] gap-6">
              <section className="rounded-xl border border-white/10 bg-surface p-6">
                <div className="flex items-center gap-3 mb-5">
                  <div className="w-10 h-10 rounded-lg bg-[#0070f3]/15 flex items-center justify-center">
                    <Crown className="w-5 h-5 text-[#66a8ff]" />
                  </div>
                  <div>
                    <h2 className="font-unbounded text-lg text-white">Enterprise & Plan Tools</h2>
                    <p className="text-sm text-gray-400">Pick a user and change their billing tier instantly.</p>
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="text-xs uppercase tracking-[0.18em] text-gray-500 mb-2 block">Account</label>
                    <Select value={selectedUserId} onValueChange={setSelectedUserId}>
                      <SelectTrigger className="bg-surface-elevated border-white/10 text-white">
                        <SelectValue placeholder="Choose a user" />
                      </SelectTrigger>
                      <SelectContent className="bg-surface border-white/10 max-h-[340px]">
                        {users.map((user) => (
                          <SelectItem key={user.id} value={user.id} className="text-white hover:bg-white/10">
                            {(user.name || user.email || user.id).toString()}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="text-xs uppercase tracking-[0.18em] text-gray-500 mb-2 block">New Plan</label>
                      <Select value={selectedPlan} onValueChange={setSelectedPlan} disabled={!canManageBillingPlans}>
                        <SelectTrigger className="bg-surface-elevated border-white/10 text-white">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="bg-surface border-white/10">
                          {planOptions.map((plan) => (
                            <SelectItem key={plan.value} value={plan.value} className="text-white hover:bg-white/10">
                              {plan.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="flex items-end gap-2">
                      <Button
                        onClick={() => persistUser(selectedUser, selectedPlan, { teamAccessEnabled })}
                        disabled={!canManageBillingPlans || !selectedUser || savingUserId === selectedUser?.id}
                        className="flex-1 bg-[#0070f3] hover:bg-[#328bf6] text-white"
                      >
                        {savingUserId === selectedUser?.id ? (
                          <>
                            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                            Saving...
                          </>
                        ) : (
                          <>
                            <Check className="w-4 h-4 mr-2" />
                            Apply Plan
                          </>
                        )}
                      </Button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-lg border border-white/10 bg-surface-elevated px-4 py-3">
                    <div className="pr-4">
                      <p className="text-sm text-white font-medium">Force Team Access</p>
                      <p className="text-xs text-gray-400">Useful for non-enterprise edge cases or temporary access.</p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      className="border-white/10 bg-transparent text-white hover:bg-white/5"
                      disabled={!canManageBillingPlans}
                      onClick={() => setTeamAccessEnabled((current) => !current)}
                    >
                      {teamAccessEnabled ? 'Enabled' : 'Disabled'}
                    </Button>
                  </div>

                  {selectedUser && (
                    <div className="rounded-lg border border-white/10 bg-[#0070f3]/10 p-4 space-y-2">
                      <p className="text-xs uppercase tracking-[0.18em] text-[#66a8ff]">Selected Account</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-white font-medium">{selectedUser.name || selectedUser.email}</p>
                        {planBadge((selectedUser.plan || 'artist').toLowerCase())}
                        {statusBadge(selectedUser)}
                      </div>
                      <p className="text-sm text-blue-100">
                        {selectedUser.subscription_status === 'canceling'
                          ? 'This Stripe subscription is already scheduled to end.'
                          : ['past_due', 'unpaid', 'incomplete', 'incomplete_expired', 'paused'].includes((selectedUser.subscription_status || '').toLowerCase())
                          ? 'Stripe has flagged this billing account for attention.'
                          : selectedUser.subscription_status === 'trialing'
                          ? 'This account is in a Stripe trial period.'
                          : selectedUser.has_paid_subscription
                          ? 'This account currently has a live paid subscription.'
                          : selectedUser.trial_offer_status === 'preselected'
                          ? 'This account has been preselected for a 7-day free trial.'
                          : 'This account is not on a live paid subscription right now.'}
                      </p>
                      {!selectedUser.has_paid_subscription && selectedUser.trial_offer_status === 'preselected' && selectedUser.trial_offer_expires_at && (
                        <p className="text-xs text-cyan-100">
                          Trial offer expires {formatDate(selectedUser.trial_offer_expires_at)}.
                        </p>
                      )}
                    </div>
                  )}

                  <div className="rounded-xl border border-red-500/20 bg-red-500/5 p-5">
                    <div className="flex items-center gap-3 mb-3">
                      <div className="w-10 h-10 rounded-lg bg-red-500/15 flex items-center justify-center">
                        <Ban className="w-5 h-5 text-red-300" />
                      </div>
                      <div>
                        <h3 className="font-semibold text-white">Cancel Subscription</h3>
                        <p className="text-sm text-gray-400">Use this for paid users who need to be moved back to Artist immediately.</p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      onClick={() => cancelSubscription(selectedUser)}
                      disabled={!canCancelSubscriptions || !selectedUser || cancelingUserId === selectedUser?.id || !selectedUser?.has_paid_subscription}
                      className="w-full bg-red-600 hover:bg-red-500 text-white border-0 shadow-lg shadow-red-500/10"
                    >
                      {cancelingUserId === selectedUser?.id ? (
                        <>
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                          Canceling...
                        </>
                      ) : (
                        <>
                          <Ban className="w-4 h-4 mr-2" />
                          Cancel Subscription and Move to Artist
                        </>
                      )}
                    </Button>
                  </div>

                  {canManageBillingPlans && (
                    <div className="rounded-xl border border-cyan-500/20 bg-cyan-500/5 p-5">
                      <div className="flex items-center gap-3 mb-3">
                        <div className="w-10 h-10 rounded-lg bg-cyan-500/15 flex items-center justify-center">
                          <Sparkles className="w-5 h-5 text-cyan-200" />
                        </div>
                        <div>
                          <h3 className="font-semibold text-white">Free Trial Tools</h3>
                          <p className="text-sm text-gray-400">Grant or revoke a 7-day trial offer for this account.</p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-3">
                        <div className="w-full sm:w-56">
                          <label className="text-xs uppercase tracking-[0.18em] text-gray-500 mb-2 block">Trial Plan</label>
                          <Select value={selectedTrialPlan} onValueChange={setSelectedTrialPlan}>
                            <SelectTrigger className="bg-surface-elevated border-white/10 text-white">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="bg-surface border-white/10">
                              {trialPlanOptions.map((plan) => (
                                <SelectItem key={plan.value} value={plan.value} className="text-white hover:bg-white/10">
                                  {plan.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <Button
                          type="button"
                          onClick={() => grantTrialOffer(selectedUser)}
                          disabled={!selectedUser || grantingTrialUserId === selectedUser?.id || !trialPlanValues.includes((selectedTrialPlan || '').toLowerCase())}
                          className="bg-cyan-600 hover:bg-cyan-500 text-white border-0"
                        >
                          {grantingTrialUserId === selectedUser?.id ? (
                            <>
                              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                              Granting...
                            </>
                          ) : (
                            <>
                              <Sparkles className="w-4 h-4 mr-2" />
                              Grant 7-Day Trial
                            </>
                          )}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => revokeTrialOffer(selectedUser)}
                          disabled={!selectedUser || revokingTrialUserId === selectedUser?.id || selectedUser.trial_offer_status !== 'preselected'}
                          className="border-white/10 bg-transparent text-white hover:bg-white/5"
                        >
                          {revokingTrialUserId === selectedUser?.id ? (
                            <>
                              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                              Revoking...
                            </>
                          ) : (
                            'Revoke Trial'
                          )}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => sendTrialReminder(selectedUser)}
                          disabled={!selectedUser || sendingTrialReminderUserId === selectedUser?.id || !canSendTrialReminder(selectedUser)}
                          className="border-white/10 bg-transparent text-white hover:bg-white/5"
                        >
                          {sendingTrialReminderUserId === selectedUser?.id ? (
                            <>
                              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                              Sending...
                            </>
                          ) : (
                            'Send Trial Reminder'
                          )}
                        </Button>
                      </div>
                      <p className="mt-3 text-xs text-gray-400">
                        Granting a trial sends an email with a Billing Center link and lets the user start a real Stripe 7-day trial checkout. The reminder button resends the “trial ending soon” email for accounts already in a live Stripe trial.
                      </p>
                    </div>
                  )}
                </div>
              </section>

              <section className="rounded-xl border border-white/10 bg-surface p-6">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-5">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-white/10 flex items-center justify-center">
                      <Users2 className="w-5 h-5 text-white" />
                    </div>
                    <div>
                      <h2 className="font-unbounded text-lg text-white">Billing Accounts</h2>
                      <p className="text-sm text-gray-400">Search and filter by live plan state.</p>
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-3">
                    <div className="relative">
                      <Search className="w-4 h-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <Input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search accounts..."
                        className="pl-10 bg-surface-elevated border-white/10 text-white w-full sm:w-64"
                      />
                    </div>
                    <Select value={planFilter} onValueChange={setPlanFilter}>
                      <SelectTrigger className="w-full sm:w-44 bg-surface-elevated border-white/10 text-white">
                        <SelectValue placeholder="Filter plan" />
                      </SelectTrigger>
                      <SelectContent className="bg-surface border-white/10">
                        <SelectItem value="all" className="text-white hover:bg-white/10">All plans</SelectItem>
                        {planOptions.map((plan) => (
                          <SelectItem key={plan.value} value={plan.value} className="text-white hover:bg-white/10">
                            {plan.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="overflow-hidden rounded-lg border border-white/10">
                  <table className="w-full">
                    <thead>
                      <tr className="bg-surface-elevated border-b border-white/10">
                        <th className="px-4 py-3 text-left text-xs uppercase tracking-[0.18em] text-gray-400">Account</th>
                        <th className="px-4 py-3 text-left text-xs uppercase tracking-[0.18em] text-gray-400 hidden sm:table-cell">Plan</th>
                        <th className="px-4 py-3 text-left text-xs uppercase tracking-[0.18em] text-gray-400 hidden md:table-cell">Status</th>
                        <th className="px-4 py-3 text-left text-xs uppercase tracking-[0.18em] text-gray-400 hidden lg:table-cell">Expires</th>
                        <th className="px-4 py-3 text-right text-xs uppercase tracking-[0.18em] text-gray-400">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredUsers.map((user, index) => (
                        <motion.tr
                          key={user.id}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: index * 0.02 }}
                          className={`border-b border-white/5 hover:bg-white/[0.02] ${selectedUserId === user.id ? 'bg-[#0070f3]/5' : ''}`}
                        >
                          <td className="px-4 py-4">
                            <button
                              type="button"
                              onClick={() => setSelectedUserId(user.id)}
                              className="text-left"
                            >
                              <p className="text-white font-medium">{user.name || user.email || 'Unnamed'}</p>
                              <p className="text-xs text-gray-500">{user.email}</p>
                            </button>
                          </td>
                          <td className="px-4 py-4 hidden sm:table-cell">{planBadge((user.plan || 'artist').toLowerCase())}</td>
                          <td className="px-4 py-4 hidden md:table-cell">{statusBadge(user)}</td>
                          <td className="px-4 py-4 hidden lg:table-cell text-sm text-gray-400">
                            {user.subscription_expires_at ? formatDate(user.subscription_expires_at) : '—'}
                          </td>
                          <td className="px-4 py-4">
                            <div className="flex flex-wrap items-center justify-end gap-2">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => persistUser(user, 'enterprise')}
                                disabled={!canManageBillingPlans}
                                className="text-amber-300 hover:bg-amber-500/10"
                              >
                                Enterprise
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => persistUser(user, 'label')}
                                disabled={!canManageBillingPlans}
                                className="text-[#66a8ff] hover:bg-[#0070f3]/10"
                              >
                                Label
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => persistUser(user, 'api_portal')}
                                disabled={!canManageBillingPlans}
                                className="text-cyan-300 hover:bg-cyan-500/10"
                              >
                                API Portal
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => cancelSubscription(user)}
                                disabled={!canCancelSubscriptions || !user.has_paid_subscription || cancelingUserId === user.id}
                                className="text-red-300 hover:bg-red-500/10"
                              >
                                Cancel
                              </Button>
                            </div>
                          </td>
                        </motion.tr>
                      ))}
                      {filteredUsers.length === 0 && (
                        <tr>
                          <td colSpan={5} className="px-4 py-12 text-center text-gray-500">
                            No billing accounts found.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
