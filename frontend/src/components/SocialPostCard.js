import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bookmark,
  Flag,
  Heart,
  MessageCircle,
  MoreHorizontal,
  Music2,
  Quote,
  Repeat2,
  Share,
} from 'lucide-react';
import { Button } from './ui/button';
import VerifiedBadge from './VerifiedBadge';
import { SOCIAL_PRODUCT_NAME } from './SocialBrand';
import { getSafeExternalHttpUrl } from '../lib/utils';

function isVideoUrl(url = '') {
  return /\.(mp4|mov|m4v|webm)(\?|#|$)/i.test(String(url));
}

function handleFor(author = {}) {
  if (author.handle) return `@${String(author.handle).replace(/^@/, '')}`;
  return '';
}

function formatTimestamp(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const seconds = Math.max(1, Math.floor((Date.now() - date.getTime()) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatDetailTimestamp(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function Count({ value }) {
  const count = Number(value || 0);
  return count > 0 ? <span className="hidden min-w-4 text-xs tabular-nums min-[380px]:inline">{count.toLocaleString()}</span> : null;
}

function Avatar({ author, size = 'lg' }) {
  const authorName = author?.name || 'Record Base';
  const dimension = size === 'sm'
    ? 'h-9 w-9 text-xs'
    : size === 'xl'
      ? 'h-12 w-12 text-base'
      : 'h-11 w-11 text-sm';
  return (
    <div className={`flex ${dimension} shrink-0 items-center justify-center overflow-hidden rounded-[38%] bg-gradient-to-br from-[#16345a] to-[#09192d] font-bold text-white ring-1 ring-[#66a8ff]/25`}>
      {author?.profile_image_url ? <img src={author.profile_image_url} alt="" className="h-full w-full object-cover" /> : authorName.slice(0, 1).toUpperCase()}
    </div>
  );
}

function QuotedPost({ post }) {
  if (!post) return null;
  if (post.unavailable) {
    return <div className="mt-3 rounded-2xl border border-[#1a2b46] bg-[#0a1627] p-4 text-sm text-[#7790b0]">This post is unavailable.</div>;
  }
  const author = post.author || {};
  return (
    <Link
      to={`/social/posts/${post.id}`}
      className="mt-3 block overflow-hidden rounded-2xl border border-[#1a2b46] bg-[#091526] transition-colors hover:border-[#29496f] hover:bg-[#0c1b30] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#66a8ff]"
    >
      <div className="p-3">
        <div className="flex min-w-0 items-center gap-2 text-sm">
          <Avatar author={author} size="sm" />
          <span className="truncate font-semibold text-white">{author.name || post.author_name || 'Record Base Artist'}</span>
          {author.verified ? <VerifiedBadge type={author.verification_type} size="sm" /> : null}
          {handleFor(author) ? <span className="truncate text-gray-500">{handleFor(author)}</span> : null}
          <span className="text-gray-600">·</span>
          <span className="shrink-0 text-gray-500">{formatTimestamp(post.approved_at || post.created_at)}</span>
        </div>
        <p className="mt-2 line-clamp-4 whitespace-pre-wrap text-sm leading-5 text-gray-200">{post.body}</p>
      </div>
      {post.media_url ? (
        isVideoUrl(post.media_url) ? (
          <video src={post.media_url} className="max-h-72 w-full object-cover" muted playsInline preload="metadata" />
        ) : (
          <img src={post.media_url} alt={`Quoted post attachment from ${author.name || post.author_name || 'a Record Base artist'}`} className="max-h-72 w-full object-cover" />
        )
      ) : null}
    </Link>
  );
}

export default function SocialPostCard({ post, onLike, onBookmark, onRepost, onQuote, onReport, compact = false, detail = false }) {
  const [shared, setShared] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [pendingActions, setPendingActions] = useState(() => new Set());
  const menuRef = useRef(null);
  const original = post?.reposted_post || post?.original_post || post;
  const author = original?.author || {};
  const release = original?.release || null;
  const artist = original?.artist || null;
  const authorName = author.name || original?.artist_name || 'Record Base Artist';
  const postPath = `/social/posts/${original?.id || post?.id}`;
  const profilePath = author?.id
    ? `/social/users/${author.id}`
    : artist?.public_slug || artist?.id ? `/artist/${artist.public_slug || artist.id}` : postPath;
  const timestamp = formatTimestamp(original?.approved_at || original?.created_at);
  const detailTimestamp = formatDetailTimestamp(original?.approved_at || original?.created_at);
  const repostedBy = post?.reposted_by || post?.repost_author || null;
  const badgeType = author.verification_type || author.badge_type || 'blue';
  const isPublic = ['approved', 'published', 'live'].includes(String(original?.review_status || '').toLowerCase()) && original?.visibility === 'public';
  const releaseUrl = getSafeExternalHttpUrl(release?.smart_link_url);
  const postLinkUrl = getSafeExternalHttpUrl(original?.link_url);
  const ReleaseContainer = releaseUrl ? 'a' : 'div';

  useEffect(() => {
    if (!menuOpen) return undefined;
    const closeMenu = (event) => {
      if (event.key === 'Escape' || (event.type === 'mousedown' && !menuRef.current?.contains(event.target))) setMenuOpen(false);
    };
    document.addEventListener('keydown', closeMenu);
    document.addEventListener('mousedown', closeMenu);
    return () => {
      document.removeEventListener('keydown', closeMenu);
      document.removeEventListener('mousedown', closeMenu);
    };
  }, [menuOpen]);

  const sharePost = async () => {
    const url = `${window.location.origin}${postPath}`;
    try {
      if (navigator.share) await navigator.share({ title: `${authorName} on ${SOCIAL_PRODUCT_NAME}`, url });
      else await navigator.clipboard.writeText(url);
      setShared(true);
      window.setTimeout(() => setShared(false), 1600);
    } catch (_) {
      // The user can cancel the native share sheet without surfacing an error.
    }
  };

  const runPendingAction = async (key, action) => {
    if (pendingActions.has(key)) return;
    setPendingActions((current) => new Set(current).add(key));
    try {
      await action(original);
    } finally {
      setPendingActions((current) => {
        const next = new Set(current);
        next.delete(key);
        return next;
      });
    }
  };

  return (
    <article className={`border-b border-[#1a2b46] bg-[#07101f]/78 transition-colors ${detail ? '' : 'hover:bg-[#0a1628] focus-within:bg-[#0a1628]'}`}>
      <div className={`px-4 ${compact ? 'py-3' : detail ? 'pb-2 pt-4' : 'py-3.5'}`}>
        {repostedBy ? (
          <div className="mb-1.5 ml-[52px] flex items-center gap-2 text-xs font-medium text-gray-500">
            <Repeat2 className="h-3.5 w-3.5" />
            {repostedBy.name || 'Someone'} reposted
          </div>
        ) : null}

        <div className="flex gap-3">
          <Link to={profilePath} aria-label={`Open ${authorName} profile`} className="self-start rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#66a8ff]"><Avatar author={author} size={detail ? 'xl' : 'lg'} /></Link>
          <div className="min-w-0 flex-1">
            <div className="relative flex items-start justify-between gap-2">
              <div className={`min-w-0 text-[15px] leading-5 ${detail ? 'flex flex-col' : 'flex flex-wrap items-center gap-x-1.5'}`}>
                <span className="flex min-w-0 items-center gap-1.5">
                <Link to={profilePath} className="truncate font-bold text-white hover:underline">{authorName}</Link>
                {author.verified ? <VerifiedBadge type={badgeType} size="sm" /> : null}
                </span>
                {handleFor(author) ? <span className="truncate text-gray-500">{handleFor(author)}</span> : null}
                {!detail && timestamp ? <span className="text-gray-600">·</span> : null}
                {!detail && timestamp ? isPublic ? <Link to={postPath} className="text-gray-500 hover:underline">{timestamp}</Link> : <span className="text-gray-500">{timestamp}</span> : null}
              </div>
              {onReport && isPublic ? (
                <>
                  <div ref={menuRef}>
                    <Button type="button" variant="ghost" onClick={() => setMenuOpen((current) => !current)} className="-mr-2 -mt-2 h-9 w-9 shrink-0 rounded-xl p-0 text-[#7790b0] hover:bg-[#0070f3]/10 hover:text-[#66a8ff]" aria-label="Post options" aria-haspopup="menu" aria-expanded={menuOpen}>
                      <MoreHorizontal className="h-5 w-5" />
                    </Button>
                    {menuOpen ? (
                    <div role="menu" className="absolute right-0 top-7 z-20 min-w-48 overflow-hidden rounded-xl border border-[#1a2b46] bg-[#091526] py-1 shadow-[0_18px_50px_rgba(0,0,0,0.45)]">
                      <button role="menuitem" type="button" onClick={() => { setMenuOpen(false); onReport(original); }} className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-semibold text-red-300 hover:bg-white/10 focus-visible:bg-white/10 focus-visible:outline-none">
                        <Flag className="h-4 w-4" />Report post
                      </button>
                    </div>
                    ) : null}
                  </div>
                </>
              ) : null}
            </div>

            {original?.is_sponsored ? (
              <p className="mb-1 text-xs font-semibold text-gray-500">Promoted by {original.sponsor_name || 'partner'}</p>
            ) : null}

            {isPublic ? <Link to={postPath} className="block"><p className={`whitespace-pre-wrap break-words text-gray-100 ${detail ? 'mt-3 text-[17px] leading-6 sm:text-xl sm:leading-7' : 'text-[15px] leading-5'} ${compact ? 'line-clamp-4' : ''}`}>{original?.body}</p></Link> : <p className={`whitespace-pre-wrap break-words text-gray-100 ${detail ? 'mt-3 text-[17px] leading-6 sm:text-xl sm:leading-7' : 'text-[15px] leading-5'} ${compact ? 'line-clamp-4' : ''}`}>{original?.body}</p>}

            {original?.media_url ? (
              <div className="mt-3 overflow-hidden rounded-2xl border border-[#1a2b46] bg-[#06101d] shadow-[0_14px_34px_rgba(0,0,0,0.18)]">
                {isVideoUrl(original.media_url) ? (
                  <video src={original.media_url} className="max-h-[620px] w-full object-contain" controls playsInline preload="metadata" />
                ) : (
                  isPublic ? <Link to={postPath} className="block"><img src={original.media_url} alt={`Post attachment from ${authorName}`} className="max-h-[620px] w-full object-cover" /></Link> : <img src={original.media_url} alt={`Post attachment from ${authorName}`} className="max-h-[620px] w-full object-cover" />
                )}
              </div>
            ) : null}

            {release ? (
              <ReleaseContainer
                href={releaseUrl || undefined}
                target={releaseUrl ? '_blank' : undefined}
                rel={releaseUrl ? 'noreferrer' : undefined}
                className="group mt-3 flex items-center gap-3 overflow-hidden rounded-2xl border border-[#1d3557] bg-gradient-to-r from-[#0d2039] to-[#091526] p-3 transition-all hover:border-[#3c6ea8] hover:from-[#102a4a] hover:to-[#0b1a2e] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#66a8ff]"
              >
                {release.artwork_url ? <img src={release.artwork_url} alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover ring-1 ring-white/15" /> : <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[#0070f3]/15 ring-1 ring-[#66a8ff]/20"><Music2 className="h-5 w-5 text-[#66a8ff]" /></span>}
                <span className="min-w-0">
                  <span className="block text-[10px] font-bold uppercase tracking-[0.16em] text-[#66a8ff]">Release on The Record Base</span>
                  <span className="block truncate font-semibold text-white">{release.title}</span>
                  <span className="block truncate text-sm text-[#9eb2cc]">{(release.primary_artists || []).join(', ')}</span>
                </span>
              </ReleaseContainer>
            ) : null}

            {postLinkUrl && !release ? (
              <a href={postLinkUrl} target="_blank" rel="noreferrer" className="mt-3 block truncate rounded-xl border border-[#1a2b46] bg-[#091526] px-4 py-3 text-sm text-[#66a8ff] hover:border-[#29496f] hover:bg-[#0c1b30] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#66a8ff]">{original.link_url}</a>
            ) : null}

            <QuotedPost post={original?.quote_post} />

            {detail && detailTimestamp ? (
              isPublic
                ? <Link to={postPath} className="mt-4 block w-fit text-[15px] text-gray-500 hover:underline"><time dateTime={original?.approved_at || original?.created_at}>{detailTimestamp}</time></Link>
                : <time dateTime={original?.approved_at || original?.created_at} className="mt-4 block text-[15px] text-gray-500">{detailTimestamp}</time>
            ) : null}

            <div className={`-ml-2 flex w-[calc(100%+0.5rem)] items-center justify-between text-[#7790b0] ${detail ? 'mt-3 border-y border-[#1a2b46] py-1' : 'mt-1.5'}`}>
              {isPublic ? <Link to={postPath} className="group inline-flex items-center gap-1.5" aria-label="Reply">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg group-hover:bg-[#0070f3]/10 group-hover:text-[#66a8ff]"><MessageCircle className="h-[18px] w-[18px]" /></span>
                <Count value={original?.comment_count} />
              </Link> : null}
              {isPublic && onRepost ? <button type="button" disabled={pendingActions.has('repost')} onClick={() => runPendingAction('repost', onRepost)} className={`group inline-flex items-center gap-1.5 rounded-full transition-opacity focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#00ba7c] disabled:opacity-50 ${original?.viewer_reposted ? 'text-[#00ba7c]' : ''}`} aria-label={original?.viewer_reposted ? 'Undo repost' : 'Repost'} aria-busy={pendingActions.has('repost')}>
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full group-hover:bg-[#00ba7c]/10 group-hover:text-[#00ba7c]"><Repeat2 className="h-[18px] w-[18px]" /></span>
                <Count value={original?.repost_count} />
              </button> : null}
              {isPublic && onLike ? <button type="button" disabled={pendingActions.has('like')} onClick={() => runPendingAction('like', onLike)} className={`group inline-flex items-center gap-1.5 rounded-full transition-opacity focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#f91880] disabled:opacity-50 ${original?.viewer_liked ? 'text-[#f91880]' : ''}`} aria-label={original?.viewer_liked ? 'Unlike' : 'Like'} aria-busy={pendingActions.has('like')}>
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full group-hover:bg-[#f91880]/10 group-hover:text-[#f91880]"><Heart className="h-[18px] w-[18px]" fill={original?.viewer_liked ? 'currentColor' : 'none'} /></span>
                <Count value={original?.like_count} />
              </button> : null}
              {isPublic && onQuote ? <button type="button" onClick={() => onQuote(original)} className="group inline-flex h-8 w-8 items-center justify-center rounded-lg hover:bg-[#0070f3]/10 hover:text-[#66a8ff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#66a8ff]" aria-label="Quote post"><Quote className="h-[17px] w-[17px]" /></button> : null}
              {isPublic && onBookmark ? <button type="button" disabled={pendingActions.has('bookmark')} onClick={() => runPendingAction('bookmark', onBookmark)} className={`group inline-flex h-8 w-8 items-center justify-center rounded-lg transition-opacity hover:bg-[#0070f3]/10 hover:text-[#66a8ff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#66a8ff] disabled:opacity-50 ${original?.viewer_bookmarked ? 'text-[#66a8ff]' : ''}`} aria-label={original?.viewer_bookmarked ? 'Remove bookmark' : 'Bookmark'} aria-busy={pendingActions.has('bookmark')}><Bookmark className="h-[17px] w-[17px]" fill={original?.viewer_bookmarked ? 'currentColor' : 'none'} /></button> : null}
              {isPublic ? <span className="relative"><button type="button" onClick={sharePost} className={`group inline-flex h-8 w-8 items-center justify-center rounded-lg hover:bg-[#0070f3]/10 hover:text-[#66a8ff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#66a8ff] ${shared ? 'text-[#66a8ff]' : ''}`} aria-label={shared ? 'Link copied' : 'Share'}><Share className="h-[17px] w-[17px]" /></button>{shared ? <span role="status" className="absolute -top-8 right-0 whitespace-nowrap rounded-lg bg-[#edf5ff] px-2 py-1 text-[10px] font-semibold text-[#07101f] shadow-lg">Link copied</span> : null}</span> : null}
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
