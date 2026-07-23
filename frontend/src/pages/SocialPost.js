import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import SocialPostCard from '../components/SocialPostCard';
import VerifiedBadge from '../components/VerifiedBadge';
import { AffiliationBadges } from '../components/AffiliationBadge';
import { SOCIAL_PRODUCT_NAME } from '../components/SocialBrand';
import { SocialRouteShell } from './SocialFeed';
import { socialAPI, verificationAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '../components/ui/button';
import { Textarea } from '../components/ui/textarea';
import { ArrowLeft, Loader2, MessageCircle, Send, ShieldCheck, X } from 'lucide-react';

const PUBLISHED_STATUSES = new Set(['approved', 'published', 'live']);
const REMOVED_STATUSES = new Set(['rejected', 'hidden', 'removed', 'auto_removed', 'deleted']);

function apiError(err, fallback) {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) return detail.map((item) => item?.msg || '').filter(Boolean).join(' ') || fallback;
  return fallback;
}

function isPublished(item) {
  return PUBLISHED_STATUSES.has(String(item?.review_status || '').toLowerCase()) && item?.visibility === 'public';
}

function isRemoved(item) {
  if (isPublished(item)) return false;
  return REMOVED_STATUSES.has(String(item?.review_status || '').toLowerCase()) || item?.moderation_status === 'actioned';
}

function submissionMessage(item, noun) {
  if (isRemoved(item)) return `${noun} automatically removed because it matched a blocked keyword. You can appeal from your Social profile.`;
  if (isPublished(item)) return `${noun} published — it is live now.`;
  return `${noun} received. It should appear shortly.`;
}

function formatTimestamp(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function handleFor(author = {}) {
  if (author.handle) return `@${String(author.handle).replace(/^@/, '')}`;
  return '';
}

function normalizePostCharacterLimit(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(280, parsed) : 280;
}

function ReplyAvatar({ author }) {
  const name = author?.name || 'Record Base user';
  return (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-[38%] bg-gradient-to-br from-[#2f2f2f] to-[#111111] text-sm font-bold ring-1 ring-[#d4d4d4]/25">
      {author?.profile_image_url ? <img src={author.profile_image_url} alt="" className="h-full w-full object-cover" /> : name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export default function SocialPost() {
  const { postId } = useParams();
  const location = useLocation();
  const { user } = useAuth();
  const viewerId = String(user?.id || user?._id || 'guest');
  const [post, setPost] = useState(null);
  const [myProfile, setMyProfile] = useState(null);
  const [comment, setComment] = useState('');
  const [quote, setQuote] = useState('');
  const [postCharacterLimit, setPostCharacterLimit] = useState(280);
  const [showQuote, setShowQuote] = useState(false);
  const [reportReasons, setReportReasons] = useState([]);
  const [reportDraft, setReportDraft] = useState({ target_type: 'post', target_id: '', reason: '', details: '' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [submittingReport, setSubmittingReport] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const actionLocks = useRef(new Set());
  const initialActionHandled = useRef(false);
  const loadRequestId = useRef(0);
  const viewerIdRef = useRef(viewerId);
  const postIdRef = useRef(postId);
  viewerIdRef.current = viewerId;
  postIdRef.current = postId;

  const isCurrentActionContext = (actionViewerId, actionPostId) => (
    viewerIdRef.current === actionViewerId && postIdRef.current === actionPostId
  );

  const runActionOnce = async (key, action) => {
    if (actionLocks.current.has(key)) return false;
    actionLocks.current.add(key);
    try {
      await action();
      return true;
    } finally {
      actionLocks.current.delete(key);
    }
  };

  const load = useCallback(async () => {
    const requestId = ++loadRequestId.current;
    initialActionHandled.current = false;
    actionLocks.current.clear();
    setLoading(true);
    setPost(null);
    setComment('');
    setQuote('');
    setShowQuote(false);
    setSaving(false);
    setSubmittingReport(false);
    setReportDraft({ target_type: 'post', target_id: '', reason: '', details: '' });
    try {
      const [postRes, reasonsRes, profileRes, verificationRes] = await Promise.all([
        socialAPI.getPost(postId),
        socialAPI.getReportReasons().catch(() => ({ data: { items: [] } })),
        user ? socialAPI.getMyProfile().catch(() => ({ data: null })) : Promise.resolve({ data: null }),
        user ? verificationAPI.getMine().catch(() => ({ data: null })) : Promise.resolve({ data: null }),
      ]);
      if (requestId !== loadRequestId.current) return;
      setPost(postRes.data);
      setReportReasons(reasonsRes.data?.items || []);
      setMyProfile(profileRes.data || null);
      setPostCharacterLimit(normalizePostCharacterLimit(verificationRes.data?.post_character_limit));
      setError('');
    } catch (err) {
      if (requestId !== loadRequestId.current) return;
      setPost(null);
      setError(apiError(err, 'Could not load post.'));
    } finally {
      if (requestId === loadRequestId.current) setLoading(false);
    }
  }, [postId, user]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!post || initialActionHandled.current || !location.state?.socialAction) return;
    initialActionHandled.current = true;
    if (!user) {
      setError('Log in to interact with posts.');
      return;
    }
    if (location.state.socialAction === 'quote') setShowQuote(true);
    if (location.state.socialAction === 'report') {
      setReportDraft({ target_type: 'post', target_id: post.id, reason: reportReasons[0]?.id || 'other', details: '' });
    }
  }, [location.state, post, reportReasons, user]);

  useEffect(() => {
    if (!showQuote && !reportDraft.target_id) return undefined;
    const closeOnEscape = (event) => {
      if (event.key !== 'Escape') return;
      setShowQuote(false);
      setReportDraft({ target_type: 'post', target_id: '', reason: '', details: '' });
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [reportDraft.target_id, showQuote]);

  const submitComment = async (event) => {
    event.preventDefault();
    if (!comment.trim()) return;
    const actionViewerId = viewerId;
    const actionPostId = postId;
    setSaving(true);
    setMessage('');
    setError('');
    try {
      const { data } = await socialAPI.createComment(postId, { body: comment.trim() });
      if (!isCurrentActionContext(actionViewerId, actionPostId)) return;
      setComment('');
      const createdComment = data?.comment;
      if (isPublished(createdComment)) {
        const author = {
          id: String(user?.id || user?._id || ''),
          name: myProfile?.display_name || user?.artist_name || user?.label_name || user?.name || 'Record Base user',
          handle: myProfile?.handle || user?.social_handle,
          profile_image_url: myProfile?.profile_image_url,
          verified: Boolean(myProfile?.verified || user?.verified),
          verification_type: myProfile?.verification_type || user?.verification_type,
        };
        setPost((current) => current ? {
          ...current,
          comments: [...(current.comments || []), { ...createdComment, author, viewer_is_author: true }],
          comment_count: Number(current.comment_count || 0) + 1,
        } : current);
      }
      setMessage(submissionMessage(createdComment, 'Reply'));
    } catch (err) {
      if (isCurrentActionContext(actionViewerId, actionPostId)) setError(apiError(err, 'Could not submit reply.'));
    } finally {
      if (isCurrentActionContext(actionViewerId, actionPostId)) setSaving(false);
    }
  };

  const likePost = async (item) => {
    if (!user) return setError('Log in to like posts.');
    const actionViewerId = viewerId;
    const actionPostId = postId;
    const liked = Boolean(item.viewer_liked);
    try {
      const changed = await runActionOnce(`${actionViewerId}:like:${item.id}`, async () => {
        if (liked) await socialAPI.unlikePost(item.id);
        else await socialAPI.likePost(item.id);
      });
      if (!changed || !isCurrentActionContext(actionViewerId, actionPostId)) return;
      setPost((current) => current?.id === item.id ? { ...current, viewer_liked: !liked, like_count: Math.max(0, Number(current.like_count || 0) + (liked ? -1 : 1)) } : current);
    } catch (err) {
      if (isCurrentActionContext(actionViewerId, actionPostId)) setError(apiError(err, 'Could not update this like.'));
    }
  };

  const bookmarkPost = async (item) => {
    if (!user) return setError('Log in to bookmark posts.');
    const actionViewerId = viewerId;
    const actionPostId = postId;
    const bookmarked = Boolean(item.viewer_bookmarked);
    try {
      const changed = await runActionOnce(`${actionViewerId}:bookmark:${item.id}`, async () => {
        if (bookmarked) await socialAPI.unbookmarkPost(item.id);
        else await socialAPI.bookmarkPost(item.id);
      });
      if (!changed || !isCurrentActionContext(actionViewerId, actionPostId)) return;
      setPost((current) => current?.id === item.id ? { ...current, viewer_bookmarked: !bookmarked } : current);
    } catch (err) {
      if (isCurrentActionContext(actionViewerId, actionPostId)) setError(apiError(err, 'Could not update this bookmark.'));
    }
  };

  const repostPost = async (item) => {
    if (!user) return setError('Log in to repost.');
    const actionViewerId = viewerId;
    const actionPostId = postId;
    const reposted = Boolean(item.viewer_reposted);
    try {
      const changed = await runActionOnce(`${actionViewerId}:repost:${item.id}`, async () => {
        if (reposted) await socialAPI.unrepostPost(item.id);
        else await socialAPI.repostPost(item.id);
      });
      if (!changed || !isCurrentActionContext(actionViewerId, actionPostId)) return;
      setPost((current) => current?.id === item.id ? { ...current, viewer_reposted: !reposted, repost_count: Math.max(0, Number(current.repost_count || 0) + (reposted ? -1 : 1)) } : current);
    } catch (err) {
      if (isCurrentActionContext(actionViewerId, actionPostId)) setError(apiError(err, 'Could not update this repost.'));
    }
  };

  const submitQuote = async (event) => {
    event.preventDefault();
    if (!quote.trim() || quote.trim().length > postCharacterLimit) return;
    const actionViewerId = viewerId;
    const actionPostId = postId;
    setSaving(true);
    try {
      const { data } = await socialAPI.createPost({ body: quote.trim(), post_type: 'quote', quote_post_id: postId });
      if (!isCurrentActionContext(actionViewerId, actionPostId)) return;
      setQuote('');
      setShowQuote(false);
      setMessage(submissionMessage(data?.post, 'Quote post'));
    } catch (err) {
      if (isCurrentActionContext(actionViewerId, actionPostId)) setError(apiError(err, 'Could not submit quote post.'));
    } finally {
      if (isCurrentActionContext(actionViewerId, actionPostId)) setSaving(false);
    }
  };

  const openReport = (targetType, targetId) => {
    if (!user) return setError('Log in to report content.');
    setReportDraft({ target_type: targetType, target_id: targetId, reason: reportReasons[0]?.id || 'other', details: '' });
  };

  const submitReport = async (event) => {
    event.preventDefault();
    if (submittingReport || !reportDraft.target_id) return;
    const actionViewerId = viewerId;
    const actionPostId = postId;
    setSubmittingReport(true);
    try {
      await socialAPI.reportPost(postId, reportDraft);
      if (!isCurrentActionContext(actionViewerId, actionPostId)) return;
      setReportDraft({ target_type: 'post', target_id: '', reason: '', details: '' });
      setMessage('Report sent to the moderation team.');
    } catch (err) {
      if (isCurrentActionContext(actionViewerId, actionPostId)) setError(apiError(err, 'Could not submit report.'));
    } finally {
      if (isCurrentActionContext(actionViewerId, actionPostId)) setSubmittingReport(false);
    }
  };

  const editPost = async (item) => {
    const body = window.prompt('Edit your post', item.body || '');
    if (body == null || !body.trim() || body.trim() === item.body) return;
    try { const { data } = await socialAPI.updatePost(item.id, { body: body.trim() }); setPost(data?.post || { ...item, body: body.trim() }); setMessage(data?.message || 'Post updated.'); } catch (err) { setError(apiError(err, 'Could not edit post.')); }
  };

  const deletePost = async (item) => {
    if (!window.confirm('Delete this post? This cannot be undone.')) return;
    try { await socialAPI.deletePost(item.id); window.location.assign('/social'); } catch (err) { setError(apiError(err, 'Could not delete post.')); }
  };

  const editReply = async (item) => {
    const body = window.prompt('Edit your reply', item.body || '');
    if (body == null || !body.trim() || body.trim() === item.body) return;
    try { const { data } = await socialAPI.updateComment(item.id, { body: body.trim() }); setPost((current) => ({ ...current, comments: current.comments.map((reply) => reply.id === item.id ? { ...reply, ...(data?.comment || {}), body: body.trim() } : reply) })); setMessage(data?.message || 'Reply updated.'); } catch (err) { setError(apiError(err, 'Could not edit reply.')); }
  };

  const deleteReply = async (item) => {
    if (!window.confirm('Delete this reply? This cannot be undone.')) return;
    try { await socialAPI.deleteComment(item.id); setPost((current) => ({ ...current, comments: current.comments.filter((reply) => reply.id !== item.id), comment_count: Math.max(0, Number(current.comment_count || 0) - 1) })); setMessage('Reply deleted.'); } catch (err) { setError(apiError(err, 'Could not delete reply.')); }
  };

  return (
    <SocialRouteShell user={user} activeKey="home">
        <header className="sticky top-0 z-30 flex h-[58px] items-center gap-4 border-b border-[#2a2a2a] bg-[#0a0a0a]/90 px-4 backdrop-blur-xl">
          <Link to="/social" className="-ml-2 rounded-xl p-2 transition-colors hover:bg-[#171717] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d4d4d4]" aria-label="Back to timeline"><ArrowLeft className="h-5 w-5" /></Link>
          <div><h1 className="font-unbounded text-lg font-bold">Conversation</h1><p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#8a8a8a]">On {SOCIAL_PRODUCT_NAME}</p></div>
        </header>

        {(message || error) ? <div role={error ? 'alert' : 'status'} aria-live={error ? 'assertive' : 'polite'} className={`border-b px-4 py-3 text-sm ${error ? 'border-red-500/20 bg-red-500/10 text-red-300' : 'border-[#d4d4d4]/20 bg-[#d4d4d4]/10 text-[#f0f0f0]'}`}>{error || message}</div> : null}

        {loading ? <div role="status" className="animate-pulse px-4 py-6"><div className="flex gap-3"><div className="h-11 w-11 rounded-full bg-white/10" /><div className="flex-1"><div className="h-3 w-40 rounded bg-white/10" /><div className="mt-4 h-3 w-full rounded bg-white/[0.07]" /><div className="mt-2 h-3 w-4/5 rounded bg-white/[0.07]" /><div className="mt-5 h-64 rounded-2xl bg-white/[0.06]" /></div></div><span className="sr-only">Loading post…</span></div> : post ? (
          <>
            <SocialPostCard detail post={post} onLike={likePost} onBookmark={bookmarkPost} onRepost={repostPost} onQuote={() => user ? setShowQuote(true) : setError('Log in to quote posts.')} onReport={(item) => openReport('post', item.id)} onEdit={editPost} onDelete={deletePost} />

            {user ? (
              <form onSubmit={submitComment} className="flex gap-3 border-b border-[#2a2a2a] bg-[#111111]/45 px-4 py-4 transition-colors focus-within:bg-[#171717]">
                <ReplyAvatar author={{ name: myProfile?.display_name || user.artist_name || user.label_name || user.name || 'Record Base user', profile_image_url: myProfile?.profile_image_url }} />
                <div className="min-w-0 flex-1">
                  {handleFor(post.author) ? <p className="pb-1 pt-0.5 text-sm text-[#8a8a8a]">Replying to <span className="text-[#d4d4d4]">{handleFor(post.author)}</span></p> : null}
                  <Textarea aria-label="Reply text" value={comment} onChange={(event) => setComment(event.target.value)} maxLength={280} placeholder="Add to the conversation" className="min-h-20 resize-none border-0 bg-transparent px-0 py-2 text-xl leading-7 text-white shadow-none placeholder:text-[#777777] focus-visible:ring-0" />
                  <div className="mb-2 flex items-center gap-2 text-xs text-[#8a8a8a]"><span className="inline-flex items-center gap-1.5" title="Replies matching blocked keywords are removed automatically."><ShieldCheck className="h-3.5 w-3.5" />Publishes instantly</span><Link to="/community-guidelines" className="underline-offset-2 hover:text-[#d4d4d4] hover:underline">Rules</Link></div>
                  <div className="flex items-center justify-between"><span aria-live="polite" className={`text-xs tabular-nums ${comment.length > 260 ? 'text-amber-300' : 'text-[#777777]'}`}>{280 - comment.length}</span><Button type="submit" disabled={saving || !comment.trim()} className="h-9 rounded-xl bg-gradient-to-r from-[#3a3a3a] to-[#525252] px-5 font-bold text-white hover:from-[#525252] hover:to-[#666666] disabled:opacity-50">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Reply'}</Button></div>
                </div>
              </form>
            ) : <div className="border-b border-[#2a2a2a] bg-gradient-to-r from-[#3a3a3a]/10 to-transparent p-5 text-center"><p className="mb-3 text-sm text-[#a3a3a3]">Join this conversation on {SOCIAL_PRODUCT_NAME}.</p><Link to="/login"><Button className="rounded-xl bg-gradient-to-r from-[#3a3a3a] to-[#525252] font-bold text-white hover:from-[#525252] hover:to-[#666666]">Log in to reply</Button></Link></div>}

            <section>
              {(post.comments || []).map((item) => (
                <article key={item.id} className="flex gap-3 border-b border-[#2a2a2a] px-4 py-3.5 transition-colors hover:bg-[#121212] focus-within:bg-[#121212]">
                  {item.author?.id ? <Link to={`/social/users/${item.author.id}`}><ReplyAvatar author={item.author} /></Link> : <ReplyAvatar author={item.author} />}
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-0.5 text-sm">{item.author?.id ? <Link to={`/social/users/${item.author.id}`} className="truncate font-bold hover:underline">{item.author?.name || item.author_name}</Link> : <span className="truncate font-bold">{item.author?.name || item.author_name}</span>}{item.author?.verified ? <VerifiedBadge type={item.author.verification_type} size="sm" /> : null}<AffiliationBadges affiliations={item.author?.affiliations} size="sm" />{handleFor(item.author) ? <span className="truncate text-gray-500">{handleFor(item.author)}</span> : null}{formatTimestamp(item.approved_at || item.created_at) ? <><span className="text-gray-600">·</span><time className="text-gray-500" dateTime={item.approved_at || item.created_at}>{formatTimestamp(item.approved_at || item.created_at)}</time></> : null}</div>
                    <p className="mt-1 whitespace-pre-wrap break-words text-[15px] leading-5 text-gray-100">{item.body}</p>
                    {user ? <div className="mt-2 flex gap-3 text-xs">{item.viewer_is_author ? <><button type="button" onClick={() => editReply(item)} className="text-gray-500 hover:text-white">Edit</button><button type="button" onClick={() => deleteReply(item)} className="text-red-400 hover:text-red-300">Delete</button></> : <button type="button" onClick={() => openReport('comment', item.id)} className="text-gray-600 hover:text-red-400">Report</button>}</div> : null}
                  </div>
                </article>
              ))}
              {!post.comments?.length ? <div className="px-8 py-16 text-center"><MessageCircle className="mx-auto h-10 w-10 text-gray-700" /><h2 className="mt-4 text-2xl font-extrabold">No replies yet</h2><p className="mt-2 text-sm text-gray-500">Start the conversation. Clean replies appear immediately.</p></div> : null}
            </section>
          </>
        ) : <div className="mx-auto max-w-sm px-8 py-24 text-center"><MessageCircle className="mx-auto h-10 w-10 text-gray-700" /><h2 className="mt-4 text-2xl font-extrabold">Post unavailable</h2><p className="mt-2 text-sm leading-6 text-gray-500">This post may have been removed or the link may no longer be valid.</p><Link to="/social"><Button className="mt-5 rounded-full bg-white px-5 font-bold text-black hover:bg-gray-200">Return to {SOCIAL_PRODUCT_NAME}</Button></Link></div>}
      {showQuote ? (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 p-0 backdrop-blur-sm sm:p-4 sm:pt-[10vh]" onMouseDown={(event) => event.target === event.currentTarget && setShowQuote(false)}>
          <form role="dialog" aria-modal="true" aria-labelledby="quote-post-title" aria-describedby="quote-post-description" onSubmit={submitQuote} className="min-h-[100dvh] w-full border-[#2a2a2a] bg-[#0a0a0a] p-4 shadow-[0_24px_80px_rgba(0,0,0,0.5)] sm:min-h-0 sm:max-w-xl sm:rounded-2xl sm:border">
            <div className="mb-3 flex items-center justify-between gap-3"><div className="flex items-center gap-2"><button type="button" aria-label="Close quote post dialog" onClick={() => setShowQuote(false)} className="rounded-full p-2 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d4d4d4]"><X className="h-5 w-5" /></button><h2 id="quote-post-title" className="font-bold">Quote post</h2></div><Button type="submit" disabled={saving || !quote.trim()} className="h-9 rounded-full bg-white px-5 font-bold text-black hover:bg-gray-200">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Post'}</Button></div>
            <p id="quote-post-description" className="mb-1 flex items-center gap-2 text-xs text-gray-500"><span className="inline-flex items-center gap-1.5" title="Posts matching blocked keywords are removed automatically."><ShieldCheck className="h-3.5 w-3.5" />Publishes instantly</span><Link to="/community-guidelines" className="underline-offset-2 hover:text-[#d4d4d4] hover:underline">Rules</Link></p>
            <Textarea autoFocus aria-label="Quote post text" value={quote} onChange={(event) => setQuote(event.target.value)} maxLength={postCharacterLimit} placeholder="Add a comment" className="min-h-28 resize-none border-0 bg-transparent text-xl text-white shadow-none focus-visible:ring-0" />
            <div className={`mb-2 text-right text-xs tabular-nums ${postCharacterLimit - quote.length < 20 ? 'text-amber-300' : 'text-gray-600'}`}>{postCharacterLimit - quote.length}</div>
            <div className="rounded-2xl border border-[#2f3336] p-3"><div className="flex min-w-0 items-center gap-1 text-sm"><b className="truncate">{post?.author?.name}</b>{post?.author?.verified ? <VerifiedBadge type={post.author.verification_type} size="sm" /> : null}<AffiliationBadges affiliations={post?.author?.affiliations} size="sm" />{handleFor(post?.author) ? <span className="truncate text-gray-500">{handleFor(post?.author)}</span> : null}</div><p className="mt-1 line-clamp-4 whitespace-pre-wrap text-sm text-gray-300">{post?.body}</p></div>
          </form>
        </div>
      ) : null}

      {reportDraft.target_id ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={(event) => event.target === event.currentTarget && setReportDraft({ target_type: 'post', target_id: '', reason: '', details: '' })}>
          <form role="dialog" aria-modal="true" aria-labelledby="detail-report-title" aria-describedby="detail-report-description" onSubmit={submitReport} className="w-full max-w-lg rounded-t-2xl border border-[#2a2a2a] bg-[#0a0a0a] p-5 shadow-[0_24px_80px_rgba(0,0,0,0.5)] sm:rounded-2xl">
            <div className="flex items-center justify-between"><h2 id="detail-report-title" className="text-xl font-bold">Report {reportDraft.target_type}</h2><button type="button" aria-label="Close report dialog" onClick={() => setReportDraft({ target_type: 'post', target_id: '', reason: '', details: '' })} className="rounded-full p-2 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d4d4d4]"><X className="h-5 w-5" /></button></div>
            <p id="detail-report-description" className="mt-2 text-sm leading-5 text-gray-500">The social operations team will review this against the Community Guidelines. For a formal copyright claim, use the <Link to="/dmca-notice" className="text-[#d4d4d4] hover:underline">DMCA notice form</Link>.</p>
            <label className="mt-4 block text-sm font-semibold text-gray-300">Reason<select autoFocus value={reportDraft.reason} onChange={(event) => setReportDraft((current) => ({ ...current, reason: event.target.value }))} className="mt-1.5 w-full rounded-xl border border-[#2f3336] bg-black px-3 py-3 text-white">{reportReasons.map((reason) => <option key={reason.id} value={reason.id}>{reason.label}</option>)}{!reportReasons.length ? <option value="other">Other policy concern</option> : null}</select></label>
            <label className="mt-3 block text-sm font-semibold text-gray-300">Additional details<Textarea value={reportDraft.details} onChange={(event) => setReportDraft((current) => ({ ...current, details: event.target.value }))} placeholder="Optional details" className="mt-1.5 min-h-28 border-[#2f3336] bg-transparent text-white" /></label>
            <Button type="submit" disabled={submittingReport} className="mt-4 w-full rounded-full bg-white font-bold text-black hover:bg-gray-200">{submittingReport ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}Submit report</Button>
          </form>
        </div>
      ) : null}
    </SocialRouteShell>
  );
}
