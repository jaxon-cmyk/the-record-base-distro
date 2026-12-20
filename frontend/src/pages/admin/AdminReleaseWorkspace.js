import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Disc3, FileText, Grid2X2, List, Music, Video } from 'lucide-react';

export function ReleaseArtwork({ release, className = '' }) {
  const url = release.download_artwork_url || release.artwork_url || release.artwork_external_url;
  const Icon = release.distribution_mode === 'video' ? Video : Music;
  return (
    <div className={'trb-release-artwork ' + className}>
      <Icon size={22} aria-hidden="true"/>
      {url && <img src={url} alt="" loading="lazy" onError={event => { event.currentTarget.style.display = 'none'; }}/>}
    </div>
  );
}

const reviewPredicates = {
  all: () => true,
  flagged: release => ['FLAGGED', 'FAILED', 'UNAVAILABLE'].includes(String(release.moderation_status || '').toUpperCase()),
  edits: release => release.edit_pending_review || (Array.isArray(release.edit_change_summary) && release.edit_change_summary.length > 0),
  verification: release => ['requested', 'responded'].includes(release.verification_status),
};

export const matchesQueueView = (release, view) => (reviewPredicates[view] || reviewPredicates.all)(release);

function artistName(release) {
  return (Array.isArray(release.primary_artists) ? release.primary_artists.join(', ') : release.primary_artists) || release.artist_name || 'Unknown artist';
}

function statusTone(status) {
  const normalized = String(status || '').toLowerCase();
  if (['distributed', 'live', 'approved', 'cleared', 'dummy_store_accepted'].includes(normalized)) return 'good';
  if (['flagged', 'failed', 'rejected', 'store_rejected', 'takedown_completed', 'deleted'].includes(normalized)) return 'danger';
  if (['pending', 'processing', 'pending_distribution', 'owner_review', 'takedown_requested', 'unavailable', 'release_edits'].includes(normalized)) return 'warning';
  return 'neutral';
}

export function StatusPill({ status, label }) {
  return <span className={'trb-release-status ' + statusTone(status)}>{label || String(status || 'Unknown').replaceAll('_',' ')}</span>;
}

export function QueueReviewNavigator({ releases, visible, view, setView, selected, onSelect, formatAge, moderationConfig, loading, now }) {
  const filters = [
    ['all', 'Awaiting review', Disc3],
    ['flagged', 'Scan attention', AlertTriangle],
    ['edits', 'Resubmitted edits', FileText],
    ['verification', 'Verification', CheckCircle2],
  ];
  const index = selected ? visible.findIndex(release => release.id === selected.id) : -1;
  return (
    <section className="trb-release-navigator">
      <div className="trb-release-metrics">
        {filters.map(([key, label, Icon]) => <button type="button" key={key} className={'trb-release-metric ' + (view === key ? 'selected' : '')} aria-pressed={view === key} onClick={() => setView(key)}>
          <span className="trb-release-icon"><Icon size={19}/></span><span><span>{label}</span><strong>{loading ? '—' : releases.filter(release => matchesQueueView(release,key)).length}</strong></span>
        </button>)}
      </div>
      <div className="trb-release-panel">
        <header className="trb-release-panel-heading">
          <div><h2>Review inbox</h2><p>{loading ? 'Loading submissions…' : visible.length + ' matching submissions'}</p></div>
          {selected && <div className="trb-release-nav-actions">
            <button type="button" className="trb-release-secondary" disabled={index <= 0} onClick={() => onSelect(visible[index - 1].id)} aria-label="Previous release"><ChevronLeft size={16}/></button>
            <span className="trb-release-muted">{index + 1} of {visible.length}</span>
            <button type="button" className="trb-release-secondary" disabled={index < 0 || index >= visible.length - 1} onClick={() => onSelect(visible[index + 1].id)} aria-label="Next release"><ChevronRight size={16}/></button>
          </div>}
        </header>
        <div className="trb-release-table-scroll">
          <table className="trb-release-table trb-queue-table">
            <thead><tr><th>Release</th><th>Moderation</th><th>Priority</th><th>Release date</th><th>Queue age</th><th>Action</th></tr></thead>
            <tbody>{visible.map(release => {
              const status = release.moderation_status || 'PENDING';
              const active = selected?.id === release.id;
              return <tr key={release.id} className={active ? 'selected' : ''}>
                <td><div className="trb-release-name"><ReleaseArtwork release={release}/><div><strong>{release.title || 'Untitled release'}</strong><p>{artistName(release)}{release.label_name ? ' · ' + release.label_name : ''}</p></div></div></td>
                <td><StatusPill status={status} label={moderationConfig[status]?.label || status}/>{release.edit_pending_review && <small className="trb-release-muted">Edit request</small>}</td>
                <td><span className="trb-release-priority">{String(release.owner?.account_priority_level === 'vip' ? 'VIP' : release.admin_priority || 'normal').replaceAll('_',' ')}</span></td>
                <td>{release.release_date || 'TBA'}</td><td>{formatAge(release, now)}</td>
                <td><button className={active ? 'trb-release-primary' : 'trb-release-secondary'} type="button" onClick={() => onSelect(release.id)} aria-pressed={active}>{active ? 'Reviewing' : 'Review'} <ArrowRight size={14}/></button></td>
              </tr>;
            })}</tbody>
          </table>
          {!loading && !visible.length && <p className="trb-release-empty">No submissions match these filters.</p>}
        </div>
      </div>
    </section>
  );
}

export function catalogEntries(sections) {
  return sections.flatMap(section => section.groups.flatMap(group => group.releases.map(release => ({
    key: JSON.stringify([section.category, group.key, release.id]),
    section,
    group,
    release,
  }))));
}

const PAGE_SIZE = 24;
export function CatalogDirectory({ entries, selectedKey, onSelect, statusLabel, filterKey, counts, onStatusFilter }) {
  const [mode, setMode] = useState('list');
  const [page, setPage] = useState(1);
  const [accountType, setAccountType] = useState('all');
  const filtered = useMemo(() => entries.filter(entry => accountType === 'all' || entry.section.category === accountType), [entries,accountType]);
  useEffect(() => { setPage(1); }, [filterKey]);
  const pageCount = Math.max(1,Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page,pageCount);
  const start = (currentPage - 1) * PAGE_SIZE;
  const visible = filtered.slice(start,start + PAGE_SIZE);
  const summaries = [
    ['all','Catalog releases',counts.all || 0,Disc3],
    ['pending','Awaiting review',counts.pending || 0,FileText],
    ['distributed','Distributed',counts.distributed || 0,CheckCircle2],
    ['store_rejected','Store rejections',counts.store_rejected || 0,AlertTriangle],
  ];
  const categories = [...new Map([['label_accounts', 'Label accounts'], ['manager_managed', 'Manager-managed accounts'], ['artist_accounts', 'Artist accounts'], ...entries.map(entry => [entry.section.category,entry.section.label])]).entries()];
  return (
    <section className="trb-release-navigator">
      <div className="trb-release-metrics">{summaries.map(([key,label,count,Icon]) => <button type="button" key={key} className="trb-release-metric" onClick={() => onStatusFilter(key)}><span className="trb-release-icon"><Icon size={19}/></span><span><span>{label}</span><strong>{count}</strong></span></button>)}</div>
      <div className="trb-release-panel">
        <header className="trb-release-panel-heading">
          <div><h2>Release catalog</h2><p>{filtered.length} matching releases</p></div>
          <div className="trb-release-nav-actions">
            <select aria-label="Account type" value={accountType} onChange={event => {setAccountType(event.target.value);setPage(1);onSelect(null);}} className="trb-release-select"><option value="all">All account types</option>{categories.map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select>
            <button type="button" className={'trb-release-secondary ' + (mode === 'list' ? 'active' : '')} onClick={() => setMode('list')} aria-pressed={mode === 'list'} aria-label="List view"><List size={17}/></button>
            <button type="button" className={'trb-release-secondary ' + (mode === 'grid' ? 'active' : '')} onClick={() => setMode('grid')} aria-pressed={mode === 'grid'} aria-label="Grid view"><Grid2X2 size={17}/></button>
          </div>
        </header>
        {mode === 'list' ? (
          <div className="trb-release-table-scroll"><table className="trb-release-table"><thead><tr><th>Release</th><th>Account / label</th><th>UPC</th><th>Status</th><th>Release date</th><th>Action</th></tr></thead>
            <tbody>{visible.map(({key,group,release}) => <tr key={key} className={selectedKey === key ? 'selected' : ''}>
              <td><div className="trb-release-name"><ReleaseArtwork release={release}/><div><strong>{release.title || 'Untitled release'}</strong><p>{artistName(release)} · {release.tracks?.length || 0} tracks</p></div></div></td>
              <td><strong>{group.title || release.label_name || 'Unknown account'}</strong><small className="trb-release-muted">{release.assigned_artist_name || release.label_name || group.owner?.plan || ''}</small></td>
              <td className="trb-release-code">{release.upc && !String(release.upc).startsWith('TRB') ? release.upc : 'Not assigned'}</td>
              <td><StatusPill status={release.release_edit_request_pending ? 'release_edits' : release.status} label={release.release_edit_request_pending ? 'Edit requested' : statusLabel(release)}/></td>
              <td>{release.release_date || 'TBA'}</td>
              <td><button className={selectedKey === key ? 'trb-release-primary' : 'trb-release-secondary'} type="button" onClick={() => onSelect(key)}>{selectedKey === key ? 'Selected' : 'Manage'} <ArrowRight size={14}/></button></td>
            </tr>)}</tbody>
          </table></div>
        ) : (
          <div className="trb-catalog-grid">{visible.map(({key,group,release}) => <button type="button" key={key} onClick={() => onSelect(key)} className={'trb-catalog-card ' + (selectedKey === key ? 'selected' : '')}>
            <ReleaseArtwork release={release} className="trb-catalog-artwork"/><div><strong>{release.title || 'Untitled release'}</strong><p>{artistName(release)}</p><p>{group.title || release.label_name || 'Unknown account'}</p><StatusPill status={release.release_edit_request_pending ? 'release_edits' : release.status} label={release.release_edit_request_pending ? 'Edit requested' : statusLabel(release)}/></div><ChevronDown size={16}/>
          </button>)}</div>
        )}
        {!visible.length && <p className="trb-release-empty">No releases match these filters.</p>}
        <footer className="trb-release-footer"><span>{filtered.length ? 'Showing ' + (start + 1) + '–' + Math.min(start + PAGE_SIZE,filtered.length) + ' of ' + filtered.length : 'Showing 0 releases'}</span><div><button className="trb-release-secondary" type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)} aria-label="Previous page"><ChevronLeft size={16}/></button><span>Page {currentPage} of {pageCount}</span><button className="trb-release-secondary" type="button" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)} aria-label="Next page"><ChevronRight size={16}/></button></div></footer>
      </div>
    </section>
  );
}
