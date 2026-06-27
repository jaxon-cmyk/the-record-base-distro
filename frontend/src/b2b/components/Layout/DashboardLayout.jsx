import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "@/b2b/contexts/AuthContext";
import { TrbHealthPill } from "@/b2b/components/TrbHealthPill";
import {
  LayoutDashboard, Building2, Users, Music2, BarChart3, DollarSign,
  Mail, Palette, UserPlus, LogOut, Disc3, Send, Shield, Sparkles, Inbox,
  ShieldCheck, MessageSquare, Crown, Settings2
} from "lucide-react";
import { cn } from "@/b2b/lib/utils";

const NAV_BY_ROLE = {
  super_admin: [
    { to: "/app/admin", label: "Overview", icon: LayoutDashboard, end: true },
    { to: "/app/admin/platform-review", label: "Platform Review", icon: ShieldCheck },
    { to: "/app/admin/releases", label: "All Releases", icon: Music2 },
    { to: "/app/admin/tenants", label: "Tenants", icon: Building2 },
    { to: "/app/admin/leads", label: "Sales Leads", icon: Inbox },
    { to: "/app/admin/onboarding", label: "Onboarding", icon: Send },
    { to: "/app/admin/staff", label: "TRB Staff", icon: Crown },
    { to: "/app/admin/chat", label: "Chat", icon: MessageSquare },
    { to: "/app/admin/chat-admin", label: "Chat Admin", icon: Settings2 },
  ],
  admin: [
    { to: "/app/admin", label: "Overview", icon: LayoutDashboard, end: true },
    { to: "/app/admin/platform-review", label: "Platform Review", icon: ShieldCheck },
    { to: "/app/admin/releases", label: "All Releases", icon: Music2 },
    { to: "/app/admin/tenants", label: "Tenants", icon: Building2 },
    { to: "/app/admin/leads", label: "Sales Leads", icon: Inbox },
    { to: "/app/admin/onboarding", label: "Onboarding", icon: Send },
    { to: "/app/admin/staff", label: "TRB Staff", icon: Crown },
    { to: "/app/admin/chat", label: "Chat", icon: MessageSquare },
    { to: "/app/admin/chat-admin", label: "Chat Admin", icon: Settings2 },
  ],
  tenant_super_admin: [
    { to: "/app/tenant", label: "Overview", icon: LayoutDashboard, end: true },
    { to: "/app/tenant/qc", label: "QC Dashboard", icon: ShieldCheck },
    { to: "/app/tenant/releases", label: "Releases", icon: Music2 },
    { to: "/app/tenant/artists", label: "Artists", icon: Users },
    { to: "/app/tenant/royalties", label: "Royalties", icon: DollarSign },
    { to: "/app/tenant/analytics", label: "Analytics", icon: BarChart3 },
    { to: "/app/tenant/chat", label: "Chat", icon: MessageSquare },
    { to: "/app/tenant/team", label: "Team", icon: Shield },
    { to: "/app/tenant/branding", label: "Branding", icon: Palette },
  ],
  tenant_admin: [
    { to: "/app/tenant", label: "Overview", icon: LayoutDashboard, end: true },
    { to: "/app/tenant/releases", label: "Releases", icon: Music2 },
    { to: "/app/tenant/artists", label: "Artists", icon: Users },
    { to: "/app/tenant/royalties", label: "Royalties", icon: DollarSign },
    { to: "/app/tenant/analytics", label: "Analytics", icon: BarChart3 },
    { to: "/app/tenant/chat", label: "Chat", icon: MessageSquare },
  ],
  artist: [
    { to: "/app/artist", label: "Overview", icon: LayoutDashboard, end: true },
    { to: "/app/artist/releases", label: "My Releases", icon: Music2 },
    { to: "/app/artist/submit", label: "New Release", icon: UserPlus },
    { to: "/app/artist/royalties", label: "Royalties", icon: DollarSign },
    { to: "/app/artist/analytics", label: "Analytics", icon: BarChart3 },
    { to: "/app/artist/chat", label: "Chat", icon: MessageSquare },
  ],
};

const ROLE_LABEL = {
  super_admin: "Super Admin",
  admin: "TRB Admin",
  tenant_super_admin: "Tenant Owner",
  tenant_admin: "Tenant Admin",
  artist: "Artist",
};

export default function DashboardLayout() {
  const { user, tenant, logout } = useAuth();
  const navigate = useNavigate();
  const nav = NAV_BY_ROLE[user?.role] || [];
  const accent = tenant?.branding?.accent_color || "#FAFAFA";

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  return (
    <div className="min-h-screen flex bg-[#0A0A0A] text-zinc-100">
      {/* Sidebar */}
      <aside className="w-64 border-r border-zinc-900 flex flex-col bg-[#0A0A0A] sticky top-0 h-screen">
        <Link to="/" className="px-6 h-16 flex items-center gap-2 border-b border-zinc-900" data-testid="brand-link">
          {tenant?.branding?.logo_url ? (
            <img src={tenant.branding.logo_url} alt="logo" className="w-6 h-6 object-contain" />
          ) : (
            <Disc3 className="w-5 h-5" style={{ color: accent }} />
          )}
          <span className="font-display font-medium tracking-tight">
            {tenant?.name || "The Record Base"}
          </span>
        </Link>
        <div className="px-3 py-4 text-[10px] uppercase tracking-[0.2em] text-zinc-600">{ROLE_LABEL[user?.role]}</div>
        <nav className="flex-1 px-3 space-y-0.5">
          {nav.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              data-testid={`nav-${n.label.toLowerCase().replace(/\s+/g, "-")}`}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 px-3 py-2 text-sm transition-colors",
                  isActive
                    ? "bg-zinc-900 text-white border-l-2"
                    : "text-zinc-400 hover:text-white hover:bg-zinc-900/50 border-l-2 border-transparent"
                )
              }
              style={({ isActive }) => (isActive ? { borderLeftColor: accent } : {})}
            >
              <n.icon className="w-4 h-4" />
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-zinc-900 p-3">
          <div className="flex items-center gap-3 px-3 py-2 mb-2">
            <div className="w-8 h-8 rounded-full bg-zinc-800 flex items-center justify-center text-sm font-medium">
              {user?.name?.[0]?.toUpperCase()}
            </div>
            <div className="text-xs">
              <div className="text-white truncate max-w-[140px]">{user?.name}</div>
              <div className="text-zinc-500 truncate max-w-[140px]">{user?.email}</div>
            </div>
          </div>
          <button
            onClick={handleLogout}
            data-testid="logout-button"
            className="w-full flex items-center gap-2 px-3 py-2 text-sm text-zinc-400 hover:text-white hover:bg-zinc-900 transition-colors"
          >
            <LogOut className="w-4 h-4" /> Sign out
          </button>
        </div>
      </aside>

      {/* Main */}
      <main className="flex-1 min-w-0">
        <Outlet />
      </main>
    </div>
  );
}

export function PageHeader({ title, subtitle, action }) {
  return (
    <div className="border-b border-zinc-900 px-8 py-6 flex items-end justify-between gap-4">
      <div>
        <h1 className="font-display text-2xl md:text-3xl tracking-tight font-medium">{title}</h1>
        {subtitle && <p className="text-sm text-zinc-500 mt-1">{subtitle}</p>}
      </div>
      <div className="flex items-center gap-3 flex-wrap justify-end">
        <TrbHealthPill compact />
        {action}
      </div>
    </div>
  );
}

export function StatTile({ label, value, hint, accent }) {
  return (
    <div className="border border-zinc-900 bg-zinc-950 p-5 rounded-none">
      <div className="text-[10px] uppercase tracking-[0.2em] text-zinc-500 font-medium">{label}</div>
      <div className="font-display text-3xl font-light mt-2" style={{ color: accent }}>{value}</div>
      {hint && <div className="text-xs text-zinc-500 mt-1">{hint}</div>}
    </div>
  );
}
