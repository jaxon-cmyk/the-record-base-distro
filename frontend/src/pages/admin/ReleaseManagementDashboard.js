import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Disc3, FileText, Loader2, Pencil, Truck } from 'lucide-react';
import { ReleaseArtwork, StatusPill } from './AdminReleaseWorkspace';

const sections = [
  ['overview', 'Overview', FileText],
  ['tracks', 'Tracks & codes', Disc3],
  ['distribution', 'Distribution', Truck],
];

function addedDate(value) {
  if (!value) return 'Unknown';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Unknown' : date.toLocaleDateString();
}

function code(value) {
  return value && !String(value).startsWith('TRB') ? value : 'Not assigned';
}

export default function ReleaseManagementDashboard({
  entry, onBack, statusLabel, editPath, visibilityBadges, trackDetails, codes, actions, busy, error, feedback,
}) {
  const [section, setSection] = useState('overview');
  const headingRef = useRef(null);
  useEffect(() => { headingRef.current?.focus({ preventScroll: true }); }, []);
  const { release, group, section: accountType } = entry;
  const artists = Array.isArray(release.primary_artists) ? release.primary_artists.join(', ') : release.primary_artists;
  const owner = release.owner || group.owner;
  const trackCount = release.tracks?.length || 0;
  const hasCodes = Boolean(release.upc && code(release.upc) !== 'Not assigned');
  const cover = release.download_artwork_url || release.artwork_url || release.artwork_external_url;
  return (
    <section className="trb-manage-dashboard" aria-label="Release management dashboard">
      <header className="trb-manage-hero">
        <div className="trb-manage-toolbar">
          <button type="button" className="trb-release-secondary" onClick={onBack}><ArrowLeft size={16} /> Back to catalog</button>
          {editPath && <Link className="trb-release-primary" to={editPath}><Pencil size={15} /> Edit release</Link>}
        </div>
        <div className="trb-manage-identity">
          <ReleaseArtwork release={release} />
          <div>
            <div className="trb-manage-badges">
              <StatusPill status={release.status} label={statusLabel} />
              {visibilityBadges}
            </div>
            <h1 ref={headingRef} tabIndex={-1}>{release.title || 'Untitled release'}</h1>
            <p>{artists || 'Unknown artist'} <span aria-hidden="true">·</span> {release.label_name || group.title || 'The Record Base'}</p>
          </div>
        </div>
        <div className="trb-manage-facts">
          <div><span>Release date</span><strong>{release.release_date || 'TBA'}</strong></div>
          <div><span>Tracks</span><strong>{trackCount.toLocaleString()}</strong></div>
          <div><span>UPC</span><strong className="trb-manage-code">{code(release.upc)}</strong></div>
          <div><span>Genre</span><strong>{[release.genre, release.secondary_genre].filter(Boolean).join(' / ') || 'Not assigned'}</strong></div>
        </div>
      </header>

      <nav className="trb-manage-nav" aria-label="Release sections">
        {sections.map(([key, label, Icon]) => (
          <button type="button" key={key} aria-pressed={section === key} onClick={() => setSection(key)}><Icon size={16} /> {label}</button>
        ))}
        {busy && <span role="status"><Loader2 size={15} className="animate-spin" /> Updating release…</span>}
      </nav>
      {error && <p className="trb-manage-notice is-error" role="alert">{error}</p>}
      {feedback && <p className="trb-manage-notice" role="status">{feedback}</p>}

      <div hidden={section !== 'overview'} className="trb-manage-columns">
        <section className="trb-manage-card">
          <h2>Release details</h2>
          <dl className="trb-manage-details">
            <div><dt>Primary artists</dt><dd>{artists || 'Unknown artist'}</dd></div>
            <div><dt>Label</dt><dd>{release.label_name || 'The Record Base'}</dd></div>
            <div><dt>Release ISRC</dt><dd className="trb-manage-code">{code(release.isrc)}</dd></div>
            <div><dt>Created</dt><dd>{addedDate(release.created_at)}</dd></div>
            {release.assigned_artist_name && <div><dt>Assigned artist</dt><dd>{release.assigned_artist_name}</dd></div>}
            {release.language && <div><dt>Language</dt><dd>{release.language}</dd></div>}
          </dl>
          {cover && <a className="trb-release-secondary" href={cover} target="_blank" rel="noreferrer">Open artwork</a>}
        </section>
        <section className="trb-manage-card">
          <h2>Account</h2>
          <p className="trb-manage-account">{group.title || owner?.name || 'Unknown account'}</p>
          <p className="trb-release-muted">{accountType.label}</p>
          <dl className="trb-manage-details">
            <div><dt>Owner</dt><dd>{owner?.name || owner?.artist_name || 'Unknown'}</dd></div>
            <div><dt>Email</dt><dd>{owner?.email || 'Unavailable'}</dd></div>
            <div><dt>Plan</dt><dd className="capitalize">{owner?.plan?.replaceAll('_', ' ') || 'Unavailable'}</dd></div>
            <div><dt>Source</dt><dd>{release.imported_from_catalog ? 'Catalog import' : 'TRB submission'}</dd></div>
          </dl>
        </section>
      </div>

      <div hidden={section !== 'tracks'} className="trb-manage-columns">
        <section className="trb-manage-card">
          <h2>Track listing</h2>
          {trackCount ? trackDetails : <p className="trb-release-muted">No tracks are listed on this release.</p>}
        </section>
        <section className="trb-manage-card">
          <h2>Release &amp; track codes</h2>
          {codes}
        </section>
      </div>

      <div hidden={section !== 'distribution'} className="trb-manage-columns">
        <section className="trb-manage-card">
          <h2>Distribution status</h2>
          <dl className="trb-manage-details">
            <div><dt>Recorded release status</dt><dd>{statusLabel}</dd></div>
            <div><dt>UPC</dt><dd>{hasCodes ? release.upc : 'Not assigned'}</dd></div>
            {release.store_rejection_store && <div><dt>Rejecting store</dt><dd>{release.store_rejection_store}</dd></div>}
            {release.store_rejection_reason && <div><dt>Rejection reason</dt><dd>{release.store_rejection_reason}</dd></div>}
          </dl>
          {release.release_edit_request_pending && <Link to="/admin/export?queue=edits" className="trb-release-primary">Review pending release edit</Link>}
        </section>
        <section className="trb-manage-card">
          <h2>Release actions</h2>
          {actions}
        </section>
      </div>
    </section>
  );
}
