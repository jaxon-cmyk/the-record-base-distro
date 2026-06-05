import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Loader2, Music2, Radio, Sparkles } from 'lucide-react';
import { Layout } from '../components/Layout';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { adminAPI } from '../lib/api';
import VerifiedBadge from '../components/VerifiedBadge';

function StatCard({ label, value, icon: Icon, tone = 'text-white' }) {
  return (
    <div className="rounded-xl border border-white/10 bg-surface p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm text-gray-400">{label}</p>
          <p className={`mt-3 font-unbounded text-3xl ${tone}`}>{value}</p>
        </div>
        <Icon className="h-5 w-5 text-white/35" />
      </div>
    </div>
  );
}

export default function InstantClaim() {
  const [data, setData] = useState({ summary: {}, artists: [], releases: [], claims: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const { data: response } = await adminAPI.getInstantClaimDashboard();
        setData(response || { summary: {}, artists: [], releases: [], claims: [] });
      } catch (err) {
        console.error('Failed to load Instant Claim dashboard:', err);
        setError(err.response?.data?.detail || 'Could not load Instant Claim right now.');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const summary = data.summary || {};
  const listeners = Number(summary.monthly_listener_count || 0);
  const threshold = Number(summary.verification_threshold || 10);
  const progress = Math.min(100, threshold > 0 ? (listeners / threshold) * 100 : 0);

  return (
    <Layout>
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8">
          <Badge className="border-emerald-400/30 bg-emerald-400/10 text-emerald-200">Instant Claim</Badge>
          <h1 className="mt-4 font-unbounded text-3xl font-bold text-white">Claimed Artist Dashboard</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-400">
            Track claimed artist status and progress toward the Verified by The Record Base badge.
          </p>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-24 text-gray-400">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" />
            Loading Instant Claim...
          </div>
        ) : error ? (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-red-200">{error}</div>
        ) : (
          <>
            <div className="grid gap-5 md:grid-cols-3">
              <StatCard label="Status" value={summary.status || 'Not claimed'} icon={CheckCircle2} tone="text-emerald-300" />
              <StatCard label="Monthly listeners" value={listeners.toLocaleString()} icon={Radio} tone="text-blue-200" />
              <StatCard label="Needed for badge" value={Number(summary.remaining_listeners || 0).toLocaleString()} icon={Sparkles} tone="text-amber-200" />
            </div>

            <section className="mt-6 rounded-xl border border-white/10 bg-surface p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-unbounded text-xl text-white">Verified by The Record Base</h2>
                  <p className="mt-2 text-sm text-gray-400">Claim a profile, release music into the TRB Store, and reach 10 unique monthly TRB Store listeners.</p>
                </div>
                {summary.verified && <VerifiedBadge className="scale-125" />}
              </div>
              <div className="mt-5 h-3 overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full bg-emerald-500" style={{ width: `${progress}%` }} />
              </div>
            </section>

            <section className="mt-6 grid gap-5 lg:grid-cols-2">
              {(data.artists || []).map((artist) => (
                <div key={artist.id} className="rounded-xl border border-white/10 bg-surface p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-unbounded text-lg text-white">{artist.name}</h3>
                        {artist.verified && <VerifiedBadge />}
                      </div>
                      <p className="mt-2 text-sm text-gray-400">{artist.claimed_artist ? 'Claimed Artist' : 'Unclaimed'}</p>
                    </div>
                    <Badge className="border-white/10 bg-white/5 text-white/70">{Number(artist.monthly_listener_count || 0).toLocaleString()} listeners</Badge>
                  </div>
                  {artist.public_slug && (
                    <Link to={`/artist/${artist.public_slug}`}>
                      <Button variant="outline" className="mt-5 border-white/10 text-white hover:bg-white/5">View Profile</Button>
                    </Link>
                  )}
                </div>
              ))}
              {(!data.artists || data.artists.length === 0) && (
                <div className="rounded-xl border border-dashed border-white/10 bg-surface p-8 text-center text-gray-400 lg:col-span-2">
                  <Music2 className="mx-auto mb-3 h-8 w-8 text-white/25" />
                  No claimed artist profiles yet.
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </Layout>
  );
}
