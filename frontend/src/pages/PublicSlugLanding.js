import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Loader2, Mail, Globe, Instagram, Youtube, Users, Music2, Sparkles, ExternalLink, Radio } from 'lucide-react';
import { Button } from '../components/ui/button';
import { publicAPI } from '../lib/api';
import AffiliateLanding from './AffiliateLanding';

function PublicLabelSite({ site }) {
  return (
    <div className="min-h-screen bg-[#050505] text-white">
      <section className="relative overflow-hidden border-b border-white/10">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(0,112,243,0.22),rgba(5,5,5,0.95)_55%)]" />
        <div className="relative mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="grid gap-8 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
            <div>
              <p className="text-xs uppercase tracking-[0.3em] text-[#66a8ff]">Label Site</p>
              <h1 className="mt-4 font-unbounded text-4xl font-bold leading-tight sm:text-5xl">
                {site.label_name}
              </h1>
              <p className="mt-4 max-w-2xl text-lg leading-8 text-gray-300">
                {site.headline}
              </p>
              <p className="mt-4 max-w-2xl text-sm leading-7 text-gray-400">
                {site.about}
              </p>

              <div className="mt-8 flex flex-wrap gap-3">
                {site.website_url && (
                  <a href={site.website_url} target="_blank" rel="noreferrer">
                    <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                      <Globe className="mr-2 h-4 w-4" />
                      Website
                    </Button>
                  </a>
                )}
                {site.contact_email && (
                  <a href={`mailto:${site.contact_email}`}>
                    <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                      <Mail className="mr-2 h-4 w-4" />
                      Contact
                    </Button>
                  </a>
                )}
              </div>

              <div className="mt-8 flex flex-wrap gap-3 text-sm text-gray-300">
                {site.instagram_url && (
                  <a href={site.instagram_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5">
                    <Instagram className="h-4 w-4 text-[#66a8ff]" />
                    Instagram
                  </a>
                )}
                {site.youtube_url && (
                  <a href={site.youtube_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5">
                    <Youtube className="h-4 w-4 text-red-300" />
                    YouTube
                  </a>
                )}
              </div>
            </div>

            <div className="rounded-[2rem] border border-white/10 bg-black/30 p-4 shadow-[0_30px_120px_rgba(0,0,0,0.45)]">
              {site.hero_image_url ? (
                <img src={site.hero_image_url} alt={site.label_name} className="h-[460px] w-full rounded-[1.5rem] object-cover" />
              ) : (
                <div className="flex h-[460px] items-center justify-center rounded-[1.5rem] bg-[radial-gradient(circle_at_top,rgba(0,112,243,0.24),rgba(6,6,6,0.95)_65%)]">
                  <div className="text-center">
                    <Music2 className="mx-auto h-16 w-16 text-[#66a8ff]" />
                    <p className="mt-4 text-sm text-gray-400">Add a hero image from the website builder.</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-3xl border border-white/10 bg-surface p-6">
            <p className="text-xs uppercase tracking-[0.24em] text-[#66a8ff]">About Us</p>
            <p className="mt-4 text-sm leading-7 text-gray-300">{site.about}</p>
          </div>
          <div className="rounded-3xl border border-white/10 bg-surface p-6">
            <p className="text-xs uppercase tracking-[0.24em] text-[#66a8ff]">Home</p>
            <p className="mt-4 text-sm leading-7 text-gray-300">
              Welcome to {site.label_name}. This home page can introduce the roster, the brand story, and the current mission.
            </p>
          </div>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-2">
          <div className="rounded-3xl border border-white/10 bg-surface p-6">
            <div className="mb-5 flex items-center gap-3">
              <Users className="h-5 w-5 text-[#66a8ff]" />
              <h2 className="font-unbounded text-2xl text-white">Staff</h2>
            </div>
            <div className="space-y-4">
              {(site.staff || []).length ? site.staff.map((member, index) => (
                <div key={`${member.name}-${index}`} className="overflow-hidden rounded-2xl border border-white/10 bg-black/20">
                  <div className="grid gap-4 p-4 sm:grid-cols-[96px_minmax(0,1fr)] sm:items-start">
                    <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-white/5">
                      {member.image_url ? (
                        <img
                          src={member.image_url}
                          alt={member.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Users className="h-8 w-8 text-[#66a8ff]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="font-medium text-white">{member.name}</p>
                      <p className="text-sm text-[#66a8ff]">{member.title}</p>
                      {member.description && <p className="mt-2 text-sm text-gray-400">{member.description}</p>}
                    </div>
                  </div>
                </div>
              )) : (
                <p className="text-sm text-gray-400">No staff cards have been added yet.</p>
              )}
            </div>
          </div>

          <div className="rounded-3xl border border-white/10 bg-surface p-6">
            <div className="mb-5 flex items-center gap-3">
              <Sparkles className="h-5 w-5 text-[#66a8ff]" />
              <h2 className="font-unbounded text-2xl text-white">Artists</h2>
            </div>
            <div className="space-y-4">
              {(site.artists || []).length ? site.artists.map((artist, index) => (
                <div key={`${artist.name}-${index}`} className="overflow-hidden rounded-2xl border border-white/10 bg-black/20">
                  <div className="grid gap-4 p-4 sm:grid-cols-[96px_minmax(0,1fr)] sm:items-start">
                    <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-white/5">
                      {artist.image_url ? (
                        <img
                          src={artist.image_url}
                          alt={artist.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Music2 className="h-8 w-8 text-[#66a8ff]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="font-medium text-white">{artist.name}</p>
                      {artist.headline && <p className="mt-2 text-sm text-gray-400">{artist.headline}</p>}
                      {artist.public_slug && (
                        <a href={`/${artist.public_slug}`} className="mt-2 inline-flex text-sm text-[#66a8ff] hover:underline">
                          Open artist page
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              )) : (
                <p className="text-sm text-gray-400">No artist cards have been added yet.</p>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function PublicArtistWebsite({ site, artistProfile }) {
  const releases = artistProfile?.releases || [];
  return (
    <div className="min-h-screen bg-[#050505] text-white">
      <section className="relative overflow-hidden border-b border-white/10">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(0,112,243,0.22),rgba(5,5,5,0.95)_55%)]" />
        <div className="relative mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="grid gap-8 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
            <div>
              <p className="text-xs uppercase tracking-[0.3em] text-[#66a8ff]">Artist Site</p>
              <h1 className="mt-4 font-unbounded text-4xl font-bold leading-tight sm:text-5xl">
                {site.artist_name}
              </h1>
              <p className="mt-4 max-w-2xl text-lg leading-8 text-gray-300">
                {site.headline}
              </p>
              <p className="mt-4 max-w-2xl text-sm leading-7 text-gray-400">
                {site.about}
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                {site.cta_url && (
                  <a href={site.cta_url} target="_blank" rel="noreferrer">
                    <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                      <ExternalLink className="mr-2 h-4 w-4" />
                      {site.cta_label || 'Listen Now'}
                    </Button>
                  </a>
                )}
                {site.contact_email && (
                  <a href={`mailto:${site.contact_email}`}>
                    <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                      <Mail className="mr-2 h-4 w-4" />
                      Contact
                    </Button>
                  </a>
                )}
              </div>
              <div className="mt-8 flex flex-wrap gap-3 text-sm text-gray-300">
                {site.spotify_url && (
                  <a href={site.spotify_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5">
                    <Music2 className="h-4 w-4 text-[#66a8ff]" />
                    Spotify
                  </a>
                )}
                {site.instagram_url && (
                  <a href={site.instagram_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5">
                    <Instagram className="h-4 w-4 text-[#66a8ff]" />
                    Instagram
                  </a>
                )}
                {site.youtube_url && (
                  <a href={site.youtube_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5">
                    <Youtube className="h-4 w-4 text-red-300" />
                    YouTube
                  </a>
                )}
              </div>
            </div>

            <div className="rounded-[2rem] border border-white/10 bg-black/30 p-4 shadow-[0_30px_120px_rgba(0,0,0,0.45)]">
              {site.hero_image_url ? (
                <img src={site.hero_image_url} alt={site.artist_name} className="h-[460px] w-full rounded-[1.5rem] object-cover" />
              ) : (
                <div className="flex h-[460px] items-center justify-center rounded-[1.5rem] bg-[radial-gradient(circle_at_top,rgba(0,112,243,0.24),rgba(6,6,6,0.95)_65%)]">
                  <div className="text-center">
                    <Music2 className="mx-auto h-16 w-16 text-[#66a8ff]" />
                    <p className="mt-4 text-sm text-gray-400">Add a hero image from the artist site builder.</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-3xl border border-white/10 bg-surface p-6">
            <p className="text-xs uppercase tracking-[0.24em] text-[#66a8ff]">About</p>
            <p className="mt-4 text-sm leading-7 text-gray-300">{site.about}</p>
          </div>
          <div className="rounded-3xl border border-white/10 bg-surface p-6">
            <p className="text-xs uppercase tracking-[0.24em] text-[#66a8ff]">Music</p>
            <p className="mt-4 text-sm leading-7 text-gray-300">
              Share your best links, a call to action, and a clean public page fans can remember.
            </p>
          </div>
        </div>

        {releases.length > 0 && (
          <div className="mt-8 rounded-3xl border border-white/10 bg-surface p-6">
            <div className="mb-5 flex items-center gap-3">
              <Radio className="h-5 w-5 text-[#66a8ff]" />
              <h2 className="font-unbounded text-2xl">Featured Releases</h2>
            </div>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {releases.slice(0, 6).map((release) => (
                <div key={release.id} className="rounded-2xl border border-white/10 bg-black/20 p-4">
                  <p className="font-medium text-white">{release.title}</p>
                  <p className="mt-1 text-sm text-gray-400">{release.release_date || 'Release date TBA'}</p>
                  {release.smart_link_url && (
                    <a href={release.smart_link_url} target="_blank" rel="noreferrer" className="mt-3 inline-flex text-sm text-[#66a8ff] hover:underline">
                      Open smart link
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export default function PublicSlugLanding() {
  const { affiliateSlug } = useParams();
  const [site, setSite] = useState(null);
  const [loading, setLoading] = useState(true);
  const [useAffiliateFallback, setUseAffiliateFallback] = useState(false);
  const [artistProfile, setArtistProfile] = useState(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setUseAffiliateFallback(false);
      setArtistProfile(null);
      try {
        const { data } = await publicAPI.getLabelSite(affiliateSlug);
        if (!active) return;
        setSite(data);
      } catch (err) {
        if (!active) return;
        try {
          const { data } = await publicAPI.getArtistSite(affiliateSlug);
          if (!active) return;
          setSite(data);
          if (!data?.label_name) {
            try {
              const profileResponse = await publicAPI.getArtistProfile(affiliateSlug);
              if (active) {
                setArtistProfile(profileResponse.data);
              }
            } catch {
              // Artist site still works without a public profile fallback.
            }
          }
        } catch (artistSiteErr) {
          if (!active) return;
          try {
            const { data } = await publicAPI.getArtistProfile(affiliateSlug);
            if (!active) return;
            setArtistProfile(data);
          } catch (profileErr) {
            if (!active) return;
            if (profileErr.response?.status === 404 || artistSiteErr.response?.status === 404 || err.response?.status === 404) {
              setUseAffiliateFallback(true);
            }
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    load();
    return () => {
      active = false;
    };
  }, [affiliateSlug]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#050505] flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-[#66a8ff]" />
      </div>
    );
  }

  if (site) {
    if (site.label_name) {
      return <PublicLabelSite site={site} />;
    }
    return <PublicArtistWebsite site={site} artistProfile={artistProfile} />;
  }

  if (artistProfile) {
    const fallbackSite = {
      artist_name: artistProfile.name,
      headline: artistProfile.headline || artistProfile.notes || 'Independent artist profile powered by The Record Base.',
      about: artistProfile.notes || 'Independent artist profile powered by The Record Base.',
      hero_image_url: artistProfile.featured_release?.artwork_url || '',
      spotify_url: artistProfile.spotify_uri || '',
      instagram_url: artistProfile.instagram || '',
      youtube_url: artistProfile.youtube || '',
      contact_email: '',
      cta_label: 'Open Profile',
      cta_url: `/artist/${artistProfile.public_slug || artistProfile.id}`,
      active: true,
    };
    return <PublicArtistWebsite site={fallbackSite} artistProfile={artistProfile} />;
  }

  if (useAffiliateFallback) {
    return <AffiliateLanding />;
  }

  return <AffiliateLanding />;
}
