import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Film, Globe2, Headphones, Music2, RadioTower, Search, Share2, Sparkles } from 'lucide-react';
import { PublicPageShell } from '../components/PublicPageShell';
import { Button } from '../components/ui/button';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { createBreadcrumbSchema } from '../lib/seo';

const storeGroups = [
  {
    title: 'Major streaming',
    description: 'The core services most artists expect to see on release day.',
    icon: Headphones,
    stores: ['Spotify', 'Apple Music', 'YouTube Music', 'Amazon Music', 'Deezer', 'TIDAL', 'Pandora', 'SoundCloud'],
  },
  {
    title: 'Social and creator platforms',
    description: 'Short-form, social, and UGC surfaces where music discovery often starts.',
    icon: Share2,
    stores: ['TikTok', 'Instagram', 'Facebook', 'YouTube', 'Snapchat', 'CapCut', 'Twitch', 'Triller'],
  },
  {
    title: 'Discovery and identification',
    description: 'Places that help listeners find, identify, save, and return to songs.',
    icon: Search,
    stores: ['Shazam', 'Musixmatch', 'Genius', 'Last.fm', 'Gracenote', 'Jaxsta', 'MusicBrainz', 'LyricFind'],
  },
  {
    title: 'International platforms',
    description: 'Regional services that make global delivery feel less US-only.',
    icon: Globe2,
    stores: ['Boomplay', 'Audiomack', 'Anghami', 'JioSaavn', 'Wynk', 'Tencent Music', 'NetEase Cloud Music', 'Melon'],
  },
  {
    title: 'DJ, dance, and specialty',
    description: 'Specialist destinations for electronic, DJ, and scene-specific catalogs.',
    icon: RadioTower,
    stores: ['Beatport', 'Beatsource', 'Traxsource', 'Juno Download', 'Qobuz', '7digital', 'KKBOX', 'Napster'],
  },
  {
    title: 'Video and visual releases',
    description: 'Surfaces for teams using TRB Video and channel-oriented rollout paths.',
    icon: Film,
    stores: ['YouTube', 'YouTube Music', 'Vevo workflow', 'Facebook Video', 'Instagram Reels', 'TikTok video', 'Apple Music video', 'TIDAL video'],
  },
];

const deliveryNotes = [
  'Store availability can vary by release type, territory, content policy, and partner requirements.',
  'Some platforms require extra review, channel setup, artist verification, or eligibility checks.',
  'Final delivery eligibility is confirmed during release review before distribution.',
];

function StoresPreview() {
  return (
    <div className="rounded-3xl border border-white/10 bg-surface p-6 shadow-[0_20px_80px_rgba(0,0,0,0.35)]">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[11px] uppercase tracking-[0.22em] text-[#66a8ff]">Delivery network</p>
          <h2 className="mt-2 font-unbounded text-2xl text-white">Music, social, video, and global DSPs</h2>
        </div>
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0070f3]/15">
          <Music2 className="h-5 w-5 text-[#66a8ff]" />
        </div>
      </div>
      <div className="mt-6 grid grid-cols-2 gap-3">
        {['Spotify', 'Apple Music', 'TikTok', 'YouTube', 'Shazam', 'Beatport'].map((store) => (
          <div key={store} className="rounded-2xl border border-white/10 bg-surface-elevated px-4 py-3 text-sm font-medium text-gray-100">
            {store}
          </div>
        ))}
      </div>
      <div className="mt-5 rounded-2xl border border-[#66a8ff]/20 bg-[#0070f3]/10 p-4 text-sm leading-6 text-[#d8e9ff]">
        TRB supports delivery to 450+ platforms through its distribution workflow.
      </div>
    </div>
  );
}

export default function Stores() {
  useDocumentMeta({
    title: 'Store and DSP Delivery List | The Record Base',
    description: 'See the major music, social, video, international, and specialty platforms supported by The Record Base distribution.',
    canonicalPath: '/stores',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Stores', path: '/stores' },
    ]),
  });

  return (
    <PublicPageShell
      eyebrow="Store delivery"
      title={<>Release to the major music, social, video, and global platforms.</>}
      description="The Record Base is built to make delivery feel clear before you upload. This page shows the kinds of DSPs and partner surfaces your release can reach through the distribution workflow."
      primaryCta={{ to: '/signup', label: 'Start Free', state: { plan: 'artist' } }}
      secondaryCta={{ to: '/roadmap', label: 'View Roadmap' }}
      tertiaryLink={{ to: '/how-distribution-works', label: 'Learn how distribution works' }}
      navLinks={[
        { to: '/roadmap', label: 'Roadmap' },
        { to: '/pricing', label: 'Pricing' },
        { to: '/contact', label: 'Contact' },
      ]}
      heroAside={<StoresPreview />}
    >
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mb-10 max-w-3xl">
          <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">DSP directory</p>
          <h2 className="mt-2 font-unbounded text-3xl font-black text-white">A clearer map of where your release can go.</h2>
          <p className="mt-4 text-sm leading-7 text-gray-400">
            This is not every single partner in the network. It is the practical overview most artists and labels want before choosing a distributor.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {storeGroups.map((group) => {
            const Icon = group.icon;
            return (
              <article key={group.title} className="rounded-3xl border border-white/10 bg-surface p-6">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#66a8ff]/20 bg-[#0070f3]/10">
                  <Icon className="h-5 w-5 text-[#66a8ff]" />
                </div>
                <h3 className="mt-5 font-unbounded text-xl text-white">{group.title}</h3>
                <p className="mt-3 text-sm leading-7 text-gray-400">{group.description}</p>
                <div className="mt-5 flex flex-wrap gap-2">
                  {group.stores.map((store) => (
                    <span key={store} className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-xs text-gray-200">
                      {store}
                    </span>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="border-y border-white/10 bg-white/[0.02]">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-16 sm:px-6 lg:grid-cols-[0.9fr_1.1fr] lg:px-8">
          <div>
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Before delivery</p>
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Store delivery still depends on the release being ready.</h2>
            <p className="mt-4 text-sm leading-7 text-gray-400">
              The platform list matters, but clean metadata, artwork, rights, credits, and timing are what help a release move through review without avoidable delays.
            </p>
          </div>

          <div className="grid gap-3">
            {deliveryNotes.map((note) => (
              <div key={note} className="flex items-start gap-3 rounded-2xl border border-white/10 bg-surface p-4">
                <CheckCircle2 className="mt-0.5 h-5 w-5 text-emerald-300" />
                <p className="text-sm leading-6 text-gray-300">{note}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(0,112,243,0.18),rgba(10,10,10,0.96)_58%)] p-8 sm:p-10">
          <div className="grid gap-8 lg:grid-cols-[1fr_auto] lg:items-center">
            <div>
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#66a8ff]/25 bg-[#0070f3]/10 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#c7ddff]">
                <Sparkles className="h-3.5 w-3.5" />
                Need a specific store?
              </div>
              <h2 className="font-unbounded text-3xl font-black text-white">Ask before you build the release plan around it.</h2>
              <p className="mt-4 max-w-2xl text-sm leading-7 text-gray-300">
                If a campaign depends on a specific DSP, territory, or video destination, contact the team before release day so eligibility and timing can be checked.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row lg:flex-col">
              <Link to="/contact">
                <Button className="w-full bg-[#0070f3] text-white hover:bg-[#328bf6]">
                  Contact TRB
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </Link>
              <Link to="/pricing">
                <Button variant="outline" className="w-full border-white/10 bg-white/5 text-white hover:bg-white/10">
                  View Plans
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </PublicPageShell>
  );
}
