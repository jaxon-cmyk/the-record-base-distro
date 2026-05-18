import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Award, EyeOff, ShieldCheck } from 'lucide-react';
import { publicAPI } from '../lib/api';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';

const awardDisclaimer = 'TRB Awards are independent certifications issued by The Record Base. TRB Awards are not affiliated with RIAA, Spotify, Apple Music, YouTube, Billboard, or any other third-party platform.';

function formatNumber(value) {
  const number = Number(value || 0);
  return number > 0 ? number.toLocaleString() : 'TRB verified';
}

export default function AwardDisplay() {
  const { awardId } = useParams();
  const [award, setAward] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [shielded, setShielded] = useState(false);

  useEffect(() => {
    let mounted = true;
    async function loadAward() {
      setLoading(true);
      setError('');
      try {
        const { data } = await publicAPI.getArtistAward(awardId);
        if (mounted) setAward(data);
      } catch (err) {
        if (mounted) setError(err.response?.data?.detail || 'Award not found.');
      } finally {
        if (mounted) setLoading(false);
      }
    }
    loadAward();
    return () => {
      mounted = false;
    };
  }, [awardId]);

  useEffect(() => {
    const showShield = () => setShielded(true);
    const hideShield = () => {
      if (!document.hidden) setShielded(false);
    };
    const handleVisibility = () => setShielded(document.hidden);
    const handleKeyDown = (event) => {
      const key = event.key?.toLowerCase();
      if ((event.metaKey || event.ctrlKey) && ['p', 's'].includes(key)) {
        event.preventDefault();
        showShield();
        window.setTimeout(hideShield, 1400);
      }
    };

    window.addEventListener('blur', showShield);
    window.addEventListener('focus', hideShield);
    window.addEventListener('beforeprint', showShield);
    window.addEventListener('afterprint', hideShield);
    document.addEventListener('visibilitychange', handleVisibility);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('blur', showShield);
      window.removeEventListener('focus', hideShield);
      window.removeEventListener('beforeprint', showShield);
      window.removeEventListener('afterprint', hideShield);
      document.removeEventListener('visibilitychange', handleVisibility);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const watermark = award ? `${award.artist_name || 'Artist'} • ${award.award_label || 'TRB Award'} • ${award.id}` : 'The Record Base';

  return (
    <main className="min-h-screen bg-[#050505] text-white">
      <style>{`
        @media print {
          .award-protected-stage { display: none !important; }
          .award-print-shield { display: flex !important; }
        }
      `}</style>
      <div className="award-print-shield fixed inset-0 z-[100] hidden items-center justify-center bg-black text-center text-white">
        <div>
          <EyeOff className="mx-auto h-10 w-10 text-white/70" />
          <p className="mt-4 text-lg font-semibold">Protected award display</p>
        </div>
      </div>

      <section className="mx-auto flex min-h-screen w-full max-w-7xl flex-col px-5 py-6 sm:px-8 lg:px-10">
        <nav className="flex items-center justify-between border-b border-white/10 pb-4">
          <Link to="/" className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.18em] text-white/75">
            <Award className="h-4 w-4" />
            The Record Base Awards
          </Link>
          <Button asChild variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
            <Link to="/signup">Join TRB</Link>
          </Button>
        </nav>

        {loading ? (
          <div className="flex flex-1 items-center justify-center text-white/60">Loading award...</div>
        ) : error ? (
          <div className="flex flex-1 items-center justify-center text-center">
            <div>
              <p className="text-xl font-semibold">Award unavailable</p>
              <p className="mt-2 text-white/55">{error}</p>
            </div>
          </div>
        ) : (
          <div className="grid flex-1 items-center gap-8 py-8 lg:grid-cols-[0.72fr_1.28fr]">
            <aside className="space-y-5">
              <Badge className="border-emerald-400/30 bg-emerald-400/10 text-emerald-200">
                <ShieldCheck className="mr-1 h-3.5 w-3.5" />
                Verified TRB Award
              </Badge>
              <div>
                <h1 className="font-unbounded text-3xl font-bold leading-tight sm:text-4xl">{award.award_label}</h1>
                <p className="mt-4 text-lg text-white/70">{award.artist_name}</p>
                {award.release_title && <p className="mt-2 text-sm text-white/45">{award.release_title}</p>}
              </div>
              <div className="grid gap-3 border-y border-white/10 py-5 text-sm">
                <div className="flex justify-between gap-4">
                  <span className="text-white/45">Award ID</span>
                  <span className="max-w-[220px] truncate text-white/75">{award.id}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-white/45">Spotify streams</span>
                  <span className="text-white/75">{formatNumber(award.spotify_streams)}</span>
                </div>
              </div>
              <p className="text-xs leading-6 text-white/40">
                Public award displays do not include downloads. Download access is only available from the original emailed award link.
              </p>
              <p className="rounded-lg border border-white/10 bg-white/[0.03] p-3 text-xs leading-6 text-white/45">
                {awardDisclaimer}
              </p>
            </aside>

            <div className="award-protected-stage relative overflow-hidden rounded-lg border border-white/10 bg-[radial-gradient(circle_at_top,rgba(255,255,255,0.12),transparent_35%),#080808] p-4 shadow-2xl shadow-black/50 sm:p-6">
              {shielded && (
                <div className="absolute inset-0 z-30 flex items-center justify-center bg-black text-center">
                  <div>
                    <EyeOff className="mx-auto h-10 w-10 text-white/70" />
                    <p className="mt-4 text-lg font-semibold">Protected award display</p>
                  </div>
                </div>
              )}
              <div className="pointer-events-none absolute inset-0 z-20 grid rotate-[-18deg] select-none grid-cols-2 gap-8 opacity-[0.08] sm:grid-cols-3">
                {Array.from({ length: 18 }).map((_, index) => (
                  <span key={index} className="whitespace-nowrap text-xs font-semibold uppercase tracking-[0.24em] text-white">
                    {watermark}
                  </span>
                ))}
              </div>
              <div className="relative mx-auto flex max-h-[82vh] items-center justify-center rounded bg-black/30">
                <img
                  src={award.award_image_url}
                  alt={`${award.award_label} for ${award.artist_name}`}
                  draggable="false"
                  onContextMenu={(event) => {
                    event.preventDefault();
                    setShielded(true);
                    window.setTimeout(() => setShielded(false), 1200);
                  }}
                  className="max-h-[82vh] w-auto max-w-full select-none object-contain"
                />
              </div>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
