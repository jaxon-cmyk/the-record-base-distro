import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarDays, Link as LinkIcon, MessageCircle, Music2 } from 'lucide-react';
import SocialPostCard from '../components/SocialPostCard';
import VerifiedBadge from '../components/VerifiedBadge';
import { SOCIAL_PRODUCT_NAME } from '../components/SocialBrand';
import { SocialRouteShell } from './SocialFeed';
import { Button } from '../components/ui/button';
import { socialAPI } from '../lib/api';
import { getSafeExternalHttpUrl } from '../lib/utils';
import { useAuth } from '../contexts/AuthContext';

function handleFor(handle) {
  return handle ? `@${String(handle).replace(/^@/, '')}` : '';
}

function apiError(err, fallback) {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    const messages = detail.map((item) => item?.msg || item?.message || '').filter(Boolean);
    return messages.length ? messages.join(' ') : fallback;
  }
  if (detail && typeof detail === 'object') return detail.message || detail.msg || fallback;
  return fallback;
}

function Avatar({ profile }) {
  const name = profile?.display_name || 'Record Base user';
  return (
    <span className="flex h-32 w-32 items-center justify-center overflow-hidden rounded-[32%] bg-gradient-to-br from-[#16345a] to-[#09192d] text-3xl font-bold text-white ring-4 ring-[#07101f]">
      {profile?.profile_image_url ? <img src={profile.profile_image_url} alt="" className="h-full w-full object-cover" /> : name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export default function SocialUserProfile() {
  const { userId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const viewerId = String(user?.id || user?._id || 'guest');
  const [profile, setProfile] = useState(null);
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const actionLocks = useRef(new Set());
  const loadRequestId = useRef(0);
  const viewerIdRef = useRef(viewerId);
  const profileIdRef = useRef('');
  const routeUserIdRef = useRef(userId);
  viewerIdRef.current = viewerId;
  profileIdRef.current = profile?.id || '';
  routeUserIdRef.current = userId;

  const runOnce = async (key, action) => {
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
    actionLocks.current.clear();
    setLoading(true);
    setProfile(null);
    setPosts([]);
    try {
      const { data } = await socialAPI.getUserProfile(userId);
      if (requestId !== loadRequestId.current) return;
      setProfile(data?.profile || null);
      setPosts(data?.posts || []);
      setError('');
    } catch (err) {
      if (requestId !== loadRequestId.current) return;
      setProfile(null);
      setPosts([]);
      setError(apiError(err, 'Could not load this profile.'));
    } finally {
      if (requestId === loadRequestId.current) setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (viewerId) load();
  }, [load, viewerId]);

  const follow = async () => {
    if (!user) return setError('Log in to follow accounts.');
    if (!profile?.id) return;
    const actionViewerId = viewerId;
    const actionRouteUserId = userId;
    const targetProfileId = profile.id;
    const following = Boolean(profile.viewer_following);
    try {
      const changed = await runOnce(`${actionViewerId}:follow:${targetProfileId}`, async () => {
        if (following) await socialAPI.unfollowUser(targetProfileId);
        else await socialAPI.followUser(targetProfileId);
      });
      if (!changed || viewerIdRef.current !== actionViewerId || routeUserIdRef.current !== actionRouteUserId || profileIdRef.current !== targetProfileId) return;
      setProfile((current) => current?.id === targetProfileId ? {
        ...current,
          viewer_following: !following,
          follower_count: Math.max(0, Number(current.follower_count || 0) + (following ? -1 : 1)),
      } : current);
    } catch (err) {
      if (viewerIdRef.current === actionViewerId && routeUserIdRef.current === actionRouteUserId && profileIdRef.current === targetProfileId) setError(apiError(err, 'Could not update this follow.'));
    }
  };

  const like = async (post) => {
    if (!user) return setError('Log in to like posts.');
    const actionViewerId = viewerId;
    const actionRouteUserId = userId;
    const targetProfileId = profile?.id || '';
    const liked = Boolean(post.viewer_liked);
    try {
      const changed = await runOnce(`${actionViewerId}:like:${post.id}`, async () => {
        if (liked) await socialAPI.unlikePost(post.id);
        else await socialAPI.likePost(post.id);
      });
      if (!changed || viewerIdRef.current !== actionViewerId || routeUserIdRef.current !== actionRouteUserId || profileIdRef.current !== targetProfileId) return;
      setPosts((current) => current.map((item) => item.id === post.id ? { ...item, viewer_liked: !liked, like_count: Math.max(0, Number(item.like_count || 0) + (liked ? -1 : 1)) } : item));
    } catch (err) {
      if (viewerIdRef.current === actionViewerId && routeUserIdRef.current === actionRouteUserId && profileIdRef.current === targetProfileId) setError(apiError(err, 'Could not update this like.'));
    }
  };

  const bookmark = async (post) => {
    if (!user) return setError('Log in to bookmark posts.');
    const actionViewerId = viewerId;
    const actionRouteUserId = userId;
    const targetProfileId = profile?.id || '';
    const bookmarked = Boolean(post.viewer_bookmarked);
    try {
      const changed = await runOnce(`${actionViewerId}:bookmark:${post.id}`, async () => {
        if (bookmarked) await socialAPI.unbookmarkPost(post.id);
        else await socialAPI.bookmarkPost(post.id);
      });
      if (!changed || viewerIdRef.current !== actionViewerId || routeUserIdRef.current !== actionRouteUserId || profileIdRef.current !== targetProfileId) return;
      setPosts((current) => current.map((item) => item.id === post.id ? { ...item, viewer_bookmarked: !bookmarked } : item));
    } catch (err) {
      if (viewerIdRef.current === actionViewerId && routeUserIdRef.current === actionRouteUserId && profileIdRef.current === targetProfileId) setError(apiError(err, 'Could not update this bookmark.'));
    }
  };

  const repost = async (post) => {
    if (!user) return setError('Log in to repost.');
    const actionViewerId = viewerId;
    const actionRouteUserId = userId;
    const targetProfileId = profile?.id || '';
    const reposted = Boolean(post.viewer_reposted);
    try {
      const changed = await runOnce(`${actionViewerId}:repost:${post.id}`, async () => {
        if (reposted) await socialAPI.unrepostPost(post.id);
        else await socialAPI.repostPost(post.id);
      });
      if (!changed || viewerIdRef.current !== actionViewerId || routeUserIdRef.current !== actionRouteUserId || profileIdRef.current !== targetProfileId) return;
      setPosts((current) => current.map((item) => item.id === post.id ? { ...item, viewer_reposted: !reposted, repost_count: Math.max(0, Number(item.repost_count || 0) + (reposted ? -1 : 1)) } : item));
    } catch (err) {
      if (viewerIdRef.current === actionViewerId && routeUserIdRef.current === actionRouteUserId && profileIdRef.current === targetProfileId) setError(apiError(err, 'Could not update this repost.'));
    }
  };

  const isSelf = profile?.id && profile.id === String(user?.id || user?._id || '');
  const profileWebsite = getSafeExternalHttpUrl(profile?.website);

  return (
    <SocialRouteShell user={user} activeKey={isSelf ? 'profile' : ''}>
        <header className="sticky top-0 z-30 flex h-[58px] items-center gap-4 border-b border-[#1a2b46] bg-[#07101f]/90 px-4 backdrop-blur-xl">
          <Link to="/social" className="-ml-2 rounded-xl p-2 transition-colors hover:bg-[#10213a] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#66a8ff]" aria-label={`Back to ${SOCIAL_PRODUCT_NAME}`}><ArrowLeft className="h-5 w-5" /></Link>
          <div className="min-w-0"><h1 className="truncate font-unbounded text-lg font-bold">{profile?.display_name || 'Profile'}</h1><p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#7790b0]">{profile?.post_count || 0} posts · {SOCIAL_PRODUCT_NAME}</p></div>
        </header>

        {error ? <div role="alert" className="border-b border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-300">{error}</div> : null}
        {loading ? <div role="status" className="animate-pulse"><div className="h-40 bg-white/10 sm:h-52" /><div className="px-4 pb-8"><div className="-mt-16 h-32 w-32 rounded-full bg-[#17202a] ring-4 ring-black" /><div className="mt-4 h-5 w-40 rounded bg-white/10" /><div className="mt-3 h-3 w-24 rounded bg-white/[0.07]" /><div className="mt-5 h-3 w-full rounded bg-white/[0.07]" /></div><span className="sr-only">Loading profile…</span></div> : profile ? (
          <>
            <section className="border-b border-[#1a2b46]">
              <div className="relative h-40 overflow-hidden bg-gradient-to-br from-[#102541] via-[#0b4a7d] to-[#0070f3] sm:h-52">{profile.banner_image_url ? <img src={profile.banner_image_url} alt="" className="h-full w-full object-cover" /> : null}<div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,transparent_30%,rgba(7,16,31,0.78))]" /><div className="pointer-events-none absolute bottom-5 right-5 flex items-end gap-1 opacity-50" aria-hidden="true">{[16, 28, 20, 40, 26, 34, 18, 30].map((height, index) => <span key={index} className="w-1 rounded-full bg-white" style={{ height }} />)}</div><div className="absolute left-4 top-4 inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#07101f]/55 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-white/85 backdrop-blur"><Music2 className="h-3.5 w-3.5" />{profile.verification_type === 'gold' ? 'Label channel' : 'Artist channel'}</div></div>
              <div className="px-4 pb-5">
                <div className="flex items-start justify-between"><div className="-mt-16"><Avatar profile={profile} /></div>{isSelf ? <Link to="/social?view=profile"><Button variant="outline" className="mt-3 rounded-full border-white/25 bg-transparent font-bold text-white hover:bg-white/10">Edit profile</Button></Link> : <Button type="button" onClick={follow} aria-label={`${profile.viewer_following ? 'Unfollow' : 'Follow'} ${profile.display_name}`} className={`mt-3 rounded-full px-5 font-bold ${profile.viewer_following ? 'border border-white/25 bg-transparent text-white hover:border-red-500/50 hover:bg-red-500/10 hover:text-red-300' : 'bg-[#eff3f4] text-black hover:bg-white'}`}>{profile.viewer_following ? 'Following' : 'Follow'}</Button>}</div>
                <div className="mt-3 flex items-center gap-1"><h1 className="text-xl font-extrabold">{profile.display_name}</h1>{profile.verified ? <VerifiedBadge type={profile.verification_type} /> : null}</div>
                {profile.handle ? <p className="text-gray-500">{handleFor(profile.handle)}</p> : null}
                {profile.bio ? <p className="mt-3 whitespace-pre-wrap text-[15px]">{profile.bio}</p> : null}
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-[#7790b0]">{profileWebsite ? <a href={profileWebsite} target="_blank" rel="noreferrer" className="text-[#66a8ff] hover:underline"><LinkIcon className="mr-1 inline h-4 w-4" />Website</a> : null}<span><CalendarDays className="mr-1 inline h-4 w-4" />Joined The Record Base</span></div>
                <div className="mt-3 flex gap-5 text-sm"><span><b>{profile.following_count || 0}</b> <span className="text-gray-500">Following</span></span><span><b>{profile.follower_count || 0}</b> <span className="text-gray-500">Followers</span></span></div>
              </div>
            </section>
            <div className="flex items-center justify-between border-b border-[#1a2b46] bg-[#091526]/55 px-4 py-3"><div><p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#66a8ff]">From the studio</p><h2 className="font-unbounded text-lg font-extrabold">Latest posts</h2></div><Music2 className="h-5 w-5 text-[#66a8ff]" /></div>
            {posts.length ? posts.map((post) => <SocialPostCard key={post.id} post={post} onLike={like} onBookmark={bookmark} onRepost={repost} onQuote={(item) => navigate(`/social/posts/${item.id}`, { state: { socialAction: 'quote' } })} onReport={(item) => navigate(`/social/posts/${item.id}`, { state: { socialAction: 'report' } })} />) : <div className="px-8 py-20 text-center"><MessageCircle className="mx-auto h-10 w-10 text-gray-700" /><h2 className="mt-4 text-2xl font-extrabold">No posts yet</h2><p className="mt-2 text-sm text-gray-500">New posts from this account will appear here instantly.</p></div>}
          </>
        ) : <div className="mx-auto max-w-sm px-8 py-24 text-center"><MessageCircle className="mx-auto h-10 w-10 text-gray-700" /><h2 className="mt-4 text-2xl font-extrabold">Profile unavailable</h2><p className="mt-2 text-sm leading-6 text-gray-500">This account may no longer exist or its handle may have changed.</p><Link to="/social"><Button className="mt-5 rounded-full bg-white px-5 font-bold text-black hover:bg-gray-200">Return to {SOCIAL_PRODUCT_NAME}</Button></Link></div>}
    </SocialRouteShell>
  );
}
