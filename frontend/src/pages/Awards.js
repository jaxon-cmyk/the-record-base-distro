import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, CheckCircle2, Download, ExternalLink, Loader2, ShieldCheck, Sparkles, Trophy } from 'lucide-react';
import { Layout } from '../components/Layout';
import { awardsAPI } from '../lib/api';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';

function formatNumber(value) {
  return Number(value || 0).toLocaleString();
}

function statusLabel(award) {
  const status = (award?.status || 'eligible').replace(/_/g, ' ');
  if ((award?.email_status || '').toLowerCase() === 'sent') return 'Sent';
  return status.charAt(0).toUpperCase() + status.slice(1);
}

const awardHonorRank = {
  custom_award: 10,
  diamond_certified: 20,
  platinum_certified: 30,
  gold_certified: 40,
  artist_of_the_month: 50,
  rising_artist: 60,
  independent_artist: 70,
  certified_album: 80,
  certified_single: 90,
  silver_certified: 100,
  bronze_certified: 110,
  first_release_award: 120,
};

function getAwardHonorRank(award) {
  const key = (award?.award_key || '').toLowerCase();
  if (awardHonorRank[key]) return awardHonorRank[key];
  const label = (award?.award_label || '').toLowerCase();
  if (label.includes('diamond')) return awardHonorRank.diamond_certified;
  if (label.includes('platinum')) return awardHonorRank.platinum_certified;
  if (label.includes('gold')) return awardHonorRank.gold_certified;
  if (label.includes('artist of the month')) return awardHonorRank.artist_of_the_month;
  if (label.includes('rising')) return awardHonorRank.rising_artist;
  if (label.includes('independent')) return awardHonorRank.independent_artist;
  if (label.includes('certified album')) return awardHonorRank.certified_album;
  if (label.includes('certified single')) return awardHonorRank.certified_single;
  if (label.includes('silver')) return awardHonorRank.silver_certified;
  if (label.includes('bronze')) return awardHonorRank.bronze_certified;
  if (label.includes('first release')) return awardHonorRank.first_release_award;
  return 75;
}

export default function Awards() {
  const [data, setData] = useState({ items: [], progress: [], stats: {}, scope: {}, notifications: [], leaderboard: [], disclaimer: '' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [visibilitySavingId, setVisibilitySavingId] = useState('');

  useEffect(() => {
    let active = true;
    async function loadAwards() {
      setLoading(true);
      setError('');
      try {
        const { data: payload } = await awardsAPI.getMine();
        if (active) setData(payload);
      } catch (err) {
        if (active) setError(err.response?.data?.detail || 'Could not load your awards.');
      } finally {
        if (active) setLoading(false);
      }
    }
    loadAwards();
    return () => {
      active = false;
    };
  }, []);

  const earnedAwards = useMemo(
    () => [...(data.items || [])].sort((left, right) => {
      const rankDifference = getAwardHonorRank(left) - getAwardHonorRank(right);
      if (rankDifference !== 0) return rankDifference;
      return new Date(right.email_sent_at || right.created_at || 0) - new Date(left.email_sent_at || left.created_at || 0);
    }),
    [data.items]
  );
  const nextAwards = useMemo(
    () => (data.progress || []).filter((item) => !item.earned).sort((left, right) => Number(right.progress_percent || 0) - Number(left.progress_percent || 0)),
    [data.progress]
  );

  const toggleVisibility = async (award) => {
    if (!award?.id) return;
    const nextPublic = award.public_visible === false;
    setVisibilitySavingId(award.id);
    setError('');
    try {
      const { data: updated } = await awardsAPI.updateVisibility(award.id, nextPublic);
      setData((current) => ({
        ...current,
        items: (current.items || []).map((item) => item.id === award.id ? { ...item, ...updated } : item),
      }));
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not update award visibility.');
    } finally {
      setVisibilitySavingId('');
    }
  };

  return (
    <Layout>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <Badge className="mb-4 border-amber-400/30 bg-amber-400/10 text-amber-200">
              <Trophy className="mr-1 h-3.5 w-3.5" />
              {data.scope?.type === 'label_team' ? 'Label Award Badge Center' : 'TRB Award Badge Center'}
            </Badge>
            <h1 className="font-unbounded text-3xl font-bold text-white">Awards & Badges</h1>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-gray-400">
              {data.scope?.type === 'label_team'
                ? `View combined awards and badge progress across ${data.scope?.label_name || 'your label'} artists, managers, and owner account.`
                : 'View earned TRB awards, open public display pages, download official award files from emailed links, and track what is closest to unlocking next.'}
            </p>
            {data.scope?.type === 'label_team' && (
              <p className="mt-2 text-xs uppercase tracking-[0.18em] text-[#9cc7ff]">
                Combined label view / {data.scope?.visible_user_count || 1} accounts included
              </p>
            )}
            {data.disclaimer && <p className="mt-3 max-w-3xl text-xs leading-6 text-gray-500">{data.disclaimer}</p>}
          </div>
          <Button asChild variant="outline" className="w-fit border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
            <Link to="/awards/wall">
              <ExternalLink className="mr-2 h-4 w-4" />
              Public Award Wall
            </Link>
          </Button>
        </div>

        {error && (
          <div className="mb-6 rounded-lg border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex min-h-[360px] items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-gray-300">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" />
            Loading awards...
          </div>
        ) : (
          <>
            <div className="mb-8 grid gap-4 sm:grid-cols-3">
              {[
                ['Earned', data.stats?.earned_count || 0, Award],
                ['Award emails sent', data.stats?.sent_count || 0, CheckCircle2],
                ['Catalog releases', data.stats?.release_count || 0, Sparkles],
              ].map(([label, value, Icon]) => (
                <div key={label} className="rounded-lg border border-white/10 bg-white/[0.03] p-5">
                  <div className="flex items-center justify-between">
                    <p className="text-sm text-gray-400">{label}</p>
                    <Icon className="h-5 w-5 text-white/45" />
                  </div>
                  <p className="mt-2 text-3xl font-semibold text-white">{formatNumber(value)}</p>
                </div>
              ))}
            </div>

            {(data.notifications || []).length > 0 && (
              <section className="mb-10 rounded-lg border border-[#66a8ff]/20 bg-[#0070f3]/10 p-5">
                <div className="mb-3 flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[#9cc7ff]" />
                  <h2 className="font-unbounded text-lg font-semibold text-white">Award Notifications</h2>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  {(data.notifications || []).map((item) => (
                    <div key={item.key} className="rounded-lg border border-white/10 bg-black/20 p-4">
                      <p className="font-semibold text-white">Close to {item.label}</p>
                      <p className="mt-1 text-sm text-gray-300">
                        {item.release_title || 'A release'} is {Math.round(Number(item.progress_percent || 0))}% there.
                      </p>
                      {item.remaining_spotify_streams > 0 && (
                        <p className="mt-2 text-xs text-[#9cc7ff]">{formatNumber(item.remaining_spotify_streams)} Spotify streams remaining</p>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {data.scope?.type === 'label_team' && (data.leaderboard || []).length > 0 && (
              <section className="mb-10">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <h2 className="font-unbounded text-xl font-semibold text-white">Label Leaderboard</h2>
                  <Badge className="border-[#66a8ff]/25 bg-[#0070f3]/10 text-[#9cc7ff]">Top roster awards</Badge>
                </div>
                <div className="overflow-hidden rounded-lg border border-white/10 bg-white/[0.03]">
                  {(data.leaderboard || []).map((artist, index) => (
                    <div key={`${artist.artist_name}-${index}`} className="grid gap-3 border-b border-white/10 p-4 last:border-b-0 sm:grid-cols-[48px_1fr_auto] sm:items-center">
                      <div className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-black/30 text-sm font-semibold text-white">
                        {index + 1}
                      </div>
                      <div>
                        <p className="font-semibold text-white">{artist.artist_name}</p>
                        <p className="mt-1 text-sm text-gray-400">Highest honor: {artist.highest_award_label || 'Awarded artist'}</p>
                      </div>
                      <div className="flex flex-wrap gap-2 sm:justify-end">
                        <Badge className="border-white/10 bg-white/[0.04] text-white/70">{artist.award_count} awards</Badge>
                        <Badge className="border-emerald-400/30 bg-emerald-400/10 text-emerald-200">{artist.sent_count} sent</Badge>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section className="mb-10">
              <div className="mb-4 flex items-center justify-between gap-3">
                <h2 className="font-unbounded text-xl font-semibold text-white">Earned Awards</h2>
                <Badge className="border-white/10 bg-white/[0.04] text-white/60">{earnedAwards.length} total</Badge>
              </div>

              {earnedAwards.length === 0 ? (
                <div className="rounded-lg border border-white/10 bg-white/[0.03] p-8 text-sm text-gray-400">
                  No awards yet. Your first release award appears here after an eligible release is sent to distribution.
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {earnedAwards.map((award) => (
                    <article key={award.id} className="overflow-hidden rounded-lg border border-white/10 bg-white/[0.03]">
                      <div className="flex h-72 items-center justify-center bg-black/30 p-4">
                        {award.award_image_url ? (
                          <img src={award.award_image_url} alt={award.award_label} className="max-h-full w-auto object-contain" />
                        ) : (
                          <Award className="h-10 w-10 text-white/25" />
                        )}
                      </div>
                      <div className="p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="font-semibold text-white">{award.award_label}</p>
                            <p className="mt-1 text-sm text-gray-400">{award.release_title || award.artist_name || 'TRB Award'}</p>
                          </div>
                          <Badge className="border-emerald-400/30 bg-emerald-400/10 text-emerald-200">{statusLabel(award)}</Badge>
                        </div>
                        <div className="mt-4 flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => toggleVisibility(award)}
                            disabled={visibilitySavingId === award.id}
                            className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]"
                          >
                            {visibilitySavingId === award.id ? 'Saving...' : award.public_visible === false ? 'Make Public' : 'Make Private'}
                          </Button>
                          {award.award_display_url && (
                            <Button asChild size="sm" className="bg-white text-black hover:bg-white/90">
                              <a href={award.award_display_url} target="_blank" rel="noreferrer">
                                <ExternalLink className="mr-2 h-4 w-4" />
                                Display
                              </a>
                            </Button>
                          )}
                          {award.award_download_url && (
                            <Button asChild size="sm" variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
                              <a href={award.award_download_url} target="_blank" rel="noreferrer">
                                <Download className="mr-2 h-4 w-4" />
                                Download
                              </a>
                            </Button>
                          )}
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section>
              <h2 className="mb-4 font-unbounded text-xl font-semibold text-white">Next Badges</h2>
              <div className="grid gap-3">
                {nextAwards.map((item) => (
                  <div key={item.key} className="rounded-lg border border-white/10 bg-white/[0.03] p-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="font-semibold text-white">{item.label}</p>
                        <p className="mt-1 text-sm text-gray-400">{item.requirement}</p>
                        {item.release_title && <p className="mt-1 text-xs text-gray-500">Closest release: {item.release_title}</p>}
                      </div>
                      <Badge className="w-fit border-[#66a8ff]/25 bg-[#0070f3]/10 text-[#9cc7ff]">
                        {Math.round(Number(item.progress_percent || 0))}%
                      </Badge>
                    </div>
                    <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/10">
                      <div className="h-full rounded-full bg-[#0070f3]" style={{ width: `${Math.min(100, Number(item.progress_percent || 0))}%` }} />
                    </div>
                    {item.minimum_spotify_streams ? (
                      <p className="mt-2 text-xs text-gray-500">
                        {formatNumber(item.current_spotify_streams)} / {formatNumber(item.minimum_spotify_streams)} Spotify streams
                      </p>
                    ) : (
                      <p className="mt-2 text-xs text-gray-500">
                        {item.ready ? 'Eligible and waiting for award email processing.' : 'Send your first release to distribution to unlock this.'}
                      </p>
                    )}
                  </div>
                ))}
              </div>
              <p className="mt-5 text-xs leading-6 text-gray-500">
                Custom one-time awards are created by the TRB team and appear here after they are issued.
              </p>
            </section>

            <div className="mt-8 rounded-lg border border-white/10 bg-white/[0.03] p-4 text-sm text-gray-400">
              Want a public artist page with awards displayed beside your releases? Set up your artist site from the portal.
              <Button asChild variant="link" className="ml-1 h-auto p-0 text-[#9cc7ff]">
                <Link to="/artist-site">
                  Open artist site
                  <ShieldCheck className="ml-1 h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>
          </>
        )}
      </div>
    </Layout>
  );
}
