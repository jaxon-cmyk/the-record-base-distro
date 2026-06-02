import { BadgeCheck } from 'lucide-react';

export default function VerifiedBadge({ className = '' }) {
  return (
    <span title="Verified by The Record Base" className={`inline-flex items-center align-middle ${className}`}>
      <BadgeCheck className="h-4 w-4 fill-[#0070f3] text-white" />
    </span>
  );
}
