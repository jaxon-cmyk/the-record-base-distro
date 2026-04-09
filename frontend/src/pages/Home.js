import { Link } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { SiteFooter } from '../components/SiteFooter';
import { Music, Zap, Shield, Users, ArrowRight, Check } from 'lucide-react';
import { motion } from 'framer-motion';

const features = [
  {
    icon: Music,
    title: "Distribute Everywhere",
    description: "Get your music on Spotify, Apple Music, YouTube Music, and 150+ platforms worldwide."
  },
  {
    icon: Zap,
    title: "Lightning Fast Releases",
    description: "Release your music in as fast as 24-48 hours with our streamlined distribution engine."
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
  { value: "24-48h", label: "Release Time" },
  { value: "24/7", label: "Support" }
];

const trustSignals = [
  "Built for independent artists, managers, and labels",
  "Smart links and pre-save pages included",
  "Custom branding on higher-tier workflows",
  "Team access built into the platform itself",
];

export default function Home() {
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
