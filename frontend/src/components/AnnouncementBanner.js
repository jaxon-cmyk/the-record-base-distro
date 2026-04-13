import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { publicAPI } from '../lib/api';
import { Button } from './ui/button';

const toneStyles = {
  info: {
    container: 'border-[#0070f3]/25 bg-[#0070f3]/10 text-[#d8ecff]',
    icon: Info,
  },
  success: {
    container: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-100',
    icon: CheckCircle2,
  },
  warning: {
    container: 'border-amber-500/25 bg-amber-500/10 text-amber-100',
    icon: AlertCircle,
  },
  critical: {
    container: 'border-red-500/25 bg-red-500/10 text-red-100',
    icon: AlertCircle,
  },
};

export function AnnouncementBanner() {
  const [banner, setBanner] = useState(null);
  const [loading, setLoading] = useState(true);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const loadBanner = async () => {
      try {
        const { data } = await publicAPI.getSiteAnnouncement();
        setBanner(data);
      } catch (err) {
        console.error('Failed to load announcement banner:', err);
      } finally {
        setLoading(false);
      }
    };

    loadBanner();
  }, []);

  const storageKey = useMemo(() => {
    if (!banner?.updated_at && !banner?.id) return '';
    return `announcement-dismissed:${banner.id || banner.updated_at}`;
  }, [banner]);

  useEffect(() => {
    if (!storageKey) return;
    setDismissed(window.localStorage.getItem(storageKey) === '1');
  }, [storageKey]);

  const handleDismiss = () => {
    if (!storageKey) return;
    window.localStorage.setItem(storageKey, '1');
    setDismissed(true);
  };

  if (loading || !banner?.enabled || dismissed || !banner?.title || !banner?.message) {
    return null;
  }

  const tone = toneStyles[banner.tone] || toneStyles.info;
  const Icon = tone.icon;
  const isExternalCta = typeof banner.cta_url === 'string' && /^https?:\/\//i.test(banner.cta_url);

  return (
    <div className={`border-b ${tone.container}`}>
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10">
          <Icon className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-white">{banner.title}</p>
          <p className="text-sm text-white/80">{banner.message}</p>
        </div>
        <div className="flex items-center gap-2">
          {banner.cta_label && banner.cta_url && (
            isExternalCta ? (
              <a href={banner.cta_url} className="inline-flex">
                <Button size="sm" className="bg-white text-[#0a0a0a] hover:bg-white/90">
                  {banner.cta_label}
                </Button>
              </a>
            ) : (
              <Link to={banner.cta_url}>
                <Button size="sm" className="bg-white text-[#0a0a0a] hover:bg-white/90">
                  {banner.cta_label}
                </Button>
              </Link>
            )
          )}
          {banner.dismissible && (
            <button
              type="button"
              onClick={handleDismiss}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-white/70 hover:bg-white/10 hover:text-white"
              aria-label="Dismiss announcement"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
