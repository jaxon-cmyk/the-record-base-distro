import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Layout } from '../components/Layout';
import SocialPostCard from '../components/SocialPostCard';
import VerifiedBadge from '../components/VerifiedBadge';
import { socialAPI, verificationAPI, releasesAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Textarea } from '../components/ui/textarea';
import { Checkbox } from '../components/ui/checkbox';
import {
  BadgeCheck, Loader2, Megaphone, Send, ShieldCheck, Sparkles,
} from 'lucide-react';

const emptyPost = {
  body: '',
  post_type: 'update',
  release_id: '',
  media_url: '',
  link_url: '',
  is_sponsored: false,
  sponsor_name: '',
};

export default function SocialFeed() {
  const { user } = useAuth();
  const [posts, setPosts] = useState([]);
  const [releases, setReleases] = useState([]);
  const [verification, setVerification] = useState(null);
  const [myStatus, setMyStatus] = useState(null);
  const [reportReasons, setReportReasons] = useState([]);
  const [reportDraft, setReportDraft] = useState({ post: null, reason: '', details: '' });
  const [appealDraft, setAppealDraft] = useState({ target_type: '', target_id: '', reason: '' });
  const [postForm, setPostForm] = useState(emptyPost);
  const [verificationForm, setVerificationForm] = useState({ display_name: '', evidence_url: '', evidence_summary: '' });
  const [loading, setLoading] = useState(true);
  const [submittingPost, setSubmittingPost] = useState(false);
  const [submittingVerification, setSubmittingVerification] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const feedPromise = socialAPI.getFeed();
      const releasePromise = user ? releasesAPI.getAll(undefined, true, 100).catch(() => ({ data: [] })) : Promise.resolve({ data: [] });
      const verificationPromise = user ? verificationAPI.getMine().catch(() => ({ data: null })) : Promise.resolve({ data: null });
      const statusPromise = user ? socialAPI.getMyStatus().catch(() => ({ data: null })) : Promise.resolve({ data: null });
      const reasonsPromise = socialAPI.getReportReasons().catch(() => ({ data: { items: [] } }));
      const [{ data: feedData }, { data: releaseData }, { data: verificationData }, { data: statusData }, { data: reasonsData }] = await Promise.all([feedPromise, releasePromise, verificationPromise, statusPromise, reasonsPromise]);
      setPosts(feedData?.items || []);
      setReleases(Array.isArray(releaseData) ? releaseData : []);
      setVerification(verificationData);
      setMyStatus(statusData);
      setReportReasons(reasonsData?.items || []);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not load the feed.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  const liveReleases = useMemo(
    () => releases.filter((release) => ['approved', 'distributed', 'live'].includes(String(release.status || '').toLowerCase())),
    [releases],
  );

  const updatePost = (field, value) => setPostForm((current) => ({ ...current, [field]: value }));
  const updateVerification = (field, value) => setVerificationForm((current) => ({ ...current, [field]: value }));
  const openReport = (post) => setReportDraft({ post, reason: reportReasons[0]?.id || 'other', details: '' });

  const submitPost = async (event) => {
    event.preventDefault();
    setMessage('');
    setError('');
    if (!postForm.body.trim()) {
      setError('Post text is required.');
      return;
    }
    setSubmittingPost(true);
    try {
      await socialAPI.createPost({
        ...postForm,
        release_id: postForm.release_id || undefined,
        media_url: postForm.media_url.trim() || undefined,
        link_url: postForm.link_url.trim() || undefined,
        sponsor_name: postForm.sponsor_name.trim() || undefined,
      });
      setPostForm(emptyPost);
      setMessage('Post submitted to the admin moderation queue.');
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not submit post.');
    } finally {
      setSubmittingPost(false);
    }
  };

  const submitVerification = async (event) => {
    event.preventDefault();
    setMessage('');
    setError('');
    setSubmittingVerification(true);
    try {
      await verificationAPI.apply({
        display_name: verificationForm.display_name.trim() || undefined,
        evidence_url: verificationForm.evidence_url.trim() || undefined,
        evidence_summary: verificationForm.evidence_summary.trim(),
      });
      setVerificationForm({ display_name: '', evidence_url: '', evidence_summary: '' });
      setMessage('Verification application submitted.');
      await load();
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not submit verification application.');
    } finally {
      setSubmittingVerification(false);
    }
  };

  const likePost = async (post) => {
    if (!user) {
      setError('Log in to like posts.');
      return;
    }
    try {
      await socialAPI.likePost(post.id);
      setPosts((current) => current.map((item) => item.id === post.id ? { ...item, like_count: (item.like_count || 0) + 1, viewer_liked: true } : item));
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not like post.');
    }
  };

  const reportPost = async (event) => {
    event.preventDefault();
    if (!user) {
      setError('Log in to report posts.');
      return;
    }
    if (!reportDraft.post || !reportDraft.reason) {
      setError('Choose a report reason.');
      return;
    }
    try {
      await socialAPI.reportPost(reportDraft.post.id, { reason: reportDraft.reason, details: reportDraft.details.trim() || undefined });
      setReportDraft({ post: null, reason: '', details: '' });
      setMessage('Report sent to the moderation team.');
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not report post.');
    }
  };

  const submitAppeal = async (event) => {
    event.preventDefault();
    setMessage('');
    setError('');
    try {
      await socialAPI.createAppeal(appealDraft);
      setAppealDraft({ target_type: '', target_id: '', reason: '' });
      setMessage('Appeal submitted for review.');
      await load();
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not submit appeal.');
    }
  };

  return (
    <Layout>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="mb-3 text-sm uppercase tracking-[0.24em] text-[#66a8ff]">TRB Feed</p>
            <h1 className="font-unbounded text-3xl text-white">Latest artist updates</h1>
            <p className="mt-2 text-gray-400">Approved posts from artists and labels across The Record Base.</p>
          </div>
          {!user && (
            <Link to="/login">
              <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">Log in to interact</Button>
            </Link>
          )}
        </div>

        {(message || error) && (
          <div className={`mb-6 rounded-xl border px-4 py-3 text-sm ${error ? 'border-red-500/30 bg-red-500/10 text-red-300' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'}`}>
            {error || message}
          </div>
        )}

        <div className="grid gap-6 xl:grid-cols-[0.72fr_1.28fr]">
          <aside className="space-y-6">
            {user && (
              <section className="rounded-xl border border-white/10 bg-surface p-5">
                <div className="mb-4 flex items-center gap-3">
                  <Megaphone className="h-5 w-5 text-[#66a8ff]" />
                  <h2 className="font-unbounded text-lg text-white">Create Post</h2>
                </div>
                <form onSubmit={submitPost} className="space-y-3">
                  <Textarea value={postForm.body} onChange={(e) => updatePost('body', e.target.value)} placeholder="Share your latest song, video, or update..." className="min-h-[140px] bg-surface-elevated border-white/10 text-white" />
                  <select value={postForm.release_id} onChange={(e) => updatePost('release_id', e.target.value)} className="w-full rounded-md border border-white/10 bg-surface-elevated px-3 py-2 text-sm text-white">
                    <option value="">Attach a recent release</option>
                    {liveReleases.map((release) => (
                      <option key={release.id} value={release.id}>{release.title}</option>
                    ))}
                  </select>
                  <Input value={postForm.media_url} onChange={(e) => updatePost('media_url', e.target.value)} placeholder="Image/video URL" className="bg-surface-elevated border-white/10 text-white" />
                  <Input value={postForm.link_url} onChange={(e) => updatePost('link_url', e.target.value)} placeholder="Extra link URL" className="bg-surface-elevated border-white/10 text-white" />
                  <label className="flex items-center gap-2 text-sm text-gray-300">
                    <Checkbox checked={postForm.is_sponsored} onCheckedChange={(checked) => updatePost('is_sponsored', Boolean(checked))} />
                    Paid or sponsored post
                  </label>
                  <p className="text-xs leading-5 text-gray-500">
                    If this post has a paid, gifted, affiliate, brand, or partner connection, mark it sponsored and disclose that connection in your post text. See the <Link to="/sponsored-content-policy" className="text-[#66a8ff] hover:text-white">Sponsored Content Policy</Link>.
                  </p>
                  {postForm.is_sponsored && (
                    <Input value={postForm.sponsor_name} onChange={(e) => updatePost('sponsor_name', e.target.value)} placeholder="Sponsor or brand name" className="bg-surface-elevated border-white/10 text-white" />
                  )}
                  <Button type="submit" disabled={submittingPost} className="w-full bg-[#0070f3] text-white hover:bg-[#328bf6]">
                    {submittingPost ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                    Submit For Review
                  </Button>
                </form>
              </section>
            )}

            {user && (
              <section className="rounded-xl border border-white/10 bg-surface p-5">
                <div className="mb-4 flex items-center gap-3">
                  <ShieldCheck className="h-5 w-5 text-[#66a8ff]" />
                  <h2 className="font-unbounded text-lg text-white">My Social Status</h2>
                </div>
                <div className="space-y-2 text-sm text-gray-300">
                  <p>Pending posts: {(myStatus?.posts || []).filter((item) => item.review_status === 'pending_review').length}</p>
                  <p>Rejected/hidden posts: {(myStatus?.posts || []).filter((item) => ['rejected', 'hidden'].includes(item.review_status)).length}</p>
                  <p>Pending comments: {(myStatus?.comments || []).filter((item) => item.review_status === 'pending_review').length}</p>
                  <p>Open appeals: {(myStatus?.appeals || []).filter((item) => ['pending', 'reviewing'].includes(item.status)).length}</p>
                </div>
                <form onSubmit={submitAppeal} className="mt-4 space-y-3">
                  <select value={`${appealDraft.target_type}:${appealDraft.target_id}`} onChange={(e) => {
                    const [targetType, targetId] = e.target.value.split(':');
                    setAppealDraft((current) => ({ ...current, target_type: targetType || '', target_id: targetId || '' }));
                  }} className="w-full rounded-md border border-white/10 bg-surface-elevated px-3 py-2 text-sm text-white">
                    <option value=":">Appeal a rejected or hidden item</option>
                    {(myStatus?.posts || []).filter((item) => ['rejected', 'hidden'].includes(item.review_status)).map((item) => (
                      <option key={`post-${item.id}`} value={`post:${item.id}`}>Post: {item.body?.slice(0, 48) || item.id}</option>
                    ))}
                    {(myStatus?.comments || []).filter((item) => ['rejected', 'hidden'].includes(item.review_status)).map((item) => (
                      <option key={`comment-${item.id}`} value={`comment:${item.id}`}>Comment: {item.body?.slice(0, 48) || item.id}</option>
                    ))}
                    {myStatus?.verification?.latest_application && ['rejected', 'revoked'].includes(myStatus.verification.latest_application.status) && (
                      <option value={`verification:${myStatus.verification.latest_application.id}`}>Verification decision</option>
                    )}
                  </select>
                  <Textarea value={appealDraft.reason} onChange={(e) => setAppealDraft((current) => ({ ...current, reason: e.target.value }))} placeholder="Explain why this decision should be reviewed." className="min-h-[90px] bg-surface-elevated border-white/10 text-white" />
                  <Button type="submit" disabled={!appealDraft.target_type || !appealDraft.reason.trim()} variant="outline" className="w-full border-white/10 text-white hover:bg-white/5">Submit Appeal</Button>
                </form>
              </section>
            )}

            {user && (
              <section className="rounded-xl border border-white/10 bg-surface p-5">
                <div className="mb-4 flex items-center gap-3">
                  <BadgeCheck className="h-5 w-5 text-[#66a8ff]" />
                  <h2 className="font-unbounded text-lg text-white">Blue Badge</h2>
                  {verification?.verified && <VerifiedBadge />}
                </div>
                <p className="mb-4 text-sm text-gray-400">
                  {verification?.eligible ? 'Submit evidence for admin review.' : 'Verification is available to paid plans unless an admin enables eligibility.'}
                </p>
                {verification?.latest_application && (
                  <div className="mb-4 rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-gray-300">
                    Latest application: <span className="capitalize text-white">{verification.latest_application.status}</span>
                  </div>
                )}
                <form onSubmit={submitVerification} className="space-y-3">
                  <Input disabled={!verification?.eligible} value={verificationForm.display_name} onChange={(e) => updateVerification('display_name', e.target.value)} placeholder="Display name" className="bg-surface-elevated border-white/10 text-white" />
                  <Input disabled={!verification?.eligible} value={verificationForm.evidence_url} onChange={(e) => updateVerification('evidence_url', e.target.value)} placeholder="Official website or profile URL" className="bg-surface-elevated border-white/10 text-white" />
                  <Textarea disabled={!verification?.eligible} value={verificationForm.evidence_summary} onChange={(e) => updateVerification('evidence_summary', e.target.value)} placeholder="Explain why this artist/account should be verified." className="min-h-[100px] bg-surface-elevated border-white/10 text-white" />
                  <Button type="submit" disabled={!verification?.eligible || submittingVerification} className="w-full bg-white text-black hover:bg-gray-200">
                    {submittingVerification ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ShieldCheck className="mr-2 h-4 w-4" />}
                    Apply
                  </Button>
                </form>
              </section>
            )}
          </aside>

          <main className="space-y-4">
            {loading ? (
              <div className="flex items-center justify-center py-24">
                <Loader2 className="h-8 w-8 animate-spin text-[#0070f3]" />
              </div>
            ) : posts.length ? (
              posts.map((post) => <SocialPostCard key={post.id} post={post} onLike={likePost} onReport={openReport} />)
            ) : (
              <div className="rounded-xl border border-dashed border-white/10 bg-surface p-8 text-center">
                <Sparkles className="mx-auto mb-3 h-8 w-8 text-[#66a8ff]" />
                <p className="font-semibold text-white">No approved posts yet</p>
                <p className="mt-2 text-sm text-gray-400">Posts will appear here after admin review.</p>
              </div>
            )}
          </main>
        </div>

        {reportDraft.post && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4">
            <form onSubmit={reportPost} className="w-full max-w-lg rounded-xl border border-white/10 bg-surface p-5 shadow-2xl">
              <h2 className="font-unbounded text-xl text-white">Report Post</h2>
              <p className="mt-2 text-sm text-gray-400">Choose the closest reason so moderation can route it correctly. Copyright reports may also use the <Link to="/dmca-notice" className="text-[#66a8ff] hover:text-white">copyright notice form</Link>.</p>
              <select value={reportDraft.reason} onChange={(e) => setReportDraft((current) => ({ ...current, reason: e.target.value }))} className="mt-4 w-full rounded-md border border-white/10 bg-surface-elevated px-3 py-2 text-sm text-white">
                {reportReasons.map((reason) => <option key={reason.id} value={reason.id}>{reason.label}</option>)}
                {!reportReasons.length && <option value="other">Other policy concern</option>}
              </select>
              <Textarea value={reportDraft.details} onChange={(e) => setReportDraft((current) => ({ ...current, details: e.target.value }))} placeholder="Optional details for the moderation team" className="mt-3 min-h-[110px] bg-surface-elevated border-white/10 text-white" />
              <div className="mt-4 flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={() => setReportDraft({ post: null, reason: '', details: '' })} className="text-gray-300 hover:text-white">Cancel</Button>
                <Button type="submit" className="bg-[#0070f3] text-white hover:bg-[#328bf6]">Submit Report</Button>
              </div>
            </form>
          </div>
        )}
      </div>
    </Layout>
  );
}
