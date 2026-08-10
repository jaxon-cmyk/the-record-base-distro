import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, Loader2, LockKeyhole, Mail, Globe, Instagram, Youtube, Users, Music2, Sparkles, ExternalLink, Radio, ShieldCheck } from 'lucide-react';
import { Button } from '../components/ui/button';
import { publicAPI } from '../lib/api';
import { normalizeExternalUrl } from '../lib/utils';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { createBreadcrumbSchema, createProfileSchema } from '../lib/seo';
import AffiliateLanding from './AffiliateLanding';
import PublicNotFound from './PublicNotFound';
import PublicBioLink from './PublicBioLink';
import { useAuth } from '../contexts/AuthContext';
import { isPortalSuperAdmin } from '../lib/entitlements';

function BrandedEnterpriseAccess({ site, slug, user, authLoading }) {
  const navigate = useNavigate();
  const { login, logout } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loginError, setLoginError] = useState('');
  const signedIn = !authLoading && Boolean(user && user !== false);
  const canAccessSite = (nextUser) => {
    if (isPortalSuperAdmin(nextUser)) return true;
    const siteTeamId = String(site.owner_team_id || '').trim();
    const siteOwnerId = String(site.owner_user_id || '').trim();
    const userTeamId = String(nextUser?.team_id || '').trim();
    const userId = String(nextUser?.id || nextUser?._id || '').trim();
    return Boolean(
      (siteTeamId && userTeamId && siteTeamId === userTeamId)
      || (siteOwnerId && userId && siteOwnerId === userId)
    );
  };
  const canEnter = signedIn && canAccessSite(user);
  const needsEnabledAccount = !authLoading && signedIn && !canEnter;

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setLoginError('');
    try {
      const nextUser = await login(email, password);
      if (!canAccessSite(nextUser)) {
        setLoginError(`That account is not enabled for ${site.label_name}.`);
        await logout();
        return;
      }
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setLoginError(err.message || 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#050505] text-white">
      <section className="relative min-h-screen overflow-hidden">
        {site.hero_image_url ? (
          <img src={site.hero_image_url} alt={site.label_name} className="absolute inset-0 h-full w-full object-cover opacity-35" />
        ) : (
          <div className="absolute inset-0 bg-[#07111f]" />
        )}
        <div className="absolute inset-0 bg-black/70" />
        <div className="relative mx-auto flex min-h-screen max-w-6xl flex-col px-4 py-8 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between border-b border-white/10 pb-5">
            <Link to="/" className="flex items-center gap-2">
              {site.logo_url ? (
                <img src={site.logo_url} alt={site.label_name} className="h-10 w-10 rounded bg-white object-contain p-1" />
              ) : (
                <div className="flex h-9 w-9 items-center justify-center rounded bg-[#0070f3]">
                  <Music2 className="h-5 w-5 text-white" />
                </div>
              )}
              <span className="font-unbounded text-sm font-bold text-white sm:text-base">{site.label_name}</span>
            </Link>
            <div className="hidden items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1 text-xs font-medium text-emerald-200 sm:flex">
              <ShieldCheck className="h-3.5 w-3.5" />
              Client Portal
            </div>
          </div>

          <div className="grid flex-1 gap-8 py-12 lg:grid-cols-[minmax(0,1fr)_420px] lg:items-center">
            <div className="max-w-3xl">
              {site.logo_url && (
                <img src={site.logo_url} alt={site.label_name} className="mb-6 h-16 max-w-[220px] rounded-lg bg-white object-contain p-2" />
              )}
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/10 px-3 py-1 text-xs uppercase tracking-[0.22em] text-white/70">
                <LockKeyhole className="h-3.5 w-3.5" />
                Private workspace
              </div>
              <h1 className="font-unbounded text-4xl font-black leading-tight text-white sm:text-6xl">{site.label_name}</h1>
              <p className="mt-5 max-w-2xl text-lg leading-8 text-white/72">
                {site.headline || `Access the ${site.label_name} client portal.`}
              </p>
              {site.about && <p className="mt-4 max-w-2xl text-sm leading-7 text-white/55">{site.about}</p>}
            </div>

            <div className="rounded-xl border border-white/10 bg-black/55 p-6 shadow-2xl shadow-black/30 backdrop-blur">
              {authLoading ? (
                <div className="flex items-center justify-center py-16">
                  <Loader2 className="h-8 w-8 animate-spin text-[#66a8ff]" />
                </div>
              ) : canEnter ? (
                <div>
                  <p className="text-xs uppercase tracking-[0.22em] text-emerald-300">Signed in</p>
                  <h2 className="mt-2 font-unbounded text-2xl text-white">Your workspace is ready.</h2>
                  <Button asChild className="mt-6 w-full bg-[#0070f3] text-white hover:bg-[#328bf6]">
                    <Link to="/dashboard">
                      <ArrowRight className="mr-2 h-4 w-4" />
                      Enter Dashboard
                    </Link>
                  </Button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-5">
                  <div>
                    <p className="text-xs uppercase tracking-[0.22em] text-[#66a8ff]">Secure login</p>
                    <h2 className="mt-2 font-unbounded text-2xl text-white">{site.label_name}</h2>
                    {needsEnabledAccount && (
                      <p className="mt-2 text-sm leading-6 text-white/55">
                        Sign in with an account enabled for this workspace.
                      </p>
                    )}
                  </div>
                  {loginError && (
                    <div className="rounded border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-200">
                      {loginError}
                    </div>
                  )}
                  <div>
                    <label htmlFor="enterprise-email" className="text-sm text-white/75">Email</label>
                    <input
                      id="enterprise-email"
                      type="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      required
                      className="mt-2 h-11 w-full rounded-md border border-white/10 bg-white/5 px-3 text-white outline-none transition-colors placeholder:text-white/30 focus:border-[#66a8ff]"
                      placeholder="you@example.com"
                    />
                  </div>
                  <div>
                    <label htmlFor="enterprise-password" className="text-sm text-white/75">Password</label>
                    <div className="relative mt-2">
                      <input
                        id="enterprise-password"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        required
                        className="h-11 w-full rounded-md border border-white/10 bg-white/5 px-3 pr-10 text-white outline-none transition-colors placeholder:text-white/30 focus:border-[#66a8ff]"
                        placeholder="Password"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((current) => !current)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-white/50 hover:text-white"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                  <Button type="submit" disabled={submitting} className="w-full bg-[#0070f3] text-white hover:bg-[#328bf6]">
                    {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ArrowRight className="mr-2 h-4 w-4" />}
                    Sign In
                  </Button>
                  <div className="flex items-center justify-between text-sm">
                    <Link to="/forgot-password" className="text-white/50 hover:text-[#66a8ff]">Forgot password?</Link>
                    {site.contact_email && (
                      <a href={`mailto:${site.contact_email}`} className="inline-flex items-center gap-1 text-white/50 hover:text-[#66a8ff]">
                        <Mail className="h-3.5 w-3.5" />
                        Contact
                      </a>
                    )}
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function PublicLabelSite({ site }) {
  const labelLinks = [
    ['Website', normalizeExternalUrl('website', site.website_url), Globe],
    ['Instagram', normalizeExternalUrl('instagram', site.instagram_url), Instagram],
    ['TikTok', normalizeExternalUrl('tiktok', site.tiktok_url), ExternalLink],
    ['YouTube', normalizeExternalUrl('youtube', site.youtube_url), Youtube],
    ['Contact', site.contact_email ? `mailto:${site.contact_email}` : '', Mail],
  ].filter(([, href]) => href);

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
                {labelLinks.map(([label, href, Icon]) => (
                  <a
                    key={label}
                    href={href}
                    target={label === 'Contact' ? undefined : '_blank'}
                    rel={label === 'Contact' ? undefined : 'noreferrer'}
                  >
                    <Button
                      className={label === 'Contact'
                        ? 'border border-white/10 bg-white/5 text-white hover:bg-white/10'
                        : 'bg-[#0070f3] text-white hover:bg-[#328bf6]'}
                      variant={label === 'Contact' ? 'outline' : 'default'}
                    >
                      <Icon className="mr-2 h-4 w-4" />
                      {label}
                    </Button>
                  </a>
                ))}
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
  const artistLinks = [
    ['Website', normalizeExternalUrl('website', site.website_url), Globe],
    ['Spotify', normalizeExternalUrl('spotify', site.spotify_url), Music2],
    ['Apple Music', normalizeExternalUrl('website', site.apple_music_url), ExternalLink],
    ['Instagram', normalizeExternalUrl('instagram', site.instagram_url), Instagram],
    ['TikTok', normalizeExternalUrl('tiktok', site.tiktok_url), ExternalLink],
    ['YouTube', normalizeExternalUrl('youtube', site.youtube_url), Youtube],
    ['Contact', site.contact_email ? `mailto:${site.contact_email}` : '', Mail],
  ].filter(([, href]) => href);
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
                  <a href={normalizeExternalUrl('website', site.cta_url)} target="_blank" rel="noreferrer">
                    <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                      <ExternalLink className="mr-2 h-4 w-4" />
                      {site.cta_label || 'Listen Now'}
                    </Button>
                  </a>
                )}
                {artistLinks.map(([label, href, Icon]) => (
                  <a key={label} href={href} target={label === 'Contact' ? undefined : '_blank'} rel={label === 'Contact' ? undefined : 'noreferrer'}>
                    <Button variant={label === 'Contact' ? 'outline' : 'outline'} className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                      <Icon className="mr-2 h-4 w-4" />
                      {label}
                    </Button>
                  </a>
                ))}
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
  const isBioLinkSlug = String(affiliateSlug || '').startsWith('@');
  const { user, loading: authLoading } = useAuth();
  const [site, setSite] = useState(null);
  const [loading, setLoading] = useState(true);
  const [useAffiliateFallback, setUseAffiliateFallback] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [artistProfile, setArtistProfile] = useState(null);
  const pageTitle = site?.label_name
    ? `${site.label_name} | ${site.enterprise_access_enabled ? 'Enterprise Access' : 'Label Site'} | The Record Base`
    : site?.artist_name
      ? `${site.artist_name} | Artist Site | The Record Base`
      : artistProfile?.name
        ? `${artistProfile.name} | Artist Site | The Record Base`
        : 'Public Page | The Record Base';
  const pageDescription = site?.headline
    || site?.about
    || artistProfile?.headline
    || artistProfile?.notes
    || 'Public artist and label pages powered by The Record Base.';
  const pageImage = site?.hero_image_url || artistProfile?.featured_release?.artwork_url || undefined;
  const sameAs = [
    normalizeExternalUrl('website', site?.website_url),
    normalizeExternalUrl('spotify', site?.spotify_url || artistProfile?.spotify_uri),
    normalizeExternalUrl('instagram', site?.instagram_url || artistProfile?.instagram),
    normalizeExternalUrl('tiktok', site?.tiktok_url || artistProfile?.tiktok),
    normalizeExternalUrl('youtube', site?.youtube_url || artistProfile?.youtube),
  ].filter(Boolean);

  useDocumentMeta({
    title: pageTitle,
    description: pageDescription,
    canonicalPath: `/${affiliateSlug}`,
    noindex: notFound,
    image: pageImage,
    structuredData: site || artistProfile ? [
      createBreadcrumbSchema([
        { name: 'Home', path: '/' },
        { name: site?.label_name || site?.artist_name || artistProfile?.name || affiliateSlug, path: `/${affiliateSlug}` },
      ]),
      createProfileSchema({
        type: site?.label_name ? 'Organization' : 'Person',
        name: site?.label_name || site?.artist_name || artistProfile?.name || affiliateSlug,
        description: pageDescription,
        path: `/${affiliateSlug}`,
        image: pageImage,
        sameAs,
      }),
    ] : undefined,
  });

  useEffect(() => {
    let active = true;
    if (isBioLinkSlug) {
      setLoading(false);
      return () => {
        active = false;
      };
    }
    const load = async () => {
      setLoading(true);
      setSite(null);
      setUseAffiliateFallback(false);
      setNotFound(false);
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
            const allMissing = [profileErr, artistSiteErr, err].every(
              (requestError) => requestError?.response?.status === 404
            );

            if (!allMissing) {
              return;
            }

            try {
              await publicAPI.getAffiliatePage(affiliateSlug);
              if (active) {
                setUseAffiliateFallback(true);
              }
            } catch (affiliateErr) {
              if (!active) return;
              if (affiliateErr?.response?.status === 404) {
                setNotFound(true);
              }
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
  }, [affiliateSlug, isBioLinkSlug]);

  if (isBioLinkSlug) {
    return <PublicBioLink />;
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#050505] flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-[#66a8ff]" />
      </div>
    );
  }

  if (site) {
    if (site.enterprise_access_enabled) {
      return <BrandedEnterpriseAccess site={site} slug={affiliateSlug} user={user} authLoading={authLoading} />;
    }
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
      tiktok_url: artistProfile.tiktok || '',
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

  if (notFound) {
    return <PublicNotFound />;
  }

  return <PublicNotFound />;
}
