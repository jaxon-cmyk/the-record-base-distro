import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Separator } from './ui/separator';
import { cn } from '@/lib/utils';
import { ArrowRight, Building2, DollarSign, FileVideo, LogOut, Music2, PlaySquare, ShieldCheck, UploadCloud, Users } from 'lucide-react';

const enterpriseNavItems = [
  { href: '/overview', label: 'Dashboard Overview', icon: Building2, exact: true },
  { href: '/enterprise/upload', label: 'Upload', icon: UploadCloud },
  { href: '/catalog', label: 'Catalog Manager', icon: Music2 },
  { href: '/vevo', label: 'Vevo & Video', icon: FileVideo },
  { href: '/enterprise/artists', label: 'Artists', icon: Users },
  { href: '/enterprise/dashboard/team', label: 'Team & Seats', icon: Users },
  { href: '/finance', label: 'Financial Ledger', icon: DollarSign },
  { href: '/oac-request', label: 'OAC Request', icon: PlaySquare },
];

function getInitials(value = '') {
  const parts = String(value).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'TRB';
  return parts.slice(0, 2).map((part) => part[0]).join('').toUpperCase();
}

export function EnterpriseShell({
  title,
  subtitle,
  status = 'Enterprise Portal Online',
  children,
  actions,
  labelName = 'Sub-Label',
  profileName = 'The Record Base',
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const { logout, user } = useAuth();

  const handleLogout = async () => {
    await logout();
    navigate('/', { replace: true });
  };

  const logoInitials = getInitials(labelName || profileName);

  return (
    <div className="min-h-screen bg-black text-white">
      <div className="mx-auto flex min-h-screen w-full max-w-[1880px]">
        <aside className="hidden w-[320px] shrink-0 border-r border-[#1f1f1f] bg-[linear-gradient(180deg,rgba(255,255,255,0.04),rgba(255,255,255,0.015))] px-5 py-6 xl:flex xl:flex-col">
          <div className="rounded-[1.75rem] border border-[#1f1f1f] bg-[#0a0a0a] p-5 shadow-[0_0_80px_rgba(255,255,255,0.04)]">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-[radial-gradient(circle_at_top,rgba(255,255,255,0.26),rgba(255,255,255,0.04)_58%,rgba(0,0,0,0.9))] shadow-[0_0_24px_rgba(255,255,255,0.12)]">
                <span className="text-[11px] font-bold tracking-[0.28em] text-[#e4e4e4]">{logoInitials}</span>
              </div>
              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-[0.4em] text-[#bdbdbd]">The Record Base</p>
                <p className="mt-1 font-unbounded text-lg text-white drop-shadow-[0_0_16px_rgba(255,255,255,0.18)]">
                  Silver Portal
                </p>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Badge className="border-emerald-400/30 bg-emerald-400/10 text-emerald-300">
                <ShieldCheck className="mr-2 h-3.5 w-3.5" />
                {status}
              </Badge>
              <Badge className="border-white/10 bg-white/5 text-white/70">Private Access</Badge>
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
                    'group flex items-center justify-between rounded-2xl border px-4 py-3 transition-all duration-200',
                    isActive
                      ? 'border-white/15 bg-white/10 text-white shadow-[0_0_32px_rgba(255,255,255,0.06)]'
                      : 'border-white/[0.06] bg-white/[0.03] text-white/70 hover:border-white/10 hover:bg-white/[0.06] hover:text-white',
                  )}
                >
                  <span className="flex items-center gap-3">
                    <span className={cn(
                      'flex h-9 w-9 items-center justify-center rounded-xl border transition-colors',
                      isActive ? 'border-white/15 bg-white/10' : 'border-white/10 bg-white/5 group-hover:bg-white/10',
                    )}>
                      <Icon className="h-4 w-4 text-[#d8d8d8]" />
                    </span>
                    <span className="text-sm font-medium uppercase tracking-[0.16em]">{item.label}</span>
                  </span>
                  <ArrowRight className={cn('h-4 w-4 transition-transform', isActive ? 'translate-x-0 opacity-100' : 'opacity-40 group-hover:translate-x-0.5 group-hover:opacity-100')} />
                </Link>
              );
            })}
          </nav>

          <Separator className="my-6 bg-white/10" />

          <div className="mt-auto space-y-4">
            <div className="rounded-[1.5rem] border border-white/10 bg-white/[0.04] p-5">
              <p className="text-[10px] uppercase tracking-[0.35em] text-[#bdbdbd]">Profile Switcher</p>
              <div className="mt-4 flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-black/70 shadow-[0_0_18px_rgba(255,255,255,0.05)]">
                  <span className="text-sm font-bold tracking-[0.18em] text-[#e0e0e0]">{logoInitials}</span>
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-white">{labelName}</p>
                  <p className="truncate text-xs uppercase tracking-[0.24em] text-white/45">{profileName}</p>
                </div>
              </div>
              <div className="mt-4 rounded-2xl border border-white/10 bg-black/60 px-3 py-2">
                <p className="text-[10px] uppercase tracking-[0.22em] text-white/45">Signed in as</p>
                <p className="mt-1 truncate text-sm text-white/85">{user?.email}</p>
              </div>
            </div>

            <Button
              onClick={handleLogout}
              variant="outline"
              className="h-12 w-full border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]"
            >
              <LogOut className="mr-2 h-4 w-4" />
              Logout
            </Button>
          </div>
        </aside>

        <main className="min-w-0 flex-1">
          <div className="border-b border-[#1f1f1f] bg-black/80 px-4 py-4 backdrop-blur xl:px-8">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <div className="mb-2 flex flex-wrap items-center gap-2 xl:hidden">
                  <Badge className="border-emerald-400/30 bg-emerald-400/10 text-emerald-300">
                    <ShieldCheck className="mr-2 h-3.5 w-3.5" />
                    {status}
                  </Badge>
                  <Badge className="border-white/10 bg-white/5 text-white/70">Private Portal</Badge>
                </div>
                <h1 className="font-unbounded text-2xl text-white sm:text-3xl">{title}</h1>
                {subtitle ? <p className="mt-2 max-w-3xl text-sm leading-6 text-white/65">{subtitle}</p> : null}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {actions}
              </div>
            </div>
          </div>

          <div className="border-b border-[#1f1f1f] bg-black/95 px-4 py-3 xl:hidden">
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
