import { useState, useEffect } from 'react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { 
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue 
} from '../../components/ui/select';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger
} from '../../components/ui/dialog';
import { 
  Users, UserPlus, Loader2, Crown, Shield, 
  ClipboardCheck, Headphones, Trash2, Briefcase, Megaphone, DollarSign
} from 'lucide-react';
import { motion } from 'framer-motion';

const internalRoles = [
  { value: 'coo', label: 'COO', icon: Crown, color: 'text-amber-400', description: 'Executive operations access' },
  { value: 'cao', label: 'CAO', icon: Briefcase, color: 'text-cyan-300', description: 'Administrative leadership access' },
  { value: 'aceo', label: 'ACEO', icon: Crown, color: 'text-fuchsia-300', description: 'Executive office access' },
  { value: 'acoo', label: 'ACOO', icon: Briefcase, color: 'text-sky-300', description: 'Assistant operations access' },
  { value: 'cmo', label: 'CMO', icon: Megaphone, color: 'text-pink-300', description: 'Marketing and publishing access' },
  { value: 'cto', label: 'CTO', icon: Shield, color: 'text-indigo-300', description: 'Technology leadership access' },
  { value: 'cfo', label: 'CFO', icon: DollarSign, color: 'text-emerald-300', description: 'Finance and billing access' },
  { value: 'cro', label: 'CRO', icon: Briefcase, color: 'text-orange-300', description: 'Revenue and release operations access' },
  { value: 'cco', label: 'CCO', icon: Shield, color: 'text-rose-300', description: 'Compliance and queue oversight access' },
  { value: 'admin', label: 'Admin', icon: Shield, color: 'text-[#0070f3]', description: 'Full operations access' },
  { value: 'qc_officer', label: 'QC Officer', icon: ClipboardCheck, color: 'text-amber-400', description: 'Release review only' },
  { value: 'support_agent', label: 'Support Agent', icon: Headphones, color: 'text-emerald-400', description: 'Ticket and billing support access' }
];

export default function AdminStaff() {
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    loadStaff();
  }, []);

  const loadStaff = async () => {
    try {
      const { data } = await adminAPI.getStaff();
      setStaff(data);
    } catch (err) {
      console.error('Failed to load staff:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async () => {
    setError('');
    
    if (!name.trim() || !email.trim() || !password.trim() || !role) {
      setError('All fields are required');
      return;
    }

    if (password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }

    setSubmitting(true);
    try {
      await adminAPI.createStaff({ name, email, password, role });
      setCreateOpen(false);
      setName('');
      setEmail('');
      setPassword('');
      setRole('');
      loadStaff();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to create staff member');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (userId) => {
    if (!window.confirm('Are you sure you want to remove this staff member?')) return;
    
    try {
      await adminAPI.deleteStaff(userId);
      loadStaff();
    } catch (err) {
      console.error('Failed to delete staff:', err);
    }
  };

  const getRoleConfig = (roleValue) => {
    if (roleValue === 'owner') {
      return { label: 'Owner', icon: Crown, color: 'text-amber-400', description: 'Full power' };
    }
    return internalRoles.find(r => r.value === roleValue) || internalRoles[0];
  };

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-purple-500/20 flex items-center justify-center">
              <Users className="w-5 h-5 text-purple-400" />
            </div>
            <div>
              <h1 className="font-unbounded text-2xl font-bold text-white" data-testid="admin-staff-title">
                Staff Management
              </h1>
              <p className="text-gray-400 text-sm">
                Manage internal staff accounts and roles
              </p>
            </div>
          </div>

          <Dialog open={createOpen} onOpenChange={setCreateOpen}>
            <DialogTrigger asChild>
              <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white" data-testid="add-staff-btn">
                <UserPlus className="w-4 h-4 mr-2" />
                Add Staff Member
              </Button>
            </DialogTrigger>
            <DialogContent className="bg-surface border-white/10">
              <DialogHeader>
                <DialogTitle className="text-white">Add Staff Member</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 mt-4">
                {error && (
                  <div className="p-3 rounded bg-red-500/10 border border-red-500/50 text-red-400 text-sm">
                    {error}
                  </div>
                )}

                <div>
                  <Label className="text-gray-300">Full Name</Label>
                  <Input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="John Doe"
                    className="mt-1 bg-surface-elevated border-white/10 text-white"
                    data-testid="staff-name"
                  />
                </div>

                <div>
                  <Label className="text-gray-300">Email</Label>
                  <Input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="john@therecordbase.com"
                    className="mt-1 bg-surface-elevated border-white/10 text-white"
                    data-testid="staff-email"
                  />
                </div>

                <div>
                  <Label className="text-gray-300">Password</Label>
                  <Input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="mt-1 bg-surface-elevated border-white/10 text-white"
                    data-testid="staff-password"
                  />
                  <p className="text-xs text-gray-500 mt-1">Minimum 8 characters</p>
                </div>

                <div>
                  <Label className="text-gray-300">Role</Label>
                  <Select value={role} onValueChange={setRole}>
                    <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white" data-testid="staff-role">
                      <SelectValue placeholder="Select role" />
                    </SelectTrigger>
                    <SelectContent className="bg-surface border-white/10">
                      {internalRoles.map((r) => {
                        const Icon = r.icon;
                        return (
                          <SelectItem key={r.value} value={r.value} className="text-white">
                            <div className="flex items-center gap-2">
                              <Icon className={`w-4 h-4 ${r.color}`} />
                              <span>{r.label}</span>
                            </div>
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                  {role && (
                    <p className="text-xs text-gray-500 mt-1">
                      {getRoleConfig(role).description}
                    </p>
                  )}
                </div>

                <Button
                  onClick={handleCreate}
                  disabled={submitting}
                  className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white"
                  data-testid="create-staff-btn"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Creating...
                    </>
                  ) : (
                    'Create Staff Account'
                  )}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        {/* Role Descriptions */}
        <div className="grid sm:grid-cols-3 gap-4 mb-8">
          {internalRoles.map((r) => {
            const Icon = r.icon;
            return (
              <div key={r.value} className="p-4 rounded-lg bg-surface border border-white/10">
                <div className="flex items-center gap-3 mb-2">
                  <div className={`w-8 h-8 rounded-full ${r.color.replace('text-', 'bg-')}/20 flex items-center justify-center`}>
                    <Icon className={`w-4 h-4 ${r.color}`} />
                  </div>
                  <span className={`font-medium ${r.color}`}>{r.label}</span>
                </div>
                <p className="text-sm text-gray-400">{r.description}</p>
              </div>
            );
          })}
        </div>

        {/* Staff List */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
          </div>
        ) : staff.length === 0 ? (
          <div className="text-center py-20">
            <Users className="w-16 h-16 text-gray-600 mx-auto mb-4" />
            <h3 className="text-xl font-semibold text-white mb-2">No staff members</h3>
            <p className="text-gray-400">Add staff members to help manage the platform</p>
          </div>
        ) : (
          <div className="rounded-lg bg-surface border border-white/10 overflow-hidden">
            <table className="w-full">
              <thead>
                <tr className="border-b border-white/10">
                  <th className="text-left p-4 text-gray-400 font-medium text-sm">Name</th>
                  <th className="text-left p-4 text-gray-400 font-medium text-sm">Email</th>
                  <th className="text-left p-4 text-gray-400 font-medium text-sm">Role</th>
                  <th className="text-left p-4 text-gray-400 font-medium text-sm">Created</th>
                  <th className="text-right p-4 text-gray-400 font-medium text-sm">Actions</th>
                </tr>
              </thead>
              <tbody>
                {staff.map((member, i) => {
                  const roleConfig = getRoleConfig(member.role);
                  const Icon = roleConfig.icon;
                  const isOwner = member.role === 'owner';

                  return (
                    <motion.tr
                      key={member.id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ delay: i * 0.03 }}
                      className="border-b border-white/5"
                      data-testid={`staff-row-${member.id}`}
                    >
                      <td className="p-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-[#0070f3]/20 flex items-center justify-center">
                            <span className="text-[#0070f3] font-semibold text-sm">
                              {member.name?.charAt(0)?.toUpperCase() || 'U'}
                            </span>
                          </div>
                          <span className="text-white font-medium">{member.name}</span>
                        </div>
                      </td>
                      <td className="p-4 text-gray-400">{member.email}</td>
                      <td className="p-4">
                        <span className={`flex items-center gap-2 ${roleConfig.color}`}>
                          <Icon className="w-4 h-4" />
                          {roleConfig.label}
                        </span>
                      </td>
                      <td className="p-4 text-gray-400 text-sm">
                        {new Date(member.created_at).toLocaleDateString()}
                      </td>
                      <td className="p-4 text-right">
                        {!isOwner && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDelete(member.id)}
                            className="text-red-400 hover:text-red-300 hover:bg-red-500/10"
                            data-testid={`delete-staff-${member.id}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        )}
                      </td>
                    </motion.tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Layout>
  );
}
