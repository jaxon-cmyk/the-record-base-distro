import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, Flag, Heart, MessageCircle, MoreHorizontal, Music2, Send, ShieldCheck, Smile } from 'lucide-react';
import { Button } from './ui/button';
import VerifiedBadge from './VerifiedBadge';

function isVideoUrl(url = '') {
  return /\.(mp4|mov|m4v|webm)(\?|#|$)/i.test(String(url));
}

export default function SocialPostCard({ post, onLike, onReport, compact = false }) {
  const [saved, setSaved] = useState(false);
  const [shared, setShared] = useState(false);
  const author = post?.author || {};
  const release = post?.release || null;
  const artist = post?.artist || null;
  const isSponsored = Boolean(post?.is_sponsored);

  const authorName = author.name || post?.artist_name || 'Record Base Artist';
  const initials = authorName.slice(0, 1).toUpperCase();
  const timestamp = post?.approved_at || post?.created_at ? new Date(post.approved_at || post.created_at).toLocaleString() : 'Pending';

  return (
    <article className="overflow-hidden rounded-lg border border-white/10 bg-[#101010]">
      <div className="flex min-h-16 items-center justify-between gap-3 px-4">
        <Link to={`/social/posts/${post.id}`} className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#fb7185] via-[#f59e0b] to-[#0070f3] p-[2px]">
            <div className="flex h-full w-full items-center justify-center rounded-full bg-[#111] text-sm font-bold text-white">
              {author.profile_image_url ? <img src={author.profile_image_url} alt="" className="h-full w-full rounded-full object-cover" /> : initials}
            </div>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <p className="truncate text-sm font-semibold text-white">{authorName}</p>
              {author.verified && <VerifiedBadge />}
            </div>
            <p className="truncate text-xs text-gray-500">{artist?.name || timestamp}</p>
          </div>
        </Link>
        <div className="flex items-center gap-1">
          {isSponsored && (
            <span className="hidden items-center gap-1 rounded-full border border-[#f59e0b]/30 bg-[#f59e0b]/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#fcd34d] sm:inline-flex">
              <ShieldCheck className="h-3 w-3" />
              {post?.sponsor_name || 'Sponsored'}
            </span>
          )}
          {post?.sponsored_review_flag && (
            <span className="hidden rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-amber-200 sm:inline-flex">
              Disclosure
            </span>
          )}
          <Button type="button" variant="ghost" className="h-9 w-9 p-0 text-gray-300 hover:text-white" aria-label="Post options">
            <MoreHorizontal className="h-5 w-5" />
          </Button>
        </div>
      </div>

      {post?.media_url && (
        <div className="block bg-black">
          {isVideoUrl(post.media_url) ? (
            <video src={post.media_url} className="max-h-[680px] w-full object-cover" controls playsInline preload="metadata" />
          ) : (
            <Link to={`/social/posts/${post.id}`} className="block">
              <img src={post.media_url} alt="" className="max-h-[680px] w-full object-cover" />
            </Link>
          )}
        </div>
      )}

      {release && (
        <div className="mx-4 mt-4 grid gap-4 rounded-lg border border-white/10 bg-black/20 p-4 sm:grid-cols-[72px_1fr] sm:items-center">
          {release.artwork_url ? (
            <img src={release.artwork_url} alt={release.title} className="h-16 w-16 aspect-square rounded-lg object-cover" />
          ) : (
            <div className="flex h-16 w-16 aspect-square items-center justify-center rounded-lg bg-white/5">
              <Music2 className="h-6 w-6 text-gray-500" />
            </div>
          )}
          <div>
            <p className="font-medium text-white">{release.title}</p>
            <p className="mt-1 text-sm text-gray-400">{(release.primary_artists || []).join(', ')}</p>
            {release.smart_link_url && (
              <a href={release.smart_link_url} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm text-[#66a8ff] hover:text-white">
                Open smart link
              </a>
            )}
          </div>
        </div>
      )}

      {post?.link_url && (
        <a href={post.link_url} target="_blank" rel="noreferrer" className="mx-4 mt-4 block truncate rounded-lg border border-white/10 bg-black/20 px-4 py-3 text-sm text-[#66a8ff] hover:text-white">
          {post.link_url}
        </a>
      )}

      <div className="px-4 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1">
            <Button type="button" variant="ghost" onClick={() => onLike?.(post)} className={`h-10 w-10 p-0 ${post?.viewer_liked ? 'text-[#fb7185]' : 'text-white'} hover:text-[#fb7185]`} aria-label="Like post">
              <Heart className="h-6 w-6" fill={post?.viewer_liked ? 'currentColor' : 'none'} />
            </Button>
            <Link to={`/social/posts/${post.id}`} className="inline-flex h-10 w-10 items-center justify-center rounded-md text-white hover:bg-white/5" aria-label="Open comments">
              <MessageCircle className="h-6 w-6" />
            </Link>
            <Button type="button" variant="ghost" onClick={() => setShared(true)} className={`h-10 w-10 p-0 ${shared ? 'text-[#66a8ff]' : 'text-white'} hover:text-[#66a8ff]`} aria-label="Share post">
              <Send className="h-6 w-6" />
            </Button>
          </div>
          <Button type="button" variant="ghost" onClick={() => setSaved((current) => !current)} className={`h-10 w-10 p-0 ${saved ? 'text-[#fcd34d]' : 'text-white'} hover:text-[#fcd34d]`} aria-label="Save post">
            <Bookmark className="h-6 w-6" fill={saved ? 'currentColor' : 'none'} />
          </Button>
        </div>

        <p className="mt-2 text-sm font-semibold text-white">{post?.like_count || 0} likes</p>
        <p className={`mt-2 whitespace-pre-wrap text-sm leading-6 text-gray-200 ${compact ? 'line-clamp-3' : ''}`}>
          <span className="font-semibold text-white">{authorName}</span> {post?.body}
        </p>
        <Link to={`/social/posts/${post.id}`} className="mt-2 block text-sm text-gray-500 hover:text-white">
          View {post?.comment_count || 0} comments
        </Link>
        <p className="mt-2 text-[11px] uppercase tracking-[0.14em] text-gray-600">{timestamp}</p>

        <div className="mt-4 flex items-center gap-3 border-t border-white/10 pt-3">
          <Smile className="h-5 w-5 text-gray-500" />
          <Link to={`/social/posts/${post.id}`} className="flex-1 text-left text-sm text-gray-500 hover:text-white">Add a comment...</Link>
          {onReport && (
            <Button type="button" variant="ghost" onClick={() => onReport(post)} className="h-8 px-2 text-gray-500 hover:text-white" aria-label="Report post">
              <Flag className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}
