import { useState, useEffect } from 'react';
import { Layout } from '../components/Layout';
import { teamAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { 
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue 
} from '../components/ui/select';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger
} from '../components/ui/dialog';
import { 
  Users, UserPlus, Loader2, Crown, Shield, 
  Music, Eye, Mail, Clock
} from 'lucide-react';
import { motion } from 'framer-motion';

const roleConfig = {
  label_owner: { label: 'Owner', icon: Crown, color: 'text-amber-400' },
  label_manager: { label: 'Manager', icon: Shield, color: 'text-[#0070f3]' },
  artist: { label: 'Artist', icon: Music, color: 'text-emerald-400' },
  viewer: { label: 'Viewer', icon: Eye, color: 'text-gray-400' }
};

export default function Team() {
  const { user } = useAuth();
  const [teamData, setTeamData] = useState({ members: [], invites: [] });
  const [loading, setLoading] = useState(true);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const isOwner = user?.role === 'label_owner' || user?.role === 'owner';

  useEffect(() => {
    loadTeam();
  }, []);

  const loadTeam = async () => {
    try {
      const { data } = await teamAPI.get();
      setTeamData(data);
    } catch (err) {
      console.error('Failed to load team:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleInvite = async () => {
    setError('');
    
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

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="font-unbounded text-2xl sm:text-3xl font-bold text-white" data-testid="team-title">
              Team
            </h1>
            <p className="text-gray-400 mt-1">
              Manage your team members and their access
            </p>
          </div>
          
          {isOwner && (
            <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
              <DialogTrigger asChild>
                <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white" data-testid="invite-btn">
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
                      placeholder="email@example.com"
                      className="mt-1 bg-surface-elevated border-white/10 text-white"
                      data-testid="invite-email"
                    />
                  </div>

                  <div>
                    <Label className="text-gray-300">Role</Label>
                    <Select value={inviteRole} onValueChange={setInviteRole}>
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
                    disabled={submitting}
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

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
          </div>
        ) : (
          <>
            {/* Team Members */}
            <div className="rounded-lg bg-surface border border-white/10 p-6 mb-6">
              <h2 className="font-unbounded font-semibold text-white mb-6">Team Members</h2>
              
              {teamData.members.length === 0 ? (
                <div className="text-center py-12">
                  <Users className="w-16 h-16 text-gray-600 mx-auto mb-4" />
                  <p className="text-gray-400">No team members yet</p>
                  {isOwner && (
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
                        <div className="flex items-center gap-2">
                          <RoleIcon className={`w-4 h-4 ${role.color}`} />
                          <span className={`text-sm ${role.color}`}>{role.label}</span>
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

            {/* Pending Invites */}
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
                      <div className="flex items-center gap-2 text-amber-400">
                        <Clock className="w-4 h-4" />
                        <span className="text-sm">Pending</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </Layout>
  );
}
