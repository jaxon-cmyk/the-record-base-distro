import { useState, useEffect } from 'react';
import { Layout } from '../components/Layout';
import { authAPI, complianceAPI, dashboardAPI, releasesAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import TaxComplianceModule from '../components/TaxComplianceModule';
import { 
  Music, TrendingUp, DollarSign, Clock, 
  Disc, Play, Loader2, ArrowUpRight, BarChart3, Building2, CheckCircle2, Users, ShieldCheck, Sparkles,
  CalendarClock, AlertTriangle, Link2, Fingerprint, X
} from 'lucide-react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { StableResponsiveContainer } from '../components/StableResponsiveContainer';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip as ChartTooltip
} from 'recharts';
import { formatPlanName, getEffectivePlan, hasArtistRosterAccess as canViewRoster, hasBrandingAccess, hasPaidSubscription, hasPrioritySupportAccess } from '../lib/entitlements';
import { FAST_SUPPORT_SLACK_URL, PRIORITY_SUPPORT_CHAT_URL, SUPPORT_CENTER_URL } from '../lib/support';
import ManualReviewNotice from '../components/ManualReviewNotice';
import { isManualReviewActive } from '../lib/manualReview';

function AccountPriorityBadge({ level }) {
  const normalized = (level || 'default').toLowerCase();
  if (normalized === 'vip') {
    return (
      <span className="inline-flex items-center rounded-full border border-amber-400/30 bg-amber-500/15 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-amber-200">
        Priority VIP
      </span>
    );
  }
  if (normalized === 'priority') {
    return (
      <span className="inline-flex items-center rounded-full border border-[#0070f3]/30 bg-[#0070f3]/15 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-[#8fc2ff]">
        Priority Account
      </span>
    );
  }
  return null;
}

function AccountPlanBadge({ plan }) {
  const normalized = (plan || '').toString().trim().toLowerCase();
  if (!normalized) return null;
  const label = formatPlanName(normalized);
  const tone = {
    trb_core: 'border-emerald-400/30 bg-emerald-500/15 text-emerald-200',
    trb_grow: 'border-lime-400/30 bg-lime-500/15 text-lime-200',
    trb_select: 'border-[#0070f3]/35 bg-[#0070f3]/15 text-[#9fc8ff]',
    musician: 'border-sky-400/30 bg-sky-500/15 text-sky-200',
    musician_pro: 'border-violet-400/30 bg-violet-500/15 text-violet-200',
    label: 'border-[#0070f3]/30 bg-[#0070f3]/15 text-[#8fc2ff]',
    api_portal: 'border-cyan-400/30 bg-cyan-500/15 text-cyan-200',
    enterprise: 'border-amber-400/30 bg-amber-500/15 text-amber-200',
  }[normalized] || 'border-white/15 bg-white/10 text-gray-200';

  return (
    <span className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] ${tone}`}>
      {label}
    </span>
  );
}

const FREE_ARTIST_DELIVERY_STORES = ['TikTok', 'Instagram', 'Facebook', 'YouTube / YouTube Music'];
const FREE_ARTIST_UPGRADE_CODE = 'JaxonWest';
const FREE_ARTIST_NOTICE_INTERVAL_MS = 24 * 60 * 60 * 1000;

const getQueueStartTime = (release) => release?.edit_submitted_at || release?.submitted_at || release?.created_at;
const formatQueueAge = (release, now = Date.now()) => {
  const startedAt = new Date(getQueueStartTime(release) || 0).getTime();
  if (!startedAt || Number.isNaN(startedAt) || startedAt > now) return 'Queue time unavailable';
  const totalMinutes = Math.floor((now - startedAt) / 60000);
  if (totalMinutes < 60) return `${totalMinutes} min${totalMinutes === 1 ? '' : 's'} in queue`;
  const totalHours = Math.floor(totalMinutes / 60);
  if (totalHours < 24) return `${totalHours} hr${totalHours === 1 ? '' : 's'} in queue`;
  const totalDays = Math.floor(totalHours / 24);
  return `${totalDays} day${totalDays === 1 ? '' : 's'} in queue`;
};
const RELEASE_REVIEW_TIMELINES = [
  ['Artist', '5–7 days'],
  ['Musician', '2–7 days'],
  ['Musician Pro', '2–3 days'],
  ['Label / API Portal', 'Within 24 hours'],
  ['Enterprise', 'Within 24 hours after onboarding approval'],
  ['TRB Select', 'Priority handling; timing confirmed by the partnership team'],
  ['Priority account', 'Within the day'],
  ['Priority VIP', 'Within 12 hours'],
];

export default function Dashboard() {
  const { user, refreshUser } = useAuth();
  const manualReviewLocked = isManualReviewActive(user);
  const [stats, setStats] = useState(null);
  const [releases, setReleases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [labelName, setLabelName] = useState(user?.label_name || '');
  const [labelSaving, setLabelSaving] = useState(false);
  const [labelFeedback, setLabelFeedback] = useState('');
  const [complianceFile, setComplianceFile] = useState(null);
  const [complianceSaving, setComplianceSaving] = useState(false);
  const [complianceFeedback, setComplianceFeedback] = useState('');
  const [showFreeArtistNotice, setShowFreeArtistNotice] = useState(false);
  const [queueAgeNow, setQueueAgeNow] = useState(() => Date.now());
  const canManageLabelBranding = hasBrandingAccess(user);
  const hasArtistRosterAccess = canViewRoster(user);
  const hasPrioritySupport = hasPrioritySupportAccess(user);
  const supportUrl = hasPrioritySupport ? PRIORITY_SUPPORT_CHAT_URL : FAST_SUPPORT_SLACK_URL;
  const supportTitle = hasPrioritySupport ? 'Priority support' : 'Fast support replies';
  const supportCopy = hasPrioritySupport
    ? 'Your API+ account includes priority support in The Record Base Chat.'
    : 'Want super fast replies? Join the regular Record Base support Slack for quicker help.';
  const supportDisplayUrl = hasPrioritySupport ? 'chat.therecordbase.com' : 'therecordbasesupport Slack invite';
  const hasW9 = (user?.compliance_status || (user?.w9_verified ? 'VERIFIED' : 'PENDING')).toUpperCase() === 'VERIFIED';
  const effectivePlan = getEffectivePlan(user);
  const cancellationScheduled = Boolean(user?.subscription_cancel_at_period_end && user?.subscription_status === 'canceling' && hasPaidSubscription(user));
  const cancellationDate = user?.subscription_current_period_end || user?.subscription_expires_at;
  const cancellationDateLabel = cancellationDate && !Number.isNaN(new Date(cancellationDate).getTime())
    ? new Date(cancellationDate).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })
    : 'the end of your current billing period';
  const isFreeArtistPlan = effectivePlan === 'artist' && !hasPaidSubscription(user);
  const streamActivityData = Array.isArray(stats?.stream_activity_data) ? stats.stream_activity_data : [];
  const estimatedUsagePayment = Number(stats?.estimated_payment || 0);
  const estimatedUsageGrossPayment = Number(stats?.estimated_gross_payment || estimatedUsagePayment || 0);
  const estimatedUsagePlatformFees = Number(stats?.estimated_platform_fees || 0);
  const estimatedUsageRate = Number(stats?.estimated_stream_rate || 0);
  const estimatedUsageStreams = Number(stats?.estimated_streams || 0);
  const planRoyaltyPercent = Number(stats?.plan_royalty_percent || 0);
  const showTrbFeeBreakdown = !(
    hasPaidSubscription(user)
    || effectivePlan === 'enterprise'
    || ['label_owner', 'label_manager'].includes(user?.role)
    || Boolean(user?.enterprise_portal_enabled || user?.enterprise_access_enabled || user?.enterprise_partner)
  );
  const nextUnlocks = {
    artist: ['All-store delivery with Musician', 'Roster slots with Musician Pro', 'Custom branding with Label'],
    musician: ['Roster slots with Musician Pro', 'Custom label branding with Musician Pro', 'Unlimited artists with Label'],
    musician_pro: ['Unlimited artists with Label', 'API access with Label', 'Enterprise onboarding support'],
    label: ['Enterprise onboarding support', 'Priority release handling', 'Larger roster support'],
    api_portal: ['Enterprise onboarding support', 'Private portal support', 'Dedicated queue'],
  };

  useEffect(() => {
    loadStats(true);
    const refreshTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') loadStats(false);
    }, 60000);

    return () => window.clearInterval(refreshTimer);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setQueueAgeNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    refreshUser().catch((err) => {
      console.error('Failed to refresh dashboard user:', err);
    });
  }, [refreshUser]);

  useEffect(() => {
    setLabelName(user?.label_name || '');
  }, [user?.label_name]);

  useEffect(() => {
    if (!isFreeArtistPlan) {
      setShowFreeArtistNotice(false);
      return;
    }

    const accountKey = user?._id || user?.id || user?.email;
    if (!accountKey || typeof window === 'undefined') return;
    const storageKey = `trb-free-artist-delivery-notice:${accountKey}`;
    const lastShownAt = Number(window.localStorage.getItem(storageKey) || 0);
    if (Date.now() - lastShownAt < FREE_ARTIST_NOTICE_INTERVAL_MS) return;

    window.localStorage.setItem(storageKey, String(Date.now()));
    setShowFreeArtistNotice(true);
  }, [isFreeArtistPlan, user?._id, user?.id, user?.email]);

  const loadStats = async (showLoading = false) => {
    if (showLoading) {
      setLoading(true);
    }
    try {
      const statsPromise = dashboardAPI.getStats(true)
        .then(({ data }) => {
          setStats(data || null);
          return true;
        })
        .catch((err) => {
          console.error('Failed to load dashboard stats:', err);
          return false;
        });

      const releasesPromise = releasesAPI.getAll(undefined, true)
        .then(({ data }) => {
          setReleases(Array.isArray(data) ? data : []);
          return true;
        })
        .catch((err) => {
          console.error('Failed to load dashboard releases:', err);
          return false;
        });

      if (showLoading) {
        await Promise.race([
          statsPromise,
          releasesPromise,
          new Promise((resolve) => window.setTimeout(resolve, 2500)),
        ]);
      }

      await Promise.allSettled([statsPromise, releasesPromise]);
    } catch (err) {
      console.error('Failed to load stats:', err);
    } finally {
      if (showLoading) {
        setLoading(false);
      }
    }
  };

  const handleSaveLabelName = async (e) => {
    e.preventDefault();
    if (!labelName.trim()) return;

    setLabelSaving(true);
    setLabelFeedback('');
    if (manualReviewLocked) {
      setLabelSaving(false);
      setLabelFeedback('Label and profile details are locked while manual review is active.');
      return;
    }
    try {
      await authAPI.updateProfile({ label_name: labelName.trim() });
      await refreshUser();
      setLabelFeedback('Label name updated successfully.');
    } catch (err) {
      setLabelFeedback(err.response?.data?.detail || 'Failed to update label name.');
    } finally {
      setLabelSaving(false);
    }
  };

  const handleComplianceUpload = async (e) => {
    e.preventDefault();
    if (!complianceFile) return;
    if (manualReviewLocked) {
      setComplianceFeedback('Tax and identity documents are locked while manual review is active. Contact support with anything the review team requested.');
      return;
    }
    setComplianceSaving(true);
    setComplianceFeedback('');
    try {
      await complianceAPI.upload(complianceFile);
      await refreshUser();
      setComplianceFile(null);
      setComplianceFeedback('Compliance document uploaded and queued for verification.');
    } catch (err) {
      setComplianceFeedback(err.response?.data?.detail || 'Failed to upload compliance document.');
    } finally {
      setComplianceSaving(false);
    }
  };

  const statCards = [
    {
      label: 'Total Releases',
      value: stats?.total_releases || 0,
      icon: Disc,
      color: 'text-[#0070f3]',
      bgColor: 'bg-[#0070f3]/20'
    },
    {
      label: 'Total Streams',
      value: (stats?.total_streams || 0).toLocaleString(),
      icon: Play,
      color: 'text-emerald-400',
      bgColor: 'bg-emerald-500/20'
    },
    {
      label: 'Total Earnings',
      value: `$${(stats?.total_earnings || stats?.total_revenue || 0).toFixed(2)}`,
      icon: DollarSign,
      color: 'text-amber-400',
      bgColor: 'bg-amber-500/20'
    },
    {
      label: 'Pending Releases',
      value: stats?.pending_releases || 0,
      icon: Clock,
      color: 'text-purple-400',
      bgColor: 'bg-purple-500/20'
    },
    ...(hasArtistRosterAccess ? [{
      label: 'Roster Artists',
      value: stats?.roster_total || 0,
      icon: Users,
      color: 'text-cyan-300',
      bgColor: 'bg-cyan-500/20'
    }] : []),
    ...((['manager', 'label', 'enterprise'].includes(effectivePlan)) ? [{
      label: 'Owner Review',
      value: stats?.owner_review_releases || 0,
      icon: ShieldCheck,
      color: 'text-orange-300',
      bgColor: 'bg-orange-500/20'
    }] : []),
  ];

  const sortedReleases = [...releases].sort((left, right) => new Date(right.created_at || 0) - new Date(left.created_at || 0));
  const commandCenterItems = sortedReleases
    .filter((release) => release.status !== 'deleted')
    .slice(0, 4)
    .map((release) => {
      const releaseDate = release.release_date ? new Date(release.release_date) : null;
      const isUpcoming = releaseDate && !Number.isNaN(releaseDate.getTime()) && releaseDate > new Date();
      const isTakenDown = release.status === 'takedown_completed';
      const isBlocked = ['rejected', 'store_rejected', 'takedown_requested'].includes(release.status);
      const needsAction = release.status === 'draft' || release.status === 'owner_review' || isBlocked;
      return {
        ...release,
        badge: isTakenDown ? 'Taken Down' : isBlocked ? 'Needs Fix' : isUpcoming ? 'Scheduled' : needsAction ? 'Action Needed' : 'In Motion',
        badgeClass: isTakenDown
          ? 'text-red-300 border-red-500/30 bg-red-500/10'
          : isBlocked
          ? 'text-red-300 border-red-500/30 bg-red-500/10'
          : isUpcoming
          ? 'text-cyan-200 border-cyan-500/30 bg-cyan-500/10'
          : needsAction
          ? 'text-amber-200 border-amber-500/30 bg-amber-500/10'
          : 'text-emerald-200 border-emerald-500/30 bg-emerald-500/10',
        helper: isTakenDown
          ? 'This release has been taken down from stores and remains saved in your catalog history.'
          : isBlocked
          ? (release.store_rejection_reason || release.rejection_reason || 'Review this release before delivery can continue.')
          : release.status === 'draft'
          ? 'Finish assets and submit when you are ready.'
          : release.status === 'owner_review'
          ? 'Waiting on owner or manager approval before platform review.'
          : isUpcoming
          ? `Scheduled for ${releaseDate.toLocaleDateString()}`
          : 'Share your link, monitor delivery, and keep campaign momentum going.',
      };
    });

  const commandCenterSummary = [
    {
      label: 'Upcoming Releases',
      value: releases.filter((release) => release.release_date && new Date(release.release_date) > new Date()).length,
      icon: CalendarClock,
      tone: 'text-cyan-300 bg-cyan-500/15',
    },
    {
      label: 'Action Needed',
      value: releases.filter((release) => ['draft', 'owner_review', 'rejected', 'store_rejected'].includes(release.status)).length,
      icon: AlertTriangle,
      tone: 'text-amber-300 bg-amber-500/15',
    },
    {
      label: 'Share-Ready Links',
      value: releases.filter((release) => release.smart_link_url).length,
      icon: Link2,
      tone: 'text-[#66a8ff] bg-[#0070f3]/15',
    },
  ];

  const fingerprintRelease = [...sortedReleases].find((release) => release?.upc || release?.isrc || (release?.tracks || []).some((track) => track?.isrc))
    || sortedReleases[0]
    || null;
  const fingerprintTrack = fingerprintRelease?.tracks?.find((track) => track?.isrc) || fingerprintRelease?.tracks?.[0] || null;
  const displayIsrc = fingerprintTrack?.isrc || fingerprintRelease?.isrc || 'Not set yet';
  const displayUpc = fingerprintRelease?.upc || 'Not set yet';

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-unbounded text-2xl sm:text-3xl font-bold text-white" data-testid="dashboard-title">
                Hello, {user?.artist_name || user?.name}
              </h1>
              <AccountPlanBadge plan={effectivePlan || user?.plan || user?.active_paid_plan} />
              <AccountPriorityBadge level={user?.account_priority_level} />
            </div>
            <p className="text-gray-400 mt-2 max-w-2xl">
              Everything you need to keep releases moving is right here. Start a new upload, check what’s ready, or come back whenever it fits your day.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            {manualReviewLocked ? (
              <Button className="w-full cursor-not-allowed bg-white/10 text-gray-400 sm:w-auto hover:bg-white/10" disabled data-testid="dashboard-upload-music-btn">
                <Music className="w-4 h-4 mr-2" />
                Upload Music
              </Button>
            ) : (
              <Link to="/upload?mode=music">
                <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white w-full sm:w-auto" data-testid="dashboard-upload-music-btn">
                  <Music className="w-4 h-4 mr-2" />
                  Upload Music
                </Button>
              </Link>
            )}
          </div>
        </div>

        <ManualReviewNotice user={user} className="mb-8" />

        {cancellationScheduled && (
          <section className="mb-8 rounded-xl border border-amber-400/30 bg-amber-500/10 p-5" aria-label="Subscription cancellation date">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-200">Cancellation scheduled</p>
            <p className="mt-2 text-sm text-amber-50">
              Your {formatPlanName(effectivePlan)} plan and its perks remain active until {cancellationDateLabel}. It will not renew after that date.
            </p>
            <Link to="/billing" className="mt-3 inline-block text-sm font-semibold text-amber-200 underline underline-offset-4">View billing details</Link>
          </section>
        )}

        {(stats?.open_cases || []).length > 0 && (
          <motion.section
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-8 rounded-xl border border-red-400/30 bg-red-500/10 p-5"
            aria-label="Account case notice"
          >
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-red-200">Account case requiring attention</p>
                <h2 className="mt-2 font-unbounded text-lg font-semibold text-white">
                  You have {stats.open_case_count === 1 ? 'an account case' : 'account cases'} to review.
                </h2>
                <p className="mt-2 text-sm text-red-50/80">{stats.open_cases[0].title}: {stats.open_cases[0].customer_message}</p>
              </div>
              <Link to="/billing" className="shrink-0">
                <Button className="bg-white text-black hover:bg-gray-100">Review case</Button>
              </Link>
            </div>
          </motion.section>
        )}

        {showFreeArtistNotice && (
          <motion.section
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-8 border border-amber-400/30 bg-amber-400/10 p-5"
            aria-label="Free Artist plan delivery notice"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-200">Your Artist plan delivery</p>
                <h2 className="mt-2 font-unbounded text-lg font-semibold text-white">New releases are currently routed to selected stores.</h2>
                <p className="mt-2 text-sm leading-6 text-amber-50/85">
                  Included: {FREE_ARTIST_DELIVERY_STORES.join(', ')}. Upgrade for the full store network and additional plan perks.
                </p>
                <p className="mt-3 text-sm text-white">Use code <span className="font-semibold text-amber-200">{FREE_ARTIST_UPGRADE_CODE}</span> at checkout.</p>
                <Link to={`/pricing?promo=${encodeURIComponent(FREE_ARTIST_UPGRADE_CODE)}`} className="mt-4 inline-flex">
                  <Button className="bg-amber-400 text-black hover:bg-amber-300">
                    See paid plans
                    <ArrowUpRight className="ml-2 h-4 w-4" />
                  </Button>
                </Link>
              </div>
              <button
                type="button"
                onClick={() => setShowFreeArtistNotice(false)}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center text-amber-100/70 transition-colors hover:bg-amber-100/10 hover:text-white"
                aria-label="Dismiss delivery notice"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </motion.section>
        )}

        {loading && !stats && releases.length === 0 ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
          </div>
        ) : (
          <>
            <motion.a
              href={supportUrl}
              target="_blank"
              rel="noreferrer"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              className={`mb-8 block rounded-2xl border p-5 transition-colors ${
                hasPrioritySupport
                  ? 'border-amber-400/25 bg-amber-500/10 hover:border-amber-300/45'
                  : 'border-[#66a8ff]/25 bg-[#0070f3]/10 hover:border-[#66a8ff]/45'
              }`}
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className={`text-xs font-semibold uppercase tracking-[0.18em] ${hasPrioritySupport ? 'text-amber-200' : 'text-[#9cc7ff]'}`}>
                    {supportTitle}
                  </p>
                  <p className="mt-2 text-sm text-gray-200">{supportCopy}</p>
                </div>
                <span className={`inline-flex min-h-10 items-center rounded-lg px-4 text-sm font-semibold ${
                  hasPrioritySupport ? 'bg-amber-400 text-black' : 'bg-[#0070f3] text-white'
                }`}>
                    {supportDisplayUrl}
                </span>
              </div>
            </motion.a>

            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3 }}
              className="mb-8 overflow-hidden rounded-2xl border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(0,112,243,0.18),rgba(12,12,12,0.96)_62%)]"
            >
              <div className="flex flex-col gap-6 p-6 sm:p-7 lg:flex-row lg:items-center lg:justify-between">
                <div className="max-w-2xl">
                  <p className="text-xs uppercase tracking-[0.22em] text-[#66a8ff] mb-3">Welcome back</p>
                  <h2 className="font-unbounded text-2xl sm:text-3xl font-bold text-white">
                    Keep things moving at your own pace.
                  </h2>
                  <p className="mt-3 text-sm sm:text-base text-gray-300 leading-7">
                    Upload a release, check on what’s ready, or update compliance when you have a moment. We’ll keep the important stuff organized for you.
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-3 lg:min-w-[420px]">
                  <div className="rounded-xl border border-white/10 bg-black/20 p-4">
                    <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Today</p>
                    <p className="mt-2 text-lg font-semibold text-white">Ready when you are</p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-black/20 p-4">
                    <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Focus</p>
                    <p className="mt-2 text-lg font-semibold text-white">Releases &amp; payouts</p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-black/20 p-4">
                    <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Tip</p>
                    <p className="mt-2 text-lg font-semibold text-white">Start with upload</p>
                  </div>
                </div>
              </div>
            </motion.div>

            {canManageLabelBranding && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3 }}
                className="mb-8 p-6 rounded-lg bg-surface border border-white/10"
                data-testid="label-branding-card"
              >
                <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-6">
                  <div className="max-w-2xl">
                    <div className="flex items-center gap-3 mb-3">
                      <div className="w-10 h-10 rounded-lg bg-[#0070f3]/15 flex items-center justify-center">
                        <Building2 className="w-5 h-5 text-[#0070f3]" />
                      </div>
                      <div>
                        <h2 className="font-unbounded text-xl text-white">Label Branding</h2>
                        <p className="text-sm text-gray-400">Choose the record label name shown across your releases.</p>
                      </div>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                      <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">Current Label</p>
                      <p className="text-xl text-white font-semibold">{user?.label_name || 'No label name set yet'}</p>
                      <p className="text-sm text-gray-400 mt-2">
                        Your releases will show "Provided to YouTube by {user?.label_name || '[Your Label Name]'}"
                      </p>
                    </div>
                  </div>

                  <form onSubmit={handleSaveLabelName} className="w-full lg:max-w-md space-y-3">
                    <div>
                      <Label htmlFor="dashboard-label-name" className="text-gray-300">Record Label Name</Label>
                      <Input
                        id="dashboard-label-name"
                        value={labelName}
                        onChange={(e) => setLabelName(e.target.value)}
                        placeholder="Enter your label name"
                        className="mt-1 bg-surface-elevated border-white/10 text-white"
                        data-testid="dashboard-label-name"
                        disabled={manualReviewLocked}
                      />
                    </div>
                    <Button
                      type="submit"
                      disabled={labelSaving || manualReviewLocked || !labelName.trim() || labelName.trim() === (user?.label_name || '').trim()}
                      className="bg-[#0070f3] hover:bg-[#328bf6] text-white"
                      data-testid="dashboard-save-label-name"
                    >
                      {labelSaving ? (
                        <>
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                          Saving...
                        </>
                      ) : (
                        'Save Label Name'
                      )}
                    </Button>
                    {labelFeedback && (
                      <p className={`text-sm flex items-center gap-2 ${labelFeedback.includes('successfully') ? 'text-emerald-400' : 'text-red-400'}`}>
                        {labelFeedback.includes('successfully') && <CheckCircle2 className="w-4 h-4" />}
                        {labelFeedback}
                      </p>
                    )}
                  </form>
                </div>
              </motion.div>
            )}

            <div className="grid gap-4 lg:grid-cols-2 mb-8">
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: 0.08 }}
                className="rounded-lg border border-white/10 bg-surface p-6"
                data-testid="compliance-status-card"
              >
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 rounded-lg bg-[#0070f3]/15 flex items-center justify-center">
                    {hasW9 ? <ShieldCheck className="w-5 h-5 text-emerald-300" /> : <Clock className="w-5 h-5 text-amber-300" />}
                  </div>
                  <div>
                    <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff]">Compliance Status</p>
                    <h2 className="font-unbounded text-xl text-white">Identity &amp; Payouts</h2>
                  </div>
                </div>

                {hasW9 ? (
                  <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/10 p-4">
                    <div className="flex items-center gap-3">
                      <ShieldCheck className="w-5 h-5 text-emerald-300" />
                      <p className="font-semibold text-emerald-100">Identity Verified &amp; Payouts Active.</p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <span className="inline-flex rounded-full border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-sm font-semibold text-amber-100">
                      Payout Status: Pending (Tax Form Required).
                    </span>
                    <form onSubmit={handleComplianceUpload} className="space-y-3">
                      <Input
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                        onChange={(event) => setComplianceFile(event.target.files?.[0] || null)}
                        disabled={manualReviewLocked}
                        className="bg-surface-elevated border-white/10 text-white"
                      />
                      <Button
                        type="submit"
                        disabled={!complianceFile || complianceSaving || manualReviewLocked}
                        className="bg-[#0070f3] hover:bg-[#328bf6] text-white"
                      >
                        {complianceSaving ? 'Uploading...' : 'Upload W-9'}
                      </Button>
                    </form>
                    {complianceFeedback && (
                      <p className={`text-sm ${complianceFeedback.includes('Failed') ? 'text-red-400' : 'text-emerald-300'}`}>
                        {complianceFeedback}
                      </p>
                    )}
                    <TaxComplianceModule />
                  </div>
                )}
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: 0.12 }}
                className="rounded-lg border border-white/10 bg-surface p-6"
                data-testid="digital-fingerprint-card"
              >
                  <div className="flex items-center gap-3 mb-4">
                    <div className="w-10 h-10 rounded-lg bg-[#0070f3]/15 flex items-center justify-center">
                      <Fingerprint className="w-5 h-5 text-[#66a8ff]" />
                    </div>
                    <div>
                      <h2 className="font-unbounded text-xl text-white">Release codes</h2>
                    </div>
                  </div>

                {fingerprintRelease ? (
                  <div className="space-y-4">
                    <div className="rounded-2xl border border-white/10 bg-surface-elevated p-4">
                      <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Release</p>
                      <p className="mt-1 font-semibold text-white">{fingerprintRelease.title || 'Untitled release'}</p>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-2xl border border-white/10 bg-surface-elevated p-4">
                        <p className="text-xs uppercase tracking-[0.2em] text-gray-500">UPC</p>
                        <p className="mt-2 font-mono text-lg text-white">{displayUpc}</p>
                      </div>
                      <div className="rounded-2xl border border-white/10 bg-surface-elevated p-4">
                        <p className="text-xs uppercase tracking-[0.2em] text-gray-500">ISRC</p>
                        <p className="mt-2 font-mono text-lg text-white">{displayIsrc}</p>
                      </div>
                    </div>
                    <p className="text-sm text-gray-400">
                      These are the registration codes tied to your release and track metadata.
                    </p>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-dashed border-white/10 bg-surface-elevated p-6 text-sm text-gray-400">
                    Add a release to see its UPC and ISRC codes here.
                  </div>
                )}
              </motion.div>
            </div>

            {/* Stats Grid */}
            <div className={`grid grid-cols-2 ${statCards.length > 4 ? 'xl:grid-cols-6 lg:grid-cols-3' : 'lg:grid-cols-4'} gap-4 mb-8`}>
              {statCards.map((stat, i) => {
                const Icon = stat.icon;
                return (
                  <motion.div
                    key={i}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3, delay: i * 0.05 }}
                    className="p-6 rounded-lg bg-surface border border-white/10"
                    data-testid={`stat-card-${i}`}
                  >
                    <div className="flex items-center justify-between mb-4">
                      <div className={`w-10 h-10 rounded-lg ${stat.bgColor} flex items-center justify-center`}>
                        <Icon className={`w-5 h-5 ${stat.color}`} />
                      </div>
                      <TrendingUp className="w-4 h-4 text-emerald-400" />
                    </div>
                    <p className="text-gray-400 text-sm mb-1">{stat.label}</p>
                    <p className="font-unbounded text-2xl font-bold text-white">{stat.value}</p>
                  </motion.div>
                );
              })}
            </div>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: 0.12 }}
              className="mb-8 rounded-lg border border-white/10 bg-surface p-6"
              data-testid="dashboard-command-center"
            >
              <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-6 mb-6">
                <div>
                  <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff] mb-2">What’s happening now</p>
                  <h2 className="font-unbounded text-xl text-white">A quick look at your releases</h2>
                  <p className="text-sm text-gray-400 mt-2 max-w-2xl">
                    See upcoming drops, anything that needs a little attention, and links that are ready to share.
                  </p>
                </div>
                <div className="grid sm:grid-cols-3 gap-3 lg:min-w-[420px]">
                  {commandCenterSummary.map((item) => {
                    const Icon = item.icon;
                    return (
                      <div key={item.label} className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                        <div className={`w-9 h-9 rounded-lg flex items-center justify-center mb-3 ${item.tone}`}>
                          <Icon className="w-4 h-4" />
                        </div>
                        <p className="text-xs text-gray-500">{item.label}</p>
                        <p className="font-unbounded text-2xl text-white">{item.value}</p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {commandCenterItems.length === 0 ? (
                <div className="rounded-lg border border-dashed border-white/10 bg-surface-elevated p-6 text-center">
                  <p className="text-white font-medium mb-2">No releases in motion yet</p>
                  <p className="text-sm text-gray-400 mb-4">Your next upload will start filling in the command center automatically.</p>
                  {manualReviewLocked ? (
                    <Button className="cursor-not-allowed bg-white/10 text-gray-400 hover:bg-white/10" disabled>
                      <Music className="w-4 h-4 mr-2" />
                      Start a release
                    </Button>
                  ) : (
                    <Link to="/upload">
                      <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white">
                        <Music className="w-4 h-4 mr-2" />
                        Start a release
                      </Button>
                    </Link>
                  )}
                </div>
              ) : (
                <div className="grid lg:grid-cols-2 gap-4">
                  {commandCenterItems.map((release) => (
                    <div key={release.id} className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                      <div className="flex items-start justify-between gap-3 mb-3">
                        <div>
                          <p className="font-semibold text-white">{release.title}</p>
                          <p className="text-sm text-gray-400">{(release.primary_artists || []).join(', ') || 'Unassigned artist'}</p>
                        </div>
                        <span className={`inline-flex items-center rounded-full border px-3 py-1 text-xs ${release.badgeClass}`}>
                          {release.badge}
                        </span>
                      </div>
                      <p className="text-sm text-gray-300 mb-4">{release.helper}</p>
                      {['pending', 'processing', 'owner_review'].includes((release.status || '').toLowerCase()) && (
                        <p className="mb-4 text-xs font-medium text-[#9fc8ff]" data-testid={`release-queue-age-${release.id}`}>
                          {formatQueueAge(release, queueAgeNow)}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2">
                        <Link to={`/upload?releaseId=${release.id}`}>
                          <Button size="sm" variant="outline" className="border-white/10 text-white hover:bg-white/5">
                            Open Release
                          </Button>
                        </Link>
                        {release.smart_link_url && (
                          <a href={release.smart_link_url} target="_blank" rel="noreferrer">
                            <Button size="sm" variant="ghost" className="text-[#66a8ff] hover:bg-[#0070f3]/10">
                              Open Smart Link
                            </Button>
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </motion.div>

            <div className="grid lg:grid-cols-3 gap-6 mb-6">
              {hasArtistRosterAccess && (
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: 0.18 }}
                  className="p-6 rounded-lg bg-surface border border-white/10"
                >
                  <div className="flex items-center gap-3 mb-4">
                    <div className="w-10 h-10 rounded-lg bg-cyan-500/15 flex items-center justify-center">
                      <Users className="w-5 h-5 text-cyan-300" />
                    </div>
                    <div>
                      <h2 className="font-unbounded font-semibold text-white">Artist Roster</h2>
                      <p className="text-xs text-gray-500">Track readiness before uploads start</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-3 mb-4">
                    <div className="rounded-lg border border-white/10 bg-surface-elevated p-3 text-center">
                      <p className="text-xs text-gray-500">Total</p>
                      <p className="text-xl font-semibold text-white">{stats?.roster_total || 0}</p>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-surface-elevated p-3 text-center">
                      <p className="text-xs text-gray-500">Ready</p>
                      <p className="text-xl font-semibold text-blue-200">{stats?.roster_ready || 0}</p>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-surface-elevated p-3 text-center">
                      <p className="text-xs text-gray-500">Active</p>
                      <p className="text-xl font-semibold text-emerald-300">{stats?.roster_active || 0}</p>
                    </div>
                  </div>
                  <Link to="/enterprise/artists">
                    <Button variant="outline" className="w-full border-white/10 text-white hover:bg-white/5">
                      Open Artist Roster
                      <ArrowUpRight className="w-4 h-4 ml-2" />
                    </Button>
                  </Link>
                </motion.div>
              )}

              {(stats?.assigned_artists || []).length > 0 && (
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: 0.22 }}
                  className="p-6 rounded-lg bg-surface border border-white/10"
                >
                  <div className="flex items-center gap-3 mb-4">
                    <div className="w-10 h-10 rounded-lg bg-[#0070f3]/15 flex items-center justify-center">
                      <Music className="w-5 h-5 text-[#0070f3]" />
                    </div>
                    <div>
                      <h2 className="font-unbounded font-semibold text-white">Roster Workload</h2>
                      <p className="text-xs text-gray-500">Top assigned artists in your release queue</p>
                    </div>
                  </div>
                  <div className="space-y-3">
                    {stats.assigned_artists.map((artist) => (
                      <div key={artist.name} className="flex items-center justify-between rounded-lg border border-white/10 bg-surface-elevated px-3 py-2">
                        <span className="text-sm text-white truncate">{artist.name}</span>
                        <span className="text-xs text-gray-400">{artist.count} release{artist.count === 1 ? '' : 's'}</span>
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}

              {nextUnlocks[effectivePlan] && (
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: 0.26 }}
                  className="p-6 rounded-lg bg-surface border border-white/10"
                >
                  <div className="flex items-center gap-3 mb-4">
                    <div className="w-10 h-10 rounded-lg bg-white/10 flex items-center justify-center">
                      <Sparkles className="w-5 h-5 text-white" />
                    </div>
                    <div>
                      <h2 className="font-unbounded font-semibold text-white">Next Unlocks</h2>
                      <p className="text-xs text-gray-500">Plan upgrades that add the most value next</p>
                    </div>
                  </div>
                  <div className="space-y-3 mb-4">
                    {nextUnlocks[effectivePlan].map((item) => (
                      <div key={item} className="rounded-lg border border-white/10 bg-surface-elevated px-3 py-2 text-sm text-gray-300">
                        {item}
                      </div>
                    ))}
                  </div>
                  <Link to="/pricing">
                    <Button variant="outline" className="w-full border-white/10 text-white hover:bg-white/5">
                      View Plans
                      <ArrowUpRight className="w-4 h-4 ml-2" />
                    </Button>
                  </Link>
                </motion.div>
              )}
            </div>

            {/* Main Content Grid */}
            <div className="grid lg:grid-cols-3 gap-6">
              {/* Streaming Chart */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: 0.2 }}
                className="lg:col-span-2 p-6 rounded-lg bg-surface border border-white/10"
                data-testid="streaming-chart"
              >
                <div className="flex items-center justify-between mb-6">
                  <h2 className="font-unbounded font-semibold text-white">Activity</h2>
                  <span className="text-xs text-gray-400">Recent performance</span>
                </div>
                
                {streamActivityData.length === 0 ? (
                  <div className="h-64 flex flex-col items-center justify-center">
                    <div className="w-16 h-16 rounded-full bg-[#0070f3]/10 flex items-center justify-center mb-4">
                      <BarChart3 className="w-8 h-8 text-[#0070f3]/50" />
                    </div>
                    <p className="text-gray-400 text-center mb-2">No stream activity yet</p>
                    <p className="text-gray-500 text-sm text-center max-w-xs">
                      Imported Spotify and Apple Music reports will show up here once boardroom syncs them.
                    </p>
                  </div>
                ) : (
                  <div className="h-64 min-w-0">
                    <StableResponsiveContainer>
                      <AreaChart data={streamActivityData}>
                        <defs>
                          <linearGradient id="streamActivityGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#0070f3" stopOpacity={0.3}/>
                            <stop offset="95%" stopColor="#0070f3" stopOpacity={0}/>
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#222" vertical={false} />
                        <XAxis
                          dataKey="label"
                          stroke="#555"
                          fontSize={11}
                          tickLine={false}
                          axisLine={{ stroke: '#333' }}
                        />
                        <YAxis
                          stroke="#555"
                          fontSize={11}
                          tickLine={false}
                          axisLine={false}
                          tickFormatter={(value) => Number(value || 0).toLocaleString()}
                        />
                        <ChartTooltip
                          contentStyle={{
                            backgroundColor: '#1a1d24',
                            border: '1px solid rgba(255,255,255,0.1)',
                            borderRadius: '8px',
                            boxShadow: '0 4px 20px rgba(0,0,0,0.5)'
                          }}
                          labelStyle={{ color: '#fff', fontWeight: 600, marginBottom: 4 }}
                          itemStyle={{ color: '#0070f3' }}
                          formatter={(value) => [Number(value || 0).toLocaleString(), 'Streams']}
                        />
                        <Area
                          type="monotone"
                          dataKey="streams"
                          stroke="#0070f3"
                          strokeWidth={2}
                          fill="url(#streamActivityGradient)"
                          dot={{ fill: '#0070f3', strokeWidth: 0, r: 3 }}
                          activeDot={{ r: 6, fill: '#0070f3', stroke: '#fff', strokeWidth: 2 }}
                        />
                      </AreaChart>
                    </StableResponsiveContainer>
                  </div>
                )}
              </motion.div>

              {/* Wallet Summary */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: 0.3 }}
                className="p-6 rounded-lg bg-surface border border-white/10"
                data-testid="wallet-summary"
              >
                <h2 className="font-unbounded font-semibold text-white mb-6">Your wallet</h2>
                
                <div className="text-center py-6 border border-white/10 rounded-lg bg-surface-elevated mb-6">
                  <p className="text-gray-400 text-sm mb-1">Available balance</p>
                  <p className="font-unbounded text-3xl font-bold text-white">
                    ${(stats?.wallet_balance || 0).toFixed(2)}
                  </p>
                  <div className="mt-4 rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-4 py-3">
                    <p className="text-[11px] uppercase tracking-[0.2em] text-emerald-200">Estimated payment</p>
                    <p className="mt-1 font-unbounded text-2xl text-white">
                      ${estimatedUsagePayment.toFixed(2)}
                    </p>
                    <p className="mt-1 text-xs text-emerald-100/70">
                      Based on {estimatedUsageStreams.toLocaleString()} usage rows at ${estimatedUsageRate.toFixed(4)} per usage.
                    </p>
                    <div className={`mt-3 grid gap-2 text-left text-xs text-emerald-100/80 ${showTrbFeeBreakdown ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
                      <div>
                        <p className="uppercase tracking-[0.16em] text-emerald-200/70">Gross</p>
                        <p className="mt-1 text-sm text-white">${estimatedUsageGrossPayment.toFixed(2)}</p>
                      </div>
                      {showTrbFeeBreakdown && (
                        <div>
                          <p className="uppercase tracking-[0.16em] text-emerald-200/70">TRB Fee</p>
                          <p className="mt-1 text-sm text-white">${estimatedUsagePlatformFees.toFixed(2)}</p>
                        </div>
                      )}
                      <div>
                        <p className="uppercase tracking-[0.16em] text-emerald-200/70">You Keep</p>
                        <p className="mt-1 text-sm text-white">
                          {planRoyaltyPercent > 0 ? `${planRoyaltyPercent.toFixed(0)}%` : '—'} • ${estimatedUsagePayment.toFixed(2)}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <Link to="/bank">
                    <Button 
                      variant="outline" 
                      className="w-full border-white/10 text-white hover:bg-white/5"
                      data-testid="view-bank-btn"
                    >
                      View Bank
                      <ArrowUpRight className="w-4 h-4 ml-2" />
                    </Button>
                  </Link>
                </div>

                <div className="mt-6 pt-6 border-t border-white/10">
                  <p className="text-xs text-gray-500 mb-2">Quick snapshot</p>
                  <div className="space-y-2">
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-400">Approved releases</span>
                      <span className="text-white">{stats?.approved_releases || 0}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-400">Pending review</span>
                      <span className="text-amber-400">{stats?.pending_releases || 0}</span>
                    </div>
                  </div>
                </div>
              </motion.div>
            </div>

            {/* Quick Actions */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: 0.4 }}
              className="mt-6 p-6 rounded-lg bg-surface border border-white/10"
              data-testid="quick-actions"
            >
              <h2 className="font-unbounded font-semibold text-white mb-4">Quick actions</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                {manualReviewLocked ? (
                  <Button variant="outline" className="w-full cursor-not-allowed justify-start border-white/10 text-gray-500 hover:bg-transparent" disabled>
                    <Music className="w-4 h-4 mr-2 text-[#0070f3]" />
                    New Release
                  </Button>
                ) : (
                  <Link to="/upload">
                    <Button variant="outline" className="w-full border-white/10 text-white hover:bg-white/5 justify-start">
                      <Music className="w-4 h-4 mr-2 text-[#0070f3]" />
                      New Release
                    </Button>
                  </Link>
                )}
                <Link to="/music">
                  <Button variant="outline" className="w-full border-white/10 text-white hover:bg-white/5 justify-start">
                    <Disc className="w-4 h-4 mr-2 text-[#0070f3]" />
                    My Music
                  </Button>
                </Link>
                <a href={SUPPORT_CENTER_URL}>
                  <Button variant="outline" className="w-full border-white/10 text-white hover:bg-white/5 justify-start">
                    <Clock className="w-4 h-4 mr-2 text-[#0070f3]" />
                    Support
                  </Button>
                </a>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: 0.5 }}
              className="mt-6 rounded-lg border border-[#0070f3]/20 bg-[#0070f3]/5 p-6"
              data-testid="release-review-timelines"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff]">Release review timelines</p>
                  <h2 className="mt-2 font-unbounded text-xl font-semibold text-white">Know what happens after you submit</h2>
                </div>
                <div className="text-left sm:text-right">
                  <p className="text-xs uppercase tracking-[0.16em] text-gray-500">Current plan</p>
                  <p className="mt-1 text-sm font-semibold text-white">{formatPlanName(effectivePlan || 'artist')}</p>
                </div>
              </div>

              <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {RELEASE_REVIEW_TIMELINES.map(([label, estimate]) => (
                  <div key={label} className="rounded-lg border border-white/10 bg-black/20 px-4 py-3">
                    <p className="text-sm font-medium text-white">{label}</p>
                    <p className="mt-1 text-sm text-[#9fc8ff]">{estimate}</p>
                  </div>
                ))}
              </div>

              <p className="mt-5 text-sm leading-6 text-gray-300">
                These are typical TRB review targets for complete submissions. Priority VIP accounts are reviewed within 12 hours, and Priority accounts are reviewed within the day. Rights, metadata, artwork, audio, or compliance issues may require more time or corrections.
              </p>
              <p className="mt-2 text-xs leading-5 text-gray-500">
                TRB review happens before delivery. Stores control their own processing and go-live timing after a release is approved and delivered.
              </p>
            </motion.div>
          </>
        )}
      </div>
    </Layout>
  );
}
