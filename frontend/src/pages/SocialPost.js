import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import SocialPostCard from '../components/SocialPostCard';
import VerifiedBadge from '../components/VerifiedBadge';
import { socialAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '../components/ui/button';
import { Textarea } from '../components/ui/textarea';
import { ArrowLeft, Home, Loader2, Send, Sparkles } from 'lucide-react';

export default function SocialPost() {
  const { postId } = useParams();
  const { user } = useAuth();
  const [post, setPost] = useState(null);
  const [comment, setComment] = useState('');
  const [reportReasons, setReportReasons] = useState([]);
  const [reportDraft, setReportDraft] = useState({ target_type: 'post', target_id: '', reason: '', details: '' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [{ data }, reasonsRes] = await Promise.all([
        socialAPI.getPost(postId),
        socialAPI.getReportReasons().catch(() => ({ data: { items: [] } })),
      ]);
      setPost(data);
      setReportReasons(reasonsRes.data?.items || []);
      setError('');
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not load post.');
    } finally {
      setLoading(false);
    }
  }, [postId]);

  useEffect(() => {
    load();
  }, [load]);

  const submitComment = async (event) => {
    event.preventDefault();
    if (!comment.trim()) return;
    setSaving(true);
    setMessage('');
    setError('');
    try {
      await socialAPI.createComment(postId, { body: comment.trim() });
      setComment('');
      setMessage('Comment submitted to the moderation queue.');
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not submit comment.');
    } finally {
      setSaving(false);
    }
  };

  const likePost = async () => {
    if (!user) {
      setError('Log in to like posts.');
      return;
    }
    await socialAPI.likePost(postId);
    setPost((current) => current ? { ...current, like_count: (current.like_count || 0) + 1 } : current);
  };

  const openReport = (targetType, targetId) => {
    if (!user) {
      setError('Log in to report content.');
      return;
    }
    setReportDraft({ target_type: targetType, target_id: targetId, reason: reportReasons[0]?.id || 'other', details: '' });
  };

  const submitReport = async (event) => {
    event.preventDefault();
    setMessage('');
    setError('');
    try {
      await socialAPI.reportPost(postId, reportDraft);
      setReportDraft({ target_type: 'post', target_id: '', reason: '', details: '' });
      setMessage('Report sent to the moderation team.');
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not submit report.');
    }
  };

  return (
    <div className="min-h-screen bg-[#050505] text-white">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#050505]/95 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-4 sm:px-6 lg:px-8">
          <Link to="/social" className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0070f3]">
              <Sparkles className="h-5 w-5 text-white" />
            </div>
            <span className="font-unbounded text-lg text-white">TRB Social</span>
          </Link>
          <Link to="/dashboard">
            <Button type="button" variant="ghost" className="text-gray-300 hover:text-white">
              <Home className="mr-2 h-4 w-4" />
              <span className="hidden sm:inline">Dashboard</span>
            </Button>
          </Link>
        </div>
      </header>
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
        <Link to="/social" className="mb-6 inline-flex items-center text-sm text-[#66a8ff] hover:text-white">
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to Social
        </Link>

        {(message || error) && (
          <div className={`mb-6 rounded-xl border px-4 py-3 text-sm ${error ? 'border-red-500/30 bg-red-500/10 text-red-300' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'}`}>
            {error || message}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="h-8 w-8 animate-spin text-[#0070f3]" />
          </div>
        ) : post ? (
          <div className="space-y-6">
            <SocialPostCard post={post} onLike={likePost} onReport={(item) => openReport('post', item.id)} />

            <section className="rounded-xl border border-white/10 bg-surface p-5">
              <h2 className="font-unbounded text-lg text-white">Comments</h2>
              <p className="mt-1 text-sm text-gray-400">New comments appear after admin approval.</p>
              {user ? (
                <form onSubmit={submitComment} className="mt-4 space-y-3">
                  <Textarea value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Add a comment for review..." className="min-h-[100px] bg-surface-elevated border-white/10 text-white" />
                  <Button type="submit" disabled={saving} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                    {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                    Submit Comment
                  </Button>
                </form>
              ) : (
                <Link to="/login">
                  <Button className="mt-4 bg-[#0070f3] text-white hover:bg-[#328bf6]">Log in to comment</Button>
                </Link>
              )}

              <div className="mt-6 space-y-3">
                {(post.comments || []).map((item) => (
                  <div key={item.id} className="rounded-lg border border-white/10 bg-black/20 p-4">
                    <div className="mb-2 flex items-center gap-2">
                      <p className="font-medium text-white">{item.author?.name || item.author_name}</p>
                      {item.author?.verified && <VerifiedBadge />}
                    </div>
                    <p className="whitespace-pre-wrap text-sm text-gray-300">{item.body}</p>
                    {user && (
                      <Button type="button" variant="ghost" onClick={() => openReport('comment', item.id)} className="mt-2 px-0 text-xs text-gray-500 hover:text-white">
                        Report comment
                      </Button>
                    )}
                  </div>
                ))}
                {!post.comments?.length && <p className="text-sm text-gray-500">No approved comments yet.</p>}
              </div>
            </section>
          </div>
        ) : null}

        {reportDraft.target_id && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4">
            <form onSubmit={submitReport} className="w-full max-w-lg rounded-xl border border-white/10 bg-surface p-5 shadow-2xl">
              <h2 className="font-unbounded text-xl text-white">Report {reportDraft.target_type}</h2>
              <p className="mt-2 text-sm text-gray-400">Choose a reason so moderation can route this correctly. Copyright reports may also use the <Link to="/dmca-notice" className="text-[#66a8ff] hover:text-white">copyright notice form</Link>.</p>
              <select value={reportDraft.reason} onChange={(e) => setReportDraft((current) => ({ ...current, reason: e.target.value }))} className="mt-4 w-full rounded-md border border-white/10 bg-surface-elevated px-3 py-2 text-sm text-white">
                {reportReasons.map((reason) => <option key={reason.id} value={reason.id}>{reason.label}</option>)}
                {!reportReasons.length && <option value="other">Other policy concern</option>}
              </select>
              <Textarea value={reportDraft.details} onChange={(e) => setReportDraft((current) => ({ ...current, details: e.target.value }))} placeholder="Optional details for moderation" className="mt-3 min-h-[110px] bg-surface-elevated border-white/10 text-white" />
              <div className="mt-4 flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={() => setReportDraft({ target_type: 'post', target_id: '', reason: '', details: '' })} className="text-gray-300 hover:text-white">Cancel</Button>
                <Button type="submit" className="bg-[#0070f3] text-white hover:bg-[#328bf6]">Submit Report</Button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
