import { Link } from 'react-router-dom';
import { Flag, Heart, MessageCircle, Music2, ShieldCheck } from 'lucide-react';
import { Button } from './ui/button';
import VerifiedBadge from './VerifiedBadge';

export default function SocialPostCard({ post, onLike, onReport, compact = false }) {
  const author = post?.author || {};
  const release = post?.release || null;
  const artist = post?.artist || null;
  const isSponsored = Boolean(post?.is_sponsored);

  return (
    <article className="rounded-xl border border-white/10 bg-surface p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate font-semibold text-white">{author.name || post?.artist_name || 'Record Base Artist'}</p>
            {author.verified && <VerifiedBadge />}
            {isSponsored && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#66a8ff]/30 bg-[#0070f3]/10 px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#c7ddff]">
                <ShieldCheck className="h-3 w-3" />
                {post?.sponsor_name ? `Sponsored: ${post.sponsor_name}` : 'Sponsored'}
              </span>
            )}
            {post?.sponsored_review_flag && (
              <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-200">
                Disclosure Review
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-gray-500">
            {post?.approved_at || post?.created_at ? new Date(post.approved_at || post.created_at).toLocaleString() : 'Pending'}
            {artist?.name ? ` • ${artist.name}` : ''}
          </p>
        </div>
        <Link to={`/social/posts/${post.id}`} className="text-sm text-[#66a8ff] hover:text-white">Open</Link>
      </div>

      <p className={`mt-4 whitespace-pre-wrap text-sm leading-6 text-gray-200 ${compact ? 'line-clamp-4' : ''}`}>{post?.body}</p>

      {post?.media_url && (
        <img src={post.media_url} alt="" className="mt-4 max-h-[420px] w-full rounded-lg object-cover" />
      )}

      {release && (
        <div className="mt-4 grid gap-4 rounded-lg border border-white/10 bg-black/20 p-4 sm:grid-cols-[72px_1fr] sm:items-center">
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
        <a href={post.link_url} target="_blank" rel="noreferrer" className="mt-4 block truncate rounded-lg border border-white/10 bg-black/20 px-4 py-3 text-sm text-[#66a8ff] hover:text-white">
          {post.link_url}
        </a>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" onClick={() => onLike?.(post)} className="border-white/10 text-white hover:bg-white/5">
          <Heart className="mr-2 h-4 w-4" />
          {post?.like_count || 0}
        </Button>
        <span className="inline-flex items-center rounded-md border border-white/10 px-3 py-2 text-sm text-gray-300">
          <MessageCircle className="mr-2 h-4 w-4" />
          {post?.comment_count || 0}
        </span>
        {onReport && (
          <Button type="button" variant="ghost" onClick={() => onReport(post)} className="text-gray-400 hover:text-white">
            <Flag className="mr-2 h-4 w-4" />
            Report
          </Button>
        )}
      </div>
    </article>
  );
}
