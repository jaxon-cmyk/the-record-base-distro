import { ShieldCheck } from 'lucide-react';

const OFFICIAL_BADGE_STYLE = {
  title: 'Official Record Base account',
  className: 'fill-[#aebdce] text-[#07101f] drop-shadow-[0_2px_5px_rgba(174,189,206,0.24)]',
  labelClassName: 'border-slate-300/25 bg-slate-300/10 text-slate-100',
};

const BADGE_STYLES = {
  blue: {
    title: 'Record Base Verified artist or creator',
    className: 'fill-[#0070f3] text-white drop-shadow-[0_2px_5px_rgba(0,112,243,0.35)]',
    labelClassName: 'border-[#0070f3]/30 bg-[#0070f3]/10 text-[#b9d8ff]',
  },
  gold: {
    title: 'Record Base Verified label or organization',
    className: 'fill-[#f6c453] text-[#241700] drop-shadow-[0_2px_5px_rgba(246,196,83,0.3)]',
    labelClassName: 'border-amber-300/30 bg-amber-300/10 text-amber-100',
  },
  gray: OFFICIAL_BADGE_STYLE,
  official: OFFICIAL_BADGE_STYLE,
};

export default function VerifiedBadge({ type = 'blue', className = '', size = 'md', showLabel = false }) {
  const badge = BADGE_STYLES[type] || BADGE_STYLES.blue;
  const iconSize = size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-6 w-6' : 'h-5 w-5';

  return (
    <span
      title={badge.title}
      role="img"
      aria-label={badge.title}
      className={`inline-flex shrink-0 items-center gap-1 align-middle ${showLabel ? `rounded-lg border px-2 py-1 text-xs font-semibold ${badge.labelClassName}` : ''} ${className}`}
    >
      <ShieldCheck aria-hidden="true" className={`${iconSize} ${badge.className}`} strokeWidth={2.25} />
      {showLabel ? badge.title : null}
    </span>
  );
}

export { BADGE_STYLES };
