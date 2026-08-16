import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  AppWindow,
  BarChart3,
  Bell,
  Bot,
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  ChevronDown,
  CircleDollarSign,
  Columns3,
  ContactRound,
  CreditCard,
  FileText,
  GitBranch,
  Inbox,
  Landmark,
  LayoutDashboard,
  LoaderCircle,
  Menu,
  Network,
  Plus,
  Search,
  Settings,
  Sparkles,
  TicketCheck,
  UsersRound,
  X,
  Zap,
} from 'lucide-react';
import { useCRM } from '../state/CRMContext';
import { Avatar, BrandMark, Button, Pill } from './UI';

const navigation = [
  {
      label: 'Operate',
      items: [
      { label: 'Overview', path: 'dashboard', icon: LayoutDashboard },
      { label: 'Customers', path: 'contacts', icon: ContactRound },
      { label: 'Pickup board', path: 'pipelines', icon: Columns3 },
      { label: 'Today’s route', path: 'tasks', icon: TicketCheck },
    ],
  },
  {
    label: 'Customer care',
    items: [
      { label: 'Inbox', path: 'inbox', icon: Inbox },
      { label: 'Calendar', path: 'calendar', icon: CalendarDays },
      { label: 'Automations', path: 'automations', icon: GitBranch },
      { label: 'Pickup requests', path: 'forms', icon: FileText },
    ],
  },
  {
    label: 'Inventory & growth',
    items: [
      { label: 'Inventory', path: 'inventory', icon: AppWindow },
      { label: 'Projects', path: 'projects', icon: BriefcaseBusiness },
      { label: 'Tickets', path: 'tickets', icon: TicketCheck },
      { label: 'Reports', path: 'reports', icon: BarChart3 },
    ],
  },
  {
    label: 'Manage',
    items: [
      { label: 'AI control room', path: 'ai', icon: Bot },
      { label: 'Agency', path: 'agency', icon: Building2 },
      { label: 'Integrations', path: 'integrations', icon: Zap },
      { label: 'Billing', path: 'billing', icon: CreditCard },
      { label: 'Settings', path: 'settings', icon: Settings },
    ],
  },
];

const searchable = navigation.flatMap((group) => group.items);
const ROUTE_TRANSITION_MS = 340;

export function AppShell() {
  const { mode, user, organization, workspace, workspaces, conversations, setWorkspace, logout, syncing, dataError } = useCRM();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [routeTransitioning, setRouteTransitioning] = useState(false);
  const [query, setQuery] = useState('');
  const previousPath = useRef<string | null>(null);
  const location = useLocation();
  const navigate = useNavigate();

  useLayoutEffect(() => {
    if (previousPath.current === null) {
      previousPath.current = location.pathname;
      return;
    }
    if (previousPath.current === location.pathname) return;
    previousPath.current = location.pathname;

    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setRouteTransitioning(false);
      return;
    }

    setRouteTransitioning(true);
    const timer = window.setTimeout(() => setRouteTransitioning(false), ROUTE_TRANSITION_MS);
    return () => window.clearTimeout(timer);
  }, [location.pathname]);

  useEffect(() => {
    setMobileOpen(false);
    setCommandOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandOpen((open) => !open);
      }
      if (event.key === 'Escape') {
        setCommandOpen(false);
        setWorkspaceOpen(false);
        setProfileOpen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  const results = useMemo(
    () => searchable.filter((item) => item.label.toLowerCase().includes(query.trim().toLowerCase())),
    [query],
  );

  const basePath = `/app/${workspace?.slug || 'workspace'}`;
  const unreadCount = conversations.reduce((sum, conversation) => sum + (conversation.unread_count || 0), 0);
  const planName = organization?.plan_code
    ? organization.plan_code.charAt(0).toUpperCase() + organization.plan_code.slice(1)
    : 'CRM';
  let subscriptionLabel = `${planName} plan`;
  if (mode === 'demo') {
    subscriptionLabel = 'Demo workspace';
  } else if (organization?.status === 'trialing' && organization.trial_ends_at) {
    const days = Math.max(0, Math.ceil((new Date(organization.trial_ends_at).getTime() - Date.now()) / 86_400_000));
    subscriptionLabel = days > 0 ? `${planName} trial · ${days} ${days === 1 ? 'day' : 'days'} left` : `${planName} trial ended`;
  } else if (organization?.status && organization.status !== 'active') {
    subscriptionLabel = `${planName} · ${organization.status.replaceAll('_', ' ')}`;
  }

  return (
    <div className="app-frame">
      <aside className={`sidebar ${mobileOpen ? 'sidebar--open' : ''}`}>
        <div className="sidebar__top">
          <Link to={`${basePath}/dashboard`} className="sidebar__brand" aria-label="CRM dashboard">
            <BrandMark />
          </Link>
          <button className="sidebar__mobile-close" onClick={() => setMobileOpen(false)} aria-label="Close navigation">
            <X size={20} />
          </button>
        </div>

        <div className="workspace-picker">
          <button className="workspace-picker__trigger" onClick={() => setWorkspaceOpen((open) => !open)} aria-expanded={workspaceOpen}>
            <span className="workspace-picker__avatar">{workspace?.name?.slice(0, 1) || 'W'}</span>
            <span>
              <small>{organization?.name || 'Organization'}</small>
              <strong>{workspace?.name || 'Choose workspace'}</strong>
            </span>
            <ChevronDown size={16} />
          </button>
          {workspaceOpen && (
            <div className="popover workspace-menu">
              <div className="popover__label">Workspaces</div>
              {workspaces.map((item) => (
                <button
                  key={item.id}
                  className={item.id === workspace?.id ? 'is-selected' : ''}
                  onClick={() => {
                    setWorkspace(item);
                    setWorkspaceOpen(false);
                    navigate(`/app/${item.slug}/dashboard`);
                  }}
                >
                  <span className="workspace-picker__avatar">{item.name.slice(0, 1)}</span>
                  <span>{item.name}</span>
                  {item.id === workspace?.id && <span className="menu-check">✓</span>}
                </button>
              ))}
              <button className="workspace-menu__new" onClick={() => navigate(`${basePath}/agency`)}>
                <Plus size={16} /> New workspace
              </button>
            </div>
          )}
        </div>

        <nav className="sidebar__nav" aria-label="Main navigation">
          {navigation.map((group) => (
            <div className="nav-group" key={group.label}>
              <div className="nav-group__label">{group.label}</div>
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink key={item.path} to={`${basePath}/${item.path}`} aria-label={item.path === 'contacts' ? 'Contacts' : undefined} className={({ isActive }) => `nav-item ${isActive ? 'nav-item--active' : ''}`}>
                    <Icon size={17} strokeWidth={1.8} />
                    <span>{item.label}</span>
                    {item.path === 'inbox' && unreadCount > 0 && <span className="nav-item__badge">{unreadCount}</span>}
                  </NavLink>
                );
              })}
            </div>
          ))}
          {(mode === 'demo' || user?.is_platform_owner) && (
            <div className="nav-group nav-group--platform">
              <div className="nav-group__label">Platform owner</div>
              <NavLink to="/admin" className={({ isActive }) => `nav-item nav-item--platform ${isActive ? 'nav-item--active' : ''}`}>
                <Landmark size={17} strokeWidth={1.8} />
                <span>Admin panel</span>
                <span className="nav-item__owner">Owner</span>
              </NavLink>
            </div>
          )}
        </nav>

        <div className="sidebar__footer">
          <div className="trial-card">
            <Sparkles size={16} />
            <div>
              <strong>{subscriptionLabel}</strong>
              <span>{mode === 'demo' ? 'Explore with sample data' : 'Usage is fully protected by caps'}</span>
            </div>
            <Link to={`${basePath}/billing`}>View</Link>
          </div>
        </div>
      </aside>

      {mobileOpen && <button className="sidebar-scrim" onClick={() => setMobileOpen(false)} aria-label="Close navigation" />}

      <div className="app-main">
        <header className="topbar">
          <button className="topbar__menu" onClick={() => setMobileOpen(true)} aria-label="Open navigation">
            <Menu size={20} />
          </button>
          <button className="command-trigger" onClick={() => setCommandOpen(true)}>
            <Search size={17} />
            <span>Search anything…</span>
            <kbd>⌘ K</kbd>
          </button>
          <div className="topbar__actions">
            {routeTransitioning ? (
              <span className="route-loading-indicator" role="status" aria-label="Loading view" aria-live="polite">
                <LoaderCircle className="spin" size={13} /> Loading view
              </span>
            ) : syncing ? <span className="sync-indicator"><span /> Syncing</span> : null}
            <Button size="sm" onClick={() => navigate(`${basePath}/contacts?new=1`)}>
              <Plus size={16} /> Add contact
            </Button>
            <button className="icon-button icon-button--topbar" aria-label="Notifications">
              <Bell size={18} />
              {unreadCount > 0 && <span className="notification-dot" />}
            </button>
            <div className="profile-menu-wrap">
              <button className="profile-trigger" onClick={() => setProfileOpen((open) => !open)} aria-expanded={profileOpen}>
                <Avatar name={user?.full_name || 'User'} size="sm" />
                <span>{user?.full_name?.split(' ')[0] || 'Account'}</span>
                <ChevronDown size={14} />
              </button>
              {profileOpen && (
                <div className="popover profile-menu">
                  <div className="profile-menu__identity">
                    <strong>{user?.full_name}</strong>
                    <span>{user?.email}</span>
                  </div>
                  <Link to={`${basePath}/settings`} onClick={() => setProfileOpen(false)}><Settings size={16} /> Account settings</Link>
                  <button onClick={() => void logout().then(() => navigate('/login'))}>Sign out</button>
                </div>
              )}
            </div>
          </div>
        </header>

        {routeTransitioning && <div className="route-progress" aria-hidden="true"><span /></div>}

        {mode === 'demo' && (
          <div className="demo-banner">
            <span><Sparkles size={15} /> You’re exploring a private demo workspace. Changes stay on this device.</span>
            <Link to="/signup">Start your 14-day trial <span aria-hidden="true">→</span></Link>
          </div>
        )}
        {mode === 'authenticated' && (
          <div className="alpha-banner">
            <span><Sparkles size={15} /> <strong>External alpha:</strong> core CRM and Stripe subscription billing are API-backed when their services are configured.</span>
            <span>Gemini is API-backed when configured; messaging providers, builders, and the remaining modules are previews.</span>
          </div>
        )}
        {dataError && <div className="error-banner">Some workspace data could not sync: {dataError}</div>}

        <main className={`page-container ${routeTransitioning ? 'page-container--transitioning' : ''}`} aria-busy={routeTransitioning}>
          <div className="page-transition-content" key={location.pathname}>
            <Outlet />
          </div>
        </main>
      </div>

      {commandOpen && (
        <div className="command-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setCommandOpen(false)}>
          <div className="command-menu" role="dialog" aria-modal="true" aria-label="Search CRM">
            <div className="command-menu__input">
              <Search size={19} />
              <input autoFocus placeholder="Where do you want to go?" value={query} onChange={(event) => setQuery(event.target.value)} />
              <kbd>esc</kbd>
            </div>
            <div className="command-menu__results">
              <div className="popover__label">Quick navigation</div>
              {results.map((item) => {
                const Icon = item.icon;
                return (
                  <button key={item.path} onClick={() => navigate(`${basePath}/${item.path}`)}>
                    <Icon size={17} />
                    <span>{item.label}</span>
                    <span>↵</span>
                  </button>
                );
              })}
            </div>
            <div className="command-menu__footer">
              <span><Network size={14} /> Search records and actions from one place</span>
              <Pill tone="green">AI-aware</Pill>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
