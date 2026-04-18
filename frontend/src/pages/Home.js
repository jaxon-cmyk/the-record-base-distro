import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { Button } from '../components/ui/button';
import { SiteFooter } from '../components/SiteFooter';
import { Music, Zap, Shield, Users, ArrowRight, Check, Radio, Sparkles, Workflow } from 'lucide-react';
import { motion } from 'framer-motion';
import { publicAPI } from '../lib/api';
import { AnnouncementBanner } from '../components/AnnouncementBanner';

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

const trustSignals = [
  "Built for independent artists, managers, and labels",
  "Smart links and pre-save pages included",
  "Custom branding on higher-tier workflows",
  "Team access built into the platform itself",
];

const proofCards = [
  {
    title: 'Release Command Center',
    body: 'Each release gets a single operating view for readiness, fan capture, links, campaign copy, splits, and team activity.',
    icon: Workflow,
  },
  {
    title: 'Artist Mini-Sites',
    body: 'Give each artist a clean public page with releases, links, roster context, and a stronger label presentation.',
    icon: Music,
  },
  {
    title: 'Fan CRM Lite',
    body: 'Turn pre-save signups into a usable audience list with notes, tags, and release-day follow-up.',
    icon: Radio,
  },
];

const caseStudies = [
  {
    name: 'Label Ops',
    result: 'One command center replaces scattered docs, chat threads, and status questions.',
  },
  {
    name: 'Artist Growth',
    result: 'Pre-save capture, smart links, campaign kits, and public artist pages create one tighter launch loop.',
  },
  {
    name: 'Roster Teams',
    result: 'Managers and label owners finally get shared workflow instead of juggling separate artist accounts.',
  },
];

const comparisonPoints = [
  'Built for branded roster operations, not just one-off uploads',
  'Public artist pages and campaign assets included in the workspace flow',
  'Team activity, approvals, and readiness tracking in one product',
];

export default function Home() {
  const [newsPosts, setNewsPosts] = useState([]);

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
      {/* Navigation */}
      <nav className="fixed top-0 left-0 right-0 z-50 glass border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <Link to="/" className="flex items-center gap-2" data-testid="home-logo">
              <div className="w-8 h-8 rounded bg-[#0070f3] flex items-center justify-center">
                <Music className="w-5 h-5 text-white" />
              </div>
              <span className="font-unbounded font-bold text-white text-lg">
                The Record Base
              </span>
            </Link>
            <div className="flex items-center gap-4">
              <Link to="/news">
                <Button variant="ghost" className="text-gray-300 hover:text-white" data-testid="nav-news">
                  News
                </Button>
              </Link>
              <Link to="/pricing">
                <Button variant="ghost" className="text-gray-300 hover:text-white" data-testid="nav-pricing">
                  Pricing
                </Button>
              </Link>
              <Link to="/login">
                <Button variant="ghost" className="text-gray-300 hover:text-white" data-testid="nav-login">
                  Login
                </Button>
              </Link>
              <Link to="/signup">
                <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white" data-testid="nav-signup">
                  Get Started
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </nav>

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
              <Link to="/signup">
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
              <Link to="/music-note-badge" className="inline-flex items-center gap-2 text-sm text-[#9fc8ff] hover:text-white transition-colors">
                Check Music Note badge eligibility
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </motion.div>

          {/* Stats */}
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
            {trustSignals.map((signal) => (
              <div key={signal} className="rounded-lg border border-white/10 bg-surface-elevated px-4 py-4 text-sm text-gray-300">
                <span className="text-[#66a8ff] mr-2">✓</span>
                {signal}
              </div>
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
              <h2 className="font-unbounded text-3xl sm:text-4xl text-white mb-5">The product now sells the workflow, not just the distribution.</h2>
              <p className="text-gray-400 max-w-2xl mb-6">
                The strongest difference is operational clarity: release readiness, public artist presentation, fan capture, campaign packaging, and collaboration all live in the same place.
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

      <section className="py-20 relative overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-14">
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff] mb-4">Visual Workflow</p>
            <h2 className="font-unbounded text-3xl sm:text-4xl text-white mb-4">From roster setup to release day.</h2>
            <p className="text-gray-400 max-w-2xl mx-auto">A tighter sequence for artists, managers, and label teams.</p>
          </div>
          <div className="grid md:grid-cols-3 gap-5">
            {[
              ['Build Artist Profiles', 'Create public-ready artist pages with links, tags, and roster notes.'],
              ['Launch From Command Center', 'Track readiness, campaign assets, fan signups, and team activity per release.'],
              ['Turn Attention Into Retention', 'Tag fans, export campaign kits, and follow up on release day with a cleaner CRM loop.'],
            ].map(([title, body], index) => (
              <div key={title} className="rounded-2xl border border-white/10 bg-surface p-6">
                <div className="text-[#66a8ff] font-unbounded text-sm mb-4">0{index + 1}</div>
                <h3 className="font-unbounded text-xl text-white mb-2">{title}</h3>
                <p className="text-gray-400">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Vinyl Section */}
      <section className="py-20 relative overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-2 gap-12 items-center">
            <div>
              <h2 className="font-unbounded text-3xl sm:text-4xl font-bold text-white mb-6" data-testid="custom-label-title">
                Your Custom Label,<br />
                <span className="text-[#0070f3]">Your Brand</span>
              </h2>
              <p className="text-gray-400 mb-8">
                Stand out on YouTube and streaming platforms with your own label name. 
                Your releases will show "Provided to YouTube by [Your Label Name]" – 
                not some generic distributor.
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
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff] mb-4">Proof & Demo</p>
            <h2 className="font-unbounded text-3xl sm:text-4xl text-white mb-4">A stronger story for artists and labels evaluating the switch.</h2>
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

      {/* CTA Section */}
      <section className="py-20 relative">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="font-unbounded text-3xl sm:text-4xl font-bold text-white mb-6" data-testid="cta-title">
            Ready to Release Your Music?
          </h2>
          <p className="text-gray-400 mb-8 max-w-2xl mx-auto">
            Join thousands of artists who trust The Record Base for their music distribution.
          </p>
          <Link to="/signup">
            <Button 
              size="lg" 
              className="bg-[#0070f3] hover:bg-[#328bf6] text-white px-8 py-6 text-lg glow-blue animate-pulse-glow"
              data-testid="final-cta"
            >
              Get Started Now
              <ArrowRight className="ml-2 w-5 h-5" />
            </Button>
          </Link>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
