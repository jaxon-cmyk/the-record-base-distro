import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, RefreshCw, Star, Trophy } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { adminAPI } from '../../lib/api';
import { buildPublicSiteUrl } from '../../lib/backendUrl';

function currentWeekKey() {
  const weekStart = new Date();
  const day = weekStart.getDay();
  weekStart.setDate(weekStart.getDate() - ((day + 6) % 7));
  weekStart.setHours(0, 0, 0, 0);
  return weekStart.toISOString().slice(0, 10);
}

function isActiveAward(award) {
  return !['draft', 'archived'].includes((award.status || '').toLowerCase());
}

export default function AdminAwardWall() {
  const [data, setData] = useState({ items: [] });
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const awardWallUrl = buildPublicSiteUrl('/awards/wall');
  const weekStart = currentWeekKey();

  const loadAwards = async () => {
    setLoading(true);
    setError('');
    try {
      const { data: payload } = await adminAPI.getArtistAwards();
      setData(payload);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not load award wall dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAwards();
  }, []);

  const updatePlacement = async (award, payload, successMessage) => {
    if (!award?.id) return;
    setSavingId(award.id);
    setMessage('');
    setError('');
    try {
      const { data: updated } = await adminAPI.updateArtistAward(award.id, payload);
      setData((current) => ({
        ...current,
        items: (current.items || []).map((item) => item.id === award.id ? { ...item, ...updated } : item),
      }));
      setMessage(successMessage);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not update award placement.');
    } finally {
      setSavingId('');
    }
  };

  const awards = useMemo(() => (data.items || []).filter(isActiveAward), [data.items]);
  const weeklyWallAwards = useMemo(
    () => awards.filter((award) => award.award_wall_featured === true && String(award.award_wall_week || '').slice(0, 10) === weekStart).slice(0, 10),
    [awards, weekStart]
  );
  const frontPageAwards = useMemo(
    () => awards.filter((award) => award.front_page_featured === true).slice(0, 3),
    [awards]
  );

  return (
    <Layout>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Badge className="border-amber-400/30 bg-amber-400/10 text-amber-200">Award placement</Badge>
          <h1 className="mt-4 font-unbounded text-3xl font-bold text-white">Award Wall Dashboard</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-white/60">
            Nothing appears on the weekly wall or homepage until staff chooses it here.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button asChild variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
            <a href={awardWallUrl} target="_blank" rel="noreferrer">
              <ExternalLink className="mr-2 h-4 w-4" />
              View public wall
            </a>
          </Button>
          <Button onClick={loadAwards} variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
            <RefreshCw className="mr-2 h-4 w-4" />
            Refresh
          </Button>
        </div>
      </div>

      {(message || error) && (
        <div className={`mt-5 rounded-lg border px-4 py-3 text-sm ${error ? 'border-red-400/30 bg-red-500/10 text-red-200' : 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200'}`}>
          {error || message}
        </div>
      )}

      <div className="mt-6 grid gap-4 md:grid-cols-3">
        {[
          ['Wall this week', weeklyWallAwards.length, Trophy],
          ['Front page', frontPageAwards.length, Star],
          ['Available awards', awards.length, Trophy],
        ].map(([label, value, Icon]) => (
          <Card key={label} className="border-white/10 bg-white/[0.03]">
            <CardContent className="flex items-center justify-between p-5">
              <div>
                <p className="text-sm text-white/50">{label}</p>
                <p className="mt-1 text-2xl font-semibold text-white">{value}</p>
              </div>
              <Icon className="h-5 w-5 text-white/50" />
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="mt-6 border-white/10 bg-white/[0.03]">
        <CardHeader>
          <CardTitle className="text-white">Placement Queue</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          {loading && <p className="text-sm text-white/50">Loading awards...</p>}
          {!loading && awards.length === 0 && <p className="text-sm text-white/50">No active awards are available.</p>}
          {awards.map((award) => {
            const onWall = award.award_wall_featured === true && String(award.award_wall_week || '').slice(0, 10) === weekStart;
            const onFrontPage = award.front_page_featured === true;
            return (
              <div key={award.id} className="grid gap-4 rounded-lg border border-white/10 bg-black/20 p-4 lg:grid-cols-[1fr_auto] lg:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium text-white">{award.award_label}</p>
                    {onWall && <Badge className="border-amber-400/30 bg-amber-400/10 text-amber-200">Wall this week</Badge>}
                    {onFrontPage && <Badge className="border-[#66a8ff]/30 bg-[#0070f3]/10 text-[#9cc7ff]">Front page</Badge>}
                    {award.public_visible === false && <Badge className="border-zinc-500/30 bg-zinc-500/10 text-zinc-300">Private</Badge>}
                  </div>
                  <p className="mt-1 text-sm text-white/55">{award.artist_name || 'Artist'} - {award.release_title || 'No release'}</p>
                  <p className="mt-1 text-xs text-white/35">{award.recipient_email || 'No email'} · {award.status || 'eligible'}</p>
                </div>
                <div className="flex flex-wrap gap-2 lg:justify-end">
                  <Button
                    onClick={() => updatePlacement(award, { award_wall_featured: !onWall }, onWall ? 'Removed from this week\'s wall.' : 'Added to this week\'s wall.')}
                    disabled={savingId === award.id}
                    variant="outline"
                    className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]"
                  >
                    <Trophy className="mr-2 h-4 w-4" />
                    {onWall ? 'Remove from Wall' : 'Put on Wall This Week'}
                  </Button>
                  <Button
                    onClick={() => updatePlacement(award, { front_page_featured: !onFrontPage }, onFrontPage ? 'Removed from front page.' : 'Featured on the front page.')}
                    disabled={savingId === award.id}
                    className={onFrontPage ? 'bg-amber-400 text-black hover:bg-amber-300' : 'bg-white text-black hover:bg-white/90'}
                  >
                    <Star className="mr-2 h-4 w-4" />
                    {onFrontPage ? 'Remove Front Page' : 'Feature on Front Page'}
                  </Button>
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>
    </Layout>
  );
}
