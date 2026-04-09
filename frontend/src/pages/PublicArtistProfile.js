import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { publicAPI } from '../lib/api';
import { ExternalLink, Globe, Loader2, Music, Radio } from 'lucide-react';

function buildExternalUrl(type, value) {
  if (!value) return null;
  if (value.startsWith('http://') || value.startsWith('https://')) return value;
  if (type === 'instagram') return `https://instagram.com/${value.replace(/^@/, '')}`;
  if (type === 'tiktok') return `https://tiktok.com/@${value.replace(/^@/, '')}`;
  if (type === 'youtube') return value;
  return value;
}

export default function PublicArtistProfilePage() {
  const { artistRef } = useParams();
  const [artist, setArtist] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const { data } = await publicAPI.getArtistProfile(artistRef);
        setArtist(data);
      } catch (err) {
        console.error('Failed to load artist profile:', err);
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [artistRef]);

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white">
      <section className="relative overflow-hidden border-b border-white/10 bg-[radial-gradient(circle_at_top_left,_rgba(0,112,243,0.24),_transparent_34%),linear-gradient(180deg,_#0f172a_0%,_#0a0a0a_48%,_#050505_100%)]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20">
          {loading ? (
            <div className="flex items-center justify-center py-24">
              <Loader2 className="w-8 h-8 animate-spin text-[#66a8ff]" />
            </div>
          ) : !artist ? (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-6 text-red-300">
              Artist profile not found.
            </div>
          ) : (
            <>
              <Link to="/" className="inline-flex items-center gap-2 mb-8">
                <div className="w-8 h-8 rounded bg-[#0070f3] flex items-center justify-center">
                  <Music className="w-5 h-5 text-white" />
                </div>
                <span className="font-unbounded text-white">The Record Base</span>
              </Link>

              <div className="grid lg:grid-cols-[1.08fr_0.92fr] gap-10 items-start">
                <div>
                  <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff] mb-4">Artist Profile</p>
                  <h1 className="font-unbounded text-4xl sm:text-5xl mb-5">{artist.name}</h1>
                  <p className="text-lg text-gray-300 max-w-2xl mb-6">
                    {artist.notes || 'Independent artist profile powered by The Record Base. Explore releases, links, and the active catalog from one place.'}
                  </p>
                  <div className="flex flex-wrap gap-3 mb-8">
                    {(artist.tags || []).map((tag) => (
                      <span key={tag} className="px-3 py-1 rounded-full border border-white/10 bg-white/5 text-sm text-gray-200">{tag}</span>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-3">
                    {[
                      ['Website', buildExternalUrl('website', artist.website), Globe],
                      ['Instagram', buildExternalUrl('instagram', artist.instagram), ExternalLink],
                      ['TikTok', buildExternalUrl('tiktok', artist.tiktok), ExternalLink],
                      ['YouTube', buildExternalUrl('youtube', artist.youtube), ExternalLink],
                    ].filter(([, value]) => value).map(([label, href, Icon]) => (
                      <a key={label} href={href} target="_blank" rel="noreferrer">
                        <Button variant="outline" className="border-white/10 text-white hover:bg-white/5">
                          <Icon className="w-4 h-4 mr-2" />
                          {label}
                        </Button>
                      </a>
                    ))}
                  </div>
                </div>

                <div className="rounded-3xl border border-white/10 bg-white/5 p-6">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="rounded-xl border border-white/10 bg-black/20 p-4">
                      <p className="text-xs text-gray-500 mb-2">Public Releases</p>
                      <p className="font-unbounded text-3xl">{artist.releases?.length || 0}</p>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-black/20 p-4">
                      <p className="text-xs text-gray-500 mb-2">Profile Status</p>
                      <p className="text-lg capitalize text-[#66a8ff]">{(artist.status || 'active').replace(/_/g, ' ')}</p>
                    </div>
                  </div>
                  <div className="mt-5 rounded-xl border border-white/10 bg-black/20 p-4 text-sm text-gray-300">
                    Share this artist page to give fans, managers, and roster partners one clean place to find the latest music.
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </section>

      {!loading && artist && (
        <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="flex items-center gap-3 mb-6">
            <Radio className="w-5 h-5 text-[#66a8ff]" />
            <h2 className="font-unbounded text-2xl">Releases</h2>
          </div>
          {artist.releases?.length ? (
            <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-5">
              {artist.releases.map((release) => (
                <div key={release.id} className="rounded-2xl border border-white/10 bg-surface p-5">
                  {release.artwork_url ? (
                    <img src={release.artwork_url} alt={release.title} className="w-full aspect-square object-cover rounded-xl mb-4" />
                  ) : (
                    <div className="w-full aspect-square rounded-xl bg-surface-elevated flex items-center justify-center mb-4">
                      <Music className="w-10 h-10 text-gray-500" />
                    </div>
                  )}
                  <h3 className="font-semibold text-white text-lg mb-1">{release.title}</h3>
                  <p className="text-sm text-gray-400 mb-4">{release.release_date || 'Release date TBA'}</p>
                  <div className="flex flex-wrap gap-3">
                    {release.smart_link_url && (
                      <a href={release.smart_link_url} target="_blank" rel="noreferrer">
                        <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white">Open Smart Link</Button>
                      </a>
                    )}
                    {release.pre_save_url && (
                      <a href={release.pre_save_url} target="_blank" rel="noreferrer">
                        <Button variant="outline" className="border-white/10 text-white hover:bg-white/5">Pre-Save</Button>
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-white/10 bg-surface p-8 text-center text-gray-400">
              This artist does not have public releases yet.
            </div>
          )}
        </section>
      )}
    </div>
  );
}
