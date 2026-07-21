const RELEASE_TIMELINE_STAGES = [
  {
    key: 'draft',
    label: 'Draft',
    description: 'Release details are being prepared.',
    timestampField: 'created_at',
  },
  {
    key: 'submitted',
    label: 'Submitted',
    description: 'The release was submitted for review.',
    timestampField: 'submitted_at',
  },
  {
    key: 'in_review',
    label: 'In Review',
    description: 'The Record Base team is checking metadata, rights, and assets.',
    timestampField: 'submitted_at',
  },
  {
    key: 'needs_fixes',
    label: 'Needs Fixes',
    description: 'Changes are needed before this release can move forward.',
    timestampField: 'rejected_at',
    attention: true,
  },
  {
    key: 'approved',
    label: 'Approved',
    description: 'The release is approved and ready for distribution export.',
    timestampField: 'approved_at',
  },
  {
    key: 'delivered',
    label: 'Delivered',
    description: 'The release was sent to distribution.',
    timestampField: 'exported_at',
  },
  {
    key: 'live',
    label: 'Live',
    description: 'The release date has arrived.',
    timestampField: 'release_date',
  },
];

const STAGE_INDEX = RELEASE_TIMELINE_STAGES.reduce((acc, stage, index) => {
  acc[stage.key] = index;
  return acc;
}, {});

const NEEDS_FIXES_RELEASE_STATUSES = new Set([
  'rejected',
  'store_rejected',
  'needs_fixes',
  'changes_requested',
]);

export function normalizeReleaseWorkflowStatus(value) {
  return String(value || 'draft').trim().toLowerCase().replace(/[\s-]+/g, '_');
}

export function isReleaseInNeedsFixes(release = {}) {
  return NEEDS_FIXES_RELEASE_STATUSES.has(normalizeReleaseWorkflowStatus(release?.status));
}

function getDateOnly(value) {
  if (!value) return null;
  const text = String(value).trim();
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  return `${match[1]}-${match[2]}-${match[3]}`;
}

function isReleaseDayReached(releaseDate) {
  const releaseDay = getDateOnly(releaseDate);
  if (!releaseDay) return false;
  const now = new Date();
  const today = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');
  return releaseDay <= today;
}

export function getReleaseTimelineStageKey(release = {}) {
  const status = normalizeReleaseWorkflowStatus(release?.status);
  const delivered = status === 'pending_distribution' || status === 'distributed' || release?.is_exported;
  if (delivered && isReleaseDayReached(release?.release_date)) return 'live';
  if (delivered) return 'delivered';
  if (status === 'approved') return 'approved';
  if (isReleaseInNeedsFixes(release)) return 'needs_fixes';
  if (status === 'pending' || status === 'owner_review' || release?.edit_pending_review) return 'in_review';
  if (release?.submitted_at) return 'submitted';
  return 'draft';
}

export function buildReleaseTimeline(release = {}) {
  const currentKey = getReleaseTimelineStageKey(release);
  const currentIndex = STAGE_INDEX[currentKey] ?? 0;
  const needsFixesIndex = STAGE_INDEX.needs_fixes;

  return RELEASE_TIMELINE_STAGES.map((stage, index) => {
    const isNeedsFixes = stage.key === 'needs_fixes';
    const skipped = isNeedsFixes && currentKey !== 'needs_fixes';
    const completed = !skipped && index < currentIndex;
    const active = stage.key === currentKey;
    const timestamp = release?.[stage.timestampField] || (
      stage.key === 'needs_fixes' ? release?.store_rejected_at : null
    );

    return {
      ...stage,
      active,
      completed,
      skipped,
      timestamp,
      state: active ? 'active' : completed ? 'complete' : skipped && currentIndex > needsFixesIndex ? 'skipped' : 'upcoming',
    };
  });
}

export function getReleaseTimelineSummary(release = {}) {
  const currentKey = getReleaseTimelineStageKey(release);
  const currentStage = RELEASE_TIMELINE_STAGES.find((stage) => stage.key === currentKey) || RELEASE_TIMELINE_STAGES[0];
  const needsFixesReason = release?.store_rejection_reason || release?.rejection_reason || '';
  if (currentKey === 'needs_fixes') {
    return {
      label: currentStage.label,
      description: needsFixesReason || currentStage.description,
      tone: 'attention',
    };
  }
  if (currentKey === 'live') {
    return {
      label: currentStage.label,
      description: 'Release day has arrived for this delivered release.',
      tone: 'success',
    };
  }
  return {
    label: currentStage.label,
    description: currentStage.description,
    tone: currentKey === 'delivered' || currentKey === 'approved' ? 'success' : 'neutral',
  };
}
