import { ArrowLeft, ChevronLeft, ChevronRight, CircleCheck, ClipboardCheck, FileText, Headphones, ShieldCheck } from 'lucide-react';
import { ReleaseArtwork } from './AdminReleaseWorkspace';

export const reviewSectionIds = {
  release: 'approval-release',
  evidence: 'approval-evidence',
  checklist: 'approval-checklist',
  notes: 'approval-notes',
};

const sections = [
  ['evidence', 'Moderation and evidence', ShieldCheck],
  ['release', 'Release and assets', Headphones],
  ['checklist', 'Approval checklist', ClipboardCheck],
  ['notes', 'Internal notes', FileText],
];

export function ReviewProgress({ completed, total }) {
  return (
    <div className="trb-approval-progress">
      <div><span>Required checks</span><strong>{completed} / {total}</strong></div>
      <progress aria-label="Required approval checks completed" value={completed} max={total} />
    </div>
  );
}

export function ApprovalReviewHeader({ release, queue, selectReview, returnToQueue, status, age }) {
  const current = queue.findIndex(item => item.id === release.id);
  const artists = Array.isArray(release.primary_artists) ? release.primary_artists.join(', ') : release.primary_artists;
  return (
    <header className="trb-approval-header">
      <div className="trb-approval-toolbar">
        <button type="button" className="trb-release-secondary" onClick={returnToQueue}><ArrowLeft size={15} /> Review inbox</button>
        <div className="trb-release-nav-actions">
          <button type="button" className="trb-release-secondary" aria-label="Previous submission" disabled={current <= 0} onClick={() => selectReview(queue[current - 1].id)}><ChevronLeft size={17} /></button>
          <span className="trb-release-muted">{current + 1} of {queue.length} submissions</span>
          <button type="button" className="trb-release-secondary" aria-label="Next submission" disabled={current < 0 || current >= queue.length - 1} onClick={() => selectReview(queue[current + 1].id)}><ChevronRight size={17} /></button>
        </div>
      </div>
      <div className="trb-approval-release">
        <ReleaseArtwork release={release} />
        <div>
          <p className="trb-approval-label">Release review</p>
          <h2>{release.title || 'Untitled release'}</h2>
          <p>{[artists || 'Unknown artist', release.label_name, release.release_date].filter(Boolean).join(' · ')}</p>
        </div>
        <div className="trb-approval-release-status">
          <span className="trb-release-status neutral">{status}</span>
          <span>{age}</span>
        </div>
      </div>
    </header>
  );
}

export function ApprovalDecisionPanel({ completed, total, coverBlocked, overrideRequired, children }) {
  const remaining = total - completed;
  return (
    <aside className="trb-approval-sidebar" aria-label="Review navigation and decisions">
      <div className="trb-approval-decision">
        <h3>Review decision</h3>
        <ReviewProgress completed={completed} total={total} />
        {coverBlocked && <p className="trb-approval-blocker">Cover license payment is required before approval.</p>}
        {remaining > 0 && <p className="trb-release-muted">{remaining} required {remaining === 1 ? 'check remains' : 'checks remain'}.</p>}
        {overrideRequired && <p className="trb-approval-blocker">Approving will require confirmation of a moderation or verification override.</p>}
        {!remaining && !coverBlocked && !overrideRequired && <p className="trb-approval-ready"><CircleCheck size={16} /> Ready for a decision</p>}
        <div className="trb-approval-actions">{children}</div>
      </div>
      <nav className="trb-approval-jump" aria-label="Review sections">
        <h3>In this review</h3>
        {sections.map(([key, label, Icon]) => (
          <button type="button" key={key} onClick={() => {
            const target = document.getElementById(reviewSectionIds[key]);
            target?.focus({ preventScroll: true });
            target?.scrollIntoView({ block: 'start' });
          }}><Icon size={16} /><span>{label}</span><ChevronRight size={14} /></button>
        ))}
      </nav>
    </aside>
  );
}
