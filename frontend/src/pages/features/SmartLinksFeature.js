import { Link } from 'react-router-dom';
import { ArrowRight, CalendarClock, Link2, Mail, Radio, Sparkles } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { SmartLinksMockup } from '../../components/ProductMockups';
import { PublicPageShell } from '../../components/PublicPageShell';
import { useDocumentMeta } from '../../components/useDocumentMeta';
import { getProductSuite } from '../../lib/productSuites';
import { createBreadcrumbSchema } from '../../lib/seo';

const navLinks = [
  { to: '/product-suite', label: 'Product Suite' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/compare', label: 'Compare' },
];

const cards = [
  {
    icon: Link2,
    title: 'Smart links that look intentional',
    body: 'Send every listener to one clean launch surface instead of spraying raw platform links everywhere.',
  },
  {
    icon: CalendarClock,
    title: 'Pre-save before release day',
    body: 'Capture intent before the song goes live and keep one canonical launch page ready ahead of time.',
  },
  {
    icon: Mail,
    title: 'Fan capture built in',
    body: 'Turn pre-save traffic into a usable list for release-day follow-up and future campaigns.',
  },
  {
    icon: Radio,
    title: 'Connected to the release workflow',
    body: 'These are not generic landing pages. They are outputs of the same system the team already uses.',
  },
];

export default function SmartLinksFeature() {
  const suite = getProductSuite('marketing');

  useDocumentMeta({
    title: 'Marketing Suite | The Record Base',
    description: 'Launch smart links and pre-save pages that connect to your release workflow, capture fans, and keep the public experience clean.',
    canonicalPath: '/features/smart-links',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Product Suite', path: '/product-suite' },
      { name: 'Smart Links & Pre-Save', path: '/features/smart-links' },
    ]),
  });

  return (
    <PublicPageShell
      eyebrow={suite?.title || 'Marketing Suite'}
      title={<>Marketing Suite turns smart links and pre-save into a professional campaign layer.</>}
      description="Every release needs a clean public page. The Marketing Suite keeps platform routing simple, adds early fan capture, and turns campaign surfaces into a more professional public system."
      primaryCta={{ to: '/pricing', label: 'See Plans With Fan Tools', state: { focusPlan: 'artist' } }}
      secondaryCta={{ to: '/product-suite', label: 'Back To Product Suite' }}
      tertiaryLink={{ to: '/features/team-workflow', label: 'See Team Workflow next' }}
      navLinks={navLinks}
      heroAside={<SmartLinksMockup />}
    >
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
          {cards.map((card) => {
            const Icon = card.icon;
            return (
              <div key={card.title} className="rounded-3xl border border-white/10 bg-surface p-6">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0070f3]/15">
                  <Icon className="h-5 w-5 text-[#66a8ff]" />
                </div>
                <h3 className="mt-5 font-unbounded text-xl text-white">{card.title}</h3>
                <p className="mt-3 text-sm leading-7 text-gray-400">{card.body}</p>
              </div>
            );
          })}
        </div>
      </section>

      <section className="border-y border-white/10 bg-white/[0.02]">
        <div className="mx-auto grid max-w-7xl gap-6 px-4 py-16 sm:px-6 lg:grid-cols-[1fr_1fr] lg:px-8">
          <div className="rounded-3xl border border-white/10 bg-surface p-6">
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">What changes publicly</p>
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">The launch looks bigger and more polished.</h2>
            <p className="mt-4 text-sm leading-7 text-gray-400">
              This is one of the easiest places to improve perception fast, because fans, partners, and artists all see it directly.
            </p>
          </div>
          <div className="grid gap-4">
            {[
              'One launch URL instead of manual platform-by-platform routing.',
              'Pre-save capture becomes part of the same campaign stack.',
              'The product story moves from distribution to release marketing system.',
            ].map((item) => (
              <div key={item} className="rounded-2xl border border-white/10 bg-surface p-5 text-sm leading-7 text-gray-200">
                <Sparkles className="mb-3 h-4 w-4 text-[#66a8ff]" />
                {item}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(0,112,243,0.2),rgba(10,10,10,0.96)_60%)] p-8 sm:p-10">
          <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Next in the suite</p>
          <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Add the team layer when the workflow grows.</h2>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-gray-300">
            Smart links and pre-save are the public side of the release. Team workflow adds the internal operating layer behind it.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link to="/features/team-workflow">
              <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                Explore Team Workflow
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </Link>
            <Link to="/pricing" state={{ focusPlan: 'label' }}>
              <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                See Label And Enterprise
              </Button>
            </Link>
          </div>
        </div>
      </section>
    </PublicPageShell>
  );
}
