import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Layout } from '../components/Layout';
import ReleaseTimelineTracker from '../components/ReleaseTimelineTracker';
import { releasesAPI } from '../lib/api';
import { getReleaseTimelineSummary } from '../lib/releaseTimeline';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Textarea } from '../components/ui/textarea';
import {
  ArrowRight, CheckCircle2, Copy, Download, Loader2, Mail, MessageSquare, Radio, Send, Sparkles, Users, Workflow, RefreshCcw,
} from 'lucide-react';

function downloadText(filename, text, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function formatCampaignKitMarkdown(release, campaignKit) {
  const title = release?.title || 'Untitled Release';
  const artists = release?.primary_artists?.join(', ') || 'Unknown artist';
  const lines = [
    `# ${title} Campaign Kit`,
    '',
    `**Artists:** ${artists}`,
  ];

  if (campaignKit?.headline) {
    lines.push('', `## Headline`, campaignKit.headline);
  }
  if (campaignKit?.fan_message) {
    lines.push('', `## Fan Message`, campaignKit.fan_message);
  }
  if (campaignKit?.instagram_caption) {
    lines.push('', `## Instagram Caption`, campaignKit.instagram_caption);
  }
  if (campaignKit?.tiktok_hook) {
    lines.push('', `## TikTok Hook`, campaignKit.tiktok_hook);
  }
  if (campaignKit?.fan_email_subject || campaignKit?.fan_email_body) {
    lines.push(
      '',
      `## Fan Email`,
      campaignKit.fan_email_subject ? `**Subject:** ${campaignKit.fan_email_subject}` : '',
      campaignKit.fan_email_body ? campaignKit.fan_email_body : '',
    );
  }
  if (Array.isArray(campaignKit?.release_day_checklist) && campaignKit.release_day_checklist.length > 0) {
    lines.push('', `## Release Day Checklist`, ...campaignKit.release_day_checklist.map((item) => `- ${item}`));
  }
  if (campaignKit?.smart_link_url || campaignKit?.pre_save_url) {
    lines.push(
      '',
      `## Links`,
      campaignKit.smart_link_url ? `- Smart Link: ${campaignKit.smart_link_url}` : '',
      campaignKit.pre_save_url ? `- Pre-Save: ${campaignKit.pre_save_url}` : '',
    );
  }

  return lines.filter(Boolean).join('\n');
}

export default function ReleaseCommandCenter() {
  const { releaseId } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState('');
  const [commentDraft, setCommentDraft] = useState('');
  const [approvalEmail, setApprovalEmail] = useState('');
  const [approvalType, setApprovalType] = useState('general');
  const [approvalNote, setApprovalNote] = useState('');
  const [savingComment, setSavingComment] = useState(false);
  const [savingApproval, setSavingApproval] = useState(false);
  const [approvalActionId, setApprovalActionId] = useState('');
  const [resendingSplitEmail, setResendingSplitEmail] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data: response } = await releasesAPI.getCommandCenter(releaseId);
      setData(response);
      setError('');
    } catch (err) {
      console.error('Failed to load command center:', err);
      setError(err.response?.data?.detail || 'Failed to load command center.');
    } finally {
      setLoading(false);
    }
  }, [releaseId]);

  useEffect(() => {
    load();
  }, [load]);

  const release = data?.release;
  const readiness = data?.readiness;
  const fanSummary = data?.fan_summary;
  const splitPreview = data?.split_preview;
  const campaignKit = data?.campaign_kit;
  const activity = data?.activity || [];
  const collaboration = data?.collaboration || {};
  const timelineSummary = release ? getReleaseTimelineSummary(release) : null;

  const readinessTone = useMemo(() => {
    const score = readiness?.score || 0;
    if (score >= 85) return 'text-emerald-300 border-emerald-500/30 bg-emerald-500/10';
    if (score >= 65) return 'text-amber-200 border-amber-500/30 bg-amber-500/10';
    return 'text-red-300 border-red-500/30 bg-red-500/10';
  }, [readiness?.score]);

  const copyValue = async (value) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(value);
      window.setTimeout(() => setCopied(''), 1800);
    } catch (err) {
      console.error('Failed to copy:', err);
    }
  };

  const exportCampaignKit = async () => {
    try {
      const { data: response } = await releasesAPI.getCampaignKit(releaseId);
      const markdown = formatCampaignKitMarkdown(release, response);
      downloadText(`${release?.title || 'release'}-campaign-kit.md`, markdown, 'text/markdown;charset=utf-8');
    } catch (err) {
      console.error('Failed to export campaign kit:', err);
    }
  };

  const handleCommentSubmit = async () => {
    if (!commentDraft.trim()) return;
    setSavingComment(true);
    setFeedback('');
    setError('');
    try {
      await releasesAPI.addComment(releaseId, { message: commentDraft });
      setCommentDraft('');
      setFeedback('Comment added.');
      await load();
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to add comment.');
    } finally {
      setSavingComment(false);
    }
  };

  const handleApprovalRequest = async () => {
    if (!approvalEmail.trim()) {
      setError('Approval email is required.');
      return;
    }
    setSavingApproval(true);
    setFeedback('');
    setError('');
    try {
      await releasesAPI.requestApproval(releaseId, {
        assignee_email: approvalEmail.trim(),
        request_type: approvalType,
        note: approvalNote.trim() || null,
      });
      setApprovalEmail('');
      setApprovalNote('');
      setApprovalType('general');
      setFeedback('Approval request sent.');
      await load();
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to request approval.');
    } finally {
      setSavingApproval(false);
    }
  };

  const handleApprovalDecision = async (approvalId, status) => {
    setApprovalActionId(approvalId);
    setFeedback('');
    setError('');
    try {
      await releasesAPI.updateApproval(releaseId, approvalId, { status });
      setFeedback(status === 'approved' ? 'Approval marked approved.' : 'Change submitted.');
      await load();
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to update approval.');
    } finally {
      setApprovalActionId('');
    }
  };

  const handleResendSplitInvite = async (splitEmail) => {
    setResendingSplitEmail(splitEmail);
    setFeedback('');
    setError('');
    try {
      await releasesAPI.resendCollaboratorSplit(releaseId, splitEmail);
      setFeedback(`Split invite resent to ${splitEmail}.`);
      await load();
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to resend collaborator split invite.');
    } finally {
      setResendingSplitEmail('');
    }
  };

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {loading ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
          </div>
        ) : !release ? (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-6 text-red-300">
            {error || 'This release command center could not be loaded.'}
          </div>
        ) : (
          <>
            <div className="flex flex-col xl:flex-row xl:items-start xl:justify-between gap-5 mb-8">
              <div>
                <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff] mb-3">Release Command Center</p>
                <h1 className="font-unbounded text-2xl sm:text-4xl text-white">{release.title}</h1>
                <p className="text-gray-400 mt-2">{release.primary_artists?.join(', ')} • {timelineSummary?.label || release.status?.replace(/_/g, ' ')}</p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Link to="/music">
                  <Button variant="outline" className="border-white/10 text-white hover:bg-white/5">Back To Music</Button>
                </Link>
                <Button onClick={exportCampaignKit} className="bg-[#0070f3] hover:bg-[#328bf6] text-white">
                  <Download className="w-4 h-4 mr-2" />
                  Export Campaign Kit (.md)
                </Button>
              </div>
            </div>

            {(feedback || error) && (
              <div className={`mb-6 rounded-xl border px-4 py-3 text-sm ${error ? 'border-red-500/30 bg-red-500/10 text-red-300' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'}`}>
                {error || feedback}
              </div>
            )}

            <section className="mb-6 rounded-2xl border border-white/10 bg-surface p-6">
              <ReleaseTimelineTracker release={release} />
            </section>

            <div className="grid lg:grid-cols-[0.92fr_1.08fr] gap-6 mb-6">
              <section className="rounded-2xl border border-white/10 bg-surface p-6">
                <div className="flex items-center justify-between gap-4 mb-5">
                  <div>
                    <h2 className="font-unbounded text-lg text-white">Release Readiness</h2>
                    <p className="text-sm text-gray-400">A fast view of what is ready and what still needs attention.</p>
                  </div>
                  <div className={`rounded-full border px-4 py-2 text-sm font-semibold ${readinessTone}`}>
                    {readiness?.score || 0}% Ready
                  </div>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  {(readiness?.checks || []).map((check) => (
                    <div key={check.key || check.label} className={`rounded-lg border px-4 py-3 text-sm ${check.pass ? 'border-emerald-500/20 bg-emerald-500/5 text-emerald-200' : 'border-white/10 bg-surface-elevated text-gray-300'}`}>
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className={`w-4 h-4 ${check.pass ? 'text-emerald-300' : 'text-gray-500'}`} />
                        {check.label}
                      </div>
                    </div>
                  ))}
                </div>
                {!!readiness?.blockers?.length && (
                  <div className="mt-5 rounded-xl border border-amber-500/20 bg-amber-500/5 p-4">
                    <p className="text-sm font-medium text-amber-200 mb-2">Priority blockers</p>
                    <div className="space-y-2 text-sm text-amber-100">
                      {readiness.blockers.slice(0, 4).map((item) => <p key={item}>{item}</p>)}
                    </div>
                  </div>
                )}
              </section>

              <section className="rounded-2xl border border-white/10 bg-surface p-6">
                <div className="flex items-center gap-3 mb-5">
                  <div className="w-10 h-10 rounded-lg bg-[#0070f3]/15 flex items-center justify-center">
                    <Workflow className="w-5 h-5 text-[#66a8ff]" />
                  </div>
                  <div>
                    <h2 className="font-unbounded text-lg text-white">Launch Snapshot</h2>
                    <p className="text-sm text-gray-400">Share links, fan capture, and campaign assets in one place.</p>
                  </div>
                </div>
                {release.provider_edit_original_status && <p className="mb-5 rounded-lg border border-sky-400/25 bg-sky-500/5 p-3 text-sm text-sky-100">{release.provider_edit_status === 'completed' ? 'The team confirmed your release update is complete.' : release.provider_edit_status === 'submitted' ? 'Your update was submitted to the provider and is awaiting confirmed completion.' : 'Your changes are being reviewed before the team submits an update to your existing release.'} Your existing release and track identifiers are retained.</p>}
                <div className="grid sm:grid-cols-3 gap-3 mb-5">
                  {[
                    { label: 'Fan Signups', value: fanSummary?.total_signups || 0, icon: Users },
                    { label: 'Spotify Connected', value: fanSummary?.spotify_connected || 0, icon: Radio },
                    { label: 'Release-Day Sent', value: fanSummary?.notified_live || 0, icon: Mail },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <div key={item.label} className="rounded-xl border border-white/10 bg-surface-elevated p-4">
                        <Icon className="w-4 h-4 text-[#66a8ff] mb-3" />
                        <p className="text-xs text-gray-500 mb-1">{item.label}</p>
                        <p className="font-unbounded text-2xl text-white">{item.value}</p>
                      </div>
                    );
                  })}
                </div>
                <div className="space-y-3">
                  {[
                    ['Smart Link', release.smart_link_url],
                    ['Pre-Save', release.external_pre_save_url ? release.pre_save_url : null],
                  ].filter(([, value]) => value).map(([label, value]) => (
                    <div key={label} className="rounded-lg border border-white/10 bg-surface-elevated px-4 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs text-gray-500 mb-1">{label}</p>
                        <p className="text-sm text-white truncate">{value}</p>
                      </div>
                      <Button type="button" variant="ghost" className="text-white hover:bg-white/5" onClick={() => copyValue(value)}>
                        <Copy className="w-4 h-4 mr-2" />
                        {copied === value ? 'Copied' : 'Copy'}
                      </Button>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            <div className="grid lg:grid-cols-[1.02fr_0.98fr] gap-6 mb-6">
              <section className="rounded-2xl border border-white/10 bg-surface p-6">
                <div className="flex items-center gap-3 mb-5">
                  <div className="w-10 h-10 rounded-lg bg-white/10 flex items-center justify-center">
                    <Sparkles className="w-5 h-5 text-white" />
                  </div>
                  <div>
                    <h2 className="font-unbounded text-lg text-white">Campaign Kit</h2>
                    <p className="text-sm text-gray-400">Promo copy you can hand to the team today.</p>
                  </div>
                </div>
                <div className="space-y-4">
                  {[
                    ['Headline', campaignKit?.headline],
                    ['Fan Message', campaignKit?.fan_message],
                    ['Instagram Caption', campaignKit?.instagram_caption],
                    ['TikTok Hook', campaignKit?.tiktok_hook],
                    ['Fan Email Subject', campaignKit?.fan_email_subject],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                      <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">{label}</p>
                      <p className="text-sm text-gray-200">{value}</p>
                    </div>
                  ))}
                </div>
              </section>

              <section className="rounded-2xl border border-white/10 bg-surface p-6">
                <div className="flex items-center gap-3 mb-5">
                  <div className="w-10 h-10 rounded-lg bg-emerald-500/15 flex items-center justify-center">
                    <ArrowRight className="w-5 h-5 text-emerald-300" />
                  </div>
                  <div>
                    <h2 className="font-unbounded text-lg text-white">Split Preview</h2>
                    <p className="text-sm text-gray-400">A quick check before revenue starts flowing.</p>
                  </div>
                </div>
                <div className="space-y-3">
                  <div className="rounded-lg border border-[#0070f3]/20 bg-[#0070f3]/5 px-4 py-4 flex items-center justify-between">
                    <p className="text-white font-medium">{splitPreview?.owner?.label || 'Owner'}</p>
                    <p className="font-unbounded text-[#66a8ff]">{splitPreview?.owner?.share_percent ?? 0}%</p>
                  </div>
                  {(splitPreview?.collaborators || []).length === 0 ? (
                    <div className="rounded-lg border border-dashed border-white/10 bg-surface-elevated p-4 text-sm text-gray-400">
                      No collaborator splits have been added yet.
                    </div>
                  ) : (
                    (splitPreview?.collaborators || []).map((split) => (
                      <div key={split.email} className="rounded-lg border border-white/10 bg-surface-elevated px-4 py-3">
                        <div className="flex items-center justify-between gap-4">
                          <div>
                            <p className="text-sm text-white">{split.email}</p>
                            <p className="text-xs text-gray-500 mt-1">{split.share_percent}% share</p>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className={`px-3 py-1 rounded-full text-xs border capitalize ${
                              split.status === 'accepted'
                                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                                : split.status === 'rejected'
                                ? 'border-red-500/30 bg-red-500/10 text-red-300'
                                : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                            }`}>
                              {split.status || 'pending'}
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => handleResendSplitInvite(split.email)}
                              disabled={resendingSplitEmail === split.email}
                              className="text-[#66a8ff] hover:text-white hover:bg-white/5"
                            >
                              {resendingSplitEmail === split.email ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <RefreshCcw className="w-4 h-4 mr-2" />}
                              Resend
                            </Button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>

            <div className="grid xl:grid-cols-[0.92fr_1.08fr] gap-6 mb-6">
              <section className="rounded-2xl border border-white/10 bg-surface p-6">
                <div className="flex items-center gap-3 mb-5">
                  <MessageSquare className="w-5 h-5 text-[#66a8ff]" />
                  <div>
                    <h2 className="font-unbounded text-lg text-white">Comments And Mentions</h2>
                    <p className="text-sm text-gray-400">Use `@teammate@email.com` to send a mention email.</p>
                  </div>
                </div>
                <div className="space-y-3 mb-4 max-h-[420px] overflow-y-auto pr-1">
                  {(collaboration.comments || []).length === 0 ? (
                    <div className="rounded-lg border border-dashed border-white/10 bg-surface-elevated p-5 text-sm text-gray-400">
                      Comments, asks, and mention threads will appear here.
                    </div>
                  ) : (
                    collaboration.comments.map((comment) => (
                      <div key={comment.id} className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                        <div className="flex items-center justify-between gap-3 mb-2">
                          <p className="text-sm font-medium text-white">{comment.author_name || 'Team member'}</p>
                          <p className="text-xs text-gray-500">{comment.created_at ? new Date(comment.created_at).toLocaleString() : ''}</p>
                        </div>
                        <p className="text-sm text-gray-300 whitespace-pre-wrap">{comment.message}</p>
                        {!!comment.mentions?.length && (
                          <div className="mt-3 flex flex-wrap gap-2">
                            {comment.mentions.map((mention) => (
                              <span key={mention} className="rounded-full border border-[#0070f3]/20 bg-[#0070f3]/10 px-2 py-1 text-[11px] text-[#9fc8ff]">
                                @{mention}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
                <div className="space-y-3">
                  <Textarea value={commentDraft} onChange={(e) => setCommentDraft(e.target.value)} placeholder="Leave a comment, ask for changes, or mention a teammate..." className="min-h-[120px] bg-surface-elevated border-white/10 text-white resize-none" />
                  <Button onClick={handleCommentSubmit} disabled={savingComment || !commentDraft.trim()} className="bg-[#0070f3] hover:bg-[#328bf6] text-white">
                    {savingComment ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Send className="w-4 h-4 mr-2" />}
                    Add Comment
                  </Button>
                </div>
              </section>

              <section className="rounded-2xl border border-white/10 bg-surface p-6">
                <div className="flex items-center gap-3 mb-5">
                  <Users className="w-5 h-5 text-[#66a8ff]" />
                  <div>
                    <h2 className="font-unbounded text-lg text-white">Approvals And Waiting On</h2>
                    <p className="text-sm text-gray-400">Request targeted sign-off and track blockers in one view.</p>
                  </div>
                </div>

                <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 mb-5">
                  <p className="text-xs uppercase tracking-[0.18em] text-amber-200 mb-2">Waiting On</p>
                  {(collaboration.waiting_on || []).length === 0 ? (
                    <p className="text-sm text-gray-300">Nothing blocked right now.</p>
                  ) : (
                    <div className="space-y-3">
                      {collaboration.waiting_on.map((item) => (
                        <div key={item.approval_id} className="rounded-lg border border-white/10 bg-black/20 px-4 py-3">
                          <p className="text-sm text-white">{item.assignee_name || item.assignee_email}</p>
                          <p className="text-xs text-gray-400 mt-1">{item.request_type?.replace(/_/g, ' ')} review</p>
                          {item.note && <p className="text-sm text-gray-300 mt-2">{item.note}</p>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-3 mb-5">
                  <Input value={approvalEmail} onChange={(e) => setApprovalEmail(e.target.value)} placeholder="teammate@email.com" className="bg-surface-elevated border-white/10 text-white" />
                  <div className="grid grid-cols-2 gap-3">
                    <select value={approvalType} onChange={(e) => setApprovalType(e.target.value)} className="h-10 rounded-md border border-white/10 bg-surface-elevated px-3 text-sm text-white">
                      <option value="general">General</option>
                      <option value="metadata">Metadata</option>
                      <option value="artwork">Artwork</option>
                      <option value="audio">Audio</option>
                      <option value="legal">Legal</option>
                    </select>
                    <Button onClick={handleApprovalRequest} disabled={savingApproval} className="bg-[#0070f3] hover:bg-[#328bf6] text-white">
                      {savingApproval ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Mail className="w-4 h-4 mr-2" />}
                      Request Approval
                    </Button>
                  </div>
                  <Textarea value={approvalNote} onChange={(e) => setApprovalNote(e.target.value)} placeholder="Optional note for the reviewer" className="min-h-[88px] bg-surface-elevated border-white/10 text-white resize-none" />
                </div>

                <div className="space-y-3">
                  {(collaboration.approvals || []).length === 0 ? (
                    <div className="rounded-lg border border-dashed border-white/10 bg-surface-elevated p-5 text-sm text-gray-400">
                      Requested approvals will appear here.
                    </div>
                  ) : (
                    collaboration.approvals.map((approval) => (
                      <div key={approval.id} className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="text-sm text-white">{approval.assignee_name || approval.assignee_email}</p>
                            <p className="text-xs text-gray-500 mt-1">{approval.request_type?.replace(/_/g, ' ')} review</p>
                          </div>
                          <span className={`rounded-full px-3 py-1 text-xs ${approval.status === 'approved' ? 'bg-emerald-500/15 text-emerald-300' : approval.status === 'changes_requested' ? 'bg-red-500/15 text-red-300' : 'bg-amber-500/15 text-amber-200'}`}>
                            {approval.status?.replace(/_/g, ' ')}
                          </span>
                        </div>
                        {approval.note && <p className="text-sm text-gray-300 mt-3">{approval.note}</p>}
                        {approval.decision_message && <p className="text-sm text-[#9fc8ff] mt-3">{approval.decision_message}</p>}
                        {approval.status === 'pending' && (
                          <div className="flex flex-wrap gap-3 mt-4">
                            <Button variant="outline" onClick={() => handleApprovalDecision(approval.id, 'changes_requested')} disabled={approvalActionId === approval.id} className="border-white/10 text-white hover:bg-white/5">
                              {approvalActionId === approval.id ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                              Submit Change
                            </Button>
                            <Button onClick={() => handleApprovalDecision(approval.id, 'approved')} disabled={approvalActionId === approval.id} className="bg-emerald-600 hover:bg-emerald-500 text-white">
                              {approvalActionId === approval.id ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                              Approve
                            </Button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>

            <section className="rounded-2xl border border-white/10 bg-surface p-6">
              <h2 className="font-unbounded text-lg text-white mb-5">Team Activity Timeline</h2>
              {activity.length === 0 ? (
                <div className="rounded-lg border border-dashed border-white/10 bg-surface-elevated p-5 text-sm text-gray-400">
                  Timeline events will appear here as the team edits, submits, and launches this release.
                </div>
              ) : (
                <div className="space-y-3">
                  {activity.map((item) => (
                    <div key={item.id} className="rounded-lg border border-white/10 bg-surface-elevated px-4 py-4">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <p className="text-white">{item.message}</p>
                        <p className="text-xs text-gray-500">{item.created_at ? new Date(item.created_at).toLocaleString() : ''}</p>
                      </div>
                      <p className="text-sm text-gray-400 mt-1">{item.actor_name || 'System'}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </Layout>
  );
}
