import { Button } from './ui/button';
import { ArrowRight, Sparkles, X } from 'lucide-react';
import { formatPlanName } from '../lib/entitlements';

export default function TrialOfferBanner({ trialOffer, onDismiss, onStartTrial, isStartingTrial = false, className = '' }) {
  if (!trialOffer?.visible) return null;

  const planKey = (trialOffer.plan || 'musician').toLowerCase();
  const planLabel = formatPlanName(planKey);
  const expiresAt = trialOffer.expires_at ? new Date(trialOffer.expires_at).toLocaleDateString() : 'soon';

  return (
    <div className={`rounded-xl border border-cyan-500/25 bg-cyan-500/10 p-4 ${className}`}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-cyan-500/15 flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5 text-cyan-200" />
          </div>
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-cyan-200/80">Trial Offer</p>
            <h3 className="font-unbounded text-white text-lg mt-1">
              You have been preselected for a 7-day free {planLabel} trial.
            </h3>
            <p className="text-sm text-cyan-50/90 mt-2">
              Start it now to launch the Stripe checkout for your preselected plan.
              {onDismiss ? ' You can also dismiss this notice for today if you want to come back later.' : ''}
            </p>
            <p className="text-xs text-cyan-100/75 mt-2">
              Offer window ends on {expiresAt}.
            </p>
            {onStartTrial && (
              <Button
                type="button"
                onClick={onStartTrial}
                disabled={isStartingTrial}
                className="mt-4 bg-cyan-500 text-slate-950 hover:bg-cyan-400"
              >
                {isStartingTrial ? 'Starting...' : 'Get Free Trial'}
                {!isStartingTrial && <ArrowRight className="ml-2 w-4 h-4" />}
              </Button>
            )}
          </div>
        </div>
        {onDismiss && (
          <Button
            type="button"
            variant="ghost"
            onClick={onDismiss}
            className="h-9 w-9 rounded-full border border-cyan-500/20 bg-cyan-500/10 p-0 text-cyan-100 hover:bg-cyan-500/20"
            aria-label="Dismiss trial offer for today"
          >
            <X className="w-4 h-4" />
          </Button>
        )}
      </div>
    </div>
  );
}
