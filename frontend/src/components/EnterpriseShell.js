import { Link, useLocation } from 'react-router-dom';
import { Badge } from './ui/badge';
import { Separator } from './ui/separator';
import { BarChart3, DollarSign, FileVideo, Users, Building2 } from 'lucide-react';
import { cn } from '@/lib/utils';

const enterpriseNavItems = [
  { href: '/enterprise/dashboard', label: 'Home', icon: Building2, exact: true },
  { href: '/enterprise/dashboard/catalog', label: 'Catalog', icon: BarChart3 },
  { href: '/enterprise/dashboard/vevo', label: 'Vevo Distribution', icon: FileVideo },
  { href: '/enterprise/dashboard/team', label: 'Team Management', icon: Users },
  { href: '/enterprise/dashboard/finance', label: 'Finance', icon: DollarSign },
];

export function EnterpriseShell({ title, subtitle, status = 'System Status: Online', children, actions, labelName = 'Enterprise Portal' }) {
  const location = useLocation();

  return (
    <div className="min-h-screen bg-[#000000] text-white">
      <div className="mx-auto flex min-h-screen w-full max-w-[1800px]">
        <aside className="hidden w-[290px] shrink-0 border-r border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.035),rgba(255,255,255,0.015))] px-5 py-6 xl:block">
          <div className="rounded-3xl border border-white/10 bg-black/60 p-5 shadow-[0_0_50px_rgba(255,255,255,0.04)]">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/5">
                <Building2 className="h-5 w-5 text-[#c0c0c0]" />
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-[0.3em] text-[#c0c0c0]">Private Portal</p>
                <p className="mt-1 font-unbounded text-lg">{labelName}</p>
              </div>
            </div>
            <div className="mt-4 flex items-center gap-2">
              <Badge className="border-emerald-400/30 bg-emerald-400/10 text-emerald-300">{status}</Badge>
              <Badge className="border-white/10 bg-white/5 text-white/70">Locked</Badge>
            </div>
          </div>

          <nav className="mt-6 space-y-2">
            {enterpriseNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = item.exact ? location.pathname === item.href : location.pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  to={item.href}
                  className={cn(
                    'flex items-center justify-between rounded-2xl border px-4 py-3 transition-colors',
                    isActive
                      ? 'border-white/15 bg-white/10 text-white shadow-[0_0_30px_rgba(255,255,255,0.06)]'
                      : 'border-white/5 bg-white/[0.03] text-white/70 hover:border-white/10 hover:bg-white/[0.06] hover:text-white',
                  )}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="h-4 w-4 text-[#c0c0c0]" />
                    <span className="text-sm font-medium">{item.label}</span>
                  </span>
                </Link>
              );
            })}
          </nav>

          <Separator className="my-6 bg-white/10" />

          <div className="rounded-3xl border border-white/10 bg-white/[0.04] p-5">
            <p className="text-[11px] uppercase tracking-[0.25em] text-[#c0c0c0]">Enterprise Notes</p>
            <p className="mt-3 text-sm leading-6 text-white/65">
              Modular dashboard blocks, dense tables, and manual approval workflows for private label operations.
            </p>
          </div>
        </aside>

        <main className="flex-1">
          <div className="border-b border-white/10 bg-black/80 px-4 py-4 backdrop-blur xl:px-8">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <div className="mb-2 flex flex-wrap items-center gap-2 xl:hidden">
                  <Badge className="border-emerald-400/30 bg-emerald-400/10 text-emerald-300">{status}</Badge>
                  <Badge className="border-white/10 bg-white/5 text-white/70">Private Enterprise Portal</Badge>
                </div>
                <h1 className="font-unbounded text-2xl text-white sm:text-3xl">{title}</h1>
                {subtitle ? <p className="mt-2 max-w-3xl text-sm leading-6 text-white/65">{subtitle}</p> : null}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {actions}
              </div>
            </div>
          </div>

          <div className="xl:hidden border-b border-white/10 bg-black/95 px-4 py-3">
            <div className="flex gap-2 overflow-x-auto pb-1">
              {enterpriseNavItems.map((item) => {
                const isActive = item.exact ? location.pathname === item.href : location.pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    to={item.href}
                    className={cn(
                      'whitespace-nowrap rounded-full border px-4 py-2 text-sm transition-colors',
                      isActive
                        ? 'border-white/15 bg-white text-black'
                        : 'border-white/10 bg-white/[0.04] text-white/70 hover:bg-white/[0.08] hover:text-white',
                    )}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </div>

          <div className="px-4 py-6 sm:px-6 lg:px-8 xl:px-10">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
