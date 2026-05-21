import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { labelSiteAPI } from '../lib/api';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { cn } from '@/lib/utils';
import { Award, Building2, DollarSign, FileVideo, Globe, LogOut, Music2, PlaySquare, Radio, ShieldCheck, UploadCloud, Users, Wallet } from 'lucide-react';

const enterpriseNavItems = [
  { href: '/overview', label: 'Dashboard', icon: Building2, exact: true },
  { href: '/enterprise/upload', label: 'Upload', icon: UploadCloud },
  { href: '/catalog', label: 'Catalog', icon: Music2 },
  { href: '/video-network', label: 'TRB Video', icon: FileVideo },
  { href: '/content-id', label: 'Content ID', icon: ShieldCheck },
  { href: '/fans', label: 'Fans', icon: Radio },
  { href: '/awards', label: 'Awards', icon: Award },
  { href: '/enterprise/artists', label: 'Artists', icon: Users },
  { href: '/enterprise/dashboard/team', label: 'Team', icon: Users },
  { href: '/website', label: 'Website', icon: Globe },
  { href: '/finance', label: 'Finance', icon: DollarSign },
  { href: '/bank', label: 'Bank', icon: Wallet },
  { href: '/oac-request', label: 'Tools', icon: PlaySquare },
];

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
  const [brandProfile, setBrandProfile] = useState(null);

  useEffect(() => {
    let active = true;
    labelSiteAPI.getMine()
      .then(({ data }) => {
        if (active) setBrandProfile(data || null);
      })
      .catch(() => {
        if (active) setBrandProfile(null);
      });
    return () => {
      active = false;
    };
  }, [user?.id, user?.label_name, user?.team_id]);

  const handleLogout = async () => {
    await logout();
    navigate('/', { replace: true });
  };

  const isActive = (item) => (item.exact ? location.pathname === item.href : location.pathname.startsWith(item.href));
  const brandName = brandProfile?.label_name || labelName || profileName || 'Enterprise Portal';
  const brandLogo = brandProfile?.logo_url || '';

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top_left,rgba(0,112,243,0.08),#08090c_34%,#050505_100%)] text-white">
      <header className="fixed top-0 left-0 right-0 z-50 glass border-b border-white/10">
        <div className="max-w-[1680px] mx-auto px-4 sm:px-5 lg:px-6">
          <div className="flex items-center justify-between h-16 gap-4">
            <Link to="/overview" className="flex items-center gap-2 shrink-0 whitespace-nowrap mr-3">
              {brandLogo ? (
                <img src={brandLogo} alt={brandName} className="h-9 w-9 shrink-0 rounded bg-white object-contain p-1" />
              ) : (
                <div className="w-8 h-8 rounded bg-[#0070f3] flex items-center justify-center shrink-0">
                  <Building2 className="w-5 h-5 text-white" />
                </div>
              )}
              <span className="font-unbounded font-bold text-white text-base xl:text-lg hidden xl:block whitespace-nowrap leading-none">
                {brandName}
              </span>
            </Link>

            <nav className="hidden md:flex items-center gap-1 min-w-0 flex-1 overflow-x-auto overflow-y-hidden">
              {enterpriseNavItems.map((item) => {
                const Icon = item.icon;
                const active = isActive(item);
                return (
                  <Link
                    key={item.href}
                    to={item.href}
                    className={cn(
                      'flex items-center gap-1.5 px-2.5 py-2 rounded-md text-[15px] font-medium transition-colors whitespace-nowrap',
                      active
                        ? 'bg-[#0070f3]/20 text-[#0070f3]'
                        : 'text-gray-400 hover:text-white hover:bg-white/5',
                    )}
                  >
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            <div className="ml-auto flex items-center gap-3 shrink-0 pl-2">
              <Badge className="border-emerald-400/30 bg-emerald-400/10 text-emerald-300 hidden sm:inline-flex">
                <ShieldCheck className="mr-2 h-3.5 w-3.5" />
                {status}
              </Badge>
              <div className="hidden lg:block text-right leading-tight">
                <p className="text-xs uppercase tracking-[0.2em] text-white/45">Enterprise</p>
                <p className="text-sm text-white/80 truncate max-w-[180px]">{brandName}</p>
              </div>
              <Button
                onClick={handleLogout}
                variant="ghost"
                className="relative flex h-10 w-10 items-center justify-center rounded-full p-0 text-gray-300 hover:bg-white/5 hover:text-white"
              >
                <LogOut className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      </header>

      <main className="pt-16">
        <div className="border-b border-white/10 bg-surface/95 px-4 py-4 backdrop-blur xl:px-8">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="mb-2 flex flex-wrap items-center gap-2 md:hidden">
                <Badge className="border-emerald-400/30 bg-emerald-400/10 text-emerald-300">
                  <ShieldCheck className="mr-2 h-3.5 w-3.5" />
                  {status}
                </Badge>
              </div>
              <h1 className="font-unbounded text-2xl text-white sm:text-3xl">{title}</h1>
              {subtitle ? <p className="mt-2 max-w-3xl text-sm leading-6 text-white/65">{subtitle}</p> : null}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {actions}
            </div>
          </div>
        </div>

        <div className="border-b border-white/10 bg-surface/95 px-4 py-3 md:hidden">
          <div className="flex gap-2 overflow-x-auto pb-1">
            {enterpriseNavItems.map((item) => (
              <Link
                key={item.href}
                to={item.href}
                className={cn(
                  'whitespace-nowrap rounded-full border px-4 py-2 text-sm transition-colors',
                  isActive(item)
                    ? 'border-[#0070f3]/40 bg-[#0070f3] text-white'
                    : 'border-white/10 bg-white/[0.04] text-white/70 hover:bg-white/[0.08] hover:text-white',
                )}
              >
                {item.label}
              </Link>
            ))}
          </div>
        </div>

        <div className="px-4 py-6 sm:px-6 lg:px-8 xl:px-10">
          {children}
        </div>
      </main>
    </div>
  );
}
