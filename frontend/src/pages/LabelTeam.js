import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { teamAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '../components/ui/select';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger,
} from '../components/ui/dialog';
import {
  Users, UserPlus, Loader2, Crown, Shield,
  Music, Eye, Mail, Clock, Lock, Wallet, Trash2,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { hasTeamAccess } from '../lib/entitlements';
import ManualReviewNotice from '../components/ManualReviewNotice';
import { isManualReviewActive } from '../lib/manualReview';

const roleConfig = {
  label_owner: { label: 'Owner', icon: Crown, color: 'text-amber-400' },
  label_manager: { label: 'Manager', icon: Shield, color: 'text-[#0070f3]' },
  artist: { label: 'Artist', icon: Music, color: 'text-emerald-400' },
  viewer: { label: 'Viewer', icon: Eye, color: 'text-gray-400' }
};

export default function LabelTeam() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [teamData, setTeamData] = useState({ members: [], invites: [] });
  const [loading, setLoading] = useState(true);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [memberRoleDrafts, setMemberRoleDrafts] = useState({});
  const [inviteRoleDrafts, setInviteRoleDrafts] = useState({});
  const [updatingMemberId, setUpdatingMemberId] = useState('');
  const [updatingInviteId, setUpdatingInviteId] = useState('');
  const [removingMemberId, setRemovingMemberId] = useState('');
  const [success, setSuccess] = useState('');

  const isAdmin = user && ['owner', 'admin', 'qc_officer', 'support_agent'].includes(user.role);
  const isLabelPlan = hasTeamAccess(user) || isAdmin;
  const canAccessTeamManagement = isLabelPlan;
  const canEditRoles = isLabelPlan;
  const manualReviewLocked = isManualReviewActive(user);

  useEffect(() => {
    if (canAccessTeamManagement) {
      loadTeam();
    } else {
      setLoading(false);
    }
  }, [canAccessTeamManagement]);

  const loadTeam = async () => {
    const loadingTimer = window.setTimeout(() => setLoading(false), 2500);
    try {
      const { data } = await teamAPI.get();
      setTeamData(data);
      setMemberRoleDrafts(Object.fromEntries((data.members || []).map((member) => [member.id, member.role || 'viewer'])));
      setInviteRoleDrafts(Object.fromEntries((data.invites || []).map((invite) => [invite.id, invite.role || 'viewer'])));
    } catch (err) {
      console.error('Failed to load team:', err);
    } finally {
      window.clearTimeout(loadingTimer);
      setLoading(false);
    }
  };

  const handleInvite = async () => {
    setError('');
    if (manualReviewLocked) {
      setError('Your account is under review. Team changes are locked for now.');
      return;
    }
    if (!inviteEmail.trim() || !inviteName.trim() || !inviteRole) {
      setError('All fields are required');
      return;
    }
    setSubmitting(true);
    try {
      await teamAPI.invite({
        email: inviteEmail,
        name: inviteName,
        role: inviteRole
      });
      setInviteOpen(false);
      setInviteEmail('');
      setInviteName('');
      setInviteRole('');
      loadTeam();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to send invite');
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
    setError('');
    setUpdatingMemberId(memberId);
    try {
      await teamAPI.updateMember(memberId, { role: nextRole });
      await loadTeam();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to update team member role');
    } finally {
      setUpdatingMemberId('');
    }
  };

  const handleRemoveMember = async (member) => {
    if (manualReviewLocked) {
      setError('Your account is under review. Team changes are locked for now.');
      return;
    }
    const memberName = member.name || member.email || 'this team member';
    if (!window.confirm(`Remove ${memberName} from this team? Their TRB account will not be deleted.`)) return;

    setError('');
    setSuccess('');
    setRemovingMemberId(member.id);
    try {
      await teamAPI.removeMember(member.id);
      setSuccess(`${memberName} was removed from the team.`);
      await loadTeam();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to remove team member.');
    } finally {
      setRemovingMemberId('');
    }
  };

  const handleInviteRoleUpdate = async (inviteId) => {
    if (manualReviewLocked) {
      setError('Your account is under review. Team changes are locked for now.');
      return;
    }
    const nextRole = inviteRoleDrafts[inviteId];
    if (!nextRole) return;
    setError('');
    setUpdatingInviteId(inviteId);
    try {
      await teamAPI.updateInvite(inviteId, { role: nextRole });
      await loadTeam();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to update invite role');
    } finally {
      setUpdatingInviteId('');
    }
  };

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {!isLabelPlan ? (
          <div className="max-w-lg mx-auto text-center py-20">
            <div className="w-20 h-20 rounded-full bg-[#0070f3]/20 flex items-center justify-center mx-auto mb-6">
              <Lock className="w-10 h-10 text-[#0070f3]" />
            </div>
            <h1 className="font-unbounded text-2xl font-bold text-white mb-3">
              Unlock Team Management
            </h1>
            <p className="text-gray-400 mb-8">
              Collaborative features, staff roles, and artist invites are available on
              <span className="text-[#0070f3] font-semibold"> Manager, Label, and Enterprise plans</span>.
            </p>
            
            <div className="space-y-3 mb-8">
              <div className="flex items-center gap-3 text-left p-4 rounded-lg bg-surface border border-white/10">
                <div className="w-10 h-10 rounded-full bg-emerald-500/20 flex items-center justify-center shrink-0">
                  <Shield className="w-5 h-5 text-emerald-400" />
                </div>
                <div>
                  <p className="text-white font-medium">Role-Based Access Control</p>
                  <p className="text-gray-500 text-sm">Invite Managers, Artists, and Viewers</p>
                </div>
              </div>
              <div className="flex items-center gap-3 text-left p-4 rounded-lg bg-surface border border-white/10">
                <div className="w-10 h-10 rounded-full bg-purple-500/20 flex items-center justify-center shrink-0">
                  <Wallet className="w-5 h-5 text-purple-400" />
                </div>
                <div>
                  <p className="text-white font-medium">Royalty Splits</p>
                  <p className="text-gray-500 text-sm">Manage team payments and distributions</p>
                </div>
              </div>
              <div className="flex items-center gap-3 text-left p-4 rounded-lg bg-surface border border-white/10">
                <div className="w-10 h-10 rounded-full bg-amber-500/20 flex items-center justify-center shrink-0">
                  <Crown className="w-5 h-5 text-amber-400" />
                </div>
                <div>
                  <p className="text-white font-medium">Custom Label Branding</p>
                  <p className="text-gray-500 text-sm">Your label name on all releases</p>
                </div>
              </div>
            </div>
            
            <Button
              onClick={() => navigate('/pricing')}
              className="bg-[#0070f3] hover:bg-[#328bf6] text-white px-8"
              data-testid="upgrade-now-btn"
            >
              Explore Team Plans
            </Button>
          </div>
        ) : !canAccessTeamManagement ? (
          <div className="max-w-lg mx-auto text-center py-20">
            <div className="w-20 h-20 rounded-full bg-red-500/10 flex items-center justify-center mx-auto mb-6">
              <Lock className="w-10 h-10 text-red-300" />
            </div>
            <h1 className="font-unbounded text-2xl font-bold text-white mb-3">
              Access Denied
            </h1>
            <p className="text-gray-400">
              Your current team role does not include team management access. Ask your owner or admin if you need permission to view this area.
            </p>
          </div>
        ) : (
          <>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="font-unbounded text-2xl sm:text-3xl font-bold text-white" data-testid="team-title">
              Team
            </h1>
            <p className="text-gray-400 mt-1">
              Manage your team members and their access
            </p>
          </div>
          
          {canEditRoles && (
            <Dialog open={inviteOpen} onOpenChange={(open) => !manualReviewLocked && setInviteOpen(open)}>
              <DialogTrigger asChild>
                <Button disabled={manualReviewLocked} className="bg-[#0070f3] hover:bg-[#328bf6] text-white" data-testid="invite-btn">
                  <UserPlus className="w-4 h-4 mr-2" />
                  Invite Member
                </Button>
              </DialogTrigger>
              <DialogContent className="bg-surface border-white/10">
                <DialogHeader>
                  <DialogTitle className="text-white">Invite Team Member</DialogTitle>
                </DialogHeader>
                <div className="space-y-4 mt-4">
                  {error && (
                    <div className="p-3 rounded bg-red-500/10 border border-red-500/50 text-red-400 text-sm">
                      {error}
                    </div>
                  )}

                  <div>
                    <Label className="text-gray-300">Name</Label>
                    <Input
                      value={inviteName}
                      onChange={(e) => setInviteName(e.target.value)}
                      disabled={manualReviewLocked}
                      placeholder="Full name"
                      className="mt-1 bg-surface-elevated border-white/10 text-white"
                      data-testid="invite-name"
                    />
                  </div>

                  <div>
                    <Label className="text-gray-300">Email</Label>
                    <Input
                      type="email"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      disabled={manualReviewLocked}
                      placeholder="email@example.com"
                      className="mt-1 bg-surface-elevated border-white/10 text-white"
                      data-testid="invite-email"
                    />
                  </div>

                  <div>
                    <Label className="text-gray-300">Role</Label>
                    <Select value={inviteRole} onValueChange={setInviteRole} disabled={manualReviewLocked}>
                      <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white" data-testid="invite-role">
                        <SelectValue placeholder="Select role" />
                      </SelectTrigger>
                      <SelectContent className="bg-surface border-white/10">
                        <SelectItem value="label_manager" className="text-white">
                          <span className="flex items-center gap-2">
                            <Shield className="w-4 h-4 text-[#0070f3]" />
                            Manager
                          </span>
                        </SelectItem>
                        <SelectItem value="artist" className="text-white">
                          <span className="flex items-center gap-2">
                            <Music className="w-4 h-4 text-emerald-400" />
                            Artist
                          </span>
                        </SelectItem>
                        <SelectItem value="viewer" className="text-white">
                          <span className="flex items-center gap-2">
                            <Eye className="w-4 h-4 text-gray-400" />
                            Viewer
                          </span>
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-gray-500 mt-2">
                      Manager: Full access except Bank • Artist: Create drafts • Viewer: Read only
                    </p>
                  </div>

                  <Button
                    onClick={handleInvite}
                    disabled={manualReviewLocked || submitting}
                    className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white"
                    data-testid="send-invite"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Sending...
                      </>
                    ) : (
                      'Send Invite'
                    )}
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          )}
        </div>

        {manualReviewLocked && <ManualReviewNotice user={user} className="mb-6" />}

        {(error || success) && (
          <div className={`mb-6 rounded-lg border px-4 py-3 text-sm ${error ? 'border-red-500/40 bg-red-500/10 text-red-300' : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'}`} role="status">
            {error || success}
          </div>
        )}

        {loading && teamData.members.length === 0 && teamData.invites.length === 0 ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
          </div>
        ) : (
          <>
            <div className="rounded-lg bg-surface border border-white/10 p-6 mb-6">
              <h2 className="font-unbounded font-semibold text-white mb-6">Team Members</h2>
              
              {teamData.members.length === 0 ? (
                <div className="text-center py-12">
                  <Users className="w-16 h-16 text-gray-600 mx-auto mb-4" />
                  <p className="text-gray-400">No team members yet</p>
                  {canEditRoles && (
                    <p className="text-sm text-gray-500 mt-2">
                      Invite team members to collaborate on your releases
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  {teamData.members.map((member, i) => {
                    const role = roleConfig[member.role] || roleConfig.viewer;
                    const RoleIcon = role.icon;
                    const canEditMember = canEditRoles && !member.is_owner && member.id !== user?.id;

                    return (
                      <motion.div
                        key={member.id || member.email || i}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: i * 0.05 }}
                        className="flex items-center justify-between p-4 rounded-lg bg-surface-elevated border border-white/5"
                        data-testid={`team-member-${i}`}
                      >
                        <div className="flex items-center gap-4">
                          <div className="w-10 h-10 rounded-full bg-[#0070f3]/20 flex items-center justify-center">
                            <span className="text-[#0070f3] font-semibold">
                              {member.name?.charAt(0)?.toUpperCase() || 'U'}
                            </span>
                          </div>
                          <div>
                            <p className="font-medium text-white">{member.name}</p>
                            <p className="text-sm text-gray-400">{member.email}</p>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          {canEditMember ? (
                            <>
                              <Select
                                value={memberRoleDrafts[member.id] || member.role}
                                onValueChange={(value) => setMemberRoleDrafts((current) => ({ ...current, [member.id]: value }))}
                                disabled={manualReviewLocked}
                              >
                                <SelectTrigger className="w-40 bg-surface border-white/10 text-white">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="bg-surface border-white/10">
                                  <SelectItem value="label_manager" className="text-white">Manager</SelectItem>
                                  <SelectItem value="artist" className="text-white">Artist</SelectItem>
                                  <SelectItem value="viewer" className="text-white">Viewer</SelectItem>
                                </SelectContent>
                              </Select>
                              <Button
                                size="sm"
                                variant="outline"
                                className="border-white/10 text-white hover:bg-white/5"
                                onClick={() => handleMemberRoleUpdate(member.id)}
                                disabled={manualReviewLocked || updatingMemberId === member.id || (memberRoleDrafts[member.id] || member.role) === member.role}
                              >
                                {updatingMemberId === member.id ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Save'}
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="border-red-500/30 text-red-300 hover:bg-red-500/10 hover:text-red-200"
                                onClick={() => handleRemoveMember(member)}
                                disabled={manualReviewLocked || removingMemberId === member.id}
                                data-testid={`remove-team-member-${i}`}
                                aria-label={`Remove ${member.name || member.email || 'team member'}`}
                              >
                                {removingMemberId === member.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Trash2 className="mr-2 h-4 w-4" />Remove</>}
                              </Button>
                            </>
                          ) : (
                            <>
                              <RoleIcon className={`w-4 h-4 ${role.color}`} />
                              <span className={`text-sm ${role.color}`}>{role.label}</span>
                            </>
                          )}
                          {member.is_owner && (
                            <span className="ml-2 px-2 py-0.5 rounded text-xs bg-amber-500/20 text-amber-400">
                              You
                            </span>
                          )}
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              )}
            </div>

            {teamData.invites.length > 0 && (
              <div className="rounded-lg bg-surface border border-white/10 p-6">
                <h2 className="font-unbounded font-semibold text-white mb-6">Pending Invites</h2>
                <div className="space-y-4">
                  {teamData.invites.map((invite, i) => (
                    <div
                      key={invite.id || i}
                      className="flex items-center justify-between p-4 rounded-lg bg-surface-elevated border border-white/5"
                    >
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-full bg-amber-500/20 flex items-center justify-center">
                          <Mail className="w-5 h-5 text-amber-400" />
                        </div>
                        <div>
                          <p className="font-medium text-white">{invite.name}</p>
                          <p className="text-sm text-gray-400">{invite.email}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        {canEditRoles ? (
                          <>
                            <Select
                              value={inviteRoleDrafts[invite.id] || invite.role}
                              onValueChange={(value) => setInviteRoleDrafts((current) => ({ ...current, [invite.id]: value }))}
                              disabled={manualReviewLocked}
                            >
                              <SelectTrigger className="w-40 bg-surface border-white/10 text-white">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent className="bg-surface border-white/10">
                                <SelectItem value="label_manager" className="text-white">Manager</SelectItem>
                                <SelectItem value="artist" className="text-white">Artist</SelectItem>
                                <SelectItem value="viewer" className="text-white">Viewer</SelectItem>
                              </SelectContent>
                            </Select>
                            <Button
                              size="sm"
                              variant="outline"
                              className="border-white/10 text-white hover:bg-white/5"
                              onClick={() => handleInviteRoleUpdate(invite.id)}
                              disabled={manualReviewLocked || updatingInviteId === invite.id || (inviteRoleDrafts[invite.id] || invite.role) === invite.role}
                            >
                              {updatingInviteId === invite.id ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Save'}
                            </Button>
                          </>
                        ) : null}
                        <div className="flex items-center gap-2 text-amber-400">
                          <Clock className="w-4 h-4" />
                          <span className="text-sm">Pending</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
          </>
        )}
      </div>
    </Layout>
  );
}
