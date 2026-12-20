import { useEffect, useMemo, useState } from 'react';
import { Layout } from '../components/Layout';
import { teamAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '../components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select';
import { Badge } from '../components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table';
import { Loader2, Menu, Plus, Mail, Clock3, CircleCheckBig, LockKeyhole } from 'lucide-react';
import { getEntitlementPlan, hasEnterprisePortalAccess } from '../lib/entitlements';
import ManualReviewNotice from '../components/ManualReviewNotice';
import { isManualReviewActive } from '../lib/manualReview';

const roleLabels = {
  label_manager: 'Admin',
  artist: 'Manager',
  viewer: 'Viewer',
};

const roleDescriptions = {
  label_manager: 'Full team administration',
  artist: 'Operational collaboration access',
  viewer: 'Read-only visibility',
};

const roleTone = {
  label_manager: 'border-white/20 bg-white/10 text-white',
  artist: 'border-[#c0c0c0]/30 bg-[#c0c0c0]/10 text-[#c0c0c0]',
  viewer: 'border-white/10 bg-white/5 text-white/80',
};

const statusTone = {
  active: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300',
  pending: 'border-amber-400/30 bg-amber-400/10 text-amber-200',
};

const defaultSeatCap = 10;

function buildFullName(member) {
  const firstName = (member.first_name || '').trim();
  const lastName = (member.last_name || '').trim();
  if (firstName || lastName) return `${firstName} ${lastName}`.trim();
  return (member.name || member.email || 'Unassigned').trim();
}

function normalizeRole(role) {
  if (role === 'label_manager') return 'label_manager';
  if (role === 'artist') return 'artist';
  return 'viewer';
}

export default function Team() {
  const { user } = useAuth();
  const [teamData, setTeamData] = useState({ members: [], invites: [] });
  const [loading, setLoading] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [memberRoleDrafts, setMemberRoleDrafts] = useState({});
  const [inviteRoleDrafts, setInviteRoleDrafts] = useState({});
  const [updatingMemberId, setUpdatingMemberId] = useState('');
  const [updatingInviteId, setUpdatingInviteId] = useState('');
  const [form, setForm] = useState({
    first_name: '',
    last_name: '',
    email: '',
    role: 'label_manager',
  });

  const canAccessTeamManagement = hasEnterprisePortalAccess(user);
  const manualReviewLocked = isManualReviewActive(user);
  const subLabelName = user?.label_name || user?.artist_name || 'Sub-Label';
  const explicitSeatLimit = Number(user?.team_seat_limit || user?.seat_limit || user?.max_team_seats || 0);
  // Label plan accounts have unlimited team members unless an admin set a specific limit.
  const unlimitedSeats = !explicitSeatLimit && getEntitlementPlan(user) === 'label';
  const seatCap = unlimitedSeats ? Infinity : (explicitSeatLimit || defaultSeatCap);
  const usedSeats = (teamData.members || []).length;
  const remainingSeats = Math.max(0, seatCap - usedSeats);

  useEffect(() => {
    if (canAccessTeamManagement) loadTeam();
    else setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canAccessTeamManagement]);

  const loadTeam = async () => {
    const loadingTimer = window.setTimeout(() => setLoading(false), 2500);
    try {
      const { data } = await teamAPI.get();
      setTeamData(data || { members: [], invites: [] });
      setMemberRoleDrafts(Object.fromEntries((data?.members || []).map((member) => [member.id, normalizeRole(member.role)])));
      setInviteRoleDrafts(Object.fromEntries((data?.invites || []).map((invite) => [invite.id, normalizeRole(invite.role)])));
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load team data.');
    } finally {
      window.clearTimeout(loadingTimer);
      setLoading(false);
    }
  };

  const sidebarItems = useMemo(() => [
    { label: 'Overview', active: true },
    { label: 'Members', active: true },
    { label: 'Invites', active: true },
    { label: 'Approvals', active: false },
  ], []);

  const handleInvite = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (manualReviewLocked) {
      setError('Your account is under review. Team changes are locked for now.');
      return;
    }

    if (!form.first_name.trim() || !form.last_name.trim() || !form.email.trim() || !form.role) {
      setError('All fields are required.');
      return;
    }

    if (usedSeats >= seatCap) {
      setError('Seat limit reached. Remove a member before adding another.');
      return;
    }

    setSubmitting(true);
    try {
      await teamAPI.invite({
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        name: `${form.first_name.trim()} ${form.last_name.trim()}`.trim(),
        email: form.email.trim(),
        role: form.role,
      });
      setInviteOpen(false);
      setForm({ first_name: '', last_name: '', email: '', role: 'label_manager' });
      setSuccess('Invite sent and queued for CAO review.');
      await loadTeam();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to send invite.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMemberRoleUpdate = async (memberId) => {
    if (manualReviewLocked) {
      setError('Your account is under review. Team changes are locked for now.');
      return;
    }
    const nextRole = memberRoleDrafts[memberId];
    if (!nextRole) return;
    setUpdatingMemberId(memberId);
    setError('');
    try {
      await teamAPI.updateMember(memberId, { role: nextRole });
      await loadTeam();
      setSuccess('Team member updated.');
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to update team member.');
    } finally {
      setUpdatingMemberId('');
    }
  };

  const handleInviteRoleUpdate = async (inviteId) => {
    if (manualReviewLocked) {
      setError('Your account is under review. Team changes are locked for now.');
      return;
    }
    const nextRole = inviteRoleDrafts[inviteId];
    if (!nextRole) return;
    setUpdatingInviteId(inviteId);
    setError('');
    try {
      await teamAPI.updateInvite(inviteId, { role: nextRole });
      await loadTeam();
      setSuccess('Invite updated.');
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to update invite.');
    } finally {
      setUpdatingInviteId('');
    }
  };

  if (!canAccessTeamManagement) {
    return (
      <Layout>
        <div className="min-h-[calc(100vh-4rem)] bg-[#000000] flex items-center justify-center px-4">
          <div className="max-w-lg w-full rounded-3xl border border-white/10 bg-white/5 p-8 text-center shadow-[0_0_80px_rgba(255,255,255,0.06)]">
            <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-white/10 bg-black/70">
              <LockKeyhole className="h-7 w-7 text-[#c0c0c0]" />
            </div>
            <h1 className="font-unbounded text-2xl text-white">Team Management Locked</h1>
            <p className="mt-3 text-sm leading-7 text-white/70">
              This workspace does not currently have team management access enabled.
            </p>
          </div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="min-h-[calc(100vh-4rem)] bg-[#000000] text-white">
        <div className="mx-auto flex w-full max-w-[1680px]">
          <aside className="hidden w-72 shrink-0 border-r border-white/10 bg-black/90 px-5 py-6 lg:block">
            <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
              <p className="text-xs uppercase tracking-[0.3em] text-[#c0c0c0]">Enterprise Portal</p>
              <h2 className="mt-3 font-unbounded text-xl">{subLabelName}</h2>
              <p className="mt-2 text-sm text-white/65">Team Management</p>
            </div>
            <nav className="mt-6 space-y-2">
              {sidebarItems.map((item) => (
                <div key={item.label} className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-4 py-3">
                  <span className="text-sm text-white/90">{item.label}</span>
                  <span className="text-[11px] uppercase tracking-[0.2em] text-[#c0c0c0]">{item.active ? 'Live' : 'Soon'}</span>
                </div>
              ))}
            </nav>
          </aside>

          <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
            <div className="mb-6 flex items-center justify-between lg:hidden">
              <button onClick={() => setMobileNavOpen((current) => !current)} className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm">
                <Menu className="h-4 w-4" />
                Menu
              </button>
              <Dialog open={inviteOpen} onOpenChange={(open) => !manualReviewLocked && setInviteOpen(open)}>
                <DialogTrigger asChild>
                  <Button disabled={manualReviewLocked} className="bg-white text-black hover:bg-[#c0c0c0]">
                    <Plus className="mr-2 h-4 w-4" />
                    Add Admin
                  </Button>
                </DialogTrigger>
                <InviteModal form={form} setForm={setForm} submitting={submitting} onSubmit={handleInvite} error={error} locked={manualReviewLocked} />
              </Dialog>
            </div>

            {mobileNavOpen && (
              <div className="mb-6 rounded-2xl border border-white/10 bg-white/5 p-4 lg:hidden">
                <p className="text-xs uppercase tracking-[0.3em] text-[#c0c0c0]">Navigation</p>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {sidebarItems.map((item) => (
                    <div key={item.label} className="rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-sm">
                      {item.label}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="mb-8 rounded-[2rem] border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(192,192,192,0.12),rgba(0,0,0,0.96)_60%)] p-6 shadow-[0_0_100px_rgba(255,255,255,0.05)]">
              <div className="flex flex-col gap-6 xl:flex-row xl:items-end xl:justify-between">
                <div className="max-w-3xl">
                  <p className="text-xs uppercase tracking-[0.35em] text-[#c0c0c0]">Private Dashboard</p>
                  <h1 className="mt-3 font-unbounded text-3xl sm:text-4xl">{subLabelName}</h1>
                  <p className="mt-3 max-w-2xl text-sm leading-7 text-white/70">
                    Manage your internal team, control permissions, and route new admins through CAO approval before their accounts activate.
                  </p>
                </div>
                <div className="flex flex-wrap gap-3">
                  <div className="rounded-2xl border border-white/10 bg-black/60 px-4 py-3">
                    <p className="text-xs uppercase tracking-[0.2em] text-[#c0c0c0]">Seats Used</p>
                    <p className="mt-1 text-xl font-semibold">{unlimitedSeats ? `${usedSeats} Admins` : `${usedSeats}/${seatCap} Admins`}</p>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-black/60 px-4 py-3">
                    <p className="text-xs uppercase tracking-[0.2em] text-[#c0c0c0]">Remaining</p>
                    <p className="mt-1 text-xl font-semibold">{unlimitedSeats ? 'Unlimited' : remainingSeats}</p>
                  </div>
                  <Dialog open={inviteOpen} onOpenChange={(open) => !manualReviewLocked && setInviteOpen(open)}>
                    <DialogTrigger asChild>
                      <Button disabled={manualReviewLocked} className="hidden bg-white text-black hover:bg-[#c0c0c0] lg:inline-flex">
                        <Plus className="mr-2 h-4 w-4" />
                        Add Admin
                      </Button>
                    </DialogTrigger>
                    <InviteModal form={form} setForm={setForm} submitting={submitting} onSubmit={handleInvite} error={error} locked={manualReviewLocked} />
                  </Dialog>
                </div>
              </div>
            </div>

            {manualReviewLocked && <ManualReviewNotice user={user} className="mb-6" />}

            {(error || success) && (
              <div className={`mb-6 rounded-2xl border px-4 py-3 text-sm ${error ? 'border-red-400/30 bg-red-400/10 text-red-200' : 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'}`}>
                {error || success}
              </div>
            )}

            <section className="rounded-[1.75rem] border border-white/10 bg-white/[0.04] p-5">
              <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h2 className="font-unbounded text-xl">Team Members</h2>
                  <p className="mt-1 text-sm text-white/60">Active and pending accounts in one clean list.</p>
                </div>
                <div className="flex items-center gap-2 text-sm text-[#c0c0c0]">
                  <CircleCheckBig className="h-4 w-4" />
                  CAO approval required for new admin invites
                </div>
              </div>

              {loading && (teamData.members || []).length === 0 && (teamData.invites || []).length === 0 ? (
                <div className="flex items-center justify-center py-16">
                  <Loader2 className="h-8 w-8 animate-spin text-[#c0c0c0]" />
                </div>
              ) : (
                <div className="overflow-hidden rounded-2xl border border-white/10">
                  <Table>
                    <TableHeader>
                      <TableRow className="border-white/10 hover:bg-transparent">
                        <TableHead className="text-[#c0c0c0]">Full Name</TableHead>
                        <TableHead className="text-[#c0c0c0]">Email Address</TableHead>
                        <TableHead className="text-[#c0c0c0]">Permission Level</TableHead>
                        <TableHead className="text-[#c0c0c0]">Status</TableHead>
                        <TableHead className="text-[#c0c0c0] text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {teamData.members.map((member) => {
                        const memberRole = normalizeRole(member.role);
                        const status = (member.seat_status || member.status || 'active').toLowerCase() === 'pending' ? 'pending' : 'active';
                        const canEditMember = !member.is_owner && member.id !== user?.id;
                        return (
                          <TableRow key={member.id} className="border-white/10 hover:bg-white/[0.03]">
                            <TableCell className="py-4">
                              <div className="flex items-center gap-3">
                                <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-sm font-semibold text-white">
                                  {(buildFullName(member)[0] || 'U').toUpperCase()}
                                </div>
                                <div>
                                  <p className="font-medium text-white">{buildFullName(member)}</p>
                                  <p className="text-xs text-white/45">Seat: {member.seat_title || roleDescriptions[memberRole]}</p>
                                </div>
                              </div>
                            </TableCell>
                            <TableCell className="text-white/70">{member.email}</TableCell>
                            <TableCell>
                              <Badge className={roleTone[memberRole] || roleTone.viewer}>
                                {roleLabels[memberRole] || 'Viewer'}
                              </Badge>
                            </TableCell>
                            <TableCell>
                              <Badge className={statusTone[status]}>
                                {status === 'active' ? 'Active' : 'Pending'}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-right">
                              {canEditMember ? (
                                <div className="inline-flex items-center gap-2">
                                  <Select
                                    value={memberRoleDrafts[member.id] || memberRole}
                                    onValueChange={(value) => setMemberRoleDrafts((current) => ({ ...current, [member.id]: value }))}
                                    disabled={manualReviewLocked}
                                  >
                                    <SelectTrigger className="w-[170px] border-white/10 bg-black/70 text-white">
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent className="border-white/10 bg-black text-white">
                                      <SelectItem value="label_manager">Admin</SelectItem>
                                      <SelectItem value="artist">Manager</SelectItem>
                                      <SelectItem value="viewer">Viewer</SelectItem>
                                    </SelectContent>
                                  </Select>
                                  <Button
                                    variant="outline"
                                    className="border-white/10 bg-white/5 text-white hover:bg-white/10"
                                    onClick={() => handleMemberRoleUpdate(member.id)}
                                    disabled={manualReviewLocked || updatingMemberId === member.id || (memberRoleDrafts[member.id] || memberRole) === memberRole}
                                  >
                                    {updatingMemberId === member.id ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save'}
                                  </Button>
                                </div>
                              ) : (
                                <span className="text-sm text-white/40">Locked</span>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                      {teamData.members.length === 0 && (
                        <TableRow className="border-white/10">
                          <TableCell colSpan={5} className="py-16 text-center text-white/50">
                            No team members yet. Use Add Admin to send your first invite.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
              )}
            </section>

            <section className="mt-6 rounded-[1.75rem] border border-white/10 bg-white/[0.03] p-5">
              <div className="mb-5 flex items-center justify-between">
                <div>
                  <h2 className="font-unbounded text-xl">Pending Invites</h2>
                  <p className="mt-1 text-sm text-white/60">Invites can be reviewed by the CAO before activation.</p>
                </div>
                <Mail className="h-5 w-5 text-[#c0c0c0]" />
              </div>
              <div className="grid gap-3">
                {(teamData.invites || []).length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-white/10 bg-black/40 px-4 py-10 text-center text-white/50">
                    No pending invites.
                  </div>
                ) : (
                  teamData.invites.map((invite) => {
                    const inviteRole = normalizeRole(invite.role);
                    return (
                      <div key={invite.id} className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-black/50 px-4 py-4 lg:flex-row lg:items-center lg:justify-between">
                        <div>
                          <p className="font-medium text-white">{invite.name}</p>
                          <p className="text-sm text-white/60">{invite.email}</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                          <Badge className={roleTone[inviteRole] || roleTone.viewer}>{roleLabels[inviteRole] || 'Viewer'}</Badge>
                          <Badge className="border-amber-400/30 bg-amber-400/10 text-amber-200">
                            <Clock3 className="mr-2 h-3 w-3" />
                            Pending
                          </Badge>
                          <Select
                            value={inviteRoleDrafts[invite.id] || inviteRole}
                            onValueChange={(value) => setInviteRoleDrafts((current) => ({ ...current, [invite.id]: value }))}
                            disabled={manualReviewLocked}
                          >
                            <SelectTrigger className="w-[170px] border-white/10 bg-black/70 text-white">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="border-white/10 bg-black text-white">
                              <SelectItem value="label_manager">Admin</SelectItem>
                              <SelectItem value="artist">Manager</SelectItem>
                              <SelectItem value="viewer">Viewer</SelectItem>
                            </SelectContent>
                          </Select>
                          <Button
                            variant="outline"
                            className="border-white/10 bg-white/5 text-white hover:bg-white/10"
                            onClick={() => handleInviteRoleUpdate(invite.id)}
                            disabled={manualReviewLocked || updatingInviteId === invite.id || (inviteRoleDrafts[invite.id] || inviteRole) === inviteRole}
                          >
                            {updatingInviteId === invite.id ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save'}
                          </Button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          </main>
        </div>
      </div>
    </Layout>
  );
}

function InviteModal({ form, setForm, submitting, onSubmit, error, locked = false }) {
  return (
    <DialogContent className="border-white/10 bg-[#050505] text-white shadow-[0_0_100px_rgba(255,255,255,0.08)] sm:max-w-xl">
      <DialogHeader>
        <DialogTitle className="font-unbounded text-xl">Add Admin</DialogTitle>
      </DialogHeader>
      <form className="space-y-4 pt-2" onSubmit={onSubmit}>
        {error ? (
          <div className="rounded-xl border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-200">{error}</div>
        ) : (
          <div className="rounded-xl border border-[#c0c0c0]/20 bg-white/5 px-4 py-3 text-sm text-white/60">
            The invite is stored immediately and the CAO receives an approval email.
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label className="text-sm text-white/70">First Name</Label>
            <Input
              value={form.first_name}
              onChange={(e) => setForm((current) => ({ ...current, first_name: e.target.value }))}
              disabled={locked}
              className="mt-1 border-white/10 bg-black/70 text-white"
              placeholder="First name"
            />
          </div>
          <div>
            <Label className="text-sm text-white/70">Last Name</Label>
            <Input
              value={form.last_name}
              onChange={(e) => setForm((current) => ({ ...current, last_name: e.target.value }))}
              disabled={locked}
              className="mt-1 border-white/10 bg-black/70 text-white"
              placeholder="Last name"
            />
          </div>
        </div>
        <div>
          <Label className="text-sm text-white/70">Email</Label>
          <Input
            type="email"
            value={form.email}
            onChange={(e) => setForm((current) => ({ ...current, email: e.target.value }))}
            disabled={locked}
            className="mt-1 border-white/10 bg-black/70 text-white"
            placeholder="name@company.com"
          />
        </div>
        <div>
          <Label className="text-sm text-white/70">Role</Label>
          <Select value={form.role} onValueChange={(value) => setForm((current) => ({ ...current, role: value }))} disabled={locked}>
            <SelectTrigger className="mt-1 border-white/10 bg-black/70 text-white">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="border-white/10 bg-black text-white">
              <SelectItem value="label_manager">Admin</SelectItem>
              <SelectItem value="artist">Manager</SelectItem>
              <SelectItem value="viewer">Viewer</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Button type="submit" className="w-full bg-white text-black hover:bg-[#c0c0c0]" disabled={locked || submitting}>
          {submitting ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Sending Invite
            </>
          ) : (
            'Send Invite'
          )}
        </Button>
      </form>
    </DialogContent>
  );
}
