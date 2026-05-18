import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { ArrowRight, Award, Check, EyeOff, Film, Globe2, Music, Radio, Trophy, Users, Workflow } from 'lucide-react';
import { motion } from 'framer-motion';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { AnnouncementBanner } from '../components/AnnouncementBanner';
import { PublicSiteNav } from '../components/PublicSiteNav';
import { SiteFooter } from '../components/SiteFooter';
import { SuitePreviewMockup } from '../components/ProductMockups';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { publicAPI } from '../lib/api';
import { createBreadcrumbSchema, createOrganizationSchema, createWebSiteSchema } from '../lib/seo';
import { publicTestimonials, trustBullets, trustStats } from '../lib/publicProof';

const awardDisclaimer = 'TRB Awards are independent certifications issued by The Record Base. TRB Awards are not affiliated with RIAA, Spotify, Apple Music, YouTube, Billboard, or any other third-party platform.';

const featureCards = [
  {
    icon: Music,
    title: 'Global music delivery',
    description: 'Release to the major streaming, social, video, and international platforms from one clean workflow.',
  },
  {
    icon: Workflow,
    title: 'Release command center',
    description: 'See launch readiness, approvals, metadata, and public campaign assets before release day arrives.',
  },
  {
    icon: Users,
    title: 'Fan-facing tools',
    description: 'Build smarter public pages, pre-save campaigns, and artist surfaces around every release.',
  },
  {
    icon: Film,
    title: 'TRB Video',
    description: 'Bring music videos into a branded TRB workflow built to feel premium alongside your catalog.',
  },
];

const proofCards = [
  {
    title: 'Release Command Center',
    body: 'See what is ready, what is missing, and what still needs approval before release day.',
    icon: Workflow,
  },
  {
    title: 'Artist Pages + Smart Links',
    body: 'Give each release and artist a cleaner public surface than a generic distributor profile.',
    icon: Music,
  },
  {
    title: 'Fan Capture',
    body: 'Collect pre-saves and audience intent before the song goes live, then keep that momentum usable.',
    icon: Radio,
  },
];

const comparisonPoints = [
  'Better for labels and teams than a basic upload-only distributor',
  'Smart links, artist pages, and release workflow live closer together',
  'Migration help is part of the conversation when larger catalogs need to move',
];

const platformPills = [
  'Spotify',
  'Apple Music',
  'YouTube Music',
  'TikTok',
  'Instagram',
  'Facebook',
  'Amazon Music',
  'Deezer',
  'TIDAL',
  'SoundCloud',
  'Beatport',
  'Boomplay',
  'Audiomack',
  'Pandora',
  'Shazam',
  '450+ more',
];

const trbVideoFeatures = [
  'Video release dashboard',
  'Branded channel presentation',
  'Thumbnail and asset review',
  'Music plus video workflow',
];

const audiencePaths = [
  {
    eyebrow: 'Artists',
    title: 'Start free and keep it simple',
    body: 'Best when you want broad distribution, smarter release pages, and a low-friction first setup.',
    to: '/signup',
    state: { plan: 'artist' },
    cta: 'Start Free',
  },
  {
    eyebrow: 'Labels',
    title: 'Run releases like an actual roster',
    body: 'Best when branding, splits, approvals, and team visibility matter as much as delivery.',
    to: '/labels',
    cta: 'Explore Label Path',
  },
  {
    eyebrow: 'Switchers',
    title: 'Move beyond a basic distributor',
    body: 'Best when your current stack feels fragmented and you need a better migration and workflow story.',
    to: '/why-switch',
    cta: 'Why Teams Switch',
  },
];

const workflowSteps = [
  ['Pick your path', 'Start free as an artist, review pricing for team plans, or book a migration conversation if you already have a catalog.'],
  ['Build the release', 'Add metadata, artwork, credits, and launch details from the same workflow instead of splitting them across tools.'],
  ['Launch the public side', 'Publish smart links, pre-save pages, and artist surfaces without treating them as separate chores.'],
  ['Keep the team aligned', 'Track status, approvals, and support next steps so release day feels organized instead of improvised.'],
];

const awardPlaques = [
  { key: 'first_release_award', title: 'First Release Award', src: '/awards/first_release_award.png', label: 'Milestone award', requirement: 'First approved release sent to distribution through TRB' },
  { key: 'bronze_certified', title: 'Bronze Certified', src: '/awards/bronze_certified.png', label: 'Tier 01', requirement: '1,000 Spotify streams on a release' },
  { key: 'silver_certified', title: 'Silver Certified', src: '/awards/silver_certified.png', label: 'Tier 02', requirement: '5,000 Spotify streams on a release' },
  { key: 'gold_certified', title: 'Gold Certified', src: '/awards/gold_certified.png', label: 'Tier 03', requirement: '25,000 Spotify streams on a release' },
  { key: 'platinum_certified', title: 'Platinum Certified', src: '/awards/platinum_certified.png', label: 'Tier 04', requirement: '100,000 Spotify streams on a release' },
  { key: 'diamond_certified', title: 'Diamond Certified', src: '/awards/diamond_certified.png', label: 'Tier 05', requirement: '500,000 Spotify streams on a release' },
  { key: 'certified_single', title: 'Certified Single', src: '/awards/certified_single.png', label: 'Format award', requirement: '1,000 Spotify streams on a single' },
  { key: 'certified_album', title: 'Certified Album', src: '/awards/certified_album.png', label: 'Format award', requirement: '10,000 Spotify streams on an album/project' },
  { key: 'rising_artist', title: 'Rising Artist', src: '/awards/rising_artist.png', label: 'Artist honor', requirement: 'Selected manually by the TRB awards team' },
  { key: 'independent_artist', title: 'Independent Artist', src: '/awards/independent_artist.png', label: 'Artist honor', requirement: 'Selected manually by the TRB awards team' },
  { key: 'artist_of_the_month', title: 'Artist of the Month', src: '/awards/artist_of_the_month.png', label: 'Artist honor', requirement: 'Selected manually by the TRB awards team' },
];

function getAwardDisplayPath(award) {
  if (!award?.award_display_url) return '/awards/wall';
  try {
    const url = new URL(award.award_display_url, typeof window !== 'undefined' ? window.location.origin : 'https://therecordbase.com');
    return url.pathname || '/awards/wall';
  } catch {
    return '/awards/wall';
  }
}

export default function Home() {
  const [newsPosts, setNewsPosts] = useState([]);
  const [awardShielded, setAwardShielded] = useState(false);
  const [awardSummary, setAwardSummary] = useState({});
  const [awardWall, setAwardWall] = useState({ items: [], disclaimer: '' });

  useDocumentMeta({
    title: 'The Record Base | Music Distribution for Artists and Labels',
    description: 'Music distribution for artists, labels, and teams. Release to 450+ platforms, launch smarter campaigns, and bring music videos into TRB Video.',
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
        setNewsPosts(Array.isArray(data) ? data.slice(0, 3) : []);
      } catch (err) {
        console.error('Failed to load news posts:', err);
      }
    };

    loadNews();
  }, []);

  useEffect(() => {
    const loadAwardSummary = async () => {
      try {
        const { data } = await publicAPI.getArtistAwardSummary();
        const summary = {};
        (data.items || []).forEach((item) => {
          summary[item.key] = item;
        });
        setAwardSummary(summary);
      } catch {
        setAwardSummary({});
      }
    };

    loadAwardSummary();
  }, []);

  useEffect(() => {
    const loadAwardWall = async () => {
      try {
        const { data } = await publicAPI.getFrontPageArtistAwards(3);
        setAwardWall({
          items: Array.isArray(data.items) ? data.items.slice(0, 3) : [],
          disclaimer: data.disclaimer || '',
        });
      } catch {
        setAwardWall({ items: [], disclaimer: '' });
      }
    };

    loadAwardWall();
  }, []);

  useEffect(() => {
    const showShield = () => setAwardShielded(true);
    const hideShield = () => {
      if (!document.hidden) setAwardShielded(false);
    };
    const handleVisibility = () => setAwardShielded(document.hidden);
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

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white">
      <style>{`
        @media print {
          .home-award-showcase { display: none !important; }
          .home-award-print-shield { display: flex !important; }
        }
      `}</style>
      <div className="home-award-print-shield fixed inset-0 z-[100] hidden items-center justify-center bg-black text-center text-white">
        <div>
          <EyeOff className="mx-auto h-10 w-10 text-white/70" />
          <p className="mt-4 text-lg font-semibold">Protected TRB award display</p>
        </div>
      </div>
      <PublicSiteNav
        logoTestId="home-logo"
        extraLinks={[
          { to: '/artists', label: 'For Artists', testId: 'nav-artists' },
          { to: '/labels', label: 'For Labels', testId: 'nav-labels' },
          { to: '/why-switch', label: 'Why Switch', testId: 'nav-why-switch' },
          { to: '/pricing', label: 'Pricing', testId: 'nav-pricing' },
        ]}
        trailing={(
          <div className="hidden items-center gap-2 md:flex">
            <Link to="/login">
              <Button variant="ghost" className="text-gray-300 hover:text-white" data-testid="nav-login">
                Login
              </Button>
            </Link>
            <Link to="/signup" state={{ plan: 'artist' }}>
              <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white" data-testid="nav-signup">
                Start Free
              </Button>
            </Link>
          </div>
        )}
        mobileFooter={(
          <div className="grid gap-3">
            <Link to="/login">
              <Button variant="outline" className="w-full border-white/10 bg-white/5 text-white hover:bg-white/10">
                Login
              </Button>
            </Link>
            <Link to="/signup" state={{ plan: 'artist' }}>
              <Button className="w-full bg-[#0070f3] text-white hover:bg-[#328bf6]">
                Start Free
              </Button>
            </Link>
          </div>
        )}
      />

      <AnnouncementBanner />

      <section className="overflow-hidden border-b border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(0,112,243,0.28),transparent_34%),radial-gradient(circle_at_top_right,rgba(102,168,255,0.12),transparent_26%)] pt-28 pb-20 sm:pt-32">
        <div className="mx-auto grid max-w-7xl gap-12 px-4 sm:px-6 lg:grid-cols-[0.94fr_1.06fr] lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
          >
            <div className="inline-flex items-center gap-2 rounded-full border border-[#0070f3]/30 bg-[#0070f3]/10 px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-[#a6ceff]">
              Music, video, and release workflow
            </div>
            <h1 className="mt-6 font-unbounded text-4xl font-black tracking-tight sm:text-5xl lg:text-6xl" data-testid="hero-title">
              Release everywhere.
              <span className="block text-[#66a8ff]">Build from one base.</span>
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-8 text-gray-300">
              The Record Base helps artists, labels, and teams deliver music to 450+ destinations, manage launches, collect fans, and bring music videos into a branded TRB Video workflow.
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link to="/signup" state={{ plan: 'artist' }}>
                <Button size="lg" className="bg-[#0070f3] px-8 text-white hover:bg-[#328bf6]" data-testid="hero-cta">
                  Start Free
                  <ArrowRight className="ml-2 h-5 w-5" />
                </Button>
              </Link>
              <Link to="/pricing">
                <Button size="lg" variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                  See Pricing
                </Button>
              </Link>
              <Link to="/book-demo">
                <Button size="lg" variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                  Book Demo
                </Button>
              </Link>
            </div>

            <div className="mt-8 grid gap-3 sm:grid-cols-3">
              {[
                '450+ delivery destinations',
                'TRB Video workflow',
                '100% rights stay with you',
              ].map((item) => (
                <div key={item} className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-4 text-sm text-gray-200">
                  <Check className="mr-2 inline h-4 w-4 text-[#66a8ff]" />
                  {item}
                </div>
              ))}
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.08 }}
            className="space-y-4"
          >
            <SuitePreviewMockup />
            <div className="grid gap-4 md:grid-cols-[1fr_0.95fr]">
              <div className="rounded-3xl border border-white/10 bg-surface p-6">
                <p className="text-[11px] uppercase tracking-[0.22em] text-[#66a8ff]">Why people switch</p>
                <p className="mt-4 text-sm leading-7 text-gray-200">
                  The pain usually is not distribution itself. It is the patchwork of links, launch prep, approvals, and public pages around it.
                </p>
              </div>
              <div className="rounded-3xl border border-white/10 bg-surface p-6">
                <p className="text-[11px] uppercase tracking-[0.22em] text-[#66a8ff]">{publicTestimonials[2].segment}</p>
                <p className="mt-4 text-sm leading-7 text-white">&ldquo;{publicTestimonials[2].quote}&rdquo;</p>
                <p className="mt-4 text-xs uppercase tracking-[0.2em] text-gray-500">
                  {publicTestimonials[2].name} • {publicTestimonials[2].company}
                </p>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      <section className="border-b border-white/10 bg-[#080808] py-16">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-[0.78fr_1.22fr] lg:px-8">
          <div>
            <p className="mb-3 inline-flex items-center gap-2 text-sm uppercase tracking-[0.24em] text-[#66a8ff]">
              <Globe2 className="h-4 w-4" />
              Delivery network
            </p>
            <h2 className="font-unbounded text-3xl text-white sm:text-4xl">Top stores first. Hundreds more behind them.</h2>
            <p className="mt-4 text-sm leading-7 text-gray-400">
              Send releases to the places fans already listen, watch, discover, and share music, with broad global coverage behind the familiar names.
            </p>
            <Link to="/how-distribution-works">
              <Button variant="outline" className="mt-6 border-white/10 bg-white/5 text-white hover:bg-white/10">
                How Distribution Works
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </Link>
          </div>
          <div className="rounded-3xl border border-white/10 bg-surface p-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {platformPills.map((platform) => (
                <div key={platform} className="flex min-h-14 items-center justify-center rounded-2xl border border-white/10 bg-black/25 px-3 text-center text-sm font-medium text-white/85">
                  {platform}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="border-b border-white/10 bg-white/[0.02] py-8">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-4 lg:grid-cols-4">
            {trustBullets.map((signal) => (
              <div key={signal} className="rounded-2xl border border-white/10 bg-surface-elevated px-4 py-4 text-sm text-gray-300">
                <span className="mr-2 text-[#66a8ff]">✓</span>
                {signal}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="trb-video" className="border-b border-white/10 py-20">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-[0.9fr_1.1fr] lg:px-8">
          <div>
            <p className="mb-3 inline-flex items-center gap-2 text-sm uppercase tracking-[0.24em] text-[#66a8ff]">
              <Film className="h-4 w-4" />
              TRB Video
            </p>
            <h2 className="font-unbounded text-3xl text-white sm:text-4xl">A video platform that feels like part of your label.</h2>
            <p className="mt-4 text-gray-400">
              TRB Video gives artists and labels a premium video release lane with intake, review, channel presentation, and dashboard visibility beside the music catalog.
            </p>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {trbVideoFeatures.map((feature) => (
                <div key={feature} className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-4 text-sm text-gray-200">
                  <Check className="mr-2 inline h-4 w-4 text-[#66a8ff]" />
                  {feature}
                </div>
              ))}
            </div>
            <Link to="/book-demo">
              <Button className="mt-7 bg-[#0070f3] text-white hover:bg-[#328bf6]">
                Talk About TRB Video
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </Link>
          </div>

          <div className="overflow-hidden rounded-3xl border border-white/10 bg-[radial-gradient(circle_at_top_right,rgba(0,112,243,0.28),transparent_32%),#111318] p-5">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <div>
                <p className="text-xs uppercase tracking-[0.24em] text-[#66a8ff]">Video release</p>
                <h3 className="mt-1 font-unbounded text-xl text-white">TRB Video Dashboard</h3>
              </div>
              <Badge className="border-emerald-400/25 bg-emerald-400/10 text-emerald-200">In Review</Badge>
            </div>
            <div className="mt-5 grid gap-5 md:grid-cols-[1.15fr_0.85fr]">
              <div className="aspect-video rounded-2xl border border-white/10 bg-[linear-gradient(135deg,rgba(0,112,243,0.45),rgba(255,255,255,0.08)_45%,rgba(0,0,0,0.5))] p-4">
                <div className="flex h-full flex-col justify-between rounded-xl border border-white/10 bg-black/35 p-4">
                  <div className="flex items-center justify-between">
                    <span className="rounded-full bg-white/10 px-3 py-1 text-xs text-white/75">4K Master</span>
                    <Film className="h-5 w-5 text-white/70" />
                  </div>
                  <div>
                    <p className="text-sm text-white/60">Artist video premiere</p>
                    <p className="mt-1 font-unbounded text-2xl text-white">Ready for channel review</p>
                  </div>
                </div>
              </div>
              <div className="grid gap-3">
                {['Video asset', 'Thumbnail', 'Metadata', 'Channel setup'].map((item, index) => (
                  <div key={item} className="rounded-2xl border border-white/10 bg-black/25 px-4 py-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm text-white">{item}</span>
                      <span className="text-xs uppercase tracking-[0.18em] text-[#66a8ff]">{index === 3 ? 'Next' : 'Done'}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="home-award-showcase border-b border-white/10 py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-10 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="mb-3 inline-flex items-center gap-2 text-sm uppercase tracking-[0.24em] text-[#66a8ff]">
                <Award className="h-4 w-4" />
                TRB Awards
              </p>
              <h2 className="font-unbounded text-3xl text-white sm:text-4xl">Recognition artists can actually display.</h2>
              <p className="mt-4 max-w-3xl text-gray-400">
                Award plaques are shown publicly as protected previews. Download access is only included in the official award email sent to the recipient.
              </p>
              <p className="mt-3 max-w-3xl text-xs leading-6 text-gray-500">
                {awardDisclaimer}
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Badge className="w-fit border-white/10 bg-white/[0.04] text-white/70">Protected preview</Badge>
              <Link to="/awards/wall">
                <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                  View Award Wall
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </Link>
            </div>
          </div>

          <div className="mb-8 rounded-lg border border-amber-400/20 bg-[radial-gradient(circle_at_top_left,rgba(251,191,36,0.14),transparent_34%),rgba(255,255,255,0.03)] p-5">
            <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
              <div>
                <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-amber-200">
                  <Trophy className="h-4 w-4" />
                  Weekly Award Wall
                </p>
                <h3 className="mt-3 font-unbounded text-2xl text-white">Featured TRB award winners this week.</h3>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-white/60">
                  The public wall automatically features up to 10 public awards each week, sorted by highest honor.
                </p>
              </div>
              <Link to="/awards/wall">
                <Button className="w-fit bg-white text-black hover:bg-white/90">
                  Open Wall
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </Link>
            </div>

            {awardWall.items.length > 0 ? (
              <div className="mt-5 grid gap-4 md:grid-cols-3">
                {awardWall.items.map((award, index) => (
                  <Link key={award.id} to={getAwardDisplayPath(award)} className="group block">
                    <div className="h-full overflow-hidden rounded-md border border-white/10 bg-black/30 transition duration-300 group-hover:-translate-y-1 group-hover:border-amber-200/35">
                      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
                        <Badge className="border-amber-400/30 bg-amber-400/10 text-amber-200">#{index + 1}</Badge>
                        <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/40">Featured</span>
                      </div>
                      <div className="flex h-56 items-center justify-center bg-black/25 p-4">
                        {award.award_image_url ? (
                          <img src={award.award_image_url} alt={award.award_label} loading="lazy" decoding="async" className="max-h-full w-auto object-contain" />
                        ) : (
                          <Award className="h-10 w-10 text-white/25" />
                        )}
                      </div>
                      <div className="p-4">
                        <p className="font-semibold text-white">{award.award_label}</p>
                        <p className="mt-1 text-sm text-white/60">{award.artist_name || 'Artist'}</p>
                        {award.release_title && <p className="mt-1 text-xs text-white/40">{award.release_title}</p>}
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="mt-5 rounded-md border border-white/10 bg-black/25 p-4 text-sm text-white/55">
                No public awards are featured yet this week.
              </div>
            )}
          </div>

          <div className="relative overflow-hidden rounded-lg border border-white/10 bg-[radial-gradient(circle_at_top,rgba(255,255,255,0.12),transparent_34%),#080808] p-4 sm:p-6">
            {awardShielded && (
              <div className="absolute inset-0 z-30 flex items-center justify-center bg-black text-center">
                <div>
                  <EyeOff className="mx-auto h-10 w-10 text-white/70" />
                  <p className="mt-4 text-lg font-semibold">Protected TRB award display</p>
                </div>
              </div>
            )}
            <div className="pointer-events-none absolute inset-0 z-20 grid rotate-[-18deg] select-none grid-cols-2 gap-8 opacity-[0.07] sm:grid-cols-4">
              {Array.from({ length: 24 }).map((_, index) => (
                <span key={index} className="whitespace-nowrap text-xs font-semibold uppercase tracking-[0.24em] text-white">
                  The Record Base Awards
                </span>
              ))}
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {awardPlaques.map((plaque) => {
                const summary = awardSummary[plaque.key] || {};
                const holderCount = Number(summary.holder_count || 0);
                const holderLabel = holderCount === 1 ? '1 person' : `${holderCount.toLocaleString()} people`;
                return (
                  <div key={plaque.title} className="group relative overflow-hidden rounded-md border border-white/10 bg-black/35 p-3 transition duration-300 hover:-translate-y-1 hover:border-white/25 hover:bg-white/[0.04]">
                    <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent opacity-0 transition group-hover:opacity-100" />
                    <div className="flex min-h-[300px] items-center justify-center rounded bg-black/20 px-2 py-3 sm:min-h-[340px] lg:min-h-[280px] xl:min-h-[320px]">
                      <img
	                        src={plaque.src}
	                        alt={`${plaque.title} plaque`}
	                        loading="lazy"
	                        decoding="async"
	                        draggable="false"
                        onContextMenu={(event) => {
                          event.preventDefault();
                          setAwardShielded(true);
                          window.setTimeout(() => setAwardShielded(false), 1200);
                        }}
                        className="max-h-[280px] w-auto select-none object-contain drop-shadow-[0_24px_44px_rgba(0,0,0,0.45)] sm:max-h-[320px] lg:max-h-[260px] xl:max-h-[300px]"
                      />
                    </div>
                    <div className="mt-3 min-h-[148px]">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#66a8ff]/80">{plaque.label}</span>
                        <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-white/65">{holderLabel}</span>
                      </div>
                      <span className="mt-2 block text-sm font-medium leading-snug text-white">{plaque.title}</span>
                      <div className="mt-3 border-t border-white/10 pt-3">
                        <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/35">Requirement</span>
                        <p className="mt-1 text-xs leading-relaxed text-white/65">{summary.requirement || plaque.requirement}</p>
                      </div>
                      <div className="mt-3 flex items-center justify-between gap-3 text-[10px] uppercase tracking-[0.18em] text-white/35">
                        <span>Public count</span>
                        <span>Preview</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <section className="border-b border-white/10 py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-10 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="mb-3 text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Choose your path</p>
              <h2 className="font-unbounded text-3xl text-white sm:text-4xl">The site should make your next click obvious.</h2>
              <p className="mt-4 max-w-3xl text-gray-400">
                Most visitors are trying to figure out whether they should start free, evaluate a label workflow, or switch from a more limited distributor. These are the three paths that matter most.
              </p>
            </div>
            <Link to="/compare">
              <Button variant="outline" className="border-white/10 text-white hover:bg-white/10">
                Compare Options
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </Link>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            {audiencePaths.map((path) => (
              <Link
                key={path.title}
                to={path.to}
                state={path.state}
                className="group rounded-3xl border border-white/10 bg-surface p-6 transition-colors hover:border-[#0070f3]/40"
              >
                <p className="text-[11px] uppercase tracking-[0.24em] text-[#66a8ff]">{path.eyebrow}</p>
                <h3 className="mt-4 font-unbounded text-2xl text-white">{path.title}</h3>
                <p className="mt-3 text-sm leading-7 text-gray-400">{path.body}</p>
                <div className="mt-5 inline-flex items-center gap-2 text-sm font-medium text-[#9fc8ff] transition-colors group-hover:text-white">
                  {path.cta}
                  <ArrowRight className="h-4 w-4" />
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="border-b border-white/10 py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-10 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="mb-3 text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Proof and product</p>
              <h2 className="font-unbounded text-3xl text-white sm:text-4xl">Show what the platform actually helps with.</h2>
              <p className="mt-4 max-w-3xl text-gray-400">
                Better websites convert when the product looks real, the workflow feels understandable, and the trust layer is visible before signup.
              </p>
            </div>
            <Link to="/product-suite">
              <Button variant="outline" className="border-white/10 text-white hover:bg-white/10">
                Explore Product Suite
              </Button>
            </Link>
          </div>

          <div className="grid gap-6 lg:grid-cols-[1.02fr_0.98fr]">
            <div className="grid gap-4">
              {proofCards.map((card) => {
                const Icon = card.icon;
                return (
                  <div key={card.title} className="rounded-3xl border border-white/10 bg-surface p-6">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0070f3]/15">
                      <Icon className="h-5 w-5 text-[#66a8ff]" />
                    </div>
                    <h3 className="mt-5 font-unbounded text-2xl text-white">{card.title}</h3>
                    <p className="mt-3 text-sm leading-7 text-gray-400">{card.body}</p>
                  </div>
                );
              })}
            </div>

            <div className="rounded-3xl border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(0,112,243,0.18),rgba(10,10,10,0.96)_62%)] p-8">
              <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Trust layer</p>
              <h3 className="mt-2 font-unbounded text-3xl text-white">Social proof should reinforce the product story.</h3>
              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                {trustStats.map((item) => (
                  <div key={item.label} className="rounded-2xl border border-white/10 bg-white/[0.04] px-5 py-5">
                    <div className="font-unbounded text-3xl text-white">{item.value}</div>
                    <div className="mt-1 text-xs uppercase tracking-[0.18em] text-gray-500">{item.label}</div>
                  </div>
                ))}
              </div>
              <div className="mt-6 flex flex-wrap gap-3">
                {platformPills.map((platform) => (
                  <span key={platform} className="rounded-full border border-white/10 bg-white/[0.05] px-4 py-2 text-sm text-gray-200">
                    {platform}
                  </span>
                ))}
              </div>
              <div className="mt-6 space-y-3">
                {publicTestimonials.map((item) => (
                  <div key={item.name} className="rounded-2xl border border-white/10 bg-black/20 px-4 py-4">
                    <p className="text-sm leading-7 text-white">&ldquo;{item.quote}&rdquo;</p>
                    <p className="mt-3 text-xs uppercase tracking-[0.18em] text-gray-500">{item.name} • {item.company}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="border-b border-white/10 bg-white/[0.02] py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-10 grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
            <div>
              <p className="mb-3 text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Why teams switch</p>
              <h2 className="font-unbounded text-3xl text-white sm:text-4xl">Uploading is easy. Everything around it is where teams get stuck.</h2>
              <p className="mt-4 text-gray-400">
                That is the real wedge. The Record Base helps when a release starts touching more people, more public surfaces, and more operational details than a basic distributor was built for.
              </p>
              <div className="mt-6 space-y-3">
                {comparisonPoints.map((point) => (
                  <div key={point} className="rounded-2xl border border-white/10 bg-surface px-4 py-4 text-sm text-gray-200">
                    <Check className="mr-2 inline h-4 w-4 text-[#66a8ff]" />
                    {point}
                  </div>
                ))}
              </div>
              <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                <Link to="/why-switch">
                  <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                    See Why Teams Switch
                  </Button>
                </Link>
                <Link to="/distrokid-alternative">
                  <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                    DistroKid Alternative
                  </Button>
                </Link>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              {featureCards.map((feature) => {
                const Icon = feature.icon;
                return (
                  <div key={feature.title} className="rounded-3xl border border-white/10 bg-surface p-6">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0070f3]/15">
                      <Icon className="h-5 w-5 text-[#66a8ff]" />
                    </div>
                    <h3 className="mt-5 font-unbounded text-xl text-white">{feature.title}</h3>
                    <p className="mt-3 text-sm leading-7 text-gray-400">{feature.description}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <section className="border-b border-white/10 py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <p className="mb-4 text-sm uppercase tracking-[0.24em] text-[#66a8ff]">How it works</p>
            <h2 className="font-unbounded text-3xl text-white sm:text-4xl">A cleaner route from signup to release day.</h2>
            <p className="mx-auto mt-4 max-w-2xl text-gray-400">
              The flow should feel simple on the surface and operationally stronger underneath.
            </p>
          </div>
          <div className="mt-12 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
            {workflowSteps.map(([title, body], index) => (
              <div key={title} className="rounded-3xl border border-white/10 bg-surface p-6">
                <div className="font-unbounded text-sm text-[#66a8ff]">0{index + 1}</div>
                <h3 className="mt-4 font-unbounded text-xl text-white">{title}</h3>
                <p className="mt-3 text-sm leading-7 text-gray-400">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="border-b border-white/10 bg-white/[0.02] py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-10 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="mb-3 text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Latest news</p>
              <h2 className="font-unbounded text-3xl text-white sm:text-4xl">Updates from the product, team, and catalog.</h2>
            </div>
            <Link to="/news">
              <Button variant="outline" className="border-white/10 text-white hover:bg-white/10">
                View All News
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </Link>
          </div>

          {newsPosts.length === 0 ? (
            <div className="rounded-3xl border border-white/10 bg-surface p-8 text-gray-400">
              News posts will appear here once the admin team publishes them.
            </div>
          ) : (
            <div className="grid gap-6 md:grid-cols-3">
              {newsPosts.map((post, index) => (
                <motion.article
                  key={post.id}
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, delay: index * 0.08 }}
                  viewport={{ once: true }}
                  className="group overflow-hidden rounded-3xl border border-white/10 bg-surface"
                >
                  {post.cover_image_url ? (
                    <div className="aspect-[16/9] overflow-hidden border-b border-white/10">
                      <img src={post.cover_image_url} alt={post.title} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
                    </div>
                  ) : (
                    <div className="flex aspect-[16/9] items-center justify-center border-b border-white/10 bg-[radial-gradient(circle_at_top,rgba(0,112,243,0.18),rgba(10,10,10,0.92)_70%)]">
                      <span className="font-unbounded text-2xl font-black text-white/60">{post.category?.replace(/_/g, ' ') || 'news'}</span>
                    </div>
                  )}
                  <div className="p-6">
                    <p className="mb-3 text-[11px] uppercase tracking-[0.24em] text-[#66a8ff]">{(post.category || 'news').replace(/_/g, ' ')}</p>
                    <h3 className="font-unbounded text-xl text-white">{post.title}</h3>
                    <p className="mt-3 text-sm leading-6 text-gray-400 line-clamp-4">{post.summary}</p>
                    <div className="mt-5 flex items-center justify-between gap-3">
                      <span className="text-xs text-gray-500">
                        {post.published_at ? new Date(post.published_at).toLocaleDateString() : ''}
                      </span>
                      <Link to={`/news/${post.slug}`} className="text-sm font-medium text-[#66a8ff] transition-colors hover:text-white">
                        Read more
                      </Link>
                    </div>
                  </div>
                </motion.article>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <p className="mb-4 text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Next step</p>
            <h2 className="font-unbounded text-3xl text-white sm:text-4xl">Pick the path that fits your release workload.</h2>
            <p className="mx-auto mt-4 max-w-2xl text-gray-400">
              Most artists should start free. Labels can go straight to pricing. Bigger teams planning a migration can book a focused conversation.
            </p>
          </div>

          <div className="mt-10 grid gap-5 md:grid-cols-3">
            <Link to="/signup" state={{ plan: 'artist' }} className="rounded-3xl border border-white/10 bg-surface p-6 transition-colors hover:border-[#0070f3]/40">
              <p className="text-[11px] uppercase tracking-[0.24em] text-[#66a8ff]">Artists</p>
              <h3 className="mt-4 font-unbounded text-2xl text-white">Start free</h3>
              <p className="mt-3 text-sm leading-7 text-gray-400">Create an account and begin with the artist path.</p>
            </Link>
            <Link to="/pricing" className="rounded-3xl border border-white/10 bg-surface p-6 transition-colors hover:border-[#0070f3]/40">
              <p className="text-[11px] uppercase tracking-[0.24em] text-[#66a8ff]">Labels and managers</p>
              <h3 className="mt-4 font-unbounded text-2xl text-white">See pricing</h3>
              <p className="mt-3 text-sm leading-7 text-gray-400">Review the plans that add team workflow, branding, analytics, and roster support.</p>
            </Link>
            <Link to="/book-demo" className="rounded-3xl border border-white/10 bg-surface p-6 transition-colors hover:border-[#0070f3]/40">
              <p className="text-[11px] uppercase tracking-[0.24em] text-[#66a8ff]">Enterprise</p>
              <h3 className="mt-4 font-unbounded text-2xl text-white">Book a migration call</h3>
              <p className="mt-3 text-sm leading-7 text-gray-400">Talk through larger catalogs, onboarding, private branding, and white-label workflow.</p>
            </Link>
          </div>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
