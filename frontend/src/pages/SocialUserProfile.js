import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarDays, Link as LinkIcon, MessageCircle, Music2, ShieldOff, VolumeX } from 'lucide-react';
import SocialPostCard from '../components/SocialPostCard';
import VerifiedBadge from '../components/VerifiedBadge';
import { AffiliationBadges } from '../components/AffiliationBadge';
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
    <span className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-[32%] bg-gradient-to-br from-[#2f2f2f] to-[#111111] text-2xl font-bold text-white ring-1 ring-white/15">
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

  const toggleBlock = async () => {
    if (!user || !profile?.id) return;
    const blocked = Boolean(profile.viewer_blocked);
    if (!blocked && !window.confirm(`Block ${profile.display_name}? You will no longer see or interact with each other on TRB Today.`)) return;
    try {
      if (blocked) await socialAPI.unblockUser(profile.id); else await socialAPI.blockUser(profile.id);
      if (!blocked) navigate('/social');
      else setProfile((current) => ({ ...current, viewer_blocked: false }));
    } catch (err) { setError(apiError(err, 'Could not update this block.')); }
  };

  const toggleMute = async () => {
    if (!user || !profile?.id) return;
    const muted = Boolean(profile.viewer_muted);
    try {
      if (muted) await socialAPI.unmuteUser(profile.id); else await socialAPI.muteUser(profile.id);
      setProfile((current) => ({ ...current, viewer_muted: !muted }));
    } catch (err) { setError(apiError(err, 'Could not update this mute.')); }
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
        <header className="sticky top-0 z-30 flex h-[58px] items-center gap-4 border-b border-[#2a2a2a] bg-[#0a0a0a]/90 px-4 backdrop-blur-xl">
          <Link to="/social" className="-ml-2 rounded-xl p-2 transition-colors hover:bg-[#171717] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d4d4d4]" aria-label={`Back to ${SOCIAL_PRODUCT_NAME}`}><ArrowLeft className="h-5 w-5" /></Link>
          <div className="min-w-0"><h1 className="truncate font-unbounded text-lg font-bold">{profile?.display_name || 'Profile'}</h1><p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8a8a8a]">{profile?.post_count || 0} posts · {SOCIAL_PRODUCT_NAME}</p></div>
        </header>

        {error ? <div role="alert" className="border-b border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-300">{error}</div> : null}
        {loading ? <div role="status" className="animate-pulse px-4 py-5"><div className="h-24 w-24 rounded-[32%] bg-white/10" /><div className="mt-4 h-5 w-40 rounded bg-white/10" /><div className="mt-3 h-3 w-24 rounded bg-white/[0.07]" /><div className="mt-5 h-3 w-full rounded bg-white/[0.07]" /><span className="sr-only">Loading profile…</span></div> : profile ? (
          <>
            <section className="border-b border-[#2a2a2a]">
              <div className="px-4 py-5">
                <div className="flex items-start justify-between gap-3"><Avatar profile={profile} />{isSelf ? <Link to="/social?view=profile"><Button variant="outline" className="rounded-full border-white/25 bg-transparent font-bold text-white hover:bg-white/10">Edit profile</Button></Link> : <div className="flex flex-wrap justify-end gap-2"><Button type="button" onClick={toggleMute} variant="outline" className="rounded-full border-white/20 bg-transparent text-white hover:bg-white/10"><VolumeX className="mr-2 h-4 w-4" />{profile.viewer_muted ? 'Unmute' : 'Mute'}</Button><Button type="button" onClick={toggleBlock} variant="outline" className="rounded-full border-red-500/30 bg-transparent text-red-300 hover:bg-red-500/10"><ShieldOff className="mr-2 h-4 w-4" />{profile.viewer_blocked ? 'Unblock' : 'Block'}</Button><Button type="button" onClick={follow} aria-label={`${profile.viewer_following ? 'Unfollow' : 'Follow'} ${profile.display_name}`} className={`rounded-full px-5 font-bold ${profile.viewer_following ? 'border border-white/25 bg-transparent text-white hover:border-red-500/50 hover:bg-red-500/10 hover:text-red-300' : 'bg-[#eff3f4] text-black hover:bg-white'}`}>{profile.viewer_following ? 'Following' : 'Follow'}</Button></div>}</div>
                <div className="mt-3 flex items-center gap-1"><h1 className="text-xl font-extrabold">{profile.display_name}</h1>{profile.verified ? <VerifiedBadge type={profile.verification_type} /> : null}<AffiliationBadges affiliations={profile.affiliations} /></div>
                {profile.handle ? <p className="text-gray-500">{handleFor(profile.handle)}</p> : null}
                {profile.bio ? <p className="mt-3 whitespace-pre-wrap text-[15px]">{profile.bio}</p> : null}
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-[#8a8a8a]">{profileWebsite ? <a href={profileWebsite} target="_blank" rel="noreferrer" className="text-[#d4d4d4] hover:underline"><LinkIcon className="mr-1 inline h-4 w-4" />Website</a> : null}<span><CalendarDays className="mr-1 inline h-4 w-4" />Joined The Record Base</span></div>
                <div className="mt-3 flex gap-5 text-sm"><span><b>{profile.following_count || 0}</b> <span className="text-gray-500">Following</span></span><span><b>{profile.follower_count || 0}</b> <span className="text-gray-500">Followers</span></span></div>
              </div>
            </section>
            <div className="flex items-center justify-between border-b border-[#2a2a2a] bg-[#111111]/55 px-4 py-3"><div><p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#d4d4d4]">From the studio</p><h2 className="font-unbounded text-lg font-extrabold">Latest posts</h2></div><Music2 className="h-5 w-5 text-[#d4d4d4]" /></div>
            {posts.length ? posts.map((post) => <SocialPostCard key={post.id} post={post} onLike={like} onBookmark={bookmark} onRepost={repost} onQuote={(item) => navigate(`/social/posts/${item.id}`, { state: { socialAction: 'quote' } })} onReport={(item) => navigate(`/social/posts/${item.id}`, { state: { socialAction: 'report' } })} />) : <div className="px-8 py-20 text-center"><MessageCircle className="mx-auto h-10 w-10 text-gray-700" /><h2 className="mt-4 text-2xl font-extrabold">No posts yet</h2><p className="mt-2 text-sm text-gray-500">New posts from this account will appear here instantly.</p></div>}
          </>
        ) : <div className="mx-auto max-w-sm px-8 py-24 text-center"><MessageCircle className="mx-auto h-10 w-10 text-gray-700" /><h2 className="mt-4 text-2xl font-extrabold">Profile unavailable</h2><p className="mt-2 text-sm leading-6 text-gray-500">This account may no longer exist or its handle may have changed.</p><Link to="/social"><Button className="mt-5 rounded-full bg-white px-5 font-bold text-black hover:bg-gray-200">Return to {SOCIAL_PRODUCT_NAME}</Button></Link></div>}
    </SocialRouteShell>
  );
}
