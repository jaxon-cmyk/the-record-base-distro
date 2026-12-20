import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, AlertTriangle, ArrowRight, ChevronRight, Disc3, FileUp, Headphones, RefreshCw, Users, Wallet } from 'lucide-react';
import { adminAPI } from '../../lib/api';
import { adminPanelRoles, userCanAccessAdminRoles } from '../../components/ProtectedRoute';

const requests = [
  ['boardroom', adminPanelRoles.boardroom, adminAPI.getBoardroom],
  ['briefing', adminPanelRoles.boardroom, adminAPI.getBoardroomDailyBriefing],
  ['attention', adminPanelRoles.needsAttention, adminAPI.getNeedsAttention],
  ['tickets', adminPanelRoles.tickets, adminAPI.getTicketSummary],
  ['services', adminPanelRoles.news, adminAPI.getStatusComponents],
];

function count(value) {
  return typeof value === 'number' ? value.toLocaleString() : '—';
}

export default function AdminOverview({ user, sections }) {
  const [data, setData] = useState({});
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const can = roles => userCanAccessAdminRoles(user, roles);
  useEffect(() => {
    let live = true;
    setLoading(true);
    setData({});
    const allowed = requests.filter(([, roles]) => userCanAccessAdminRoles(user, roles));
    Promise.allSettled(allowed.map(([key, , fetch]) => fetch().then(response => {
      if (live) setData(current => ({ ...current, [key]: response.data }));
    }))).then(() => {
      if (live) setLoading(false);
    });
    return () => { live = false; };
  }, [user, refresh]);

  const revenue = data.boardroom?.revenue || {};
  const backlog = data.briefing?.metrics?.backlog || {};
  const activity = data.briefing?.metrics?.activity || {};
  const metrics = [
    ['Total users', revenue.total_users, Users, adminPanelRoles.boardroom],
    ['Total releases', revenue.total_releases, Disc3, adminPanelRoles.boardroom],
    ['Pending reviews', backlog.release_queue, Activity, adminPanelRoles.boardroom],
    ['Open tickets', data.tickets?.open_total ?? backlog.open_support_tickets, Headphones, adminPanelRoles.tickets],
  ].filter(([, , , roles]) => can(roles));
  const attention = [
    ['Release queue', backlog.release_queue, '/admin/queue', Disc3, adminPanelRoles.queue],
    ['Release risks', backlog.release_risks, '/admin/risk-queue', AlertTriangle, adminPanelRoles.queue],
    ['Pending withdrawals', revenue.pending_withdrawals, '/admin/bank', Wallet, adminPanelRoles.bank],
    ['Waiting on staff', data.tickets?.waiting_on_admin, '/admin/tickets', Headphones, adminPanelRoles.tickets],
    ['Needs attention', data.attention?.total, '/admin/needs-attention', AlertTriangle, adminPanelRoles.needsAttention],
  ].filter(([, , , , roles]) => can(roles));
  const chart = [
    ['New releases', activity.releases_submitted],
    ['Approved releases', activity.releases_approved],
    ['New users', activity.new_users],
    ['New tickets', activity.support_tickets],
  ].filter(([, value]) => typeof value === 'number');
  const max = Math.max(1, ...chart.map(([, value]) => value));
  const cases = (data.attention?.sections || []).flatMap(section => section.items || []).filter(item => item.type === 'release').slice(0, 5);
  const services = (data.services?.components || []).slice(0, 6);
  return (
    <div className="trb-admin-overview">
      <div className="trb-admin-overview-head">
        <div><h1>Operations overview</h1><p>{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</p></div>
        <div className="trb-admin-actions">
          <button className="trb-admin-secondary" onClick={() => setRefresh(value => value + 1)} disabled={loading}><RefreshCw size={15} /> {loading ? 'Loading' : 'Refresh'}</button>
          {can(adminPanelRoles.boardroom) && <Link className="trb-admin-secondary" to="/admin/boardroom#royalty-streams"><FileUp size={16}/> Import data</Link>}
          {can(adminPanelRoles.queue) && <Link className="trb-admin-primary" to="/admin/queue">Review releases <ArrowRight size={16} /></Link>}
        </div>
      </div>
      {metrics.length > 0 && <div className="trb-admin-metrics">{metrics.map(([label, value, Icon]) => (
        <div className="trb-admin-card trb-admin-metric" key={label}><span className="trb-admin-metric-icon"><Icon size={21}/></span><div><p>{label}</p><strong>{count(value)}</strong></div></div>
      ))}</div>}
      <div className="trb-admin-overview-grid">
        {can(adminPanelRoles.boardroom) && <section className="trb-admin-card">
          <div className="trb-admin-card-heading"><h2>Today’s activity</h2><Link to="/admin/boardroom">Open boardroom →</Link></div>
          <p className="text-sm">{data.briefing?.date_label || 'Operational activity from the daily briefing'}</p>
          {chart.length > 0 ? <div className="trb-admin-bars">{chart.map(([label, value]) => <div key={label}><div className="trb-admin-bar-label"><span>{label}</span><strong>{count(value)}</strong></div><div className="trb-admin-bar-track"><span style={{ width: (value / max * 100) + '%' }}/></div></div>)}</div> : <p className="mt-4 text-sm">{loading ? 'Loading activity…' : 'Activity data is currently unavailable.'}</p>}
        </section>}
        {attention.length > 0 && <section className="trb-admin-card">
          <div className="trb-admin-card-heading"><h2>Needs attention</h2></div>
          {attention.map(([label, value, href, Icon]) => <Link className="trb-admin-data-row" to={href} key={href}><Icon size={19}/><div><strong>{label}</strong></div><strong>{count(value)}</strong><ChevronRight size={16}/></Link>)}
        </section>}
        {can(adminPanelRoles.needsAttention) && <section className="trb-admin-card">
          <div className="trb-admin-card-heading"><h2>Release attention</h2><Link to="/admin/needs-attention">View all →</Link></div>
          {cases.length ? cases.map(item => <Link className="trb-admin-data-row" to={item.href || '/admin/needs-attention'} key={item.id}><Disc3 size={20}/><div><strong>{item.title}</strong><p>{item.subtitle || item.reason}</p></div><span>{item.status || 'Review'}</span></Link>) : <p className="text-sm">{loading ? 'Loading releases…' : data.attention ? 'No release attention items loaded.' : 'Release attention data is unavailable.'}</p>}
        </section>}
        {can(adminPanelRoles.news) && <section className="trb-admin-card">
          <div className="trb-admin-card-heading"><h2>Service health</h2><Link to="/admin/status">View status →</Link></div>
          {services.length ? services.map(service => <div key={service.key || service.label} className="trb-admin-data-row"><Activity size={18}/><div><strong>{service.label}</strong></div><span>{String(service.status || 'Unknown').replaceAll('_', ' ')}</span></div>) : <p className="text-sm">{loading ? 'Checking service status…' : 'Service status is unavailable.'}</p>}
        </section>}
      </div>
      <section className="trb-admin-card">
        <div className="trb-admin-card-heading"><h2>All admin tools</h2></div>
        {sections.map(section => <div className="trb-admin-tools-section" key={section.title}><h3>{section.title}</h3><div className="trb-admin-tool-grid">{section.items.map(item => {
          const Icon = item.icon;
          return <Link className="trb-admin-tool" key={item.href} to={item.href}><Icon size={17}/>{item.label}</Link>;
        })}</div></div>)}
      </section>
    </div>
  );
}
