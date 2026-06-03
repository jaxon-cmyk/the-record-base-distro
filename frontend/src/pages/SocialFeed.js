import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import SocialPostCard from '../components/SocialPostCard';
import VerifiedBadge from '../components/VerifiedBadge';
import { socialAPI, verificationAPI, releasesAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Textarea } from '../components/ui/textarea';
import { Checkbox } from '../components/ui/checkbox';
import {
  BadgeCheck,
  Bell,
  Camera,
  Clapperboard,
  Grid3X3,
  Home,
  Image as ImageIcon,
  Link as LinkIcon,
  Loader2,
  Megaphone,
  Pencil,
  PlusSquare,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  UserPlus,
  UserCircle,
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

const emptySocialProfile = {
  display_name: '',
  bio: '',
  profile_image_url: '',
  banner_image_url: '',
  website: '',
  instagram: '',
  tiktok: '',
  youtube: '',
};

const tabs = [
  { key: 'feed', label: 'Home', icon: Home },
  { key: 'reels', label: 'Reels', icon: Clapperboard },
  { key: 'explore', label: 'Explore', icon: Search },
  { key: 'create', label: 'Create', icon: PlusSquare },
  { key: 'profile', label: 'Profile', icon: UserCircle },
];

const mobileTabs = tabs;

const fallbackStories = [
  { name: 'TRB', accent: 'from-[#fb7185] via-[#f59e0b] to-[#0070f3]' },
  { name: 'Drops', accent: 'from-[#22c55e] via-[#66a8ff] to-[#a78bfa]' },
  { name: 'Live', accent: 'from-[#f97316] via-[#fb7185] to-[#ef4444]' },
  { name: 'Charts', accent: 'from-[#facc15] via-[#22c55e] to-[#0070f3]' },
  { name: 'Indie', accent: 'from-[#38bdf8] via-[#a78bfa] to-[#fb7185]' },
  { name: 'Videos', accent: 'from-[#f59e0b] via-[#ef4444] to-[#7c3aed]' },
];

const suggestedCreators = [
  { name: 'Nova Vale', handle: '@novavale', role: 'Rising pop artist' },
  { name: 'Eastline Records', handle: '@eastline', role: 'Label' },
  { name: 'Mika Dawn', handle: '@mikadawn', role: 'Producer' },
];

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

function getProfileDisplayName(profile, user) {
  return profile?.display_name || user?.social_display_name || user?.name || user?.artist_name || user?.email || 'Your profile';
}

export default function SocialFeed() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('feed');
  const [posts, setPosts] = useState([]);
  const [releases, setReleases] = useState([]);
  const [socialProfile, setSocialProfile] = useState(null);
  const [socialProfileForm, setSocialProfileForm] = useState(emptySocialProfile);
  const [verification, setVerification] = useState(null);
  const [myStatus, setMyStatus] = useState(null);
  const [reportReasons, setReportReasons] = useState([]);
  const [reportDraft, setReportDraft] = useState({ post: null, reason: '', details: '' });
  const [appealDraft, setAppealDraft] = useState({ target_type: '', target_id: '', reason: '' });
  const [postForm, setPostForm] = useState(emptyPost);
  const [verificationForm, setVerificationForm] = useState({ display_name: '', evidence_url: '', evidence_summary: '' });
  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState({ artists: [], posts: [] });
  const [searching, setSearching] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submittingPost, setSubmittingPost] = useState(false);
  const [submittingVerification, setSubmittingVerification] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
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
      const profileData = statusData?.profile || null;
      setSocialProfile(profileData);
      setSocialProfileForm(profileData ? { ...emptySocialProfile, ...profileData } : emptySocialProfile);
      setReportReasons(reasonsData?.items || []);
      setError('');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not load the social feed.'));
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

  const profileStats = useMemo(() => {
    const ownPosts = myStatus?.posts || [];
    const ownComments = myStatus?.comments || [];
    return {
      posts: ownPosts.length,
      pending: ownPosts.filter((item) => item.review_status === 'pending_review').length + ownComments.filter((item) => item.review_status === 'pending_review').length,
      appeals: (myStatus?.appeals || []).filter((item) => ['pending', 'reviewing'].includes(item.status)).length,
      rejected: ownPosts.filter((item) => ['rejected', 'hidden'].includes(item.review_status)).length + ownComments.filter((item) => ['rejected', 'hidden'].includes(item.review_status)).length,
    };
  }, [myStatus]);

  const updatePost = (field, value) => setPostForm((current) => ({ ...current, [field]: value }));
  const updateSocialProfile = (field, value) => setSocialProfileForm((current) => ({ ...current, [field]: value }));
  const updateVerification = (field, value) => setVerificationForm((current) => ({ ...current, [field]: value }));
  const openReport = (post) => setReportDraft({ post, reason: reportReasons[0]?.id || 'other', details: '' });
  const socialSuspension = myStatus?.social_suspension || null;

  const saveSocialProfile = async (event) => {
    event.preventDefault();
    setMessage('');
    setError('');
    setSavingProfile(true);
    try {
      const payload = Object.fromEntries(Object.entries(socialProfileForm).map(([key, value]) => [key, String(value || '').trim()]));
      const { data } = await socialAPI.updateMyProfile(payload);
      setSocialProfile(data);
      setSocialProfileForm({ ...emptySocialProfile, ...data });
      setMessage('Profile updated.');
      await load();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not update your social profile.'));
    } finally {
      setSavingProfile(false);
    }
  };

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
      setActiveTab('profile');
      await load();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not submit post.'));
    } finally {
      setSubmittingPost(false);
    }
  };

  const runSearch = async (event) => {
    event?.preventDefault();
    setMessage('');
    setError('');
    const q = searchTerm.trim();
    if (q.length < 2) {
      setSearchResults({ artists: [], posts: [] });
      return;
    }
    setSearching(true);
    try {
      const { data } = await socialAPI.search({ q, limit: 20 });
      setSearchResults({ artists: data?.artists || [], posts: data?.posts || [] });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not search social content.'));
    } finally {
      setSearching(false);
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
      setError(getApiErrorMessage(err, 'Could not submit verification application.'));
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
      setError(getApiErrorMessage(err, 'Could not like post.'));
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
      setError(getApiErrorMessage(err, 'Could not report post.'));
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
      setError(getApiErrorMessage(err, 'Could not submit appeal.'));
    }
  };

  return (
    <div className="min-h-screen bg-[#050505] text-white">
      <SocialStandaloneHeader user={user} socialProfile={socialProfile} />
      <div className="min-h-[calc(100vh-72px)]">
        <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 pb-24 sm:px-6 lg:grid-cols-[220px_minmax(0,1fr)] lg:px-8 xl:grid-cols-[220px_minmax(0,1fr)_290px]">
          <SocialSidebar activeTab={activeTab} setActiveTab={setActiveTab} user={user} onRefresh={load} />

          <main className="min-w-0">
            {(message || error) && (
              <div className={`mb-6 rounded-xl border px-4 py-3 text-sm ${error ? 'border-red-500/30 bg-red-500/10 text-red-300' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'}`}>
                {error || message}
              </div>
            )}

            {socialSuspension?.active && (
              <div className="mb-6 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-100">
                <p className="font-semibold text-red-50">Social access suspended</p>
                <p className="mt-1 text-red-100/80">
                  {socialSuspension.reason || 'This account cannot post, comment, like, follow, or edit its social profile right now.'}
                  {socialSuspension.suspended_until ? ` Suspension ends ${new Date(socialSuspension.suspended_until).toLocaleString()}.` : ''}
                </p>
              </div>
            )}

            {activeTab === 'feed' && (
              <FeedView loading={loading} posts={posts} onLike={likePost} onReport={openReport} onUpload={() => setActiveTab('create')} />
            )}

            {activeTab === 'reels' && (
              <FeedView loading={loading} posts={posts} onLike={likePost} onReport={openReport} onUpload={() => setActiveTab('create')} />
            )}

            {activeTab === 'create' && (
              <UploadView
                user={user}
                postForm={postForm}
                updatePost={updatePost}
                liveReleases={liveReleases}
                submittingPost={submittingPost}
                submitPost={submitPost}
                socialSuspension={socialSuspension}
              />
            )}

            {activeTab === 'explore' && (
              <ExploreView
                searchTerm={searchTerm}
                setSearchTerm={setSearchTerm}
                runSearch={runSearch}
                searching={searching}
                results={searchResults}
                onLike={likePost}
                onReport={openReport}
              />
            )}

            {activeTab === 'profile' && (
              <ProfileView
                user={user}
                socialProfile={socialProfile}
                socialProfileForm={socialProfileForm}
                updateSocialProfile={updateSocialProfile}
                savingProfile={savingProfile}
                saveSocialProfile={saveSocialProfile}
                socialSuspension={socialSuspension}
                myStatus={myStatus}
                profileStats={profileStats}
                appealDraft={appealDraft}
                setAppealDraft={setAppealDraft}
                submitAppeal={submitAppeal}
                onUpload={() => setActiveTab('create')}
                onVerify={() => setActiveTab('verification')}
              />
            )}

            {activeTab === 'verification' && (
              <VerificationView
                user={user}
                verification={verification}
                verificationForm={verificationForm}
                updateVerification={updateVerification}
                submittingVerification={submittingVerification}
                submitVerification={submitVerification}
              />
            )}

          </main>

          <SocialRightRail user={user} socialProfile={socialProfile} profileStats={profileStats} verification={verification} onUpload={() => setActiveTab('create')} onVerify={() => setActiveTab('verification')} />
        </div>

        <SocialMobileNav activeTab={activeTab} setActiveTab={setActiveTab} />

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
    </div>
  );
}

function SocialStandaloneHeader({ user, socialProfile }) {
  const profileImage = getProfileImage(socialProfile, user);
  const displayName = getProfileDisplayName(socialProfile, user);
  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#050505]/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-4 sm:px-6 lg:px-8">
        <Link to="/social" className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0070f3]">
            <Sparkles className="h-5 w-5 text-white" />
          </div>
          <div className="min-w-0">
            <p className="truncate font-unbounded text-lg text-white">TRB Social</p>
            <p className="hidden text-xs text-gray-500 sm:block">The Record Base social network</p>
          </div>
        </Link>
        <div className="flex items-center gap-2">
          <Link to="/dashboard">
            <Button type="button" variant="ghost" className="text-gray-300 hover:text-white">
              <Home className="mr-2 h-4 w-4" />
              <span className="hidden sm:inline">Dashboard</span>
            </Button>
          </Link>
          {user ? (
            <div className="flex h-10 w-10 overflow-hidden rounded-full bg-[#0d2b5f] text-sm font-semibold text-white">
              {profileImage ? (
                <img src={profileImage} alt="" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center">{displayName.slice(0, 1).toUpperCase()}</div>
              )}
            </div>
          ) : (
            <Link to="/login">
              <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">Log in</Button>
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

function SocialSidebar({ activeTab, setActiveTab, user, onRefresh }) {
  return (
    <aside className="hidden lg:block">
      <div className="sticky top-24 space-y-5">
        <div className="rounded-2xl border border-white/10 bg-surface p-3">
          <nav className="space-y-1">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium transition-colors ${active ? 'bg-[#0070f3] text-white' : 'text-gray-300 hover:bg-white/5 hover:text-white'}`}
                >
                  <Icon className="h-5 w-5" />
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="rounded-2xl border border-white/10 bg-surface p-4">
          <p className="text-xs uppercase tracking-[0.22em] text-gray-500">Account</p>
          {user ? (
            <div className="mt-3 flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#0d2b5f] text-sm font-semibold text-white">
                {(user.name || user.artist_name || user.email || 'U').slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">{user.name || user.artist_name || user.email}</p>
                <p className="truncate text-xs text-gray-500">{user.email}</p>
              </div>
            </div>
          ) : (
            <Link to="/login">
              <Button className="mt-3 w-full bg-[#0070f3] text-white hover:bg-[#328bf6]">Log in</Button>
            </Link>
          )}
          <Button type="button" variant="outline" onClick={onRefresh} className="mt-4 w-full border-white/10 text-white hover:bg-white/5">
            <Bell className="mr-2 h-4 w-4" />
            Refresh
          </Button>
          {user && (
            <button type="button" onClick={() => setActiveTab('verification')} className="mt-2 flex w-full items-center justify-center gap-2 rounded-md px-3 py-2 text-sm text-gray-400 hover:bg-white/5 hover:text-white">
              <BadgeCheck className="h-4 w-4" />
              Blue badge
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}

function SocialRightRail({ user, socialProfile, profileStats, verification, onUpload, onVerify }) {
  const profileImage = getProfileImage(socialProfile, user);
  const displayName = getProfileDisplayName(socialProfile, user);
  return (
    <aside className="hidden xl:block">
      <div className="sticky top-24 space-y-4">
        <section className="rounded-2xl border border-white/10 bg-surface p-5">
          <p className="text-xs uppercase tracking-[0.22em] text-[#66a8ff]">Now on TRB</p>
          <h2 className="mt-2 font-unbounded text-lg text-white">Creator network</h2>
          <Button type="button" onClick={onUpload} className="mt-4 w-full bg-[#0070f3] text-white hover:bg-[#328bf6]">
            <PlusSquare className="mr-2 h-4 w-4" />
            Create
          </Button>
          <Button type="button" onClick={onVerify} variant="outline" className="mt-2 w-full border-white/10 text-white hover:bg-white/5">
            <BadgeCheck className="mr-2 h-4 w-4" />
            Verification
          </Button>
        </section>

        <section className="rounded-2xl border border-white/10 bg-surface p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 overflow-hidden rounded-full bg-[#0d2b5f] text-sm font-semibold text-white">
              {profileImage ? (
                <img src={profileImage} alt="" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center">{displayName.slice(0, 1).toUpperCase()}</div>
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="truncate font-semibold text-white">{displayName}</p>
                {(verification?.verified || user?.verified) && <VerifiedBadge />}
              </div>
              <p className="truncate text-xs text-gray-500">{user?.email || 'Log in to interact'}</p>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            <RailStat label="Posts" value={profileStats.posts} />
            <RailStat label="Pending" value={profileStats.pending} />
            <RailStat label="Appeals" value={profileStats.appeals} />
          </div>
        </section>

        <section className="rounded-2xl border border-white/10 bg-surface p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs uppercase tracking-[0.22em] text-gray-500">Suggested</p>
            <Link to="/community-guidelines" className="text-xs text-[#66a8ff] hover:text-white">Safety</Link>
          </div>
          <div className="mt-4 space-y-4">
            {suggestedCreators.map((creator) => (
              <div key={creator.handle} className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#fb7185] via-[#f59e0b] to-[#0070f3] text-sm font-bold text-white">
                  {creator.name.slice(0, 1)}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-white">{creator.name}</p>
                  <p className="truncate text-xs text-gray-500">{creator.role}</p>
                </div>
                <Button type="button" variant="ghost" className="h-8 px-2 text-xs text-[#66a8ff] hover:text-white">
                  <UserPlus className="mr-1 h-3 w-3" />
                  Follow
                </Button>
              </div>
            ))}
          </div>
        </section>
      </div>
    </aside>
  );
}

function SocialMobileNav({ activeTab, setActiveTab }) {
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#050505]/95 px-3 py-2 backdrop-blur lg:hidden">
      <div className="grid grid-cols-5 gap-1">
        {mobileTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium transition-colors ${active ? 'bg-[#0070f3] text-white' : 'text-gray-500 hover:text-white'}`}
            >
              <Icon className="h-5 w-5" />
              {tab.label}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

function RailStat({ label, value }) {
  return (
    <div className="rounded-xl border border-white/10 bg-black/20 px-2 py-3">
      <p className="font-unbounded text-lg text-white">{value}</p>
      <p className="mt-1 text-[10px] uppercase tracking-[0.14em] text-gray-500">{label}</p>
    </div>
  );
}

function FeedView({ loading, posts, onLike, onReport, onUpload }) {
  const storyItems = posts.slice(0, 8).map((post) => ({
    id: post.id,
    name: post.author?.name || post.artist_name || 'Artist',
    image: post.author?.profile_image_url || post.media_url || '',
  }));
  const stories = storyItems.length ? storyItems : fallbackStories.map((item) => ({ ...item, id: item.name, image: '' }));

  return (
    <main className="mx-auto max-w-[640px] space-y-4">
      <section className="overflow-x-auto rounded-lg border border-white/10 bg-[#101010] px-4 py-4">
        <div className="flex min-w-max gap-4">
          <button type="button" onClick={onUpload} className="flex w-20 flex-col items-center gap-2 text-center">
            <span className="flex h-16 w-16 items-center justify-center rounded-full border border-dashed border-white/25 bg-white/5 text-white">
              <PlusSquare className="h-6 w-6" />
            </span>
            <span className="w-full truncate text-xs text-gray-300">Your story</span>
          </button>
          {stories.map((story, index) => (
            <button key={story.id} type="button" className="flex w-20 flex-col items-center gap-2 text-center">
              <span className={`flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br ${story.accent || fallbackStories[index % fallbackStories.length].accent} p-[2px]`}>
                <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-[#111] text-sm font-bold text-white">
                  {story.image ? <img src={story.image} alt="" className="h-full w-full object-cover" /> : story.name.slice(0, 1)}
                </span>
              </span>
              <span className="w-full truncate text-xs text-gray-300">{story.name}</span>
            </button>
          ))}
        </div>
      </section>

      {loading ? (
        <div className="flex items-center justify-center py-24">
          <Loader2 className="h-8 w-8 animate-spin text-[#0070f3]" />
        </div>
      ) : posts.length ? (
        posts.map((post) => <SocialPostCard key={post.id} post={post} onLike={onLike} onReport={onReport} />)
      ) : (
        <EmptySocialState title="No approved posts yet" body="Posts will appear here after admin review." />
      )}
    </main>
  );
}

function UploadView({ user, postForm, updatePost, liveReleases, submittingPost, submitPost, socialSuspension }) {
  if (!user) {
    return (
      <CenteredPanel icon={PlusSquare} title="Log in to upload" body="Artist and label accounts can submit posts for admin review.">
        <Link to="/login">
          <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">Log in</Button>
        </Link>
      </CenteredPanel>
    );
  }

  return (
    <main className="mx-auto max-w-2xl">
      <section className="rounded-2xl border border-white/10 bg-surface p-5 sm:p-6">
        <div className="mb-5 flex items-center gap-3">
          <Megaphone className="h-5 w-5 text-[#66a8ff]" />
          <div>
            <h2 className="font-unbounded text-xl text-white">Upload a post</h2>
            <p className="text-sm text-gray-400">Share a recent song, visual, smart link, or artist update.</p>
          </div>
        </div>
        <form onSubmit={submitPost} className="space-y-3">
          <Textarea disabled={socialSuspension?.active} value={postForm.body} onChange={(e) => updatePost('body', e.target.value)} placeholder="What are you sharing?" className="min-h-[180px] bg-surface-elevated border-white/10 text-white" />
          <select disabled={socialSuspension?.active} value={postForm.release_id} onChange={(e) => updatePost('release_id', e.target.value)} className="w-full rounded-md border border-white/10 bg-surface-elevated px-3 py-2 text-sm text-white">
            <option value="">Attach a recent release</option>
            {liveReleases.map((release) => (
              <option key={release.id} value={release.id}>{release.title}</option>
            ))}
          </select>
          <Input disabled={socialSuspension?.active} value={postForm.media_url} onChange={(e) => updatePost('media_url', e.target.value)} placeholder="Image or video URL" className="bg-surface-elevated border-white/10 text-white" />
          <Input disabled={socialSuspension?.active} value={postForm.link_url} onChange={(e) => updatePost('link_url', e.target.value)} placeholder="Smart link or external URL" className="bg-surface-elevated border-white/10 text-white" />
          <label className="flex items-center gap-2 text-sm text-gray-300">
            <Checkbox disabled={socialSuspension?.active} checked={postForm.is_sponsored} onCheckedChange={(checked) => updatePost('is_sponsored', Boolean(checked))} />
            Paid or sponsored post
          </label>
          <p className="text-xs leading-5 text-gray-500">
            If this post has a paid, gifted, affiliate, brand, or partner connection, mark it sponsored and disclose that connection in your post text. See the <Link to="/sponsored-content-policy" className="text-[#66a8ff] hover:text-white">Sponsored Content Policy</Link>.
          </p>
          {postForm.is_sponsored && (
            <Input disabled={socialSuspension?.active} value={postForm.sponsor_name} onChange={(e) => updatePost('sponsor_name', e.target.value)} placeholder="Sponsor or brand name" className="bg-surface-elevated border-white/10 text-white" />
          )}
          <Button type="submit" disabled={submittingPost || socialSuspension?.active} className="w-full bg-[#0070f3] text-white hover:bg-[#328bf6]">
            {submittingPost ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
            Submit For Review
          </Button>
        </form>
      </section>
    </main>
  );
}

function ExploreView({ searchTerm, setSearchTerm, runSearch, searching, results, onLike, onReport }) {
  const hasResults = results.artists.length || results.posts.length;
  const explorePosts = hasResults ? results.posts : [];
  return (
    <main className="mx-auto max-w-4xl space-y-5">
      <form onSubmit={runSearch} className="rounded-2xl border border-white/10 bg-surface p-4">
        <div className="flex gap-3">
          <Input value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder="Search artists, profiles, songs, posts..." className="h-12 bg-surface-elevated border-white/10 text-white" />
          <Button type="submit" disabled={searching} className="h-12 bg-[#0070f3] text-white hover:bg-[#328bf6]">
            {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          </Button>
        </div>
      </form>

      {hasResults ? (
        <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
          <section className="space-y-3">
            <h2 className="font-unbounded text-lg text-white">Profiles</h2>
            {results.artists.map((artist) => (
              <Link key={artist.id} to={`/artist/${artist.public_slug || artist.id}`} className="block rounded-2xl border border-white/10 bg-surface p-4 hover:border-[#66a8ff]/40">
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#0070f3]/15 text-sm font-semibold text-[#66a8ff]">
                    {(artist.name || 'A').slice(0, 1)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="truncate font-semibold text-white">{artist.name}</p>
                      {artist.verified && <VerifiedBadge />}
                    </div>
                    <p className="truncate text-sm text-gray-400">{artist.headline || artist.hometown || 'Artist profile'}</p>
                    <p className="mt-1 text-xs text-gray-500">{artist.post_count || 0} posts</p>
                  </div>
                </div>
              </Link>
            ))}
          </section>
          <section className="space-y-3">
            <h2 className="font-unbounded text-lg text-white">Posts</h2>
            {results.posts.map((post) => <SocialPostCard key={post.id} post={post} onLike={onLike} onReport={onReport} compact />)}
          </section>
        </div>
      ) : (
        <section className="grid gap-2 sm:grid-cols-3">
          {fallbackStories.concat(fallbackStories.slice(0, 3)).map((item, index) => (
            <button key={`${item.name}-${index}`} type="button" className={`relative aspect-square overflow-hidden rounded-lg bg-gradient-to-br ${item.accent} p-[1px]`}>
              <span className="flex h-full w-full items-center justify-center bg-black/30 text-lg font-bold text-white">{item.name}</span>
            </button>
          ))}
          {explorePosts.map((post) => <SocialPostCard key={post.id} post={post} onLike={onLike} onReport={onReport} compact />)}
        </section>
      )}
    </main>
  );
}

function ProfileView({
  user,
  socialProfile,
  socialProfileForm,
  updateSocialProfile,
  savingProfile,
  saveSocialProfile,
  socialSuspension,
  myStatus,
  profileStats,
  appealDraft,
  setAppealDraft,
  submitAppeal,
  onUpload,
  onVerify,
}) {
  if (!user) {
    return (
      <CenteredPanel icon={UserCircle} title="Log in to view your profile" body="Your social profile shows posts, pending reviews, appeals, and blue badge status.">
        <Link to="/login">
          <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">Log in</Button>
        </Link>
      </CenteredPanel>
    );
  }

  const profileImage = getProfileImage(socialProfile, user);
  const displayName = getProfileDisplayName(socialProfile, user);
  const bannerImage = socialProfile?.banner_image_url || user?.social_banner_image_url || '';

  return (
    <main className="mx-auto max-w-5xl space-y-6">
      <section className="overflow-hidden rounded-2xl border border-white/10 bg-surface">
        <div className="relative h-44 bg-gradient-to-br from-[#111827] via-[#123b7a] to-[#0a0a0a]">
          {bannerImage ? <img src={bannerImage} alt="" className="h-full w-full object-cover" /> : null}
          <div className="absolute inset-0 bg-black/20" />
        </div>
        <div className="px-5 pb-5 sm:px-6 sm:pb-6">
          <div className="-mt-12 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex items-end gap-4">
              <div className="flex h-24 w-24 shrink-0 overflow-hidden rounded-full border-4 border-surface bg-[#0070f3] text-3xl font-bold text-white shadow-xl">
                {profileImage ? (
                  <img src={profileImage} alt="" className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center">{displayName.slice(0, 1).toUpperCase()}</div>
                )}
              </div>
              <div className="pb-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-unbounded text-2xl text-white">{displayName}</h2>
                  {user.verified && <VerifiedBadge />}
                </div>
                <p className="text-sm text-gray-400">{socialProfile?.bio || user.email}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <a href="#social-profile-editor" className="inline-flex h-10 items-center justify-center rounded-md border border-white/10 px-4 text-sm font-medium text-white transition-colors hover:bg-white/5">
                <Pencil className="mr-2 h-4 w-4" />
                Edit Profile
              </a>
              <Button type="button" variant="outline" onClick={onVerify} className="border-white/10 text-white hover:bg-white/5">
                <BadgeCheck className="mr-2 h-4 w-4" />
                Verify
              </Button>
              <Button type="button" onClick={onUpload} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                <PlusSquare className="mr-2 h-4 w-4" />
                Upload
              </Button>
            </div>
          </div>
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <ProfileStat label="Posts" value={profileStats.posts} />
            <ProfileStat label="Pending" value={profileStats.pending} />
            <ProfileStat label="Appeals" value={profileStats.appeals} />
            <ProfileStat label="Needs review" value={profileStats.rejected} />
          </div>
        </div>
      </section>

      <ProfileEditor
        form={socialProfileForm}
        updateField={updateSocialProfile}
        saving={savingProfile}
        onSubmit={saveSocialProfile}
        disabled={socialSuspension?.active}
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_0.9fr]">
        <section className="rounded-2xl border border-white/10 bg-surface p-5">
          <div className="mb-4 flex items-center gap-3">
            <Grid3X3 className="h-5 w-5 text-[#66a8ff]" />
            <h3 className="font-unbounded text-lg text-white">Your posts</h3>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {(myStatus?.posts || []).slice(0, 12).map((post) => (
              <div key={post.id} className="rounded-xl border border-white/10 bg-black/20 p-4">
                <p className="line-clamp-4 min-h-20 text-sm leading-6 text-gray-200">{post.body}</p>
                <div className="mt-3 flex items-center justify-between text-xs">
                  <span className="capitalize text-gray-500">{(post.review_status || '').replace(/_/g, ' ')}</span>
                  <span className="text-gray-600">{post.created_at ? new Date(post.created_at).toLocaleDateString() : ''}</span>
                </div>
              </div>
            ))}
            {!(myStatus?.posts || []).length && <EmptyLine text="No posts submitted yet." />}
          </div>
        </section>

        <AppealPanel myStatus={myStatus} appealDraft={appealDraft} setAppealDraft={setAppealDraft} submitAppeal={submitAppeal} />
      </div>
    </main>
  );
}

function ProfileEditor({ form, updateField, saving, onSubmit, disabled = false }) {
  return (
    <section id="social-profile-editor" className="scroll-mt-24 rounded-2xl border border-white/10 bg-surface p-5 sm:p-6">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Camera className="h-5 w-5 text-[#66a8ff]" />
          <h3 className="font-unbounded text-lg text-white">Edit profile</h3>
        </div>
        <Button type="submit" form="social-profile-form" disabled={saving || disabled} className="hidden bg-white text-black hover:bg-gray-200 sm:inline-flex">
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Pencil className="mr-2 h-4 w-4" />}
          Save Profile
        </Button>
      </div>
      <form id="social-profile-form" onSubmit={onSubmit} className="grid gap-4 lg:grid-cols-[1fr_1fr]">
        <div className="space-y-3">
          <Input disabled={disabled} value={form.display_name} onChange={(e) => updateField('display_name', e.target.value)} placeholder="Display name" className="bg-surface-elevated border-white/10 text-white" />
          <Textarea disabled={disabled} value={form.bio} onChange={(e) => updateField('bio', e.target.value)} placeholder="Bio" className="min-h-[132px] bg-surface-elevated border-white/10 text-white" />
        </div>
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <IconInput disabled={disabled} icon={Camera} value={form.profile_image_url} onChange={(value) => updateField('profile_image_url', value)} placeholder="Profile picture URL" />
            <IconInput disabled={disabled} icon={ImageIcon} value={form.banner_image_url} onChange={(value) => updateField('banner_image_url', value)} placeholder="Banner image URL" />
          </div>
          <IconInput disabled={disabled} icon={LinkIcon} value={form.website} onChange={(value) => updateField('website', value)} placeholder="Website" />
          <div className="grid gap-3 sm:grid-cols-3">
            <Input disabled={disabled} value={form.instagram} onChange={(e) => updateField('instagram', e.target.value)} placeholder="Instagram URL" className="bg-surface-elevated border-white/10 text-white" />
            <Input disabled={disabled} value={form.tiktok} onChange={(e) => updateField('tiktok', e.target.value)} placeholder="TikTok URL" className="bg-surface-elevated border-white/10 text-white" />
            <Input disabled={disabled} value={form.youtube} onChange={(e) => updateField('youtube', e.target.value)} placeholder="YouTube URL" className="bg-surface-elevated border-white/10 text-white" />
          </div>
          <Button type="submit" disabled={saving || disabled} className="w-full bg-white text-black hover:bg-gray-200 sm:hidden">
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Pencil className="mr-2 h-4 w-4" />}
            Save Profile
          </Button>
        </div>
      </form>
    </section>
  );
}

function IconInput({ icon: Icon, value, onChange, placeholder, disabled = false }) {
  return (
    <div className="relative">
      <Icon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
      <Input disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="bg-surface-elevated border-white/10 pl-9 text-white" />
    </div>
  );
}

function VerificationView({ user, verification, verificationForm, updateVerification, submittingVerification, submitVerification }) {
  if (!user) {
    return (
      <CenteredPanel icon={BadgeCheck} title="Log in to request verification" body="Verification applications are reviewed from your signed-in social account.">
        <Link to="/login">
          <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">Log in</Button>
        </Link>
      </CenteredPanel>
    );
  }

  return (
    <main className="mx-auto max-w-2xl space-y-5">
      <VerificationPanel
        verification={verification}
        verificationForm={verificationForm}
        updateVerification={updateVerification}
        submittingVerification={submittingVerification}
        submitVerification={submitVerification}
      />
    </main>
  );
}

function VerificationPanel({ verification, verificationForm, updateVerification, submittingVerification, submitVerification }) {
  return (
    <section className="rounded-2xl border border-white/10 bg-surface p-5">
      <div className="mb-4 flex items-center gap-3">
        <BadgeCheck className="h-5 w-5 text-[#66a8ff]" />
        <h3 className="font-unbounded text-lg text-white">Blue Badge</h3>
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
  );
}

function AppealPanel({ myStatus, appealDraft, setAppealDraft, submitAppeal }) {
  return (
    <section className="rounded-2xl border border-white/10 bg-surface p-5">
      <div className="mb-4 flex items-center gap-3">
        <ShieldCheck className="h-5 w-5 text-[#66a8ff]" />
        <h3 className="font-unbounded text-lg text-white">Appeals</h3>
      </div>
      <form onSubmit={submitAppeal} className="space-y-3">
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
  );
}

function ProfileStat({ label, value }) {
  return (
    <div className="rounded-xl border border-white/10 bg-black/20 p-4 text-center">
      <p className="font-unbounded text-2xl text-white">{value}</p>
      <p className="mt-1 text-xs uppercase tracking-[0.16em] text-gray-500">{label}</p>
    </div>
  );
}

function CenteredPanel({ icon: Icon, title, body, children }) {
  return (
    <main className="mx-auto max-w-xl rounded-2xl border border-white/10 bg-surface p-8 text-center">
      <Icon className="mx-auto mb-4 h-10 w-10 text-[#66a8ff]" />
      <h2 className="font-unbounded text-2xl text-white">{title}</h2>
      <p className="mt-2 text-sm text-gray-400">{body}</p>
      <div className="mt-5">{children}</div>
    </main>
  );
}

function EmptySocialState({ title, body, icon: Icon = Sparkles }) {
  return (
    <div className="rounded-2xl border border-dashed border-white/10 bg-surface p-10 text-center">
      <Icon className="mx-auto mb-3 h-8 w-8 text-[#66a8ff]" />
      <p className="font-semibold text-white">{title}</p>
      <p className="mt-2 text-sm text-gray-400">{body}</p>
    </div>
  );
}

function EmptyLine({ text }) {
  return <div className="rounded-xl border border-dashed border-white/10 p-6 text-center text-sm text-gray-500">{text}</div>;
}
