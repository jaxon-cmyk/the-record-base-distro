import { useCallback, useEffect, useState } from 'react';
import { Layout } from '../../components/Layout';
import SocialPostCard from '../../components/SocialPostCard';
import VerifiedBadge from '../../components/VerifiedBadge';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Textarea } from '../../components/ui/textarea';
import {
  BadgeCheck, CheckCircle2, EyeOff, FileText, Flag, Loader2, MessageSquare, RotateCcw, ShieldCheck, XCircle,
} from 'lucide-react';

const tabs = [
  { key: 'queue', label: 'Moderation Queue' },
  { key: 'published', label: 'Published' },
  { key: 'reports', label: 'Reports' },
  { key: 'appeals', label: 'Appeals' },
  { key: 'dmca', label: 'DMCA / Copyright' },
  { key: 'verification', label: 'Verification' },
  { key: 'settings', label: 'Policy Settings' },
];

export default function AdminSocial() {
  const [activeTab, setActiveTab] = useState('queue');
  const [queue, setQueue] = useState({ posts: [], comments: [] });
  const [published, setPublished] = useState({ posts: [], comments: [] });
  const [reports, setReports] = useState([]);
  const [appeals, setAppeals] = useState([]);
  const [dmcaNotices, setDmcaNotices] = useState([]);
  const [applications, setApplications] = useState([]);
  const [note, setNote] = useState('');
  const [userId, setUserId] = useState('');
  const [userReason, setUserReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [queueRes, publishedRes, reportsRes, appealsRes, dmcaRes, applicationsRes] = await Promise.all([
        adminAPI.getSocialModerationQueue('pending_review'),
        adminAPI.getSocialModerationQueue('approved'),
        adminAPI.getSocialReports('open'),
        adminAPI.getSocialAppeals('pending'),
        adminAPI.getSocialDmcaNotices('open'),
        adminAPI.getVerificationApplications('pending'),
      ]);
      setQueue(queueRes.data || { posts: [], comments: [] });
      setPublished(publishedRes.data || { posts: [], comments: [] });
      setReports(reportsRes.data?.items || []);
      setAppeals(appealsRes.data?.items || []);
      setDmcaNotices(dmcaRes.data?.items || []);
      setApplications(applicationsRes.data?.items || []);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not load social admin.');
    } finally {
      setLoading(false);
    }
  }, []);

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

  return (
    <Layout>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="mb-3 text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Admin Social</p>
            <h1 className="font-unbounded text-3xl text-white">Social Moderation</h1>
            <p className="mt-2 text-gray-400">Review posts, comments, reports, and blue badge applications.</p>
          </div>
          <Button onClick={load} variant="outline" className="border-white/10 text-white hover:bg-white/5">
            <RotateCcw className="mr-2 h-4 w-4" />
            Refresh
          </Button>
        </div>

        {(message || error) && (
          <div className={`mb-6 rounded-xl border px-4 py-3 text-sm ${error ? 'border-red-500/30 bg-red-500/10 text-red-300' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'}`}>
            {error || message}
          </div>
        )}

        <div className="mb-6 flex flex-wrap gap-2">
          {tabs.map((tab) => (
            <Button key={tab.key} type="button" onClick={() => setActiveTab(tab.key)} variant={activeTab === tab.key ? 'default' : 'outline'} className={activeTab === tab.key ? 'bg-[#0070f3] text-white hover:bg-[#328bf6]' : 'border-white/10 text-white hover:bg-white/5'}>
              {tab.label}
            </Button>
          ))}
        </div>

        <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Admin note for rejections, hiding, dismissals, appeals, copyright actions, and verification denials" className="mb-6 min-h-[74px] bg-surface border-white/10 text-white" />

        {loading ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="h-8 w-8 animate-spin text-[#0070f3]" />
          </div>
        ) : (
          <>
            {activeTab === 'queue' && (
              <div className="grid gap-6 xl:grid-cols-2">
                <QueuePosts posts={queue.posts || []} actionId={actionId} onReview={reviewPost} />
                <QueueComments comments={queue.comments || []} actionId={actionId} onReview={reviewComment} />
              </div>
            )}

            {activeTab === 'published' && (
              <div className="grid gap-6 xl:grid-cols-2">
                <QueuePosts posts={published.posts || []} actionId={actionId} onReview={reviewPost} published />
                <QueueComments comments={published.comments || []} actionId={actionId} onReview={reviewComment} published />
              </div>
            )}

            {activeTab === 'reports' && (
              <section className="rounded-xl border border-white/10 bg-surface p-5">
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
                <SectionHeader icon={RotateCcw} title="Pending Appeals" count={appeals.length} />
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
                <SectionHeader icon={FileText} title="Open Copyright Notices" count={dmcaNotices.length} />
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

            {activeTab === 'verification' && (
              <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
                <section className="rounded-xl border border-white/10 bg-surface p-5">
                  <SectionHeader icon={BadgeCheck} title="Pending Blue Badge Applications" count={applications.length} />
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
