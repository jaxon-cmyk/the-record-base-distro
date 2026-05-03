import { Link } from 'react-router-dom';
import { ArrowRight, Headphones, Mail, Radio, Tags } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { FanCrmMockup } from '../../components/ProductMockups';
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
    icon: Mail,
    title: 'Capture fan intent',
    body: 'Turn pre-save and smart-link traffic into a list you can actually use after release day.',
  },
  {
    icon: Tags,
    title: 'Tag and segment audiences',
    body: 'Keep campaign tags, notes, and audience context attached to the release instead of losing them in spreadsheets.',
  },
  {
    icon: Radio,
    title: 'Build a release-day loop',
    body: 'Move from one-time page visits to follow-up messaging and clearer audience retention.',
  },
  {
    icon: Headphones,
    title: 'Keep fan data inside the product',
    body: 'The audience layer belongs with the release system so marketing never feels disconnected from operations.',
  },
];

const audienceFlow = [
  {
    stage: '01',
    title: 'Capture intent',
    body: 'Fans signal interest through pre-save and smart-link actions before the release is already competing for attention.',
  },
  {
    stage: '02',
    title: 'Organize the audience',
    body: 'Audience tags and release context stay attached to the campaign instead of getting lost after launch week.',
  },
  {
    stage: '03',
    title: 'Follow up with context',
    body: 'The next message, link, or release can reflect what the fan already cared about instead of starting from zero.',
  },
  {
    stage: '04',
    title: 'Build retention loops',
    body: 'Each release strengthens the next one because the product remembers audience behavior over time.',
  },
];

const audienceRoles = [
  {
    role: 'Artist',
    access: 'Understands who engaged with the release instead of only seeing anonymous stream totals later.',
  },
  {
    role: 'Manager',
    access: 'Uses fan intent to coordinate follow-up and keep releases active beyond launch day.',
  },
  {
    role: 'Label',
    access: 'Connects audience growth to roster-level planning instead of treating every campaign as disposable.',
  },
  {
    role: 'Marketing Team',
    access: 'Keeps audience signals inside the same product as links, launches, and release operations.',
  },
];

export default function FanCrmFeature() {
  const suite = getProductSuite('audience');

  useDocumentMeta({
    title: 'Audience Suite | The Record Base',
    description: 'Capture fans from pre-save and smart-link campaigns, organize audience activity, and keep release-day follow-up inside the same system.',
    canonicalPath: '/features/fan-crm',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Product Suite', path: '/product-suite' },
      { name: 'Fan CRM', path: '/features/fan-crm' },
    ]),
  });

  return (
    <PublicPageShell
      eyebrow={suite?.title || 'Audience Suite'}
      title={<>Audience Suite turns launch traffic into a usable audience instead of a forgotten list.</>}
      description="Pre-save and smart links should do more than route fans to stores. The Audience Suite helps labels and artists remember who showed intent, organize follow-up, and strengthen the next campaign."
      primaryCta={{ to: '/pricing', label: 'See Growth And Label Plans', state: { focusPlan: 'growth' } }}
      secondaryCta={{ to: '/product-suite', label: 'Back To Product Suite' }}
      tertiaryLink={{ to: '/features/support-status', label: 'See Support & Status next' }}
      navLinks={navLinks}
      heroAside={<FanCrmMockup />}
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
          <div>
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Why this matters</p>
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Fan capture is one of the most believable reasons to look like a larger product.</h2>
            <p className="mt-4 text-sm leading-7 text-gray-400">
              It bridges public marketing and internal workflow, which makes the suite feel like a system instead of a distributor with a few extra pages.
            </p>
          </div>
          <div className="grid gap-4">
            {[
              'Fans opt in before release day, not just after the song is already live.',
              'Lists, notes, and campaign context stay tied to the same release workflow.',
              'Labels and artists get a clearer reason to return to the product after launch.',
            ].map((item) => (
              <div key={item} className="rounded-2xl border border-white/10 bg-surface p-5 text-sm leading-7 text-gray-200">
                {item}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mb-10 max-w-3xl">
          <p className="suite-kicker">Audience workflow</p>
          <h2 className="mt-3 font-unbounded text-3xl font-black text-white">How a release becomes an audience asset instead of a one-day spike.</h2>
          <p className="mt-4 suite-prose">
            The audience story needs to show a real operating loop. That makes the growth layer feel professional instead of sounding like vague marketing language.
          </p>
        </div>

        <div className="suite-matrix">
          {audienceFlow.map((item) => (
            <div key={item.title} className="suite-card p-6">
              <div className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9fc8ff]">{item.stage}</div>
              <h3 className="mt-3 font-unbounded text-xl text-white">{item.title}</h3>
              <p className="mt-3 text-sm leading-7 text-gray-300">{item.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="border-y border-white/10 bg-white/[0.02]">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-16 sm:px-6 lg:grid-cols-[0.92fr_1.08fr] lg:px-8">
          <div>
            <p className="suite-kicker">Role coverage</p>
            <h2 className="mt-3 font-unbounded text-3xl font-black text-white">Audience growth should be understandable to every team around the release.</h2>
            <p className="mt-4 suite-prose">
              This page now explains who benefits from fan capture so the suite feels more like a working system and less like a marketing add-on.
            </p>
          </div>
          <div className="grid gap-4">
            {audienceRoles.map((item) => (
              <div key={item.role} className="suite-card-soft p-5">
                <div className="flex items-center justify-between gap-4">
                  <h3 className="font-unbounded text-xl text-white">{item.role}</h3>
                  <span className="rounded-full border border-[#0070f3]/20 bg-[#0070f3]/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-[#9fc8ff]">
                    Role
                  </span>
                </div>
                <p className="mt-3 text-sm leading-7 text-gray-300">{item.access}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(0,112,243,0.2),rgba(10,10,10,0.96)_60%)] p-8 sm:p-10">
          <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Next in the suite</p>
          <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Pair audience capture with visible support and service health.</h2>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-gray-300">
            Once the product captures fans and coordinates releases, the next trust layer is showing that support and operations are equally deliberate.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link to="/features/support-status">
              <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                Explore Support & Status
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </Link>
            <Link to="/pricing" state={{ focusPlan: 'label' }}>
              <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                See Team-Ready Plans
              </Button>
            </Link>
          </div>
        </div>
      </section>
    </PublicPageShell>
  );
}
