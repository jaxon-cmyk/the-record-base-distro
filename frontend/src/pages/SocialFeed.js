import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import SocialPostCard from '../components/SocialPostCard';
import VerifiedBadge from '../components/VerifiedBadge';
import { AffiliationBadges } from '../components/AffiliationBadge';
import { SOCIAL_PRODUCT_NAME, SocialBrandLockup } from '../components/SocialBrand';
import { releasesAPI, socialAPI, verificationAPI } from '../lib/api';
import { getSafeExternalHttpUrl } from '../lib/utils';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Textarea } from '../components/ui/textarea';
import {
  AtSign,
  BadgeCheck,
  Bell,
  Bookmark,
  Camera,
  Feather,
  Globe2,
  Home,
  Image as ImageIcon,
  LayoutDashboard,
  Link as LinkIcon,
  Loader2,
  LogIn,
  MessageCircle,
  Music2,
  Search,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  UserCircle,
  Users,
  X,
} from 'lucide-react';

const FREE_POST_LENGTH = 280;
const PUBLISHED_STATUSES = new Set(['approved', 'published', 'live']);
const REMOVED_STATUSES = new Set(['rejected', 'hidden', 'removed', 'auto_removed', 'deleted']);

function normalizePostCharacterLimit(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(FREE_POST_LENGTH, parsed) : FREE_POST_LENGTH;
}

const emptyPost = {
  body: '',
  post_type: 'update',
  release_id: '',
  media_url: '',
  link_url: '',
  quote_post_id: '',
};

const emptySocialProfile = {
  social_handle: '',
  display_name: '',
  bio: '',
  profile_image_url: '',
  banner_image_url: '',
  website: '',
  instagram: '',
  tiktok: '',
  youtube: '',
};

const navigation = [
  { key: 'home', label: 'Timeline', icon: Home },
  { key: 'explore', label: 'Discover', icon: Search },
  { key: 'bookmarks', label: 'Saved', icon: Bookmark, requiresAuth: true },
  { key: 'notifications', label: 'Notifications', icon: Bell, requiresAuth: true },
  { key: 'safety', label: 'Safety', icon: ShieldOff, requiresAuth: true },
  { key: 'profile', label: 'My profile', icon: UserCircle, requiresAuth: true },
  { key: 'verification', label: 'Badges', icon: BadgeCheck, requiresAuth: true },
];

function getInitialSection() {
  if (typeof window === 'undefined') return 'home';
  const requested = new URLSearchParams(window.location.search).get('view');
  return navigation.some((item) => item.key === requested) ? requested : 'home';
}

function formatApiDetail(detail, fallback) {
  if (detail == null) return fallback;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    const messages = detail.map((item) => item?.msg || item?.message || '').filter(Boolean);
    return messages.length ? messages.join(' ') : fallback;
  }
  if (typeof detail === 'object') return detail.msg || detail.message || fallback;
  return String(detail);
}

function getApiErrorMessage(err, fallback) {
  return formatApiDetail(err?.response?.data?.detail, fallback);
}

function getProfileImage(profile, user) {
  return profile?.profile_image_url || user?.social_profile_image_url || '';
}

function getDisplayName(profile, user) {
  return profile?.display_name || user?.social_display_name || user?.artist_name || user?.label_name || user?.name || user?.email || 'Record Base user';
}

function getHandle(value) {
  return value ? `@${String(value).replace(/^@/, '')}` : '';
}

function isPublishedContent(item) {
  return PUBLISHED_STATUSES.has(String(item?.review_status || '').toLowerCase()) && item?.visibility === 'public';
}

function isRemovedContent(item) {
  if (isPublishedContent(item)) return false;
  return REMOVED_STATUSES.has(String(item?.review_status || '').toLowerCase()) || item?.moderation_status === 'actioned';
}

function submissionMessage(item, noun = 'Post') {
  if (isRemovedContent(item)) {
    return `${noun} automatically removed because it matched a blocked keyword. You can review and appeal the decision from Profile.`;
  }
  if (isPublishedContent(item)) return `${noun} published — it is live now.`;
  return `${noun} received. It should appear shortly.`;
}

function moderationLabel(item) {
  if (isRemovedContent(item)) return 'Automatically removed';
  if (item?.review_status === 'pending_review') return 'Processing';
  return String(item?.review_status || item?.moderation_status || 'Not public').replace(/_/g, ' ');
}

function toSocialProfileForm(profile) {
  if (!profile) return { ...emptySocialProfile };
  const { handle, ...fields } = profile;
  return { ...emptySocialProfile, ...fields, social_handle: handle || profile.social_handle || '' };
}

function applyPostChange(items, postId, change) {
  return (items || []).map((item) => {
    if (item.id === postId) return { ...item, ...change(item) };
    if (item.reposted_post?.id === postId) {
      return { ...item, reposted_post: { ...item.reposted_post, ...change(item.reposted_post) } };
    }
    if (item.original_post?.id === postId) {
      return { ...item, original_post: { ...item.original_post, ...change(item.original_post) } };
    }
    return item;
  });
}

function Avatar({ src, name, className = 'h-11 w-11' }) {
  return (
    <span className={`flex shrink-0 items-center justify-center overflow-hidden rounded-[38%] bg-gradient-to-br from-[#2f2f2f] to-[#111111] font-bold text-white ring-1 ring-[#d4d4d4]/25 ${className}`}>
      {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : String(name || 'R').slice(0, 1).toUpperCase()}
    </span>
  );
}

export default function SocialFeed() {
  const { user, loading: authLoading } = useAuth();
  const viewerId = String(user?.id || user?._id || 'guest');
  const requestedSection = useRef(getInitialSection());
  const requestedSectionApplied = useRef(false);
  const [section, setSection] = useState(() => {
    const requested = navigation.find((item) => item.key === getInitialSection());
    return requested?.requiresAuth ? 'home' : (requested?.key || 'home');
  });
  const [feedMode, setFeedMode] = useState('for_you');
  const [posts, setPosts] = useState([]);
  const [bookmarks, setBookmarks] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [safetyLists, setSafetyLists] = useState({ blocked: [], muted: [] });
  const [releases, setReleases] = useState([]);
  const [socialProfile, setSocialProfile] = useState(null);
  const [socialProfileForm, setSocialProfileForm] = useState(emptySocialProfile);
  const [suggestedUsers, setSuggestedUsers] = useState([]);
  const [verification, setVerification] = useState(null);
  const [myStatus, setMyStatus] = useState(null);
  const [postForm, setPostForm] = useState(emptyPost);
  const [quotePost, setQuotePost] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [lastSearchTerm, setLastSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState({ users: [], artists: [], posts: [] });
  const [reportReasons, setReportReasons] = useState([]);
  const [reportDraft, setReportDraft] = useState({ post: null, reason: '', details: '' });
  const [loading, setLoading] = useState(true);
  const [loadingBookmarks, setLoadingBookmarks] = useState(false);
  const [searching, setSearching] = useState(false);
  const [submittingPost, setSubmittingPost] = useState(false);
  const [submittingReport, setSubmittingReport] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingPostMedia, setUploadingPostMedia] = useState(false);
  const [uploadingProfileImage, setUploadingProfileImage] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const composerRef = useRef(null);
  const actionLocks = useRef(new Set());
  const loadRequestId = useRef(0);
  const bookmarkRequestId = useRef(0);
  const searchRequestId = useRef(0);
  const viewerIdRef = useRef(viewerId);
  const latestLoad = useRef(null);
  viewerIdRef.current = viewerId;

  useEffect(() => {
    actionLocks.current.clear();
    setPostForm({ ...emptyPost });
    setQuotePost(null);
    setBookmarks([]);
    setSearchResults({ users: [], artists: [], posts: [] });
    setLastSearchTerm('');
    setReportDraft({ post: null, reason: '', details: '' });
    setSubmittingPost(false);
    setSubmittingReport(false);
    setSavingProfile(false);
    setUploadingPostMedia(false);
    setUploadingProfileImage('');
  }, [viewerId]);

  useEffect(() => {
    if (authLoading) return;
    const requested = navigation.find((item) => item.key === requestedSection.current);
    if (!requestedSectionApplied.current && requested?.requiresAuth) {
      setSection(user ? requested.key : 'home');
      if (!user) setError(`Log in to use that part of ${SOCIAL_PRODUCT_NAME}.`);
      requestedSectionApplied.current = true;
      return;
    }
    requestedSectionApplied.current = true;
    if (!user && navigation.find((item) => item.key === section)?.requiresAuth) {
      setSection('home');
    }
  }, [authLoading, section, user]);

  const load = useCallback(async () => {
    const requestId = ++loadRequestId.current;
    setLoading(true);
    setPosts([]);
    setReleases([]);
    setSocialProfile(null);
    setSocialProfileForm({ ...emptySocialProfile });
    setSuggestedUsers([]);
    setVerification(null);
    setMyStatus(null);
    if (!user) setBookmarks([]);
    try {
      const feedPromise = socialAPI.getFeed({ mode: feedMode });
      const releasePromise = user ? releasesAPI.getAll(undefined, true, 100).catch(() => ({ data: [] })) : Promise.resolve({ data: [] });
      const verificationPromise = user ? verificationAPI.getMine().catch(() => ({ data: null })) : Promise.resolve({ data: null });
      const statusPromise = user ? socialAPI.getMyStatus().catch(() => ({ data: null })) : Promise.resolve({ data: null });
      const reasonsPromise = socialAPI.getReportReasons().catch(() => ({ data: { items: [] } }));
      const suggestionsPromise = socialAPI.getSuggestions({ limit: 6 }).catch(() => ({ data: { items: [] } }));
      const [feedRes, releaseRes, verificationRes, statusRes, reasonsRes, suggestionsRes] = await Promise.all([
        feedPromise,
        releasePromise,
        verificationPromise,
        statusPromise,
        reasonsPromise,
        suggestionsPromise,
      ]);
      if (requestId !== loadRequestId.current) return;
      setPosts(feedRes.data?.items || []);
      setReleases(Array.isArray(releaseRes.data) ? releaseRes.data : []);
      setVerification(verificationRes.data);
      setMyStatus(statusRes.data);
      setSuggestedUsers(suggestionsRes.data?.items || []);
      setReportReasons(reasonsRes.data?.items || []);
      const profileData = statusRes.data?.profile || null;
      setSocialProfile(profileData);
      setSocialProfileForm(toSocialProfileForm(profileData));
      setError('');
    } catch (err) {
      if (requestId !== loadRequestId.current) return;
      setError(getApiErrorMessage(err, `Could not load ${SOCIAL_PRODUCT_NAME}.`));
    } finally {
      if (requestId === loadRequestId.current) setLoading(false);
    }
  }, [feedMode, user]);
  latestLoad.current = load;

  useEffect(() => {
    load();
  }, [load]);

  const loadBookmarks = useCallback(async () => {
    const requestId = ++bookmarkRequestId.current;
    if (!user) {
      setBookmarks([]);
      setLoadingBookmarks(false);
      return;
    }
    setLoadingBookmarks(true);
    try {
      const { data } = await socialAPI.getBookmarks();
      if (requestId !== bookmarkRequestId.current) return;
      setBookmarks(data?.items || []);
    } catch (err) {
      if (requestId !== bookmarkRequestId.current) return;
      setError(getApiErrorMessage(err, 'Could not load bookmarks.'));
    } finally {
      if (requestId === bookmarkRequestId.current) setLoadingBookmarks(false);
    }
  }, [user]);

  useEffect(() => {
    if (section === 'bookmarks') loadBookmarks();
  }, [loadBookmarks, section]);

  useEffect(() => {
    if (!user || section !== 'notifications') return;
    socialAPI.getNotifications().then(({ data }) => {
      setNotifications(data?.items || []);
      if (data?.unread_count) socialAPI.markNotificationsRead().catch(() => {});
    }).catch((err) => setError(getApiErrorMessage(err, 'Could not load notifications.')));
  }, [section, user]);

  const loadSafetyLists = useCallback(() => {
    if (!user) return;
    socialAPI.getSafetyLists().then(({ data }) => setSafetyLists(data || { blocked: [], muted: [] })).catch((err) => setError(getApiErrorMessage(err, 'Could not load safety settings.')));
  }, [user]);

  useEffect(() => { if (section === 'safety') loadSafetyLists(); }, [loadSafetyLists, section]);

  const liveReleases = useMemo(
    () => releases.filter((release) => ['approved', 'distributed', 'live'].includes(String(release.status || '').toLowerCase())),
    [releases],
  );

  const railReleases = useMemo(() => {
    const seen = new Set();
    const items = [];
    posts.forEach((entry) => {
      const item = entry?.reposted_post || entry?.original_post || entry;
      const release = item?.release;
      const key = release?.id || release?.smart_link_url || release?.title;
      if (!release || !key || seen.has(key)) return;
      seen.add(key);
      items.push(release);
    });
    liveReleases.forEach((release) => {
      const key = release?.id || release?.smart_link_url || release?.title;
      if (!key || seen.has(key)) return;
      seen.add(key);
      items.push(release);
    });
    return items;
  }, [liveReleases, posts]);

  const profileStats = useMemo(() => {
    const ownPosts = myStatus?.posts || [];
    const ownComments = myStatus?.comments || [];
    return {
      posts: (myStatus?.published_posts || ownPosts.filter(isPublishedContent)).filter((item) => !['instant', 'story'].includes(item.post_type)).length,
      replies: ownComments.filter(isPublishedContent).length,
    };
  }, [myStatus]);

  const socialSuspension = myStatus?.social_suspension || null;
  const postCharacterLimit = normalizePostCharacterLimit(verification?.post_character_limit);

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

  const chooseSection = (nextSection) => {
    const item = navigation.find((entry) => entry.key === nextSection);
    if (item?.requiresAuth && !user) {
      setError(`Log in to use that part of ${SOCIAL_PRODUCT_NAME}.`);
      return;
    }
    setSection(nextSection);
    setError('');
  };

  const focusComposer = (post = null) => {
    if (!user) {
      setError('Log in to post.');
      return;
    }
    setSection('home');
    setQuotePost(post);
    setPostForm((current) => ({ ...current, quote_post_id: post?.id || '' }));
    window.setTimeout(() => composerRef.current?.focus(), 50);
  };

  const updatePostCollections = (postId, change) => {
    setPosts((current) => applyPostChange(current, postId, change));
    setBookmarks((current) => applyPostChange(current, postId, change));
    setSearchResults((current) => ({ ...current, posts: applyPostChange(current.posts, postId, change) }));
  };

  const submitPost = async (event) => {
    event.preventDefault();
    const actionViewerId = viewerId;
    setMessage('');
    setError('');
    const body = postForm.body.trim();
    if (!body) {
      setError(quotePost ? 'Add a comment to your quote.' : 'Write something before posting.');
      return;
    }
    if (body.length > postCharacterLimit) {
      setError(`Posts can be up to ${postCharacterLimit.toLocaleString()} characters for your membership.`);
      return;
    }
    setSubmittingPost(true);
    try {
      const { data } = await socialAPI.createPost({
        ...postForm,
        body,
        release_id: postForm.release_id || undefined,
        media_url: postForm.media_url || undefined,
        link_url: postForm.link_url.trim() || undefined,
        quote_post_id: quotePost?.id || undefined,
      });
      if (viewerIdRef.current !== actionViewerId) return;
      setPostForm(emptyPost);
      setQuotePost(null);
      setMessage(submissionMessage(data?.post));
      await latestLoad.current();
    } catch (err) {
      if (viewerIdRef.current === actionViewerId) setError(getApiErrorMessage(err, 'Could not submit post.'));
    } finally {
      if (viewerIdRef.current === actionViewerId) setSubmittingPost(false);
    }
  };

  const uploadPostImage = async (file) => {
    if (!file) return;
    const actionViewerId = viewerId;
    setUploadingPostMedia(true);
    setError('');
    try {
      const { data } = await socialAPI.uploadStoryMedia(file);
      if (viewerIdRef.current !== actionViewerId) return;
      setPostForm((current) => ({ ...current, media_url: data?.media_url || '' }));
    } catch (err) {
      if (viewerIdRef.current === actionViewerId) setError(getApiErrorMessage(err, 'Could not upload that image.'));
    } finally {
      if (viewerIdRef.current === actionViewerId) setUploadingPostMedia(false);
    }
  };

  const likePost = async (post) => {
    if (!user) return setError('Log in to like posts.');
    const actionViewerId = viewerId;
    const liked = Boolean(post.viewer_liked);
    try {
      const changed = await runActionOnce(`${actionViewerId}:like:${post.id}`, async () => {
        if (liked) await socialAPI.unlikePost(post.id);
        else await socialAPI.likePost(post.id);
      });
      if (!changed || viewerIdRef.current !== actionViewerId) return;
      updatePostCollections(post.id, (item) => ({ viewer_liked: !liked, like_count: Math.max(0, Number(item.like_count || 0) + (liked ? -1 : 1)) }));
    } catch (err) {
      if (viewerIdRef.current === actionViewerId) setError(getApiErrorMessage(err, 'Could not update this like.'));
    }
  };

  const bookmarkPost = async (post) => {
    if (!user) return setError('Log in to bookmark posts.');
    const actionViewerId = viewerId;
    const bookmarked = Boolean(post.viewer_bookmarked);
    try {
      const changed = await runActionOnce(`${actionViewerId}:bookmark:${post.id}`, async () => {
        if (bookmarked) await socialAPI.unbookmarkPost(post.id);
        else await socialAPI.bookmarkPost(post.id);
      });
      if (!changed || viewerIdRef.current !== actionViewerId) return;
      updatePostCollections(post.id, () => ({ viewer_bookmarked: !bookmarked }));
      if (bookmarked && section === 'bookmarks') setBookmarks((current) => current.filter((item) => item.id !== post.id));
    } catch (err) {
      if (viewerIdRef.current === actionViewerId) setError(getApiErrorMessage(err, 'Could not update this bookmark.'));
    }
  };

  const repostPost = async (post) => {
    if (!user) return setError('Log in to repost.');
    const actionViewerId = viewerId;
    const reposted = Boolean(post.viewer_reposted);
    try {
      const changed = await runActionOnce(`${actionViewerId}:repost:${post.id}`, async () => {
        if (reposted) await socialAPI.unrepostPost(post.id);
        else await socialAPI.repostPost(post.id);
      });
      if (!changed || viewerIdRef.current !== actionViewerId) return;
      updatePostCollections(post.id, (item) => ({ viewer_reposted: !reposted, repost_count: Math.max(0, Number(item.repost_count || 0) + (reposted ? -1 : 1)) }));
    } catch (err) {
      if (viewerIdRef.current === actionViewerId) setError(getApiErrorMessage(err, 'Could not update this repost.'));
    }
  };

  const followUser = async (person) => {
    if (!user) return setError('Log in to follow people.');
    const actionViewerId = viewerId;
    const following = Boolean(person.viewer_following);
    try {
      const changed = await runActionOnce(`${actionViewerId}:follow:${person.id}`, async () => {
        if (following) await socialAPI.unfollowUser(person.id);
        else await socialAPI.followUser(person.id);
      });
      if (!changed || viewerIdRef.current !== actionViewerId) return;
      const updatePerson = (item) => item.id === person.id ? {
        ...item,
        viewer_following: !following,
        follower_count: Math.max(0, Number(item.follower_count || 0) + (following ? -1 : 1)),
      } : item;
      setSuggestedUsers((current) => current.map(updatePerson));
      setSearchResults((current) => ({ ...current, users: current.users.map(updatePerson) }));
      if (feedMode === 'following') await latestLoad.current();
    } catch (err) {
      if (viewerIdRef.current === actionViewerId) setError(getApiErrorMessage(err, 'Could not update this follow.'));
    }
  };

  const runSearch = async (event) => {
    event?.preventDefault();
    const requestId = ++searchRequestId.current;
    const q = searchTerm.trim();
    setSection('explore');
    if (q.length < 2) {
      setSearching(false);
      setLastSearchTerm('');
      setSearchResults({ users: [], artists: [], posts: [] });
      return;
    }
    setLastSearchTerm(q);
    setSearching(true);
    setError('');
    try {
      const { data } = await socialAPI.search({ q, limit: 30 });
      if (requestId !== searchRequestId.current) return;
      setSearchResults({ users: data?.users || [], artists: data?.artists || [], posts: data?.posts || [] });
    } catch (err) {
      if (requestId !== searchRequestId.current) return;
      setError(getApiErrorMessage(err, `Could not search ${SOCIAL_PRODUCT_NAME}.`));
    } finally {
      if (requestId === searchRequestId.current) setSearching(false);
    }
  };

  const saveProfile = async (event) => {
    event.preventDefault();
    const actionViewerId = viewerId;
    setSavingProfile(true);
    setError('');
    try {
      const payload = Object.fromEntries(Object.entries(socialProfileForm).map(([key, value]) => [key, String(value || '').trim()]));
      const { data } = await socialAPI.updateMyProfile(payload);
      if (viewerIdRef.current !== actionViewerId) return;
      setSocialProfile(data);
      setSocialProfileForm(toSocialProfileForm(data));
      setMessage('Profile updated.');
      await latestLoad.current();
    } catch (err) {
      if (viewerIdRef.current === actionViewerId) setError(getApiErrorMessage(err, 'Could not update your profile.'));
    } finally {
      if (viewerIdRef.current === actionViewerId) setSavingProfile(false);
    }
  };

  const uploadProfileImage = async (kind, file) => {
    if (!file) return;
    const actionViewerId = viewerId;
    setUploadingProfileImage(kind);
    setError('');
    try {
      const { data } = await socialAPI.uploadProfileImage(file, kind);
      if (viewerIdRef.current !== actionViewerId) return;
      const nextProfile = data?.profile || null;
      if (nextProfile) {
        setSocialProfile(nextProfile);
        setSocialProfileForm(toSocialProfileForm(nextProfile));
      }
      setMessage(kind === 'banner' ? 'Header photo updated.' : 'Profile photo updated.');
    } catch (err) {
      if (viewerIdRef.current === actionViewerId) setError(getApiErrorMessage(err, 'Could not upload that profile image.'));
    } finally {
      if (viewerIdRef.current === actionViewerId) setUploadingProfileImage('');
    }
  };

  const openReport = (post) => {
    if (!user) return setError('Log in to report content.');
    setReportDraft({ post, reason: reportReasons[0]?.id || 'other', details: '' });
  };

  const editPost = async (post) => {
    const body = window.prompt('Edit your post', post.body || '');
    if (body == null || !body.trim() || body.trim() === post.body) return;
    try {
      const { data } = await socialAPI.updatePost(post.id, { body: body.trim() });
      updatePostCollections(post.id, () => data?.post || { body: body.trim(), edited_at: new Date().toISOString() });
      setMessage(data?.message || 'Post updated.');
      await latestLoad.current();
    } catch (err) { setError(getApiErrorMessage(err, 'Could not edit this post.')); }
  };

  const deletePost = async (post) => {
    if (!window.confirm('Delete this post? This cannot be undone.')) return;
    try {
      await socialAPI.deletePost(post.id);
      setPosts((current) => current.filter((item) => item.id !== post.id && item.reposted_post?.id !== post.id && item.original_post?.id !== post.id));
      setBookmarks((current) => current.filter((item) => item.id !== post.id));
      setMessage('Post deleted.');
    } catch (err) { setError(getApiErrorMessage(err, 'Could not delete this post.')); }
  };

  const submitReport = async (event) => {
    event.preventDefault();
    if (submittingReport || !reportDraft.post?.id) return;
    const actionViewerId = viewerId;
    setSubmittingReport(true);
    try {
      await socialAPI.reportPost(reportDraft.post.id, { reason: reportDraft.reason, details: reportDraft.details.trim() || undefined });
      if (viewerIdRef.current !== actionViewerId) return;
      setReportDraft({ post: null, reason: '', details: '' });
      setMessage('Report sent to the moderation team.');
    } catch (err) {
      if (viewerIdRef.current === actionViewerId) setError(getApiErrorMessage(err, 'Could not report this post.'));
    } finally {
      if (viewerIdRef.current === actionViewerId) setSubmittingReport(false);
    }
  };

  const postCardProps = { onLike: likePost, onBookmark: bookmarkPost, onRepost: repostPost, onQuote: focusComposer, onReport: openReport, onEdit: editPost, onDelete: deletePost };

  return (
    <div className="min-h-screen bg-[#050505] bg-[radial-gradient(circle_at_12%_0%,rgba(255,255,255,0.055),transparent_34rem)] font-sans text-[#f5f5f5] antialiased selection:bg-white/20">
      <div className="mx-auto grid min-h-screen max-w-[1320px] lg:grid-cols-[280px_minmax(0,610px)] xl:grid-cols-[280px_minmax(0,610px)_370px] xl:gap-x-5">
        <LeftNavigation section={section} chooseSection={chooseSection} user={user} socialProfile={socialProfile} onPost={() => focusComposer()} />

        <main className="min-h-[100dvh] min-w-0 border-x border-[#2a2a2a] bg-[#0a0a0a]/85 pb-[calc(5rem+env(safe-area-inset-bottom))] shadow-[0_0_70px_rgba(0,0,0,0.16)] lg:pb-0">
          <MobileBrand user={user} socialProfile={socialProfile} chooseSection={chooseSection} />
          {section === 'home' ? (
            <HomeTimeline
              feedMode={feedMode}
              setFeedMode={setFeedMode}
              posts={posts}
              loading={loading}
              user={user}
              socialProfile={socialProfile}
              postForm={postForm}
              setPostForm={setPostForm}
              quotePost={quotePost}
              setQuotePost={setQuotePost}
              liveReleases={liveReleases}
              submitPost={submitPost}
              submittingPost={submittingPost}
              uploadPostImage={uploadPostImage}
              uploadingPostMedia={uploadingPostMedia}
              composerRef={composerRef}
              socialSuspension={socialSuspension}
              postCharacterLimit={postCharacterLimit}
              postCardProps={postCardProps}
            />
          ) : null}

          {section === 'explore' ? <ExploreView searchTerm={searchTerm} lastSearchTerm={lastSearchTerm} setSearchTerm={setSearchTerm} runSearch={runSearch} searching={searching} results={searchResults} postCardProps={postCardProps} suggestedUsers={suggestedUsers} onFollow={followUser} user={user} /> : null}
          {section === 'bookmarks' ? <BookmarksView handle={socialProfile?.handle} loading={loadingBookmarks} posts={bookmarks} postCardProps={postCardProps} /> : null}
          {section === 'profile' ? (loading ? <TimelineLoader /> : socialProfile ? <ProfileView user={user} profile={socialProfile} form={socialProfileForm} setForm={setSocialProfileForm} stats={profileStats} status={myStatus} verification={verification} saving={savingProfile} saveProfile={saveProfile} uploadProfileImage={uploadProfileImage} uploadingProfileImage={uploadingProfileImage} socialSuspension={socialSuspension} postCardProps={postCardProps} /> : <EmptyState icon={UserCircle} title="Profile unavailable" body="Your social profile could not be loaded. Refresh the page before making profile changes." />) : null}
          {section === 'verification' ? <VerificationView verification={verification} /> : null}
          {section === 'notifications' ? <NotificationsView items={notifications} /> : null}
          {section === 'safety' ? <SafetyView lists={safetyLists} refresh={loadSafetyLists} setError={setError} /> : null}
        </main>

        <RightRail searchTerm={searchTerm} setSearchTerm={setSearchTerm} runSearch={runSearch} suggestedUsers={suggestedUsers} liveReleases={railReleases} onFollow={followUser} user={user} />
      </div>

      <MobileNavigation section={section} chooseSection={chooseSection} onPost={() => focusComposer()} />

      {(message || error) ? <Toast message={message} error={error} onClose={() => { setMessage(''); setError(''); }} /> : null}
      {reportDraft.post ? <ReportModal draft={reportDraft} setDraft={setReportDraft} reasons={reportReasons} submit={submitReport} submitting={submittingReport} /> : null}
    </div>
  );
}

function LeftNavigation({ section, chooseSection, user, socialProfile, onPost }) {
  const name = getDisplayName(socialProfile, user);
  return (
    <aside className="sticky top-0 hidden h-screen flex-col px-3 py-4 pr-5 lg:flex">
      <button type="button" onClick={() => chooseSection('home')} className="mb-5 flex w-full rounded-2xl p-2 text-left transition-colors hover:bg-[#171717] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d4d4d4]" aria-label={`${SOCIAL_PRODUCT_NAME} home`}>
        <SocialBrandLockup />
      </button>
      <nav className="space-y-1">
        {navigation.map(({ key, label, icon: Icon }) => (
          <button key={key} type="button" onClick={() => chooseSection(key)} aria-current={section === key ? 'page' : undefined} className={`group flex w-full items-center gap-4 rounded-xl border px-4 py-3 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d4d4d4] ${section === key ? 'border-[#3a3a3a]/25 bg-[#3a3a3a]/[0.12] text-white' : 'border-transparent text-[#d4d4d4] hover:bg-[#171717] hover:text-white'}`}>
            <Icon className={`h-6 w-6 ${section === key ? 'stroke-[2.6] text-[#d4d4d4]' : ''}`} />
            <span className={`text-[17px] ${section === key ? 'font-bold' : 'font-medium'}`}>{label}</span>
          </button>
        ))}
        <Link to="/dashboard" className="group flex items-center gap-4 rounded-xl border border-transparent px-4 py-3 text-[#d4d4d4] hover:bg-[#171717] hover:text-white">
          <LayoutDashboard className="h-6 w-6" />
          <span className="text-[17px] font-medium">TRB Dashboard</span>
        </Link>
      </nav>
      <Button type="button" onClick={onPost} className="mt-5 h-[50px] rounded-xl bg-gradient-to-r from-[#3a3a3a] to-[#525252] text-base font-bold text-white shadow-[0_12px_30px_rgba(0,0,0,0.24)] transition-all hover:-translate-y-0.5 hover:from-[#525252] hover:to-[#666666]">Share to {SOCIAL_PRODUCT_NAME}</Button>
      <button type="button" onClick={() => user ? chooseSection('profile') : window.location.assign('/login')} className="mb-2 mt-auto flex w-full items-center gap-3 rounded-xl border border-transparent p-3 text-left transition-colors hover:border-[#2a2a2a] hover:bg-[#171717] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d4d4d4]">
        <Avatar src={getProfileImage(socialProfile, user)} name={name} className="h-10 w-10" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold">{user ? name : 'Guest'}</p>
          <p className="truncate text-sm text-[#8a8a8a]">{user ? (getHandle(socialProfile?.handle) || 'Set a handle') : `Browse ${SOCIAL_PRODUCT_NAME}`}</p>
        </div>
      </button>
    </aside>
  );
}

function MobileBrand({ user, socialProfile, chooseSection }) {
  return (
    <div className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[#2a2a2a] bg-[#0a0a0a]/92 px-4 backdrop-blur-xl lg:hidden">
      <button type="button" onClick={() => user ? chooseSection('profile') : window.location.assign('/login')} aria-label={user ? 'Open profile' : 'Log in'}><Avatar src={getProfileImage(socialProfile, user)} name={getDisplayName(socialProfile, user)} className="h-8 w-8" /></button>
      <SocialBrandLockup compact hideSubtitle />
      <Link to="/dashboard" aria-label="Open dashboard" className="rounded-full p-2 text-gray-300 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d4d4d4]"><LayoutDashboard className="h-5 w-5" /></Link>
    </div>
  );
}

const socialRouteLinks = {
  home: '/social',
  explore: '/social?view=explore',
  bookmarks: '/social?view=bookmarks',
  profile: '/social?view=profile',
  verification: '/social/verification',
  notifications: '/social?view=notifications',
  safety: '/social?view=safety',
};

export function SocialRouteShell({ children, user, activeKey = '' }) {
  const accountName = getDisplayName(null, user);
  const routeFor = (item) => item.requiresAuth && !user ? '/login' : socialRouteLinks[item.key];

  return (
    <div className="min-h-screen bg-[#050505] bg-[radial-gradient(circle_at_12%_0%,rgba(255,255,255,0.055),transparent_34rem)] font-sans text-[#f5f5f5] antialiased selection:bg-white/20">
      <div className="mx-auto grid min-h-screen max-w-[1320px] lg:grid-cols-[280px_minmax(0,610px)] xl:grid-cols-[280px_minmax(0,610px)_370px] xl:gap-x-5">
        <aside className="sticky top-0 hidden h-screen flex-col px-3 py-4 pr-5 lg:flex">
          <Link to="/social" className="mb-5 flex w-full rounded-2xl p-2 transition-colors hover:bg-[#171717] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d4d4d4]" aria-label={`${SOCIAL_PRODUCT_NAME} home`}>
            <SocialBrandLockup />
          </Link>
          <nav aria-label="Social navigation" className="space-y-1">
            {navigation.map((item) => {
              const Icon = item.icon;
              const active = activeKey === item.key;
              return (
                <Link key={item.key} to={routeFor(item)} aria-current={active ? 'page' : undefined} className={`group flex items-center gap-4 rounded-xl border px-4 py-3 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d4d4d4] ${active ? 'border-[#3a3a3a]/25 bg-[#3a3a3a]/[0.12] text-white' : 'border-transparent text-[#d4d4d4] hover:bg-[#171717] hover:text-white'}`}>
                  <Icon className={`h-6 w-6 ${active ? 'stroke-[2.6] text-[#d4d4d4]' : ''}`} />
                  <span className={`text-[17px] ${active ? 'font-bold' : 'font-medium'}`}>{item.label}</span>
                </Link>
              );
            })}
            <Link to="/dashboard" className="group flex items-center gap-4 rounded-xl border border-transparent px-4 py-3 text-[#d4d4d4] transition-colors hover:bg-[#171717] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d4d4d4]">
              <LayoutDashboard className="h-6 w-6" />
              <span className="text-[17px] font-medium">TRB Dashboard</span>
            </Link>
          </nav>
          <Link to={user ? '/social' : '/login'} className="mt-5 flex h-[50px] items-center justify-center rounded-xl bg-gradient-to-r from-[#3a3a3a] to-[#525252] text-base font-bold text-white shadow-[0_12px_30px_rgba(0,0,0,0.24)] transition-all hover:-translate-y-0.5 hover:from-[#525252] hover:to-[#666666] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">Share to {SOCIAL_PRODUCT_NAME}</Link>
          <Link to={user ? '/social?view=profile' : '/login'} className="mb-2 mt-auto flex items-center gap-3 rounded-xl border border-transparent p-3 transition-colors hover:border-[#2a2a2a] hover:bg-[#171717] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d4d4d4]">
            <Avatar src={getProfileImage(null, user)} name={accountName} className="h-10 w-10" />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold">{user ? accountName : 'Guest'}</p>
              <p className="truncate text-sm text-[#8a8a8a]">{user ? (getHandle(user?.social_handle) || 'Open profile') : `Browse ${SOCIAL_PRODUCT_NAME}`}</p>
            </div>
          </Link>
        </aside>

        <main className="min-h-[100dvh] min-w-0 border-[#2a2a2a] bg-[#0a0a0a]/85 pb-[calc(5rem+env(safe-area-inset-bottom))] shadow-[0_0_70px_rgba(0,0,0,0.16)] sm:border-x lg:pb-0">
          {children}
        </main>

        <aside className="sticky top-0 hidden h-screen overflow-y-auto px-5 py-4 xl:block">
          <Link to="/social?view=explore" className="flex h-11 items-center gap-3 rounded-xl border border-[#2a2a2a] bg-[#111111] px-4 text-[15px] text-[#8a8a8a] transition-colors hover:border-[#3a3a3a] hover:bg-[#171717] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d4d4d4]">
            <Search className="h-5 w-5" />
            Search
          </Link>
          <section className="mt-4 overflow-hidden rounded-2xl border border-[#303030] bg-gradient-to-br from-[#151515] via-[#0e0e0e] to-[#0a0a0a] shadow-[0_18px_50px_rgba(0,0,0,0.2)]">
            <div className="border-b border-[#2a2a2a] p-4"><SocialBrandLockup compact /></div>
            <p className="px-4 pb-4 pt-3 text-sm leading-5 text-[#b3b3b3]">Where independent music shares the work behind every release.</p>
            <Link to="/social" className="block border-t border-[#2a2a2a] px-4 py-3 text-sm font-semibold text-[#d4d4d4] transition-colors hover:bg-[#3a3a3a]/10">Back to the timeline</Link>
          </section>
          <section className="mt-4 rounded-2xl border border-[#2a2a2a] bg-[#111111] p-4">
            <div className="flex items-center gap-2"><Music2 className="h-5 w-5 text-[#d4d4d4]" /><h2 className="text-lg font-extrabold">Built for music credits</h2></div>
            <p className="mt-2 text-sm leading-5 text-[#a3a3a3]">Follow artists, labels, and the people behind the release—not just the noise around it.</p>
            <Link to="/social/verification" className="mt-3 inline-block text-sm font-semibold text-[#d4d4d4] hover:underline">Learn about music badges</Link>
          </section>
          <p className="mt-4 px-3 text-xs leading-5 text-gray-600"><Link to="/community-guidelines" className="hover:underline">Community Guidelines</Link> · <Link to="/privacy" className="hover:underline">Privacy</Link> · <Link to="/terms" className="hover:underline">Terms</Link><br />© {new Date().getFullYear()} The Record Base</p>
        </aside>
      </div>

      <nav aria-label="Social navigation" className="fixed inset-x-0 bottom-0 z-40 flex min-h-[calc(4rem+env(safe-area-inset-bottom))] items-start justify-around border-t border-[#2a2a2a] bg-[#0a0a0a]/95 pb-[env(safe-area-inset-bottom)] pt-1 backdrop-blur-xl lg:hidden">
        {navigation.map((item) => {
          const Icon = item.icon;
          const active = activeKey === item.key;
          return <Link key={item.key} to={routeFor(item)} aria-label={item.label} aria-current={active ? 'page' : undefined} className={`relative rounded-xl p-2.5 transition-colors hover:bg-[#171717] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d4d4d4] ${active ? 'text-[#d4d4d4]' : 'text-[#8a8a8a]'}`}><Icon className={`h-6 w-6 ${active ? 'stroke-[2.8]' : ''}`} />{active ? <span className="absolute inset-x-3 -top-1 h-0.5 rounded-full bg-[#3a3a3a]" /> : null}</Link>;
        })}
        <Link to={user ? '/social' : '/login'} aria-label="Create post" className="rounded-xl bg-gradient-to-br from-[#3a3a3a] to-[#525252] p-2.5 text-white shadow-lg shadow-[#3a3a3a]/25 transition-transform hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"><Feather className="h-5 w-5" /></Link>
      </nav>
    </div>
  );
}

function HomeTimeline({ feedMode, setFeedMode, posts, loading, user, socialProfile, postForm, setPostForm, quotePost, setQuotePost, liveReleases, submitPost, submittingPost, uploadPostImage, uploadingPostMedia, composerRef, socialSuspension, postCharacterLimit, postCardProps }) {
  return (
    <>
      <header className="sticky top-14 z-20 border-b border-[#2a2a2a] bg-[#0a0a0a]/88 backdrop-blur-xl lg:top-0">
        <div className="hidden items-center justify-between px-4 py-3 lg:flex"><div><p className="font-unbounded text-lg font-bold tracking-tight text-white">The Timeline</p><p className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#8a8a8a]">Music in motion</p></div><Music2 className="h-5 w-5 text-[#d4d4d4]" /></div>
        <div className="grid grid-cols-2">
          {[['for_you', 'For you'], ['following', 'Following']].map(([key, label]) => (
            <button key={key} type="button" onClick={() => setFeedMode(key)} role="tab" aria-selected={feedMode === key} className="relative h-[50px] text-sm font-semibold text-[#8a8a8a] transition-colors hover:bg-[#171717]/70 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#d4d4d4]">
              <span className={feedMode === key ? 'text-white' : ''}>{label}</span>
              {feedMode === key ? <span className="absolute bottom-0 left-1/2 h-1 w-10 -translate-x-1/2 rounded-full bg-gradient-to-r from-[#3a3a3a] to-[#d4d4d4]" /> : null}
            </button>
          ))}
        </div>
      </header>

      {user ? (
        <PostComposer
          user={user}
          socialProfile={socialProfile}
          form={postForm}
          setForm={setPostForm}
          quotePost={quotePost}
          setQuotePost={setQuotePost}
          releases={liveReleases}
          submit={submitPost}
          submitting={submittingPost}
          uploadImage={uploadPostImage}
          uploadingImage={uploadingPostMedia}
          composerRef={composerRef}
          disabled={socialSuspension?.active}
          postCharacterLimit={postCharacterLimit}
        />
      ) : (
        <div className="border-b border-[#2a2a2a] bg-gradient-to-r from-[#3a3a3a]/15 via-[#151515] to-transparent px-5 py-6">
          <p className="font-unbounded text-lg font-bold text-white">Get closer to the release.</p>
          <p className="mt-1 text-sm text-[#a3a3a3]">Join {SOCIAL_PRODUCT_NAME} to follow artists and labels, share music, and save the posts that matter.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link to="/social/signup"><Button className="rounded-xl bg-white font-bold text-black hover:bg-[#d7dbdc]">Create account</Button></Link>
            <Link to="/login" state={{ from: { pathname: '/social' } }}><Button variant="outline" className="rounded-xl border-[#3a3a3a] bg-transparent font-bold text-white hover:bg-white/10"><LogIn className="mr-2 h-4 w-4" />Log in</Button></Link>
          </div>
        </div>
      )}

      {loading ? <TimelineLoader /> : posts.length ? posts.map((post) => <SocialPostCard key={`${post.id}-${post.reposted_by?.id || ''}`} post={post} {...postCardProps} />) : (
        <EmptyState
          icon={feedMode === 'following' ? Users : Sparkles}
          title={feedMode === 'following' ? 'Follow people to build your timeline' : 'The timeline is quiet'}
          body={feedMode === 'following' ? 'Posts and reposts from accounts you follow will show up here.' : 'Live posts from Record Base artists, labels, and creators will appear here.'}
        />
      )}
    </>
  );
}

function PostComposer({ user, socialProfile, form, setForm, quotePost, setQuotePost, releases, submit, submitting, uploadImage, uploadingImage, composerRef, disabled, postCharacterLimit }) {
  const [showLink, setShowLink] = useState(false);
  const [showRelease, setShowRelease] = useState(false);
  const imageInput = useRef(null);
  const name = getDisplayName(socialProfile, user);
  const remaining = postCharacterLimit - form.body.length;
  const canPost = form.body.trim() && remaining >= 0 && !submitting && !disabled;

  return (
    <form onSubmit={submit} className="border-b border-[#2f3336] px-4 py-3 transition-colors focus-within:bg-white/[0.012]">
      <div className="flex gap-3">
        <Avatar src={getProfileImage(socialProfile, user)} name={name} className="h-12 w-12" />
        <div className="min-w-0 flex-1">
          <Textarea
            ref={composerRef}
            id="social-composer"
            disabled={disabled}
            value={form.body}
            onChange={(event) => setForm((current) => ({ ...current, body: event.target.value }))}
            maxLength={postCharacterLimit}
            placeholder={disabled ? 'Posting is unavailable while this account is suspended.' : 'Share what you’re making, releasing, or hearing…'}
            className="min-h-[88px] resize-none border-0 bg-transparent px-0 py-2 text-xl leading-7 text-white shadow-none placeholder:text-gray-500 focus-visible:ring-0"
            aria-label="Post text"
          />

          {quotePost ? <ComposerQuote post={quotePost} onRemove={() => { setQuotePost(null); setForm((current) => ({ ...current, quote_post_id: '' })); }} /> : null}
          {form.media_url ? <div className="relative mt-3 overflow-hidden rounded-2xl border border-[#2f3336]"><img src={form.media_url} alt="Post upload preview" className="max-h-96 w-full object-cover" /><button type="button" aria-label="Remove uploaded image" onClick={() => setForm((current) => ({ ...current, media_url: '' }))} className="absolute right-2 top-2 rounded-full bg-black/75 p-2 transition-colors hover:bg-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"><X className="h-4 w-4" /></button></div> : null}

          {showLink ? <Input aria-label="Link to attach" value={form.link_url} onChange={(event) => setForm((current) => ({ ...current, link_url: event.target.value }))} placeholder="Paste a link" className="mt-3 border-[#2f3336] bg-transparent text-white" /> : null}
          {showRelease ? <select aria-label="Release to attach" value={form.release_id} onChange={(event) => setForm((current) => ({ ...current, release_id: event.target.value }))} className="mt-3 w-full rounded-xl border border-[#2f3336] bg-black px-3 py-2.5 text-sm text-white"><option value="">Attach a live release</option>{releases.map((release) => <option key={release.id} value={release.id}>{release.title}</option>)}</select> : null}

          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-semibold">
            <span className="inline-flex items-center gap-1.5 text-[#d4d4d4]"><Globe2 className="h-4 w-4" />Everyone can reply</span>
            <span className="inline-flex items-center gap-1.5 text-gray-500" title="Posts matching blocked keywords are removed automatically."><ShieldCheck className="h-4 w-4" />Publishes instantly</span>
            <Link to="/community-guidelines" className="text-gray-500 underline-offset-2 hover:text-[#d4d4d4] hover:underline">Posting rules</Link>
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-[#2f3336] pt-3">
            <div className="flex items-center text-[#d4d4d4]">
              <input ref={imageInput} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => uploadImage(event.target.files?.[0])} />
              <ComposerButton label="Add image" onClick={() => imageInput.current?.click()} disabled={disabled || uploadingImage} icon={uploadingImage ? Loader2 : ImageIcon} spinning={uploadingImage} />
              <ComposerButton label="Add link" onClick={() => setShowLink((current) => !current)} disabled={disabled} icon={LinkIcon} />
              <ComposerButton label="Attach release" onClick={() => setShowRelease((current) => !current)} disabled={disabled} icon={Music2} />
            </div>
            <div className="flex items-center gap-3">
              <span aria-live="polite" className={`text-xs tabular-nums ${remaining < 0 ? 'text-red-400' : remaining < 20 ? 'text-amber-300' : 'text-gray-500'}`}>{remaining}</span>
              <Button type="submit" disabled={!canPost} className="h-9 rounded-xl bg-gradient-to-r from-[#3a3a3a] to-[#525252] px-5 font-bold text-white hover:from-[#525252] hover:to-[#666666] disabled:opacity-50">{submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Share'}</Button>
            </div>
          </div>
        </div>
      </div>
    </form>
  );
}

function ComposerButton({ label, onClick, disabled, icon: Icon, spinning = false }) {
  return <button type="button" onClick={onClick} disabled={disabled} title={label} aria-label={label} className="flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-[#d4d4d4]/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d4d4d4] disabled:opacity-40"><Icon className={`h-5 w-5 ${spinning ? 'animate-spin' : ''}`} /></button>;
}

function ComposerQuote({ post, onRemove }) {
  return (
    <div className="relative mt-2 rounded-2xl border border-[#2f3336] p-3 pr-10">
      <button type="button" aria-label="Remove quoted post" onClick={onRemove} className="absolute right-2 top-2 rounded-full p-1 text-gray-400 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d4d4d4]"><X className="h-4 w-4" /></button>
      <div className="flex items-center gap-2 text-sm"><span className="font-bold">{post.author?.name || post.author_name || 'Record Base Artist'}</span>{post.author?.verified ? <VerifiedBadge type={post.author.verification_type} size="sm" /> : null}<AffiliationBadges affiliations={post.author?.affiliations} size="sm" />{post.author?.handle ? <span className="text-gray-500">{getHandle(post.author.handle)}</span> : null}</div>
      <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-sm text-gray-300">{post.body}</p>
    </div>
  );
}

function ExploreView({ searchTerm, lastSearchTerm, setSearchTerm, runSearch, searching, results, postCardProps, suggestedUsers, onFollow, user }) {
  const hasResults = results.users.length || results.artists.length || results.posts.length;
  return (
    <>
      <header className="sticky top-14 z-20 border-b border-[#2a2a2a] bg-[#0a0a0a]/92 p-3 backdrop-blur-xl lg:top-0">
        <form onSubmit={runSearch} className="relative"><Search className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#8a8a8a]" /><Input aria-label={`Search ${SOCIAL_PRODUCT_NAME}`} value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} placeholder="Search artists, labels, releases, and posts" className="h-11 rounded-xl border border-[#2a2a2a] bg-[#111111] pl-12 text-white focus-visible:border-[#d4d4d4] focus-visible:ring-0" /></form>
      </header>
      {searching ? <TimelineLoader /> : hasResults ? (
        <>
          {results.users.length ? <section className="border-b border-white/10"><h2 className="px-4 pt-4 text-xl font-bold">Accounts</h2><WhoToFollow accounts={results.users} onFollow={onFollow} user={user} full /></section> : null}
          {results.artists.length ? <section className="border-b border-white/10"><h2 className="px-4 pt-4 text-xl font-bold">Artists</h2>{results.artists.map((artist) => <Link key={artist.id} to={`/artist/${artist.public_slug || artist.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-white/[0.03]"><Avatar src={artist.profile_image_url} name={artist.name} /><div className="min-w-0"><div className="flex items-center gap-1"><p className="truncate font-bold">{artist.name}</p>{artist.verified ? <VerifiedBadge type={artist.verification_type} size="sm" /> : null}</div><p className="truncate text-sm text-gray-500">{artist.headline || `${artist.post_count || 0} posts`}</p></div></Link>)}</section> : null}
          {results.posts.map((post) => <SocialPostCard key={post.id} post={post} {...postCardProps} />)}
        </>
      ) : lastSearchTerm ? (
        <EmptyState icon={Search} title={`No results for “${lastSearchTerm}”`} body="Try another name, handle, release, or keyword." />
      ) : (
        <>
          <section className="border-b border-[#2a2a2a] bg-gradient-to-r from-[#3a3a3a]/10 to-transparent px-4 py-5"><h1 className="font-unbounded text-xl font-bold">Discover the people behind the music</h1><p className="mt-1 text-sm text-[#a3a3a3]">Search {SOCIAL_PRODUCT_NAME} or start with artists and labels to watch.</p></section>
          <WhoToFollow accounts={suggestedUsers} onFollow={onFollow} user={user} full />
        </>
      )}
    </>
  );
}

function BookmarksView({ handle, loading, posts, postCardProps }) {
  return (
    <>
      <SectionHeader title="Saved posts" subtitle={handle ? `${getHandle(handle)} · Your private crate` : 'Your private crate'} />
      {loading ? <TimelineLoader /> : posts.length ? posts.map((post) => <SocialPostCard key={post.id} post={post} {...postCardProps} />) : <EmptyState icon={Bookmark} title="Save posts for later" body="Bookmark a post and it will appear here. Your bookmark list is private." />}
    </>
  );
}

function ProfileView({ user, profile, form, setForm, stats, status, verification, saving, saveProfile, uploadProfileImage, uploadingProfileImage, socialSuspension, postCardProps }) {
  const [editing, setEditing] = useState(false);
  const [profileTab, setProfileTab] = useState('posts');
  const avatarInput = useRef(null);
  const name = getDisplayName(profile, user);
  const badgeType = verification?.verification_type || verification?.badge_type || 'blue';
  const approvedPosts = status?.published_posts || (status?.posts || []).filter((post) => isPublishedContent(post) && !['instant', 'story'].includes(post.post_type));
  const unavailablePosts = (status?.posts || []).filter((post) => !isPublishedContent(post) && !['instant', 'story'].includes(post.post_type));
  const profileWebsite = getSafeExternalHttpUrl(profile?.website);

  return (
    <>
      <SectionHeader title={name} subtitle={`${stats.posts} posts`} />
      <section className="border-b border-[#2a2a2a]">
        <div className="px-4 py-5">
          <div className="flex items-start justify-between">
            <Avatar src={getProfileImage(profile, user)} name={name} className="h-24 w-24 rounded-[28%] text-2xl" />
            <Button type="button" onClick={() => setEditing((current) => !current)} variant="outline" className="rounded-full border-white/25 bg-transparent font-bold text-white hover:bg-white/10">Edit profile</Button>
          </div>
          <div className="mt-3 flex items-center gap-1"><h1 className="text-xl font-extrabold">{name}</h1>{verification?.verified ? <VerifiedBadge type={badgeType} /> : null}<AffiliationBadges affiliations={profile?.affiliations} /></div>
          <p className="text-gray-500">{getHandle(profile?.handle) || 'Set a unique handle in Edit profile.'}</p>
          {profile?.bio ? <p className="mt-3 whitespace-pre-wrap text-[15px]">{profile.bio}</p> : <p className="mt-3 text-sm text-gray-500">Add a bio so artists and fans know who is behind this account.</p>}
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-[#8a8a8a]">{profileWebsite ? <a href={profileWebsite} target="_blank" rel="noreferrer" className="max-w-full break-all text-[#d4d4d4] hover:underline"><LinkIcon className="mr-1 inline h-4 w-4" />{profile.website.replace(/^https?:\/\//, '')}</a> : null}<span><AtSign className="mr-1 inline h-4 w-4" />Joined The Record Base</span></div>
          <div className="mt-3 flex gap-5 text-sm"><span><b>{verification?.following_count || 0}</b> <span className="text-gray-500">Following</span></span><span><b>{verification?.follower_count || 0}</b> <span className="text-gray-500">Followers</span></span><span><b>{stats.replies}</b> <span className="text-gray-500">Replies</span></span></div>
          {socialSuspension?.active ? <p className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">Social access suspended: {socialSuspension.reason}</p> : null}
        </div>
      </section>

      {editing ? (
        <form onSubmit={saveProfile} className="border-b border-[#2a2a2a] bg-[#111111] p-4" aria-label="Edit social profile">
          <div className="mb-4 flex items-center justify-between gap-3"><div><h2 className="text-lg font-bold">Edit profile</h2><p className="text-xs text-[#8a8a8a]">Changes appear across {SOCIAL_PRODUCT_NAME}.</p></div><button type="button" onClick={() => setEditing(false)} aria-label="Close profile editor" className="rounded-xl p-2 text-gray-400 hover:bg-[#171717] hover:text-white"><X className="h-5 w-5" /></button></div>
          <div className="mb-4 flex flex-wrap gap-2">
            <input ref={avatarInput} type="file" accept="image/*" className="hidden" onChange={(event) => uploadProfileImage('profile', event.target.files?.[0])} />
            <Button type="button" variant="outline" onClick={() => avatarInput.current?.click()} className="rounded-full border-white/20 text-white">{uploadingProfileImage === 'profile' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Camera className="mr-2 h-4 w-4" />}Profile photo</Button>
          </div>
          <div className="space-y-4">
            <label className="block text-sm text-gray-400">Handle<div className="relative mt-1"><AtSign className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" /><Input value={form.social_handle} onChange={(event) => setForm((current) => ({ ...current, social_handle: event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20) }))} placeholder="artistname" className="border-white/15 bg-transparent pl-9 text-white" /></div><span className="mt-1 block text-xs text-gray-600">3–20 lowercase letters, numbers, or underscores.</span></label>
            <label className="block text-sm text-gray-400">Display name<Input value={form.display_name} onChange={(event) => setForm((current) => ({ ...current, display_name: event.target.value }))} placeholder="Name" className="mt-1 border-white/15 bg-transparent text-white" /></label>
            <label className="block text-sm text-gray-400">Bio<Textarea value={form.bio} onChange={(event) => setForm((current) => ({ ...current, bio: event.target.value }))} placeholder="Tell people about this account" className="mt-1 min-h-24 border-white/15 bg-transparent text-white" /></label>
            <label className="block text-sm text-gray-400">Website<Input value={form.website} onChange={(event) => setForm((current) => ({ ...current, website: event.target.value }))} placeholder="https://example.com" className="mt-1 border-white/15 bg-transparent text-white" /></label>
            <fieldset><legend className="mb-1 text-sm text-gray-400">Other profiles</legend><div className="grid gap-3 sm:grid-cols-3"><Input aria-label="Instagram profile" value={form.instagram} onChange={(event) => setForm((current) => ({ ...current, instagram: event.target.value }))} placeholder="Instagram" className="border-white/15 bg-transparent text-white" /><Input aria-label="TikTok profile" value={form.tiktok} onChange={(event) => setForm((current) => ({ ...current, tiktok: event.target.value }))} placeholder="TikTok" className="border-white/15 bg-transparent text-white" /><Input aria-label="YouTube profile" value={form.youtube} onChange={(event) => setForm((current) => ({ ...current, youtube: event.target.value }))} placeholder="YouTube" className="border-white/15 bg-transparent text-white" /></div></fieldset>
          </div>
          <div className="mt-4 flex justify-end"><Button type="submit" disabled={saving} className="rounded-full bg-white px-6 font-bold text-black hover:bg-gray-200">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save'}</Button></div>
        </form>
      ) : null}

      <div className="grid grid-cols-2 border-b border-[#2a2a2a] bg-[#111111]/55">{[['posts', 'Posts'], ['replies', 'Replies']].map(([key, label]) => <button key={key} type="button" onClick={() => setProfileTab(key)} className={`relative py-4 text-center text-sm ${profileTab === key ? 'font-bold text-white' : 'text-[#8a8a8a] hover:bg-[#171717] hover:text-gray-200'}`}>{label}{profileTab === key ? <span className="absolute bottom-0 left-1/2 h-1 w-10 -translate-x-1/2 rounded-full bg-gradient-to-r from-[#3a3a3a] to-[#d4d4d4]" /> : null}</button>)}</div>
      {profileTab === 'posts' ? (
        <>
          {approvedPosts.length ? approvedPosts.map((post) => <SocialPostCard key={post.id} post={post} {...postCardProps} />) : <EmptyState icon={MessageCircle} title="No posts yet" body="Your posts appear here as soon as you publish." />}
          {unavailablePosts.length ? <section className="border-t border-[#2f3336] bg-[#080808] p-4"><div className="flex items-start gap-3"><ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" /><div><h2 className="text-sm font-bold">Not on your public timeline</h2><p className="mt-1 text-xs leading-5 text-gray-500">Posts publish immediately. Anything matching a blocked keyword is removed automatically and can be appealed below.</p></div></div><div className="mt-3 space-y-2">{unavailablePosts.map((post) => <div key={post.id} className="rounded-xl border border-[#2f3336] bg-black p-3"><div className="flex items-start justify-between gap-3"><p className="line-clamp-3 text-sm text-gray-300">{post.body}</p><span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-bold uppercase tracking-wider ${isRemovedContent(post) ? 'bg-red-500/10 text-red-300' : 'bg-white/5 text-gray-400'}`}>{moderationLabel(post)}</span></div></div>)}</div></section> : null}
        </>
      ) : <ProfileReplies replies={status?.comments || []} />}
      <AppealPanel status={status} verification={verification} />
    </>
  );
}

function ProfileReplies({ replies }) {
  if (!replies.length) return <EmptyState icon={MessageCircle} title="No replies yet" body="Replies appear here as soon as you post them." />;
  return <div>{replies.map((reply) => <article key={reply.id} className="border-b border-[#2f3336] px-4 py-3 transition-colors hover:bg-white/[0.025]"><p className="text-xs text-gray-500">Replying to a post</p><p className="mt-1 whitespace-pre-wrap break-words text-[15px] text-gray-200">{reply.body}</p><div className="mt-2 flex items-center justify-between gap-3">{isPublishedContent(reply) ? <Link to={`/social/posts/${reply.post_id}`} className="text-xs text-[#d4d4d4] hover:underline">Open conversation</Link> : <span className="text-xs text-gray-600">Not publicly visible</span>}<span className={`rounded-full px-2 py-1 text-[10px] font-bold uppercase tracking-wider ${isRemovedContent(reply) ? 'bg-red-500/10 text-red-300' : 'bg-white/5 text-gray-500'}`}>{isPublishedContent(reply) ? 'Published' : moderationLabel(reply)}</span></div></article>)}</div>;
}

function AppealPanel({ status, verification }) {
  const latestVerificationApplication = verification?.latest_application;
  const latestVerificationStatus = latestVerificationApplication?.status;
  const verificationAppealTarget = latestVerificationApplication?.id && ['rejected', 'revoked'].includes(latestVerificationStatus)
    ? { type: 'verification', id: latestVerificationApplication.id, label: 'Verification decision' }
    : ['rejected', 'revoked'].includes(verification?.verification_status)
      ? { type: 'account_restriction', id: 'verification-decision', label: 'Verification decision' }
      : null;
  const appealTargets = [
    ...(status?.posts || []).filter(isRemovedContent).map((item) => ({ type: 'post', id: item.id, label: `Post: ${String(item.body || '').slice(0, 55)}` })),
    ...(status?.comments || []).filter(isRemovedContent).map((item) => ({ type: 'comment', id: item.id, label: `Reply: ${String(item.body || '').slice(0, 55)}` })),
    ...(verificationAppealTarget ? [verificationAppealTarget] : []),
  ];
  const [target, setTarget] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState('');
  if (!appealTargets.length) return null;

  const submit = async (event) => {
    event.preventDefault();
    const [target_type, target_id] = target.split(':');
    if (!target_type || !target_id || reason.trim().length < 10) return;
    setSubmitting(true);
    setResult('');
    try {
      await socialAPI.createAppeal({ target_type, target_id, reason: reason.trim() });
      setTarget('');
      setReason('');
      setResult('Appeal submitted for review.');
    } catch (err) {
      setResult(getApiErrorMessage(err, 'Could not submit appeal.'));
    } finally {
      setSubmitting(false);
    }
  };

  return <section className="border-t border-white/10 p-4"><div className="rounded-2xl border border-white/15 p-4"><h2 className="font-bold">Appeal a moderation decision</h2><p className="mt-1 text-sm text-gray-500">Explain why the team should review the decision again.</p>{result ? <p className="mt-3 rounded-xl bg-white/5 px-3 py-2 text-sm text-gray-300">{result}</p> : null}<form onSubmit={submit} className="mt-4 space-y-3"><select value={target} onChange={(event) => setTarget(event.target.value)} className="w-full rounded-xl border border-white/15 bg-black px-3 py-3 text-sm text-white"><option value="">Choose a decision</option>{appealTargets.map((item) => <option key={`${item.type}:${item.id}`} value={`${item.type}:${item.id}`}>{item.label}</option>)}</select><Textarea value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Give the facts the reviewer should consider (at least 10 characters)." className="min-h-24 border-white/15 bg-transparent text-white" /><Button type="submit" disabled={submitting || !target || reason.trim().length < 10} className="rounded-full bg-white px-5 font-bold text-black hover:bg-gray-200">{submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Submit appeal'}</Button></form></div></section>;
}

function NotificationsView({ items }) {
  return <><SectionHeader title="Notifications" subtitle="Replies, likes, follows, moderation, and badge updates" />{items.length ? <div>{items.map((item) => <Link key={item.id} to={item.link || '/social'} className={`block border-b border-[#2a2a2a] px-4 py-4 transition hover:bg-white/[0.035] ${item.is_read ? '' : 'bg-white/[0.04]'}`}><div className="flex gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#202020]"><Bell className="h-5 w-5 text-[#d4d4d4]" /></span><div className="min-w-0"><p className="font-bold text-white">{item.title}</p><p className="mt-1 text-sm leading-5 text-[#a3a3a3]">{item.body}</p><time className="mt-2 block text-xs text-[#666]">{item.created_at ? new Date(item.created_at).toLocaleString() : ''}</time></div></div></Link>)}</div> : <EmptyState icon={Bell} title="Nothing new yet" body="Your TRB Today activity and account updates will appear here." />}</>;
}

function SafetyView({ lists, refresh, setError }) {
  const remove = async (kind, person) => {
    try {
      if (kind === 'blocked') await socialAPI.unblockUser(person.id); else await socialAPI.unmuteUser(person.id);
      refresh();
    } catch (err) { setError(getApiErrorMessage(err, `Could not remove this ${kind === 'blocked' ? 'block' : 'mute'}.`)); }
  };
  const rows = (title, kind, people, description) => <section className="border-b border-[#2a2a2a]"><div className="px-4 py-4"><h2 className="font-unbounded text-lg font-bold">{title}</h2><p className="mt-1 text-sm text-[#8a8a8a]">{description}</p></div>{people.length ? people.map((person) => <div key={`${kind}-${person.id}`} className="flex items-center gap-3 border-t border-[#2a2a2a] px-4 py-3"><Avatar src={person.profile_image_url} name={person.display_name} className="h-10 w-10" /><div className="min-w-0 flex-1"><p className="truncate font-bold">{person.display_name}</p><p className="truncate text-sm text-[#8a8a8a]">{getHandle(person.handle)}</p></div><Button type="button" variant="outline" onClick={() => remove(kind, person)} className="rounded-full border-white/20 bg-transparent text-white hover:bg-white/10">{kind === 'blocked' ? 'Unblock' : 'Unmute'}</Button></div>) : <p className="border-t border-[#2a2a2a] px-4 py-5 text-sm text-[#666]">No accounts here.</p>}</section>;
  return <><SectionHeader title="Safety" subtitle="Control who you see and who can interact with you" />{rows('Blocked accounts', 'blocked', lists.blocked || [], 'Blocked accounts cannot follow or interact with you, and neither account sees the other.')}{rows('Muted accounts', 'muted', lists.muted || [], 'Muted accounts are removed from your timeline without being notified.')}</>;
}

function VerificationView({ verification }) {
  const currentType = verification?.verification_type || verification?.badge_type || 'blue';
  const latest = verification?.latest_application;
  const subscription = verification?.subscription || {};
  const status = latest?.status || subscription?.status || subscription?.billing_status || '';
  const statusLabel = status ? String(status).replace(/_/g, ' ') : 'No application yet';
  return (
    <>
      <SectionHeader title={`${SOCIAL_PRODUCT_NAME} Badges`} subtitle="Identity signals for the music business" />
      <section className="border-b border-[#2a2a2a] p-5 sm:p-6">
        <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#d4d4d4]">Trust around the music</p>
        <h2 className="mt-2 font-unbounded text-2xl font-extrabold">Review comes before the badge.</h2>
        <p className="mt-3 max-w-xl text-sm leading-6 text-[#a3a3a3]">Choose a membership, save a payment method, and submit public evidence. The first verification charge happens only after owner approval. Paying never guarantees a badge, and no government ID is requested.</p>
        <div className="mt-5 space-y-3">
          <BadgeMeaning type="blue" title="Verified artist or creator" body="Identity and public artist presence reviewed by The Record Base." />
          <BadgeMeaning type="gold" title="Verified label or organization" body="Official business account for a label, manager, publisher, or music organization." />
          <BadgeMeaning type="gray" title="Official Record Base account" body="Granted directly by the Record Base owner to authorized representatives; it cannot be purchased or requested." />
        </div>
      </section>
      <section className="p-5 sm:p-6">
        <div className="overflow-hidden rounded-2xl border border-[#303030] bg-gradient-to-br from-[#151515] to-[#111111]">
          <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2"><h2 className="text-xl font-bold">Your badge center</h2>{verification?.verified ? <VerifiedBadge type={currentType} /> : null}</div>
              <p className="mt-1 text-sm capitalize text-[#a3a3a3]">{verification?.verified ? `Active ${currentType} badge` : `Status: ${statusLabel}`}</p>
            </div>
            <Link to="/social/verification"><Button className="w-full rounded-xl bg-gradient-to-r from-[#3a3a3a] to-[#525252] px-5 font-bold text-white hover:from-[#525252] hover:to-[#666666] sm:w-auto">View plans and apply</Button></Link>
          </div>
          <div className="grid border-t border-[#2a2a2a] sm:grid-cols-2 lg:grid-cols-4">
            {[['Basic', '$1.49/mo', `${SOCIAL_PRODUCT_NAME} membership, no badge`], ['Verified', '$2.99/mo', 'Blue badge application'], ['Verified+', '$5.99/mo', 'Blue creator badge application'], ['Organization', '$5.99/mo', 'Separate gold organization application']].map(([name, price, detail]) => (
              <div key={name} className="border-b border-[#2a2a2a] p-4 last:border-b-0 sm:border-b-0 sm:border-r sm:last:border-r-0"><p className="font-bold text-white">{name}</p><p className="mt-1 text-lg font-black text-[#d4d4d4]">{price}</p><p className="mt-1 text-xs leading-5 text-[#8a8a8a]">{detail}</p></div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}

function BadgeMeaning({ type, title, body }) {
  return <div className="flex gap-3 rounded-2xl border border-white/10 p-4"><VerifiedBadge type={type} size="lg" /><div><p className="font-bold">{title}</p><p className="mt-1 text-sm text-gray-500">{body}</p></div></div>;
}

function RightRail({ searchTerm, setSearchTerm, runSearch, suggestedUsers, liveReleases, onFollow, user }) {
  const labelAccounts = (suggestedUsers || []).filter((person) => (
    String(person.verification_type || person.badge_type || '').toLowerCase() === 'gold'
    || person.is_label === true
    || ['label', 'organization'].includes(String(person.account_kind || '').toLowerCase())
  ));
  const artistAccounts = (suggestedUsers || []).filter((person) => !labelAccounts.some((label) => label.id === person.id));
  return (
    <aside className="sticky top-0 hidden h-screen overflow-y-auto px-5 py-4 xl:block">
      <form onSubmit={runSearch} className="sticky top-0 z-10 bg-[#050505]/95 pb-3 backdrop-blur-xl"><div className="relative"><Search className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#8a8a8a]" /><Input aria-label={`Search ${SOCIAL_PRODUCT_NAME}`} value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} placeholder={`Search ${SOCIAL_PRODUCT_NAME}`} className="h-11 rounded-xl border border-[#2a2a2a] bg-[#111111] pl-12 text-white transition-colors hover:border-[#3a3a3a] hover:bg-[#171717] focus-visible:border-[#d4d4d4] focus-visible:ring-0" /></div></form>
      <section className="overflow-hidden rounded-2xl border border-[#303030] bg-gradient-to-br from-[#151515] to-[#0d0d0d] shadow-[0_18px_50px_rgba(0,0,0,0.18)]">
        <div className="flex items-end justify-between gap-3 border-b border-[#2a2a2a] px-4 pb-3 pt-4"><div><p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#d4d4d4]">Fresh from TRB</p><h2 className="mt-1 font-unbounded text-lg font-extrabold">New Releases</h2></div><Music2 className="mb-1 h-5 w-5 text-[#d4d4d4]" /></div>
        {liveReleases?.length ? liveReleases.slice(0, 3).map((release) => {
          const content = <><span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#3a3a3a] bg-[#0a0a0a]">{release.artwork_url ? <img src={release.artwork_url} alt="" className="h-full w-full object-cover" /> : <Music2 className="h-5 w-5 text-[#d4d4d4]" />}</span><span className="min-w-0"><span className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-[#8a8a8a]">New music</span><span className="mt-0.5 block truncate text-[15px] font-bold text-white">{release.title}</span><span className="mt-0.5 block truncate text-xs text-[#a3a3a3]">{(release.primary_artists || []).join(', ') || 'The Record Base'}</span></span></>;
          const releaseUrl = getSafeExternalHttpUrl(release.smart_link_url);
          return releaseUrl
            ? <a key={release.id} href={releaseUrl} target="_blank" rel="noreferrer" className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-[#3a3a3a]/10">{content}</a>
            : <div key={release.id} className="flex items-center gap-3 px-4 py-3">{content}</div>;
        }) : <p className="px-4 py-5 text-sm leading-5 text-[#8a8a8a]">Fresh releases from the Record Base community will land here.</p>}
      </section>
      {artistAccounts.length ? <section className="mt-4 overflow-hidden rounded-2xl border border-[#2a2a2a] bg-[#111111]"><div className="px-4 pt-4"><p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#d4d4d4]">Listen early</p><h2 className="mt-1 font-unbounded text-lg font-extrabold">Artists on the Rise</h2></div><WhoToFollow accounts={artistAccounts.slice(0, 3)} onFollow={onFollow} user={user} /></section> : null}
      {labelAccounts.length ? <section className="mt-4 overflow-hidden rounded-2xl border border-[#2a2a2a] bg-[#111111]"><div className="px-4 pt-4"><p className="text-[10px] font-bold uppercase tracking-[0.2em] text-amber-300">Teams shaping sound</p><h2 className="mt-1 font-unbounded text-lg font-extrabold">Labels to Watch</h2></div><WhoToFollow accounts={labelAccounts.slice(0, 3)} onFollow={onFollow} user={user} /></section> : null}
      <p className="mt-4 px-3 text-xs leading-5 text-gray-600"><Link to="/community-guidelines" className="hover:underline">Community Guidelines</Link> · <Link to="/social/verification" className="hover:underline">Badge guide</Link> · <Link to="/privacy" className="hover:underline">Privacy</Link> · <Link to="/terms" className="hover:underline">Terms</Link><br />© {new Date().getFullYear()} The Record Base</p>
    </aside>
  );
}

function WhoToFollow({ accounts, onFollow, user, full = false }) {
  if (!accounts?.length) return <p className="px-4 py-5 text-sm text-gray-500">Profiles will appear here as the network grows.</p>;
  return <div className={full ? 'border-b border-[#2a2a2a]' : ''}>{accounts.map((person) => <div key={person.id} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-[#3a3a3a]/[0.07]"><Link to={`/social/users/${person.id}`} aria-label={`Open ${person.display_name || 'account'} profile`}><Avatar src={person.profile_image_url} name={person.display_name} className="h-10 w-10" /></Link><Link to={`/social/users/${person.id}`} className="min-w-0 flex-1"><div className="flex min-w-0 items-center gap-1"><p className="truncate text-sm font-bold hover:underline">{person.display_name}</p>{person.verified ? <VerifiedBadge type={person.verification_type} size="sm" /> : null}<AffiliationBadges affiliations={person.affiliations} size="sm" /></div>{person.handle ? <p className="truncate text-sm text-[#8a8a8a]">{getHandle(person.handle)}</p> : null}{full && person.bio ? <p className="mt-1 line-clamp-2 text-sm text-[#a3a3a3]">{person.bio}</p> : null}</Link>{user && String(person.id) !== String(user.id || user._id) ? <Button type="button" onClick={() => onFollow(person)} aria-label={`${person.viewer_following ? 'Unfollow' : 'Follow'} ${person.display_name || 'account'}`} className={`h-8 rounded-lg px-4 text-xs font-bold ${person.viewer_following ? 'border border-[#3a3a3a] bg-transparent text-white hover:border-red-500/50 hover:bg-red-500/10 hover:text-red-300' : 'bg-[#f5f5f5] text-[#0a0a0a] hover:bg-white'}`}>{person.viewer_following ? 'Following' : 'Follow'}</Button> : null}</div>)}</div>;
}

function MobileNavigation({ section, chooseSection, onPost }) {
  return (
    <nav aria-label="Social navigation" className="fixed inset-x-0 bottom-0 z-40 flex min-h-[calc(4rem+env(safe-area-inset-bottom))] items-start justify-around border-t border-[#2a2a2a] bg-[#0a0a0a]/95 pb-[env(safe-area-inset-bottom)] pt-1 backdrop-blur-xl lg:hidden">
      {navigation.map(({ key, label, icon: Icon }) => <button key={key} type="button" onClick={() => chooseSection(key)} aria-label={label} aria-current={section === key ? 'page' : undefined} className={`relative rounded-xl p-2.5 transition-colors hover:bg-[#171717] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d4d4d4] ${section === key ? 'text-[#d4d4d4]' : 'text-[#8a8a8a]'}`}><Icon className={`h-6 w-6 ${section === key ? 'stroke-[2.8]' : ''}`} />{section === key ? <span className="absolute inset-x-3 -top-1 h-0.5 rounded-full bg-[#3a3a3a]" /> : null}</button>)}
      <button type="button" onClick={onPost} aria-label="Create post" className="rounded-xl bg-gradient-to-br from-[#3a3a3a] to-[#525252] p-2.5 text-white shadow-lg shadow-[#3a3a3a]/25 transition-transform hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"><Feather className="h-5 w-5" /></button>
    </nav>
  );
}

function SectionHeader({ title, subtitle }) {
  return <header className="sticky top-14 z-20 border-b border-[#2a2a2a] bg-[#0a0a0a]/92 px-4 py-3 backdrop-blur-xl lg:top-0"><h1 className="truncate font-unbounded text-lg font-bold">{title}</h1>{subtitle ? <p className="mt-0.5 truncate text-xs text-[#8a8a8a]">{subtitle}</p> : null}</header>;
}

function TimelineLoader() {
  return <div role="status" aria-label="Loading timeline" className="animate-pulse" data-testid="social-timeline-loader">{[0, 1, 2].map((item) => <div key={item} className="flex gap-3 border-b border-[#2f3336] px-4 py-4"><div className="h-11 w-11 shrink-0 rounded-full bg-white/10" /><div className="min-w-0 flex-1"><div className="h-3 w-40 rounded-full bg-white/10" /><div className="mt-4 h-3 w-full rounded-full bg-white/[0.07]" /><div className="mt-2 h-3 w-3/4 rounded-full bg-white/[0.07]" />{item === 0 ? <div className="mt-4 h-40 rounded-2xl bg-white/[0.06]" /> : null}</div></div>)}<span className="sr-only">Loading…</span></div>;
}

function EmptyState({ icon: Icon, title, body }) {
  return <div className="mx-auto max-w-sm px-8 py-20 text-center"><Icon className="mx-auto h-10 w-10 text-gray-600" /><h2 className="mt-4 text-2xl font-extrabold">{title}</h2><p className="mt-2 text-sm leading-6 text-gray-500">{body}</p></div>;
}

function Toast({ message, error, onClose }) {
  return <div role={error ? 'alert' : 'status'} aria-live={error ? 'assertive' : 'polite'} className={`fixed bottom-20 left-1/2 z-50 flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-2xl px-5 py-3 text-sm font-semibold shadow-2xl lg:bottom-6 ${error ? 'bg-red-500 text-white' : 'bg-[#d4d4d4] text-black'}`}><span>{error || message}</span><button type="button" onClick={onClose} aria-label="Dismiss message" className="rounded-full p-1 hover:bg-black/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-black"><X className="h-4 w-4" /></button></div>;
}

function ReportModal({ draft, setDraft, reasons, submit, submitting }) {
  useEffect(() => {
    const closeOnEscape = (event) => event.key === 'Escape' && setDraft({ post: null, reason: '', details: '' });
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [setDraft]);
  const close = () => setDraft({ post: null, reason: '', details: '' });
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" onMouseDown={(event) => event.target === event.currentTarget && close()}><form role="dialog" aria-modal="true" aria-labelledby="social-report-title" aria-describedby="social-report-description" onSubmit={submit} className="w-full max-w-lg rounded-2xl border border-[#2f3336] bg-black p-5 shadow-2xl"><div className="flex items-center justify-between"><h2 id="social-report-title" className="text-xl font-bold">Report post</h2><button type="button" aria-label="Close report dialog" onClick={close} className="rounded-full p-2 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d4d4d4]"><X className="h-5 w-5" /></button></div><p id="social-report-description" className="mt-2 text-sm leading-5 text-gray-500">The social operations team will review the post against the Community Guidelines. For a formal copyright claim, use the <Link to="/dmca-notice" className="text-[#d4d4d4] hover:underline">DMCA notice form</Link>.</p><label className="mt-4 block text-sm font-semibold text-gray-300">Reason<select autoFocus value={draft.reason} onChange={(event) => setDraft((current) => ({ ...current, reason: event.target.value }))} className="mt-1.5 w-full rounded-xl border border-[#2f3336] bg-black px-3 py-3 text-white">{reasons.map((reason) => <option key={reason.id} value={reason.id}>{reason.label}</option>)}{!reasons.length ? <option value="other">Other policy concern</option> : null}</select></label><label className="mt-3 block text-sm font-semibold text-gray-300">Additional details<Textarea value={draft.details} onChange={(event) => setDraft((current) => ({ ...current, details: event.target.value }))} placeholder="Optional details" className="mt-1.5 min-h-28 border-[#2f3336] bg-transparent text-white" /></label><Button type="submit" disabled={submitting} className="mt-4 w-full rounded-full bg-white font-bold text-black hover:bg-gray-200">{submitting ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : 'Submit report'}</Button></form></div>;
}
