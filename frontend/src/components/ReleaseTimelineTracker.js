import { AlertTriangle, CheckCircle2, Circle, Clock } from 'lucide-react';
import { Link } from 'react-router-dom';
import { buildReleaseTimeline, getReleaseTimelineSummary } from '../lib/releaseTimeline';
import { Button } from './ui/button';

function formatTimelineDate(value) {
  if (!value) return '';
  const dateOnly = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (dateOnly) {
    const localDate = new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]));
    return localDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 10);
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function getStepStyles(step) {
  if (step.active && step.key === 'needs_fixes') {
    return {
      dot: 'border-amber-400 bg-amber-500/20 text-amber-200',
      text: 'text-amber-100',
      rail: 'bg-amber-400/50',
    };
  }
  if (step.active || step.completed) {
    return {
      dot: 'border-emerald-400 bg-emerald-500/20 text-emerald-200',
      text: 'text-white',
      rail: 'bg-emerald-400/50',
    };
  }
  if (step.skipped) {
    return {
      dot: 'border-white/10 bg-white/[0.03] text-gray-600',
      text: 'text-gray-500',
      rail: 'bg-white/10',
    };
  }
  return {
    dot: 'border-white/15 bg-white/[0.03] text-gray-500',
    text: 'text-gray-400',
    rail: 'bg-white/10',
  };
}

function StepIcon({ step }) {
  if (step.key === 'needs_fixes' && step.active) return <AlertTriangle className="h-3.5 w-3.5" />;
  if (step.completed || step.active) return <CheckCircle2 className="h-3.5 w-3.5" />;
  if (step.key === 'in_review') return <Clock className="h-3.5 w-3.5" />;
  return <Circle className="h-3 w-3" />;
}

export default function ReleaseTimelineTracker({ release, compact = false, showHeader = true }) {
  const steps = buildReleaseTimeline(release);
  const summary = getReleaseTimelineSummary(release);
  const needsFixes = summary.tone === 'attention';

  return (
    <div className={compact ? 'space-y-3' : 'space-y-5'}>
      {showHeader && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff]">Release Timeline</p>
            <h2 className={compact ? 'mt-1 text-sm font-semibold text-white' : 'mt-1 font-unbounded text-lg text-white'}>
              {summary.label}
            </h2>
            <p className="mt-1 text-sm text-gray-400">{summary.description}</p>
          </div>
          {needsFixes && release?.id && (
            <Link to={`/upload?releaseId=${encodeURIComponent(release.id)}`}>
              <Button size="sm" className="bg-amber-500 text-black hover:bg-amber-400">
                Fix Release
              </Button>
            </Link>
          )}
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-7">
        {steps.map((step, index) => {
          const styles = getStepStyles(step);
          return (
            <div key={step.key} className="relative min-w-0">
              {index < steps.length - 1 && (
                <div className={`hidden md:block absolute left-[calc(50%+16px)] right-[calc(-50%+16px)] top-4 h-px ${styles.rail}`} />
              )}
              <div className="relative flex gap-3 md:flex-col md:items-center md:text-center">
                <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border ${styles.dot}`}>
                  <StepIcon step={step} />
                </div>
                <div className="min-w-0">
                  <p className={`text-sm font-medium ${styles.text}`}>{step.label}</p>
                  {!compact && <p className="mt-1 text-xs leading-5 text-gray-500">{step.description}</p>}
                  {step.timestamp && (
                    <p className="mt-1 text-[11px] uppercase tracking-[0.12em] text-gray-600">
                      {formatTimelineDate(step.timestamp)}
                    </p>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
