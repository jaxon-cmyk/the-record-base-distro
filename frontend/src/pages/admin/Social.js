import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Layout } from '../../components/Layout';
import SocialPostCard from '../../components/SocialPostCard';
import VerifiedBadge from '../../components/VerifiedBadge';
import { AffiliationBadges } from '../../components/AffiliationBadge';
import { SOCIAL_PRODUCT_NAME, SocialBrandLockup } from '../../components/SocialBrand';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Textarea } from '../../components/ui/textarea';
import { useAuth } from '../../contexts/AuthContext';
import {
  Activity,
  AlertTriangle,
  BadgeCheck,
  Building2,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Copyright,
  EyeOff,
  FileText,
  Flag,
  Gauge,
  Hash,
  LayoutDashboard,
  Loader2,
  MessageCircle,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  UserX,
  X,
  XCircle,
  Zap,
} from 'lucide-react';

const NAV_ITEMS = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'live', label: 'Live content', icon: MessageSquare },
  { key: 'removed', label: 'Automated actions', icon: Trash2 },
  { key: 'reports', label: 'Reports', icon: Flag },
  { key: 'appeals', label: 'Appeals', icon: RotateCcw },
  { key: 'dmca', label: 'Copyright', icon: Copyright },
  { key: 'people', label: 'People', icon: Users },
  { key: 'verification', label: 'Verification', icon: BadgeCheck },
  { key: 'affiliations', label: 'Affiliations', icon: Building2 },
  { key: 'settings', label: 'Safety settings', icon: Settings },
];

const REVIEW_STATUSES = [
  { value: 'all', label: 'All statuses' },
  { value: 'pending_review', label: 'Pending review' },
  { value: 'approved', label: 'Live' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'hidden', label: 'Hidden' },
];

const REPORT_STATUSES = [
  { value: 'open', label: 'Open' },
  { value: 'actioned', label: 'Actioned' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'dismissed', label: 'Dismissed' },
];

const APPEAL_STATUSES = [
  { value: 'pending', label: 'Pending' },
  { value: 'reviewing', label: 'Reviewing' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'closed', label: 'Closed' },
];

const DMCA_STATUSES = [
  { value: 'open', label: 'Open' },
  { value: 'disabled', label: 'Disabled' },
  { value: 'counter_notice_received', label: 'Counter notice' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'dismissed', label: 'Dismissed' },
  { value: 'all', label: 'All' },
];

const VERIFICATION_STATUSES = [
  { value: 'awaiting_payment_method', label: 'Payment method needed' },
  { value: 'pending', label: 'Pending' },
  { value: 'approval_processing', label: 'Approval — processing' },
  { value: 'approved_pending_activation', label: 'Approved — activating' },
  { value: 'revocation_processing', label: 'Revocation — processing' },
  { value: 'revocation_pending_cancellation', label: 'Revocation — retry needed' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'revoked', label: 'Revoked' },
  { value: 'all', label: 'All' },
];

const KEYWORD_CATEGORIES = [
  { value: 'credential_theft', label: 'Credential theft' },
  { value: 'streaming_fraud', label: 'Streaming fraud' },
  { value: 'harassment', label: 'Harassment' },
  { value: 'hate', label: 'Hate' },
  { value: 'threats', label: 'Threats' },
  { value: 'violence', label: 'Violence' },
  { value: 'sexual_content', label: 'Sexual content' },
  { value: 'self_harm_safety', label: 'Self-harm safety' },
  { value: 'spam_scam', label: 'Spam or scams' },
  { value: 'minor_safety', label: 'Minor safety' },
  { value: 'custom', label: 'Custom policy' },
];

const DEFAULT_AUTO_SETTINGS = {
  enabled: true,
  ai_enabled: true,
  evasion_detection_enabled: true,
  behavioral_risk_enabled: true,
  auto_lock_enabled: true,
  review_threshold: 40,
  remove_threshold: 70,
  urgent_threshold: 90,
  auto_lock_hours: 24,
  allowlist_phrases: [],
  auto_publish_posts: true,
  auto_publish_comments: true,
  notify_authors: true,
  blocked_keywords: [],
};

const EMPTY_KEYWORD = { term: '', category: 'custom', scope: 'all', note: '' };

function normalizeKeyword(keyword, index) {
  if (typeof keyword === 'string') {
    return { id: `keyword-${index}`, term: keyword, category: 'custom', scope: 'all', enabled: true };
  }
  return {
    ...keyword,
    id: keyword.id || keyword._id || `keyword-${index}`,
    term: keyword.term || keyword.keyword || keyword.phrase || '',
    category: keyword.category || 'custom',
    scope: keyword.scope || 'all',
    enabled: keyword.enabled !== false && keyword.active !== false,
  };
}

function normalizeAutoSettings(payload) {
  const data = payload?.settings || payload || {};
  const keywords = data.blocked_keywords || data.rules || data.keywords || payload?.rules || payload?.keywords || [];
  return {
    ...DEFAULT_AUTO_SETTINGS,
    ...data,
    auto_publish_posts: (payload?.publish_mode || data.publish_mode) === 'publish_first',
    auto_publish_comments: (payload?.publish_mode || data.publish_mode) === 'publish_first',
    blocked_keywords: keywords.map(normalizeKeyword),
  };
}

function formatDate(value) {
  if (!value) return 'No date';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'No date' : date.toLocaleString();
}

function formatApiDetail(detail, fallback) {
  if (detail == null) return fallback;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) => (typeof item === 'string' ? item : item?.msg || item?.message || ''))
      .filter(Boolean);
    return messages.length ? messages.join(' ') : fallback;
  }
  if (typeof detail === 'object') return detail.message || detail.msg || fallback;
  return String(detail);
}

function getApiErrorMessage(err, fallback) {
  return formatApiDetail(err?.response?.data?.detail, fallback);
}

function leaseHasExpired(value) {
  if (!value) return false;
  const expiresAt = new Date(value).getTime();
  return Number.isFinite(expiresAt) && expiresAt <= Date.now();
}

function mergeModerationComments(...groups) {
  const comments = new Map();
  groups.flat().forEach((comment) => {
    if (comment?.id) comments.set(comment.id, comment);
  });
  return [...comments.values()].sort((left, right) => {
    const leftTime = new Date(left?.created_at || 0).getTime() || 0;
    const rightTime = new Date(right?.created_at || 0).getTime() || 0;
    return rightTime - leftTime;
  });
}

function displayName(value) {
  return value?.display_name || value?.name || value?.author_name || value?.email || 'Record Base account';
}

const VERIFICATION_PRICES = {
  basic: { month: 149, year: 1499 },
  verified: { month: 299, year: 2999 },
  verified_plus: { month: 599, year: 5999 },
};

const EVIDENCE_LABELS = {
  official_website: 'Official website',
  controlled_social_profile: 'Controlled social profile',
  trb_catalog_ownership: 'TRB catalog or roster ownership',
  trb_account_history: 'Record Base account history',
  industry_article: 'Industry article or profile',
  written_explanation: 'Written explanation',
  other: 'Other supporting evidence',
};

function formatVerificationPlan(value) {
  if (value === 'verified_plus') return 'Verified+';
  if (value === 'verified') return 'Verified';
  if (value === 'basic') return 'Basic';
  return value ? value.replace(/_/g, ' ') : 'Legacy application';
}

function verificationPrice(plan, interval) {
  const cents = VERIFICATION_PRICES[plan]?.[interval];
  if (!Number.isFinite(cents)) return 'Price unavailable';
  return `$${(cents / 100).toFixed(2)}/${interval === 'year' ? 'year' : 'month'}`;
}

function safeEvidenceUrl(value) {
  if (!value) return '';
  try {
    const parsed = new URL(value);
    return ['http:', 'https:'].includes(parsed.protocol) ? parsed.toString() : '';
  } catch {
    return '';
  }
}

function applicationEvidence(application) {
  const items = Array.isArray(application?.evidence_items) ? application.evidence_items : [];
  if (items.length) return items;
  if (!application?.evidence_url && !application?.evidence_summary) return [];
  return [{ type: 'other', url: application.evidence_url, description: application.evidence_summary }];
}

export default function AdminSocial() {
  const { user } = useAuth();
  const canAssignOfficialBadge = user?.role === 'owner';
  const canDecideVerification = user?.role === 'owner';
  const canManageBadges = user?.role === 'owner';
  const [activeTab, setActiveTab] = useState('overview');
  const [queue, setQueue] = useState({ posts: [], comments: [] });
  const [allPosts, setAllPosts] = useState([]);
  const [published, setPublished] = useState({ posts: [], comments: [] });
  const [moderationComments, setModerationComments] = useState([]);
  const [reports, setReports] = useState([]);
  const [appeals, setAppeals] = useState([]);
  const [dmcaNotices, setDmcaNotices] = useState([]);
  const [applications, setApplications] = useState([]);
  const [socialUsers, setSocialUsers] = useState([]);
  const [affiliations, setAffiliations] = useState({ organizations: [], items: [] });
  const [affiliationUserId, setAffiliationUserId] = useState('');
  const [affiliationOrganizationId, setAffiliationOrganizationId] = useState('');
  const [affiliationRelationship, setAffiliationRelationship] = useState('affiliate');
  const [affiliationReason, setAffiliationReason] = useState('');
  const [analytics, setAnalytics] = useState({ summary: {}, daily: [] });
  const [autoSettings, setAutoSettings] = useState(DEFAULT_AUTO_SETTINGS);
  const [autoRemovals, setAutoRemovals] = useState([]);
  const [autoApiAvailable, setAutoApiAvailable] = useState(false);
  const [note, setNote] = useState('');
  const [userId, setUserId] = useState('');
  const [userReason, setUserReason] = useState('');
  const [peopleSearch, setPeopleSearch] = useState('');
  const [suspendedOnly, setSuspendedOnly] = useState(false);
  const [suspensionDays, setSuspensionDays] = useState('7');
  const [postStatus, setPostStatus] = useState('all');
  const [postSearch, setPostSearch] = useState('');
  const [removalSearch, setRemovalSearch] = useState('');
  const [reportStatus, setReportStatus] = useState('open');
  const [appealStatus, setAppealStatus] = useState('pending');
  const [dmcaStatus, setDmcaStatus] = useState('open');
  const [verificationStatus, setVerificationStatus] = useState('pending');
  const [keywordDraft, setKeywordDraft] = useState(EMPTY_KEYWORD);
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const submittedPostSearch = useRef('');
  const actionLock = useRef(false);
  const loadRequestId = useRef(0);
  const latestLoad = useRef(null);

  const load = useCallback(async () => {
    const requestId = ++loadRequestId.current;
    setLoading(true);
    setError('');
    try {
      const extraCommentStatuses = postStatus === 'all'
        ? ['rejected', 'hidden']
        : ['pending_review', 'approved'].includes(postStatus) ? [] : [postStatus];
      const corePromise = Promise.all([
        adminAPI.getSocialModerationQueue('pending_review'),
        adminAPI.getSocialPosts({ status: postStatus, q: submittedPostSearch.current, limit: 200 }),
        adminAPI.getSocialModerationQueue('approved'),
        adminAPI.getSocialReports(reportStatus),
        adminAPI.getSocialAppeals(appealStatus),
        adminAPI.getSocialDmcaNotices(dmcaStatus),
        adminAPI.getVerificationApplications(verificationStatus),
        adminAPI.getSocialUsers({ limit: 25 }),
        adminAPI.getSocialAffiliations(),
        adminAPI.getSocialAnalytics({ days: 30 }).catch(() => ({ data: { summary: {}, daily: [] } })),
      ]);
      const extraCommentsPromise = Promise.all(extraCommentStatuses.map(async (status) => {
        const response = await adminAPI.getSocialModerationQueue(status);
        return [status, response.data?.comments || []];
      }));
      const autoPromise = typeof adminAPI.getSocialAutoModerationSettings === 'function'
        ? Promise.all([
          adminAPI.getSocialAutoModerationSettings(),
          adminAPI.getSocialAutoModerationEvents({ limit: 100 }),
        ]).catch(() => null)
        : Promise.resolve(null);
      const [core, auto, extraCommentQueues] = await Promise.all([corePromise, autoPromise, extraCommentsPromise]);
      if (requestId !== loadRequestId.current) return;
      const [queueRes, postsRes, publishedRes, reportsRes, appealsRes, dmcaRes, applicationsRes, usersRes, affiliationsRes, analyticsRes] = core;
      const commentsByStatus = {
        pending_review: queueRes.data?.comments || [],
        approved: publishedRes.data?.comments || [],
        ...Object.fromEntries(extraCommentQueues),
      };
      setQueue(queueRes.data || { posts: [], comments: [] });
      setAllPosts(postsRes.data?.items || []);
      setPublished(publishedRes.data || { posts: [], comments: [] });
      setModerationComments(postStatus === 'all'
        ? mergeModerationComments(
          commentsByStatus.pending_review,
          commentsByStatus.approved,
          commentsByStatus.rejected,
          commentsByStatus.hidden,
        )
        : mergeModerationComments(commentsByStatus[postStatus] || []));
      setReports(reportsRes.data?.items || []);
      setAppeals(appealsRes.data?.items || []);
      setDmcaNotices(dmcaRes.data?.items || []);
      setApplications(applicationsRes.data?.items || []);
      setSocialUsers(usersRes.data?.items || []);
      setAffiliations(affiliationsRes.data || { organizations: [], items: [] });
      setAnalytics(analyticsRes.data || { summary: {}, daily: [] });
      if (auto) {
        setAutoApiAvailable(true);
        setAutoSettings(normalizeAutoSettings(auto[0].data));
        setAutoRemovals(auto[1].data?.items || auto[1].data?.events || []);
      } else {
        setAutoApiAvailable(false);
      }
    } catch (err) {
      if (requestId !== loadRequestId.current) return;
      setError(getApiErrorMessage(err, `Could not load ${SOCIAL_PRODUCT_NAME} Control.`));
    } finally {
      if (requestId === loadRequestId.current) setLoading(false);
    }
  }, [appealStatus, dmcaStatus, postStatus, reportStatus, verificationStatus]);
  latestLoad.current = load;

  useEffect(() => {
    load();
  }, [load]);

  const runAction = async (id, fn, success, { clearModeratorNote = true } = {}) => {
    if (actionLock.current) return;
    actionLock.current = true;
    setActionId(id);
    setMessage('');
    setError('');
    try {
      await fn();
      setMessage(success);
      if (clearModeratorNote) setNote('');
      await latestLoad.current();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Action failed.'));
    } finally {
      actionLock.current = false;
      setActionId('');
    }
  };

  const reviewPost = (post, status) => runAction(`post-${post.id}-${status}`, () => adminAPI.reviewSocialPost(post.id, { status, note }), `Post ${status}.`);
  const reviewComment = (comment, status) => runAction(`comment-${comment.id}-${status}`, () => adminAPI.reviewSocialComment(comment.id, { status, note }), `Reply ${status}.`);
  const reviewReport = (report, status) => runAction(`report-${report.id}-${status}`, () => adminAPI.updateSocialReport(report.id, { status, note }), `Report ${status}.`);
  const reviewAppeal = (appeal, status) => runAction(`appeal-${appeal.id}-${status}`, () => adminAPI.updateSocialAppeal(appeal.id, { status, note }), `Appeal ${status}.`);
  const reviewDmca = (notice, status, disableAccess = false) => runAction(`dmca-${notice.id}-${status}-${disableAccess}`, () => adminAPI.updateSocialDmcaNotice(notice.id, { status, note, disable_access: disableAccess }), `Copyright notice ${status}.`);
  const reviewApplication = (application, status, verificationType) => {
    if (!canDecideVerification) {
      setError('Only the Record Base owner can decide verification applications.');
      return;
    }
    const selectedType = verificationType || application.verification_type || 'blue';
    const plan = application.plan_tier || application.plan || 'legacy_entitled';
    const interval = application.billing_interval || 'month';
    const applicationStatus = application.status || 'pending';
    const billingStatus = application.billing_status || application.payment_method_status || 'none';
    const applicant = application.display_name || application.user_email || 'this applicant';
    const paidPlan = Boolean(VERIFICATION_PRICES[plan]);
    const approvalRetry = ['approval_processing', 'approved_pending_activation'].includes(applicationStatus);
    const billingAlreadyActive = ['active', 'trialing'].includes(billingStatus) || application.activation_status === 'active';

    if (['rejected', 'revoked'].includes(status) && !note.trim()) {
      setError(`Add a moderator note before ${status === 'rejected' ? 'rejecting' : 'revoking'} this verification.`);
      return;
    }
    if (status === 'approved' && !(approvalRetry && billingAlreadyActive)) {
      const approvalMessage = paidPlan
        ? approvalRetry
          ? `Retry paid activation for ${applicant} on ${formatVerificationPlan(plan)} at ${verificationPrice(plan, interval)}? Stripe is reconciled first; if billing is not active, this can start the subscription and first charge now.`
          : `Approve ${applicant} for ${formatVerificationPlan(plan)} at ${verificationPrice(plan, interval)}? This starts the subscription and first charge now using the saved payment method.`
        : `Approve ${applicant} with included verification eligibility? No subscription charge will be created.`;
      if (!window.confirm(`${approvalMessage}\n\nContinue?`)) return;
    }
    if (status === 'revoked') {
      const revokeMessage = ['active', 'trialing', 'canceling'].includes(billingStatus)
        ? `Revoke ${applicant}'s badge? The badge is removed now and renewal will be stopped; paid access may continue through the current billing period.`
        : `Revoke ${applicant}'s badge? The badge is removed now and any related incomplete billing will be stopped or cleaned up.`;
      if (!window.confirm(`${revokeMessage}\n\nContinue?`)) return;
    }
    return runAction(
      `verification-${application.id}-${status}-${selectedType}`,
      () => adminAPI.reviewVerificationApplication(application.id, { status, reason: note, verification_type: selectedType }),
      `Verification ${status}${status === 'approved' ? ` as ${selectedType}` : ''}.`,
    );
  };

  const searchPeople = async (event) => {
    event?.preventDefault();
    if (actionLock.current) return;
    actionLock.current = true;
    setActionId('people-search');
    setMessage('');
    setError('');
    try {
      const { data } = await adminAPI.getSocialUsers({ q: peopleSearch.trim(), suspended_only: suspendedOnly, limit: 50 });
      setSocialUsers(data?.items || []);
    } catch (err) {
      setError(getApiErrorMessage(err, `Could not search ${SOCIAL_PRODUCT_NAME} accounts.`));
    } finally {
      actionLock.current = false;
      setActionId('');
    }
  };

  const searchPosts = async (event) => {
    event?.preventDefault();
    if (actionLock.current) return;
    actionLock.current = true;
    setActionId('posts-search');
    setMessage('');
    setError('');
    try {
      submittedPostSearch.current = postSearch.trim();
      const { data } = await adminAPI.getSocialPosts({ status: postStatus, q: submittedPostSearch.current, limit: 200 });
      setAllPosts(data?.items || []);
    } catch (err) {
      setError(getApiErrorMessage(err, `Could not load ${SOCIAL_PRODUCT_NAME} posts.`));
    } finally {
      actionLock.current = false;
      setActionId('');
    }
  };

  const updateEligibility = (enabled) => runAction(
    `eligibility-${userId}-${enabled}`,
    () => adminAPI.updateVerificationEligibility(userId.trim(), { verification_eligible_override: enabled, reason: userReason }),
    `Verification eligibility ${enabled ? 'enabled' : 'disabled'}.`,
  );
  const updateStatus = (status, verificationType) => {
    if (!canDecideVerification) {
      setError('Only the Record Base owner can directly grant or revoke verification badges.');
      return;
    }
    if (!userReason.trim()) {
      setError('Add an audit reason before changing a badge.');
      return;
    }
    return runAction(
      `status-${userId}-${status}-${verificationType || ''}`,
      () => adminAPI.updateVerificationStatus(userId.trim(), { status, reason: userReason, verification_type: verificationType }),
      `Verification status set to ${status}${verificationType ? ` (${verificationType})` : ''}.`,
    );
  };
  const updatePersonEligibility = (person, enabled) => runAction(
    `person-eligibility-${person.id}-${enabled}`,
    () => adminAPI.updateVerificationEligibility(person.id, { verification_eligible_override: enabled, reason: userReason || note }),
    `${displayName(person)} verification eligibility ${enabled ? 'enabled' : 'disabled'}.`,
  );
  const updatePersonVerification = (person, status, verificationType) => {
    const reason = userReason || note;
    if (!canDecideVerification) {
      setError('Only the Record Base owner can directly grant or revoke verification badges.');
      return;
    }
    if (!reason.trim()) {
      setError('Add an audit reason before changing this badge.');
      return;
    }
    return runAction(
      `person-verification-${person.id}-${status}-${verificationType || ''}`,
      () => adminAPI.updateVerificationStatus(person.id, { status, reason, verification_type: verificationType }),
      `${displayName(person)} verification set to ${status}${verificationType ? ` (${verificationType})` : ''}.`,
    );
  };
  const assignAffiliation = (event) => {
    event?.preventDefault();
    if (!canManageBadges) {
      setError('Only the Record Base owner can manage organization affiliations.');
      return;
    }
    if (!affiliationUserId.trim() || !affiliationOrganizationId || !affiliationReason.trim()) {
      setError('Choose an account and organization, then add an audit reason.');
      return;
    }
    return runAction(
      `affiliation-assign-${affiliationUserId}-${affiliationOrganizationId}`,
      () => adminAPI.updateSocialAffiliation(affiliationUserId.trim(), {
        organization_user_id: affiliationOrganizationId,
        action: 'assign',
        relationship: affiliationRelationship,
        reason: affiliationReason,
      }),
      'Organization affiliation assigned.',
      { clearModeratorNote: false },
    ).then(() => {
      setAffiliationUserId('');
      setAffiliationReason('');
    });
  };
  const removeAffiliation = (item, affiliation) => {
    if (!affiliationReason.trim()) {
      setError('Add an audit reason before removing an affiliation.');
      return;
    }
    return runAction(
      `affiliation-remove-${item.user_id}-${affiliation.organization_user_id}`,
      () => adminAPI.updateSocialAffiliation(item.user_id, {
        organization_user_id: affiliation.organization_user_id,
        action: 'remove',
        reason: affiliationReason,
      }),
      `${affiliation.name} affiliation removed from ${item.display_name}.`,
      { clearModeratorNote: false },
    );
  };
  const updatePersonRestriction = (person, action) => {
    const duration = Number(suspensionDays);
    const reason = (userReason || note).trim();
    if (!reason) {
      setError('Add an account action note before warning or restricting this user.');
      return;
    }
    if (action === 'ban' && !window.confirm(`Permanently ban ${displayName(person)} from ${SOCIAL_PRODUCT_NAME}? Their main Record Base account will remain active.`)) {
      return;
    }
    const payload = {
      action,
      reason,
      duration_days: action === 'suspend' && Number.isFinite(duration) && duration > 0 ? duration : undefined,
    };
    const successMessages = {
      warn: `${displayName(person)} was warned by email.`,
      suspend: `${displayName(person)} was temporarily suspended from ${SOCIAL_PRODUCT_NAME}.`,
      ban: `${displayName(person)} was banned from ${SOCIAL_PRODUCT_NAME} only.`,
      clear: `${displayName(person)} was restored to ${SOCIAL_PRODUCT_NAME}.`,
    };
    return runAction(
      `person-restriction-${person.id}-${action}`,
      () => adminAPI.updateSocialUserRestriction(person.id, payload),
      successMessages[action] || `${displayName(person)} restriction updated.`,
    );
  };

  const saveAutoSettings = (patch) => {
    if (typeof adminAPI.updateSocialAutoModerationSettings !== 'function') {
      setError('Auto-moderation settings are not available from the server yet.');
      return;
    }
    runAction(
      `auto-settings-${Object.keys(patch).join('-')}`,
      () => adminAPI.updateSocialAutoModerationSettings(patch),
      'Auto-moderation settings updated.',
      { clearModeratorNote: false },
    );
  };

  const addKeyword = (event) => {
    event.preventDefault();
    const payload = { ...keywordDraft, keyword: keywordDraft.term.trim(), enabled: true };
    delete payload.term;
    if (!payload.keyword || typeof adminAPI.createSocialBlockedKeyword !== 'function') {
      if (!payload.keyword) setError('Enter a word or phrase to block.');
      else setError('Blocked-keyword controls are not available from the server yet.');
      return;
    }
    runAction(
      `keyword-add-${payload.keyword}`,
      () => adminAPI.createSocialBlockedKeyword(payload),
      `“${payload.keyword}” added to the automatic removal list.`,
      { clearModeratorNote: false },
    );
    setKeywordDraft(EMPTY_KEYWORD);
  };

  const toggleKeyword = (keyword) => {
    if (typeof adminAPI.updateSocialBlockedKeyword !== 'function') {
      setError('Blocked-keyword controls are not available from the server yet.');
      return;
    }
    runAction(
      `keyword-toggle-${keyword.id}`,
      () => adminAPI.updateSocialBlockedKeyword(keyword.id, { enabled: !keyword.enabled }),
      `“${keyword.term}” ${keyword.enabled ? 'paused' : 'activated'}.`,
      { clearModeratorNote: false },
    );
  };

  const archiveKeyword = (keyword) => {
    if (typeof adminAPI.deleteSocialBlockedKeyword !== 'function') {
      setError('Blocked-keyword controls are not available from the server yet.');
      return;
    }
    runAction(
      `keyword-delete-${keyword.id}`,
      () => adminAPI.deleteSocialBlockedKeyword(keyword.id),
      `“${keyword.term}” removed from the blocked list.`,
      { clearModeratorNote: false },
    );
  };

  const queueCount = (queue.posts || []).length + (queue.comments || []).length;
  const liveCount = (published.posts || []).length + (published.comments || []).length;
  const enabledKeywordCount = autoSettings.blocked_keywords.filter((keyword) => keyword.enabled).length;
  const filteredRemovals = useMemo(() => {
    const query = removalSearch.trim().toLowerCase();
    if (!query) return autoRemovals;
    return autoRemovals.filter((removal) => [
      removal.body,
      removal.content_preview,
      removal.content_text,
      removal.keyword,
      removal.matched_keyword,
      removal.rule?.term,
      removal.author?.name,
      removal.author_name,
      removal.author_email,
    ].some((value) => String(value || '').toLowerCase().includes(query)));
  }, [autoRemovals, removalSearch]);

  const navCounts = {
    live: liveCount,
    removed: autoRemovals.length,
    reports: reports.length,
    appeals: appeals.length,
    dmca: dmcaNotices.length,
    verification: applications.length,
  };

  const activeItem = NAV_ITEMS.find((item) => item.key === activeTab) || NAV_ITEMS[0];
  const ActiveIcon = activeItem.icon;

  return (
    <Layout>
      <div className="relative -mx-4 -my-6 min-h-[calc(100vh-8rem)] overflow-x-hidden bg-[#050608] text-[#e7e9ea] selection:bg-[#737373]/30 sm:-mx-6 lg:-mx-8 xl:-mx-10">
        <div className="mx-auto grid min-h-full w-full max-w-[1500px] xl:grid-cols-[260px_minmax(0,780px)_minmax(300px,360px)]">
          <aside className="hidden min-h-full border-r border-[#2f3336] bg-[#050608] px-3 xl:block">
            <div className="sticky top-16 max-h-[calc(100vh-4rem)] overflow-y-auto py-5">
              <SocialBrandLockup className="mb-5 px-3" />

              <nav aria-label={`${SOCIAL_PRODUCT_NAME} administration`}>
                {NAV_ITEMS.map((item) => (
                  <NavButton
                    key={item.key}
                    item={item}
                    active={activeTab === item.key}
                    count={navCounts[item.key]}
                    onClick={() => setActiveTab(item.key)}
                  />
                ))}
              </nav>

              <Link
                to="/social"
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-full border border-[#737373]/40 bg-[#737373]/10 px-4 py-2.5 text-sm font-bold text-[#e5e5e5] transition hover:border-[#737373]/70 hover:bg-[#737373]/20 focus:outline-none focus:ring-2 focus:ring-[#737373] focus:ring-offset-2 focus:ring-offset-[#050608]"
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                View public {SOCIAL_PRODUCT_NAME}
              </Link>

              <div className="mt-5 overflow-hidden rounded-2xl border border-[#2f3336] bg-gradient-to-b from-[#16181c] to-[#0b0d10] p-4 shadow-[0_12px_40px_rgba(0,0,0,0.22)]">
                <div className="flex items-center gap-2">
                  <span className={`h-2.5 w-2.5 rounded-full ${!autoApiAvailable ? 'bg-red-400' : autoSettings.enabled ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                  <p className="text-sm font-semibold text-white">{!autoApiAvailable ? 'Auto-moderation unavailable' : autoSettings.enabled ? 'Auto-moderation on' : 'Auto-moderation paused'}</p>
                </div>
                <p className="mt-2 text-xs leading-5 text-[#71767b]">{autoApiAvailable ? 'Posts go live instantly. Matching blocked terms are removed automatically.' : 'The moderation service status could not be loaded. Manual administration remains available.'}</p>
              </div>
            </div>
          </aside>

          <main className="min-w-0 overflow-x-hidden border-r border-[#2f3336] bg-black xl:min-h-full">
            <header className="sticky top-16 z-30 border-b border-[#2f3336] bg-black/80 px-4 py-3 backdrop-blur-2xl sm:px-5">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#737373]/10 text-[#737373]">
                      <ActiveIcon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <h1 className="truncate text-lg font-extrabold tracking-tight text-white sm:text-xl">{activeItem.label}</h1>
                  </div>
                  <p className="mt-0.5 text-xs text-[#71767b]">{SOCIAL_PRODUCT_NAME} safety and account operations</p>
                </div>
                <button
                  type="button"
                  onClick={load}
                  disabled={loading || Boolean(actionId)}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-transparent text-[#e7e9ea] transition hover:border-[#2f3336] hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-[#737373] disabled:opacity-50"
                  aria-label={`Refresh ${SOCIAL_PRODUCT_NAME} Control`}
                >
                  <RefreshCw className={`h-5 w-5 ${loading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </header>

            <nav className="sticky top-[129px] z-20 flex max-w-full gap-1 overflow-x-auto overscroll-x-contain border-b border-[#2f3336] bg-black/90 px-2 py-1.5 backdrop-blur-xl xl:hidden" aria-label={`${SOCIAL_PRODUCT_NAME} administration sections`}>
              {NAV_ITEMS.map((item) => (
                <NavButton
                  key={item.key}
                  item={item}
                  active={activeTab === item.key}
                  count={navCounts[item.key]}
                  onClick={() => setActiveTab(item.key)}
                  mobile
                />
              ))}
            </nav>

            {(message || error) && (
              <div role="status" className={`m-4 flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm shadow-lg ${error ? 'border-red-500/40 bg-red-500/10 text-red-200' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'}`}>
                {error ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />}
                <p className="flex-1">{error || message}</p>
                <button type="button" onClick={() => { setMessage(''); setError(''); }} className="rounded-full p-1 hover:bg-white/10" aria-label="Dismiss message"><X className="h-4 w-4" /></button>
              </div>
            )}

            <section className="border-b border-[#2f3336] bg-[#080a0d] px-4 py-3 xl:hidden">
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="mobile-moderator-note" className="text-sm font-bold text-white">Moderator note</label>
                <span className="text-[11px] text-[#71767b]">{note.length}/1,500</span>
              </div>
              <p className="mt-1 text-xs leading-5 text-[#71767b]">Attached to your next manual moderation or badge action.</p>
              <Textarea
                id="mobile-moderator-note"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Audit note for the next action…"
                maxLength={1500}
                className="mt-2 min-h-[72px] resize-none rounded-xl border-[#2f3336] bg-black text-white"
              />
            </section>

            {loading ? (
              <div className="flex min-h-[520px] items-center justify-center" role="status">
                <Loader2 className="h-8 w-8 animate-spin text-[#737373]" />
                <span className="sr-only">Loading {SOCIAL_PRODUCT_NAME} Control</span>
              </div>
            ) : (
              <div>
                {activeTab === 'overview' && (
                  <OverviewPanel
                    settings={autoSettings}
                    autoApiAvailable={autoApiAvailable}
                    enabledKeywordCount={enabledKeywordCount}
                    autoRemovals={autoRemovals}
                    reports={reports}
                    appeals={appeals}
                    applications={applications}
                    queue={queue}
                    queueCount={queueCount}
                    liveCount={liveCount}
                    actionId={actionId}
                    onNavigate={setActiveTab}
                    onReviewPost={reviewPost}
                    onReviewComment={reviewComment}
                    analytics={analytics}
                  />
                )}

                {activeTab === 'live' && (
                  <LiveContentPanel
                    posts={allPosts}
                    comments={moderationComments}
                    status={postStatus}
                    setStatus={setPostStatus}
                    search={postSearch}
                    setSearch={setPostSearch}
                    actionId={actionId}
                    onSearch={searchPosts}
                    onReviewPost={reviewPost}
                    onReviewComment={reviewComment}
                  />
                )}

                {activeTab === 'removed' && (
                  <RemovedPanel
                    removals={filteredRemovals}
                    total={autoRemovals.length}
                    search={removalSearch}
                    setSearch={setRemovalSearch}
                    keywords={autoSettings.blocked_keywords}
                    available={autoApiAvailable}
                    onNavigate={setActiveTab}
                  />
                )}

                {activeTab === 'reports' && (
                  <ReportsPanel reports={reports} status={reportStatus} setStatus={setReportStatus} actionId={actionId} onReview={reviewReport} />
                )}

                {activeTab === 'appeals' && (
                  <AppealsPanel appeals={appeals} status={appealStatus} setStatus={setAppealStatus} actionId={actionId} onReview={reviewAppeal} />
                )}

                {activeTab === 'dmca' && (
                  <CopyrightPanel notices={dmcaNotices} status={dmcaStatus} setStatus={setDmcaStatus} actionId={actionId} onReview={reviewDmca} />
                )}

                {activeTab === 'people' && (
                  <PeoplePanel
                    users={socialUsers}
                    search={peopleSearch}
                    setSearch={setPeopleSearch}
                    suspendedOnly={suspendedOnly}
                    setSuspendedOnly={setSuspendedOnly}
                    suspensionDays={suspensionDays}
                    setSuspensionDays={setSuspensionDays}
                    reason={userReason}
                    setReason={setUserReason}
                    actionId={actionId}
                    onSearch={searchPeople}
                    onVerify={updatePersonVerification}
                    onEligibility={updatePersonEligibility}
                    onRestriction={updatePersonRestriction}
                    canManageBadges={canManageBadges}
                  />
                )}

                {activeTab === 'verification' && (
                  <VerificationPanel
                    applications={applications}
                    status={verificationStatus}
                    setStatus={setVerificationStatus}
                    actionId={actionId}
                    onReview={reviewApplication}
                    userId={userId}
                    setUserId={setUserId}
                    reason={userReason}
                    setReason={setUserReason}
                    onEligibility={updateEligibility}
                    onStatus={updateStatus}
                    canAssignOfficialBadge={canAssignOfficialBadge}
                    canDecideVerification={canDecideVerification}
                    hasDecisionNote={Boolean(note.trim())}
                  />
                )}

                {activeTab === 'affiliations' && (
                  <AffiliationsPanel
                    data={affiliations}
                    userId={affiliationUserId}
                    setUserId={setAffiliationUserId}
                    organizationId={affiliationOrganizationId}
                    setOrganizationId={setAffiliationOrganizationId}
                    relationship={affiliationRelationship}
                    setRelationship={setAffiliationRelationship}
                    reason={affiliationReason}
                    setReason={setAffiliationReason}
                    actionId={actionId}
                    onAssign={assignAffiliation}
                    onRemove={removeAffiliation}
                    canManage={canManageBadges}
                  />
                )}

                {activeTab === 'settings' && (
                  <SafetySettingsPanel
                    settings={autoSettings}
                    available={autoApiAvailable}
                    keywordDraft={keywordDraft}
                    setKeywordDraft={setKeywordDraft}
                    actionId={actionId}
                    onSaveSettings={saveAutoSettings}
                    onAddKeyword={addKeyword}
                    onToggleKeyword={toggleKeyword}
                    onArchiveKeyword={archiveKeyword}
                  />
                )}
              </div>
            )}
          </main>

          <aside className="hidden min-h-full bg-[#050608] px-4 py-5 xl:block">
            <div className="sticky top-20 space-y-4">
              <section className="overflow-hidden rounded-2xl border border-[#2f3336] bg-[#0f1115] shadow-[0_14px_50px_rgba(0,0,0,0.22)]">
                <div className="border-b border-[#2f3336] px-4 py-3">
                  <h2 className="text-xl font-extrabold text-white">Safety status</h2>
                </div>
                <InsightRow icon={Zap} label="Auto-moderation" value={!autoApiAvailable ? 'Unavailable' : autoSettings.enabled ? 'Active' : 'Paused'} tone={!autoApiAvailable ? 'red' : autoSettings.enabled ? 'green' : 'amber'} />
                <InsightRow icon={Hash} label="Active terms" value={autoApiAvailable ? enabledKeywordCount : '—'} tone={autoApiAvailable ? 'blue' : 'neutral'} />
                <InsightRow icon={Trash2} label="Automated actions" value={autoApiAvailable ? autoRemovals.length : '—'} tone={autoApiAvailable && autoRemovals.length ? 'red' : 'neutral'} />
                <InsightRow icon={Flag} label="Open reports" value={reports.length} tone={reports.length ? 'amber' : 'neutral'} />
              </section>

              <section className="rounded-2xl border border-[#2f3336] bg-[#0f1115] p-4 shadow-[0_14px_50px_rgba(0,0,0,0.18)]">
                <div className="flex items-center gap-2">
                  <FileText className="h-5 w-5 text-[#737373]" />
                  <h2 className="font-bold text-white">Moderator note</h2>
                </div>
                <p className="mt-2 text-xs leading-5 text-[#71767b]">Attached to your next rejection, hide, report, appeal, copyright, or badge action.</p>
                <label htmlFor="moderator-note" className="sr-only">Moderator note</label>
                <Textarea
                  id="moderator-note"
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="Add an audit note…"
                  maxLength={1500}
                  className="mt-3 min-h-[112px] resize-none rounded-xl border-[#2f3336] bg-black text-white placeholder:text-[#71767b] focus-visible:ring-[#737373]"
                />
                <p className="mt-2 text-right text-xs text-[#71767b]">{note.length}/1,500 characters</p>
              </section>

              <section className="rounded-2xl border border-[#2f3336] bg-[#080a0d] p-4">
                <p className="text-sm font-bold text-white">How moderation works</p>
                <p className="mt-2 text-xs leading-5 text-[#71767b]">Clean posts and replies publish immediately. If enabled, blocked terms trigger automatic removal and create an audit event here. Reports, appeals, copyright, and account enforcement stay human-reviewed.</p>
              </section>
            </div>
          </aside>
        </div>

      </div>
    </Layout>
  );
}

function NavButton({ item, active, count, onClick, mobile = false }) {
  const Icon = item.icon;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`${mobile ? 'relative min-w-[72px] shrink-0 flex-col gap-1 px-2 py-2' : 'mb-1 w-full gap-3 px-3 py-2.5'} group flex items-center rounded-full text-left transition focus:outline-none focus:ring-2 focus:ring-[#737373] ${active ? 'bg-[#eff3f4] font-bold text-[#0f1419] shadow-sm' : 'text-[#e7e9ea] hover:bg-white/10'}`}
    >
      <Icon className="h-5 w-5 shrink-0" strokeWidth={active ? 2.5 : 2} />
      <span className={`${mobile ? 'max-w-[68px] truncate text-[10px] leading-none' : 'text-base'} whitespace-nowrap`}>{item.label}</span>
      {typeof count === 'number' && count > 0 && <span className={`${mobile ? 'absolute right-1 top-0 min-w-4 px-1' : 'ml-auto px-2'} rounded-full bg-[#737373] py-0.5 text-center text-[10px] font-bold text-white`}>{count > 99 ? '99+' : count}</span>}
    </button>
  );
}

function OverviewPanel({ settings, autoApiAvailable, enabledKeywordCount, autoRemovals, reports, appeals, applications, queue, queueCount, liveCount, actionId, onNavigate, onReviewPost, onReviewComment, analytics }) {
  const workItems = [
    { label: 'Reports waiting', value: reports.length, tab: 'reports', icon: Flag, tone: 'text-amber-300' },
    { label: 'Appeals waiting', value: appeals.length, tab: 'appeals', icon: RotateCcw, tone: 'text-sky-300' },
    { label: 'Badge applications', value: applications.length, tab: 'verification', icon: BadgeCheck, tone: 'text-[#737373]' },
  ];
  return (
    <div>
      <section className="relative overflow-hidden border-b border-[#2f3336] bg-gradient-to-br from-[#111111] via-black to-black p-4 sm:p-6">
        <div className="pointer-events-none absolute -right-20 -top-28 h-64 w-64 rounded-full bg-[#737373]/10 blur-3xl" aria-hidden="true" />
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="relative min-w-0">
            <div className="flex items-center gap-2">
              <span className={`h-2.5 w-2.5 rounded-full ${!autoApiAvailable ? 'bg-red-400' : settings.enabled ? 'bg-emerald-400' : 'bg-amber-400'}`} />
              <p className="text-sm font-bold text-white">{!autoApiAvailable ? 'Automatic safety status is unavailable' : settings.enabled ? 'Automatic safety is active' : 'Automatic safety is paused'}</p>
            </div>
            <h2 className="mt-3 max-w-xl text-3xl font-black tracking-[-0.035em] text-white sm:text-4xl">{autoApiAvailable ? 'Posts go live. Bad matches come down.' : 'Automatic safety needs a status refresh.'}</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[#71767b]">{autoApiAvailable ? `${SOCIAL_PRODUCT_NAME} publishes new posts and replies instantly, while active blocked terms remove matching content and keep an audit record.` : 'The service could not be reached, so this panel is not assuming that keyword screening is active, paused, or empty.'}</p>
          </div>
          <button type="button" onClick={() => onNavigate('settings')} className="relative shrink-0 rounded-full border border-[#536471] bg-black/40 px-4 py-2 text-sm font-bold text-white transition hover:border-[#8b98a5] hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-[#737373]">Edit rules</button>
        </div>
        {!autoApiAvailable && <ApiNotice />}
      </section>

      <section className="grid grid-cols-2 gap-px border-b border-[#2f3336] bg-[#2f3336] sm:grid-cols-4">
        <Metric label="Live content" value={liveCount} icon={Activity} />
        <Metric label="Active terms" value={autoApiAvailable ? enabledKeywordCount : '—'} icon={Hash} />
        <Metric label="Automated actions" value={autoApiAvailable ? autoRemovals.length : '—'} icon={Trash2} />
        <Metric label="Human queue" value={reports.length + appeals.length} icon={Users} />
      </section>

      <SectionTitle icon={Activity} title="Last 30 days" subtitle="TRB Today activity, safety, and membership signals" />
      <section className="border-b border-[#2f3336] bg-[#080808] p-4 sm:p-5">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {[['Active users', analytics?.summary?.active_users], ['Posts', analytics?.summary?.posts], ['Replies', analytics?.summary?.replies], ['Removals', analytics?.summary?.removals], ['Reports', analytics?.summary?.reports], ['Warnings', analytics?.summary?.warnings], ['Paid members', analytics?.summary?.paid_memberships]].map(([label, value]) => <div key={label} className="rounded-xl border border-[#2f3336] bg-[#111] p-3"><p className="text-[10px] font-bold uppercase tracking-wider text-[#71767b]">{label}</p><p className="mt-1 text-2xl font-black text-white">{Number(value || 0).toLocaleString()}</p></div>)}
        </div>
        <div className="mt-4 flex h-28 items-end gap-1 rounded-xl border border-[#2f3336] bg-black p-3" aria-label="Daily posts and replies chart">
          {(analytics?.daily || []).map((day) => { const total = Number(day.posts || 0) + Number(day.replies || 0); const maximum = Math.max(1, ...(analytics.daily || []).map((item) => Number(item.posts || 0) + Number(item.replies || 0))); return <div key={day.date} title={`${day.date}: ${day.posts || 0} posts, ${day.replies || 0} replies`} className="min-w-1 flex-1 rounded-t bg-gradient-to-t from-[#525252] to-[#d4d4d4]" style={{ height: `${Math.max(4, (total / maximum) * 100)}%` }} />; })}
        </div>
      </section>

      <SectionTitle icon={Gauge} title="Needs attention" subtitle="Human decisions that remain with your team" />
      <section className="border-b border-[#2f3336] bg-[#050608]">
        {workItems.map((item) => (
          <button key={item.label} type="button" onClick={() => onNavigate(item.tab)} className="group flex w-full items-center gap-3 border-t border-[#2f3336] px-4 py-3.5 text-left transition first:border-t-0 hover:bg-white/[0.04] focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[#737373] sm:px-5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.04] transition group-hover:bg-white/[0.08]">
              <item.icon className={`h-4 w-4 ${item.tone}`} />
            </span>
            <span className="flex-1 text-sm font-semibold text-white">{item.label}</span>
            <span className="min-w-7 rounded-full bg-white/[0.06] px-2 py-1 text-center text-xs font-extrabold text-white">{item.value}</span>
            <ChevronRight className="h-4 w-4 text-[#71767b]" />
          </button>
        ))}
      </section>

      <SectionTitle icon={Trash2} title="Latest automatic removals" subtitle="The newest keyword matches" action="View all" onAction={() => onNavigate('removed')} />
      <section className="border-b border-[#2f3336]">
        {autoApiAvailable && autoRemovals.slice(0, 4).map((removal) => <RemovalRow key={removal.id || `${removal.target_id}-${removal.created_at}`} removal={removal} />)}
        {autoApiAvailable && !autoRemovals.length && <EmptyState icon={Sparkles} title="No automatic removals" body="When content matches an active blocked term, the audit event will appear here." compact />}
        {!autoApiAvailable && <EmptyState icon={AlertTriangle} title="Removal status unavailable" body="The automatic moderation service could not be reached. This is not a confirmed zero-removal state." compact />}
      </section>

      {queueCount > 0 && (
        <>
          <SectionTitle icon={Clock3} title="Legacy review backlog" subtitle={`${queueCount} item${queueCount === 1 ? '' : 's'} created before instant publishing`} />
          <LegacyQueue posts={queue.posts || []} comments={queue.comments || []} actionId={actionId} onReviewPost={onReviewPost} onReviewComment={onReviewComment} />
        </>
      )}
    </div>
  );
}

function LiveContentPanel({ posts, comments, status, setStatus, search, setSearch, actionId, onSearch, onReviewPost, onReviewComment }) {
  const statusLabel = REVIEW_STATUSES.find((option) => option.value === status)?.label || 'Selected status';
  return (
    <div>
      <section className="border-b border-[#2f3336] bg-[#080a0d] p-4 sm:p-5">
        <h2 className="text-xl font-extrabold text-white">Search every post</h2>
        <p className="mt-1 text-sm text-[#71767b]">Review what is live, hidden, rejected, or still left in the legacy queue.</p>
        <form onSubmit={onSearch} className="mt-4 grid min-w-0 gap-3 sm:grid-cols-[180px_minmax(0,1fr)_auto]">
          <Select value={status} onChange={(event) => setStatus(event.target.value)} disabled={Boolean(actionId)} aria-label="Post status">
            {REVIEW_STATUSES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </Select>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#71767b]" />
            <Input value={search} onChange={(event) => setSearch(event.target.value)} disabled={Boolean(actionId)} placeholder="Search text, account, artist, or post ID" className="w-full rounded-full border-[#2f3336] bg-black pl-10 text-white placeholder:text-[#71767b]" />
          </div>
          <Button type="submit" disabled={Boolean(actionId)} className="rounded-full bg-white px-5 font-bold text-black hover:bg-[#d7dbdc]">
            {actionId === 'posts-search' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Search
          </Button>
        </form>
      </section>

      <SectionTitle icon={MessageSquare} title="Posts" subtitle={`${posts.length} result${posts.length === 1 ? '' : 's'}`} />
      <section className="border-b border-[#2f3336]">
        {posts.map((post) => <AdminPostRow key={post.id} post={post} actionId={actionId} onReview={onReviewPost} />)}
        {!posts.length && <EmptyState icon={MessageSquare} title="No posts found" body="Try another status or search term." compact />}
      </section>

      <SectionTitle icon={MessageCircle} title="Replies" subtitle={`${comments.length} ${statusLabel.toLowerCase()} result${comments.length === 1 ? '' : 's'} loaded`} />
      <section>
        {comments.slice(0, 200).map((comment) => <ReplyRow key={comment.id} comment={comment} actionId={actionId} onReview={onReviewComment} />)}
        {!comments.length && <EmptyState icon={MessageCircle} title="No replies found" body="Try another moderation status." compact />}
      </section>
    </div>
  );
}

function AdminPostRow({ post, actionId, onReview }) {
  const status = post.review_status || post.moderation_status || 'approved';
  return (
    <article className="border-t border-[#2f3336] p-4 transition first:border-t-0 hover:bg-white/[0.025] sm:p-5">
      <div className="mb-3 flex min-w-0 flex-wrap items-center gap-2 rounded-xl border border-[#2f3336] bg-[#080a0d] px-3 py-2">
        <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#71767b]">Moderation</span>
        <StatusPill label={status} tone={status === 'approved' ? 'green' : status === 'pending_review' ? 'amber' : 'red'} />
        {post.sponsored_review_flag && <StatusPill label="Sponsor flag" tone="amber" />}
        <span className="min-w-0 flex-1 truncate text-right text-[11px] text-[#71767b]">ID {post.id}</span>
      </div>
      <SocialPostCard post={post} compact />
      {post.review_note && <p className="mt-3 rounded-xl bg-[#16181c] px-3 py-2 text-xs text-[#8b98a5]">Moderator note: {post.review_note}</p>}
      <div className="mt-4 flex flex-wrap gap-2 border-t border-[#2f3336]/70 pt-3">
        {status !== 'approved' && <ActionButton disabled={Boolean(actionId)} loading={actionId === `post-${post.id}-approved`} onClick={() => onReview(post, 'approved')} icon={CheckCircle2} label="Restore live" positive />}
        {status !== 'rejected' && <ActionButton disabled={Boolean(actionId)} loading={actionId === `post-${post.id}-rejected`} onClick={() => onReview(post, 'rejected')} icon={XCircle} label="Reject" />}
        {status !== 'hidden' && <ActionButton disabled={Boolean(actionId)} loading={actionId === `post-${post.id}-hidden`} onClick={() => onReview(post, 'hidden')} icon={EyeOff} label="Remove from feed" danger />}
      </div>
    </article>
  );
}

function ReplyRow({ comment, actionId, onReview, pending = false }) {
  const name = comment.author?.name || comment.author_name || 'Record Base account';
  const status = comment.review_status || (pending ? 'pending_review' : 'approved');
  return (
    <article className="border-t border-[#2f3336] px-4 py-4 transition first:border-t-0 hover:bg-white/[0.025] sm:px-5">
      <div className="flex gap-3">
        <Avatar name={name} src={comment.author?.profile_image_url} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-bold text-white">{name}</p>
            {comment.author?.verified && <VerifiedBadge type={comment.author.verification_type || 'blue'} />}
            <StatusPill label={pending ? 'Legacy pending' : status} tone={status === 'approved' ? 'green' : status === 'pending_review' ? 'amber' : 'red'} />
            <time className="text-xs text-[#71767b]">{formatDate(comment.created_at)}</time>
          </div>
          <p className="mt-2 break-words whitespace-pre-wrap text-[15px] leading-6 text-[#e7e9ea]">{comment.body}</p>
          <p className="mt-2 break-all text-xs text-[#71767b]">Reply to post {comment.post_id}</p>
          <div className="mt-4 flex flex-wrap gap-2 border-t border-[#2f3336]/70 pt-3">
            {status !== 'approved' && <ActionButton disabled={Boolean(actionId)} loading={actionId === `comment-${comment.id}-approved`} onClick={() => onReview(comment, 'approved')} icon={CheckCircle2} label={pending ? 'Publish' : 'Restore live'} positive />}
            {status !== 'rejected' && <ActionButton disabled={Boolean(actionId)} loading={actionId === `comment-${comment.id}-rejected`} onClick={() => onReview(comment, 'rejected')} icon={XCircle} label="Reject" />}
            {status !== 'hidden' && <ActionButton disabled={Boolean(actionId)} loading={actionId === `comment-${comment.id}-hidden`} onClick={() => onReview(comment, 'hidden')} icon={EyeOff} label="Remove" danger />}
          </div>
        </div>
      </div>
    </article>
  );
}

function RemovedPanel({ removals, total, search, setSearch, keywords, available, onNavigate }) {
  return (
    <div>
      <section className="border-b border-[#2f3336] bg-[#080a0d] p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-xl font-extrabold text-white">Automatic removal log</h2>
            <p className="mt-1 max-w-xl text-sm leading-6 text-[#71767b]">An immutable view of posts and replies removed because they matched an enabled safety rule.</p>
          </div>
          <button type="button" onClick={() => onNavigate('settings')} className="shrink-0 rounded-full border border-[#536471] px-4 py-2 text-sm font-bold text-white transition hover:border-[#8b98a5] hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-[#737373]">Blocked terms</button>
        </div>
        <div className="relative mt-4">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-[#71767b]" />
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search removed text, account, or matched term" className="w-full rounded-full border border-transparent bg-[#202327] pl-11 text-white placeholder:text-[#71767b] focus-visible:border-[#737373] focus-visible:ring-[#737373]" />
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {available && keywords.filter((keyword) => keyword.enabled).slice(0, 12).map((keyword) => <StatusPill key={keyword.id} label={keyword.term} tone="red" />)}
          {available && !keywords.some((keyword) => keyword.enabled) && <span className="text-xs text-[#71767b]">No enabled terms</span>}
          {!available && <span className="text-xs font-semibold text-red-200">Blocked-term status unavailable</span>}
        </div>
        {!available && <ApiNotice />}
      </section>
      <div className="flex items-center justify-between border-b border-[#2f3336] px-4 py-3 text-xs text-[#71767b] sm:px-5">
        <span>{available ? `${removals.length} shown` : 'Removal log unavailable'}</span>
        <span>{available ? `${total} total loaded` : 'Status unknown'}</span>
      </div>
      <section>
        {available && removals.map((removal) => <RemovalRow key={removal.id || `${removal.target_id}-${removal.created_at}`} removal={removal} />)}
        {available && !removals.length && <EmptyState icon={Trash2} title={search ? 'No removal matches' : 'Nothing removed yet'} body={search ? 'Try a different search.' : 'Keyword matches will appear here with the responsible rule and original content metadata.'} />}
        {!available && <EmptyState icon={AlertTriangle} title="Removal log unavailable" body="Retry after the automatic moderation service is available." />}
      </section>
    </div>
  );
}

function RemovalRow({ removal }) {
  const rule = removal.rule || {};
  const term = rule.term || removal.matched_keyword || removal.keyword || 'Blocked term';
  const body = removal.body || removal.content_preview || removal.content_text || removal.excerpt || 'Content text was not retained.';
  const author = removal.author || {};
  const authorName = removal.author_name || displayName(author) || removal.author_email;
  const targetType = removal.target_type || removal.content_type || 'post';
  return (
    <article className="border-t border-[#2f3336] px-4 py-4 transition first:border-t-0 hover:bg-red-500/[0.025] sm:px-5">
      <div className="flex gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-500/15 text-red-300"><Trash2 className="h-5 w-5" /></div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-bold text-white">{removal.action === 'review' ? 'Held' : removal.action === 'urgent_lock' ? 'Urgently removed' : 'Removed'} {targetType}</p>
            <StatusPill label={term} tone="red" />
            {(rule.category || removal.category) && <StatusPill label={rule.category || removal.category} tone="neutral" />}
            {Number.isFinite(Number(removal.risk_score)) && <StatusPill label={`Risk ${Number(removal.risk_score)}`} tone="amber" />}
          </div>
          <p className="mt-2 line-clamp-4 break-words whitespace-pre-wrap text-sm leading-6 text-[#cfd2d4]">{body}</p>
          <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#71767b]">
            <span>{authorName}</span>
            <span>{formatDate(removal.created_at || removal.removed_at)}</span>
            {(removal.target_id || removal.content_id) && <span className="break-all">ID: {removal.target_id || removal.content_id}</span>}
          </div>
          {(removal.reason || rule.note) && <p className="mt-2 text-xs text-[#8b98a5]">{removal.reason || rule.note}</p>}
          {Array.isArray(removal.signals) && removal.signals.length > 0 && <p className="mt-2 break-words text-xs text-[#71767b]">Signals: {removal.signals.join(', ')}</p>}
        </div>
      </div>
    </article>
  );
}

function ReportsPanel({ reports, status, setStatus, actionId, onReview }) {
  return (
    <ListPanel icon={Flag} title="User reports" subtitle="Review reports without automatically removing content." count={reports.length} toolbar={<Filter value={status} onChange={setStatus} options={REPORT_STATUSES} disabled={Boolean(actionId)} label="Report status" />}>
      {reports.map((report) => (
        <CaseRow key={report.id} icon={Flag} title={report.reason_label || report.reason || `${SOCIAL_PRODUCT_NAME} report`} status={report.moderation_status || report.status} meta={`${report.target_type || 'content'} · ${report.target_id || 'No target ID'}`} body={report.details || 'No additional details provided.'} createdAt={report.created_at}>
          <ActionButton disabled={Boolean(actionId)} loading={actionId === `report-${report.id}-actioned`} onClick={() => onReview(report, 'actioned')} icon={ShieldCheck} label="Actioned" positive />
          <ActionButton disabled={Boolean(actionId)} loading={actionId === `report-${report.id}-resolved`} onClick={() => onReview(report, 'resolved')} icon={CheckCircle2} label="Resolve" />
          <ActionButton disabled={Boolean(actionId)} loading={actionId === `report-${report.id}-dismissed`} onClick={() => onReview(report, 'dismissed')} icon={XCircle} label="Dismiss" />
        </CaseRow>
      ))}
      {!reports.length && <EmptyState icon={Flag} title="No reports here" body="New reports will appear in this queue for a human decision." />}
    </ListPanel>
  );
}

function AppealsPanel({ appeals, status, setStatus, actionId, onReview }) {
  return (
    <ListPanel icon={RotateCcw} title="Enforcement appeals" subtitle="Give people a clear human review after an enforcement action." count={appeals.length} toolbar={<Filter value={status} onChange={setStatus} options={APPEAL_STATUSES} disabled={Boolean(actionId)} label="Appeal status" />}>
      {appeals.map((appeal) => (
        <CaseRow key={appeal.id} icon={RotateCcw} title={`${appeal.target_type || 'Content'} appeal`} status={appeal.status} meta={`${appeal.target_id || 'No target ID'} · ${appeal.user_email || 'Unknown account'}`} body={appeal.reason || 'No appeal reason provided.'} createdAt={appeal.created_at}>
          <ActionButton disabled={Boolean(actionId)} loading={actionId === `appeal-${appeal.id}-reviewing`} onClick={() => onReview(appeal, 'reviewing')} icon={ShieldCheck} label="Reviewing" />
          <ActionButton disabled={Boolean(actionId)} loading={actionId === `appeal-${appeal.id}-approved`} onClick={() => onReview(appeal, 'approved')} icon={CheckCircle2} label="Approve appeal" positive />
          <ActionButton disabled={Boolean(actionId)} loading={actionId === `appeal-${appeal.id}-rejected`} onClick={() => onReview(appeal, 'rejected')} icon={XCircle} label="Reject appeal" danger />
          <ActionButton disabled={Boolean(actionId)} loading={actionId === `appeal-${appeal.id}-closed`} onClick={() => onReview(appeal, 'closed')} icon={EyeOff} label="Close" />
        </CaseRow>
      ))}
      {!appeals.length && <EmptyState icon={RotateCcw} title="No appeals here" body="Appeals matching this status will appear here." />}
    </ListPanel>
  );
}

function CopyrightPanel({ notices, status, setStatus, actionId, onReview }) {
  return (
    <ListPanel icon={Copyright} title="Copyright notices" subtitle="DMCA notices remain separate from community reports and keyword automation." count={notices.length} toolbar={<Filter value={status} onChange={setStatus} options={DMCA_STATUSES} disabled={Boolean(actionId)} label="Copyright status" />}>
      {notices.map((notice) => (
        <CaseRow key={notice.id} icon={Copyright} title={notice.rights_owner || 'Copyright claimant'} status={notice.status} meta={`${notice.target_type || 'content'} · ${notice.target_id || 'No target ID'} · ${notice.claimant_email || 'No email'}`} body={notice.work_description || 'No work description provided.'} createdAt={notice.created_at} link={notice.target_url}>
          <ActionButton disabled={Boolean(actionId)} loading={actionId === `dmca-${notice.id}-disabled-true`} onClick={() => onReview(notice, 'disabled', true)} icon={EyeOff} label="Disable access" danger />
          <ActionButton disabled={Boolean(actionId)} loading={actionId === `dmca-${notice.id}-counter_notice_received-false`} onClick={() => onReview(notice, 'counter_notice_received')} icon={RotateCcw} label="Counter notice" />
          <ActionButton disabled={Boolean(actionId)} loading={actionId === `dmca-${notice.id}-resolved-false`} onClick={() => onReview(notice, 'resolved')} icon={CheckCircle2} label="Resolve" positive />
          <ActionButton disabled={Boolean(actionId)} loading={actionId === `dmca-${notice.id}-dismissed-false`} onClick={() => onReview(notice, 'dismissed')} icon={XCircle} label="Dismiss" />
        </CaseRow>
      ))}
      {!notices.length && <EmptyState icon={Copyright} title="No copyright notices here" body="Notices matching this status will appear here." />}
    </ListPanel>
  );
}

function PeoplePanel({ users, search, setSearch, suspendedOnly, setSuspendedOnly, suspensionDays, setSuspensionDays, reason, setReason, actionId, onSearch, onVerify, onEligibility, onRestriction, canManageBadges }) {
  return (
    <div>
      <section className="border-b border-[#2f3336] bg-[#080a0d] p-4 sm:p-5">
        <h2 className="text-xl font-extrabold text-white">Account controls</h2>
        <p className="mt-1 text-sm text-[#71767b]">Warn, suspend, or ban people from {SOCIAL_PRODUCT_NAME} without affecting their Record Base distribution account.</p>
        <form onSubmit={onSearch} className="mt-4 grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_110px_150px_auto]">
          <div className="relative min-w-0 sm:col-span-2 lg:col-span-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#71767b]" />
            <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name, email, handle, label, or ID" className="w-full rounded-full border-[#2f3336] bg-black pl-10 text-white" />
          </div>
          <select value={suspensionDays} onChange={(event) => setSuspensionDays(event.target.value)} className="h-10 w-full rounded-full border border-[#2f3336] bg-black px-3 text-sm text-white" aria-label="Temporary suspension length">
            <option value="1">Suspend 1 day</option>
            <option value="3">Suspend 3 days</option>
            <option value="7">Suspend 7 days</option>
            <option value="14">Suspend 14 days</option>
            <option value="30">Suspend 30 days</option>
          </select>
          <label className="flex min-h-10 items-center gap-2 rounded-full border border-[#2f3336] bg-black px-3 text-sm text-[#e7e9ea] transition hover:bg-white/[0.03]">
            <input type="checkbox" checked={suspendedOnly} onChange={(event) => setSuspendedOnly(event.target.checked)} className="h-4 w-4 accent-[#737373]" /> Restricted only
          </label>
          <Button type="submit" disabled={Boolean(actionId)} className="rounded-full bg-white px-5 font-bold text-black hover:bg-[#d7dbdc]">{actionId === 'people-search' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Search</Button>
        </form>
        <label htmlFor="people-action-reason" className="mt-4 block text-xs font-semibold uppercase tracking-wide text-[#71767b]">Account action note</label>
        <Textarea id="people-action-reason" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Required reason for warnings, suspensions, bans, restores, or badge changes…" className="mt-2 min-h-[72px] rounded-xl border-[#2f3336] bg-black text-white" />
      </section>

      <section>
        {users.map((person) => <PersonRow key={person.id} person={person} actionId={actionId} suspensionDays={suspensionDays} onVerify={onVerify} onEligibility={onEligibility} onRestriction={onRestriction} canManageBadges={canManageBadges} hasAuditReason={Boolean(reason.trim())} />)}
        {!users.length && <EmptyState icon={Users} title="No accounts found" body="Try a different name, email, handle, or ID." />}
      </section>
    </div>
  );
}

function PersonRow({ person, actionId, suspensionDays, onVerify, onEligibility, onRestriction, canManageBadges, hasAuditReason }) {
  const name = displayName(person);
  const restriction = person.social_suspension;
  const restricted = Boolean(restriction?.active);
  const socialBanned = restriction?.type === 'ban';
  const verificationStatus = person.verification_status || 'unverified';
  return (
    <article className="border-b border-[#2f3336] p-4 transition hover:bg-white/[0.025] sm:p-5">
      <div className="flex items-start gap-3">
        <Avatar name={name} src={person.social_profile?.profile_image_url} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate font-bold text-white">{name}</p>
            {person.verified && <VerifiedBadge type={person.verification_type || 'blue'} />}
            <AffiliationBadges affiliations={person.affiliations} />
            <StatusPill label={verificationStatus} tone={person.verified ? 'green' : verificationStatus === 'revoked' ? 'red' : 'neutral'} />
            {restricted && <StatusPill label={socialBanned ? `${SOCIAL_PRODUCT_NAME} banned` : `${SOCIAL_PRODUCT_NAME} suspended`} tone="red" />}
            {person.social_warning_count > 0 && <StatusPill label={person.social_warning ? `${person.social_warning_count} warning${person.social_warning_count === 1 ? '' : 's'} · awaiting acknowledgement` : `${person.social_warning_count} warning${person.social_warning_count === 1 ? '' : 's'}`} tone={person.social_warning ? 'red' : 'neutral'} />}
            {person.banned_at && <StatusPill label="Record Base account banned" tone="red" />}
          </div>
          <p className="mt-1 truncate text-sm text-[#71767b]">{person.social_profile?.handle ? `@${person.social_profile.handle} · ` : ''}{person.email}</p>
          <p className="mt-1 truncate text-xs text-[#71767b]">{person.role || 'user'} · ID {person.id}</p>
          {person.social_profile?.bio && <p className="mt-3 line-clamp-2 text-sm leading-5 text-[#cfd2d4]">{person.social_profile.bio}</p>}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-3 overflow-hidden rounded-xl border border-[#2f3336] text-center">
        <MiniStat label="Posts" value={person.counts?.posts || 0} />
        <MiniStat label="Replies" value={person.counts?.comments || 0} />
        <MiniStat label="Reports" value={person.counts?.reports || 0} />
      </div>

      {person.social_warning_count > 0 && person.social_last_warning_reason && (
        <div className="mt-4 rounded-xl border border-amber-500/25 bg-amber-500/[0.07] p-3 text-sm text-amber-100">
          <p className="text-xs font-bold uppercase tracking-wide text-amber-300">Latest warning{person.social_warning ? ' · awaiting acknowledgement' : ' · acknowledged'}</p>
          <p className="mt-1">{person.social_last_warning_reason}</p>
        </div>
      )}

      {restricted && (
        <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-100">
          <p>{restriction.reason || 'No restriction reason recorded.'}</p>
          <p className="mt-1 text-xs text-red-200/70">{socialBanned ? `Permanent ${SOCIAL_PRODUCT_NAME}-only ban` : `Temporary suspension until ${formatDate(restriction.suspended_until)}`}</p>
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2 border-t border-[#2f3336]/70 pt-3">
        {canManageBadges && <BadgeSelector person={person} actionId={actionId} hasAuditReason={hasAuditReason} onVerify={onVerify} />}
        {canManageBadges && <ActionButton disabled={Boolean(actionId)} loading={actionId === `person-eligibility-${person.id}-true`} onClick={() => onEligibility(person, true)} icon={ShieldCheck} label="Allow application" />}
        {canManageBadges && <ActionButton disabled={Boolean(actionId)} loading={actionId === `person-eligibility-${person.id}-false`} onClick={() => onEligibility(person, false)} icon={XCircle} label="Block application" />}
        <ActionButton disabled={Boolean(actionId) || !hasAuditReason} loading={actionId === `person-restriction-${person.id}-warn`} onClick={() => onRestriction(person, 'warn')} icon={AlertTriangle} label="Warn user" />
        {!restricted && <ActionButton disabled={Boolean(actionId) || !hasAuditReason} loading={actionId === `person-restriction-${person.id}-suspend`} onClick={() => onRestriction(person, 'suspend')} icon={Clock3} label={`Suspend ${suspensionDays || 7} days`} danger />}
        {!socialBanned && <ActionButton disabled={Boolean(actionId) || !hasAuditReason} loading={actionId === `person-restriction-${person.id}-ban`} onClick={() => onRestriction(person, 'ban')} icon={UserX} label={`Ban from ${SOCIAL_PRODUCT_NAME}`} danger />}
        {restricted && <ActionButton disabled={Boolean(actionId) || !hasAuditReason} loading={actionId === `person-restriction-${person.id}-clear`} onClick={() => onRestriction(person, 'clear')} icon={UserCheck} label={`Restore ${SOCIAL_PRODUCT_NAME}`} positive />}
      </div>
    </article>
  );
}

function AffiliationsPanel({ data, userId, setUserId, organizationId, setOrganizationId, relationship, setRelationship, reason, setReason, actionId, onAssign, onRemove, canManage }) {
  const organizations = data?.organizations || [];
  const items = data?.items || [];
  const total = items.reduce((sum, item) => sum + (item.affiliations?.length || 0), 0);
  const selectedOrganization = organizations.find((organization) => organization.id === organizationId);
  return (
    <div>
      <section className="border-b border-[#2f3336] bg-[#080a0d] p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/5 text-[#d4d4d4]"><Building2 className="h-5 w-5" /></span>
          <div>
            <h2 className="text-xl font-extrabold text-white">Organization affiliations</h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-[#71767b]">Display a verified organization’s small profile badge beside a person’s main verification badge. Hovering or focusing the badge shows the organization name.</p>
          </div>
        </div>
        {canManage ? (
          <form onSubmit={onAssign} className="mt-5 grid gap-3 rounded-2xl border border-[#2f3336] bg-[#0f1115] p-4 lg:grid-cols-2">
            <label className="text-xs font-semibold text-[#8b98a5]">Account ID
              <Input value={userId} onChange={(event) => setUserId(event.target.value)} placeholder="Paste the person’s user ID" className="mt-1 w-full border-[#2f3336] bg-black text-white" />
            </label>
            <label className="text-xs font-semibold text-[#8b98a5]">Verified organization
              <Select value={organizationId} onChange={(event) => {
                const nextOrganizationId = event.target.value;
                setOrganizationId(nextOrganizationId);
                const nextOrganization = organizations.find((organization) => organization.id === nextOrganizationId);
                if (!nextOrganization?.staff_eligible && relationship === 'staff') setRelationship('affiliate');
              }} className="mt-1 w-full rounded-lg">
                <option value="">Choose an organization</option>
                {organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.display_name}{organization.handle ? ` (@${organization.handle})` : ''} · {organization.verification_type}</option>)}
              </Select>
            </label>
            <label className="text-xs font-semibold text-[#8b98a5]">Relationship
              <Select value={relationship} onChange={(event) => setRelationship(event.target.value)} className="mt-1 w-full rounded-lg">
                <option value="affiliate">Organization affiliation</option>
                <option value="staff" disabled={!selectedOrganization?.staff_eligible}>TRB Staff</option>
              </Select>
              {relationship === 'staff' && <span className="mt-1 block text-[11px] text-[#71767b]">Uses the compact Record Base logo beside the main checkmark, just like an X employee affiliation.</span>}
            </label>
            <label className="text-xs font-semibold text-[#8b98a5] lg:col-span-2">Audit reason
              <Textarea value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Why this account officially represents or belongs to the organization" className="mt-1 min-h-[80px] border-[#2f3336] bg-black text-white" />
            </label>
            <div className="lg:col-span-2"><Button type="submit" disabled={Boolean(actionId) || !userId.trim() || !organizationId || !reason.trim()} className="rounded-full bg-white px-5 font-bold text-black hover:bg-gray-200">{actionId?.startsWith('affiliation-assign-') ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Building2 className="mr-2 h-4 w-4" />}Assign affiliation</Button></div>
          </form>
        ) : <p className="mt-4 rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-sm text-amber-200">Only the Record Base owner can change affiliation badges.</p>}
        {!organizations.length && <p className="mt-3 text-xs text-amber-300">Assign a gold organization badge or Official Record Base badge to an organization account before creating affiliations.</p>}
      </section>

      <section>
        <div className="flex items-center justify-between border-b border-[#2f3336] px-4 py-3 sm:px-5"><h3 className="font-bold text-white">Current affiliations</h3><span className="text-xs text-[#71767b]">{total} assigned</span></div>
        {items.flatMap((item) => (item.affiliations || []).map((affiliation) => (
          <article key={`${item.user_id}-${affiliation.organization_user_id}`} className="flex flex-col gap-3 border-b border-[#2f3336] p-4 sm:flex-row sm:items-center sm:p-5">
            <Avatar name={item.display_name} src={item.profile_image_url} size="lg" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2"><p className="truncate font-bold text-white">{item.display_name}</p><VerifiedBadge type={item.verification_type || 'blue'} /><AffiliationBadges affiliations={[affiliation]} /></div>
              <p className="mt-1 text-sm text-[#71767b]">{affiliation.relationship === 'staff' ? `TRB Staff · Affiliated with ${affiliation.name}` : `Affiliated with ${affiliation.name}`}{item.handle ? ` · @${item.handle}` : ''}</p>
              <p className="mt-1 truncate text-xs text-[#555]">User ID {item.user_id}</p>
            </div>
            {canManage && <ActionButton disabled={Boolean(actionId) || !reason.trim()} loading={actionId === `affiliation-remove-${item.user_id}-${affiliation.organization_user_id}`} onClick={() => onRemove(item, affiliation)} icon={XCircle} label="Remove affiliation" danger />}
          </article>
        )))}
        {!total && <EmptyState icon={Building2} title="No affiliations assigned" body="Choose a verified organization and connect its first official representative." />}
      </section>
    </div>
  );
}

function VerificationPanel({ applications, status, setStatus, actionId, onReview, userId, setUserId, reason, setReason, onEligibility, onStatus, canAssignOfficialBadge, canDecideVerification, hasDecisionNote }) {
  return (
    <div>
      <section className="border-b border-[#2f3336] bg-[#080a0d] p-4 sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-xl font-extrabold text-white">Badge applications</h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-[#71767b]">Every blue or gold badge waits for owner review. Payment methods are saved first, but Stripe charges only after approval.</p>
          </div>
          <Filter value={status} onChange={setStatus} options={VERIFICATION_STATUSES} disabled={Boolean(actionId)} label="Application status" />
        </div>
      </section>

      <section className="border-b border-[#2f3336]">
        {applications.map((application) => <VerificationApplicationCard key={application.id} application={application} actionId={actionId} onReview={onReview} canDecideVerification={canDecideVerification} hasDecisionNote={hasDecisionNote} />)}
        {!applications.length && <EmptyState icon={BadgeCheck} title="No badge applications here" body="Applications matching this status will appear here." />}
      </section>

      {canDecideVerification && <section className="bg-[#080a0d] p-4 sm:p-5">
        <h2 className="text-lg font-extrabold text-white">Direct badge and application controls</h2>
        <p className="mt-1 text-sm leading-6 text-[#71767b]">The owner can directly assign blue, gold, or Official Record Base badges to any account, or remove its current badge. Paid applications still stay in the review queue unless you use this owner override.</p>
        <div className="mt-4 space-y-3 rounded-2xl border border-[#2f3336] bg-[#0f1115] p-4 shadow-lg">
          <Input value={userId} onChange={(event) => setUserId(event.target.value)} placeholder="User ID" className="w-full rounded-full border-[#2f3336] bg-black text-white" />
          <Textarea value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Required reason / audit note for any badge change" className="min-h-[84px] rounded-xl border-[#2f3336] bg-black text-white" />
          <div className="flex flex-wrap gap-2">
            {canDecideVerification && <ActionButton disabled={!userId.trim() || Boolean(actionId)} onClick={() => onEligibility(true)} icon={Check} label="Enable eligibility" positive />}
            {canDecideVerification && <ActionButton disabled={!userId.trim() || Boolean(actionId)} onClick={() => onEligibility(false)} icon={XCircle} label="Disable eligibility" />}
            {canDecideVerification && <BadgeButton disabled={!userId.trim() || !reason.trim() || Boolean(actionId)} onClick={() => onStatus('verified', 'blue')} type="blue">Blue verified</BadgeButton>}
            {canDecideVerification && <BadgeButton disabled={!userId.trim() || !reason.trim() || Boolean(actionId)} onClick={() => onStatus('verified', 'gold')} type="gold">Gold organization</BadgeButton>}
            {canAssignOfficialBadge && <BadgeButton disabled={!userId.trim() || !reason.trim() || Boolean(actionId)} onClick={() => onStatus('verified', 'gray')} type="gray">Official Record Base</BadgeButton>}
            {canDecideVerification && <ActionButton disabled={!userId.trim() || !reason.trim() || Boolean(actionId)} onClick={() => onStatus('revoked')} icon={EyeOff} label="Remove badge" danger />}
          </div>
        </div>
      </section>}
    </div>
  );
}

function VerificationApplicationCard({ application, actionId, onReview, canDecideVerification, hasDecisionNote }) {
  const requestedType = application.verification_type || 'blue';
  const plan = application.plan_tier || application.plan || 'legacy_entitled';
  const interval = application.billing_interval || 'month';
  const status = application.status || 'pending';
  const billingStatus = application.billing_status || application.payment_method_status || (status === 'pending' ? 'pending_review' : 'none');
  const activationStatus = application.activation_status || (status === 'approved' ? 'active' : 'not_active');
  const evidence = applicationEvidence(application);
  const approvalProcessing = status === 'approval_processing';
  const approvalRetryAvailable = approvalProcessing && leaseHasExpired(application.approval_processing_expires_at);
  const revocationProcessing = status === 'revocation_processing';
  const revocationRetryAvailable = revocationProcessing && leaseHasExpired(application.revocation_processing_expires_at);
  const isActivationRetry = status === 'approved_pending_activation' || approvalRetryAvailable;
  const canApprove = (['pending', 'pending_review'].includes(status) || isActivationRetry) && !['awaiting_payment_method', 'checkout_pending'].includes(billingStatus);
  const showApprovalAction = canApprove || status === 'awaiting_payment_method';
  const canReject = ['awaiting_payment_method', 'pending'].includes(status);
  const canRevoke = ['approved', 'approved_pending_activation', 'revocation_pending_cancellation'].includes(status) || revocationRetryAvailable;
  const retryingRevocation = status === 'revocation_pending_cancellation' || revocationRetryAvailable;
  const canApproveGold = plan === 'verified_plus';
  const actionType = requestedType === 'gold' && canApproveGold ? 'gold' : 'blue';
  return (
    <article className="border-t border-[#2f3336] p-4 transition first:border-t-0 hover:bg-white/[0.025] sm:p-5">
      <div className="flex items-start gap-3">
        <Avatar name={application.display_name || application.user_email} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-bold text-white">{application.display_name || 'Verification applicant'}</p>
            <VerifiedBadge type={requestedType} />
            <StatusPill label={`${requestedType} requested`} tone={requestedType === 'gold' ? 'amber' : 'blue'} />
            <StatusPill label={status.replace(/_/g, ' ')} tone={status === 'approved' ? 'green' : status === 'rejected' || status === 'revoked' ? 'red' : 'neutral'} />
          </div>
          <p className="mt-1 break-words text-sm text-[#71767b]">{application.user_email} · User {application.user_id || 'ID unavailable'}</p>

          <div className="mt-4 grid grid-cols-2 overflow-hidden rounded-xl border border-[#2f3336] bg-black/30 sm:grid-cols-4">
            <ApplicationFact label="Tier" value={formatVerificationPlan(plan)} />
            <ApplicationFact label="Price" value={verificationPrice(plan, interval)} />
            <ApplicationFact label="Billing" value={`${interval === 'year' ? 'Annual' : 'Monthly'} · ${billingStatus.replace(/_/g, ' ')}`} />
            <ApplicationFact label="Activation" value={activationStatus.replace(/_/g, ' ')} />
          </div>

          <div className="mt-4">
            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#71767b]">Evidence submitted</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {evidence.map((item, index) => {
                const url = safeEvidenceUrl(item.url);
                return (
                  <div key={`${item.type || 'evidence'}-${index}`} className="min-w-0 rounded-xl border border-[#2f3336] bg-[#080a0d] p-3">
                    <p className="text-xs font-bold text-[#e5e5e5]">{EVIDENCE_LABELS[item.type] || item.type?.replace(/_/g, ' ') || 'Supporting evidence'}</p>
                    {(item.description || item.summary) && <p className="mt-1 break-words whitespace-pre-wrap text-sm leading-5 text-[#cfd2d4]">{item.description || item.summary}</p>}
                    {url && <a href={url} target="_blank" rel="noreferrer" className="mt-2 inline-block break-all text-xs font-bold text-[#737373] hover:underline">Open evidence</a>}
                  </div>
                );
              })}
              {!evidence.length && <p className="rounded-xl border border-amber-400/20 bg-amber-400/[0.06] p-3 text-sm text-amber-100">No evidence was attached to this application.</p>}
            </div>
          </div>

          {application.decision_reason && <div className="mt-3 rounded-xl border border-[#2f3336] bg-black/30 p-3 text-sm text-[#cfd2d4]"><span className="font-bold text-white">Decision note:</span> {application.decision_reason}</div>}
          {!canApprove && ['awaiting_payment_method', 'checkout_pending'].includes(billingStatus) && <div className="mt-3 rounded-xl border border-amber-400/25 bg-amber-400/[0.07] p-3 text-sm text-amber-100">Approval is locked until the applicant saves a payment method. No charge has been made.</div>}
          {approvalProcessing && <div className={`mt-3 rounded-xl border p-3 text-sm ${approvalRetryAvailable ? 'border-amber-400/25 bg-amber-400/[0.07] text-amber-100' : 'border-blue-400/25 bg-blue-400/[0.07] text-blue-100'}`}>{approvalRetryAvailable ? 'The activation lease expired before completion. The owner can safely retry paid activation.' : `Paid activation is already processing${application.approval_processing_expires_at ? ` until ${formatDate(application.approval_processing_expires_at)}` : ''}. Retry remains locked while that owner action is active.`}</div>}
          {revocationProcessing && <div className={`mt-3 rounded-xl border p-3 text-sm ${revocationRetryAvailable ? 'border-amber-400/25 bg-amber-400/[0.07] text-amber-100' : 'border-blue-400/25 bg-blue-400/[0.07] text-blue-100'}`}>{revocationRetryAvailable ? 'The revocation lease expired before completion. Add a moderator note to safely retry revocation and billing cleanup.' : `Revocation and billing cleanup are already processing${application.revocation_processing_expires_at ? ` until ${formatDate(application.revocation_processing_expires_at)}` : ''}. Retry remains locked while that owner action is active.`}</div>}

          {canDecideVerification ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {showApprovalAction && <ActionButton disabled={Boolean(actionId) || !canApprove} loading={actionId === `verification-${application.id}-approved-${actionType}`} onClick={() => onReview(application, 'approved', actionType)} icon={ShieldCheck} label={isActivationRetry ? 'Retry paid activation' : `Approve ${actionType}`} positive />}
              {canReject && <ActionButton disabled={Boolean(actionId) || !hasDecisionNote} loading={actionId === `verification-${application.id}-rejected-${actionType}`} onClick={() => onReview(application, 'rejected', actionType)} icon={XCircle} label="Reject" danger />}
              {canRevoke && <ActionButton disabled={Boolean(actionId) || !hasDecisionNote} loading={actionId === `verification-${application.id}-revoked-${actionType}`} onClick={() => onReview(application, 'revoked', actionType)} icon={EyeOff} label={retryingRevocation ? 'Retry revoke' : 'Revoke'} />}
            </div>
          ) : <p className="mt-4 rounded-xl border border-[#2f3336] bg-black/30 p-3 text-sm text-[#8b98a5]">Read-only review: only the Record Base owner can approve, reject, revoke, or retry billing actions.</p>}
          {canDecideVerification && (canReject || canRevoke) && !hasDecisionNote && <p className="mt-2 text-xs text-amber-200">Add a moderator note to enable rejection or revocation.</p>}
        </div>
      </div>
    </article>
  );
}

function ApplicationFact({ label, value }) {
  return <div className="min-w-0 border-r border-t border-[#2f3336] p-3 first:border-t-0 sm:border-t-0"><p className="text-[10px] font-bold uppercase tracking-wider text-[#71767b]">{label}</p><p className="mt-1 break-words text-xs font-semibold capitalize text-white">{value}</p></div>;
}

function SafetySettingsPanel({ settings, available, keywordDraft, setKeywordDraft, actionId, onSaveSettings, onAddKeyword, onToggleKeyword, onArchiveKeyword }) {
  const [simulationText, setSimulationText] = useState('');
  const [simulationResult, setSimulationResult] = useState(null);
  const [simulating, setSimulating] = useState(false);
  const [allowlistText, setAllowlistText] = useState('');
  useEffect(() => { setAllowlistText((settings.allowlist_phrases || []).join('\n')); }, [settings.allowlist_phrases]);
  const simulate = async (event) => {
    event.preventDefault();
    if (!simulationText.trim() || simulating) return;
    setSimulating(true);
    try {
      const { data } = await adminAPI.simulateSocialModeration({ body: simulationText.trim(), target_type: 'post' });
      setSimulationResult(data);
    } catch (err) {
      setSimulationResult({ error: getApiErrorMessage(err, 'Simulation failed.') });
    } finally { setSimulating(false); }
  };
  return (
    <div>
      <section className="border-b border-[#2f3336] bg-gradient-to-br from-[#111111] via-[#080a0d] to-black p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <div className={`mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${!available ? 'bg-red-500/15 text-red-300' : settings.enabled ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'}`}>
            <Zap className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-white">TRB Safety Engine</h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-[#71767b]">{available ? 'Layer blocked rules, evasion detection, AI categories, and account behavior into one explainable risk decision. Ordinary content remains immediate; uncertain content is held for human review.' : 'Current safety-engine status could not be loaded. Controls remain read-only until the service responds.'}</p>
          </div>
        </div>
        {!available && <ApiNotice />}
      </section>

      <section className="border-b border-[#2f3336]">
        <SettingToggle
          title="TRB Safety Engine"
          description="Master control for automated screening. Rules remain saved while paused."
          checked={available && settings.enabled}
          disabled={Boolean(actionId) || !available}
          onChange={(checked) => onSaveSettings({ enabled: checked })}
        />
        <SettingToggle title="AI text and image classification" description="Classify harassment, threats, hate, sexual-minor content, illicit instructions, and violence." checked={available && settings.ai_enabled} disabled={Boolean(actionId) || !available} onChange={(checked) => onSaveSettings({ ai_enabled: checked })} />
        <SettingToggle title="Evasion detection" description="Catch common leetspeak, invisible characters, and spaced-letter versions of blocked phrases." checked={available && settings.evasion_detection_enabled} disabled={Boolean(actionId) || !available} onChange={(checked) => onSaveSettings({ evasion_detection_enabled: checked })} />
        <SettingToggle title="Behavioral risk" description="Consider posting velocity and repeated recent enforcement. Behavior alone cannot permanently ban an account." checked={available && settings.behavioral_risk_enabled} disabled={Boolean(actionId) || !available} onChange={(checked) => onSaveSettings({ behavioral_risk_enabled: checked })} />
        <SettingToggle title="Temporary urgent locks" description="Severe threat or minor-safety decisions may temporarily suspend TRB Today pending owner review. Permanent bans remain human-only." checked={available && settings.auto_lock_enabled} disabled={Boolean(actionId) || !available} onChange={(checked) => onSaveSettings({ auto_lock_enabled: checked })} />
        <LockedSetting
          title="Publish posts immediately"
          description="Clean new posts appear in the timeline immediately after layered safety screening."
          value={available ? 'Always on' : 'Unavailable'}
          tone={available ? 'green' : 'red'}
        />
        <LockedSetting
          title="Publish replies immediately"
          description="Clean new replies appear in conversations immediately after layered safety screening."
          value={available ? 'Always on' : 'Unavailable'}
          tone={available ? 'green' : 'red'}
        />
        <LockedSetting
          title="Author status and appeals"
          description="Authors can see the policy reason in their moderation status and submit an appeal."
          value="Built in"
        />
      </section>

      <SectionTitle icon={Gauge} title="Risk thresholds" subtitle="Scores below review publish normally" />
      <section className="grid gap-3 border-b border-[#2f3336] bg-[#080a0d] p-4 sm:grid-cols-4 sm:p-5">
        {[['review_threshold', 'Hold for review', 1, 98], ['remove_threshold', 'Remove', 2, 99], ['urgent_threshold', 'Urgent lock', 3, 100], ['auto_lock_hours', 'Lock duration (hours)', 1, 168]].map(([key, label, min, max]) => <label key={`${key}-${settings[key]}`} className="rounded-xl border border-[#2f3336] bg-black p-3 text-xs font-bold text-[#8b98a5]">{label}<Input type="number" min={min} max={max} defaultValue={settings[key]} disabled={!available || Boolean(actionId)} onBlur={(event) => { const value = Number(event.target.value); if (Number.isFinite(value) && value !== Number(settings[key])) onSaveSettings({ [key]: value }); }} className="mt-2 border-[#2f3336] bg-[#111] text-white" /></label>)}
      </section>

      <SectionTitle icon={Sparkles} title="Policy simulator" subtitle="Dry run only — it never publishes, removes, warns, or suspends" />
      <section className="border-b border-[#2f3336] bg-[#080a0d] p-4 sm:p-5">
        <form onSubmit={simulate} className="rounded-2xl border border-[#2f3336] bg-[#0f1115] p-4"><Textarea value={simulationText} onChange={(event) => setSimulationText(event.target.value)} placeholder="Paste a sample post to see the decision, score, category, and signals…" className="min-h-28 border-[#2f3336] bg-black text-white" /><Button type="submit" disabled={!available || simulating || !simulationText.trim()} className="mt-3 rounded-full bg-white px-5 font-bold text-black hover:bg-gray-200">{simulating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Gauge className="mr-2 h-4 w-4" />}Run dry test</Button></form>
        {simulationResult ? <div className="mt-3 rounded-2xl border border-[#2f3336] bg-black p-4">{simulationResult.error ? <p className="text-sm text-red-300">{simulationResult.error}</p> : <><div className="flex flex-wrap gap-2"><StatusPill label={simulationResult.result?.action || 'allow'} tone={['remove', 'urgent_lock'].includes(simulationResult.result?.action) ? 'red' : simulationResult.result?.action === 'review' ? 'amber' : 'green'} /><StatusPill label={`Risk ${simulationResult.result?.risk_score || 0}`} tone="neutral" /><StatusPill label={simulationResult.result?.category || 'no category'} tone="blue" /></div><p className="mt-3 text-sm text-[#8b98a5]">{simulationResult.result?.reason || 'This sample would publish normally.'}</p><p className="mt-2 break-words text-xs text-[#71767b]">Signals: {(simulationResult.decision?.signals || []).join(', ') || 'none'} · AI: {simulationResult.decision?.ai?.available ? `${simulationResult.decision.ai.provider === 'gemini' ? 'Gemini' : 'OpenAI'} · ${simulationResult.decision.ai.model}` : 'not configured or unavailable'}</p></>}</div> : null}
      </section>

      <SectionTitle icon={Check} title="Allowed phrase exceptions" subtitle="One normalized phrase per line; AI safety checks still run" />
      <section className="border-b border-[#2f3336] bg-[#080a0d] p-4 sm:p-5"><Textarea value={allowlistText} onChange={(event) => setAllowlistText(event.target.value)} placeholder="Example phrase that should not trigger a keyword rule" className="min-h-24 border-[#2f3336] bg-black text-white" /><Button type="button" onClick={() => onSaveSettings({ allowlist_phrases: allowlistText.split('\n').map((item) => item.trim()).filter(Boolean) })} disabled={!available || Boolean(actionId)} className="mt-3 rounded-full bg-[#737373] px-5 font-bold text-white hover:bg-[#8a8a8a]">Save exceptions</Button></section>

      <SectionTitle icon={Hash} title="Blocked terms" subtitle={available ? `${settings.blocked_keywords.filter((keyword) => keyword.enabled).length} active · ${settings.blocked_keywords.length} total` : 'Status unavailable'} />
      <section className="border-b border-[#2f3336] bg-[#080a0d] p-4 sm:p-5">
        <form onSubmit={onAddKeyword} className="rounded-2xl border border-[#2f3336] bg-[#0f1115] p-4 shadow-lg">
          <label htmlFor="blocked-term" className="text-sm font-bold text-white">Add a word or phrase</label>
          <Input id="blocked-term" value={keywordDraft.term} onChange={(event) => setKeywordDraft({ ...keywordDraft, term: event.target.value })} placeholder="Blocked term" maxLength={160} className="mt-3 w-full rounded-full border-[#2f3336] bg-black text-white placeholder:text-[#71767b]" />
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-[#8b98a5]">Category
              <Select value={keywordDraft.category} onChange={(event) => setKeywordDraft({ ...keywordDraft, category: event.target.value })} className="mt-1 w-full">
                {KEYWORD_CATEGORIES.map((category) => <option key={category.value} value={category.value}>{category.label}</option>)}
              </Select>
            </label>
            <label className="text-xs font-semibold text-[#8b98a5]">Apply to
              <Select value={keywordDraft.scope} onChange={(event) => setKeywordDraft({ ...keywordDraft, scope: event.target.value })} className="mt-1 w-full">
                <option value="all">Posts and replies</option>
                <option value="posts">Posts only</option>
                <option value="comments">Replies only</option>
              </Select>
            </label>
          </div>
          <Textarea value={keywordDraft.note} onChange={(event) => setKeywordDraft({ ...keywordDraft, note: event.target.value })} placeholder="Internal reason for this rule (optional)" maxLength={500} className="mt-3 min-h-[70px] rounded-xl border-[#2f3336] bg-black text-white placeholder:text-[#71767b]" />
          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs leading-5 text-[#71767b]">Matches are case-insensitive and should respect word boundaries on the server.</p>
            <Button type="submit" disabled={!keywordDraft.term.trim() || Boolean(actionId) || !available} className="w-full shrink-0 rounded-full bg-[#737373] px-5 font-bold text-white hover:bg-[#8a8a8a] sm:w-auto">
              {actionId.startsWith('keyword-add-') && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Add rule
            </Button>
          </div>
        </form>
      </section>

      <section>
        {available && settings.blocked_keywords.map((keyword) => (
          <article key={keyword.id} className="flex flex-col gap-3 border-b border-[#2f3336] px-4 py-4 transition hover:bg-white/[0.025] sm:flex-row sm:items-center sm:px-5">
            <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${keyword.enabled ? 'bg-red-500/15 text-red-300' : 'bg-white/5 text-[#71767b]'}`}><Hash className="h-5 w-5" /></div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="break-words font-bold text-white">{keyword.term}</p>
                <StatusPill label={keyword.enabled ? 'Active' : 'Paused'} tone={keyword.enabled ? 'red' : 'neutral'} />
                <StatusPill label={keyword.category} tone="neutral" />
                <StatusPill label={keyword.scope === 'comments' ? 'Replies' : keyword.scope} tone="blue" />
              </div>
              {keyword.note && <p className="mt-1 break-words text-xs leading-5 text-[#71767b]">{keyword.note}</p>}
            </div>
            <div className="flex w-full shrink-0 flex-wrap gap-2 sm:w-auto">
              <ActionButton disabled={Boolean(actionId) || !available} loading={actionId === `keyword-toggle-${keyword.id}`} onClick={() => onToggleKeyword(keyword)} icon={keyword.enabled ? XCircle : CheckCircle2} label={keyword.enabled ? 'Pause' : 'Enable'} />
              <ActionButton disabled={Boolean(actionId) || !available} loading={actionId === `keyword-delete-${keyword.id}`} onClick={() => onArchiveKeyword(keyword)} icon={Trash2} label="Remove" danger />
            </div>
          </article>
        ))}
        {available && !settings.blocked_keywords.length && <EmptyState icon={Hash} title="No blocked terms" body="Add the first safety rule above. Until then, no content is removed by keyword." />}
        {!available && <EmptyState icon={AlertTriangle} title="Blocked-term status unavailable" body="The current rules could not be loaded, so no active or empty state is being assumed." />}
      </section>

      <section className="border-t border-[#2f3336] p-4 sm:p-5">
        <h2 className="text-lg font-extrabold text-white">Human-reviewed safeguards</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <PolicyCard title="Reports" body="A report never deletes content by itself. An admin reviews it." />
          <PolicyCard title="Appeals" body="People can appeal automatic or manual enforcement for a human decision." />
          <PolicyCard title="Copyright" body="DMCA notices use a separate legal workflow and can disable access immediately." />
          <PolicyCard title="Account access" body={`${SOCIAL_PRODUCT_NAME} remains limited to accounts that meet the platform age requirement.`} />
        </div>
      </section>
    </div>
  );
}

function LegacyQueue({ posts, comments, actionId, onReviewPost, onReviewComment }) {
  return (
    <section className="border-b border-[#2f3336]">
      {posts.map((post) => <AdminPostRow key={post.id} post={post} actionId={actionId} onReview={onReviewPost} />)}
      {comments.map((comment) => <ReplyRow key={comment.id} comment={comment} actionId={actionId} onReview={onReviewComment} pending />)}
    </section>
  );
}

function ListPanel({ icon, title, subtitle, count, toolbar, children }) {
  const Icon = icon;
  return (
    <div>
      <section className="border-b border-[#2f3336] bg-[#080a0d] p-4 sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 gap-3">
            <Icon className="mt-1 h-5 w-5 shrink-0 text-[#737373]" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-extrabold text-white">{title}</h2>
                <StatusPill label={`${count} loaded`} tone="neutral" />
              </div>
              <p className="mt-1 text-sm leading-6 text-[#71767b]">{subtitle}</p>
            </div>
          </div>
          {toolbar}
        </div>
      </section>
      <section>{children}</section>
    </div>
  );
}

function CaseRow({ icon: Icon, title, status, meta, body, createdAt, link, children }) {
  const safeLink = safeEvidenceUrl(link);
  return (
    <article className="border-b border-[#2f3336] p-4 transition hover:bg-white/[0.035] sm:p-5">
      <div className="flex gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#737373]/10 text-[#737373]"><Icon className="h-5 w-5" /></div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-bold text-white">{title}</h3>
            {status && <StatusPill label={status} tone={status === 'open' || status === 'pending' ? 'amber' : 'neutral'} />}
          </div>
          <p className="mt-1 break-words text-xs leading-5 text-[#71767b]">{meta} · {formatDate(createdAt)}</p>
          <p className="mt-3 break-words whitespace-pre-wrap text-sm leading-6 text-[#cfd2d4]">{body}</p>
          {safeLink && <a href={safeLink} target="_blank" rel="noreferrer" className="mt-2 block break-all text-sm text-[#737373] hover:underline">Open reported URL</a>}
          <div className="mt-4 flex flex-wrap gap-2 border-t border-[#2f3336]/70 pt-3">{children}</div>
        </div>
      </div>
    </article>
  );
}

function SectionTitle({ icon: Icon, title, subtitle, action, onAction }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-[#2f3336] bg-black px-4 py-3 sm:px-5">
      <div className="flex min-w-0 items-center gap-3">
        <Icon className="h-5 w-5 shrink-0 text-[#737373]" />
        <div className="min-w-0">
          <h2 className="font-extrabold text-white">{title}</h2>
          {subtitle && <p className="truncate text-xs text-[#71767b]">{subtitle}</p>}
        </div>
      </div>
      {action && <button type="button" onClick={onAction} className="shrink-0 rounded-full px-3 py-1.5 text-sm font-bold text-[#737373] transition hover:bg-[#737373]/10 focus:outline-none focus:ring-2 focus:ring-[#737373]">{action}</button>}
    </div>
  );
}

function Metric({ label, value, icon: Icon }) {
  return (
    <div className="min-w-0 bg-black p-4 transition hover:bg-[#080a0d] sm:p-5">
      <div className="flex items-center justify-between gap-2 text-[#71767b]"><p className="text-xs font-semibold uppercase tracking-wide">{label}</p><Icon className="h-4 w-4" /></div>
      <p className="mt-3 truncate text-2xl font-black tabular-nums text-white">{value}</p>
    </div>
  );
}

function InsightRow({ icon: Icon, label, value, tone = 'neutral' }) {
  const tones = { green: 'text-emerald-300', blue: 'text-[#737373]', amber: 'text-amber-300', red: 'text-red-300', neutral: 'text-white' };
  return (
    <div className="flex items-center gap-3 border-b border-[#2f3336] px-4 py-3 transition last:border-b-0 hover:bg-white/[0.025]">
      <Icon className={`h-4 w-4 ${tones[tone]}`} />
      <span className="flex-1 text-sm text-[#cfd2d4]">{label}</span>
      <span className={`text-sm font-bold ${tones[tone]}`}>{value}</span>
    </div>
  );
}

function StatusPill({ label, tone = 'neutral' }) {
  const classes = {
    blue: 'border-[#737373]/30 bg-[#737373]/10 text-[#e5e5e5]',
    green: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200',
    red: 'border-red-400/30 bg-red-400/10 text-red-200',
    amber: 'border-amber-400/30 bg-amber-400/10 text-amber-200',
    neutral: 'border-[#536471]/50 bg-white/5 text-[#cfd2d4]',
  };
  return <span className={`inline-block max-w-full truncate rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize ${classes[tone] || classes.neutral}`}>{String(label || '').replace(/_/g, ' ')}</span>;
}

function Filter({ value, onChange, options, disabled, label }) {
  return (
    <label className="shrink-0 text-xs font-semibold text-[#71767b]">
      <span className="sr-only">{label}</span>
      <Select value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} aria-label={label}>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </Select>
    </label>
  );
}

function Select({ className = '', children, ...props }) {
  return <select {...props} className={`min-h-10 max-w-full rounded-full border border-[#2f3336] bg-black px-3 text-sm text-white outline-none transition hover:border-[#536471] focus:border-[#737373] focus:ring-2 focus:ring-[#737373]/30 disabled:opacity-50 ${className}`}>{children}</select>;
}

function BadgeSelector({ person, actionId, hasAuditReason, onVerify }) {
  const assignedBadge = person.verified ? (person.verification_type || 'blue') : 'none';
  const [selectedBadge, setSelectedBadge] = useState(assignedBadge);
  const actionPrefix = `person-verification-${person.id}-`;
  const changingBadge = Boolean(actionId?.startsWith(actionPrefix));

  useEffect(() => {
    setSelectedBadge(assignedBadge);
  }, [assignedBadge]);

  const applySelection = () => {
    if (selectedBadge === 'none') {
      onVerify(person, 'revoked');
      return;
    }
    onVerify(person, 'verified', selectedBadge);
  };

  return (
    <div className="flex min-w-[260px] flex-1 flex-wrap items-center gap-2 rounded-xl border border-[#2f3336] bg-[#080a0d] p-2">
      <label className="min-w-[170px] flex-1">
        <span className="sr-only">Badge for {displayName(person)}</span>
        <Select
          value={selectedBadge}
          onChange={(event) => setSelectedBadge(event.target.value)}
          disabled={Boolean(actionId)}
          className="w-full rounded-lg"
          aria-label={`Badge for ${displayName(person)}`}
        >
          <option value="none">No badge</option>
          <option value="blue">Blue verified</option>
          <option value="gold">Gold organization</option>
          <option value="gray">Official Record Base</option>
        </Select>
      </label>
      <ActionButton
        disabled={Boolean(actionId) || !hasAuditReason || selectedBadge === assignedBadge}
        loading={changingBadge}
        onClick={applySelection}
        icon={selectedBadge === 'none' ? EyeOff : BadgeCheck}
        label={selectedBadge === 'none' ? 'Remove badge' : 'Apply badge'}
        danger={selectedBadge === 'none'}
        positive={selectedBadge !== 'none'}
      />
    </div>
  );
}

function ActionButton({ loading = false, disabled = false, onClick, icon: Icon, label, danger = false, positive = false }) {
  const tone = danger ? 'border-red-500/40 text-red-300 hover:border-red-400/70 hover:bg-red-500/10' : positive ? 'border-emerald-500/40 text-emerald-200 hover:border-emerald-400/70 hover:bg-emerald-500/10' : 'border-[#536471] text-[#e7e9ea] hover:border-[#8b98a5] hover:bg-white/10';
  return (
    <button type="button" onClick={onClick} disabled={loading || disabled} className={`inline-flex min-h-9 max-w-full items-center justify-center gap-2 rounded-full border px-3 text-xs font-bold transition focus:outline-none focus:ring-2 focus:ring-[#737373] focus:ring-offset-1 focus:ring-offset-black disabled:cursor-not-allowed disabled:opacity-45 ${tone}`}>
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Icon className="h-4 w-4" />}
      {label}
    </button>
  );
}

function BadgeButton({ type, disabled, onClick, children }) {
  const classes = {
    blue: 'border-[#1d9bf0] bg-[#1d9bf0] text-white hover:bg-[#1a8cd8]',
    gold: 'border-amber-300 bg-amber-300 text-black hover:bg-amber-200',
    gray: 'border-gray-300 bg-gray-300 text-black hover:bg-gray-200',
  };
  return <button type="button" disabled={disabled} onClick={onClick} className={`min-h-9 max-w-full rounded-full border px-3 text-xs font-bold transition focus:outline-none focus:ring-2 focus:ring-[#737373] focus:ring-offset-1 focus:ring-offset-black disabled:opacity-45 ${classes[type]}`}>{children}</button>;
}

function SettingToggle({ title, description, checked, disabled, onChange }) {
  return (
    <label className={`flex cursor-pointer items-center gap-4 border-b border-[#2f3336] px-4 py-4 transition last:border-b-0 sm:px-5 ${disabled ? 'cursor-not-allowed opacity-60' : 'hover:bg-white/[0.035]'}`}>
      <div className="min-w-0 flex-1">
        <p className="font-bold text-white">{title}</p>
        <p className="mt-1 text-sm leading-5 text-[#71767b]">{description}</p>
      </div>
      <input type="checkbox" checked={Boolean(checked)} disabled={disabled} onChange={(event) => onChange(event.target.checked)} className="peer sr-only" />
      <span className="relative h-7 w-12 shrink-0 rounded-full bg-[#536471] transition peer-checked:bg-[#737373] peer-focus-visible:ring-2 peer-focus-visible:ring-[#737373] peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-black after:absolute after:left-1 after:top-1 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-5" aria-hidden="true" />
    </label>
  );
}

function LockedSetting({ title, description, value, tone = 'green' }) {
  const valueTone = tone === 'red'
    ? 'border-red-500/30 bg-red-500/10 text-red-200'
    : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200';
  return (
    <div className="flex items-center gap-4 border-b border-[#2f3336] px-4 py-4 transition last:border-b-0 hover:bg-white/[0.02] sm:px-5">
      <div className="min-w-0 flex-1">
        <p className="font-bold text-white">{title}</p>
        <p className="mt-1 text-sm leading-5 text-[#71767b]">{description}</p>
      </div>
      <span className={`shrink-0 rounded-full border px-3 py-1 text-xs font-bold ${valueTone}`}>{value}</span>
    </div>
  );
}

function MiniStat({ label, value }) {
  return (
    <div className="border-r border-[#2f3336] px-3 py-2 last:border-r-0">
      <p className="font-bold text-white">{value}</p>
      <p className="mt-0.5 text-[10px] uppercase tracking-wide text-[#71767b]">{label}</p>
    </div>
  );
}

function Avatar({ name, src, size = 'md' }) {
  const dimensions = size === 'lg' ? 'h-12 w-12' : 'h-10 w-10';
  return (
    <div className={`${dimensions} flex shrink-0 overflow-hidden rounded-full bg-[#737373]/20 text-sm font-bold text-white`}>
      {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : <span className="m-auto">{String(name || 'R').slice(0, 1).toUpperCase()}</span>}
    </div>
  );
}

function EmptyState({ icon: Icon, title, body, compact = false }) {
  return (
    <div className={`${compact ? 'py-10' : 'py-16'} px-6 text-center`}>
      <Icon className="mx-auto h-8 w-8 text-[#536471]" />
      <h3 className="mt-3 text-lg font-extrabold text-white">{title}</h3>
      <p className="mx-auto mt-1 max-w-sm text-sm leading-6 text-[#71767b]">{body}</p>
    </div>
  );
}

function PolicyCard({ title, body }) {
  return (
    <div className="rounded-2xl border border-[#2f3336] bg-[#0f1115] p-4 transition hover:border-[#536471] hover:bg-[#14171b]">
      <p className="font-bold text-white">{title}</p>
      <p className="mt-2 text-sm leading-6 text-[#71767b]">{body}</p>
    </div>
  );
}

function ApiNotice() {
  return (
    <div className="mt-4 flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-100">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <p>The automatic moderation service is not available yet. Existing {SOCIAL_PRODUCT_NAME} administration remains available, but settings are read-only until the server endpoint is active.</p>
    </div>
  );
}
