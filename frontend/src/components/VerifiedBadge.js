import { BadgeCheck } from 'lucide-react';

const BADGE_STYLES = {
  blue: {
    title: 'Verified artist or creator',
    className: 'fill-[#1d9bf0] text-white',
  },
  gold: {
    title: 'Verified label or organization',
    className: 'fill-[#f4c430] text-black',
  },
  gray: {
    title: 'Official Record Base team account',
    className: 'fill-[#aab4be] text-black',
  },
};

export default function VerifiedBadge({ type = 'blue', className = '', size = 'md', showLabel = false }) {
  const badge = BADGE_STYLES[type] || BADGE_STYLES.blue;
  const iconSize = size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-6 w-6' : 'h-5 w-5';

  return (
    <span
      title={badge.title}
      role="img"
      aria-label={badge.title}
      className={`inline-flex shrink-0 items-center gap-1 align-middle ${showLabel ? 'rounded-full border border-white/10 bg-white/5 px-2 py-1 text-xs text-gray-200' : ''} ${className}`}
    >
      <BadgeCheck aria-hidden="true" className={`${iconSize} ${badge.className}`} />
      {showLabel ? badge.title : null}
    </span>
  );
}

export { BADGE_STYLES };
