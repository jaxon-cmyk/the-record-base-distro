import { useCallback, useEffect, useState } from 'react';
import { Layout } from '../../components/Layout';
import SocialPostCard from '../../components/SocialPostCard';
import VerifiedBadge from '../../components/VerifiedBadge';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Textarea } from '../../components/ui/textarea';
import {
  BadgeCheck, BarChart3, CheckCircle2, Clock3, Copyright, EyeOff, FileText, Flag, Grid3X3, Loader2, MessageSquare, RotateCcw, Search, Settings, ShieldCheck, UserCheck, Users, UserX, XCircle,
} from 'lucide-react';

const tabs = [
  { key: 'queue', label: 'Queue', icon: Clock3 },
  { key: 'posts', label: 'Posts', icon: Grid3X3 },
  { key: 'published', label: 'Published', icon: CheckCircle2 },
  { key: 'reports', label: 'Reports', icon: Flag },
  { key: 'appeals', label: 'Appeals', icon: RotateCcw },
  { key: 'dmca', label: 'Copyright', icon: Copyright },
  { key: 'people', label: 'People', icon: Users },
  { key: 'verification', label: 'Verification', icon: BadgeCheck },
  { key: 'settings', label: 'Settings', icon: Settings },
];

const reviewStatuses = [
  { value: 'all', label: 'All' },
  { value: 'pending_review', label: 'Pending Review' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'hidden', label: 'Hidden' },
];

const moderationStatuses = reviewStatuses.filter((status) => status.value !== 'all');

const reportStatuses = [
  { value: 'open', label: 'Open' },
  { value: 'actioned', label: 'Actioned' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'dismissed', label: 'Dismissed' },
];

const appealStatuses = [
  { value: 'pending', label: 'Pending' },
  { value: 'reviewing', label: 'Reviewing' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'closed', label: 'Closed' },
];

const dmcaStatuses = [
  { value: 'open', label: 'Open' },
  { value: 'disabled', label: 'Disabled' },
  { value: 'counter_notice_received', label: 'Counter Notice' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'dismissed', label: 'Dismissed' },
  { value: 'all', label: 'All' },
];

const verificationStatuses = [
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'revoked', label: 'Revoked' },
  { value: 'all', label: 'All' },
];

export default function AdminSocial() {
  const [activeTab, setActiveTab] = useState('queue');
  const [queue, setQueue] = useState({ posts: [], comments: [] });
  const [allPosts, setAllPosts] = useState([]);
  const [published, setPublished] = useState({ posts: [], comments: [] });
  const [reports, setReports] = useState([]);
  const [appeals, setAppeals] = useState([]);
  const [dmcaNotices, setDmcaNotices] = useState([]);
  const [applications, setApplications] = useState([]);
  const [socialUsers, setSocialUsers] = useState([]);
  const [note, setNote] = useState('');
  const [userId, setUserId] = useState('');
  const [userReason, setUserReason] = useState('');
  const [peopleSearch, setPeopleSearch] = useState('');
  const [suspendedOnly, setSuspendedOnly] = useState(false);
  const [suspensionDays, setSuspensionDays] = useState('');
  const [queueStatus, setQueueStatus] = useState('pending_review');
  const [postStatus, setPostStatus] = useState('all');
  const [postSearch, setPostSearch] = useState('');
  const [publishedStatus, setPublishedStatus] = useState('approved');
  const [reportStatus, setReportStatus] = useState('open');
  const [appealStatus, setAppealStatus] = useState('pending');
  const [dmcaStatus, setDmcaStatus] = useState('open');
  const [verificationStatus, setVerificationStatus] = useState('pending');
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [queueRes, postsRes, publishedRes, reportsRes, appealsRes, dmcaRes, applicationsRes, usersRes] = await Promise.all([
        adminAPI.getSocialModerationQueue(queueStatus),
        adminAPI.getSocialPosts({ status: postStatus, q: postSearch.trim(), limit: 200 }),
        adminAPI.getSocialModerationQueue(publishedStatus),
        adminAPI.getSocialReports(reportStatus),
        adminAPI.getSocialAppeals(appealStatus),
        adminAPI.getSocialDmcaNotices(dmcaStatus),
        adminAPI.getVerificationApplications(verificationStatus),
        adminAPI.getSocialUsers({ limit: 25 }),
      ]);
      setQueue(queueRes.data || { posts: [], comments: [] });
      setAllPosts(postsRes.data?.items || []);
      setPublished(publishedRes.data || { posts: [], comments: [] });
      setReports(reportsRes.data?.items || []);
      setAppeals(appealsRes.data?.items || []);
      setDmcaNotices(dmcaRes.data?.items || []);
      setApplications(applicationsRes.data?.items || []);
      setSocialUsers(usersRes.data?.items || []);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not load social admin.');
    } finally {
      setLoading(false);
    }
  }, [appealStatus, dmcaStatus, postSearch, postStatus, publishedStatus, queueStatus, reportStatus, verificationStatus]);

  useEffect(() => {
    load();
  }, [load]);

  const runAction = async (id, fn, success) => {
    setActionId(id);
    setMessage('');
    setError('');
    try {
      await fn();
      setMessage(success);
      setNote('');
      await load();
    } catch (err) {
      setError(err.response?.data?.detail || 'Action failed.');
    } finally {
      setActionId('');
    }
  };

  const reviewPost = (post, status) => runAction(`post-${post.id}-${status}`, () => adminAPI.reviewSocialPost(post.id, { status, note }), `Post ${status}.`);
  const reviewComment = (comment, status) => runAction(`comment-${comment.id}-${status}`, () => adminAPI.reviewSocialComment(comment.id, { status, note }), `Comment ${status}.`);
  const reviewReport = (report, status) => runAction(`report-${report.id}-${status}`, () => adminAPI.updateSocialReport(report.id, { status, note }), `Report ${status}.`);
  const reviewAppeal = (appeal, status) => runAction(`appeal-${appeal.id}-${status}`, () => adminAPI.updateSocialAppeal(appeal.id, { status, note }), `Appeal ${status}.`);
  const reviewDmca = (notice, status, disableAccess = false) => runAction(`dmca-${notice.id}-${status}-${disableAccess}`, () => adminAPI.updateSocialDmcaNotice(notice.id, { status, note, disable_access: disableAccess }), `Copyright notice ${status}.`);
  const reviewApplication = (application, status) => runAction(`verification-${application.id}-${status}`, () => adminAPI.reviewVerificationApplication(application.id, { status, reason: note }), `Verification ${status}.`);

  const searchPeople = async (event) => {
    event?.preventDefault();
    setActionId('people-search');
    setMessage('');
    setError('');
    try {
      const { data } = await adminAPI.getSocialUsers({ q: peopleSearch.trim(), suspended_only: suspendedOnly, limit: 50 });
      setSocialUsers(data?.items || []);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not search social users.');
    } finally {
      setActionId('');
    }
  };

  const searchPosts = async (event) => {
    event?.preventDefault();
    setActionId('posts-search');
    setMessage('');
    setError('');
    try {
      const { data } = await adminAPI.getSocialPosts({ status: postStatus, q: postSearch.trim(), limit: 200 });
      setAllPosts(data?.items || []);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not load social posts.');
    } finally {
      setActionId('');
    }
  };

  const updateEligibility = (enabled) => runAction(
    `eligibility-${userId}-${enabled}`,
    () => adminAPI.updateVerificationEligibility(userId.trim(), { verification_eligible_override: enabled, reason: userReason }),
    `Verification eligibility ${enabled ? 'enabled' : 'disabled'}.`,
  );
  const updateStatus = (status) => runAction(
    `status-${userId}-${status}`,
    () => adminAPI.updateVerificationStatus(userId.trim(), { status, reason: userReason }),
    `Verification status set to ${status}.`,
  );
  const updatePersonEligibility = (person, enabled) => runAction(
    `person-eligibility-${person.id}-${enabled}`,
    () => adminAPI.updateVerificationEligibility(person.id, { verification_eligible_override: enabled, reason: userReason || note }),
    `${person.display_name || person.email} verification eligibility ${enabled ? 'enabled' : 'disabled'}.`,
  );
  const updatePersonVerification = (person, status) => runAction(
    `person-verification-${person.id}-${status}`,
    () => adminAPI.updateVerificationStatus(person.id, { status, reason: userReason || note }),
    `${person.display_name || person.email} verification set to ${status}.`,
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
      action === 'suspend' ? `${person.display_name || person.email} suspended from social.` : `${person.display_name || person.email} restored to social.`,
    );
  };

  const queueCount = (queue.posts || []).length + (queue.comments || []).length;
  const publishedCount = (published.posts || []).length + (published.comments || []).length;
  const dashboardStats = [
    { label: 'Queue', value: queueCount, icon: Clock3, tone: 'amber' },
    { label: 'Published', value: publishedCount, icon: CheckCircle2, tone: 'green' },
    { label: 'Reports', value: reports.length, icon: Flag, tone: reports.length ? 'red' : 'neutral' },
    { label: 'Appeals', value: appeals.length, icon: RotateCcw, tone: appeals.length ? 'amber' : 'neutral' },
    { label: 'Copyright', value: dmcaNotices.length, icon: Copyright, tone: dmcaNotices.length ? 'red' : 'neutral' },
    { label: 'Badge Apps', value: applications.length, icon: BadgeCheck, tone: applications.length ? 'blue' : 'neutral' },
    { label: 'People', value: socialUsers.length, icon: Users, tone: 'blue' },
  ];

  return (
    <Layout>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <section className="mb-6 overflow-hidden rounded-xl border border-white/10 bg-surface">
          <div className="grid gap-0 lg:grid-cols-[1fr_320px]">
            <div className="p-5 sm:p-6">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div>
                  <p className="mb-3 text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Admin Social</p>
                  <h1 className="font-unbounded text-3xl text-white">Social Operations</h1>
                  <p className="mt-2 max-w-2xl text-gray-400">Moderate the feed, review reported content, manage real signed-up accounts, and control blue badge decisions from one dashboard.</p>
                </div>
                <Button onClick={load} variant="outline" className="border-white/10 text-white hover:bg-white/5">
                  <RotateCcw className="mr-2 h-4 w-4" />
                  Refresh
                </Button>
              </div>
              <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {dashboardStats.slice(0, 4).map((stat) => <AdminMetric key={stat.label} {...stat} />)}
              </div>
            </div>
            <div className="border-t border-white/10 bg-black/20 p-5 lg:border-l lg:border-t-0">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#0070f3]/15 text-[#66a8ff]">
                  <BarChart3 className="h-5 w-5" />
                </div>
                <div>
                  <p className="font-semibold text-white">Platform health</p>
                  <p className="text-xs text-gray-500">Current admin snapshot</p>
                </div>
              </div>
              <div className="mt-5 space-y-3">
                {dashboardStats.slice(4).map((stat) => <CompactMetric key={stat.label} {...stat} />)}
              </div>
            </div>
          </div>
        </section>

        {(message || error) && (
          <div className={`mb-6 rounded-xl border px-4 py-3 text-sm ${error ? 'border-red-500/30 bg-red-500/10 text-red-300' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'}`}>
            {error || message}
          </div>
        )}

        <div className="mb-6 grid gap-2 rounded-xl border border-white/10 bg-surface p-2 sm:grid-cols-3 lg:grid-cols-9">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`flex min-h-12 items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors ${activeTab === tab.key ? 'bg-[#0070f3] text-white' : 'text-gray-300 hover:bg-white/5 hover:text-white'}`}
              >
                <Icon className="h-4 w-4" />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>

        <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Admin note for rejections, hiding, dismissals, appeals, copyright actions, and verification denials" className="mb-6 min-h-[74px] bg-surface border-white/10 text-white" />

        {loading ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="h-8 w-8 animate-spin text-[#0070f3]" />
          </div>
        ) : (
          <>
            {activeTab === 'queue' && (
              <section className="space-y-4">
                <StatusToolbar label="Moderation view" value={queueStatus} onChange={setQueueStatus} options={moderationStatuses} />
                <div className="grid gap-6 xl:grid-cols-2">
                  <QueuePosts posts={queue.posts || []} actionId={actionId} onReview={reviewPost} statusLabel={queueStatus} />
                  <QueueComments comments={queue.comments || []} actionId={actionId} onReview={reviewComment} statusLabel={queueStatus} />
                </div>
              </section>
            )}

            {activeTab === 'posts' && (
              <PostsPanel
                posts={allPosts}
                status={postStatus}
                setStatus={setPostStatus}
                statusOptions={reviewStatuses}
                search={postSearch}
                setSearch={setPostSearch}
                actionId={actionId}
                onSearch={searchPosts}
                onReview={reviewPost}
              />
            )}

            {activeTab === 'published' && (
              <section className="space-y-4">
                <StatusToolbar label="Content status" value={publishedStatus} onChange={setPublishedStatus} options={moderationStatuses} />
                <div className="grid gap-6 xl:grid-cols-2">
                  <QueuePosts posts={published.posts || []} actionId={actionId} onReview={reviewPost} published={publishedStatus === 'approved'} statusLabel={publishedStatus} />
                  <QueueComments comments={published.comments || []} actionId={actionId} onReview={reviewComment} published={publishedStatus === 'approved'} statusLabel={publishedStatus} />
                </div>
              </section>
            )}

            {activeTab === 'reports' && (
              <section className="rounded-xl border border-white/10 bg-surface p-5">
                <StatusToolbar label="Report status" value={reportStatus} onChange={setReportStatus} options={reportStatuses} compact />
                <SectionHeader icon={Flag} title="Open Reports" count={reports.length} />
                <div className="space-y-3">
                  {reports.map((report) => (
                    <div key={report.id} className="rounded-lg border border-white/10 bg-black/20 p-4">
                      <p className="font-medium text-white">{report.reason_label || report.reason}</p>
                      <p className="mt-1 text-sm text-gray-400">{report.details || 'No details provided.'}</p>
                      <p className="mt-2 text-xs text-gray-500">{report.target_type} • {report.target_id} • {report.moderation_status || report.status}</p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <ActionButton loading={actionId === `report-${report.id}-actioned`} onClick={() => reviewReport(report, 'actioned')} icon={CheckCircle2} label="Actioned" />
                        <ActionButton loading={actionId === `report-${report.id}-resolved`} onClick={() => reviewReport(report, 'resolved')} icon={CheckCircle2} label="Resolve" />
                        <ActionButton loading={actionId === `report-${report.id}-dismissed`} onClick={() => reviewReport(report, 'dismissed')} icon={XCircle} label="Dismiss" />
                      </div>
                    </div>
                  ))}
                  {!reports.length && <EmptyLine text="No open reports." />}
                </div>
              </section>
            )}

            {activeTab === 'appeals' && (
              <section className="rounded-xl border border-white/10 bg-surface p-5">
                <StatusToolbar label="Appeal status" value={appealStatus} onChange={setAppealStatus} options={appealStatuses} compact />
                <SectionHeader icon={RotateCcw} title="Appeals" count={appeals.length} />
                <div className="space-y-3">
                  {appeals.map((appeal) => (
                    <div key={appeal.id} className="rounded-lg border border-white/10 bg-black/20 p-4">
                      <p className="font-medium text-white">{appeal.target_type} appeal</p>
                      <p className="mt-1 text-sm text-gray-400">{appeal.reason}</p>
                      <p className="mt-2 text-xs text-gray-500">{appeal.target_id} • {appeal.user_email} • {appeal.status}</p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <ActionButton loading={actionId === `appeal-${appeal.id}-reviewing`} onClick={() => reviewAppeal(appeal, 'reviewing')} icon={ShieldCheck} label="Reviewing" />
                        <ActionButton loading={actionId === `appeal-${appeal.id}-approved`} onClick={() => reviewAppeal(appeal, 'approved')} icon={CheckCircle2} label="Approve Appeal" />
                        <ActionButton loading={actionId === `appeal-${appeal.id}-rejected`} onClick={() => reviewAppeal(appeal, 'rejected')} icon={XCircle} label="Reject Appeal" />
                        <ActionButton loading={actionId === `appeal-${appeal.id}-closed`} onClick={() => reviewAppeal(appeal, 'closed')} icon={EyeOff} label="Close" />
                      </div>
                    </div>
                  ))}
                  {!appeals.length && <EmptyLine text="No pending appeals." />}
                </div>
              </section>
            )}

            {activeTab === 'dmca' && (
              <section className="rounded-xl border border-white/10 bg-surface p-5">
                <StatusToolbar label="Copyright status" value={dmcaStatus} onChange={setDmcaStatus} options={dmcaStatuses} compact />
                <SectionHeader icon={FileText} title="Copyright Notices" count={dmcaNotices.length} />
                <div className="space-y-3">
                  {dmcaNotices.map((notice) => (
                    <div key={notice.id} className="rounded-lg border border-white/10 bg-black/20 p-4">
                      <p className="font-medium text-white">{notice.rights_owner}</p>
                      <p className="mt-1 text-sm text-gray-400">{notice.work_description}</p>
                      <p className="mt-2 text-xs text-gray-500">{notice.target_type} • {notice.target_id} • {notice.claimant_email}</p>
                      <a href={notice.target_url} target="_blank" rel="noreferrer" className="mt-2 block truncate text-sm text-[#66a8ff] hover:text-white">{notice.target_url}</a>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <ActionButton loading={actionId === `dmca-${notice.id}-disabled-true`} onClick={() => reviewDmca(notice, 'disabled', true)} icon={EyeOff} label="Disable Access Now" />
                        <ActionButton loading={actionId === `dmca-${notice.id}-counter_notice_received-false`} onClick={() => reviewDmca(notice, 'counter_notice_received')} icon={RotateCcw} label="Counter Notice" />
                        <ActionButton loading={actionId === `dmca-${notice.id}-resolved-false`} onClick={() => reviewDmca(notice, 'resolved')} icon={CheckCircle2} label="Resolve" />
                        <ActionButton loading={actionId === `dmca-${notice.id}-dismissed-false`} onClick={() => reviewDmca(notice, 'dismissed')} icon={XCircle} label="Dismiss" />
                      </div>
                    </div>
                  ))}
                  {!dmcaNotices.length && <EmptyLine text="No open copyright notices." />}
                </div>
              </section>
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
              <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
                <section className="rounded-xl border border-white/10 bg-surface p-5">
                  <StatusToolbar label="Application status" value={verificationStatus} onChange={setVerificationStatus} options={verificationStatuses} compact />
                  <SectionHeader icon={BadgeCheck} title="Blue Badge Applications" count={applications.length} />
                  <div className="space-y-3">
                    {applications.map((application) => (
                      <div key={application.id} className="rounded-lg border border-white/10 bg-black/20 p-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-medium text-white">{application.display_name}</p>
                          <VerifiedBadge />
                        </div>
                        <p className="mt-1 text-sm text-gray-400">{application.user_email}</p>
                        <p className="mt-3 whitespace-pre-wrap text-sm text-gray-300">{application.evidence_summary}</p>
                        {application.evidence_url && <a href={application.evidence_url} target="_blank" rel="noreferrer" className="mt-2 block text-sm text-[#66a8ff] hover:text-white">{application.evidence_url}</a>}
                        <div className="mt-3 flex flex-wrap gap-2">
                          <ActionButton loading={actionId === `verification-${application.id}-approved`} onClick={() => reviewApplication(application, 'approved')} icon={ShieldCheck} label="Approve" />
                          <ActionButton loading={actionId === `verification-${application.id}-rejected`} onClick={() => reviewApplication(application, 'rejected')} icon={XCircle} label="Reject" />
                          <ActionButton loading={actionId === `verification-${application.id}-revoked`} onClick={() => reviewApplication(application, 'revoked')} icon={EyeOff} label="Revoke" />
                        </div>
                      </div>
                    ))}
                    {!applications.length && <EmptyLine text="No pending applications." />}
                  </div>
                </section>

                <section className="rounded-xl border border-white/10 bg-surface p-5">
                  <SectionHeader icon={ShieldCheck} title="User Verification Controls" />
                  <div className="space-y-3">
                    <Input value={userId} onChange={(e) => setUserId(e.target.value)} placeholder="User ID" className="bg-surface-elevated border-white/10 text-white" />
                    <Textarea value={userReason} onChange={(e) => setUserReason(e.target.value)} placeholder="Reason / audit note" className="min-h-[90px] bg-surface-elevated border-white/10 text-white" />
                    <div className="flex flex-wrap gap-2">
                      <Button disabled={!userId.trim()} onClick={() => updateEligibility(true)} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">Enable Eligibility</Button>
                      <Button disabled={!userId.trim()} onClick={() => updateEligibility(false)} variant="outline" className="border-white/10 text-white hover:bg-white/5">Disable Eligibility</Button>
                      <Button disabled={!userId.trim()} onClick={() => updateStatus('verified')} className="bg-emerald-600 text-white hover:bg-emerald-500">Verify</Button>
                      <Button disabled={!userId.trim()} onClick={() => updateStatus('revoked')} variant="outline" className="border-red-500/30 text-red-200 hover:bg-red-500/10">Revoke</Button>
                    </div>
                  </div>
                </section>
              </div>
            )}

            {activeTab === 'settings' && (
              <section className="rounded-xl border border-white/10 bg-surface p-5">
                <SectionHeader icon={ShieldCheck} title="Policy Settings" />
                <div className="grid gap-4 md:grid-cols-3">
                  <PolicyCard title="Review Mode" body="All posts and comments stay private until an admin approves them." />
                  <PolicyCard title="Age Gate" body="Social access is limited to accounts that are 13 or older." />
                  <PolicyCard title="Verification" body="Paid plans may apply; free-plan eligibility requires admin override." />
                  <PolicyCard title="Required Notes" body="Admins must write notes for rejection, hide, dismissal, appeal, copyright, and verification denial actions." />
                  <PolicyCard title="Copyright" body="DMCA notices are stored separately and can disable access immediately while review continues." />
                  <PolicyCard title="Sponsored Content" body="Promotional language without a sponsored label is flagged for moderator attention." />
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </Layout>
  );
}

function PeoplePanel({
  users,
  search,
  setSearch,
  suspendedOnly,
  setSuspendedOnly,
  suspensionDays,
  setSuspensionDays,
  reason,
  setReason,
  actionId,
  onSearch,
  onVerify,
  onEligibility,
  onRestriction,
}) {
  return (
    <section className="rounded-xl border border-white/10 bg-surface p-5">
      <SectionHeader icon={UserCheck} title="People Controls" count={users.length} />
      <form onSubmit={onSearch} className="mb-5 grid gap-3 lg:grid-cols-[1fr_160px_190px_auto] lg:items-center">
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by email, name, artist, label, or user ID" className="bg-surface-elevated border-white/10 text-white" />
        <Input value={suspensionDays} onChange={(e) => setSuspensionDays(e.target.value)} placeholder="Suspend days" className="bg-surface-elevated border-white/10 text-white" />
        <label className="flex min-h-10 items-center gap-2 rounded-md border border-white/10 bg-surface-elevated px-3 text-sm text-gray-300">
          <input type="checkbox" checked={suspendedOnly} onChange={(e) => setSuspendedOnly(e.target.checked)} className="h-4 w-4 accent-[#0070f3]" />
          Suspended only
        </label>
        <Button type="submit" disabled={actionId === 'people-search'} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
          {actionId === 'people-search' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
          Search
        </Button>
      </form>
      <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="People action note for verification changes, revokes, suspensions, and restores" className="mb-5 min-h-[84px] bg-surface-elevated border-white/10 text-white" />

      <div className="grid gap-4 xl:grid-cols-2">
        {users.map((person) => {
          const display = person.display_name || person.name || person.email || person.id;
          const suspended = Boolean(person.social_suspension?.active);
          const verificationStatus = person.verification_status || 'unverified';
          return (
            <article key={person.id} className="rounded-xl border border-white/10 bg-black/20 p-4">
              <div className="flex items-start gap-3">
                <div className="flex h-12 w-12 shrink-0 overflow-hidden rounded-full bg-[#0d2b5f] text-sm font-semibold text-white">
                  {person.social_profile?.profile_image_url ? (
                    <img src={person.social_profile.profile_image_url} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">{display.slice(0, 1).toUpperCase()}</div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate font-semibold text-white">{display}</p>
                    {person.verified && <VerifiedBadge />}
                    <StatusChip label={verificationStatus} tone={person.verified ? 'green' : verificationStatus === 'revoked' ? 'red' : 'neutral'} />
                    {suspended && <StatusChip label="Social suspended" tone="red" />}
                    {person.banned_at && <StatusChip label="Account banned" tone="red" />}
                    {person.manual_review_status === 'active' && <StatusChip label="Manual review" tone="amber" />}
                  </div>
                  <p className="mt-1 truncate text-sm text-gray-400">{person.email}</p>
                  <p className="mt-1 truncate text-xs text-gray-500">ID: {person.id}</p>
                  {person.social_profile?.bio && <p className="mt-3 line-clamp-2 text-sm text-gray-300">{person.social_profile.bio}</p>}
                </div>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                <MiniStat label="Posts" value={person.counts?.posts || 0} />
                <MiniStat label="Comments" value={person.counts?.comments || 0} />
                <MiniStat label="Reports" value={person.counts?.reports || 0} />
              </div>

              {suspended && (
                <div className="mt-4 rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-100">
                  <p>{person.social_suspension.reason}</p>
                  <p className="mt-1 text-xs text-red-200/70">{person.social_suspension.suspended_until ? `Until ${new Date(person.social_suspension.suspended_until).toLocaleString()}` : 'Permanent social suspension'}</p>
                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-2">
                <ActionButton loading={actionId === `person-verification-${person.id}-verified`} onClick={() => onVerify(person, 'verified')} icon={BadgeCheck} label="Verify" />
                <ActionButton loading={actionId === `person-verification-${person.id}-revoked`} onClick={() => onVerify(person, 'revoked')} icon={EyeOff} label="Revoke Badge" />
                <ActionButton loading={actionId === `person-eligibility-${person.id}-true`} onClick={() => onEligibility(person, true)} icon={ShieldCheck} label="Allow Apply" />
                <ActionButton loading={actionId === `person-eligibility-${person.id}-false`} onClick={() => onEligibility(person, false)} icon={XCircle} label="Block Apply" />
                <ActionButton loading={actionId === `person-restriction-${person.id}-suspend`} onClick={() => onRestriction(person, 'suspend')} icon={UserX} label="Suspend Social" />
                <ActionButton loading={actionId === `person-restriction-${person.id}-clear`} onClick={() => onRestriction(person, 'clear')} icon={UserCheck} label="Restore Social" />
              </div>
            </article>
          );
        })}
        {!users.length && <EmptyLine text="No social users found." />}
      </div>
    </section>
  );
}

function AdminMetric({ label, value, icon: Icon, tone = 'neutral' }) {
  const tones = {
    blue: 'text-[#66a8ff] bg-[#0070f3]/10 border-[#66a8ff]/20',
    green: 'text-emerald-200 bg-emerald-400/10 border-emerald-400/20',
    amber: 'text-amber-200 bg-amber-400/10 border-amber-400/20',
    red: 'text-red-200 bg-red-400/10 border-red-400/20',
    neutral: 'text-gray-300 bg-white/5 border-white/10',
  };
  return (
    <div className={`rounded-lg border p-4 ${tones[tone] || tones.neutral}`}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-semibold uppercase tracking-[0.16em]">{label}</p>
        <Icon className="h-5 w-5" />
      </div>
      <p className="mt-4 font-unbounded text-3xl text-white">{value}</p>
    </div>
  );
}

function CompactMetric({ label, value, icon: Icon, tone = 'neutral' }) {
  const toneClass = {
    blue: 'text-[#66a8ff]',
    green: 'text-emerald-300',
    amber: 'text-amber-300',
    red: 'text-red-300',
    neutral: 'text-gray-400',
  }[tone] || 'text-gray-400';
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-black/25 px-3 py-3">
      <div className="flex min-w-0 items-center gap-3">
        <Icon className={`h-4 w-4 ${toneClass}`} />
        <p className="truncate text-sm text-gray-300">{label}</p>
      </div>
      <p className="font-unbounded text-lg text-white">{value}</p>
    </div>
  );
}

function PostsPanel({ posts, status, setStatus, statusOptions, search, setSearch, actionId, onSearch, onReview }) {
  return (
    <section className="rounded-xl border border-white/10 bg-surface p-5">
      <SectionHeader icon={MessageSquare} title="All Social Posts" count={posts.length} />
      <form onSubmit={onSearch} className="mb-5 grid gap-3 lg:grid-cols-[180px_1fr_auto] lg:items-center">
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="min-h-10 rounded-md border border-white/10 bg-surface-elevated px-3 text-sm text-white">
          {statusOptions.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search post text, author, email, artist, sponsor, or post ID" className="bg-surface-elevated border-white/10 text-white" />
        <Button type="submit" disabled={actionId === 'posts-search'} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
          {actionId === 'posts-search' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
          Search
        </Button>
      </form>

      <div className="space-y-4">
        {posts.map((post) => (
          <article key={post.id} className="rounded-xl border border-white/10 bg-black/20 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate font-semibold text-white">{post.author?.name || post.author_name || 'Unknown account'}</p>
                  {post.author?.verified && <VerifiedBadge />}
                  <StatusChip label={post.review_status || 'unknown'} tone={post.review_status === 'approved' ? 'green' : post.review_status === 'pending_review' ? 'amber' : post.review_status === 'hidden' ? 'red' : 'neutral'} />
                  {post.visibility && <StatusChip label={post.visibility} tone={post.visibility === 'public' ? 'green' : post.visibility === 'hidden' ? 'red' : 'neutral'} />}
                </div>
                <p className="mt-1 truncate text-xs text-gray-500">Post ID: {post.id} • {post.author_email || post.author?.id || 'No author email'}</p>
              </div>
              <p className="text-xs text-gray-500">{post.created_at ? new Date(post.created_at).toLocaleString() : 'No date'}</p>
            </div>

            <SocialPostCard post={post} compact />

            <div className="mt-3 grid gap-3 rounded-lg border border-white/10 bg-black/30 p-3 text-xs text-gray-400 sm:grid-cols-3">
              <p>Type: <span className="capitalize text-gray-200">{post.post_type || 'update'}</span></p>
              <p>Artist: <span className="text-gray-200">{post.artist_name || post.artist?.name || 'None'}</span></p>
              <p>Moderation: <span className="capitalize text-gray-200">{(post.moderation_status || 'unknown').replace(/_/g, ' ')}</span></p>
              {post.review_note && <p className="sm:col-span-3">Review note: <span className="text-gray-200">{post.review_note}</span></p>}
              {post.sponsored_review_flag && <p className="text-amber-200 sm:col-span-3">Sponsored disclosure review flag is active.</p>}
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {post.review_status !== 'approved' && <ActionButton loading={actionId === `post-${post.id}-approved`} onClick={() => onReview(post, 'approved')} icon={CheckCircle2} label="Approve" />}
              {post.review_status !== 'rejected' && <ActionButton loading={actionId === `post-${post.id}-rejected`} onClick={() => onReview(post, 'rejected')} icon={XCircle} label="Reject" />}
              {post.review_status !== 'hidden' && <ActionButton loading={actionId === `post-${post.id}-hidden`} onClick={() => onReview(post, 'hidden')} icon={EyeOff} label="Hide" />}
            </div>
          </article>
        ))}
        {!posts.length && <EmptyLine text="No posts match this view." />}
      </div>
    </section>
  );
}

function StatusToolbar({ label, value, onChange, options, compact = false }) {
  return (
    <div className={`${compact ? 'mb-4' : ''} flex flex-col gap-2 rounded-lg border border-white/10 bg-black/20 p-3 sm:flex-row sm:items-center sm:justify-between`}>
      <p className="text-xs uppercase tracking-[0.18em] text-gray-500">{label}</p>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="min-h-10 rounded-md border border-white/10 bg-surface-elevated px-3 text-sm text-white">
        {options.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </div>
  );
}

function StatusChip({ label, tone = 'neutral' }) {
  const classes = {
    green: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200',
    red: 'border-red-400/30 bg-red-400/10 text-red-200',
    amber: 'border-amber-400/30 bg-amber-400/10 text-amber-200',
    neutral: 'border-white/10 bg-white/5 text-gray-300',
  };
  return <span className={`rounded-full border px-2 py-1 text-[11px] font-medium capitalize ${classes[tone] || classes.neutral}`}>{String(label || '').replace(/_/g, ' ')}</span>;
}

function MiniStat({ label, value }) {
  return (
    <div className="rounded-lg border border-white/10 bg-black/30 px-3 py-2">
      <p className="font-unbounded text-lg text-white">{value}</p>
      <p className="mt-1 text-[10px] uppercase tracking-[0.14em] text-gray-500">{label}</p>
    </div>
  );
}

function SectionHeader({ icon: Icon, title, count }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <Icon className="h-5 w-5 text-[#66a8ff]" />
        <h2 className="font-unbounded text-lg text-white">{title}</h2>
      </div>
      {typeof count === 'number' && <span className="text-xs text-gray-500">{count} total</span>}
    </div>
  );
}

function ActionButton({ loading, onClick, icon: Icon, label }) {
  return (
    <Button type="button" onClick={onClick} disabled={loading} variant="outline" className="border-white/10 text-white hover:bg-white/5">
      {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Icon className="mr-2 h-4 w-4" />}
      {label}
    </Button>
  );
}

function QueuePosts({ posts, actionId, onReview, published = false }) {
  return (
    <section className="rounded-xl border border-white/10 bg-surface p-5">
      <SectionHeader icon={MessageSquare} title={published ? 'Approved Posts' : 'Pending Posts'} count={posts.length} />
      <div className="space-y-4">
        {posts.map((post) => (
          <div key={post.id} className="space-y-3">
            <SocialPostCard post={post} compact />
            <div className="flex flex-wrap gap-2">
              {!published && <ActionButton loading={actionId === `post-${post.id}-approved`} onClick={() => onReview(post, 'approved')} icon={CheckCircle2} label="Approve" />}
              <ActionButton loading={actionId === `post-${post.id}-rejected`} onClick={() => onReview(post, 'rejected')} icon={XCircle} label="Reject" />
              <ActionButton loading={actionId === `post-${post.id}-hidden`} onClick={() => onReview(post, 'hidden')} icon={EyeOff} label="Hide" />
            </div>
          </div>
        ))}
        {!posts.length && <EmptyLine text="No posts in this view." />}
      </div>
    </section>
  );
}

function QueueComments({ comments, actionId, onReview, published = false }) {
  return (
    <section className="rounded-xl border border-white/10 bg-surface p-5">
      <SectionHeader icon={MessageSquare} title={published ? 'Approved Comments' : 'Pending Comments'} count={comments.length} />
      <div className="space-y-3">
        {comments.map((comment) => (
          <div key={comment.id} className="rounded-lg border border-white/10 bg-black/20 p-4">
            <p className="font-medium text-white">{comment.author?.name || comment.author_name}</p>
            <p className="mt-2 whitespace-pre-wrap text-sm text-gray-300">{comment.body}</p>
            <p className="mt-2 text-xs text-gray-500">Post: {comment.post_id}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {!published && <ActionButton loading={actionId === `comment-${comment.id}-approved`} onClick={() => onReview(comment, 'approved')} icon={CheckCircle2} label="Approve" />}
              <ActionButton loading={actionId === `comment-${comment.id}-rejected`} onClick={() => onReview(comment, 'rejected')} icon={XCircle} label="Reject" />
              <ActionButton loading={actionId === `comment-${comment.id}-hidden`} onClick={() => onReview(comment, 'hidden')} icon={EyeOff} label="Hide" />
            </div>
          </div>
        ))}
        {!comments.length && <EmptyLine text="No comments in this view." />}
      </div>
    </section>
  );
}

function PolicyCard({ title, body }) {
  return (
    <div className="rounded-lg border border-white/10 bg-black/20 p-4">
      <p className="font-medium text-white">{title}</p>
      <p className="mt-2 text-sm leading-6 text-gray-400">{body}</p>
    </div>
  );
}

function EmptyLine({ text }) {
  return <div className="rounded-lg border border-dashed border-white/10 p-6 text-center text-sm text-gray-500">{text}</div>;
}
