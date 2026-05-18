import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, ExternalLink, Loader2, Trophy } from 'lucide-react';
import { PublicSiteNav } from '../components/PublicSiteNav';
import { SiteFooter } from '../components/SiteFooter';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { publicAPI } from '../lib/api';

export default function AwardWall() {
  const [data, setData] = useState({ items: [], disclaimer: '' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function loadWall() {
      setLoading(true);
      setError('');
      try {
        const { data: payload } = await publicAPI.getArtistAwardWall();
        if (active) setData(payload);
      } catch (err) {
        if (active) setError(err.response?.data?.detail || 'Could not load the award wall.');
      } finally {
        if (active) setLoading(false);
      }
    }
    loadWall();
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="min-h-screen bg-[#050505] text-white">
      <PublicSiteNav />
      <section className="border-b border-white/10 py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <Badge className="mb-5 border-amber-400/30 bg-amber-400/10 text-amber-200">
            <Trophy className="mr-1 h-3.5 w-3.5" />
            Weekly TRB Award Wall
          </Badge>
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h1 className="font-unbounded text-4xl font-bold sm:text-5xl">Top awards this week.</h1>
              <p className="mt-4 max-w-3xl text-sm leading-6 text-gray-400">
                A rotating public wall of the highest public TRB awards issued this week, capped at 10 featured artists and releases.
              </p>
              {data.disclaimer && <p className="mt-3 max-w-3xl text-xs leading-6 text-gray-500">{data.disclaimer}</p>}
            </div>
            <Button asChild className="w-fit bg-white text-black hover:bg-white/90">
              <Link to="/signup">Join TRB</Link>
            </Button>
          </div>
        </div>
      </section>

      <section className="py-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          {loading ? (
            <div className="flex min-h-[320px] items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-gray-300">
              <Loader2 className="mr-2 h-5 w-5 animate-spin" />
              Loading award wall...
            </div>
          ) : error ? (
            <div className="rounded-lg border border-red-400/30 bg-red-500/10 p-5 text-red-200">{error}</div>
          ) : data.items.length === 0 ? (
            <div className="rounded-lg border border-white/10 bg-white/[0.03] p-8 text-sm text-gray-400">
              No public awards have been issued yet this week.
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
              {data.items.map((award, index) => (
                <article key={award.id} className="overflow-hidden rounded-lg border border-white/10 bg-white/[0.03]">
                  <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
                    <Badge className="border-white/10 bg-black/30 text-white/70">#{index + 1}</Badge>
                    <span className="text-xs uppercase tracking-[0.18em] text-amber-200">Featured</span>
                  </div>
                  <div className="flex h-64 items-center justify-center bg-black/30 p-4">
                    {award.award_image_url ? (
                      <img src={award.award_image_url} alt={award.award_label} className="max-h-full w-auto object-contain" />
                    ) : (
                      <Award className="h-10 w-10 text-white/25" />
                    )}
                  </div>
                  <div className="p-4">
                    <p className="font-semibold text-white">{award.award_label}</p>
                    <p className="mt-1 text-sm text-gray-400">{award.artist_name}</p>
                    {award.release_title && <p className="mt-1 text-xs text-gray-500">{award.release_title}</p>}
                    {award.award_display_url && (
                      <Button asChild size="sm" variant="outline" className="mt-4 border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
                        <a href={award.award_display_url} target="_blank" rel="noreferrer">
                          <ExternalLink className="mr-2 h-4 w-4" />
                          View award
                        </a>
                      </Button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>
      <SiteFooter />
    </main>
  );
}
