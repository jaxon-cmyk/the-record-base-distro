import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { adminAPI, authAPI, labelSiteAPI, notificationsAPI, paymentsAPI, publicAPI } from '../lib/api';
import { adminPanelRoles, getAdminLandingPath, getAdminHomeLabel, userCanAccessAdminRoles } from './ProtectedRoute';
import { Badge } from './ui/badge';
import { 
  LayoutDashboard, Music, Wallet, Users, Activity,
  HelpCircle, LogOut, Menu, X, ChevronDown, Shield, ShieldCheck, Lock, User2, CreditCard, Radio, Bell, CheckCheck, Mail, Newspaper, Crown, Building2, Percent, FileText, Video, Youtube, Sparkles, FileSearch, Phone, CalendarDays, UserRound, ShieldAlert, Search, AlertTriangle, Rocket, MessageSquare, Award, KeyRound, RefreshCw, Store, BadgeCheck, Loader2, AudioWaveform, Link2
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from './ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from './ui/popover';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import { AnnouncementBanner } from './AnnouncementBanner';
import TrialOfferBanner from './TrialOfferBanner';
import { SiteFooter } from './SiteFooter';
import { formatPlanName, getEffectivePlan, hasApiPortalAccess, hasArtistRosterAccess as canAccessRoster, hasChatAccess, hasEnterprisePortalAccess, hasTeamAccess, isWhiteLabelArtistPortalUser } from '../lib/entitlements';
import { ROCKETCHAT_STAFF_URL } from '../lib/rocketchat';
import { getBackendBaseUrl } from '../lib/backendUrl';
import { getCurrentHostname, isPortalSubdomain, shouldLookupWhiteLabelPortalByHost } from '../lib/portalHost';
import { toast } from './ui/sonner';
import { SUPPORT_CENTER_URL } from '../lib/support';
import { SOCIAL_PRODUCT_NAME } from './SocialBrand';

const adminNavItems = [
  { path: '/admin/boardroom', label: 'Overview', roles: adminPanelRoles.boardroom, icon: Building2, group: 'Overview' },
  { path: '/admin/ffm', label: 'TRB Links', roles: adminPanelRoles.presaves, icon: CalendarDays, group: 'Overview' },
  { path: '/admin/presaves', label: 'Presaves', roles: adminPanelRoles.presaves, icon: CalendarDays, group: 'Overview' },
  { path: '/admin/needs-attention', label: 'Needs Attention', roles: adminPanelRoles.needsAttention, icon: AlertTriangle, group: 'Overview' },
  { path: '/admin/queue', label: 'Queue', roles: adminPanelRoles.queue, group: 'Operations' },
  { path: '/admin/risk-queue', label: 'Risk Queue', roles: adminPanelRoles.queue, icon: ShieldAlert, group: 'Operations' },
  { path: '/admin/releases', label: 'Releases', roles: adminPanelRoles.releaseManager, group: 'Operations' },
  { path: '/admin/store', label: 'TRB Store', roles: adminPanelRoles.releaseManager, icon: Store, group: 'Operations' },
  { path: '/admin/releases?tool=catalog-import', label: 'Catalog Import', roles: adminPanelRoles.releaseManager, icon: FileSearch, group: 'Operations' },
  { path: '/admin/bank', label: 'Bank', roles: adminPanelRoles.bank, group: 'Operations' },
  { path: '/admin/billing', label: 'Billing', roles: adminPanelRoles.billing, icon: CreditCard, group: 'Finance' },
  { path: '/admin/takedowns', label: 'Takedowns', roles: adminPanelRoles.takedowns, group: 'Operations' },
  { path: '/admin/export', label: 'Export', roles: adminPanelRoles.export, group: 'Operations' },
  { path: '/admin/ddex', label: 'DDEX', roles: adminPanelRoles.ddex, icon: FileText, group: 'Operations' },
  { path: '/admin/ddex-test-creator', label: 'DDEX Test Creator', roles: adminPanelRoles.ddex, icon: FileText, group: 'Operations' },
  { path: '/admin/special-access', label: 'Special Access', roles: adminPanelRoles.specialAccess, group: 'Operations' },
  { path: '/admin/lyrics', label: 'Lyrics', roles: adminPanelRoles.lyrics, group: 'Operations' },
  { path: '/admin/partners', label: 'Plans', roles: adminPanelRoles.partners, group: 'Publishing' },
  { path: '/admin/developer', label: 'Developer Keys', roles: adminPanelRoles.developer, icon: FileText, group: 'Publishing' },
  { path: '/admin/careers', label: 'Careers', roles: adminPanelRoles.careers, group: 'Publishing' },
  { path: '/admin/news', label: 'News', roles: adminPanelRoles.news, icon: Newspaper, group: 'Publishing' },
  { path: '/admin/social', label: SOCIAL_PRODUCT_NAME, roles: adminPanelRoles.social, icon: MessageSquare, group: 'Publishing' },
  { path: '/admin/added-updates', label: 'Added Updates', roles: adminPanelRoles.news, icon: RefreshCw, group: 'Publishing' },
  { path: '/admin/status', label: 'Status Page', roles: adminPanelRoles.news, icon: Activity, group: 'Publishing' },
  { path: '/admin/roadmap', label: 'Roadmap', roles: adminPanelRoles.roadmap, icon: Rocket, group: 'Publishing' },
  { path: '/admin/marketing', label: 'Marketing', roles: adminPanelRoles.marketing, icon: Mail, group: 'Publishing' },
  { path: '/admin/calendar', label: 'Booking Calendar', roles: adminPanelRoles.calendar, icon: CalendarDays, group: 'Publishing' },
  { path: '/admin/ourdesignsadmin', label: 'OurDesigns', roles: adminPanelRoles.ourDesigns, icon: Building2, group: 'Publishing' },
  { path: '/admin/artist-awards', label: 'Artist Awards', roles: adminPanelRoles.artistAwards, icon: Award, group: 'Publishing' },
  { path: '/admin/award-wall', label: 'Award Wall', roles: adminPanelRoles.artistAwards, icon: BadgeCheck, group: 'Publishing' },
  { path: '/admin/affiliates', label: 'Affiliates', roles: adminPanelRoles.affiliates, icon: Percent, group: 'Publishing' },
  { path: '/admin/demo-accounts', label: 'Demo Accounts', roles: adminPanelRoles.demoAccounts, icon: Sparkles, group: 'Publishing' },
  { path: '/admin/help-articles', label: 'Articles', roles: adminPanelRoles.helpArticles, group: 'Publishing' },
  { path: '/admin/legal', label: 'Legal', roles: adminPanelRoles.legal, icon: FileText, group: 'Publishing' },
  { path: '/admin/company-policies', label: 'Company Policies', roles: adminPanelRoles.home, icon: ShieldCheck, group: 'People' },
  { path: '/admin/staff', label: 'Staff', roles: adminPanelRoles.staff, group: 'People' },
  { path: '/admin/staff-chat', label: 'Staff Chat', roles: adminPanelRoles.staff, icon: MessageSquare, group: 'People' },
  { path: '/admin/site-staff', label: 'Public Staff', roles: adminPanelRoles.siteStaff, icon: Crown, group: 'People' },
  { path: '/admin/account-managers', label: 'Account Managers', roles: adminPanelRoles.accountManagers, icon: UserRound, group: 'People' },
  { path: '/admin/tickets', label: 'Tickets', roles: adminPanelRoles.tickets, icon: MessageSquare, group: 'People' },
  { path: '/admin/receiving', label: 'Receiving', roles: adminPanelRoles.mailbox, icon: Mail, group: 'People' },
  { path: '/admin/receiving/settings', label: 'Mailbox Settings', roles: adminPanelRoles.mailboxAdmin, icon: Mail, group: 'People' },
  { path: '/admin/users', label: 'Users', roles: adminPanelRoles.users, group: 'People' },
  { path: '/admin/moderation', label: 'Moderation', roles: adminPanelRoles.users, icon: Shield, group: 'Security' },
  { path: '/admin/compliance', label: 'Compliance', roles: adminPanelRoles.compliance, icon: Shield, group: 'Security' },
  { path: '/admin/content-id', label: 'Content ID Apps', roles: adminPanelRoles.contentId, icon: Video, group: 'Security' },
  { path: '/admin/acrcloud-scanner', label: 'ACRCloud Scanner', roles: adminPanelRoles.acrCloud, icon: Search, group: 'Security' },
  { path: '/admin/mfeb', label: 'MFEB', roles: adminPanelRoles.mfeb, icon: ShieldCheck, group: 'Security' },
  { path: '/admin/owner-vault', label: 'Owner Area', roles: adminPanelRoles.ownerVault, icon: Crown, group: 'Security' },
  { path: '/admin/boardroom/documents', label: 'Boardroom Documents', roles: adminPanelRoles.boardroom, icon: FileText, group: 'Security' },
  { path: '/admin/enterprise-access-portals', label: 'Enterprise Access Portals', roles: adminPanelRoles.enterpriseAccess, icon: Building2, group: 'Enterprise' },
];

const isAdminNavItemActive = (item, location) => (
  item.path.includes('?')
    ? `${location.pathname}${location.search}` === item.path
    : location.pathname === item.path
      && !(item.path === '/admin/releases' && new URLSearchParams(location.search).get('tool') === 'catalog-import')
);

let notificationsCache = {
  userKey: '',
  items: [],
  unreadCount: 0,
  loadedAt: 0,
  promise: null,
};

const NOTIFICATIONS_CACHE_KEY = 'therecordbase:notifications-cache';

function readNotificationsCache() {
  try {
    const raw = window.localStorage.getItem(NOTIFICATIONS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      userKey: String(parsed.userKey || ''),
      items: Array.isArray(parsed.items) ? parsed.items : [],
      unreadCount: Number(parsed.unreadCount || 0),
      loadedAt: Number(parsed.loadedAt || 0),
    };
  } catch {
    return null;
  }
}

function writeNotificationsCache(next) {
  try {
    window.localStorage.setItem(NOTIFICATIONS_CACHE_KEY, JSON.stringify({
      userKey: next.userKey || '',
      items: Array.isArray(next.items) ? next.items : [],
      unreadCount: Number(next.unreadCount || 0),
      loadedAt: Number(next.loadedAt || 0),
    }));
  } catch {
    // Ignore storage errors and keep the in-memory cache working.
  }
}

function clearNotificationsCacheStorage() {
  try {
    window.localStorage.removeItem(NOTIFICATIONS_CACHE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

if (typeof window !== 'undefined') {
  const storedNotificationsCache = readNotificationsCache();
  if (storedNotificationsCache?.userKey) {
    notificationsCache = { ...storedNotificationsCache, promise: null };
  }
}

function buildManagedImageUrl(imageUrl) {
  const value = (imageUrl || '').trim();
  if (!value) return '';
  if (/^https?:\/\//i.test(value)) return value;
  if (value.startsWith('/')) {
    return `${getBackendBaseUrl()}${value}`;
  }
  return value;
}

export function Layout({ children }) {
  const { user, logout, stopImpersonation } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [accessDeniedModalOpen, setAccessDeniedModalOpen] = useState(false);
  const [accessDeniedMessage, setAccessDeniedMessage] = useState('');
  const [takedownBadgeCount, setTakedownBadgeCount] = useState(0);
  const [ticketBadgeCount, setTicketBadgeCount] = useState(0);
  const [notifications, setNotifications] = useState(() => notificationsCache.items);
  const [notificationsUnreadCount, setNotificationsUnreadCount] = useState(() => notificationsCache.unreadCount);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationsLastLoadedAt, setNotificationsLastLoadedAt] = useState(() => notificationsCache.loadedAt);
  const [markingAllNotifications, setMarkingAllNotifications] = useState(false);
  const [startingTrial, setStartingTrial] = useState(false);
  const [enterpriseBrandProfile, setEnterpriseBrandProfile] = useState(null);
  const [stoppingImpersonation, setStoppingImpersonation] = useState(false);
  const [adminSearchQuery, setAdminSearchQuery] = useState('');
  const [adminSearchOpen, setAdminSearchOpen] = useState(false);
  const [adminSearchLoading, setAdminSearchLoading] = useState(false);
  const [adminSearchResults, setAdminSearchResults] = useState({ sections: [], total: 0 });
  const hostname = getCurrentHostname();
  const isAdminHost = hostname.startsWith('admin.');
  const isPortalHost = isPortalSubdomain(hostname);
  const shouldLoadPortalSiteByHost = shouldLookupWhiteLabelPortalByHost(hostname);
  const notificationsUserKey = user ? String(user._id || user.id || user.email || '') : '';
  const isEnterpriseAccount = !isAdminHost && hasEnterprisePortalAccess(user);
  const artistPortalUser = (isPortalHost || shouldLoadPortalSiteByHost) && isWhiteLabelArtistPortalUser(user);
  const isBrandedPortalAccount = !isAdminHost && (isEnterpriseAccount || artistPortalUser);

  const isAdmin = user && (
    ['owner', 'coo', 'cao', 'aceo', 'acoo', 'cmo', 'cto', 'cfo', 'cro', 'cco', 'admin', 'qc_officer', 'support_agent'].includes(user.role) ||
    (user.custom_admin_permissions_enabled && Array.isArray(user.admin_permissions) && user.admin_permissions.length > 0)
  );
  const visibleAdminNavItems = adminNavItems.filter((item) => userCanAccessAdminRoles(user, item.roles));
  const visibleAdminGroups = [...new Set(visibleAdminNavItems.map((item) => item.group).filter(Boolean))];
  const isViewer = user?.role === 'viewer';
  const canAccessBank = user?.role !== 'viewer';
  const displayPlan = getEffectivePlan(user) || user?.role?.replace('_', ' ');
  const displayPlanLabel = formatPlanName(displayPlan || user?.role || 'artist');
  const isLabelPlan = hasTeamAccess(user) || isAdmin;
  const canAccessTeamManagement = isLabelPlan;
  const canAccessArtistRoster = canAccessRoster(user) || isAdmin;
  const accountManager = user?.account_manager || null;
  const showFreeDeliveryBanner = Boolean(
    user
    && user.role !== 'viewer'
    && !isAdmin
    && (getEffectivePlan(user) || 'artist') === 'artist'
  );
  const accountManagerPlanLabel = ['label', 'enterprise', 'partner'].includes((displayPlan || '').toLowerCase())
    ? (displayPlan || '').toLowerCase()
    : (user?.enterprise_portal_enabled || user?.enterprise_access_enabled || user?.enterprise_partner)
      ? 'enterprise'
      : user?.team_id
        ? 'label'
        : (displayPlan || '').toLowerCase();
  const accountManagerEligible = Boolean(
    !artistPortalUser
    && user?.account_manager_eligible
    && (
      ['label', 'enterprise', 'partner'].includes((displayPlan || '').toLowerCase())
      || Boolean(user?.team_id)
      || Boolean(user?.enterprise_portal_enabled)
      || Boolean(user?.enterprise_access_enabled)
      || Boolean(user?.enterprise_partner)
    )
  );
  const enterpriseBrandName = isBrandedPortalAccount
    ? enterpriseBrandProfile?.label_name || user?.label_name || user?.artist_name || user?.name || 'Enterprise Portal'
    : 'The Record Base';
  const enterpriseBrandLogo = isBrandedPortalAccount ? buildManagedImageUrl(enterpriseBrandProfile?.logo_url || '') : '';
  const logoTarget = isBrandedPortalAccount ? '/dashboard' : '/';
  const impersonation = user?.impersonation?.active ? user.impersonation : null;

  useEffect(() => {
    if (!isBrandedPortalAccount) {
      setEnterpriseBrandProfile(null);
      return undefined;
    }

    let active = true;
    const loadBrandProfile = async () => {
      try {
        if (shouldLoadPortalSiteByHost && hostname) {
          try {
            const { data } = await publicAPI.getLabelSiteByHost(hostname);
            if (active) setEnterpriseBrandProfile(data || null);
            return;
          } catch {
            // Fall back to the authenticated label site for enterprise users on preview or unconfigured hosts.
          }
        }
        const { data } = await labelSiteAPI.getMine();
        if (active) setEnterpriseBrandProfile(data || null);
      } catch {
        if (active) setEnterpriseBrandProfile(null);
      }
    };

    loadBrandProfile();

    return () => {
      active = false;
    };
  }, [hostname, isBrandedPortalAccount, shouldLoadPortalSiteByHost, user?.id, user?.label_name, user?.team_id]);

  useEffect(() => {
    if (!isAdminHost || typeof document === 'undefined') return undefined;
    const previousTitle = document.title;
    document.title = 'The Record Base';
    return () => {
      document.title = previousTitle;
    };
  }, [isAdminHost]);

  useEffect(() => {
    if (!isAdmin) {
      setTakedownBadgeCount(0);
      setTicketBadgeCount(0);
      return;
    }

    const loadAdminBadges = async () => {
      try {
        const [{ data: takedownData }, { data: ticketData }] = await Promise.all([
          adminAPI.getTakedownSummary(),
          adminAPI.getTicketSummary(),
        ]);
        setTakedownBadgeCount(takedownData?.total_count || 0);
        setTicketBadgeCount(ticketData?.waiting_on_admin || 0);
      } catch (err) {
        console.error('Failed to load admin summary badges:', err);
      }
    };

    loadAdminBadges();
  }, [isAdmin, location.pathname]);

  useEffect(() => {
    if (!isAdmin) return undefined;
    const query = adminSearchQuery.trim();
    if (query.length < 2) {
      setAdminSearchResults({ sections: [], total: 0 });
      setAdminSearchLoading(false);
      return undefined;
    }

    let active = true;
    setAdminSearchLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const { data } = await adminAPI.search(query, 5);
        if (active) {
          setAdminSearchResults({
            sections: Array.isArray(data?.sections) ? data.sections : [],
            total: Number(data?.total || 0),
          });
        }
      } catch (err) {
        console.error('Failed to run admin search:', err);
        if (active) setAdminSearchResults({ sections: [], total: 0 });
      } finally {
        if (active) setAdminSearchLoading(false);
      }
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [adminSearchQuery, isAdmin]);

  useEffect(() => {
    if (!user) {
      notificationsCache = {
        userKey: '',
        items: [],
        unreadCount: 0,
        loadedAt: 0,
        promise: null,
      };
      clearNotificationsCacheStorage();
      setNotifications([]);
      setNotificationsUnreadCount(0);
      setNotificationsOpen(false);
      setNotificationsLoading(false);
      setNotificationsLastLoadedAt(0);
      return;
    }

    if (notificationsCache.userKey !== notificationsUserKey) {
      notificationsCache = {
        userKey: notificationsUserKey,
        items: [],
        unreadCount: 0,
        loadedAt: 0,
        promise: null,
      };
      setNotifications([]);
      setNotificationsUnreadCount(0);
      setNotificationsLastLoadedAt(0);
    }

    let cancelled = false;

    const syncNotifications = (next) => {
      if (cancelled || notificationsUserKey !== notificationsCache.userKey) return;
      setNotifications(next.items);
      setNotificationsUnreadCount(next.unreadCount);
      setNotificationsLastLoadedAt(next.loadedAt);
      writeNotificationsCache(next);
    };

    const loadNotifications = async ({ force = false } = {}) => {
      if (cancelled) return;

      const isFresh = notificationsCache.userKey === notificationsUserKey
        && notificationsCache.loadedAt
        && Date.now() - notificationsCache.loadedAt < 60000;

      if (!force && isFresh) {
        syncNotifications(notificationsCache);
        return;
      }

      if (notificationsCache.promise) {
        setNotificationsLoading(true);
        try {
          const next = await notificationsCache.promise;
          syncNotifications(next);
        } finally {
          if (!cancelled) setNotificationsLoading(false);
        }
        return;
      }

      setNotificationsLoading(true);
      const request = notificationsAPI.getAll(20)
        .then(({ data }) => {
          const next = {
            userKey: notificationsUserKey,
            items: data?.items || [],
            unreadCount: data?.unread_count || 0,
            loadedAt: Date.now(),
          };
          notificationsCache = { ...next, promise: null };
          writeNotificationsCache(next);
          return next;
        })
        .finally(() => {
          if (notificationsCache.promise === request) {
            notificationsCache.promise = null;
          }
        });

      notificationsCache.promise = request;

      try {
        const next = await request;
        syncNotifications(next);
      } catch (err) {
        console.error('Failed to load notifications:', err);
      } finally {
        if (!cancelled) setNotificationsLoading(false);
      }
    };

    loadNotifications();

    return () => {
      cancelled = true;
    };
  }, [notificationsUserKey, user]);

  useEffect(() => {
    if (!user || !notificationsOpen) return;

    const isStale = !notificationsLastLoadedAt || Date.now() - notificationsLastLoadedAt > 60000;
    if (!isStale || notificationsLoading) return;

    const refreshNotifications = async () => {
      setNotificationsLoading(true);
      try {
        const { data } = await notificationsAPI.getAll(20);
        const next = {
          userKey: notificationsUserKey,
          items: data?.items || [],
          unreadCount: data?.unread_count || 0,
          loadedAt: Date.now(),
        };
        notificationsCache = { ...next, promise: null };
        writeNotificationsCache(next);
        setNotifications(next.items);
        setNotificationsUnreadCount(next.unreadCount);
        setNotificationsLastLoadedAt(next.loadedAt);
      } catch (err) {
        console.error('Failed to load notifications:', err);
      } finally {
        setNotificationsLoading(false);
      }
    };

    refreshNotifications();
  }, [notificationsOpen, notificationsLastLoadedAt, notificationsLoading, notificationsUserKey, user]);

  // Nav items with conditional team access
  const getNavItems = () => {
    const baseItems = [
      { path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      ...(hasApiPortalAccess(user) ? [{ path: '/api-portal', label: 'API Portal', icon: KeyRound }] : []),
      ...(isEnterpriseAccount ? [{ path: '/enterprise/qc', label: 'QC Queue', icon: ShieldCheck }] : []),
      { path: '/music', label: 'Music', icon: Music },
      ...(user?.ai_mastering_enabled
        ? [{ path: '/mastering', label: 'AI Mastering', icon: AudioWaveform }]
        : []),
      { path: '/content-id', label: 'Content ID', icon: Youtube },
      { path: '/bank', label: 'Bank', icon: Wallet, requiresBank: true },
      { path: '/social', label: SOCIAL_PRODUCT_NAME, icon: MessageSquare },
      ...(hasChatAccess(user) ? [{ path: ROCKETCHAT_STAFF_URL, label: 'Chat', icon: MessageSquare, externalUrl: ROCKETCHAT_STAFF_URL }] : []),
      { path: '/artist-profile', label: 'Artist Profile', icon: BadgeCheck },
      { path: '/bio-links', label: 'Bio Links', icon: Link2 },
      { path: '/pre-saves', label: 'Pre-save campaigns', icon: Link2 },
      { path: '/fans', label: 'Fans', icon: Radio },
      { path: '/awards', label: 'Awards', icon: Award },
      { path: '/team', label: 'Team', icon: Users, requiresLabel: true },
      { path: '/enterprise/artists', label: 'Artists', icon: Users, requiresRoster: true },
      { path: '/support', label: 'Support', icon: HelpCircle, externalUrl: SUPPORT_CENTER_URL },
    ];
    return isViewer
      ? baseItems.filter((item) => ['/dashboard', '/music', '/bank', ROCKETCHAT_STAFF_URL].includes(item.path))
      : baseItems;
  };

  const navItems = getNavItems();
  const primaryNavPaths = new Set([
    '/dashboard',
    ...(isEnterpriseAccount ? ['/enterprise/qc'] : []),
    '/music',
    '/bank',
    '/awards',
    '/bio-links',
    ROCKETCHAT_STAFF_URL,
  ]);
  const primaryNavItems = navItems.filter((item) => primaryNavPaths.has(item.path));
  const overflowNavItems = navItems.filter((item) => !primaryNavPaths.has(item.path));
  const overflowNavActive = overflowNavItems.some((item) => location.pathname === item.path);

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const handleAdminLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const handleStopImpersonation = async () => {
    setStoppingImpersonation(true);
    try {
      if (stopImpersonation) {
        await stopImpersonation();
      } else {
        await authAPI.stopImpersonation();
      }
      navigate('/admin/users', { replace: true });
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Could not return to the owner account.');
    } finally {
      setStoppingImpersonation(false);
    }
  };

  const impersonationBanner = impersonation ? (
    <div className="border-b border-amber-300/20 bg-amber-400/10 px-4 py-2 text-sm text-amber-50">
      <div className="mx-auto flex max-w-[1680px] flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <span className="font-semibold">Acting as {impersonation.target_name || user?.name || user?.email}</span>
          <span className="text-amber-100/75"> from owner account {impersonation.owner_name || impersonation.owner_email || 'Owner'}.</span>
        </div>
        <Button
          type="button"
          size="sm"
          onClick={handleStopImpersonation}
          disabled={stoppingImpersonation}
          className="h-8 shrink-0 border border-amber-200/30 bg-black/30 px-3 text-amber-50 hover:bg-black/45"
        >
          <RefreshCw className={`mr-2 h-3.5 w-3.5 ${stoppingImpersonation ? 'animate-spin' : ''}`} />
          Return to owner
        </Button>
      </div>
    </div>
  ) : null;

  const handleStartTrial = async () => {
    const trialPlan = (user?.trial_offer_plan || '').toLowerCase();
    if (!['manager', 'label'].includes(trialPlan)) return;

    setStartingTrial(true);
    try {
      const { data } = await paymentsAPI.createCheckout(window.location.origin, trialPlan);
      if (!data?.url) {
        throw new Error('Stripe checkout did not return a redirect URL.');
      }
      window.location.href = data.url;
    } catch (err) {
      toast.error(err.response?.data?.detail || err.message || 'Could not start the free trial checkout.');
    } finally {
      setStartingTrial(false);
    }
  };

  const handleNotificationClick = async (notification) => {
    if (!notification?.id) return;
    try {
      if (!notification.is_read) {
        await notificationsAPI.markRead(notification.id, true);
        setNotifications((current) => current.map((item) => (
          item.id === notification.id ? { ...item, is_read: true } : item
        )));
        setNotificationsUnreadCount((current) => Math.max(0, current - 1));
      }
    } catch (err) {
      console.error('Failed to mark notification as read:', err);
    }

    setNotificationsOpen(false);
    if (notification.link) {
      navigate(notification.link);
    }
  };

  const handleMarkAllNotificationsRead = async () => {
    setMarkingAllNotifications(true);
    try {
      await notificationsAPI.markAllRead();
      setNotifications((current) => current.map((item) => ({ ...item, is_read: true })));
      setNotificationsUnreadCount(0);
    } catch (err) {
      console.error('Failed to mark notifications as read:', err);
    } finally {
      setMarkingAllNotifications(false);
    }
  };

  const handleNavClick = (item, e) => {
    if (item.externalUrl) {
      e.preventDefault();
      window.location.href = item.externalUrl;
      return true;
    }
    if (item.requiresLabel && !isLabelPlan) {
      e.preventDefault();
      setUpgradeModalOpen(true);
      return false;
    }
    if (item.requiresRoster && !canAccessArtistRoster) {
      e.preventDefault();
      if (canAccessArtistRoster || isAdmin || !!user?.team_id) {
        setAccessDeniedMessage('Your current account role does not include artist roster access. Ask your owner or admin if you need this panel.');
        setAccessDeniedModalOpen(true);
      } else {
        setUpgradeModalOpen(true);
      }
      return false;
    }
    if (item.requiresBank && !canAccessBank) {
      e.preventDefault();
      return false;
    }
    return true;
  };

  const openAdminSearchResult = (href) => {
    if (!href) return;
    setAdminSearchOpen(false);
    setAdminSearchQuery('');
    navigate(href);
  };

  const adminSearchBox = isAdmin ? (
    <div className="relative hidden min-w-[260px] max-w-md flex-1 lg:block">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
      <input
        value={adminSearchQuery}
        onChange={(event) => {
          setAdminSearchQuery(event.target.value);
          setAdminSearchOpen(true);
        }}
        onFocus={() => setAdminSearchOpen(true)}
        placeholder="Search admin..."
        className="h-10 w-full rounded-full border border-white/10 bg-white/[0.04] px-9 text-sm text-white outline-none placeholder:text-white/35 focus:border-[#66a8ff]/45 focus:bg-white/[0.06]"
      />
      {adminSearchQuery && (
        <button
          type="button"
          onClick={() => {
            setAdminSearchQuery('');
            setAdminSearchOpen(false);
          }}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-white/35 hover:text-white"
          aria-label="Clear admin search"
        >
          <X className="h-4 w-4" />
        </button>
      )}
      {adminSearchOpen && adminSearchQuery.trim().length >= 2 && (
        <div className="absolute left-0 right-0 top-12 z-[80] overflow-hidden rounded-2xl border border-white/10 bg-[#101010] shadow-[0_24px_80px_rgba(0,0,0,0.55)]">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <p className="text-xs uppercase tracking-[0.22em] text-white/45">Admin Search</p>
            {adminSearchLoading && <Loader2 className="h-4 w-4 animate-spin text-[#66a8ff]" />}
          </div>
          <div className="max-h-[460px] overflow-y-auto py-2">
            {!adminSearchLoading && adminSearchResults.total === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-white/45">No matching admin records.</p>
            ) : (
              (adminSearchResults.sections || []).map((section) => (
                <div key={section.key} className="py-2">
                  <p className="px-4 pb-2 text-[10px] uppercase tracking-[0.22em] text-white/35">{section.label}</p>
                  {(section.items || []).map((item, index) => (
                    <button
                      key={`${section.key}-${item.href}-${item.title}-${index}`}
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => openAdminSearchResult(item.href)}
                      className="w-full px-4 py-2.5 text-left transition-colors hover:bg-white/[0.06]"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-white">{item.title}</p>
                          <p className="mt-1 truncate text-xs text-white/45">{item.subtitle}</p>
                          {item.detail && <p className="mt-1 truncate text-[11px] text-[#9cc7ff]">{item.detail}</p>}
                        </div>
                        <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-2 py-1 text-[10px] uppercase tracking-[0.14em] text-white/45">
                          {item.status || item.kind}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  ) : null;

  if (isAdminHost) {
    const adminTitle = user?.name || 'Admin Workspace';
    const adminHomePath = getAdminLandingPath(user);
    const adminHomeLabel = getAdminHomeLabel();
    return (
      <div className="min-h-screen bg-[#050505] text-white">
        {impersonationBanner}
        <header className="sticky top-0 z-50 border-b border-white/10 bg-black/90 backdrop-blur">
          <div className="max-w-[1680px] mx-auto px-4 sm:px-5 lg:px-6">
            <div className="flex h-16 items-center gap-4">
              <Link to={adminHomePath} className="flex items-center gap-2 shrink-0 whitespace-nowrap mr-3">
                <div className="w-8 h-8 rounded bg-[linear-gradient(135deg,#0070f3,#66a8ff)] flex items-center justify-center shrink-0 shadow-lg shadow-[#0070f3]/25">
                  <Sparkles className="w-4 h-4 text-white" />
                </div>
                <span className="font-unbounded font-bold text-white text-base xl:text-lg hidden xl:block whitespace-nowrap leading-none">
                  {adminHomeLabel}
                </span>
              </Link>

              {adminSearchBox}

              <div className="ml-auto flex items-center gap-3 shrink-0">
                <div className="hidden md:block text-right leading-tight">
                  <p className="text-[10px] uppercase tracking-[0.24em] text-white/35">Signed in as</p>
                  <p className="text-sm text-white/85 truncate max-w-[220px]">{adminTitle}</p>
                </div>
                <Badge className="border-emerald-400/30 bg-emerald-400/10 text-emerald-300 hidden sm:inline-flex">
                  <ShieldCheck className="mr-2 h-3.5 w-3.5" />
                  Admin Only
                </Badge>
                <Button
                  onClick={handleAdminLogout}
                  variant="ghost"
                  className="relative flex h-10 w-10 items-center justify-center rounded-full p-0 text-gray-300 hover:bg-white/5 hover:text-white"
                >
                  <LogOut className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        </header>

        <main className="min-h-screen">
          <div className="border-b border-white/10 bg-black/80 px-4 py-3 backdrop-blur">
            <div className="max-w-[1680px] mx-auto flex gap-2 overflow-x-auto pb-1 sm:px-1">
              {visibleAdminNavItems.map((item) => {
                const Icon = item.icon;
                const active = isAdminNavItemActive(item, location);
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    className={`whitespace-nowrap rounded-full border px-4 py-2 text-sm transition-colors flex items-center gap-2 ${
                      active
                        ? 'border-white/15 bg-white text-black'
                        : 'border-white/10 bg-white/[0.04] text-white/70 hover:bg-white/[0.08] hover:text-white'
                    }`}
                  >
                    {Icon ? <Icon className="h-4 w-4" /> : null}
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </div>

          <div className="px-4 py-6 sm:px-6 lg:px-8 xl:px-10">
            {children}
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0a0a0a]">
      {/* Header */}
      <header className="fixed top-0 left-0 right-0 z-50 glass border-b border-white/10">
        {impersonationBanner}
        <div className="max-w-[1680px] mx-auto px-4 sm:px-5 lg:px-6">
          <div className="flex items-center justify-between h-16 gap-4">
            {/* Logo */}
            <Link to={logoTarget} className="flex items-center gap-2 shrink-0 whitespace-nowrap mr-3" data-testid="logo-link">
              {enterpriseBrandLogo ? (
                <img src={enterpriseBrandLogo} alt={enterpriseBrandName} className="h-9 w-9 shrink-0 rounded bg-white object-contain p-1" />
              ) : (
                <div className="w-8 h-8 rounded bg-[#0070f3] flex items-center justify-center shrink-0">
                  <Music className="w-5 h-5 text-white" />
                </div>
              )}
              <span className="font-unbounded font-bold text-white text-base xl:text-lg hidden xl:block whitespace-nowrap leading-none">
                {enterpriseBrandName}
              </span>
            </Link>

            {/* Desktop Nav */}
            <nav className="hidden md:flex min-w-0 flex-1 items-center justify-center gap-1 overflow-hidden">
              {primaryNavItems.map((item) => {
                const Icon = item.icon;
                const isActive = location.pathname === item.path;
                const isLocked = (item.requiresLabel && !canAccessTeamManagement) || (item.requiresRoster && !canAccessArtistRoster) || (item.requiresBank && !canAccessBank);
                
                return (
                  <Link
                    key={item.path}
                    to={isLocked ? '#' : item.path}
                    onClick={(e) => handleNavClick(item, e)}
                    data-testid={`nav-${item.label.toLowerCase()}`}
                    className={`flex items-center gap-1.5 px-2.5 py-2 rounded-md text-[15px] font-medium transition-colors whitespace-nowrap ${
                      isActive 
                        ? 'bg-[#0070f3]/20 text-[#0070f3]' 
                        : isLocked
                        ? 'text-gray-500 hover:text-gray-400 cursor-pointer'
                        : 'text-gray-400 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {item.label}
                    {isLocked && (
                      <Lock className="w-3 h-3 text-gray-600" />
                    )}
                  </Link>
                );
              })}
              {overflowNavItems.length > 0 && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      className={`flex items-center gap-1.5 px-2.5 py-2 text-[15px] font-medium ${
                        overflowNavActive
                          ? 'bg-[#0070f3]/20 text-[#0070f3]'
                          : 'text-gray-400 hover:bg-white/5 hover:text-white'
                      }`}
                    >
                      More
                      <ChevronDown className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56 border-white/10 bg-[#111111] text-white">
                    <DropdownMenuLabel className="text-xs uppercase tracking-[0.18em] text-gray-500">More tools</DropdownMenuLabel>
                    <DropdownMenuSeparator className="bg-white/10" />
                    {overflowNavItems.map((item) => {
                      const Icon = item.icon;
                      const isActive = location.pathname === item.path;
                      const isLocked = (item.requiresLabel && !canAccessTeamManagement) || (item.requiresRoster && !canAccessArtistRoster) || (item.requiresBank && !canAccessBank);
                      return (
                        <DropdownMenuItem
                          key={item.path}
                          onSelect={(event) => {
                            const syntheticEvent = { preventDefault: () => event.preventDefault() };
                            if (handleNavClick(item, syntheticEvent) === false) return;
                            if (!isLocked && !item.externalUrl) navigate(item.path);
                          }}
                          className={`flex cursor-pointer items-center gap-2 ${
                            isActive ? 'bg-[#0070f3]/15 text-[#66a8ff]' : isLocked ? 'text-gray-500' : 'text-gray-200 focus:bg-white/10 focus:text-white'
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                          <span className="flex-1">{item.label}</span>
                          {isLocked && <Lock className="h-3 w-3 text-gray-600" />}
                        </DropdownMenuItem>
                      );
                    })}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </nav>

            {/* User Menu */}
            <div className="ml-auto flex items-center gap-3 shrink-0 pl-2">
              {adminSearchBox}
              <Popover open={notificationsOpen} onOpenChange={setNotificationsOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="ghost"
                    className="relative flex h-10 w-10 items-center justify-center rounded-full p-0 text-gray-300 hover:bg-white/5 hover:text-white"
                    data-testid="notifications-trigger"
                    aria-label="Open notifications"
                  >
                    <Bell className="w-5 h-5" />
                    {notificationsUnreadCount > 0 && (
                      <span className="absolute -top-1 -right-1 inline-flex min-w-5 h-5 items-center justify-center rounded-full bg-[#0070f3] px-1 text-[10px] font-bold text-white">
                        {notificationsUnreadCount > 9 ? '9+' : notificationsUnreadCount}
                      </span>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  align="end"
                  sideOffset={10}
                  onOpenAutoFocus={(event) => event.preventDefault()}
                  className="w-[380px] overflow-hidden border-white/10 bg-surface p-0 shadow-[0_24px_80px_rgba(0,0,0,0.45)]"
                >
                  <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
                    <div>
                      <p className="text-sm font-semibold text-white">Notifications</p>
                      <p className="text-xs text-gray-500">{notificationsUnreadCount} unread</p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleMarkAllNotificationsRead}
                      disabled={markingAllNotifications || notificationsUnreadCount === 0}
                      className="text-gray-300 hover:text-white"
                    >
                      <CheckCheck className="w-4 h-4 mr-2" />
                      Mark all read
                    </Button>
                  </div>
                  <div className="max-h-[420px] overflow-y-auto">
                    {notificationsLoading && notifications.length === 0 ? (
                      <div className="px-4 py-8 text-center text-sm text-gray-400">Loading notifications...</div>
                    ) : notifications.length === 0 ? (
                      <div className="px-4 py-8 text-center text-sm text-gray-400">No notifications yet.</div>
                    ) : (
                      <>
                        {notificationsLoading && (
                          <div className="px-4 py-2 text-[11px] uppercase tracking-[0.22em] text-gray-500">
                            Refreshing
                          </div>
                        )}
                        {notifications.map((notification) => (
                          <button
                            key={notification.id}
                            type="button"
                            onClick={() => handleNotificationClick(notification)}
                            className={`w-full text-left px-4 py-3 border-b border-white/5 hover:bg-white/5 transition-colors ${notification.is_read ? 'opacity-75' : ''}`}
                          >
                            <div className="flex items-start gap-3">
                              <span className={`mt-1 h-2.5 w-2.5 rounded-full shrink-0 ${notification.is_read ? 'bg-gray-600' : 'bg-[#66a8ff]'}`} />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-3">
                                  <p className="text-sm font-medium text-white truncate">{notification.title}</p>
                                  <p className="text-[11px] text-gray-500 shrink-0">
                                    {notification.created_at ? new Date(notification.created_at).toLocaleDateString() : ''}
                                  </p>
                                </div>
                                <p className="text-xs text-gray-400 mt-1 overflow-hidden text-ellipsis">{notification.body}</p>
                              </div>
                            </div>
                          </button>
                        ))}
                      </>
                    )}
                  </div>
                </PopoverContent>
              </Popover>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    className="flex h-10 items-center gap-2 rounded-full px-3 text-white hover:bg-white/5"
                    data-testid="user-menu-trigger"
                  >
                    <div className="w-8 h-8 rounded-full bg-[#0070f3]/20 flex items-center justify-center shrink-0">
                      <span className="text-[#0070f3] font-semibold text-sm">
                        {user?.name?.charAt(0)?.toUpperCase() || 'U'}
                      </span>
                    </div>
                    <span className="hidden sm:block max-w-[9rem] truncate text-sm">{user?.name}</span>
                    <ChevronDown className="w-4 h-4 shrink-0" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="bg-surface border-white/10">
                  <div className="px-3 py-2">
                    <p className="text-sm text-white font-medium">{user?.name}</p>
                    <p className="text-xs text-gray-400">{user?.email}</p>
                    <p className="text-xs text-[#0070f3] mt-1">{displayPlanLabel} Plan</p>
                    {['label', 'enterprise'].includes(displayPlan) && user?.label_name && (
                      <p className="text-xs text-gray-300 mt-1">Label: {user.label_name}</p>
                    )}
                  </div>
                  <DropdownMenuSeparator className="bg-white/10" />
                  <DropdownMenuItem
                    onClick={() => navigate('/account')}
                    className="text-gray-300 hover:text-white cursor-pointer"
                  >
                    <User2 className="w-4 h-4 mr-2" />
                    Account
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => navigate('/billing')}
                    className="text-gray-300 hover:text-white cursor-pointer"
                  >
                    <CreditCard className="w-4 h-4 mr-2" />
                    Billing
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => navigate('/security')}
                    className="text-gray-300 hover:text-white cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4 mr-2" />
                    Security Center
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => navigate('/privacy-center')}
                    className="text-gray-300 hover:text-white cursor-pointer"
                  >
                    <Lock className="w-4 h-4 mr-2" />
                    Privacy Center
                  </DropdownMenuItem>
                  {isAdmin && (
                    <>
                      <DropdownMenuSeparator className="bg-white/10" />
                      <DropdownMenuLabel className="px-3 pt-2 pb-1 text-[10px] uppercase tracking-[0.22em] text-gray-500">
                        Admin Tools
                      </DropdownMenuLabel>
                      {visibleAdminGroups.map((group, groupIndex) => {
                        const groupItems = visibleAdminNavItems.filter((item) => item.group === group);
                        if (groupItems.length === 0) return null;
                        return (
                          <div key={group}>
                            {groupIndex > 0 && <DropdownMenuSeparator className="bg-white/10" />}
                            <DropdownMenuLabel className="px-3 pt-2 pb-1 text-[10px] uppercase tracking-[0.22em] text-gray-500">
                              {group}
                            </DropdownMenuLabel>
                            {groupItems.map((item) => (
                              <DropdownMenuItem
                                key={item.path}
                                onClick={() => navigate(item.path)}
                                className="text-gray-300 hover:text-white cursor-pointer"
                                data-testid={`admin-nav-${item.label.toLowerCase()}`}
                              >
                                <span className="flex items-center gap-2">
                                  {item.label}
                                  {item.path === '/admin/takedowns' && takedownBadgeCount > 0 && (
                                    <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
                                      !
                                    </span>
                                  )}
                                  {item.path === '/admin/tickets' && ticketBadgeCount > 0 && (
                                    <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
                                      !
                                    </span>
                                  )}
                                </span>
                              </DropdownMenuItem>
                            ))}
                          </div>
                        );
                      })}
                    </>
                  )}
                  <DropdownMenuSeparator className="bg-white/10" />
                  <DropdownMenuItem 
                    onClick={handleLogout}
                    className="text-red-400 hover:text-red-300 cursor-pointer"
                    data-testid="logout-btn"
                  >
                    <LogOut className="w-4 h-4 mr-2" />
                    Logout
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              {/* Mobile menu button */}
              <button
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="md:hidden p-2 text-gray-400 hover:text-white"
                data-testid="mobile-menu-btn"
                aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              >
                {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Nav */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-white/10 bg-[#0a0a0a]">
            <nav className="px-4 py-4 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = location.pathname === item.path;
                const isLocked = (item.requiresLabel && !canAccessTeamManagement) || (item.requiresRoster && !canAccessArtistRoster) || (item.requiresBank && !canAccessBank);
                
                return (
                  <Link
                    key={item.path}
                    to={isLocked ? '#' : item.path}
                    onClick={(e) => {
                      if (handleNavClick(item, e)) {
                        setMobileMenuOpen(false);
                      }
                    }}
                    className={`flex items-center gap-3 px-3 py-3 rounded-md text-sm font-medium ${
                      isActive 
                        ? 'bg-[#0070f3]/20 text-[#0070f3]' 
                        : isLocked
                        ? 'text-gray-500'
                        : 'text-gray-400 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                    {item.label}
                    {isLocked && (
                      <Lock className="w-3 h-3 text-gray-600 ml-auto" />
                    )}
                  </Link>
                );
              })}
              {isAdmin && (
                <>
                  <div className="border-t border-white/10 my-2 pt-2">
                    <p className="px-3 text-xs text-gray-500 uppercase tracking-wider mb-2">Admin Tools</p>
                    {visibleAdminGroups.map((group) => {
                      const groupItems = visibleAdminNavItems.filter((item) => item.group === group);
                      if (groupItems.length === 0) return null;
                      return (
                        <div key={group} className="mb-2">
                          <p className="px-3 pb-1 text-[10px] uppercase tracking-[0.22em] text-gray-500">{group}</p>
                          {groupItems.map((item) => (
                            <Link
                              key={item.path}
                              to={item.path}
                              onClick={() => setMobileMenuOpen(false)}
                              className="flex items-center gap-3 px-3 py-3 rounded-md text-sm font-medium text-gray-400 hover:text-white hover:bg-white/5"
                            >
                              <span className="flex items-center gap-2">
                                {item.label}
                                {item.path === '/admin/takedowns' && takedownBadgeCount > 0 && (
                                  <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
                                    !
                                  </span>
                                )}
                              </span>
                            </Link>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </nav>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className={`${impersonation ? 'pt-28 sm:pt-24' : 'pt-16'} min-h-screen`}>
        {user?.trial_offer_visible && (
          <div className="px-4 sm:px-6 lg:px-8 pt-6">
            <TrialOfferBanner
              trialOffer={{
                plan: user.trial_offer_plan,
                expires_at: user.trial_offer_expires_at,
                visible: user.trial_offer_visible,
              }}
              onStartTrial={handleStartTrial}
              isStartingTrial={startingTrial}
            />
          </div>
        )}
        <AnnouncementBanner />
        {showFreeDeliveryBanner && (
          <div className="px-4 pt-4 sm:px-6 lg:px-8">
            <div className="mx-auto flex max-w-[1680px] flex-col gap-3 rounded-2xl border border-violet-400/25 bg-[linear-gradient(135deg,rgba(124,58,237,0.18),rgba(0,112,243,0.09))] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-500/20 text-violet-200">
                  <Store className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-white">Your free Artist plan includes social-first distribution</p>
                  <p className="mt-1 text-sm text-violet-100/75">Included stores: TikTok, Instagram, Facebook, and YouTube/YouTube Music.</p>
                </div>
              </div>
              <Link to="/pricing" className="shrink-0 text-sm font-semibold text-violet-200 hover:text-white">Unlock all stores</Link>
            </div>
          </div>
        )}
        {accountManagerEligible && (
          <div className="px-4 sm:px-6 lg:px-8 pt-6">
            <div className="mx-auto max-w-[1680px] rounded-3xl border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(0,112,243,0.16),transparent_32%),linear-gradient(180deg,rgba(255,255,255,0.05),rgba(255,255,255,0.02))] p-5 sm:p-6">
              <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex items-start gap-4">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-white/[0.05]">
                    {accountManager?.image_url ? (
                      <img src={buildManagedImageUrl(accountManager.image_url)} alt={accountManager.name || 'Account manager'} className="h-full w-full object-cover" />
                    ) : (
                      <UserRound className="h-7 w-7 text-[#66a8ff]" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-3">
                      <Badge className="border-[#66a8ff]/30 bg-[#0070f3]/10 text-[#9fc8ff]">Account Manager</Badge>
                      <Badge className="border-white/10 bg-white/[0.04] text-white/70 capitalize">{accountManagerPlanLabel} plan</Badge>
                    </div>
                    {accountManager ? (
                      <>
                        <h2 className="mt-3 font-unbounded text-xl text-white">{accountManager.name}</h2>
                        <p className="mt-1 text-sm text-gray-300">{accountManager.title || 'Dedicated account support'}</p>
                        {accountManager.bio && (
                          <p className="mt-3 max-w-3xl text-sm leading-6 text-gray-400">{accountManager.bio}</p>
                        )}
                      </>
                    ) : (
                      <>
                        <h2 className="mt-3 font-unbounded text-xl text-white">Your Account Manager</h2>
                        <p className="mt-2 max-w-3xl text-sm leading-6 text-gray-400">
                          Your plan includes a dedicated account contact. We&apos;re still assigning the right person to your account right now.
                        </p>
                      </>
                    )}
                  </div>
                </div>
                {accountManager && (
                  <div className="flex w-full max-w-md flex-col gap-3 lg:items-end">
                    <div className="grid w-full gap-3 sm:grid-cols-2">
                      <div className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3">
                        <p className="flex items-center gap-2 text-[11px] uppercase tracking-[0.18em] text-gray-500">
                          <Mail className="h-3.5 w-3.5" />
                          Email
                        </p>
                        <p className="mt-2 truncate text-sm text-white">{accountManager.email || 'Not set'}</p>
                      </div>
                      <div className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3">
                        <p className="flex items-center gap-2 text-[11px] uppercase tracking-[0.18em] text-gray-500">
                          <Phone className="h-3.5 w-3.5" />
                          Phone
                        </p>
                        <p className="mt-2 truncate text-sm text-white">{accountManager.phone || 'Not set'}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-3">
                      {accountManager.email && (
                        <a href={`mailto:${accountManager.email}`}>
                          <Button className="bg-white text-black hover:bg-white/90">
                            <Mail className="mr-2 h-4 w-4" />
                            Email Manager
                          </Button>
                        </a>
                      )}
                      {accountManager.phone && (
                        <a href={`tel:${accountManager.phone}`}>
                          <Button variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
                            <Phone className="mr-2 h-4 w-4" />
                            Call
                          </Button>
                        </a>
                      )}
                      {accountManager.calendar_url && (
                        <a href={accountManager.calendar_url} target="_blank" rel="noreferrer">
                          <Button variant="outline" className="border-[#66a8ff]/20 bg-[#0070f3]/10 text-[#9fc8ff] hover:bg-[#0070f3]/15">
                            <CalendarDays className="mr-2 h-4 w-4" />
                            Book Time
                          </Button>
                        </a>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
        {children}
      </main>
      <SiteFooter />

      {/* Premium Upgrade Modal */}
      <Dialog open={upgradeModalOpen} onOpenChange={setUpgradeModalOpen}>
        <DialogContent className="bg-surface border-white/10 max-w-md">
          <DialogHeader>
            <div className="w-16 h-16 rounded-full bg-[#0070f3]/20 flex items-center justify-center mx-auto mb-4">
              <Users className="w-8 h-8 text-[#0070f3]" />
            </div>
            <DialogTitle className="text-white text-center text-xl font-unbounded">
              Unlock Team Management
            </DialogTitle>
          </DialogHeader>
          <div className="text-center py-4">
            <p className="text-gray-400 mb-6">
              Collaborate with your crew. Invite managers and artists to your roster with <span className="text-[#0070f3] font-semibold">Label or Enterprise</span> access.
            </p>
            <div className="space-y-3">
              <div className="flex items-center gap-3 text-left p-3 rounded-lg bg-surface-elevated border border-white/5">
                <div className="w-8 h-8 rounded-full bg-emerald-500/20 flex items-center justify-center shrink-0">
                  <Shield className="w-4 h-4 text-emerald-400" />
                </div>
                <div>
                  <p className="text-white text-sm font-medium">Role-Based Access</p>
                  <p className="text-gray-500 text-xs">Managers, Artists, Viewers</p>
                </div>
              </div>
              <div className="flex items-center gap-3 text-left p-3 rounded-lg bg-surface-elevated border border-white/5">
                <div className="w-8 h-8 rounded-full bg-purple-500/20 flex items-center justify-center shrink-0">
                  <Wallet className="w-4 h-4 text-purple-400" />
                </div>
                <div>
                  <p className="text-white text-sm font-medium">Royalty Splits</p>
                  <p className="text-gray-500 text-xs">Manage team payments</p>
                </div>
              </div>
            </div>
          </div>
          <div className="flex gap-3">
            <Button
              variant="ghost"
              onClick={() => setUpgradeModalOpen(false)}
              className="flex-1 text-gray-400"
            >
              Maybe Later
            </Button>
            <Button
              onClick={() => {
                setUpgradeModalOpen(false);
                navigate('/pricing');
              }}
              className="flex-1 bg-[#0070f3] hover:bg-[#328bf6] text-white"
              data-testid="upgrade-now-btn"
            >
              Upgrade Now
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={accessDeniedModalOpen} onOpenChange={setAccessDeniedModalOpen}>
        <DialogContent className="bg-surface border-white/10 max-w-md">
          <DialogHeader>
            <div className="w-16 h-16 rounded-full bg-red-500/10 flex items-center justify-center mx-auto mb-4">
              <Lock className="w-8 h-8 text-red-300" />
            </div>
            <DialogTitle className="text-white text-center text-xl font-unbounded">
              Access Denied
            </DialogTitle>
          </DialogHeader>
          <div className="text-center py-2">
            <p className="text-gray-400">
              {accessDeniedMessage || 'You do not have permission to open this area with your current role.'}
            </p>
          </div>
          <Button
            onClick={() => setAccessDeniedModalOpen(false)}
            className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white"
          >
            Close
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
