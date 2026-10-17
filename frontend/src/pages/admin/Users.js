import UserEmailComposer from '../../components/UserEmailComposer';
import AdminUserCasesPanel from '../../components/AdminUserCasesPanel';
import { useState, useEffect } from 'react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue
} from '../../components/ui/select';
import { Switch } from '../../components/ui/switch';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle
} from '../../components/ui/dialog';
import {
  Users2, Search, Loader2, Check, Shield, Crown, Mic2, Eye, 
  Building2, Headphones, UserCog, Ban, DollarSign, Trash2, FileSignature, Clock3, MailCheck, ShieldAlert, LogIn, KeyRound
} from 'lucide-react';
import { motion } from 'framer-motion';

const planOptions = [
  { value: 'artist', label: 'Artist', color: 'text-gray-300', bg: 'bg-gray-500/20' },
  { value: 'musician', label: 'Musician', color: 'text-sky-300', bg: 'bg-sky-500/20' },
  { value: 'trb_core', label: 'TRB Core', color: 'text-emerald-300', bg: 'bg-emerald-500/20' },
  { value: 'trb_grow', label: 'TRB Grow', color: 'text-lime-300', bg: 'bg-lime-500/20' },
  { value: 'trb_select', label: 'TRB Select', color: 'text-[#9fc8ff]', bg: 'bg-[#0070f3]/20' },
  { value: 'musician_pro', label: 'Musician Pro', color: 'text-violet-300', bg: 'bg-violet-500/20' },
  { value: 'label', label: 'Label', color: 'text-[#0070f3]', bg: 'bg-[#0070f3]/20' },
  { value: 'api_portal', label: 'API Portal', color: 'text-cyan-300', bg: 'bg-cyan-500/20' },
  { value: 'enterprise', label: 'Enterprise', color: 'text-amber-400', bg: 'bg-amber-500/20' },
  { value: 'partner', label: 'Partner', color: 'text-purple-400', bg: 'bg-purple-500/20' },
  { value: 'manager', label: 'Artist+', color: 'text-cyan-400', bg: 'bg-cyan-500/20' },
  { value: 'growth', label: 'Growth', color: 'text-violet-300', bg: 'bg-violet-500/20' },
];

const roleOptions = [
  { value: 'owner', label: 'Owner / Chairman' },
  { value: 'coo', label: 'COO / Vice Chairman' },
  { value: 'cao', label: 'CAO' },
  { value: 'aceo', label: 'ACEO' },
  { value: 'acoo', label: 'ACOO' },
  { value: 'cmo', label: 'CMO' },
  { value: 'cto', label: 'CTO' },
  { value: 'cfo', label: 'CFO' },
  { value: 'cro', label: 'CRO' },
  { value: 'cco', label: 'CCO' },
  { value: 'label_owner', label: 'Label Owner' },
  { value: 'label_manager', label: 'Label Manager' },
  { value: 'artist', label: 'Artist' },
  { value: 'viewer', label: 'Viewer' },
  { value: 'admin', label: 'Admin (Internal)' },
  { value: 'qc_officer', label: 'QC Officer (Internal)' },
  { value: 'support_agent', label: 'Support Agent (Internal)' },
];

const internalRoles = ['owner', 'coo', 'cao', 'aceo', 'acoo', 'cmo', 'cto', 'cfo', 'cro', 'cco', 'admin', 'qc_officer', 'support_agent'];

const departmentOptions = [
  'Boardroom',
  'Operations',
  'Administration',
  'Executive Office',
  'Marketing',
  'Technology',
  'Finance',
  'Revenue',
  'Compliance',
  'Distribution',
  'Support',
  'Label',
  'Management',
  'Partnerships',
  'Artist',
  'Viewer',
  'General',
];

const partnerTypeOptions = [
  { value: 'artist', label: 'Artist' },
  { value: 'producer', label: 'Producer' },
  { value: 'manager', label: 'Manager' },
  { value: 'label', label: 'Label / Imprint' },
  { value: 'collective', label: 'Collective' },
  { value: 'creator', label: 'Creator' },
  { value: 'other', label: 'Other' },
];

const accountPriorityOptions = [
  { value: 'default', label: 'Default', description: 'Shows no account badge and uses normal queue ordering.' },
  { value: 'priority', label: 'Priority Account', description: 'Moves this account above default accounts in queue.' },
  { value: 'vip', label: 'Priority VIP', description: 'Front of the line, above Priority accounts.' },
];

const roleDefaults = {
  owner: { power_level: 10, seat_title: 'Chairman', seat_department: 'Boardroom' },
  coo: { power_level: 9, seat_title: 'Vice Chairman', seat_department: 'Operations' },
  cao: { power_level: 8, seat_title: 'Chief Administrative Officer', seat_department: 'Administration' },
  aceo: { power_level: 8, seat_title: 'Assistant Chief Executive Officer', seat_department: 'Executive Office' },
  acoo: { power_level: 8, seat_title: 'Assistant Chief Operating Officer', seat_department: 'Operations' },
  cmo: { power_level: 7, seat_title: 'Chief Marketing Officer', seat_department: 'Marketing' },
  cto: { power_level: 7, seat_title: 'Chief Technology Officer', seat_department: 'Technology' },
  cfo: { power_level: 7, seat_title: 'Chief Financial Officer', seat_department: 'Finance' },
  cro: { power_level: 7, seat_title: 'Chief Revenue Officer', seat_department: 'Revenue' },
  cco: { power_level: 7, seat_title: 'Chief Compliance Officer', seat_department: 'Compliance' },
  admin: { power_level: 6, seat_title: 'Operations Administrator', seat_department: 'Operations' },
  qc_officer: { power_level: 5, seat_title: 'Quality Control Officer', seat_department: 'Distribution' },
  support_agent: { power_level: 4, seat_title: 'Support Agent', seat_department: 'Support' },
  label_owner: { power_level: 3, seat_title: 'Label Owner', seat_department: 'Label' },
  label_manager: { power_level: 2, seat_title: 'Label Manager', seat_department: 'Label' },
  partner: { power_level: 2, seat_title: 'Partner', seat_department: 'Partnerships' },
  artist: { power_level: 1, seat_title: 'Artist', seat_department: 'Artist' },
  viewer: { power_level: 0, seat_title: 'Viewer', seat_department: 'Viewer' },
};

const roleIcon = (role) => {
  switch(role) {
    case 'owner': return Crown;
    case 'coo': return Crown;
    case 'admin': return Shield;
    case 'label_owner': return Building2;
    case 'label_manager': return UserCog;
    case 'qc_officer': return Headphones;
    case 'cfo': return DollarSign;
    case 'cto': return Shield;
    case 'cco': return Shield;
    case 'artist': return Mic2;
    case 'viewer': return Eye;
    default: return Users2;
  }
};

const formatDateTime = (value) => {
  if (!value) return 'Not recorded';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
};

const displayValue = (value) => {
  if (value === true) return 'Yes';
  if (value === false) return 'No';
  return value || 'Not recorded';
};

const formatBanCountdown = (bannedUntil) => {
  if (!bannedUntil) return 'Permanent';
  const end = new Date(bannedUntil).getTime();
  if (Number.isNaN(end)) return bannedUntil;
  const remaining = end - Date.now();
  if (remaining <= 0) return 'Expired';
  const totalMinutes = Math.ceil(remaining / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
};

export default function AdminUsers() {
  const [emailUser, setEmailUser] = useState(null);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterPlan, setFilterPlan] = useState('all');
  const [editUser, setEditUser] = useState(null);
  const [editUserTab, setEditUserTab] = useState('account');
  const [editPlan, setEditPlan] = useState('');
  const [editPlanTouched, setEditPlanTouched] = useState(false);
  const [editRole, setEditRole] = useState('');
  const [editPowerLevel, setEditPowerLevel] = useState(0);
  const [editSeatTitle, setEditSeatTitle] = useState('');
  const [editSeatDepartment, setEditSeatDepartment] = useState('');
  const [editSeatStatus, setEditSeatStatus] = useState('active');
  const [teamAccessEnabled, setTeamAccessEnabled] = useState(false);
  const [bulkUploadEnabled, setBulkUploadEnabled] = useState(false);
  const [appleMotionArtworkEnabled, setAppleMotionArtworkEnabled] = useState(false);
  const [aiMasteringEnabled, setAiMasteringEnabled] = useState(false);
  const [youtubeContentIdBlocked, setYoutubeContentIdBlocked] = useState(false);
  const [additionalDeliveryBlocked, setAdditionalDeliveryBlocked] = useState(false);
  const [paypalPayoutEnabled, setPaypalPayoutEnabled] = useState(false);
  const [w9Verified, setW9Verified] = useState(false);
  const [partnerRecordLabelName, setPartnerRecordLabelName] = useState('');
  const [partnerArtistType, setPartnerArtistType] = useState('artist');
  const [partnerReviewLaneEnabled, setPartnerReviewLaneEnabled] = useState(true);
  const [partnerLabelToolsEnabled, setPartnerLabelToolsEnabled] = useState(false);
  const [partnerPrioritySupportEnabled, setPartnerPrioritySupportEnabled] = useState(true);
  const [accountPriorityLevel, setAccountPriorityLevel] = useState('default');
  const [saving, setSaving] = useState(false);
  const [banUserRecord, setBanUserRecord] = useState(null);
  const [banDuration, setBanDuration] = useState('30');
  const [banReason, setBanReason] = useState('');
  const [banSaving, setBanSaving] = useState(false);
  const [banResult, setBanResult] = useState(null);
  const [manualReviewUserRecord, setManualReviewUserRecord] = useState(null);
  const [manualReviewReason, setManualReviewReason] = useState('');
  const [manualReviewSaving, setManualReviewSaving] = useState(false);
  const [manualReviewResult, setManualReviewResult] = useState(null);
  const [deleteUserRecord, setDeleteUserRecord] = useState(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteSaving, setDeleteSaving] = useState(false);
  const [cancelSaving, setCancelSaving] = useState(false);
  const [tosUserRecord, setTosUserRecord] = useState(null);
  const [tosSigning, setTosSigning] = useState(null);
  const [tosLoading, setTosLoading] = useState(false);
  const [tosDob, setTosDob] = useState('');
  const [tosSaving, setTosSaving] = useState(false);
  const [tosSaveResult, setTosSaveResult] = useState(null);
  const [ageCheckSavingId, setAgeCheckSavingId] = useState(null);
  const [ageCheckResult, setAgeCheckResult] = useState(null);
  const [ageStatusUserRecord, setAgeStatusUserRecord] = useState(null);
  const [ageStatusValue, setAgeStatusValue] = useState('approved');
  const [ageStatusReason, setAgeStatusReason] = useState('');
  const [ageStatusSaving, setAgeStatusSaving] = useState(false);
  const [ageStatusResult, setAgeStatusResult] = useState(null);
  const [impersonatingId, setImpersonatingId] = useState(null);
  const [impersonationResult, setImpersonationResult] = useState(null);
  const [mfaResettingId, setMfaResettingId] = useState(null);
  const [mfaResetResult, setMfaResetResult] = useState(null);

  useEffect(() => {
    loadUsers();
  }, []);

  const loadUsers = async () => {
    try {
      const { data } = await adminAPI.getUsers();
      setUsers(data);
    } catch (err) {
      console.error('Failed to load users:', err);
    } finally {
      setLoading(false);
    }
  };

  const openEdit = (user) => {
    setEditUser(user);
    setEditUserTab('account');
    setEditPlan(user.plan || user.active_paid_plan || 'artist');
    setEditPlanTouched(false);
    setEditRole(user.role || 'artist');
    const defaults = roleDefaults[user.role] || roleDefaults.artist;
    setEditPowerLevel(Number.isFinite(Number(user.power_level)) ? Number(user.power_level) : defaults.power_level);
    setEditSeatTitle(user.seat_title || defaults.seat_title);
    setEditSeatDepartment(user.seat_department || defaults.seat_department);
    setEditSeatStatus(user.seat_status || 'active');
    setTeamAccessEnabled(!!user.team_access_enabled);
    setBulkUploadEnabled(!!user.bulk_upload_enabled);
    setAppleMotionArtworkEnabled(!!user.apple_motion_artwork_enabled);
    setAiMasteringEnabled(!!user.ai_mastering_enabled);
    setYoutubeContentIdBlocked(!!user.youtube_content_id_blocked);
    setAdditionalDeliveryBlocked(!!user.additional_delivery_blocked);
    setPaypalPayoutEnabled(!!user.paypal_payout_enabled);
    setW9Verified(!!user.w9_verified);
    setPartnerRecordLabelName(user.label_name || '');
    setPartnerArtistType(
      partnerTypeOptions.some((option) => option.value === user.partner_artist_type)
        ? user.partner_artist_type
        : 'artist'
    );
    setPartnerReviewLaneEnabled(user.partner_review_lane_enabled !== false);
    setPartnerLabelToolsEnabled(!!user.partner_label_tools_enabled);
    setPartnerPrioritySupportEnabled(user.partner_priority_support_enabled !== false);
    setAccountPriorityLevel(
      accountPriorityOptions.some((option) => option.value === user.account_priority_level)
        ? user.account_priority_level
        : 'default'
    );
  };

  const handleSave = async () => {
    if (!editUser) return;
    setSaving(true);
    try {
      const payload = {
        team_access_enabled: teamAccessEnabled,
        bulk_upload_enabled: bulkUploadEnabled,
        apple_motion_artwork_enabled: appleMotionArtworkEnabled,
        ai_mastering_enabled: aiMasteringEnabled,
        youtube_content_id_blocked: youtubeContentIdBlocked,
        additional_delivery_blocked: additionalDeliveryBlocked,
        w9_verified: w9Verified,
        account_priority_level: accountPriorityLevel,
        paypal_payout_enabled: paypalPayoutEnabled,
      };
      const originalDefaults = roleDefaults[editUser.role] || roleDefaults.artist;
      const originalPowerLevel = Number.isFinite(Number(editUser.power_level)) ? Number(editUser.power_level) : originalDefaults.power_level;
      const originalSeatTitle = editUser.seat_title || originalDefaults.seat_title;
      const originalSeatDepartment = editUser.seat_department || originalDefaults.seat_department;
      const originalSeatStatus = editUser.seat_status || 'active';
      if (editRole !== (editUser.role || 'artist')) payload.role = editRole;
      if (editPowerLevel !== originalPowerLevel) payload.power_level = editPowerLevel;
      if (editSeatTitle !== originalSeatTitle) payload.seat_title = editSeatTitle;
      if (editSeatDepartment !== originalSeatDepartment) payload.seat_department = editSeatDepartment;
      if (editSeatStatus !== originalSeatStatus) payload.seat_status = editSeatStatus;
      if (editPlanTouched) {
        payload.plan = editPlan;
      }
      if (editPlan === 'partner') {
        Object.assign(payload, {
          label_name: partnerRecordLabelName,
          partner_artist_type: partnerArtistType,
          partner_review_lane_enabled: partnerReviewLaneEnabled,
          partner_label_tools_enabled: partnerLabelToolsEnabled,
          partner_priority_support_enabled: partnerPrioritySupportEnabled,
        });
      }
      await adminAPI.updateUser(editUser.id, payload);
      setEditUser(null);
      loadUsers();
    } catch (err) {
      console.error('Failed to update user:', err);
    } finally {
      setSaving(false);
    }
  };

  const openBanDialog = (user) => {
    setBanUserRecord(user);
    setBanDuration(user?.banned_at ? 'permanent' : '30');
    setBanReason(user?.banned_reason || 'Copyright or policy violation');
    setBanResult(null);
  };

  const openManualReviewDialog = (user) => {
    setManualReviewUserRecord(user);
    setManualReviewReason(user?.manual_review_reason || 'We are checking account details and recent activity before we move forward.');
    setManualReviewResult(null);
  };

  const openTosDialog = async (user) => {
    setTosUserRecord(user);
    setTosSigning(null);
    setTosDob('');
    setTosSaveResult(null);
    setTosLoading(true);
    try {
      const { data } = await adminAPI.getUserTosSigning(user.id);
      setTosSigning(data);
      setTosDob(data?.user?.dob || '');
    } catch (err) {
      console.error('Failed to load TOS signing:', err);
      setTosSigning({
        error: err.response?.data?.detail || 'Failed to load TOS signing details.',
      });
    } finally {
      setTosLoading(false);
    }
  };

  const handleSaveTosDob = async () => {
    if (!tosUserRecord) return;
    setTosSaving(true);
    setTosSaveResult(null);
    try {
      await adminAPI.updateUserTosSigning(tosUserRecord.id, { dob: tosDob });
      const { data } = await adminAPI.getUserTosSigning(tosUserRecord.id);
      setTosSigning(data);
      setTosDob(data?.user?.dob || '');
      setTosSaveResult({ message: 'Date of birth updated.' });
      await loadUsers();
    } catch (err) {
      console.error('Failed to update TOS DOB:', err);
      setTosSaveResult({
        error: err.response?.data?.detail || 'Failed to update date of birth.',
      });
    } finally {
      setTosSaving(false);
    }
  };

  const handleBan = async () => {
    if (!banUserRecord) return;
    setBanSaving(true);
    try {
      const { data } = await adminAPI.banUser(banUserRecord.id, {
        duration_days: banDuration === 'permanent' ? null : Number(banDuration),
        reason: banReason,
      });
      setBanResult(data || {});
      await loadUsers();
    } catch (err) {
      console.error('Failed to ban user:', err);
      setBanResult({
        error: err.response?.data?.detail || 'Failed to ban user.',
      });
    } finally {
      setBanSaving(false);
    }
  };

  const handleUnban = async (user) => {
    setBanSaving(true);
    try {
      await adminAPI.unbanUser(user.id);
      await loadUsers();
    } catch (err) {
      console.error('Failed to unban user:', err);
    } finally {
      setBanSaving(false);
    }
  };

  const handleManualReview = async () => {
    if (!manualReviewUserRecord) return;
    setManualReviewSaving(true);
    try {
      const { data } = await adminAPI.initiateManualReview(manualReviewUserRecord.id, {
        reason: manualReviewReason,
      });
      setManualReviewResult(data || {});
      await loadUsers();
    } catch (err) {
      console.error('Failed to start manual review:', err);
      setManualReviewResult({
        error: err.response?.data?.detail || 'Failed to start manual review.',
      });
    } finally {
      setManualReviewSaving(false);
    }
  };

  const handleClearManualReview = async () => {
    if (!manualReviewUserRecord) return;
    setManualReviewSaving(true);
    try {
      await adminAPI.clearManualReview(manualReviewUserRecord.id);
      setManualReviewResult({ cleared: true });
      await loadUsers();
    } catch (err) {
      console.error('Failed to clear manual review:', err);
      setManualReviewResult({
        error: err.response?.data?.detail || 'Failed to clear manual review.',
      });
    } finally {
      setManualReviewSaving(false);
    }
  };

  const handleForceAgeCheck = async (user) => {
    if (!user?.id) return;
    if (!window.confirm(`Force ${user.name || user.email} to complete age verification before using the portal?`)) return;
    setAgeCheckSavingId(user.id);
    setAgeCheckResult(null);
    try {
      const { data } = await adminAPI.forceAgeCheck(user.id);
      setAgeCheckResult({
        user_id: user.id,
        message: data?.message || 'Age verification required.',
        url: data?.url || data?.signup_kyc?.session_url,
      });
      await loadUsers();
    } catch (err) {
      console.error('Failed to force age check:', err);
      setAgeCheckResult({
        user_id: user.id,
        error: err.response?.data?.detail || 'Failed to force age verification.',
      });
    } finally {
      setAgeCheckSavingId(null);
    }
  };

  const openAgeStatusDialog = (user) => {
    setAgeStatusUserRecord(user);
    const current = String(user?.signup_kyc_status || '').toLowerCase();
    setAgeStatusValue(current === 'approved' ? 'approved' : current === 'in_review' ? 'in_review' : current === 'declined' ? 'denied' : 'approved');
    setAgeStatusReason('');
    setAgeStatusResult(null);
  };

  const handleUpdateAgeStatus = async () => {
    if (!ageStatusUserRecord) return;
    setAgeStatusSaving(true);
    setAgeStatusResult(null);
    try {
      const { data } = await adminAPI.updateAgeVerificationStatus(ageStatusUserRecord.id, {
        status: ageStatusValue,
        reason: ageStatusReason || undefined,
      });
      setAgeStatusResult(data || { message: 'Age verification status updated.' });
      await loadUsers();
    } catch (err) {
      console.error('Failed to update age verification status:', err);
      setAgeStatusResult({
        error: err.response?.data?.detail || 'Failed to update age verification status.',
      });
    } finally {
      setAgeStatusSaving(false);
    }
  };

  const openDeleteDialog = (user) => {
    setDeleteUserRecord(user);
    setDeleteReason('');
  };

  const handleDeleteUser = async () => {
    if (!deleteUserRecord) return;
    setDeleteSaving(true);
    try {
      await adminAPI.deleteUser(deleteUserRecord.id, {
        reason: deleteReason || undefined,
      });
      setDeleteUserRecord(null);
      setDeleteReason('');
      await loadUsers();
    } catch (err) {
      console.error('Failed to delete user:', err);
    } finally {
      setDeleteSaving(false);
    }
  };

  const handleCancelSubscription = async () => {
    if (!editUser) return;
    if (!window.confirm(`Cancel ${editUser.name || editUser.email}'s subscription and move them to Artist immediately?`)) return;
    setCancelSaving(true);
    try {
      await adminAPI.cancelUserSubscription(editUser.id, {
        reason: 'Canceled by admin from user management',
      });
      await loadUsers();
      setEditUser(null);
    } catch (err) {
      console.error('Failed to cancel subscription:', err);
    } finally {
      setCancelSaving(false);
    }
  };

  const handleImpersonate = async (user) => {
    if (!user?.id) return;
    const displayName = user.name || user.artist_name || user.label_name || user.email;
    if (!window.confirm(`Act as ${displayName}? You will be signed into their account until you return to the owner account.`)) return;
    setImpersonatingId(user.id);
    setImpersonationResult(null);
    try {
      await adminAPI.impersonateUser(user.id);
      localStorage.removeItem('auth_user');
      window.location.assign('/dashboard');
    } catch (err) {
      console.error('Failed to impersonate user:', err);
      setImpersonationResult({
        error: err.response?.data?.detail || 'Failed to act as this user.',
      });
    } finally {
      setImpersonatingId(null);
    }
  };

  const handleResetMfa = async (user) => {
    if (!user?.id || !user?.mfa_enabled) return;
    const displayName = user.name || user.artist_name || user.label_name || user.email;
    const confirmed = window.confirm(
      `Reset the authenticator for ${displayName}?\n\nThis clears their authenticator and recovery codes and signs them out on every device. They can sign in with their password, then set up a new authenticator in Security Center.`
    );
    if (!confirmed) return;
    setMfaResettingId(user.id);
    setMfaResetResult(null);
    try {
      const { data } = await adminAPI.resetUserMfa(user.id);
      setMfaResetResult({ message: data?.message || 'Authenticator reset completed.' });
      await loadUsers();
    } catch (err) {
      console.error('Failed to reset authenticator:', err);
      setMfaResetResult({
        error: err.response?.data?.detail || 'Failed to reset the authenticator.',
      });
    } finally {
      setMfaResettingId(null);
    }
  };

  const canCancelSubscription = Boolean(
    editUser?.has_paid_subscription &&
    ['manager', 'growth', 'label'].includes((editUser?.active_paid_plan || editUser?.plan || '').toLowerCase())
  );

  const getBanLabel = (user) => {
    if (!user?.banned_at) return null;
    if (user.banned_until) {
      return `Banned until ${new Date(user.banned_until).toLocaleDateString()}`;
    }
    return 'Banned permanently';
  };

  const filtered = users.filter(u => {
    const matchesSearch = !search || 
      (u.name || '').toLowerCase().includes(search.toLowerCase()) ||
      (u.email || '').toLowerCase().includes(search.toLowerCase()) ||
      (u.artist_name || '').toLowerCase().includes(search.toLowerCase());
    const matchesPlan = filterPlan === 'all' || u.plan === filterPlan;
    return matchesSearch && matchesPlan;
  });

  const planBadge = (plan) => {
    const p = planOptions.find(o => o.value === plan) || planOptions[0];
    return <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${p.bg} ${p.color}`}>{p.label}</span>;
  };

  const partnerBadge = (user) => {
    if ((user?.plan || '').toLowerCase() !== 'partner') return null;
    return (
      <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-purple-500/15 text-purple-200 border border-purple-400/20">
        Partner Account
      </span>
    );
  };

  const accountPriorityBadge = (level) => {
    if (level === 'vip') {
      return <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-amber-500/15 text-amber-200 border border-amber-400/20">Priority VIP</span>;
    }
    if (level === 'priority') {
      return <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-[#0070f3]/15 text-[#8fc2ff] border border-[#0070f3]/20">Priority Account</span>;
    }
    return null;
  };

  const manualReviewBadge = (user) => {
    if (user?.manual_review_status !== 'active') return null;
    return <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-amber-500/15 text-amber-200 border border-amber-400/20">Manual Review</span>;
  };

  const ageCheckBadge = (user) => {
    if (!user?.signup_kyc_required) return null;
    const status = String(user.signup_kyc_status || 'pending').replace(/_/g, ' ');
    return <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-sky-500/15 text-sky-200 border border-sky-400/20">Age Check: {status}</span>;
  };

  const roleBadge = (role) => {
    const internal = internalRoles.includes(role);
    return (
      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${internal ? 'bg-amber-500/20 text-amber-400' : 'bg-white/10 text-gray-300'}`}>
        {roleOptions.find(r => r.value === role)?.label || role}
      </span>
    );
  };

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#0070f3]/20 flex items-center justify-center">
              <Users2 className="w-5 h-5 text-[#0070f3]" />
            </div>
            <div>
              <h1 className="font-unbounded text-2xl font-bold text-white" data-testid="admin-users-title">
                All Users
              </h1>
              <p className="text-gray-400 text-sm">
                {users.length} total users on the platform
              </p>
            </div>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3 mb-6">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, email, or artist name..."
              className="pl-10 bg-surface border-white/10 text-white"
              data-testid="users-search"
            />
          </div>
          <Select value={filterPlan} onValueChange={setFilterPlan}>
            <SelectTrigger className="w-40 bg-surface border-white/10 text-white" data-testid="users-plan-filter">
              <SelectValue placeholder="Filter by plan" />
            </SelectTrigger>
            <SelectContent className="bg-surface border-white/10">
              <SelectItem value="all" className="text-white hover:bg-white/10">All Plans</SelectItem>
              {planOptions.map((plan) => (
                <SelectItem key={plan.value} value={plan.value} className="text-white hover:bg-white/10">
                  {plan.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {ageCheckResult && (
          <div className={`mb-6 rounded-lg border p-4 text-sm ${ageCheckResult.error ? 'border-red-500/30 bg-red-500/10 text-red-200' : 'border-sky-500/30 bg-sky-500/10 text-sky-100'}`}>
            <p>{ageCheckResult.error || ageCheckResult.message}</p>
            {ageCheckResult.url && (
              <p className="mt-2 break-all text-xs text-sky-200/80">Verification URL: {ageCheckResult.url}</p>
            )}
          </div>
        )}

        {impersonationResult?.error && (
          <div className="mb-6 rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">
            {impersonationResult.error}
          </div>
        )}
        {mfaResetResult?.message && (
          <div className="mb-6 rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
            {mfaResetResult.message}
          </div>
        )}
        {mfaResetResult?.error && (
          <div className="mb-6 rounded-lg border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            {mfaResetResult.error}
          </div>
        )}

        {/* Stats Bar */}
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-10 gap-3 mb-6">
          {[
            { label: 'Total', count: users.length, color: 'text-white' },
            { label: 'Artist', count: users.filter(u => u.plan === 'artist').length, color: 'text-gray-300' },
            { label: 'Musician', count: users.filter(u => u.plan === 'musician').length, color: 'text-sky-300' },
            { label: 'TRB Core', count: users.filter(u => u.plan === 'trb_core').length, color: 'text-emerald-300' },
            { label: 'TRB Grow', count: users.filter(u => u.plan === 'trb_grow').length, color: 'text-lime-300' },
            { label: 'TRB Select', count: users.filter(u => u.plan === 'trb_select').length, color: 'text-[#9fc8ff]' },
            { label: 'Musician Pro', count: users.filter(u => u.plan === 'musician_pro').length, color: 'text-violet-300' },
            { label: 'Label', count: users.filter(u => u.plan === 'label').length, color: 'text-[#0070f3]' },
            { label: 'API Portal', count: users.filter(u => u.plan === 'api_portal').length, color: 'text-cyan-300' },
            { label: 'Enterprise', count: users.filter(u => u.plan === 'enterprise').length, color: 'text-amber-400' },
          ].map(s => (
            <div key={s.label} className="p-3 rounded-lg bg-surface border border-white/10 text-center" data-testid={`stat-${s.label.toLowerCase()}`}>
              <p className={`text-xl font-bold ${s.color}`}>{s.count}</p>
              <p className="text-xs text-gray-500">{s.label}</p>
            </div>
          ))}
        </div>

        {/* Users Table */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
          </div>
        ) : (
          <div className="rounded-lg border border-white/10 overflow-hidden">
            <table className="w-full" data-testid="users-table">
              <thead>
                <tr className="bg-surface-elevated border-b border-white/10">
                  <th className="text-left px-4 py-3 text-xs font-medium text-gray-400 uppercase">User</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-gray-400 uppercase hidden sm:table-cell">Plan</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-gray-400 uppercase hidden md:table-cell">Role</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-gray-400 uppercase hidden lg:table-cell">Joined</th>
                  <th className="text-right px-4 py-3 text-xs font-medium text-gray-400 uppercase">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((u, i) => {
                  const Icon = roleIcon(u.role);
                  return (
                    <motion.tr
                      key={u.id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ delay: i * 0.02 }}
                      className="border-b border-white/5 hover:bg-white/[0.02]"
                      data-testid={`user-row-${u.id}`}
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-[#0070f3]/20 flex items-center justify-center shrink-0">
                            <Icon className="w-4 h-4 text-[#0070f3]" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-white text-sm font-medium truncate">{u.name || u.artist_name || 'Unnamed'}</p>
                            <p className="text-gray-500 text-xs truncate">{u.email}</p>
                            <p className="text-gray-500 text-[11px] truncate">
                              {(u.seat_title || roleDefaults[u.role]?.seat_title || u.role || 'Seat').replace(/_/g, ' ')} • L{Number.isFinite(Number(u.power_level)) ? Number(u.power_level) : roleDefaults[u.role]?.power_level || 0}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 hidden sm:table-cell">
                        <div className="flex flex-wrap gap-2">
                          {planBadge(u.plan)}
                          {partnerBadge(u)}
                          {accountPriorityBadge(u.account_priority_level)}
                          {manualReviewBadge(u)}
                          {ageCheckBadge(u)}
                          {u.mfa_enabled && (
                            <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-500/15 text-emerald-200 border border-emerald-400/20">
                              Authenticator on
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 hidden md:table-cell">{roleBadge(u.role)}</td>
                      <td className="px-4 py-3 hidden lg:table-cell text-xs text-gray-500">
                        <div>
                          <p>{u.created_at ? new Date(u.created_at).toLocaleDateString() : '—'}</p>
                          {u.banned_at && (
                            <>
                              <p className="text-red-300 mt-1">{getBanLabel(u)}</p>
                              <p className="text-red-200/70 mt-0.5">{formatBanCountdown(u.banned_until)} remaining</p>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <Button size="sm" variant="ghost" disabled={!u.email} onClick={() => setEmailUser(u)} className="text-sky-300 hover:bg-sky-500/10">
                            Send email
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => openEdit(u)}
                            className="text-[#0070f3] hover:bg-[#0070f3]/10"
                            data-testid={`edit-user-${u.id}`}
                          >
                            Edit
                          </Button>
                          {!internalRoles.includes(u.role) && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleImpersonate(u)}
                              disabled={impersonatingId === u.id || !!u.banned_at}
                              className="whitespace-nowrap text-emerald-200 hover:bg-emerald-500/10"
                              title={u.banned_at ? 'Banned accounts cannot be impersonated' : 'Act as this user'}
                            >
                              {impersonatingId === u.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
                              <span className="sr-only sm:not-sr-only sm:ml-1">Act as user</span>
                            </Button>
                          )}
                          {u.mfa_enabled && u.admin_mfa_reset_allowed && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleResetMfa(u)}
                              disabled={mfaResettingId === u.id}
                              className="whitespace-nowrap text-amber-200 hover:bg-amber-500/10"
                              title="Clear this user's authenticator and recovery codes"
                              data-testid={`reset-mfa-${u.id}`}
                            >
                              {mfaResettingId === u.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                              <span className="sr-only sm:not-sr-only sm:ml-1">Reset authenticator</span>
                            </Button>
                          )}
                          {u.banned_at ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleUnban(u)}
                              className="text-emerald-300 hover:bg-emerald-500/10"
                            >
                              Unban
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => openBanDialog(u)}
                              className="text-red-300 hover:bg-red-500/10"
                            >
                              Ban
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => openManualReviewDialog(u)}
                            className="whitespace-nowrap text-amber-200 hover:bg-amber-500/10"
                          >
                            Initiate Manual Review
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleForceAgeCheck(u)}
                            disabled={ageCheckSavingId === u.id}
                            className="whitespace-nowrap text-sky-200 hover:bg-sky-500/10"
                          >
                            {ageCheckSavingId === u.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldAlert className="w-4 h-4" />}
                            <span className="sr-only sm:not-sr-only sm:ml-1">Force Age Check</span>
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => openAgeStatusDialog(u)}
                            className="whitespace-nowrap text-emerald-200 hover:bg-emerald-500/10"
                          >
                            Set Age Status
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => openTosDialog(u)}
                            className="text-sky-300 hover:bg-sky-500/10"
                          >
                            View TOS Signing
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => openDeleteDialog(u)}
                            className="text-red-400 hover:bg-red-500/10"
                            title="Delete account"
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      </td>
                    </motion.tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-12 text-center text-gray-500">
                      No users found
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Edit User Dialog */}
        <Dialog open={!!editUser} onOpenChange={(open) => !open && setEditUser(null)}>
          <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto border-white/10 bg-surface">
            <DialogHeader>
              <DialogTitle className="text-white font-unbounded">Edit User</DialogTitle>
            </DialogHeader>
            {editUser && (
              <div className="space-y-5 mt-2">
                <div className="p-3 rounded-lg bg-surface-elevated border border-white/5">
                  <p className="text-white font-medium">{editUser.name || editUser.email}</p>
                  <p className="text-gray-500 text-sm">{editUser.email}</p>
                </div>

                <div className="grid grid-cols-2 rounded-lg border border-white/10 bg-black/20 p-1">
                  <button type="button" onClick={() => setEditUserTab('account')} className={'rounded-md px-3 py-2 text-sm ' + (editUserTab === 'account' ? 'bg-[#0070f3] text-white' : 'text-gray-400')}>Account</button>
                  <button type="button" onClick={() => setEditUserTab('cases')} className={'rounded-md px-3 py-2 text-sm ' + (editUserTab === 'cases' ? 'bg-[#0070f3] text-white' : 'text-gray-400')}>Cases</button>
                </div>

                {editUserTab === 'cases' ? <AdminUserCasesPanel user={editUser} /> : <>
                {canCancelSubscription ? (
                  <div className="rounded-lg border border-red-500/20 bg-red-500/10 p-4">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="text-sm font-medium text-white">Active subscription detected</p>
                        <p className="text-xs text-gray-300 mt-1">
                          Cancel this paid plan and move the account back to Artist immediately.
                        </p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      onClick={handleCancelSubscription}
                      disabled={cancelSaving || !canCancelSubscription}
                      className="mt-3 w-full bg-red-600 hover:bg-red-500 text-white border-0"
                    >
                      {cancelSaving ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Canceling...</> : 'Cancel Subscription and Move to Artist'}
                    </Button>
                  </div>
                ) : (
                  <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                    <p className="text-sm text-white font-medium">No active paid subscription</p>
                    <p className="text-xs text-gray-400 mt-1">
                      This account is already on Artist or does not have a cancelable live paid plan.
                    </p>
                  </div>
                )}

                <div>
                  <label className="text-gray-400 text-sm block mb-1">Plan</label>
                  <Select
                    value={editPlan}
                    onValueChange={(value) => {
                      setEditPlan(value);
                      setEditPlanTouched(true);
                    }}
                  >
                    <SelectTrigger className="bg-surface-elevated border-white/10 text-white" data-testid="edit-plan-select">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-surface border-white/10">
                      {planOptions.map(p => (
                        <SelectItem key={p.value} value={p.value} className="text-white hover:bg-white/10">
                          {p.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <label className="text-gray-400 text-sm block mb-1">Account Priority</label>
                  <Select value={accountPriorityLevel} onValueChange={setAccountPriorityLevel}>
                    <SelectTrigger className="bg-surface-elevated border-white/10 text-white">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-surface border-white/10">
                      {accountPriorityOptions.map((option) => (
                        <SelectItem key={option.value} value={option.value} className="text-white hover:bg-white/10">
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="mt-1 text-xs text-gray-500">
                    {accountPriorityOptions.find((option) => option.value === accountPriorityLevel)?.description}
                  </p>
                </div>

                <div className="flex items-center justify-between rounded-lg border border-white/10 bg-surface-elevated p-4">
                  <div><p className="text-sm font-medium text-white">PayPal payouts</p><p className="text-xs text-gray-400">Show PayPal only for this user's payout requests.</p></div>
                  <Switch checked={paypalPayoutEnabled} onCheckedChange={setPaypalPayoutEnabled} />
                </div>

                {editPlan === 'partner' && (
                  <div className="rounded-lg border border-purple-400/20 bg-purple-500/10 p-4 space-y-4">
                    <div>
                      <p className="text-sm text-white font-medium">Partner Settings</p>
                      <p className="text-xs text-purple-100/70 mt-1">
                        These controls only apply while this account is marked as Partner.
                      </p>
                    </div>

                    <div>
                      <label className="text-gray-300 text-sm block mb-1">Record Label Name</label>
                      <Input
                        value={partnerRecordLabelName}
                        onChange={(e) => setPartnerRecordLabelName(e.target.value)}
                        placeholder="Partner label or imprint"
                        className="bg-surface-elevated border-white/10 text-white"
                      />
                    </div>

                    <div>
                      <label className="text-gray-300 text-sm block mb-1">Partner Type</label>
                      <Select value={partnerArtistType} onValueChange={setPartnerArtistType}>
                        <SelectTrigger className="bg-surface-elevated border-white/10 text-white">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="bg-surface border-white/10">
                          {partnerTypeOptions.map((option) => (
                            <SelectItem key={option.value} value={option.value} className="text-white hover:bg-white/10">
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-3">
                      <div className="flex items-center justify-between rounded-lg bg-black/20 border border-white/10 px-3 py-2">
                        <div className="pr-4">
                          <p className="text-sm text-white">Partner Review Lane</p>
                          <p className="text-xs text-gray-400">Pending releases show as Priority Pending.</p>
                        </div>
                        <Switch checked={partnerReviewLaneEnabled} onCheckedChange={setPartnerReviewLaneEnabled} className="data-[state=checked]:bg-purple-500" />
                      </div>
                      <div className="flex items-center justify-between rounded-lg bg-black/20 border border-white/10 px-3 py-2">
                        <div className="pr-4">
                          <p className="text-sm text-white">Label Tools</p>
                          <p className="text-xs text-gray-400">Marks this partner as allowed for label-style setup.</p>
                        </div>
                        <Switch checked={partnerLabelToolsEnabled} onCheckedChange={setPartnerLabelToolsEnabled} className="data-[state=checked]:bg-purple-500" />
                      </div>
                      <div className="flex items-center justify-between rounded-lg bg-black/20 border border-white/10 px-3 py-2">
                        <div className="pr-4">
                          <p className="text-sm text-white">Priority Support</p>
                          <p className="text-xs text-gray-400">Keeps the Partner support tag active internally.</p>
                        </div>
                        <Switch checked={partnerPrioritySupportEnabled} onCheckedChange={setPartnerPrioritySupportEnabled} className="data-[state=checked]:bg-purple-500" />
                      </div>
                    </div>
                  </div>
                )}

                <div>
                  <label className="text-gray-400 text-sm block mb-1">Role</label>
                  <Select value={editRole} onValueChange={setEditRole}>
                    <SelectTrigger className="bg-surface-elevated border-white/10 text-white" data-testid="edit-role-select">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-surface border-white/10">
                      {roleOptions.map(r => (
                        <SelectItem key={r.value} value={r.value} className="text-white hover:bg-white/10">
                          {r.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <label className="text-gray-400 text-sm block mb-1">Power Level</label>
                  <Input
                    type="number"
                    min="0"
                    max="10"
                    value={editPowerLevel}
                    onChange={(e) => setEditPowerLevel(Number(e.target.value))}
                    className="bg-surface-elevated border-white/10 text-white"
                    data-testid="edit-power-level-input"
                  />
                </div>

                <div>
                  <label className="text-gray-400 text-sm block mb-1">Seat Title</label>
                  <Input
                    value={editSeatTitle}
                    onChange={(e) => setEditSeatTitle(e.target.value)}
                    placeholder="Chief Financial Officer"
                    className="bg-surface-elevated border-white/10 text-white"
                    data-testid="edit-seat-title-input"
                  />
                </div>

                <div>
                  <label className="text-gray-400 text-sm block mb-1">Department</label>
                  <Select value={editSeatDepartment} onValueChange={setEditSeatDepartment}>
                    <SelectTrigger className="bg-surface-elevated border-white/10 text-white" data-testid="edit-seat-department-select">
                      <SelectValue placeholder="Select department" />
                    </SelectTrigger>
                    <SelectContent className="bg-surface border-white/10">
                      {departmentOptions.map((dept) => (
                        <SelectItem key={dept} value={dept} className="text-white hover:bg-white/10">
                          {dept}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <label className="text-gray-400 text-sm block mb-1">Seat Status</label>
                  <Select value={editSeatStatus} onValueChange={setEditSeatStatus}>
                    <SelectTrigger className="bg-surface-elevated border-white/10 text-white" data-testid="edit-seat-status-select">
                      <SelectValue placeholder="Seat status" />
                    </SelectTrigger>
                    <SelectContent className="bg-surface border-white/10">
                      <SelectItem value="active" className="text-white hover:bg-white/10">Active</SelectItem>
                      <SelectItem value="vacant" className="text-white hover:bg-white/10">Vacant</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex items-center justify-between rounded-lg bg-surface-elevated border border-white/10 px-4 py-3">
                  <div className="pr-4">
                    <p className="text-sm text-white font-medium">Team Access</p>
                    <p className="text-xs text-gray-400">Partner users stay team-locked by default unless an admin enables this.</p>
                  </div>
                  <Switch
                    checked={teamAccessEnabled}
                    onCheckedChange={setTeamAccessEnabled}
                    className="data-[state=checked]:bg-[#0070f3]"
                    data-testid="edit-team-access-switch"
                  />
                </div>

                <div className="flex items-center justify-between rounded-lg bg-surface-elevated border border-white/10 px-4 py-3">
                  <div className="pr-4">
                    <p className="text-sm text-white font-medium">Bulk Upload</p>
                    <p className="text-xs text-gray-400">Enables the CSV bulk upload tool for this user.</p>
                  </div>
                  <Switch
                    checked={bulkUploadEnabled}
                    onCheckedChange={setBulkUploadEnabled}
                    className="data-[state=checked]:bg-[#0070f3]"
                    data-testid="edit-bulk-upload-switch"
                  />
                </div>

                <div className="flex items-center justify-between rounded-lg bg-surface-elevated border border-white/10 px-4 py-3">
                  <div className="pr-4">
                    <p className="text-sm text-white font-medium">Apple Motion Artwork</p>
                    <p className="text-xs text-gray-400">Shows the gated 1:1 and 3:4 Motion Artwork upload workflow for this account.</p>
                  </div>
                  <Switch
                    checked={appleMotionArtworkEnabled}
                    onCheckedChange={setAppleMotionArtworkEnabled}
                    className="data-[state=checked]:bg-[#0070f3]"
                    data-testid="edit-apple-motion-artwork-switch"
                  />
                </div>

                <div className="flex items-center justify-between rounded-lg bg-surface-elevated border border-white/10 px-4 py-3">
                  <div className="pr-4">
                    <p className="text-sm text-white font-medium">Free AI Mastering</p>
                    <p className="text-xs text-gray-400">Shows AI Mastering and grants free unlimited masters for this account. Enabling it sends an invitation email.</p>
                  </div>
                  <Switch
                    checked={aiMasteringEnabled}
                    onCheckedChange={setAiMasteringEnabled}
                    className="data-[state=checked]:bg-emerald-500"
                    data-testid="edit-ai-mastering-switch"
                  />
                </div>

                <div className="flex items-center justify-between rounded-lg bg-surface-elevated border border-white/10 px-4 py-3">
                  <div className="pr-4">
                    <p className="text-sm text-white font-medium">W-9 Verified</p>
                    <p className="text-xs text-gray-400">Required before earnings can be claimed. Releases can still be distributed.</p>
                  </div>
                  <Switch
                    checked={w9Verified}
                    onCheckedChange={setW9Verified}
                    className="data-[state=checked]:bg-emerald-500"
                    data-testid="edit-w9-verified-switch"
                  />
                </div>

                <div className="flex items-center justify-between rounded-lg border border-red-500/20 bg-red-500/10 px-4 py-3">
                  <div className="pr-4">
                    <p className="text-sm font-medium text-white">Block Additional Delivery Services</p>
                    <p className="text-xs text-red-100/80">Prevents this account from requesting Content ID, SoundExchange, LyricFind, and other additional delivery services. Existing applications are not removed.</p>
                  </div>
                  <Switch
                    checked={additionalDeliveryBlocked}
                    onCheckedChange={setAdditionalDeliveryBlocked}
                    className="data-[state=checked]:bg-red-500"
                    data-testid="edit-additional-delivery-block-switch"
                  />
                </div>

                <div className="flex items-center justify-between rounded-lg border border-red-500/20 bg-red-500/10 px-4 py-3">
                  <div className="pr-4">
                    <p className="text-sm font-medium text-white">Block YouTube Content ID</p>
                    <p className="text-xs text-red-100/80">Prevents this account from submitting new songs or releases for YouTube Content ID. Existing applications are not removed.</p>
                  </div>
                  <Switch
                    checked={youtubeContentIdBlocked}
                    onCheckedChange={setYoutubeContentIdBlocked}
                    className="data-[state=checked]:bg-red-500"
                    data-testid="edit-youtube-content-id-block-switch"
                  />
                </div>

                <Button
                  onClick={handleSave}
                  disabled={saving}
                  className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white"
                  data-testid="save-user-btn"
                >
                  {saving ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Saving...</> : <><Check className="w-4 h-4 mr-2" /> Save Changes</>}
                </Button>
                </>}
              </div>
            )}
          </DialogContent>
        </Dialog>

        <Dialog open={!!tosUserRecord} onOpenChange={(open) => !open && setTosUserRecord(null)}>
          <DialogContent className="bg-surface border-white/10 max-w-2xl">
            <DialogHeader>
              <DialogTitle className="text-white font-unbounded">View TOS Signing</DialogTitle>
            </DialogHeader>
            {tosUserRecord && (
              <div className="space-y-5 mt-2">
                <div className="p-3 rounded-lg bg-surface-elevated border border-white/5">
                  <div className="flex items-center gap-2">
                    <FileSignature className="w-4 h-4 text-[#66a8ff]" />
                    <p className="text-white font-medium">{tosUserRecord.name || tosUserRecord.email}</p>
                  </div>
                  <p className="text-gray-500 text-sm mt-1">{tosUserRecord.email}</p>
                </div>

                {tosLoading ? (
                  <div className="flex items-center justify-center py-10">
                    <Loader2 className="w-6 h-6 text-[#0070f3] animate-spin" />
                  </div>
                ) : tosSigning?.error ? (
                  <div className="rounded-lg border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-200">
                    {tosSigning.error}
                  </div>
                ) : (
                  <>
                    <div className="rounded-lg border border-[#0070f3]/25 bg-[#0070f3]/10 p-4">
                      <p className="text-sm font-medium text-white">Edit Age Source</p>
                      <p className="mt-1 text-xs text-gray-300">
                        Age is calculated from date of birth. Updating this changes the account DOB used for age and TOS review.
                      </p>
                      <div className="mt-3 flex flex-col gap-3 sm:flex-row">
                        <Input
                          type="date"
                          value={tosDob}
                          onChange={(e) => setTosDob(e.target.value)}
                          className="bg-surface-elevated border-white/10 text-white"
                        />
                        <Button
                          type="button"
                          onClick={handleSaveTosDob}
                          disabled={tosSaving || !tosDob}
                          className="bg-[#0070f3] hover:bg-[#328bf6] text-white"
                        >
                          {tosSaving ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Saving...</> : 'Save DOB'}
                        </Button>
                      </div>
                      {tosSaveResult?.error && (
                        <div className="mt-3 rounded-md border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">
                          {tosSaveResult.error}
                        </div>
                      )}
                      {tosSaveResult?.message && (
                        <div className="mt-3 rounded-md border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-100">
                          {tosSaveResult.message}
                        </div>
                      )}
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      {[
                        ['Agreement Version', tosSigning?.user?.agreement_version_accepted],
                        ['Account Created', formatDateTime(tosSigning?.user?.created_at)],
                        ['Date of Birth', tosSigning?.user?.dob],
                        ['Current Age', tosSigning?.user?.age != null ? `${tosSigning.user.age}` : null],
                        ['Age at Signing', tosSigning?.user?.age_at_signing != null ? `${tosSigning.user.age_at_signing}` : null],
                        ['Minor at Signing', tosSigning?.user?.is_minor ? 'Yes' : 'No'],
                        ['Guardian Agreement', displayValue(tosSigning?.user?.guardian_agreement)],
                      ].map(([label, value]) => (
                        <div key={label} className="rounded-lg border border-white/10 bg-surface-elevated p-3">
                          <p className="text-xs uppercase tracking-[0.18em] text-gray-500">{label}</p>
                          <p className="mt-1 text-sm text-white">{displayValue(value)}</p>
                        </div>
                      ))}
                    </div>

                    <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                      <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Parent / Guardian Name</p>
                      <p className="mt-2 text-white">{displayValue(tosSigning?.user?.guardian_name)}</p>
                    </div>

                    <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                      <p className="text-sm font-medium text-white">Latest Recorded Consent</p>
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        {[
                          ['Accepted Terms', tosSigning?.latest_consent?.accepted_terms],
                          ['Accepted At', formatDateTime(tosSigning?.latest_consent?.accepted_at || tosSigning?.user?.agreement_accepted_at)],
                          ['IP Address', tosSigning?.latest_consent?.ip_address || tosSigning?.user?.agreement_accepted_ip_address],
                          ['User Agent', tosSigning?.latest_consent?.user_agent || tosSigning?.user?.agreement_accepted_user_agent],
                        ].map(([label, value]) => (
                          <div key={label}>
                            <p className="text-xs text-gray-500">{label}</p>
                            <p className="mt-1 break-words text-sm text-gray-200">{displayValue(value)}</p>
                          </div>
                        ))}
                      </div>
                    </div>

                    {Array.isArray(tosSigning?.consents) && tosSigning.consents.length > 1 && (
                      <div className="rounded-lg border border-white/10 bg-black/20 p-4">
                        <p className="text-sm font-medium text-white">Consent History</p>
                        <div className="mt-3 max-h-48 space-y-2 overflow-y-auto pr-1">
                          {tosSigning.consents.map((consent) => (
                            <div key={consent.id || consent.accepted_at} className="rounded border border-white/10 bg-white/[0.03] p-3 text-xs text-gray-300">
                              <p className="text-white">{consent.accepted_terms || 'Terms accepted'}</p>
                              <p className="mt-1">{formatDateTime(consent.accepted_at)} / {consent.ip_address || 'No IP recorded'}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </DialogContent>
        </Dialog>

        <Dialog open={!!ageStatusUserRecord} onOpenChange={(open) => !open && setAgeStatusUserRecord(null)}>
          <DialogContent className="bg-surface border-white/10 max-w-lg">
            <DialogHeader>
              <DialogTitle className="text-white font-unbounded">Set Age Verification Status</DialogTitle>
            </DialogHeader>
            {ageStatusUserRecord && (
              <div className="space-y-5 mt-2">
                <div className="rounded-2xl border border-sky-400/20 bg-sky-500/10 p-4">
                  <p className="text-white font-medium">{ageStatusUserRecord.name || ageStatusUserRecord.email}</p>
                  <p className="text-gray-400 text-sm">{ageStatusUserRecord.email}</p>
                  <p className="mt-2 text-xs leading-5 text-sky-50/80">
                    Approved unlocks the portal. Under review and denied keep the account blocked from portal access.
                  </p>
                </div>

                <div>
                  <label className="text-gray-400 text-sm block mb-1">Status</label>
                  <Select value={ageStatusValue} onValueChange={setAgeStatusValue}>
                    <SelectTrigger className="bg-surface-elevated border-white/10 text-white">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-surface border-white/10">
                      <SelectItem value="approved" className="text-white">Approved</SelectItem>
                      <SelectItem value="in_review" className="text-white">Under Review</SelectItem>
                      <SelectItem value="denied" className="text-white">Denied</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <label className="text-gray-400 text-sm block mb-1">Reason / Note</label>
                  <Input
                    value={ageStatusReason}
                    onChange={(e) => setAgeStatusReason(e.target.value)}
                    placeholder="Optional note for audit and notification"
                    className="bg-surface-elevated border-white/10 text-white"
                  />
                </div>

                {ageStatusResult?.error && (
                  <div className="rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-200">
                    {ageStatusResult.error}
                  </div>
                )}
                {ageStatusResult && !ageStatusResult.error && (
                  <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-3 text-sm text-emerald-100">
                    {ageStatusResult.message || 'Age verification status updated.'}
                  </div>
                )}

                <Button
                  onClick={handleUpdateAgeStatus}
                  disabled={ageStatusSaving}
                  className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white"
                >
                  {ageStatusSaving ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Saving...</> : 'Save Age Status'}
                </Button>
              </div>
            )}
          </DialogContent>
        </Dialog>

        <Dialog open={!!banUserRecord} onOpenChange={(open) => !open && setBanUserRecord(null)}>
          <DialogContent className="bg-surface border-white/10 max-w-lg">
            <DialogHeader>
              <DialogTitle className="text-white font-unbounded">Ban Account</DialogTitle>
            </DialogHeader>
            {banUserRecord && (
              <div className="space-y-5 mt-2">
                <div className="rounded-2xl border border-red-500/20 bg-[radial-gradient(circle_at_top_left,rgba(239,68,68,0.18),transparent_38%),rgba(239,68,68,0.06)] p-4">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-500/15 text-red-200">
                      <ShieldAlert className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-white font-medium">{banUserRecord.name || banUserRecord.email}</p>
                      <p className="text-gray-400 text-sm">{banUserRecord.email}</p>
                      <p className="mt-2 text-xs leading-5 text-red-100/80">
                        This blocks login, account tools, and authenticated API access while active. A ban notice email is sent after the restriction is saved.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-white/10 bg-surface-elevated p-3">
                    <div className="flex items-center gap-2 text-gray-300">
                      <Clock3 className="h-4 w-4 text-[#66a8ff]" />
                      <span className="text-xs uppercase tracking-[0.16em]">Duration</span>
                    </div>
                    <Select value={banDuration} onValueChange={setBanDuration}>
                      <SelectTrigger className="mt-3 bg-black/25 border-white/10 text-white">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="bg-surface border-white/10">
                        <SelectItem value="7" className="text-white">7 days</SelectItem>
                        <SelectItem value="30" className="text-white">30 days</SelectItem>
                        <SelectItem value="90" className="text-white">90 days</SelectItem>
                        <SelectItem value="365" className="text-white">1 year</SelectItem>
                        <SelectItem value="permanent" className="text-white">Permanent</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-surface-elevated p-3">
                    <div className="flex items-center gap-2 text-gray-300">
                      <MailCheck className="h-4 w-4 text-emerald-300" />
                      <span className="text-xs uppercase tracking-[0.16em]">Email Notice</span>
                    </div>
                    <p className="mt-4 text-sm text-white">
                      {banResult?.email_sent ? 'Sent successfully' : banResult?.error ? 'Not sent' : 'Will send on ban'}
                    </p>
                    {banResult?.banned_until && (
                      <p className="mt-1 text-xs text-gray-400">Ends {new Date(banResult.banned_until).toLocaleString()}</p>
                    )}
                  </div>
                </div>

                <div>
                  <label className="text-gray-400 text-sm block mb-1">Reason</label>
                  <Input
                    value={banReason}
                    onChange={(e) => setBanReason(e.target.value)}
                    placeholder="Copyright infringement, repeat abuse..."
                    className="bg-surface-elevated border-white/10 text-white"
                  />
                </div>

                {banResult?.error && (
                  <div className="rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-200">
                    {banResult.error}
                  </div>
                )}
                {banResult && !banResult.error && (
                  <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-3 text-sm text-emerald-100">
                    Account banned. Email notice {banResult.email_sent ? 'was sent.' : 'could not be sent; check email configuration or logs.'}
                  </div>
                )}

                <Button
                  onClick={handleBan}
                  disabled={banSaving}
                  className="w-full bg-red-500 hover:bg-red-600 text-white"
                >
                  {banSaving ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Saving...</> : <><Ban className="w-4 h-4 mr-2" /> Ban Account</>}
                </Button>
              </div>
            )}
          </DialogContent>
        </Dialog>

        <Dialog open={!!manualReviewUserRecord} onOpenChange={(open) => !open && setManualReviewUserRecord(null)}>
          <DialogContent className="bg-surface border-white/10 max-w-lg">
            <DialogHeader>
              <DialogTitle className="text-white font-unbounded">Manual Review</DialogTitle>
            </DialogHeader>
            {manualReviewUserRecord && (
              <div className="space-y-5 mt-2">
                <div className="rounded-2xl border border-amber-400/20 bg-amber-500/10 p-4">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-100">
                      <ShieldAlert className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-white font-medium">{manualReviewUserRecord.name || manualReviewUserRecord.email}</p>
                      <p className="text-gray-400 text-sm">{manualReviewUserRecord.email}</p>
                      <p className="mt-2 text-xs leading-5 text-amber-50/80">
                        This marks the account for manual review and sends them an email.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-surface-elevated p-3">
                  <div className="flex items-center gap-2 text-gray-300">
                    <MailCheck className="h-4 w-4 text-emerald-300" />
                    <span className="text-xs uppercase tracking-[0.16em]">Email</span>
                  </div>
                  <p className="mt-3 text-sm text-white">
                    {manualReviewResult?.email_sent ? 'Sent' : manualReviewResult?.error ? 'Not sent' : 'Ready to send'}
                  </p>
                </div>

                <div>
                  <label className="text-gray-400 text-sm block mb-1">Reason</label>
                  <Input
                    value={manualReviewReason}
                    onChange={(e) => setManualReviewReason(e.target.value)}
                    placeholder="What should the user know?"
                    className="bg-surface-elevated border-white/10 text-white"
                  />
                </div>

                {manualReviewResult?.error && (
                  <div className="rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-200">
                    {manualReviewResult.error}
                  </div>
                )}
                {manualReviewResult && !manualReviewResult.error && (
                  <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-3 text-sm text-emerald-100">
                    {manualReviewResult.cleared ? 'Manual review cleared.' : <>Manual review started. Email {manualReviewResult.email_sent ? 'was sent.' : 'could not be sent; check email settings.'}</>}
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-2">
                  <Button
                    onClick={handleManualReview}
                    disabled={manualReviewSaving}
                    className="w-full bg-amber-500 hover:bg-amber-600 text-black"
                  >
                    {manualReviewSaving ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Saving...</> : <><ShieldAlert className="w-4 h-4 mr-2" /> Initiate Manual Review</>}
                  </Button>
                  <Button
                    onClick={handleClearManualReview}
                    disabled={manualReviewSaving || manualReviewUserRecord.manual_review_status !== 'active'}
                    variant="outline"
                    className="w-full border-emerald-500/30 text-emerald-200 hover:bg-emerald-500/10"
                  >
                    Clear Review
                  </Button>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>

        <Dialog open={!!deleteUserRecord} onOpenChange={(open) => !open && setDeleteUserRecord(null)}>
          <DialogContent className="bg-surface border-white/10 max-w-sm">
            <DialogHeader>
              <DialogTitle className="text-white font-unbounded">Delete Account</DialogTitle>
            </DialogHeader>
            {deleteUserRecord && (
              <div className="space-y-5 mt-2">
                <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20">
                  <p className="text-white font-medium">{deleteUserRecord.name || deleteUserRecord.email}</p>
                  <p className="text-gray-400 text-sm">{deleteUserRecord.email}</p>
                  <p className="text-red-200 text-xs mt-2">This permanently removes their login account.</p>
                </div>

                <div>
                  <label className="text-gray-400 text-sm block mb-1">Internal reason</label>
                  <Input
                    value={deleteReason}
                    onChange={(e) => setDeleteReason(e.target.value)}
                    placeholder="Spam account, requested deletion..."
                    className="bg-surface-elevated border-white/10 text-white"
                  />
                </div>

                <Button
                  onClick={handleDeleteUser}
                  disabled={deleteSaving}
                  className="w-full bg-red-600 hover:bg-red-500 text-white"
                >
                  {deleteSaving ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Deleting...</> : <><Trash2 className="w-4 h-4 mr-2" /> Delete Account</>}
                </Button>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
      {emailUser && <UserEmailComposer userRecord={emailUser} onClose={() => setEmailUser(null)} />}
    </Layout>
  );
}
