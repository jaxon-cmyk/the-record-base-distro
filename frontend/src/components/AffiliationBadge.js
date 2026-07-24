export default function AffiliationBadge({ affiliation, size = 'md', className = '' }) {
  if (!affiliation?.id && !affiliation?.organization_user_id) return null;
  const name = affiliation.name || 'Verified organization';
  const isStaff = affiliation.relationship === 'staff';
  const tooltip = isStaff ? `TRB Staff — Affiliated with ${name}` : `Affiliated with ${name}`;
  const dimension = size === 'sm' ? 'h-4 w-4 text-[8px]' : size === 'lg' ? 'h-6 w-6 text-[10px]' : 'h-5 w-5 text-[9px]';

  return (
    <span
      role="img"
      aria-label={tooltip}
      tabIndex={0}
      className={`group relative inline-flex shrink-0 rounded-[30%] align-middle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:ring-offset-2 focus-visible:ring-offset-black ${className}`}
    >
      <span className={`flex ${dimension} items-center justify-center overflow-hidden rounded-[30%] border ${isStaff ? 'border-white/50 shadow-[0_0_8px_rgba(255,255,255,0.2)]' : 'border-white/25 shadow-sm'} bg-[#222] font-extrabold text-white`}>
        {affiliation.profile_image_url
          ? <img src={affiliation.profile_image_url} alt="" className="h-full w-full object-cover" />
          : name.slice(0, 1).toUpperCase()}
      </span>
      <span aria-hidden="true" className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 -translate-x-1/2 whitespace-nowrap rounded-md border border-white/15 bg-[#171717] px-2.5 py-1.5 text-[11px] font-semibold leading-none text-white opacity-0 shadow-xl transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
        {tooltip}
      </span>
    </span>
  );
}

export function AffiliationBadges({ affiliations = [], size = 'md', className = '' }) {
  if (!Array.isArray(affiliations) || !affiliations.length) return null;
  return affiliations.slice(0, 5).map((affiliation) => (
    <AffiliationBadge
      key={affiliation.organization_user_id || affiliation.id}
      affiliation={affiliation}
      size={size}
      className={className}
    />
  ));
}
