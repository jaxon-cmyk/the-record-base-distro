import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, Disc3, LayoutDashboard, Menu, X, LogOut } from 'lucide-react';
import './AdminWorkspace.css';

const groups = [
  ['Distribution', ['/admin/queue', '/admin/risk-queue', '/admin/releases', '/admin/releases?tool=catalog-import', '/admin/export', '/admin/ddex', '/admin/ddex-test-creator', '/admin/takedowns', '/admin/lyrics', '/admin/store']],
  ['Business', ['/admin/users', '/admin/account-managers', '/admin/bank', '/admin/billing', '/admin/boardroom', '/admin/boardroom#royalty-streams', '/admin/partners', '/admin/affiliates', '/admin/distrogrid', '/admin/enterprise-access', '/admin/enterprise-access-portals']],
  ['Support & rights', ['/admin/needs-attention', '/admin/tickets', '/admin/receiving', '/admin/receiving/settings', '/admin/help-articles', '/admin/moderation', '/admin/compliance', '/admin/content-id', '/admin/acrcloud-scanner', '/admin/mfeb']],
  ['Marketing & content', ['/admin/ffm', '/admin/presaves', '/admin/marketing', '/admin/social', '/admin/news', '/admin/added-updates', '/admin/roadmap', '/admin/ourdesignsadmin', '/admin/artist-awards', '/admin/award-wall', '/admin/calendar', '/admin/careers']],
  ['Company & settings', ['/admin/staff', '/admin/staff-chat', '/admin/staff-help', '/admin/staff-helper', '/admin/site-staff', '/admin/special-access', '/admin/developer', '/admin/demo-accounts', '/admin/status', '/admin/company-policies', '/admin/legal', '/admin/owner-vault', '/admin/boardroom/documents']],
];

export function AdminWorkspace({ items, location, search, children, user, homePath, logout, impersonationBanner, active }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => Object.fromEntries(groups.map(([label, paths]) => [
    label, location.pathname === '/admin/staff-menu' ? label !== 'Distribution' : !paths.some(path => path.split(/[?#]/)[0] === location.pathname),
  ])));
  const matchedPaths = new Set(groups.flatMap(([, paths]) => paths));
  const sections = groups.map(([label, paths]) => ({ label, items: paths.map(path => items.find(item => item.path === path)).filter(Boolean) }));
  const remaining = items.filter(item => !matchedPaths.has(item.path));
  if (remaining.length) sections.push({ label: 'Other tools', items: remaining });
  const current = items.find(item => active(item, location));
  const home = location.pathname === '/admin/staff-menu';
  const homeActive = location.pathname === homePath;
  const specializedWorkspaces = ['/admin/social', '/admin/ffm', '/admin/distrogrid', '/admin/receiving', '/admin/receiving/settings', '/admin/staff-chat'];
  const coreWorkspace = location.pathname.startsWith('/admin/') && !specializedWorkspaces.includes(location.pathname);
  const initials = (user?.name || 'Staff').split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
  return (
    <div className="trb-admin-shell">
      {mobileOpen && <button className="trb-admin-scrim" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}
      <aside className={'trb-admin-sidebar ' + (mobileOpen ? 'is-open' : '')} aria-label="Staff navigation">
        <Link className="trb-admin-brand" to={homePath} onClick={() => setMobileOpen(false)}>
          <Disc3 size={32} /> <span>The Record Base<small>Admin workspace</small></span>
        </Link>
        <nav className="trb-admin-navigation">
          <Link className={'trb-admin-link ' + (homeActive ? 'is-active' : '')} aria-current={homeActive ? 'page' : undefined} to={homePath} onClick={() => setMobileOpen(false)}><LayoutDashboard size={17} /> Overview</Link>
          {sections.filter(section => section.items.length).map(section => {
            const containsActive = section.items.some(item => active(item, location));
            const open = collapsed[section.label] !== true;
            return <section key={section.label} className="trb-admin-nav-group">
              <button className="trb-admin-nav-heading" type="button" aria-expanded={open} onClick={() => setCollapsed(previous => ({ ...previous, [section.label]: open }))}>{section.label}<ChevronDown size={15} className={open ? '' : 'is-collapsed'} /></button>
              {(open || containsActive) && <div className="trb-admin-nav-items">{section.items.filter(item => open || active(item, location)).map(item => {
                const selected = active(item, location);
                const Icon = item.icon || LayoutDashboard;
                return <Link key={item.path} to={item.path} aria-current={selected ? 'page' : undefined} className={'trb-admin-link ' + (selected ? 'is-active' : '')} onClick={() => setMobileOpen(false)}><Icon size={16} /><span>{item.label}</span></Link>;
              })}</div>}
            </section>;
          })}
        </nav>
      </aside>
      <div className="trb-admin-main">
        {impersonationBanner}
        <header className="trb-admin-topbar">
          <button className="trb-admin-mobile-toggle" aria-label={mobileOpen ? 'Close navigation' : 'Open navigation'} onClick={() => setMobileOpen(value => !value)}>{mobileOpen ? <X size={22} /> : <Menu size={22} />}</button>
          <div className="trb-admin-crumb">Admin <span>/</span> <strong>{home ? 'Overview' : current?.label || 'Workspace'}</strong></div>
          <div className="trb-admin-search">{search}</div>
          <div className="trb-admin-person" title={user?.name || 'Staff'}><span>{initials}</span><div><strong>{user?.name || 'Staff'}</strong><small>Admin only</small></div></div>
          <button className="trb-admin-logout" type="button" onClick={logout} aria-label="Sign out"><LogOut size={19} /></button>
        </header>
        <main className={'trb-admin-content ' + (home ? 'trb-admin-overview-content' : 'trb-admin-legacy-content') + (coreWorkspace ? ' trb-admin-core' : '')}>{children}</main>
      </div>
    </div>
  );
}
