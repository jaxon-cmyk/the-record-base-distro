import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Clock3, Construction, Radar, Rocket, Sparkles } from 'lucide-react';
import { PublicPageShell } from '../components/PublicPageShell';
import { Button } from '../components/ui/button';
import { publicAPI } from '../lib/api';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { createBreadcrumbSchema } from '../lib/seo';

const statusMeta = {
  shipped: {
    label: 'Shipped',
    icon: CheckCircle2,
    className: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200',
  },
  in_progress: {
    label: 'In progress',
    icon: Construction,
    className: 'border-[#66a8ff]/30 bg-[#0070f3]/15 text-[#c7ddff]',
  },
  planned: {
    label: 'Planned',
    icon: Clock3,
    className: 'border-violet-500/25 bg-violet-500/10 text-violet-200',
  },
  researching: {
    label: 'Researching',
    icon: Radar,
    className: 'border-amber-500/25 bg-amber-500/10 text-amber-200',
  },
};

const statusOrder = ['shipped', 'in_progress', 'planned', 'researching'];

function formatStatus(status) {
  return statusMeta[status]?.label || 'Planned';
}

function RoadmapPreview() {
  return (
    <div className="rounded-3xl border border-white/10 bg-surface p-6 shadow-[0_20px_80px_rgba(0,0,0,0.35)]">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[11px] uppercase tracking-[0.22em] text-[#66a8ff]">Product roadmap</p>
          <h2 className="mt-2 font-unbounded text-2xl text-white">What is live and what is next</h2>
        </div>
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0070f3]/15">
          <Rocket className="h-5 w-5 text-[#66a8ff]" />
        </div>
      </div>
      <div className="mt-6 grid gap-3">
        {[
          ['Live', 'Core release workflow'],
          ['Building', 'Store delivery directory'],
          ['Next', 'Migration center'],
        ].map(([label, value]) => (
          <div key={label} className="flex items-center justify-between rounded-2xl border border-white/10 bg-surface-elevated px-4 py-3">
            <span className="text-xs uppercase tracking-[0.18em] text-gray-500">{label}</span>
            <span className="text-sm font-medium text-gray-100">{value}</span>
          </div>
        ))}
      </div>
      <p className="mt-5 text-sm leading-7 text-gray-400">
        Roadmap entries are managed from the admin panel, so this page can stay honest as the product changes.
      </p>
    </div>
  );
}

export default function Roadmap() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  useDocumentMeta({
    title: 'Public Feature Roadmap | The Record Base',
    description: 'See what is live, what is in progress, and what is planned for The Record Base music distribution tools.',
    canonicalPath: '/roadmap',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Roadmap', path: '/roadmap' },
    ]),
  });

  useEffect(() => {
    let active = true;
    const loadRoadmap = async () => {
      try {
        const { data } = await publicAPI.getRoadmapItems();
        if (active) setItems(Array.isArray(data) ? data : []);
      } catch (err) {
        console.error('Failed to load public roadmap:', err);
        if (active) setItems([]);
      } finally {
        if (active) setLoading(false);
      }
    };

    loadRoadmap();
    return () => {
      active = false;
    };
  }, []);

  const groupedItems = useMemo(() => {
    const groups = {};
    statusOrder.forEach((status) => {
      groups[status] = [];
    });
    items.forEach((item) => {
      const status = statusMeta[item.status] ? item.status : 'planned';
      groups[status].push(item);
    });
    return groups;
  }, [items]);

  const featuredItems = items.filter((item) => item.featured).slice(0, 3);

  return (
    <PublicPageShell
      eyebrow="Public roadmap"
      title={<>See what is live, what is building, and what is coming next.</>}
      description="The Record Base roadmap gives artists, labels, and teams a clearer view of where the platform is headed without hiding the current state behind vague launch language."
      primaryCta={{ to: '/signup', label: 'Start Free', state: { plan: 'artist' } }}
      secondaryCta={{ to: '/stores', label: 'View Store Delivery' }}
      tertiaryLink={{ to: '/product-suite', label: 'Explore the current product suite' }}
      navLinks={[
        { to: '/stores', label: 'Stores' },
        { to: '/pricing', label: 'Pricing' },
        { to: '/contact', label: 'Contact' },
      ]}
      heroAside={<RoadmapPreview />}
    >
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Featured work</p>
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">The product areas getting the most attention.</h2>
          </div>
          <Link to="/book-demo">
            <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
              Talk through the roadmap
              <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </Link>
        </div>

        {loading ? (
          <div className="rounded-3xl border border-white/10 bg-surface p-8 text-sm text-gray-300">Loading roadmap...</div>
        ) : (
          <div className="grid gap-5 md:grid-cols-3">
            {(featuredItems.length ? featuredItems : items.slice(0, 3)).map((item) => {
              const meta = statusMeta[item.status] || statusMeta.planned;
              const Icon = meta.icon;
              return (
                <article key={item.id} className="rounded-3xl border border-white/10 bg-surface p-6">
                  <div className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold ${meta.className}`}>
                    <Icon className="h-3.5 w-3.5" />
                    {formatStatus(item.status)}
                  </div>
                  <h3 className="mt-5 font-unbounded text-xl text-white">{item.title}</h3>
                  <p className="mt-3 text-sm leading-7 text-gray-400">{item.summary}</p>
                  <div className="mt-5 flex flex-wrap gap-2">
                    <span className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-xs text-gray-300">{item.category}</span>
                    {item.target_window && (
                      <span className="rounded-full border border-[#66a8ff]/20 bg-[#0070f3]/10 px-3 py-1 text-xs text-[#c7ddff]">{item.target_window}</span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="border-y border-white/10 bg-white/[0.02]">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="mb-10 max-w-3xl">
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Roadmap board</p>
            <h2 className="mt-2 font-unbounded text-3xl font-black text-white">Grouped by current status.</h2>
            <p className="mt-4 text-sm leading-7 text-gray-400">
              Shipped means the feature is available. In progress means active build work. Planned and researching items are directionally useful, but may change as the platform learns.
            </p>
          </div>

          <div className="grid gap-5 lg:grid-cols-4">
            {statusOrder.map((status) => {
              const meta = statusMeta[status];
              const Icon = meta.icon;
              const groupItems = groupedItems[status] || [];
              return (
                <div key={status} className="rounded-3xl border border-white/10 bg-surface p-5">
                  <div className={`mb-5 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold ${meta.className}`}>
                    <Icon className="h-3.5 w-3.5" />
                    {meta.label}
                  </div>
                  <div className="grid gap-3">
                    {groupItems.length === 0 ? (
                      <p className="rounded-2xl border border-white/10 bg-black/20 px-4 py-4 text-sm text-gray-500">Nothing public here yet.</p>
                    ) : groupItems.map((item) => (
                      <article key={item.id} className="rounded-2xl border border-white/10 bg-surface-elevated p-4">
                        <div className="flex items-start gap-2">
                          <Sparkles className="mt-1 h-4 w-4 text-[#66a8ff]" />
                          <div>
                            <h3 className="font-semibold text-white">{item.title}</h3>
                            <p className="mt-2 text-sm leading-6 text-gray-400">{item.summary}</p>
                            {item.public_note && (
                              <p className="mt-3 text-xs leading-5 text-gray-500">{item.public_note}</p>
                            )}
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </PublicPageShell>
  );
}
