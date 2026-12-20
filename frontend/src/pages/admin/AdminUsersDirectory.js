import { Fragment, useEffect, useState } from 'react';
import { Building2, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Loader2, Mail, Shield, Users2 } from 'lucide-react';

const PAGE_SIZE = 25;

export default function AdminUsersDirectory({
  users, filtered, filterKey, loading, renderUserActions, onEdit, onEmail, planBadge, roleBadge, partnerBadge,
  priorityBadge, manualReviewBadge, ageCheckBadge, getBanLabel, formatBanCountdown, roleIcon, internalRoles, roleDefaults,
}) {
  const [group, setGroup] = useState('all');
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState(null);
  useEffect(() => { setPage(1); setExpandedId(null); }, [filterKey]);
  const isStaff = user => internalRoles.includes(user.role);
  const needsReview = user => user.manual_review_status === 'active' || Boolean(user.signup_kyc_required);
  const groups = [
    { id: 'all', label: 'All accounts', icon: Users2, count: users.length },
    { id: 'labels', label: 'Label accounts', icon: Building2, count: users.filter(user => user.role === 'label_owner' || user.role === 'label_manager' || user.plan === 'label').length },
    { id: 'staff', label: 'Internal staff', icon: Shield, count: users.filter(isStaff).length },
    { id: 'review', label: 'Needs attention', icon: Shield, count: users.filter(user => needsReview(user) || user.banned_at).length },
  ];
  const matching = filtered.filter(user => {
    if (group === 'labels') return user.role === 'label_owner' || user.role === 'label_manager' || user.plan === 'label';
    if (group === 'staff') return internalRoles.includes(user.role);
    if (group === 'review') return user.manual_review_status === 'active' || user.signup_kyc_required || user.banned_at;
    return true;
  });
  const pageCount = Math.max(1, Math.ceil(matching.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const start = (currentPage - 1) * PAGE_SIZE;
  const visible = matching.slice(start, start + PAGE_SIZE);
  return (
    <section className="trb-users-directory">
      <div className="trb-users-summary" aria-label="Account overview">
        {groups.map(({ id, label, count, icon: Icon }) => (
          <button type="button" key={id} onClick={() => { setGroup(id); setPage(1); setExpandedId(null); }} className={'trb-users-summary-card ' + (group === id ? 'selected' : '')} aria-pressed={group === id}>
            <span className="trb-users-avatar"><Icon size={20}/></span>
            <span><span className="trb-users-muted">{label}</span><strong>{loading ? '—' : count.toLocaleString()}</strong></span>
          </button>
        ))}
      </div>
      <div className="trb-users-card">
        <header className="trb-users-list-heading">
          <div><h2>Account directory</h2><p>{loading ? 'Loading accounts…' : matching.length + ' matching accounts'}</p></div>
          <span className="trb-users-muted">Select an account to view management controls</span>
        </header>
        {loading ? <div className="trb-users-empty"><Loader2 className="animate-spin" size={24}/> Loading accounts…</div> : (
          <div className="trb-users-table-scroll">
            <table className="trb-users-table" data-testid="users-table">
              <thead><tr><th>Account</th><th>Plan</th><th>Role</th><th>Standing</th><th>Joined</th><th className="trb-users-actions-column">Actions</th></tr></thead>
              <tbody>
                {visible.map(user => {
                  const Icon = roleIcon(user.role);
                  const expanded = expandedId === user.id;
                  const name = user.name || user.artist_name || 'Unnamed';
                  return (
                    <Fragment key={user.id}>
                      <tr className={expanded ? 'trb-users-selected' : undefined} data-testid={'user-row-' + user.id}>
                        <td><button type="button" className="trb-users-person" onClick={() => setExpandedId(expanded ? null : user.id)} aria-expanded={expanded}>
                          <span className="trb-users-avatar"><Icon size={17}/></span><span><strong>{name}</strong><span className="trb-users-muted">{user.email}</span></span>
                        </button></td>
                        <td><div className="trb-users-badges">{planBadge(user.plan)}{partnerBadge(user)}{priorityBadge(user.account_priority_level)}</div></td>
                        <td>{roleBadge(user.role)}</td>
                        <td><div className="trb-users-badges">
                          {user.banned_at ? <span className="trb-users-status danger">Banned</span> : needsReview(user) ? <span className="trb-users-status warning">Review required</span> : <span className="trb-users-status good">No flags</span>}
                          {user.mfa_enabled && <span className="trb-users-status neutral">Authenticator on</span>}
                        </div></td>
                        <td className="trb-users-muted">{user.created_at ? new Date(user.created_at).toLocaleDateString() : '—'}</td>
                        <td><div className="trb-users-row-actions"><button type="button" className="trb-users-edit" onClick={() => onEdit(user)} data-testid={'edit-user-' + user.id}>Edit</button><button type="button" className="trb-users-more" onClick={() => setExpandedId(expanded ? null : user.id)} aria-expanded={expanded} aria-label={'Manage ' + name}>Manage {expanded ? <ChevronUp size={14}/> : <ChevronDown size={14}/>}</button></div></td>
                      </tr>
                      {expanded && <tr className="trb-users-expanded"><td colSpan={6}>
                        <div className="trb-users-details">
                          <div className="trb-users-details-header">
                            <div><h3>{name}</h3><p>{user.email}</p></div>
                            <button type="button" disabled={!user.email} className="trb-users-edit" onClick={() => onEmail(user)}><Mail size={14}/> Send email</button>
                          </div>
                          <div className="trb-users-details-info">
                            <div><span>Account role</span><strong>{(user.seat_title || roleDefaults[user.role]?.seat_title || user.role || 'Seat').replace(/_/g, ' ')}</strong></div>
                            <div><span>Power level</span><strong>{Number.isFinite(Number(user.power_level)) ? Number(user.power_level) : roleDefaults[user.role]?.power_level || 0}</strong></div>
                            <div><span>Account status</span><strong>{user.banned_at ? getBanLabel(user) : needsReview(user) ? 'Review required' : 'No active flags'}</strong>{user.banned_at && <small>{formatBanCountdown(user.banned_until)} remaining</small>}</div>
                          </div>
                          <div className="trb-users-badges">{manualReviewBadge(user)}{ageCheckBadge(user)}</div>
                          <div className="trb-users-management"><h4>Account actions</h4>{renderUserActions(user, false)}</div>
                        </div>
                      </td></tr>}
                    </Fragment>
                  );
                })}
                {!visible.length && <tr><td colSpan={6} className="trb-users-empty">No accounts match these filters.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
        {!loading && <footer className="trb-users-footer"><span>{matching.length ? 'Showing ' + (start + 1) + '–' + Math.min(start + PAGE_SIZE, matching.length) + ' of ' + matching.length : 'Showing 0 accounts'}</span><div><button type="button" aria-label="Previous page" disabled={currentPage === 1} onClick={() => {setPage(currentPage - 1);setExpandedId(null);}}><ChevronLeft size={16}/></button><span>Page {currentPage} of {pageCount}</span><button type="button" aria-label="Next page" disabled={currentPage === pageCount} onClick={() => {setPage(currentPage + 1);setExpandedId(null);}}><ChevronRight size={16}/></button></div></footer>}
      </div>
    </section>
  );
}
