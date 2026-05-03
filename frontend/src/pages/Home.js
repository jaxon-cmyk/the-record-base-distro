import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { Button } from '../components/ui/button';
import { Music, Zap, Shield, Users, ArrowRight, Check, Radio, Sparkles, Workflow } from 'lucide-react';
import { motion } from 'framer-motion';
import { publicAPI } from '../lib/api';
import { AnnouncementBanner } from '../components/AnnouncementBanner';
import { PublicSiteNav } from '../components/PublicSiteNav';
import { SiteFooter } from '../components/SiteFooter';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { createBreadcrumbSchema, createOrganizationSchema, createWebSiteSchema } from '../lib/seo';
import { publicTestimonials, trustBullets, trustStats } from '../lib/publicProof';

const features = [
  {
    icon: Music,
    title: "Distribute Everywhere",
    description: "Get your music on Spotify, Apple Music, YouTube Music, and 150+ platforms worldwide."
  },
  {
    icon: Zap,
    title: "Lightning Fast Releases",
    description: "Release your music with fast, streamlined distribution built for smooth launches."
  },
  {
    icon: Shield,
    title: "Keep 100% Rights",
    description: "You own your music. We never take any ownership of your masters or publishing."
  },
  {
    icon: Users,
    title: "Team Collaboration",
    description: "Invite your team, managers, and collaborators with role-based access control."
  }
];

const stats = [
  { value: "150+", label: "Platforms" },
  { value: "100%", label: "Royalties" },
  { value: "Fast", label: "Distribution" },
  { value: "24/7", label: "Support" }
];

const proofCards = [
  {
    title: 'Release Command Center',
    body: 'See what is ready, what is missing, who needs to approve, and what still needs to go out before release day.',
    icon: Workflow,
  },
  {
    title: 'Artist Mini-Sites',
    body: 'Give each artist a clean public page with their music, links, and a better-looking home base than a plain distributor profile.',
    icon: Music,
  },
  {
    title: 'Fan CRM Lite',
    body: 'Collect pre-saves, keep track of fans, and have something useful to follow up with when the release goes live.',
    icon: Radio,
  },
];

const caseStudies = [
  {
    name: 'Jaxon West',
    result: '“It is simply the best distributor in the business.”',
  },
  {
    name: 'Holy House Records',
    result: '“The Record Base has helped us with all of our releases.”',
  },
  {
    name: 'Mennenga Records',
    result: '“The Record Base helped transfer our releases from DistroKid and save money in the process.”',
  },
];

const comparisonPoints = [
  'Better for labels and teams than a basic upload-only distributor',
  'Artist pages, smart links, and campaign pieces are part of the release, not separate chores',
  'Approvals, status, and team activity stay easier to follow',
];

const platformPills = ['Spotify', 'Apple Music', 'YouTube Music', 'TikTok', 'Amazon Music', 'Deezer'];

const solutionCards = [
  {
    title: 'Artists',
    body: 'Start free, get your music out, and keep the process simple.',
    to: '/artists',
  },
  {
    title: 'Labels',
    body: 'Manage roster releases, branding, and splits without juggling five different tools.',
    to: '/labels',
  },
  {
    title: 'Managers',
    body: 'Keep multiple artists moving without rebuilding the same release process every time.',
    to: '/managers',
  },
];

const suiteCards = [
  {
    title: 'Release Command Center',
    body: 'A single operating view for launch readiness, fan capture, approvals, campaign assets, and release coordination.',
    to: '/features/release-command-center',
    eyebrow: 'Flagship workflow',
  },
  {
    title: 'Smart Links + Pre-Save',
    body: 'Clean public launch surfaces that connect listeners, collect fans, and keep one canonical page for every release.',
    to: '/features/smart-links',
    eyebrow: 'Fan growth',
  },
  {
    title: 'Team Workflow',
    body: 'Shared release visibility, label branding, bulk upload, and team access for manager, label, and enterprise paths.',
    to: '/features/team-workflow',
    eyebrow: 'Roster operations',
  },
];

const suiteLayers = [
  {
    title: 'Launch Layer',
    body: 'Distribution, smart links, and pre-save tools for getting a release out and giving fans one place to go.',
    to: '/features/smart-links',
  },
  {
    title: 'Operations Layer',
    body: 'Release status, approvals, and launch prep for teams that need more control.',
    to: '/features/release-command-center',
  },
  {
    title: 'Team Layer',
    body: 'Branding, roster tools, and team access for labels, managers, and enterprise accounts.',
    to: '/features/team-workflow',
  },
];

const workflowSteps = [
  ['Sign up', 'Start free if you are an artist, or go to pricing if you already know you need a bigger setup.'],
  ['Prepare the release', 'Add the metadata, artwork, credits, and release date before anything goes live.'],
  ['Publish the assets', 'Send fans to smart links, pre-save pages, and public artist pages from the same release.'],
  ['Keep it moving', 'Use the same account to track progress, support the release, and prep the next one.'],
];

export default function Home() {
  const [newsPosts, setNewsPosts] = useState([]);
  useDocumentMeta({
    title: 'The Record Base | Music Distribution',
    description: 'Distribute music, launch smarter releases, and manage label workflows with a public-facing platform built for artists, labels, and managers.',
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

  return (
    <div className="min-h-screen bg-[#0a0a0a]">
      <PublicSiteNav
        logoTestId="home-logo"
        extraLinks={[
          { to: '/artists', label: 'Artists', testId: 'nav-artists' },
          { to: '/news', label: 'News', testId: 'nav-news' },
          { to: '/compare', label: 'Compare', testId: 'nav-compare' },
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
                Get Started
              </Button>
            </Link>
          </div>
        )}
      />

      <AnnouncementBanner />

      {/* Hero Section */}
      <section className="relative pt-32 pb-20 overflow-hidden">
        <div
          className="absolute inset-0 bg-cover bg-center opacity-30"
          style={{
            backgroundImage: 'url(https://static.prod-images.emergentagent.com/jobs/4a129c39-5f53-4086-8e25-9cc60a78911c/images/c1e382282360e5d182b4e65bc7ce70fadfd9f07ae25907922f936e118fe920ce.png)'
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[#0a0a0a]/80 to-[#0a0a0a]" />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >
            <span className="inline-block px-4 py-1 rounded-full bg-[#0070f3]/20 text-[#0070f3] text-sm font-medium mb-6" data-testid="hero-badge">
              Music Distribution Reimagined
            </span>
            <h1 className="font-unbounded text-4xl sm:text-5xl lg:text-6xl font-black text-white tracking-tight mb-6" data-testid="hero-title">
              Your Music.<br />
              <span className="text-[#0070f3]">Your Label.</span><br />
              Everywhere.
            </h1>
            <p className="text-lg sm:text-xl text-gray-400 max-w-2xl mx-auto mb-8">
              Distribute your music to 150+ streaming platforms, keep 100% of your royalties,
              and build your brand with custom label branding.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Link to="/signup" state={{ plan: 'artist' }}>
                <Button
                  size="lg"
                  className="bg-[#0070f3] hover:bg-[#328bf6] text-white px-8 py-6 text-lg glow-blue-hover"
                  data-testid="hero-cta"
                >
                  Start Distributing Free
                  <ArrowRight className="ml-2 w-5 h-5" />
                </Button>
              </Link>
              <Link to="/pricing">
                <Button
                  size="lg"
                  variant="outline"
                  className="border-white/20 text-white hover:bg-white/10 px-8 py-6 text-lg"
                  data-testid="hero-pricing-cta"
                >
                  View Pricing
                </Button>
              </Link>
            </div>
            <div className="mt-5">
              <Link to="/product-suite" className="inline-flex items-center gap-2 text-sm text-[#9fc8ff] hover:text-white transition-colors">
                Explore Product Suite
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </motion.div>

          <motion.div 
            className="grid grid-cols-2 md:grid-cols-4 gap-8 mt-20"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.2 }}
          >
            {stats.map((stat, i) => (
              <div key={i} className="text-center" data-testid={`stat-${i}`}>
                <div className="text-3xl sm:text-4xl font-unbounded font-bold text-[#0070f3]">
                  {stat.value}
                </div>
                <div className="text-sm text-gray-400 mt-1">{stat.label}</div>
              </div>
            ))}
          </motion.div>
        </div>
      </section>

      {/* Features Section */}
      <section className="py-8 border-y border-white/10 bg-white/[0.02]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4">
            {trustBullets.map((signal) => (
              <div key={signal} className="rounded-lg border border-white/10 bg-surface-elevated px-4 py-4 text-sm text-gray-300">
                <span className="text-[#66a8ff] mr-2">✓</span>
                {signal}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-20 border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between mb-10">
            <div>
              <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff] mb-3">Social Proof</p>
              <h2 className="font-unbounded text-3xl sm:text-4xl text-white">Proof that feels real on first visit.</h2>
              <p className="text-gray-400 max-w-3xl mt-4">
                These quotes and trust signals make the public site feel more credible for artists, labels, and enterprise teams who are comparing options online.
              </p>
            </div>
            <Link to="/case-studies">
              <Button variant="outline" className="border-white/10 text-white hover:bg-white/10">
                View Case Studies
                <ArrowRight className="ml-2 w-4 h-4" />
              </Button>
            </Link>
          </div>

          <div className="grid gap-5 lg:grid-cols-3 mb-8">
            {publicTestimonials.map((item) => (
              <div key={item.name} className="rounded-3xl border border-white/10 bg-surface p-6">
                <p className="text-[11px] uppercase tracking-[0.22em] text-[#66a8ff]">{item.segment}</p>
                <p className="mt-4 text-xl leading-8 text-white">&ldquo;{item.quote}&rdquo;</p>
                <div className="mt-5 text-sm text-gray-400">
                  <div className="font-semibold text-white">{item.name}</div>
                  <div>{item.company}</div>
                </div>
              </div>
            ))}
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {trustStats.map((item) => (
              <div key={item.label} className="rounded-2xl border border-white/10 bg-surface-elevated px-5 py-5">
                <div className="font-unbounded text-2xl text-white">{item.value}</div>
                <div className="mt-1 text-xs uppercase tracking-[0.18em] text-gray-500">{item.label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-20 border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between mb-10">
            <div>
              <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff] mb-3">Product Suite</p>
              <h2 className="font-unbounded text-3xl sm:text-4xl text-white">Three parts of the product matter most.</h2>
              <p className="text-gray-400 max-w-3xl mt-4">
                Most people do not need a long product tour. They just need to know what helps them release, what helps them stay organized, and what helps a team work together.
              </p>
            </div>
            <Link to="/product-suite">
              <Button variant="outline" className="border-white/10 text-white hover:bg-white/10">
                View Product Suite
                <ArrowRight className="ml-2 w-4 h-4" />
              </Button>
            </Link>
          </div>

          <div className="grid gap-5 lg:grid-cols-3 mb-16">
            {suiteLayers.map((layer) => (
              <Link key={layer.title} to={layer.to} className="group rounded-3xl border border-white/10 bg-surface p-6 transition-colors hover:border-[#0070f3]/40">
                <p className="text-[11px] uppercase tracking-[0.24em] text-[#66a8ff] mb-3">{layer.title}</p>
                <p className="text-gray-300 leading-7">{layer.body}</p>
                <div className="mt-5 inline-flex items-center gap-2 text-sm font-medium text-[#66a8ff] transition-colors group-hover:text-white">
                  Explore the layer
                  <ArrowRight className="w-4 h-4" />
                </div>
              </Link>
            ))}
          </div>

          <div className="grid gap-6 lg:grid-cols-[1.02fr_0.98fr] mb-12">
            <div className="grid gap-4">
              {suiteCards.map((card) => (
                <Link key={card.title} to={card.to} className="group rounded-2xl border border-white/10 bg-surface p-6 transition-colors hover:border-[#0070f3]/40">
                  <div className="text-[11px] uppercase tracking-[0.24em] text-[#66a8ff] mb-3">{card.eyebrow}</div>
                  <h3 className="font-unbounded text-2xl text-white">{card.title}</h3>
                  <p className="text-gray-400 leading-7 mt-3">{card.body}</p>
                  <div className="mt-5 inline-flex items-center gap-2 text-sm font-medium text-[#66a8ff] transition-colors group-hover:text-white">
                    Explore the feature
                    <ArrowRight className="w-4 h-4" />
                  </div>
                </Link>
              ))}
            </div>
            <div className="rounded-3xl border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(0,112,243,0.18),rgba(10,10,10,0.96)_60%)] p-8">
              <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff] mb-3">Why it works</p>
              <h3 className="font-unbounded text-3xl text-white mb-4">People trust what they can understand quickly.</h3>
              <p className="text-gray-400 leading-7 mb-6">
                When the site shows what the product actually does, the pitch gets simpler. Upload the release, get the links out, keep the team aligned, and move on to the next drop.
              </p>
              <div className="space-y-3">
                {[
                  'You can see the release tools before you ever sign in.',
                  'Labels can tell right away that this is not built for solo uploads only.',
                  'Pricing makes more sense when each upgrade maps to a real use case.',
                ].map((item) => (
                  <div key={item} className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-4 text-sm text-gray-200">
                    <Check className="w-4 h-4 text-[#66a8ff] inline mr-2" />
                    {item}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between mb-10">
            <div>
              <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff] mb-3">Who it&apos;s for</p>
              <h2 className="font-unbounded text-3xl sm:text-4xl text-white">Three entry points, one product.</h2>
            </div>
            <Link to="/compare">
              <Button variant="outline" className="border-white/10 text-white hover:bg-white/10">
                Compare the workflows
                <ArrowRight className="ml-2 w-4 h-4" />
              </Button>
            </Link>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            {solutionCards.map((card) => (
              <Link key={card.title} to={card.to} className="group rounded-2xl border border-white/10 bg-surface p-6 transition-colors hover:border-[#0070f3]/40">
                <div className="text-[11px] uppercase tracking-[0.24em] text-[#66a8ff] mb-3">{card.title}</div>
                <p className="text-gray-300 leading-7">{card.body}</p>
                <div className="mt-5 inline-flex items-center gap-2 text-sm font-medium text-[#66a8ff] transition-colors group-hover:text-white">
                  Explore the page
                  <ArrowRight className="w-4 h-4" />
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="py-20 border-y border-white/10 bg-white/[0.02]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between mb-10">
            <div>
              <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff] mb-3">Latest News</p>
              <h2 className="font-unbounded text-3xl sm:text-4xl text-white">Updates from the team, product, and catalog.</h2>
            </div>
            <Link to="/news">
              <Button variant="outline" className="border-white/10 text-white hover:bg-white/10">
                View All News
                <ArrowRight className="ml-2 w-4 h-4" />
              </Button>
            </Link>
          </div>

          {newsPosts.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-surface p-8 text-gray-400">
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
                  className="group overflow-hidden rounded-2xl border border-white/10 bg-surface"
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
                    <p className="text-[11px] uppercase tracking-[0.24em] text-[#66a8ff] mb-3">{(post.category || 'news').replace(/_/g, ' ')}</p>
                    <h3 className="font-unbounded text-xl text-white mb-3">{post.title}</h3>
                    <p className="text-sm leading-6 text-gray-400 line-clamp-4">{post.summary}</p>
                    <div className="mt-5 flex items-center justify-between gap-3">
                      <span className="text-xs text-gray-500">
                        {post.published_at ? new Date(post.published_at).toLocaleDateString() : ''}
                      </span>
                      <Link to={`/news/${post.slug}`} className="text-sm font-medium text-[#66a8ff] hover:text-white transition-colors">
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

      {/* Features Section */}
      <section className="py-20 relative">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="font-unbounded text-3xl sm:text-4xl font-bold text-white mb-4" data-testid="features-title">
              Everything You Need to Succeed
            </h2>
            <p className="text-gray-400 max-w-2xl mx-auto">
              Professional music distribution with all the tools to grow your career.
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
            {features.map((feature, i) => {
              const Icon = feature.icon;
              return (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4, delay: i * 0.1 }}
                  viewport={{ once: true }}
                  className="p-6 rounded-lg bg-surface border border-white/10 hover:border-[#0070f3]/50 transition-colors"
                  data-testid={`feature-${i}`}
                >
                  <div className="w-12 h-12 rounded-lg bg-[#0070f3]/20 flex items-center justify-center mb-4">
                    <Icon className="w-6 h-6 text-[#0070f3]" />
                  </div>
                  <h3 className="font-unbounded font-semibold text-white text-lg mb-2">
                    {feature.title}
                  </h3>
                  <p className="text-gray-400 text-sm">
                    {feature.description}
                  </p>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="py-20 border-y border-white/10 bg-white/[0.02]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-[0.95fr_1.05fr] gap-8 items-start">
            <div>
              <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff] mb-4">Why Teams Switch</p>
              <h2 className="font-unbounded text-3xl sm:text-4xl text-white mb-5">Uploading is easy. Everything around it is where teams get stuck.</h2>
              <p className="text-gray-400 max-w-2xl mb-6">
                That is where The Record Base helps. It gives artists and teams a better way to handle release prep, public pages, fan capture, and day-of-launch details.
              </p>
              <div className="space-y-3">
                {comparisonPoints.map((point) => (
                  <div key={point} className="rounded-lg border border-white/10 bg-surface-elevated px-4 py-4 text-gray-200">
                    <Check className="w-4 h-4 text-[#66a8ff] inline mr-2" />
                    {point}
                  </div>
                ))}
              </div>
            </div>
            <div className="grid gap-4">
              {proofCards.map((card) => {
                const Icon = card.icon;
                return (
                  <div key={card.title} className="rounded-2xl border border-white/10 bg-surface p-6">
                    <div className="w-11 h-11 rounded-lg bg-[#0070f3]/15 flex items-center justify-center mb-4">
                      <Icon className="w-5 h-5 text-[#66a8ff]" />
                    </div>
                    <h3 className="font-unbounded text-xl text-white mb-2">{card.title}</h3>
                    <p className="text-gray-400">{card.body}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <section className="py-20 relative overflow-hidden border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-14">
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff] mb-4">How it works</p>
            <h2 className="font-unbounded text-3xl sm:text-4xl text-white mb-4">From signup to release day.</h2>
            <p className="text-gray-400 max-w-2xl mx-auto">The flow is pretty simple. Get the release ready, get the links out, and keep the details from slipping through the cracks.</p>
          </div>
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
            {workflowSteps.map(([title, body], index) => (
              <div key={title} className="rounded-2xl border border-white/10 bg-surface p-6">
                <div className="text-[#66a8ff] font-unbounded text-sm mb-4">0{index + 1}</div>
                <h3 className="font-unbounded text-xl text-white mb-2">{title}</h3>
                <p className="text-gray-400">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-20 relative overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-2 gap-12 items-center">
            <div>
              <h2 className="font-unbounded text-3xl sm:text-4xl font-bold text-white mb-6" data-testid="custom-label-title">
                Your Label Name,
                <br />
                <span className="text-[#0070f3]">Not a generic distributor</span>
              </h2>
              <p className="text-gray-400 mb-8">
                If you run a label, you probably do not want every release to feel like it belongs to the distributor. Branding keeps your name in front and makes the roster look more intentional.
              </p>
              <ul className="space-y-3">
                {[
                  'Custom P-Line & C-Line branding',
                  'Your label name on all platforms',
                  'Professional release metadata',
                  'Team collaboration tools'
                ].map((item, i) => (
                  <li key={i} className="flex items-center gap-3 text-gray-300">
                    <Check className="w-5 h-5 text-[#0070f3]" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <div className="relative">
              <img 
                src="https://static.prod-images.emergentagent.com/jobs/4a129c39-5f53-4086-8e25-9cc60a78911c/images/24636d445dc0af585380e50507aac72006a2df222ec34730bc2235ff4e2741dc.png"
                alt="Vinyl Record"
                className="w-full max-w-md mx-auto"
                data-testid="vinyl-image"
              />
            </div>
          </div>
        </div>
      </section>

      <section className="py-20 border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-14">
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff] mb-4">Proof & Reach</p>
            <h2 className="font-unbounded text-3xl sm:text-4xl text-white mb-4">Broad reach, plus better presentation.</h2>
            <p className="text-gray-400 max-w-2xl mx-auto">
              You still want the big platforms. You also want the release to look organized when fans, artists, managers, and labels touch it.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-3 mb-8">
            {platformPills.map((platform) => (
              <span key={platform} className="rounded-full border border-white/10 bg-surface px-4 py-2 text-sm text-gray-300">
                {platform}
              </span>
            ))}
          </div>
          <div className="grid md:grid-cols-3 gap-5">
            {caseStudies.map((study) => (
              <div key={study.name} className="rounded-2xl border border-white/10 bg-surface p-6">
                <div className="inline-flex items-center gap-2 rounded-full border border-[#0070f3]/20 bg-[#0070f3]/10 px-3 py-1 text-xs text-[#66a8ff] mb-4">
                  <Sparkles className="w-3 h-3" />
                  {study.name}
                </div>
                <p className="text-gray-200">{study.result}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-20 relative">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-14">
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff] mb-4">Next step</p>
            <h2 className="font-unbounded text-3xl sm:text-4xl font-bold text-white mb-4" data-testid="cta-title">
              Pick the path that fits.
            </h2>
            <p className="text-gray-400 max-w-2xl mx-auto">
              Most artists should start free. Labels can go straight to pricing. Bigger teams that need migration or white-label support can book an enterprise demo.
            </p>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            <Link to="/signup" state={{ plan: 'artist' }} className="rounded-2xl border border-white/10 bg-surface p-6 text-left transition-colors hover:border-[#0070f3]/40">
              <p className="text-[11px] uppercase tracking-[0.24em] text-[#66a8ff] mb-3">Artists</p>
              <h3 className="font-unbounded text-xl text-white mb-2">Start free</h3>
              <p className="text-gray-400 text-sm leading-6">Create your account and begin with the free artist path.</p>
            </Link>
            <Link to="/pricing" className="rounded-2xl border border-white/10 bg-surface p-6 text-left transition-colors hover:border-[#0070f3]/40">
              <p className="text-[11px] uppercase tracking-[0.24em] text-[#66a8ff] mb-3">Labels</p>
              <h3 className="font-unbounded text-xl text-white mb-2">See pricing</h3>
              <p className="text-gray-400 text-sm leading-6">Review label, manager, and enterprise options in one place.</p>
            </Link>
            <Link to="/book-demo" className="rounded-2xl border border-white/10 bg-surface p-6 text-left transition-colors hover:border-[#0070f3]/40">
              <p className="text-[11px] uppercase tracking-[0.24em] text-[#66a8ff] mb-3">Enterprises</p>
              <h3 className="font-unbounded text-xl text-white mb-2">Book enterprise demo</h3>
              <p className="text-gray-400 text-sm leading-6">Open the enterprise-only path for migration, onboarding, white-label, and larger roster workflow conversations.</p>
            </Link>
          </div>

          <div className="mt-10 text-center">
            <Link to="/compare">
              <Button variant="outline" className="border-white/10 text-white hover:bg-white/10">
                Compare the workflows
              </Button>
            </Link>
          </div>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
