import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Layout } from '../../components/Layout';
import SocialPostCard from '../../components/SocialPostCard';
import VerifiedBadge from '../../components/VerifiedBadge';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Textarea } from '../../components/ui/textarea';
import {
  Activity,
  AlertTriangle,
  BadgeCheck,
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
  Shield,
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
  { key: 'removed', label: 'Auto-removed', icon: Trash2 },
  { key: 'reports', label: 'Reports', icon: Flag },
  { key: 'appeals', label: 'Appeals', icon: RotateCcw },
  { key: 'dmca', label: 'Copyright', icon: Copyright },
  { key: 'people', label: 'People', icon: Users },
  { key: 'verification', label: 'Verification', icon: BadgeCheck },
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
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'revoked', label: 'Revoked' },
  { value: 'all', label: 'All' },
];

const KEYWORD_CATEGORIES = [
  { value: 'credential_theft', label: 'Credential theft' },
  { value: 'streaming_fraud', label: 'Streaming fraud' },
  { value: 'harassment', label: 'Harassment' },
  { value: 'threats', label: 'Threats or violence' },
  { value: 'spam_scam', label: 'Spam or scams' },
  { value: 'minor_safety', label: 'Minor safety' },
  { value: 'custom', label: 'Custom policy' },
];

const DEFAULT_AUTO_SETTINGS = {
  enabled: true,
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

function displayName(value) {
  return value?.display_name || value?.name || value?.author_name || value?.email || 'Record Base account';
}

export default function AdminSocial() {
  const [activeTab, setActiveTab] = useState('overview');
  const [queue, setQueue] = useState({ posts: [], comments: [] });
  const [allPosts, setAllPosts] = useState([]);
  const [published, setPublished] = useState({ posts: [], comments: [] });
  const [reports, setReports] = useState([]);
  const [appeals, setAppeals] = useState([]);
  const [dmcaNotices, setDmcaNotices] = useState([]);
  const [applications, setApplications] = useState([]);
  const [socialUsers, setSocialUsers] = useState([]);
  const [autoSettings, setAutoSettings] = useState(DEFAULT_AUTO_SETTINGS);
  const [autoRemovals, setAutoRemovals] = useState([]);
  const [autoApiAvailable, setAutoApiAvailable] = useState(false);
  const [note, setNote] = useState('');
  const [userId, setUserId] = useState('');
  const [userReason, setUserReason] = useState('');
  const [peopleSearch, setPeopleSearch] = useState('');
  const [suspendedOnly, setSuspendedOnly] = useState(false);
  const [suspensionDays, setSuspensionDays] = useState('');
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
      const corePromise = Promise.all([
        adminAPI.getSocialModerationQueue('pending_review'),
        adminAPI.getSocialPosts({ status: postStatus, q: submittedPostSearch.current, limit: 200 }),
        adminAPI.getSocialModerationQueue('approved'),
        adminAPI.getSocialReports(reportStatus),
        adminAPI.getSocialAppeals(appealStatus),
        adminAPI.getSocialDmcaNotices(dmcaStatus),
        adminAPI.getVerificationApplications(verificationStatus),
        adminAPI.getSocialUsers({ limit: 25 }),
      ]);
      const autoPromise = typeof adminAPI.getSocialAutoModerationSettings === 'function'
        ? Promise.all([
          adminAPI.getSocialAutoModerationSettings(),
          adminAPI.getSocialAutoModerationEvents({ limit: 100 }),
        ]).catch(() => null)
        : Promise.resolve(null);
      const [core, auto] = await Promise.all([corePromise, autoPromise]);
      if (requestId !== loadRequestId.current) return;
      const [queueRes, postsRes, publishedRes, reportsRes, appealsRes, dmcaRes, applicationsRes, usersRes] = core;
      setQueue(queueRes.data || { posts: [], comments: [] });
      setAllPosts(postsRes.data?.items || []);
      setPublished(publishedRes.data || { posts: [], comments: [] });
      setReports(reportsRes.data?.items || []);
      setAppeals(appealsRes.data?.items || []);
      setDmcaNotices(dmcaRes.data?.items || []);
      setApplications(applicationsRes.data?.items || []);
      setSocialUsers(usersRes.data?.items || []);
      if (auto) {
        setAutoApiAvailable(true);
        setAutoSettings(normalizeAutoSettings(auto[0].data));
        setAutoRemovals(auto[1].data?.items || auto[1].data?.events || []);
      } else {
        setAutoApiAvailable(false);
      }
    } catch (err) {
      if (requestId !== loadRequestId.current) return;
      setError(err.response?.data?.detail || 'Could not load Social Control.');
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
      setError(err.response?.data?.detail || 'Action failed.');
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
  const reviewApplication = (application, status) => runAction(`verification-${application.id}-${status}`, () => adminAPI.reviewVerificationApplication(application.id, { status, reason: note, verification_type: application.verification_type || 'blue' }), `Verification ${status}.`);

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
      setError(err.response?.data?.detail || 'Could not search social accounts.');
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
      setError(err.response?.data?.detail || 'Could not load social posts.');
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
  const updateStatus = (status, verificationType) => runAction(
    `status-${userId}-${status}-${verificationType || ''}`,
    () => adminAPI.updateVerificationStatus(userId.trim(), { status, reason: userReason, verification_type: verificationType }),
    `Verification status set to ${status}${verificationType ? ` (${verificationType})` : ''}.`,
  );
  const updatePersonEligibility = (person, enabled) => runAction(
    `person-eligibility-${person.id}-${enabled}`,
    () => adminAPI.updateVerificationEligibility(person.id, { verification_eligible_override: enabled, reason: userReason || note }),
    `${displayName(person)} verification eligibility ${enabled ? 'enabled' : 'disabled'}.`,
  );
  const updatePersonVerification = (person, status, verificationType) => runAction(
    `person-verification-${person.id}-${status}-${verificationType || ''}`,
    () => adminAPI.updateVerificationStatus(person.id, { status, reason: userReason || note, verification_type: verificationType }),
    `${displayName(person)} verification set to ${status}${verificationType ? ` (${verificationType})` : ''}.`,
  );
  const updatePersonRestriction = (person, action) => {
    const duration = Number(suspensionDays);
    const payload = {
      action,
      reason: userReason || note,
      duration_days: action === 'suspend' && Number.isFinite(duration) && duration > 0 ? duration : undefined,
    };
    return runAction(
      `person-restriction-${person.id}-${action}`,
      () => adminAPI.updateSocialUserRestriction(person.id, payload),
      action === 'suspend' ? `${displayName(person)} suspended from social.` : `${displayName(person)} restored to social.`,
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
      <div className="min-h-screen bg-black text-[#e7e9ea]">
        <div className="mx-auto grid max-w-[1480px] xl:grid-cols-[240px_minmax(0,780px)_320px]">
          <aside className="hidden min-h-screen border-r border-[#2f3336] px-3 py-4 xl:block">
            <div className="sticky top-4">
              <div className="mb-5 flex items-center gap-3 px-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#1d9bf0] text-white">
                  <Shield className="h-6 w-6" aria-hidden="true" />
                </div>
                <div>
                  <p className="font-semibold text-white">Social Control</p>
                  <p className="text-xs text-[#71767b]">The Record Base</p>
                </div>
              </div>

              <nav aria-label="Social administration">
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

              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className="mt-6 w-full rounded-2xl bg-[#1d9bf0] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#1a8cd8] focus:outline-none focus:ring-2 focus:ring-[#1d9bf0] focus:ring-offset-2 focus:ring-offset-black"
              >
                Manage safety rules
              </button>

              <div className="mt-5 rounded-2xl border border-[#2f3336] p-4">
                <div className="flex items-center gap-2">
                  <span className={`h-2.5 w-2.5 rounded-full ${autoSettings.enabled ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                  <p className="text-sm font-semibold text-white">{autoSettings.enabled ? 'Auto-moderation on' : 'Auto-moderation paused'}</p>
                </div>
                <p className="mt-2 text-xs leading-5 text-[#71767b]">Posts go live instantly. Matching blocked terms are removed automatically.</p>
              </div>
            </div>
          </aside>

          <main className="min-w-0 border-r border-[#2f3336]">
            <header className="sticky top-0 z-30 border-b border-[#2f3336] bg-black/85 px-4 py-3 backdrop-blur-xl sm:px-5">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <ActiveIcon className="h-5 w-5 text-[#1d9bf0]" aria-hidden="true" />
                    <h1 className="truncate text-xl font-bold text-white">{activeItem.label}</h1>
                  </div>
                  <p className="mt-0.5 text-xs text-[#71767b]">Social safety and account operations</p>
                </div>
                <button
                  type="button"
                  onClick={load}
                  disabled={loading || Boolean(actionId)}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#e7e9ea] transition hover:bg-white/10 disabled:opacity-50"
                  aria-label="Refresh Social Control"
                >
                  <RefreshCw className={`h-5 w-5 ${loading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </header>

            <nav className="flex gap-1 overflow-x-auto border-b border-[#2f3336] p-2 xl:hidden" aria-label="Social administration sections">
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
              <div role="status" className={`m-4 flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${error ? 'border-red-500/40 bg-red-500/10 text-red-200' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'}`}>
                {error ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />}
                <p className="flex-1">{error || message}</p>
                <button type="button" onClick={() => { setMessage(''); setError(''); }} className="rounded-full p-1 hover:bg-white/10" aria-label="Dismiss message"><X className="h-4 w-4" /></button>
              </div>
            )}

            {loading ? (
              <div className="flex min-h-[520px] items-center justify-center" role="status">
                <Loader2 className="h-8 w-8 animate-spin text-[#1d9bf0]" />
                <span className="sr-only">Loading Social Control</span>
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
                  />
                )}

                {activeTab === 'live' && (
                  <LiveContentPanel
                    posts={allPosts}
                    comments={published.comments || []}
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

          <aside className="hidden min-h-screen px-4 py-4 xl:block">
            <div className="sticky top-4 space-y-4">
              <section className="overflow-hidden rounded-2xl bg-[#16181c]">
                <div className="border-b border-[#2f3336] px-4 py-3">
                  <h2 className="text-xl font-extrabold text-white">Safety status</h2>
                </div>
                <InsightRow icon={Zap} label="Publishing" value={autoSettings.auto_publish_posts ? 'Instant' : 'Review first'} tone={autoSettings.auto_publish_posts ? 'green' : 'amber'} />
                <InsightRow icon={Hash} label="Active terms" value={enabledKeywordCount} tone="blue" />
                <InsightRow icon={Trash2} label="Auto-removed" value={autoRemovals.length} tone={autoRemovals.length ? 'red' : 'neutral'} />
                <InsightRow icon={Flag} label="Open reports" value={reports.length} tone={reports.length ? 'amber' : 'neutral'} />
              </section>

              <section className="rounded-2xl bg-[#16181c] p-4">
                <div className="flex items-center gap-2">
                  <FileText className="h-5 w-5 text-[#1d9bf0]" />
                  <h2 className="font-bold text-white">Moderator note</h2>
                </div>
                <p className="mt-2 text-xs leading-5 text-[#71767b]">Attached to your next rejection, hide, report, appeal, copyright, or badge action.</p>
                <label htmlFor="moderator-note" className="sr-only">Moderator note</label>
                <Textarea
                  id="moderator-note"
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="Add an audit note…"
                  className="mt-3 min-h-[112px] resize-none border-[#2f3336] bg-black text-white placeholder:text-[#71767b] focus-visible:ring-[#1d9bf0]"
                />
                {note && <p className="mt-2 text-right text-xs text-[#71767b]">{note.length} characters</p>}
              </section>

              <section className="rounded-2xl border border-[#2f3336] p-4">
                <p className="text-sm font-bold text-white">How moderation works</p>
                <p className="mt-2 text-xs leading-5 text-[#71767b]">Clean posts and replies publish immediately. If enabled, blocked terms trigger automatic removal and create an audit event here. Reports, appeals, copyright, and account enforcement stay human-reviewed.</p>
              </section>
            </div>
          </aside>
        </div>

        <div className="border-t border-[#2f3336] bg-black p-4 xl:hidden">
          <label htmlFor="mobile-moderator-note" className="mb-2 block text-sm font-semibold text-white">Moderator note</label>
          <Textarea id="mobile-moderator-note" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Audit note for the next manual action…" className="min-h-[84px] border-[#2f3336] bg-black text-white" />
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
      className={`${mobile ? 'shrink-0 px-3 py-2' : 'mb-1 w-full px-3 py-2.5'} group flex items-center gap-3 rounded-full text-left transition focus:outline-none focus:ring-2 focus:ring-[#1d9bf0] ${active ? 'bg-white/10 font-bold text-white' : 'text-[#e7e9ea] hover:bg-white/10'}`}
    >
      <Icon className="h-5 w-5 shrink-0" strokeWidth={active ? 2.5 : 2} />
      <span className={`${mobile ? 'text-xs' : 'text-base'} whitespace-nowrap`}>{item.label}</span>
      {typeof count === 'number' && count > 0 && <span className="ml-auto rounded-full bg-[#1d9bf0] px-2 py-0.5 text-[10px] font-bold text-white">{count > 99 ? '99+' : count}</span>}
    </button>
  );
}

function OverviewPanel({ settings, autoApiAvailable, enabledKeywordCount, autoRemovals, reports, appeals, applications, queue, queueCount, liveCount, actionId, onNavigate, onReviewPost, onReviewComment }) {
  const workItems = [
    { label: 'Reports waiting', value: reports.length, tab: 'reports', icon: Flag, tone: 'text-amber-300' },
    { label: 'Appeals waiting', value: appeals.length, tab: 'appeals', icon: RotateCcw, tone: 'text-sky-300' },
    { label: 'Badge applications', value: applications.length, tab: 'verification', icon: BadgeCheck, tone: 'text-[#1d9bf0]' },
  ];
  return (
    <div>
      <section className="border-b border-[#2f3336] p-4 sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className={`h-2.5 w-2.5 rounded-full ${settings.enabled ? 'bg-emerald-400' : 'bg-amber-400'}`} />
              <p className="text-sm font-bold text-white">{settings.enabled ? 'Automatic safety is active' : 'Automatic safety is paused'}</p>
            </div>
            <h2 className="mt-3 text-3xl font-black tracking-tight text-white">Posts go live. Bad matches come down.</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[#71767b]">Social no longer waits on an approval queue. New posts and replies publish instantly, while active blocked terms remove matching content and keep an audit record.</p>
          </div>
          <button type="button" onClick={() => onNavigate('settings')} className="shrink-0 rounded-full border border-[#536471] px-4 py-2 text-sm font-bold text-white hover:bg-white/10">Edit rules</button>
        </div>
        {!autoApiAvailable && <ApiNotice />}
      </section>

      <section className="grid grid-cols-2 border-b border-[#2f3336] sm:grid-cols-4">
        <Metric label="Live content" value={liveCount} icon={Activity} />
        <Metric label="Active terms" value={enabledKeywordCount} icon={Hash} />
        <Metric label="Auto-removed" value={autoRemovals.length} icon={Trash2} />
        <Metric label="Human queue" value={reports.length + appeals.length} icon={Users} />
      </section>

      <SectionTitle icon={Gauge} title="Needs attention" subtitle="Human decisions that remain with your team" />
      <section className="border-b border-[#2f3336]">
        {workItems.map((item) => (
          <button key={item.label} type="button" onClick={() => onNavigate(item.tab)} className="flex w-full items-center gap-3 border-t border-[#2f3336] px-4 py-4 text-left transition first:border-t-0 hover:bg-white/[0.03] sm:px-5">
            <item.icon className={`h-5 w-5 ${item.tone}`} />
            <span className="flex-1 text-sm font-semibold text-white">{item.label}</span>
            <span className="text-sm font-bold text-white">{item.value}</span>
            <ChevronRight className="h-4 w-4 text-[#71767b]" />
          </button>
        ))}
      </section>

      <SectionTitle icon={Trash2} title="Latest automatic removals" subtitle="The newest keyword matches" action="View all" onAction={() => onNavigate('removed')} />
      <section className="border-b border-[#2f3336]">
        {autoRemovals.slice(0, 4).map((removal) => <RemovalRow key={removal.id || `${removal.target_id}-${removal.created_at}`} removal={removal} />)}
        {!autoRemovals.length && <EmptyState icon={Sparkles} title="No automatic removals" body="When content matches an active blocked term, the audit event will appear here." compact />}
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
  return (
    <div>
      <section className="border-b border-[#2f3336] p-4 sm:p-5">
        <h2 className="text-xl font-extrabold text-white">Search every post</h2>
        <p className="mt-1 text-sm text-[#71767b]">Review what is live, hidden, rejected, or still left in the legacy queue.</p>
        <form onSubmit={onSearch} className="mt-4 grid gap-3 sm:grid-cols-[180px_1fr_auto]">
          <Select value={status} onChange={(event) => setStatus(event.target.value)} disabled={Boolean(actionId)} aria-label="Post status">
            {REVIEW_STATUSES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </Select>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#71767b]" />
            <Input value={search} onChange={(event) => setSearch(event.target.value)} disabled={Boolean(actionId)} placeholder="Search text, account, artist, or post ID" className="border-[#2f3336] bg-black pl-10 text-white placeholder:text-[#71767b]" />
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

      {status === 'all' || status === 'approved' ? (
        <>
          <SectionTitle icon={MessageCircle} title="Recent live replies" subtitle={`${comments.length} loaded`} />
          <section>
            {comments.slice(0, 50).map((comment) => <ReplyRow key={comment.id} comment={comment} actionId={actionId} onReview={onReviewComment} />)}
            {!comments.length && <EmptyState icon={MessageCircle} title="No live replies" body="Published replies will appear here." compact />}
          </section>
        </>
      ) : null}
    </div>
  );
}

function AdminPostRow({ post, actionId, onReview }) {
  const status = post.review_status || post.moderation_status || 'approved';
  return (
    <article className="border-t border-[#2f3336] p-4 first:border-t-0 sm:p-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate font-bold text-white">{post.author?.name || post.author_name || 'Unknown account'}</p>
            {post.author?.verified && <VerifiedBadge type={post.author.verification_type || 'blue'} />}
            <StatusPill label={status} tone={status === 'approved' ? 'green' : status === 'pending_review' ? 'amber' : 'red'} />
            {post.sponsored_review_flag && <StatusPill label="Sponsor flag" tone="amber" />}
          </div>
          <p className="mt-1 truncate text-xs text-[#71767b]">{post.author?.handle ? `@${post.author.handle} · ` : ''}{post.id}</p>
        </div>
        <time className="text-xs text-[#71767b]">{formatDate(post.created_at)}</time>
      </div>
      <SocialPostCard post={post} compact />
      {post.review_note && <p className="mt-3 rounded-xl bg-[#16181c] px-3 py-2 text-xs text-[#8b98a5]">Moderator note: {post.review_note}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {status !== 'approved' && <ActionButton disabled={Boolean(actionId)} loading={actionId === `post-${post.id}-approved`} onClick={() => onReview(post, 'approved')} icon={CheckCircle2} label="Restore live" positive />}
        {status !== 'rejected' && <ActionButton disabled={Boolean(actionId)} loading={actionId === `post-${post.id}-rejected`} onClick={() => onReview(post, 'rejected')} icon={XCircle} label="Reject" />}
        {status !== 'hidden' && <ActionButton disabled={Boolean(actionId)} loading={actionId === `post-${post.id}-hidden`} onClick={() => onReview(post, 'hidden')} icon={EyeOff} label="Remove from feed" danger />}
      </div>
    </article>
  );
}

function ReplyRow({ comment, actionId, onReview, pending = false }) {
  const name = comment.author?.name || comment.author_name || 'Record Base account';
  return (
    <article className="border-t border-[#2f3336] px-4 py-4 first:border-t-0 sm:px-5">
      <div className="flex gap-3">
        <Avatar name={name} src={comment.author?.profile_image_url} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-bold text-white">{name}</p>
            {comment.author?.verified && <VerifiedBadge type={comment.author.verification_type || 'blue'} />}
            {pending && <StatusPill label="Legacy pending" tone="amber" />}
            <time className="text-xs text-[#71767b]">{formatDate(comment.created_at)}</time>
          </div>
          <p className="mt-2 whitespace-pre-wrap text-[15px] leading-6 text-[#e7e9ea]">{comment.body}</p>
          <p className="mt-2 text-xs text-[#71767b]">Reply to post {comment.post_id}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {pending && <ActionButton disabled={Boolean(actionId)} loading={actionId === `comment-${comment.id}-approved`} onClick={() => onReview(comment, 'approved')} icon={CheckCircle2} label="Publish" positive />}
            <ActionButton disabled={Boolean(actionId)} loading={actionId === `comment-${comment.id}-rejected`} onClick={() => onReview(comment, 'rejected')} icon={XCircle} label="Reject" />
            <ActionButton disabled={Boolean(actionId)} loading={actionId === `comment-${comment.id}-hidden`} onClick={() => onReview(comment, 'hidden')} icon={EyeOff} label="Remove" danger />
          </div>
        </div>
      </div>
    </article>
  );
}

function RemovedPanel({ removals, total, search, setSearch, keywords, available, onNavigate }) {
  return (
    <div>
      <section className="border-b border-[#2f3336] p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-xl font-extrabold text-white">Automatic removal log</h2>
            <p className="mt-1 max-w-xl text-sm leading-6 text-[#71767b]">An immutable view of posts and replies removed because they matched an enabled safety rule.</p>
          </div>
          <button type="button" onClick={() => onNavigate('settings')} className="shrink-0 rounded-full border border-[#536471] px-4 py-2 text-sm font-bold text-white hover:bg-white/10">Blocked terms</button>
        </div>
        <div className="relative mt-4">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-[#71767b]" />
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search removed text, account, or matched term" className="rounded-full border-0 bg-[#202327] pl-11 text-white placeholder:text-[#71767b] focus-visible:ring-[#1d9bf0]" />
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {keywords.filter((keyword) => keyword.enabled).slice(0, 12).map((keyword) => <StatusPill key={keyword.id} label={keyword.term} tone="red" />)}
          {!keywords.some((keyword) => keyword.enabled) && <span className="text-xs text-[#71767b]">No enabled terms</span>}
        </div>
        {!available && <ApiNotice />}
      </section>
      <div className="flex items-center justify-between border-b border-[#2f3336] px-4 py-3 text-xs text-[#71767b] sm:px-5">
        <span>{removals.length} shown</span>
        <span>{total} total loaded</span>
      </div>
      <section>
        {removals.map((removal) => <RemovalRow key={removal.id || `${removal.target_id}-${removal.created_at}`} removal={removal} />)}
        {!removals.length && <EmptyState icon={Trash2} title={search ? 'No removal matches' : 'Nothing removed yet'} body={search ? 'Try a different search.' : 'Keyword matches will appear here with the responsible rule and original content metadata.'} />}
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
    <article className="border-t border-[#2f3336] px-4 py-4 first:border-t-0 sm:px-5">
      <div className="flex gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-500/15 text-red-300"><Trash2 className="h-5 w-5" /></div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-bold text-white">Removed {targetType}</p>
            <StatusPill label={term} tone="red" />
            {(rule.category || removal.category) && <StatusPill label={rule.category || removal.category} tone="neutral" />}
          </div>
          <p className="mt-2 line-clamp-4 whitespace-pre-wrap text-sm leading-6 text-[#cfd2d4]">{body}</p>
          <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#71767b]">
            <span>{authorName}</span>
            <span>{formatDate(removal.created_at || removal.removed_at)}</span>
            {(removal.target_id || removal.content_id) && <span>ID: {removal.target_id || removal.content_id}</span>}
          </div>
          {(removal.reason || rule.note) && <p className="mt-2 text-xs text-[#8b98a5]">{removal.reason || rule.note}</p>}
        </div>
      </div>
    </article>
  );
}

function ReportsPanel({ reports, status, setStatus, actionId, onReview }) {
  return (
    <ListPanel icon={Flag} title="User reports" subtitle="Review reports without automatically removing content." count={reports.length} toolbar={<Filter value={status} onChange={setStatus} options={REPORT_STATUSES} disabled={Boolean(actionId)} label="Report status" />}>
      {reports.map((report) => (
        <CaseRow key={report.id} icon={Flag} title={report.reason_label || report.reason || 'Social report'} status={report.moderation_status || report.status} meta={`${report.target_type || 'content'} · ${report.target_id || 'No target ID'}`} body={report.details || 'No additional details provided.'} createdAt={report.created_at}>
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

function PeoplePanel({ users, search, setSearch, suspendedOnly, setSuspendedOnly, suspensionDays, setSuspensionDays, reason, setReason, actionId, onSearch, onVerify, onEligibility, onRestriction }) {
  return (
    <div>
      <section className="border-b border-[#2f3336] p-4 sm:p-5">
        <h2 className="text-xl font-extrabold text-white">Account controls</h2>
        <p className="mt-1 text-sm text-[#71767b]">Search real accounts, review their social history, manage badges, or restrict social access.</p>
        <form onSubmit={onSearch} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_130px_155px_auto]">
          <div className="relative sm:col-span-2 lg:col-span-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#71767b]" />
            <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name, email, handle, label, or ID" className="border-[#2f3336] bg-black pl-10 text-white" />
          </div>
          <Input inputMode="numeric" value={suspensionDays} onChange={(event) => setSuspensionDays(event.target.value)} placeholder="Days" className="border-[#2f3336] bg-black text-white" aria-label="Suspension length in days" />
          <label className="flex min-h-10 items-center gap-2 rounded-md border border-[#2f3336] px-3 text-sm text-[#e7e9ea]">
            <input type="checkbox" checked={suspendedOnly} onChange={(event) => setSuspendedOnly(event.target.checked)} className="h-4 w-4 accent-[#1d9bf0]" /> Suspended only
          </label>
          <Button type="submit" disabled={Boolean(actionId)} className="rounded-full bg-white px-5 font-bold text-black hover:bg-[#d7dbdc]">{actionId === 'people-search' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Search</Button>
        </form>
        <label htmlFor="people-action-reason" className="mt-4 block text-xs font-semibold uppercase tracking-wide text-[#71767b]">Account action note</label>
        <Textarea id="people-action-reason" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Required context for badge or suspension changes…" className="mt-2 min-h-[72px] border-[#2f3336] bg-black text-white" />
      </section>

      <section>
        {users.map((person) => <PersonRow key={person.id} person={person} actionId={actionId} onVerify={onVerify} onEligibility={onEligibility} onRestriction={onRestriction} />)}
        {!users.length && <EmptyState icon={Users} title="No accounts found" body="Try a different name, email, handle, or ID." />}
      </section>
    </div>
  );
}

function PersonRow({ person, actionId, onVerify, onEligibility, onRestriction }) {
  const name = displayName(person);
  const suspended = Boolean(person.social_suspension?.active);
  const verificationStatus = person.verification_status || 'unverified';
  const internalRole = ['owner', 'coo', 'cao', 'aceo', 'acoo', 'cmo', 'cto', 'cfo', 'cro', 'cco', 'admin', 'qc_officer', 'support_agent'].includes(person.role);
  return (
    <article className="border-b border-[#2f3336] p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <Avatar name={name} src={person.social_profile?.profile_image_url} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate font-bold text-white">{name}</p>
            {person.verified && <VerifiedBadge type={person.verification_type || 'blue'} />}
            <StatusPill label={verificationStatus} tone={person.verified ? 'green' : verificationStatus === 'revoked' ? 'red' : 'neutral'} />
            {suspended && <StatusPill label="Social suspended" tone="red" />}
            {person.banned_at && <StatusPill label="Account banned" tone="red" />}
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

      {suspended && (
        <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-100">
          <p>{person.social_suspension.reason || 'No suspension reason recorded.'}</p>
          <p className="mt-1 text-xs text-red-200/70">{person.social_suspension.suspended_until ? `Until ${formatDate(person.social_suspension.suspended_until)}` : 'Permanent social suspension'}</p>
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <ActionButton disabled={Boolean(actionId)} loading={actionId === `person-verification-${person.id}-verified-blue`} onClick={() => onVerify(person, 'verified', 'blue')} icon={BadgeCheck} label="Blue artist" />
        <ActionButton disabled={Boolean(actionId)} loading={actionId === `person-verification-${person.id}-verified-gold`} onClick={() => onVerify(person, 'verified', 'gold')} icon={BadgeCheck} label="Gold organization" />
        {internalRole && <ActionButton disabled={Boolean(actionId)} loading={actionId === `person-verification-${person.id}-verified-gray`} onClick={() => onVerify(person, 'verified', 'gray')} icon={BadgeCheck} label="Gray official" />}
        <ActionButton disabled={Boolean(actionId)} loading={actionId === `person-verification-${person.id}-revoked-`} onClick={() => onVerify(person, 'revoked')} icon={EyeOff} label="Revoke badge" danger />
        <ActionButton disabled={Boolean(actionId)} loading={actionId === `person-eligibility-${person.id}-true`} onClick={() => onEligibility(person, true)} icon={ShieldCheck} label="Allow application" />
        <ActionButton disabled={Boolean(actionId)} loading={actionId === `person-eligibility-${person.id}-false`} onClick={() => onEligibility(person, false)} icon={XCircle} label="Block application" />
        {!suspended && <ActionButton disabled={Boolean(actionId)} loading={actionId === `person-restriction-${person.id}-suspend`} onClick={() => onRestriction(person, 'suspend')} icon={UserX} label="Suspend social" danger />}
        {suspended && <ActionButton disabled={Boolean(actionId)} loading={actionId === `person-restriction-${person.id}-clear`} onClick={() => onRestriction(person, 'clear')} icon={UserCheck} label="Restore social" positive />}
      </div>
    </article>
  );
}

function VerificationPanel({ applications, status, setStatus, actionId, onReview, userId, setUserId, reason, setReason, onEligibility, onStatus }) {
  return (
    <div>
      <section className="border-b border-[#2f3336] p-4 sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-xl font-extrabold text-white">Badge applications</h2>
            <p className="mt-1 text-sm text-[#71767b]">Evidence-reviewed identity for artists, organizations, and official TRB accounts.</p>
          </div>
          <Filter value={status} onChange={setStatus} options={VERIFICATION_STATUSES} disabled={Boolean(actionId)} label="Application status" />
        </div>
      </section>

      <section className="border-b border-[#2f3336]">
        {applications.map((application) => (
          <article key={application.id} className="border-t border-[#2f3336] p-4 first:border-t-0 sm:p-5">
            <div className="flex items-start gap-3">
              <Avatar name={application.display_name || application.user_email} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-bold text-white">{application.display_name || 'Verification applicant'}</p>
                  <VerifiedBadge type={application.verification_type || 'blue'} />
                  <StatusPill label={application.verification_type || 'blue'} tone={application.verification_type === 'gold' ? 'amber' : 'blue'} />
                  <StatusPill label={application.status || status} tone="neutral" />
                </div>
                <p className="mt-1 text-sm text-[#71767b]">{application.user_email}</p>
                <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[#cfd2d4]">{application.evidence_summary || 'No evidence summary provided.'}</p>
                {application.evidence_url && <a href={application.evidence_url} target="_blank" rel="noreferrer" className="mt-2 inline-block break-all text-sm text-[#1d9bf0] hover:underline">Open supporting evidence</a>}
                <div className="mt-4 flex flex-wrap gap-2">
                  <ActionButton disabled={Boolean(actionId)} loading={actionId === `verification-${application.id}-approved`} onClick={() => onReview(application, 'approved')} icon={ShieldCheck} label="Approve" positive />
                  <ActionButton disabled={Boolean(actionId)} loading={actionId === `verification-${application.id}-rejected`} onClick={() => onReview(application, 'rejected')} icon={XCircle} label="Reject" danger />
                  <ActionButton disabled={Boolean(actionId)} loading={actionId === `verification-${application.id}-revoked`} onClick={() => onReview(application, 'revoked')} icon={EyeOff} label="Revoke" />
                </div>
              </div>
            </div>
          </article>
        ))}
        {!applications.length && <EmptyState icon={BadgeCheck} title="No badge applications here" body="Applications matching this status will appear here." />}
      </section>

      <section className="p-4 sm:p-5">
        <h2 className="text-lg font-extrabold text-white">Direct account controls</h2>
        <p className="mt-1 text-sm text-[#71767b]">Use a user ID when a badge or application override needs a direct administrative action.</p>
        <div className="mt-4 space-y-3 rounded-2xl bg-[#16181c] p-4">
          <Input value={userId} onChange={(event) => setUserId(event.target.value)} placeholder="User ID" className="border-[#2f3336] bg-black text-white" />
          <Textarea value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Reason / audit note" className="min-h-[84px] border-[#2f3336] bg-black text-white" />
          <div className="flex flex-wrap gap-2">
            <ActionButton disabled={!userId.trim() || Boolean(actionId)} onClick={() => onEligibility(true)} icon={Check} label="Enable eligibility" positive />
            <ActionButton disabled={!userId.trim() || Boolean(actionId)} onClick={() => onEligibility(false)} icon={XCircle} label="Disable eligibility" />
            <BadgeButton disabled={!userId.trim() || Boolean(actionId)} onClick={() => onStatus('verified', 'blue')} type="blue">Blue artist</BadgeButton>
            <BadgeButton disabled={!userId.trim() || Boolean(actionId)} onClick={() => onStatus('verified', 'gold')} type="gold">Gold organization</BadgeButton>
            <BadgeButton disabled={!userId.trim() || Boolean(actionId)} onClick={() => onStatus('verified', 'gray')} type="gray">Gray official</BadgeButton>
            <ActionButton disabled={!userId.trim() || Boolean(actionId)} onClick={() => onStatus('revoked')} icon={EyeOff} label="Revoke badge" danger />
          </div>
        </div>
      </section>
    </div>
  );
}

function SafetySettingsPanel({ settings, available, keywordDraft, setKeywordDraft, actionId, onSaveSettings, onAddKeyword, onToggleKeyword, onArchiveKeyword }) {
  return (
    <div>
      <section className="border-b border-[#2f3336] p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <div className={`mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${settings.enabled ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'}`}>
            <Zap className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-white">Automatic publishing and removal</h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-[#71767b]">Publish ordinary content immediately. Remove exact blocked terms as soon as they appear, while retaining the rule match and content metadata in the audit log.</p>
          </div>
        </div>
        {!available && <ApiNotice />}
      </section>

      <section className="border-b border-[#2f3336]">
        <SettingToggle
          title="Automatic keyword enforcement"
          description="When disabled, terms stay configured but do not remove new content."
          checked={settings.enabled}
          disabled={Boolean(actionId) || !available}
          onChange={(checked) => onSaveSettings({ enabled: checked })}
        />
        <LockedSetting
          title="Publish posts immediately"
          description="Clean new posts appear in the timeline immediately after keyword screening."
          value="Always on"
        />
        <LockedSetting
          title="Publish replies immediately"
          description="Clean new replies appear in conversations immediately after keyword screening."
          value="Always on"
        />
        <LockedSetting
          title="Author status and appeals"
          description="Authors can see the policy reason in their moderation status and submit an appeal."
          value="Built in"
        />
      </section>

      <SectionTitle icon={Hash} title="Blocked terms" subtitle={`${settings.blocked_keywords.filter((keyword) => keyword.enabled).length} active · ${settings.blocked_keywords.length} total`} />
      <section className="border-b border-[#2f3336] p-4 sm:p-5">
        <form onSubmit={onAddKeyword} className="rounded-2xl bg-[#16181c] p-4">
          <label htmlFor="blocked-term" className="text-sm font-bold text-white">Add a word or phrase</label>
          <Input id="blocked-term" value={keywordDraft.term} onChange={(event) => setKeywordDraft({ ...keywordDraft, term: event.target.value })} placeholder="Blocked term" maxLength={160} className="mt-3 border-[#2f3336] bg-black text-white placeholder:text-[#71767b]" />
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
          <Textarea value={keywordDraft.note} onChange={(event) => setKeywordDraft({ ...keywordDraft, note: event.target.value })} placeholder="Internal reason for this rule (optional)" maxLength={500} className="mt-3 min-h-[70px] border-[#2f3336] bg-black text-white placeholder:text-[#71767b]" />
          <div className="mt-3 flex items-center justify-between gap-3">
            <p className="text-xs leading-5 text-[#71767b]">Matches are case-insensitive and should respect word boundaries on the server.</p>
            <Button type="submit" disabled={!keywordDraft.term.trim() || Boolean(actionId) || !available} className="shrink-0 rounded-full bg-[#1d9bf0] px-5 font-bold text-white hover:bg-[#1a8cd8]">
              {actionId.startsWith('keyword-add-') && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Add rule
            </Button>
          </div>
        </form>
      </section>

      <section>
        {settings.blocked_keywords.map((keyword) => (
          <article key={keyword.id} className="flex flex-col gap-3 border-b border-[#2f3336] px-4 py-4 sm:flex-row sm:items-center sm:px-5">
            <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${keyword.enabled ? 'bg-red-500/15 text-red-300' : 'bg-white/5 text-[#71767b]'}`}><Hash className="h-5 w-5" /></div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="break-all font-bold text-white">{keyword.term}</p>
                <StatusPill label={keyword.enabled ? 'Active' : 'Paused'} tone={keyword.enabled ? 'red' : 'neutral'} />
                <StatusPill label={keyword.category} tone="neutral" />
                <StatusPill label={keyword.scope === 'comments' ? 'Replies' : keyword.scope} tone="blue" />
              </div>
              {keyword.note && <p className="mt-1 text-xs text-[#71767b]">{keyword.note}</p>}
            </div>
            <div className="flex shrink-0 gap-2">
              <ActionButton disabled={Boolean(actionId) || !available} loading={actionId === `keyword-toggle-${keyword.id}`} onClick={() => onToggleKeyword(keyword)} icon={keyword.enabled ? XCircle : CheckCircle2} label={keyword.enabled ? 'Pause' : 'Enable'} />
              <ActionButton disabled={Boolean(actionId) || !available} loading={actionId === `keyword-delete-${keyword.id}`} onClick={() => onArchiveKeyword(keyword)} icon={Trash2} label="Remove" danger />
            </div>
          </article>
        ))}
        {!settings.blocked_keywords.length && <EmptyState icon={Hash} title="No blocked terms" body="Add the first safety rule above. Until then, no content is removed by keyword." />}
      </section>

      <section className="border-t border-[#2f3336] p-4 sm:p-5">
        <h2 className="text-lg font-extrabold text-white">Human-reviewed safeguards</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <PolicyCard title="Reports" body="A report never deletes content by itself. An admin reviews it." />
          <PolicyCard title="Appeals" body="People can appeal automatic or manual enforcement for a human decision." />
          <PolicyCard title="Copyright" body="DMCA notices use a separate legal workflow and can disable access immediately." />
          <PolicyCard title="Account access" body="Social remains limited to accounts that meet the platform age requirement." />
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
      <section className="border-b border-[#2f3336] p-4 sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 gap-3">
            <Icon className="mt-1 h-5 w-5 shrink-0 text-[#1d9bf0]" />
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
  return (
    <article className="border-b border-[#2f3336] p-4 transition hover:bg-white/[0.02] sm:p-5">
      <div className="flex gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#1d9bf0]/10 text-[#1d9bf0]"><Icon className="h-5 w-5" /></div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-bold text-white">{title}</h3>
            {status && <StatusPill label={status} tone={status === 'open' || status === 'pending' ? 'amber' : 'neutral'} />}
          </div>
          <p className="mt-1 break-all text-xs text-[#71767b]">{meta} · {formatDate(createdAt)}</p>
          <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[#cfd2d4]">{body}</p>
          {link && <a href={link} target="_blank" rel="noreferrer" className="mt-2 block break-all text-sm text-[#1d9bf0] hover:underline">Open reported URL</a>}
          <div className="mt-4 flex flex-wrap gap-2">{children}</div>
        </div>
      </div>
    </article>
  );
}

function SectionTitle({ icon: Icon, title, subtitle, action, onAction }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-[#2f3336] px-4 py-3 sm:px-5">
      <div className="flex min-w-0 items-center gap-3">
        <Icon className="h-5 w-5 shrink-0 text-[#1d9bf0]" />
        <div className="min-w-0">
          <h2 className="font-extrabold text-white">{title}</h2>
          {subtitle && <p className="truncate text-xs text-[#71767b]">{subtitle}</p>}
        </div>
      </div>
      {action && <button type="button" onClick={onAction} className="shrink-0 text-sm font-semibold text-[#1d9bf0] hover:underline">{action}</button>}
    </div>
  );
}

function Metric({ label, value, icon: Icon }) {
  return (
    <div className="border-r border-[#2f3336] p-4 last:border-r-0 sm:p-5">
      <div className="flex items-center justify-between gap-2 text-[#71767b]"><p className="text-xs font-semibold uppercase tracking-wide">{label}</p><Icon className="h-4 w-4" /></div>
      <p className="mt-3 text-2xl font-black text-white">{value}</p>
    </div>
  );
}

function InsightRow({ icon: Icon, label, value, tone = 'neutral' }) {
  const tones = { green: 'text-emerald-300', blue: 'text-[#1d9bf0]', amber: 'text-amber-300', red: 'text-red-300', neutral: 'text-white' };
  return (
    <div className="flex items-center gap-3 border-b border-[#2f3336] px-4 py-3 last:border-b-0">
      <Icon className={`h-4 w-4 ${tones[tone]}`} />
      <span className="flex-1 text-sm text-[#cfd2d4]">{label}</span>
      <span className={`text-sm font-bold ${tones[tone]}`}>{value}</span>
    </div>
  );
}

function StatusPill({ label, tone = 'neutral' }) {
  const classes = {
    blue: 'border-[#1d9bf0]/30 bg-[#1d9bf0]/10 text-[#8fd2ff]',
    green: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200',
    red: 'border-red-400/30 bg-red-400/10 text-red-200',
    amber: 'border-amber-400/30 bg-amber-400/10 text-amber-200',
    neutral: 'border-[#536471]/50 bg-white/5 text-[#cfd2d4]',
  };
  return <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize ${classes[tone] || classes.neutral}`}>{String(label || '').replace(/_/g, ' ')}</span>;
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
  return <select {...props} className={`min-h-10 rounded-lg border border-[#2f3336] bg-black px-3 text-sm text-white outline-none focus:ring-2 focus:ring-[#1d9bf0] disabled:opacity-50 ${className}`}>{children}</select>;
}

function ActionButton({ loading = false, disabled = false, onClick, icon: Icon, label, danger = false, positive = false }) {
  const tone = danger ? 'border-red-500/40 text-red-300 hover:bg-red-500/10' : positive ? 'border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/10' : 'border-[#536471] text-[#e7e9ea] hover:bg-white/10';
  return (
    <button type="button" onClick={onClick} disabled={loading || disabled} className={`inline-flex min-h-9 items-center justify-center gap-2 rounded-full border px-3 text-xs font-bold transition focus:outline-none focus:ring-2 focus:ring-[#1d9bf0] disabled:cursor-not-allowed disabled:opacity-45 ${tone}`}>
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
  return <button type="button" disabled={disabled} onClick={onClick} className={`min-h-9 rounded-full border px-3 text-xs font-bold transition disabled:opacity-45 ${classes[type]}`}>{children}</button>;
}

function SettingToggle({ title, description, checked, disabled, onChange }) {
  return (
    <label className={`flex cursor-pointer items-center gap-4 border-b border-[#2f3336] px-4 py-4 last:border-b-0 sm:px-5 ${disabled ? 'cursor-not-allowed opacity-60' : 'hover:bg-white/[0.02]'}`}>
      <div className="min-w-0 flex-1">
        <p className="font-bold text-white">{title}</p>
        <p className="mt-1 text-sm leading-5 text-[#71767b]">{description}</p>
      </div>
      <input type="checkbox" checked={Boolean(checked)} disabled={disabled} onChange={(event) => onChange(event.target.checked)} className="peer sr-only" />
      <span className="relative h-7 w-12 shrink-0 rounded-full bg-[#536471] transition peer-checked:bg-[#1d9bf0] peer-focus-visible:ring-2 peer-focus-visible:ring-[#1d9bf0] peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-black after:absolute after:left-1 after:top-1 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-5" aria-hidden="true" />
    </label>
  );
}

function LockedSetting({ title, description, value }) {
  return (
    <div className="flex items-center gap-4 border-b border-[#2f3336] px-4 py-4 last:border-b-0 sm:px-5">
      <div className="min-w-0 flex-1">
        <p className="font-bold text-white">{title}</p>
        <p className="mt-1 text-sm leading-5 text-[#71767b]">{description}</p>
      </div>
      <span className="shrink-0 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-200">{value}</span>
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
    <div className={`${dimensions} flex shrink-0 overflow-hidden rounded-full bg-[#1d9bf0]/20 text-sm font-bold text-white`}>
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
    <div className="rounded-2xl bg-[#16181c] p-4">
      <p className="font-bold text-white">{title}</p>
      <p className="mt-2 text-sm leading-6 text-[#71767b]">{body}</p>
    </div>
  );
}

function ApiNotice() {
  return (
    <div className="mt-4 flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-100">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <p>The automatic moderation service is not available yet. Existing social administration remains available, but settings are read-only until the server endpoint is active.</p>
    </div>
  );
}
