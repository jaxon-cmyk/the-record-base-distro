import { useMemo, useState } from 'react';
import { Activity, ArrowUpRight, Briefcase, CheckCircle2, Clock3, DollarSign, Globe2, LayoutDashboard, Mail, ShieldCheck, Users } from 'lucide-react';
import { Layout } from '../../components/Layout';

const leads = [
  { name: 'Artist portfolio rebuild', client: 'Music creator', budget: '$750', stage: 'Discovery', owner: 'Jaxon West' },
  { name: 'Restaurant launch site', client: 'Local business', budget: '$1.2K', stage: 'Design', owner: 'Roenix Anderson' },
  { name: 'Creator merch landing page', client: 'Creator brand', budget: '$500', stage: 'Proposal', owner: 'Jace West' },
];

const pipeline = [
  { label: 'New Leads', value: 8, icon: Mail },
  { label: 'Active Builds', value: 3, icon: LayoutDashboard },
  { label: 'Ready To Launch', value: 2, icon: Globe2 },
  { label: 'Monthly Target', value: '$5K', icon: DollarSign },
];

const leadership = [
  { name: 'Jaxon West', title: 'Co CEO', access: 'Strategy and creative direction' },
  { name: 'Roenix Anderson', title: 'Co CEO', access: 'Operations and growth systems' },
  { name: 'Jace West', title: 'COO', access: 'Delivery and project coordination' },
];

function AdminCard({ title, icon: Icon, children }) {
  return (
    <section className="rounded-lg border border-white/10 bg-[#0b0f14]">
      <div className="flex items-center gap-3 border-b border-white/10 p-5">
        <Icon className="h-5 w-5 text-[#58d6a9]" />
        <h2 className="text-xl font-black text-white">{title}</h2>
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

export default function OurDesignsAdmin() {
  const [filter, setFilter] = useState('all');
  const visibleLeads = useMemo(() => (
    filter === 'all' ? leads : leads.filter((lead) => lead.stage.toLowerCase() === filter)
  ), [filter]);

  return (
    <Layout>
    <main className="mx-auto max-w-[1500px] text-white">
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm font-black uppercase tracking-[0.24em] text-[#58d6a9]">OurDesigns Admin</p>
          <h1 className="mt-3 text-4xl font-black text-white sm:text-5xl">Website studio command panel</h1>
          <p className="mt-4 max-w-3xl text-lg leading-relaxed text-white/60">
            Manage OurDesigns leads, leadership, service packages, and launch operations from the admin end.
          </p>
        </div>
        <a
          href="/ourdesigns"
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-white/10 bg-white/[0.04] px-4 text-sm font-bold text-white transition hover:bg-white/[0.08]"
        >
          Public Site
          <ArrowUpRight className="h-4 w-4" />
        </a>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {pipeline.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.label} className="rounded-lg border border-white/10 bg-white/[0.04] p-5">
              <div className="flex items-center justify-between">
                <Icon className="h-5 w-5 text-[#58d6a9]" />
                <span className="rounded-md bg-[#58d6a9]/10 px-2 py-1 text-xs font-black uppercase tracking-[0.14em] text-[#58d6a9]">Live</span>
              </div>
              <p className="mt-5 text-4xl font-black text-white">{item.value}</p>
              <p className="mt-2 text-sm font-bold text-white/55">{item.label}</p>
            </div>
          );
        })}
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.35fr_0.65fr]">
        <AdminCard title="Lead Pipeline" icon={Briefcase}>
          <div className="mb-5 flex flex-wrap gap-2">
            {['all', 'proposal', 'discovery', 'design'].map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setFilter(item)}
                className={`min-h-10 rounded-md px-4 text-sm font-bold capitalize transition ${filter === item ? 'bg-[#58d6a9] text-[#07100d]' : 'border border-white/10 bg-white/[0.04] text-white/65 hover:bg-white/[0.08] hover:text-white'}`}
              >
                {item}
              </button>
            ))}
          </div>
          <div className="overflow-x-auto rounded-lg border border-white/10">
            <div className="min-w-[760px]">
              <div className="grid grid-cols-[1.2fr_0.8fr_0.5fr_0.7fr] gap-3 border-b border-white/10 bg-white/[0.04] px-4 py-3 text-xs font-black uppercase tracking-[0.16em] text-white/45">
                <span>Project</span>
                <span>Owner</span>
                <span>Budget</span>
                <span>Stage</span>
              </div>
              {visibleLeads.map((lead) => (
                <div key={lead.name} className="grid grid-cols-[1.2fr_0.8fr_0.5fr_0.7fr] gap-3 border-b border-white/10 px-4 py-4 last:border-b-0">
                  <div>
                    <p className="font-black text-white">{lead.name}</p>
                    <p className="mt-1 text-sm text-white/45">{lead.client}</p>
                  </div>
                  <p className="text-sm font-bold text-white/70">{lead.owner}</p>
                  <p className="text-sm font-black text-[#58d6a9]">{lead.budget}</p>
                  <span className="h-fit rounded-md border border-white/10 bg-white/[0.04] px-3 py-1 text-xs font-black uppercase tracking-[0.12em] text-white/60">{lead.stage}</span>
                </div>
              ))}
            </div>
          </div>
        </AdminCard>

        <div className="grid gap-6">
          <AdminCard title="Leadership" icon={Users}>
            <div className="space-y-3">
              {leadership.map((person) => (
                <div key={person.name} className="rounded-md border border-white/10 bg-white/[0.04] p-4">
                  <p className="font-black text-white">{person.name}</p>
                  <p className="mt-1 text-sm font-black uppercase tracking-[0.14em] text-[#58d6a9]">{person.title}</p>
                  <p className="mt-3 text-sm leading-relaxed text-white/55">{person.access}</p>
                </div>
              ))}
            </div>
          </AdminCard>

          <AdminCard title="Operations" icon={Activity}>
            <div className="grid gap-3">
              {[
                { label: 'Inquiry response SLA', value: '24 hours', icon: Clock3 },
                { label: 'Quality review', value: 'Required before launch', icon: ShieldCheck },
                { label: 'Client handoff', value: 'Checklist ready', icon: CheckCircle2 },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.label} className="flex items-center gap-3 rounded-md bg-white/[0.04] p-3">
                    <Icon className="h-4 w-4 text-[#58d6a9]" />
                    <div>
                      <p className="text-sm font-black text-white">{item.label}</p>
                      <p className="text-sm text-white/50">{item.value}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </AdminCard>
        </div>
      </div>
    </main>
    </Layout>
  );
}
