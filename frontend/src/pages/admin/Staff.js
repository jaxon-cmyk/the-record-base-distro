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
  ClipboardCheck, Headphones, Trash2, Briefcase, Megaphone, DollarSign, Settings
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

const adminToolGroups = [
  {
    label: 'Operations',
    tools: [
      { value: 'boardroom', label: 'Boardroom' },
      { value: 'needs_attention', label: 'Needs Attention' },
      { value: 'queue', label: 'Queue + Risk Queue' },
      { value: 'release_manager', label: 'Releases + Catalog Import' },
      { value: 'presaves', label: 'Presaves' },
      { value: 'takedowns', label: 'Takedowns' },
      { value: 'export', label: 'Export' },
      { value: 'ddex', label: 'DDEX' },
      { value: 'special_access', label: 'Special Access' },
      { value: 'staff_helper', label: 'Staff Helper' },
      { value: 'lyrics', label: 'Lyrics' },
    ],
  },
  {
    label: 'Finance + Security',
    tools: [
      { value: 'bank', label: 'Bank' },
      { value: 'billing', label: 'Billing' },
      { value: 'compliance', label: 'Compliance' },
      { value: 'content_id', label: 'Content ID Apps' },
      { value: 'acrcloud', label: 'ACRCloud Scanner' },
      { value: 'mfeb', label: 'MFEB' },
      { value: 'owner_vault', label: 'Owner Area' },
    ],
  },
  {
    label: 'Publishing + People',
    tools: [
      { value: 'partners', label: 'Plans' },
      { value: 'developer', label: 'Developer Keys' },
      { value: 'careers', label: 'Careers' },
      { value: 'news', label: 'News + Added Updates' },
      { value: 'social', label: 'TRB Social' },
      { value: 'roadmap', label: 'Roadmap' },
      { value: 'marketing', label: 'Marketing' },
      { value: 'calendar', label: 'Booking Calendar' },
      { value: 'our_designs', label: 'OurDesigns' },
      { value: 'artist_awards', label: 'Artist Awards' },
      { value: 'affiliates', label: 'Affiliates' },
      { value: 'demo_accounts', label: 'Demo Accounts' },
      { value: 'help_articles', label: 'Articles' },
      { value: 'legal', label: 'Legal' },
      { value: 'staff', label: 'Staff Management' },
      { value: 'staff_help', label: 'Staff Help' },
      { value: 'site_staff', label: 'Public Staff' },
      { value: 'account_managers', label: 'Account Managers' },
      { value: 'tickets', label: 'Tickets' },
      { value: 'users_admin', label: 'Users' },
      { value: 'enterprise_access', label: 'Enterprise Access Portals' },
    ],
  },
];

function ToolAccessPicker({ selectedPermissions, onToggle }) {
  return (
    <div className="space-y-4">
      {adminToolGroups.map((group) => (
        <div key={group.label} className="rounded-lg border border-white/10 bg-white/[0.03] p-3">
          <p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-gray-400">{group.label}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {group.tools.map((tool) => (
              <label key={tool.value} className="flex min-h-10 items-center gap-3 rounded-md border border-white/10 bg-black/20 px-3 py-2 text-sm text-gray-200">
                <input
                  type="checkbox"
                  checked={selectedPermissions.includes(tool.value)}
                  onChange={() => onToggle(tool.value)}
                  className="h-4 w-4 rounded border-white/20 bg-surface-elevated accent-[#0070f3]"
                />
                <span>{tool.label}</span>
              </label>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function AdminStaff() {
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('');
  const [customAccess, setCustomAccess] = useState(false);
  const [customRoleName, setCustomRoleName] = useState('');
  const [selectedPermissions, setSelectedPermissions] = useState([]);
  const [editingMember, setEditingMember] = useState(null);
  const [editCustomAccess, setEditCustomAccess] = useState(false);
  const [editCustomRoleName, setEditCustomRoleName] = useState('');
  const [editPermissions, setEditPermissions] = useState([]);
  const [savingPermissions, setSavingPermissions] = useState(false);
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
    if (customAccess && selectedPermissions.length === 0) {
      setError('Choose at least one tool for custom access');
      return;
    }

    setSubmitting(true);
    try {
      await adminAPI.createStaff({
        name,
        email,
        password,
        role,
        custom_admin_permissions_enabled: customAccess,
        admin_permissions: customAccess ? selectedPermissions : [],
        staff_helper_enabled: !customAccess || selectedPermissions.includes('staff_helper'),
        custom_staff_role_name: customAccess ? customRoleName : '',
      });
      setCreateOpen(false);
      setName('');
      setEmail('');
      setPassword('');
      setRole('');
      setCustomAccess(false);
      setCustomRoleName('');
      setSelectedPermissions([]);
      loadStaff();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to create staff member');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleCreatePermission = (permission) => {
    setSelectedPermissions((current) => (
      current.includes(permission)
        ? current.filter((item) => item !== permission)
        : [...current, permission]
    ));
  };

  const toggleEditPermission = (permission) => {
    setEditPermissions((current) => (
      current.includes(permission)
        ? current.filter((item) => item !== permission)
        : [...current, permission]
    ));
  };

  const openPermissionEditor = (member) => {
    setError('');
    setEditingMember(member);
    setEditCustomAccess(Boolean(member.custom_admin_permissions_enabled));
    setEditCustomRoleName(member.custom_staff_role_name || '');
    const permissions = Array.isArray(member.admin_permissions) ? member.admin_permissions : [];
    setEditPermissions(member.staff_helper_enabled === false || permissions.includes('staff_helper') ? permissions : [...permissions, 'staff_helper']);
  };

  const handleSavePermissions = async () => {
    if (!editingMember) return;
    setError('');
    if (editCustomAccess && editPermissions.length === 0) {
      setError('Choose at least one tool for custom access');
      return;
    }
    setSavingPermissions(true);
    try {
      await adminAPI.updateStaffPermissions(editingMember.id, {
        custom_admin_permissions_enabled: editCustomAccess,
        admin_permissions: editCustomAccess ? editPermissions : [],
        staff_helper_enabled: !editCustomAccess || editPermissions.includes('staff_helper'),
        custom_staff_role_name: editCustomAccess ? editCustomRoleName : '',
      });
      setEditingMember(null);
      loadStaff();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to update staff permissions');
    } finally {
      setSavingPermissions(false);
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
            <DialogContent className="max-w-3xl bg-surface border-white/10">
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

                <div className="rounded-lg border border-white/10 bg-white/[0.03] p-4">
                  <label className="flex items-center gap-3 text-sm font-medium text-white">
                    <input
                      type="checkbox"
                      checked={customAccess}
                      onChange={(e) => {
                        setCustomAccess(e.target.checked);
                        if (e.target.checked && !selectedPermissions.includes('staff_helper')) {
                          setSelectedPermissions((current) => [...current, 'staff_helper']);
                        }
                      }}
                      className="h-4 w-4 rounded border-white/20 bg-surface-elevated accent-[#0070f3]"
                    />
                    Custom tool access
                  </label>
                  <p className="mt-1 text-xs text-gray-500">
                    When enabled, this staff member can only open the tools selected below.
                  </p>
                  {customAccess && (
                    <div className="mt-4 space-y-4">
                      <div>
                        <Label className="text-gray-300">Custom Role Label</Label>
                        <Input
                          value={customRoleName}
                          onChange={(e) => setCustomRoleName(e.target.value)}
                          placeholder="Catalog Reviewer"
                          className="mt-1 bg-surface-elevated border-white/10 text-white"
                        />
                      </div>
                      <ToolAccessPicker selectedPermissions={selectedPermissions} onToggle={toggleCreatePermission} />
                    </div>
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

        <Dialog open={Boolean(editingMember)} onOpenChange={(open) => !open && setEditingMember(null)}>
          <DialogContent className="max-w-3xl bg-surface border-white/10">
            <DialogHeader>
              <DialogTitle className="text-white">Tool Access</DialogTitle>
            </DialogHeader>
            {error && (
              <div className="p-3 rounded bg-red-500/10 border border-red-500/50 text-red-400 text-sm">
                {error}
              </div>
            )}
            <div className="space-y-4">
              <div>
                <p className="text-sm font-medium text-white">{editingMember?.name}</p>
                <p className="text-xs text-gray-500">{editingMember?.email}</p>
              </div>
              <label className="flex items-center gap-3 text-sm font-medium text-white">
                <input
                  type="checkbox"
                  checked={editCustomAccess}
                  onChange={(e) => {
                    setEditCustomAccess(e.target.checked);
                    if (e.target.checked && !editPermissions.includes('staff_helper')) {
                      setEditPermissions((current) => [...current, 'staff_helper']);
                    }
                  }}
                  className="h-4 w-4 rounded border-white/20 bg-surface-elevated accent-[#0070f3]"
                />
                Use custom tool access
              </label>
              {editCustomAccess && (
                <>
                  <div>
                    <Label className="text-gray-300">Custom Role Label</Label>
                    <Input
                      value={editCustomRoleName}
                      onChange={(e) => setEditCustomRoleName(e.target.value)}
                      placeholder="Catalog Reviewer"
                      className="mt-1 bg-surface-elevated border-white/10 text-white"
                    />
                  </div>
                  <ToolAccessPicker selectedPermissions={editPermissions} onToggle={toggleEditPermission} />
                </>
              )}
              <Button
                onClick={handleSavePermissions}
                disabled={savingPermissions}
                className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white"
              >
                {savingPermissions ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Saving...
                  </>
                ) : (
                  'Save Tool Access'
                )}
              </Button>
            </div>
          </DialogContent>
        </Dialog>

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
                  const hasCustomAccess = Boolean(member.custom_admin_permissions_enabled);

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
                          {hasCustomAccess ? (member.custom_staff_role_name || 'Custom Access') : roleConfig.label}
                        </span>
                        {hasCustomAccess && (
                          <p className="mt-1 text-xs text-gray-500">
                            {(member.admin_permissions || []).length} selected tools
                          </p>
                        )}
                      </td>
                      <td className="p-4 text-gray-400 text-sm">
                        {new Date(member.created_at).toLocaleDateString()}
                      </td>
                      <td className="p-4 text-right">
                        {!isOwner && (
                          <div className="flex justify-end gap-2">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => openPermissionEditor(member)}
                              className="text-gray-300 hover:text-white hover:bg-white/10"
                              data-testid={`edit-staff-access-${member.id}`}
                            >
                              <Settings className="w-4 h-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDelete(member.id)}
                              className="text-red-400 hover:text-red-300 hover:bg-red-500/10"
                              data-testid={`delete-staff-${member.id}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </div>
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
