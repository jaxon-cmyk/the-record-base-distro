import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  CalendarClock,
  CheckCircle2,
  Download,
  Headphones,
  Link2,
  LifeBuoy,
  Mail,
  MessageSquare,
  Radio,
  Send,
  Shield,
  Users2,
  Workflow,
} from 'lucide-react';

const suitePreviewItems = [
  {
    key: 'release-command-center',
    label: 'Release Command Center',
    eyebrow: 'Release Command Center',
    title: 'One view for launch readiness',
    body: 'Monitor campaign assets, team activity, approvals, and fan capture from the same release workspace.',
    metric: '$148,290',
    metricDelta: '+18.4%',
    ctaLabel: 'Open suite page',
    to: '/features/release-command-center',
    chips: ['Smart link live', 'Pre-save collecting fans', 'Split review pending'],
  },
  {
    key: 'smart-links',
    label: 'Smart Links',
    eyebrow: 'Marketing Suite',
    title: 'One launch page for every listener',
    body: 'Route fans to stores, pre-save before release day, and keep a cleaner public campaign surface for every drop.',
    metric: '42.8k',
    metricDelta: 'fans routed',
    ctaLabel: 'Explore smart links',
    to: '/features/smart-links',
    chips: ['Pre-save enabled', 'Platform routing clean', 'Campaign page ready'],
  },
  {
    key: 'pre-save',
    label: 'Pre-Save',
    eyebrow: 'Marketing Suite',
    title: 'Capture intent before the song goes live',
    body: 'Turn early audience interest into a usable release-day list instead of waiting until launch momentum has already passed.',
    metric: '1,284',
    metricDelta: 'fans captured',
    ctaLabel: 'See pre-save flow',
    to: '/features/smart-links',
    chips: ['Spotify connect live', 'Email list building', 'Release-day reminders ready'],
  },
  {
    key: 'team-workflow',
    label: 'Team Workflow',
    eyebrow: 'Roster Suite',
    title: 'Shared workflow for every role on the release',
    body: 'Owners, managers, artists, and viewers work from the same operating model instead of fragmented accounts and handoffs.',
    metric: '4',
    metricDelta: 'roles mapped',
    ctaLabel: 'See team workflow',
    to: '/features/team-workflow',
    chips: ['Owner visibility', 'Manager approvals', 'Viewer access only'],
  },
  {
    key: 'fan-crm',
    label: 'Fan CRM',
    eyebrow: 'Audience Suite',
    title: 'Audience capture that stays usable',
    body: 'Track who showed intent, keep notes and tags with the release, and give the next campaign a stronger starting point.',
    metric: '412',
    metricDelta: 'pre-saves',
    ctaLabel: 'Explore fan CRM',
    to: '/features/fan-crm',
    chips: ['Email list ready', 'Campaign tags saved', 'Release-day follow-up'],
  },
  {
    key: 'support-status',
    label: 'Support & Status',
    eyebrow: 'Support Suite',
    title: 'Operational trust stays visible on release day',
    body: 'Show support paths, status clarity, and escalation maturity so the product feels dependable when launches matter most.',
    metric: '2h 14m',
    metricDelta: 'first response',
    ctaLabel: 'View support suite',
    to: '/features/support-status',
    chips: ['Support queue visible', 'Status page public', 'Enterprise routing ready'],
  },
];

export function SuitePreviewMockup() {
  const [activeKey, setActiveKey] = useState(suitePreviewItems[0].key);
  const activeItem = suitePreviewItems.find((item) => item.key === activeKey) || suitePreviewItems[0];

  return (
    <div className="overflow-hidden rounded-[32px] border border-white/10 bg-[#08090f] shadow-[0_24px_100px_rgba(0,0,0,0.45)]">
      <div className="border-b border-white/10 bg-black/40 px-5 py-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-[11px] uppercase tracking-[0.24em] text-[#8fbfff]">Product Suite</p>
            <h2 className="mt-1 font-unbounded text-xl text-white">The Record Base OS</h2>
          </div>
          <div className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
            Live workflow
          </div>
        </div>
      </div>

      <div className="grid gap-0 lg:grid-cols-[240px_1fr]">
        <div className="border-b border-white/10 bg-[#0d0f17] p-4 lg:border-b-0 lg:border-r">
          <div className="space-y-3">
            {suitePreviewItems.map((item) => {
              const isActive = item.key === activeItem.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveKey(item.key)}
                  className={`w-full rounded-2xl border px-4 py-3 text-left text-sm transition-colors ${
                    isActive
                      ? 'border-[#6f59ff]/40 bg-[#6f59ff]/15 text-white'
                      : 'border-white/10 bg-white/[0.03] text-gray-300 hover:border-white/20 hover:bg-white/[0.05] hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-5">
          <div className="rounded-[28px] border border-[#251d4d] bg-[#0d0d16] p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[11px] uppercase tracking-[0.24em] text-[#8f79ff]">{activeItem.eyebrow}</p>
                <h3 className="mt-2 font-unbounded text-2xl text-white">{activeItem.title}</h3>
                <p className="mt-3 max-w-xl text-sm leading-6 text-gray-400">
                  {activeItem.body}
                </p>
              </div>
              <Link
                to={activeItem.to}
                className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-gray-300 transition-colors hover:border-white/20 hover:bg-white/[0.08] hover:text-white"
              >
                {activeItem.ctaLabel}
              </Link>
            </div>

            <div className="mt-6 rounded-[24px] border border-white/10 bg-[#16161f] p-5">
              <div className="flex items-center gap-3 text-white">
                <div className="text-4xl font-unbounded font-black">{activeItem.metric}</div>
                <div className="rounded-xl bg-emerald-500/15 px-3 py-1 text-sm font-semibold text-emerald-300">{activeItem.metricDelta}</div>
              </div>
              <div className="mt-5 h-36 rounded-[20px] border border-white/5 bg-[linear-gradient(180deg,rgba(255,255,255,0.03),rgba(255,255,255,0)),radial-gradient(circle_at_bottom_right,rgba(111,89,255,0.38),transparent_38%)]" />
              <div className="mt-5 grid gap-3 md:grid-cols-3">
                {activeItem.chips.map((item) => (
                  <div key={item} className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-gray-200">
                    {item}
                  </div>
                ))}
              </div>
              <div className="mt-5 flex items-center justify-between gap-3 border-t border-white/10 pt-4 text-sm text-gray-400">
                <span>Previewing {activeItem.label}</span>
                <Link to={activeItem.to} className="inline-flex items-center gap-2 text-[#9fc8ff] transition-colors hover:text-white">
                  Learn more
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ReleaseCommandCenterMockup() {
  return (
    <div className="rounded-[32px] border border-[#251d4d] bg-[#0c0d14] p-5 shadow-[0_24px_90px_rgba(0,0,0,0.45)]">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-[11px] uppercase tracking-[0.22em] text-[#8f79ff]">Release Command Center</p>
          <h3 className="mt-2 font-unbounded text-2xl text-white">Single release operating view</h3>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-2 text-sm text-gray-300">
          <Download className="mr-2 inline h-4 w-4" />
          Export kit
        </div>
      </div>

      <div className="mt-5 rounded-[24px] border border-white/10 bg-[#141520] p-5">
        <div className="grid gap-4 md:grid-cols-[1fr_220px]">
          <div className="rounded-[20px] border border-white/10 bg-[#171821] p-5">
            <div className="flex items-center gap-3">
              <div className="text-4xl font-unbounded font-black text-white">92%</div>
              <div className="rounded-xl bg-emerald-500/15 px-3 py-1 text-sm font-semibold text-emerald-300">Launch ready</div>
            </div>
            <div className="mt-4 h-28 rounded-[18px] bg-[linear-gradient(180deg,rgba(255,255,255,0.03),rgba(255,255,255,0)),radial-gradient(circle_at_bottom_right,rgba(111,89,255,0.32),transparent_38%)]" />
          </div>
          <div className="space-y-3">
            {['Smart link ready', 'Pre-save collecting', '2 approvals pending'].map((item) => (
              <div key={item} className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-gray-200">
                {item}
              </div>
            ))}
          </div>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {[
            { icon: MessageSquare, label: 'Team comments' },
            { icon: Send, label: 'Approval requests' },
            { icon: CheckCircle2, label: 'Checklist coverage' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.label} className="rounded-2xl border border-white/10 bg-black/20 px-4 py-4 text-sm text-gray-200">
                <Icon className="mb-3 h-4 w-4 text-[#66a8ff]" />
                {item.label}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function SmartLinksMockup() {
  return (
    <div className="rounded-[32px] border border-white/10 bg-[#0b0c13] p-5 shadow-[0_24px_90px_rgba(0,0,0,0.42)]">
      <div className="grid gap-4 lg:grid-cols-[1fr_220px]">
        <div className="rounded-[28px] border border-white/10 bg-[#12131d] p-5">
          <p className="text-[11px] uppercase tracking-[0.22em] text-[#9fc8ff]">Smart link</p>
          <h3 className="mt-2 font-unbounded text-2xl text-white">One page for every listener</h3>
          <div className="mt-5 space-y-3">
            {[
              { icon: Link2, label: 'Listen now' },
              { icon: CalendarClock, label: 'Pre-save' },
              { icon: Headphones, label: 'Artist follow' },
              { icon: Radio, label: 'More platforms' },
            ].map((item, index) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className={`flex items-center gap-3 rounded-2xl border px-4 py-3 text-sm ${
                    index === 0
                      ? 'border-[#0070f3]/35 bg-[#0070f3]/15 text-white'
                      : 'border-white/10 bg-white/[0.03] text-gray-300'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-[28px] border border-[#1f3550] bg-[#0f1724] p-4">
          <p className="text-[11px] uppercase tracking-[0.22em] text-[#66a8ff]">Pre-save</p>
          <div className="mt-3 rounded-[24px] border border-white/10 bg-black/20 p-4">
            <div className="mx-auto h-28 w-28 rounded-[22px] bg-[radial-gradient(circle_at_top,rgba(102,168,255,0.35),rgba(255,255,255,0.02)_72%)]" />
            <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.03] px-3 py-3 text-center text-sm text-white">
              Join pre-save campaign
            </div>
            <div className="mt-3 rounded-2xl border border-white/10 bg-white/[0.03] px-3 py-3 text-center text-sm text-gray-300">
              Connect Spotify
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function TeamWorkflowMockup() {
  return (
    <div className="rounded-[32px] border border-white/10 bg-[#0b0d14] p-5 shadow-[0_24px_90px_rgba(0,0,0,0.45)]">
      <div className="rounded-[28px] border border-white/10 bg-[#121520] p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] uppercase tracking-[0.22em] text-[#9fc8ff]">Roster Suite</p>
            <h3 className="mt-2 font-unbounded text-2xl text-white">Shared release operations</h3>
          </div>
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
            Label plan
          </div>
        </div>

        <div className="mt-5 grid gap-3 md:grid-cols-2">
          {[
            { icon: Users2, label: 'Owner: full visibility' },
            { icon: Shield, label: 'Manager: review + launch' },
            { icon: Workflow, label: 'Artist: release view' },
            { icon: Mail, label: 'Viewer: limited access' },
          ].map((item, index) => {
            const Icon = item.icon;
            return (
              <div
                key={item.label}
                className={`flex items-center gap-3 rounded-2xl border px-4 py-4 text-sm ${
                  index === 0
                    ? 'border-[#0070f3]/35 bg-[#0070f3]/15 text-white'
                    : 'border-white/10 bg-white/[0.03] text-gray-300'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </div>
            );
          })}
        </div>

        <div className="mt-4 rounded-[24px] border border-white/10 bg-black/20 p-4">
          <div className="grid gap-3 md:grid-cols-3">
            {['Branding ready', 'Bulk upload available', 'Role access mapped'].map((item) => (
              <div key={item} className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-gray-200">
                {item}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function FanCrmMockup() {
  return (
    <div className="rounded-[32px] border border-white/10 bg-[#0b0d14] p-5 shadow-[0_24px_90px_rgba(0,0,0,0.45)]">
      <div className="rounded-[28px] border border-white/10 bg-[#121520] p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] uppercase tracking-[0.22em] text-[#9fc8ff]">Audience Suite</p>
            <h3 className="mt-2 font-unbounded text-2xl text-white">Audience capture that stays usable</h3>
          </div>
          <div className="rounded-2xl border border-[#0070f3]/30 bg-[#0070f3]/10 px-3 py-1 text-xs font-semibold text-[#9fc8ff]">
            Campaign live
          </div>
        </div>

        <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_260px]">
          <div className="rounded-[24px] border border-white/10 bg-black/20 p-4">
            <div className="grid gap-3 md:grid-cols-2">
              {[
                '1,284 fans captured',
                '412 pre-save signups',
                'Top city: Atlanta',
                'Release-day email drafted',
              ].map((item) => (
                <div key={item} className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-gray-200">
                  {item}
                </div>
              ))}
            </div>
            <div className="mt-4 h-28 rounded-[18px] bg-[linear-gradient(180deg,rgba(255,255,255,0.03),rgba(255,255,255,0)),radial-gradient(circle_at_top_left,rgba(0,112,243,0.28),transparent_38%)]" />
          </div>
          <div className="space-y-3">
            {[
              { icon: Mail, label: 'Email list ready' },
              { icon: Radio, label: 'Campaign tags saved' },
              { icon: Headphones, label: 'Fan notes captured' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.label} className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-4 text-sm text-gray-200">
                  <Icon className="mb-3 h-4 w-4 text-[#66a8ff]" />
                  {item.label}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export function SupportStatusMockup() {
  return (
    <div className="rounded-[32px] border border-white/10 bg-[#0b0d14] p-5 shadow-[0_24px_90px_rgba(0,0,0,0.45)]">
      <div className="rounded-[28px] border border-white/10 bg-[#121520] p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] uppercase tracking-[0.22em] text-[#9fc8ff]">Support Suite</p>
            <h3 className="mt-2 font-unbounded text-2xl text-white">Clear operations build trust</h3>
          </div>
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
            All systems normal
          </div>
        </div>

        <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_220px]">
          <div className="rounded-[24px] border border-white/10 bg-black/20 p-4">
            <div className="grid gap-3 md:grid-cols-3">
              {[
                'Delivery pipeline healthy',
                'Priority support online',
                'Status page public',
              ].map((item) => (
                <div key={item} className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-gray-200">
                  {item}
                </div>
              ))}
            </div>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-4 text-sm text-gray-200">
                Average first response: 2h 14m
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-4 text-sm text-gray-200">
                Launch-day monitoring active
              </div>
            </div>
          </div>
          <div className="space-y-3">
            {[
              { icon: LifeBuoy, label: 'Support queue' },
              { icon: CheckCircle2, label: 'Incident updates' },
              { icon: Building2, label: 'Enterprise routing' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.label} className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-4 text-sm text-gray-200">
                  <Icon className="mb-3 h-4 w-4 text-[#66a8ff]" />
                  {item.label}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export function ProductVisualGallery() {
  const cards = [
    {
      title: 'Release Operations',
      body: 'Command center storytelling for launches, readiness, and campaign outputs.',
      preview: <ReleaseCommandCenterMockup />,
    },
    {
      title: 'Public Campaign Surfaces',
      body: 'Smart links and pre-save pages shown as intentional marketing assets.',
      preview: <SmartLinksMockup />,
    },
    {
      title: 'Team & Label Workflow',
      body: 'Role-based access, branding, and operational scale shown as product depth.',
      preview: <TeamWorkflowMockup />,
    },
    {
      title: 'Fan CRM',
      body: 'Audience capture presented as a release-day and retention loop.',
      preview: <FanCrmMockup />,
    },
    {
      title: 'Support & Status',
      body: 'Operational trust made visible with service health and support routing.',
      preview: <SupportStatusMockup />,
    },
  ];

  return (
    <div className="grid gap-6">
      {cards.map((card) => (
        <div key={card.title} className="grid gap-5 lg:grid-cols-[0.42fr_0.58fr] lg:items-center">
          <div className="rounded-3xl border border-white/10 bg-surface p-6">
            <p className="text-sm uppercase tracking-[0.24em] text-[#66a8ff]">Visual system</p>
            <h3 className="mt-3 font-unbounded text-2xl text-white">{card.title}</h3>
            <p className="mt-4 text-sm leading-7 text-gray-400">{card.body}</p>
          </div>
          {card.preview}
        </div>
      ))}
    </div>
  );
}
