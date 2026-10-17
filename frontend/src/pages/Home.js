import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { ArrowRight, Check, Music, Play, Radio, Sparkles, Workflow } from 'lucide-react';
import { motion } from 'framer-motion';
import { Button } from '../components/ui/button';
import { AnnouncementBanner } from '../components/AnnouncementBanner';
import { PublicSiteNav } from '../components/PublicSiteNav';
import { SiteFooter } from '../components/SiteFooter';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { publicAPI } from '../lib/api';
import { createBreadcrumbSchema, createOrganizationSchema, createWebSiteSchema } from '../lib/seo';
import { publicTestimonials } from '../lib/publicProof';
import { TRB_DESK_AI_URL } from '../lib/support';

const releaseTiles = [
  { title: "God's Swagger", artist: 'Jaxon West', tone: 'from-electric/55 via-surface-elevated to-background', rotate: '-rotate-6', offset: 'lg:translate-y-16' },
  { title: 'With Your Love', artist: 'Jaxon West', tone: 'from-chart-3/55 via-surface-elevated to-background', rotate: 'rotate-3', offset: 'lg:translate-y-4' },
  { title: 'Jesus Is King', artist: 'Jaxon West', tone: 'from-chart-2/45 via-surface-elevated to-background', rotate: 'rotate-6', offset: 'lg:translate-y-20' },
  { title: 'Holy Ground', artist: 'Jaxon West', tone: 'from-chart-4/55 via-surface-elevated to-background', rotate: '-rotate-3', offset: 'lg:translate-y-10' },
];

const partnerMarks = ['Spotify', 'Apple Music', 'YouTube', 'TikTok', 'Instagram', 'Deezer', 'TIDAL', 'Amazon'];

const platformRows = [
  ['01', 'Distribution', 'Release to 450+ stores, social platforms, video services, and international destinations.'],
  ['02', 'Release Links', 'Generate clean links and pre-save pages around each campaign.'],
  ['03', 'Analytics', 'Monitor streams, sales, audience activity, and catalog movement.'],
  ['04', 'Royalties', 'Track earnings, payouts, splits, and money movement from one account.'],
  ['05', 'Team Workflow', 'Give labels, managers, and collaborators the right view of each release.'],
  ['06', 'Awards', 'Display official TRB milestones and public recognition when artists qualify.'],
  ['07', 'Developer API', 'Connect external workflows, mobile apps, and catalog tools with scoped API access.'],
];

const paths = [
  ['Artists', 'Start with one release and a simple public launch path.', '/signup', 'Start Free'],
  ['Labels', 'Manage releases, branding, rosters, and team visibility.', '/labels', 'Explore Labels'],
  ['Enterprise', 'Move catalogs, connect APIs, and build a private operating layer.', '/book-demo', 'Book Demo'],
];

const productCards = [
  { title: 'Catalog Suite', body: 'Music, smart links, pre-save, and artist surfaces in one release story.', icon: Music },
  { title: 'Workflow Suite', body: 'Review, approvals, support, and team handoffs without scattering the launch.', icon: Workflow },
  { title: 'Audience Suite', body: 'Fan capture, public pages, and campaign signals that stay usable after release day.', icon: Radio },
];

export default function Home() {
  const [newsPosts, setNewsPosts] = useState([]);

  useDocumentMeta({
    title: 'The Record Base | Music Distribution for Artists and Labels',
    description: 'Music distribution for artists, labels, and teams. Release to 450+ platforms, launch smarter campaigns, and manage every release in one place.',
    canonicalPath: '/',
    structuredData: [
      createOrganizationSchema(),
      createWebSiteSchema(),
      createBreadcrumbSchema([{ name: 'Home', path: '/' }]),
    ],
  });

  useEffect(() => {
    const loadNews = async () => {
      try {
        const { data } = await publicAPI.getNewsPosts();
        setNewsPosts(Array.isArray(data) ? data.slice(0, 2) : []);
      } catch (err) {
        console.error('Failed to load news posts:', err);
      }
    };

    loadNews();
  }, []);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <PublicSiteNav
        logoTestId="home-logo"
        extraLinks={[
          { to: '/pricing', label: 'Pricing', testId: 'nav-pricing' },
          { to: '/news', label: 'News', testId: 'nav-news' },
        ]}
      />

      <AnnouncementBanner />

      <section className="relative min-h-[92vh] overflow-hidden border-b border-border pt-28">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,hsl(var(--primary)/0.16),transparent_34%),linear-gradient(180deg,hsl(var(--background))_0%,hsl(var(--background))_48%,hsl(var(--card))_100%)]" />
        <div className="relative mx-auto flex min-h-[78vh] max-w-7xl flex-col items-center justify-center px-4 text-center sm:px-6 lg:px-8">
          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="text-xs font-semibold uppercase tracking-[0.34em] text-muted-foreground"
          >
            Music distribution for artists, labels, and teams
          </motion.p>
          <motion.h1
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.05 }}
            className="mt-6 max-w-5xl font-unbounded text-[clamp(2.35rem,9vw,8.4rem)] font-black leading-[0.9] tracking-normal text-foreground"
            data-testid="hero-title"
          >
            Build your base.
            <span className="block text-muted-foreground">Release everywhere.</span>
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.1 }}
            className="mt-8 max-w-2xl text-base leading-8 text-muted-foreground sm:text-lg"
          >
            Deliver music, manage launches, create links, run video releases, and keep the catalog organized from one clean operating layer.
          </motion.p>
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.15 }}
            className="mt-9 flex flex-col items-center gap-3 sm:flex-row"
          >
            <Link to="/signup" state={{ plan: 'artist' }}>
              <Button size="lg" className="min-w-44 bg-primary text-primary-foreground hover:bg-electric-hover">
                Start Free
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </Link>
            <Link to="/book-demo">
              <Button size="lg" variant="outline" className="min-w-44 border-border bg-secondary text-secondary-foreground hover:bg-muted">
                Book Demo
              </Button>
            </Link>
            <Button asChild size="lg" variant="outline" className="min-w-44 border-electric/35 bg-primary/10 text-foreground hover:bg-primary/20">
              <a href={TRB_DESK_AI_URL} target="_blank" rel="noopener noreferrer">
                <Sparkles className="mr-2 h-4 w-4 text-electric" />
                Ask TRB Desk AI
              </a>
            </Button>
          </motion.div>
        </div>

        <div className="relative mx-auto mt-2 hidden max-w-7xl grid-cols-4 gap-5 px-4 pb-16 sm:px-6 lg:grid lg:px-8">
          {releaseTiles.map((tile) => (
            <div key={tile.title} className={`${tile.rotate} ${tile.offset} overflow-hidden rounded-[28px] border border-border bg-card shadow-[0_35px_90px_rgba(0,0,0,0.55)]`}>
              <div className={`aspect-[4/5] bg-gradient-to-br ${tile.tone} p-5`}>
                <div className="flex h-full flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <span className="rounded-full bg-background/50 px-3 py-1 text-xs text-foreground/70">TRB</span>
                    <Play className="h-5 w-5 text-foreground/70" />
                  </div>
                  <div className="text-left">
                    <p className="text-xs uppercase tracking-[0.24em] text-muted-foreground">{tile.artist}</p>
                    <p className="mt-2 font-unbounded text-2xl text-foreground">{tile.title}</p>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="border-b border-border py-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="text-center text-xs font-semibold uppercase tracking-[0.3em] text-muted-foreground">Deliver to the places fans already listen</p>
          <div className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-4 lg:grid-cols-8">
            {partnerMarks.map((mark) => (
              <div key={mark} className="flex min-h-20 items-center justify-center bg-background px-4 text-center text-sm font-semibold text-muted-foreground">
                {mark}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="border-b border-border py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-[0.78fr_1.22fr] lg:items-start">
            <div className="lg:sticky lg:top-28">
              <p className="text-xs font-semibold uppercase tracking-[0.3em] text-electric">Everything in one platform</p>
              <h2 className="mt-5 font-unbounded text-4xl leading-tight text-foreground sm:text-5xl">
                Fewer tabs.
                <span className="block text-muted-foreground">Cleaner releases.</span>
              </h2>
              <p className="mt-6 max-w-md text-sm leading-7 text-muted-foreground">
                The public page stays simple, but the product underneath still carries delivery, marketing, teams, video, awards, and API access.
              </p>
              <Link to="/product-suite">
                <Button variant="outline" className="mt-7 border-border bg-secondary text-secondary-foreground hover:bg-muted">
                  Explore Product Suite
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </Link>
            </div>

            <div className="rounded-[28px] border border-border bg-card">
              {platformRows.map(([number, title, body]) => (
                <div key={title} className="grid gap-4 border-b border-border px-5 py-7 last:border-b-0 sm:grid-cols-[64px_220px_1fr] sm:px-8">
                  <span className="font-unbounded text-sm text-muted-foreground/45">{number}</span>
                  <h3 className="font-unbounded text-xl text-foreground">{title}</h3>
                  <p className="text-sm leading-7 text-muted-foreground">{body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="border-b border-border py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-5 lg:grid-cols-3">
            {productCards.map((card) => {
              const Icon = card.icon;
              return (
                <div key={card.title} className="rounded-[28px] border border-border bg-card p-7">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-8 font-unbounded text-2xl text-foreground">{card.title}</h3>
                  <p className="mt-4 text-sm leading-7 text-muted-foreground">{card.body}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="border-b border-border py-24">
        <div className="mx-auto grid max-w-7xl gap-12 px-4 sm:px-6 lg:grid-cols-[0.82fr_1.18fr] lg:px-8">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.3em] text-electric">Who it fits</p>
            <h2 className="mt-5 font-unbounded text-4xl leading-tight text-foreground sm:text-5xl">Pick the path that matches your catalog.</h2>
          </div>
          <div className="grid gap-4">
            {paths.map(([label, body, to, cta]) => (
              <Link key={label} to={to} state={label === 'Artists' ? { plan: 'artist' } : undefined} className="group grid gap-4 rounded-[28px] border border-border bg-card p-6 transition-colors hover:border-electric/35 sm:grid-cols-[180px_1fr_auto] sm:items-center">
                <h3 className="font-unbounded text-2xl text-foreground">{label}</h3>
                <p className="text-sm leading-7 text-muted-foreground">{body}</p>
                <span className="inline-flex items-center gap-2 text-sm font-semibold text-electric transition-colors group-hover:text-electric-hover">
                  {cta}
                  <ArrowRight className="h-4 w-4" />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="border-b border-border py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-10 rounded-[28px] border border-electric/25 bg-gradient-to-br from-primary/15 via-card to-card p-8 sm:p-12 lg:grid-cols-[1fr_auto] lg:items-center">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.3em] text-electric">Now live · White-label distribution</p>
              <h2 className="mt-5 font-unbounded text-4xl leading-tight text-foreground sm:text-5xl">Meet DistroGrid.</h2>
              <p className="mt-5 max-w-2xl text-sm leading-7 text-muted-foreground sm:text-base">
                DistroGrid is The Record Base platform for distribution businesses and label teams. Run a branded artist portal on your own domain, review releases with your team, and track delivery from one workspace. API access is available separately for teams building their own experience.
              </p>
            </div>
            <a href="https://distrogrid.therecordbase.com/" className="inline-flex items-center justify-center gap-2 rounded-md bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition-colors hover:bg-electric-hover">
              Explore DistroGrid
              <ArrowRight className="h-4 w-4" />
            </a>
          </div>
        </div>
      </section>

      <section className="border-b border-border py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-5 lg:grid-cols-3">
            {publicTestimonials.map((item) => (
              <div key={item.name} className="rounded-[28px] border border-border bg-card p-7">
                <Sparkles className="h-5 w-5 text-electric" />
                <p className="mt-6 text-xl leading-8 text-foreground">&ldquo;{item.quote}&rdquo;</p>
                <p className="mt-6 text-xs font-semibold uppercase tracking-[0.24em] text-muted-foreground">{item.name} / {item.company}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="border-b border-border py-20">
        <div className="mx-auto grid max-w-7xl gap-5 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
          <Link to="/roadmap" className="group rounded-[28px] border border-border bg-card p-8 transition-colors hover:border-electric/35">
            <p className="text-xs font-semibold uppercase tracking-[0.3em] text-electric">Roadmap</p>
            <h2 className="mt-5 font-unbounded text-3xl text-foreground">See what is shipping next.</h2>
            <p className="mt-4 text-sm leading-7 text-muted-foreground">Release workflow, public surfaces, API tools, and enterprise catalog structure.</p>
            <span className="mt-7 inline-flex items-center gap-2 text-sm font-semibold text-electric group-hover:text-electric-hover">
              View roadmap
              <ArrowRight className="h-4 w-4" />
            </span>
          </Link>

          <div className="rounded-[28px] border border-border bg-card p-8">
            <p className="text-xs font-semibold uppercase tracking-[0.3em] text-electric">Latest</p>
            <h2 className="mt-5 font-unbounded text-3xl text-foreground">News and updates.</h2>
            <div className="mt-6 space-y-4">
              {newsPosts.length > 0 ? newsPosts.map((post) => (
                <Link key={post.id} to={`/news/${post.slug}`} className="block border-t border-border pt-4">
                  <p className="text-sm font-semibold text-foreground">{post.title}</p>
                  <p className="mt-2 line-clamp-2 text-sm leading-6 text-muted-foreground">{post.summary}</p>
                </Link>
              )) : (
                <p className="border-t border-border pt-4 text-sm leading-7 text-muted-foreground">News posts will appear here once the admin team publishes them.</p>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="py-24 text-center">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <p className="text-xs font-semibold uppercase tracking-[0.3em] text-muted-foreground">The Record Base</p>
          <h2 className="mt-5 font-unbounded text-4xl leading-tight text-foreground sm:text-6xl">Ready when the release is.</h2>
          <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link to="/signup" state={{ plan: 'artist' }}>
              <Button size="lg" className="min-w-44 bg-primary text-primary-foreground hover:bg-electric-hover">
                Start Free
              </Button>
            </Link>
            <Link to="/pricing">
              <Button size="lg" variant="outline" className="min-w-44 border-border bg-secondary text-secondary-foreground hover:bg-muted">
                See Pricing
              </Button>
            </Link>
          </div>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
