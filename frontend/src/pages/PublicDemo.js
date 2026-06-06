import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  BarChart3,
  CalendarClock,
  Check,
  Copy,
  DollarSign,
  ExternalLink,
  Link2,
  Lock,
  Mail,
  Music2,
  Radio,
  Send,
  Sparkles,
  Users2,
  Workflow,
} from 'lucide-react';
import { Button } from '../components/ui/button';
import { StableResponsiveContainer } from '../components/StableResponsiveContainer';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { Progress } from '../components/ui/progress';
import { PublicSiteNav } from '../components/PublicSiteNav';
import { SiteFooter } from '../components/SiteFooter';
import { AnnouncementBanner } from '../components/AnnouncementBanner';
import { useDocumentMeta } from '../components/useDocumentMeta';
import { useAuth } from '../contexts/AuthContext';
import { createBreadcrumbSchema } from '../lib/seo';
import {
  demoFans,
  demoPlatformData,
  demoReleases,
  demoSmartLinks,
  demoStreamData,
  demoTeam,
} from '../lib/demoData';

const tabs = [
  { key: 'overview', label: 'Overview', icon: BarChart3 },
  { key: 'releases', label: 'Releases', icon: Workflow },
  { key: 'analytics', label: 'Analytics', icon: Radio },
  { key: 'fans', label: 'Fans', icon: Users2 },
  { key: 'links', label: 'Links', icon: Link2 },
  { key: 'team', label: 'Team', icon: Lock },
];

const demoNavLinks = [
  { to: '/product-suite', label: 'Product Suite' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/book-demo', label: 'Book Demo' },
];

const statusTone = {
  Live: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200',
  Scheduled: 'border-[#66a8ff]/30 bg-[#0070f3]/10 text-[#c7ddff]',
  'Action Needed': 'border-amber-500/30 bg-amber-500/10 text-amber-200',
};

function DemoMetric({ label, value, helper, icon: Icon, tone = 'text-[#66a8ff]' }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-surface p-5">
      <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-white/[0.06]">
        <Icon className={`h-5 w-5 ${tone}`} />
      </div>
      <p className="text-sm text-gray-500">{label}</p>
      <p className="mt-1 font-unbounded text-2xl text-white">{value}</p>
      <p className="mt-2 text-sm leading-6 text-gray-400">{helper}</p>
    </div>
  );
}

function DemoAction({ children, onClick, variant = 'outline', className = '' }) {
  return (
    <Button
      type="button"
      variant={variant}
      onClick={onClick}
      className={className || 'border-white/10 bg-white/5 text-white hover:bg-white/10'}
    >
      {children}
    </Button>
  );
}

export default function PublicDemo() {
  const { user, logout } = useAuth();
  const [activeTab, setActiveTab] = useState('overview');
  const [modalAction, setModalAction] = useState('');
  const isCredentialDemo = Boolean(user?.is_demo_account);
  const visibleTabs = useMemo(() => {
    const visibleSectionKeys = isCredentialDemo && Array.isArray(user?.demo_visible_sections) && user.demo_visible_sections.length
      ? user.demo_visible_sections
      : tabs.map((tab) => tab.key);
    return tabs.filter((tab) => visibleSectionKeys.includes(tab.key));
  }, [isCredentialDemo, user?.demo_visible_sections]);

  useDocumentMeta({
    title: 'Public Demo | The Record Base',
    description: 'Preview The Record Base with demo releases, analytics, fan CRM, smart links, and team workflow before creating an account.',
    canonicalPath: '/demo',
    structuredData: createBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Public Demo', path: '/demo' },
    ]),
  });

  const totals = useMemo(() => {
    const streams = demoReleases.reduce((sum, release) => sum + release.streams, 0);
    const earnings = demoReleases.reduce((sum, release) => sum + release.earnings, 0);
    const fans = demoReleases.reduce((sum, release) => sum + release.fans, 0);
    const readiness = Math.round(demoReleases.reduce((sum, release) => sum + release.readiness, 0) / demoReleases.length);
    return { streams, earnings, fans, readiness };
  }, []);

  const openDemoModal = (action) => {
    setModalAction(action);
  };

  useEffect(() => {
    if (!visibleTabs.some((tab) => tab.key === activeTab)) {
      setActiveTab(visibleTabs[0]?.key || 'overview');
    }
  }, [activeTab, visibleTabs]);

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white">
      <PublicSiteNav
        extraLinks={demoNavLinks}
        trailing={(
          <div className="hidden items-center gap-2 md:flex">
            {user && user !== false ? (
              <>
                <span className="max-w-[180px] truncate text-sm text-gray-300">{isCredentialDemo ? 'Demo account' : user.email}</span>
                <Link to="/dashboard">
                  <Button variant="ghost" className="text-gray-300 hover:text-white">Dashboard</Button>
                </Link>
                <Button variant="ghost" onClick={logout} className="text-gray-300 hover:text-white">Logout</Button>
              </>
            ) : (
              <>
                <Link to="/login">
                  <Button variant="ghost" className="text-gray-300 hover:text-white">Login</Button>
                </Link>
                <Link to="/signup" state={{ plan: 'artist' }}>
                  <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">Start Free</Button>
                </Link>
              </>
            )}
          </div>
        )}
        mobileFooter={(
          <div className="grid gap-3">
            {user && user !== false ? (
              <>
                <Link to="/dashboard">
                  <Button variant="outline" className="w-full border-white/10 bg-white/5 text-white hover:bg-white/10">Dashboard</Button>
                </Link>
                <Button variant="outline" onClick={logout} className="w-full border-white/10 bg-white/5 text-white hover:bg-white/10">Logout</Button>
              </>
            ) : (
              <>
                <Link to="/signup" state={{ plan: 'artist' }}>
                  <Button className="w-full bg-[#0070f3] text-white hover:bg-[#328bf6]">Start Free</Button>
                </Link>
                <Link to="/book-demo">
                  <Button variant="outline" className="w-full border-white/10 bg-white/5 text-white hover:bg-white/10">Book Demo</Button>
                </Link>
              </>
            )}
          </div>
        )}
      />
      <AnnouncementBanner />

      <section className="border-b border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(0,112,243,0.25),transparent_32%),linear-gradient(180deg,rgba(255,255,255,0.04),transparent)] pt-24">
        <div className="mx-auto max-w-7xl px-4 pb-10 sm:px-6 lg:px-8">
          <div className="grid gap-8 py-12 lg:grid-cols-[0.85fr_1.15fr] lg:items-end">
            <div>
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#0070f3]/30 bg-[#0070f3]/15 px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-[#9cc7ff]">
                <Sparkles className="h-4 w-4" />
                {isCredentialDemo ? 'Custom demo workspace' : 'Public demo workspace'}
              </div>
              <h1 className="font-unbounded text-4xl font-black tracking-tight sm:text-5xl">
                Preview the release system before signing in.
              </h1>
              <p className="mt-5 max-w-2xl text-lg leading-8 text-gray-300">
                {isCredentialDemo
                  ? 'This demo account is customized by The Record Base team. Explore the enabled areas with safe sample data.'
                  : 'Explore sample releases, analytics, fan capture, smart links, and team workflow with safe demo data. Nothing here touches a real account.'}
              </p>
              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <Link to="/signup" state={{ plan: 'artist' }}>
                  <Button size="lg" className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                    Start With Your Own Release
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                </Link>
                <Link to="/book-demo">
                  <Button size="lg" variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">
                    Book a Guided Walkthrough
                  </Button>
                </Link>
              </div>
            </div>

            <div className="rounded-3xl border border-white/10 bg-surface p-5 shadow-[0_24px_90px_rgba(0,0,0,0.38)]">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] uppercase tracking-[0.24em] text-[#66a8ff]">Demo Snapshot</p>
                  <h2 className="mt-1 font-unbounded text-xl text-white">Roster workspace</h2>
                </div>
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs text-emerald-200">
                  Read-only
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <DemoMetric label="Streams" value={totals.streams.toLocaleString()} helper="Sample monthly activity" icon={Radio} />
                <DemoMetric label="Fan Captures" value={totals.fans.toLocaleString()} helper="Pre-save and smart link signups" icon={Users2} tone="text-emerald-300" />
                <DemoMetric label="Est. Earnings" value={`$${totals.earnings.toFixed(2)}`} helper="Illustrative royalty view" icon={DollarSign} tone="text-amber-300" />
                <DemoMetric label="Readiness" value={`${totals.readiness}%`} helper="Average release completion" icon={Check} tone="text-violet-300" />
              </div>
            </div>
          </div>

          <div className="flex gap-2 overflow-x-auto border-t border-white/10 pt-4">
            {visibleTabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-sm transition-colors ${
                    active
                      ? 'border-[#0070f3]/40 bg-[#0070f3]/20 text-white'
                      : 'border-white/10 bg-white/[0.03] text-gray-300 hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        {activeTab === 'overview' && (
          <div className="grid gap-6 lg:grid-cols-[1.08fr_0.92fr]">
            <section className="rounded-3xl border border-white/10 bg-surface p-6">
              <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-[11px] uppercase tracking-[0.24em] text-[#66a8ff]">Command layer</p>
                  <h2 className="mt-2 font-unbounded text-2xl text-white">Active releases</h2>
                </div>
                <DemoAction onClick={() => openDemoModal('Create release')}>
                  <Music2 className="mr-2 h-4 w-4" />
                  New Release
                </DemoAction>
              </div>
              <div className="grid gap-4">
                {demoReleases.map((release) => (
                  <div key={release.id} className="rounded-2xl border border-white/10 bg-surface-elevated p-5">
                    <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-unbounded text-xl text-white">{release.title}</h3>
                          <span className={`rounded-full border px-3 py-1 text-xs ${statusTone[release.status]}`}>
                            {release.status}
                          </span>
                        </div>
                        <p className="mt-2 text-sm text-gray-400">{release.artists.join(', ')} • {release.type} • {release.releaseDate}</p>
                      </div>
                      <div className="min-w-[180px]">
                        <div className="mb-2 flex items-center justify-between text-xs text-gray-400">
                          <span>Readiness</span>
                          <span>{release.readiness}%</span>
                        </div>
                        <Progress value={release.readiness} className="bg-white/10" />
                      </div>
                    </div>
                    <div className="mt-4 grid gap-2 sm:grid-cols-2">
                      {release.tasks.map((task) => (
                        <div key={task.label} className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm text-gray-300">
                          <span className={`flex h-5 w-5 items-center justify-center rounded-full ${task.done ? 'bg-emerald-500/20 text-emerald-200' : 'bg-amber-500/20 text-amber-200'}`}>
                            {task.done ? <Check className="h-3.5 w-3.5" /> : <CalendarClock className="h-3.5 w-3.5" />}
                          </span>
                          {task.label}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-3xl border border-white/10 bg-surface p-6">
              <p className="text-[11px] uppercase tracking-[0.24em] text-[#66a8ff]">Activity</p>
              <h2 className="mt-2 font-unbounded text-2xl text-white">Streams over time</h2>
              <div className="mt-6 h-72 min-w-0">
                <StableResponsiveContainer>
                  <AreaChart data={demoStreamData}>
                    <defs>
                      <linearGradient id="demoStreams" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#0070f3" stopOpacity={0.36} />
                        <stop offset="95%" stopColor="#0070f3" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#242424" vertical={false} />
                    <XAxis dataKey="label" stroke="#6b7280" fontSize={12} tickLine={false} axisLine={false} />
                    <YAxis stroke="#6b7280" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(value) => Number(value).toLocaleString()} />
                    <ChartTooltip
                      contentStyle={{ backgroundColor: '#11131a', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 12 }}
                      labelStyle={{ color: '#fff' }}
                      formatter={(value) => [Number(value).toLocaleString(), 'Streams']}
                    />
                    <Area type="monotone" dataKey="streams" stroke="#66a8ff" strokeWidth={2} fill="url(#demoStreams)" />
                  </AreaChart>
                </StableResponsiveContainer>
              </div>
            </section>
          </div>
        )}

        {activeTab === 'releases' && (
          <section className="rounded-3xl border border-white/10 bg-surface p-6">
            <div className="mb-6 flex items-center justify-between gap-4">
              <div>
                <p className="text-[11px] uppercase tracking-[0.24em] text-[#66a8ff]">Release command center</p>
                <h2 className="mt-2 font-unbounded text-2xl text-white">What the team sees before launch</h2>
              </div>
              <DemoAction onClick={() => openDemoModal('Export campaign kit')}>
                <ExternalLink className="mr-2 h-4 w-4" />
                Export Kit
              </DemoAction>
            </div>
            <div className="grid gap-5 lg:grid-cols-3">
              {demoReleases.map((release) => (
                <article key={release.id} className="rounded-2xl border border-white/10 bg-surface-elevated p-5">
                  <p className="text-xs uppercase tracking-[0.2em] text-gray-500">{release.type}</p>
                  <h3 className="mt-3 font-unbounded text-xl text-white">{release.title}</h3>
                  <p className="mt-2 text-sm text-gray-400">{release.artists.join(', ')}</p>
                  <div className="mt-5 grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl border border-white/10 bg-black/20 p-3">
                      <p className="text-xs text-gray-500">Streams</p>
                      <p className="mt-1 text-sm font-semibold text-white">{release.streams.toLocaleString()}</p>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-black/20 p-3">
                      <p className="text-xs text-gray-500">Fans</p>
                      <p className="mt-1 text-sm font-semibold text-white">{release.fans.toLocaleString()}</p>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-black/20 p-3">
                      <p className="text-xs text-gray-500">Ready</p>
                      <p className="mt-1 text-sm font-semibold text-white">{release.readiness}%</p>
                    </div>
                  </div>
                  <DemoAction onClick={() => openDemoModal(`Open ${release.title}`)} className="mt-5 w-full border-white/10 bg-white/5 text-white hover:bg-white/10">
                    Open Demo Release
                  </DemoAction>
                </article>
              ))}
            </div>
          </section>
        )}

        {activeTab === 'analytics' && (
          <div className="grid gap-6 lg:grid-cols-[0.95fr_1.05fr]">
            <section className="rounded-3xl border border-white/10 bg-surface p-6">
              <p className="text-[11px] uppercase tracking-[0.24em] text-[#66a8ff]">Platform mix</p>
              <h2 className="mt-2 font-unbounded text-2xl text-white">Where the demo catalog is moving</h2>
              <div className="mt-6 space-y-4">
                {demoPlatformData.map((item) => (
                  <div key={item.platform}>
                    <div className="mb-2 flex items-center justify-between text-sm">
                      <span className="text-gray-300">{item.platform}</span>
                      <span className="text-white">{item.value}%</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-white/10">
                      <div className={`h-full ${item.color}`} style={{ width: `${item.value}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </section>
            <section className="rounded-3xl border border-white/10 bg-surface p-6">
              <p className="text-[11px] uppercase tracking-[0.24em] text-[#66a8ff]">Royalty estimate</p>
              <h2 className="mt-2 font-unbounded text-2xl text-white">Streams and earnings together</h2>
              <div className="mt-6 h-80 min-w-0">
                <StableResponsiveContainer>
                  <AreaChart data={demoStreamData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#242424" vertical={false} />
                    <XAxis dataKey="label" stroke="#6b7280" fontSize={12} tickLine={false} axisLine={false} />
                    <YAxis stroke="#6b7280" fontSize={12} tickLine={false} axisLine={false} />
                    <ChartTooltip contentStyle={{ backgroundColor: '#11131a', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 12 }} />
                    <Area type="monotone" dataKey="earnings" stroke="#fbbf24" strokeWidth={2} fill="#fbbf2433" />
                  </AreaChart>
                </StableResponsiveContainer>
              </div>
            </section>
          </div>
        )}

        {activeTab === 'fans' && (
          <section className="rounded-3xl border border-white/10 bg-surface p-6">
            <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[11px] uppercase tracking-[0.24em] text-[#66a8ff]">Fan CRM</p>
                <h2 className="mt-2 font-unbounded text-2xl text-white">Pre-save and smart link audience</h2>
              </div>
              <DemoAction onClick={() => openDemoModal('Send fan campaign')}>
                <Send className="mr-2 h-4 w-4" />
                Send Campaign
              </DemoAction>
            </div>
            <div className="grid gap-3">
              {demoFans.map((fan) => (
                <div key={fan.email} className="grid gap-3 rounded-2xl border border-white/10 bg-surface-elevated p-4 md:grid-cols-[1fr_0.8fr_0.7fr_auto] md:items-center">
                  <div>
                    <p className="font-medium text-white">{fan.email}</p>
                    <p className="mt-1 text-sm text-gray-400">{fan.release}</p>
                  </div>
                  <p className="text-sm text-gray-300">{fan.source}</p>
                  <span className="w-fit rounded-full border border-[#66a8ff]/30 bg-[#0070f3]/10 px-3 py-1 text-xs text-[#c7ddff]">{fan.status}</span>
                  <div className="flex flex-wrap gap-2">
                    {fan.tags.map((tag) => (
                      <span key={tag} className="rounded-full border border-white/10 bg-black/20 px-2.5 py-1 text-xs text-gray-300">{tag}</span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {activeTab === 'links' && (
          <section className="rounded-3xl border border-white/10 bg-surface p-6">
            <div className="mb-6 flex items-center justify-between gap-4">
              <div>
                <p className="text-[11px] uppercase tracking-[0.24em] text-[#66a8ff]">Smart links</p>
                <h2 className="mt-2 font-unbounded text-2xl text-white">One public link, better fan routing</h2>
              </div>
              <DemoAction onClick={() => openDemoModal('Copy smart link')}>
                <Copy className="mr-2 h-4 w-4" />
                Copy Demo Link
              </DemoAction>
            </div>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              {demoSmartLinks.map((link) => (
                <div key={link.label} className="rounded-2xl border border-white/10 bg-surface-elevated p-5">
                  <p className="text-sm text-gray-400">{link.label}</p>
                  <p className="mt-2 font-unbounded text-2xl text-white">{link.clicks.toLocaleString()}</p>
                  <p className="mt-2 text-sm text-[#9fc8ff]">{link.conversion} conversion</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {activeTab === 'team' && (
          <section className="rounded-3xl border border-white/10 bg-surface p-6">
            <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[11px] uppercase tracking-[0.24em] text-[#66a8ff]">Team workflow</p>
                <h2 className="mt-2 font-unbounded text-2xl text-white">Demo label access map</h2>
              </div>
              <DemoAction onClick={() => openDemoModal('Invite teammate')}>
                <Mail className="mr-2 h-4 w-4" />
                Invite Teammate
              </DemoAction>
            </div>
            <div className="grid gap-4 lg:grid-cols-3">
              {demoTeam.map((member) => (
                <div key={member.name} className="rounded-2xl border border-white/10 bg-surface-elevated p-5">
                  <p className="font-unbounded text-xl text-white">{member.name}</p>
                  <p className="mt-2 text-sm text-gray-400">{member.role}</p>
                  <div className="mt-5 rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-gray-300">{member.access}</div>
                  <p className="mt-4 text-xs uppercase tracking-[0.18em] text-[#66a8ff]">{member.status}</p>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>

      <section className="border-y border-white/10 bg-white/[0.02]">
        <div className="mx-auto grid max-w-7xl gap-6 px-4 py-12 sm:px-6 lg:grid-cols-[1fr_auto] lg:items-center lg:px-8">
          <div>
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Ready to use real releases?</p>
            <h2 className="mt-2 font-unbounded text-3xl text-white">Turn the demo into your own workspace.</h2>
            <p className="mt-3 max-w-2xl text-sm leading-7 text-gray-400">
              The public demo is read-only. Create an account for your own catalog, or book a walkthrough for label and enterprise workflows.
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Link to="/signup" state={{ plan: 'artist' }}>
              <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                Start Free
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </Link>
            <Link to="/pricing">
              <Button variant="outline" className="border-white/10 bg-white/5 text-white hover:bg-white/10">See Pricing</Button>
            </Link>
          </div>
        </div>
      </section>

      <SiteFooter />

      <Dialog open={Boolean(modalAction)} onOpenChange={(open) => !open && setModalAction('')}>
        <DialogContent className="border-white/10 bg-surface text-white">
          <DialogHeader>
            <DialogTitle className="font-unbounded text-xl">Demo action only</DialogTitle>
            <DialogDescription className="text-gray-400">
              {modalAction || 'This action'} uses sample data in the public demo. Create an account to run this on your own releases.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Link to="/signup" state={{ plan: 'artist' }}>
              <Button className="w-full bg-[#0070f3] text-white hover:bg-[#328bf6]">Start Free</Button>
            </Link>
            <Link to="/book-demo">
              <Button variant="outline" className="w-full border-white/10 bg-white/5 text-white hover:bg-white/10">Book Demo</Button>
            </Link>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
