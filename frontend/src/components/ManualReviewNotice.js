import { Link } from 'react-router-dom';
import { LockKeyhole, Mail, ShieldAlert } from 'lucide-react';
import {
  getManualReviewReason,
  getManualReviewSupportEmail,
  getManualReviewSupportHref,
  isManualReviewActive,
} from '../lib/manualReview';

export default function ManualReviewNotice({ user, compact = false, className = '' }) {
  if (!isManualReviewActive(user)) return null;

  const supportEmail = getManualReviewSupportEmail(user);

  return (
    <div className={`rounded-xl border border-amber-400/30 bg-amber-500/10 p-4 text-amber-50 ${className}`}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-amber-400/15 text-amber-100">
            <LockKeyhole className="h-5 w-5" />
          </div>
          <div>
            <p className="font-unbounded text-base font-semibold text-white">Account Locked / Under Review</p>
            <p className="mt-2 text-sm leading-6 text-amber-50/85">
              Your account is frozen because metadata or security details do not match our records.
            </p>
            {!compact && (
              <p className="mt-2 text-sm leading-6 text-amber-50/75">
                {getManualReviewReason(user)}
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-col gap-2 sm:min-w-48">
          <Link
            to={getManualReviewSupportHref(user)}
            className="inline-flex h-10 items-center justify-center rounded-md bg-amber-400 px-4 text-sm font-semibold text-black hover:bg-amber-300"
          >
            <ShieldAlert className="mr-2 h-4 w-4" />
            Contact Support
          </Link>
          <a
            href={`mailto:${supportEmail}?subject=Manual%20review%20verification`}
            className="inline-flex h-10 items-center justify-center rounded-md border border-amber-300/30 px-4 text-sm font-medium text-amber-50 hover:bg-amber-400/10"
          >
            <Mail className="mr-2 h-4 w-4" />
            Email Review Team
          </a>
        </div>
      </div>
    </div>
  );
}
