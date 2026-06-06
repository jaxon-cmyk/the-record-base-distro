import { BadgeCheck } from 'lucide-react';

export default function VerifiedBadge({ className = '' }) {
  return (
    <span title="Verified by The Record Base" className={`inline-flex items-center align-middle ${className}`}>
      <BadgeCheck className="h-5 w-5 fill-[#1ed760] text-black" />
    </span>
  );
}
