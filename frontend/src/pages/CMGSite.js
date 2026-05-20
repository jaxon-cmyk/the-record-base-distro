import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Disc3, Mail, Shield, Sparkles, Users } from 'lucide-react';
import { cmgAPI } from '../lib/api';

const fallbackSite = {
  badge: 'Faith-driven sound, globally distributed',
  headline_prefix: 'Christian',
  headline_accent: 'Music Group',
  description: 'The umbrella collective amplifying the voices of believers. We build the infrastructure, distribution, and release strategy that lets artists make sound that moves the soul.',
  primary_cta_label: 'Explore Catalogue',
  secondary_cta_label: 'Our Labels',
  streams_label: 'Streams',
  streams_value: '10K+',
  active_labels_label: 'Active Label',
  active_labels_value: '1',
  releases_label: 'Releases',
  releases_value: '3',
  about_title: 'Built for faith-led releases',
  about_body: 'Christian Music Group is a curated label collective powered by The Record Base infrastructure, helping artists and labels organize releases, catalog growth, and distribution workflows.',
  contact_email: 'jaxon@jaxonwestmusic.com',
  submit_copy: 'Send catalogue, partnership, and artist inquiries to the CMG team.',
};

function CMGSection({ id, eyebrow, title, children }) {
  return (
    <section id={id} className="border-t border-white/10 bg-[#060b14] px-5 py-16 sm:px-8 lg:px-12">
      <div className="mx-auto max-w-7xl">
        <p className="text-sm font-semibold uppercase tracking-[0.28em] text-[#f4a100]">{eyebrow}</p>
        <h2 className="mt-3 text-3xl font-black text-white sm:text-4xl">{title}</h2>
        <div className="mt-8">{children}</div>
      </div>
    </section>
  );
}

function ReleaseArtwork({ release }) {
  if (release?.artwork_url) {
    return (
      <img
        src={release.artwork_url}
        alt=""
        className="h-24 w-24 rounded-md object-cover"
        loading="lazy"
      />
    );
  }
  return (
    <div className="flex h-24 w-24 items-center justify-center rounded-md bg-[#111827] text-[#f4a100]">
      <Disc3 className="h-9 w-9" />
    </div>
  );
}

export default function CMGSite() {
  const [payload, setPayload] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    cmgAPI.getPublic()
      .then(({ data }) => {
        if (active) setPayload(data);
      })
      .catch(() => {
        if (active) setPayload(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const site = { ...fallbackSite, ...(payload?.site || {}) };
  const labels = payload?.labels || [];
  const artists = payload?.artists || [];
  const releases = payload?.releases || [];
  const stats = useMemo(() => ([
    { value: payload?.stats?.streams || site.streams_value, label: site.streams_label },
    { value: payload?.stats?.active_labels || site.active_labels_value, label: site.active_labels_label },
    { value: payload?.stats?.releases || site.releases_value, label: site.releases_label },
  ]), [payload, site]);

  return (
    <main className="min-h-screen bg-[#050914] text-white">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#091222]/95 backdrop-blur">
        <div className="mx-auto flex h-[86px] max-w-7xl items-center justify-between px-5 sm:px-8 lg:px-6">
          <Link to="/cmg" className="text-4xl font-black tracking-[-0.02em] text-white">
            CMG<span className="text-[#f4a100]">.</span>
          </Link>
          <Link
            to="/cmgadmin"
            className="inline-flex min-h-12 items-center gap-3 rounded-2xl border border-[#8a641d] px-5 text-base font-bold text-white transition hover:border-[#f4a100] hover:bg-[#f4a100]/10"
          >
            <Shield className="h-5 w-5" />
            Admin Panel
          </Link>
        </div>
      </header>

      <section className="relative overflow-hidden bg-[radial-gradient(circle_at_18%_25%,rgba(0,86,190,0.45),transparent_34%),linear-gradient(125deg,#07172d_0%,#051024_45%,#15130a_100%)] px-5 py-20 sm:px-8 lg:px-12 lg:py-28">
        <div className="mx-auto grid max-w-7xl gap-12 lg:grid-cols-[1.05fr_0.75fr] lg:items-end">
          <div>
            <div className="inline-flex items-center gap-3 rounded-full border border-[#2b5792] bg-[#0c2d5a]/55 px-5 py-3 text-lg font-semibold text-[#a8c7f6]">
              <Sparkles className="h-5 w-5 text-[#f4a100]" />
              {site.badge}
            </div>
            <h1 className="mt-14 max-w-4xl text-6xl font-black leading-[0.96] tracking-normal text-white sm:text-7xl lg:text-8xl">
              {site.headline_prefix}
              <span className="block text-[#f4a100]">{site.headline_accent}</span>
            </h1>
            <p className="mt-10 max-w-5xl text-2xl font-semibold leading-relaxed text-[#b7c1d2] lg:text-3xl">
              {site.description}
            </p>
            <div className="mt-14 flex flex-col gap-4 sm:flex-row">
              <a href="#catalogue" className="inline-flex min-h-16 items-center justify-center gap-3 rounded-2xl bg-[#348cff] px-8 text-xl font-bold text-white transition hover:bg-[#5aa2ff]">
                {site.primary_cta_label}
                <ArrowRight className="h-6 w-6" />
              </a>
              <a href="#labels" className="inline-flex min-h-16 items-center justify-center rounded-2xl border border-[#8a641d] px-8 text-xl font-bold text-white transition hover:border-[#f4a100] hover:bg-[#f4a100]/10">
                {site.secondary_cta_label}
              </a>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-6 lg:block lg:space-y-12">
            {stats.map((item) => (
              <div key={item.label}>
                <p className="text-5xl font-black text-[#a9c8f9] lg:text-6xl">{item.value}</p>
                <p className="mt-3 text-sm font-semibold uppercase tracking-[0.24em] text-[#b7c1d2]">{item.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <CMGSection id="catalogue" eyebrow="Catalogue" title="Featured Releases">
        {loading ? (
          <p className="text-[#b7c1d2]">Loading catalogue...</p>
        ) : releases.length ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {releases.slice(0, 6).map((release) => (
              <article key={release.id} className="flex items-center gap-5 rounded-lg border border-white/10 bg-white/[0.03] p-4">
                <ReleaseArtwork release={release} />
                <div>
                  <h3 className="text-xl font-bold text-white">{release.title}</h3>
                  <p className="mt-1 text-[#b7c1d2]">{release.artist}</p>
                  <p className="mt-3 text-sm uppercase tracking-[0.18em] text-[#f4a100]">{release.genre || 'CMG Release'}</p>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="rounded-lg border border-white/10 bg-white/[0.03] p-8 text-[#b7c1d2]">
            CMG catalogue highlights will appear here once releases are featured from the admin portal.
          </div>
        )}
      </CMGSection>

      <CMGSection id="labels" eyebrow="Labels" title="Our Labels">
        <div className="grid gap-4 md:grid-cols-2">
          {labels.map((label) => (
            <article key={label.id || label.name} className="rounded-lg border border-white/10 bg-[#0b1220] p-6">
              <p className="text-2xl font-bold text-white">{label.name}</p>
              <p className="mt-3 text-[#b7c1d2]">{label.description || 'A Christian Music Group label partner.'}</p>
              <p className="mt-5 text-sm uppercase tracking-[0.22em] text-[#f4a100]">{label.city || 'Global'}</p>
            </article>
          ))}
        </div>
      </CMGSection>

      <CMGSection id="artists" eyebrow="Roster" title="Featured Artists">
        {artists.length ? (
          <div className="grid gap-4 md:grid-cols-3">
            {artists.slice(0, 6).map((artist) => (
              <article key={artist.id} className="rounded-lg border border-white/10 bg-white/[0.03] p-5">
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#f4a100]/15 text-[#f4a100]">
                  <Users className="h-6 w-6" />
                </div>
                <p className="mt-5 text-xl font-bold text-white">{artist.name}</p>
                <p className="mt-2 text-[#b7c1d2]">{artist.bio || artist.genre || 'CMG artist'}</p>
              </article>
            ))}
          </div>
        ) : (
          <div className="rounded-lg border border-white/10 bg-white/[0.03] p-8 text-[#b7c1d2]">
            Featured artists will appear here after they are added in CMG Admin.
          </div>
        )}
      </CMGSection>

      <CMGSection id="latest" eyebrow="Latest" title="Latest Releases">
        {releases.length ? (
          <div className="divide-y divide-white/10 rounded-lg border border-white/10 bg-[#0b1220]">
            {releases.slice(0, 8).map((release) => (
              <article key={`latest-${release.id}`} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-xl font-bold text-white">{release.title}</h3>
                  <p className="mt-1 text-[#b7c1d2]">{release.artist}</p>
                </div>
                <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#f4a100]">{release.release_date || 'CMG'}</p>
              </article>
            ))}
          </div>
        ) : (
          <div className="rounded-lg border border-white/10 bg-white/[0.03] p-8 text-[#b7c1d2]">
            Latest CMG releases will appear here as the catalogue grows.
          </div>
        )}
      </CMGSection>

      <CMGSection id="about" eyebrow="About" title={site.about_title}>
        <div className="grid gap-8 lg:grid-cols-[1fr_0.7fr]">
          <p className="max-w-4xl text-2xl font-semibold leading-relaxed text-[#b7c1d2]">{site.about_body}</p>
          <div className="rounded-lg border border-[#8a641d] bg-[#f4a100]/10 p-6">
            <Mail className="h-7 w-7 text-[#f4a100]" />
            <p className="mt-5 text-xl font-bold text-white">Contact CMG</p>
            <p className="mt-3 text-[#b7c1d2]">{site.submit_copy}</p>
            <a className="mt-5 inline-block text-lg font-bold text-[#f4a100]" href={`mailto:${site.contact_email}`}>
              {site.contact_email}
            </a>
          </div>
        </div>
      </CMGSection>
    </main>
  );
}
