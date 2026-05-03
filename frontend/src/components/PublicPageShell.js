import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Button } from './ui/button';
import { AnnouncementBanner } from './AnnouncementBanner';
import { PublicSiteNav } from './PublicSiteNav';
import { SiteFooter } from './SiteFooter';

export function PublicPageShell({
  eyebrow,
  title,
  description,
  primaryCta,
  secondaryCta,
  tertiaryLink,
  navLinks = [],
  heroAside,
  children,
}) {
  const allNavLinks = navLinks.filter((item) => item.to !== '/product-suite');

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white">
      <PublicSiteNav
        extraLinks={allNavLinks}
      />

      <AnnouncementBanner />

      <section className="border-b border-white/10 bg-[radial-gradient(circle_at_top,rgba(0,112,243,0.2),transparent_34%),linear-gradient(180deg,rgba(255,255,255,0.04),transparent)]">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 pt-24 pb-16 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:px-8 lg:pt-28 lg:pb-24">
          <div>
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#0070f3]/30 bg-[#0070f3]/15 px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-[#9cc7ff]">
              {eyebrow}
            </div>
            <h1 className="font-unbounded text-4xl font-black tracking-tight sm:text-5xl lg:text-6xl">
              {title}
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-8 text-gray-300">
              {description}
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              {primaryCta && (
                <Link to={primaryCta.to} state={primaryCta.state}>
                  <Button size="lg" className={primaryCta.className || 'bg-[#0070f3] text-white hover:bg-[#328bf6]'}>
                    {primaryCta.label}
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                </Link>
              )}
              {secondaryCta && (
                <Link to={secondaryCta.to} state={secondaryCta.state}>
                  <Button size="lg" variant="outline" className={secondaryCta.className || 'border-white/10 bg-white/5 text-white hover:bg-white/10'}>
                    {secondaryCta.label}
                  </Button>
                </Link>
              )}
            </div>

            {tertiaryLink && (
              <div className="mt-5">
                <Link
                  to={tertiaryLink.to}
                  state={tertiaryLink.state}
                  className="inline-flex items-center gap-2 text-sm text-[#9fc8ff] transition-colors hover:text-white"
                >
                  {tertiaryLink.label}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            )}
          </div>

          <div className="lg:pl-6">
            {heroAside}
          </div>
        </div>
      </section>

      <main>{children}</main>

      <SiteFooter />
    </div>
  );
}
